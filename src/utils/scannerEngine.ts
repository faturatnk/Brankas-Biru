export interface Point {
  x: number; // Normalized 0..1
  y: number; // Normalized 0..1
}

export type Quad = [Point, Point, Point, Point]; // TL, TR, BR, BL

export type ScanFilter = 'original' | 'magic' | 'bw' | 'lighten';

export const DEFAULT_QUAD: Quad = [
  { x: 0.08, y: 0.1 },
  { x: 0.92, y: 0.1 },
  { x: 0.92, y: 0.9 },
  { x: 0.08, y: 0.9 },
];

// Reusable buffers for zero-allocation real-time viewfinder detection
const DETECT_W = 128;
const DETECT_H = 128;
let detectCanvas: HTMLCanvasElement | null = null;
let detectCtx: CanvasRenderingContext2D | null = null;
const detectGray = new Float32Array(DETECT_W * DETECT_H);
const detectEdges = new Float32Array(DETECT_W * DETECT_H);

function getDetectContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!detectCanvas) {
    detectCanvas = document.createElement('canvas');
    detectCanvas.width = DETECT_W;
    detectCanvas.height = DETECT_H;
    detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });
  }
  return detectCtx;
}

// Precomputed 256-entry filter LUTs to eliminate Math.pow / repeated clamping per pixel
const MAGIC_STRETCH_LUT = new Uint8Array(256);
const BW_LUT = new Uint8Array(256);
const LIGHTEN_LUT = new Uint8Array(256);

for (let i = 0; i < 256; i++) {
  const stretched = ((i - 22) / 210) * 255;
  MAGIC_STRETCH_LUT[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : Math.round(stretched);

  const norm = i / 255;
  const contrasted =
    norm < 0.48 ? Math.pow(norm, 1.45) * 220 : 255 - Math.pow(1 - norm, 2.2) * 200;
  BW_LUT[i] = contrasted < 0 ? 0 : contrasted > 255 ? 255 : Math.round(contrasted);

  const lightened = Math.pow(norm, 0.65) * 255;
  LIGHTEN_LUT[i] = lightened < 0 ? 0 : lightened > 255 ? 255 : Math.round(lightened);
}

// Fast zero-allocation Sobel + luminance contrast document quad detector
export function detectDocumentQuad(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): { quad: Quad; confidence: number } {
  const sw =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
      ? source.naturalWidth
      : source.width;
  const sh =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
      ? source.naturalHeight
      : source.height;

  if (!sw || !sh) {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  }

  const ctx = getDetectContext();
  if (!ctx) return { quad: DEFAULT_QUAD, confidence: 0 };

  ctx.drawImage(source, 0, 0, DETECT_W, DETECT_H);
  const { data } = ctx.getImageData(0, 0, DETECT_W, DETECT_H);

  let meanLum = 0;
  const totalPixels = DETECT_W * DETECT_H;
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const lum = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    detectGray[i] = lum;
    meanLum += lum;
  }
  meanLum /= totalPixels;

  let maxEdge = 1;
  for (let y = 1; y < DETECT_H - 1; y++) {
    const rowOff = y * DETECT_W;
    const prevOff = rowOff - DETECT_W;
    const nextOff = rowOff + DETECT_W;
    for (let x = 1; x < DETECT_W - 1; x++) {
      const idx = rowOff + x;
      const gx =
        -detectGray[prevOff + x - 1] +
        detectGray[prevOff + x + 1] -
        2 * detectGray[rowOff + x - 1] +
        2 * detectGray[rowOff + x + 1] -
        detectGray[nextOff + x - 1] +
        detectGray[nextOff + x + 1];
      const gy =
        -detectGray[prevOff + x - 1] -
        2 * detectGray[prevOff + x] -
        detectGray[prevOff + x + 1] +
        detectGray[nextOff + x - 1] +
        2 * detectGray[nextOff + x] +
        detectGray[nextOff + x + 1];
      const mag = Math.abs(gx) + Math.abs(gy);
      detectEdges[idx] = mag;
      if (mag > maxEdge) maxEdge = mag;
    }
  }

  const edgeThreshold = Math.max(46, maxEdge * 0.26);

  let bestTLX = DETECT_W * 0.1;
  let bestTLY = DETECT_H * 0.1;
  let bestTLScore = -Infinity;
  let bestTRX = DETECT_W * 0.9;
  let bestTRY = DETECT_H * 0.1;
  let bestTRScore = -Infinity;
  let bestBRX = DETECT_W * 0.9;
  let bestBRY = DETECT_H * 0.9;
  let bestBRScore = -Infinity;
  let bestBLX = DETECT_W * 0.1;
  let bestBLY = DETECT_H * 0.9;
  let bestBLScore = -Infinity;
  let strongEdgeCount = 0;

  const margin = 4;
  const halfMax = DETECT_W * 0.55;
  const halfMin = DETECT_W * 0.45;
  for (let y = margin; y < DETECT_H - margin; y++) {
    const rowOff = y * DETECT_W;
    for (let x = margin; x < DETECT_W - margin; x++) {
      const e = detectEdges[rowOff + x];
      if (e < edgeThreshold) continue;
      strongEdgeCount++;

      const wBonus = e * 0.22;
      if (x < halfMax && y < halfMax) {
        const s = -x - y + wBonus;
        if (s > bestTLScore) {
          bestTLScore = s;
          bestTLX = x;
          bestTLY = y;
        }
      }
      if (x > halfMin && y < halfMax) {
        const s = x - y + wBonus;
        if (s > bestTRScore) {
          bestTRScore = s;
          bestTRX = x;
          bestTRY = y;
        }
      }
      if (x > halfMin && y > halfMin) {
        const s = x + y + wBonus;
        if (s > bestBRScore) {
          bestBRScore = s;
          bestBRX = x;
          bestBRY = y;
        }
      }
      if (x < halfMax && y > halfMin) {
        const s = -x + y + wBonus;
        if (s > bestBLScore) {
          bestBLScore = s;
          bestBLX = x;
          bestBLY = y;
        }
      }
    }
  }

  if (strongEdgeCount < 30 || meanLum < 12) {
    return { quad: DEFAULT_QUAD, confidence: 0.12 };
  }

  const quad: Quad = [
    { x: clamp(bestTLX / DETECT_W, 0.02, 0.48), y: clamp(bestTLY / DETECT_H, 0.02, 0.48) },
    { x: clamp(bestTRX / DETECT_W, 0.52, 0.98), y: clamp(bestTRY / DETECT_H, 0.02, 0.48) },
    { x: clamp(bestBRX / DETECT_W, 0.52, 0.98), y: clamp(bestBRY / DETECT_H, 0.52, 0.98) },
    { x: clamp(bestBLX / DETECT_W, 0.02, 0.48), y: clamp(bestBLY / DETECT_H, 0.52, 0.98) },
  ];

  const area = Math.abs(
    0.5 *
      (quad[0].x * quad[1].y -
        quad[1].x * quad[0].y +
        quad[1].x * quad[2].y -
        quad[2].x * quad[1].y +
        quad[2].x * quad[3].y -
        quad[3].x * quad[2].y +
        quad[3].x * quad[0].y -
        quad[0].x * quad[3].y)
  );

  const areaScore = area >= 0.18 && area <= 0.94 ? 0.6 : 0.2;
  const edgeScore = Math.min(0.4, (strongEdgeCount / 580) * 0.4);
  const confidence = clamp(areaScore + edgeScore, 0, 1);

  return { quad, confidence };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeHomography(
  src: [Point, Point, Point, Point],
  dst: [Point, Point, Point, Point]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = dst[i].x;
    const sy = dst[i].y;
    const dx = src[i].x;
    const dy = src[i].y;

    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];

    const pivot = A[i][i] || 1e-10;
    for (let k = i + 1; k < n; k++) {
      const factor = A[k][i] / pivot;
      b[k] -= factor * b[i];
      for (let j = i; j < n; j++) {
        A[k][j] -= factor * A[i][j];
      }
    }
  }

  const h = new Array<number>(9);
  h[8] = 1;
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) {
      sum -= A[i][j] * h[j];
    }
    h[i] = sum / (A[i][i] || 1e-10);
  }
  return h;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar'));
    img.src = src;
  });
}

function runWarpAndFilterSync(
  srcPixels: Uint8ClampedArray,
  sw: number,
  sh: number,
  outW: number,
  outH: number,
  H: number[],
  filter: ScanFilter
): Uint8ClampedArray {
  const dstPixels = new Uint8ClampedArray(outW * outH * 4);
  const h0 = H[0],
    h1 = H[1],
    h2 = H[2],
    h3 = H[3],
    h4 = H[4],
    h5 = H[5],
    h6 = H[6],
    h7 = H[7];
  const swM1 = sw - 1;
  const shM1 = sh - 1;

  for (let y = 0; y < outH; y++) {
    let numX = h1 * y + h2;
    let numY = h4 * y + h5;
    let den = h7 * y + 1;
    let outIdx = y * outW * 4;

    for (let x = 0; x < outW; x++) {
      const invDen = 1 / den;
      const sx = numX * invDen;
      const sy = numY * invDen;

      const x0 = sx | 0;
      const y0 = sy | 0;

      if (sx < 0 || sy < 0 || x0 >= swM1 || y0 >= shM1) {
        const cx = sx < 0 ? 0 : sx > swM1 ? swM1 : Math.round(sx);
        const cy = sy < 0 ? 0 : sy > shM1 ? shM1 : Math.round(sy);
        const sIdx = (cy * sw + cx) * 4;
        dstPixels[outIdx] = srcPixels[sIdx];
        dstPixels[outIdx + 1] = srcPixels[sIdx + 1];
        dstPixels[outIdx + 2] = srcPixels[sIdx + 2];
        dstPixels[outIdx + 3] = 255;
      } else {
        const fx = sx - x0;
        const fy = sy - y0;
        const ifx = 1 - fx;
        const ify = 1 - fy;
        const w00 = ifx * ify;
        const w10 = fx * ify;
        const w01 = ifx * fy;
        const w11 = fx * fy;

        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;

        dstPixels[outIdx] =
          srcPixels[i00] * w00 +
          srcPixels[i10] * w10 +
          srcPixels[i01] * w01 +
          srcPixels[i11] * w11;
        dstPixels[outIdx + 1] =
          srcPixels[i00 + 1] * w00 +
          srcPixels[i10 + 1] * w10 +
          srcPixels[i01 + 1] * w01 +
          srcPixels[i11 + 1] * w11;
        dstPixels[outIdx + 2] =
          srcPixels[i00 + 2] * w00 +
          srcPixels[i10 + 2] * w10 +
          srcPixels[i01 + 2] * w01 +
          srcPixels[i11 + 2] * w11;
        dstPixels[outIdx + 3] = 255;
      }

      numX += h0;
      numY += h3;
      den += h6;
      outIdx += 4;
    }
  }

  if (filter !== 'original') {
    applyColorFilterFast(dstPixels, filter);
  }
  return dstPixels;
}

function applyColorFilterFast(pixels: Uint8ClampedArray, filter: ScanFilter) {
  const len = pixels.length;
  if (filter === 'magic') {
    for (let i = 0; i < len; i += 4) {
      let r = MAGIC_STRETCH_LUT[pixels[i]];
      let g = MAGIC_STRETCH_LUT[pixels[i + 1]];
      let b = MAGIC_STRETCH_LUT[pixels[i + 2]];

      const avg = (r + g + b) * 0.333333;
      r = avg + (r - avg) * 1.18;
      g = avg + (g - avg) * 1.18;
      b = avg + (b - avg) * 1.18;

      pixels[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      pixels[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      pixels[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  } else if (filter === 'bw') {
    for (let i = 0; i < len; i += 4) {
      const lum = (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) | 0;
      const v = BW_LUT[lum < 0 ? 0 : lum > 255 ? 255 : lum];
      pixels[i] = v;
      pixels[i + 1] = v;
      pixels[i + 2] = v;
    }
  } else if (filter === 'lighten') {
    for (let i = 0; i < len; i += 4) {
      pixels[i] = LIGHTEN_LUT[pixels[i]];
      pixels[i + 1] = LIGHTEN_LUT[pixels[i + 1]];
      pixels[i + 2] = LIGHTEN_LUT[pixels[i + 2]];
    }
  }
}

// Inline Web Worker so heavy perspective warping never blocks the UI thread
let warpWorker: Worker | null | undefined;
let workerJobId = 0;

function getWarpWorker(): Worker | null {
  if (warpWorker !== undefined) return warpWorker;
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    warpWorker = null;
    return null;
  }
  try {
    const workerCode = `
      const MAGIC_STRETCH_LUT = new Uint8Array(256);
      const BW_LUT = new Uint8Array(256);
      const LIGHTEN_LUT = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const stretched = ((i - 22) / 210) * 255;
        MAGIC_STRETCH_LUT[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : Math.round(stretched);
        const norm = i / 255;
        const contrasted = norm < 0.48 ? Math.pow(norm, 1.45) * 220 : 255 - Math.pow(1 - norm, 2.2) * 200;
        BW_LUT[i] = contrasted < 0 ? 0 : contrasted > 255 ? 255 : Math.round(contrasted);
        const lightened = Math.pow(norm, 0.65) * 255;
        LIGHTEN_LUT[i] = lightened < 0 ? 0 : lightened > 255 ? 255 : Math.round(lightened);
      }
      self.onmessage = function(e) {
        const { id, srcBuffer, sw, sh, outW, outH, H, filter } = e.data;
        const srcPixels = new Uint8ClampedArray(srcBuffer);
        const dstPixels = new Uint8ClampedArray(outW * outH * 4);
        const h0 = H[0], h1 = H[1], h2 = H[2], h3 = H[3], h4 = H[4], h5 = H[5], h6 = H[6], h7 = H[7];
        const swM1 = sw - 1, shM1 = sh - 1;
        for (let y = 0; y < outH; y++) {
          let numX = h1 * y + h2;
          let numY = h4 * y + h5;
          let den = h7 * y + 1;
          let outIdx = y * outW * 4;
          for (let x = 0; x < outW; x++) {
            const invDen = 1 / den;
            const sx = numX * invDen;
            const sy = numY * invDen;
            const x0 = sx | 0;
            const y0 = sy | 0;
            if (sx < 0 || sy < 0 || x0 >= swM1 || y0 >= shM1) {
              const cx = sx < 0 ? 0 : sx > swM1 ? swM1 : Math.round(sx);
              const cy = sy < 0 ? 0 : sy > shM1 ? shM1 : Math.round(sy);
              const sIdx = (cy * sw + cx) * 4;
              dstPixels[outIdx] = srcPixels[sIdx];
              dstPixels[outIdx + 1] = srcPixels[sIdx + 1];
              dstPixels[outIdx + 2] = srcPixels[sIdx + 2];
              dstPixels[outIdx + 3] = 255;
            } else {
              const fx = sx - x0, fy = sy - y0;
              const ifx = 1 - fx, ify = 1 - fy;
              const w00 = ifx * ify, w10 = fx * ify, w01 = ifx * fy, w11 = fx * fy;
              const i00 = (y0 * sw + x0) * 4;
              const i10 = i00 + 4;
              const i01 = i00 + sw * 4;
              const i11 = i01 + 4;
              dstPixels[outIdx] = srcPixels[i00]*w00 + srcPixels[i10]*w10 + srcPixels[i01]*w01 + srcPixels[i11]*w11;
              dstPixels[outIdx+1] = srcPixels[i00+1]*w00 + srcPixels[i10+1]*w10 + srcPixels[i01+1]*w01 + srcPixels[i11+1]*w11;
              dstPixels[outIdx+2] = srcPixels[i00+2]*w00 + srcPixels[i10+2]*w10 + srcPixels[i01+2]*w01 + srcPixels[i11+2]*w11;
              dstPixels[outIdx+3] = 255;
            }
            numX += h0; numY += h3; den += h6; outIdx += 4;
          }
        }
        const len = dstPixels.length;
        if (filter === 'magic') {
          for (let i = 0; i < len; i += 4) {
            let r = MAGIC_STRETCH_LUT[dstPixels[i]];
            let g = MAGIC_STRETCH_LUT[dstPixels[i+1]];
            let b = MAGIC_STRETCH_LUT[dstPixels[i+2]];
            const avg = (r + g + b) * 0.333333;
            r = avg + (r - avg) * 1.18;
            g = avg + (g - avg) * 1.18;
            b = avg + (b - avg) * 1.18;
            dstPixels[i] = r < 0 ? 0 : r > 255 ? 255 : r;
            dstPixels[i+1] = g < 0 ? 0 : g > 255 ? 255 : g;
            dstPixels[i+2] = b < 0 ? 0 : b > 255 ? 255 : b;
          }
        } else if (filter === 'bw') {
          for (let i = 0; i < len; i += 4) {
            const lum = (0.299*dstPixels[i] + 0.587*dstPixels[i+1] + 0.114*dstPixels[i+2]) | 0;
            const v = BW_LUT[lum < 0 ? 0 : lum > 255 ? 255 : lum];
            dstPixels[i] = v; dstPixels[i+1] = v; dstPixels[i+2] = v;
          }
        } else if (filter === 'lighten') {
          for (let i = 0; i < len; i += 4) {
            dstPixels[i] = LIGHTEN_LUT[dstPixels[i]];
            dstPixels[i+1] = LIGHTEN_LUT[dstPixels[i+1]];
            dstPixels[i+2] = LIGHTEN_LUT[dstPixels[i+2]];
          }
        }
        self.postMessage({ id, dstBuffer: dstPixels.buffer }, [dstPixels.buffer]);
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    warpWorker = new Worker(URL.createObjectURL(blob));
  } catch {
    warpWorker = null;
  }
  return warpWorker;
}

function runWarpAndFilterInWorker(
  srcPixels: Uint8ClampedArray,
  sw: number,
  sh: number,
  outW: number,
  outH: number,
  H: number[],
  filter: ScanFilter
): Promise<Uint8ClampedArray> {
  const worker = getWarpWorker();
  if (!worker) {
    return Promise.resolve(runWarpAndFilterSync(srcPixels, sw, sh, outW, outH, H, filter));
  }

  return new Promise((resolve) => {
    const id = ++workerJobId;
    const onMessage = (e: MessageEvent<{ id: number; dstBuffer: ArrayBuffer }>) => {
      if (e.data.id !== id) return;
      cleanup();
      resolve(new Uint8ClampedArray(e.data.dstBuffer));
    };
    const onError = () => {
      cleanup();
      warpWorker = null;
      // Fallback if worker fails mid-flight (allocate fresh copy unavailable, so callers only see if transferable failed)
      resolve(new Uint8ClampedArray(outW * outH * 4));
    };
    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage(
      { id, srcBuffer: srcPixels.buffer, sw, sh, outW, outH, H, filter },
      [srcPixels.buffer]
    );
  });
}

export async function applyPerspectiveCropAndFilter(
  imageDataUrl: string,
  quad: Quad,
  filter: ScanFilter,
  rotationDeg = 0,
  maxDim = 1500
): Promise<string> {
  const img = await loadImage(imageDataUrl);

  const rotCanvas = document.createElement('canvas');
  const normRot = ((rotationDeg % 360) + 360) % 360;
  const swapDims = normRot === 90 || normRot === 270;
  rotCanvas.width = swapDims ? img.naturalHeight : img.naturalWidth;
  rotCanvas.height = swapDims ? img.naturalWidth : img.naturalHeight;
  const rctx = rotCanvas.getContext('2d', { willReadFrequently: true });
  if (!rctx) return imageDataUrl;

  rctx.save();
  rctx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rctx.rotate((normRot * Math.PI) / 180);
  rctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  rctx.restore();

  const sw = rotCanvas.width;
  const sh = rotCanvas.height;
  const srcImgData = rctx.getImageData(0, 0, sw, sh);

  const srcPts: [Point, Point, Point, Point] = [
    { x: quad[0].x * sw, y: quad[0].y * sh },
    { x: quad[1].x * sw, y: quad[1].y * sh },
    { x: quad[2].x * sw, y: quad[2].y * sh },
    { x: quad[3].x * sw, y: quad[3].y * sh },
  ];

  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let outW = Math.max(200, Math.round(Math.max(topW, botW)));
  let outH = Math.max(200, Math.round(Math.max(leftH, rightH)));
  if (outW > maxDim || outH > maxDim) {
    const scale = maxDim / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const dstPts: [Point, Point, Point, Point] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = computeHomography(srcPts, dstPts);

  const dstPixels = await runWarpAndFilterInWorker(
    srcImgData.data,
    sw,
    sh,
    outW,
    outH,
    H,
    filter
  );

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  if (!octx) return imageDataUrl;

  const outImgData = new ImageData(new Uint8ClampedArray(dstPixels.buffer as ArrayBuffer), outW, outH);
  octx.putImageData(outImgData, 0, 0);
  return outCanvas.toDataURL('image/jpeg', 0.91);
}

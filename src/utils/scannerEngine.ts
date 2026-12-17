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

// Fast Sobel + luminance contrast document quad detector (safe for 60fps viewfinder)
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

  const W = 160;
  const H = 160;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { quad: DEFAULT_QUAD, confidence: 0 };

  ctx.drawImage(source, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);

  // Convert to grayscale luminance
  const gray = new Float32Array(W * H);
  let meanLum = 0;
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    const lum = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    gray[i] = lum;
    meanLum += lum;
  }
  meanLum /= W * H;

  // Sobel edge magnitude + bright-region score
  const edges = new Float32Array(W * H);
  let maxEdge = 1;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const idx = y * W + x;
      const gx =
        -gray[(y - 1) * W + (x - 1)] +
        gray[(y - 1) * W + (x + 1)] -
        2 * gray[y * W + (x - 1)] +
        2 * gray[y * W + (x + 1)] -
        gray[(y + 1) * W + (x - 1)] +
        gray[(y + 1) * W + (x + 1)];
      const gy =
        -gray[(y - 1) * W + (x - 1)] -
        2 * gray[(y - 1) * W + x] -
        gray[(y - 1) * W + (x + 1)] +
        gray[(y + 1) * W + (x - 1)] +
        2 * gray[(y + 1) * W + x] +
        gray[(y + 1) * W + (x + 1)];
      const mag = Math.hypot(gx, gy);
      edges[idx] = mag;
      if (mag > maxEdge) maxEdge = mag;
    }
  }

  const edgeThreshold = Math.max(38, maxEdge * 0.26);

  // Find extremal corner candidates maximizing (distance from center) among strong edges
  let bestTL = { x: W * 0.1, y: H * 0.1, score: -Infinity };
  let bestTR = { x: W * 0.9, y: H * 0.1, score: -Infinity };
  let bestBR = { x: W * 0.9, y: H * 0.9, score: -Infinity };
  let bestBL = { x: W * 0.1, y: H * 0.9, score: -Infinity };
  let strongEdgeCount = 0;

  const margin = 4;
  for (let y = margin; y < H - margin; y++) {
    for (let x = margin; x < W - margin; x++) {
      const idx = y * W + x;
      const e = edges[idx];
      if (e < edgeThreshold) continue;
      strongEdgeCount++;

      // Weight edge strength with corner projection
      const wBonus = e * 0.25;
      const tlScore = -x - y + wBonus;
      const trScore = x - y + wBonus;
      const brScore = x + y + wBonus;
      const blScore = -x + y + wBonus;

      if (x < W * 0.55 && y < H * 0.55 && tlScore > bestTL.score) {
        bestTL = { x, y, score: tlScore };
      }
      if (x > W * 0.45 && y < H * 0.55 && trScore > bestTR.score) {
        bestTR = { x, y, score: trScore };
      }
      if (x > W * 0.45 && y > H * 0.45 && brScore > bestBR.score) {
        bestBR = { x, y, score: brScore };
      }
      if (x < W * 0.55 && y > H * 0.45 && blScore > bestBL.score) {
        bestBL = { x, y, score: blScore };
      }
    }
  }

  // Fallback if image is very dark or featureless
  if (strongEdgeCount < 45 || meanLum < 12) {
    return { quad: DEFAULT_QUAD, confidence: 0.12 };
  }

  const quad: Quad = [
    { x: clamp(bestTL.x / W, 0.02, 0.48), y: clamp(bestTL.y / H, 0.02, 0.48) },
    { x: clamp(bestTR.x / W, 0.52, 0.98), y: clamp(bestTR.y / H, 0.02, 0.48) },
    { x: clamp(bestBR.x / W, 0.52, 0.98), y: clamp(bestBR.y / H, 0.52, 0.98) },
    { x: clamp(bestBL.x / W, 0.02, 0.48), y: clamp(bestBL.y / H, 0.52, 0.98) },
  ];

  // Compute normalized polygon area using shoelace formula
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

  // Reasonable document fills 18% to 92% of the camera frame
  const areaScore = area >= 0.18 && area <= 0.94 ? 0.6 : 0.2;
  const edgeScore = Math.min(0.4, (strongEdgeCount / 900) * 0.4);
  const confidence = clamp(areaScore + edgeScore, 0, 1);

  return { quad, confidence };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Solves 8x8 linear system for planar homography matrix H mapping dst(x,y) -> src(u,v)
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

  // Gaussian elimination with partial pivoting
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

export async function applyPerspectiveCropAndFilter(
  imageDataUrl: string,
  quad: Quad,
  filter: ScanFilter,
  rotationDeg = 0
): Promise<string> {
  const img = await loadImage(imageDataUrl);

  // First draw rotated source if needed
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
  const srcPixels = srcImgData.data;

  // Source quad in pixel coords
  const srcPts: [Point, Point, Point, Point] = [
    { x: quad[0].x * sw, y: quad[0].y * sh },
    { x: quad[1].x * sw, y: quad[1].y * sh },
    { x: quad[2].x * sw, y: quad[2].y * sh },
    { x: quad[3].x * sw, y: quad[3].y * sh },
  ];

  // Compute output dimensions from quad edge lengths (capped at 1800px for crispness & speed)
  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let outW = Math.max(200, Math.round(Math.max(topW, botW)));
  let outH = Math.max(200, Math.round(Math.max(leftH, rightH)));
  const maxDim = 1600;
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

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!octx) return imageDataUrl;

  const outImgData = octx.createImageData(outW, outH);
  const dstPixels = outImgData.data;

  // Perspective warp with bilinear sampling
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = H[6] * x + H[7] * y + 1;
      const sx = (H[0] * x + H[1] * y + H[2]) / denom;
      const sy = (H[3] * x + H[4] * y + H[5]) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const outIdx = (y * outW + x) * 4;

      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) {
        const cx = clamp(Math.round(sx), 0, sw - 1);
        const cy = clamp(Math.round(sy), 0, sh - 1);
        const sIdx = (cy * sw + cx) * 4;
        dstPixels[outIdx] = srcPixels[sIdx];
        dstPixels[outIdx + 1] = srcPixels[sIdx + 1];
        dstPixels[outIdx + 2] = srcPixels[sIdx + 2];
        dstPixels[outIdx + 3] = 255;
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = ((y0 + 1) * sw + x0) * 4;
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
  }

  // Apply CamScanner enhancement filters
  if (filter !== 'original') {
    applyColorFilter(dstPixels, filter);
  }

  octx.putImageData(outImgData, 0, 0);
  return outCanvas.toDataURL('image/jpeg', 0.92);
}

function applyColorFilter(pixels: Uint8ClampedArray, filter: ScanFilter) {
  if (filter === 'magic') {
    // CamScanner Magic Color: brighten paper whites, boost local contrast & ink vividness
    for (let i = 0; i < pixels.length; i += 4) {
      let r = pixels[i];
      let g = pixels[i + 1];
      let b = pixels[i + 2];

      // Stretch mid-highlights + gentle shadow lift
      r = clamp(((r - 22) / 210) * 255, 0, 255);
      g = clamp(((g - 22) / 210) * 255, 0, 255);
      b = clamp(((b - 22) / 210) * 255, 0, 255);

      // Subtle saturation boost
      const avg = (r + g + b) / 3;
      r = clamp(avg + (r - avg) * 1.18, 0, 255);
      g = clamp(avg + (g - avg) * 1.18, 0, 255);
      b = clamp(avg + (b - avg) * 1.18, 0, 255);

      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
    }
  } else if (filter === 'bw') {
    // High-contrast crisp grayscale document scan
    for (let i = 0; i < pixels.length; i += 4) {
      const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      // S-curve contrast around threshold
      const norm = lum / 255;
      const contrasted = norm < 0.48 ? Math.pow(norm, 1.45) * 220 : 255 - Math.pow(1 - norm, 2.2) * 200;
      const v = clamp(contrasted, 0, 255);
      pixels[i] = v;
      pixels[i + 1] = v;
      pixels[i + 2] = v;
    }
  } else if (filter === 'lighten') {
    // Shadow-lift gamma correction for dim photos
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = clamp(Math.pow(pixels[i] / 255, 0.65) * 255, 0, 255);
      pixels[i + 1] = clamp(Math.pow(pixels[i + 1] / 255, 0.65) * 255, 0, 255);
      pixels[i + 2] = clamp(Math.pow(pixels[i + 2] / 255, 0.65) * 255, 0, 255);
    }
  }
}

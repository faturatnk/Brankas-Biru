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

export const ID_CARD_QUAD: Quad = [
  { x: 0.08, y: 0.29 },
  { x: 0.92, y: 0.29 },
  { x: 0.92, y: 0.71 },
  { x: 0.08, y: 0.71 },
];

export interface DetectionResult {
  quad: Quad;
  confidence: number;
  brightness: number; // 0..255 average scene luminance
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

// Reusable scratch buffers for low-allocation real-time viewfinder detection
const DETECT_MAX_DIM = 220;
let detectCanvas: HTMLCanvasElement | null = null;
let detectCtx: CanvasRenderingContext2D | null = null;

function getDetectCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!detectCanvas) {
    detectCanvas = document.createElement('canvas');
  }
  if (detectCanvas.width !== w) detectCanvas.width = w;
  if (detectCanvas.height !== h) detectCanvas.height = h;
  if (!detectCtx) {
    detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!detectCtx) return null;
  return { canvas: detectCanvas, ctx: detectCtx };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes a center-crop source rectangle that matches `targetRatio` (width/height),
 * keeping live viewfinder overlay, detection, and captured frame 100% aligned.
 */
export function computeCoverCropRect(
  srcW: number,
  srcH: number,
  targetRatio = 3 / 4
): CropRect {
  if (!srcW || !srcH) return { sx: 0, sy: 0, sw: 1, sh: 1 };
  const currentRatio = srcW / srcH;
  if (currentRatio > targetRatio) {
    const sw = Math.round(srcH * targetRatio);
    return { sx: Math.round((srcW - sw) / 2), sy: 0, sw, sh: srcH };
  }
  if (currentRatio < targetRatio) {
    const sh = Math.round(srcW / targetRatio);
    return { sx: 0, sy: Math.round((srcH - sh) / 2), sw: srcW, sh };
  }
  return { sx: 0, sy: 0, sw: srcW, sh: srcH };
}

function medianOf(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

function polygonArea(pts: Point[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function cross2d(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain convex hull */
function convexHull(points: Point[]): Point[] {
  if (points.length <= 3) return points;
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross2d(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross2d(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Order 4 corners strictly clockwise starting at top-left [TL, TR, BR, BL] */
export function orderQuadClockwise(pts: Point[]): Quad {
  const sums = pts.map((p) => p.x + p.y);
  const diffs = pts.map((p) => p.x - p.y);

  let tlIdx = 0;
  let brIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (sums[i] < sums[tlIdx]) tlIdx = i;
    if (sums[i] > sums[brIdx]) brIdx = i;
  }

  let trIdx = 0;
  let blIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (diffs[i] > diffs[trIdx]) trIdx = i;
    if (diffs[i] < diffs[blIdx]) blIdx = i;
  }

  const ordered = [pts[tlIdx], pts[trIdx], pts[brIdx], pts[blIdx]];
  const unique = new Set([tlIdx, trIdx, brIdx, blIdx]);
  if (unique.size < 4) {
    // Fallback centroid angle sort
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const byAngle = [...pts].sort(
      (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
    );
    // Rotate so TL (smallest x+y) is index 0
    let minIdx = 0;
    for (let i = 1; i < byAngle.length; i++) {
      if (byAngle[i].x + byAngle[i].y < byAngle[minIdx].x + byAngle[minIdx].y) minIdx = i;
    }
    return [
      byAngle[minIdx],
      byAngle[(minIdx + 1) % 4],
      byAngle[(minIdx + 2) % 4],
      byAngle[(minIdx + 3) % 4],
    ];
  }
  return ordered as Quad;
}

/**
 * Simplifies a convex hull down to the 4 best quadrilateral corners by
 * iteratively dropping the vertex whose removal loses the smallest area.
 */
function hullToBestQuad(hull: Point[]): Quad | null {
  if (hull.length < 4) return null;
  const pts = [...hull];

  while (pts.length > 4) {
    let minLoss = Infinity;
    let dropIdx = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const triArea = Math.abs(cross2d(prev, curr, next)) * 0.5;
      if (triArea < minLoss) {
        minLoss = triArea;
        dropIdx = i;
      }
    }
    pts.splice(dropIdx, 1);
  }

  return orderQuadClockwise(pts);
}

/** Validate quadrilateral geometry (convex, non-degenerate, sensible area & side ratios) */
function isValidQuad(quad: Quad): boolean {
  const area = polygonArea(quad);
  if (area < 0.08 || area > 0.995) return false;

  // Must be strictly convex (all cross products share same sign)
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const z = cross2d(a, b, c);
    if (Math.abs(z) < 0.002) return false;
    const s = z > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }

  // Every side should be reasonably long
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.14) return false;
  }
  return true;
}

/** Measures average gradient strength strictly along the 4 perimeter segments of `quad` */
function scoreQuadEdgeSupport(
  edges: Float32Array,
  cw: number,
  ch: number,
  quad: Quad,
  edgeThreshold: number
): number {
  let supported = 0;
  let totalSamples = 0;
  const steps = 18;

  for (let s = 0; s < 4; s++) {
    const a = quad[s];
    const b = quad[(s + 1) % 4];
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const fx = (a.x + (b.x - a.x) * t) * (cw - 1);
      const fy = (a.y + (b.y - a.y) * t) * (ch - 1);
      const ix = Math.round(fx);
      const iy = Math.round(fy);

      // Frame border counts as moderate support for tightly-framed scans
      if (ix <= 2 || ix >= cw - 3 || iy <= 2 || iy >= ch - 3) {
        supported += 0.45;
        totalSamples++;
        continue;
      }

      let maxLocal = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = iy + dy;
        if (yy < 0 || yy >= ch) continue;
        const rowOff = yy * cw;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = ix + dx;
          if (xx < 0 || xx >= cw) continue;
          const e = edges[rowOff + xx];
          if (e > maxLocal) maxLocal = e;
        }
      }
      if (maxLocal >= edgeThreshold) supported += 1;
      else if (maxLocal >= edgeThreshold * 0.65) supported += 0.45;
      totalSamples++;
    }
  }

  return totalSamples > 0 ? supported / totalSamples : 0;
}

/** Small outward margin so thin card edges, QR codes, or timestamps never get clipped */
function expandQuadSlightly(quad: Quad, amount = 0.008): Quad {
  const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) * 0.25;
  const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) * 0.25;
  return quad.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return {
      x: clamp(p.x + (dx / len) * amount, 0.01, 0.99),
      y: clamp(p.y + (dy / len) * amount, 0.01, 0.99),
    };
  }) as Quad;
}

/** Find largest 4-connected foreground component using iterative stack BFS */
function findLargestComponentHull(mask: Uint8Array, w: number, h: number): { hull: Point[]; areaRatio: number } | null {
  const total = w * h;
  const visited = new Uint8Array(total);
  const stack = new Int32Array(total);

  let bestSize = 0;
  let bestLabelPts: Point[] = [];
  const minAccepted = Math.round(total * 0.08);

  for (let startIdx = 0; startIdx < total; startIdx++) {
    if (!mask[startIdx] || visited[startIdx]) continue;
    let sp = 0;
    stack[sp++] = startIdx;
    visited[startIdx] = 1;

    let size = 0;
    const boundaryPts: Point[] = [];

    while (sp > 0) {
      const idx = stack[--sp];
      size++;
      const x = idx % w;
      const y = (idx / w) | 0;

      let isBorder = x === 0 || x === w - 1 || y === 0 || y === h - 1;
      if (x > 0) {
        const n = idx - 1;
        if (mask[n]) {
          if (!visited[n]) {
            visited[n] = 1;
            stack[sp++] = n;
          }
        } else isBorder = true;
      }
      if (x < w - 1) {
        const n = idx + 1;
        if (mask[n]) {
          if (!visited[n]) {
            visited[n] = 1;
            stack[sp++] = n;
          }
        } else isBorder = true;
      }
      if (y > 0) {
        const n = idx - w;
        if (mask[n]) {
          if (!visited[n]) {
            visited[n] = 1;
            stack[sp++] = n;
          }
        } else isBorder = true;
      }
      if (y < h - 1) {
        const n = idx + w;
        if (mask[n]) {
          if (!visited[n]) {
            visited[n] = 1;
            stack[sp++] = n;
          }
        } else isBorder = true;
      }

      if (isBorder) {
        boundaryPts.push({ x: x / (w - 1), y: y / (h - 1) });
      }
    }

    if (size > bestSize && size >= minAccepted) {
      bestSize = size;
      bestLabelPts = boundaryPts;
    }
  }

  if (bestSize < minAccepted || bestLabelPts.length < 16) return null;
  const hull = convexHull(bestLabelPts);
  return { hull, areaRatio: bestSize / total };
}

/**
 * Multi-stage document quadrilateral detector:
 * 1. Dual-channel Sobel edges (luminance + RGB chromaticity) for colored ID cards & white paper.
 * 2. Border-ring background segmentation -> largest connected document component -> convex hull -> 4-corner simplification.
 * 3. Outer-to-inner radial ray fallback for cluttered/patterned desks.
 * 4. Scores both candidates strictly by actual perimeter edge support and geometric validity.
 */
export function detectDocumentQuad(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  cropRect?: CropRect
): DetectionResult {
  const fullW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
      ? source.naturalWidth
      : source.width;
  const fullH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
      ? source.naturalHeight
      : source.height;

  if (!fullW || !fullH) {
    return { quad: DEFAULT_QUAD, confidence: 0, brightness: 128 };
  }

  const rect: CropRect = cropRect || { sx: 0, sy: 0, sw: fullW, sh: fullH };
  const scale = Math.min(1, DETECT_MAX_DIM / Math.max(rect.sw, rect.sh));
  const cw = Math.max(48, Math.round(rect.sw * scale));
  const ch = Math.max(48, Math.round(rect.sh * scale));

  const buf = getDetectCanvas(cw, ch);
  if (!buf) return { quad: DEFAULT_QUAD, confidence: 0, brightness: 128 };

  buf.ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, cw, ch);
  const { data } = buf.ctx.getImageData(0, 0, cw, ch);

  const total = cw * ch;
  const gray = new Float32Array(total);
  const smooth = new Float32Array(total);
  const rCh = new Uint8Array(total);
  const gCh = new Uint8Array(total);
  const bCh = new Uint8Array(total);

  let meanLum = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    rCh[i] = r;
    gCh[i] = g;
    bCh[i] = b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    meanLum += lum;
  }
  meanLum /= total;

  if (meanLum < 14) {
    return { quad: DEFAULT_QUAD, confidence: 0.08, brightness: meanLum };
  }

  // Fast 3x3 smoothing to suppress paper grain, desk texture, and camera ISO noise
  for (let y = 1; y < ch - 1; y++) {
    const row = y * cw;
    const prev = row - cw;
    const next = row + cw;
    for (let x = 1; x < cw - 1; x++) {
      const i = row + x;
      smooth[i] =
        (gray[prev + x - 1] + 2 * gray[prev + x] + gray[prev + x + 1] +
          2 * gray[row + x - 1] + 4 * gray[i] + 2 * gray[row + x + 1] +
          gray[next + x - 1] + 2 * gray[next + x] + gray[next + x + 1]) *
        0.0625;
    }
  }

  // Dual-channel Sobel gradient magnitude (luminance + strongest color channel)
  const edges = new Float32Array(total);
  let maxEdge = 1;
  let edgeSum = 0;
  for (let y = 2; y < ch - 2; y++) {
    const row = y * cw;
    const prev = row - cw;
    const next = row + cw;
    for (let x = 2; x < cw - 2; x++) {
      const i = row + x;
      const gxL =
        -smooth[prev + x - 1] + smooth[prev + x + 1] -
        2 * smooth[row + x - 1] + 2 * smooth[row + x + 1] -
        smooth[next + x - 1] + smooth[next + x + 1];
      const gyL =
        -smooth[prev + x - 1] - 2 * smooth[prev + x] - smooth[prev + x + 1] +
        smooth[next + x - 1] + 2 * smooth[next + x] + smooth[next + x + 1];

      // Color gradient helps detect blue KTP / colored certificates on similarly-bright desks
      const gxR = Math.abs(rCh[i + 1] - rCh[i - 1]) * 1.4;
      const gyR = Math.abs(rCh[i + cw] - rCh[i - cw]) * 1.4;
      const gxB = Math.abs(bCh[i + 1] - bCh[i - 1]) * 1.4;
      const gyB = Math.abs(bCh[i + cw] - bCh[i - cw]) * 1.4;
      const colorMag = Math.max(gxR + gyR, gxB + gyB);

      const mag = Math.max(Math.abs(gxL) + Math.abs(gyL), colorMag);
      edges[i] = mag;
      edgeSum += mag;
      if (mag > maxEdge) maxEdge = mag;
    }
  }

  const meanEdge = edgeSum / Math.max(1, (cw - 4) * (ch - 4));
  const edgeThreshold = Math.max(38, Math.min(maxEdge * 0.25, meanEdge * 2.35));

  const candidates: { quad: Quad; score: number; edgeSupport: number }[] = [];

  // Candidate A: Border-ring background color segmentation + Largest Connected Component + Convex Hull
  const bRs: number[] = [];
  const bGs: number[] = [];
  const bBs: number[] = [];
  const bLs: number[] = [];
  const ringStep = Math.max(2, Math.floor(Math.min(cw, ch) / 36));
  const sampleBorder = (x: number, y: number) => {
    const i = y * cw + x;
    bRs.push(rCh[i]);
    bGs.push(gCh[i]);
    bBs.push(bCh[i]);
    bLs.push(gray[i]);
  };
  for (let x = 2; x < cw - 2; x += ringStep) {
    sampleBorder(x, 2);
    sampleBorder(x, ch - 3);
  }
  for (let y = 2; y < ch - 2; y += ringStep) {
    sampleBorder(2, y);
    sampleBorder(cw - 3, y);
  }

  const bgR = medianOf(bRs);
  const bgG = medianOf(bGs);
  const bgB = medianOf(bBs);
  const bgL = medianOf(bLs);

  // Measure background uniformity from MAD (Median Absolute Deviation)
  const bgDevs = bRs.map((r, idx) => Math.abs(r - bgR) + Math.abs(bGs[idx] - bgG) + Math.abs(bBs[idx] - bgB));
  const bgMad = medianOf(bgDevs);

  if (bgMad < 55) {
    const distThresh = Math.max(34, Math.min(92, bgMad * 2.8 + 26));
    const mask = new Uint8Array(total);
    let fgCount = 0;

    for (let y = 1; y < ch - 1; y++) {
      const row = y * cw;
      for (let x = 1; x < cw - 1; x++) {
        const i = row + x;
        const cDist = Math.abs(rCh[i] - bgR) + Math.abs(gCh[i] - bgG) + Math.abs(bCh[i] - bgB);
        const lDiff = Math.abs(gray[i] - bgL);
        if (cDist >= distThresh || lDiff >= distThresh * 0.52) {
          mask[i] = 1;
          fgCount++;
        }
      }
    }

    const fgRatio = fgCount / total;
    if (fgRatio >= 0.08 && fgRatio <= 0.92) {
      // Tiny morphological closing/opening (3x3 majority fill) to bridge thin white borders on paper
      const cleanMask = new Uint8Array(total);
      for (let y = 2; y < ch - 2; y++) {
        const row = y * cw;
        for (let x = 2; x < cw - 2; x++) {
          const i = row + x;
          let sum = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const rr = (y + dy) * cw + x;
            sum += mask[rr - 1] + mask[rr] + mask[rr + 1];
          }
          cleanMask[i] = sum >= 5 ? 1 : 0;
        }
      }

      const comp = findLargestComponentHull(cleanMask, cw, ch);
      if (comp && comp.areaRatio <= 0.91) {
        const q = hullToBestQuad(comp.hull);
        if (q && isValidQuad(q)) {
          const expanded = expandQuadSlightly(q, 0.008);
          const support = scoreQuadEdgeSupport(edges, cw, ch, expanded, edgeThreshold);
          // Bonus for strong clean segmentation area & contrast
          const areaBonus = comp.areaRatio >= 0.16 && comp.areaRatio <= 0.86 ? 0.22 : 0.08;
          candidates.push({
            quad: expanded,
            score: support * 0.78 + areaBonus,
            edgeSupport: support,
          });
        }
      }
    }
  }

  // Candidate B: Outer-to-inner radial edge rays (works even on patterned/cluttered desks)
  const rayPts: Point[] = [];
  const numRays = 20;
  const minMargin = 3;
  const maxDepthX = Math.floor(cw * 0.42);
  const maxDepthY = Math.floor(ch * 0.42);
  const rayThresh = Math.max(44, edgeThreshold * 1.15);

  const pushFirstStrong = (x: number, y: number) => {
    rayPts.push({ x: x / (cw - 1), y: y / (ch - 1) });
  };

  for (let i = 1; i < numRays; i++) {
    const t = i / numRays;
    const rx = Math.round(t * (cw - 1));
    const ry = Math.round(t * (ch - 1));

    // Top -> Down
    for (let y = minMargin; y < maxDepthY; y++) {
      if (edges[y * cw + rx] >= rayThresh && edges[(y + 1) * cw + rx] >= rayThresh * 0.45) {
        pushFirstStrong(rx, y);
        break;
      }
    }
    // Bottom -> Up
    for (let y = ch - 1 - minMargin; y > ch - maxDepthY; y--) {
      if (edges[y * cw + rx] >= rayThresh && edges[(y - 1) * cw + rx] >= rayThresh * 0.45) {
        pushFirstStrong(rx, y);
        break;
      }
    }
    // Left -> Right
    for (let x = minMargin; x < maxDepthX; x++) {
      if (edges[ry * cw + x] >= rayThresh && edges[ry * cw + (x + 1)] >= rayThresh * 0.45) {
        pushFirstStrong(x, ry);
        break;
      }
    }
    // Right -> Left
    for (let x = cw - 1 - minMargin; x > cw - maxDepthX; x--) {
      if (edges[ry * cw + x] >= rayThresh && edges[ry * cw + (x - 1)] >= rayThresh * 0.45) {
        pushFirstStrong(x, ry);
        break;
      }
    }
  }

  if (rayPts.length >= 16) {
    const hull = convexHull(rayPts);
    const q = hullToBestQuad(hull);
    if (q && isValidQuad(q)) {
      const expanded = expandQuadSlightly(q, 0.008);
      const support = scoreQuadEdgeSupport(edges, cw, ch, expanded, edgeThreshold);
      candidates.push({
        quad: expanded,
        score: support * 0.8 + 0.1,
        edgeSupport: support,
      });
    }
  }

  // Pick strongest candidate
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  if (!best || best.edgeSupport < 0.24) {
    return {
      quad: DEFAULT_QUAD,
      confidence: best ? clamp(best.edgeSupport * 0.9, 0.1, 0.42) : 0.12,
      brightness: meanLum,
    };
  }

  const area = polygonArea(best.quad);
  const areaScore = area >= 0.15 && area <= 0.9 ? 0.28 : 0.1;
  const confidence = clamp(best.edgeSupport * 0.72 + areaScore, 0, 1);

  return {
    quad: best.quad,
    confidence,
    brightness: meanLum,
  };
}

/** Smooths consecutive live quad detections with exponential moving average */
export function smoothQuad(prev: Quad, next: Quad, alpha = 0.35): Quad {
  return [
    { x: prev[0].x + (next[0].x - prev[0].x) * alpha, y: prev[0].y + (next[0].y - prev[0].y) * alpha },
    { x: prev[1].x + (next[1].x - prev[1].x) * alpha, y: prev[1].y + (next[1].y - prev[1].y) * alpha },
    { x: prev[2].x + (next[2].x - prev[2].x) * alpha, y: prev[2].y + (next[2].y - prev[2].y) * alpha },
    { x: prev[3].x + (next[3].x - prev[3].x) * alpha, y: prev[3].y + (next[3].y - prev[3].y) * alpha },
  ];
}

/** Rotates normalized quad coordinates 90° clockwise to match a 90° CW canvas rotation */
export function rotateQuadCW90(quad: Quad): Quad {
  const rotated: Point[] = quad.map((p) => ({ x: clamp(1 - p.y, 0.01, 0.99), y: clamp(p.x, 0.01, 0.99) }));
  return orderQuadClockwise(rotated);
}

/** Rotates a data URL image genuinely 90° clockwise (no CSS transform mismatch!) */
export async function rotateImageDataUrlCW90(imageDataUrl: string): Promise<string> {
  const img = await loadImage(imageDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight || img.height;
  canvas.height = img.naturalWidth || img.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageDataUrl;
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.94);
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

/**
 * Document-grade adaptive enhancement filters using fast integral-image illumination flattening:
 * - magic: removes uneven shadows & yellowed paper cast while keeping stamps/photos vivid + subtle sharpen
 * - bw: soft adaptive local thresholding for crisp laser-print black text on pure white paper
 * - lighten: gentle shadow-lift preserving holographic cards & colored certificates
 */
function applyEnhancedScanFilter(pixels: Uint8ClampedArray, w: number, h: number, filter: ScanFilter) {
  if (filter === 'original') return;

  const total = w * h;
  const lum = new Uint8ClampedArray(total);
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    lum[p] = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
  }

  // Downscaled integral image for blazing-fast local illumination map (4x downscale = 16x faster!)
  const ds = Math.max(1, Math.round(Math.max(w, h) / 260));
  const dw = Math.max(8, Math.ceil(w / ds));
  const dh = Math.max(8, Math.ceil(h / ds));
  const dsLum = new Float32Array(dw * dh);
  const dsCount = new Uint16Array(dw * dh);

  for (let y = 0; y < h; y++) {
    const dy = Math.min(dh - 1, (y / ds) | 0);
    const rowOff = y * w;
    const dRow = dy * dw;
    for (let x = 0; x < w; x++) {
      const dx = Math.min(dw - 1, (x / ds) | 0);
      dsLum[dRow + dx] += lum[rowOff + x];
      dsCount[dRow + dx]++;
    }
  }
  for (let i = 0; i < dw * dh; i++) {
    dsLum[i] = dsCount[i] > 0 ? dsLum[i] / dsCount[i] : 220;
  }

  // Build integral table on downscaled illumination grid
  const stride = dw + 1;
  const integral = new Float64Array(stride * (dh + 1));
  for (let y = 1; y <= dh; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * dw;
    const curRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= dw; x++) {
      rowSum += dsLum[srcRow + (x - 1)];
      integral[curRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  const rad = Math.max(6, Math.round(Math.max(dw, dh) / 14));
  const bgMap = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const y1 = Math.max(0, y - rad);
    const y2 = Math.min(dh - 1, y + rad);
    const iY1 = y1 * stride;
    const iY2 = (y2 + 1) * stride;
    for (let x = 0; x < dw; x++) {
      const x1 = Math.max(0, x - rad);
      const x2 = Math.min(dw - 1, x + rad);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[iY2 + (x2 + 1)] - integral[iY1 + (x2 + 1)] - integral[iY2 + x1] + integral[iY1 + x1];
      bgMap[y * dw + x] = Math.max(70, sum / area);
    }
  }

  if (filter === 'bw') {
    // Full-res fine integral image for crisp text thresholding
    const fineStride = w + 1;
    const fineInt = new Float64Array(fineStride * (h + 1));
    for (let y = 1; y <= h; y++) {
      let rowSum = 0;
      const sOff = (y - 1) * w;
      const cOff = y * fineStride;
      const pOff = (y - 1) * fineStride;
      for (let x = 1; x <= w; x++) {
        rowSum += lum[sOff + (x - 1)];
        fineInt[cOff + x] = fineInt[pOff + x] + rowSum;
      }
    }
    const fRad = Math.max(12, Math.round(Math.max(w, h) / 68));
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - fRad);
      const y2 = Math.min(h - 1, y + fRad);
      const iY1 = y1 * fineStride;
      const iY2 = (y2 + 1) * fineStride;
      const rOff = y * w;
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - fRad);
        const x2 = Math.min(w - 1, x + fRad);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const localMean =
          (fineInt[iY2 + (x2 + 1)] - fineInt[iY1 + (x2 + 1)] - fineInt[iY2 + x1] + fineInt[iY1 + x1]) /
          area;
        const diff = localMean - lum[rOff + x];
        // Soft ramp avoids jagged bitmap edges while keeping background pure white
        const v = diff <= 7 ? 255 : diff >= 34 ? 0 : Math.round(255 - ((diff - 7) / 27) * 255);
        const o = (rOff + x) * 4;
        pixels[o] = v;
        pixels[o + 1] = v;
        pixels[o + 2] = v;
      }
    }
    return;
  }

  // Magic Color Pro & Lighten: divide out uneven shadow/yellow cast using local bgMap
  const targetWhite = filter === 'magic' ? 248 : 244;
  const satBoost = filter === 'magic' ? 1.24 : 1.08;
  const strength = filter === 'magic' ? 0.88 : 0.52;

  for (let y = 0; y < h; y++) {
    const fy = (y / h) * (dh - 1);
    const y0 = Math.min(dh - 1, fy | 0);
    const y1 = Math.min(dh - 1, y0 + 1);
    const ty = fy - y0;
    const rowOff = y * w;

    for (let x = 0; x < w; x++) {
      const fx = (x / w) * (dw - 1);
      const x0 = Math.min(dw - 1, fx | 0);
      const x1 = Math.min(dw - 1, x0 + 1);
      const tx = fx - x0;

      const b00 = bgMap[y0 * dw + x0];
      const b10 = bgMap[y0 * dw + x1];
      const b01 = bgMap[y1 * dw + x0];
      const b11 = bgMap[y1 * dw + x1];
      const localBg =
        b00 * (1 - tx) * (1 - ty) +
        b10 * tx * (1 - ty) +
        b01 * (1 - tx) * ty +
        b11 * tx * ty;

      const rawGain = targetWhite / localBg;
      const gain = clamp(1 + (rawGain - 1) * strength, 0.9, 2.25);

      const o = (rowOff + x) * 4;
      let r = pixels[o] * gain;
      let g = pixels[o + 1] * gain;
      let b = pixels[o + 2] * gain;

      if (filter === 'magic') {
        // Gentle S-curve / black-point crush for crisp ink & clean white paper
        r = r > 236 ? 255 : r < 24 ? r * 0.65 : ((r - 24) / 212) * 255;
        g = g > 236 ? 255 : g < 24 ? g * 0.65 : ((g - 24) / 212) * 255;
        b = b > 236 ? 255 : b < 24 ? b * 0.65 : ((b - 24) / 212) * 255;
      }

      // Preserve vivid colors on ID photos, stamps, and signatures without tinting neutral paper
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC - minC > 14) {
        const avg = (r + g + b) * 0.333333;
        r = avg + (r - avg) * satBoost;
        g = avg + (g - avg) * satBoost;
        b = avg + (b - avg) * satBoost;
      }

      pixels[o] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      pixels[o + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      pixels[o + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }
  }

  // Subtle unsharp mask on Magic Color Pro for razor-sharp small text & NIK digits
  if (filter === 'magic' && w >= 120 && h >= 120) {
    const copy = new Uint8ClampedArray(pixels);
    const amount = 0.28;
    for (let y = 1; y < h - 1; y++) {
      const rOff = y * w;
      for (let x = 1; x < w - 1; x++) {
        const o = (rOff + x) * 4;
        const oUp = o - w * 4;
        const oDn = o + w * 4;
        for (let c = 0; c < 3; c++) {
          const center = copy[o + c];
          const blur = (copy[oUp + c] + copy[oDn + c] + copy[o - 4 + c] + copy[o + 4 + c]) * 0.25;
          const val = center + (center - blur) * amount;
          pixels[o + c] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
        }
      }
    }
  }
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

  applyEnhancedScanFilter(dstPixels, outW, outH, filter);
  return dstPixels;
}

export async function applyPerspectiveCropAndFilter(
  imageDataUrl: string,
  quad: Quad,
  filter: ScanFilter,
  rotationDeg = 0,
  maxDim = 1800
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

  const ordered = orderQuadClockwise(quad);
  const srcPts: [Point, Point, Point, Point] = [
    { x: ordered[0].x * sw, y: ordered[0].y * sh },
    { x: ordered[1].x * sw, y: ordered[1].y * sh },
    { x: ordered[2].x * sw, y: ordered[2].y * sh },
    { x: ordered[3].x * sw, y: ordered[3].y * sh },
  ];

  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let outW = Math.max(240, Math.round((topW + botW) * 0.52));
  let outH = Math.max(240, Math.round((leftH + rightH) * 0.52));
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

  // Yield briefly so UI spinner/feedback paints cleanly before processing pixels
  await new Promise<void>((r) => window.requestAnimationFrame(() => r()));

  const dstPixels = runWarpAndFilterSync(srcImgData.data, sw, sh, outW, outH, H, filter);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  if (!octx) return imageDataUrl;

  const outImgData = new ImageData(new Uint8ClampedArray(dstPixels.buffer as ArrayBuffer), outW, outH);
  octx.putImageData(outImgData, 0, 0);
  return outCanvas.toDataURL('image/jpeg', 0.93);
}

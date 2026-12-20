import { useEffect, useState } from 'react';

export type PreviewMode = 'thumb' | 'full';

export interface DocPreviewInfo {
  originalSrc: string;
  displaySrc: string;
  isLandscape: boolean;
  isTrimmed: boolean;
  aspectRatio: number;
  ready: boolean;
}

const MAX_CACHE_ENTRIES = 80;
const MAX_CONCURRENT_JOBS = 2;

const previewCache = new Map<string, DocPreviewInfo>();
const inFlight = new Map<string, Promise<DocPreviewInfo>>();
const jobQueue: (() => void)[] = [];
let activeJobs = 0;

function makeCacheKey(src: string, mode: PreviewMode): string {
  const len = src.length;
  const head = src.slice(0, 48);
  const tail = src.slice(-24);
  return `${mode}:${len}:${head}:${tail}`;
}

function setCache(key: string, info: DocPreviewInfo) {
  if (previewCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = previewCache.keys().next().value;
    if (oldest) previewCache.delete(oldest);
  }
  previewCache.set(key, info);
}

function enqueueTask<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeJobs++;
      // Yield a tick so touch/scroll frames always paint first
      const schedule =
        typeof window !== 'undefined' && 'requestIdleCallback' in window
          ? (cb: () => void) =>
              (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(cb, { timeout: 120 })
          : (cb: () => void) => window.setTimeout(cb, 0);

      schedule(() => {
        fn()
          .then(resolve, reject)
          .finally(() => {
            activeJobs--;
            const next = jobQueue.shift();
            if (next) next();
          });
      });
    };

    if (activeJobs < MAX_CONCURRENT_JOBS) {
      run();
    } else {
      jobQueue.push(run);
    }
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load preview image'));
    img.src = src;
  });
}

function detectUniformMarginCrop(
  img: HTMLImageElement
): { sx: number; sy: number; sw: number; sh: number; shouldTrim: boolean } {
  const natW = img.naturalWidth || 1;
  const natH = img.naturalHeight || 1;
  const full = { sx: 0, sy: 0, sw: natW, sh: natH, shouldTrim: false };

  // Compact sample canvas keeps pixel scan fast on mobile WebView
  const sampleMax = 140;
  const scale = Math.min(1, sampleMax / Math.max(natW, natH));
  const cw = Math.max(16, Math.round(natW * scale));
  const ch = Math.max(16, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return full;

  ctx.drawImage(img, 0, 0, cw, ch);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, cw, ch).data;
  } catch {
    return full;
  }

  const cornerCoords = [
    [1, 1],
    [cw - 2, 1],
    [1, ch - 2],
    [cw - 2, ch - 2],
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let corners = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * cw + cx) * 4;
    if (data[idx + 3] < 20) continue;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum < 228 || spread > 28) return full;
    rSum += r;
    gSum += g;
    bSum += b;
    corners++;
  }
  if (corners < 3) return full;

  const bgR = rSum / corners;
  const bgG = gSum / corners;
  const bgB = bSum / corners;

  const isInk = (x: number, y: number): boolean => {
    const idx = (y * cw + x) * 4;
    if (data[idx + 3] < 20) return false;
    const delta =
      Math.abs(data[idx] - bgR) +
      Math.abs(data[idx + 1] - bgG) +
      Math.abs(data[idx + 2] - bgB);
    return delta > 44;
  };

  const minRowInk = Math.max(2, Math.round(cw * 0.015));
  const minColInk = Math.max(2, Math.round(ch * 0.015));

  let top = 0;
  for (let y = 0; y < ch; y++) {
    let count = 0;
    for (let x = 0; x < cw; x++) {
      if (isInk(x, y) && ++count >= minRowInk) break;
    }
    if (count >= minRowInk) {
      top = y;
      break;
    }
  }

  let bottom = ch - 1;
  for (let y = ch - 1; y >= top; y--) {
    let count = 0;
    for (let x = 0; x < cw; x++) {
      if (isInk(x, y) && ++count >= minRowInk) break;
    }
    if (count >= minRowInk) {
      bottom = y;
      break;
    }
  }

  let left = 0;
  for (let x = 0; x < cw; x++) {
    let count = 0;
    for (let y = top; y <= bottom; y++) {
      if (isInk(x, y) && ++count >= minColInk) break;
    }
    if (count >= minColInk) {
      left = x;
      break;
    }
  }

  let right = cw - 1;
  for (let x = cw - 1; x >= left; x--) {
    let count = 0;
    for (let y = top; y <= bottom; y++) {
      if (isInk(x, y) && ++count >= minColInk) break;
    }
    if (count >= minColInk) {
      right = x;
      break;
    }
  }

  const contentW = right - left + 1;
  const contentH = bottom - top + 1;
  if (contentW < cw * 0.18 || contentH < ch * 0.14) return full;

  const padX = Math.round(contentW * 0.025);
  const padY = Math.round(contentH * 0.025);
  const pLeft = Math.max(0, left - padX);
  const pTop = Math.max(0, top - padY);
  const pRight = Math.min(cw - 1, right + padX);
  const pBottom = Math.min(ch - 1, bottom + padY);

  const trimW = pRight - pLeft + 1;
  const trimH = pBottom - pTop + 1;

  const vMarginRatio = (ch - trimH) / ch;
  const hMarginRatio = (cw - trimW) / cw;
  const areaRemoved = 1 - (trimW * trimH) / (cw * ch);

  if ((vMarginRatio < 0.14 && hMarginRatio < 0.14) || areaRemoved < 0.12) {
    return full;
  }

  return {
    sx: Math.round((pLeft / cw) * natW),
    sy: Math.round((pTop / ch) * natH),
    sw: Math.max(1, Math.round((trimW / cw) * natW)),
    sh: Math.max(1, Math.round((trimH / ch) * natH)),
    shouldTrim: true,
  };
}

export async function analyzeDocumentPreview(
  src: string,
  mode: PreviewMode = 'thumb'
): Promise<DocPreviewInfo> {
  const key = makeCacheKey(src, mode);
  const cached = previewCache.get(key);
  if (cached) return cached;

  const existing = inFlight.get(key);
  if (existing) return existing;

  const runJob = async (): Promise<DocPreviewInfo> => {
    try {
      const img = await loadImage(src);
      const natW = img.naturalWidth || 1;
      const natH = img.naturalHeight || 1;

      const crop = detectUniformMarginCrop(img);
      const effW = crop.shouldTrim ? crop.sw : natW;
      const effH = crop.shouldTrim ? crop.sh : natH;
      const ratio = effW / effH;

      let displaySrc = src;
      const maxOut = mode === 'thumb' ? 560 : 1280;
      const jpegQuality = mode === 'thumb' ? 0.82 : 0.9;

      // Downscale oversized images for thumbnail cards to save decode CPU & memory
      const shouldReencode =
        crop.shouldTrim || (mode === 'thumb' && Math.max(natW, natH) > 720);

      if (shouldReencode) {
        const outScale = Math.min(1, maxOut / Math.max(effW, effH));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = Math.max(1, Math.round(effW * outScale));
        outCanvas.height = Math.max(1, Math.round(effH * outScale));
        const octx = outCanvas.getContext('2d');
        if (octx) {
          octx.fillStyle = '#FFFFFF';
          octx.fillRect(0, 0, outCanvas.width, outCanvas.height);
          octx.drawImage(
            img,
            crop.sx,
            crop.sy,
            crop.sw,
            crop.sh,
            0,
            0,
            outCanvas.width,
            outCanvas.height
          );
          displaySrc = outCanvas.toDataURL('image/jpeg', jpegQuality);
        }
      }

      const info: DocPreviewInfo = {
        originalSrc: src,
        displaySrc,
        isLandscape: ratio >= 1.08,
        isTrimmed: crop.shouldTrim && displaySrc !== src,
        aspectRatio: ratio,
        ready: true,
      };
      setCache(key, info);
      return info;
    } catch {
      return {
        originalSrc: src,
        displaySrc: src,
        isLandscape: false,
        isTrimmed: false,
        aspectRatio: 1,
        ready: true,
      };
    } finally {
      inFlight.delete(key);
    }
  };

  // Run full preview immediately when user taps a document; throttle thumbnails cleanly
  const job = mode === 'full' ? runJob() : enqueueTask(runJob);
  inFlight.set(key, job);
  return job;
}

export function useDocPreview(src?: string, mode: PreviewMode = 'thumb'): DocPreviewInfo {
  const [info, setInfo] = useState<DocPreviewInfo>(() => {
    if (!src) {
      return {
        originalSrc: '',
        displaySrc: '',
        isLandscape: false,
        isTrimmed: false,
        aspectRatio: 1,
        ready: true,
      };
    }
    const cached = previewCache.get(makeCacheKey(src, mode));
    if (cached) return cached;
    return {
      originalSrc: src,
      displaySrc: src,
      isLandscape: false,
      isTrimmed: false,
      aspectRatio: 1,
      ready: false,
    };
  });

  useEffect(() => {
    if (!src) {
      setInfo({
        originalSrc: '',
        displaySrc: '',
        isLandscape: false,
        isTrimmed: false,
        aspectRatio: 1,
        ready: true,
      });
      return;
    }

    const key = makeCacheKey(src, mode);
    const cached = previewCache.get(key);
    if (cached) {
      setInfo((prev) => (prev === cached ? prev : cached));
      return;
    }

    let cancelled = false;
    void analyzeDocumentPreview(src, mode).then((res) => {
      if (!cancelled) setInfo(res);
    });
    return () => {
      cancelled = true;
    };
  }, [src, mode]);

  return info;
}

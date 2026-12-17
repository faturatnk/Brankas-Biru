import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { VaultDocument } from '../types/vault';
import { saveBlobCrossPlatform, saveDataUrlCrossPlatform } from './nativeDownload';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfToolId =
  | 'hub'
  | 'compress_pdf'
  | 'pdf_to_jpg'
  | 'jpg_to_pdf'
  | 'merge_pdf'
  | 'split_pdf'
  | 'organize_pdf'
  | 'watermark_pdf'
  | 'extract_text_pdf';

export interface PdfSourceItem {
  id: string;
  name: string;
  kind: 'pdf' | 'vault_doc' | 'image';
  bytes?: ArrayBuffer;
  pages?: string[];
  pageCount: number;
  sizeBytes: number;
}

export interface RenderedPdfPage {
  pageNumber: number; // 1-indexed
  thumbnailUrl: string;
  rotation: number; // 0, 90, 180, 270
  deleted?: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar'));
    img.src = src;
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  void saveBlobCrossPlatform(blob, filename);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  void saveDataUrlCrossPlatform(dataUrl, filename);
}

/**
 * Convert an array of dataURL image pages (e.g. from VaultDocument) into a real PDF ArrayBuffer
 */
export async function imagesToPdfBytes(
  imageDataUrls: string[],
  opts?: {
    orientation?: 'auto' | 'portrait' | 'landscape';
    pageSize?: 'a4' | 'fit';
    marginMm?: number;
  }
): Promise<Uint8Array> {
  const orientationMode = opts?.orientation || 'auto';
  const pageSize = opts?.pageSize || 'fit';
  const marginMm = opts?.marginMm ?? 0;

  let pdf: jsPDF | null = null;

  for (let i = 0; i < imageDataUrls.length; i++) {
    const src = imageDataUrls[i];
    const img = await loadImage(src);
    const w = img.naturalWidth || 1200;
    const h = img.naturalHeight || 1600;

    // Normalize into clean JPEG via canvas so any PNG/WebP/SVG works seamlessly
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.92);

    const imgLandscape = w > h;
    const orient: 'portrait' | 'landscape' =
      orientationMode === 'auto' ? (imgLandscape ? 'landscape' : 'portrait') : orientationMode;

    if (pageSize === 'fit') {
      const pxMargin = marginMm * 3.5;
      const pageW = w + pxMargin * 2;
      const pageH = h + pxMargin * 2;
      if (!pdf) {
        pdf = new jsPDF({
          orientation: pageW > pageH ? 'landscape' : 'portrait',
          unit: 'px',
          format: [pageW, pageH],
        });
      } else {
        pdf.addPage([pageW, pageH], pageW > pageH ? 'landscape' : 'portrait');
      }
      pdf.addImage(jpegUrl, 'JPEG', pxMargin, pxMargin, w, h);
    } else {
      // Standard A4 in mm (210 x 297)
      const a4W = orient === 'landscape' ? 297 : 210;
      const a4H = orient === 'landscape' ? 210 : 297;
      if (!pdf) {
        pdf = new jsPDF({ orientation: orient, unit: 'mm', format: 'a4' });
      } else {
        pdf.addPage('a4', orient);
      }
      const availW = Math.max(20, a4W - marginMm * 2);
      const availH = Math.max(20, a4H - marginMm * 2);
      const scale = Math.min(availW / w, availH / h);
      const drawW = w * scale;
      const drawH = h * scale;
      const x = (a4W - drawW) / 2;
      const y = (a4H - drawH) / 2;
      pdf.addImage(jpegUrl, 'JPEG', x, y, drawW, drawH);
    }
  }

  if (!pdf) {
    const empty = await PDFDocument.create();
    empty.addPage();
    return empty.save();
  }

  const ab = pdf.output('arraybuffer');
  return new Uint8Array(ab);
}

/**
 * Load a File (PDF) or VaultDocument into a normalized PdfSourceItem
 */
export async function loadPdfSourceFromFile(file: File): Promise<PdfSourceItem> {
  const ab = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: ab.slice(0) }).promise;
  return {
    id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name.replace(/\.pdf$/i, ''),
    kind: 'pdf',
    bytes: ab,
    pageCount: doc.numPages,
    sizeBytes: file.size,
  };
}

export async function loadPdfSourceFromVaultDoc(doc: VaultDocument): Promise<PdfSourceItem> {
  const bytes = await imagesToPdfBytes(doc.pages, { pageSize: 'fit', marginMm: 0 });
  return {
    id: `vault-${doc.id}-${Date.now()}`,
    name: doc.title,
    kind: 'vault_doc',
    bytes: bytes.buffer as ArrayBuffer,
    pages: doc.pages,
    pageCount: doc.pages.length,
    sizeBytes: bytes.byteLength,
  };
}

/**
 * Render thumbnails & metadata for every page of a PDF ArrayBuffer
 */
export async function renderPdfPageThumbnails(
  pdfBytes: ArrayBuffer,
  scale = 0.65,
  maxPages = 60
): Promise<RenderedPdfPage[]> {
  const pdf = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  const count = Math.min(pdf.numPages, maxPages);
  const pages: RenderedPdfPage[] = [];

  for (let p = 1; p <= count; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      pages.push({
        pageNumber: p,
        thumbnailUrl: canvas.toDataURL('image/jpeg', 0.82),
        rotation: 0,
      });
    }
  }
  return pages;
}

/**
 * 1. MERGE PDF (lossless vector merge for PDFs + embedded pages for images)
 */
export async function mergePdfSources(sources: PdfSourceItem[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();

  for (const src of sources) {
    if (src.bytes) {
      const donor = await PDFDocument.load(src.bytes.slice(0), { ignoreEncryption: true });
      const copied = await merged.copyPages(donor, donor.getPageIndices());
      copied.forEach((p) => merged.addPage(p));
    } else if (src.pages && src.pages.length > 0) {
      const subBytes = await imagesToPdfBytes(src.pages, { pageSize: 'fit' });
      const donor = await PDFDocument.load(subBytes);
      const copied = await merged.copyPages(donor, donor.getPageIndices());
      copied.forEach((p) => merged.addPage(p));
    }
  }

  return merged.save();
}

/**
 * Parse page range string like "1-3, 5, 7-8" into sorted unique 1-based page numbers
 */
export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const result = new Set<number>();
  const parts = rangeStr
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [aRaw, bRaw] = part.split('-');
      const a = Math.max(1, parseInt(aRaw, 10) || 1);
      const b = Math.min(totalPages, parseInt(bRaw, 10) || totalPages);
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      for (let i = start; i <= end; i++) result.add(i);
    } else {
      const num = parseInt(part, 10);
      if (num >= 1 && num <= totalPages) result.add(num);
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

/**
 * 2. SPLIT PDF
 */
export async function splitPdfByRange(
  pdfBytes: ArrayBuffer,
  pageNumbersOneBased: number[]
): Promise<Uint8Array> {
  const donor = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const validIndices = pageNumbersOneBased
    .map((p) => p - 1)
    .filter((idx) => idx >= 0 && idx < donor.getPageCount());

  const copied = await out.copyPages(donor, validIndices);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function splitPdfIntoZip(
  pdfBytes: ArrayBuffer,
  baseName: string
): Promise<Blob> {
  const donor = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  const zip = new JSZip();
  const total = donor.getPageCount();

  for (let i = 0; i < total; i++) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(donor, [i]);
    single.addPage(copied);
    const bytes = await single.save();
    zip.file(`${baseName}_hal_${String(i + 1).padStart(2, '0')}.pdf`, bytes);
  }

  return zip.generateAsync({ type: 'blob' });
}

/**
 * 3. COMPRESS PDF (re-encodes pages at calibrated DPI & JPEG quality for real byte savings)
 */
export async function compressPdfBytes(
  pdfBytes: ArrayBuffer,
  level: 'extreme' | 'recommended' | 'light',
  onProgress?: (pct: number) => void
): Promise<{ compressedBytes: Uint8Array; previewPages: string[] }> {
  const preset =
    level === 'extreme'
      ? { scale: 1.05, quality: 0.45 }
      : level === 'recommended'
      ? { scale: 1.4, quality: 0.68 }
      : { scale: 1.85, quality: 0.84 };

  const pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  const total = pdfDoc.numPages;
  let outPdf: jsPDF | null = null;
  const previewPages: string[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: preset.scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const jpegUrl = canvas.toDataURL('image/jpeg', preset.quality);
      previewPages.push(jpegUrl);

      const orient = canvas.width > canvas.height ? 'landscape' : 'portrait';
      if (!outPdf) {
        outPdf = new jsPDF({
          orientation: orient,
          unit: 'px',
          format: [canvas.width, canvas.height],
        });
      } else {
        outPdf.addPage([canvas.width, canvas.height], orient);
      }
      outPdf.addImage(jpegUrl, 'JPEG', 0, 0, canvas.width, canvas.height);
    }
    onProgress?.(Math.round((i / total) * 100));
  }

  if (!outPdf) {
    return { compressedBytes: new Uint8Array(pdfBytes), previewPages };
  }

  return {
    compressedBytes: new Uint8Array(outPdf.output('arraybuffer')),
    previewPages,
  };
}

/**
 * 4. PDF TO JPG (single high-res JPG or multi-page ZIP)
 */
export async function convertPdfToJpgImages(
  pdfBytes: ArrayBuffer,
  pageNumbersOneBased: number[],
  scale = 2.0,
  quality = 0.92,
  onProgress?: (pct: number) => void
): Promise<{ pageNumber: number; dataUrl: string }[]> {
  const pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  const targets = pageNumbersOneBased.filter((n) => n >= 1 && n <= pdfDoc.numPages);
  const results: { pageNumber: number; dataUrl: string }[] = [];

  for (let i = 0; i < targets.length; i++) {
    const num = targets[i];
    const page = await pdfDoc.getPage(num);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      results.push({
        pageNumber: num,
        dataUrl: canvas.toDataURL('image/jpeg', quality),
      });
    }
    onProgress?.(Math.round(((i + 1) / targets.length) * 100));
  }

  return results;
}

export async function createZipFromJpgResults(
  images: { pageNumber: number; dataUrl: string }[],
  baseName: string
): Promise<Blob> {
  const zip = new JSZip();
  for (const item of images) {
    const base64 = item.dataUrl.split(',')[1] || '';
    zip.file(`${baseName}_hal_${String(item.pageNumber).padStart(2, '0')}.jpg`, base64, {
      base64: true,
    });
  }
  return zip.generateAsync({ type: 'blob' });
}

/**
 * 5. ORGANIZE, ROTATE & DELETE PAGES
 */
export async function buildOrganizedPdf(
  pdfBytes: ArrayBuffer,
  plan: { originalPageNumber: number; rotationDelta: number }[]
): Promise<Uint8Array> {
  const donor = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  const out = await PDFDocument.create();

  for (const step of plan) {
    const idx = step.originalPageNumber - 1;
    if (idx < 0 || idx >= donor.getPageCount()) continue;
    const [copied] = await out.copyPages(donor, [idx]);
    const currentDeg = copied.getRotation().angle;
    copied.setRotation(degrees((currentDeg + step.rotationDelta) % 360));
    out.addPage(copied);
  }

  return out.save();
}

/**
 * 6. ADD PAGE NUMBERS & WATERMARK TO PDF
 */
export async function applyNumbersAndWatermarkToPdf(
  pdfBytes: ArrayBuffer,
  opts: {
    addPageNumbers: boolean;
    numberPosition: 'bottom-center' | 'bottom-right' | 'top-right';
    watermarkText: string;
    watermarkOpacity: number;
  }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  const total = pages.length;

  pages.forEach((page, index) => {
    const { width, height } = page.getSize();

    if (opts.watermarkText.trim()) {
      const wm = opts.watermarkText.trim().toUpperCase();
      const fontSize = Math.max(18, Math.min(44, Math.round(width / 14)));
      const textWidth = font.widthOfTextAtSize(wm, fontSize);
      page.drawText(wm, {
        x: Math.max(24, (width - textWidth * 0.78) / 2),
        y: height / 2 - fontSize / 2,
        size: fontSize,
        font,
        color: rgb(0.04, 0.35, 0.79),
        opacity: Math.max(0.08, Math.min(0.6, opts.watermarkOpacity)),
        rotate: degrees(32),
      });
    }

    if (opts.addPageNumbers) {
      const label = `${index + 1} / ${total}`;
      const size = 10.5;
      const labelW = font.widthOfTextAtSize(label, size);
      let x = (width - labelW) / 2;
      let y = 18;
      if (opts.numberPosition === 'bottom-right') {
        x = width - labelW - 24;
        y = 18;
      } else if (opts.numberPosition === 'top-right') {
        x = width - labelW - 24;
        y = height - 26;
      }
      page.drawText(label, {
        x,
        y,
        size,
        font,
        color: rgb(0.2, 0.25, 0.35),
        opacity: 0.85,
      });
    }
  });

  return pdfDoc.save();
}

/**
 * 7. EXTRACT TEXT FROM PDF
 */
export async function extractTextFromPdfBytes(pdfBytes: ArrayBuffer): Promise<string> {
  const pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  const chunks: string[] = [];

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const txt = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (txt) {
      chunks.push(`--- Halaman ${i} ---\n${txt}`);
    }
  }

  return chunks.join('\n\n');
}

/**
 * Convert a PDF ArrayBuffer back to VaultDocument image pages (for saving into Brankas)
 */
export async function renderPdfBytesToVaultPages(
  pdfBytes: ArrayBuffer,
  scale = 1.65,
  quality = 0.88,
  maxPages = 20
): Promise<{ pages: string[]; sizeBytes: number }> {
  const imgs = await convertPdfToJpgImages(
    pdfBytes,
    Array.from({ length: maxPages }, (_, i) => i + 1),
    scale,
    quality
  );
  const pages = imgs.map((x) => x.dataUrl);
  const sizeBytes = pages.reduce((acc, p) => acc + Math.round(p.length * 0.75), 0);
  return { pages, sizeBytes };
}

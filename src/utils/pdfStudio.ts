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
  | 'extract_text_pdf'
  | 'edit_pdf';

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

/**
 * 8. INTERACTIVE EDIT PDF (Crop, Rotate, Add Text, Whiteout & Replace, Highlight, Draw, Shapes, Signature)
 */
export interface PdfCropRect {
  x: number; // 0..1 normalized on visual rotated page
  y: number;
  w: number;
  h: number;
}

export type PdfAnnotationKind =
  | 'text'
  | 'whiteout'
  | 'highlight'
  | 'rect'
  | 'line'
  | 'draw'
  | 'signature';

export interface PdfAnnotation {
  id: string;
  kind: PdfAnnotationKind;
  // Normalized 0..1 bounding box relative to the uncropped rotated visual page
  x: number;
  y: number;
  w: number;
  h: number;
  // Text / whiteout-replace fields
  text?: string;
  fontSize?: number; // PDF pt (approx relative to page width)
  bold?: boolean;
  color?: string; // text/stroke color hex
  fillColor?: string; // background fill hex or 'transparent'
  strokeWidth?: number; // px in 600pt-wide reference
  opacity?: number; // 0..1
  // Freehand draw points in normalized 0..1 page coordinates
  points?: { x: number; y: number }[];
  // Line endpoints in normalized 0..1 page coordinates
  x2?: number;
  y2?: number;
  // Signature transparent PNG dataUrl
  dataUrl?: string;
}

export interface PdfPageEditState {
  pageNumber: number; // 1-indexed original PDF page
  baseRotation: number; // original page rotation from PDF (0/90/180/270)
  rotation: number; // extra clockwise rotation delta (0/90/180/270)
  crop: PdfCropRect;
  annotations: PdfAnnotation[];
}

export const FULL_CROP: PdfCropRect = { x: 0, y: 0, w: 1, h: 1 };

export function isFullCrop(crop: PdfCropRect): boolean {
  return (
    Math.abs(crop.x) < 0.004 &&
    Math.abs(crop.y) < 0.004 &&
    Math.abs(crop.w - 1) < 0.004 &&
    Math.abs(crop.h - 1) < 0.004
  );
}

/**
 * Render a single page of a PDF at the requested visual rotation (0/90/180/270 delta)
 * returning a crisp dataUrl + page dimensions in PDF points.
 */
export async function renderPdfPageForEditor(
  pdfBytes: ArrayBuffer,
  pageNumber: number,
  rotationDelta = 0,
  scale = 1.5
): Promise<{
  dataUrl: string;
  widthPt: number;
  heightPt: number;
  baseRotation: number;
  canvasW: number;
  canvasH: number;
}> {
  const pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  const safeNum = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
  const page = await pdfDoc.getPage(safeNum);
  const baseRotation = ((page.rotate || 0) % 360 + 360) % 360;
  const totalRotation = ((baseRotation + rotationDelta) % 360 + 360) % 360;
  const ptViewport = page.getViewport({ scale: 1, rotation: totalRotation });
  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  }
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    widthPt: ptViewport.width,
    heightPt: ptViewport.height,
    baseRotation,
    canvasW: canvas.width,
    canvasH: canvas.height,
  };
}

/**
 * Draw all annotations cleanly onto a 2D canvas representing the full uncropped rotated page.
 */
export async function drawAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  pageW: number,
  pageH: number,
  widthPt: number,
  annotations: PdfAnnotation[]
): Promise<void> {
  const pxPerPt = pageW / Math.max(1, widthPt);

  for (const ann of annotations) {
    ctx.save();
    const x = ann.x * pageW;
    const y = ann.y * pageH;
    const w = ann.w * pageW;
    const h = ann.h * pageH;
    const stroke = (ann.strokeWidth ?? 2.2) * pxPerPt;

    if (ann.kind === 'whiteout') {
      ctx.fillStyle = ann.fillColor && ann.fillColor !== 'transparent' ? ann.fillColor : '#FFFFFF';
      ctx.fillRect(x, y, w, h);
      if (ann.text && ann.text.trim()) {
        const fontSizePx = Math.max(8, (ann.fontSize ?? 12) * pxPerPt);
        ctx.font = `${ann.bold ? 'bold ' : ''}${fontSizePx}px Helvetica, Arial, sans-serif`;
        ctx.fillStyle = ann.color || '#0F172A';
        ctx.textBaseline = 'top';
        const pad = Math.min(4 * pxPerPt, Math.max(1, Math.min(w, h) * 0.1));
        const lines = wrapTextLines(ctx, ann.text, Math.max(10, w - pad * 2));
        const lineH = fontSizePx * 1.25;
        lines.forEach((line, idx) => {
          ctx.fillText(line, x + pad, y + pad + idx * lineH);
        });
      }
    } else if (ann.kind === 'text') {
      const fontSizePx = Math.max(8, (ann.fontSize ?? 14) * pxPerPt);
      ctx.font = `${ann.bold ? 'bold ' : ''}${fontSizePx}px Helvetica, Arial, sans-serif`;
      const pad = 4 * pxPerPt;
      const lines = wrapTextLines(ctx, ann.text || '', Math.max(20, w - pad * 2));
      const lineH = fontSizePx * 1.28;
      if (ann.fillColor && ann.fillColor !== 'transparent') {
        ctx.fillStyle = ann.fillColor;
        const boxH = Math.max(h, lines.length * lineH + pad * 2);
        ctx.fillRect(x, y, w, boxH);
      }
      ctx.fillStyle = ann.color || '#0F172A';
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, x + pad, y + pad + idx * lineH);
      });
    } else if (ann.kind === 'highlight') {
      ctx.globalAlpha = ann.opacity ?? 0.36;
      ctx.fillStyle = ann.fillColor || '#FACC15';
      ctx.fillRect(x, y, w, h);
    } else if (ann.kind === 'rect') {
      if (ann.fillColor && ann.fillColor !== 'transparent') {
        ctx.fillStyle = ann.fillColor;
        ctx.fillRect(x, y, w, h);
      }
      ctx.strokeStyle = ann.color || '#0284C7';
      ctx.lineWidth = Math.max(1, stroke);
      ctx.strokeRect(x, y, w, h);
    } else if (ann.kind === 'line') {
      const x2 = (ann.x2 ?? ann.x + ann.w) * pageW;
      const y2 = (ann.y2 ?? ann.y + ann.h) * pageH;
      ctx.strokeStyle = ann.color || '#0F172A';
      ctx.lineWidth = Math.max(1, stroke);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (ann.kind === 'draw' && ann.points && ann.points.length > 1) {
      ctx.strokeStyle = ann.color || '#0F172A';
      ctx.lineWidth = Math.max(1.2, stroke);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ann.points[0].x * pageW, ann.points[0].y * pageH);
      for (let i = 1; i < ann.points.length; i++) {
        ctx.lineTo(ann.points[i].x * pageW, ann.points[i].y * pageH);
      }
      ctx.stroke();
    } else if (ann.kind === 'signature' && ann.dataUrl) {
      try {
        const img = await loadImage(ann.dataUrl);
        ctx.drawImage(img, x, y, w, h);
      } catch {
        // Ignore broken signature asset
      }
    }

    ctx.restore();
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = words[0] || '';
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

/**
 * Apply normalized top-left visual crop to a PDF-lib page respecting its effective clockwise rotation.
 */
function applyVisualCropToPdfPage(
  page: ReturnType<PDFDocument['getPage']>,
  crop: PdfCropRect,
  totalRotation: number
): void {
  const box = page.getCropBox() || page.getMediaBox();
  const { x: bx, y: by, width: bw, height: bh } = box;
  const vx = Math.max(0, Math.min(0.95, crop.x));
  const vy = Math.max(0, Math.min(0.95, crop.y));
  const vw = Math.max(0.05, Math.min(1 - vx, crop.w));
  const vh = Math.max(0.05, Math.min(1 - vy, crop.h));
  const rot = ((totalRotation % 360) + 360) % 360;

  let left = bx;
  let bottom = by;
  let width = bw;
  let height = bh;

  if (rot === 0) {
    left = bx + vx * bw;
    bottom = by + (1 - (vy + vh)) * bh;
    width = vw * bw;
    height = vh * bh;
  } else if (rot === 90) {
    left = bx + vy * bw;
    bottom = by + vx * bh;
    width = vh * bw;
    height = vw * bh;
  } else if (rot === 180) {
    left = bx + (1 - (vx + vw)) * bw;
    bottom = by + vy * bh;
    width = vw * bw;
    height = vh * bh;
  } else if (rot === 270) {
    left = bx + (1 - (vy + vh)) * bw;
    bottom = by + (1 - (vx + vw)) * bh;
    width = vh * bw;
    height = vw * bh;
  }

  page.setCropBox(left, bottom, width, height);
  page.setMediaBox(left, bottom, width, height);
}

/**
 * Export edited PDF using hybrid strategy:
 * - Pure untouched/rotate/crop pages are copied losslessly as vector PDF pages
 * - Pages with annotations (text, whiteout, highlight, draw, shapes, signature) are composited at high DPI (2.2x) for 100% WYSIWYG accuracy across Unicode & rotations
 */
export async function exportEditedPdfBytes(
  pdfBytes: ArrayBuffer,
  pageEdits: PdfPageEditState[],
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  const donor = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  let pdfJsDoc: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']> | null = null;

  const ensurePdfJs = async () => {
    if (!pdfJsDoc) {
      pdfJsDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
    }
    return pdfJsDoc;
  };

  const total = pageEdits.length;
  for (let i = 0; i < total; i++) {
    const edit = pageEdits[i];
    const hasCrop = !isFullCrop(edit.crop);
    const hasAnnotations = edit.annotations.length > 0;
    const idx = edit.pageNumber - 1;
    const donorRotation =
      idx >= 0 && idx < donor.getPageCount()
        ? donor.getPage(idx).getRotation().angle
        : edit.baseRotation;
    const totalRotation = ((donorRotation + edit.rotation) % 360 + 360) % 360;

    if (!hasAnnotations) {
      if (idx >= 0 && idx < donor.getPageCount()) {
        const [copied] = await out.copyPages(donor, [idx]);
        if (edit.rotation % 360 !== 0) {
          copied.setRotation(degrees(totalRotation));
        }
        if (hasCrop) {
          applyVisualCropToPdfPage(copied, edit.crop, totalRotation);
        }
        out.addPage(copied);
      }
    } else {
      const doc = await ensurePdfJs();
      const page = await doc.getPage(edit.pageNumber);
      const exportScale = 2.2;
      const ptViewport = page.getViewport({ scale: 1, rotation: totalRotation });
      const viewport = page.getViewport({ scale: exportScale, rotation: totalRotation });

      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = Math.max(1, Math.round(viewport.width));
      baseCanvas.height = Math.max(1, Math.round(viewport.height));
      const baseCtx = baseCanvas.getContext('2d');
      if (baseCtx) {
        baseCtx.fillStyle = '#FFFFFF';
        baseCtx.fillRect(0, 0, baseCanvas.width, baseCanvas.height);
        await page.render({ canvas: baseCanvas, canvasContext: baseCtx, viewport }).promise;
        await drawAnnotationsOnCanvas(
          baseCtx,
          baseCanvas.width,
          baseCanvas.height,
          ptViewport.width,
          edit.annotations
        );
      }

      const cropX = hasCrop ? Math.max(0, Math.min(0.95, edit.crop.x)) : 0;
      const cropY = hasCrop ? Math.max(0, Math.min(0.95, edit.crop.y)) : 0;
      const cropW = hasCrop ? Math.max(0.05, Math.min(1 - cropX, edit.crop.w)) : 1;
      const cropH = hasCrop ? Math.max(0.05, Math.min(1 - cropY, edit.crop.h)) : 1;

      const outCanvas = document.createElement('canvas');
      const sx = Math.round(cropX * baseCanvas.width);
      const sy = Math.round(cropY * baseCanvas.height);
      const sw = Math.max(1, Math.round(cropW * baseCanvas.width));
      const sh = Math.max(1, Math.round(cropH * baseCanvas.height));
      outCanvas.width = sw;
      outCanvas.height = sh;
      const outCtx = outCanvas.getContext('2d');
      if (outCtx) {
        outCtx.fillStyle = '#FFFFFF';
        outCtx.fillRect(0, 0, sw, sh);
        outCtx.drawImage(baseCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      }

      const jpegDataUrl = outCanvas.toDataURL('image/jpeg', 0.92);
      const embedded = await out.embedJpg(jpegDataUrl);
      const targetW = ptViewport.width * cropW;
      const targetH = ptViewport.height * cropH;
      const newPage = out.addPage([targetW, targetH]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: targetW, height: targetH });
    }

    onProgress?.(Math.round(((i + 1) / Math.max(1, total)) * 100));
  }

  return out.save();
}

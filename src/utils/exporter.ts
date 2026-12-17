import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { VaultDocument } from '../types/vault';
import {
  saveBlobCrossPlatform,
  saveDataUrlCrossPlatform,
  savePdfCrossPlatform,
} from './nativeDownload';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar dokumen'));
    img.src = src;
  });
}

export async function renderPageWithWatermark(
  dataUrl: string,
  watermarkText?: string,
  quality = 0.92
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1200;
  canvas.height = img.naturalHeight || 800;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl, width: canvas.width, height: canvas.height };

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  if (watermarkText && watermarkText.trim().length > 0) {
    const text = watermarkText.trim().toUpperCase();
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(-Math.PI / 6);
    const fontSize = Math.max(18, Math.round(canvas.width / 22));
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(10, 88, 202, 0.24)';
    ctx.textAlign = 'center';

    const stepY = fontSize * 3.2;
    const stepX = Math.max(260, text.length * fontSize * 0.72);
    for (let y = -canvas.height; y < canvas.height; y += stepY) {
      for (let x = -canvas.width; x < canvas.width; x += stepX) {
        ctx.fillText(text, x, y);
      }
    }
    ctx.restore();
  }

  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function downloadDocumentAsJPG(
  doc: VaultDocument,
  pageIndex = 0,
  watermarkText?: string
): Promise<void> {
  const pageSrc = doc.pages[pageIndex] || doc.pages[0];
  if (!pageSrc) return;

  const rendered = await renderPageWithWatermark(pageSrc, watermarkText, 0.94);
  const safeName = doc.title.replace(/[^a-zA-Z0-9_-]/g, '_');
  const suffix = doc.pages.length > 1 ? `_hal${pageIndex + 1}` : '';
  await saveDataUrlCrossPlatform(rendered.dataUrl, `${safeName}${suffix}.jpg`);
}

export async function downloadDocumentAsPDF(
  doc: VaultDocument,
  watermarkText?: string
): Promise<void> {
  if (!doc.pages.length) return;
  await mergeDocumentsToPDF([doc], doc.title, watermarkText);
}

export async function mergeDocumentsToPDF(
  docs: VaultDocument[],
  outputTitle: string,
  watermarkText?: string
): Promise<void> {
  const allPages: string[] = [];
  for (const d of docs) {
    for (const p of d.pages) {
      allPages.push(p);
    }
  }
  if (allPages.length === 0) return;

  let pdf: jsPDF | null = null;

  for (let i = 0; i < allPages.length; i++) {
    const rendered = await renderPageWithWatermark(allPages[i], watermarkText, 0.9);
    const isLandscape = rendered.width > rendered.height;
    const orientation = isLandscape ? 'landscape' : 'portrait';

    if (!pdf) {
      pdf = new jsPDF({
        orientation,
        unit: 'px',
        format: [rendered.width, rendered.height],
      });
    } else {
      pdf.addPage([rendered.width, rendered.height], orientation);
    }

    pdf.addImage(rendered.dataUrl, 'JPEG', 0, 0, rendered.width, rendered.height);
  }

  if (pdf) {
    const safeName = outputTitle.replace(/[^a-zA-Z0-9_-]/g, '_');
    await savePdfCrossPlatform(pdf, `${safeName}.pdf`);
  }
}

export async function compressImageDataUrl(
  dataUrl: string,
  quality = 0.65,
  maxDimension = 1400
): Promise<{ dataUrl: string; sizeBytes: number }> {
  const img = await loadImage(dataUrl);
  let w = img.naturalWidth || 1000;
  let h = img.naturalHeight || 1000;

  if (w > maxDimension || h > maxDimension) {
    const ratio = Math.min(maxDimension / w, maxDimension / h);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl, sizeBytes: Math.round(dataUrl.length * 0.75) };

  ctx.drawImage(img, 0, 0, w, h);
  const out = canvas.toDataURL('image/jpeg', quality);
  return {
    dataUrl: out,
    sizeBytes: Math.round(out.length * 0.75),
  };
}

export async function generateLetterPDF(opts: {
  title: string;
  recipient: string;
  body: string;
  senderName: string;
  senderNik: string;
  senderAddress: string;
  signatureDataUrl?: string;
}): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(opts.title.toUpperCase(), 20, 26);

  pdf.setDrawColor(10, 88, 202);
  pdf.setLineWidth(0.5);
  pdf.line(20, 30, 190, 30);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  pdf.text(`Tanggal: ${dateStr}`, 20, 40);
  pdf.text(`Kepada Yth: ${opts.recipient}`, 20, 48);

  const lines = pdf.splitTextToSize(opts.body, 170);
  pdf.text(lines, 20, 62);

  const footerY = Math.min(240, 75 + lines.length * 6);
  pdf.text('Hormat saya,', 135, footerY);

  if (opts.signatureDataUrl) {
    pdf.addImage(opts.signatureDataUrl, 'PNG', 132, footerY + 4, 42, 18);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.text(opts.senderName, 135, footerY + 28);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(`NIK: ${opts.senderNik}`, 135, footerY + 34);

  const safeName = opts.title.replace(/[^a-zA-Z0-9_-]/g, '_');
  await savePdfCrossPlatform(pdf, `${safeName}.pdf`);
}

export async function exportPasFoto(
  dataUrl: string,
  sizeLabel: '3x4' | '4x6',
  bgColorHex: string,
  format: 'jpg' | 'pdf'
): Promise<void> {
  const img = await loadImage(dataUrl);
  const w = sizeLabel === '3x4' ? 600 : 800;
  const h = sizeLabel === '3x4' ? 800 : 1200;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = bgColorHex;
  ctx.fillRect(0, 0, w, h);

  // Center-cover crop
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  ctx.drawImage(img, (w - drawW) / 2, (h - drawH) / 2, drawW, drawH);

  const outUrl = canvas.toDataURL('image/jpeg', 0.95);
  if (format === 'jpg') {
    await saveDataUrlCrossPlatform(outUrl, `PasFoto_${sizeLabel}.jpg`);
  } else {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });
    const mmW = sizeLabel === '3x4' ? 30 : 40;
    const mmH = sizeLabel === '3x4' ? 40 : 60;
    // Place 4 copies neatly on A4 sheet for easy printing
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        pdf.addImage(outUrl, 'JPEG', 20 + col * (mmW + 10), 25 + row * (mmH + 10), mmW, mmH);
      }
    }
    await savePdfCrossPlatform(pdf, `PasFoto_Cetak_${sizeLabel}.pdf`);
  }
}

function sanitizeFilename(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Dokumen';
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function exportDocumentsToZip(
  docs: VaultDocument[],
  options: {
    format: 'pdf' | 'jpg' | 'both';
    archiveName?: string;
    onProgress?: (pct: number) => void;
  }
): Promise<number> {
  if (docs.length === 0) return 0;
  const zip = new JSZip();
  const usedBaseNames = new Map<string, number>();

  for (let idx = 0; idx < docs.length; idx++) {
    const doc = docs[idx];
    if (!doc.pages.length) continue;

    const rawBase = sanitizeFilename(doc.title);
    const seen = (usedBaseNames.get(rawBase) || 0) + 1;
    usedBaseNames.set(rawBase, seen);
    const baseName = seen > 1 ? `${rawBase}_${seen}` : rawBase;

    if (options.format === 'pdf' || options.format === 'both') {
      let pdf: jsPDF | null = null;
      for (let pIdx = 0; pIdx < doc.pages.length; pIdx++) {
        const rendered = await renderPageWithWatermark(doc.pages[pIdx], undefined, 0.9);
        const isLandscape = rendered.width > rendered.height;
        const orientation = isLandscape ? 'landscape' : 'portrait';
        if (!pdf) {
          pdf = new jsPDF({
            orientation,
            unit: 'px',
            format: [rendered.width, rendered.height],
          });
        } else {
          pdf.addPage([rendered.width, rendered.height], orientation);
        }
        pdf.addImage(rendered.dataUrl, 'JPEG', 0, 0, rendered.width, rendered.height);
      }
      if (pdf) {
        const pdfArrayBuffer = pdf.output('arraybuffer');
        const folderPath = options.format === 'both' ? `PDF/${baseName}.pdf` : `${baseName}.pdf`;
        zip.file(folderPath, pdfArrayBuffer);
      }
    }

    if (options.format === 'jpg' || options.format === 'both') {
      for (let pIdx = 0; pIdx < doc.pages.length; pIdx++) {
        const rendered = await renderPageWithWatermark(doc.pages[pIdx], undefined, 0.94);
        const suffix = doc.pages.length > 1 ? `_hal${pIdx + 1}` : '';
        const folderPath =
          options.format === 'both' ? `JPG/${baseName}${suffix}.jpg` : `${baseName}${suffix}.jpg`;
        zip.file(folderPath, dataUrlToUint8Array(rendered.dataUrl));
      }
    }

    options.onProgress?.(Math.round(((idx + 1) / docs.length) * 85));
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  options.onProgress?.(100);

  const zipName = sanitizeFilename(
    options.archiveName || `Arsip_BrankasBiru_${new Date().toISOString().slice(0, 10)}`
  );
  await saveBlobCrossPlatform(blob, `${zipName}.zip`);
  return docs.length;
}


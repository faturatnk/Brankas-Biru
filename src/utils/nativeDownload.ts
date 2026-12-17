import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { jsPDF } from 'jspdf';

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'BrankasBiru_File';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal mengonversi berkas ke base64'));
    reader.readAsDataURL(blob);
  });
}

async function saveBase64OnNative(base64Data: string, filename: string): Promise<void> {
  const safeName = sanitizeFileName(filename);
  const written = await Filesystem.writeFile({
    path: safeName,
    data: base64Data,
    directory: Directory.Cache,
  });

  await Share.share({
    title: safeName,
    url: written.uri,
    dialogTitle: 'Simpan atau Bagikan Berkas',
  });
}

export async function saveBlobCrossPlatform(blob: Blob, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(blob);
    await saveBase64OnNative(base64, filename);
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveDataUrlCrossPlatform(dataUrl: string, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    await saveBase64OnNative(base64, filename);
    return;
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function savePdfCrossPlatform(pdf: jsPDF, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const blob = pdf.output('blob');
    await saveBlobCrossPlatform(blob, filename);
    return;
  }
  pdf.save(filename);
}

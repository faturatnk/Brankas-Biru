import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Download,
  Droplets,
  FileImage,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Hash,
  Images,
  Layers,
  Minimize2,
  PenLine,
  RotateCcw,
  RotateCw,
  ScanText,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Upload,
  Vault,
  X,
} from 'lucide-react';
import { AppLanguage, FamilyMember, VaultDocument } from '../types/vault';
import { CustomSelect } from './CustomSelect';
import { ModalPortal } from './ModalPortal';
import { PdfEditorCanvas } from './PdfEditorCanvas';
import { readDocumentOCR } from '../utils/ocrReader';
import {
  applyNumbersAndWatermarkToPdf,
  buildOrganizedPdf,
  compressPdfBytes,
  convertPdfToJpgImages,
  createZipFromJpgResults,
  exportEditedPdfBytes,
  extractTextFromPdfBytes,
  formatFileSize,
  FULL_CROP,
  imagesToPdfBytes,
  loadPdfSourceFromFile,
  loadPdfSourceFromVaultDoc,
  mergePdfSources,
  parsePageRange,
  PdfPageEditState,
  PdfSourceItem,
  PdfToolId,
  RenderedPdfPage,
  renderPdfBytesToVaultPages,
  renderPdfPageThumbnails,
  splitPdfByRange,
  splitPdfIntoZip,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from '../utils/pdfStudio';

interface PdfStudioModalProps {
  initialTool: PdfToolId;
  documents: VaultDocument[];
  members: FamilyMember[];
  lang: AppLanguage;
  onClose: () => void;
  onSaveToVault: (doc: VaultDocument) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface ToolDefinition {
  id: Exclude<PdfToolId, 'hub'>;
  titleId: string;
  titleEn: string;
  descId: string;
  descEn: string;
  icon: React.FC<{ className?: string }>;
  accentClass: string;
}

export const PDF_TOOLS_CATALOG: ToolDefinition[] = [
  {
    id: 'edit_pdf',
    titleId: 'Edit PDF',
    titleEn: 'Edit PDF',
    descId: 'Crop, putar, tambah teks, tutup & ganti teks, highlight, coret, dan tanda tangan.',
    descEn: 'Crop, rotate, add/replace text, highlight, draw, shapes, and sign.',
    icon: PenLine,
    accentClass: 'bg-sky-600/15 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'compress_pdf',
    titleId: 'Kompres PDF',
    titleEn: 'Compress PDF',
    descId: 'Kecilkan ukuran file PDF tanpa merusak keterbacaan.',
    descEn: 'Shrink PDF file size while keeping pages readable.',
    icon: Minimize2,
    accentClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'pdf_to_jpg',
    titleId: 'PDF ke JPG',
    titleEn: 'PDF to JPG',
    descId: 'Ubah setiap halaman PDF menjadi gambar JPG resolusi tinggi.',
    descEn: 'Convert PDF pages into crisp JPG images or ZIP.',
    icon: FileImage,
    accentClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  {
    id: 'jpg_to_pdf',
    titleId: 'JPG ke PDF',
    titleEn: 'JPG to PDF',
    descId: 'Gabungkan foto KTP, ijazah, atau gambar jadi 1 file PDF rapi.',
    descEn: 'Turn JPG/PNG images into a formatted PDF document.',
    icon: Images,
    accentClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  {
    id: 'merge_pdf',
    titleId: 'Gabung PDF',
    titleEn: 'Merge PDF',
    descId: 'Satukan beberapa file PDF atau berkas brankas sesuai urutan.',
    descEn: 'Combine multiple PDFs or vault documents in order.',
    icon: Layers,
    accentClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
  },
  {
    id: 'split_pdf',
    titleId: 'Pisah PDF',
    titleEn: 'Split PDF',
    descId: 'Ambil halaman tertentu atau pisah tiap halaman jadi PDF terpisah.',
    descEn: 'Extract page ranges or split each page to separate PDFs.',
    icon: Scissors,
    accentClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
  },
  {
    id: 'organize_pdf',
    titleId: 'Atur & Putar PDF',
    titleEn: 'Organize & Rotate',
    descId: 'Putar halaman miring, ubah urutan, atau hapus halaman tak perlu.',
    descEn: 'Rotate, reorder, or remove unwanted PDF pages.',
    icon: SlidersHorizontal,
    accentClass: 'bg-sky-600/15 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'watermark_pdf',
    titleId: 'Nomor & Watermark',
    titleEn: 'Numbers & Watermark',
    descId: 'Beri nomor halaman otomatis dan watermark keamanan di PDF.',
    descEn: 'Stamp page numbers and diagonal security watermarks.',
    icon: Droplets,
    accentClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  {
    id: 'extract_text_pdf',
    titleId: 'Ekstrak Teks PDF',
    titleEn: 'Extract PDF Text',
    descId: 'Salin isi teks PDF atau jalankan OCR lokal pada scan dokumen.',
    descEn: 'Extract embedded text or run local OCR on scanned pages.',
    icon: ScanText,
    accentClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
];

export const PdfStudioModal: React.FC<PdfStudioModalProps> = ({
  initialTool,
  documents,
  members,
  lang,
  onClose,
  onSaveToVault,
  onNotify,
}) => {
  const activeDocs = documents.filter((d) => !d.deletedAt);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTool, setActiveTool] = useState<PdfToolId>(initialTool);
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Shared loaded sources
  const [sources, setSources] = useState<PdfSourceItem[]>([]);
  const [imageItems, setImageItems] = useState<{ id: string; name: string; dataUrl: string; sizeBytes: number }[]>([]);
  const [pageThumbs, setPageThumbs] = useState<RenderedPdfPage[]>([]);

  // Tool-specific options & results
  const [outputName, setOutputName] = useState('Dokumen_BrankasBiru');
  const [resultPdfBytes, setResultPdfBytes] = useState<Uint8Array | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    originalBytes?: number;
    finalBytes?: number;
    note: string;
  } | null>(null);

  // Compress options
  const [compressLevel, setCompressLevel] = useState<'extreme' | 'recommended' | 'light'>('recommended');

  // PDF to JPG options
  const [jpgQualityScale, setJpgQualityScale] = useState<1.5 | 2.2>(2.2);
  const [selectedJpgPages, setSelectedJpgPages] = useState<number[]>([]);
  const [jpgResults, setJpgResults] = useState<{ pageNumber: number; dataUrl: string }[]>([]);

  // JPG to PDF options
  const [jpgOrientation, setJpgOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [jpgPageSize, setJpgPageSize] = useState<'a4' | 'fit'>('a4');
  const [jpgMarginMm, setJpgMarginMm] = useState<0 | 8 | 16>(8);

  // Split PDF options
  const [splitMode, setSplitMode] = useState<'range' | 'all_zip'>('range');
  const [splitRangeText, setSplitRangeText] = useState('1');

  // Organize PDF state
  const [organizedPages, setOrganizedPages] = useState<RenderedPdfPage[]>([]);

  // Watermark & Page Numbers options
  const [addPageNumbers, setAddPageNumbers] = useState(true);
  const [numberPosition, setNumberPosition] = useState<'bottom-center' | 'bottom-right' | 'top-right'>('bottom-center');
  const [watermarkText, setWatermarkText] = useState('UNTUK VERIFIKASI RESMI');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.24);

  // Extract Text state
  const [extractedText, setExtractedText] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  // Interactive Edit PDF state
  const [pdfEdits, setPdfEdits] = useState<PdfPageEditState[]>([]);

  const resetToolWorkspace = () => {
    setSources([]);
    setImageItems([]);
    setPageThumbs([]);
    setOrganizedPages([]);
    setPdfEdits([]);
    setResultPdfBytes(null);
    setResultSummary(null);
    setJpgResults([]);
    setSelectedJpgPages([]);
    setExtractedText('');
    setErrorMsg('');
    setProgressPct(null);
    setShowVaultPicker(false);
  };

  const switchTool = (tool: PdfToolId) => {
    resetToolWorkspace();
    setActiveTool(tool);
  };

  // Initialize edit_pdf page states whenever a source PDF is loaded
  useEffect(() => {
    const singleSource = sources[0];
    if (activeTool !== 'edit_pdf' || !singleSource?.bytes) return;
    setPdfEdits(
      Array.from({ length: singleSource.pageCount }, (_, i) => ({
        pageNumber: i + 1,
        baseRotation: 0,
        rotation: 0,
        crop: { ...FULL_CROP },
        annotations: [],
      }))
    );
  }, [activeTool, sources]);

  // Load page thumbnails whenever single-PDF tools receive a source
  useEffect(() => {
    const singleSource = sources[0];
    if (!singleSource?.bytes) return;
    if (
      activeTool === 'pdf_to_jpg' ||
      activeTool === 'split_pdf' ||
      activeTool === 'organize_pdf'
    ) {
      let cancelled = false;
      renderPdfPageThumbnails(singleSource.bytes, 0.55, 50)
        .then((thumbs) => {
          if (cancelled) return;
          setPageThumbs(thumbs);
          setOrganizedPages(thumbs);
          setSelectedJpgPages(thumbs.map((t) => t.pageNumber));
          setSplitRangeText(thumbs.length > 1 ? `1-${Math.min(2, thumbs.length)}` : '1');
        })
        .catch(() => {
          if (!cancelled) setErrorMsg(lang === 'id' ? 'Gagal membaca halaman PDF.' : 'Failed to load PDF pages.');
        });
      return () => {
        cancelled = true;
      };
    }
  }, [activeTool, lang, sources]);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg('');
    setIsBusy(true);
    setResultPdfBytes(null);
    setResultSummary(null);
    setJpgResults([]);

    try {
      if (activeTool === 'jpg_to_pdf') {
        const added: { id: string; name: string; dataUrl: string; sizeBytes: number }[] = [];
        for (const f of Array.from(files)) {
          if (!f.type.startsWith('image/')) continue;
          const url = await new Promise<string>((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result as string);
            r.readAsDataURL(f);
          });
          added.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            dataUrl: url,
            sizeBytes: f.size,
          });
        }
        if (added.length === 0) {
          setErrorMsg(lang === 'id' ? 'Pilih file gambar JPG atau PNG.' : 'Please pick JPG or PNG images.');
        } else {
          setImageItems((prev) => [...prev, ...added]);
          if (imageItems.length === 0) {
            setOutputName(added[0].name.replace(/\.[^.]+$/, '') + '_PDF');
          }
        }
      } else if (activeTool === 'merge_pdf') {
        const loaded: PdfSourceItem[] = [];
        for (const f of Array.from(files)) {
          if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
            loaded.push(await loadPdfSourceFromFile(f));
          } else if (f.type.startsWith('image/')) {
            const url = await new Promise<string>((resolve) => {
              const r = new FileReader();
              r.onload = () => resolve(r.result as string);
              r.readAsDataURL(f);
            });
            loaded.push({
              id: `imgsrc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              name: f.name.replace(/\.[^.]+$/, ''),
              kind: 'image',
              pages: [url],
              pageCount: 1,
              sizeBytes: f.size,
            });
          }
        }
        setSources((prev) => [...prev, ...loaded]);
        if (sources.length === 0 && loaded[0]) {
          setOutputName(`${loaded[0].name}_Gabungan`);
        }
      } else {
        // Single-PDF tools
        const file = files[0];
        if (!(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
          setErrorMsg(lang === 'id' ? 'Harap pilih file berformat PDF.' : 'Please choose a PDF file.');
        } else {
          const item = await loadPdfSourceFromFile(file);
          setSources([item]);
          setOutputName(item.name);
        }
      }
    } catch {
      setErrorMsg(lang === 'id' ? 'File PDF tidak dapat dibaca atau rusak.' : 'Could not read PDF file.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePickVaultDoc = async (doc: VaultDocument) => {
    setErrorMsg('');
    setIsBusy(true);
    setResultPdfBytes(null);
    setResultSummary(null);
    setJpgResults([]);
    setShowVaultPicker(false);

    try {
      if (activeTool === 'jpg_to_pdf') {
        const items = doc.pages.map((p, idx) => ({
          id: `vimg-${doc.id}-${idx}-${Date.now()}`,
          name: `${doc.title}_hal${idx + 1}.jpg`,
          dataUrl: p,
          sizeBytes: Math.round(p.length * 0.75),
        }));
        setImageItems((prev) => [...prev, ...items]);
        if (imageItems.length === 0) setOutputName(`${doc.title}_PDF`);
      } else if (activeTool === 'merge_pdf') {
        const src = await loadPdfSourceFromVaultDoc(doc);
        setSources((prev) => [...prev, src]);
        if (sources.length === 0) setOutputName(`${doc.title}_Gabungan`);
      } else {
        const src = await loadPdfSourceFromVaultDoc(doc);
        setSources([src]);
        setOutputName(doc.title);
      }
    } catch {
      setErrorMsg(lang === 'id' ? 'Gagal memuat dokumen dari Brankas.' : 'Failed to load vault doc.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveResultToVault = async () => {
    if (!resultPdfBytes) return;
    setIsBusy(true);
    try {
      const { pages, sizeBytes } = await renderPdfBytesToVaultPages(
        resultPdfBytes.buffer as ArrayBuffer,
        1.6,
        0.88,
        20
      );
      if (pages.length === 0) return;
      const now = new Date().toISOString();
      const newDoc: VaultDocument = {
        id: `doc-${Date.now()}`,
        title: outputName.trim() || 'Hasil_Edit_PDF',
        category: 'lainnya',
        docNumber: '',
        ownerId: members[0]?.id || 'member-primary',
        pages,
        mimeType: 'image/jpeg',
        fileSizeBytes: sizeBytes,
        notes: lang === 'id' ? 'Dibuat dari Studio PDF BrankasBiru' : 'Created in PDF Studio',
        createdAt: now,
        updatedAt: now,
      };
      await onSaveToVault(newDoc);
      onNotify(lang === 'id' ? `${newDoc.title} disimpan ke Brankas` : `${newDoc.title} saved to Vault`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunAction = async () => {
    setErrorMsg('');
    setIsBusy(true);
    setProgressPct(0);

    try {
      const primary = sources[0];

      if (activeTool === 'compress_pdf') {
        if (!primary?.bytes) return;
        const { compressedBytes } = await compressPdfBytes(
          primary.bytes,
          compressLevel,
          setProgressPct
        );
        const orig = primary.sizeBytes;
        const next = compressedBytes.byteLength;
        const savedPct = orig > 0 ? Math.max(0, Math.round(((orig - next) / orig) * 100)) : 0;
        setResultPdfBytes(compressedBytes);
        setResultSummary({
          originalBytes: orig,
          finalBytes: next,
          note:
            lang === 'id'
              ? `Ukuran turun dari ${formatFileSize(orig)} menjadi ${formatFileSize(next)} (hemat ${savedPct}%)`
              : `Reduced from ${formatFileSize(orig)} to ${formatFileSize(next)} (${savedPct}% saved)`,
        });
      } else if (activeTool === 'pdf_to_jpg') {
        if (!primary?.bytes) return;
        const targets = selectedJpgPages.length > 0 ? selectedJpgPages : [1];
        const imgs = await convertPdfToJpgImages(
          primary.bytes,
          targets,
          jpgQualityScale,
          0.92,
          setProgressPct
        );
        setJpgResults(imgs);
        if (imgs.length === 1) {
          triggerDataUrlDownload(imgs[0].dataUrl, `${outputName || 'Dokumen'}_hal${imgs[0].pageNumber}.jpg`);
          onNotify(lang === 'id' ? 'Gambar JPG berhasil diunduh' : 'JPG image downloaded');
        } else if (imgs.length > 1) {
          const zipBlob = await createZipFromJpgResults(imgs, outputName || 'PDF_ke_JPG');
          triggerBlobDownload(zipBlob, `${outputName || 'PDF_ke_JPG'}_JPG.zip`);
          onNotify(lang === 'id' ? `${imgs.length} gambar JPG diunduh sebagai ZIP` : 'JPG ZIP downloaded');
        }
      } else if (activeTool === 'jpg_to_pdf') {
        if (imageItems.length === 0) return;
        const bytes = await imagesToPdfBytes(
          imageItems.map((i) => i.dataUrl),
          {
            orientation: jpgOrientation,
            pageSize: jpgPageSize,
            marginMm: jpgMarginMm,
          }
        );
        setResultPdfBytes(bytes);
        setResultSummary({
          finalBytes: bytes.byteLength,
          note:
            lang === 'id'
              ? `${imageItems.length} gambar berhasil dikonversi ke PDF (${formatFileSize(bytes.byteLength)})`
              : `${imageItems.length} images converted to PDF (${formatFileSize(bytes.byteLength)})`,
        });
      } else if (activeTool === 'merge_pdf') {
        if (sources.length < 1) return;
        const bytes = await mergePdfSources(sources);
        const totalPages = sources.reduce((acc, s) => acc + s.pageCount, 0);
        setResultPdfBytes(bytes);
        setResultSummary({
          finalBytes: bytes.byteLength,
          note:
            lang === 'id'
              ? `${sources.length} file (${totalPages} halaman) berhasil digabung (${formatFileSize(bytes.byteLength)})`
              : `${sources.length} files (${totalPages} pages) merged`,
        });
      } else if (activeTool === 'split_pdf') {
        if (!primary?.bytes) return;
        if (splitMode === 'all_zip') {
          const zipBlob = await splitPdfIntoZip(primary.bytes, outputName || 'Pisah_PDF');
          triggerBlobDownload(zipBlob, `${outputName || 'Pisah_PDF'}_Halaman.zip`);
          onNotify(lang === 'id' ? 'Semua halaman dipisah & diunduh (.zip)' : 'Split pages downloaded (.zip)');
        } else {
          const picked = parsePageRange(splitRangeText, primary.pageCount);
          if (picked.length === 0) {
            setErrorMsg(lang === 'id' ? 'Rentang halaman tidak valid.' : 'Invalid page range.');
            return;
          }
          const bytes = await splitPdfByRange(primary.bytes, picked);
          setResultPdfBytes(bytes);
          setResultSummary({
            finalBytes: bytes.byteLength,
            note:
              lang === 'id'
                ? `${picked.length} halaman terpilih berhasil diekstrak (${formatFileSize(bytes.byteLength)})`
                : `${picked.length} selected pages extracted`,
          });
        }
      } else if (activeTool === 'organize_pdf') {
        if (!primary?.bytes || organizedPages.length === 0) return;
        const plan = organizedPages.map((p) => ({
          originalPageNumber: p.pageNumber,
          rotationDelta: p.rotation,
        }));
        const bytes = await buildOrganizedPdf(primary.bytes, plan);
        setResultPdfBytes(bytes);
        setResultSummary({
          finalBytes: bytes.byteLength,
          note:
            lang === 'id'
              ? `Susunan ${organizedPages.length} halaman diperbarui (${formatFileSize(bytes.byteLength)})`
              : `Updated ${organizedPages.length} pages`,
        });
      } else if (activeTool === 'watermark_pdf') {
        if (!primary?.bytes) return;
        const bytes = await applyNumbersAndWatermarkToPdf(primary.bytes, {
          addPageNumbers,
          numberPosition,
          watermarkText,
          watermarkOpacity,
        });
        setResultPdfBytes(bytes);
        setResultSummary({
          finalBytes: bytes.byteLength,
          note:
            lang === 'id'
              ? `Nomor halaman & watermark diterapkan (${formatFileSize(bytes.byteLength)})`
              : `Page numbers & watermark applied`,
        });
      } else if (activeTool === 'edit_pdf') {
        if (!primary?.bytes || pdfEdits.length === 0) return;
        const bytes = await exportEditedPdfBytes(primary.bytes, pdfEdits, setProgressPct);
        setResultPdfBytes(bytes);
        setResultSummary({
          finalBytes: bytes.byteLength,
          note:
            lang === 'id'
              ? `PDF berhasil diedit (${pdfEdits.length} halaman, ${formatFileSize(bytes.byteLength)})`
              : `PDF edited (${pdfEdits.length} pages, ${formatFileSize(bytes.byteLength)})`,
        });
      } else if (activeTool === 'extract_text_pdf') {
        if (!primary?.bytes) return;
        const txt = await extractTextFromPdfBytes(primary.bytes);
        if (txt.trim()) {
          setExtractedText(txt);
        } else {
          // Run local OCR fallback on first 2 rendered pages if scanned image PDF
          const imgs = await convertPdfToJpgImages(primary.bytes, [1], 1.8, 0.9);
          if (imgs[0]) {
            const ocr = await readDocumentOCR(imgs[0].dataUrl, setProgressPct);
            setExtractedText(
              ocr.rawText ||
                (lang === 'id'
                  ? 'PDF berupa gambar tanpa teks terbaca.'
                  : 'No readable text found in PDF.')
            );
          }
        }
      }
    } catch {
      setErrorMsg(lang === 'id' ? 'Terjadi kendala saat memproses PDF.' : 'Failed to process PDF.');
    } finally {
      setIsBusy(false);
      setProgressPct(null);
    }
  };

  const activeCatalogMeta = PDF_TOOLS_CATALOG.find((t) => t.id === activeTool);

  const acceptAttr =
    activeTool === 'jpg_to_pdf'
      ? 'image/*'
      : activeTool === 'merge_pdf'
      ? 'application/pdf,.pdf,image/*'
      : 'application/pdf,.pdf';

  const allowMultipleFiles = activeTool === 'jpg_to_pdf' || activeTool === 'merge_pdf';

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
      >
        <motion.div
          initial={{ y: 20, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 20, opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden"
        >
        {/* Top Studio Bar */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeTool !== 'hub' && (
              <button
                type="button"
                onClick={() => switchTool('hub')}
                aria-label="Kembali ke daftar alat PDF"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-sky-500/15 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug break-words">
                {activeTool === 'hub'
                  ? lang === 'id'
                    ? 'Studio Edit & Konversi PDF'
                    : 'PDF Edit & Convert Studio'
                  : lang === 'id'
                  ? activeCatalogMeta?.titleId
                  : activeCatalogMeta?.titleEn}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                {activeTool === 'hub'
                  ? lang === 'id'
                    ? 'Semua alat olah PDF berjalan offline & privat langsung di perangkat Anda.'
                    : 'All PDF tools run 100% offline directly on your device.'
                  : lang === 'id'
                  ? activeCatalogMeta?.descId
                  : activeCatalogMeta?.descEn}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTool === 'hub' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {PDF_TOOLS_CATALOG.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => switchTool(tool.id)}
                    className="softglass rounded-2xl p-4 text-left hover:bg-white dark:hover:bg-slate-800/80 active:scale-[0.98] transition-all flex flex-col gap-3 group"
                  >
                    <div
                      className={`h-11 w-11 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105 ${tool.accentClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? tool.titleId : tool.titleEn}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {lang === 'id' ? tool.descId : tool.descEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Quick Tool Switcher Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {PDF_TOOLS_CATALOG.map((t) => {
                  const active = t.id === activeTool;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => switchTool(t.id)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-sky-500/15'
                      }`}
                    >
                      {lang === 'id' ? t.titleId : t.titleEn}
                    </button>
                  );
                })}
              </div>

              {/* Dual Source Selector: File Manager + Pick from Brankas */}
              <input
                ref={fileInputRef}
                type="file"
                accept={acceptAttr}
                multiple={allowMultipleFiles}
                className="hidden"
                onChange={(e) => {
                  handleFileUpload(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[64px] rounded-2xl border-2 border-dashed border-sky-400/70 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 px-4 py-3 flex items-center gap-3 text-left transition-colors"
                >
                  <div className="h-10 w-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {activeTool === 'jpg_to_pdf'
                        ? lang === 'id'
                          ? 'Pilih Foto dari File Manager'
                          : 'Pick Photos from Files'
                        : lang === 'id'
                        ? 'Pilih PDF dari File Manager'
                        : 'Pick PDF from Files'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {allowMultipleFiles
                        ? lang === 'id'
                          ? 'Bisa pilih beberapa file sekaligus'
                          : 'Multiple files supported'
                        : lang === 'id'
                        ? 'Format .pdf diproses lokal offline'
                        : 'Processed locally offline'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setShowVaultPicker((v) => !v)}
                  className="min-h-[64px] rounded-2xl softglass hover:bg-white dark:hover:bg-slate-800 px-4 py-3 flex items-center gap-3 text-left transition-colors"
                >
                  <div className="h-10 w-10 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                    <Vault className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {lang === 'id' ? 'Ambil dari Brankas Dokumen' : 'Pick from Vault'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {activeDocs.length} {lang === 'id' ? 'berkas tersedia' : 'documents available'}
                    </div>
                  </div>
                </button>
              </div>

              {/* Vault Document Inline Picker */}
              {showVaultPicker && (
                <div className="rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {lang === 'id' ? 'Pilih dokumen dari Brankas:' : 'Select vault document:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowVaultPicker(false)}
                      className="text-xs text-sky-700 dark:text-sky-400 font-semibold"
                    >
                      {lang === 'id' ? 'Tutup' : 'Close'}
                    </button>
                  </div>
                  {activeDocs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      {lang === 'id' ? 'Belum ada dokumen di brankas.' : 'No documents in vault.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                      {activeDocs.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handlePickVaultDoc(doc)}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 border border-slate-200/70 dark:border-slate-700 text-left transition-colors"
                        >
                          <div className="h-10 w-10 rounded-lg bg-sky-50 dark:bg-slate-900 p-0.5 flex items-center justify-center shrink-0">
                            <img
                              src={doc.pages[0]}
                              alt={doc.title}
                              className="max-h-full max-w-full object-contain rounded"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug break-words">
                              {doc.title}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {doc.pages.length} {lang === 'id' ? 'hal' : 'pages'} ·{' '}
                              {formatFileSize(doc.fileSizeBytes)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Loaded Files Summary for Merge PDF */}
              {activeTool === 'merge_pdf' && sources.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {sources.length} {lang === 'id' ? 'file siap digabung' : 'files ready'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSources([])}
                      className="text-xs font-semibold text-rose-600"
                    >
                      {lang === 'id' ? 'Kosongkan' : 'Clear'}
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {sources.map((src, idx) => (
                      <div
                        key={src.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="h-7 w-7 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug break-words">
                              {src.name}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {src.pageCount} hal · {formatFileSize(src.sizeBytes)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setSources((prev) => {
                                const copy = [...prev];
                                [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                return copy;
                              })
                            }
                            className="h-8 w-8 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === sources.length - 1}
                            onClick={() =>
                              setSources((prev) => {
                                const copy = [...prev];
                                [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                return copy;
                              })
                            }
                            className="h-8 w-8 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSources((prev) => prev.filter((s) => s.id !== src.id))}
                            className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Loaded Images List for JPG to PDF */}
              {activeTool === 'jpg_to_pdf' && imageItems.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {imageItems.length} {lang === 'id' ? 'gambar dipilih' : 'images selected'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setImageItems([])}
                      className="text-xs font-semibold text-rose-600"
                    >
                      {lang === 'id' ? 'Hapus Semua' : 'Clear All'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1">
                    {imageItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 p-2 flex flex-col gap-1.5"
                      >
                        <div className="h-24 rounded-xl bg-sky-50 dark:bg-slate-900 p-1 flex items-center justify-center overflow-hidden">
                          <img
                            src={item.dataUrl}
                            alt={item.name}
                            className="max-h-full max-w-full object-contain rounded"
                          />
                        </div>
                        <div className="text-[11px] font-semibold truncate text-slate-800 dark:text-slate-200">
                          {idx + 1}. {item.name}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setImageItems((prev) => {
                                const c = [...prev];
                                [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                                return c;
                              })
                            }
                            className="h-7 flex-1 rounded-lg bg-slate-200/70 dark:bg-slate-700 text-[11px] flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === imageItems.length - 1}
                            onClick={() =>
                              setImageItems((prev) => {
                                const c = [...prev];
                                [c[idx + 1], c[idx]] = [c[idx], c[idx + 1]];
                                return c;
                              })
                            }
                            className="h-7 flex-1 rounded-lg bg-slate-200/70 dark:bg-slate-700 text-[11px] flex items-center justify-center disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setImageItems((prev) => prev.filter((x) => x.id !== item.id))}
                            className="h-7 w-7 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* JPG to PDF Layout Settings */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Orientasi
                      </label>
                      <CustomSelect
                        value={jpgOrientation}
                        onChange={(val) =>
                          setJpgOrientation(val as 'auto' | 'portrait' | 'landscape')
                        }
                        title="Orientasi Halaman"
                        options={[
                          { value: 'auto', label: 'Otomatis' },
                          { value: 'portrait', label: 'Potret' },
                          { value: 'landscape', label: 'Lanskap' },
                        ]}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Ukuran Halaman
                      </label>
                      <CustomSelect
                        value={jpgPageSize}
                        onChange={(val) => setJpgPageSize(val as 'a4' | 'fit')}
                        title="Ukuran Halaman"
                        options={[
                          { value: 'a4', label: 'A4 Standar' },
                          { value: 'fit', label: 'Pas Sesuai Gambar' },
                        ]}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Margin
                      </label>
                      <CustomSelect
                        value={String(jpgMarginMm)}
                        onChange={(val) => setJpgMarginMm(Number(val) as 0 | 8 | 16)}
                        title="Margin Halaman"
                        options={[
                          { value: '0', label: 'Tanpa Margin' },
                          { value: '8', label: 'Margin Kecil' },
                          { value: '16', label: 'Margin Sedang' },
                        ]}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Single PDF Source Info + Tool-Specific Controls */}
              {activeTool !== 'merge_pdf' && activeTool !== 'jpg_to_pdf' && sources[0] && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {sources[0].name}.pdf
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {sources[0].pageCount} {lang === 'id' ? 'halaman' : 'pages'} ·{' '}
                          {formatFileSize(sources[0].sizeBytes)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={resetToolWorkspace}
                      className="text-xs font-semibold text-rose-600 px-2.5 py-1.5 rounded-xl hover:bg-rose-500/10 shrink-0"
                    >
                      {lang === 'id' ? 'Ganti' : 'Change'}
                    </button>
                  </div>

                  {/* COMPRESS PDF OPTIONS */}
                  {activeTool === 'compress_pdf' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        {
                          id: 'extreme' as const,
                          title: 'Kompresi Ekstrem',
                          sub: 'Ukuran paling kecil · kualitas rendah',
                        },
                        {
                          id: 'recommended' as const,
                          title: 'Rekomendasi',
                          sub: 'Tajam & ukuran jauh lebih hemat',
                        },
                        {
                          id: 'light' as const,
                          title: 'Kompresi Ringan',
                          sub: 'Kualitas tinggi · hemat moderat',
                        },
                      ].map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setCompressLevel(lvl.id)}
                          className={`p-3 rounded-2xl border text-left transition-all ${
                            compressLevel === lvl.id
                              ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                              : 'bg-white/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold">{lvl.title}</div>
                          <div
                            className={`mt-0.5 text-[11px] leading-snug ${
                              compressLevel === lvl.id
                                ? 'text-sky-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {lvl.sub}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* PDF TO JPG OPTIONS */}
                  {activeTool === 'pdf_to_jpg' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedJpgPages(
                                selectedJpgPages.length === pageThumbs.length
                                  ? []
                                  : pageThumbs.map((t) => t.pageNumber)
                              )
                            }
                            className="min-h-[36px] px-3 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-xs font-semibold"
                          >
                            {selectedJpgPages.length === pageThumbs.length
                              ? 'Batal Pilih Semua'
                              : 'Pilih Semua Halaman'}
                          </button>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {selectedJpgPages.length}/{pageThumbs.length} dipilih
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setJpgQualityScale(1.5)}
                            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold ${
                              jpgQualityScale === 1.5
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200/70 dark:bg-slate-800'
                            }`}
                          >
                            Standar
                          </button>
                          <button
                            type="button"
                            onClick={() => setJpgQualityScale(2.2)}
                            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold ${
                              jpgQualityScale === 2.2
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200/70 dark:bg-slate-800'
                            }`}
                          >
                            Tinggi (HD)
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-56 overflow-y-auto p-1">
                        {pageThumbs.map((thumb) => {
                          const checked = selectedJpgPages.includes(thumb.pageNumber);
                          return (
                            <button
                              key={thumb.pageNumber}
                              type="button"
                              onClick={() =>
                                setSelectedJpgPages((prev) =>
                                  checked
                                    ? prev.filter((n) => n !== thumb.pageNumber)
                                    : [...prev, thumb.pageNumber].sort((a, b) => a - b)
                                )
                              }
                              className={`relative rounded-xl p-1.5 border transition-all text-center ${
                                checked
                                  ? 'border-sky-600 bg-sky-500/10 ring-2 ring-sky-500/30'
                                  : 'border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-800/60 opacity-70'
                              }`}
                            >
                              <img
                                src={thumb.thumbnailUrl}
                                alt={`Hal ${thumb.pageNumber}`}
                                className="h-24 w-full object-contain rounded bg-white"
                              />
                              <div className="mt-1 text-[11px] font-semibold tabular-nums">
                                Hal {thumb.pageNumber}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {jpgResults.length > 0 && (
                        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3 space-y-2">
                          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            {lang === 'id'
                              ? 'Unduh Ulang Halaman JPG Satuan:'
                              : 'Download Individual JPGs:'}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {jpgResults.map((res) => (
                              <button
                                key={res.pageNumber}
                                type="button"
                                onClick={() =>
                                  triggerDataUrlDownload(
                                    res.dataUrl,
                                    `${outputName || 'Dokumen'}_hal${res.pageNumber}.jpg`
                                  )
                                }
                                className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 tabular-nums"
                              >
                                <Download className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Hal {res.pageNumber}.jpg</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* SPLIT PDF OPTIONS */}
                  {activeTool === 'split_pdf' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSplitMode('range')}
                          className={`p-3 rounded-2xl border text-left ${
                            splitMode === 'range'
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold">Ambil Rentang Halaman</div>
                          <div className="text-[11px] opacity-85">Misal: 1-3, 5</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSplitMode('all_zip')}
                          className={`p-3 rounded-2xl border text-left ${
                            splitMode === 'all_zip'
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold">Pisah Tiap Halaman</div>
                          <div className="text-[11px] opacity-85">Unduh semua (.zip)</div>
                        </button>
                      </div>

                      {splitMode === 'range' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Halaman yang ingin diambil (1 – {sources[0].pageCount})
                          </label>
                          <input
                            type="text"
                            value={splitRangeText}
                            onChange={(e) => setSplitRangeText(e.target.value)}
                            placeholder="Contoh: 1-2, 4"
                            className="w-full min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* ORGANIZE & ROTATE PDF */}
                  {activeTool === 'organize_pdf' && organizedPages.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-64 overflow-y-auto p-1">
                      {organizedPages.map((pg, idx) => (
                        <div
                          key={`${pg.pageNumber}-${idx}`}
                          className="rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 p-2 flex flex-col gap-2"
                        >
                          <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-900 p-1 flex items-center justify-center overflow-hidden">
                            <img
                              src={pg.thumbnailUrl}
                              alt={`Hal ${pg.pageNumber}`}
                              style={{ transform: `rotate(${pg.rotation}deg)` }}
                              className="max-h-full max-w-full object-contain transition-transform duration-200"
                            />
                          </div>
                          <div className="text-[11px] font-bold text-center tabular-nums">
                            Hal {pg.pageNumber} ({pg.rotation}°)
                          </div>
                          <div className="grid grid-cols-4 gap-1">
                            <button
                              type="button"
                              title="Putar Kiri"
                              onClick={() =>
                                setOrganizedPages((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, rotation: (item.rotation + 270) % 360 }
                                      : item
                                  )
                                )
                              }
                              className="h-7 rounded-lg bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title="Putar Kanan"
                              onClick={() =>
                                setOrganizedPages((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, rotation: (item.rotation + 90) % 360 }
                                      : item
                                  )
                                )
                              }
                              className="h-7 rounded-lg bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center"
                            >
                              <RotateCw className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title="Geser Maju"
                              disabled={idx === 0}
                              onClick={() =>
                                setOrganizedPages((prev) => {
                                  const c = [...prev];
                                  [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                                  return c;
                                })
                              }
                              className="h-7 rounded-lg bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title="Hapus Halaman"
                              disabled={organizedPages.length <= 1}
                              onClick={() =>
                                setOrganizedPages((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="h-7 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center disabled:opacity-30"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* WATERMARK & PAGE NUMBERS */}
                  {activeTool === 'watermark_pdf' && (
                    <div className="space-y-3 rounded-2xl bg-white/70 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 p-3.5">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-xs font-bold flex items-center gap-2">
                          <Hash className="w-4 h-4 text-sky-600" />
                          <span>Tambahkan Nomor Halaman (1 / N)</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={addPageNumbers}
                          onChange={(e) => setAddPageNumbers(e.target.checked)}
                          className="rounded text-sky-600"
                        />
                      </label>

                      {addPageNumbers && (
                        <CustomSelect
                          value={numberPosition}
                          onChange={(val) =>
                            setNumberPosition(
                              val as 'bottom-center' | 'bottom-right' | 'top-right'
                            )
                          }
                          title="Posisi Nomor Halaman"
                          options={[
                            { value: 'bottom-center', label: 'Posisi: Bawah Tengah' },
                            { value: 'bottom-right', label: 'Posisi: Bawah Kanan' },
                            { value: 'top-right', label: 'Posisi: Atas Kanan' },
                          ]}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                        />
                      )}

                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700 space-y-2">
                        <label className="block text-xs font-bold">
                          Teks Watermark (kosongkan jika tidak perlu)
                        </label>
                        <input
                          type="text"
                          value={watermarkText}
                          onChange={(e) => setWatermarkText(e.target.value)}
                          placeholder="UNTUK VERIFIKASI LAMARAN"
                          className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Transparansi Watermark</span>
                          <span className="tabular-nums">{Math.round(watermarkOpacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={0.5}
                          step={0.05}
                          value={watermarkOpacity}
                          onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                          className="w-full accent-sky-600"
                        />
                      </div>
                    </div>
                  )}

                  {/* EXTRACT TEXT OUTPUT */}
                  {activeTool === 'extract_text_pdf' && extractedText && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Teks Hasil Ekstraksi
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(extractedText);
                              setCopiedText(true);
                              onNotify('Teks disalin ke papan klip');
                              setTimeout(() => setCopiedText(false), 1800);
                            }}
                            className="min-h-[34px] px-3 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center gap-1"
                          >
                            {copiedText ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>Salin</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
                              triggerBlobDownload(blob, `${outputName || 'Ekstrak_Teks'}.txt`);
                            }}
                            className="min-h-[34px] px-3 rounded-xl bg-sky-600 text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh .TXT</span>
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={7}
                        readOnly
                        value={extractedText}
                        className="w-full p-3 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs leading-relaxed"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Interactive Edit PDF Workspace */}
              {activeTool === 'edit_pdf' && sources[0]?.bytes && pdfEdits.length > 0 && (
                <PdfEditorCanvas
                  pdfBytes={sources[0].bytes}
                  pageCount={sources[0].pageCount}
                  lang={lang}
                  edits={pdfEdits}
                  onEditsChange={(next) => {
                    setPdfEdits(next);
                    if (resultPdfBytes) {
                      setResultPdfBytes(null);
                      setResultSummary(null);
                    }
                  }}
                  onNotify={onNotify}
                />
              )}

              {/* Output Name Field when applicable */}
              {(sources.length > 0 || imageItems.length > 0) && activeTool !== 'extract_text_pdf' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Nama File Hasil' : 'Output Filename'}
                  </label>
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
              )}

              {errorMsg && <p className="text-xs font-semibold text-rose-600">{errorMsg}</p>}

              {/* Result Banner with Download & Save to Vault */}
              {resultSummary && resultPdfBytes && (
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 p-3.5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" />
                    <span className="tabular-nums">{resultSummary.note}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([new Uint8Array(resultPdfBytes)], {
                          type: 'application/pdf',
                        });
                        triggerBlobDownload(blob, `${outputName.trim() || 'Hasil_PDF'}.pdf`);
                        onNotify(`${outputName.trim() || 'Hasil_PDF'}.pdf diunduh`);
                      }}
                      className="min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>{lang === 'id' ? 'Unduh File PDF' : 'Download PDF'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleSaveResultToVault}
                      className="min-h-[44px] rounded-xl bg-white dark:bg-slate-800 border border-sky-500/35 text-sky-700 dark:text-sky-300 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 hover:bg-sky-50 dark:hover:bg-slate-700"
                    >
                      <FilePlus2 className="w-4 h-4" />
                      <span>{lang === 'id' ? 'Simpan ke Brankas' : 'Save to Vault'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Primary Execution Bar for Active Tool */}
        {activeTool !== 'hub' && (sources.length > 0 || imageItems.length > 0) && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200/70 dark:border-slate-700/60 bg-white/50 dark:bg-slate-900/50 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleRunAction}
              className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-md shadow-sky-600/20 disabled:opacity-50 transition-all"
            >
              {isBusy ? (
                <span className="tabular-nums">
                  {progressPct !== null
                    ? lang === 'id'
                      ? `Memproses PDF (${progressPct}%)...`
                      : `Processing (${progressPct}%)...`
                    : lang === 'id'
                    ? 'Memproses PDF secara lokal...'
                    : 'Processing locally...'}
                </span>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>
                    {activeTool === 'edit_pdf' && (lang === 'id' ? 'Simpan PDF Hasil Edit' : 'Export Edited PDF')}
                    {activeTool === 'compress_pdf' && 'Kompres PDF Sekarang'}
                    {activeTool === 'pdf_to_jpg' && 'Konversi & Unduh JPG'}
                    {activeTool === 'jpg_to_pdf' && 'Buat PDF dari Gambar'}
                    {activeTool === 'merge_pdf' && 'Gabungkan PDF Sekarang'}
                    {activeTool === 'split_pdf' && 'Pisahkan Halaman PDF'}
                    {activeTool === 'organize_pdf' && 'Simpan Susunan PDF'}
                    {activeTool === 'watermark_pdf' && 'Terapkan Nomor & Watermark'}
                    {activeTool === 'extract_text_pdf' && 'Ekstrak Teks PDF'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
        </motion.div>
      </motion.div>
    </ModalPortal>
  );
};

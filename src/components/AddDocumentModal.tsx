import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, CreditCard, FileText, FolderOpen, ScanText, Sparkles, X } from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  DocCategory,
  FamilyMember,
  VaultDocument,
} from '../types/vault';
import { useBackHandler } from '../utils/backHandler';
import { OCRReadResult, parseIndonesianDocMetadata, readDocumentOCR } from '../utils/ocrReader';
import { importPDFFileToImages } from '../utils/pdfImporter';
import { CamScannerModal } from './CamScannerModal';
import { CustomSelect } from './CustomSelect';
import { ModalPortal } from './ModalPortal';

interface ScanCompletionPayload {
  pages: string[];
  ocrResult?: OCRReadResult;
  suggestedFilename?: string;
}

interface AddDocumentModalProps {
  members: FamilyMember[];
  askScanType: boolean;
  smartCamera?: boolean;
  lang: AppLanguage;
  initialFiles?: File[] | null;
  onConsumeInitialFiles?: () => void;
  initialScanResult?: ScanCompletionPayload | null;
  onConsumeInitialScanResult?: () => void;
  onClose: () => void;
  onSaveDocument: (doc: VaultDocument) => Promise<void>;
}

export const AddDocumentModal: React.FC<AddDocumentModalProps> = ({
  members,
  askScanType,
  smartCamera = true,
  lang,
  initialFiles,
  onConsumeInitialFiles,
  initialScanResult,
  onConsumeInitialScanResult,
  onClose,
  onSaveDocument,
}) => {
  const fileManagerInputRef = useRef<HTMLInputElement>(null);

  const [showScanner, setShowScanner] = useState(false);
  useBackHandler(showScanner, () => setShowScanner(false));
  const [scanType, setScanType] = useState<'kartu' | 'dokumen' | 'buku'>('dokumen');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocCategory>('identitas');
  const [docNumber, setDocNumber] = useState('');
  const [ownerId, setOwnerId] = useState(members[0]?.id || 'member-primary');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [isPinnedWidget, setIsPinnedWidget] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const applyOCRMetadata = useCallback((ocr?: OCRReadResult) => {
    if (!ocr) return;
    if (ocr.rawText) setOcrText(ocr.rawText);
    if (ocr.suggestedTitle) setTitle((prev) => (prev.trim() ? prev : ocr.suggestedTitle!));
    if (ocr.suggestedCategory) setCategory(ocr.suggestedCategory);
    if (ocr.suggestedNumber) setDocNumber((prev) => (prev.trim() ? prev : ocr.suggestedNumber!));
    if (ocr.suggestedExpiry) setExpiryDate((prev) => prev || ocr.suggestedExpiry!);
  }, []);

  useEffect(() => {
    if (!initialScanResult) return;
    if (initialScanResult.pages.length > 0) {
      setPages(initialScanResult.pages);
    }
    if (initialScanResult.suggestedFilename) {
      setTitle((prev) => (prev.trim() ? prev : initialScanResult.suggestedFilename!));
    }
    if (initialScanResult.ocrResult) {
      applyOCRMetadata(initialScanResult.ocrResult);
    }
    onConsumeInitialScanResult?.();
  }, [applyOCRMetadata, initialScanResult, onConsumeInitialScanResult]);

  const handleFileManagerFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return;
      setErrorMsg('');
      setIsImporting(true);

      try {
        const addedPages: string[] = [];
        let combinedPdfText = '';
        let firstCleanName = '';

        for (const file of Array.from(files)) {
          const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
          const cleanName = file.name.replace(/\.[^.]+$/, '');

          if (isPdf) {
            setOcrStatus(lang === 'id' ? 'Mengimpor halaman PDF...' : 'Importing PDF pages...');
            const pdfRes = await importPDFFileToImages(file);
            addedPages.push(...pdfRes.pages);
            if (pdfRes.extractedText) {
              combinedPdfText += '\n' + pdfRes.extractedText;
            }
            if (!firstCleanName) firstCleanName = cleanName;
          } else if (file.type.startsWith('image/')) {
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.readAsDataURL(file);
            });
            addedPages.push(dataUrl);
            if (!firstCleanName) firstCleanName = cleanName;
          } else {
            setErrorMsg(
              lang === 'id'
                ? 'Format file harus PDF atau gambar (JPG/PNG/WebP).'
                : 'File must be PDF or image (JPG/PNG/WebP).'
            );
          }
        }

        if (firstCleanName) {
          setTitle((prev) => (prev.trim() ? prev : firstCleanName));
        }

        if (addedPages.length > 0) {
          setPages((prev) => [...prev, ...addedPages]);
          if (combinedPdfText.trim()) {
            applyOCRMetadata(parseIndonesianDocMetadata(combinedPdfText));
          }
        }
      } catch {
        setErrorMsg(lang === 'id' ? 'Gagal membaca file dari File Manager.' : 'Failed to import file.');
      } finally {
        setOcrStatus(null);
        setIsImporting(false);
      }
    },
    [applyOCRMetadata, lang]
  );

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      const filesToImport = [...initialFiles];
      onConsumeInitialFiles?.();
      void handleFileManagerFiles(filesToImport);
    }
  }, [initialFiles, handleFileManagerFiles, onConsumeInitialFiles]);

  const handleManualOCR = async () => {
    if (pages.length === 0) return;
    setOcrStatus(lang === 'id' ? 'Membaca teks dari foto (0%)...' : 'Reading text (0%)...');
    try {
      const res = await readDocumentOCR(pages[0], (pct) =>
        setOcrStatus(
          lang === 'id' ? `Membaca teks dari foto (${pct}%)...` : `Reading text (${pct}%)...`
        )
      );
      applyOCRMetadata(res);
      setOcrStatus(
        res.rawText
          ? lang === 'id'
            ? 'Teks berhasil dibaca otomatis!'
            : 'Text extracted!'
          : lang === 'id'
          ? 'Tidak ada teks terbaca pada gambar.'
          : 'No text detected.'
      );
      setTimeout(() => setOcrStatus(null), 2400);
    } catch {
      setOcrStatus(
        lang === 'id'
          ? 'OCR membutuhkan data bahasa (online saat pemakaian pertama).'
          : 'OCR language pack unavailable offline.'
      );
      setTimeout(() => setOcrStatus(null), 3000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg(lang === 'id' ? 'Nama dokumen wajib diisi.' : 'Document title is required.');
      return;
    }
    if (pages.length === 0) {
      setErrorMsg(
        lang === 'id'
          ? 'Pindai via Kamera atau pilih file PDF/Gambar dari File Manager.'
          : 'Scan with camera or pick PDF/Image from File Manager.'
      );
      return;
    }

    setIsSaving(true);
    const totalBytes = pages.reduce((acc, p) => acc + Math.round(p.length * 0.75), 0);
    const now = new Date().toISOString();

    const newDoc: VaultDocument = {
      id: `doc-${Date.now()}`,
      title: title.trim(),
      category,
      docNumber: docNumber.trim(),
      ownerId,
      pages,
      mimeType: 'image/jpeg',
      fileSizeBytes: totalBytes,
      expiryDate: expiryDate || undefined,
      notes: notes.trim() || undefined,
      ocrText: ocrText.trim() || undefined,
      isPinnedWidget,
      isEmergency,
      createdAt: now,
      updatedAt: now,
    };

    await onSaveDocument(newDoc);
    setIsSaving(false);
    onClose();
  };

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ y: 24, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Pindai & Impor Dokumen' : 'Scan & Import Document'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            {askScanType && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  {lang === 'id' ? 'Jenis Pemindaian' : 'Scan Mode'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'kartu', label: 'Kartu (KTP/SIM)', icon: CreditCard },
                    { id: 'dokumen', label: 'Dokumen A4', icon: FileText },
                    { id: 'buku', label: 'Buku / Ijazah', icon: FileText },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = scanType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScanType(opt.id as 'kartu' | 'dokumen' | 'buku')}
                        className={`p-2.5 rounded-2xl border text-xs font-semibold flex flex-col items-center gap-1.5 transition-all ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white/60 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Two Primary Capture & File Manager Import Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <input
                ref={fileManagerInputRef}
                type="file"
                accept="image/*,application/pdf,.pdf"
                multiple
                className="hidden"
                onChange={(e) => handleFileManagerFiles(e.target.files)}
              />

              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="min-h-[88px] rounded-2xl border-2 border-sky-500/40 bg-gradient-to-br from-sky-500/15 to-blue-600/15 hover:from-sky-500/25 hover:to-blue-600/25 flex flex-col items-center justify-center gap-1.5 p-3 text-sky-800 dark:text-sky-200 transition-all active:scale-[0.98]"
              >
                <Camera className="w-6 h-6 text-sky-600 dark:text-sky-300" />
                <span className="text-xs font-bold text-center">
                  {lang === 'id' ? 'Kamera Auto-Capture' : 'Auto-Capture Camera'}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 text-center">
                  {lang === 'id' ? 'Auto-crop & Baca OCR' : 'Auto-crop & OCR'}
                </span>
              </button>

              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileManagerInputRef.current?.click()}
                className="min-h-[88px] rounded-2xl border-2 border-dashed border-sky-400/60 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 flex flex-col items-center justify-center gap-1.5 p-3 text-sky-800 dark:text-sky-200 transition-all active:scale-[0.98]"
              >
                <FolderOpen className="w-6 h-6 text-sky-600 dark:text-sky-300" />
                <span className="text-xs font-bold text-center">
                  {isImporting
                    ? lang === 'id'
                      ? 'Mengimpor...'
                      : 'Importing...'
                    : lang === 'id'
                    ? 'File Manager'
                    : 'File Manager'}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 text-center">
                  {lang === 'id' ? 'Impor PDF atau Foto' : 'Import PDF or Photos'}
                </span>
              </button>
            </div>

            {/* Preview uploaded thumbnails + OCR Trigger */}
            {pages.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                    {pages.length} {lang === 'id' ? 'halaman siap dienkripsi' : 'pages ready'}
                  </span>
                  <button
                    type="button"
                    onClick={handleManualOCR}
                    className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 px-2.5 py-1 rounded-xl transition-colors"
                  >
                    <ScanText className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Baca Teks Foto (OCR)' : 'Read Photo Text'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2.5 overflow-x-auto py-1">
                  {pages.map((src, i) => (
                    <div
                      key={i}
                      className="relative h-24 w-20 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-sky-50 dark:bg-slate-800 p-1 flex items-center justify-center"
                    >
                      <img
                        src={src}
                        alt={`Halaman ${i + 1}`}
                        className="max-h-full max-w-full object-contain rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => setPages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1 right-1 h-5 w-5 rounded-full bg-slate-900/75 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {ocrStatus && (
              <div className="rounded-xl bg-sky-500/12 border border-sky-500/20 px-3 py-2 text-xs font-medium text-sky-800 dark:text-sky-200 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{ocrStatus}</span>
              </div>
            )}

            {ocrText && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Hasil Baca Teks (OCR)' : 'Extracted Text (OCR)'}
                </label>
                <textarea
                  rows={2}
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  className="w-full p-2.5 rounded-2xl bg-sky-50/60 dark:bg-slate-800/80 border border-sky-200/60 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {lang === 'id' ? 'Nama Dokumen' : 'Document Name'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: KTP, Kartu Keluarga, Akta Kelahiran"
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Kategori' : 'Category'}
                </label>
                <CustomSelect
                  value={category}
                  onChange={(val) => setCategory(val as DocCategory)}
                  title={lang === 'id' ? 'Pilih Kategori' : 'Select Category'}
                  options={(Object.keys(CATEGORY_LABELS) as DocCategory[]).map((cat) => ({
                    value: cat,
                    label: CATEGORY_LABELS[cat][lang],
                  }))}
                  className="w-full min-h-[44px] px-3 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Pemilik' : 'Owner'}
                </label>
                <CustomSelect
                  value={ownerId}
                  onChange={setOwnerId}
                  title={lang === 'id' ? 'Pilih Pemilik' : 'Select Owner'}
                  placeholder={lang === 'id' ? 'Pilih pemilik' : 'Select owner'}
                  emptyText={
                    lang === 'id'
                      ? 'Belum ada anggota keluarga.'
                      : 'No family members yet.'
                  }
                  options={members.map((m) => ({
                    value: m.id,
                    label: m.name,
                    subLabel: m.relation,
                  }))}
                  className="w-full min-h-[44px] px-3 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Nomor Dokumen (Opsional)' : 'Document Number'}
                </label>
                <input
                  type="text"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  placeholder="NIK / No. Seri"
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Kedaluwarsa (Opsional)' : 'Expiry Date'}
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {lang === 'id' ? 'Catatan (Opsional)' : 'Notes (Optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan tambahan..."
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinnedWidget}
                  onChange={(e) => setIsPinnedWidget(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>{lang === 'id' ? 'Sematkan ke Widget Beranda' : 'Pin to Home Widget'}</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEmergency}
                  onChange={(e) => setIsEmergency(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>{lang === 'id' ? 'Tandai Dokumen Darurat' : 'Emergency Access'}</span>
              </label>
            </div>

            {errorMsg && <p className="text-xs font-medium text-rose-600">{errorMsg}</p>}

            <button
              type="submit"
              disabled={isSaving}
              className="w-full min-h-[48px] rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold shadow-sm shadow-sky-600/25 transition-all disabled:opacity-50"
            >
              {isSaving
                ? lang === 'id'
                  ? 'Mengenkripsi & Menyimpan...'
                  : 'Encrypting & Saving...'
                : lang === 'id'
                ? 'Enkripsi & Simpan ke Brankas'
                : 'Encrypt & Save to Vault'}
            </button>
          </form>
        </motion.div>
      </motion.div>

      <AnimatePresence>
        {showScanner && (
          <CamScannerModal
            lang={lang}
            smartCamera={smartCamera}
            onClose={() => setShowScanner(false)}
            onComplete={({ pages: scannedPages, ocrResult, suggestedFilename }) => {
              setPages((prev) => [...prev, ...scannedPages]);
              if (suggestedFilename && !title.trim()) {
                setTitle(suggestedFilename);
              }
              applyOCRMetadata(ocrResult);
              setShowScanner(false);
            }}
          />
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};

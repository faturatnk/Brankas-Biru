import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop,
  Droplets,
  FileImage,
  FileText,
  Maximize2,
  Minimize2,
  Pin,
  ScanText,
  ShieldAlert,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AppLanguage, CATEGORY_LABELS, FamilyMember, VaultDocument } from '../types/vault';
import { useBackHandler } from '../utils/backHandler';
import { useDocPreview } from '../utils/docPreview';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';
import { readDocumentOCR } from '../utils/ocrReader';
import { ModalPortal } from './ModalPortal';

interface DocumentPreviewModalProps {
  doc: VaultDocument;
  members: FamilyMember[];
  lang: AppLanguage;
  onClose: () => void;
  onUpdateDoc: (updated: VaultDocument) => void;
  onDeleteDoc: (docId: string) => void;
  onNotify: (msg: string) => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  doc,
  members,
  lang,
  onClose,
  onUpdateDoc,
  onDeleteDoc,
  onNotify,
}) => {
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [watermark, setWatermark] = useState('');
  const [showWatermarkInput, setShowWatermarkInput] = useState(false);
  const [showOcrDrawer, setShowOcrDrawer] = useState(false);
  const [isReadingOcr, setIsReadingOcr] = useState(false);
  const [copied, setCopied] = useState(false);

  const rawPageSrc = doc.pages[pageIdx] || doc.pages[0];
  const preview = useDocPreview(rawPageSrc);
  const activePageSrc = showOriginal ? rawPageSrc : preview.displaySrc || rawPageSrc;
  const isLandscapeView = !showOriginal && preview.isLandscape;

  useEffect(() => {
    setShowOriginal(false);
  }, [pageIdx]);

  useBackHandler(isFullscreen, () => setIsFullscreen(false));

  const owner = members.find((m) => m.id === doc.ownerId)?.name || 'Utama';

  const handleCopyNumber = async () => {
    if (!doc.docNumber) return;
    await navigator.clipboard.writeText(doc.docNumber);
    setCopied(true);
    onNotify(lang === 'id' ? 'Nomor dokumen disalin' : 'Number copied');
    setTimeout(() => setCopied(false), 1800);
  };

  const togglePin = () => {
    const next = { ...doc, isPinnedWidget: !doc.isPinnedWidget, updatedAt: new Date().toISOString() };
    onUpdateDoc(next);
    onNotify(
      next.isPinnedWidget
        ? lang === 'id'
          ? 'Disematkan ke Widget Beranda'
          : 'Pinned to Home Widget'
        : lang === 'id'
        ? 'Dilepas dari Widget'
        : 'Unpinned from Widget'
    );
  };

  const toggleFavorite = () => {
    const next = { ...doc, isFavorite: !doc.isFavorite, updatedAt: new Date().toISOString() };
    onUpdateDoc(next);
    onNotify(
      next.isFavorite
        ? lang === 'id'
          ? 'Ditambahkan ke Favorit'
          : 'Added to Favorites'
        : lang === 'id'
        ? 'Dihapus dari Favorit'
        : 'Removed from Favorites'
    );
  };

  const toggleEmergency = () => {
    const next = { ...doc, isEmergency: !doc.isEmergency, updatedAt: new Date().toISOString() };
    onUpdateDoc(next);
    onNotify(
      next.isEmergency
        ? lang === 'id'
          ? 'Ditandai sebagai Dokumen Darurat'
          : 'Marked as Emergency Document'
        : lang === 'id'
        ? 'Dihapus dari Dokumen Darurat'
        : 'Removed from Emergency Documents'
    );
  };

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className={`fixed inset-0 z-[70] flex items-center justify-center ${
          isFullscreen
            ? 'bg-slate-950/95 pt-[var(--safe-top)] pb-[var(--safe-bottom)] px-0'
            : 'bg-slate-950/65 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4'
        }`}
        onClick={isFullscreen ? () => setIsFullscreen(false) : onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className={
            isFullscreen
              ? 'w-full h-full flex flex-col overflow-hidden bg-transparent'
              : 'w-full max-w-4xl max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden'
          }
        >
        {/* Top Bar */}
        {!isFullscreen && (
        <div className="flex items-start sm:items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug break-words">
              {doc.title}
            </h2>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{CATEGORY_LABELS[doc.category][lang]}</span>
              <span aria-hidden="true">·</span>
              <span>{owner}</span>
              {doc.expiryDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {lang === 'id' ? 'Berlaku s/d' : 'Valid until'} {doc.expiryDate}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleFavorite}
              title={lang === 'id' ? 'Favorit' : 'Favorite'}
              aria-label={lang === 'id' ? 'Favorit' : 'Favorite'}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                doc.isFavorite
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <Star className={`w-4 h-4 ${doc.isFavorite ? 'fill-white' : ''}`} />
            </button>
            <button
              type="button"
              onClick={togglePin}
              title={lang === 'id' ? 'Sematkan ke Widget' : 'Pin to Widget'}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                doc.isPinnedWidget
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleEmergency}
              title={lang === 'id' ? 'Dokumen Darurat' : 'Emergency Document'}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                doc.isEmergency
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteDoc(doc.id);
                onClose();
              }}
              title={lang === 'id' ? 'Pindahkan ke Sampah' : 'Move to Trash'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        )}

        {/* Fullscreen Header */}
        {isFullscreen && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-white shrink-0">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{doc.title}</div>
              {doc.docNumber && (
                <div className="text-[11px] text-white/70 tabular-nums truncate">
                  {doc.docNumber}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              aria-label={lang === 'id' ? 'Keluar layar penuh' : 'Exit fullscreen'}
              className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
              <span>{lang === 'id' ? 'Kembali' : 'Back'}</span>
            </button>
          </div>
        )}

        {/* Main Canvas Viewport */}
        <div
          className={`relative flex-1 min-h-0 overflow-auto flex items-center justify-center ${
            isFullscreen
              ? 'p-2 sm:p-4 bg-transparent'
              : 'p-3 sm:p-5 bg-slate-100/80 dark:bg-slate-950/60'
          }`}
        >
          <div
            onClick={() => setIsFullscreen((v) => !v)}
            title={
              isFullscreen
                ? lang === 'id'
                  ? 'Ketuk untuk keluar layar penuh'
                  : 'Tap to exit fullscreen'
                : lang === 'id'
                ? 'Ketuk untuk layar penuh'
                : 'Tap for fullscreen'
            }
            className={`relative transition-transform duration-200 origin-center shadow-xl rounded-2xl overflow-hidden bg-white cursor-zoom-in ${
              isFullscreen ? 'cursor-zoom-out' : ''
            } ${
              isLandscapeView
                ? isFullscreen
                  ? 'w-full max-w-5xl'
                  : 'w-full max-w-3xl'
                : ''
            }`}
            style={{ transform: `scale(${zoom})` }}
          >
            <img
              src={activePageSrc}
              alt={`${doc.title} halaman ${pageIdx + 1}`}
              className={
                isFullscreen
                  ? 'max-h-[80dvh] max-w-full w-full object-contain select-none block mx-auto'
                  : isLandscapeView
                  ? 'max-h-[48dvh] sm:max-h-[56dvh] w-full max-w-full object-contain select-none block'
                  : 'max-h-[44dvh] sm:max-h-[52dvh] max-w-full w-auto object-contain select-none block'
              }
            />
            {watermark.trim() && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                <div className="-rotate-25 text-sky-700/30 font-bold text-xl sm:text-2xl tracking-wider uppercase text-center whitespace-pre-wrap px-6">
                  {watermark}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Zoom & Metadata Bar */}
        <div
          className={`px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            isFullscreen
              ? 'bg-slate-900/80 text-white border-t border-white/10'
              : 'bg-white/60 dark:bg-slate-900/60 border-t border-slate-200/70 dark:border-slate-700/60'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!isFullscreen && doc.docNumber && (
              <button
                type="button"
                onClick={handleCopyNumber}
                className="flex items-center gap-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-sky-500/15 transition-colors tabular-nums max-w-full text-left"
              >
                <span className="break-all">{doc.docNumber}</span>
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
              </button>
            )}
            {preview.isTrimmed && (
              <button
                type="button"
                onClick={() => setShowOriginal((v) => !v)}
                className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                  isFullscreen
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : showOriginal
                    ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                }`}
              >
                <Crop className="w-3.5 h-3.5" />
                <span>
                  {showOriginal
                    ? lang === 'id'
                      ? 'Pas Layar'
                      : 'Fit'
                    : lang === 'id'
                    ? 'Asli'
                    : 'Original'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 ml-auto">
            {doc.pages.length > 1 && (
              <div className="flex items-center gap-1 mr-1.5">
                <button
                  type="button"
                  disabled={pageIdx === 0}
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                  className={`h-8 w-8 rounded-lg flex items-center justify-center disabled:opacity-40 ${
                    isFullscreen ? 'hover:bg-white/15' : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-medium tabular-nums">
                  {pageIdx + 1} / {doc.pages.length}
                </span>
                <button
                  type="button"
                  disabled={pageIdx >= doc.pages.length - 1}
                  onClick={() => setPageIdx((p) => Math.min(doc.pages.length - 1, p + 1))}
                  className={`h-8 w-8 rounded-lg flex items-center justify-center disabled:opacity-40 ${
                    isFullscreen ? 'hover:bg-white/15' : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}
              aria-label="Perkecil"
              className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                isFullscreen ? 'hover:bg-white/15' : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs w-10 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(1)))}
              aria-label="Perbesar"
              className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                isFullscreen ? 'hover:bg-white/15' : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              title={
                isFullscreen
                  ? lang === 'id'
                    ? 'Keluar layar penuh'
                    : 'Exit fullscreen'
                  : lang === 'id'
                  ? 'Layar penuh'
                  : 'Fullscreen'
              }
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                isFullscreen
                  ? 'bg-sky-600 text-white hover:bg-sky-500'
                  : 'text-sky-700 dark:text-sky-300 hover:bg-sky-500/15'
              }`}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Optional Watermark & Export Footer */}
        {!isFullscreen && (
        <div className="p-3.5 sm:p-4 border-t border-slate-200/70 dark:border-slate-700/60 space-y-3 shrink-0 overflow-y-auto max-h-[34dvh]">
          {showWatermarkInput && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder={
                  lang === 'id'
                    ? 'Teks watermark (misal: UNTUK LAMARAN KERJA)'
                    : 'Watermark text (e.g. FOR VERIFICATION ONLY)'
                }
                className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
              {watermark && (
                <button
                  type="button"
                  onClick={() => setWatermark('')}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2"
                >
                  Reset
                </button>
              )}
            </div>
          )}

          {showOcrDrawer && (
            <div className="rounded-2xl bg-sky-50/80 dark:bg-slate-800/80 border border-sky-200/70 dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-800 dark:text-sky-200">
                  {lang === 'id' ? 'Teks Terbaca (OCR)' : 'Extracted Text (OCR)'}
                </span>
                {doc.ocrText && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(doc.ocrText || '');
                      onNotify(lang === 'id' ? 'Teks OCR disalin' : 'OCR text copied');
                    }}
                    className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Salin Teks' : 'Copy'}</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 max-h-24 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {isReadingOcr
                  ? lang === 'id'
                    ? 'Sedang membaca teks dokumen...'
                    : 'Reading document text...'
                  : doc.ocrText ||
                    (lang === 'id'
                      ? 'Belum ada teks terbaca pada halaman ini.'
                      : 'No text extracted yet.')}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWatermarkInput((v) => !v)}
              className={`min-h-[44px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                showWatermarkInput || watermark
                  ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Droplets className="w-4 h-4" />
              <span>Watermark</span>
            </button>

            <button
              type="button"
              disabled={isReadingOcr}
              onClick={async () => {
                if (doc.ocrText) {
                  setShowOcrDrawer((v) => !v);
                  return;
                }
                setShowOcrDrawer(true);
                setIsReadingOcr(true);
                try {
                  const res = await readDocumentOCR(doc.pages[pageIdx] || doc.pages[0]);
                  if (res.rawText) {
                    onUpdateDoc({
                      ...doc,
                      ocrText: res.rawText,
                      updatedAt: new Date().toISOString(),
                    });
                    onNotify(lang === 'id' ? 'Teks dokumen berhasil dibaca' : 'Text extracted');
                  }
                } catch {
                  onNotify(
                    lang === 'id'
                      ? 'OCR memerlukan koneksi saat pertama kali memuat bahasa'
                      : 'OCR failed offline'
                  );
                } finally {
                  setIsReadingOcr(false);
                }
              }}
              className={`min-h-[44px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                showOcrDrawer || doc.ocrText
                  ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <ScanText className="w-4 h-4" />
              <span>{lang === 'id' ? 'Baca Teks' : 'OCR'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await downloadDocumentAsJPG(doc, pageIdx, watermark);
                onNotify(`${doc.title}.jpg diunduh`);
              }}
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <FileImage className="w-4 h-4" />
              <span>{lang === 'id' ? 'Unduh JPG' : 'Download JPG'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await downloadDocumentAsPDF(doc, watermark);
                onNotify(`${doc.title}.pdf diunduh`);
              }}
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm shadow-sky-600/25 transition-all"
            >
              <FileText className="w-4 h-4" />
              <span>{lang === 'id' ? 'Unduh PDF' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
        )}
        </motion.div>
      </motion.div>
    </ModalPortal>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Box,
  CalendarClock,
  CheckSquare,
  Download,
  Droplets,
  FileText,
  FolderArchive,
  Layers,
  Mail,
  Minimize2,
  PenTool,
  Plus,
  Smile,
  Trash2,
  UserPlus,
  Users,
  UserSquare2,
  X,
} from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  FamilyMember,
  UserProfile,
  VaultDocument,
} from '../types/vault';
import {
  compressImageDataUrl,
  downloadDocumentAsJPG,
  downloadDocumentAsPDF,
  exportDocumentsToZip,
  exportPasFoto,
  generateLetterPDF,
  mergeDocumentsToPDF,
} from '../utils/exporter';
import { PdfToolId } from '../utils/pdfStudio';
import { CustomSelect } from './CustomSelect';
import { ModalPortal } from './ModalPortal';
import { PDF_TOOLS_CATALOG } from './PdfStudioModal';

export type ToolKey =
  | 'compress'
  | 'merge'
  | 'watermark'
  | 'letter'
  | 'checklist'
  | 'signature'
  | 'pasfoto'
  | 'family'
  | 'radar'
  | 'bulk_zip';

interface AllToolsSheetProps {
  lang: AppLanguage;
  onClose: () => void;
  onOpenPaket: () => void;
  onSelectTool: (tool: ToolKey) => void;
  onSelectPdfTool: (tool: PdfToolId) => void;
}

export const AllToolsSheet: React.FC<AllToolsSheetProps> = ({
  lang,
  onClose,
  onOpenPaket,
  onSelectTool,
  onSelectPdfTool,
}) => {
  const manageTools = [
    {
      label: lang === 'id' ? 'Paket Berkas' : 'Bundles',
      icon: Box,
      onClick: () => {
        onClose();
        onOpenPaket();
      },
    },
    {
      label: lang === 'id' ? 'Checklist Berkas' : 'Checklist',
      icon: CheckSquare,
      onClick: () => {
        onClose();
        onSelectTool('checklist');
      },
    },
    {
      label: lang === 'id' ? 'Brankas Keluarga' : 'Family Vault',
      icon: Users,
      onClick: () => {
        onClose();
        onSelectTool('family');
      },
    },
    {
      label: lang === 'id' ? 'Radar Masa Berlaku' : 'Expiry Radar',
      icon: CalendarClock,
      onClick: () => {
        onClose();
        onSelectTool('radar');
      },
    },
    {
      label: lang === 'id' ? 'Ekspor Arsip ZIP' : 'Bulk ZIP Export',
      icon: FolderArchive,
      onClick: () => {
        onClose();
        onSelectTool('bulk_zip');
      },
    },
  ];

  const docCreateAndSignTools = [
    {
      label: lang === 'id' ? 'Buat Surat' : 'Letter',
      icon: Mail,
      onClick: () => {
        onClose();
        onSelectTool('letter');
      },
      accentClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    },
    {
      label: lang === 'id' ? 'Tanda Tangan' : 'Signature',
      icon: PenTool,
      onClick: () => {
        onClose();
        onSelectTool('signature');
      },
      accentClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
    },
    {
      label: lang === 'id' ? 'Pas Foto' : 'ID Photo',
      icon: UserSquare2,
      onClick: () => {
        onClose();
        onSelectTool('pasfoto');
      },
      accentClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    },
  ];

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
      >
        <motion.div
          initial={{ y: 24, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg max-h-full rounded-3xl softglass-elevated p-5 overflow-y-auto"
        >
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Semua alat' : 'All tools'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-full bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-5">
            {/* Unified Category: Edit & Konversi PDF (PDF Studio + Buat & Tandatangani, zero duplicates) */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold text-sky-700 dark:text-sky-300 uppercase tracking-wider">
                  {lang === 'id' ? 'Edit & Konversi PDF' : 'Edit & Convert PDF'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectPdfTool('hub');
                  }}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                >
                  {lang === 'id' ? 'Buka Studio PDF' : 'Open PDF Studio'}
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {PDF_TOOLS_CATALOG.map((pdfTool) => {
                  const Icon = pdfTool.icon;
                  return (
                    <button
                      key={pdfTool.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectPdfTool(pdfTool.id);
                      }}
                      className="min-w-0 flex flex-col items-center gap-1.5 group"
                    >
                      <div
                        className={`h-12 w-12 sm:h-13 sm:w-13 rounded-2xl flex items-center justify-center group-active:scale-95 transition-transform ${pdfTool.accentClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="w-full text-[11px] font-medium text-slate-700 dark:text-slate-300 text-center leading-tight break-words">
                        {lang === 'id' ? pdfTool.titleId : pdfTool.titleEn}
                      </span>
                    </button>
                  );
                })}
                {docCreateAndSignTools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.label}
                      type="button"
                      onClick={tool.onClick}
                      className="min-w-0 flex flex-col items-center gap-1.5 group"
                    >
                      <div
                        className={`h-12 w-12 sm:h-13 sm:w-13 rounded-2xl flex items-center justify-center group-active:scale-95 transition-transform ${tool.accentClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="w-full text-[11px] font-medium text-slate-700 dark:text-slate-300 text-center leading-tight break-words">
                        {tool.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">
                {lang === 'id' ? 'Kelola berkas' : 'Manage files'}
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                {manageTools.map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.label}
                      type="button"
                      onClick={t.onClick}
                      className="flex flex-col items-center gap-1.5 group"
                    >
                      <div className="h-13 w-13 rounded-2xl softglass flex items-center justify-center text-sky-700 dark:text-sky-300 group-active:scale-95 transition-transform">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 text-center leading-tight">
                        {t.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </ModalPortal>
  );
};

interface ActiveToolModalProps {
  tool: ToolKey;
  documents: VaultDocument[];
  members: FamilyMember[];
  selectedMemberId: string;
  profile: UserProfile;
  signatureDataUrl?: string;
  lang: AppLanguage;
  onClose: () => void;
  onSaveSignature: (sig: string) => void;
  onUpdateDocument: (doc: VaultDocument) => Promise<void>;
  onUpdateMembers: (next: FamilyMember[]) => void;
  onOpenBrankasForMember: (memberId: string) => void;
  onOpenPengingat: () => void;
  onPreviewDoc: (doc: VaultDocument) => void;
  onNotify: (msg: string) => void;
}

const MEMBER_COLORS = ['#0A58CA', '#0284C7', '#2563EB', '#0891B2', '#4F46E5'];

export const ActiveToolModal: React.FC<ActiveToolModalProps> = ({
  tool,
  documents,
  members,
  selectedMemberId,
  profile,
  signatureDataUrl,
  lang,
  onClose,
  onSaveSignature,
  onUpdateDocument,
  onUpdateMembers,
  onOpenBrankasForMember,
  onOpenPengingat,
  onPreviewDoc,
  onNotify,
}) => {
  const activeDocs = documents.filter((d) => !d.deletedAt);

  // Family vault state
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRel, setNewMemberRel] = useState('Pasangan');

  // Bulk ZIP export state
  const [zipSelectedIds, setZipSelectedIds] = useState<string[]>(activeDocs.map((d) => d.id));
  const [zipFormat, setZipFormat] = useState<'pdf' | 'jpg' | 'both'>('pdf');
  const [zipArchiveName, setZipArchiveName] = useState(
    `Arsip_BrankasBiru_${new Date().toISOString().slice(0, 10)}`
  );
  const [zipProgress, setZipProgress] = useState<number | null>(null);

  // Merge PDF state
  const [selectedIds, setSelectedIds] = useState<string[]>(
    activeDocs.slice(0, 2).map((d) => d.id)
  );
  const [mergeName, setMergeName] = useState('Gabungan_Berkas');

  // Compress state
  const [compressDocId, setCompressDocId] = useState(activeDocs[0]?.id || '');
  const [quality, setQuality] = useState(0.6);

  // Watermark state
  const [wmDocId, setWmDocId] = useState(activeDocs[0]?.id || '');
  const [wmText, setWmText] = useState('UNTUK VERIFIKASI ADMINISTRASI');

  // Letter state
  const [letterTitle, setLetterTitle] = useState('Surat Lamaran Kerja');
  const [letterRecipient, setLetterRecipient] = useState('HRD Perusahaan Tujuan');
  const [letterBody, setLetterBody] = useState(
    `Dengan hormat,\n\nSaya yang bertanda tangan di bawah ini:\nNama: ${profile.fullName}\nNIK: ${profile.nik}\nAlamat: ${profile.address}\n\nDengan ini mengajukan permohonan sesuai dokumen terlampir. Atas perhatian Bapak/Ibu saya ucapkan terima kasih.`
  );

  // Signature pad
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Pas Foto state
  const [photoSrc, setPhotoSrc] = useState<string>('');
  const [photoSize, setPhotoSize] = useState<'3x4' | '4x6'>('3x4');
  const [photoBg, setPhotoBg] = useState<'#0A58CA' | '#C81E1E'>('#0A58CA');

  // Checklist state
  const [checks, setChecks] = useState([
    { id: 'c1', label: 'e-KTP asli & scan PDF/JPG siap', done: true },
    { id: 'c2', label: 'Kartu Keluarga terbaru terverifikasi', done: true },
    { id: 'c3', label: 'Ijazah & Transkrip sudah digabung', done: false },
    { id: 'c4', label: 'Pas Foto 3x4 & 4x6 latar biru/merah', done: false },
  ]);

  useEffect(() => {
    if (tool === 'signature' && sigCanvasRef.current && signatureDataUrl) {
      const ctx = sigCanvasRef.current.getContext('2d');
      const img = new Image();
      img.onload = () => ctx?.drawImage(img, 0, 0);
      img.src = signatureDataUrl;
    }
  }, [signatureDataUrl, tool]);

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    setIsDrawing(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !sigCanvasRef.current) return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    ctx.stroke();
  };

  const endDraw = () => setIsDrawing(false);

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
      >
        <motion.div
          initial={{ y: 24, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.98 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden"
        >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            {tool === 'merge' && (lang === 'id' ? 'Gabung PDF' : 'Merge PDF')}
            {tool === 'compress' && (lang === 'id' ? 'Kecilkan Ukuran Dokumen' : 'Compress Document')}
            {tool === 'watermark' && 'Watermark Dokumen'}
            {tool === 'letter' && (lang === 'id' ? 'Buat Surat Otomatis' : 'Auto Letter')}
            {tool === 'signature' && (lang === 'id' ? 'Tanda Tangan Digital' : 'Digital Signature')}
            {tool === 'pasfoto' && (lang === 'id' ? 'Generator Pas Foto' : 'ID Photo Maker')}
            {tool === 'checklist' && 'Checklist Berkas'}
            {tool === 'family' && (lang === 'id' ? 'Brankas Keluarga' : 'Family Vault')}
            {tool === 'radar' && (lang === 'id' ? 'Radar Masa Berlaku' : 'Expiry Radar')}
            {tool === 'bulk_zip' && (lang === 'id' ? 'Ekspor Arsip Massal (ZIP)' : 'Bulk ZIP Export')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* MERGE PDF */}
          {tool === 'merge' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Nama File PDF' : 'Output PDF Name'}
                </label>
                <input
                  type="text"
                  value={mergeName}
                  onChange={(e) => setMergeName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {activeDocs.map((doc) => {
                  const checked = selectedIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/70 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              checked ? prev.filter((id) => id !== doc.id) : [...prev, doc.id]
                            )
                          }
                          className="rounded text-sky-600 shrink-0"
                        />
                        <span className="text-sm font-semibold leading-snug break-words">{doc.title}</span>
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">{doc.pages.length} hal</span>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={async () => {
                  const chosen = activeDocs.filter((d) => selectedIds.includes(d.id));
                  if (chosen.length === 0) return;
                  await mergeDocumentsToPDF(chosen, mergeName || 'Gabungan');
                  onNotify(`${mergeName}.pdf berhasil digabung & diunduh`);
                  onClose();
                }}
                className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'id' ? `Gabung & Unduh (${selectedIds.length})` : `Merge & Download (${selectedIds.length})`}</span>
              </button>
            </>
          )}

          {/* COMPRESS */}
          {tool === 'compress' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Pilih Dokumen' : 'Select Document'}
                </label>
                <CustomSelect
                  value={compressDocId}
                  onChange={setCompressDocId}
                  title={lang === 'id' ? 'Pilih Dokumen' : 'Select Document'}
                  placeholder={lang === 'id' ? 'Pilih dokumen...' : 'Select document...'}
                  emptyText={
                    lang === 'id' ? 'Belum ada dokumen di Brankas.' : 'No documents yet.'
                  }
                  options={activeDocs.map((d) => ({
                    value: d.id,
                    label: d.title,
                    subLabel: `${Math.round(d.fileSizeBytes / 1024)} KB`,
                  }))}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? `Kualitas Kompresi: ${Math.round(quality * 100)}%` : `Quality: ${Math.round(quality * 100)}%`}
                </label>
                <input
                  type="range"
                  min={0.3}
                  max={0.9}
                  step={0.05}
                  value={quality}
                  onChange={(e) => setQuality(parseFloat(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const target = activeDocs.find((d) => d.id === compressDocId);
                  if (!target) return;
                  const newPages: string[] = [];
                  let totalBytes = 0;
                  for (const p of target.pages) {
                    const res = await compressImageDataUrl(p, quality);
                    newPages.push(res.dataUrl);
                    totalBytes += res.sizeBytes;
                  }
                  await onUpdateDocument({
                    ...target,
                    pages: newPages,
                    fileSizeBytes: totalBytes,
                    updatedAt: new Date().toISOString(),
                  });
                  onNotify(
                    `${target.title} dikecilkan menjadi ${Math.round(totalBytes / 1024)} KB`
                  );
                  onClose();
                }}
                className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
              >
                {lang === 'id' ? 'Kompres & Simpan di Brankas' : 'Compress & Save'}
              </button>
            </>
          )}

          {/* WATERMARK */}
          {tool === 'watermark' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Pilih Dokumen' : 'Select Document'}
                </label>
                <CustomSelect
                  value={wmDocId}
                  onChange={setWmDocId}
                  title={lang === 'id' ? 'Pilih Dokumen' : 'Select Document'}
                  placeholder={lang === 'id' ? 'Pilih dokumen...' : 'Select document...'}
                  emptyText={
                    lang === 'id' ? 'Belum ada dokumen di Brankas.' : 'No documents yet.'
                  }
                  options={activeDocs.map((d) => ({
                    value: d.id,
                    label: d.title,
                    subLabel: d.docNumber || d.category,
                  }))}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Teks Watermark Keamanan' : 'Watermark Text'}
                </label>
                <input
                  type="text"
                  value={wmText}
                  onChange={(e) => setWmText(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    const target = activeDocs.find((d) => d.id === wmDocId);
                    if (!target) return;
                    await downloadDocumentAsJPG(target, 0, wmText);
                    onNotify(`${target.title} (Watermark) JPG diunduh`);
                  }}
                  className="min-h-[44px] rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300 text-sm font-semibold"
                >
                  Unduh JPG
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = activeDocs.find((d) => d.id === wmDocId);
                    if (!target) return;
                    await downloadDocumentAsPDF(target, wmText);
                    onNotify(`${target.title} (Watermark) PDF diunduh`);
                  }}
                  className="min-h-[44px] rounded-2xl bg-sky-600 text-white text-sm font-semibold"
                >
                  Unduh PDF
                </button>
              </div>
            </>
          )}

          {/* LETTER */}
          {tool === 'letter' && (
            <>
              <input
                type="text"
                value={letterTitle}
                onChange={(e) => setLetterTitle(e.target.value)}
                placeholder="Judul Surat"
                className="w-full min-h-[42px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
              <input
                type="text"
                value={letterRecipient}
                onChange={(e) => setLetterRecipient(e.target.value)}
                placeholder="Penerima"
                className="w-full min-h-[42px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
              <textarea
                rows={6}
                value={letterBody}
                onChange={(e) => setLetterBody(e.target.value)}
                className="w-full p-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  await generateLetterPDF({
                    title: letterTitle,
                    recipient: letterRecipient,
                    body: letterBody,
                    senderName: profile.fullName,
                    senderNik: profile.nik,
                    senderAddress: profile.address,
                    signatureDataUrl,
                  });
                  onNotify(`${letterTitle}.pdf diunduh`);
                }}
                className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" />
                <span>{lang === 'id' ? 'Unduh Surat PDF' : 'Download Letter PDF'}</span>
              </button>
            </>
          )}

          {/* SIGNATURE */}
          {tool === 'signature' && (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Gambar tanda tangan di kotak putih. Tersimpan lokal untuk surat otomatis.'
                  : 'Draw your signature below. Stored locally.'}
              </p>
              <canvas
                ref={sigCanvasRef}
                width={420}
                height={180}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full h-44 rounded-2xl bg-white border border-slate-200 touch-none cursor-crosshair"
              />
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const ctx = sigCanvasRef.current?.getContext('2d');
                    if (ctx && sigCanvasRef.current) {
                      ctx.clearRect(0, 0, sigCanvasRef.current.width, sigCanvasRef.current.height);
                    }
                  }}
                  className="min-h-[44px] rounded-2xl bg-slate-200/70 dark:bg-slate-800 text-sm font-semibold"
                >
                  {lang === 'id' ? 'Hapus' : 'Clear'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!sigCanvasRef.current) return;
                    const dataUrl = sigCanvasRef.current.toDataURL('image/png');
                    onSaveSignature(dataUrl);
                    onNotify(lang === 'id' ? 'Tanda tangan disimpan' : 'Signature saved');
                    onClose();
                  }}
                  className="min-h-[44px] rounded-2xl bg-sky-600 text-white text-sm font-semibold"
                >
                  {lang === 'id' ? 'Simpan' : 'Save'}
                </button>
              </div>
            </>
          )}

          {/* PAS FOTO */}
          {tool === 'pasfoto' && (
            <>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setPhotoSrc(reader.result as string);
                  reader.readAsDataURL(file);
                }}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-sky-600 file:text-white"
              />

              <div className="grid grid-cols-2 gap-3">
                <div className="flex gap-2">
                  {(['3x4', '4x6'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPhotoSize(sz)}
                      className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold ${
                        photoSize === sz
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-200/70 dark:bg-slate-800'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPhotoBg('#0A58CA')}
                    className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold text-white bg-[#0A58CA] ${
                      photoBg === '#0A58CA' ? 'ring-2 ring-offset-2 ring-sky-500' : 'opacity-70'
                    }`}
                  >
                    Biru
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoBg('#C81E1E')}
                    className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold text-white bg-[#C81E1E] ${
                      photoBg === '#C81E1E' ? 'ring-2 ring-offset-2 ring-rose-500' : 'opacity-70'
                    }`}
                  >
                    Merah
                  </button>
                </div>
              </div>

              {photoSrc && (
                <div
                  className="mx-auto w-32 h-44 rounded-xl overflow-hidden shadow-md"
                  style={{ backgroundColor: photoBg }}
                >
                  <img src={photoSrc} alt="Preview Pas Foto" className="w-full h-full object-cover" />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!photoSrc}
                  onClick={() => exportPasFoto(photoSrc, photoSize, photoBg, 'jpg')}
                  className="min-h-[44px] rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300 text-sm font-semibold disabled:opacity-40"
                >
                  Unduh JPG
                </button>
                <button
                  type="button"
                  disabled={!photoSrc}
                  onClick={() => exportPasFoto(photoSrc, photoSize, photoBg, 'pdf')}
                  className="min-h-[44px] rounded-2xl bg-sky-600 text-white text-sm font-semibold disabled:opacity-40"
                >
                  Unduh Cetak A4 PDF
                </button>
              </div>
            </>
          )}

          {/* CHECKLIST */}
          {tool === 'checklist' && (
            <div className="space-y-2.5">
              {checks.map((item) => (
                <label
                  key={item.id}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white/70 dark:bg-slate-800/60 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() =>
                      setChecks((prev) =>
                        prev.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c))
                      )
                    }
                    className="rounded text-sky-600"
                  />
                  <span className={`text-sm ${item.done ? 'line-through text-slate-400' : ''}`}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          )}

          {/* FAMILY VAULT */}
          {tool === 'family' && (
            <div className="space-y-4">
              <div className="space-y-2 max-h-60 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    onOpenBrankasForMember('all');
                    onClose();
                  }}
                  className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    selectedMemberId === 'all'
                      ? 'bg-sky-600/12 border-sky-500/40'
                      : 'bg-white/70 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/50 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-full bg-sky-600 text-white flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? 'Semua Anggota' : 'All Members'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {activeDocs.length} {lang === 'id' ? 'total dokumen' : 'total docs'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 shrink-0">
                    {lang === 'id' ? 'Buka Brankas' : 'Open Vault'}
                  </span>
                </button>

                {members.map((m) => {
                  const count = activeDocs.filter((d) => d.ownerId === m.id).length;
                  const active = selectedMemberId === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                        active
                          ? 'bg-sky-600/12 border-sky-500/40'
                          : 'bg-white/70 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenBrankasForMember(m.id);
                          onClose();
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <div
                          className="h-10 w-10 rounded-full text-white font-bold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: m.color || '#0A58CA' }}
                        >
                          {m.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                            {m.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {m.relation} · {count} {lang === 'id' ? 'dokumen' : 'docs'}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenBrankasForMember(m.id);
                            onClose();
                          }}
                          className="min-h-[34px] px-2.5 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 text-xs font-semibold"
                        >
                          {lang === 'id' ? 'Lihat' : 'View'}
                        </button>
                        {members.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Hapus ${m.name}`}
                            onClick={() => {
                              onUpdateMembers(members.filter((x) => x.id !== m.id));
                              onNotify(
                                lang === 'id' ? `${m.name} dihapus` : `${m.name} removed`
                              );
                            }}
                            className="min-h-[34px] min-w-[34px] rounded-xl text-rose-500 hover:bg-rose-500/10 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60 space-y-2.5">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-sky-600" />
                  <span>{lang === 'id' ? 'Tambah Anggota Keluarga' : 'Add Family Member'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder={lang === 'id' ? 'Nama lengkap / panggilan' : 'Member name'}
                    className="min-h-[42px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <CustomSelect
                    value={newMemberRel}
                    onChange={setNewMemberRel}
                    title={lang === 'id' ? 'Hubungan Keluarga' : 'Relation'}
                    options={[
                      { value: 'Pasangan', label: 'Pasangan' },
                      { value: 'Anak', label: 'Anak' },
                      { value: 'Orang Tua', label: 'Orang Tua' },
                      { value: 'Keluarga', label: 'Keluarga' },
                    ]}
                    className="min-h-[42px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={!newMemberName.trim()}
                  onClick={() => {
                    const name = newMemberName.trim();
                    if (!name) return;
                    const created: FamilyMember = {
                      id: `mem-${Date.now()}`,
                      name,
                      relation: newMemberRel,
                      color: MEMBER_COLORS[members.length % MEMBER_COLORS.length],
                    };
                    onUpdateMembers([...members, created]);
                    setNewMemberName('');
                    onNotify(`${name} ditambahkan ke Brankas Keluarga`);
                  }}
                  className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lang === 'id' ? 'Tambah Anggota' : 'Add Member'}</span>
                </button>
              </div>
            </div>
          )}

          {/* EXPIRY RADAR */}
          {tool === 'radar' && (() => {
            const nowMs = Date.now();
            const expiryList = activeDocs
              .filter((d) => Boolean(d.expiryDate))
              .map((d) => ({
                doc: d,
                diffDays: Math.ceil((new Date(d.expiryDate!).getTime() - nowMs) / 86400_000),
              }))
              .sort((a, b) => a.diffDays - b.diffDays);

            const overdueCount = expiryList.filter((e) => e.diffDays < 0).length;
            const soonCount = expiryList.filter((e) => e.diffDays >= 0 && e.diffDays <= 30).length;
            const safeCount = expiryList.filter((e) => e.diffDays > 30).length;

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl bg-rose-500/12 border border-rose-500/20 p-2.5 text-center">
                    <div className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      {overdueCount}
                    </div>
                    <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                      {lang === 'id' ? 'Terlewat' : 'Expired'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-amber-500/12 border border-amber-500/20 p-2.5 text-center">
                    <div className="text-lg font-bold text-amber-600 dark:text-amber-300 tabular-nums">
                      {soonCount}
                    </div>
                    <div className="text-[11px] font-medium text-amber-700 dark:text-amber-200">
                      {lang === 'id' ? '≤ 30 Hari' : '≤ 30 Days'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-sky-500/12 border border-sky-500/20 p-2.5 text-center">
                    <div className="text-lg font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                      {safeCount}
                    </div>
                    <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                      {lang === 'id' ? 'Aman' : 'Safe'}
                    </div>
                  </div>
                </div>

                {expiryList.length === 0 ? (
                  <div className="rounded-2xl bg-slate-100/80 dark:bg-slate-800/60 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Belum ada dokumen yang memiliki tanggal masa berlaku. Atur tanggal berlaku saat menambah atau mengedit dokumen.'
                      : 'No documents have expiry dates set yet.'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {expiryList.map(({ doc, diffDays }) => {
                      const urgent = diffDays <= 30;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onPreviewDoc(doc);
                          }}
                          className="w-full p-3 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/70 dark:border-slate-700/50 flex items-center justify-between gap-3 text-left hover:bg-white dark:hover:bg-slate-800"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                              {doc.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {CATEGORY_LABELS[doc.category][lang]} · {doc.expiryDate}
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold tabular-nums shrink-0 ${
                              diffDays < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : urgent
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {diffDays < 0
                              ? lang === 'id'
                                ? `Lewat ${Math.abs(diffDays)} hr`
                                : `${Math.abs(diffDays)}d late`
                              : lang === 'id'
                              ? `${diffDays} hari lagi`
                              : `${diffDays}d left`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPengingat();
                  }}
                  className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <CalendarClock className="w-4 h-4" />
                  <span>
                    {lang === 'id' ? 'Kelola Pengingat Lengkap' : 'Open Full Reminders'}
                  </span>
                </button>
              </div>
            );
          })()}

          {/* BULK ZIP EXPORT */}
          {tool === 'bulk_zip' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Nama File Arsip (.zip)' : 'Archive Name (.zip)'}
                </label>
                <input
                  type="text"
                  value={zipArchiveName}
                  onChange={(e) => setZipArchiveName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {lang === 'id' ? 'Format Dokumen di Dalam ZIP' : 'Export Format inside ZIP'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'pdf', label: 'PDF' },
                      { id: 'jpg', label: 'JPG' },
                      { id: 'both', label: 'PDF + JPG' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setZipFormat(opt.id)}
                      className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
                        zipFormat === opt.id
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                  {zipSelectedIds.length}/{activeDocs.length}{' '}
                  {lang === 'id' ? 'dokumen dipilih' : 'selected'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZipSelectedIds(activeDocs.map((d) => d.id))}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[11px] font-semibold"
                  >
                    {lang === 'id' ? 'Semua' : 'All'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setZipSelectedIds(
                        activeDocs
                          .filter((d) => d.category === 'identitas' || d.category === 'keluarga')
                          .map((d) => d.id)
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[11px] font-semibold"
                  >
                    {lang === 'id' ? 'Identitas & KK' : 'IDs & Family'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setZipSelectedIds([])}
                    className="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold"
                  >
                    {lang === 'id' ? 'Kosongkan' : 'Clear'}
                  </button>
                </div>
              </div>

              {activeDocs.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  {lang === 'id' ? 'Belum ada dokumen di brankas.' : 'No documents in vault.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {activeDocs.map((doc) => {
                    const checked = zipSelectedIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/70 dark:border-slate-700/50 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setZipSelectedIds((prev) =>
                                checked ? prev.filter((id) => id !== doc.id) : [...prev, doc.id]
                              )
                            }
                            className="rounded text-sky-600 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug break-words">
                              {doc.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {CATEGORY_LABELS[doc.category][lang]}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          {doc.pages.length} hal
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                disabled={zipSelectedIds.length === 0 || zipProgress !== null}
                onClick={async () => {
                  const chosen = activeDocs.filter((d) => zipSelectedIds.includes(d.id));
                  if (chosen.length === 0) return;
                  setZipProgress(5);
                  try {
                    const count = await exportDocumentsToZip(chosen, {
                      format: zipFormat,
                      archiveName: zipArchiveName,
                      onProgress: setZipProgress,
                    });
                    onNotify(`${count} dokumen diekspor ke file ZIP`);
                    onClose();
                  } finally {
                    setZipProgress(null);
                  }
                }}
                className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <FolderArchive className="w-4 h-4" />
                <span className="tabular-nums">
                  {zipProgress !== null
                    ? lang === 'id'
                      ? `Mengemas Arsip ZIP (${zipProgress}%)...`
                      : `Creating ZIP (${zipProgress}%)...`
                    : lang === 'id'
                    ? `Unduh Arsip ZIP (${zipSelectedIds.length} dokumen)`
                    : `Download ZIP (${zipSelectedIds.length} docs)`}
                </span>
              </button>
            </div>
          )}
        </div>
        </motion.div>
      </motion.div>
    </ModalPortal>
  );
};

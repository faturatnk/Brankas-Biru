import React from 'react';
import { motion } from 'motion/react';
import {
  Box,
  ChevronRight,
  FileImage,
  FilePlus2,
  FileText,
  Layers,
  Minimize2,
  MoreHorizontal,
  ShieldCheck,
} from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  FamilyMember,
  UserProfile,
  VaultDocument,
  VaultSettings,
  WidgetConfig,
} from '../types/vault';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';
import { PdfToolId } from '../utils/pdfStudio';
import { InteractiveWidgets } from './InteractiveWidgets';
import { MascotSVG } from './MascotSVG';
import { ToolKey } from './ToolsSheetAndModals';

interface BerandaViewProps {
  profile: UserProfile;
  settings: VaultSettings;
  documents: VaultDocument[];
  members: FamilyMember[];
  widgets: WidgetConfig[];
  selectedMemberId: string;
  lang: AppLanguage;
  onSelectMember: (id: string) => void;
  onNavigateTab: (tab: 'brankas' | 'paket' | 'pengingat' | 'pengaturan') => void;
  onOpenBackup: () => void;
  onOpenAllTools: () => void;
  onOpenTool: (tool: ToolKey) => void;
  onOpenPdfTool: (tool: PdfToolId) => void;
  onPreviewDoc: (doc: VaultDocument) => void;
  onOpenAddDoc: () => void;
  onOpenWidgetSettings: () => void;
  onNotify: (msg: string) => void;
}

export const BerandaView: React.FC<BerandaViewProps> = ({
  documents,
  members,
  settings,
  widgets,
  selectedMemberId,
  lang,
  onSelectMember,
  onNavigateTab,
  onOpenBackup,
  onOpenAllTools,
  onOpenPdfTool,
  onPreviewDoc,
  onOpenAddDoc,
  onOpenWidgetSettings,
  onNotify,
}) => {
  const activeDocs = documents.filter((d) => !d.deletedAt);
  const filteredRecent = (
    selectedMemberId === 'all'
      ? activeDocs
      : activeDocs.filter((d) => d.ownerId === selectedMemberId)
  )
    .slice()
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);

  const now = new Date();
  const soonExpiringCount = activeDocs.filter((d) => {
    if (!d.expiryDate) return false;
    const diffDays = (new Date(d.expiryDate).getTime() - now.getTime()) / 86400_000;
    return diffDays <= 30;
  }).length;

  const hasBackup = Boolean(settings.lastBackupAt);

  const formatRelDate = (iso: string) => {
    const dt = new Date(iso);
    const diffDays = Math.floor((now.getTime() - dt.getTime()) / 86400_000);
    if (diffDays <= 0) return lang === 'id' ? 'hari ini' : 'today';
    if (diffDays === 1) return lang === 'id' ? 'kemarin' : 'yesterday';
    return dt.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
      day: 'numeric',
      month: 'short',
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Grid: Hero Status Card + Backup Card side-by-side on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Hero Blue Security Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 blue-hero-glass rounded-3xl p-5 sm:p-6 text-white flex flex-col justify-between relative overflow-hidden"
        >
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-sky-300/15 blur-2xl" />
          <div className="flex items-start gap-4 relative z-10">
            <div className="h-12 w-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-sky-100" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                {soonExpiringCount === 0
                  ? lang === 'id'
                    ? 'Semua dokumen aman'
                    : 'All documents secure'
                  : lang === 'id'
                  ? `${soonExpiringCount} dokumen perlu dicek`
                  : `${soonExpiringCount} documents expiring soon`}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-sky-100/85">
                {soonExpiringCount === 0
                  ? lang === 'id'
                    ? 'Terenkripsi lokal AES-256 · Tidak ada yang kedaluwarsa dalam 30 hari'
                    : 'AES-256 local encryption · Nothing expiring within 30 days'
                  : lang === 'id'
                  ? 'Ada dokumen yang segera berakhir dalam 30 hari ke depan'
                  : 'Some documents expire within the next 30 days'}
              </p>
            </div>
          </div>

          {/* 3-Column Metrics Tray */}
          <div className="mt-5 grid grid-cols-3 rounded-2xl bg-white/12 backdrop-blur-md border border-white/15 divide-x divide-white/15 relative z-10">
            <button
              type="button"
              onClick={() => onNavigateTab('brankas')}
              className="min-w-0 py-3 px-1.5 sm:py-3.5 sm:px-2 text-center hover:bg-white/10 transition-colors rounded-l-2xl"
            >
              <div className="text-lg sm:text-2xl font-bold tabular-nums">{activeDocs.length}</div>
              <div className="text-[11px] sm:text-xs text-sky-100/85 mt-0.5 leading-tight break-words">
                {lang === 'id' ? 'Dokumen' : 'Documents'}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('pengaturan')}
              className="min-w-0 py-3 px-1.5 sm:py-3.5 sm:px-2 text-center hover:bg-white/10 transition-colors"
            >
              <div className="text-lg sm:text-2xl font-bold tabular-nums">{members.length}</div>
              <div className="text-[11px] sm:text-xs text-sky-100/85 mt-0.5 leading-tight break-words">
                {lang === 'id' ? 'Anggota' : 'Members'}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('pengingat')}
              className="min-w-0 py-3 px-1.5 sm:py-3.5 sm:px-2 text-center hover:bg-white/10 transition-colors rounded-r-2xl"
            >
              <div className="text-lg sm:text-2xl font-bold tabular-nums">{soonExpiringCount}</div>
              <div className="text-[11px] sm:text-xs text-sky-100/85 mt-0.5 leading-tight break-words">
                {lang === 'id' ? 'Pengingat' : 'Reminders'}
              </div>
            </button>
          </div>
        </motion.div>

        {/* Backup Callout Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className={`lg:col-span-5 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-colors ${
            hasBackup
              ? 'softglass'
              : 'bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-700/40 backdrop-blur-xl'
          }`}
        >
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
            <MascotSVG mood={hasBackup ? 'happy' : 'alert'} className="w-12 h-12 sm:w-14 sm:h-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                {hasBackup
                  ? lang === 'id'
                    ? 'Cadangan terenkripsi aktif'
                    : 'Encrypted backup active'
                  : lang === 'id'
                  ? 'Eh, belum backup nih!'
                  : 'No backup yet!'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {hasBackup
                  ? lang === 'id'
                    ? `Terakhir dicadangkan ${formatRelDate(settings.lastBackupAt!)}`
                    : `Last backed up ${formatRelDate(settings.lastBackupAt!)}`
                  : lang === 'id'
                  ? 'Yuk amankan dokumenmu sekarang.'
                  : 'Export an encrypted backup file now.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenBackup}
            className="w-full sm:w-auto shrink-0 min-h-[42px] sm:min-h-[44px] px-4 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-95 text-xs sm:text-sm font-semibold text-white shadow-sm shadow-sky-600/20 transition-all whitespace-nowrap"
          >
            Backup
          </button>
        </motion.div>
      </div>

      {/* Alat Cepat (Quick Tools) */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'id' ? 'Alat cepat' : 'Quick tools'}
          </h2>
          <button
            type="button"
            onClick={onOpenAddDoc}
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-800 px-3 py-1.5 rounded-xl hover:bg-sky-500/10 transition-colors"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{lang === 'id' ? 'Tambah Dokumen' : 'Add Document'}</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-4">
          {[
            {
              label: lang === 'id' ? 'Paket Berkas' : 'Bundles',
              icon: Box,
              onClick: () => onNavigateTab('paket'),
              tint: 'softglass text-sky-700 dark:text-sky-300',
            },
            {
              label: lang === 'id' ? 'Kompres PDF' : 'Compress PDF',
              icon: Minimize2,
              onClick: () => onOpenPdfTool('compress_pdf'),
              tint: 'softglass text-sky-700 dark:text-sky-300',
            },
            {
              label: lang === 'id' ? 'Gabung PDF' : 'Merge PDF',
              icon: Layers,
              onClick: () => onOpenPdfTool('merge_pdf'),
              tint: 'softglass text-sky-700 dark:text-sky-300',
            },
            {
              label: lang === 'id' ? 'Lainnya' : 'More',
              icon: MoreHorizontal,
              onClick: onOpenAllTools,
              tint: 'bg-sky-100/80 dark:bg-sky-900/40 border border-sky-200/80 dark:border-sky-700/40 text-sky-800 dark:text-sky-200',
            },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <motion.button
                key={tool.label}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={tool.onClick}
                className="min-w-0 flex flex-col items-center gap-1.5 sm:gap-2 group"
              >
                <div
                  className={`h-12 w-12 sm:h-16 sm:w-16 rounded-2xl flex items-center justify-center transition-transform group-hover:-translate-y-0.5 ${tool.tint}`}
                >
                  <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <span className="w-full text-[11px] sm:text-xs font-medium text-slate-700 dark:text-slate-300 text-center leading-tight break-words">
                  {tool.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Interactive Home Screen Widgets */}
      <InteractiveWidgets
        widgets={widgets}
        documents={documents}
        members={members}
        selectedMemberId={selectedMemberId}
        lang={lang}
        onSelectMember={onSelectMember}
        onPreviewDoc={onPreviewDoc}
        onOpenReminders={() => onNavigateTab('pengingat')}
        onOpenWidgetSettings={onOpenWidgetSettings}
        onNotify={onNotify}
      />

      {/* Terbaru (Recent Documents) */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'id' ? 'Terbaru' : 'Recent'}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('brankas')}
            className="flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-800 min-h-[36px] px-2 rounded-xl hover:bg-sky-500/10 transition-colors"
          >
            <span>{lang === 'id' ? 'Lihat Brankas' : 'Open Vault'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {filteredRecent.length === 0 ? (
          <div className="softglass rounded-3xl p-8 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {lang === 'id' ? 'Belum ada dokumen di kategori ini.' : 'No documents found.'}
            </p>
            <button
              type="button"
              onClick={onOpenAddDoc}
              className="mt-3 min-h-[44px] px-5 py-2 rounded-2xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors"
            >
              {lang === 'id' ? 'Tambah Dokumen Pertama' : 'Add First Document'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRecent.map((doc) => (
              <motion.div
                key={doc.id}
                whileTap={{ scale: 0.99 }}
                onClick={() => onPreviewDoc(doc)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onPreviewDoc(doc)}
                className="softglass rounded-3xl p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/90 dark:hover:bg-slate-800/80 transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="h-14 w-14 rounded-2xl overflow-hidden bg-sky-50/90 dark:bg-slate-800/90 border border-sky-200/70 dark:border-slate-700/50 p-1 flex items-center justify-center shrink-0">
                    {doc.pages[0] ? (
                      <img
                        src={doc.pages[0]}
                        alt={doc.title}
                        className="max-h-full max-w-full object-contain rounded-lg"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-sky-600">
                        <FileText className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                      {doc.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{CATEGORY_LABELS[doc.category][lang]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {doc.pages.length} {lang === 'id' ? 'halaman' : 'pages'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelDate(doc.updatedAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadDocumentAsPDF(doc);
                      onNotify(`${doc.title}.pdf diunduh`);
                    }}
                    title="Unduh PDF"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 transition-colors"
                  >
                    <FileText className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadDocumentAsJPG(doc);
                      onNotify(`${doc.title}.jpg diunduh`);
                    }}
                    title="Unduh JPG"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 transition-colors"
                  >
                    <FileImage className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

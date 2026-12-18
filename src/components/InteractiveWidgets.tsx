import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  FileImage,
  FileText,
  Pin,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  FamilyMember,
  VaultDocument,
  WidgetConfig,
} from '../types/vault';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';

interface InteractiveWidgetsProps {
  widgets: WidgetConfig[];
  documents: VaultDocument[];
  members: FamilyMember[];
  selectedMemberId: string;
  lang: AppLanguage;
  onSelectMember: (memberId: string) => void;
  onPreviewDoc: (doc: VaultDocument) => void;
  onOpenReminders: () => void;
  onOpenWidgetSettings: () => void;
  onNotify: (msg: string) => void;
}

export const InteractiveWidgets: React.FC<InteractiveWidgetsProps> = React.memo(({
  widgets,
  documents,
  members,
  selectedMemberId,
  lang,
  onSelectMember,
  onPreviewDoc,
  onOpenReminders,
  onOpenWidgetSettings,
  onNotify,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);
  const pinnedDocs = useMemo(() => activeDocs.filter((d) => d.isPinnedWidget).slice(0, 4), [activeDocs]);

  const expiringDocs = useMemo(() => {
    const nowMs = Date.now();
    return activeDocs
      .filter((d) => d.expiryDate)
      .map((d) => {
        const diffDays = Math.ceil((new Date(d.expiryDate!).getTime() - nowMs) / 86400_000);
        return { doc: d, diffDays };
      })
      .sort((a, b) => a.diffDays - b.diffDays)
      .slice(0, 3);
  }, [activeDocs]);

  const memberCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of activeDocs) {
      map.set(d.ownerId, (map.get(d.ownerId) || 0) + 1);
    }
    return map;
  }, [activeDocs]);

  const enabledWidgets = useMemo(() => widgets.filter((w) => w.enabled), [widgets]);
  if (enabledWidgets.length === 0) return null;

  const handleCopyNumber = async (e: React.MouseEvent, doc: VaultDocument) => {
    e.stopPropagation();
    if (!doc.docNumber) return;
    try {
      await navigator.clipboard.writeText(doc.docNumber);
      setCopiedId(doc.id);
      onNotify(
        lang === 'id'
          ? `Nomor ${doc.title} disalin ke papan klip`
          : `${doc.title} number copied`
      );
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify(lang === 'id' ? 'Tidak dapat menyalin nomor' : 'Copy failed');
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {lang === 'id' ? 'Widget Layar Utama' : 'Home Screen Widgets'}
        </h2>
        <button
          onClick={onOpenWidgetSettings}
          className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 min-h-[36px] px-2 rounded-xl hover:bg-sky-500/10 transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Atur Widget' : 'Customize'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {enabledWidgets.map((widget) => {
          if (widget.type === 'pinned_docs') {
            return (
              <div
                key={widget.id}
                className="softglass rounded-3xl p-4 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded-xl bg-sky-500/12 dark:bg-sky-400/15 flex items-center justify-center text-sky-700 dark:text-sky-300">
                      <Pin className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? 'Akses Cepat' : 'Quick Access'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lang === 'id' ? 'Dokumen disematkan' : 'Pinned documents'}
                      </p>
                    </div>
                  </div>
                </div>

                {pinnedDocs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    {lang === 'id'
                      ? 'Sematkan KTP atau KK dari preview dokumen untuk akses 1-tap.'
                      : 'Pin documents from preview for 1-tap access.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pinnedDocs.map((doc) => (
                      <div
                        key={doc.id}
                        onClick={() => onPreviewDoc(doc)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && onPreviewDoc(doc)}
                        className="group flex items-start sm:items-center justify-between gap-2 rounded-2xl bg-white/70 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 p-2.5 border border-slate-200/60 dark:border-slate-700/50 cursor-pointer transition-all active:scale-[0.98]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                            {doc.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 break-all tabular-nums">
                            {doc.docNumber || CATEGORY_LABELS[doc.category][lang]}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {doc.docNumber && (
                            <button
                              type="button"
                              onClick={(e) => handleCopyNumber(e, doc)}
                              title={lang === 'id' ? 'Salin nomor' : 'Copy number'}
                              className="h-8 w-8 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                            >
                              {copiedId === doc.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadDocumentAsPDF(doc);
                              onNotify(`${doc.title}.pdf diunduh`);
                            }}
                            title="Unduh PDF"
                            className="h-8 w-8 flex items-center justify-center rounded-xl text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadDocumentAsJPG(doc);
                              onNotify(`${doc.title}.jpg diunduh`);
                            }}
                            title="Unduh JPG"
                            className="h-8 w-8 flex items-center justify-center rounded-xl text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 transition-colors"
                          >
                            <FileImage className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          if (widget.type === 'expiry_radar') {
            return (
              <div
                key={widget.id}
                className="softglass rounded-3xl p-4 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-700 dark:text-amber-300">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? 'Radar Masa Berlaku' : 'Expiry Radar'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lang === 'id' ? 'Pantauan kedaluwarsa' : 'Expiration watch'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={onOpenReminders}
                    className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    {lang === 'id' ? 'Semua' : 'All'}
                  </button>
                </div>

                {expiringDocs.length === 0 ? (
                  <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Belum ada dokumen dengan tanggal kedaluwarsa.'
                      : 'No documents with expiry dates.'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {expiringDocs.map(({ doc, diffDays }) => {
                      const isUrgent = diffDays <= 30;
                      const pct = Math.max(8, Math.min(100, Math.round((diffDays / 90) * 100)));
                      return (
                        <div
                          key={doc.id}
                          onClick={() => onPreviewDoc(doc)}
                          className="rounded-2xl bg-white/70 dark:bg-slate-800/60 p-3 border border-slate-200/60 dark:border-slate-700/50 cursor-pointer hover:bg-white dark:hover:bg-slate-800 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2 text-xs">
                            <span className="min-w-0 flex-1 font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                              {doc.title}
                            </span>
                            <span
                              className={`font-semibold tabular-nums shrink-0 ${
                                diffDays < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isUrgent
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {diffDays < 0
                                ? lang === 'id'
                                  ? `Lewat ${Math.abs(diffDays)} hari`
                                  : `${Math.abs(diffDays)}d overdue`
                                : lang === 'id'
                                ? `${diffDays} hari lagi`
                                : `${diffDays}d left`}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isUrgent ? 'bg-amber-500' : 'bg-sky-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (widget.type === 'family_switch') {
            return (
              <div
                key={widget.id}
                className="softglass rounded-3xl p-4 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded-xl bg-sky-500/12 dark:bg-sky-400/15 flex items-center justify-center text-sky-700 dark:text-sky-300">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? 'Brankas Anggota' : 'Member Vaults'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lang === 'id' ? 'Filter instan per pemilik' : 'Instant owner filter'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onSelectMember('all')}
                    className={`w-full flex items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-semibold transition-all ${
                      selectedMemberId === 'all'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'bg-white/70 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{lang === 'id' ? 'Semua Anggota' : 'All Members'}</span>
                    <span className="tabular-nums opacity-85">{activeDocs.length}</span>
                  </button>
                  {members.map((m) => {
                    const count = memberCounts.get(m.id) || 0;
                    const active = selectedMemberId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectMember(m.id)}
                        className={`w-full flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-xs font-semibold transition-all ${
                          active
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-white/70 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 flex-1 text-left">
                          <span
                            className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                            style={{ backgroundColor: m.color }}
                          >
                            {m.name.charAt(0).toUpperCase()}
                          </span>
                          <span className="leading-snug break-words">{m.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums opacity-85">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }

          return null;
        })}
      </div>
    </section>
  );
});

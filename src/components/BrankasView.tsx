import React, { useMemo, useState } from 'react';
import {
  Eye,
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  LayoutGrid,
  List,
  Pencil,
  Pin,
  Plus,
  ShieldAlert,
  Star,
  Users,
} from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  DocCategory,
  FamilyMember,
  VaultDocument,
} from '../types/vault';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';
import { SmartDocThumbnail } from './SmartDocThumbnail';

type BrankasCategoryFilter = 'favorit' | 'all' | DocCategory;

const CATEGORY_DOT_COLORS: Record<'all' | DocCategory, string> = {
  all: 'bg-sky-500',
  identitas: 'bg-blue-500',
  keluarga: 'bg-indigo-500',
  pendidikan: 'bg-violet-500',
  keuangan: 'bg-cyan-500',
  kendaraan: 'bg-emerald-500',
  kesehatan: 'bg-teal-500',
  properti: 'bg-amber-500',
  lainnya: 'bg-slate-400',
};

interface BrankasViewProps {
  documents: VaultDocument[];
  members: FamilyMember[];
  selectedMemberId: string;
  lang: AppLanguage;
  onSelectMember: (id: string) => void;
  onPreviewDoc: (doc: VaultDocument) => void;
  onEditDoc: (doc: VaultDocument) => void;
  onOpenAddDoc: () => void;
  onOpenFamily: () => void;
  onToggleFavorite: (doc: VaultDocument) => void;
  onNotify: (msg: string) => void;
}

export const BrankasView: React.FC<BrankasViewProps> = React.memo(({
  documents,
  members,
  selectedMemberId,
  lang,
  onSelectMember,
  onPreviewDoc,
  onEditDoc,
  onOpenAddDoc,
  onOpenFamily,
  onToggleFavorite,
  onNotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<BrankasCategoryFilter>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);

  const memberDocs = useMemo(
    () =>
      selectedMemberId === 'all'
        ? activeDocs
        : activeDocs.filter((d) => d.ownerId === selectedMemberId),
    [activeDocs, selectedMemberId]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      favorit: 0,
      all: memberDocs.length,
    };
    for (const d of memberDocs) {
      if (d.isFavorite) counts.favorit++;
      counts[d.category] = (counts[d.category] || 0) + 1;
    }
    return counts;
  }, [memberDocs]);

  const ownerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) map.set(m.id, m.name);
    return map;
  }, [members]);

  const filteredDocs = useMemo(() => {
    return memberDocs
      .filter((d) => {
        if (selectedCategory === 'all') return true;
        if (selectedCategory === 'favorit') return Boolean(d.isFavorite);
        return d.category === selectedCategory;
      })
      .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0));
  }, [memberDocs, selectedCategory]);

  const categories: BrankasCategoryFilter[] = useMemo(
    () => [
      'favorit',
      'all',
      'identitas',
      'keluarga',
      'pendidikan',
      'keuangan',
      'kendaraan',
      'kesehatan',
      'properti',
      'lainnya',
    ],
    []
  );

  const getOwnerName = (id: string) => ownerMap.get(id) || 'Utama';

  const formatBytes = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-5">
      {/* Document Count + View Mode Toggle */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
          {lang === 'id'
            ? `${activeDocs.length} berkas tersimpan terenkripsi lokal`
            : `${activeDocs.length} locally encrypted documents`}
        </p>

        <div className="flex items-center rounded-2xl softglass p-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            aria-label="Tampilan Grid"
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
              viewMode === 'grid'
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-label="Tampilan Daftar"
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
              viewMode === 'list'
                ? 'bg-sky-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
            }`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Instagram-Story Style Family Member Strip */}
      <div className="flex items-start gap-3.5 overflow-x-auto pt-0.5 pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => onSelectMember('all')}
          className="flex flex-col items-center shrink-0 group focus:outline-none"
        >
          <div
            className={`h-[62px] w-[62px] rounded-full p-[2.5px] transition-all group-active:scale-95 ${
              selectedMemberId === 'all'
                ? 'bg-gradient-to-tr from-[#0A58CA] via-sky-500 to-cyan-400 shadow-sm shadow-sky-600/20'
                : 'bg-slate-300/80 dark:bg-slate-700/80'
            }`}
          >
            <div className="h-full w-full rounded-full p-[2.5px] bg-[#F2F6FC] dark:bg-[#070D19]">
              <div className="h-full w-full rounded-full bg-white dark:bg-slate-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shadow-xs">
                <Users className="w-5 h-5" />
              </div>
            </div>
          </div>
          <span
            className={`mt-1.5 text-[11px] font-semibold max-w-[66px] truncate leading-tight ${
              selectedMemberId === 'all'
                ? 'text-sky-700 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'id' ? 'Semua' : 'All'}
          </span>
        </button>

        {members.map((m) => {
          const active = selectedMemberId === m.id;
          const initials = m.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join('');
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMember(m.id)}
              className="flex flex-col items-center shrink-0 group focus:outline-none"
            >
              <div
                className={`h-[62px] w-[62px] rounded-full p-[2.5px] transition-all group-active:scale-95 ${
                  active ? 'shadow-sm shadow-sky-600/20' : 'bg-slate-300/80 dark:bg-slate-700/80'
                }`}
                style={
                  active
                    ? { background: `linear-gradient(135deg, ${m.color}, #38BDF8)` }
                    : undefined
                }
              >
                <div className="h-full w-full rounded-full p-[2.5px] bg-[#F2F6FC] dark:bg-[#070D19]">
                  <div
                    className="h-full w-full rounded-full flex items-center justify-center text-white text-sm font-bold shadow-xs"
                    style={{ backgroundColor: m.color }}
                  >
                    {initials || 'U'}
                  </div>
                </div>
              </div>
              <span
                className={`mt-1.5 text-[11px] font-semibold max-w-[66px] truncate leading-tight ${
                  active
                    ? 'text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m.name}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenFamily}
          aria-label={lang === 'id' ? 'Kelola anggota keluarga' : 'Manage family members'}
          className="flex flex-col items-center shrink-0 group focus:outline-none"
        >
          <div className="h-[62px] w-[62px] rounded-full p-[2.5px] border-2 border-dashed border-sky-400/70 dark:border-sky-500/50 bg-sky-500/5 group-hover:bg-sky-500/12 flex items-center justify-center text-sky-600 dark:text-sky-400 transition-all group-active:scale-95">
            <Plus className="w-5 h-5" />
          </div>
          <span className="mt-1.5 text-[11px] font-semibold max-w-[66px] truncate leading-tight text-slate-600 dark:text-slate-400">
            {lang === 'id' ? 'Anggota' : 'Members'}
          </span>
        </button>
      </div>

      {/* Document Category Filter Buttons (Favorit first with Star icon, others with color dot) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {categories.map((cat) => {
          const isFavorite = cat === 'favorit';
          const isAll = cat === 'all';
          const count = categoryCounts[cat] || 0;
          const active = selectedCategory === cat;
          const label = isFavorite
            ? lang === 'id'
              ? 'Favorit'
              : 'Favorites'
            : isAll
            ? lang === 'id'
              ? 'Semua'
              : 'All'
            : CATEGORY_LABELS[cat][lang];

          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                active
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                  : 'softglass text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              {isFavorite ? (
                <Star
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active
                      ? 'fill-amber-300 text-amber-200'
                      : 'fill-amber-400 text-amber-500'
                  }`}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${CATEGORY_DOT_COLORS[cat]} ${
                    active ? 'ring-2 ring-white/90' : ''
                  }`}
                />
              )}
              <span>{label}</span>
              <span className={`tabular-nums ${active ? 'text-sky-100' : 'text-slate-400'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Document Grid or List */}
      {filteredDocs.length === 0 ? (
        <div className="softglass rounded-3xl p-10 text-center">
          <FolderOpen className="w-10 h-10 text-sky-500/60 mx-auto" />
          <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Tidak ada berkas ditemukan' : 'No documents found'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Coba ubah filter kategori atau tambahkan berkas baru.'
              : 'Try changing filters or add a new document.'}
          </p>
          {activeDocs.length === 0 && (
            <button
              type="button"
              onClick={onOpenAddDoc}
              className="mt-4 inline-flex items-center gap-2 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{lang === 'id' ? 'Tambah Dokumen' : 'Add Document'}</span>
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => (
            <div
              key={doc.id}
              onClick={() => onPreviewDoc(doc)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onPreviewDoc(doc)}
              className="cv-card softglass rounded-3xl overflow-hidden cursor-pointer active:scale-[0.985] transition-transform duration-100 flex flex-col justify-between group"
            >
              <SmartDocThumbnail src={doc.pages[0]} alt={doc.title} variant="card">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(doc);
                  }}
                  aria-label={lang === 'id' ? 'Tandai Favorit' : 'Toggle Favorite'}
                  title={lang === 'id' ? 'Favorit' : 'Favorite'}
                  className={`absolute top-2.5 left-2.5 h-8 w-8 rounded-full flex items-center justify-center shadow-sm transition-all active:scale-90 ${
                    doc.isFavorite
                      ? 'bg-amber-500 text-white'
                      : 'bg-white/95 dark:bg-slate-900/95 text-slate-400 hover:text-amber-500'
                  }`}
                >
                  <Star className={`w-4 h-4 ${doc.isFavorite ? 'fill-white' : ''}`} />
                </button>
                {(doc.isPinnedWidget || doc.isEmergency) && (
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {doc.isPinnedWidget && (
                      <span
                        title="Disematkan di Widget"
                        className="h-7 w-7 rounded-full bg-white/95 dark:bg-slate-900/95 flex items-center justify-center text-sky-600 shadow-sm"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </span>
                    )}
                    {doc.isEmergency && (
                      <span
                        title="Dokumen Darurat"
                        className="h-7 w-7 rounded-full bg-white/95 dark:bg-slate-900/95 flex items-center justify-center text-amber-600 shadow-sm"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                )}
              </SmartDocThumbnail>

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                    {doc.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className={`font-medium ${CATEGORY_LABELS[doc.category].color}`}>
                      {CATEGORY_LABELS[doc.category][lang]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getOwnerName(doc.ownerId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatBytes(doc.fileSizeBytes)}</span>
                  </div>
                  {doc.docNumber && (
                    <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums break-all">
                      {doc.docNumber}
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-slate-700/50 flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPreviewDoc(doc);
                    }}
                    title={lang === 'id' ? 'Lihat tanpa mengunduh' : 'View without downloading'}
                    className="flex-[1.3] min-h-[38px] rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm shadow-sky-600/20 transition-all"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Lihat' : 'View'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditDoc(doc);
                    }}
                    aria-label={lang === 'id' ? 'Edit dokumen' : 'Edit document'}
                    title={lang === 'id' ? 'Edit nama, tanggal, kategori' : 'Edit details'}
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-200/75 dark:bg-slate-800 hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadDocumentAsPDF(doc);
                      onNotify(`${doc.title}.pdf diunduh`);
                    }}
                    title={lang === 'id' ? 'Unduh PDF' : 'Download PDF'}
                    className="flex-1 min-h-[38px] rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadDocumentAsJPG(doc);
                      onNotify(`${doc.title}.jpg diunduh`);
                    }}
                    title={lang === 'id' ? 'Unduh JPG' : 'Download JPG'}
                    className="flex-1 min-h-[38px] rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
                  >
                    <FileImage className="w-3.5 h-3.5" />
                    <span>JPG</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredDocs.map((doc) => (
            <div
              key={doc.id}
              onClick={() => onPreviewDoc(doc)}
              className="cv-row softglass rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 cursor-pointer hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <SmartDocThumbnail src={doc.pages[0]} alt={doc.title} variant="list" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                    {doc.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                    <span>{CATEGORY_LABELS[doc.category][lang]}</span>
                    <span>·</span>
                    <span className="tabular-nums">{doc.docNumber || '-'}</span>
                    <span>·</span>
                    <span className="tabular-nums">{doc.pages.length} hal</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(doc);
                  }}
                  aria-label={lang === 'id' ? 'Tandai Favorit' : 'Toggle Favorite'}
                  className={`sm:hidden min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                    doc.isFavorite
                      ? 'bg-amber-500/15 text-amber-500'
                      : 'text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-amber-500'
                  }`}
                >
                  <Star className={`w-4 h-4 ${doc.isFavorite ? 'fill-amber-400' : ''}`} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60 dark:border-slate-700/50">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(doc);
                  }}
                  aria-label={lang === 'id' ? 'Tandai Favorit' : 'Toggle Favorite'}
                  className={`hidden sm:flex min-h-[40px] min-w-[40px] rounded-xl items-center justify-center transition-colors ${
                    doc.isFavorite
                      ? 'bg-amber-500/15 text-amber-500'
                      : 'text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-amber-500'
                  }`}
                >
                  <Star className={`w-4 h-4 ${doc.isFavorite ? 'fill-amber-400' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPreviewDoc(doc);
                  }}
                  title={lang === 'id' ? 'Lihat tanpa mengunduh' : 'View without downloading'}
                  className="flex-1 sm:flex-none min-h-[38px] sm:min-h-[40px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Lihat' : 'View'}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditDoc(doc);
                  }}
                  aria-label={lang === 'id' ? 'Edit dokumen' : 'Edit document'}
                  title={lang === 'id' ? 'Edit nama, tanggal, kategori' : 'Edit details'}
                  className="min-h-[38px] sm:min-h-[40px] min-w-[38px] sm:min-w-[40px] rounded-xl bg-slate-200/75 dark:bg-slate-800 hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadDocumentAsPDF(doc);
                    onNotify(`${doc.title}.pdf diunduh`);
                  }}
                  title={lang === 'id' ? 'Unduh PDF' : 'Download PDF'}
                  className="flex-1 sm:flex-none min-h-[38px] sm:min-h-[40px] px-3 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-500/20"
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadDocumentAsJPG(doc);
                    onNotify(`${doc.title}.jpg diunduh`);
                  }}
                  title={lang === 'id' ? 'Unduh JPG' : 'Download JPG'}
                  className="flex-1 sm:flex-none min-h-[38px] sm:min-h-[40px] px-3 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-500/20"
                >
                  JPG
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

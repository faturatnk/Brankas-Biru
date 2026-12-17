import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  LayoutGrid,
  List,
  Pin,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  DocCategory,
  FamilyMember,
  VaultDocument,
} from '../types/vault';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';

interface BrankasViewProps {
  documents: VaultDocument[];
  members: FamilyMember[];
  selectedMemberId: string;
  lang: AppLanguage;
  onSelectMember: (id: string) => void;
  onPreviewDoc: (doc: VaultDocument) => void;
  onOpenAddDoc: () => void;
  onNotify: (msg: string) => void;
}

export const BrankasView: React.FC<BrankasViewProps> = ({
  documents,
  members,
  selectedMemberId,
  lang,
  onSelectMember,
  onPreviewDoc,
  onOpenAddDoc,
  onNotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | DocCategory>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeDocs
      .filter((d) => (selectedMemberId === 'all' ? true : d.ownerId === selectedMemberId))
      .filter((d) => (selectedCategory === 'all' ? true : d.category === selectedCategory))
      .filter((d) => {
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          d.docNumber.toLowerCase().includes(q) ||
          CATEGORY_LABELS[d.category][lang].toLowerCase().includes(q) ||
          (d.notes || '').toLowerCase().includes(q) ||
          (d.ocrText || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [activeDocs, lang, query, selectedCategory, selectedMemberId]);

  const categories: ('all' | DocCategory)[] = [
    'all',
    'identitas',
    'keluarga',
    'pendidikan',
    'keuangan',
    'kendaraan',
    'kesehatan',
    'properti',
    'lainnya',
  ];

  const getOwnerName = (id: string) => members.find((m) => m.id === id)?.name || 'Utama';

  const formatBytes = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {lang === 'id' ? 'Brankas Dokumen' : 'Document Vault'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? `${activeDocs.length} berkas tersimpan terenkripsi lokal`
              : `${activeDocs.length} locally encrypted documents`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-2xl softglass p-1">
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

          <button
            type="button"
            onClick={onOpenAddDoc}
            className="flex items-center gap-2 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-95 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 transition-all whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{lang === 'id' ? 'Tambah' : 'Add'}</span>
          </button>
        </div>
      </div>

      {/* Inline Search + Member filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'id'
                ? 'Cari KTP, KK, nomor NIK, atau catatan...'
                : 'Search documents, ID numbers, notes...'
            }
            className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl softglass text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
          />
        </div>

        {members.length > 1 && (
          <select
            value={selectedMemberId}
            onChange={(e) => onSelectMember(e.target.value)}
            className="min-h-[44px] px-4 rounded-2xl softglass text-sm font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
          >
            <option value="all">{lang === 'id' ? 'Semua Anggota' : 'All Members'}</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.relation})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {categories.map((cat) => {
          const isAll = cat === 'all';
          const count = isAll
            ? activeDocs.length
            : activeDocs.filter((d) => d.category === cat).length;
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-2xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                active
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                  : 'softglass text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              <span>{isAll ? (lang === 'id' ? 'Semua' : 'All') : CATEGORY_LABELS[cat][lang]}</span>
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
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => (
            <motion.div
              key={doc.id}
              layout
              whileTap={{ scale: 0.985 }}
              onClick={() => onPreviewDoc(doc)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onPreviewDoc(doc)}
              className="softglass rounded-3xl overflow-hidden cursor-pointer hover:shadow-lg hover:shadow-sky-900/10 transition-all flex flex-col justify-between group"
            >
              <div className="relative h-44 bg-sky-50/90 dark:bg-slate-800/90 p-2.5 flex items-center justify-center overflow-hidden">
                {doc.pages[0] ? (
                  <img
                    src={doc.pages[0]}
                    alt={doc.title}
                    className="max-h-full max-w-full w-auto h-auto object-contain rounded-xl shadow-xs group-hover:scale-[1.02] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-sky-600">
                    <FileText className="w-10 h-10" />
                  </div>
                )}
                {(doc.isPinnedWidget || doc.isEmergency) && (
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {doc.isPinnedWidget && (
                      <span
                        title="Disematkan di Widget"
                        className="h-7 w-7 rounded-full bg-white/85 dark:bg-slate-900/85 backdrop-blur-md flex items-center justify-center text-sky-600 shadow-sm"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </span>
                    )}
                    {doc.isEmergency && (
                      <span
                        title="Dokumen Darurat"
                        className="h-7 w-7 rounded-full bg-white/85 dark:bg-slate-900/85 backdrop-blur-md flex items-center justify-center text-amber-600 shadow-sm"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                )}
              </div>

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

                <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-slate-700/50 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadDocumentAsPDF(doc);
                      onNotify(`${doc.title}.pdf diunduh`);
                    }}
                    className="flex-1 min-h-[38px] rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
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
                    className="flex-1 min-h-[38px] rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <FileImage className="w-3.5 h-3.5" />
                    <span>JPG</span>
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredDocs.map((doc) => (
            <motion.div
              key={doc.id}
              layout
              onClick={() => onPreviewDoc(doc)}
              className="softglass rounded-2xl p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 cursor-pointer hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl bg-sky-50/90 dark:bg-slate-800/90 p-1 flex items-center justify-center shrink-0 border border-sky-200/60 dark:border-slate-700/50">
                  <img
                    src={doc.pages[0]}
                    alt={doc.title}
                    className="max-h-full max-w-full object-contain rounded-lg"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                    {doc.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                    <span>{CATEGORY_LABELS[doc.category][lang]}</span>
                    <span>·</span>
                    <span className="tabular-nums break-all">{doc.docNumber || '-'}</span>
                    <span>·</span>
                    <span className="tabular-nums">{doc.pages.length} hal</span>
                  </div>
                </div>
              </div>

              <div className="ml-auto sm:ml-0 flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadDocumentAsPDF(doc);
                    onNotify(`${doc.title}.pdf diunduh`);
                  }}
                  className="min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-500/20"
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
                  className="min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-500/20"
                >
                  JPG
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

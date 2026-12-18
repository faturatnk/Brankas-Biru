import React, { useDeferredValue, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { FileImage, FileText, Search, X } from 'lucide-react';
import { AppLanguage, CATEGORY_LABELS, VaultDocument } from '../types/vault';
import { downloadDocumentAsJPG, downloadDocumentAsPDF } from '../utils/exporter';
import { ModalPortal } from './ModalPortal';

interface QuickSearchModalProps {
  documents: VaultDocument[];
  lang: AppLanguage;
  onClose: () => void;
  onPreviewDoc: (doc: VaultDocument) => void;
  onNotify: (msg: string) => void;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  documents,
  lang,
  onClose,
  onPreviewDoc,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);

  const results = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return activeDocs.slice(0, 6);
    return activeDocs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.docNumber.toLowerCase().includes(q) ||
        CATEGORY_LABELS[d.category][lang].toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q) ||
        (d.ocrText || '').toLowerCase().includes(q)
    );
  }, [activeDocs, deferredQuery, lang]);

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+1rem)] sm:pt-[calc(var(--safe-top)+3.5rem)] pb-[calc(var(--safe-bottom)+1rem)] px-3 sm:px-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: -16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.97 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden"
        >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
          <Search className="w-5 h-5 text-sky-600 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'id'
                ? 'Pencarian cepat: ketik KTP, KK, NIK, Ijazah...'
                : 'Quick search: type ID, Passport, number...'
            }
            className="flex-1 bg-transparent text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none min-w-0"
          />
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
          {results.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {lang === 'id' ? 'Tidak ada dokumen yang cocok.' : 'No matching documents.'}
            </p>
          ) : (
            results.map((doc) => (
              <div
                key={doc.id}
                onClick={() => {
                  onClose();
                  onPreviewDoc(doc);
                }}
                className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-2.5 sm:gap-3 rounded-2xl p-2.5 hover:bg-sky-500/10 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-12 w-12 rounded-xl bg-sky-50/90 dark:bg-slate-800/90 p-1 flex items-center justify-center shrink-0 border border-sky-200/60 dark:border-slate-700/50">
                    <img
                      src={doc.pages[0]}
                      alt={doc.title}
                      loading="lazy"
                      decoding="async"
                      className="max-h-full max-w-full object-contain rounded-lg"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                      {doc.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                      <span>{CATEGORY_LABELS[doc.category][lang]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums break-all">{doc.docNumber || '-'}</span>
                    </div>
                  </div>
                </div>

                <div className="ml-auto sm:ml-0 flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadDocumentAsPDF(doc);
                      onNotify(`${doc.title}.pdf diunduh`);
                    }}
                    className="min-h-[36px] px-2.5 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-500/20 flex items-center gap-1"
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
                    className="min-h-[36px] px-2.5 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-500/20 flex items-center gap-1"
                  >
                    <FileImage className="w-3.5 h-3.5" />
                    <span>JPG</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        </motion.div>
      </motion.div>
    </ModalPortal>
  );
};

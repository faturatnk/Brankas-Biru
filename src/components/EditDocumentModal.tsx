import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, Pin, Save, ShieldAlert, Star, X } from 'lucide-react';
import {
  AppLanguage,
  CATEGORY_LABELS,
  DocCategory,
  FamilyMember,
  VaultDocument,
} from '../types/vault';
import { useBackHandler } from '../utils/backHandler';
import { CustomSelect } from './CustomSelect';
import { ModalPortal } from './ModalPortal';

interface EditDocumentModalProps {
  doc: VaultDocument;
  members: FamilyMember[];
  lang: AppLanguage;
  onClose: () => void;
  onSave: (updated: VaultDocument) => Promise<void> | void;
}

const DOC_CATEGORIES: DocCategory[] = [
  'identitas',
  'keluarga',
  'pendidikan',
  'keuangan',
  'kendaraan',
  'kesehatan',
  'properti',
  'lainnya',
];

export const EditDocumentModal: React.FC<EditDocumentModalProps> = ({
  doc,
  members,
  lang,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(doc.title);
  const [category, setCategory] = useState<DocCategory>(doc.category);
  const [docNumber, setDocNumber] = useState(doc.docNumber || '');
  const [ownerId, setOwnerId] = useState(
    doc.ownerId || members[0]?.id || 'member-primary'
  );
  const [expiryDate, setExpiryDate] = useState(doc.expiryDate || '');
  const [notes, setNotes] = useState(doc.notes || '');
  const [isFavorite, setIsFavorite] = useState(Boolean(doc.isFavorite));
  const [isPinnedWidget, setIsPinnedWidget] = useState(Boolean(doc.isPinnedWidget));
  const [isEmergency, setIsEmergency] = useState(Boolean(doc.isEmergency));
  const [errorText, setErrorText] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useBackHandler(true, onClose);

  useEffect(() => {
    setTitle(doc.title);
    setCategory(doc.category);
    setDocNumber(doc.docNumber || '');
    setOwnerId(doc.ownerId || members[0]?.id || 'member-primary');
    setExpiryDate(doc.expiryDate || '');
    setNotes(doc.notes || '');
    setIsFavorite(Boolean(doc.isFavorite));
    setIsPinnedWidget(Boolean(doc.isPinnedWidget));
    setIsEmergency(Boolean(doc.isEmergency));
    setErrorText('');
  }, [doc, members]);

  const ownerOptions =
    members.length > 0
      ? members.map((m) => ({
          value: m.id,
          label: m.name,
          subLabel: m.relation || undefined,
        }))
      : [{ value: ownerId || 'member-primary', label: lang === 'id' ? 'Utama' : 'Primary' }];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorText(
        lang === 'id' ? 'Nama dokumen tidak boleh kosong.' : 'Document name cannot be empty.'
      );
      return;
    }
    setIsSaving(true);
    setErrorText('');
    try {
      const updated: VaultDocument = {
        ...doc,
        title: cleanTitle,
        category,
        docNumber: docNumber.trim(),
        ownerId,
        expiryDate: expiryDate.trim() || undefined,
        notes: notes.trim() || undefined,
        isFavorite,
        isPinnedWidget,
        isEmergency,
        updatedAt: new Date().toISOString(),
      };
      await onSave(updated);
      onClose();
    } catch {
      setErrorText(
        lang === 'id'
          ? 'Gagal menyimpan perubahan. Coba lagi.'
          : 'Failed to save changes. Please try again.'
      );
      setIsSaving(false);
    }
  };

  return (
    <ModalPortal>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
      >
        <motion.form
          initial={{ y: 24, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          onSubmit={handleSubmit}
          className="w-full max-w-md max-h-[88dvh] rounded-3xl softglass-elevated shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                {lang === 'id' ? 'Edit Dokumen' : 'Edit Document'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {doc.title}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'id' ? 'Tutup' : 'Close'}
              className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Form Fields */}
          <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            {/* Title */}
            <div>
              <label
                htmlFor="edit-doc-title"
                className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                {lang === 'id' ? 'Nama Dokumen' : 'Document Name'}
              </label>
              <input
                id="edit-doc-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errorText) setErrorText('');
                }}
                placeholder={lang === 'id' ? 'Contoh: e-KTP / SIM A' : 'e.g. National ID / Passport'}
                maxLength={120}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Category & Owner */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  {lang === 'id' ? 'Kategori' : 'Category'}
                </label>
                <CustomSelect
                  value={category}
                  onChange={(val) => setCategory(val as DocCategory)}
                  title={lang === 'id' ? 'Pilih Kategori Dokumen' : 'Select Category'}
                  options={DOC_CATEGORIES.map((cat) => ({
                    value: cat,
                    label: CATEGORY_LABELS[cat][lang],
                  }))}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  {lang === 'id' ? 'Pemilik Berkas' : 'Owner'}
                </label>
                <CustomSelect
                  value={ownerId}
                  onChange={setOwnerId}
                  title={lang === 'id' ? 'Pilih Pemilik Berkas' : 'Select Owner'}
                  options={ownerOptions}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Document Number */}
            <div>
              <label
                htmlFor="edit-doc-number"
                className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                {lang === 'id' ? 'Nomor Dokumen (Opsional)' : 'Document Number (Optional)'}
              </label>
              <input
                id="edit-doc-number"
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder={lang === 'id' ? 'NIK, No. SIM, No. Paspor, dll.' : 'ID / license / passport number'}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Expiry Date */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="edit-doc-expiry"
                  className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>{lang === 'id' ? 'Tanggal Kedaluwarsa (Opsional)' : 'Expiry Date (Optional)'}</span>
                </label>
                {expiryDate && (
                  <button
                    type="button"
                    onClick={() => setExpiryDate('')}
                    className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    {lang === 'id' ? 'Hapus tanggal' : 'Clear date'}
                  </button>
                )}
              </div>
              <input
                id="edit-doc-expiry"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Kosongkan untuk dokumen seumur hidup (misalnya e-KTP atau Akta).'
                  : 'Leave blank for lifetime documents (e.g. birth certificate).'}
              </p>
            </div>

            {/* Notes */}
            <div>
              <label
                htmlFor="edit-doc-notes"
                className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                {lang === 'id' ? 'Catatan (Opsional)' : 'Notes (Optional)'}
              </label>
              <textarea
                id="edit-doc-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  lang === 'id'
                    ? 'Lokasi asli dokumen, catatan perpanjangan, dll.'
                    : 'Physical location, renewal notes, etc.'
                }
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Flags */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                {lang === 'id' ? 'Tanda & Akses Cepat' : 'Badges & Quick Access'}
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setIsFavorite((v) => !v)}
                  className={`min-h-[42px] px-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                    isFavorite
                      ? 'bg-amber-500/15 border-amber-400/70 text-amber-700 dark:text-amber-300'
                      : 'bg-white/60 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 shrink-0 ${isFavorite ? 'fill-amber-400' : ''}`} />
                  <span className="truncate">{lang === 'id' ? 'Favorit' : 'Star'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPinnedWidget((v) => !v)}
                  className={`min-h-[42px] px-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                    isPinnedWidget
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-700 dark:text-sky-300'
                      : 'bg-white/60 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{lang === 'id' ? 'Sematkan' : 'Pin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsEmergency((v) => !v)}
                  className={`min-h-[42px] px-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                    isEmergency
                      ? 'bg-rose-500/15 border-rose-400/70 text-rose-700 dark:text-rose-300'
                      : 'bg-white/60 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{lang === 'id' ? 'Darurat' : 'SOS'}</span>
                </button>
              </div>
            </div>

            {errorText && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{errorText}</p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-5 py-3.5 border-t border-slate-200/70 dark:border-slate-700/60 flex gap-2.5 shrink-0 bg-white/40 dark:bg-slate-900/40">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-2xl bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold"
            >
              {lang === 'id' ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm shadow-sky-600/25 disabled:opacity-50 transition-all"
            >
              <Save className="w-4 h-4" />
              <span>
                {isSaving
                  ? lang === 'id'
                    ? 'Menyimpan...'
                    : 'Saving...'
                  : lang === 'id'
                  ? 'Simpan Perubahan'
                  : 'Save Changes'}
              </span>
            </button>
          </div>
        </motion.form>
      </motion.div>
    </ModalPortal>
  );
};

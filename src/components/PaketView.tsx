import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Briefcase,
  Building2,
  Car,
  CheckCircle2,
  ChevronRight,
  Circle,
  Download,
  FlaskConical,
  GraduationCap,
  Heart,
  Home,
  Layers,
  Plane,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AppLanguage, DocCategory, DocumentPackage, VaultDocument } from '../types/vault';
import { useBackHandler } from '../utils/backHandler';
import { mergeDocumentsToPDF } from '../utils/exporter';
import { createStandardIndonesianPackages } from '../utils/standardPackages';
import { CustomSelect } from './CustomSelect';
import { MascotSVG } from './MascotSVG';
import { ModalPortal } from './ModalPortal';

interface PaketViewProps {
  packages: DocumentPackage[];
  documents: VaultDocument[];
  lang: AppLanguage;
  openCustomTrigger?: number;
  onUpdatePackages: (next: DocumentPackage[]) => void;
  onNotify: (msg: string) => void;
}

const ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  building: Building2,
  flask: FlaskConical,
  book: BookOpen,
  briefcase: Briefcase,
  home: Home,
  graduation: GraduationCap,
  plane: Plane,
  heart: Heart,
  car: Car,
  shield: ShieldCheck,
};

export const PaketView: React.FC<PaketViewProps> = React.memo(({
  packages,
  documents,
  lang,
  openCustomTrigger = 0,
  onUpdatePackages,
  onNotify,
}) => {
  const [selectedPkg, setSelectedPkg] = useState<DocumentPackage | null>(null);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customItemsText, setCustomItemsText] = useState('KTP\nKartu Keluarga\nNPWP');

  useBackHandler(Boolean(selectedPkg), () => setSelectedPkg(null));
  useBackHandler(showCustomModal, () => setShowCustomModal(false));

  useEffect(() => {
    if (openCustomTrigger > 0) {
      setShowCustomModal(true);
    }
  }, [openCustomTrigger]);

  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);
  const activeDocIdSet = useMemo(() => new Set(activeDocs.map((d) => d.id)), [activeDocs]);
  const missingStandardCount = useMemo(() => {
    const existingIds = new Set(packages.map((p) => p.id));
    return createStandardIndonesianPackages().filter((tpl) => !existingIds.has(tpl.id)).length;
  }, [packages]);

  const handleLoadStandardTemplates = () => {
    const existingIds = new Set(packages.map((p) => p.id));
    const missing = createStandardIndonesianPackages().filter((tpl) => !existingIds.has(tpl.id));
    if (missing.length === 0) return;
    onUpdatePackages([...packages, ...missing]);
    onNotify(
      lang === 'id'
        ? `${missing.length} template standar Indonesia ditambahkan`
        : `${missing.length} standard templates added`
    );
  };

  const countMatched = (pkg: DocumentPackage) =>
    pkg.requirements.filter((r) => r.docId && activeDocIdSet.has(r.docId)).length;

  const handleAssignDoc = (pkgId: string, reqId: string, docId: string) => {
    const updated = packages.map((p) => {
      if (p.id !== pkgId) return p;
      const nextReqs = p.requirements.map((r) =>
        r.id === reqId ? { ...r, docId: docId || undefined } : r
      );
      return { ...p, requirements: nextReqs };
    });
    onUpdatePackages(updated);
    const refreshed = updated.find((p) => p.id === pkgId) || null;
    setSelectedPkg(refreshed);
  };

  const handleDownloadBundlePDF = async (pkg: DocumentPackage) => {
    const matchedDocs = pkg.requirements
      .map((r) => activeDocs.find((d) => d.id === r.docId))
      .filter((d): d is VaultDocument => Boolean(d));

    if (matchedDocs.length === 0) {
      onNotify(
        lang === 'id'
          ? 'Pilih minimal 1 berkas di paket ini terlebih dahulu'
          : 'Link at least 1 document first'
      );
      return;
    }

    await mergeDocumentsToPDF(matchedDocs, `Paket_${pkg.title}`);
    onNotify(
      lang === 'id'
        ? `Paket ${pkg.title} (${matchedDocs.length} berkas) diunduh sebagai PDF`
        : `${pkg.title} PDF downloaded`
    );
  };

  const handleCreateCustomPackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const lines = customItemsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const newPkg: DocumentPackage = {
      id: `pkg-${Date.now()}`,
      title: customTitle.trim(),
      description: `${lines.length} berkas · Template paket buatan sendiri.`,
      iconKey: 'briefcase',
      isCustom: true,
      createdAt: new Date().toISOString(),
      requirements: lines.map((label, idx) => ({
        id: `req-${Date.now()}-${idx}`,
        label,
        category: 'lainnya' as DocCategory,
      })),
    };

    const next = [newPkg, ...packages];
    onUpdatePackages(next);
    setShowCustomModal(false);
    setCustomTitle('');
    setSelectedPkg(newPkg);
    onNotify(lang === 'id' ? 'Template paket baru dibuat' : 'Custom bundle created');
  };

  return (
    <div className="space-y-5">
      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
        {lang === 'id'
          ? 'Kumpulkan berkas untuk satu keperluan, kirim atau unduh sekaligus.'
          : 'Bundle documents for a single purpose and export them together.'}
      </p>

      {/* Mascot Tip Card */}
      <div className="softglass rounded-3xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
        <MascotSVG mood="wave" className="w-12 h-12 sm:w-16 sm:h-16 shrink-0" />
        <div className="min-w-0 flex-1 rounded-2xl bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/40 p-3 sm:p-3.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
            {lang === 'id' ? 'Siap merakit paket berkas!' : 'Ready to assemble bundles!'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {lang === 'id'
              ? 'Pilih template di bawah, aku bantu cocokkan dengan berkas yang sudah ada di Brankasmu.'
              : 'Pick a template below to match documents from your vault.'}
          </p>
        </div>
      </div>

      {/* Package Templates List */}
      <section>
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
          {lang === 'id' ? 'Buat paket baru' : 'Create new bundle'}
        </h2>

        <div className="softglass rounded-3xl overflow-hidden divide-y divide-slate-200/70 dark:divide-slate-700/50">
          {packages.map((pkg) => {
            const Icon = ICON_MAP[pkg.iconKey] || Layers;
            const matched = countMatched(pkg);
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => setSelectedPkg(pkg)}
                className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-12 w-12 rounded-2xl bg-sky-500/12 dark:bg-sky-400/15 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {pkg.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {pkg.description} ·{' '}
                      <span className="font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                        {matched}/{pkg.requirements.length} {lang === 'id' ? 'siap' : 'ready'}
                      </span>
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            );
          })}

          {missingStandardCount > 0 && (
            <button
              type="button"
              onClick={handleLoadStandardTemplates}
              className="w-full p-4 flex items-center justify-between gap-3 hover:bg-sky-500/8 transition-colors text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="h-12 w-12 rounded-2xl bg-emerald-500/12 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {lang === 'id'
                      ? `Muat ${missingStandardCount} template standar Indonesia`
                      : `Load ${missingStandardCount} standard templates`}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'CPNS, PPPK, Kerja, Kuliah, PPDB, KPR, Paspor, Nikah, SIM/STNK & BPJS.'
                      : 'Add complete Indonesian standard checklists.'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-12 w-12 rounded-2xl bg-sky-600/15 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Plus className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {lang === 'id' ? 'Buat template sendiri' : 'Create custom template'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Daftar berkas sesuai syarat yang kamu butuhkan.'
                    : 'Build your own document checklist.'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Package Detail Drawer */}
      <ModalPortal>
        <AnimatePresence>
          {selectedPkg && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedPkg(null)}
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
                <div className="min-w-0 pr-2">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug break-words">
                    {selectedPkg.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {countMatched(selectedPkg)} / {selectedPkg.requirements.length}{' '}
                    {lang === 'id' ? 'syarat terpenuhi' : 'requirements linked'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1 min-h-0">
                {selectedPkg.requirements.map((req) => {
                  const linked = activeDocs.find((d) => d.id === req.docId);
                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-white/70 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/50 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {linked ? (
                            <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {req.label}
                          </span>
                        </div>
                      </div>

                      <CustomSelect
                        value={req.docId || ''}
                        onChange={(val) => handleAssignDoc(selectedPkg.id, req.id, val)}
                        title={req.label}
                        placeholder={
                          lang === 'id' ? '-- Pilih berkas dari Brankas --' : '-- Pick from Vault --'
                        }
                        emptyText={
                          lang === 'id'
                            ? 'Belum ada berkas di Brankas. Tambahkan dokumen dulu.'
                            : 'No documents in Vault yet.'
                        }
                        options={[
                          {
                            value: '',
                            label:
                              lang === 'id'
                                ? '-- Pilih berkas dari Brankas --'
                                : '-- Pick from Vault --',
                          },
                          ...activeDocs.map((d) => ({
                            value: d.id,
                            label: d.title,
                            subLabel: d.docNumber || d.category,
                          })),
                        ]}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="p-4 sm:p-5 border-t border-slate-200/70 dark:border-slate-700/60">
                <button
                  type="button"
                  onClick={() => handleDownloadBundlePDF(selectedPkg)}
                  className="w-full min-h-[48px] h-auto py-2.5 px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold text-center leading-snug flex items-center justify-center gap-2 shadow-sm shadow-sky-600/25 transition-all"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'id'
                      ? 'Unduh Paket Sebagai Gabungan PDF'
                      : 'Download Bundle as Merged PDF'}
                  </span>
                </button>
              </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* Custom Template Modal */}
      <ModalPortal>
        <AnimatePresence>
          {showCustomModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCustomModal(false)}
              className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
            >
              <motion.form
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                onSubmit={handleCreateCustomPackage}
                className="w-full max-w-md max-h-full rounded-3xl softglass-elevated p-5 space-y-4 overflow-y-auto"
              >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'id' ? 'Buat Template Paket' : 'Create Bundle Template'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Nama Paket' : 'Bundle Name'}
                </label>
                <input
                  type="text"
                  required
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Contoh: Pengajuan Visa Jepang"
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Daftar Syarat (satu per baris)' : 'Requirements (one per line)'}
                </label>
                <textarea
                  rows={5}
                  value={customItemsText}
                  onChange={(e) => setCustomItemsText(e.target.value)}
                  className="w-full p-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
              >
                {lang === 'id' ? 'Simpan Template' : 'Save Template'}
              </button>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
});

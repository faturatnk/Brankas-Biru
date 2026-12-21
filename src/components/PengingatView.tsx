import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AppLanguage, CustomReminder, VaultDocument } from '../types/vault';
import { useBackHandler } from '../utils/backHandler';
import { MascotSVG } from './MascotSVG';
import { ModalPortal } from './ModalPortal';

interface PengingatViewProps {
  documents: VaultDocument[];
  reminders: CustomReminder[];
  lang: AppLanguage;
  openAddTrigger?: number;
  onUpdateReminders: (next: CustomReminder[]) => void;
  onPreviewDoc: (doc: VaultDocument) => void;
}

type ReminderTab = 'upcoming' | 'done';

interface ReminderIntervalConfig {
  day30: boolean;
  day7: boolean;
  day1: boolean;
  day0: boolean;
}

const INTERVAL_STORAGE_KEY = 'brankasbiru_reminder_intervals';

const DEFAULT_INTERVALS: ReminderIntervalConfig = {
  day30: true,
  day7: true,
  day1: true,
  day0: true,
};

function loadIntervals(): ReminderIntervalConfig {
  try {
    const raw = window.localStorage.getItem(INTERVAL_STORAGE_KEY);
    if (!raw) return DEFAULT_INTERVALS;
    const parsed = JSON.parse(raw) as Partial<ReminderIntervalConfig>;
    return {
      day30: typeof parsed.day30 === 'boolean' ? parsed.day30 : true,
      day7: typeof parsed.day7 === 'boolean' ? parsed.day7 : true,
      day1: typeof parsed.day1 === 'boolean' ? parsed.day1 : true,
      day0: typeof parsed.day0 === 'boolean' ? parsed.day0 : true,
    };
  } catch {
    return DEFAULT_INTERVALS;
  }
}

function formatIntervalSummary(cfg: ReminderIntervalConfig, lang: AppLanguage): string {
  const days: number[] = [];
  if (cfg.day30) days.push(30);
  if (cfg.day7) days.push(7);
  if (cfg.day1) days.push(1);

  if (days.length === 0 && !cfg.day0) {
    return lang === 'id' ? 'Tidak ada jadwal pengingat aktif' : 'No reminder alerts enabled';
  }

  if (lang === 'id') {
    if (days.length > 0 && cfg.day0) {
      return `${days.join(', ')} hari sebelumnya, dan hari H`;
    }
    if (days.length > 0) {
      return `${days.join(', ')} hari sebelumnya`;
    }
    return 'Hanya pada hari jatuh tempo';
  }

  if (days.length > 0 && cfg.day0) {
    const unit = days.length === 1 && days[0] === 1 ? 'day' : 'days';
    return `${days.join(', ')} ${unit} before, and on the day`;
  }
  if (days.length > 0) {
    const unit = days.length === 1 && days[0] === 1 ? 'day' : 'days';
    return `${days.join(', ')} ${unit} before`;
  }
  return 'Only on the expiry day';
}

function formatDisplayDate(isoDate: string, lang: AppLanguage): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function calcDiffDays(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400_000);
}

export const PengingatView: React.FC<PengingatViewProps> = React.memo(
  ({
    documents,
    reminders,
    lang,
    openAddTrigger = 0,
    onUpdateReminders,
    onPreviewDoc,
  }) => {
    const [activeTab, setActiveTab] = useState<ReminderTab>('upcoming');
    const [title, setTitle] = useState('');
    const [dueDate, setDueDate] = useState('');
    const [showAddModal, setShowAddModal] = useState(false);
    const [showScheduleModal, setShowScheduleModal] = useState(false);
    const [intervals, setIntervals] = useState<ReminderIntervalConfig>(loadIntervals);

    useBackHandler(showScheduleModal, () => setShowScheduleModal(false));
    useBackHandler(showAddModal, () => setShowAddModal(false));

    useEffect(() => {
      if (openAddTrigger > 0) {
        setShowAddModal(true);
      }
    }, [openAddTrigger]);

    useEffect(() => {
      const syncIntervals = () => setIntervals(loadIntervals());
      const onStorage = (e: StorageEvent) => {
        if (e.key === INTERVAL_STORAGE_KEY) syncIntervals();
      };
      window.addEventListener('brankasbiru:reminder-intervals-updated', syncIntervals);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('brankasbiru:reminder-intervals-updated', syncIntervals);
        window.removeEventListener('storage', onStorage);
      };
    }, []);

    const updateInterval = (key: keyof ReminderIntervalConfig) => {
      setIntervals((prev) => {
        const next = { ...prev, [key]: !prev[key] };
        try {
          window.localStorage.setItem(INTERVAL_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    };

    const docExpiries = useMemo(() => {
      return documents
        .filter((d) => !d.deletedAt && Boolean(d.expiryDate))
        .map((d) => ({
          doc: d,
          diffDays: calcDiffDays(d.expiryDate!),
        }))
        .sort((a, b) => a.diffDays - b.diffDays);
    }, [documents]);

    const upcomingReminders = useMemo(
      () =>
        reminders
          .filter((r) => !r.completed)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      [reminders]
    );

    const doneReminders = useMemo(
      () =>
        reminders
          .filter((r) => r.completed)
          .sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
      [reminders]
    );

    const hasUpcoming = docExpiries.length > 0 || upcomingReminders.length > 0;
    const hasDone = doneReminders.length > 0;

    const handleAddReminder = (e: React.FormEvent) => {
      e.preventDefault();
      if (!title.trim() || !dueDate) return;
      const item: CustomReminder = {
        id: `rem-${Date.now()}`,
        title: title.trim(),
        dueDate,
        completed: false,
      };
      onUpdateReminders([item, ...reminders]);
      setTitle('');
      setDueDate('');
      setShowAddModal(false);
      setActiveTab('upcoming');
    };

    const toggleReminderDone = (id: string) => {
      onUpdateReminders(
        reminders.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r))
      );
    };

    const deleteReminder = (id: string) => {
      onUpdateReminders(reminders.filter((r) => r.id !== id));
    };

    const intervalSummary = formatIntervalSummary(intervals, lang);

    const scheduleCard = (
      <button
        type="button"
        onClick={() => setShowScheduleModal(true)}
        className="w-full text-left rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:border-sky-300/80 dark:hover:border-sky-700/70 active:scale-[0.99] transition-all"
      >
        <div className="h-11 w-11 rounded-2xl bg-sky-100/85 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
          <Bell className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
            {lang === 'id' ? 'Ingatkan sebelum kedaluwarsa' : 'Remind me before it expires'}
          </div>
          <div className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
            {intervalSummary}
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
      </button>
    );

    const scheduleOptions: {
      key: keyof ReminderIntervalConfig;
      label: string;
      desc: string;
    }[] = [
      {
        key: 'day30',
        label: lang === 'id' ? '30 hari sebelumnya' : '30 days before',
        desc:
          lang === 'id'
            ? 'Waktu cukup untuk mengurus perpanjangan dokumen'
            : 'Plenty of time to schedule renewal',
      },
      {
        key: 'day7',
        label: lang === 'id' ? '7 hari sebelumnya' : '7 days before',
        desc:
          lang === 'id'
            ? 'Peringatan mingguan menjelang jatuh tempo'
            : 'One-week heads-up before expiry',
      },
      {
        key: 'day1',
        label: lang === 'id' ? '1 hari sebelumnya' : '1 day before',
        desc:
          lang === 'id'
            ? 'Pengingat akhir sehari sebelum tanggal berakhir'
            : 'Final reminder the day before expiry',
      },
      {
        key: 'day0',
        label: lang === 'id' ? 'Pada hari kedaluwarsa' : 'On the expiry day',
        desc:
          lang === 'id'
            ? 'Tanda prioritas saat tanggal jatuh tempo tiba'
            : 'Highlight on the exact due date',
      },
    ];

    return (
      <div className="max-w-2xl mx-auto space-y-6 pb-4">
        {/* Segmented Control: Upcoming / Done */}
        <div
          role="tablist"
          aria-label={lang === 'id' ? 'Filter pengingat' : 'Reminder filter'}
          className="relative grid grid-cols-2 p-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
        >
          {(
            [
              {
                id: 'upcoming' as ReminderTab,
                label: lang === 'id' ? 'Mendatang' : 'Upcoming',
              },
              {
                id: 'done' as ReminderTab,
                label: lang === 'id' ? 'Selesai' : 'Done',
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[42px] rounded-full text-sm font-semibold transition-colors whitespace-nowrap px-4 ${
                  active
                    ? 'text-sky-800 dark:text-sky-100'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="pengingat-segment-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-sky-100 dark:bg-sky-900/55"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Upcoming Tab */}
        {activeTab === 'upcoming' && (
          <AnimatePresence mode="wait">
            {!hasUpcoming ? (
              <motion.div
                key="upcoming-empty"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col items-center pt-6 sm:pt-10 space-y-7"
              >
                <div className="flex flex-col items-center text-center px-3">
                  <div className="h-48 w-48 sm:h-52 sm:w-52 rounded-full bg-sky-100/85 dark:bg-sky-900/25 flex items-center justify-center mb-6">
                    <MascotSVG mood="wave" className="w-36 h-36 sm:w-40 sm:h-40" />
                  </div>
                  <h2 className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                    {lang === 'id' ? 'Belum ada pengingat' : 'Nothing to remind you of yet'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-xs leading-relaxed">
                    {lang === 'id'
                      ? 'Dokumen yang memiliki tanggal kedaluwarsa akan dipantau di sini.'
                      : 'I keep an eye on documents with an expiry date here.'}
                  </p>
                </div>

                <div className="w-full">{scheduleCard}</div>
              </motion.div>
            ) : (
              <motion.div
                key="upcoming-list"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                {docExpiries.length > 0 && (
                  <section className="space-y-2.5">
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                      {lang === 'id' ? 'Masa berlaku dokumen' : 'Document expiries'}
                    </h2>
                    <div className="rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
                      {docExpiries.map(({ doc, diffDays }) => {
                        const overdue = diffDays < 0;
                        const urgent = !overdue && diffDays <= 30;
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => onPreviewDoc(doc)}
                            className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors"
                          >
                            <div
                              className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${
                                overdue
                                  ? 'bg-rose-100/85 dark:bg-rose-900/35 text-rose-600 dark:text-rose-300'
                                  : urgent
                                  ? 'bg-amber-100/85 dark:bg-amber-900/35 text-amber-700 dark:text-amber-300'
                                  : 'bg-sky-100/85 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              <CalendarClock className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug truncate">
                                {doc.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                <span>{formatDisplayDate(doc.expiryDate!, lang)}</span>
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={
                                    overdue
                                      ? 'font-semibold text-rose-600 dark:text-rose-400'
                                      : urgent
                                      ? 'font-semibold text-amber-600 dark:text-amber-400'
                                      : 'font-medium text-sky-700 dark:text-sky-400'
                                  }
                                >
                                  {overdue
                                    ? lang === 'id'
                                      ? `Lewat ${Math.abs(diffDays)} hari`
                                      : `${Math.abs(diffDays)}d overdue`
                                    : diffDays === 0
                                    ? lang === 'id'
                                      ? 'Hari ini'
                                      : 'Today'
                                    : lang === 'id'
                                    ? `${diffDays} hari lagi`
                                    : `${diffDays} days left`}
                                </span>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {upcomingReminders.length > 0 && (
                  <section className="space-y-2.5">
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                      {lang === 'id' ? 'Pengingat pribadi' : 'Personal reminders'}
                    </h2>
                    <div className="rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
                      {upcomingReminders.map((rem) => {
                        const diffDays = calcDiffDays(rem.dueDate);
                        const overdue = diffDays < 0;
                        const urgent = !overdue && diffDays <= 7;
                        return (
                          <div
                            key={rem.id}
                            className="px-3 py-3 flex items-center gap-2.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => toggleReminderDone(rem.id)}
                              aria-label={
                                lang === 'id'
                                  ? `Tandai ${rem.title} selesai`
                                  : `Mark ${rem.title} done`
                              }
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-900/30 transition-colors shrink-0"
                            >
                              <Circle className="w-5 h-5" />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                                {rem.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                <span>{formatDisplayDate(rem.dueDate, lang)}</span>
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={
                                    overdue
                                      ? 'font-semibold text-rose-600 dark:text-rose-400'
                                      : urgent
                                      ? 'font-semibold text-amber-600 dark:text-amber-400'
                                      : 'font-medium text-sky-700 dark:text-sky-400'
                                  }
                                >
                                  {overdue
                                    ? lang === 'id'
                                      ? `Lewat ${Math.abs(diffDays)} hari`
                                      : `${Math.abs(diffDays)}d overdue`
                                    : diffDays === 0
                                    ? lang === 'id'
                                      ? 'Hari ini'
                                      : 'Today'
                                    : lang === 'id'
                                    ? `${diffDays} hari lagi`
                                    : `${diffDays} days left`}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteReminder(rem.id)}
                              aria-label={lang === 'id' ? `Hapus ${rem.title}` : `Delete ${rem.title}`}
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/25 transition-colors shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {scheduleCard}
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {/* Done Tab */}
        {activeTab === 'done' && (
          <AnimatePresence mode="wait">
            {!hasDone ? (
              <motion.div
                key="done-empty"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col items-center pt-6 sm:pt-10 space-y-6"
              >
                <div className="flex flex-col items-center text-center px-3">
                  <div className="h-48 w-48 sm:h-52 sm:w-52 rounded-full bg-sky-100/85 dark:bg-sky-900/25 flex items-center justify-center mb-6">
                    <MascotSVG mood="happy" className="w-36 h-36 sm:w-40 sm:h-40" />
                  </div>
                  <h2 className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                    {lang === 'id' ? 'Belum ada yang selesai' : 'No completed reminders yet'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-xs leading-relaxed">
                    {lang === 'id'
                      ? 'Pengingat yang kamu tandai selesai akan tersimpan rapi di sini.'
                      : 'Reminders you mark as done will stay organized here.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="min-h-[44px] px-5 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center gap-2 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lang === 'id' ? 'Tambah pengingat' : 'Add reminder'}</span>
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="done-list"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-2.5"
              >
                <div className="rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
                  {doneReminders.map((rem) => (
                    <div
                      key={rem.id}
                      className="px-3 py-3 flex items-center gap-2.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => toggleReminderDone(rem.id)}
                        aria-label={
                          lang === 'id'
                            ? `Kembalikan ${rem.title} ke mendatang`
                            : `Restore ${rem.title} to upcoming`
                        }
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-900/30 transition-colors shrink-0"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold line-through text-slate-400 dark:text-slate-500 leading-snug break-words">
                          {rem.title}
                        </div>
                        <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 tabular-nums">
                          {formatDisplayDate(rem.dueDate, lang)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteReminder(rem.id)}
                        aria-label={lang === 'id' ? `Hapus ${rem.title}` : `Delete ${rem.title}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/25 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {/* Reminder Schedule Modal (triggered by "Remind me before it expires" card) */}
        <ModalPortal>
          <AnimatePresence>
            {showScheduleModal && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowScheduleModal(false)}
                className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/55 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
              >
                <motion.div
                  initial={{ y: 24, opacity: 0, scale: 0.98 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 24, opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md max-h-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 overflow-y-auto shadow-2xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                        {lang === 'id'
                          ? 'Jadwal Pengingat'
                          : 'Reminder Schedule'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {lang === 'id'
                          ? 'Pilih kapan dokumen dengan masa berlaku ditampilkan.'
                          : 'Choose when expiring documents are flagged.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScheduleModal(false)}
                      aria-label={lang === 'id' ? 'Tutup' : 'Close'}
                      className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {scheduleOptions.map((opt) => {
                      const checked = intervals[opt.key];
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => updateInterval(opt.key)}
                          className="w-full py-3 flex items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {opt.label}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {opt.desc}
                            </div>
                          </div>
                          <span
                            className={`h-6 w-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-transparent'
                            }`}
                          >
                            {checked && <Check className="w-4 h-4 stroke-[2.5]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowScheduleModal(false)}
                    className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold transition-all"
                  >
                    {lang === 'id' ? 'Selesai' : 'Done'}
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </ModalPortal>

        {/* Add Reminder Modal (triggered from header + button) */}
        <ModalPortal>
          <AnimatePresence>
            {showAddModal && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowAddModal(false)}
                className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/55 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
              >
                <motion.form
                  initial={{ y: 24, opacity: 0, scale: 0.98 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 24, opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={handleAddReminder}
                  className="w-full max-w-md max-h-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 overflow-y-auto shadow-2xl"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      {lang === 'id' ? 'Tambah Pengingat' : 'Add Reminder'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      aria-label={lang === 'id' ? 'Tutup' : 'Close'}
                      className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      {lang === 'id' ? 'Judul Pengingat' : 'Reminder Title'}
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        lang === 'id'
                          ? 'Contoh: Perpanjang Paspor / Bayar STNK'
                          : 'e.g. Renew Passport'
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      {lang === 'id' ? 'Tanggal Jatuh Tempo' : 'Due Date'}
                    </label>
                    <input
                      type="date"
                      required
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold transition-all"
                  >
                    {lang === 'id' ? 'Simpan Pengingat' : 'Save Reminder'}
                  </button>
                </motion.form>
              </motion.div>
            )}
          </AnimatePresence>
        </ModalPortal>
      </div>
    );
  }
);

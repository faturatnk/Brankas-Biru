import React, { useState } from 'react';
import { Bell, CalendarClock, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { AppLanguage, CustomReminder, VaultDocument } from '../types/vault';

interface PengingatViewProps {
  documents: VaultDocument[];
  reminders: CustomReminder[];
  lang: AppLanguage;
  onUpdateReminders: (next: CustomReminder[]) => void;
  onPreviewDoc: (doc: VaultDocument) => void;
}

export const PengingatView: React.FC<PengingatViewProps> = ({
  documents,
  reminders,
  lang,
  onUpdateReminders,
  onPreviewDoc,
}) => {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');

  const now = new Date();
  const docExpiries = documents
    .filter((d) => !d.deletedAt && d.expiryDate)
    .map((d) => {
      const diffDays = Math.ceil(
        (new Date(d.expiryDate!).getTime() - now.getTime()) / 86400_000
      );
      return { doc: d, diffDays };
    })
    .sort((a, b) => a.diffDays - b.diffDays);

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
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          {lang === 'id' ? 'Pengingat' : 'Reminders'}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {lang === 'id'
            ? 'Pantau masa berlaku SIM, Paspor, STNK, dan jadwal perpanjangan dokumen.'
            : 'Track document expiry dates and renewal schedules.'}
        </p>
      </div>

      {/* Add Custom Reminder */}
      <form onSubmit={handleAddReminder} className="softglass rounded-3xl p-4 flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            lang === 'id'
              ? 'Tambah pengingat (misal: Bayar Pajak STNK Motor)...'
              : 'Add reminder (e.g. Renew Passport)...'
          }
          className="flex-1 min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="w-full sm:w-auto min-w-0 min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm"
        />
        <button
          type="submit"
          className="min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'id' ? 'Tambah' : 'Add'}</span>
        </button>
      </form>

      {/* Document Expiries */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {lang === 'id' ? 'Masa Berlaku Dokumen' : 'Document Expiration Dates'}
        </h2>

        {docExpiries.length === 0 ? (
          <div className="softglass rounded-3xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Belum ada dokumen dengan tanggal kedaluwarsa.'
              : 'No documents have expiry dates set.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {docExpiries.map(({ doc, diffDays }) => {
              const urgent = diffDays <= 30;
              return (
                <div
                  key={doc.id}
                  onClick={() => onPreviewDoc(doc)}
                  className="softglass rounded-2xl p-3.5 sm:p-4 flex items-start sm:items-center justify-between gap-2.5 sm:gap-3 cursor-pointer hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`h-10 w-10 sm:h-11 sm:w-11 rounded-2xl flex items-center justify-center shrink-0 ${
                        urgent
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      <CalendarClock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                        {doc.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'id' ? 'Berlaku s/d' : 'Expires'} {doc.expiryDate}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`text-xs font-bold tabular-nums shrink-0 ${
                      diffDays < 0
                        ? 'text-rose-600'
                        : urgent
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {diffDays < 0
                      ? lang === 'id'
                        ? `Lewat ${Math.abs(diffDays)} hari`
                        : `${Math.abs(diffDays)}d overdue`
                      : lang === 'id'
                      ? `${diffDays} hari lagi`
                      : `${diffDays} days left`}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Custom Reminders */}
      {reminders.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Pengingat Pribadi' : 'Personal Reminders'}
          </h2>
          <div className="space-y-2">
            {reminders.map((rem) => (
              <div
                key={rem.id}
                className="softglass rounded-2xl p-3.5 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateReminders(
                      reminders.map((r) =>
                        r.id === rem.id ? { ...r, completed: !r.completed } : r
                      )
                    )
                  }
                  className="flex items-center gap-3 text-left min-w-0 flex-1"
                >
                  {rem.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-sky-600 shrink-0" />
                  ) : (
                    <Bell className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-semibold leading-snug break-words ${
                        rem.completed
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {rem.title}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">{rem.dueDate}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateReminders(reminders.filter((r) => r.id !== rem.id))}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

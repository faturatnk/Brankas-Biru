import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useBackHandler } from '../utils/backHandler';
import { ModalPortal } from './ModalPortal';

export interface SelectOption {
  value: string;
  label: string;
  subLabel?: string;
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
  emptyText?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = '-- Pilih --',
  title,
  className = '',
  disabled = false,
  emptyText = 'Tidak ada pilihan tersedia.',
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  useBackHandler(open, () => setOpen(false));

  useEffect(() => {
    if (!open) {
      setSearch('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const showSearch = options.length >= 8;
  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subLabel ? opt.subLabel.toLowerCase().includes(q) : false)
    );
  }, [options, search]);

  const displayText = selectedOption ? selectedOption.label : placeholder;
  const isPlaceholder = !selectedOption || (selectedOption.value === '' && Boolean(placeholder));

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center justify-between gap-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:opacity-50 ${className}`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            isPlaceholder && !selectedOption?.label
              ? 'text-slate-400 dark:text-slate-500'
              : ''
          }`}
        >
          {displayText}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
      </button>

      <ModalPortal>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-slate-950/55 pt-[calc(var(--safe-top)+1rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 18 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 18 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                role="listbox"
                className="w-full max-w-md max-h-[78dvh] rounded-3xl softglass-elevated flex flex-col overflow-hidden"
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-700/60 shrink-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug truncate">
                    {title || placeholder}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Tutup"
                    className="min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Optional Search when list is long */}
                {showSearch && (
                  <div className="px-4 pt-3 pb-1 shrink-0">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari pilihan..."
                        className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    </div>
                  </div>
                )}

                {/* Options List */}
                <div className="p-2 overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredOptions.length === 0 ? (
                    <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      {emptyText}
                    </div>
                  ) : (
                    filteredOptions.map((opt, idx) => {
                      const isSelected = opt.value === value;
                      return (
                        <button
                          key={`${opt.value}-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            onChange(opt.value);
                            setOpen(false);
                          }}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-2xl transition-colors ${
                            isSelected
                              ? 'bg-sky-500/12 dark:bg-sky-500/18 text-sky-900 dark:text-sky-100'
                              : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm leading-snug break-words ${
                                isSelected ? 'font-bold' : 'font-medium'
                              }`}
                            >
                              {opt.label}
                            </div>
                            {opt.subLabel && (
                              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                {opt.subLabel}
                              </div>
                            )}
                          </div>

                          <span
                            className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/30'
                                : 'border-2 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </>
  );
};

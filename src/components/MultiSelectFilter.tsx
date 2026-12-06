import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
}

export function MultiSelectFilter({
  options,
  selected,
  onChange,
  placeholder = 'Todos',
  prefix,
  accent = 'teal',
  align = 'left',
  variant = 'panel',
  className = '',
}: {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  prefix?: string;
  accent?: 'teal' | 'blue';
  align?: 'left' | 'right';
  variant?: 'panel' | 'toolbar';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open && query) setQuery('');
  }, [open, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const summaryText = useMemo(() => {
    if (selected.length === 0) {
      return prefix ? `${prefix}: ${placeholder}` : placeholder;
    }
    if (selected.length === 1) {
      const match = options.find((o) => o.value === selected[0]);
      const singleLabel = match ? match.label : selected[0];
      return prefix ? `${prefix}: ${singleLabel}` : singleLabel;
    }
    return prefix ? `${prefix}: ${selected.length} sel.` : `${selected.length} sel.`;
  }, [selected, options, placeholder, prefix]);

  const titleText = useMemo(() => {
    if (selected.length === 0) return summaryText;
    const labels = selected.map((val) => options.find((o) => o.value === val)?.label || val);
    return `${prefix ? `${prefix}: ` : ''}${labels.join(', ')}`;
  }, [selected, options, prefix, summaryText]);

  const toggleValue = (value: string) => {
    if (selectedSet.has(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const selectAllVisible = () => {
    const next = new Set(selected);
    filteredOptions.forEach((opt) => next.add(opt.value));
    onChange(Array.from(next));
  };

  const hasSelection = selected.length > 0;

  const accentTrigger =
    accent === 'teal'
      ? hasSelection
        ? 'border-teal-400 bg-teal-50/70 text-teal-900 dark:border-teal-600 dark:bg-teal-950/50 dark:text-teal-100'
        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600'
      : hasSelection
        ? 'border-blue-400 bg-blue-50/70 text-blue-900 dark:border-blue-600 dark:bg-blue-950/50 dark:text-blue-100'
        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-600';

  const accentFocus =
    accent === 'teal'
      ? 'focus:border-teal-500'
      : 'focus:border-blue-500';

  const accentCheckbox =
    accent === 'teal'
      ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
      : 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500 dark:text-white';

  const accentActionText =
    accent === 'teal'
      ? 'text-teal-700 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300'
      : 'text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300';

  const radiusClass = variant === 'panel' ? 'rounded-lg' : 'rounded-md';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        title={titleText}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-[30px] w-full items-center justify-between gap-1.5 border px-2.5 text-left text-xs transition-colors focus:outline-none ${radiusClass} ${accentTrigger} ${accentFocus}`}
      >
        <span className={`min-w-0 truncate ${hasSelection ? 'font-medium' : ''}`}>
          {summaryText}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className={`absolute top-full z-40 mt-1 w-60 min-w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.length > 6 && (
            <div className="border-b border-slate-100 p-2 dark:border-slate-800">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filtrar opções..."
                  autoFocus
                  className={`w-full rounded-md border border-slate-200 bg-slate-50 py-1 pr-6 pl-7 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 ${accentFocus}`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={selectAllVisible}
              disabled={filteredOptions.length === 0}
              className={`font-medium disabled:opacity-40 ${accentActionText}`}
            >
              {query.trim() ? 'Marcar visíveis' : 'Marcar todos'}
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={!hasSelection}
              className="font-medium text-slate-500 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Limpar{hasSelection ? ` (${selected.length})` : ''}
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto p-1">
            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma opção encontrada.
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => toggleValue(opt.value)}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-slate-100/90 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition-colors ${
                        isSelected
                          ? accentCheckbox
                          : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                      }`}
                    >
                      {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

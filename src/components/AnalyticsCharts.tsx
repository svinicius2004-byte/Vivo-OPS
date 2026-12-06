import React from 'react';

export interface RankedBarItem {
  label: string;
  value: number;
  secondaryValue?: number;
  colorClass?: string;
  hint?: string;
}

export function HorizontalRankedBars({
  title,
  subtitle,
  items,
  totalValue,
  valueSuffix = '',
  onSelect,
  selectedLabel,
  selectedLabels,
  onClear,
  emptyText = 'Sem dados disponíveis para os filtros selecionados.',
}: {
  title: string;
  subtitle?: string;
  items: RankedBarItem[];
  totalValue?: number;
  valueSuffix?: string;
  onSelect?: (label: string) => void;
  selectedLabel?: string;
  selectedLabels?: string[];
  onClear?: () => void;
  emptyText?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const resolvedTotal = totalValue ?? items.reduce((acc, i) => acc + i.value, 0);
  const activeLabels =
    selectedLabels && selectedLabels.length > 0
      ? selectedLabels
      : selectedLabel
        ? [selectedLabel]
        : [];
  const activeSet = new Set(activeLabels);
  const hasSelection = activeSet.size > 0;

  return (
    <div
      className={`rounded-lg border bg-white p-5 transition-colors dark:bg-slate-900 ${
        hasSelection
          ? 'border-blue-300 dark:border-blue-700/80'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Total: {resolvedTotal.toLocaleString('pt-BR')}
            {valueSuffix}
          </span>
          {hasSelection && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="shrink-0 rounded px-2 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
            >
              Limpar{activeSet.size > 1 ? ` (${activeSet.size})` : ''}
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = Math.max(3, Math.round((item.value / max) * 100));
            const isSelected = activeSet.has(item.label);
            const isDimmed = hasSelection && !isSelected;
            return (
              <button
                key={item.label}
                type="button"
                disabled={!onSelect}
                onClick={() => onSelect?.(item.label)}
                className={`block w-full text-left transition-all ${
                  onSelect ? 'cursor-pointer hover:opacity-95' : 'cursor-default'
                } ${
                  isSelected
                    ? '-m-1.5 rounded-md bg-blue-50/80 p-1.5 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-800'
                    : isDimmed
                      ? 'opacity-45 hover:opacity-85'
                      : ''
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {item.value.toLocaleString('pt-BR')}
                    {valueSuffix}
                    {item.hint ? (
                      <span className="ml-1.5 text-slate-400 dark:text-slate-500">
                        ({item.hint})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      item.colorClass || 'bg-blue-600 dark:bg-blue-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface StackedSlaItem {
  label: string;
  onTime: number;
  late: number;
}

export function SlaStackedBars({
  title,
  subtitle,
  items,
  onSelect,
  selectedLabel,
  selectedLabels,
  onClear,
}: {
  title: string;
  subtitle?: string;
  items: StackedSlaItem[];
  onSelect?: (label: string) => void;
  selectedLabel?: string;
  selectedLabels?: string[];
  onClear?: () => void;
}) {
  const maxTotal = Math.max(1, ...items.map((i) => i.onTime + i.late));
  const grandTotal = items.reduce((acc, i) => acc + i.onTime + i.late, 0);
  const activeLabels =
    selectedLabels && selectedLabels.length > 0
      ? selectedLabels
      : selectedLabel
        ? [selectedLabel]
        : [];
  const activeSet = new Set(activeLabels);
  const hasSelection = activeSet.size > 0;

  return (
    <div
      className={`rounded-lg border bg-white p-5 transition-colors dark:bg-slate-900 ${
        hasSelection
          ? 'border-blue-300 dark:border-blue-700/80'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Total: {grandTotal.toLocaleString('pt-BR')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
            No Prazo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-red-600" />
            Fora do Prazo
          </span>
          {hasSelection && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="rounded px-2 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
            >
              Limpar{activeSet.size > 1 ? ` (${activeSet.size})` : ''}
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Sem registros para exibir.
        </p>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => {
            const total = item.onTime + item.late;
            const widthPct = Math.max(4, Math.round((total / maxTotal) * 100));
            const okPct = total > 0 ? Math.round((item.onTime / total) * 100) : 0;
            const latePct = 100 - okPct;
            const sharePct = grandTotal > 0 ? ((total / grandTotal) * 100).toFixed(1) : '0.0';
            const isSelected = activeSet.has(item.label);
            const isDimmed = hasSelection && !isSelected;

            const content = (
              <>
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {total.toLocaleString('pt-BR')}
                    </span>{' '}
                    <span className="text-slate-400">({sharePct}%)</span> •{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {item.onTime}
                    </span>{' '}
                    / <span className="font-semibold text-red-600 dark:text-red-400">{item.late}</span>{' '}
                    <span className="text-slate-400">({okPct}% SLA)</span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${widthPct}%` }}>
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${okPct}%` }}
                    />
                    <div
                      className="h-full bg-red-600 transition-all duration-300"
                      style={{ width: `${latePct}%` }}
                    />
                  </div>
                </div>
              </>
            );

            if (!onSelect) {
              return <div key={item.label}>{content}</div>;
            }

            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onSelect(item.label)}
                className={`block w-full text-left transition-all cursor-pointer hover:opacity-95 ${
                  isSelected
                    ? '-m-1.5 rounded-md bg-blue-50/80 p-1.5 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-800'
                    : isDimmed
                      ? 'opacity-45 hover:opacity-85'
                      : ''
                }`}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

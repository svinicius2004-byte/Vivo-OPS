import React, { useMemo, useState } from 'react';
import {
  BRAZIL_CITY_COORDS,
  BRAZIL_STATES,
  BRAZIL_UF_CENTROIDS,
  normalizeGeoName,
} from '../data/brazilGeo';

export interface MonthlyPoint {
  key: string; // YYYY-MM
  label: string; // MM/YY
  fullLabel: string; // MM/YYYY
  value: number;
}

export function MonthlyAreaChart({
  data,
  selectedMonths,
  onSelectMonth,
  onClear,
}: {
  data: MonthlyPoint[];
  selectedMonths: string[];
  onSelectMonth: (monthKey: string) => void;
  onClear: () => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const selectedMonthSet = useMemo(() => new Set(selectedMonths), [selectedMonths]);

  const width = 760;
  const height = 240;
  const padL = 46;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(4, ...data.map((d) => d.value));
  const yStep = Math.ceil(maxVal / 4 / (maxVal > 100 ? 50 : maxVal > 20 ? 5 : 1)) * (maxVal > 100 ? 50 : maxVal > 20 ? 5 : 1);
  const yTop = Math.max(4, yStep * 4);
  const yTicks = [0, yStep, yStep * 2, yStep * 3, yTop];

  const coords = useMemo(() => {
    if (data.length === 0) return [];
    return data.map((d, idx) => {
      const x =
        data.length === 1
          ? padL + plotW / 2
          : padL + (idx / (data.length - 1)) * plotW;
      const y = padT + plotH - (d.value / yTop) * plotH;
      return { ...d, x, y, idx };
    });
  }, [data, plotW, plotH, yTop]);

  const { linePath, areaPath } = useMemo(() => {
    if (coords.length === 0) return { linePath: '', areaPath: '' };
    if (coords.length === 1) {
      const p = coords[0];
      const lp = `M ${p.x - 10} ${p.y} L ${p.x + 10} ${p.y}`;
      const ap = `${lp} L ${p.x + 10} ${padT + plotH} L ${p.x - 10} ${padT + plotH} Z`;
      return { linePath: lp, areaPath: ap };
    }

    // Smooth Catmull-Rom to cubic Bezier conversion clamped to baseline
    const baseY = padT + plotH;
    let lp = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(coords.length - 1, i + 2)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = Math.min(baseY, Math.max(padT, p1.y + (p2.y - p0.y) / 6));
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = Math.min(baseY, Math.max(padT, p2.y - (p3.y - p1.y) / 6));

      lp += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    const ap = `${lp} L ${last.x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;
    return { linePath: lp, areaPath: ap };
  }, [coords, plotH]);

  const xLabelStep = Math.max(1, Math.ceil(coords.length / 7));
  const activeHover = hoverIdx !== null ? coords[hoverIdx] : null;

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Evolução temporal · Data de encerramento
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Falhas por mês
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {selectedMonths.length > 0 ? (
            <button
              type="button"
              onClick={onClear}
              className="rounded-md bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
            >
              {selectedMonths.length === 1
                ? `Mês ${selectedMonths[0]} · Limpar`
                : `${selectedMonths.length} meses · Limpar`}
            </button>
          ) : (
            <span className="text-xs text-slate-400 dark:text-slate-500">
              Clique no mês para filtrar
            </span>
          )}
        </div>
      </div>

      {coords.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-12 text-xs text-slate-500 dark:text-slate-400">
          Sem datas de encerramento válidas para o recorte atual.
        </div>
      ) : (
        <div className="relative mt-auto w-full">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[225px] w-full overflow-visible select-none"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="vcoTealArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines + Y labels */}
            {yTicks.map((tick) => {
              const y = padT + plotH - (tick / yTop) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200/80 dark:stroke-slate-800"
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-400 text-[11px] tabular-nums dark:fill-slate-500"
                  >
                    {tick.toLocaleString('pt-BR')}
                  </text>
                </g>
              );
            })}

            {/* Area & Curve */}
            <path d={areaPath} fill="url(#vcoTealArea)" />
            <path
              d={linePath}
              fill="none"
              stroke="#0d9488"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Hover crosshair */}
            {activeHover && (
              <line
                x1={activeHover.x}
                x2={activeHover.x}
                y1={padT}
                y2={padT + plotH}
                className="stroke-teal-500/40"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
            )}

            {/* Interactive points & X labels */}
            {coords.map((pt, idx) => {
              const isSelected = selectedMonthSet.has(pt.key);
              const isHovered = hoverIdx === idx;
              const showXLabel =
                idx === 0 || idx === coords.length - 1 || idx % xLabelStep === 0;
              const sliceW = coords.length > 1 ? plotW / coords.length : plotW;

              return (
                <g key={pt.key}>
                  {/* Wide invisible hit target for easy hovering & clicking */}
                  <rect
                    x={pt.x - sliceW / 2}
                    y={padT}
                    width={Math.max(18, sliceW)}
                    height={plotH + 24}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(idx)}
                    onClick={() => onSelectMonth(pt.key)}
                  />

                  {(isSelected || isHovered || coords.length <= 16) && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected || isHovered ? 5 : 3}
                      className={`pointer-events-none transition-all ${
                        isSelected
                          ? 'fill-teal-600 stroke-white dark:stroke-slate-900'
                          : isHovered
                            ? 'fill-teal-500 stroke-white dark:stroke-slate-900'
                            : 'fill-teal-500/80 stroke-white dark:stroke-slate-900'
                      }`}
                      strokeWidth={isSelected || isHovered ? 2.5 : 1.5}
                    />
                  )}

                  {showXLabel && (
                    <text
                      x={pt.x}
                      y={height - 8}
                      textAnchor="middle"
                      className={`pointer-events-none text-[11px] tabular-nums ${
                        isSelected
                          ? 'fill-teal-700 font-semibold dark:fill-teal-400'
                          : 'fill-slate-400 dark:fill-slate-500'
                      }`}
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {activeHover && (
            <div
              className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-md dark:border-slate-700 dark:bg-slate-950"
              style={{
                left: `${Math.min(86, Math.max(14, (activeHover.x / width) * 100))}%`,
              }}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {activeHover.fullLabel}
              </div>
              <div className="tabular-nums text-slate-600 dark:text-slate-300">
                {activeHover.value.toLocaleString('pt-BR')} ocorrências
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function DonutDistributionChart({
  kicker,
  title,
  centerValue,
  centerLabel,
  slices,
  footerRows,
  selectedKeys,
  onSelectKey,
  onClear,
}: {
  kicker: string;
  title: string;
  centerValue: number;
  centerLabel: string;
  slices: DonutSlice[];
  footerRows?: DonutSlice[];
  selectedKeys: string[];
  onSelectKey: (key: string) => void;
  onClear: () => void;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const hasSelection = selectedKeySet.size > 0;
  const totalSlices = slices.reduce((acc, s) => acc + s.value, 0);

  const size = 160;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const arcs = useMemo(() => {
    if (totalSlices <= 0) return [];
    let accumulated = 0;
    const nonZero = slices.filter((s) => s.value > 0);
    const gap = nonZero.length > 1 ? 3 : 0;

    return nonZero.map((slice) => {
      const rawLen = (slice.value / totalSlices) * circumference;
      const dashLen = Math.max(2, rawLen - gap);
      const offset = -accumulated;
      accumulated += rawLen;
      return {
        ...slice,
        dashArray: `${dashLen} ${circumference - dashLen}`,
        dashOffset: offset,
        pct: ((slice.value / totalSlices) * 100).toFixed(1),
      };
    });
  }, [slices, totalSlices, circumference]);

  const hoveredArc = arcs.find((a) => a.key === hoveredKey);

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            {kicker}
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
        </div>
        {hasSelection ? (
          <button
            type="button"
            onClick={onClear}
            className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
          >
            Limpar{selectedKeySet.size > 1 ? ` (${selectedKeySet.size})` : ''}
          </button>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">Clique para filtrar</span>
        )}
      </div>

      <div className="my-auto flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex shrink-0 items-center justify-center">
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={stroke}
              className="stroke-slate-100 dark:stroke-slate-800"
            />
            {arcs.map((arc) => {
              const isSelected = selectedKeySet.has(arc.key);
              const isDimmed = hasSelection && !isSelected;
              return (
                <circle
                  key={arc.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={hoveredKey === arc.key || isSelected ? stroke + 3 : stroke}
                  strokeDasharray={arc.dashArray}
                  strokeDashoffset={arc.dashOffset}
                  className={`cursor-pointer transition-all duration-200 ${
                    isDimmed ? 'opacity-35 hover:opacity-85' : 'opacity-100'
                  }`}
                  onMouseEnter={() => setHoveredKey(arc.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => onSelectKey(arc.key)}
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {centerValue.toLocaleString('pt-BR')}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{centerLabel}</span>
          </div>

          {hoveredArc && (
            <div className="pointer-events-none absolute -bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md dark:border-slate-700 dark:bg-slate-950">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {hoveredArc.label}
              </div>
              <div className="tabular-nums text-slate-600 dark:text-slate-300">
                {hoveredArc.value.toLocaleString('pt-BR')} ocorrências ({hoveredArc.pct}%)
              </div>
            </div>
          )}
        </div>

        <div className="w-full min-w-0 flex-1 space-y-2">
          {slices.map((slice) => {
            const isSelected = selectedKeySet.has(slice.key);
            const isDimmed = hasSelection && !isSelected;
            return (
              <button
                key={slice.key}
                type="button"
                onClick={() => onSelectKey(slice.key)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs transition-all ${
                  isSelected
                    ? 'bg-teal-50/90 font-semibold text-slate-900 ring-1 ring-teal-200 dark:bg-teal-950/40 dark:text-slate-100 dark:ring-teal-800'
                    : isDimmed
                      ? 'opacity-45 hover:bg-slate-50 hover:opacity-90 dark:hover:bg-slate-800/60'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate text-slate-700 dark:text-slate-200">{slice.label}</span>
                </span>
                <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {slice.value.toLocaleString('pt-BR')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {footerRows && footerRows.length > 0 && (
        <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
          {footerRows.map((row) => {
            const isSelected = selectedKeySet.has(row.key);
            return (
              <button
                key={row.key}
                type="button"
                onClick={() => onSelectKey(row.key)}
                className={`flex w-full items-center justify-between rounded px-1.5 py-0.5 text-xs transition-colors ${
                  isSelected
                    ? 'bg-teal-50 font-semibold dark:bg-teal-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  {row.label}
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {row.value.toLocaleString('pt-BR')}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type GeoRecorteTab = 'areas' | 'localidades' | 'siglas' | 'ddd' | 'uf';

export interface GeoRecorteItem {
  key: string;
  label: string;
  volume: number;
  sevCounts: Record<string, number>;
}

const SEV_COLOR_MAP: Record<string, { color: string; short: string; label: string }> = {
  '0': { color: '#94a3b8', short: 'S0', label: 'Sev 0' },
  '1': { color: '#14b8a6', short: 'S1', label: 'Sev 1' },
  '2': { color: '#3b82f6', short: 'S2', label: 'Sev 2' },
  '3': { color: '#f59e0b', short: 'S3', label: 'Sev 3' },
  '4': { color: '#ef4444', short: 'S4', label: 'Sev 4' },
  '5': { color: '#b91c1c', short: 'S5', label: 'Sev 5' },
};

function getSevMeta(code: string) {
  return (
    SEV_COLOR_MAP[code] || {
      color: '#cbd5e1',
      short: code === 'Sem classificação' ? 'S/C' : `S${code}`,
      label: code === 'Sem classificação' ? 'Sem class.' : `Sev ${code}`,
    }
  );
}

const PRIO_COLOR_MAP: Record<string, { color: string; short: string; label: string }> = {
  '1': { color: '#ef4444', short: 'P1', label: 'P1' },
  P1: { color: '#ef4444', short: 'P1', label: 'P1' },
  '2': { color: '#f59e0b', short: 'P2', label: 'P2' },
  P2: { color: '#f59e0b', short: 'P2', label: 'P2' },
  '3': { color: '#14b8a6', short: 'P3', label: 'P3' },
  P3: { color: '#14b8a6', short: 'P3', label: 'P3' },
  '4': { color: '#3b82f6', short: 'P4', label: 'P4' },
  P4: { color: '#3b82f6', short: 'P4', label: 'P4' },
  '5': { color: '#8b5cf6', short: 'P5', label: 'P5' },
  P5: { color: '#8b5cf6', short: 'P5', label: 'P5' },
};

function getBreakdownMeta(code: string, mode: 'severidade' | 'prioridade') {
  if (mode === 'prioridade') {
    const up = code.trim().toUpperCase();
    return (
      PRIO_COLOR_MAP[up] || {
        color: '#cbd5e1',
        short: code === 'Sem classificação' ? 'S/C' : up,
        label: code === 'Sem classificação' ? 'Sem class.' : up,
      }
    );
  }
  return getSevMeta(code);
}

export function GeoConcentrationCard({
  activeTab,
  onTabChange,
  items,
  selectedKeys,
  onSelect,
  onClear,
  breakdownMode = 'severidade',
}: {
  activeTab: GeoRecorteTab;
  onTabChange: (tab: GeoRecorteTab) => void;
  items: GeoRecorteItem[];
  selectedKeys: string[];
  onSelect: (key: string) => void;
  onClear: () => void;
  breakdownMode?: 'severidade' | 'prioridade';
}) {
  const maxVol = Math.max(1, ...items.map((i) => i.volume));
  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const hasSelection = selectedKeySet.size > 0;

  const tabs: { key: GeoRecorteTab; label: string; colHeader: string }[] =
    breakdownMode === 'prioridade'
      ? [
          { key: 'siglas', label: 'Sites', colHeader: 'SITE · NOME DO SITE' },
          { key: 'areas', label: 'CM / Área', colHeader: 'CM · ÁREA OPERACIONAL' },
          { key: 'localidades', label: 'Municípios', colHeader: 'MUNICÍPIO · UF' },
          { key: 'ddd', label: 'DDD', colHeader: 'DDD' },
          { key: 'uf', label: 'UF', colHeader: 'ESTADO (UF)' },
        ]
      : [
          { key: 'siglas', label: 'Sites', colHeader: 'SIGLA · SITE' },
          { key: 'areas', label: 'Áreas', colHeader: 'CÓDIGO · ÁREA' },
          { key: 'localidades', label: 'Localidades', colHeader: 'LOCALIDADE · UF' },
          { key: 'ddd', label: 'DDD', colHeader: 'DDD' },
          { key: 'uf', label: 'UF', colHeader: 'ESTADO (UF)' },
        ];

  const activeTabInfo = tabs.find((t) => t.key === activeTab) || tabs[0];

  const presentCodes = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      Object.entries(it.sevCounts).forEach(([k, v]) => {
        if (v > 0) set.add(k);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [items]);

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Concentração geográfica
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {breakdownMode === 'prioridade'
              ? 'Volume e prioridade por recorte'
              : 'Volume e severidade por recorte'}
          </h3>
        </div>
        {hasSelection ? (
          <button
            type="button"
            onClick={onClear}
            className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
          >
            Limpar recorte{selectedKeySet.size > 1 ? ` (${selectedKeySet.size})` : ''}
          </button>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            Selecione um ou mais recortes
          </span>
        )}
      </div>

      {/* Segmented tabs */}
      <div className="mb-3 inline-flex w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100/90 p-1 dark:bg-slate-800/80">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onTabChange(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Header columns */}
      <div className="grid grid-cols-[1fr_56px_138px] items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800 dark:text-slate-500">
        <span className="pl-7">{activeTabInfo.colHeader}</span>
        <span className="text-right">VOLUME</span>
        <span className="text-right">
          {breakdownMode === 'prioridade' ? 'PRIORIDADE' : 'SEVERIDADE (TODOS)'}
        </span>
      </div>

      {/* Scrollable ranked list */}
      <div className="mt-1 max-h-[268px] flex-1 divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800/80">
        {items.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Sem registros para exibir.
          </p>
        ) : (
          items.map((item, idx) => {
            const pct = Math.max(3, Math.round((item.volume / maxVol) * 100));
            const isSelected = selectedKeySet.has(item.key);
            const isDimmed = hasSelection && !isSelected;
            const entries = Object.entries(item.sevCounts)
              .filter(([, cnt]) => cnt > 0)
              .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }));
            const tooltipText = entries
              .map(([code, cnt]) => {
                const meta = getBreakdownMeta(code, breakdownMode);
                const p = item.volume > 0 ? ((cnt / item.volume) * 100).toFixed(1) : '0.0';
                return `${meta.label}: ${cnt} (${p}%)`;
              })
              .join(' | ');

            return (
              <button
                key={item.key}
                type="button"
                title={tooltipText}
                onClick={() => onSelect(item.key)}
                className={`grid w-full grid-cols-[1fr_56px_138px] items-center gap-2 py-2 text-left transition-all ${
                  isSelected
                    ? 'rounded bg-teal-50/80 px-1.5 dark:bg-teal-950/35'
                    : isDimmed
                      ? 'opacity-45 hover:opacity-90'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                      {item.label}
                    </span>
                  </div>
                  <div className="mt-1.5 pl-7">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-teal-500 transition-all duration-300 dark:bg-teal-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <span className="text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {item.volume.toLocaleString('pt-BR')}
                </span>

                <div className="flex flex-col items-end gap-1">
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    {entries.map(([code, cnt]) => {
                      const segPct = item.volume > 0 ? (cnt / item.volume) * 100 : 0;
                      const meta = getBreakdownMeta(code, breakdownMode);
                      return (
                        <div
                          key={code}
                          style={{ width: `${segPct}%`, backgroundColor: meta.color }}
                          className="h-full"
                        />
                      );
                    })}
                  </div>
                  <div className="truncate max-w-full font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                    {entries.map(([code, cnt], eIdx) => {
                      const meta = getBreakdownMeta(code, breakdownMode);
                      const isCritical =
                        (breakdownMode === 'severidade' && (code === '4' || code === '5')) ||
                        (breakdownMode === 'prioridade' &&
                          (code.toUpperCase() === 'P1' || code === '1'));
                      return (
                        <span key={code}>
                          {eIdx > 0 ? ' · ' : ''}
                          <span
                            className={
                              isCritical ? 'font-semibold text-red-600 dark:text-red-400' : ''
                            }
                          >
                            {meta.short}:{cnt}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
        <span>
          {breakdownMode === 'prioridade'
            ? 'Prioridades registradas na base:'
            : 'Todos os códigos de severidade da planilha:'}
        </span>
        <div className="flex flex-wrap items-center gap-2.5">
          {presentCodes.map((code) => {
            const meta = getBreakdownMeta(code, breakdownMode);
            return (
              <span key={code} className="inline-flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                {meta.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface BucketBarItem {
  key: string;
  label: string;
  value: number;
}

export function DurationBucketsChart({
  items,
  selectedBuckets,
  onSelect,
  onClear,
}: {
  items: BucketBarItem[];
  selectedBuckets: string[];
  onSelect: (key: string) => void;
  onClear: () => void;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((acc, i) => acc + i.value, 0);
  const selectedSet = useMemo(() => new Set(selectedBuckets), [selectedBuckets]);
  const hasSelection = selectedSet.size > 0;

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Duração TEL
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Tempo_Tel (HH:MM)
          </h3>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Total: {total.toLocaleString('pt-BR')}
          </span>
          {hasSelection ? (
            <button
              type="button"
              onClick={onClear}
              className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
            >
              Limpar{selectedSet.size > 1 ? ` (${selectedSet.size})` : ''}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-slate-500">Clique para filtrar</span>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-3.5">
        {items.map((item) => {
          const pct = item.value > 0 ? Math.max(4, Math.round((item.value / max) * 100)) : 0;
          const isSelected = selectedSet.has(item.key);
          const isDimmed = hasSelection && !isSelected;

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelect(item.key)}
              className={`grid w-full grid-cols-[88px_1fr_44px] items-center gap-2.5 text-left transition-all ${
                isSelected
                  ? '-mx-1.5 rounded-md bg-teal-50/90 px-1.5 py-0.5 ring-1 ring-teal-200 dark:bg-teal-950/40 dark:ring-teal-800'
                  : isDimmed
                    ? 'opacity-45 hover:opacity-90'
                    : 'hover:opacity-90'
              }`}
            >
              <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                {item.label}
              </span>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-teal-500 transition-all duration-300 dark:bg-teal-400"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-right font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                {item.value.toLocaleString('pt-BR')}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-start gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-500" />
        <span>
          Dias fracionários convertidos para HH:MM e agrupados em faixas; valores ausentes ou
          inválidos são excluídos.
        </span>
      </div>
    </div>
  );
}

export interface AxisBarItem {
  key: string;
  label: string;
  value: number;
}

export function HorizontalAxisBarChart({
  kicker,
  title,
  hintText = 'Clique para filtrar',
  items,
  totalValue,
  barColor,
  selectedKeys,
  onSelect,
  onClear,
}: {
  kicker: string;
  title: string;
  hintText?: string;
  items: AxisBarItem[];
  totalValue?: number;
  barColor: string;
  selectedKeys: string[];
  onSelect: (key: string) => void;
  onClear: () => void;
}) {
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const hasSelection = selectedSet.size > 0;
  const maxRaw = Math.max(1, ...items.map((i) => i.value));
  const resolvedTotal = totalValue ?? items.reduce((acc, i) => acc + i.value, 0);
  const stepUnit = maxRaw > 400 ? 100 : maxRaw > 120 ? 50 : maxRaw > 40 ? 10 : maxRaw > 12 ? 5 : 1;
  const tickStep = Math.max(1, Math.ceil(maxRaw / 4 / stepUnit) * stepUnit);
  const axisMax = tickStep * 4;
  const ticks = [0, tickStep, tickStep * 2, tickStep * 3, axisMax];

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            {kicker}
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Total: {resolvedTotal.toLocaleString('pt-BR')}
          </span>
          {hasSelection ? (
            <button
              type="button"
              onClick={onClear}
              className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
            >
              Limpar{selectedSet.size > 1 ? ` (${selectedSet.size})` : ''}
            </button>
          ) : (
            <span className="hidden text-xs text-slate-400 sm:inline dark:text-slate-500">
              {hintText}
            </span>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Sem ocorrências para exibir neste recorte.
        </p>
      ) : (
        <div className="flex-1">
          <div className="relative space-y-2.5">
            {items.map((item) => {
              const pct = Math.max(2, (item.value / axisMax) * 100);
              const isSelected = selectedSet.has(item.key);
              const isDimmed = hasSelection && !isSelected;

              return (
                <button
                  key={item.key}
                  type="button"
                  title={`${item.label}: ${item.value.toLocaleString('pt-BR')}`}
                  onClick={() => onSelect(item.key)}
                  className={`group grid w-full grid-cols-[140px_1fr_54px] items-center gap-2.5 text-left transition-all sm:grid-cols-[175px_1fr_60px] ${
                    isSelected
                      ? '-mx-1.5 rounded-md bg-slate-100/80 px-1.5 py-0.5 dark:bg-slate-800/70'
                      : isDimmed
                        ? 'opacity-40 hover:opacity-85'
                        : ''
                  }`}
                >
                  <span className="line-clamp-2 text-right text-[11px] leading-tight text-slate-600 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white">
                    {item.label}
                  </span>
                  <div className="relative flex h-6 items-center border-l border-slate-200 dark:border-slate-800">
                    {/* Subtle vertical gridlines */}
                    {[25, 50, 75, 100].map((mark) => (
                      <span
                        key={mark}
                        className="pointer-events-none absolute top-0 bottom-0 border-l border-slate-100 dark:border-slate-800/70"
                        style={{ left: `${mark}%` }}
                      />
                    ))}
                    <div
                      className="relative z-10 h-5 rounded-r-md transition-all duration-300 group-hover:brightness-95"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <span className="text-right font-mono text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {item.value.toLocaleString('pt-BR')}
                  </span>
                </button>
              );
            })}

            {/* X Axis ticks */}
            <div className="grid grid-cols-[140px_1fr_54px] gap-2.5 pt-1 sm:grid-cols-[175px_1fr_60px]">
              <div />
              <div className="relative flex justify-between text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                {ticks.map((t) => (
                  <span key={t}>{t.toLocaleString('pt-BR')}</span>
                ))}
              </div>
              <div className="text-right font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Total
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export const HEATMAP_DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;
export const HEATMAP_SLOTS = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'] as const;

export function HourlyHeatmapCard({
  matrix,
  selectedSlotKeys,
  onSelectSlot,
  onClear,
}: {
  matrix: Record<string, number>;
  selectedSlotKeys: string[];
  onSelectSlot: (slotKey: string) => void;
  onClear: () => void;
}) {
  const maxCell = Math.max(1, ...Object.values(matrix));
  const selectedSet = useMemo(() => new Set(selectedSlotKeys), [selectedSlotKeys]);

  const getCellStyle = (count: number, isSelected: boolean) => {
    if (count === 0) {
      return isSelected
        ? 'bg-slate-200 text-slate-800 ring-2 ring-teal-600 dark:bg-slate-800 dark:text-slate-200'
        : 'bg-slate-100 text-slate-400 dark:bg-slate-800/70 dark:text-slate-500';
    }
    const ratio = count / maxCell;
    const base =
      ratio >= 0.78
        ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950'
        : ratio >= 0.56
          ? 'bg-teal-500 text-white dark:bg-teal-600 dark:text-white'
          : ratio >= 0.34
            ? 'bg-teal-300 text-teal-950 dark:bg-teal-700/90 dark:text-teal-50'
            : ratio >= 0.16
              ? 'bg-teal-200 text-teal-950 dark:bg-teal-800/80 dark:text-teal-100'
              : 'bg-teal-100 text-teal-900 dark:bg-teal-950/80 dark:text-teal-200';
    return isSelected ? `${base} ring-2 ring-slate-900 dark:ring-white` : base;
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Padrão de aberturas · Data de criação
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Mapa de calor por horário
          </h3>
        </div>
        {selectedSlotKeys.length > 0 ? (
          <button
            type="button"
            onClick={onClear}
            className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
          >
            {selectedSlotKeys.length === 1
              ? `${selectedSlotKeys[0].replace('|', ' · ')} · Limpar`
              : `${selectedSlotKeys.length} horários · Limpar`}
          </button>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            Clique numa célula para filtrar
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[380px]">
          <div className="mb-2 grid grid-cols-[36px_repeat(6,1fr)] gap-1.5 text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
            <div />
            {HEATMAP_SLOTS.map((slot) => (
              <div key={slot} className="tabular-nums">
                {slot}
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            {HEATMAP_DAYS.map((day) => (
              <div key={day} className="grid grid-cols-[36px_repeat(6,1fr)] items-center gap-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {day}
                </span>
                {HEATMAP_SLOTS.map((slot) => {
                  const key = `${day}|${slot}`;
                  const count = matrix[key] || 0;
                  const isSelected = selectedSet.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      title={`${day} ${slot} (Data de Criação): ${count.toLocaleString('pt-BR')} ocorrências`}
                      onClick={() => onSelectSlot(key)}
                      className={`h-9 rounded-md font-mono text-xs font-semibold tabular-nums transition-all hover:scale-[1.02] ${getCellStyle(
                        count,
                        isSelected
                      )}`}
                    >
                      {count.toLocaleString('pt-BR')}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 text-[11px] text-slate-400 dark:text-slate-500">
        <span>Menos ocorrências</span>
        <div className="flex items-center gap-1">
          <span className="h-3 w-3 rounded-xs bg-teal-100 dark:bg-teal-950" />
          <span className="h-3 w-3 rounded-xs bg-teal-200 dark:bg-teal-800" />
          <span className="h-3 w-3 rounded-xs bg-teal-300 dark:bg-teal-700" />
          <span className="h-3 w-3 rounded-xs bg-teal-600 dark:bg-teal-500" />
        </div>
        <span>Mais ocorrências</span>
      </div>

      <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
        <span className="h-2 w-2 rounded-full bg-teal-500" />
        <span>A cor representa o volume de aberturas no recorte aplicado.</span>
      </div>
    </div>
  );
}

export interface GeoBubbleItem {
  key: string; // UF|LOCALIDADE
  uf: string;
  localidade: string;
  count: number;
}

function interpolateHeatColor(ratio: number): string {
  // Smooth ramp from teal (#14b8a6) -> amber (#eab308) -> coral/red (#e05252)
  const rClamped = Math.max(0, Math.min(1, ratio));
  if (rClamped <= 0.5) {
    const t = rClamped * 2;
    const r = Math.round(20 + (234 - 20) * t);
    const g = Math.round(184 + (179 - 184) * t);
    const b = Math.round(166 + (8 - 166) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (rClamped - 0.5) * 2;
  const r = Math.round(234 + (224 - 234) * t);
  const g = Math.round(179 + (82 - 179) * t);
  const b = Math.round(8 + (82 - 8) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

export function BrazilLocationHeatmapCard({
  localities,
  selectedUfs,
  selectedLocalidades,
  onSelectUf,
  onSelectLocalidade,
  onClearLocation,
}: {
  localities: GeoBubbleItem[];
  selectedUfs: string[];
  selectedLocalidades: string[];
  onSelectUf: (uf: string) => void;
  onSelectLocalidade: (localidade: string) => void;
  onClearLocation: () => void;
}) {
  const selectedUfSet = useMemo(() => new Set(selectedUfs), [selectedUfs]);
  const selectedLocNormSet = useMemo(
    () => new Set(selectedLocalidades.map((l) => normalizeGeoName(l))),
    [selectedLocalidades]
  );
  const [hoveredBubble, setHoveredBubble] = useState<{
    uf: string;
    localidade: string;
    count: number;
    x: number;
    y: number;
  } | null>(null);
  const [focusMode, setFocusMode] = useState<'br' | 'active'>('br');

  const { matched, unmatchedCount, unmatchedCities, activeUfs, maxBubble } = useMemo(() => {
    const mapped: Array<GeoBubbleItem & { x: number; y: number }> = [];
    let unCount = 0;
    let unCities = 0;
    const ufSet = new Set<string>();
    let maxVal = 1;

    for (const loc of localities) {
      const lookupKey = `${loc.uf.toUpperCase()}|${normalizeGeoName(loc.localidade)}`;
      const pt = BRAZIL_CITY_COORDS[lookupKey];
      if (loc.uf) ufSet.add(loc.uf.toUpperCase());

      if (pt) {
        mapped.push({ ...loc, x: pt[0], y: pt[1] });
        if (loc.count > maxVal) maxVal = loc.count;
      } else {
        unCount += loc.count;
        unCities += 1;
      }
    }

    // Sort ascending so largest bubbles render on top cleanly
    mapped.sort((a, b) => a.count - b.count);
    return {
      matched: mapped,
      unmatchedCount: unCount,
      unmatchedCities: unCities,
      activeUfs: ufSet,
      maxBubble: maxVal,
    };
  }, [localities]);

  const totalMatchedFailures = matched.reduce((acc, m) => acc + m.count, 0);

  const viewBox = useMemo(() => {
    if (focusMode === 'br' || matched.length === 0) return '0 0 500 480';
    let minX = 500;
    let maxX = 0;
    let minY = 480;
    let maxY = 0;
    for (const m of matched) {
      if (m.x < minX) minX = m.x;
      if (m.x > maxX) maxX = m.x;
      if (m.y < minY) minY = m.y;
      if (m.y > maxY) maxY = m.y;
    }
    const pad = 42;
    const vx = Math.max(0, minX - pad);
    const vy = Math.max(0, minY - pad);
    const vw = Math.min(500 - vx, Math.max(140, maxX - minX + pad * 2));
    const vh = Math.min(480 - vy, Math.max(140, maxY - minY + pad * 2));
    return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
  }, [focusMode, matched]);

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Concentração geográfica
          </p>
          <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Mapa de calor por localização
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {(selectedUfs.length > 0 || selectedLocalidades.length > 0) && (
            <button
              type="button"
              onClick={onClearLocation}
              className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300"
            >
              Limpar local
            </button>
          )}
          <div className="inline-flex rounded-md border border-slate-200 p-0.5 text-[11px] dark:border-slate-700">
            <button
              type="button"
              onClick={() => setFocusMode('br')}
              className={`rounded px-2 py-0.5 font-medium transition-colors ${
                focusMode === 'br'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Brasil
            </button>
            <button
              type="button"
              onClick={() => setFocusMode('active')}
              className={`rounded px-2 py-0.5 font-medium transition-colors ${
                focusMode === 'active'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Foco UF
            </button>
          </div>
          <span className="hidden text-[11px] text-slate-400 sm:inline dark:text-slate-500">
            SIGLA · localidade
          </span>
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
          {totalMatchedFailures.toLocaleString('pt-BR')} falhas localizadas
        </span>
        <span className="tabular-nums text-slate-400 dark:text-slate-500">
          {matched.length.toLocaleString('pt-BR')} municípios
        </span>
      </div>

      <div className="relative flex flex-1 items-center justify-center">
        <svg
          viewBox={viewBox}
          className="max-h-[300px] w-full select-none"
          onMouseLeave={() => setHoveredBubble(null)}
        >
          {/* Brazil 27 IBGE States */}
          {BRAZIL_STATES.map((st) => {
            const hasActivity = activeUfs.has(st.uf);
            const isUfSelected = selectedUfSet.has(st.uf);
            return (
              <path
                key={st.uf}
                d={st.d}
                onClick={() => hasActivity && onSelectUf(st.uf)}
                className={`transition-colors ${
                  isUfSelected
                    ? 'cursor-pointer fill-teal-100/90 stroke-teal-500 dark:fill-teal-950/60 dark:stroke-teal-400'
                    : hasActivity
                      ? 'cursor-pointer fill-slate-100 stroke-slate-300 hover:fill-teal-50/70 dark:fill-slate-800/90 dark:stroke-slate-600 dark:hover:fill-slate-700'
                      : 'fill-slate-50 stroke-slate-200/80 dark:fill-slate-900 dark:stroke-slate-800'
                }`}
                strokeWidth={focusMode === 'active' ? 0.6 : 0.9}
              >
                <title>{`${st.name} (${st.uf})`}</title>
              </path>
            );
          })}

          {/* Subtle UF labels for active states */}
          {Array.from(activeUfs).map((uf) => {
            const c = BRAZIL_UF_CENTROIDS[uf];
            if (!c) return null;
            return (
              <text
                key={`lbl_${uf}`}
                x={c[0]}
                y={c[1]}
                textAnchor="middle"
                className="pointer-events-none fill-slate-400/70 text-[9px] font-semibold dark:fill-slate-500/70"
              >
                {uf}
              </text>
            );
          })}

          {/* Municipality Bubbles */}
          {matched.map((item) => {
            const ratio = maxBubble > 1 ? item.count / maxBubble : 0.6;
            const baseR = focusMode === 'active' ? 2.2 : 2.6;
            const maxExtra = focusMode === 'active' ? 6.5 : 8.5;
            const radius = baseR + Math.sqrt(ratio) * maxExtra;
            const color = interpolateHeatColor(ratio);
            const isSelected = selectedLocNormSet.has(normalizeGeoName(item.localidade));

            return (
              <circle
                key={item.key}
                cx={item.x}
                cy={item.y}
                r={isSelected ? radius + 2 : radius}
                fill={color}
                fillOpacity={0.84}
                stroke={isSelected ? '#0f172a' : '#ffffff'}
                strokeWidth={isSelected ? 1.8 : 0.7}
                className="cursor-pointer transition-transform hover:scale-125"
                onMouseEnter={() =>
                  setHoveredBubble({
                    uf: item.uf,
                    localidade: item.localidade,
                    count: item.count,
                    x: item.x,
                    y: item.y,
                  })
                }
                onClick={() => onSelectLocalidade(item.localidade)}
              />
            );
          })}
        </svg>

        {hoveredBubble && (
          <div className="pointer-events-none absolute top-2 right-2 z-10 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-md dark:border-slate-700 dark:bg-slate-950">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {hoveredBubble.localidade} ({hoveredBubble.uf})
            </div>
            <div className="tabular-nums text-slate-600 dark:text-slate-300">
              {hoveredBubble.count.toLocaleString('pt-BR')} falhas
            </div>
          </div>
        )}
      </div>

      {/* Color Scale Legend */}
      <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
        <span>Menor volume</span>
        <div
          className="h-2 w-28 rounded-full"
          style={{
            background: 'linear-gradient(90deg, #14b8a6 0%, #eab308 50%, #e05252 100%)',
          }}
        />
        <span>Maior volume</span>
      </div>

      {unmatchedCities > 0 && (
        <div className="mt-3 rounded-md border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {unmatchedCount.toLocaleString('pt-BR')} {unmatchedCount === 1 ? 'falha' : 'falhas'} em{' '}
          {unmatchedCities} {unmatchedCities === 1 ? 'localidade' : 'localidades'} sem
          correspondência exata de UF e município.
        </div>
      )}

      <div className="mt-2.5 space-y-0.5 text-[11px] text-slate-400 dark:text-slate-500">
        <p>
          Pontos aproximados ao centro do município, associados por UF + LOCALIDADE_NOME. A fonte não
          contém coordenadas precisas de cada site.
        </p>
        <p>Malha geográfica: IBGE · posição municipal aproximada</p>
      </div>
    </div>
  );
}

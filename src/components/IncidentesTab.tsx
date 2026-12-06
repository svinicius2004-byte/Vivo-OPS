import React, { useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudUpload,
  Cpu,
  Download,
  Eye,
  Filter,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { analyzeFieldFailure } from '../services/aiAnalysis';
import type {
  FailureAnalysisRequest,
  FailureAnalysisResult,
  IncidenteRecord,
} from '../types/operations';
import { exportRowsToCsv, parseBrDateTime } from '../utils/parsers';
import { BrazilGoogleMapCard } from './BrazilGoogleMapCard';
import { FailureAnalysisResultPanel } from './FailureAnalysisResultPanel';
import {
  DonutDistributionChart,
  DurationBucketsChart,
  GeoConcentrationCard,
  HEATMAP_DAYS,
  HEATMAP_SLOTS,
  HorizontalAxisBarChart,
  HourlyHeatmapCard,
  MonthlyAreaChart,
  type GeoRecorteTab,
} from './VolumetriaCharts';
import { MultiSelectFilter } from './MultiSelectFilter';
import { PreventiveMaintenanceSection } from './PreventiveMaintenanceSection';

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

const PAGE_SIZE = 40;
const EMPTY_VALUE = 'Sem classificação';

const TEMPO_TEL_BUCKETS = [
  { key: '00-01', label: '00:00–<01:00', min: 0, max: 1 },
  { key: '01-02', label: '01:00–<02:00', min: 1, max: 2 },
  { key: '02-04', label: '02:00–<04:00', min: 2, max: 4 },
  { key: '04-08', label: '04:00–<08:00', min: 4, max: 8 },
  { key: '08-24', label: '08:00–<24:00', min: 8, max: 24 },
  { key: '24-72', label: '24:00–<72:00', min: 24, max: 72 },
  { key: '72+', label: '≥72:00', min: 72, max: Number.POSITIVE_INFINITY },
] as const;

function formatDateBr(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function extractClosingMonthKey(row: IncidenteRecord): string | null {
  const closedDate =
    parseBrDateTime(row.dataEncerramento) || parseBrDateTime(row.dataBaixa);
  if (closedDate) {
    return `${closedDate.getFullYear()}-${String(closedDate.getMonth() + 1).padStart(2, '0')}`;
  }
  const monthYear = (row.dataBaixa || '').trim().match(/^(\d{2})\/(\d{4})$/);
  if (monthYear) {
    const mm = Number.parseInt(monthYear[1], 10);
    if (mm >= 1 && mm <= 12) {
      return `${monthYear[2]}-${monthYear[1]}`;
    }
  }
  return null;
}

function getDaySlotKey(d: Date): string {
  // JS getDay(): 0=Dom, 1=Seg..6=Sab
  const dayMap = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
  const dayLabel = dayMap[d.getDay()];
  const h = d.getHours();
  const slotIdx = Math.min(5, Math.floor(h / 4));
  return `${dayLabel}|${HEATMAP_SLOTS[slotIdx]}`;
}

function getTempoTelBucketKey(row: IncidenteRecord): string | null {
  const hours =
    row.tempoTelDias > 0
      ? row.tempoTelDias * 24
      : row.duracaoMinutos > 0
        ? row.duracaoMinutos / 60
        : row.duracao
          ? 0
          : null;
  if (hours === null || !Number.isFinite(hours) || hours < 0) return null;
  for (const b of TEMPO_TEL_BUCKETS) {
    if (hours >= b.min && hours < b.max) return b.key;
  }
  return '72+';
}

function classifyPrazo(raw: string): 'PRAZO' | 'FORA' | 'SEM_CLASS' {
  const up = (raw || '').trim().toUpperCase();
  if (up === 'PRAZO' || up === 'DENTRO' || up === 'NO PRAZO' || up === 'DENTRO DO PRAZO') {
    return 'PRAZO';
  }
  if (up === 'FORA' || up === 'FORA DO PRAZO') {
    return 'FORA';
  }
  return 'SEM_CLASS';
}

function normalizeSevCode(sev: string): string {
  const clean = (sev || '').trim();
  return clean || EMPTY_VALUE;
}

function formatPriorityBadge(prio: string): string {
  const clean = (prio || '').trim();
  if (!clean) return 'P?';
  return /^P/i.test(clean) ? clean.toUpperCase() : `P${clean}`;
}

type ParsedRow = {
  row: IncidenteRecord;
  index: number;
  date: Date | null;
  dayStartMs: number | null;
  monthKey: string | null;
  daySlotKey: string | null;
  tempoTelBucket: string | null;
  prazoClass: 'PRAZO' | 'FORA' | 'SEM_CLASS';
};

type ExcludeDimension =
  | 'month'
  | 'prazo'
  | 'tipoSite'
  | 'tempoTel'
  | 'alarmeBar'
  | 'tipoAlarme'
  | 'tipoFalha'
  | 'tipoAfetacao'
  | 'diaHorario'
  | 'geoRecorte'
  | 'uf'
  | 'localidade'
  | 'severidade'
  | 'prioridade'
  | 'cm'
  | 'checkRelSite'
  | 'grupoResponsavel'
  | 'tipoPagamento'
  | 'reincidente';

export function IncidentesTab({
  rows,
  onSaveRow,
  onUploadFile,
}: {
  rows: IncidenteRecord[];
  onSaveRow: (index: number, updated: IncidenteRecord, summary: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
}) {
  // Filter states matching the 22-column standard + interactive chart selections
  const [dataInicial, setDataInicial] = useState('');
  const [dataFinal, setDataFinal] = useState('');
  const [localidadeQuery, setLocalidadeQuery] = useState('');
  const [localidadeChips, setLocalidadeChips] = useState<string[]>([]);
  const [ufFilters, setUfFilters] = useState<string[]>([]);
  const [cmFilters, setCmFilters] = useState<string[]>([]);
  const [areaCodigoFilters, setAreaCodigoFilters] = useState<string[]>([]);
  const [areaNomeFilters, setAreaNomeFilters] = useState<string[]>([]);
  const [siglaFilters, setSiglaFilters] = useState<string[]>([]);
  const [dddFilters, setDddFilters] = useState<string[]>([]);
  const [diaHorarioFilters, setDiaHorarioFilters] = useState<string[]>([]);
  const [alarmeQuery, setAlarmeQuery] = useState('');
  const [alarmeChips, setAlarmeChips] = useState<string[]>([]);
  const [alarmeExactFilters, setAlarmeExactFilters] = useState<string[]>([]);
  const [tipoAlarmeFilters, setTipoAlarmeFilters] = useState<string[]>([]);
  const [tipoAfetacaoFilters, setTipoAfetacaoFilters] = useState<string[]>([]);
  const [prioridadeFilters, setPrioridadeFilters] = useState<string[]>([]);
  const [severidadeFilters, setSeveridadeFilters] = useState<string[]>([]);
  const [tipoFalhaFilters, setTipoFalhaFilters] = useState<string[]>([]);
  const [tipoSiteFilters, setTipoSiteFilters] = useState<string[]>([]);
  const [grupoResponsavelFilters, setGrupoResponsavelFilters] = useState<string[]>([]);
  const [tipoPagamentoFilters, setTipoPagamentoFilters] = useState<string[]>([]);
  const [reincidenteFilters, setReincidenteFilters] = useState<string[]>([]);
  const [checkRelSiteFilters, setCheckRelSiteFilters] = useState<string[]>([]);
  const [tempoTelFilters, setTempoTelFilters] = useState<string[]>([]);
  const [prazoFilters, setPrazoFilters] = useState<Array<'PRAZO' | 'FORA' | 'SEM_CLASS'>>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [geoTab, setGeoTab] = useState<GeoRecorteTab>('siglas');

  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ index: number; row: IncidenteRecord } | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiFieldNotes, setAiFieldNotes] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCache, setAiCache] = useState<
    Record<string, { result: FailureAnalysisResult; analyzedAt: string }>
  >({});

  const hasLegacySeveridade = useMemo(
    () => rows.some((r) => Boolean((r.severidade || '').trim())),
    [rows]
  );
  const hasLegacyAfetacao = useMemo(
    () => rows.some((r) => Boolean((r.tipoAfetacao || '').trim())),
    [rows]
  );

  // Pre-parse rows once for fast interactive cross-filtering
  const parsedRows = useMemo<ParsedRow[]>(() => {
    return rows.map((row, index) => {
      const date = parseBrDateTime(row.dataCriacao);
      const dayStartMs = date
        ? new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
        : null;
      const monthKey = extractClosingMonthKey(row);
      const daySlotKey = date ? getDaySlotKey(date) : null;
      return {
        row,
        index,
        date,
        dayStartMs,
        monthKey,
        daySlotKey,
        tempoTelBucket: getTempoTelBucketKey(row),
        prazoClass: classifyPrazo(row.prazo),
      };
    });
  }, [rows]);

  // Overall date span for header badge
  const dateRangeLabel = useMemo(() => {
    let minMs = Number.POSITIVE_INFINITY;
    let maxMs = Number.NEGATIVE_INFINITY;
    for (const p of parsedRows) {
      if (!p.date) continue;
      const t = p.date.getTime();
      if (t < minMs) minMs = t;
      if (t > maxMs) maxMs = t;
    }
    if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) return 'Sem datas registradas';
    return `${formatDateBr(new Date(minMs))} — ${formatDateBr(new Date(maxMs))}`;
  }, [parsedRows]);

  // Dropdown option lists
  const options = useMemo(() => {
    const uniqSorted = (getter: (r: IncidenteRecord) => string) =>
      Array.from(new Set(rows.map(getter).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      );
    const tipoSiteSet = Array.from(
      new Set(rows.map((r) => r.planta || r.tipoSite || EMPTY_VALUE))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

    return {
      ufs: uniqSorted((r) => r.uf),
      cms: uniqSorted((r) => r.cm || ''),
      areasCodigo: uniqSorted((r) => r.areaCodigo),
      areasNome: uniqSorted((r) => r.areaNome),
      siglas: uniqSorted((r) => r.sigla),
      ddds: uniqSorted((r) => r.ddd),
      tiposAlarme: uniqSorted((r) => r.tipoAlarme),
      tiposAfetacao: uniqSorted((r) => r.tipoAfetacao),
      prioridades: uniqSorted((r) => r.prioridade),
      severidades: uniqSorted((r) => r.severidade),
      tiposFalha: uniqSorted((r) => r.tipoFalha),
      tiposSite: tipoSiteSet,
      gruposResponsavel: uniqSorted((r) => r.grupoResponsavel || ''),
      tiposPagamento: uniqSorted((r) => r.tipoPagamento || ''),
      reincidentes: uniqSorted((r) => r.reincidente || ''),
      checkRelSites: uniqSorted((r) => r.checkRelSite || ''),
    };
  }, [rows]);

  const allDiaHorarioOptions = useMemo(() => {
    const out: { key: string; label: string }[] = [];
    for (const d of HEATMAP_DAYS) {
      for (const s of HEATMAP_SLOTS) {
        out.push({ key: `${d}|${s}`, label: `${d} · ${s}` });
      }
    }
    return out;
  }, []);

  const dataInicialMs = useMemo(() => {
    if (!dataInicial) return null;
    const [y, m, d] = dataInicial.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }, [dataInicial]);

  const dataFinalMs = useMemo(() => {
    if (!dataFinal) return null;
    const [y, m, d] = dataFinal.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }, [dataFinal]);

  // Unified filter predicate supporting faceted cross-filtering
  const matchesFilter = useMemo(() => {
    const locQ = localidadeQuery.trim().toLowerCase();
    const locChipsNorm = localidadeChips.map((c) => c.toLowerCase());
    const almQ = alarmeQuery.trim().toLowerCase();
    const almChipsNorm = alarmeChips.map((c) => c.toLowerCase());

    return (item: ParsedRow, exclude?: ExcludeDimension) => {
      const { row } = item;

      if (dataInicialMs !== null && (item.dayStartMs === null || item.dayStartMs < dataInicialMs)) {
        return false;
      }
      if (dataFinalMs !== null && (item.dayStartMs === null || item.dayStartMs > dataFinalMs)) {
        return false;
      }

      if (exclude !== 'localidade') {
        if (locQ) {
          const hay =
            `${row.localidadeNome} ${row.areaCodigo} ${row.areaNome} ${row.sigla} ${row.cm || ''}`.toLowerCase();
          if (!hay.includes(locQ)) return false;
        }
        if (locChipsNorm.length > 0) {
          const hay =
            `${row.localidadeNome} ${row.areaCodigo} ${row.areaNome} ${row.sigla} ${row.cm || ''}`.toLowerCase();
          if (!locChipsNorm.some((chip) => hay.includes(chip))) return false;
        }
      }

      if (exclude !== 'uf' && ufFilters.length > 0 && !ufFilters.includes(row.uf)) return false;
      if (
        exclude !== 'cm' &&
        !(exclude === 'geoRecorte' && geoTab === 'areas' && !hasLegacySeveridade && options.cms.length > 0) &&
        cmFilters.length > 0 &&
        !cmFilters.includes(row.cm || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        !(exclude === 'geoRecorte' && geoTab === 'areas' && (hasLegacySeveridade || options.cms.length === 0)) &&
        areaCodigoFilters.length > 0 &&
        !areaCodigoFilters.includes(row.areaCodigo || EMPTY_VALUE)
      ) {
        return false;
      }
      if (areaNomeFilters.length > 0 && !areaNomeFilters.includes(row.areaNome || EMPTY_VALUE)) {
        return false;
      }
      if (
        !(exclude === 'geoRecorte' && geoTab === 'siglas') &&
        siglaFilters.length > 0 &&
        !siglaFilters.includes(row.sigla || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        !(exclude === 'geoRecorte' && geoTab === 'ddd') &&
        dddFilters.length > 0 &&
        !dddFilters.includes(row.ddd || EMPTY_VALUE)
      ) {
        return false;
      }

      if (
        exclude !== 'diaHorario' &&
        diaHorarioFilters.length > 0 &&
        (!item.daySlotKey || !diaHorarioFilters.includes(item.daySlotKey))
      ) {
        return false;
      }

      if (almQ) {
        const hay =
          `${row.alarme} ${row.tipoAlarme} ${row.sequencia} ${row.grupoResponsavel || ''} ${row.checkRelSite || ''}`.toLowerCase();
        if (!hay.includes(almQ)) return false;
      }
      if (almChipsNorm.length > 0) {
        const hay =
          `${row.alarme} ${row.tipoAlarme} ${row.sequencia} ${row.grupoResponsavel || ''} ${row.checkRelSite || ''}`.toLowerCase();
        if (!almChipsNorm.some((chip) => hay.includes(chip))) return false;
      }
      if (exclude !== 'alarmeBar' && alarmeExactFilters.length > 0) {
        const desc = row.alarme.replace(/\s+/g, ' ').trim() || EMPTY_VALUE;
        if (!alarmeExactFilters.includes(desc)) return false;
      }

      if (
        exclude !== 'tipoAlarme' &&
        tipoAlarmeFilters.length > 0 &&
        !tipoAlarmeFilters.includes(row.tipoAlarme || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'tipoAfetacao' &&
        tipoAfetacaoFilters.length > 0 &&
        !tipoAfetacaoFilters.includes(row.tipoAfetacao || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'prioridade' &&
        prioridadeFilters.length > 0 &&
        !prioridadeFilters.includes(row.prioridade || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'severidade' &&
        severidadeFilters.length > 0 &&
        !severidadeFilters.includes(normalizeSevCode(row.severidade))
      ) {
        return false;
      }
      if (
        exclude !== 'tipoFalha' &&
        tipoFalhaFilters.length > 0 &&
        !tipoFalhaFilters.includes(row.tipoFalha || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'tipoSite' &&
        tipoSiteFilters.length > 0 &&
        !tipoSiteFilters.includes(row.planta || row.tipoSite || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'grupoResponsavel' &&
        grupoResponsavelFilters.length > 0 &&
        !grupoResponsavelFilters.includes(row.grupoResponsavel || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'tipoPagamento' &&
        tipoPagamentoFilters.length > 0 &&
        !tipoPagamentoFilters.includes(row.tipoPagamento || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'reincidente' &&
        reincidenteFilters.length > 0 &&
        !reincidenteFilters.includes(row.reincidente || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'checkRelSite' &&
        checkRelSiteFilters.length > 0 &&
        !checkRelSiteFilters.includes(row.checkRelSite || EMPTY_VALUE)
      ) {
        return false;
      }
      if (
        exclude !== 'tempoTel' &&
        tempoTelFilters.length > 0 &&
        (!item.tempoTelBucket || !tempoTelFilters.includes(item.tempoTelBucket))
      ) {
        return false;
      }
      if (exclude !== 'prazo' && prazoFilters.length > 0 && !prazoFilters.includes(item.prazoClass)) {
        return false;
      }
      if (
        exclude !== 'month' &&
        selectedMonths.length > 0 &&
        (!item.monthKey || !selectedMonths.includes(item.monthKey))
      ) {
        return false;
      }

      return true;
    };
  }, [
    dataInicialMs,
    dataFinalMs,
    localidadeQuery,
    localidadeChips,
    ufFilters,
    cmFilters,
    areaCodigoFilters,
    areaNomeFilters,
    siglaFilters,
    dddFilters,
    diaHorarioFilters,
    alarmeQuery,
    alarmeChips,
    alarmeExactFilters,
    tipoAlarmeFilters,
    tipoAfetacaoFilters,
    prioridadeFilters,
    severidadeFilters,
    tipoFalhaFilters,
    tipoSiteFilters,
    grupoResponsavelFilters,
    tipoPagamentoFilters,
    reincidenteFilters,
    checkRelSiteFilters,
    tempoTelFilters,
    prazoFilters,
    selectedMonths,
    geoTab,
    hasLegacySeveridade,
    options.cms.length,
  ]);

  const filteredItems = useMemo(
    () => parsedRows.filter((item) => matchesFilter(item)),
    [parsedRows, matchesFilter]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (dataInicial) count++;
    if (dataFinal) count++;
    if (localidadeQuery.trim()) count++;
    count += localidadeChips.length;
    count += ufFilters.length;
    count += cmFilters.length;
    count += areaCodigoFilters.length;
    count += areaNomeFilters.length;
    count += siglaFilters.length;
    count += dddFilters.length;
    count += diaHorarioFilters.length;
    if (alarmeQuery.trim()) count++;
    count += alarmeChips.length;
    count += alarmeExactFilters.length;
    count += tipoAlarmeFilters.length;
    count += tipoAfetacaoFilters.length;
    count += prioridadeFilters.length;
    count += severidadeFilters.length;
    count += tipoFalhaFilters.length;
    count += tipoSiteFilters.length;
    count += grupoResponsavelFilters.length;
    count += tipoPagamentoFilters.length;
    count += reincidenteFilters.length;
    count += checkRelSiteFilters.length;
    count += tempoTelFilters.length;
    count += prazoFilters.length;
    count += selectedMonths.length;
    return count;
  }, [
    dataInicial,
    dataFinal,
    localidadeQuery,
    localidadeChips,
    ufFilters,
    cmFilters,
    areaCodigoFilters,
    areaNomeFilters,
    siglaFilters,
    dddFilters,
    diaHorarioFilters,
    alarmeQuery,
    alarmeChips,
    alarmeExactFilters,
    tipoAlarmeFilters,
    tipoAfetacaoFilters,
    prioridadeFilters,
    severidadeFilters,
    tipoFalhaFilters,
    tipoSiteFilters,
    grupoResponsavelFilters,
    tipoPagamentoFilters,
    reincidenteFilters,
    checkRelSiteFilters,
    tempoTelFilters,
    prazoFilters,
    selectedMonths,
  ]);

  const clearAllFilters = () => {
    setDataInicial('');
    setDataFinal('');
    setLocalidadeQuery('');
    setLocalidadeChips([]);
    setUfFilters([]);
    setCmFilters([]);
    setAreaCodigoFilters([]);
    setAreaNomeFilters([]);
    setSiglaFilters([]);
    setDddFilters([]);
    setDiaHorarioFilters([]);
    setAlarmeQuery('');
    setAlarmeChips([]);
    setAlarmeExactFilters([]);
    setTipoAlarmeFilters([]);
    setTipoAfetacaoFilters([]);
    setPrioridadeFilters([]);
    setSeveridadeFilters([]);
    setTipoFalhaFilters([]);
    setTipoSiteFilters([]);
    setGrupoResponsavelFilters([]);
    setTipoPagamentoFilters([]);
    setReincidenteFilters([]);
    setCheckRelSiteFilters([]);
    setTempoTelFilters([]);
    setPrazoFilters([]);
    setSelectedMonths([]);
    setPage(1);
  };

  // KPIs
  const kpis = useMemo(() => {
    const total = filteredItems.length;
    let dentro = 0;
    let fora = 0;
    let semClass = 0;
    let sumHora = 0;
    let reincidentesCount = 0;
    const sevMap = new Map<string, number>();
    const prioMap = new Map<string, number>();

    for (const item of filteredItems) {
      if (item.prazoClass === 'PRAZO') dentro += 1;
      else if (item.prazoClass === 'FORA') fora += 1;
      else semClass += 1;

      const sevCode = normalizeSevCode(item.row.severidade);
      sevMap.set(sevCode, (sevMap.get(sevCode) || 0) + 1);
      const prioCode = (item.row.prioridade || '').trim() || EMPTY_VALUE;
      prioMap.set(prioCode, (prioMap.get(prioCode) || 0) + 1);
      if ((item.row.reincidente || '').trim().toUpperCase() === 'SIM') {
        reincidentesCount += 1;
      }
      sumHora += item.row.hora || 0;
    }

    const sevBreakdown = Array.from(sevMap.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map(([code, count]) => ({ code, count }));

    const prioBreakdown = Array.from(prioMap.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map(([code, count]) => ({ code, count }));

    const classified = dentro + fora;
    const slaPct = classified > 0 ? ((dentro / classified) * 100).toFixed(1).replace('.', ',') : '0,0';
    const avgHora = total > 0 ? (sumHora / total).toFixed(1).replace('.', ',') : '0,0';

    return {
      total,
      dentro,
      fora,
      semClass,
      classified,
      slaPct,
      sevBreakdown,
      prioBreakdown,
      reincidentesCount,
      avgHora,
    };
  }, [filteredItems]);

  // 1. Falhas por mês
  const monthlySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'month') || !item.monthKey) continue;
      map.set(item.monthKey, (map.get(item.monthKey) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => {
        const [yyyy, mm] = key.split('-');
        return {
          key,
          label: `${mm}/${yyyy.slice(2)}`,
          fullLabel: `${mm}/${yyyy}`,
          value,
        };
      });
  }, [parsedRows, matchesFilter]);

  // 2. Distribuição de SLA
  const slaDistribution = useMemo(() => {
    let dentro = 0;
    let fora = 0;
    let semClass = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'prazo')) continue;
      if (item.prazoClass === 'PRAZO') dentro += 1;
      else if (item.prazoClass === 'FORA') fora += 1;
      else semClass += 1;
    }
    return { dentro, fora, semClass, classified: dentro + fora };
  }, [parsedRows, matchesFilter]);

  // 3. Volume e severidade/prioridade por recorte (CM/Áreas | Municípios | Sites | DDD | UF) — todos os itens
  const geoRecorteItems = useMemo(() => {
    const map = new Map<
      string,
      { label: string; volume: number; sevCounts: Record<string, number> }
    >();
    const useCmForAreas = !hasLegacySeveridade && options.cms.length > 0;
    for (const item of parsedRows) {
      const excludeDim: ExcludeDimension =
        geoTab === 'localidades' ? 'localidade' : geoTab === 'uf' ? 'uf' : 'geoRecorte';
      if (!matchesFilter(item, excludeDim)) continue;
      const { row } = item;

      let key = '';
      let label = '';
      if (geoTab === 'areas') {
        if (useCmForAreas) {
          key = row.cm || EMPTY_VALUE;
          label =
            row.cm && row.areaCodigo && row.areaCodigo !== row.cm
              ? `${row.cm} · ${row.areaCodigo}`
              : row.cm || row.areaCodigo || EMPTY_VALUE;
        } else {
          key = row.areaCodigo || EMPTY_VALUE;
          label =
            row.areaCodigo && row.areaNome && row.areaNome !== row.areaCodigo
              ? `${row.areaCodigo} · ${row.areaNome}`
              : row.areaCodigo || row.areaNome || EMPTY_VALUE;
        }
      } else if (geoTab === 'localidades') {
        key = row.localidadeNome || EMPTY_VALUE;
        label = row.uf ? `${key} · ${row.uf}` : key;
      } else if (geoTab === 'siglas') {
        key = row.sigla || EMPTY_VALUE;
        label =
          row.areaNome && row.areaNome !== key
            ? `${key} · ${row.areaNome}`
            : row.localidadeNome
              ? `${key} · ${row.localidadeNome}`
              : key;
      } else if (geoTab === 'ddd') {
        key = row.ddd || EMPTY_VALUE;
        label = row.ddd ? `DDD ${row.ddd}` : EMPTY_VALUE;
      } else {
        key = row.uf || EMPTY_VALUE;
        label = row.uf || EMPTY_VALUE;
      }

      const cur = map.get(key) || { label, volume: 0, sevCounts: {} };
      cur.volume += 1;
      const breakdownCode = hasLegacySeveridade
        ? normalizeSevCode(row.severidade)
        : (row.prioridade || '').trim() || EMPTY_VALUE;
      cur.sevCounts[breakdownCode] = (cur.sevCounts[breakdownCode] || 0) + 1;
      map.set(key, cur);
    }

    return Array.from(map.entries())
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => b.volume - a.volume);
  }, [parsedRows, matchesFilter, geoTab, hasLegacySeveridade, options.cms.length]);

  const activeGeoSelectedKeys = useMemo(() => {
    if (geoTab === 'areas') {
      return !hasLegacySeveridade && options.cms.length > 0 ? cmFilters : areaCodigoFilters;
    }
    if (geoTab === 'localidades') return localidadeChips;
    if (geoTab === 'siglas') return siglaFilters;
    if (geoTab === 'ddd') return dddFilters;
    return ufFilters;
  }, [
    geoTab,
    hasLegacySeveridade,
    options.cms.length,
    cmFilters,
    areaCodigoFilters,
    localidadeChips,
    siglaFilters,
    dddFilters,
    ufFilters,
  ]);

  const handleSelectGeoRecorte = (key: string) => {
    setPage(1);
    if (geoTab === 'areas') {
      if (!hasLegacySeveridade && options.cms.length > 0) {
        setCmFilters((prev) => toggleItem(prev, key));
      } else {
        setAreaCodigoFilters((prev) => toggleItem(prev, key));
      }
    } else if (geoTab === 'localidades') {
      setLocalidadeQuery('');
      setLocalidadeChips((prev) => toggleItem(prev, key));
    } else if (geoTab === 'siglas') {
      setSiglaFilters((prev) => toggleItem(prev, key));
    } else if (geoTab === 'ddd') {
      setDddFilters((prev) => toggleItem(prev, key));
    } else {
      setUfFilters((prev) => toggleItem(prev, key));
    }
  };

  const handleClearGeoRecorte = () => {
    setPage(1);
    if (geoTab === 'areas') {
      if (!hasLegacySeveridade && options.cms.length > 0) setCmFilters([]);
      else setAreaCodigoFilters([]);
    } else if (geoTab === 'localidades') {
      setLocalidadeQuery('');
      setLocalidadeChips([]);
    } else if (geoTab === 'siglas') setSiglaFilters([]);
    else if (geoTab === 'ddd') setDddFilters([]);
    else setUfFilters([]);
  };

  // 4. Planta / Tipo de site Donut
  const tipoSiteSlices = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'tipoSite')) continue;
      const key = item.row.planta || item.row.tipoSite || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
    }
    const palette: Record<string, string> = {
      Fixa: '#14b8a6',
      Móvel: '#4f46e5',
      Movel: '#4f46e5',
      Ponta: '#14b8a6',
      Concentrador: '#4f46e5',
      CCC: '#8b5cf6',
      Crítico: '#eab308',
      Critico: '#eab308',
      [EMPTY_VALUE]: '#e06c65',
    };
    const fallbackColors = ['#0ea5e9', '#ec4899', '#10b981', '#f97316'];
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, value], idx) => ({
        key,
        label: key,
        value,
        color: palette[key] || fallbackColors[idx % fallbackColors.length],
      }));
  }, [parsedRows, matchesFilter]);

  const tipoSiteTotal = tipoSiteSlices.reduce((acc, s) => acc + s.value, 0);

  // 4b. Severidade Donut (todos os itens)
  const severidadeSlices = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'severidade')) continue;
      const code = normalizeSevCode(item.row.severidade);
      map.set(code, (map.get(code) || 0) + 1);
    }
    const palette: Record<string, string> = {
      '0': '#94a3b8',
      '1': '#14b8a6',
      '2': '#3b82f6',
      '3': '#f59e0b',
      '4': '#ef4444',
      '5': '#b91c1c',
      [EMPTY_VALUE]: '#cbd5e1',
    };
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map(([key, value]) => ({
        key,
        label: key === EMPTY_VALUE ? EMPTY_VALUE : `Severidade ${key}`,
        value,
        color: palette[key] || '#64748b',
      }));
  }, [parsedRows, matchesFilter]);

  const severidadeTotal = severidadeSlices.reduce((acc, s) => acc + s.value, 0);

  // 4c. Prioridade Donut (todos os itens)
  const prioridadeSlices = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'prioridade')) continue;
      const key = item.row.prioridade || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
    }
    const palette: Record<string, string> = {
      '1': '#ef4444',
      P1: '#ef4444',
      '2': '#f59e0b',
      P2: '#f59e0b',
      '3': '#14b8a6',
      P3: '#14b8a6',
      '4': '#3b82f6',
      P4: '#3b82f6',
      '5': '#8b5cf6',
      P5: '#8b5cf6',
      [EMPTY_VALUE]: '#cbd5e1',
    };
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map(([key, value]) => ({
        key,
        label: key === EMPTY_VALUE ? EMPTY_VALUE : `Prioridade ${key}`,
        value,
        color: palette[key.toUpperCase()] || palette[key] || '#64748b',
      }));
  }, [parsedRows, matchesFilter]);

  const prioridadeTotal = prioridadeSlices.reduce((acc, s) => acc + s.value, 0);

  // 4d. Reincidente Donut (padrão 22 colunas)
  const reincidenteSlices = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'reincidente')) continue;
      const key = item.row.reincidente || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
    }
    const palette: Record<string, string> = {
      Sim: '#ef4444',
      SIM: '#ef4444',
      Não: '#14b8a6',
      Nao: '#14b8a6',
      NÃO: '#14b8a6',
      [EMPTY_VALUE]: '#cbd5e1',
    };
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, value]) => ({
        key,
        label: key,
        value,
        color: palette[key] || '#64748b',
      }));
  }, [parsedRows, matchesFilter]);

  const reincidenteTotal = reincidenteSlices.reduce((acc, s) => acc + s.value, 0);

  // 5. Tempo_Tel (HH:MM) Buckets
  const tempoTelItems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of TEMPO_TEL_BUCKETS) counts.set(b.key, 0);
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'tempoTel') || !item.tempoTelBucket) continue;
      counts.set(item.tempoTelBucket, (counts.get(item.tempoTelBucket) || 0) + 1);
    }
    return TEMPO_TEL_BUCKETS.map((b) => ({
      key: b.key,
      label: b.label,
      value: counts.get(b.key) || 0,
    }));
  }, [parsedRows, matchesFilter]);

  // 6. 2x2 Alarm Analysis charts
  const alarmeStats = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'alarmeBar')) continue;
      const desc = item.row.alarme.replace(/\s+/g, ' ').trim() || EMPTY_VALUE;
      map.set(desc, (map.get(desc) || 0) + 1);
      total += 1;
    }
    return {
      total,
      bars: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, value]) => ({ key, label: key, value })),
    };
  }, [parsedRows, matchesFilter]);

  const tipoAlarmeStats = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'tipoAlarme')) continue;
      const key = item.row.tipoAlarme || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
      total += 1;
    }
    return {
      total,
      bars: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, value]) => ({ key, label: key, value })),
    };
  }, [parsedRows, matchesFilter]);

  const tipoFalhaStats = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'tipoFalha')) continue;
      const key = item.row.tipoFalha || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
      total += 1;
    }
    return {
      total,
      bars: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, value]) => ({ key, label: key, value })),
    };
  }, [parsedRows, matchesFilter]);

  const tipoAfetacaoStats = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'tipoAfetacao')) continue;
      const key = item.row.tipoAfetacao || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
      total += 1;
    }
    return {
      total,
      bars: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, value]) => ({ key, label: key, value })),
    };
  }, [parsedRows, matchesFilter]);

  const grupoResponsavelStats = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'grupoResponsavel')) continue;
      const key = item.row.grupoResponsavel || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
      total += 1;
    }
    return {
      total,
      bars: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, value]) => ({ key, label: key, value })),
    };
  }, [parsedRows, matchesFilter]);

  const checkRelSiteStats = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'checkRelSite')) continue;
      const key = item.row.checkRelSite || EMPTY_VALUE;
      map.set(key, (map.get(key) || 0) + 1);
      total += 1;
    }
    return {
      total,
      bars: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key, value]) => ({ key, label: key, value })),
    };
  }, [parsedRows, matchesFilter]);

  // 7. Hourly Heatmap
  const heatmapMatrix = useMemo(() => {
    const mat: Record<string, number> = {};
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'diaHorario') || !item.daySlotKey) continue;
      mat[item.daySlotKey] = (mat[item.daySlotKey] || 0) + 1;
    }
    return mat;
  }, [parsedRows, matchesFilter]);

  // 8. Brazil Location Heatmap (keeps all cities visible during multi-select)
  const locationBubbles = useMemo(() => {
    const map = new Map<string, { uf: string; localidade: string; count: number }>();
    for (const item of parsedRows) {
      if (!matchesFilter(item, 'localidade')) continue;
      const uf = item.row.uf || '';
      const localidade = item.row.localidadeNome || '';
      if (!localidade) continue;
      const key = `${uf}|${localidade}`;
      const cur = map.get(key) || { uf, localidade, count: 0 };
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [parsedRows, matchesFilter]);

  // Pagination for table
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredItems, safePage]
  );

  const commitLocalidadeChip = () => {
    const trimmed = localidadeQuery.trim();
    if (!trimmed) return;
    if (!localidadeChips.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setLocalidadeChips((prev) => [...prev, trimmed]);
    }
    setLocalidadeQuery('');
    setPage(1);
  };

  const commitAlarmeChip = () => {
    const trimmed = alarmeQuery.trim();
    if (!trimmed) return;
    if (!alarmeChips.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setAlarmeChips((prev) => [...prev, trimmed]);
    }
    setAlarmeQuery('');
    setPage(1);
  };

  const togglePrazoOnSelected = async (nextPrazo: 'PRAZO' | 'FORA') => {
    if (!selected) return;
    setSaving(true);
    try {
      const updated: IncidenteRecord = { ...selected.row, prazo: nextPrazo };
      await onSaveRow(
        selected.index,
        updated,
        `SLA do incidente ${updated.sequencia} alterado para ${nextPrazo}`
      );
      setSelected({ index: selected.index, row: updated });
    } finally {
      setSaving(false);
    }
  };

  const buildIncidentAnalysisRequest = (
    row: IncidenteRecord,
    notesOverride?: string
  ): FailureAnalysisRequest => ({
    contextType: 'incidente',
    equipmentType: row.planta
      ? `Planta ${row.planta}${row.areaNome ? ` · ${row.areaNome}` : ''}`
      : row.tipoSite
        ? `Site ${row.tipoSite} · Rede Móvel`
        : 'ERB / Rede Móvel',
    failureType: row.tipoFalha || '',
    alarmType: row.tipoAlarme || '',
    alarmDescription: row.alarme || '',
    affectation: row.tipoAfetacao || (row.reincidente === 'Sim' ? 'Ocorrência Reincidente' : ''),
    severity: [
      row.prioridadesLabel || formatPriorityBadge(row.prioridade),
      row.severidade ? `Sev ${row.severidade}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    siteInfo: [row.localidadeNome, row.sigla, row.uf, row.areaNome].filter(Boolean).join(' · '),
    fieldNotes: (notesOverride ?? aiFieldNotes).trim(),
  });

  const runIncidentAnalysis = async (row: IncidenteRecord, notesOverride?: string) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeFieldFailure(buildIncidentAnalysisRequest(row, notesOverride));
      setAiCache((prev) => ({
        ...prev,
        [row.id]: { result: res.analysis, analyzedAt: res.analyzedAt },
      }));
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Falha ao executar diagnóstico por IA.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const openIncidentModal = (index: number, row: IncidenteRecord, autoAnalyze = false) => {
    setSelected({ index, row });
    setAiFieldNotes('');
    setAiError(null);
    if (autoAnalyze && !aiCache[row.id]) {
      void runIncidentAnalysis(row, '');
    }
  };

  const inputBaseClass =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900';

  return (
    <div className="space-y-5">
      {/* Header matching Volumetria de falhas */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
            Centro de Operações · Rede Móvel
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px] dark:text-slate-100">
            Volumetria de falhas
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Acompanhe volume, prioridade, SLA e encerramento no padrão oficial de 22 colunas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium tabular-nums text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            <Calendar className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <span>{dateRangeLabel}</span>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
            <CloudUpload className="h-3.5 w-3.5" />
            Importar Planilha
            <input
              type="file"
              accept=".csv,.xlsx,.xlsm,.xls"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) await onUploadFile(file);
              }}
            />
          </label>

          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'incidentes-volumetria-vco.csv',
                filteredItems.map(({ row }) => ({
                  Evento: row.sequencia,
                  UF: row.uf,
                  DDD: row.ddd,
                  'Município': row.localidadeNome,
                  Site: row.sigla,
                  'Nome do Site': row.areaNome,
                  'Tipo de TA': row.tipoFalha,
                  'Tipo de Alarme': row.tipoAlarme,
                  Prioridade: row.prioridade,
                  'Status SLA': row.prazo,
                  'Data de Criação': row.dataCriacao,
                  'Data de Encerramento': row.dataEncerramento,
                  'Grupo Responsável Baixa': row.grupoResponsavel || '',
                  'Área Operacional': row.areaCodigo,
                  Planta: row.planta || row.tipoSite,
                  'Prazo Data': row.prazoData || '',
                  'Tipo de Pagamento': row.tipoPagamento || '',
                  Reincidente: row.reincidente || '',
                  'Ocorrências Site + TA + Alarme': row.ocorrenciasRecorrentes ?? '',
                  'Dt. Enc.': row.dataBaixa,
                  CM: row.cm || '',
                  'CHECK REL. SITE': row.checkRelSite || '',
                }))
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* Filtros da análise Panel */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Filter className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Filtros da análise
            </h2>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
                {activeFilterCount} {activeFilterCount === 1 ? 'ativo' : 'ativos'}
              </span>
            )}
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Balanced grid aligned to the 22-column Incidentes standard */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Data inicial
            </label>
            <input
              type="date"
              value={dataInicial}
              onChange={(e) => {
                setDataInicial(e.target.value);
                setPage(1);
              }}
              className={inputBaseClass}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Data final
            </label>
            <input
              type="date"
              value={dataFinal}
              onChange={(e) => {
                setDataFinal(e.target.value);
                setPage(1);
              }}
              className={inputBaseClass}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Município / Site
            </label>
            <div className="flex items-center gap-1">
              <div className="relative min-w-0 flex-1">
                <MapPin className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={localidadeQuery}
                  onChange={(e) => {
                    setLocalidadeQuery(e.target.value);
                    setPage(1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitLocalidadeChip();
                    }
                  }}
                  placeholder="Município ou site..."
                  className={`${inputBaseClass} pl-7`}
                />
              </div>
              <button
                type="button"
                title="Adicionar filtro de município/site"
                onClick={commitLocalidadeChip}
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-teal-600 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-400 dark:hover:bg-teal-950/60"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              UF
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.ufs.map((u) => ({ value: u, label: u }))}
              selected={ufFilters}
              onChange={(next) => {
                setUfFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              DDD
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.ddds.map((d) => ({ value: d, label: d }))}
              selected={dddFilters}
              onChange={(next) => {
                setDddFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              CM
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.cms.map((c) => ({ value: c, label: c }))}
              selected={cmFilters}
              onChange={(next) => {
                setCmFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Área Operacional
            </label>
            <MultiSelectFilter
              accent="teal"
              align="right"
              placeholder="Todas"
              options={options.areasCodigo.map((a) => ({ value: a, label: a }))}
              selected={areaCodigoFilters}
              onChange={(next) => {
                setAreaCodigoFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Site
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.siglas.map((s) => ({ value: s, label: s }))}
              selected={siglaFilters}
              onChange={(next) => {
                setSiglaFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Nome do Site
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.areasNome.map((a) => ({ value: a, label: a }))}
              selected={areaNomeFilters}
              onChange={(next) => {
                setAreaNomeFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Planta
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todas"
              options={options.tiposSite.map((t) => ({ value: t, label: t }))}
              selected={tipoSiteFilters}
              onChange={(next) => {
                setTipoSiteFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tipo de TA
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.tiposFalha.map((f) => ({ value: f, label: f }))}
              selected={tipoFalhaFilters}
              onChange={(next) => {
                setTipoFalhaFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tipo de Alarme
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.tiposAlarme.map((t) => ({ value: t, label: t }))}
              selected={tipoAlarmeFilters}
              onChange={(next) => {
                setTipoAlarmeFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Prioridade
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todas"
              options={options.prioridades.map((p) => ({ value: p, label: p }))}
              selected={prioridadeFilters}
              onChange={(next) => {
                setPrioridadeFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Status SLA
            </label>
            <MultiSelectFilter
              accent="teal"
              align="right"
              placeholder="Todos"
              options={[
                { value: 'PRAZO', label: 'Dentro do prazo' },
                { value: 'FORA', label: 'Fora do prazo' },
                { value: 'SEM_CLASS', label: 'Sem classificação' },
              ]}
              selected={prazoFilters}
              onChange={(next) => {
                setPrazoFilters(next as Array<'PRAZO' | 'FORA' | 'SEM_CLASS'>);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Grupo Resp. Baixa
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.gruposResponsavel.map((g) => ({ value: g, label: g }))}
              selected={grupoResponsavelFilters}
              onChange={(next) => {
                setGrupoResponsavelFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tipo de Pagamento
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.tiposPagamento.map((t) => ({ value: t, label: t }))}
              selected={tipoPagamentoFilters}
              onChange={(next) => {
                setTipoPagamentoFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Reincidente
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.reincidentes.map((r) => ({ value: r, label: r }))}
              selected={reincidenteFilters}
              onChange={(next) => {
                setReincidenteFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              CHECK REL. SITE
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={options.checkRelSites.map((c) => ({ value: c, label: c }))}
              selected={checkRelSiteFilters}
              onChange={(next) => {
                setCheckRelSiteFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Dia e horário (Criação)
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todos"
              options={allDiaHorarioOptions.map((opt) => ({
                value: opt.key,
                label: opt.label,
              }))}
              selected={diaHorarioFilters}
              onChange={(next) => {
                setDiaHorarioFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tempo_Tel (HH:MM)
            </label>
            <MultiSelectFilter
              accent="teal"
              placeholder="Todas"
              options={TEMPO_TEL_BUCKETS.map((b) => ({ value: b.key, label: b.label }))}
              selected={tempoTelFilters}
              onChange={(next) => {
                setTempoTelFilters(next);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Evento / Alarme contém
            </label>
            <div className="flex items-center gap-1">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={alarmeQuery}
                  onChange={(e) => {
                    setAlarmeQuery(e.target.value);
                    setPage(1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitAlarmeChip();
                    }
                  }}
                  placeholder="Evento ou alarme..."
                  className={`${inputBaseClass} pl-7`}
                />
              </div>
              <button
                type="button"
                title="Adicionar palavra-chave de alarme"
                onClick={commitAlarmeChip}
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-teal-600 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-400 dark:hover:bg-teal-950/60"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {hasLegacySeveridade && (
            <div>
              <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Severidade
              </label>
              <MultiSelectFilter
                accent="teal"
                placeholder="Todas"
                options={options.severidades.map((s) => ({ value: s, label: s }))}
                selected={severidadeFilters}
                onChange={(next) => {
                  setSeveridadeFilters(next);
                  setPage(1);
                }}
              />
            </div>
          )}

          {hasLegacyAfetacao && (
            <div>
              <label className="mb-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Tipo de afetação
              </label>
              <MultiSelectFilter
                accent="teal"
                align="right"
                placeholder="Todas"
                options={options.tiposAfetacao.map((t) => ({ value: t, label: t }))}
                selected={tipoAfetacaoFilters}
                onChange={(next) => {
                  setTipoAfetacaoFilters(next);
                  setPage(1);
                }}
              />
            </div>
          )}
        </div>

        {(localidadeChips.length > 0 || alarmeChips.length > 0 || alarmeExactFilters.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {localidadeChips.map((chip) => (
              <button
                key={`loc_${chip}`}
                type="button"
                onClick={() => {
                  setLocalidadeChips((prev) => prev.filter((c) => c !== chip));
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-medium text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
              >
                <span>Local: {chip}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            {alarmeChips.map((chip) => (
              <button
                key={`alm_${chip}`}
                type="button"
                onClick={() => {
                  setAlarmeChips((prev) => prev.filter((c) => c !== chip));
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <span>Alarme: {chip}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            {alarmeExactFilters.map((exact) => (
              <button
                key={`exact_${exact}`}
                type="button"
                onClick={() => {
                  setAlarmeExactFilters((prev) => prev.filter((item) => item !== exact));
                  setPage(1);
                }}
                className="inline-flex max-w-xs items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <span className="truncate">Alarme exato: {exact}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 4 KPI Cards Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
                <Activity className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                Volume de falhas
              </span>
            </div>
            {activeFilterCount > 0 && (
              <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
                Filtrado
              </span>
            )}
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {kpis.total.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ocorrências no recorte selecionado
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
              Dentro do prazo
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {kpis.slaPct}%
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Taxa entre classificados · {kpis.dentro.toLocaleString('pt-BR')} dentro ·{' '}
            {kpis.fora.toLocaleString('pt-BR')} fora · {kpis.semClass.toLocaleString('pt-BR')} s/
            class.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <ShieldAlert className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                {hasLegacySeveridade ? 'Severidade · Todos' : 'Prioridade & Reincidência'}
              </span>
            </div>
            {hasLegacySeveridade
              ? severidadeFilters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSeveridadeFilters([]);
                      setPage(1);
                    }}
                    className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-100 dark:bg-amber-950/70 dark:text-amber-300"
                  >
                    {severidadeFilters.length === 1
                      ? `Sev ${severidadeFilters[0]}`
                      : `${severidadeFilters.length} sev.`}{' '}
                    · Limpar
                  </button>
                )
              : prioridadeFilters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrioridadeFilters([]);
                      setPage(1);
                    }}
                    className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-100 dark:bg-amber-950/70 dark:text-amber-300"
                  >
                    {prioridadeFilters.length === 1
                      ? prioridadeFilters[0]
                      : `${prioridadeFilters.length} prio.`}{' '}
                    · Limpar
                  </button>
                )}
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {hasLegacySeveridade
              ? kpis.total.toLocaleString('pt-BR')
              : kpis.reincidentesCount.toLocaleString('pt-BR')}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {hasLegacySeveridade ? (
              kpis.sevBreakdown.length === 0 ? (
                <span>Sem registros no recorte</span>
              ) : (
                kpis.sevBreakdown.map(({ code, count }, idx) => {
                  const isSelected = severidadeFilters.includes(code);
                  const label = code === EMPTY_VALUE ? 'S/C' : `Sev ${code}`;
                  return (
                    <React.Fragment key={code}>
                      {idx > 0 && <span className="text-slate-300 dark:text-slate-600">·</span>}
                      <button
                        type="button"
                        onClick={() => {
                          setSeveridadeFilters((prev) => toggleItem(prev, code));
                          setPage(1);
                        }}
                        className={`hover:underline ${
                          isSelected
                            ? 'font-semibold text-amber-700 underline dark:text-amber-300'
                            : code === '4' || code === '5'
                              ? 'font-medium text-red-600 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}: {count.toLocaleString('pt-BR')}
                      </button>
                    </React.Fragment>
                  );
                })
              )
            ) : (
              <>
                <span>Reincidentes</span>
                {kpis.prioBreakdown.map(({ code, count }) => {
                  const isSelected = prioridadeFilters.includes(code);
                  const label = code === EMPTY_VALUE ? 'S/C' : code;
                  return (
                    <React.Fragment key={code}>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPrioridadeFilters((prev) => toggleItem(prev, code));
                          setPage(1);
                        }}
                        className={`hover:underline ${
                          isSelected
                            ? 'font-semibold text-amber-700 underline dark:text-amber-300'
                            : code.toUpperCase() === 'P1' || code === '1'
                              ? 'font-medium text-red-600 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}: {count.toLocaleString('pt-BR')}
                      </button>
                    </React.Fragment>
                  );
                })}
              </>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Clock className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
              Duração média
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {kpis.avgHora}{' '}
            <span className="text-lg font-medium text-slate-400 dark:text-slate-500">h</span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Encerramento − Criação · {kpis.total.toLocaleString('pt-BR')} registros
          </p>
        </div>
      </div>

      {/* Section 1: Falhas por mês (2/3) + Distribuição de SLA (1/3) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <MonthlyAreaChart
            data={monthlySeries}
            selectedMonths={selectedMonths}
            onSelectMonth={(monthKey) => {
              setSelectedMonths((prev) => toggleItem(prev, monthKey));
              setPage(1);
            }}
            onClear={() => {
              setSelectedMonths([]);
              setPage(1);
            }}
          />
        </div>

        <div className="lg:col-span-1">
          <DonutDistributionChart
            kicker="Cumprimento de prazo"
            title="Status SLA"
            centerValue={slaDistribution.classified}
            centerLabel="classificados"
            slices={[
              {
                key: 'PRAZO',
                label: 'Dentro do prazo',
                value: slaDistribution.dentro,
                color: '#14b8a6',
              },
              {
                key: 'FORA',
                label: 'Fora do prazo',
                value: slaDistribution.fora,
                color: '#4f46e5',
              },
            ]}
            footerRows={[
              {
                key: 'PRAZO',
                label: 'Dentro do prazo',
                value: slaDistribution.dentro,
                color: '#10b981',
              },
              {
                key: 'FORA',
                label: 'Fora do prazo',
                value: slaDistribution.fora,
                color: '#ef4444',
              },
              {
                key: 'SEM_CLASS',
                label: 'Sem classificação',
                value: slaDistribution.semClass,
                color: '#94a3b8',
              },
            ]}
            selectedKeys={prazoFilters}
            onSelectKey={(key) => {
              const k = key as 'PRAZO' | 'FORA' | 'SEM_CLASS';
              setPrazoFilters((prev) => toggleItem(prev, k));
              setPage(1);
            }}
            onClear={() => {
              setPrazoFilters([]);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* Section 2: Concentração geográfica + Planta / Tipo de site + Tempo_Tel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <GeoConcentrationCard
            activeTab={geoTab}
            onTabChange={setGeoTab}
            items={geoRecorteItems}
            selectedKeys={activeGeoSelectedKeys}
            onSelect={handleSelectGeoRecorte}
            onClear={handleClearGeoRecorte}
            breakdownMode={hasLegacySeveridade ? 'severidade' : 'prioridade'}
          />
        </div>

        <div className="lg:col-span-4">
          <DonutDistributionChart
            kicker="Infraestrutura"
            title={hasLegacySeveridade ? 'Tipo de site' : 'Planta'}
            centerValue={tipoSiteTotal}
            centerLabel="ocorrências"
            slices={tipoSiteSlices}
            selectedKeys={tipoSiteFilters}
            onSelectKey={(key) => {
              setTipoSiteFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setTipoSiteFilters([]);
              setPage(1);
            }}
          />
        </div>

        <div className="lg:col-span-3">
          <DurationBucketsChart
            items={tempoTelItems}
            selectedBuckets={tempoTelFilters}
            onSelect={(key) => {
              setTempoTelFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setTempoTelFilters([]);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* Section 2b: Reincidência / Severidade & Prioridade */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {hasLegacySeveridade ? (
          <DonutDistributionChart
            kicker="Classificação completa"
            title="Severidade (todos os itens)"
            centerValue={severidadeTotal}
            centerLabel="ocorrências"
            slices={severidadeSlices}
            selectedKeys={severidadeFilters}
            onSelectKey={(key) => {
              setSeveridadeFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setSeveridadeFilters([]);
              setPage(1);
            }}
          />
        ) : (
          <DonutDistributionChart
            kicker="Recorrência"
            title="Reincidente (Site + TA + Alarme)"
            centerValue={reincidenteTotal}
            centerLabel="ocorrências"
            slices={reincidenteSlices}
            selectedKeys={reincidenteFilters}
            onSelectKey={(key) => {
              setReincidenteFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setReincidenteFilters([]);
              setPage(1);
            }}
          />
        )}

        <DonutDistributionChart
          kicker="Criticidade operacional"
          title="Prioridade (todos os itens)"
          centerValue={prioridadeTotal}
          centerLabel="ocorrências"
          slices={prioridadeSlices}
          selectedKeys={prioridadeFilters}
          onSelectKey={(key) => {
            setPrioridadeFilters((prev) => toggleItem(prev, key));
            setPage(1);
          }}
          onClear={() => {
            setPrioridadeFilters([]);
            setPage(1);
          }}
        />
      </div>

      {/* Section 3: 2x2 Análise Operacional de Alarmes, TAs, Grupos e Check Site */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HorizontalAxisBarChart
          kicker="Análise de alarmes"
          title="Tipo de Alarme"
          items={tipoAlarmeStats.bars}
          totalValue={tipoAlarmeStats.total}
          barColor="#d18a52"
          selectedKeys={tipoAlarmeFilters}
          onSelect={(key) => {
            setTipoAlarmeFilters((prev) => toggleItem(prev, key));
            setPage(1);
          }}
          onClear={() => {
            setTipoAlarmeFilters([]);
            setPage(1);
          }}
        />

        <HorizontalAxisBarChart
          kicker="Classificação da falha"
          title="Tipo de TA"
          items={tipoFalhaStats.bars}
          totalValue={tipoFalhaStats.total}
          barColor="#4778e5"
          selectedKeys={tipoFalhaFilters}
          onSelect={(key) => {
            setTipoFalhaFilters((prev) => toggleItem(prev, key));
            setPage(1);
          }}
          onClear={() => {
            setTipoFalhaFilters([]);
            setPage(1);
          }}
        />

        {hasLegacySeveridade ? (
          <HorizontalAxisBarChart
            kicker="Análise de alarmes"
            title="Alarme"
            hintText="Clique em uma descrição para filtrar"
            items={alarmeStats.bars}
            totalValue={alarmeStats.total}
            barColor="#e06c65"
            selectedKeys={alarmeExactFilters}
            onSelect={(key) => {
              setAlarmeExactFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setAlarmeExactFilters([]);
              setPage(1);
            }}
          />
        ) : (
          <HorizontalAxisBarChart
            kicker="Atendimento e baixa"
            title="Grupo Responsável Baixa"
            items={grupoResponsavelStats.bars}
            totalValue={grupoResponsavelStats.total}
            barColor="#0d9488"
            selectedKeys={grupoResponsavelFilters}
            onSelect={(key) => {
              setGrupoResponsavelFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setGrupoResponsavelFilters([]);
              setPage(1);
            }}
          />
        )}

        {hasLegacyAfetacao ? (
          <HorizontalAxisBarChart
            kicker="Análise de alarmes"
            title="Tipo de afetação"
            items={tipoAfetacaoStats.bars}
            totalValue={tipoAfetacaoStats.total}
            barColor="#8b6ce8"
            selectedKeys={tipoAfetacaoFilters}
            onSelect={(key) => {
              setTipoAfetacaoFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setTipoAfetacaoFilters([]);
              setPage(1);
            }}
          />
        ) : (
          <HorizontalAxisBarChart
            kicker="Validação de site"
            title="CHECK REL. SITE"
            items={checkRelSiteStats.bars}
            totalValue={checkRelSiteStats.total}
            barColor="#8b6ce8"
            selectedKeys={checkRelSiteFilters}
            onSelect={(key) => {
              setCheckRelSiteFilters((prev) => toggleItem(prev, key));
              setPage(1);
            }}
            onClear={() => {
              setCheckRelSiteFilters([]);
              setPage(1);
            }}
          />
        )}
      </div>

      {/* Section 4: Mapa de calor por horário + Mapa de calor por localização */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <HourlyHeatmapCard
            matrix={heatmapMatrix}
            selectedSlotKeys={diaHorarioFilters}
            onSelectSlot={(slotKey) => {
              setDiaHorarioFilters((prev) => toggleItem(prev, slotKey));
              setPage(1);
            }}
            onClear={() => {
              setDiaHorarioFilters([]);
              setPage(1);
            }}
          />
        </div>

        <div className="lg:col-span-7">
          <BrazilGoogleMapCard
            localities={locationBubbles}
            selectedUfs={ufFilters}
            selectedLocalidades={localidadeChips}
            onSelectUf={(uf) => {
              setUfFilters((prev) => toggleItem(prev, uf));
              setPage(1);
            }}
            onSelectLocalidade={(loc) => {
              setLocalidadeQuery('');
              setLocalidadeChips((prev) => toggleItem(prev, loc));
              setPage(1);
            }}
            onClearLocation={() => {
              setUfFilters([]);
              setLocalidadeQuery('');
              setLocalidadeChips([]);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* Section 5: Indicações de Manutenções Preventivas por Tipo de Falha */}
      <PreventiveMaintenanceSection
        items={filteredItems}
        selectedTipoFalhaFilters={tipoFalhaFilters}
        onToggleTipoFalhaFilter={(tipoFalha) => {
          setTipoFalhaFilters((prev) => toggleItem(prev, tipoFalha));
          setPage(1);
        }}
      />

      {/* Detailed Records Table */}
      <div className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Detalhamento dos incidentes
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filteredItems.length.toLocaleString('pt-BR')} ocorrências no recorte atual
            </p>
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              Limpar filtros ({activeFilterCount})
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="px-4 py-3">Evento</th>
                <th className="px-4 py-3">Município / Site</th>
                <th className="px-4 py-3">CM / Área Op. / Check</th>
                <th className="px-4 py-3">Tipo de Alarme &amp; TA</th>
                <th className="px-4 py-3">Planta / Grupo Baixa</th>
                <th className="px-4 py-3">Criação / Encerramento</th>
                <th className="px-4 py-3 text-center">Prio / Reinc.</th>
                <th className="px-4 py-3">Duração / Prazo Data</th>
                <th className="px-4 py-3">Status SLA</th>
                <th className="px-4 py-3 text-right">Detalhe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {pagedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Nenhum incidente encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                pagedRows.map(({ row, index, prazoClass }) => {
                  const isLate = prazoClass === 'FORA';
                  const isUnclassified = prazoClass === 'SEM_CLASS';
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {row.sequencia || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {row.localidadeNome || '—'}{' '}
                          <span className="font-mono text-[11px] text-slate-500">
                            ({row.sigla}/{row.uf}
                            {row.ddd ? ` · ${row.ddd}` : ''})
                          </span>
                        </div>
                        <div className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {row.areaNome || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200">
                          {row.cm || '—'}
                          {row.areaCodigo ? ` · ${row.areaCodigo}` : ''}
                        </div>
                        <div className="mt-0.5 max-w-[180px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {row.checkRelSite ? `Check: ${row.checkRelSite}` : 'Check: —'}
                        </div>
                      </td>
                      <td className="max-w-[250px] px-4 py-2.5">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {row.tipoAlarme || '—'}
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {row.tipoFalha || row.tipoAfetacao || '—'}
                        </div>
                      </td>
                      <td className="max-w-[190px] px-4 py-2.5">
                        <div className="truncate text-slate-700 dark:text-slate-200">
                          {row.planta || row.tipoSite || '—'}
                          {row.tipoPagamento ? ` · ${row.tipoPagamento}` : ''}
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {row.grupoResponsavel || '—'}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        <div>{row.dataCriacao || '—'}</div>
                        <div className="text-slate-400">
                          {row.dataEncerramento || '—'}
                          {row.dataBaixa ? ` (${row.dataBaixa})` : ''}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono text-[11px] tabular-nums">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatPriorityBadge(row.prioridade)}
                          {row.severidade ? ` · S${row.severidade}` : ''}
                        </div>
                        {(row.reincidente || row.ocorrenciasRecorrentes) && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {row.reincidente || ''}
                            {row.ocorrenciasRecorrentes ? ` (${row.ocorrenciasRecorrentes}x)` : ''}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-200">
                        <div>{row.duracao || '—'}</div>
                        {row.prazoData && (
                          <div className="text-[10px] text-slate-400">Prazo: {row.prazoData}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                            isLate
                              ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : isUnclassified
                                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {isLate ? 'FORA' : isUnclassified ? 'S/ CLASS.' : row.prazo || 'PRAZO'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openIncidentModal(index, row, true)}
                            title="Analisar falha e solução com IA"
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                          >
                            <Cpu className="h-3.5 w-3.5" />
                            IA
                          </button>
                          <button
                            type="button"
                            onClick={() => openIncidentModal(index, row, false)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ver
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span className="tabular-nums">
            Mostrando{' '}
            {filteredItems.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredItems.length)} de{' '}
            {filteredItems.length.toLocaleString('pt-BR')} incidentes
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 font-mono tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-slate-200 p-1 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Alarm Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Evento #{selected.row.sequencia} — {selected.row.localidadeNome}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {[
                    selected.row.uf,
                    selected.row.ddd ? `DDD ${selected.row.ddd}` : '',
                    selected.row.sigla ? `Site ${selected.row.sigla}` : '',
                    selected.row.areaNome,
                    selected.row.planta ? `Planta ${selected.row.planta}` : selected.row.tipoSite,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Prioridade</span>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {selected.row.prioridadesLabel || formatPriorityBadge(selected.row.prioridade)}
                  {selected.row.severidade ? ` · Sev ${selected.row.severidade}` : ''}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Duração</span>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {selected.row.duracao || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Data de Criação</span>
                <p className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
                  {selected.row.dataCriacao || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Encerramento (Dt. Enc.)</span>
                <p className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
                  {selected.row.dataEncerramento || '—'}
                  {selected.row.dataBaixa ? ` (${selected.row.dataBaixa})` : ''}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Tipo de Alarme: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.tipoAlarme || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Tipo de TA: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.tipoFalha || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Grupo Resp. Baixa: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.grupoResponsavel || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Área Operacional: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.areaCodigo || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">CM: </span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.cm || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">CHECK REL. SITE: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.checkRelSite || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Prazo Data: </span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.prazoData || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Tipo de Pagamento: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.tipoPagamento || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Reincidente / Ocorr.: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {selected.row.reincidente || '—'}
                    {selected.row.ocorrenciasRecorrentes
                      ? ` (${selected.row.ocorrenciasRecorrentes} ocorrências)`
                      : ''}
                  </span>
                </div>
                {selected.row.tipoAfetacao && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Afetação: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {selected.row.tipoAfetacao}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <span className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
                  Descrição / Log do Alarme
                </span>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {selected.row.alarme || 'Sem detalhes registrados.'}
                </pre>
              </div>
            </div>

            {/* AI Failure Diagnosis & Field Remediation Section */}
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Análise por IA — Diagnóstico e Solução em Campo
                  </h4>
                </div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => runIncidentAnalysis(selected.row)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  {aiLoading
                    ? 'Analisando...'
                    : aiCache[selected.row.id]
                      ? 'Reanalisar com Observações'
                      : 'Analisar Falha com IA'}
                </button>
              </div>

              <input
                type="text"
                value={aiFieldNotes}
                onChange={(e) => setAiFieldNotes(e.target.value)}
                placeholder="Opcional: adicione leituras de campo (ex: tensão AC 0V, retificador desligado, temperatura 42°C)..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />

              {(aiLoading || aiError || aiCache[selected.row.id]) && (
                <FailureAnalysisResultPanel
                  compact
                  request={buildIncidentAnalysisRequest(selected.row)}
                  result={aiCache[selected.row.id]?.result || null}
                  loading={aiLoading}
                  error={aiError}
                  analyzedAt={aiCache[selected.row.id]?.analyzedAt}
                  onRetry={() => runIncidentAnalysis(selected.row)}
                />
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Classificação SLA:</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => togglePrazoOnSelected('PRAZO')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    selected.row.prazo === 'PRAZO'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  PRAZO
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => togglePrazoOnSelected('FORA')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    selected.row.prazo === 'FORA'
                      ? 'bg-red-600 text-white'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  FORA
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-md border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

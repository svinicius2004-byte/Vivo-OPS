import React, { useMemo, useState } from 'react';
import {
  Activity,
  BellRing,
  CloudUpload,
  Cpu,
  Download,
  Edit3,
  Search,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { analyzeFieldFailure } from '../services/aiAnalysis';
import type {
  FailureAnalysisRequest,
  FailureAnalysisResult,
  GmgRecord,
} from '../types/operations';
import { exportRowsToCsv } from '../utils/parsers';
import { HorizontalRankedBars } from './AnalyticsCharts';
import { FailureAnalysisResultPanel } from './FailureAnalysisResultPanel';
import { MultiSelectFilter } from './MultiSelectFilter';

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function classifyFuncStatus(val: string): 'OK' | 'NOK' | 'INATIVO' | 'PENDENTE' {
  const s = (val || '').trim().toUpperCase();
  if (s === 'OK') return 'OK';
  if (s === 'NOK') return 'NOK';
  if (s.includes('DESATIV') || s.includes('FURTAD') || s.includes('RETIRAD')) return 'INATIVO';
  return 'PENDENTE';
}

function classifyAlarmStatus(val: string): 'OK' | 'NOK' | 'PENDENTE' {
  const s = (val || '').trim().toUpperCase();
  if (s === 'OK') return 'OK';
  if (s === 'NOK') return 'NOK';
  return 'PENDENTE';
}

export function GmgTab({
  rows,
  onSaveRow,
  onUploadFile,
}: {
  rows: GmgRecord[];
  onSaveRow: (index: number, updated: GmgRecord, summary: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [funcFilters, setFuncFilters] = useState<string[]>([]);
  const [alarmFilters, setAlarmFilters] = useState<string[]>([]);
  const [ufFilters, setUfFilters] = useState<string[]>([]);
  const [cmFilters, setCmFilters] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ index: number; draft: GmgRecord } | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    result: FailureAnalysisResult;
    analyzedAt: string;
  } | null>(null);

  const ufs = useMemo(
    () => Array.from(new Set(rows.map((r) => r.ufTel || r.uf).filter(Boolean))).sort(),
    [rows]
  );

  const cms = useMemo(
    () => Array.from(new Set(rows.map((r) => r.cmTel || r.cmCadastrado).filter(Boolean))).sort(),
    [rows]
  );

  const filteredWithIndex = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        if (
          funcFilters.length > 0 &&
          !funcFilters.includes(classifyFuncStatus(row.statusAtualFunc))
        ) {
          return false;
        }
        if (
          alarmFilters.length > 0 &&
          !alarmFilters.includes(classifyAlarmStatus(row.statusAtualAlarmistica))
        ) {
          return false;
        }
        const rowUf = row.ufTel || row.uf;
        const rowCm = row.cmTel || row.cmCadastrado || 'Sem CM';
        if (ufFilters.length > 0 && !ufFilters.includes(rowUf)) return false;
        if (cmFilters.length > 0 && !cmFilters.includes(rowCm)) return false;
        if (!q) return true;
        return (
          row.cod.toLowerCase().includes(q) ||
          row.site.toLowerCase().includes(q) ||
          row.sigla.toLowerCase().includes(q) ||
          row.municipio.toLowerCase().includes(q) ||
          row.tecnico.toLowerCase().includes(q) ||
          row.numOs.toLowerCase().includes(q) ||
          row.obsAtualFunc.toLowerCase().includes(q)
        );
      });
  }, [rows, search, funcFilters, alarmFilters, ufFilters, cmFilters]);

  const metrics = useMemo(() => {
    const total = filteredWithIndex.length;
    const funcOk = filteredWithIndex.filter(
      ({ row }) => classifyFuncStatus(row.statusAtualFunc) === 'OK'
    ).length;
    const funcNok = filteredWithIndex.filter(
      ({ row }) => classifyFuncStatus(row.statusAtualFunc) === 'NOK'
    ).length;
    const alarmOk = filteredWithIndex.filter(
      ({ row }) => classifyAlarmStatus(row.statusAtualAlarmistica) === 'OK'
    ).length;
    const alarmNok = filteredWithIndex.filter(
      ({ row }) => classifyAlarmStatus(row.statusAtualAlarmistica) === 'NOK'
    ).length;
    const comOs = filteredWithIndex.filter(({ row }) => Boolean(row.numOs.trim())).length;

    return {
      total,
      funcOk,
      funcNok,
      funcOkPct: total > 0 ? Math.round((funcOk / total) * 100) : 0,
      alarmOk,
      alarmNok,
      alarmOkPct: total > 0 ? Math.round((alarmOk / total) * 100) : 0,
      comOs,
    };
  }, [filteredWithIndex]);

  const statusFuncChart = useMemo(() => {
    const map = new Map<string, number>();
    filteredWithIndex.forEach(({ row }) => {
      const label = row.statusAtualFunc || 'Sem status';
      map.set(label, (map.get(label) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => {
        const cls = classifyFuncStatus(label);
        return {
          label,
          value,
          colorClass:
            cls === 'OK'
              ? 'bg-emerald-600'
              : cls === 'NOK'
                ? 'bg-red-600'
                : 'bg-amber-500',
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [filteredWithIndex]);

  const cmBreakdownChart = useMemo(() => {
    const map = new Map<string, number>();
    filteredWithIndex.forEach(({ row }) => {
      const label = row.cmTel || row.cmCadastrado || 'Sem CM';
      map.set(label, (map.get(label) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [filteredWithIndex]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await onSaveRow(
        editing.index,
        editing.draft,
        `GMG ${editing.draft.cod} (${editing.draft.site}) atualizado`
      );
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const buildGmgAnalysisRequest = (g: GmgRecord): FailureAnalysisRequest => ({
    contextType: 'gmg',
    equipmentType: `GMG ${g.tipo || 'Gerador'} ${g.kva ? `${g.kva} kVA` : ''} ${g.fabricante ? `(${g.fabricante})` : ''}`.trim(),
    failureType: [
      g.falha,
      `Funcionamento: ${g.statusAtualFunc || 'Pendente'}`,
      `Alarmística: ${g.statusAtualAlarmistica || 'Pendente'}`,
    ]
      .filter(Boolean)
      .join(' · '),
    alarmType: g.statusAlarmistica || g.statusAtualAlarmistica || 'Supervisão GMG / USCA',
    alarmDescription: [
      g.obsAtualFunc ? `Obs. Funcionamento: ${g.obsAtualFunc}` : '',
      g.obsAtualAlarmistica ? `Obs. Alarmística: ${g.obsAtualAlarmistica}` : '',
      g.observacaoGeral ? `Obs. Geral: ${g.observacaoGeral}` : '',
      g.horimetro ? `Horímetro: ${g.horimetro}` : '',
      g.mesAnoBateria ? `Bateria: ${g.mesAnoBateria}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    affectation: g.statusGeral || 'Backup de energia do site',
    severity: g.numOs ? `OS ${g.numOs}` : '',
    siteInfo: [g.cod, g.site, g.municipio, g.ufTel || g.uf].filter(Boolean).join(' · '),
    fieldNotes: g.acaoAtualFunc || '',
  });

  const runGmgAnalysis = async (g: GmgRecord) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeFieldFailure(buildGmgAnalysisRequest(g));
      setAiResult({ result: res.analysis, analyzedAt: res.analyzedAt });
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Falha ao consultar análise técnica por IA.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Parque de GMGs</span>
            <Zap className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.total.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Estacionários e móveis monitorados
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Funcionamento OK</span>
            <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.funcOkPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.funcOk} OK • {metrics.funcNok} NOK
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Alarmística OK</span>
            <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.alarmOkPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.alarmOk} OK • {metrics.alarmNok} NOK
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Ordens de Serviço (OS)</span>
            <Wrench className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.comOs.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            GMGs com OS corretiva vinculada
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HorizontalRankedBars
          title="Status Atual de Funcionamento"
          subtitle="Situação reportada pela supervisão / coordenação"
          items={statusFuncChart}
          totalValue={filteredWithIndex.length}
        />
        <HorizontalRankedBars
          title="GMGs por Centro de Manutenção (CM)"
          subtitle="Clique em um ou mais CMs para filtrar os geradores"
          items={cmBreakdownChart}
          totalValue={filteredWithIndex.length}
          selectedLabels={cmFilters}
          onSelect={(label) => setCmFilters((prev) => toggleItem(prev, label))}
          onClear={() => setCmFilters([])}
        />
      </div>

      {/* Table Section */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar COD, Site, Sigla, Técnico, Nº OS..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Func."
              placeholder="Todos"
              options={[
                { value: 'OK', label: 'OK' },
                { value: 'NOK', label: 'NOK' },
                { value: 'INATIVO', label: 'Desativado / Furtado' },
                { value: 'PENDENTE', label: 'Sem Status' },
              ]}
              selected={funcFilters}
              onChange={setFuncFilters}
              className="min-w-[145px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Alarmística"
              placeholder="Todos"
              options={[
                { value: 'OK', label: 'OK' },
                { value: 'NOK', label: 'NOK' },
                { value: 'PENDENTE', label: 'Sem Status' },
              ]}
              selected={alarmFilters}
              onChange={setAlarmFilters}
              className="min-w-[155px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="UF"
              placeholder="Todos"
              options={ufs.map((u) => ({ value: u, label: u }))}
              selected={ufFilters}
              onChange={setUfFilters}
              className="min-w-[125px]"
            />

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="CM"
              placeholder="Todos"
              options={cms.map((c) => ({ value: c, label: c }))}
              selected={cmFilters}
              onChange={setCmFilters}
              className="min-w-[150px]"
            />

            {(funcFilters.length > 0 ||
              alarmFilters.length > 0 ||
              ufFilters.length > 0 ||
              cmFilters.length > 0 ||
              search) && (
              <button
                type="button"
                onClick={() => {
                  setFuncFilters([]);
                  setAlarmFilters([]);
                  setUfFilters([]);
                  setCmFilters([]);
                  setSearch('');
                }}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Limpar filtros
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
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
                  'gmgs-vco-export.csv',
                  filteredWithIndex.map(({ row }) => ({ ...row }))
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="px-4 py-3">COD / Tipo</th>
                <th className="px-4 py-3">Site &amp; Município</th>
                <th className="px-4 py-3">UF / CM</th>
                <th className="px-4 py-3">Técnico Responsável</th>
                <th className="px-4 py-3">Func. GMG</th>
                <th className="px-4 py-3">Alarmística</th>
                <th className="px-4 py-3">Nº OS / Prev.</th>
                <th className="px-4 py-3">Observação / Ação</th>
                <th className="px-4 py-3 text-right">Inspecionar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredWithIndex.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Nenhum GMG encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                filteredWithIndex.map(({ row, index }) => {
                  const funcKind = classifyFuncStatus(row.statusAtualFunc);
                  const alarmKind = classifyAlarmStatus(row.statusAtualAlarmistica);
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {row.cod || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">{row.tipo || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {row.site || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.municipio} {row.kva ? `• ${row.kva} kVA` : ''}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {row.ufTel || row.uf || '—'} / {row.cmTel || row.cmCadastrado || '—'}
                      </td>
                      <td className="max-w-[180px] truncate px-4 py-2.5 text-slate-700 dark:text-slate-300">
                        {row.tecnico || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                            funcKind === 'OK'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : funcKind === 'NOK'
                                ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {row.statusAtualFunc || 'Pendente'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                            alarmKind === 'OK'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : alarmKind === 'NOK'
                                ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {row.statusAtualAlarmistica || 'Pendente'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        <div>{row.numOs || '—'}</div>
                        {row.dataPrevCorretivaFunc && (
                          <div className="text-slate-400">{row.dataPrevCorretivaFunc}</div>
                        )}
                      </td>
                      <td className="max-w-[260px] px-4 py-2.5">
                        <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {row.acaoAtualFunc || row.obsAtualFunc || row.observacaoGeral || '—'}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing({ index, draft: { ...row } });
                            setAiResult(null);
                            setAiError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* GMG Inspector & Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  GMG {editing.draft.cod} — {editing.draft.site}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {editing.draft.municipio} ({editing.draft.uf}) • {editing.draft.endereco}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950">
              <div>
                <span className="text-slate-500">KVA / Tanque</span>
                <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {editing.draft.kva || '—'} / {editing.draft.capacidadeTanque || '—'} L
                </p>
              </div>
              <div>
                <span className="text-slate-500">Horímetro</span>
                <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {editing.draft.horimetro || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Bateria</span>
                <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {editing.draft.mesAnoBateria || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Fabricante</span>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {editing.draft.fabricante || '—'}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Status Atual Funcionamento GMG
                </span>
                <select
                  value={editing.draft.statusAtualFunc}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, statusAtualFunc: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Pendente</option>
                  <option value="OK">OK</option>
                  <option value="NOK">NOK</option>
                  <option value="Desativado">Desativado</option>
                  <option value="Rota desativada">Rota desativada</option>
                  <option value="Furtado">Furtado</option>
                </select>
              </label>

              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Status Atual Alarmística
                </span>
                <select
                  value={editing.draft.statusAtualAlarmistica}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, statusAtualAlarmistica: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Pendente</option>
                  <option value="OK">OK</option>
                  <option value="NOK">NOK</option>
                </select>
              </label>

              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Número da OS
                </span>
                <input
                  type="text"
                  value={editing.draft.numOs}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, numOs: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Data Prevista Corretiva
                </span>
                <input
                  type="text"
                  value={editing.draft.dataPrevCorretivaFunc}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, dataPrevCorretivaFunc: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Observação Funcionamento
                </span>
                <textarea
                  rows={3}
                  value={editing.draft.obsAtualFunc}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, obsAtualFunc: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Ação / Tratativa
                </span>
                <textarea
                  rows={3}
                  value={editing.draft.acaoAtualFunc}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, acaoAtualFunc: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Observação Alarmística
                </span>
                <textarea
                  rows={2}
                  value={editing.draft.obsAtualAlarmistica}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, obsAtualAlarmistica: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            {/* AI Failure Diagnosis for GMG */}
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Diagnóstico e Solução de Campo por IA
                  </span>
                </div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => runGmgAnalysis(editing.draft)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  {aiLoading ? 'Analisando GMG...' : 'Analisar Falha / Sugerir Tratativa'}
                </button>
              </div>

              {(aiLoading || aiError || aiResult) && (
                <FailureAnalysisResultPanel
                  compact
                  request={buildGmgAnalysisRequest(editing.draft)}
                  result={aiResult?.result || null}
                  loading={aiLoading}
                  error={aiError}
                  analyzedAt={aiResult?.analyzedAt}
                  onRetry={() => runGmgAnalysis(editing.draft)}
                  applyLabel="Aplicar na Tratativa"
                  onApplyText={(summary) =>
                    setEditing((prev) =>
                      prev
                        ? {
                            ...prev,
                            draft: { ...prev.draft, acaoAtualFunc: summary },
                          }
                        : prev
                    )
                  }
                />
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-md border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar na Nuvem'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

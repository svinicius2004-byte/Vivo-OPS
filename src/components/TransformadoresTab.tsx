import React, { useMemo, useState } from 'react';
import {
  Ban,
  Box,
  CheckCircle2,
  CloudUpload,
  Cpu,
  Download,
  Edit3,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { analyzeFieldFailure } from '../services/aiAnalysis';
import type {
  FailureAnalysisRequest,
  FailureAnalysisResult,
  TransformadorRecord,
} from '../types/operations';
import { exportRowsToCsv } from '../utils/parsers';
import { HorizontalRankedBars } from './AnalyticsCharts';
import { FailureAnalysisResultPanel } from './FailureAnalysisResultPanel';
import { MultiSelectFilter } from './MultiSelectFilter';

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

const STATUS_OPTIONS = [
  'DISPONÍVEL',
  'ENVIADO A REPARO',
  'ENVIAR A REPARO',
  'NÃO DISPONÍVEL',
  'SEM COND. REPARO',
];

function classifyTrafoStatus(status: string): 'DISPONIVEL' | 'REPARO' | 'INDISPONIVEL' {
  const s = (status || '').trim().toUpperCase();
  if (s === 'DISPONÍVEL' || s === 'DISPONIVEL') return 'DISPONIVEL';
  if (s.includes('REPARO') && !s.includes('SEM COND')) return 'REPARO';
  return 'INDISPONIVEL';
}

export function TransformadoresTab({
  rows,
  onSaveRow,
  onAddRow,
  onUploadFile,
}: {
  rows: TransformadorRecord[];
  onSaveRow: (index: number, updated: TransformadorRecord, summary: string) => Promise<void>;
  onAddRow: (created: TransformadorRecord, summary: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [ufFilters, setUfFilters] = useState<string[]>([]);
  const [potenciaFilters, setPotenciaFilters] = useState<string[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<TransformadorRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    result: FailureAnalysisResult;
    analyzedAt: string;
  } | null>(null);

  const ufs = useMemo(
    () => Array.from(new Set(rows.map((r) => r.uf).filter(Boolean))).sort(),
    [rows]
  );

  const statuses = useMemo(
    () => Array.from(new Set(rows.map((r) => r.status).filter(Boolean))).sort(),
    [rows]
  );

  const potencias = useMemo(
    () => Array.from(new Set(rows.map((r) => r.potenciaKva).filter(Boolean))).sort(),
    [rows]
  );

  const filteredWithIndex = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        if (
          statusFilters.length > 0 &&
          !statusFilters.includes(row.status || 'Sem Status')
        ) {
          return false;
        }
        if (ufFilters.length > 0 && !ufFilters.includes(row.uf)) return false;
        if (potenciaFilters.length > 0 && !potenciaFilters.includes(row.potenciaKva)) return false;
        if (!q) return true;
        return (
          row.localidade.toLowerCase().includes(q) ||
          row.siteArmazenamento.toLowerCase().includes(q) ||
          row.descricaoTrafo.toLowerCase().includes(q) ||
          row.observacao.toLowerCase().includes(q) ||
          row.uf.toLowerCase().includes(q)
        );
      });
  }, [rows, search, statusFilters, ufFilters, potenciaFilters]);

  const metrics = useMemo(() => {
    const total = filteredWithIndex.length;
    const disponiveis = filteredWithIndex.filter(
      ({ row }) => classifyTrafoStatus(row.status) === 'DISPONIVEL'
    ).length;
    const emReparo = filteredWithIndex.filter(
      ({ row }) => classifyTrafoStatus(row.status) === 'REPARO'
    ).length;
    const indisponiveis = total - disponiveis - emReparo;
    return {
      total,
      disponiveis,
      disponiveisPct: total > 0 ? Math.round((disponiveis / total) * 100) : 0,
      emReparo,
      indisponiveis,
    };
  }, [filteredWithIndex]);

  const statusChart = useMemo(() => {
    const map = new Map<string, number>();
    filteredWithIndex.forEach(({ row }) => {
      const k = row.status || 'Sem Status';
      map.set(k, (map.get(k) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => {
        const cls = classifyTrafoStatus(label);
        return {
          label,
          value,
          colorClass:
            cls === 'DISPONIVEL'
              ? 'bg-emerald-600'
              : cls === 'REPARO'
                ? 'bg-amber-500'
                : 'bg-red-600',
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [filteredWithIndex]);

  const localidadeChart = useMemo(() => {
    const map = new Map<string, number>();
    filteredWithIndex.forEach(({ row }) => {
      const k = `${row.localidade || 'Sem localidade'} (${row.uf || '—'})`;
      map.set(k, (map.get(k) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [filteredWithIndex]);

  const openEdit = (index: number, row: TransformadorRecord) => {
    setIsNew(false);
    setEditingIndex(index);
    setDraft({ ...row });
    setAiResult(null);
    setAiError(null);
  };

  const openNew = () => {
    setIsNew(true);
    setEditingIndex(null);
    setAiResult(null);
    setAiError(null);
    setDraft({
      id: `trafo_new_${Date.now()}`,
      uf: 'MT',
      localidade: '',
      siteArmazenamento: '',
      descricaoTrafo: '',
      potenciaKva: '30 kVA',
      tensaoPrimaria: '13.8KV',
      status: 'DISPONÍVEL',
      observacao: '',
      marcado: false,
    });
  };

  const buildTrafoAnalysisRequest = (t: TransformadorRecord): FailureAnalysisRequest => ({
    contextType: 'transformador',
    equipmentType: `Transformador ${t.potenciaKva || ''} ${t.tensaoPrimaria ? `(${t.tensaoPrimaria})` : ''}`.trim(),
    failureType: t.status || 'Avaliação de Transformador',
    alarmType: 'Infraestrutura Elétrica / Transformador MT-BT',
    alarmDescription: [t.descricaoTrafo, t.observacao].filter(Boolean).join('\n'),
    affectation: 'Alimentação AC do Site',
    severity: t.status || '',
    siteInfo: [t.siteArmazenamento, t.localidade, t.uf].filter(Boolean).join(' · '),
  });

  const runTrafoAnalysis = async (t: TransformadorRecord) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeFieldFailure(buildTrafoAnalysisRequest(t));
      setAiResult({ result: res.analysis, analyzedAt: res.analyzedAt });
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Falha ao consultar análise técnica por IA.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      const kvaMatch = draft.descricaoTrafo.match(/(\d+(?:[.,]\d+)?)\s*KVA/i);
      const tensaoMatch = draft.descricaoTrafo.match(/(\d+(?:[.,]\d+)?\s*KV(?:\/[^\s,]+)?)/i);
      const enriched: TransformadorRecord = {
        ...draft,
        potenciaKva: kvaMatch ? `${kvaMatch[1]} kVA` : draft.potenciaKva || 'Não espec.',
        tensaoPrimaria: tensaoMatch
          ? tensaoMatch[1].toUpperCase()
          : draft.tensaoPrimaria || 'Não espec.',
      };

      if (isNew) {
        await onAddRow(enriched, `Novo transformador adicionado em ${enriched.localidade}`);
      } else if (editingIndex !== null) {
        await onSaveRow(
          editingIndex,
          enriched,
          `Transformador atualizado em ${enriched.localidade} (${enriched.status})`
        );
      }
      setDraft(null);
      setEditingIndex(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Transformadores Spare</span>
            <Box className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.total.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ativos inventariados na operação
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Disponíveis para Uso</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.disponiveis.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.disponiveisPct}% de disponibilidade imediata
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Em / Enviar para Reparo</span>
            <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.emReparo.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Unidades em manutenção externa
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Indisponíveis / Condenados</span>
            <Ban className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.indisponiveis.toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sem condição ou indisponíveis
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HorizontalRankedBars
          title="Distribuição por Status"
          subtitle="Clique para filtrar por uma ou mais situações"
          items={statusChart}
          totalValue={filteredWithIndex.length}
          selectedLabels={statusFilters}
          onSelect={(label) => setStatusFilters((prev) => toggleItem(prev, label))}
          onClear={() => setStatusFilters([])}
        />
        <HorizontalRankedBars
          title="Estoque por Localidade"
          subtitle="Principais polos de armazenamento"
          items={localidadeChart}
          totalValue={filteredWithIndex.length}
        />
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar localidade, site, descrição, obs..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>

            <MultiSelectFilter
              variant="toolbar"
              accent="blue"
              prefix="Status"
              placeholder="Todos"
              options={statuses.map((s) => ({ value: s, label: s }))}
              selected={statusFilters}
              onChange={setStatusFilters}
              className="min-w-[160px]"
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
              prefix="Potência"
              placeholder="Todas"
              options={potencias.map((p) => ({ value: p, label: p }))}
              selected={potenciaFilters}
              onChange={setPotenciaFilters}
              className="min-w-[145px]"
            />

            {(statusFilters.length > 0 ||
              ufFilters.length > 0 ||
              potenciaFilters.length > 0 ||
              search) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilters([]);
                  setUfFilters([]);
                  setPotenciaFilters([]);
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
                  'transformadores-spare-vco.csv',
                  filteredWithIndex.map(({ row }) => ({ ...row }))
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>

            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Trafo
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="px-4 py-3">UF</th>
                <th className="px-4 py-3">Localidade</th>
                <th className="px-4 py-3">Site Armazenamento</th>
                <th className="px-4 py-3">Descrição do Transformador</th>
                <th className="px-4 py-3">Potência</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Observação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredWithIndex.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Nenhum transformador encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                filteredWithIndex.map(({ row, index }) => {
                  const kind = classifyTrafoStatus(row.status);
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {row.uf || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {row.localidade || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {row.siteArmazenamento || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                        {row.descricaoTrafo || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        {row.potenciaKva}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                            kind === 'DISPONIVEL'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : kind === 'REPARO'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          }`}
                        >
                          {row.status || 'Sem Status'}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {row.observacao || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(index, row)}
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

      {/* Add / Edit Modal */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {isNew ? 'Adicionar Transformador Spare' : 'Editar Transformador'}
              </h3>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  UF
                </span>
                <input
                  required
                  type="text"
                  value={draft.uf}
                  onChange={(e) => setDraft({ ...draft, uf: e.target.value })}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Localidade
                </span>
                <input
                  required
                  type="text"
                  value={draft.localidade}
                  onChange={(e) => setDraft({ ...draft, localidade: e.target.value })}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Site Armazenamento
                </span>
                <input
                  type="text"
                  value={draft.siteArmazenamento}
                  onChange={(e) => setDraft({ ...draft, siteArmazenamento: e.target.value })}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Status
                </span>
                <select
                  value={draft.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Descrição do Transformador
                </span>
                <input
                  required
                  type="text"
                  value={draft.descricaoTrafo}
                  onChange={(e) => setDraft({ ...draft, descricaoTrafo: e.target.value })}
                  placeholder="Ex: TRANSFORMADOR DE ENERGIA 30KVA - 13.8KV/380V-220V"
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Observação
                </span>
                <textarea
                  rows={2}
                  value={draft.observacao}
                  onChange={(e) => setDraft({ ...draft, observacao: e.target.value })}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            {!isNew && (
              <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Análise Técnica / Reparo por IA
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => runTrafoAnalysis(draft)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    {aiLoading ? 'Analisando...' : 'Analisar Condição / Reparo'}
                  </button>
                </div>

                {(aiLoading || aiError || aiResult) && (
                  <FailureAnalysisResultPanel
                    compact
                    request={buildTrafoAnalysisRequest(draft)}
                    result={aiResult?.result || null}
                    loading={aiLoading}
                    error={aiError}
                    analyzedAt={aiResult?.analyzedAt}
                    onRetry={() => runTrafoAnalysis(draft)}
                    applyLabel="Aplicar na Observação"
                    onApplyText={(summary) =>
                      setDraft((prev) => (prev ? { ...prev, observacao: summary } : prev))
                    }
                  />
                )}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDraft(null)}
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

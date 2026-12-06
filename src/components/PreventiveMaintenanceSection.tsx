import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Cpu,
  Filter,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  buildPreventiveGroupsFromIncidents,
  type FailurePreventiveGroup,
  type PreventivePlaybook,
} from '../data/preventiveMaintenance';
import { analyzeFieldFailure } from '../services/aiAnalysis';
import type {
  FailureAnalysisRequest,
  FailureAnalysisResult,
  IncidenteRecord,
} from '../types/operations';
import { FailureAnalysisResultPanel } from './FailureAnalysisResultPanel';

function formatPreventiveChecklistText(
  group: FailurePreventiveGroup,
  playbook: PreventivePlaybook
): string {
  const lines = [
    `PLANO DE MANUTENÇÃO PREVENTIVA — ${group.tipoFalha.toUpperCase()}`,
    `Foco: ${playbook.titulo}`,
    `Cadência recomendada: ${playbook.periodicidade}`,
    `Ocorrências no recorte: ${group.count.toLocaleString('pt-BR')} (${group.sharePct
      .toFixed(1)
      .replace('.', ',')}%) · Fora SLA: ${group.foraSla.toLocaleString('pt-BR')}`,
    '',
    `Objetivo: ${playbook.objetivo}`,
    `Impacto esperado: ${playbook.impacto}`,
    '',
    'Checklist Preventivo em Campo:',
    ...playbook.checklist.map(
      (item, idx) => `${idx + 1}. ${item.tarefa} — Parâmetro: ${item.parametro}`
    ),
    '',
    'Sinais de Alerta Precoce:',
    ...playbook.sinaisAlerta.map((s) => `- ${s}`),
    '',
    `Insumos e Ferramentas: ${playbook.insumosFerramentas.join(', ')}`,
  ];
  return lines.join('\n');
}

export function PreventiveMaintenanceSection({
  items,
  selectedTipoFalhaFilters,
  onToggleTipoFalhaFilter,
}: {
  items: Array<{ row: IncidenteRecord; prazoClass: 'PRAZO' | 'FORA' | 'SEM_CLASS' }>;
  selectedTipoFalhaFilters: string[];
  onToggleTipoFalhaFilter: (tipoFalha: string) => void;
}) {
  const groups = useMemo(() => buildPreventiveGroupsFromIncidents(items), [items]);

  const [selectedTipoFalha, setSelectedTipoFalha] = useState<string>('');
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCache, setAiCache] = useState<
    Record<string, { request: FailureAnalysisRequest; result: FailureAnalysisResult; analyzedAt: string }>
  >({});

  // Keep active failure type synchronized with filtered dataset or active table filter
  const activeGroup = useMemo(() => {
    if (groups.length === 0) return null;
    if (selectedTipoFalha) {
      const found = groups.find((g) => g.tipoFalha === selectedTipoFalha);
      if (found) return found;
    }
    if (selectedTipoFalhaFilters.length === 1) {
      const filteredMatch = groups.find((g) => g.tipoFalha === selectedTipoFalhaFilters[0]);
      if (filteredMatch) return filteredMatch;
    }
    return groups[0];
  }, [groups, selectedTipoFalha, selectedTipoFalhaFilters]);

  useEffect(() => {
    if (!activeGroup) return;
    const valid = activeGroup.subProfiles.some((s) => s.playbook.id === selectedPlaybookId);
    if (!valid && activeGroup.subProfiles[0]) {
      setSelectedPlaybookId(activeGroup.subProfiles[0].playbook.id);
    }
  }, [activeGroup, selectedPlaybookId]);

  const activeSubProfile = useMemo(() => {
    if (!activeGroup || activeGroup.subProfiles.length === 0) return null;
    return (
      activeGroup.subProfiles.find((s) => s.playbook.id === selectedPlaybookId) ||
      activeGroup.subProfiles[0]
    );
  }, [activeGroup, selectedPlaybookId]);

  const cacheKey =
    activeGroup && activeSubProfile
      ? `${activeGroup.tipoFalha}::${activeSubProfile.playbook.id}`
      : '';

  const activeAiEntry = cacheKey ? aiCache[cacheKey] : undefined;

  const handleCopyChecklist = async () => {
    if (!activeGroup || !activeSubProfile) return;
    try {
      await navigator.clipboard.writeText(
        formatPreventiveChecklistText(activeGroup, activeSubProfile.playbook)
      );
      setCopiedKey(cacheKey);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard restriction inside embedded iframes
    }
  };

  const handleRunAiPreventivePlan = async () => {
    if (!activeGroup || !activeSubProfile) return;
    const currentKey = `${activeGroup.tipoFalha}::${activeSubProfile.playbook.id}`;
    const pb = activeSubProfile.playbook;

    const req: FailureAnalysisRequest = {
      contextType: 'incidente',
      equipmentType: `Rede Móvel · Foco Preventivo: ${pb.titulo}`,
      failureType: activeGroup.tipoFalha,
      alarmType: activeSubProfile.sampleAlarms.join(' | ') || activeGroup.topAlarms.map((a) => a.name).join(' | '),
      alarmDescription:
        `Recorte operacional com ${activeGroup.count} ocorrências (${activeGroup.sharePct.toFixed(1)}% do filtro), ` +
        `${activeGroup.foraSla} fora do prazo de SLA e duração média de ${activeGroup.avgHours.toFixed(1)}h. ` +
        `Alarmes predominantes: ${activeGroup.topAlarms.map((a) => `${a.name} (${a.count})`).join(', ')}.`,
      siteInfo:
        activeGroup.topUfs.length > 0
          ? `UFs com maior incidência: ${activeGroup.topUfs.map((u) => `${u.uf} (${u.count})`).join(', ')}`
          : undefined,
      fieldNotes:
        'Solicitação focada em plano de MANUTENÇÃO PREVENTIVA em campo para reduzir reincidência deste tipo de falha e evitar estouro de SLA.',
    };

    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeFieldFailure(req);
      setAiCache((prev) => ({
        ...prev,
        [currentKey]: {
          request: req,
          result: res.analysis,
          analyzedAt: res.analyzedAt,
        },
      }));
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Falha ao gerar plano preventivo por IA.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-teal-700 dark:text-teal-400">
            Engenharia Preventiva · Baseada no recorte
          </p>
          <h2 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Indicações de Manutenções Preventivas por Tipo de Falha
          </h2>
          <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {groups.length > 0
              ? `${groups.length.toLocaleString('pt-BR')} ${
                  groups.length === 1 ? 'tipo de falha identificado' : 'tipos de falha identificados'
                } no recorte atual · Selecione um item para consultar cadência e checklist de campo`
              : 'Aplique filtros ou carregue incidentes para visualizar recomendações preventivas'}
          </p>
        </div>

        {activeGroup && activeSubProfile && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyChecklist}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedKey === cacheKey ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Roteiro copiado
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  Copiar Roteiro
                </>
              )}
            </button>

            <button
              type="button"
              disabled={aiLoading}
              onClick={handleRunAiPreventivePlan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Cpu className="h-3.5 w-3.5" />
              {aiLoading
                ? 'Gerando plano...'
                : activeAiEntry
                  ? 'Atualizar Plano IA'
                  : 'Gerar Plano Preventivo (IA)'}
            </button>
          </div>
        )}
      </div>

      {!activeGroup || !activeSubProfile ? (
        <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Nenhuma ocorrência no recorte selecionado para correlacionar planos de manutenção preventiva.
        </div>
      ) : (
        <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-slate-800">
          {/* Left Column: Failure Types Ranking */}
          <div className="lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
              <span>Tipo de falha</span>
              <span>Volume / SLA fora</span>
            </div>

            <div className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
              {groups.map((group) => {
                const isSelected = group.tipoFalha === activeGroup.tipoFalha;
                const isFilteredInDashboard = selectedTipoFalhaFilters.includes(group.tipoFalha);
                const topAlarmLabel = group.topAlarms[0]?.name || 'Sem alarme detalhado';

                return (
                  <button
                    key={group.tipoFalha}
                    type="button"
                    onClick={() => {
                      setSelectedTipoFalha(group.tipoFalha);
                      setAiError(null);
                      if (group.subProfiles[0]) {
                        setSelectedPlaybookId(group.subProfiles[0].playbook.id);
                      }
                    }}
                    className={`block w-full px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-teal-50/70 dark:bg-teal-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span
                        className={`truncate text-xs font-semibold ${
                          isSelected
                            ? 'text-teal-800 dark:text-teal-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {group.tipoFalha}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {group.count.toLocaleString('pt-BR')}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          ({group.sharePct.toFixed(1).replace('.', ',')}%)
                        </span>
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      <span>
                        Fora SLA:{' '}
                        <strong
                          className={
                            group.foraSla > 0
                              ? 'font-semibold text-red-600 dark:text-red-400'
                              : 'font-medium text-slate-600 dark:text-slate-300'
                          }
                        >
                          {group.foraSla.toLocaleString('pt-BR')}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Média {group.avgHours.toFixed(1).replace('.', ',')}h</span>
                      {isFilteredInDashboard && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            Filtrado
                          </span>
                        </>
                      )}
                    </div>

                    <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Principal: {topAlarmLabel} · Foco: {group.subProfiles[0]?.playbook.curto}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Selected Failure Type Preventive Plan */}
          <div className="lg:col-span-7">
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {/* Summary & Dashboard Filter Action */}
              <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {activeGroup.tipoFalha}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeGroup.count.toLocaleString('pt-BR')} ocorrências</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Fora SLA: {activeGroup.foraSla.toLocaleString('pt-BR')} (
                      {activeGroup.slaForaPct.toFixed(1).replace('.', ',')}%)
                    </span>
                    {activeGroup.topUfs.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          UFs: {activeGroup.topUfs.map((u) => `${u.uf} (${u.count})`).join(', ')}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeSubProfile.playbook.titulo}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleTipoFalhaFilter(activeGroup.tipoFalha)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedTipoFalhaFilters.includes(activeGroup.tipoFalha)
                      ? 'border-teal-600 bg-teal-600 text-white hover:bg-teal-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  {selectedTipoFalhaFilters.includes(activeGroup.tipoFalha)
                    ? 'Remover filtro da guia'
                    : 'Filtrar na guia'}
                </button>
              </div>

              {/* Sub-profiles selector when a failure type spans multiple equipment domains */}
              {activeGroup.subProfiles.length > 1 && (
                <div className="px-5 py-3">
                  <p className="mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Especialidades detectadas nos alarmes deste tipo de falha:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeGroup.subProfiles.map((sub) => {
                      const active = sub.playbook.id === activeSubProfile.playbook.id;
                      return (
                        <button
                          key={sub.playbook.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlaybookId(sub.playbook.id);
                            setAiError(null);
                          }}
                          className={`rounded-md px-2.5 py-1.5 text-xs font-medium tabular-nums transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-slate-900 text-white dark:bg-teal-600 dark:text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                          }`}
                        >
                          {sub.playbook.curto} · {sub.count.toLocaleString('pt-BR')} (
                          {sub.shareWithinFailurePct.toFixed(0)}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cadence, Impact, Objective */}
              <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-slate-800">
                <div className="px-5 py-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Periodicidade Recomendada
                  </span>
                  <p className="mt-1 text-xs font-medium text-slate-900 dark:text-slate-100">
                    {activeSubProfile.playbook.periodicidade}
                  </p>
                </div>
                <div className="px-5 py-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Impacto na Operação
                  </span>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                    {activeSubProfile.playbook.impacto}
                  </p>
                </div>
              </div>

              {/* Objective + Top correlated alarms */}
              <div className="px-5 py-3.5">
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Objetivo:{' '}
                  </span>
                  {activeSubProfile.playbook.objetivo}
                </p>
                {activeSubProfile.sampleAlarms.length > 0 && (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Alarmes correlacionados neste foco:{' '}
                    </span>
                    {activeSubProfile.sampleAlarms.join(' · ')}
                  </p>
                )}
              </div>

              {/* Numbered Field Preventive Checklist */}
              <div className="px-5 py-4">
                <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Checklist de Manutenção Preventiva em Campo</span>
                </div>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {activeSubProfile.playbook.checklist.map((step, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium leading-snug text-slate-900 dark:text-slate-100">
                          {step.tarefa}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            Parâmetro aceitável:{' '}
                          </span>
                          {step.parametro}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Early Warning Signs + Tools & Consumables */}
              <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-slate-800">
                <div className="px-5 py-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Sinais de Alerta Precoce</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {activeSubProfile.playbook.sinaisAlerta.map((sinal, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="leading-relaxed">{sinal}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="px-5 py-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Insumos &amp; Instrumentos</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {activeSubProfile.playbook.insumosFerramentas.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Optional AI-tailored Preventive Plan */}
              {(aiLoading || aiError || activeAiEntry) && (
                <div className="p-5">
                  <FailureAnalysisResultPanel
                    compact
                    request={
                      activeAiEntry?.request || {
                        contextType: 'incidente',
                        equipmentType: activeSubProfile.playbook.titulo,
                        failureType: activeGroup.tipoFalha,
                        alarmType: activeSubProfile.sampleAlarms.join(' | '),
                        alarmDescription: '',
                      }
                    }
                    result={activeAiEntry?.result || null}
                    loading={aiLoading}
                    error={aiError}
                    analyzedAt={activeAiEntry?.analyzedAt}
                    onRetry={handleRunAiPreventivePlan}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

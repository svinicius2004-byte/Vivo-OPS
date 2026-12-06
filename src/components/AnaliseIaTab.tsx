import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  History,
  RefreshCw,
  Send,
  Wrench,
  Zap,
} from 'lucide-react';
import { analyzeFieldFailure } from '../services/aiAnalysis';
import type {
  FailureAnalysisContextType,
  FailureAnalysisRequest,
  FailureAnalysisResult,
  GmgRecord,
  IncidenteRecord,
  TransformadorRecord,
} from '../types/operations';
import { FailureAnalysisResultPanel } from './FailureAnalysisResultPanel';

interface SessionHistoryItem {
  id: string;
  title: string;
  request: FailureAnalysisRequest;
  result: FailureAnalysisResult;
  analyzedAt: string;
}

const EQUIPMENT_PRESETS = [
  'Site Ponta · ERB / NodeB / eNodeB',
  'Site Concentrador · Rádio / Transmissão',
  'Sistema de Energia AC / Retificador / Baterias',
  'GMG Estacionário / Móvel + USCA',
  'Transformador de Média/Baixa Tensão',
  'Sistema de Climatização / Ar-Condicionado de Abrigo',
  'Backhaul Fibra Óptica / Rádio Enlace MW',
];

export function AnaliseIaTab({
  incidentes,
  gmgs,
  transformadores,
}: {
  incidentes: IncidenteRecord[];
  gmgs: GmgRecord[];
  transformadores: TransformadorRecord[];
}) {
  const [contextType, setContextType] = useState<FailureAnalysisContextType>('manual');
  const [equipmentType, setEquipmentType] = useState('');
  const [failureType, setFailureType] = useState('');
  const [alarmType, setAlarmType] = useState('');
  const [alarmDescription, setAlarmDescription] = useState('');
  const [affectation, setAffectation] = useState('');
  const [severity, setSeverity] = useState('');
  const [siteInfo, setSiteInfo] = useState('');
  const [fieldNotes, setFieldNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FailureAnalysisResult | null>(null);
  const [analyzedAt, setAnalyzedAt] = useState<string | null>(null);
  const [lastRequest, setLastRequest] = useState<FailureAnalysisRequest | null>(null);
  const [history, setHistory] = useState<SessionHistoryItem[]>([]);

  // Extract top recurring failure patterns from live loaded incidents + NOK GMGs
  const topIncidentPatterns = useMemo(() => {
    const map = new Map<
      string,
      {
        count: number;
        sample: IncidenteRecord;
      }
    >();
    for (const row of incidentes) {
      const key = `${row.tipoSite || ''}|${row.tipoAlarme || ''}|${row.tipoFalha || ''}`;
      if (!row.tipoAlarme && !row.tipoFalha && !row.alarme) continue;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { count: 1, sample: row });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [incidentes]);

  const nokGmgs = useMemo(() => {
    return gmgs
      .filter(
        (g) =>
          g.statusAtualFunc.trim().toUpperCase() === 'NOK' ||
          g.statusAtualAlarmistica.trim().toUpperCase() === 'NOK'
      )
      .slice(0, 4);
  }, [gmgs]);

  const repairTrafos = useMemo(() => {
    return transformadores
      .filter((t) => {
        const up = (t.status || '').toUpperCase();
        return up.includes('REPARO') || up.includes('NÃO DISPONÍVEL');
      })
      .slice(0, 3);
  }, [transformadores]);

  const currentRequest: FailureAnalysisRequest = {
    contextType,
    equipmentType: equipmentType.trim(),
    failureType: failureType.trim(),
    alarmType: alarmType.trim(),
    alarmDescription: alarmDescription.trim(),
    affectation: affectation.trim(),
    severity: severity.trim(),
    siteInfo: siteInfo.trim(),
    fieldNotes: fieldNotes.trim(),
  };

  const runAnalysis = async (reqToRun: FailureAnalysisRequest) => {
    setLoading(true);
    setError(null);
    setLastRequest(reqToRun);
    try {
      const res = await analyzeFieldFailure(reqToRun);
      setResult(res.analysis);
      setAnalyzedAt(res.analyzedAt);
      const title =
        reqToRun.alarmType ||
        reqToRun.failureType ||
        reqToRun.equipmentType ||
        'Ocorrência de Campo';
      setHistory((prev) => [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title,
          request: reqToRun,
          result: res.analysis,
          analyzedAt: res.analyzedAt,
        },
        ...prev.slice(0, 7),
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro inesperado ao consultar análise técnica por IA.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAnalysis(currentRequest);
  };

  const loadIncidentPattern = (row: IncidenteRecord) => {
    setContextType('incidente');
    setEquipmentType(
      row.planta
        ? `Planta ${row.planta}${row.areaNome ? ` · ${row.areaNome}` : ''}`
        : row.tipoSite
          ? `Site ${row.tipoSite}`
          : 'ERB / Site Móvel'
    );
    setFailureType(row.tipoFalha || '');
    setAlarmType(row.tipoAlarme || '');
    setAlarmDescription(row.alarme || '');
    setAffectation(
      row.tipoAfetacao || (row.reincidente === 'Sim' ? 'Ocorrência Reincidente' : '')
    );
    const prioDisplay =
      row.prioridadesLabel ||
      (row.prioridade
        ? /^P/i.test(row.prioridade.trim())
          ? row.prioridade.trim().toUpperCase()
          : `P${row.prioridade.trim()}`
        : '');
    setSeverity(
      [prioDisplay, row.severidade ? `Sev ${row.severidade}` : '']
        .filter(Boolean)
        .join(' · ')
    );
    setSiteInfo(
      [row.localidadeNome, row.sigla, row.uf].filter(Boolean).join(' · ')
    );
    setFieldNotes('');
    setError(null);
  };

  const loadGmgItem = (g: GmgRecord) => {
    setContextType('gmg');
    setEquipmentType(
      `GMG ${g.tipo || 'Gerador'} ${g.kva ? `${g.kva} kVA` : ''} ${g.fabricante ? `(${g.fabricante})` : ''}`.trim()
    );
    setFailureType(
      [
        g.falha,
        `Func: ${g.statusAtualFunc || 'Pendente'}`,
        `Alarmística: ${g.statusAtualAlarmistica || 'Pendente'}`,
      ]
        .filter(Boolean)
        .join(' · ')
    );
    setAlarmType(g.statusAlarmistica || g.statusAtualAlarmistica || 'Falha GMG / USCA');
    setAlarmDescription(
      [g.obsAtualFunc, g.obsAtualAlarmistica, g.observacaoGeral]
        .filter(Boolean)
        .join('\n')
    );
    setAffectation(g.statusGeral || '');
    setSeverity(g.numOs ? `OS ${g.numOs}` : '');
    setSiteInfo([g.cod, g.site, g.municipio, g.ufTel || g.uf].filter(Boolean).join(' · '));
    setFieldNotes(g.acaoAtualFunc || '');
    setError(null);
  };

  const loadTrafoItem = (t: TransformadorRecord) => {
    setContextType('transformador');
    setEquipmentType(
      `Transformador ${t.potenciaKva ? `${t.potenciaKva} kVA` : ''} ${t.tensaoPrimaria ? `(${t.tensaoPrimaria})` : ''}`.trim()
    );
    setFailureType(t.status || 'Avaliação de Transformador');
    setAlarmType('Infraestrutura Elétrica / Transformador');
    setAlarmDescription(
      [t.descricaoTrafo, t.observacao].filter(Boolean).join('\n')
    );
    setAffectation('Alimentação AC do Site');
    setSeverity(t.status || '');
    setSiteInfo([t.siteArmazenamento, t.localidade, t.uf].filter(Boolean).join(' · '));
    setFieldNotes('');
    setError(null);
  };

  const loadFromHistory = (item: SessionHistoryItem) => {
    setContextType(item.request.contextType);
    setEquipmentType(item.request.equipmentType);
    setFailureType(item.request.failureType);
    setAlarmType(item.request.alarmType);
    setAlarmDescription(item.request.alarmDescription);
    setAffectation(item.request.affectation || '');
    setSeverity(item.request.severity || '');
    setSiteInfo(item.request.siteInfo || '');
    setFieldNotes(item.request.fieldNotes || '');
    setLastRequest(item.request);
    setResult(item.result);
    setAnalyzedAt(item.analyzedAt);
    setError(null);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Suporte Técnico de Campo · O&amp;M
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Análise de Falhas e Plano de Correção por IA
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Informe o tipo de equipamento, alarme e sintomas observados — ou carregue uma ocorrência real das bases de Incidentes, GMGs ou Transformadores — para obter diagnóstico de causas prováveis e roteiro prático de correção em campo.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{incidentes.length.toLocaleString('pt-BR')} incidentes carregados</span>
            <span aria-hidden="true">·</span>
            <span>{gmgs.length.toLocaleString('pt-BR')} GMGs</span>
            <span aria-hidden="true">·</span>
            <span>{transformadores.length.toLocaleString('pt-BR')} transformadores</span>
          </div>
        </div>
      </div>

      {/* Main 2-column Workbench */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Input Form & Quick Presets from Operational Data */}
        <div className="space-y-5 lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Dados da Ocorrência em Campo
                </h3>
              </div>
              {(equipmentType || failureType || alarmType || alarmDescription) && (
                <button
                  type="button"
                  onClick={() => {
                    setContextType('manual');
                    setEquipmentType('');
                    setFailureType('');
                    setAlarmType('');
                    setAlarmDescription('');
                    setAffectation('');
                    setSeverity('');
                    setSiteInfo('');
                    setFieldNotes('');
                    setError(null);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="mt-4 space-y-3.5 text-xs">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Tipo de Equipamento / Site
                </span>
                <input
                  type="text"
                  list="vco-equipment-presets"
                  value={equipmentType}
                  onChange={(e) => setEquipmentType(e.target.value)}
                  placeholder="Ex: Site Ponta ERB, GMG 45 kVA STEMAC, Retificador, Transformador..."
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <datalist id="vco-equipment-presets">
                  {EQUIPMENT_PRESETS.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Tipo de Falha
                  </span>
                  <input
                    type="text"
                    value={failureType}
                    onChange={(e) => setFailureType(e.target.value)}
                    placeholder="Ex: Equipment Alarm, Energia AC, USCA..."
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Tipo de Alarme
                  </span>
                  <input
                    type="text"
                    value={alarmType}
                    onChange={(e) => setAlarmType(e.target.value)}
                    placeholder="Ex: INFRA - AC - ANORMAL, TEMPERATURA ALTA..."
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Site / Localidade (opcional)
                  </span>
                  <input
                    type="text"
                    value={siteInfo}
                    onChange={(e) => setSiteInfo(e.target.value)}
                    placeholder="Ex: Cuiabá · CBA · MT"
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Afetação / Criticidade (opcional)
                  </span>
                  <input
                    type="text"
                    value={affectation}
                    onChange={(e) => setAffectation(e.target.value)}
                    placeholder="Ex: Sem Afetação / Site Fora / P1"
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Descrição da Falha / Log do Alarme
                </span>
                <textarea
                  rows={4}
                  value={alarmDescription}
                  onChange={(e) => setAlarmDescription(e.target.value)}
                  placeholder="Cole o log do alarme ou descreva o comportamento (ex: FALHA DE ENERGIA AC, GMG não assume carga na transferência, alarme temperatura alta no abrigo, retificador em falha...)"
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Observações de Campo / Medições Iniciais (opcional)
                </span>
                <textarea
                  rows={2}
                  value={fieldNotes}
                  onChange={(e) => setFieldNotes(e.target.value)}
                  placeholder="Ex: Tensão na entrada 0V, banco de baterias em 47,2V, disjuntor geral desarmado..."
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Gerando Diagnóstico...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    Analisar Falha e Sugerir Solução
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Real Data Shortcuts */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Carregar Ocorrência Real das Bases
            </h3>

            {topIncidentPatterns.length > 0 && (
              <div className="mt-3">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Principais Padrões de Incidentes
                </p>
                <div className="space-y-1.5">
                  {topIncidentPatterns.map(({ count, sample }, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => loadIncidentPattern(sample)}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {sample.tipoAlarme || sample.alarme || 'Alarme sem título'}
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {sample.tipoSite || 'Site'} · {sample.tipoFalha || 'Falha geral'}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                        {count.toLocaleString('pt-BR')}x
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {nokGmgs.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Zap className="h-3.5 w-3.5 text-red-600" />
                  GMGs com Status NOK
                </p>
                <div className="space-y-1.5">
                  {nokGmgs.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => loadGmgItem(g)}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {g.cod} · {g.site}
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {g.obsAtualFunc || g.falha || g.obsAtualAlarmistica || 'Funcionamento NOK'}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-red-600 dark:text-red-400">
                        NOK
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {repairTrafos.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Wrench className="h-3.5 w-3.5 text-blue-600" />
                  Transformadores em Reparo / Indisponíveis
                </p>
                <div className="space-y-1.5">
                  {repairTrafos.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => loadTrafoItem(t)}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {t.localidade} · {t.potenciaKva} kVA
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {t.observacao || t.descricaoTrafo}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-amber-700 dark:text-amber-400">
                        {t.status}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Structured AI Output + Session History */}
        <div className="space-y-5 lg:col-span-7">
          {!loading && !error && !result ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <Cpu className="mx-auto h-7 w-7 text-slate-400" />
              <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pronto para análise técnica de campo
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Preencha os dados ao lado ou selecione um padrão real de Incidente, GMG ou Transformador para receber causas prováveis, sequência de testes, ferramentas/EPIs e critério de validação.
              </p>
            </div>
          ) : (
            <FailureAnalysisResultPanel
              request={lastRequest || currentRequest}
              result={result}
              loading={loading}
              error={error}
              analyzedAt={analyzedAt}
              onRetry={() => runAnalysis(lastRequest || currentRequest)}
            />
          )}

          {history.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <History className="h-3.5 w-3.5" />
                <span>Análises Recentes Nesta Sessão</span>
              </div>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => loadFromHistory(item)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.request.equipmentType || 'Equipamento não especificado'} ·{' '}
                        {item.result.nivelUrgencia}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                      {new Date(item.analyzedAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

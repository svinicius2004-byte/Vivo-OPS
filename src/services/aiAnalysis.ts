import type {
  FailureAnalysisRequest,
  FailureAnalysisResponse,
  FailureAnalysisResult,
} from '../types/operations';

export async function analyzeFieldFailure(
  payload: FailureAnalysisRequest
): Promise<FailureAnalysisResponse> {
  const res = await fetch('/api/ai/analyze-failure', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<FailureAnalysisResponse> & {
    error?: string;
  };

  if (!res.ok || !data.analysis) {
    throw new Error(
      data.error || 'Não foi possível concluir a análise técnica da falha neste momento.'
    );
  }

  return data as FailureAnalysisResponse;
}

export function formatFailureAnalysisText(
  req: FailureAnalysisRequest,
  result: FailureAnalysisResult
): string {
  const lines: string[] = [
    `DIAGNÓSTICO DE CAMPO [${result.nivelUrgencia}]`,
    req.siteInfo ? `Site / Localidade: ${req.siteInfo}` : '',
    req.equipmentType ? `Equipamento: ${req.equipmentType}` : '',
    req.failureType ? `Tipo de Falha: ${req.failureType}` : '',
    req.alarmType ? `Tipo de Alarme: ${req.alarmType}` : '',
    '',
    `Resumo Técnico: ${result.resumoDiagnostico}`,
    '',
    'Causas Prováveis:',
    ...result.causasProvaveis.map((c, idx) => `${idx + 1}. ${c}`),
    '',
    'Plano de Ação em Campo:',
    ...result.planoAcaoCampo.map(
      (s) => `${s.passo}. ${s.acao} (Verificar: ${s.verificacao})`
    ),
    '',
    `Ferramentas / EPIs: ${result.ferramentasEpis.join(', ')}`,
    `Segurança: ${result.precaucoesSeguranca}`,
    `Critério de Validação: ${result.criterioValidacao}`,
    ...(result.manutencaoPreventiva
      ? [
          '',
          `Manutenção Preventiva (${result.manutencaoPreventiva.periodicidade}): ${result.manutencaoPreventiva.focoPreventivo}`,
          ...result.manutencaoPreventiva.acoesPreventivas.map((a, idx) => `${idx + 1}. ${a}`),
        ]
      : []),
  ];

  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n');
}

export function buildShortActionSummary(result: FailureAnalysisResult): string {
  const topSteps = result.planoAcaoCampo
    .slice(0, 3)
    .map((s) => `${s.passo}) ${s.acao}`)
    .join(' | ');
  return `[${result.nivelUrgencia}] ${result.resumoDiagnostico} — Passos: ${topSteps}`;
}

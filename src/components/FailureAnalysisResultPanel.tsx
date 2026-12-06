import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  buildShortActionSummary,
  formatFailureAnalysisText,
} from '../services/aiAnalysis';
import type {
  FailureAnalysisRequest,
  FailureAnalysisResult,
  FailureAnalysisUrgency,
} from '../types/operations';

const URGENCY_META: Record<
  FailureAnalysisUrgency,
  {
    label: string;
    classes: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  CRITICO: {
    label: 'Despacho Crítico',
    classes:
      'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300',
    icon: AlertOctagon,
  },
  ALTO: {
    label: 'Prioridade Alta',
    classes:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-300',
    icon: AlertTriangle,
  },
  MODERADO: {
    label: 'Atendimento Moderado',
    classes:
      'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/70 dark:bg-blue-950/60 dark:text-blue-300',
    icon: ShieldAlert,
  },
  PREVENTIVO: {
    label: 'Ação Preventiva',
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300',
    icon: ShieldCheck,
  },
};

export function FailureAnalysisResultPanel({
  request,
  result,
  loading,
  error,
  analyzedAt,
  onRetry,
  onApplyText,
  applyLabel = 'Aplicar na Tratativa',
  compact = false,
}: {
  request: FailureAnalysisRequest;
  result: FailureAnalysisResult | null;
  loading: boolean;
  error: string | null;
  analyzedAt?: string | null;
  onRetry?: () => void;
  onApplyText?: (summary: string) => void;
  applyLabel?: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  if (loading) {
    return (
      <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>Analisando equipamento, alarme e sintomas de campo...</span>
        </div>
        <div className="space-y-2.5 animate-pulse">
          <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
          <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800" />
          <div className="h-3 w-5/6 rounded bg-slate-100 dark:bg-slate-800" />
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="h-16 rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-16 rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Não foi possível gerar a análise por IA</p>
              <p className="mt-1 leading-relaxed">{error}</p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950"
            >
              Tentar novamente
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!result) return null;

  const urgency = URGENCY_META[result.nivelUrgencia] || URGENCY_META.MODERADO;
  const UrgencyIcon = urgency.icon;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatFailureAnalysisText(request, result));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly inside restricted iframes
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${urgency.classes}`}
          >
            <UrgencyIcon className="h-3.5 w-3.5" />
            {urgency.label}
          </span>
          {analyzedAt && (
            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {new Date(analyzedAt).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onApplyText && (
            <button
              type="button"
              onClick={() => onApplyText(buildShortActionSummary(result))}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {applyLabel}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Copiado
              </>
            ) : (
              <>
                <ClipboardCopy className="h-3.5 w-3.5" />
                Copiar Plano
              </>
            )}
          </button>
        </div>
      </div>

      <div className={`divide-y divide-slate-200 dark:divide-slate-800 ${compact ? 'text-xs' : 'text-[13px]'}`}>
        {/* Technical Summary */}
        <div className="p-5">
          <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Diagnóstico Técnico
          </h4>
          <p className="mt-2 leading-relaxed text-slate-800 dark:text-slate-200">
            {result.resumoDiagnostico}
          </p>
        </div>

        {/* Probable Causes */}
        <div className="p-5">
          <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Causas Prováveis
          </h4>
          <ol className="mt-2.5 space-y-2">
            {result.causasProvaveis.map((causa, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                <span className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-400">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span className="leading-relaxed">{causa}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* Field Remediation Steps */}
        <div className="p-5">
          <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Solução e Procedimento em Campo
          </h4>
          <div className="mt-3 divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {result.planoAcaoCampo.map((step) => (
              <div key={step.passo} className="flex items-start gap-3 p-3.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {step.passo}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-snug text-slate-900 dark:text-slate-100">
                    {step.acao}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Verificar:{' '}
                    </span>
                    {step.verificacao}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tools / PPE + Safety + NOC Validation */}
        <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-slate-800">
          <div className="p-5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Wrench className="h-3.5 w-3.5" />
              <span>Ferramentas, Peças e EPIs</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {result.ferramentasEpis.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4 p-5">
            <div>
              <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Precauções de Segurança
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {result.precaucoesSeguranca}
              </p>
            </div>
            <div>
              <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Validação para Baixa (VCO/NOC)
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {result.criterioValidacao}
              </p>
            </div>
          </div>
        </div>

        {/* Preventive Maintenance Guidance */}
        {result.manutencaoPreventiva && (
          <div className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Manutenção Preventiva Recomendada</span>
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Cadência: {result.manutencaoPreventiva.periodicidade}
              </span>
            </div>
            {result.manutencaoPreventiva.focoPreventivo && (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {result.manutencaoPreventiva.focoPreventivo}
              </p>
            )}
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {result.manutencaoPreventiva.acoesPreventivas.map((acao, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-teal-600 dark:text-teal-400">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span className="leading-relaxed">{acao}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

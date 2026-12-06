import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Ocorreu um erro inesperado na aplicação.';
    let detail = error.message || '';

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.operationType) {
        message = `Falha na operação em nuvem (${parsed.operationType}) em ${parsed.path || 'coleção'}.`;
        detail = parsed.error || detail;
      }
    } catch {
      // Plain error message
    }

    return { hasError: true, message, detail };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
          <div className="w-full max-w-lg rounded-lg border border-red-200 bg-white p-6 dark:border-red-900/60 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-red-50 p-2 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Erro de Operação
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{this.state.message}</p>
                {this.state.detail && (
                  <pre className="mt-3 max-h-40 overflow-auto rounded border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    {this.state.detail}
                  </pre>
                )}
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-4 inline-flex items-center gap-2 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Recarregar Aplicação
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

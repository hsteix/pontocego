import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = 'Ocorreu um erro inesperado ao renderizar o painel.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed.error && parsed.error.toLowerCase().includes('quota')) {
        message = 'Cota diária do banco de dados atingida. Tente novamente após a renovação.';
      } else if (parsed.error && parsed.error.toLowerCase().includes('permission')) {
        message = 'Sem permissão para acessar ou gravar este recurso.';
      } else if (parsed.error) {
        message = parsed.error;
      }
    } catch {
      if (error.message) message = error.message;
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#fafafa] border border-[#e5e5e5] rounded-lg p-6 text-center">
            <h2 className="text-lg font-semibold text-neutral-900 mb-2">
              Não foi possível carregar esta visualização
            </h2>
            <p className="text-sm text-neutral-600 mb-5">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded transition-colors cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

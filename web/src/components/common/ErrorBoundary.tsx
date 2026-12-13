import React from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  sectionLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

/**
 * Reusable React error boundary isolating interactive Astro islands so a runtime failure
 * in one section renders an accessible fallback instead of blanking out the entire island.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(_error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message:
        'Ocorreu uma falha inesperada ao renderizar este painel. Tente novamente ou restaure os parâmetros padrão.',
    };
  }

  override componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error(
        `[ErrorBoundary${this.props.sectionLabel ? `: ${this.props.sectionLabel}` : ''}]`,
        error,
        info.componentStack
      );
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: null });
  };

  override render() {
    if (this.state.hasError) {
      const heading = this.props.sectionLabel
        ? `Não foi possível exibir ${this.props.sectionLabel}`
        : 'Não foi possível exibir esta seção';

      return (
        <div
          role="alert"
          className="border-error/40 bg-error/10 text-base-content flex flex-col items-start justify-between gap-3 rounded-xl border p-4 text-xs sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <TriangleAlert
              className="text-error mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-bold">{heading}</p>
              {this.state.message && (
                <p className="text-base-content/75 font-mono text-xs">
                  {this.state.message}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="btn btn-outline btn-xs shrink-0 gap-1.5"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Tentar novamente</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Wraps a top-level Astro island component inside `ErrorBoundary` while preserving the
 * original component name/export expected by Astro hydration selectors.
 */
export function withErrorBoundary<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  sectionLabel: string
): React.FC<P> {
  const BoundaryWrapped: React.FC<P> = (props) => (
    <ErrorBoundary sectionLabel={sectionLabel}>
      <WrappedComponent {...props} />
    </ErrorBoundary>
  );
  BoundaryWrapped.displayName = `WithErrorBoundary(${
    WrappedComponent.displayName || WrappedComponent.name || 'Component'
  })`;
  return BoundaryWrapped;
}

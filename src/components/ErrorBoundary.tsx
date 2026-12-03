import React from 'react';
import { isChunkLoadError } from '../lib/lazyRoute';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    if (isChunkLoadError(error)) {
      return {
        hasError: true,
        message:
          'We could not load this screen — your connection may have dropped or ChowKart was just updated. Tap Reload App to continue.',
      };
    }
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string };
      if (parsed?.error) {
        readable = `We could not complete this ${parsed.operationType || 'data'} request (${parsed.error}).`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ChowKart UI ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--ck-bg)] text-[var(--ck-text)]">
          <div className="max-w-md w-full rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-6 space-y-4">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
              {this.state.message}
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.assign('/home')}
                className="px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
              >
                Return Home
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-medium min-h-[44px]"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

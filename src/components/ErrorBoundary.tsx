import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] p-6">
          <div className="paper-card max-w-md w-full rounded-2xl p-8 text-center">
            <h1 className="text-2xl font-semibold text-[var(--text-primary)]">A small pause</h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              Something tripped while turning this page. You can reload safely and pick right back up.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-[var(--bg-paper)]"
            >
              Reload The Book
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import { Component, type ErrorInfo, type ReactNode } from 'react';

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
    let message = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        message = `${parsed.operationType ?? 'Operation'} on ${parsed.path ?? 'database'} failed: ${parsed.error}`;
      }
    } catch {
      // keep original message
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application error caught by ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F7] text-[#141413] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-black/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold">Something went wrong</h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              {this.state.message || 'An unexpected error interrupted your session.'}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium bg-[#141413] text-white rounded-lg hover:bg-black/85 transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

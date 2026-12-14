// Catches what a screen throws while drawing, so one broken screen does not blank the whole app. A screen whose code
// could not be downloaded (offline, or a new version was deployed meanwhile) gets its own message; both offer a reload.

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert, WifiOff } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, EmptyState } from '@/shared/ui/index.ts';

/** The browser's message when a lazily loaded screen's file cannot be fetched (Chromium, Firefox, Safari). */
export function isLoadFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch/i.test(message);
}

function Fallback({ error }: { error: unknown }) {
  const { t } = useI18n();
  const load = isLoadFailure(error);
  return (
    <div role="alert">
      <EmptyState icon={load ? WifiOff : TriangleAlert} title={t(load ? 'error.loadTitle' : 'error.title')}
        action={<Button icon={RefreshCw} offlineOk onClick={() => window.location.reload()}>{t('error.reload')}</Button>}>
        {t(load ? 'error.loadBody' : 'error.body')}
      </EmptyState>
    </div>
  );
}

interface Props {
  children: ReactNode;
}

interface State {
  error: unknown;
  failed: boolean;
}

/** Give it a `key` that changes with the address, so moving to another screen clears the error. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, failed: false };

  static getDerivedStateFromError(error: unknown): State {
    return { error, failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('A screen failed to draw', error, info.componentStack);
  }

  override render() {
    return this.state.failed ? <Fallback error={this.state.error} /> : this.props.children;
  }
}

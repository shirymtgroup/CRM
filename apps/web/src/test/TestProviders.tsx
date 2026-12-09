// The app's providers without sign-in, for component tests and Storybook.

import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Language } from '@ymt/domain';
import { I18nProvider } from '@/shared/i18n/index.ts';
import { ConfirmProvider, OnlineProvider, ThemeProvider, ToastProvider } from '@/shared/ui/index.ts';

export interface TestProvidersProps {
  children: ReactNode;
  language?: Language;
  /** The address the router starts at. */
  route?: string;
  queryClient?: QueryClient;
}

/** No retries and no waiting, so a failing query fails at once. */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
}

export function TestProviders({ children, language = 'en', route = '/', queryClient }: TestProvidersProps) {
  const [ownClient] = useState(createTestQueryClient);
  return (
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>
        <OnlineProvider>
          <QueryClientProvider client={queryClient ?? ownClient}>
            <I18nProvider key={language} initialLanguage={language} persist={false}>
              <ToastProvider>
                <ConfirmProvider>{children}</ConfirmProvider>
              </ToastProvider>
            </I18nProvider>
          </QueryClientProvider>
        </OnlineProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

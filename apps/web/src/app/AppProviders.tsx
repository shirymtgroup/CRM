import { useState, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/auth/index.ts';
import { I18nProvider } from '@/shared/i18n/index.ts';
import { createQueryClient } from '@/shared/supabase/index.ts';
import { ConfirmProvider, OnlineProvider, ThemeProvider, ToastProvider } from '@/shared/ui/index.ts';

/** Everything the screens rely on, in dependency order: each provider may use the ones around it. */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <BrowserRouter>
      <ThemeProvider>
        <OnlineProvider>
          <QueryClientProvider client={queryClient}>
            <I18nProvider>
              <ToastProvider>
                <ConfirmProvider>
                  <AuthProvider>{children}</AuthProvider>
                </ConfirmProvider>
              </ToastProvider>
            </I18nProvider>
          </QueryClientProvider>
        </OnlineProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

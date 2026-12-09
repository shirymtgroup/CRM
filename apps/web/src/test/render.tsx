import type { ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { TestProviders, type TestProvidersProps } from './TestProviders.tsx';

/** Renders inside the app's providers (router, theme, query cache, language, toasts, confirm). English by default. */
export function renderWithProviders(ui: ReactElement, options: Omit<TestProvidersProps, 'children'> = {}): RenderResult {
  return render(ui, { wrapper: ({ children }) => <TestProviders {...options}>{children}</TestProviders> });
}

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render.tsx';
import { ErrorBoundary, isLoadFailure } from './ErrorBoundary.tsx';

function Broken({ error }: { error: Error }): never {
  throw error;
}

describe('ErrorBoundary', () => {
  it('tells a screen whose code did not load from one that failed to draw', () => {
    expect(isLoadFailure(new TypeError('Failed to fetch dynamically imported module: /assets/LeadPage.js'))).toBe(true);
    expect(isLoadFailure(new Error('Importing a module script failed.'))).toBe(true);
    expect(isLoadFailure(new Error('x is undefined'))).toBe(false);
  });

  it('shows the message with a reload button instead of the broken screen', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = renderWithProviders(<ErrorBoundary><Broken error={new Error('boom')} /></ErrorBoundary>, { language: 'en' });
    expect(screen.getByText('Something went wrong on this screen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    view.unmount();
    renderWithProviders(<ErrorBoundary><Broken error={new TypeError('Failed to fetch dynamically imported module: /a.js')} /></ErrorBoundary>, { language: 'en' });
    expect(screen.getByText('This screen did not load')).toBeInTheDocument();
    quiet.mockRestore();
  });
});

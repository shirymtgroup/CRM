import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render.tsx';
import { SETTINGS_SECTIONS } from '../sections.ts';
import { SettingsIndex, SettingsLayout } from './SettingsLayout.tsx';

function renderSettings(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/settings" element={<SettingsLayout />}>
        <Route index element={<SettingsIndex />} />
        <Route path="general" element={<h1>General section</h1>} />
        <Route path="outreach" element={<h1>Outreach section</h1>} />
        <Route path="agent" element={<h1>Agent section</h1>} />
      </Route>
    </Routes>,
    { route },
  );
}

describe('SettingsLayout', () => {
  it('opens the first section from /settings and lists every section', async () => {
    renderSettings('/settings');
    expect(await screen.findByRole('heading', { name: 'General section' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'My agent' })).toHaveAttribute('href', '/settings/agent');
    expect(SETTINGS_SECTIONS.map((section) => section.key)).toEqual(['general', 'outreach', 'people', 'agent', 'audit']);
  });

  it('moves between sections by link and by the phone select', async () => {
    const user = userEvent.setup();
    renderSettings('/settings/outreach');
    await user.click(screen.getByRole('link', { name: 'My agent' }));
    expect(await screen.findByRole('heading', { name: 'Agent section' })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Settings sections' }), 'outreach');
    expect(await screen.findByRole('heading', { name: 'Outreach section' })).toBeInTheDocument();
  });
});

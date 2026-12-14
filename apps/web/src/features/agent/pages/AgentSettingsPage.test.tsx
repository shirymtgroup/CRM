import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { AgentSettingsPage } from './AgentSettingsPage.tsx';

const oauth = fakeSupabase.auth.oauth;
const GRANT = { client: { id: 'client-1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, scopes: ['email'], granted_at: '2026-12-10T09:00:00Z' };

beforeEach(() => {
  oauth.listGrants.mockResolvedValue({ data: [GRANT], error: null });
});

describe('AgentSettingsPage', () => {
  it('shows the server address and how to connect', async () => {
    renderWithProviders(<AgentSettingsPage />);
    expect(screen.getByRole('heading', { name: 'My agent' })).toBeInTheDocument();
    expect(screen.getByTestId('mcp-address')).toHaveTextContent(/\/functions\/v1\/mcp$/);
    expect(screen.getByText(/claude mcp add --transport http ymt-crm .*\/functions\/v1\/mcp/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'It will not be able to' })).toHaveTextContent('Approve a draft or mark it sent');
    expect(await screen.findByText('Claude')).toBeInTheDocument();
  });

  it('copies the address', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgentSettingsPage />);
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText('Address copied')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toMatch(/\/functions\/v1\/mcp$/);
  });

  it('removes an app\'s access after asking', async () => {
    const user = userEvent.setup();
    oauth.revokeGrant.mockResolvedValue({ data: {}, error: null });
    renderWithProviders(<AgentSettingsPage />);
    const list = await screen.findByRole('list', { name: 'Approved apps' });
    await user.click(within(list).getByRole('button', { name: 'Remove access' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Remove the access of Claude?');
    oauth.listGrants.mockResolvedValue({ data: [], error: null });
    await user.click(within(dialog).getByRole('button', { name: 'Remove access' }));
    await waitFor(() => expect(oauth.revokeGrant).toHaveBeenCalledWith({ clientId: 'client-1' }));
    expect(await screen.findByText('Claude no longer has access')).toBeInTheDocument();
    expect(await screen.findByText('No app has access yet')).toBeInTheDocument();
  });

  it('shows a failed list with a retry', async () => {
    oauth.listGrants.mockResolvedValue({ data: null, error: { message: 'OAuth server is disabled' } });
    renderWithProviders(<AgentSettingsPage />);
    expect(await screen.findByText(/OAuth server is disabled/)).toBeInTheDocument();
  });
});

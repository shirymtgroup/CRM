import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { AgentSettingsPage } from './AgentSettingsPage.tsx';

const oauth = fakeSupabase.auth.oauth;
const GRANT = { client: { id: 'client-1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, scopes: ['email'], granted_at: '2026-12-10T09:00:00Z' };

beforeEach(() => {
  oauth.listGrants.mockResolvedValue({ data: [GRANT], error: null });
  vi.stubEnv('VITE_AGENT_CLIENT_ID', 'apps-client-123');
  vi.stubEnv('VITE_AGENT_CODE_CLIENT_ID', 'code-client-456');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('AgentSettingsPage', () => {
  it('shows the server address, the two client IDs and how to connect', async () => {
    renderWithProviders(<AgentSettingsPage />);
    expect(screen.getByRole('heading', { name: 'My agent' })).toBeInTheDocument();
    expect(screen.getByTestId('mcp-address')).toHaveTextContent(/\/functions\/v1\/mcp$/);
    expect(screen.getByTestId('apps-client-id')).toHaveTextContent('apps-client-123');
    expect(screen.getByTestId('code-client-id')).toHaveTextContent('code-client-456');
    expect(screen.getByTestId('code-command')).toHaveTextContent(
      /^claude mcp add --transport http --client-id code-client-456 --callback-port 8976 ymt-crm .*\/functions\/v1\/mcp$/,
    );
    expect(screen.getByText(/Use your own OAuth client/)).toBeInTheDocument();
    expect(screen.getByText(/Leave the client secret empty/)).toBeInTheDocument();
    expect(screen.getByText(/remove the connector and add it again/)).toBeInTheDocument();
    expect(screen.queryByText(/register/i)).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'It will not be able to' })).toHaveTextContent('Approve a draft or mark it sent');
    expect(await screen.findByText('Claude')).toBeInTheDocument();
  });

  it('copies the address, each client ID and the command', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgentSettingsPage />);
    await user.click(screen.getByRole('button', { name: 'Copy Server address' }));
    expect(await screen.findByText('Copied: Server address')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toMatch(/\/functions\/v1\/mcp$/);
    await user.click(screen.getByRole('button', { name: 'Copy Client ID for the Claude apps' }));
    expect(await navigator.clipboard.readText()).toBe('apps-client-123');
    await user.click(screen.getByRole('button', { name: 'Copy Client ID for Claude Code' }));
    expect(await navigator.clipboard.readText()).toBe('code-client-456');
    await user.click(screen.getByRole('button', { name: 'Copy Command' }));
    expect(await navigator.clipboard.readText()).toMatch(/^claude mcp add --transport http --client-id code-client-456 --callback-port 8976 ymt-crm /);
  });

  it('says when the client IDs are not set up, instead of an empty box', () => {
    vi.stubEnv('VITE_AGENT_CLIENT_ID', '');
    vi.stubEnv('VITE_AGENT_CODE_CLIENT_ID', '  ');
    renderWithProviders(<AgentSettingsPage />);
    const notSetUp = 'Not set up yet. Ask the person who manages the CRM.';
    expect(screen.getByTestId('apps-client-id')).toHaveTextContent(notSetUp);
    expect(screen.getByTestId('code-client-id')).toHaveTextContent(notSetUp);
    expect(screen.getByTestId('code-command')).toHaveTextContent(notSetUp);
    expect(screen.queryByText(/claude mcp add/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Copy/ })).toHaveLength(1);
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

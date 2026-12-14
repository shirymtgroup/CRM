import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { leaveTo } from '../leave.ts';
import { ConsentPage } from './ConsentPage.tsx';

vi.mock('../leave.ts', () => ({ leaveTo: vi.fn() }));
vi.mock('@/features/auth/index.ts', () => ({ useAuth: () => ({ profile: { id: 'user-1', email: 'shir@ymt.example', display_name: 'Shir' } }) }));

const oauth = fakeSupabase.auth.oauth;
const DETAILS = {
  authorization_id: 'auth-1', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', scope: 'email',
  client: { id: 'client-1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, user: { id: 'user-1', email: 'shir@ymt.example' },
};

function renderPage(route = '/oauth/consent?authorization_id=auth-1', language: 'en' | 'he' = 'en') {
  return renderWithProviders(<Routes><Route path="/oauth/consent" element={<ConsentPage />} /></Routes>, { route, language });
}

beforeEach(() => {
  oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null });
});

describe('ConsentPage', () => {
  it('shows which app asks, where it returns to and what it may and may not do', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Claude asks to work in the YMT CRM as you' })).toBeInTheDocument();
    expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith('auth-1');
    expect(screen.getAllByText('claude.ai')).toHaveLength(2);
    expect(screen.getByText('shir@ymt.example')).toBeInTheDocument();
    const may = screen.getByRole('list', { name: 'It will be able to' });
    expect(may).toHaveTextContent('Add leads it found, with evidence; they wait in Review for a person');
    const mayNot = screen.getByRole('list', { name: 'It will not be able to' });
    expect(mayNot).toHaveTextContent('Send anything: every message is approved and sent by a person');
    expect(mayNot).toHaveTextContent('Accept, reject or defer a lead');
    expect(mayNot).toHaveTextContent('Delete anything or remove an exclusion');
  });

  it('approves and sends the browser back to the app with its code', async () => {
    const user = userEvent.setup();
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=abc&state=s' }, error: null });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('https://claude.ai/api/mcp/auth_callback?code=abc&state=s'));
    expect(oauth.approveAuthorization).toHaveBeenCalledWith('auth-1', { skipBrowserRedirect: true });
    expect(oauth.denyAuthorization).not.toHaveBeenCalled();
  });

  it('denies and sends the browser back with the refusal', async () => {
    const user = userEvent.setup();
    oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?error=access_denied' }, error: null });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Deny' }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('https://claude.ai/cb?error=access_denied'));
    expect(oauth.denyAuthorization).toHaveBeenCalledWith('auth-1', { skipBrowserRedirect: true });
  });

  it('shows why the decision failed and stays', async () => {
    const user = userEvent.setup();
    oauth.approveAuthorization.mockResolvedValue({ data: null, error: { message: 'authorization request has expired' } });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/authorization request has expired/)).toBeInTheDocument();
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it('goes straight back when the app was approved before', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?code=again' }, error: null });
    renderPage();
    expect(await screen.findByText('Taking you back to the app that asked…')).toBeInTheDocument();
    expect(leaveTo).toHaveBeenCalledWith('https://claude.ai/cb?code=again');
  });

  it('shows a request that cannot be read, and a link without a request', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: 'authorization not found' } });
    const { unmount } = renderPage();
    expect(await screen.findByText(/authorization not found/)).toBeInTheDocument();
    unmount();
    renderPage('/oauth/consent');
    expect(screen.getByText('This link is not complete')).toBeInTheDocument();
  });

  it('speaks Hebrew', async () => {
    renderPage(undefined, 'he');
    expect(await screen.findByRole('heading', { name: 'Claude מבקש לעבוד ב-CRM של YMT בשמך' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'אישור' })).toBeInTheDocument();
  });
});

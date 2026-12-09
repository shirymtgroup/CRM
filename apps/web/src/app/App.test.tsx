// The shell end to end, with a fake Supabase: the sign-in gate, the routes, navigation by mouse and keyboard.

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/features/auth/api.ts';
import { AuthProvider } from '@/features/auth/index.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { App } from './App.tsx';
import { NAV_ITEMS } from './navigation.ts';
import { useNavCounts } from './useNavCounts.ts';

vi.mock('@/features/auth/api.ts');

const ROW_COUNTS: Record<string, number> = { companies: 35, contacts: 18, lead_cards: 36, deals: 30, tasks: 17 };
type SessionListener = Parameters<typeof authApi.onSessionChange>[0];
let tellSession: SessionListener;

// The screens are loaded lazily. Loading them once up front keeps the first test from waiting on the transform.
beforeAll(async () => {
  await Promise.all([import('@/features/today/pages/TodayPage.tsx'), import('./ComingSoonPage.tsx')]);
});

beforeEach(() => {
  vi.mocked(authApi.onSessionChange).mockImplementation((listener) => {
    tellSession = listener;
    return () => undefined;
  });
  vi.mocked(authApi.fetchProfile).mockResolvedValue({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' });
  vi.mocked(authApi.signOut).mockResolvedValue();
  fakeSupabase.from.mockImplementation((table: string) => ({ select: () => Promise.resolve({ count: ROW_COUNTS[table] ?? null, error: null }) }));
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);
  fakeSupabase.channel.mockReturnValue(channel);
});

function renderApp(route = '/', language: 'he' | 'en' = 'en') {
  return renderWithProviders(<AuthProvider><App /></AuthProvider>, { route, language });
}

async function renderSignedIn(route = '/', language: 'he' | 'en' = 'en') {
  const view = renderApp(route, language);
  act(() => tellSession({ user: { id: 'u1' } } as Parameters<SessionListener>[0]));
  await screen.findByRole('main');
  return view;
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('sign-in gate', () => {
  it('shows only a splash while the session is being read', () => {
    renderApp();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('shows the sign-in page to a signed-out visitor, whatever the address', () => {
    renderApp('/clients');
    act(() => tellSession(null));
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

describe('routes', () => {
  it('opens on Today, with the person and the row counts read from Supabase', async () => {
    await renderSignedIn('/');
    expect(await heading('Today')).toBeInTheDocument();
    expect(screen.getByText('Hello, Shir')).toBeInTheDocument();
    for (const [label, count] of [['Companies', 35], ['Contacts', 18], ['Lead cards', 36], ['Deals', 30], ['Tasks', 17]] as const) {
      await waitFor(() => expect(screen.getByRole('link', { name: new RegExp(`^${label}`) })).toHaveTextContent(String(count)));
    }
    expect(fakeSupabase.from.mock.calls.map(([table]) => table as string).sort()).toEqual(['companies', 'contacts', 'deals', 'lead_cards', 'tasks']);
  });

  it('reports a count that could not be read, with a retry', async () => {
    fakeSupabase.from.mockImplementation((table: string) => ({
      select: () => Promise.resolve(table === 'deals' ? { count: null, error: { message: 'permission denied for table deals' } } : { count: 1, error: null }),
    }));
    await renderSignedIn('/today');
    expect(await screen.findByText('permission denied for table deals', undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it.each(NAV_ITEMS.filter((item) => item.to !== '/today').map((item) => [item.to, item.key] as const))('%s is a placeholder for now', async (path) => {
    await renderSignedIn(path);
    expect(await screen.findByText('This screen is being rebuilt.')).toBeInTheDocument();
  });

  it.each([
    ['/approvals', 'Drafts'],
    ['/research/mandates', 'Search templates'],
    ['/research/blocked', 'Excluded companies'],
  ])('the old address %s leads to %s', async (path, title) => {
    await renderSignedIn(path);
    expect(await heading(title)).toBeInTheDocument();
  });

  it('sends an unknown address to Today', async () => {
    await renderSignedIn('/no/such/screen');
    expect(await heading('Today')).toBeInTheDocument();
  });
});

describe('navigation', () => {
  it('lists the screens under their groups, in the new vocabulary', async () => {
    await renderSignedIn();
    const sidebar = screen.getAllByRole('navigation', { name: 'Main navigation' }).find((nav) => within(nav).queryByText('RESEARCH'));
    if (!sidebar) throw new Error('no full sidebar');
    expect(within(sidebar).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Today', 'Drafts', 'Calendar', 'Lead flow', 'Research review', 'Conversations', 'Search templates', 'Watch lists', 'Excluded companies',
      'Outreach report', 'Research metrics', 'Clients', 'Settings',
    ]);
    expect(['TODAY', 'RESEARCH', 'CLIENTS', 'MANAGE'].every((group) => within(sidebar).queryByText(group))).toBe(true);
  });

  it('marks the current screen and moves on a click', async () => {
    await renderSignedIn('/today');
    const [drafts] = screen.getAllByRole('link', { name: 'Drafts' });
    if (!drafts) throw new Error('no Drafts link');
    expect(screen.getAllByRole('link', { name: 'Today' })[0]).toHaveAttribute('aria-current', 'page');
    await userEvent.click(drafts);
    expect(await heading('Drafts')).toBeInTheDocument();
    expect(drafts).toHaveAttribute('aria-current', 'page');
  });

  it('shows no badges while nothing is counted', async () => {
    expect(useNavCounts()).toEqual({ drafts: 0, flow: 0, review: 0, conversations: 0 });
    await renderSignedIn();
    expect(screen.queryByLabelText(/waiting$/)).not.toBeInTheDocument();
  });

  it('offers a skip link to the content', async () => {
    await renderSignedIn();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('opens the full menu from "More" on a phone and closes it after a choice', async () => {
    await renderSignedIn();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    const sheet = screen.getByRole('dialog', { name: 'More' });
    await userEvent.click(within(sheet).getByRole('link', { name: 'Settings' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await heading('Settings')).toBeInTheDocument();
  });
});

describe('keyboard', () => {
  it('goes to a screen with a "g" sequence', async () => {
    await renderSignedIn();
    await userEvent.keyboard('gs');
    expect(await heading('Settings')).toBeInTheDocument();
    await userEvent.keyboard('gc');
    expect(await heading('Clients')).toBeInTheDocument();
  });

  it('lists the shortcuts on "?"', async () => {
    await renderSignedIn();
    await userEvent.keyboard('?');
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(dialog).getByText('Lead flow').previousElementSibling).toHaveTextContent('gf');
    expect(within(dialog).getAllByRole('term')).toHaveLength(3 + NAV_ITEMS.filter((item) => item.hotkey).length);
  });

  it('opens the palette on Ctrl+K, filters as you type and runs the chosen screen on Enter', async () => {
    await renderSignedIn();
    await userEvent.keyboard('{Control>}k{/Control}');
    const input = screen.getByRole('combobox', { name: 'Search a screen or action…' });
    expect(input).toHaveFocus();
    expect(screen.getAllByRole('option')).toHaveLength(NAV_ITEMS.length + 2);
    await userEvent.type(input, 'watch');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Watch listsScreen']);
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await heading('Watch lists')).toBeInTheDocument();
  });

  it('moves through the palette with the arrow keys and says when nothing matches', async () => {
    await renderSignedIn();
    await userEvent.keyboard('/');
    const input = screen.getByRole('combobox');
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Drafts');
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { selected: true }).id);
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('מעבר לעברית');
    await userEvent.type(input, 'zzz');
    expect(screen.getByText('No results')).toBeInTheDocument();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('switches language and theme from the palette', async () => {
    await renderSignedIn();
    await userEvent.click(screen.getAllByRole('button', { name: 'Quick search' })[0] as HTMLElement);
    await userEvent.click(screen.getByRole('option', { name: /מעבר לעברית/ }));
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(await heading('היום')).toBeInTheDocument();
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.click(screen.getByRole('option', { name: /מעבר לערכה כהה/ }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});

describe('sidebar footer', () => {
  it('shows who is signed in and signs out', async () => {
    await renderSignedIn();
    expect(screen.getAllByText('Shir').length).toBeGreaterThan(0);
    await userEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0] as HTMLElement);
    expect(authApi.signOut).toHaveBeenCalledOnce();
  });

  it('cycles the theme and switches the language', async () => {
    await renderSignedIn();
    await userEvent.click(screen.getAllByRole('button', { name: 'Theme: System' })[0] as HTMLElement);
    expect(screen.getAllByRole('button', { name: 'Theme: Light' }).length).toBeGreaterThan(0);
    expect(window.localStorage.getItem('ymt.theme')).toBe('light');
    await userEvent.click(screen.getAllByRole('button', { name: 'עב' })[0] as HTMLElement);
    expect(screen.getAllByRole('button', { name: 'EN' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('navigation', { name: 'ניווט ראשי' }).length).toBeGreaterThan(0);
  });

  it('opens the shortcuts from its button', async () => {
    await renderSignedIn();
    await userEvent.click(screen.getAllByRole('button', { name: 'Keyboard shortcuts' })[0] as HTMLElement);
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
  });
});

describe('connection', () => {
  it('says so when the network is gone', async () => {
    await renderSignedIn();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(screen.getByText(/^You are offline\./)).toBeInTheDocument();
    vi.restoreAllMocks();
    // The query library pauses requests while offline, so the next test must start online again.
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.queryByText(/^You are offline\./)).not.toBeInTheDocument();
  });

  it('subscribes to live updates once', async () => {
    await renderSignedIn();
    expect(fakeSupabase.channel).toHaveBeenCalledOnce();
  });
});

// The shell end to end, with a fake Supabase: the sign-in gate, the routes, navigation by mouse and keyboard.

import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/features/auth/api.ts';
import { AuthProvider } from '@/features/auth/index.ts';
import { answerTables, failed, fakeQuery, ok, type FakeAnswer, type FakeQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { App } from './App.tsx';
import { NAV_ITEMS, RENAMED_PATHS, renamedTarget } from './navigation.ts';

vi.mock('@/features/auth/api.ts');

type Table = 'contacts' | 'leads' | 'settings' | 'tasks' | 'drafts' | 'companies' | 'profiles' | 'search_templates' | 'watch_lists' | 'exclusions' | 'offerings' | 'meetings' | 'audit_log';
/** What the rebuilt screens read: nothing yet, except one task of mine. */
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({
  contacts: ok([]), leads: ok([]), settings: ok([]), drafts: ok([], 0), companies: ok([]), profiles: ok([]), search_templates: ok([]), watch_lists: ok([]), exclusions: ok([]),
  offerings: ok([]), meetings: ok([], 0), audit_log: ok([]),
  tasks: ok([{ id: 1, company_id: 7, description: 'Call Dana', assignee_id: 'u1', due_date: '2020-01-01', done: false, is_client_commitment: false,
    company: { id: 7, name: 'Arava' }, assignee: { id: 'u1', display_name: 'Shir' } }]),
  ...changes,
});
type SessionListener = Parameters<typeof authApi.onSessionChange>[0];
let tellSession: SessionListener;

// The screens are loaded lazily. Loading them once up front keeps the first test from waiting on the transform.
beforeAll(async () => {
  await Promise.all([
    import('@/features/today/pages/TodayPage.tsx'), import('@/features/leads/pages/FlowPage.tsx'), import('@/features/leads/pages/LeadPage.tsx'),
    import('@/features/review/pages/ReviewPage.tsx'), import('@/features/templates/pages/TemplatesPage.tsx'),
    import('@/features/templates/pages/TemplatePage.tsx'), import('@/features/lists/pages/ListsPage.tsx'), import('@/features/lists/pages/WatchListPage.tsx'),
    import('@/features/reports/pages/ReportsPage.tsx'), import('@/features/meetings/pages/MeetingsPage.tsx'),
    import('@/features/tasks/pages/TasksPage.tsx'), import('@/features/companies/pages/CompaniesPage.tsx'), import('@/features/outreach/pages/OutreachPage.tsx'), import('@/features/outreach/pages/OutreachSettingsPage.tsx'),
    import('@/features/settings/pages/GeneralSettingsPage.tsx'), import('@/features/settings/pages/PeopleSettingsPage.tsx'),
    import('@/features/settings/pages/AuditSettingsPage.tsx'),
  ]);
});

beforeEach(() => {
  vi.mocked(authApi.onSessionChange).mockImplementation((listener) => {
    tellSession = listener;
    return () => undefined;
  });
  vi.mocked(authApi.fetchProfile).mockResolvedValue({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' });
  vi.mocked(authApi.signOut).mockResolvedValue();
  answers();
  fakeSupabase.rpc.mockResolvedValue({ data: [], error: null });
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

// The first visit to a screen downloads its code (route-level splitting), which can take more than the default second.
const heading = (name: string) => screen.findByRole('heading', { level: 1, name }, { timeout: 5000 });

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
  it('opens on Today, greeting the person, with their leads, tasks and drafts read from Supabase', async () => {
    await renderSignedIn('/');
    expect(await heading('Today')).toBeInTheDocument();
    expect(await screen.findByText(/, Shir$/)).toBeInTheDocument();
    expect(await screen.findByText('Call Dana', undefined, { timeout: 4000 })).toBeInTheDocument();
    const read = new Set(fakeSupabase.from.mock.calls.map(([table]) => table as string));
    for (const table of ['leads', 'settings', 'tasks']) expect(read).toContain(table);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('outreach_queue', { p_statuses: ['pending', 'approved'], p_limit: 300 });
  });

  it('reports what could not be read, with a retry', async () => {
    answers({ leads: failed('permission denied for table leads') });
    await renderSignedIn('/today');
    expect(await screen.findByText('permission denied for table leads', undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Retry' }).length).toBeGreaterThan(0);
  });

  it('opens the rebuilt screens: the lead flow and the companies', async () => {
    const first = await renderSignedIn('/flow');
    expect(await heading('Lead flow')).toBeInTheDocument();
    expect(await screen.findByText('No companies in the flow yet', undefined, { timeout: 4000 })).toBeInTheDocument();
    first.unmount();
    await renderSignedIn('/companies');
    expect(await heading('Companies')).toBeInTheDocument();
    expect(await screen.findByText('No companies yet', undefined, { timeout: 4000 })).toBeInTheDocument();
  });

  it('opens the page of a lead', async () => {
    answers({ leads: ok(null) });
    await renderSignedIn('/leads/12');
    expect(await heading('Lead not found')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Lead flow' })[0]).toHaveAttribute('aria-current', 'page');
  });

  it.each([
    ['/approvals', 'Outreach'],
    ['/conversations/c7', 'Outreach'],
    ['/calendar', 'Meetings'],
    ['/research', 'Review'],
    ['/research/cards/card-1', 'Lead not found'],
    ['/research/mandates', 'Search templates'],
    ['/research/blocked', 'Lists'],
    ['/reports/outreach', 'Reports'],
    ['/clients/new', 'Companies'],
    ['/deals', 'Lead flow'],
    ['/deals/12', 'Lead flow'],
  ])('the old address %s leads to %s', async (path, title) => {
    await renderSignedIn(path);
    expect(await heading(title)).toBeInTheDocument();
  }, 15_000);

  it('carries the record of an old address into the new one', () => {
    expect(renamedTarget(RENAMED_PATHS['/research/cards/:id'] ?? '', { id: 'card-1' })).toBe('/leads/card-1');
    expect(renamedTarget(RENAMED_PATHS['/conversations/:contactId'] ?? '', { contactId: 'c 7' })).toBe('/outreach?view=followups&person=c%207');
    expect(renamedTarget(RENAMED_PATHS['/meetings/:id/complete'] ?? '', {})).toBe('/meetings?meeting=');
    // The id of a deal is not the id of its lead: an old deal address goes to the flow.
    expect(RENAMED_PATHS['/deals/*']).toBe('/flow');
  });

  it.each([
    ['/outreach', 'Outreach'],
    ['/outreach?view=send', 'Outreach'],
    ['/settings', 'General'],
    ['/settings/outreach', 'Outreach settings'],
    ['/settings/agent', 'My agent'],
  ])('opens the rebuilt outreach screen %s', async (path, title) => {
    await renderSignedIn(path);
    expect(await heading(title)).toBeInTheDocument();
  }, 15_000);

  it.each([
    ['/settings/general', 'General'],
    ['/settings/people', 'People'],
    ['/settings/audit', 'Audit log'],
  ])('opens the settings section %s', async (path, title) => {
    await renderSignedIn(path);
    expect(await heading(title)).toBeInTheDocument();
  }, 15_000);

  it('an unknown settings section says the page does not exist', async () => {
    await renderSignedIn('/settings/nothing-here');
    expect(await heading('This page does not exist')).toBeInTheDocument();
  });

  it.each([
    ['/search', 'Search templates'],
    ['/search/new', 'New template'],
    ['/lists', 'Lists'],
    ['/reports', 'Reports'],
  ])('opens the rebuilt research screen %s', async (path, title) => {
    await renderSignedIn(path);
    expect(await heading(title)).toBeInTheDocument();
  }, 15_000);

  it.each([
    ['/search/t-1', 'Template not found'],
    ['/lists/watch/w-1', 'Watch list not found'],
  ])('a record page %s with a broken address says it is not there', async (path, title) => {
    await renderSignedIn(path);
    expect(await heading(title)).toBeInTheDocument();
  });

  it('an unknown address says the page does not exist, with the way to Today', async () => {
    await renderSignedIn('/no/such/screen');
    expect(await heading('This page does not exist')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/today');
  });
});

describe('navigation', () => {
  it('lists the screens under their groups, in the new vocabulary', async () => {
    answers({ tasks: ok([]) });
    await renderSignedIn();
    const sidebar = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(sidebar).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Today', 'Review', 'Lead flow', 'Outreach', 'Meetings', 'Call preparation', 'Tasks', 'Companies', 'Search templates', 'Lists', 'Reports',
    ]);
    expect(['Work', 'Research'].every((group) => within(sidebar).queryByText(group))).toBe(true);
    expect(within(screen.getByRole('navigation', { name: 'Main screens' })).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Today', 'Review', 'Lead flow', 'Outreach',
    ]);
  });

  it('marks the current screen and moves on a click', async () => {
    await renderSignedIn('/today');
    const [review] = screen.getAllByRole('link', { name: 'Review' });
    if (!review) throw new Error('no Review link');
    expect(screen.getAllByRole('link', { name: 'Today' })[0]).toHaveAttribute('aria-current', 'page');
    await userEvent.click(review);
    expect(await heading('Review')).toBeInTheDocument();
    expect(review).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the destination marked on the pages below it', async () => {
    await renderSignedIn('/leads/card-1');
    expect(screen.getAllByRole('link', { name: 'Lead flow' })[0]).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('link', { name: 'Today' })[0]).not.toHaveAttribute('aria-current');
  });

  it('shows no badges while nothing is counted', async () => {
    await renderSignedIn();
    expect(screen.queryByLabelText(/waiting$/)).not.toBeInTheDocument();
  });

  it('counts the leads waiting for my review on the Review badge', async () => {
    const waiting = (id: number, excluded: { kind: string }[] = []) => ({ id, company: { excluded } });
    const count = fakeQuery(ok([waiting(1), waiting(2), waiting(3), waiting(4, [{ kind: 'company' }])]));
    answers();
    const others = fakeSupabase.from.getMockImplementation() as (table: string) => FakeQuery;
    fakeSupabase.from.mockImplementation((table: string) => {
      const query = others(table);
      // Only the badge's own read gets the four leads; the lead flow reads the same table.
      if (table === 'leads') query.select = (columns) => (String(columns).startsWith('id, company:companies(excluded') ? count : query);
      return query;
    });
    await renderSignedIn();
    expect((await screen.findAllByLabelText('3 waiting')).length).toBeGreaterThan(0);
    expect(count.calls).toContainEqual(['in', 'status', ['needs_review', 'manual_assignment']]);
    expect(count.calls).toContainEqual(['or', 'owner_id.eq.u1,owner_id.is.null']);
  });

  it('counts the drafts waiting for me to approve or send on the Outreach badge', async () => {
    const mine = { lead_owner_id: 'u1', created_by: 'u2', blockers: [] };
    fakeSupabase.rpc.mockImplementation((name: string) => Promise.resolve({ error: null, data: name !== 'outreach_queue' ? [] : [
      { ...mine, draft_id: 1, status: 'pending' }, { ...mine, draft_id: 2, status: 'approved' }, { ...mine, draft_id: 3, status: 'pending', lead_owner_id: 'u2' },
    ] }));
    await renderSignedIn();
    expect((await screen.findAllByLabelText('2 waiting')).length).toBeGreaterThan(0);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('outreach_queue', { p_statuses: ['pending', 'approved'], p_limit: 300 });
  });

  it('opens the Review screen', async () => {
    await renderSignedIn('/review');
    expect(await heading('Review')).toBeInTheDocument();
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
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
    expect(await heading('General')).toBeInTheDocument();
  });
});

describe('keyboard', () => {
  it('goes to a screen with a "g" sequence', async () => {
    await renderSignedIn();
    await userEvent.keyboard('g,');
    expect(await heading('General')).toBeInTheDocument();
    await userEvent.keyboard('gc');
    expect(await heading('Companies')).toBeInTheDocument();
  });

  it('lists the shortcuts on "?"', async () => {
    await renderSignedIn();
    await userEvent.keyboard('?');
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(dialog).getByText('Lead flow').previousElementSibling).toHaveTextContent('GF');
    expect(within(dialog).getAllByRole('term')).toHaveLength(4 + NAV_ITEMS.length + 6 + 4);
  });

  it('collapses the sidebar to its icon rail with the button or "[", and remembers it', async () => {
    const { unmount } = await renderSignedIn();
    const collapsed = () => document.querySelector('[data-sidebar=collapsed]');
    await userEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(collapsed()).toContainElement(screen.getByRole('main'));
    expect(window.localStorage.getItem('ymt.sidebar')).toBe('collapsed');
    unmount();
    await renderSignedIn();
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('[[');
    expect(collapsed()).toBeNull();
    expect(window.localStorage.getItem('ymt.sidebar')).toBeNull();
  });

  it('opens the palette on Ctrl+K, filters as you type and runs the chosen screen on Enter', async () => {
    await renderSignedIn();
    await userEvent.keyboard('{Control>}k{/Control}');
    const input = screen.getByRole('combobox', { name: 'Search companies, people, leads or a screen…' });
    expect(input).toHaveFocus();
    expect(screen.getAllByRole('option')).toHaveLength(NAV_ITEMS.length + 5);
    await userEvent.type(input, 'lists');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Lists']);
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await heading('Lists')).toBeInTheDocument();
  });

  it('moves through the palette with the arrow keys and says when nothing matches', async () => {
    await renderSignedIn();
    await userEvent.keyboard('/');
    const input = screen.getByRole('combobox');
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Review');
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { selected: true }).id);
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('מעבר לעברית');
    await userEvent.type(input, 'zzz');
    expect(await screen.findByText('Nothing found for “zzz”')).toBeInTheDocument();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Add “zzz” as a company']);
    await userEvent.keyboard('{Enter}');
    expect(within(await screen.findByRole('dialog', { name: 'New company' })).getByRole('textbox', { name: /Name/ })).toHaveValue('zzz');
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

describe('account menu', () => {
  const choose = async (item: string) => {
    await userEvent.click(screen.getAllByRole('button', { name: 'Shir: your account' })[0] as HTMLElement);
    await userEvent.click(screen.getByRole('menuitem', { name: item }));
  };

  it('shows who is signed in and signs out', async () => {
    await renderSignedIn();
    expect(screen.getAllByText('Shir').length).toBeGreaterThan(0);
    await choose('Sign out');
    expect(authApi.signOut).toHaveBeenCalledOnce();
  });

  it('switches the theme and the language', async () => {
    await renderSignedIn();
    await choose('Switch to dark theme');
    expect(window.localStorage.getItem('ymt.theme')).toBe('dark');
    await choose('עברית');
    expect(screen.getAllByRole('navigation', { name: 'ניווט ראשי' }).length).toBeGreaterThan(0);
  });

  it('opens the keyboard shortcuts', async () => {
    await renderSignedIn();
    await choose('Keyboard shortcuts');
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

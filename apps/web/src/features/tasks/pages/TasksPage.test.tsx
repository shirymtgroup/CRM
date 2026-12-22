import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { createTestQueryClient } from '@/test/TestProviders.tsx';
import { renderWithProviders } from '@/test/render.tsx';
import type { TaskWithCompany } from '../api.ts';
import { TasksPage } from './TasksPage.tsx';

const SHIR = { id: 'u1', display_name: 'Shir' };
const DANA = { id: 'u2', display_name: 'Dana' };
vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const task = (id: number, description: string, due_date: string | null, changes: Partial<TaskWithCompany> = {}): TaskWithCompany => ({
  id, description, due_date, done: false, company_id: 7, lead_id: null, meeting_id: null, assignee_id: 'u1', is_client_commitment: false, via_agent: false,
  created_at: '2026-12-01T00:00:00Z', company: { id: 7, name: 'AquaPure' }, lead: null, assignee: SHIR, ...changes,
});
const TASKS = [
  task(1, 'Send the deck', '2026-12-08'), task(2, 'Call Noa', '2026-12-10', { lead_id: 12, lead: { id: 12, business_need: 'A distributor' } }),
  task(3, 'Think about pricing', null, { company: { id: 8, name: 'Blue River' } }),
];

type Table = 'tasks' | 'profiles' | 'companies';
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({ tasks: ok(TASKS), profiles: ok([DANA, SHIR]), companies: ok([]), ...changes });
const renderPage = (route = '/tasks') => renderWithProviders(<TasksPage />, { route });
const group = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('TasksPage', () => {
  it('lists my open tasks by when they are due, those without a date last', async () => {
    const { tasks } = answers();
    renderPage();
    expect(await screen.findByText('Send the deck')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Overdue', 'Today', 'No date']);
    expect(group('Overdue').getByText('Send the deck')).toBeInTheDocument();
    expect(group('Today').getByRole('link', { name: 'A distributor' })).toHaveAttribute('href', '/leads/12');
    expect(group('No date').getByRole('link', { name: 'Blue River' })).toHaveAttribute('href', '/companies/8');
    expect(tasks[0]?.calls).toContainEqual(['eq', 'assignee_id', 'u1']);
  });

  it('ticking a task takes it off the list at once; Undo brings it back', async () => {
    const { tasks } = answers();
    renderPage();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Mark as done: Send the deck' }));
    expect(screen.queryByText('Send the deck')).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Send the deck')).toBeInTheDocument();
    const updates = tasks.filter((query) => query.argsOf('update')).map((query) => query.argsOf('update')?.[0]);
    expect(updates).toEqual([{ done: true }, { done: false }]);
  });

  it('shows a ticked task again when someone else opened it since', async () => {
    const queryClient = createTestQueryClient();
    answers();
    renderWithProviders(<TasksPage />, { route: '/tasks', queryClient });
    const box = await screen.findByRole('checkbox', { name: 'Mark as done: Send the deck' });
    answers({ tasks: ok(TASKS.slice(1)) });
    await userEvent.click(box);
    await screen.findByText('The task is done');
    expect(screen.queryByText('Send the deck')).not.toBeInTheDocument();
    answers();
    vi.setSystemTime(new Date('2026-12-10T09:05:00Z'));
    await act(() => queryClient.invalidateQueries({ queryKey: ['tasks'] }));
    expect(await screen.findByText('Send the deck')).toBeInTheDocument();
  });

  it('puts a task back when the change is refused', async () => {
    answers();
    renderPage();
    const box = await screen.findByRole('checkbox', { name: 'Mark as done: Send the deck' });
    answers({ tasks: failed('permission denied') });
    await userEvent.click(box);
    expect(await screen.findByText('The change was not saved. Try again.')).toBeInTheDocument();
    expect(screen.getByText('Send the deck')).toBeInTheDocument();
  });

  it('postpones a task from its row, and offers Undo', async () => {
    const { tasks } = answers();
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Move the date: Send the deck' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Tomorrow' }));
    expect(await screen.findByText('Moved to 11 Dec')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(tasks.filter((query) => query.argsOf('update')).map((query) => query.argsOf('update')?.[0]))
      .toEqual([{ due_date: '2026-12-11' }, { due_date: '2026-12-08' }]));
  });

  it("shows everyone's tasks, one person's, and what clients owe us", async () => {
    const { tasks } = answers({ tasks: ok([TASKS[0], task(9, 'Book the hall', '2026-12-10', { assignee_id: 'u2', assignee: DANA })]) });
    renderPage();
    await screen.findByText('Send the deck');
    await userEvent.click(screen.getByRole('radio', { name: 'Everyone' }));
    expect(await screen.findByText('Dana')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Person' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Dana' }));
    expect(screen.queryByText('Send the deck')).not.toBeInTheDocument();
    expect(screen.getByText('Book the hall')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Client owes' }));
    await waitFor(() => expect(tasks.at(-1)?.calls).toContainEqual(['eq', 'is_client_commitment', true]));
  });

  it('searches the task, its company and its lead', async () => {
    answers();
    renderPage();
    await screen.findByText('Send the deck');
    const search = screen.getByRole('searchbox', { name: 'Search tasks' });
    await userEvent.type(search, 'distrib');
    expect(screen.queryByText('Send the deck')).not.toBeInTheDocument();
    expect(screen.getByText('Call Noa')).toBeInTheDocument();
    await userEvent.type(search, 'xyz');
    expect(screen.getByText('No task matches this search')).toBeInTheDocument();
  });

  it('edits a task in its dialog', async () => {
    const { tasks } = answers();
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit the task: Send the deck' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Edit task' }));
    const description = dialog.getByRole('textbox', { name: /What needs doing/ });
    await userEvent.clear(description);
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    expect(dialog.getByText('This field is required')).toBeInTheDocument();
    await userEvent.type(description, 'Send the new deck');
    await dialog.findByRole('option', { name: 'Dana' });
    await userEvent.selectOptions(dialog.getByRole('combobox', { name: /Assignee/ }), 'Dana');
    await userEvent.click(dialog.getByRole('button', { name: 'In a week' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(tasks.find((query) => query.argsOf('update'))?.argsOf('update')).toEqual([
      { description: 'Send the new deck', assignee_id: 'u2', due_date: '2026-12-17', is_client_commitment: false }]);
  });

  it('opens a new task from the address and saves it for a company found by name', async () => {
    const { tasks, companies } = answers({ companies: ok([{ id: 8, name: 'Blue River' }]) });
    renderPage('/tasks?new=1');
    const dialog = within(await screen.findByRole('dialog', { name: 'New task' }));
    await userEvent.type(dialog.getByRole('textbox', { name: /Company/ }), 'blue');
    await userEvent.click(await dialog.findByRole('button', { name: 'Blue River' }));
    expect(companies[0]?.calls).toContainEqual(['ilike', 'name', '%blue%']);
    await userEvent.type(dialog.getByRole('textbox', { name: /What needs doing/ }), 'Ask for the brief');
    await userEvent.click(dialog.getByRole('checkbox', { name: /The client owes us this/ }));
    await userEvent.click(dialog.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(tasks.find((query) => query.argsOf('insert'))?.argsOf('insert')).toEqual([
      { company_id: 8, lead_id: null, description: 'Ask for the brief', assignee_id: 'u1', due_date: null, is_client_commitment: true }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens a new task with N, says when there is nothing, and shows a failed read', async () => {
    answers({ tasks: ok([]) });
    renderPage();
    expect(await screen.findByText('Nothing on your list')).toBeInTheDocument();
    await userEvent.keyboard('n');
    expect(screen.getByRole('dialog', { name: 'New task' })).toBeInTheDocument();
  });

  it('shows why the list could not be read', async () => {
    answers({ tasks: failed('no connection') });
    renderPage();
    expect(await screen.findByText('no connection')).toBeInTheDocument();
  });
});

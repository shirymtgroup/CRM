import { describe, expect, it } from 'vitest';
import { todayUtc } from '@/shared/lib/days.ts';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import {
  clientCommitmentsQuery, companyTasksQuery, createTask, deleteTask, doneTasksQuery, isOverdue, markTasksDone, openTasksQuery, peopleQuery,
  setTaskDone, setTaskDueDate, updateTask,
} from './api.ts';

const task = { id: 4, company_id: 7, description: 'Send the brief', assignee_id: 'u1', due_date: '2026-12-08', done: false };
const COLUMNS = '*, company:companies(id, name), lead:leads(id, business_need), assignee:profiles(id, display_name)';
const BY_DUE_DATE = [['order', 'due_date', { ascending: true, nullsFirst: false }], ['order', 'id']];

describe('dates', () => {
  it('today is the UTC date', () => {
    expect(todayUtc(new Date('2026-12-09T23:30:00.000Z'))).toBe('2026-12-09');
    expect(todayUtc(new Date('2026-12-10T01:30:00+03:00'))).toBe('2026-12-09');
  });

  it('a task is overdue when it is open and due before today (R-TASK-06)', () => {
    expect(isOverdue({ due_date: '2026-12-08', done: false }, '2026-12-09')).toBe(true);
    expect(isOverdue({ due_date: '2026-12-09', done: false }, '2026-12-09')).toBe(false);
    expect(isOverdue({ due_date: '2026-12-08', done: true }, '2026-12-09')).toBe(false);
    expect(isOverdue({ due_date: null, done: false }, '2026-12-09')).toBe(false);
  });
});

describe('openTasksQuery', () => {
  it('lists every open task with its company, earliest due date first, no date last (R-TASK-03)', async () => {
    const { tasks } = answerTables({ tasks: ok([task]) });
    const options = openTasksQuery();
    expect(options.queryKey).toEqual(['tasks', 'open', { assigneeId: null }]);
    await expect(runQuery(options)).resolves.toEqual([task]);
    expect(tasks[0]?.calls).toEqual([['select', COLUMNS], ['eq', 'done', false], ...BY_DUE_DATE, ['limit', 500]]);
  });

  it('"mine" matches the assignee by profile and leaves out client commitments (R-TASK-05)', async () => {
    const { tasks } = answerTables({ tasks: ok([]) });
    const options = openTasksQuery({ assigneeId: 'u1' });
    expect(options.queryKey).toEqual(['tasks', 'open', { assigneeId: 'u1' }]);
    await runQuery(options);
    expect(tasks[0]?.calls).toEqual([
      ['select', COLUMNS], ['eq', 'done', false], ['eq', 'assignee_id', 'u1'],
      ['eq', 'is_client_commitment', false], ...BY_DUE_DATE, ['limit', 500],
    ]);
  });
});

describe('the other lists', () => {
  it('what clients owe us: open commitments of anyone, by due date', async () => {
    const { tasks } = answerTables({ tasks: ok([task]) });
    await expect(runQuery(clientCommitmentsQuery())).resolves.toEqual([task]);
    expect(tasks[0]?.calls).toEqual([['select', COLUMNS], ['eq', 'done', false], ['eq', 'is_client_commitment', true], ...BY_DUE_DATE, ['limit', 500]]);
  });

  it('the newest done tasks', async () => {
    const { tasks } = answerTables({ tasks: ok([]) });
    await runQuery(doneTasksQuery());
    expect(tasks[0]?.calls).toEqual([['select', COLUMNS], ['eq', 'done', true], ['order', 'id', { ascending: false }], ['limit', 100]]);
  });
});

describe('updateTask', () => {
  it('saves only what changed, with the description trimmed', async () => {
    const { tasks } = answerTables({ tasks: ok(task) });
    await updateTask(4, { description: ' Send it ', due_date: null });
    await updateTask(4, { assignee_id: 'u2' });
    expect(tasks[0]?.calls).toEqual([['update', { description: 'Send it', due_date: null }], ['eq', 'id', 4], ['select'], ['single']]);
    expect(tasks[1]?.argsOf('update')).toEqual([{ assignee_id: 'u2' }]);
  });
});

describe('companyTasksQuery', () => {
  it("lists a company's tasks: open first, then by due date", async () => {
    const { tasks } = answerTables({ tasks: ok([task]) });
    const options = companyTasksQuery(7);
    expect(options.queryKey).toEqual(['tasks', 'company', 7]);
    await runQuery(options);
    expect(tasks[0]?.calls).toEqual([['select', '*, assignee:profiles(id, display_name)'], ['eq', 'company_id', 7], ['order', 'done'], ...BY_DUE_DATE]);
  });
});

describe('peopleQuery', () => {
  it('lists the people a task can be given to, by name', async () => {
    const { profiles } = answerTables({ profiles: ok([{ id: 'u1', display_name: 'Shir' }]) });
    const options = peopleQuery();
    expect(options.queryKey).toEqual(['profiles', 'list']);
    await expect(runQuery(options)).resolves.toEqual([{ id: 'u1', display_name: 'Shir' }]);
    expect(profiles[0]?.calls).toEqual([['select', 'id, display_name'], ['order', 'display_name']]);
  });
});

describe('writing tasks', () => {
  it('creates a task for a company, trimmed, without a date and not a client commitment by default', async () => {
    const { tasks } = answerTables({ tasks: ok(task) });
    await expect(createTask({ company_id: 7, description: ' Send the brief ', assignee_id: 'u1' })).resolves.toEqual(task);
    await createTask({ company_id: 7, lead_id: 3, description: 'Sign', assignee_id: 'u2', due_date: '2026-12-20', is_client_commitment: true });
    expect(tasks.map((query) => query.calls[0])).toEqual([
      ['insert', { company_id: 7, lead_id: null, description: 'Send the brief', assignee_id: 'u1', due_date: null, is_client_commitment: false }],
      ['insert', { company_id: 7, lead_id: 3, description: 'Sign', assignee_id: 'u2', due_date: '2026-12-20', is_client_commitment: true }],
    ]);
  });

  it('sets and clears the due date, marks done and undone, and deletes, each by id', async () => {
    const { tasks } = answerTables({ tasks: ok(task) });
    await setTaskDueDate(4, '2026-12-15');
    await setTaskDueDate(4, null);
    await setTaskDone(4, true);
    await setTaskDone(4, false);
    await deleteTask(4);
    expect(tasks.map((query) => query.calls.slice(0, 2))).toEqual([
      [['update', { due_date: '2026-12-15' }], ['eq', 'id', 4]],
      [['update', { due_date: null }], ['eq', 'id', 4]],
      [['update', { done: true }], ['eq', 'id', 4]],
      [['update', { done: false }], ['eq', 'id', 4]],
      [['delete'], ['eq', 'id', 4]],
    ]);
  });

  it('marks several tasks done in one call of complete_tasks and says how many it took', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: 3, error: null });
    await expect(markTasksDone([4, 5, 6, 5])).resolves.toBe(3);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('complete_tasks', { p_ids: [4, 5, 6] });
    fakeSupabase.rpc.mockClear();
    await expect(markTasksDone([])).resolves.toBe(0);
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
  });

  it('throws what the database refuses', async () => {
    answerTables({ tasks: failed('violates check constraint "tasks_text_limits"') });
    await expect(createTask({ company_id: 7, description: '', assignee_id: 'u1' })).rejects.toThrow('tasks_text_limits');
    await expect(setTaskDone(4, true)).rejects.toThrow('tasks_text_limits');
    await expect(setTaskDueDate(4, null)).rejects.toThrow('tasks_text_limits');
    await expect(deleteTask(4)).rejects.toThrow('tasks_text_limits');
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Some of the chosen tasks were not found; nothing was changed.' } });
    await expect(markTasksDone([4])).rejects.toThrow('nothing was changed');
  });
});

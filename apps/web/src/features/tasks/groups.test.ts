import { describe, expect, it } from 'vitest';
import { addDays } from '@/shared/lib/days.ts';
import { dueNow, groupTasks, taskGroupOf } from './groups.ts';

const TODAY = '2026-12-14';
const due = (due_date: string | null) => ({ due_date });

describe('task groups', () => {
  it('adds days over a month and a year', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it.each([
    ['2026-12-13', 'overdue'], ['2026-12-14', 'today'], ['2026-12-15', 'week'], ['2026-12-21', 'week'], ['2026-12-22', 'later'], [null, 'none'],
  ])('a task due %s is in "%s"', (day, group) => {
    expect(taskGroupOf(due(day), TODAY)).toBe(group);
  });

  it('gives only the groups that have tasks, in order', () => {
    const tasks = [due(null), due('2026-12-30'), due('2026-12-01'), due('2026-12-02')];
    expect(groupTasks(tasks, TODAY)).toEqual([
      { group: 'overdue', tasks: [tasks[2], tasks[3]] }, { group: 'later', tasks: [tasks[1]] }, { group: 'none', tasks: [tasks[0]] },
    ]);
  });

  it('counts what is due today or late', () => {
    expect(dueNow([due('2026-12-13'), due('2026-12-14'), due('2026-12-15'), due(null)], TODAY)).toBe(2);
  });
});

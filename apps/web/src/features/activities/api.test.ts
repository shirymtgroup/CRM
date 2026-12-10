import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { companyTimelineQuery, leadTimelineQuery, logActivity } from './api.ts';

const SELECT = ['select', '*, contact:contacts(id, full_name), user:profiles(id, display_name)'];
const NEWEST_FIRST = [['order', 'occurred_at', { ascending: false }], ['order', 'id', { ascending: false }], ['limit', 200]];

afterEach(() => vi.useRealTimers());

describe('timelines', () => {
  it("reads a company's timeline, newest first, with the contact and the writer", async () => {
    const entry = { id: 1, company_id: 7, summary: 'Called', contact: { id: 5, full_name: 'Dana' }, user: null };
    const { activities } = answerTables({ activities: ok([entry]) });
    const options = companyTimelineQuery(7);
    expect(options.queryKey).toEqual(['activities', 'company', 7]);
    await expect(runQuery(options)).resolves.toEqual([entry]);
    expect(activities[0]?.calls).toEqual([SELECT, ['eq', 'company_id', 7], ...NEWEST_FIRST]);
  });

  it("reads one lead's timeline the same way", async () => {
    const { activities } = answerTables({ activities: ok([]) });
    const options = leadTimelineQuery(12);
    expect(options.queryKey).toEqual(['activities', 'lead', 12]);
    await runQuery(options);
    expect(activities[0]?.calls).toEqual([SELECT, ['eq', 'lead_id', 12], ...NEWEST_FIRST]);
  });
});

describe('logActivity', () => {
  it('writes the entry with a trimmed summary; "now" when no time is given', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-09T08:00:00.000Z') });
    const { activities } = answerTables({ activities: ok({ id: 1 }) });
    await logActivity({ company_id: 7, channel: 'phone', direction: 'outbound', summary: ' Called Dana ' });
    await logActivity({
      company_id: 7, lead_id: 12, contact_id: 5, channel: 'email', direction: 'inbound', summary: 'Reply', occurred_at: '2026-12-01T10:00:00.000Z',
    });
    expect(activities.map((query) => query.calls[0])).toEqual([
      ['insert', {
        company_id: 7, lead_id: null, contact_id: null, channel: 'phone', direction: 'outbound', summary: 'Called Dana',
        occurred_at: '2026-12-09T08:00:00.000Z',
      }],
      ['insert', {
        company_id: 7, lead_id: 12, contact_id: 5, channel: 'email', direction: 'inbound', summary: 'Reply', occurred_at: '2026-12-01T10:00:00.000Z',
      }],
    ]);
    expect(activities[0]?.calls.slice(1)).toEqual([['select'], ['single']]);
  });

  it('throws what the database refuses', async () => {
    answerTables({ activities: failed('The lead of an activity must belong to the same company.') });
    await expect(logActivity({ company_id: 7, lead_id: 99, channel: 'note', direction: 'internal', summary: 'x' }))
      .rejects.toThrow('must belong to the same company');
  });
});

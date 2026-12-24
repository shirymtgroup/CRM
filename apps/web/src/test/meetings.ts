// Meeting rows as the meetings queries return them (company, lead, person and organiser embedded), for the tests.

import type { MeetingDetail, MeetingItem } from '@/features/meetings/index.ts';
import { fakeQuery, type FakeQuery } from './fakeQuery.ts';
import { fakeSupabase } from './fakeSupabase.ts';

export function meetingRow(changes: Partial<MeetingItem> = {}): MeetingItem {
  return {
    id: 40,
    company_id: 7,
    lead_id: 12,
    contact_id: 5,
    title: 'First call about distribution',
    scheduled_at: '2026-12-11T10:00:00+00:00',
    duration_minutes: 60,
    location: 'https://meet.example.com/abc',
    attendees: 'Noa Levi, Shir',
    attendee_contact_ids: [5],
    attendee_person_ids: ['u1'],
    organizer_id: 'u1',
    status: 'scheduled',
    kind: 'video',
    summary: null,
    decisions: null,
    cancel_reason: null,
    created_at: '2026-12-01T09:00:00+00:00',
    company: { id: 7, name: 'AquaPure Systems' },
    lead: { id: 12, business_need: 'A distributor in India', status: 'open', stage: 'meeting', owner_id: 'u1' },
    contact: { id: 5, full_name: 'Noa Levi', job_title: 'VP Sales' },
    organizer: { id: 'u1', display_name: 'Shir' },
    ...changes,
  };
}

export function meetingDetail(changes: Partial<MeetingDetail> = {}): MeetingDetail {
  return { ...meetingRow(), tasks: [], ...changes };
}

/**
 * Makes the meetings table answer the list for a list query and the one meeting for a detail query (one that ends in
 * maybeSingle). Call it after answerTables, which it wraps.
 */
export function answerMeetings(list: readonly MeetingItem[], detail: MeetingDetail | null = list[0] ? meetingDetail(list[0]) : null): void {
  const before = fakeSupabase.from.getMockImplementation();
  fakeSupabase.from.mockImplementation((table: string) => {
    if (table !== 'meetings') return before?.(table) as FakeQuery;
    const query = fakeQuery({ data: list, error: null });
    query.then = (...handlers) => {
      const single = query.calls.some(([method]) => method === 'maybeSingle');
      return Promise.resolve({ data: single ? detail : list, error: null }).then(...handlers);
    };
    return query;
  });
}

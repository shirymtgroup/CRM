// Leads as the lead-flow board query reads them, for the tests of the screens built on the board.
// The clock of those tests stands at FLOW_NOW.

import type { FlowBoardRow } from '@/features/flow/index.ts';

export const FLOW_NOW = new Date('2026-12-09T10:00:00.000Z');
export const FLOW_SETTINGS = [{ key: 'max_followups', value: '2' }, { key: 'followup_after_days', value: '5' }];

type Company = FlowBoardRow['company'];

/** An open lead of person u1 (Shir) at the first stage, with nothing around it. */
export function flowRow(id: number, name: string, changes: Partial<Omit<FlowBoardRow, 'company'>> = {}, company: Partial<Company> = {}): FlowBoardRow {
  return {
    id, company_id: id + 100, status: 'open', stage: 'approach', owner_id: 'u1', created_at: '2026-11-01T08:00:00+00:00',
    decided_at: '2026-11-02T08:00:00+00:00', replied_at: null, stage_changed_at: '2026-11-02T08:00:00+00:00', closed_at: null, close_reason: null,
    close_note: null, approach_step: null, target_country: 'India', need_type: 'market_entry_distribution', business_need: `A distributor for ${name}`,
    deal_model: 'retainer', expected_value_usd: 10000,
    owner: { display_name: 'Shir' },
    company: { id: id + 100, name, kind: 'company', general_email: null, general_phone: null, contacts: [], meetings: [], tasks: [], outbound: [], excluded: [], ...company },
    drafts: [],
    ...changes,
  };
}

const contact = (id: number, fullName: string): Company['contacts'][number] => ({
  id, full_name: fullName, job_title: 'VP Sales', email: 'person@example.com', phone: null, linkedin_url: null, verified: true, opted_out_at: null,
  status: 'confirmed',
});

const draft = (changes: Partial<FlowBoardRow['drafts'][number]>): FlowBoardRow['drafts'][number] => ({
  id: 30, kind: 'first_approach', status: 'pending', channel: 'email', contact_id: 5, created_at: '2026-12-03T08:00:00+00:00', sent_at: null, ...changes,
});

/**
 * Five leads, one of each kind the screens tell apart:
 * 1 Arava: approved, "write the first message" (mine), with a task that was due on 7 Dec (overdue).
 * 2 Negev: waits for review (mine).
 * 3 Galil: a message went out yesterday; waiting for a reply until 13 Dec.
 * 4 Carmel: closed as won.
 * 5 Sharon: Dana's lead, a draft waits for her approval; target market Japan.
 */
export const FLOW_ROWS: FlowBoardRow[] = [
  flowRow(1, 'Arava', {}, { contacts: [contact(5, 'Dana Levi')], tasks: [{ id: 71, description: 'Call Dana', due_date: '2026-12-07', done: false }] }),
  flowRow(2, 'Negev', { status: 'needs_review', decided_at: null }),
  flowRow(3, 'Galil', { drafts: [draft({ id: 31, status: 'sent', sent_at: '2026-12-08T09:00:00+00:00' })] }, { contacts: [contact(6, 'Itai Golan')] }),
  flowRow(4, 'Carmel', { status: 'won', stage: 'quote', stage_changed_at: '2026-11-20T08:00:00+00:00', closed_at: '2026-12-01T08:00:00+00:00' }),
  flowRow(5, 'Sharon', { owner_id: 'u2', owner: { display_name: 'Dana' }, target_country: 'Japan', drafts: [draft({ id: 32 })] }, { contacts: [contact(7, 'Noa Bar')] }),
];

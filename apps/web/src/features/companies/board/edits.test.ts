import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '@/test/memoryStorage.ts';
import type { CompanyListRow } from '../types.ts';
import { PENDING_TASK_ID, applyEdit, hasSavedNextStep } from './edits.ts';
import { DEFAULT_PREFS, PREFS_KEY, readPrefs } from './prefs.ts';

const LEAD = { id: 41, status: 'open', stage: 'approach', close_reason: null, approach_step: null, owner_id: 'shir', close_note: null, created_at: '2026-12-01' };

function company(extra: Partial<CompanyListRow> = {}): CompanyListRow {
  return {
    id: 1, name: 'A', industry: 'Water', country: 'Israel', website: null, employees_min: null, employees_max: null, revenue_usd_min: null, revenue_usd_max: null,
    is_client: false, origin: 'manual', updated_at: '2026-12-01T00:00:00Z', description: null, notes: null, original_disqualification: null,
    search_template_codes: [], outreach_owner_id: null, reapproach: null, verified_contacts: 0, in_flow: false, main_contact: null, contacts: [], open_leads: 0,
    open_lead_value: 0, last_activity_at: '2026-12-01T00:00:00Z', markets: {}, current_lead: null, board_status: 'no_lead', owner_id: null, next_step: null,
    touches: 0, last_touch_at: null, ...extra,
  };
}

describe('applyEdit', () => {
  it('shows the new status', () => {
    expect(applyEdit(company(), { kind: 'status', status: 'meeting' }, 'me').board_status).toBe('meeting');
  });

  it('moves the owner of the lead and of the company; "unassigned" leaves the lead its owner', () => {
    const withLead = company({ current_lead: LEAD, owner_id: 'shir' });
    expect(applyEdit(withLead, { kind: 'owner', ownerId: 'omer' }, 'me')).toMatchObject({ owner_id: 'omer', outreach_owner_id: 'omer', current_lead: { owner_id: 'omer' } });
    expect(applyEdit(withLead, { kind: 'owner', ownerId: null }, 'me')).toMatchObject({ owner_id: 'shir', outreach_owner_id: null, current_lead: { owner_id: 'shir' } });
    expect(applyEdit(company({ owner_id: 'shir', outreach_owner_id: 'shir' }), { kind: 'owner', ownerId: null }, 'me')).toMatchObject({ owner_id: null, outreach_owner_id: null });
  });

  it('sets company fields, approach-again included', () => {
    expect(applyEdit(company(), { kind: 'fields', changes: { industry: 'Food', reapproach: 'check_first', search_template_codes: ['SH1'] } }, 'me'))
      .toMatchObject({ industry: 'Food', reapproach: 'check_first', search_template_codes: ['SH1'] });
    expect(applyEdit(company({ reapproach: 'approach' }), { kind: 'fields', changes: { reapproach: null } }, 'me').reapproach).toBeNull();
  });

  it('writes the next step into its task, or a pending one for the owner (else me); empty text changes nothing', () => {
    const task = { id: 7, description: 'Old', due_date: '2026-12-24', assignee_id: 'omer' };
    expect(applyEdit(company({ next_step: task }), { kind: 'nextStep', text: ' New ' }, 'me').next_step).toEqual({ ...task, description: 'New' });
    expect(applyEdit(company({ owner_id: 'omer' }), { kind: 'nextStep', text: 'Call' }, 'me').next_step)
      .toEqual({ id: PENDING_TASK_ID, description: 'Call', due_date: null, assignee_id: 'omer' });
    expect(applyEdit(company(), { kind: 'nextStep', text: 'Call' }, 'me').next_step?.assignee_id).toBe('me');
    const row = company({ next_step: task });
    expect(applyEdit(row, { kind: 'nextStep', text: '  ' }, 'me')).toBe(row);
  });

  it('sets the date of an existing next step only, and clears the next step when it is done', () => {
    const task = { id: 7, description: 'Old', due_date: null, assignee_id: 'omer' };
    expect(applyEdit(company({ next_step: task }), { kind: 'nextDate', date: '2026-12-30' }, 'me').next_step?.due_date).toBe('2026-12-30');
    expect(applyEdit(company(), { kind: 'nextDate', date: '2026-12-30' }, 'me').next_step).toBeNull();
    expect(applyEdit(company({ next_step: task }), { kind: 'nextDone' }, 'me').next_step).toBeNull();
  });
});

describe('hasSavedNextStep', () => {
  it('is true only for a next step the database has given an id', () => {
    expect(hasSavedNextStep(company())).toBe(false);
    expect(hasSavedNextStep(company({ next_step: { id: PENDING_TASK_ID, description: 'Call', due_date: null, assignee_id: 'me' } }))).toBe(false);
    expect(hasSavedNextStep(company({ next_step: { id: 7, description: 'Call', due_date: null, assignee_id: 'me' } }))).toBe(true);
  });
});

describe('readPrefs', () => {
  const stored = (value: unknown) => {
    const storage = new MemoryStorage();
    storage.setItem(PREFS_KEY, typeof value === 'string' ? value : JSON.stringify(value));
    return storage;
  };

  it('gives the defaults when nothing or something unreadable is stored', () => {
    expect(readPrefs(new MemoryStorage())).toEqual(DEFAULT_PREFS);
    expect(readPrefs(stored('{not json'))).toEqual(DEFAULT_PREFS);
    expect(readPrefs(stored(42))).toEqual(DEFAULT_PREFS);
    expect(readPrefs(stored(null))).toEqual(DEFAULT_PREFS);
    expect(readPrefs(stored([]))).toEqual(DEFAULT_PREFS);
  });

  it('gives the defaults when the browser refuses storage', () => {
    expect(readPrefs({ getItem: () => { throw new Error('SecurityError'); } })).toEqual(DEFAULT_PREFS);
  });

  it('keeps the known values and drops the rest', () => {
    expect(readPrefs(stored({ groupBy: 'owner', sort: { key: 'next_date', direction: 'desc' }, collapsed: ['status:won', 3], hideClosed: true })))
      .toEqual({ groupBy: 'owner', sort: { key: 'next_date', direction: 'desc' }, collapsed: ['status:won'], hideClosed: true });
    expect(readPrefs(stored({ groupBy: 'colour', sort: { key: 'size' }, collapsed: 'all', hideClosed: 'yes' }))).toEqual(DEFAULT_PREFS);
    expect(readPrefs(stored({ sort: { key: 'owner', direction: 'up' } })).sort).toEqual({ key: 'owner', direction: 'asc' });
  });
});

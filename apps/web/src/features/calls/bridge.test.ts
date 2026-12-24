import { describe, expect, it } from 'vitest';
import type { CallPrep, CallPrepContact } from './api.ts';
import { BRIDGE_VERSION, MAX_TOOL_BYTES, contactCorrection, isHeldNow, meetingMessage, openMessage, readMessage, toolProblem } from './bridge.ts';

const contact = (id: number, extra: Partial<CallPrepContact> = {}): CallPrepContact => ({
  id, full_name: `Person ${id}`, job_title: 'CEO', email: null, phone: null, status: 'confirmed', verified: false, lead_id: null, opted_out_at: null,
  preferred_language: 'en', ...extra,
});

function prep(extra: Partial<CallPrep> = {}, contacts: CallPrepContact[] = []): CallPrep {
  return {
    id: 1, company_id: 2, lead_id: 3, meeting_id: null, meeting: null, previous: null, last_channel: null, state: {}, summarised_at: null, updated_by: null, created_at: '', updated_at: '',
    company: { id: 2, name: 'Arava', sector: 'agri_food', country: 'Israel', employees_min: 50, employees_max: null, revenue_usd_min: 1, revenue_usd_max: 9, industry: 'Irrigation', description: 'Drip lines',
      notes: null, brief: {}, contacts },
    lead: { id: 3, business_need: 'A distributor', reason_to_act: 'New product', target_country: 'India', service_code: 'GL-6', proposed_service: null },
    ...extra,
  };
}

describe('readMessage', () => {
  it('reads the messages of the frame and the tool, and nothing else', () => {
    expect(readMessage({ ymt: 'frame', type: 'ready' })).toEqual({ type: 'frameReady' });
    expect(readMessage({ ymt: 'call', type: 'ready' })).toEqual({ type: 'toolReady' });
    expect(readMessage({ ymt: 'call', type: 'state', state: { slide: 2, gone: undefined } })).toEqual({ type: 'state', state: { slide: 2 } });
    for (const other of [null, 'x', [], {}, { ymt: 'call', type: 'state', state: [] }, { ymt: 'call', type: 'other', state: {} }, { ymt: 'call', type: 'summary', state: {}, text: ' ' }]) {
      expect(readMessage(other)).toBeNull();
    }
  });

  it('cuts a summary to what the timeline takes', () => {
    const message = readMessage({ ymt: 'call', type: 'summary', state: {}, mode: 'phone', text: 'x'.repeat(6000) });
    expect(message).toMatchObject({ type: 'summary', phone: true, text: 'x'.repeat(5000) });
  });
});

describe('the card and the call', () => {
  const NOW = new Date('2026-12-24T10:00:00Z');
  const outcome = (value: unknown) => {
    const message = readMessage({ ymt: 'call', type: 'summary', state: {}, text: 'x', outcome: value }, NOW);
    return message?.type === 'summary' ? message.outcome : undefined;
  };

  it('R-CALL-08: reads what was agreed, and a meeting only with a time still ahead', () => {
    expect(outcome({ kind: 'booked', at: '2026-12-28T10:00:00+02:00', format: 'in_person' })).toEqual({ kind: 'booked', at: '2026-12-28T08:00:00.000Z', format: 'in_person' });
    expect(outcome({ kind: 'booked', at: '2026-12-28T10:00:00+02:00', format: 'zoom' })).toMatchObject({ format: 'video' });
    expect(outcome({ kind: 'booked', at: '2026-12-01T10:00:00Z' })).toBeNull();
    expect(outcome({ kind: 'booked', at: '' })).toBeNull();
    expect(outcome({ kind: 'material', at: null })).toEqual({ kind: 'material' });
    expect(outcome({ kind: 'other' })).toBeNull();
    expect(outcome(undefined)).toBeNull();
  });

  const meeting = { id: 4, title: 'First call', kind: 'phone', scheduled_at: '2026-12-24T10:30:00Z', status: 'scheduled' };

  it('R-CALL-08: a summary is the meeting\'s when it has begun or is about to, and is still open', () => {
    expect(isHeldNow(meeting, NOW)).toBe(true);
    expect(isHeldNow({ ...meeting, scheduled_at: '2026-12-22T10:30:00Z' }, NOW)).toBe(true);
    expect(isHeldNow({ ...meeting, scheduled_at: '2026-12-25T10:30:00Z' }, NOW)).toBe(false);
    expect(isHeldNow({ ...meeting, status: 'done' }, NOW)).toBe(false);
    expect(isHeldNow(null, NOW)).toBe(false);
  });

  it('R-CALL-07: tells the tool about the meeting on the card', () => {
    expect(meetingMessage(meeting)).toEqual({ ymt: 'crm', type: 'meeting', meeting: { id: 4, title: 'First call', kind: 'phone', at: '2026-12-24T10:30:00Z' } });
    expect(meetingMessage(null)).toMatchObject({ meeting: null });
  });
});

describe('toolProblem', () => {
  it('R-CALL-01: takes a connected HTML file of up to 3 MB', () => {
    const page = `<script>const CRM_BRIDGE = '${BRIDGE_VERSION}'</script>`;
    expect(toolProblem({ name: 'tool.html', size: 100 }, page)).toBeNull();
    expect(toolProblem({ name: 'tool.pdf', size: 100 }, page)).toBe('type');
    expect(toolProblem({ name: 'tool.html', size: 0 }, '')).toBe('empty');
    expect(toolProblem({ name: 'tool.html', size: MAX_TOOL_BYTES + 1 }, page)).toBe('tooLarge');
    expect(toolProblem({ name: 'tool.html', size: 100 }, '<p>version 2</p>')).toBe('notConnected');
  });
});

describe('openMessage', () => {
  it('R-CALL-04: a new preparation starts from the company, its lead and the likely person', () => {
    const people = [contact(1), contact(2, { verified: true }), contact(3, { lead_id: 3, preferred_language: 'he' }), contact(4, { lead_id: 3, verified: true, opted_out_at: 'x' }),
      contact(5, { lead_id: 3, verified: true, status: 'suggested' })];
    expect(openMessage(prep({}, people), 'Shir')).toMatchObject({
      state: null, company: { name: 'Arava', sector: 'agri_food', revenue_usd: 9, employees: 50 }, contact: { name: 'Person 3' }, language: 'he',
      target_country: 'India', service_code: 'GL-6', notes: 'A distributor\nNew product', caller: 'Shir',
    });
  });

  it('R-CALL-04: the person the meeting is with comes first, unless they opted out', () => {
    const people = [contact(1, { lead_id: 3, verified: true }), contact(2), contact(5), contact(6, { opted_out_at: 'x' })];
    const withPeople = (...ids: number[]) => openMessage(prep({ meeting_id: 4, meeting: { attendee_contact_ids: ids } }, people), 'Shir');
    expect(withPeople(5, 2)).toMatchObject({ contact: { name: 'Person 5', attending: true } });
    expect(withPeople(6, 2)).toMatchObject({ contact: { name: 'Person 2', attending: true } });
    expect(withPeople(6)).toMatchObject({ contact: { name: 'Person 1', attending: false } });
    expect(withPeople()).toMatchObject({ contact: { name: 'Person 1', attending: false } });
  });

  it('works without a lead and without people', () => {
    expect(openMessage(prep({ lead: null, lead_id: null }), 'Shir')).toMatchObject({ contact: null, language: null, target_country: null, notes: '' });
  });

  it('a preparation already begun opens as it was left, with the card as it is now', () => {
    const begun = prep({ state: { slide: 4 }, summarised_at: 'x' }, [contact(1)]);
    expect(openMessage(begun, 'Shir')).toMatchObject({ state: { slide: 4 }, summarised: true, contact: { name: 'Person 1' } });
  });

  it('tells what the CRM knows, the brief before the description', () => {
    const base = prep({ last_channel: 'email' });
    expect(openMessage(base, 'Shir')).toMatchObject({ last_channel: 'email', known: { need: 'A distributor', industry: 'Irrigation', about: 'Drip lines' } });
    expect(openMessage({ ...base, company: { ...base.company, brief: { about: 'Makes drip lines' } } }, 'Shir')).toMatchObject({ known: { about: 'Makes drip lines' } });
  });
});

describe('contactCorrection', () => {
  const card = prep({}, [contact(1, { phone: '+972-1' })]);
  const person = { name: 'Person 1', role: '', phone: '', email: '' };

  it('R-CALL-09: finds what the call corrected, and never an empty part', () => {
    expect(contactCorrection(card, { ...person, phone: '+972-2', email: 'a@b.example', role: 'CEO' })).toEqual({ id: 1, name: 'Person 1', changes: { phone: '+972-2', email: 'a@b.example' } });
    expect(contactCorrection(card, person)).toBeNull();
    expect(contactCorrection(card, { ...person, name: 'Someone else', phone: '1' })).toBeNull();
    expect(contactCorrection(card, null)).toBeNull();
  });

  it('reads the person of a summary', () => {
    const summary = (value: unknown) => readMessage({ ymt: 'call', type: 'summary', state: {}, text: 'x', person: value });
    expect(summary({ name: ' Noa ', phone: 5 })).toMatchObject({ person: { name: 'Noa', role: '', phone: '', email: '' } });
    expect(summary(undefined)).toMatchObject({ person: null });
  });
});

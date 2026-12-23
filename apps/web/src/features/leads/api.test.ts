import { describe, expect, it } from 'vitest';
import { leadStageLabel } from '@/features/flow/index.ts';
import { daysSince } from '@/shared/lib/days.ts';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import {
  assignLead, closeLead, createLead, decideLead, fetchLeadsWithEvidence, leadDetailQuery, leadEvidenceQuery, markLeadOpened, offeringsQuery, reopenLead,
  recordLeadReply, setLeadStage, setLeadStep, textList, updateLead,
} from './api.ts';
import { closeReasonLabel, dealModelLabel, leadStatusLabel, needTypeLabel } from './labels.ts';

const lead = { id: 3, company_id: 7, status: 'open', stage: 'approach', business_need: 'A distributor in Japan' };

describe('leadDetailQuery', () => {
  it('reads one lead with its company, owner and drafts', async () => {
    const { leads } = answerTables({ leads: ok(lead) });
    const options = leadDetailQuery(3);
    expect(options.queryKey).toEqual(['leads', 'detail', 3]);
    await expect(runQuery(options)).resolves.toEqual(lead);
    const select = String(leads[0]?.argsOf('select')?.[0]);
    for (const part of ['company:companies(id, name, kind, industry, country, is_client)', 'owner:profiles!leads_owner_id_fkey(id, display_name)', 'drafts(id, kind, status, sent_at)']) {
      expect(select).toContain(part);
    }
    expect(leads[0]?.calls.slice(1)).toEqual([['eq', 'id', 3], ['maybeSingle']]);
  });

  it('is null for a lead that does not exist, and throws what Supabase reports', async () => {
    answerTables({ leads: ok(null) });
    await expect(runQuery(leadDetailQuery(99))).resolves.toBeNull();
    answerTables({ leads: failed('permission denied for table leads') });
    await expect(runQuery(leadDetailQuery(3))).rejects.toThrow('permission denied for table leads');
  });
});

describe('writing leads', () => {
  it('makes a lead by hand: manual, open at the first stage, trimmed, with no value by default', async () => {
    const { leads } = answerTables({ leads: ok(lead) });
    const input = { company_id: 7, business_need: ' A distributor in Japan ', target_country: ' Japan ', need_type: 'sourcing', deal_model: 'commission' } as const;
    await expect(createLead(input)).resolves.toEqual(lead);
    await createLead({ ...input, expected_value_usd: 5000 });
    const base = {
      company_id: 7, origin: 'manual', status: 'open', stage: 'approach', business_need: 'A distributor in Japan', target_country: 'Japan',
      need_type: 'sourcing', deal_model: 'commission',
    };
    expect(leads.map((query) => query.calls)).toEqual([
      [['insert', { ...base, expected_value_usd: 0 }], ['select'], ['single']],
      [['insert', { ...base, expected_value_usd: 5000 }], ['select'], ['single']],
    ]);
  });

  it('updates the fields of a lead by id', async () => {
    const { leads } = answerTables({ leads: ok(lead) });
    await updateLead(3, { expected_value_usd: 9000, deal_model: 'retainer' });
    expect(leads[0]?.calls).toEqual([['update', { expected_value_usd: 9000, deal_model: 'retainer' }], ['eq', 'id', 3], ['select'], ['single']]);
  });

  it('moves an open lead to another stage, and refuses when the lead is not open', async () => {
    const { leads } = answerTables({ leads: ok({ ...lead, stage: 'meeting' }) });
    await expect(setLeadStage(3, 'meeting')).resolves.toMatchObject({ stage: 'meeting' });
    expect(leads[0]?.calls).toEqual([['update', { stage: 'meeting' }], ['eq', 'id', 3], ['eq', 'status', 'open'], ['select'], ['maybeSingle']]);
    answerTables({ leads: ok(null) });
    await expect(setLeadStage(3, 'quote')).rejects.toThrow('Only an open lead');
  });

  it('throws what the database refuses', async () => {
    answerTables({ leads: failed('violates check constraint "leads_expected_value"') });
    await expect(updateLead(3, { expected_value_usd: -1 })).rejects.toThrow('leads_expected_value');
    await expect(createLead({ company_id: 7, business_need: 'x', target_country: 'y', need_type: 'other', deal_model: 'retainer' })).rejects.toThrow('leads_expected_value');
  });
});

describe('closeLead and reopenLead', () => {
  it('closes as lost with the reason, the trimmed note and the "do not suggest" choice', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { ...lead, status: 'lost' }, error: null });
    await expect(closeLead(3, { outcome: 'lost', reason: 'not_interested', note: '  no budget  ', dontSuggest: true })).resolves.toMatchObject({ status: 'lost' });
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('close_lead', {
      p_lead_id: 3, p_outcome: 'lost', p_reason: 'not_interested', p_dont_suggest: true, p_note: 'no budget',
    });
  });

  it('closes as won without a reason, and leaves an empty note out', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { ...lead, status: 'won' }, error: null });
    await closeLead(3, { outcome: 'won', note: '  ' });
    await closeLead(3, { outcome: 'won' });
    expect(fakeSupabase.rpc).toHaveBeenNthCalledWith(1, 'close_lead', { p_lead_id: 3, p_outcome: 'won' });
    expect(fakeSupabase.rpc).toHaveBeenNthCalledWith(2, 'close_lead', { p_lead_id: 3, p_outcome: 'won' });
  });

  it('refuses a note of more than 1000 characters before asking the database', async () => {
    await expect(closeLead(3, { outcome: 'won', note: 'x'.repeat(1001) })).rejects.toThrow('longer than 1000');
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's refusal", async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Only an open lead can be closed.' } });
    await expect(closeLead(3, { outcome: 'won' })).rejects.toThrow('Only an open lead can be closed.');
  });

  it('reopens a closed lead', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: lead, error: null });
    await expect(reopenLead(3)).resolves.toEqual(lead);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('reopen_lead', { p_lead_id: 3 });
  });
});

describe('labels', () => {
  const t = (key: string) => `<${key}>`;

  it('word the known values and show an unknown one as it is', () => {
    expect(leadStageLabel(t, 'quote')).toBe('<leadStage.quote>');
    expect(leadStageLabel(t, 'contract')).toBe('contract');
    expect(leadStatusLabel(t, 'needs_review')).toBe('<leadStatus.needs_review>');
    expect(leadStatusLabel(t, 'accepted')).toBe('accepted');
    expect(dealModelLabel(t, 'retainer')).toBe('<leads.model.retainer>');
    expect(dealModelLabel(t, 'barter')).toBe('barter');
    expect(needTypeLabel(t, 'sourcing')).toBe('<needType.sourcing>');
    expect(needTypeLabel(t, 'magic')).toBe('magic');
    expect(closeReasonLabel(t, 'no_answer')).toBe('<closeReason.no_answer>');
    expect(closeReasonLabel(t, 'bankrupt')).toBe('bankrupt');
  });

  it('counts whole days since a moment, never below zero', () => {
    const now = Date.parse('2026-12-09T12:00:00.000Z');
    expect(daysSince('2026-12-01T13:00:00.000Z', now)).toBe(7);
    expect(daysSince('2026-12-10T00:00:00.000Z', now)).toBe(0);
  });
});

describe('evidence and review decisions', () => {
  const row = { id: 3, flags: ['weak_evidence', 5], unknowns: null, version: { id: 1, version: 2, service_codes: ['IL-1', ''] }, company: { id: 7 } };

  it('reads a lead with its evidence, reading the stored lists as text', async () => {
    const { leads } = answerTables({ leads: ok(row) });
    const options = leadEvidenceQuery(3);
    expect(options.queryKey).toEqual(['leads', 'evidence', 3]);
    await expect(runQuery(options)).resolves.toMatchObject({ flags: ['weak_evidence'], unknowns: [], version: { service_codes: ['IL-1'] } });
    const select = String(leads[0]?.argsOf('select')?.[0]);
    for (const part of ['source:evidence_sources(', 'version:search_template_versions(', 'contacts(*)', 'facts:evidence_facts(', 'decider:profiles!leads_decided_by_fkey']) {
      expect(select).toContain(part);
    }
    answerTables({ leads: ok(null) });
    await expect(runQuery(leadEvidenceQuery(9))).resolves.toBeNull();
  });

  it('reads the leads of some statuses, newest first, with a limit', async () => {
    const { leads } = answerTables({ leads: ok([row]) });
    await expect(fetchLeadsWithEvidence(['verify'], 300)).resolves.toHaveLength(1);
    expect(leads[0]?.calls.slice(1)).toEqual([['in', 'status', ['verify']], ['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: false }], ['limit', 300]]);
  });

  it('reads the offerings in catalogue order', async () => {
    const { offerings } = answerTables({ offerings: ok([]) });
    await runQuery(offeringsQuery());
    expect(offerings[0]?.calls).toEqual([['select', 'code, line, name_en, name_he, status'], ['order', 'sort']]);
  });

  it('keeps only texts from a stored list', () => {
    expect(textList(['a', 1, ' ', null, 'b'])).toEqual(['a', 'b']);
    expect(textList({ a: 1 })).toEqual([]);
  });

  it('sends each decision with only the arguments it takes', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: lead, error: null });
    await decideLead(3, { decision: 'accept' });
    await decideLead(3, { decision: 'verify', note: ' check ' });
    await decideLead(3, { decision: 'defer', note: 'later', deferUntil: '2027-01-01' });
    await decideLead(3, { decision: 'reject', reason: 'duplicate' });
    expect(fakeSupabase.rpc.mock.calls).toEqual([
      ['decide_lead', { p_lead_id: 3, p_decision: 'accept' }],
      ['decide_lead', { p_lead_id: 3, p_decision: 'verify', p_note: 'check' }],
      ['decide_lead', { p_lead_id: 3, p_decision: 'defer', p_note: 'later', p_defer_until: '2027-01-01' }],
      ['decide_lead', { p_lead_id: 3, p_decision: 'reject', p_reason: 'duplicate' }],
    ]);
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'This lead was already decided.' } });
    await expect(decideLead(3, { decision: 'accept' })).rejects.toThrow('This lead was already decided.');
  });

  it('assigns an owner through the database', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: lead, error: null });
    await assignLead(3, 'u2');
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('assign_lead', { p_lead_id: 3, p_owner_id: 'u2' });
  });

  it('stores the first opening through the database, which keeps only the owner\'s first one', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: lead, error: null });
    await markLeadOpened(3);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('open_lead_for_review', { p_lead_id: 3 });
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'denied' } });
    await expect(markLeadOpened(3)).rejects.toThrow('denied');
  });
});

describe('setLeadStep and recordLeadReply', () => {
  it('sets a step by hand through the database, with the note when there is one', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: lead, error: null });
    await setLeadStep(3, 'meeting');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('set_lead_step', { p_lead_id: 3, p_step: 'meeting' });
    await setLeadStep(3, 'rejected', ' Not exporting ');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('set_lead_step', { p_lead_id: 3, p_step: 'rejected', p_note: 'Not exporting' });
    await expect(setLeadStep(3, 'review', 'x'.repeat(1001))).rejects.toThrow('longer than 1000');
  });

  it('records and clears a reply, and throws the reason the database gives', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: lead, error: null });
    await recordLeadReply(3, '2026-12-10T12:00:00.000Z');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('record_lead_reply', { p_lead_id: 3, p_replied_at: '2026-12-10T12:00:00.000Z' });
    await recordLeadReply(3, null);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('record_lead_reply', { p_lead_id: 3, p_replied_at: null });
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'A reply is recorded only on an accepted lead.' } });
    await expect(recordLeadReply(3, null)).rejects.toThrow('A reply is recorded only on an accepted lead.');
  });
});

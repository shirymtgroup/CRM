import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { closeLead, createLead, leadDetailQuery, reopenLead, setLeadStage, updateLead } from './api.ts';
import { closeReasonLabel, daysSince, dealModelLabel, leadStageLabel, leadStatusLabel, needTypeLabel } from './labels.ts';

const lead = { id: 3, company_id: 7, status: 'open', stage: 'approach', business_need: 'A distributor in Japan' };

describe('leadDetailQuery', () => {
  it('reads one lead with its company, owner and drafts', async () => {
    const { leads } = answerTables({ leads: ok(lead) });
    const options = leadDetailQuery(3);
    expect(options.queryKey).toEqual(['leads', 'detail', 3]);
    await expect(runQuery(options)).resolves.toEqual(lead);
    const select = String(leads[0]?.argsOf('select')?.[0]);
    for (const part of ['company:companies(id, name, industry, country, is_client)', 'owner:profiles!leads_owner_id_fkey(id, display_name)', 'drafts(id, kind, status, sent_at)']) {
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

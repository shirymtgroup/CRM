import { describe, expect, it } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { SETTINGS, answerRpc, followupRow, optionRow, queueRow, refused, rpcOk } from '@/test/outreachDrafts.ts';
import { runQuery } from '@/test/fakeQuery.ts';
import {
  OutreachRefusal, WAITING_STATUSES, addDoNotContact, approveDraft, blockerCodes, createDraft, doNotContactQuery, firstApproachOptionsQuery, followupsDueQuery,
  isMine, leadDraftsQuery, logSentMessage, markDraftSent, messageTemplatesQuery, myWaitingQuery, outreachQueueQuery, outreachSettingsQuery, rejectDraft,
  removeDoNotContact, saveMessageTemplate, saveOutreachSettings, settle, toOutreachSettings, updateDraft,
} from './api.ts';

describe('refusals', () => {
  it('reads the blocker codes of a DETAIL', () => {
    expect(blockerCodes('role_unchecked, no_email')).toEqual(['role_unchecked', 'no_email']);
    expect(blockerCodes(null)).toEqual([]);
    expect(blockerCodes('')).toEqual([]);
  });

  it('turns a rule refusal into an OutreachRefusal and anything else into an ordinary error', () => {
    try {
      settle({ data: null, error: { message: 'Check the role first', code: '23514', details: 'role_unchecked,no_email', hint: '' } });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(OutreachRefusal);
      expect((error as OutreachRefusal).blockers).toEqual(['role_unchecked', 'no_email']);
      expect((error as OutreachRefusal).message).toBe('Check the role first');
    }
    expect(() => settle({ data: null, error: { message: 'permission denied', code: '42501', details: '', hint: '' } })).toThrow('permission denied');
    expect(settle({ data: 5, error: null })).toBe(5);
  });
});

describe('the queue', () => {
  it('asks for the statuses and turns the rows into drafts', async () => {
    answerRpc({ outreach_queue: rpcOk([queueRow({ blockers: null, subject: null })]) });
    const drafts = await runQuery(outreachQueueQuery(WAITING_STATUSES));
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('outreach_queue', { p_statuses: ['pending', 'approved'], p_limit: 300 });
    expect(drafts[0]).toMatchObject({ id: 31, contact_name: 'Noa Levi', subject: null, blockers: [] });
    expect(outreachQueueQuery(['sent']).queryKey).toEqual(['drafts', 'queue', ['sent']]);
  });

  it('counts what waits for me: my leads, and drafts I wrote for a lead nobody owns', async () => {
    answerRpc({ outreach_queue: rpcOk([
      queueRow({ draft_id: 1 }),
      queueRow({ draft_id: 2, status: 'approved' }),
      queueRow({ draft_id: 3, lead_owner_id: 'u2' }),
      queueRow({ draft_id: 4, lead_owner_id: null, created_by: 'u1', status: 'approved' }),
      queueRow({ draft_id: 5, lead_owner_id: null, created_by: 'u2' }),
    ]) });
    expect(await runQuery(myWaitingQuery('u1'))).toEqual({ approve: 1, send: 2 });
    expect(isMine({ lead_owner_id: 'u2', created_by: 'u1' }, 'u1')).toBe(false);
  });

  it('reads the follow-ups due, for one owner or everyone', async () => {
    answerRpc({ followups_due: rpcOk([followupRow({ blockers: null })]) });
    expect((await runQuery(followupsDueQuery('u1')))[0]?.blockers).toEqual([]);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('followups_due', { p_owner_id: 'u1' });
    await runQuery(followupsDueQuery(null));
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('followups_due', {});
  });

  it("reads a lead's first-approach choices", async () => {
    answerRpc({ first_approach_options: rpcOk([optionRow({ blockers: ['role_unchecked'], job_title: null })]) });
    const options = await runQuery(firstApproachOptionsQuery(12));
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('first_approach_options', { p_lead_id: 12 });
    expect(options[0]).toMatchObject({ contact_id: 70, job_title: null, blockers: ['role_unchecked'] });
  });

  it("reads a lead's drafts, newest first", async () => {
    const { drafts } = answerTables({ drafts: ok([]) });
    await runQuery(leadDraftsQuery(12));
    expect(drafts[0]?.calls).toContainEqual(['eq', 'lead_id', 12]);
    expect(drafts[0]?.calls).toContainEqual(['order', 'created_at', { ascending: false }]);
  });
});

describe('writes', () => {
  it('creates a draft, leaving out an empty subject', async () => {
    answerRpc({ create_draft: rpcOk({ id: 1 }) });
    await createDraft({ kind: 'first_approach', lead_id: 12, contact_id: 70, channel: 'linkedin', language: 'en', subject: ' ', content: 'Hello' });
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('create_draft', { p_draft: { kind: 'first_approach', lead_id: 12, contact_id: 70, channel: 'linkedin', language: 'en', content: 'Hello' } });
    await createDraft({ kind: 'approach_followup', contact_id: 70, language: 'he', subject: 'Re: hi', content: 'שלום' });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('create_draft', { p_draft: { kind: 'approach_followup', contact_id: 70, language: 'he', subject: 'Re: hi', content: 'שלום' } });
  });

  it('sends only what is given to the moving functions', async () => {
    answerRpc({
      update_draft: rpcOk({}), approve_draft: rpcOk({}), reject_draft: rpcOk({}), mark_draft_sent: rpcOk({}), log_sent_message: rpcOk({}),
    });
    await updateDraft(3, { content: 'New' });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('update_draft', { p_draft_id: 3, p_content: 'New' });
    await approveDraft(3);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('approve_draft', { p_draft_id: 3 });
    await rejectDraft(3, 'Too long');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('reject_draft', { p_draft_id: 3, p_note: 'Too long' });
    await markDraftSent(3);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('mark_draft_sent', { p_draft_id: 3 });
    await markDraftSent(3, '2026-12-09T10:00:00.000Z');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('mark_draft_sent', { p_draft_id: 3, p_sent_at: '2026-12-09T10:00:00.000Z' });
    await logSentMessage(70);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('log_sent_message', { p_contact_id: 70 });
  });

  it('passes a refusal on with its blockers', async () => {
    answerRpc({ approve_draft: refused('The role was not checked', 'role_unchecked') });
    await expect(approveDraft(3)).rejects.toMatchObject({ name: 'OutreachRefusal', blockers: ['role_unchecked'] });
  });
});

describe('do-not-contact', () => {
  it('reads the address kinds only', async () => {
    const { exclusions } = answerTables({ exclusions: ok([{ id: 1 }]) });
    expect(await runQuery(doNotContactQuery())).toHaveLength(1);
    expect(exclusions[0]?.calls).toContainEqual(['in', 'kind', ['email', 'phone', 'linkedin', 'domain']]);
  });

  it('adds and removes an entry', async () => {
    answerRpc({ add_do_not_contact: rpcOk({ id: 2 }), remove_do_not_contact: rpcOk({ id: 2 }) });
    await addDoNotContact({ kind: 'email', value: 'a@b.com', reason: '' });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('add_do_not_contact', { p_kind: 'email', p_value: 'a@b.com' });
    await addDoNotContact({ kind: 'domain', value: 'b.com', reason: 'Asked' });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('add_do_not_contact', { p_kind: 'domain', p_value: 'b.com', p_reason: 'Asked' });
    await removeDoNotContact(2);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('remove_do_not_contact', { p_id: 2 });
  });
});

describe('settings and templates', () => {
  it('reads the settings, with safe values for anything missing', async () => {
    answerRpc({ outreach_settings: rpcOk(SETTINGS) });
    expect(await runQuery(outreachSettingsQuery())).toEqual(SETTINGS);
    expect(toOutreachSettings(null)).toMatchObject({ company_name: '', cleared_countries: [], max_followups: 0 });
    expect(toOutreachSettings({ cleared_countries: ['Israel', 3], stale_days: '12' })).toMatchObject({ cleared_countries: ['Israel'], stale_days: 12 });
  });

  it('saves only the changed settings', async () => {
    answerRpc({ save_outreach_settings: rpcOk({ ...SETTINGS, stale_days: 20 }) });
    expect((await saveOutreachSettings({ stale_days: 20 })).stale_days).toBe(20);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_outreach_settings', { p_settings: { stale_days: 20 } });
  });

  it('reads and saves the follow-up templates', async () => {
    const { message_templates: templates } = answerTables({ message_templates: ok([]) });
    await runQuery(messageTemplatesQuery());
    expect(templates[0]?.calls).toContainEqual(['eq', 'kind', 'approach_followup']);
    answerRpc({ save_message_template: rpcOk({ id: 1 }) });
    await saveMessageTemplate({ language: 'he', name: 'מעקב', subject: '', body: 'שלום {{contact_name}}' });
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_message_template', {
      p_kind: 'approach_followup', p_language: 'he', p_name: 'מעקב', p_subject: '', p_body: 'שלום {{contact_name}}',
    });
  });
});

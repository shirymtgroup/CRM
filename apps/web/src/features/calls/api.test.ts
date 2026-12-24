import { describe, expect, it } from 'vitest';
import { answerTables, fakeQuery, failed, ok, runQuery, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { PREPS_LIMIT, callPrepQuery, callPrepWriter, callPrepsQuery, callToolPageQuery, callToolQuery, deleteCallPrep, openCallPrep, openMeetingPrep, prepMeetingQuery, uploadCallTool } from './api.ts';

/** Answers the reads and writes of call_preps one after the other, and hands back the queries made. */
function answerInTurn(...answers: FakeAnswer[]) {
  const made: ReturnType<typeof fakeQuery>[] = [];
  fakeSupabase.from.mockImplementation(() => {
    const query = fakeQuery(answers[made.length] ?? failed('one query too many'));
    made.push(query);
    return query;
  });
  return made;
}

describe('the tool', () => {
  it('R-CALL-01: the newest version is the one in use, read without its page', async () => {
    const { call_tools: queries } = answerTables({ call_tools: ok({ id: 4, file_name: 'tool.html', created_at: '2026-12-24', uploader: null }) });
    await expect(runQuery(callToolQuery())).resolves.toMatchObject({ id: 4 });
    expect(queries[0]?.calls).toContainEqual(['order', 'id', { ascending: false }]);
    expect(String(queries[0]?.argsOf('select')?.[0])).not.toContain('html');
  });

  it('reads the page of one version, and uploads a new one', async () => {
    const { call_tools: queries } = answerTables({ call_tools: ok({ html: '<p>tool</p>' }) });
    await expect(runQuery(callToolPageQuery(4))).resolves.toBe('<p>tool</p>');
    await expect(uploadCallTool('tool.html', '<p>new</p>')).resolves.toBe(true);
    expect(queries[1]?.argsOf('insert')).toEqual([{ file_name: 'tool.html', html: '<p>new</p>' }]);
  });
});

describe('the preparations', () => {
  it('reads the last ones worked on, and one with its company', async () => {
    const { call_preps: queries } = answerTables({ call_preps: ok([]) });
    await expect(runQuery(callPrepsQuery())).resolves.toEqual([]);
    expect(queries[0]?.calls).toContainEqual(['limit', PREPS_LIMIT]);
    answerTables({ call_preps: ok(null) });
    await expect(runQuery(callPrepQuery(9))).resolves.toBeNull();
  });

  it('R-CALL-02: goes on with the preparation that has no summary yet', async () => {
    const made = answerInTurn(ok({ id: 7 }));
    await expect(openCallPrep(1, 3)).resolves.toBe(7);
    expect(made[0]?.calls).toContainEqual(['is', 'summarised_at', null]);
    expect(made[0]?.calls).toContainEqual(['eq', 'lead_id', 3]);
  });

  it('R-CALL-02: starts a new one otherwise, about the newest open lead when none was named', async () => {
    const forLead = answerInTurn(ok(null), ok({ id: 8 }));
    await expect(openCallPrep(1, 3)).resolves.toBe(8);
    expect(forLead[1]?.argsOf('insert')).toEqual([{ company_id: 1, lead_id: 3 }]);
    const forCompany = answerInTurn(ok(null), ok({ id: 5 }), ok({ id: 9 }));
    await expect(openCallPrep(1, null)).resolves.toBe(9);
    expect(forCompany[2]?.argsOf('insert')).toEqual([{ company_id: 1, lead_id: 5 }]);
    const noLead = answerInTurn(ok(null), ok(null), ok({ id: 10 }));
    await expect(openCallPrep(1, null)).resolves.toBe(10);
    expect(noLead[2]?.argsOf('insert')).toEqual([{ company_id: 1, lead_id: null }]);
  });

  it('a new one is read with what was written in the call before', async () => {
    const made = answerInTurn(ok({ id: 9, company_id: 1, state: {} }), ok({ state: { lead: 'x' } }), ok({ channel: 'email' }));
    await expect(runQuery(callPrepQuery(9))).resolves.toMatchObject({ previous: { lead: 'x' }, last_channel: 'email' });
    expect(made[1]?.calls).toContainEqual(['not', 'summarised_at', 'is', null]);
    answerInTurn(ok({ id: 9, company_id: 1, state: {} }), ok(null), ok(null));
    await expect(runQuery(callPrepQuery(9))).resolves.toMatchObject({ previous: null, last_channel: null });
    const begun = answerInTurn(ok({ id: 9, company_id: 1, state: { slide: 2 } }));
    await expect(runQuery(callPrepQuery(9))).resolves.toMatchObject({ previous: null });
    expect(begun).toHaveLength(1);
  });

  it('R-CALL-07: the preparation of a meeting is found, or started for its company and lead', async () => {
    answerInTurn(ok({ id: 7 }));
    await expect(openMeetingPrep(4)).resolves.toBe(7);
    const made = answerInTurn(ok(null), ok({ company_id: 1, lead_id: 3 }), ok({ id: 8 }));
    await expect(openMeetingPrep(4)).resolves.toBe(8);
    expect(made[2]?.argsOf('insert')).toEqual([{ company_id: 1, lead_id: 3, meeting_id: 4 }]);
    answerInTurn(ok(null), ok(null));
    await expect(openMeetingPrep(4)).resolves.toBeNull();
  });

  it('R-CALL-07: reads the meeting as the card has it now', async () => {
    answerInTurn(ok({ meeting: { id: 4 } }));
    await expect(runQuery(prepMeetingQuery(7))).resolves.toEqual({ id: 4 });
    answerInTurn(ok(null));
    await expect(runQuery(prepMeetingQuery(7))).resolves.toBeNull();
  });

  it('deletes one, and says why it could not', async () => {
    answerTables({ call_preps: ok(null) });
    await expect(deleteCallPrep(1)).resolves.toBe(true);
    answerTables({ call_preps: failed('denied') });
    await expect(deleteCallPrep(1)).rejects.toThrow('denied');
  });
});

describe('callPrepWriter', () => {
  it('R-CALL-05: writes over the version it saved last, and stops at someone else\'s', async () => {
    const made = answerInTurn(ok({ updated_at: 'v2' }), ok({ updated_at: 'v3' }), ok(null));
    const save = callPrepWriter(1, 'v1');
    await expect(save({ state: { slide: 1 } })).resolves.toBe('saved');
    await expect(save({ state: { slide: 2 } })).resolves.toBe('saved');
    expect(made.map((query) => query.calls.filter((call) => call[1] === 'updated_at' && call[0] === 'eq')[0]?.[2])).toEqual(['v1', 'v2']);
    await expect(save({ state: { slide: 3 } })).resolves.toBe('conflict');
  });

  it('recognises its own save whose answer was lost', async () => {
    answerInTurn(failed('network'), ok(null), ok({ updated_at: 'v2', state: { b: [1, { d: 1, c: 2 }], a: 1 } }), ok({ updated_at: 'v3' }));
    const save = callPrepWriter(1, 'v1');
    const state = { a: 1, b: [1, { c: 2, d: 1 }] };
    await expect(save({ state })).rejects.toThrow('network');
    await expect(save({ state: { a: 2 } })).resolves.toBe('saved');
  });

  it('is a conflict when a save failed and someone else saved meanwhile', async () => {
    answerInTurn(failed('network'), ok(null), ok({ updated_at: 'v2', state: { a: 9 } }));
    const save = callPrepWriter(1, 'v1');
    await expect(save({ state: { a: 1 } })).rejects.toThrow('network');
    await expect(save({ state: { a: 1 } })).resolves.toBe('conflict');
  });
});

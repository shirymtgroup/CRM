import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import {
  addWatchListRows, deleteWatchList, excludeCompany, exclusionsQuery, importWatchList, removeExclusion, replaceShephaList, sendEntriesToReview,
  updateExclusionCategory, watchListQuery, watchListsQuery,
} from './api.ts';

const ROW = { name: 'Arava', website: 'arava.co.il', country: 'Israel', notes: null, card_data: null };

describe('watchListsQuery', () => {
  it('reads each list with its counts of companies, checked companies and leads', async () => {
    const { watch_lists: queries } = answerTables({
      watch_lists: ok([{ id: 1, name: 'Expo', source_url: null, source_note: 'Booth list', created_at: '2026-12-01', creator: { display_name: 'Shir' },
        entries: [{ count: 40 }], checked: [{ count: 12 }], found: [{ count: 3 }] }]),
    });
    await expect(runQuery(watchListsQuery())).resolves.toEqual([
      { id: 1, name: 'Expo', source_url: null, source_note: 'Booth list', created_at: '2026-12-01', creator: 'Shir', entries: 40, checked: 12, found: 3 },
    ]);
    expect(queries[0]?.calls).toContainEqual(['neq', 'checked.checks', '{}']);
    expect(queries[0]?.calls).toContainEqual(['not', 'found.lead_id', 'is', null]);
  });
});

describe('watchListQuery', () => {
  it('reads the list and its companies, with their card data and checks', async () => {
    const { watch_list_entries: entries } = answerTables({
      watch_lists: ok({ id: 1, name: 'Expo', source_url: null, source_note: null, created_at: '2026-12-01', creator: null }),
      watch_list_entries: ok([{ id: 5, name: 'Arava', name_key: 'arava', website: null, domain: null, country: null, notes: null, created_at: '2026-12-01',
        card_data: { 'Evidence URL': 'https://a.example', Bad: 3 }, checks: { 4: { at: '2026-12-05', session_id: 9 } }, lead: null }]),
    });
    const list = await runQuery(watchListQuery(1));
    expect(list?.entries[0]).toMatchObject({ card_data: { 'Evidence URL': 'https://a.example' }, checks: { 4: { at: '2026-12-05', session_id: 9 } } });
    expect(entries[0]?.calls).toContainEqual(['range', 0, 999]);
  });

  it('is null for a list that does not exist', async () => {
    answerTables({ watch_lists: ok(null) });
    await expect(runQuery(watchListQuery(9))).resolves.toBeNull();
  });
});

describe('exclusionsQuery', () => {
  it('reads one kind of exclusion, newest first', async () => {
    const { exclusions } = answerTables({ exclusions: ok([{ id: 1, kind: 'shepha', name: 'Negev' }]) });
    await expect(runQuery(exclusionsQuery('shepha'))).resolves.toHaveLength(1);
    expect(exclusions[0]?.calls).toContainEqual(['eq', 'kind', 'shepha']);
    answerTables({ exclusions: failed('denied') });
    await expect(runQuery(exclusionsQuery('company'))).rejects.toThrow('denied');
  });
});

describe('writes', () => {
  it('imports a new list and adds rows to it', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { watch_list_id: 3, added: 1, skipped: 0 }, error: null });
    await expect(importWatchList('Expo', null, 'Booths', [ROW])).resolves.toEqual({ watch_list_id: 3, added: 1, skipped: 0 });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('import_watch_list', { p_name: 'Expo', p_source_url: null, p_source_note: 'Booths', p_rows: [ROW] });
    fakeSupabase.rpc.mockResolvedValue({ data: { added: 0, skipped: 1 }, error: null });
    await expect(addWatchListRows(3, [ROW])).resolves.toEqual({ added: 0, skipped: 1 });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('add_watch_list_rows', { p_watch_list_id: 3, p_rows: [ROW] });
  });

  it('sends companies to Review and reads what was made, found and skipped', async () => {
    fakeSupabase.rpc.mockResolvedValue({
      data: { created: [{ entry_id: 1, lead_id: 10 }], existing: [], skipped: [{ entry_id: 2, name: 'Galil', reason: 'carries contacts' }] }, error: null,
    });
    await expect(sendEntriesToReview(3, [1, 2], null)).resolves.toEqual({
      created: [{ entry_id: 1, lead_id: 10 }], existing: [], skipped: [{ entry_id: 2, name: 'Galil', reason: 'carries contacts' }],
    });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('send_watch_list_entries_to_review', { p_watch_list_id: 3, p_entry_ids: [1, 2] });
    await sendEntriesToReview(3, [1], 4);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('send_watch_list_entries_to_review', { p_watch_list_id: 3, p_entry_ids: [1], p_template_id: 4 });
  });

  it('excludes, removes and recategorises companies, and replaces SHEPHA’s list', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 8 }, error: null });
    await excludeCompany({ name: 'Galil', website: null, category: 'Client', reason: null });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('exclude_company', { p_name: 'Galil', p_category: 'Client' });
    await removeExclusion(8);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('remove_exclusion', { p_id: 8 });
    fakeSupabase.rpc.mockResolvedValue({ data: 2, error: null });
    await expect(replaceShephaList([{ name: 'A', website: null, registry_number: null, note: null }])).resolves.toBe(2);
    const { exclusions } = answerTables({ exclusions: ok(null) });
    await updateExclusionCategory(8, 'Partner');
    expect(exclusions[0]?.calls).toEqual([['update', { category: 'Partner' }], ['eq', 'id', 8]]);
  });

  it('deletes a list, and throws what the database refuses', async () => {
    const { watch_lists: lists } = answerTables({ watch_lists: ok(null) });
    await deleteWatchList(3);
    expect(lists[0]?.calls).toEqual([['delete'], ['eq', 'id', 3]]);
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Row 2: website "x" is not a web address' } });
    await expect(importWatchList('Expo', null, null, [ROW])).rejects.toThrow('Row 2: website "x" is not a web address');
  });
});

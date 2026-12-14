import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { checkContactRole, companyContactsQuery, confirmContact, createContact, deleteContact, dismissContact, updateContact } from './api.ts';

const contact = { id: 5, company_id: 7, full_name: 'Dana Levi', department: 'sales', verified: false };

describe('companyContactsQuery', () => {
  it("reads a company's confirmed contacts, role-checked first, then by name", async () => {
    const { contacts } = answerTables({ contacts: ok([contact]) });
    const options = companyContactsQuery(7);
    expect(options.queryKey).toEqual(['contacts', 'company', 7]);
    await expect(runQuery(options)).resolves.toEqual([contact]);
    expect(contacts[0]?.calls).toEqual([
      ['select', '*'], ['eq', 'company_id', 7], ['eq', 'status', 'confirmed'], ['order', 'verified', { ascending: false }], ['order', 'full_name'],
    ]);
  });
});

describe('writing contacts', () => {
  it('creates, updates and deletes by id', async () => {
    const { contacts } = answerTables({ contacts: ok(contact) });
    const input = { company_id: 7, full_name: 'Dana Levi', department: 'sales' };
    await expect(createContact(input)).resolves.toEqual(contact);
    await updateContact(5, { verified: true, verified_source: 'https://example.com/team' });
    await deleteContact(5);
    expect(contacts.map((query) => query.calls)).toEqual([
      [['insert', input], ['select'], ['single']],
      [['update', { verified: true, verified_source: 'https://example.com/team' }], ['eq', 'id', 5], ['select'], ['single']],
      [['delete'], ['eq', 'id', 5]],
    ]);
  });

  it('throws what the database refuses', async () => {
    answerTables({ contacts: failed('A contact can be marked verified only with a source.') });
    await expect(updateContact(5, { verified: true })).rejects.toThrow('only with a source');
    await expect(createContact({ full_name: '', department: 'sales' })).rejects.toThrow('only with a source');
    await expect(deleteContact(5)).rejects.toThrow('only with a source');
  });
});

describe('suggested people', () => {
  it('confirms by a status change, giving a person without a department "other"', async () => {
    const { contacts } = answerTables({ contacts: ok(contact) });
    await confirmContact({ id: 5, department: null });
    await confirmContact({ id: 6, department: 'sales' });
    expect(contacts.map((query) => query.calls)).toEqual([
      [['update', { status: 'confirmed', department: 'other' }], ['eq', 'id', 5], ['eq', 'status', 'suggested'], ['select'], ['single']],
      [['update', { status: 'confirmed', department: 'sales' }], ['eq', 'id', 6], ['eq', 'status', 'suggested'], ['select'], ['single']],
    ]);
  });

  it('answers "duplicate" when the company already has a confirmed contact with the name', async () => {
    answerTables({ contacts: { data: null, error: { message: 'Dana Levi is already a confirmed contact of this company (contact 4).', code: '23505' } } });
    await expect(confirmContact({ id: 5, department: null })).resolves.toBe('duplicate');
    answerTables({ contacts: failed('Only a suggested contact can be confirmed or dismissed.') });
    await expect(confirmContact({ id: 5, department: null })).rejects.toThrow('Only a suggested contact');
  });

  it('dismisses with a reason', async () => {
    const { contacts } = answerTables({ contacts: ok(contact) });
    await dismissContact(5, 'wrong_or_outdated');
    expect(contacts[0]?.calls).toEqual([
      ['update', { status: 'dismissed', dismiss_reason: 'wrong_or_outdated' }], ['eq', 'id', 5], ['eq', 'status', 'suggested'], ['select'], ['single'],
    ]);
  });
});

describe('checkContactRole', () => {
  it('calls the database function with the contact and the trimmed source', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { ...contact, verified: true }, error: null });
    await expect(checkContactRole(5, ' https://example.com/team ')).resolves.toEqual({ ...contact, verified: true });
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('check_contact_role', { p_contact_id: 5, p_source: 'https://example.com/team' });
  });

  it('throws what the function reports', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Contact 5 was not found.' } });
    await expect(checkContactRole(5, 'x')).rejects.toThrow('Contact 5 was not found.');
  });
});

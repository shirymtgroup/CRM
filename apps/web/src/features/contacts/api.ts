// Every read and write of contacts (people at a company).

import { queryOptions } from '@tanstack/react-query';
import type { DISMISS_REASONS } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Tables, TablesInsert } from '@/shared/supabase/index.ts';

export type Contact = Tables<'contacts'>;
export type DismissReason = (typeof DISMISS_REASONS)[number];
/** What a person may fill in. Who verified and when is set by the database (rules R-CO-31 to R-CO-33). */
export type ContactInput = Omit<TablesInsert<'contacts'>, 'id' | 'created_at' | 'verified_at' | 'verified_by' | 'opted_out_at'>;

/** The confirmed contacts of a company (not the suggested or dismissed people): role-checked first, then by name. */
export function companyContactsQuery(companyId: number) {
  return queryOptions({
    queryKey: ['contacts', 'company', companyId],
    queryFn: async (): Promise<Contact[]> => unwrap(await supabase.from('contacts').select('*').eq('company_id', companyId)
      .eq('status', 'confirmed').order('verified', { ascending: false }).order('full_name')),
  });
}

export async function createContact(input: ContactInput): Promise<Contact> {
  const answer = await supabase.from('contacts').insert(input).select().single();
  return unwrap(answer);
}

export async function updateContact(id: number, changes: Partial<ContactInput>): Promise<Contact> {
  const answer = await supabase.from('contacts').update(changes).eq('id', id).select().single();
  return unwrap(answer);
}

/** Deletes the contact. Its drafts, activities and meetings stay, without the link (rule R-CO-35). */
export async function deleteContact(id: number): Promise<void> {
  const { error } = await supabase.from('contacts').delete().eq('id', id);
  throwIfError(error);
}

/**
 * Confirms a person an agent suggested: a status change, nothing is copied. A confirmed contact needs a department, so
 * one without gets "other". Answers 'duplicate' when the company already has a confirmed contact with that name.
 */
export async function confirmContact(contact: Pick<Contact, 'id' | 'department'>): Promise<Contact | 'duplicate'> {
  const answer = await supabase.from('contacts').update({ status: 'confirmed', department: contact.department ?? 'other' })
    .eq('id', contact.id).eq('status', 'suggested').select().single();
  // The company already has a confirmed contact with this name (the database refuses with 23505).
  if (answer.error?.code === '23505') return 'duplicate';
  return unwrap(answer);
}

/** Sets a suggested person aside, with the reason. */
export async function dismissContact(id: number, reason: DismissReason): Promise<Contact> {
  const answer = await supabase.from('contacts').update({ status: 'dismissed', dismiss_reason: reason })
    .eq('id', id).eq('status', 'suggested').select().single();
  return unwrap(answer);
}

/** "Role checked today": confirms, with a source, that the contact still holds the role (rule R-CO-34). */
export async function checkContactRole(id: number, source: string): Promise<Contact> {
  return unwrap(await supabase.rpc('check_contact_role', { p_contact_id: id, p_source: source.trim() }));
}

/**
 * The person asked not to be contacted (rules R-DNC-05 to R-DNC-08), with a reason (at most 300): the date on the
 * contact, their e-mail, phone and LinkedIn on the do-not-contact list, and every waiting draft to them rejected, in
 * one step. There is no undo.
 */
export async function optOutContact(id: number, reason: string): Promise<Contact> {
  return unwrap(await supabase.rpc('opt_out_contact', { p_contact_id: id, p_reason: reason.trim() }));
}

// The companies a form offers while a person types a name. An area of its own, below every record that belongs to a
// company: tasks and meetings choose a company, and the company page shows tasks and meetings.

import { queryOptions } from '@tanstack/react-query';
import { literalPattern } from '@/shared/lib/ilike.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap, type Tables } from '@/shared/supabase/index.ts';

/** A company to choose in a form: for a new meeting or a new task. */
export type CompanyChoice = Pick<Tables<'companies'>, 'id' | 'name'>;
export const COMPANY_CHOICES = 20;

/** Companies whose name contains the text, at most 20, by name. */
export async function searchCompanies(text: string): Promise<CompanyChoice[]> {
  const term = text.trim();
  if (term === '') return [];
  return unwrap(await supabase.from('companies').select('id, name').ilike('name', `%${literalPattern(term)}%`).order('name').limit(COMPANY_CHOICES));
}

export function companySearchQuery(text: string) {
  return queryOptions({ queryKey: ['companies', 'search', text], queryFn: () => searchCompanies(text) });
}

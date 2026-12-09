import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrapCount } from '@/shared/supabase/index.ts';

export const COUNTED_TABLES = ['companies', 'contacts', 'lead_cards', 'deals', 'tasks'] as const;
export type CountedTable = (typeof COUNTED_TABLES)[number];

/** How many rows of a table the signed-in person may see. */
export function rowCountQuery(table: CountedTable) {
  return queryOptions({
    queryKey: [table, 'count'],
    queryFn: async () => unwrapCount(await supabase.from(table).select('*', { count: 'exact', head: true })),
  });
}

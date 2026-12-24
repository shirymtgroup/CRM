import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from './client.ts';

const CHANNEL = 'public-changes';

/**
 * Queries that read several tables at once, by the tables they also depend on. The lead flow (key ['leads', 'flow', ...])
 * is assembled from leads, drafts, meetings, contacts, tasks and exclusions; a lead page (['leads', 'detail', id])
 * embeds its drafts (the follow-up count); the company list and page embed leads, contacts and exclusions. The review
 * queue (['leads', 'review', ...]) and a lead's evidence (['leads', 'evidence', id]) embed the company, its people and
 * facts, the template version and, for the score, the offerings. The research metrics (['leads', 'metrics', ...]) count
 * sessions and templates too; the template pages embed versions and sessions; the watch lists count their entries
 * and mark the excluded ones. Meeting lists and panels (['meetings', ...]) embed the company, lead, person and
 * organiser names, and a meeting's panel its tasks. The list of call preparations names their company, lead, meeting and
 * person, and an open preparation shows its meeting.
 * Outreach (['drafts', ...]: the queue, the follow-ups due, a lead's first-approach choices and the outreach report)
 * computes its blockers from the contact, the lead, the do-not-contact entries and the settings, and names people.
 */
export const ALSO_REFRESH: Readonly<Record<string, readonly (readonly string[])[]>> = {
  activities: [['leads', 'flow'], ['companies']],
  drafts: [['leads', 'flow'], ['leads', 'detail']],
  meetings: [['leads', 'flow'], ['drafts', 'report'], ['call_preps', 'list'], ['call_preps', 'meeting']],
  contacts: [['leads', 'flow'], ['leads', 'review'], ['leads', 'evidence'], ['companies'], ['meetings'], ['drafts']],
  evidence_facts: [['leads', 'review'], ['leads', 'evidence']],
  offerings: [['leads', 'review'], ['leads', 'evidence']],
  search_template_versions: [['leads', 'review'], ['leads', 'evidence'], ['search_templates']],
  search_sessions: [['leads', 'metrics'], ['search_templates']],
  search_templates: [['leads', 'metrics']],
  tasks: [['leads', 'flow'], ['meetings', 'detail']],
  exclusions: [['leads', 'flow'], ['leads', 'review'], ['leads', 'pipeline'], ['companies'], ['watch_lists', 'detail'], ['drafts']],
  watch_list_entries: [['watch_lists']],
  leads: [['companies'], ['meetings'], ['drafts'], ['call_preps', 'list']],
  companies: [['leads', 'flow'], ['leads', 'detail'], ['leads', 'review'], ['leads', 'evidence'], ['leads', 'pipeline'], ['meetings'], ['drafts', 'report'],
    ['call_preps', 'list']],
  profiles: [['meetings'], ['drafts'], ['call_preps', 'list']],
  settings: [['drafts']],
};

/**
 * Live updates: when any row of a public table changes (by anyone, an agent included), every query whose key starts
 * with that table's name is refreshed. Mounted once, in the app shell. It relies on the convention that a query key
 * starts with the table it reads, e.g. ['companies', 'list', filters]. Queries over several tables are in ALSO_REFRESH.
 */
export function useRealtimeInvalidation(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const channel = supabase
      .channel(CHANNEL)
      .on('postgres_changes', { event: '*', schema: 'public' }, (change) => {
        void queryClient.invalidateQueries({ queryKey: [change.table] });
        for (const queryKey of ALSO_REFRESH[change.table] ?? []) void queryClient.invalidateQueries({ queryKey });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}

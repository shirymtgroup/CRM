// Every read and write of activities: the entries of a company's timeline.

import { queryOptions } from '@tanstack/react-query';
import type { ACTIVITY_CHANNELS, ACTIVITY_DIRECTIONS } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

export const TIMELINE_LIMIT = 200;

export type Activity = Tables<'activities'>;
export type ActivityChannel = (typeof ACTIVITY_CHANNELS)[number];
export type ActivityDirection = (typeof ACTIVITY_DIRECTIONS)[number];

/** A timeline entry with the names a timeline shows. */
export type TimelineEntry = Activity & {
  contact: Pick<Tables<'contacts'>, 'id' | 'full_name'> | null;
  user: Pick<Tables<'profiles'>, 'id' | 'display_name'> | null;
};

export interface ActivityInput {
  company_id: number;
  lead_id?: number | null;
  contact_id?: number | null;
  channel: ActivityChannel;
  direction: ActivityDirection;
  summary: string;
  /** When it happened (ISO date-time). Now when left out. */
  occurred_at?: string;
}

const TIMELINE_COLUMNS = '*, contact:contacts(id, full_name), user:profiles(id, display_name)';

async function fetchTimeline(column: 'company_id' | 'lead_id', id: number): Promise<TimelineEntry[]> {
  return unwrap(await supabase.from('activities').select(TIMELINE_COLUMNS).eq(column, id)
    .order('occurred_at', { ascending: false }).order('id', { ascending: false }).limit(TIMELINE_LIMIT));
}

/** The timeline of a company, newest first. */
export function companyTimelineQuery(companyId: number) {
  return queryOptions({ queryKey: ['activities', 'company', companyId], queryFn: () => fetchTimeline('company_id', companyId) });
}

/** The timeline of one lead, newest first. */
export function leadTimelineQuery(leadId: number) {
  return queryOptions({ queryKey: ['activities', 'lead', leadId], queryFn: () => fetchTimeline('lead_id', leadId) });
}

/**
 * Writes one entry to the timeline. The database checks that the lead and the contact belong to the company, records
 * who wrote it, and moves the lead's last activity forward (rule R-DEAL-09).
 */
export async function logActivity(input: ActivityInput): Promise<Activity> {
  const answer = await supabase.from('activities').insert({
    company_id: input.company_id,
    lead_id: input.lead_id ?? null,
    contact_id: input.contact_id ?? null,
    channel: input.channel,
    direction: input.direction,
    summary: input.summary.trim(),
    occurred_at: input.occurred_at ?? new Date().toISOString(),
  }).select().single();
  return unwrap(answer);
}

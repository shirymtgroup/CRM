// What the read-only Settings sections show: the people on the allow-list (public.profiles) with when each last
// changed something, and the audit log. Members may read both tables (policy member_read); nobody writes them here.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap, type Tables } from '@/shared/supabase/index.ts';

export const AUDIT_LIMIT = 200;
/** Active means a change in the audit log in the last 30 days. */
export const ACTIVE_DAYS = 30;

export type Person = Pick<Tables<'profiles'>, 'id' | 'email' | 'display_name' | 'created_at'> & {
  /** The time of the person's latest change in the audit log; null when there is none. */
  last_active: string | null;
  /** A change in the last ACTIVE_DAYS days, as of the read. */
  active: boolean;
};

export function peopleQuery() {
  return queryOptions({
    queryKey: ['profiles', 'allow-list'],
    queryFn: async (): Promise<Person[]> => {
      const since = Date.now() - ACTIVE_DAYS * 86_400_000;
      const people = unwrap(await supabase.from('profiles').select('id, email, display_name, created_at').order('display_name'));
      // A few people: one small read each for the latest entry (the audit log is indexed by actor).
      return Promise.all(people.map(async (person) => {
        const latest = unwrap(await supabase.from('audit_log').select('created_at').eq('actor_id', person.id)
          .order('created_at', { ascending: false }).limit(1));
        const lastActive = latest[0]?.created_at ?? null;
        return { ...person, last_active: lastActive, active: lastActive !== null && Date.parse(lastActive) >= since };
      }));
    },
  });
}

export type AuditEntry = Tables<'audit_log'> & { actor: Pick<Tables<'profiles'>, 'id' | 'display_name'> | null };

export interface AuditFilters {
  /** A profile id, or null for everyone. */
  actorId: string | null;
  /** A table name, or null for every kind of record. */
  entity: string | null;
  agentOnly: boolean;
}

/** The latest entries of the audit log, newest first, at most AUDIT_LIMIT. */
export function auditQuery(filters: AuditFilters) {
  return queryOptions({
    queryKey: ['audit_log', filters],
    queryFn: async (): Promise<AuditEntry[]> => {
      let query = supabase.from('audit_log').select('*, actor:profiles(id, display_name)');
      if (filters.actorId) query = query.eq('actor_id', filters.actorId);
      if (filters.entity) query = query.eq('entity', filters.entity);
      if (filters.agentOnly) query = query.eq('via_agent', true);
      return unwrap(await query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(AUDIT_LIMIT));
    },
  });
}

/** The tables whose changes the audit log records (migrations 2 and 8), in the order the filter lists them. */
export const AUDITED_TABLES = [
  'leads', 'companies', 'contacts', 'drafts', 'meetings', 'tasks', 'exclusions', 'search_templates', 'search_template_versions',
  'search_sessions', 'watch_lists', 'message_templates', 'offerings', 'settings', 'profiles',
] as const;

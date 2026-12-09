-- Live updates: the app listens for changes on these tables and refreshes what is on screen.
-- Row level security still applies to what each listener receives.
do $$
declare
  t text;
  live text[] := array['companies', 'contacts', 'deals', 'drafts', 'lead_cards', 'tasks', 'activities', 'meetings',
    'suggested_contacts', 'search_sessions', 'search_templates', 'excluded_companies', 'do_not_contact_entries',
    'watch_lists', 'watch_list_entries', 'company_markets', 'skipped_companies'];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return; -- not a Supabase database (the test database has no live-update service)
  end if;
  foreach t in array live loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

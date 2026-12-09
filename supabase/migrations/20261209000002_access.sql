-- Access rules (step 0 baseline).
--  * Only people on the allow-list (public.profiles) can sign in or read anything.
--  * A request made through an agent (the token carries a client_id claim) may only add and propose.
--  * Every change to the main tables is written to audit_log by the database.
-- The draft state machine, outreach gates and lead-card decision gates are added in later steps.

create schema if not exists private;

-- ---------------------------------------------------------------- who is asking

create function private.is_agent() returns boolean
language sql stable set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'client_id', '') <> '' $$;

create function private.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles p where p.id = (select auth.uid())) $$;

create function private.is_person() returns boolean
language sql stable set search_path = ''
as $$ select private.is_member() and not private.is_agent() $$;

grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on function private.is_agent(), private.is_member(), private.is_person() to authenticated;

-- ---------------------------------------------------------------- allow-list at sign-in

-- A new sign-in is accepted only when its e-mail is in profiles; the profile then takes the Auth user id
-- (references follow through ON UPDATE CASCADE). Anyone else is refused before an account exists.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set id = new.id where email = lower(new.email);
  if not found then
    raise exception 'This e-mail address is not on the YMT allow-list.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger ymt_allow_list before insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------- marks and audit

create function private.mark_via_agent() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.via_agent := private.is_agent();
  return new;
end $$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger companies_touch before update on public.companies
  for each row execute function private.touch_updated_at();

create function private.audit_row() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_key text := coalesce(new_row, old_row) ->> tg_argv[0];
  note text;
begin
  if tg_op = 'UPDATE' then
    select string_agg(n.key, ', ' order by n.key) into note
    from jsonb_each(new_row) n
    where n.value is distinct from old_row -> n.key and n.key <> 'updated_at';
    if note is null then return null; end if;
    if new_row ? 'status' and new_row ->> 'status' is distinct from old_row ->> 'status' then
      note := note || ' | status: ' || (old_row ->> 'status') || ' -> ' || (new_row ->> 'status');
    end if;
    if new_row ? 'stage' and new_row ->> 'stage' is distinct from old_row ->> 'stage' then
      note := note || ' | stage: ' || (old_row ->> 'stage') || ' -> ' || (new_row ->> 'stage');
    end if;
  end if;
  insert into public.audit_log (actor_id, via_agent, action, entity, entity_id, detail)
  values (
    (select p.id from public.profiles p where p.id = (select auth.uid())),
    private.is_agent(), lower(tg_op), tg_table_name, row_key, note);
  return null;
end $$;

-- ---------------------------------------------------------------- policies

do $$
declare
  t text;
  all_tables text[] := array[
    'profiles', 'settings', 'audit_log', 'workflows', 'offerings', 'companies', 'company_aliases', 'contacts',
    'watch_lists', 'search_templates', 'search_template_versions', 'evidence_sources', 'search_sessions', 'lead_cards',
    'watch_list_entries', 'watch_list_checks', 'evidence_facts', 'company_markets', 'suggested_contacts',
    'excluded_companies', 'shepha_exclusions', 'skipped_companies', 'deals', 'drafts', 'activities', 'meetings',
    'tasks', 'do_not_contact_entries', 'message_templates'];
  -- A person may not edit these after they are written (history stays as it was).
  append_only text[] := array['audit_log', 'search_template_versions'];
  via_agent_tables text[] := array['companies', 'search_sessions', 'lead_cards', 'suggested_contacts',
    'skipped_companies', 'drafts', 'activities', 'tasks'];
  audited text[] := array['profiles', 'settings', 'companies', 'contacts', 'search_templates', 'search_template_versions',
    'search_sessions', 'lead_cards', 'suggested_contacts', 'excluded_companies', 'shepha_exclusions', 'deals', 'drafts',
    'meetings', 'tasks', 'do_not_contact_entries', 'watch_lists', 'workflows', 'offerings', 'message_templates'];
begin
  foreach t in array all_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated using ((select private.is_member()))', t);
    if t = 'audit_log' then continue; end if;            -- written only by the audit trigger
    execute format('create policy person_insert on public.%I for insert to authenticated with check ((select private.is_person()))', t);
    if t = any (append_only) then continue; end if;
    execute format('create policy person_update on public.%I for update to authenticated using ((select private.is_person())) with check ((select private.is_person()))', t);
    execute format('create policy person_delete on public.%I for delete to authenticated using ((select private.is_person()))', t);
  end loop;

  foreach t in array via_agent_tables loop
    execute format('create trigger mark_via_agent before insert on public.%I for each row execute function private.mark_via_agent()', t);
  end loop;

  foreach t in array audited loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row(%L)',
      t, case t when 'settings' then 'key' when 'offerings' then 'code' else 'id' end);
  end loop;
end $$;

-- Template versions never change, but a person may delete a whole template (its versions go with it).
create policy person_delete on public.search_template_versions for delete to authenticated
  using ((select private.is_person()));

-- ---------------------------------------------------------------- what an agent may add

-- An agent has no UPDATE or DELETE policy anywhere except on its own open search session, so it cannot accept or
-- reject a card, approve or mark a message sent, move a deal, or change settings, templates and exclusion lists.

create policy agent_insert on public.companies for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()) and origin = 'research' and not is_client);

create policy agent_insert on public.company_aliases for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()));

create policy agent_insert on public.company_markets for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()));

create policy agent_insert on public.evidence_sources for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()));

create policy agent_insert on public.evidence_facts for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()));

create policy agent_insert on public.search_sessions for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent())
    and status = 'open' and requested_by = (select auth.uid()));

create policy agent_update_own on public.search_sessions for update to authenticated
  using ((select private.is_member()) and (select private.is_agent()) and via_agent and requested_by = (select auth.uid()) and status = 'open')
  with check (requested_by = (select auth.uid()));

create policy agent_insert on public.watch_list_checks for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()));

create policy agent_update on public.watch_list_checks for update to authenticated
  using ((select private.is_member()) and (select private.is_agent()))
  with check ((select private.is_member()) and (select private.is_agent()));

create policy agent_insert on public.skipped_companies for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()));

-- A card from an agent always arrives undecided and unverified.
create policy agent_insert on public.lead_cards for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent())
    and status in ('draft', 'needs_review', 'manual_assignment')
    and decided_by is null and decided_at is null and decision_reason is null
    and evidence_check = 'unchecked');

create policy agent_insert on public.suggested_contacts for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent())
    and status = 'proposed' and contact_id is null and decided_by is null);

create policy agent_insert on public.drafts for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent())
    and status = 'pending' and created_by = (select auth.uid())
    and reviewed_by is null and reviewed_at is null and sent_by is null and sent_at is null);

create policy agent_insert on public.activities for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent())
    and channel = 'note' and direction = 'internal' and user_id = (select auth.uid()));

create policy agent_insert on public.tasks for insert to authenticated
  with check ((select private.is_member()) and (select private.is_agent()) and not done and not is_client_commitment);

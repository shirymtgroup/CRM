-- Hardening (step 6 of the rewrite): close the direct-write holes left beside the gate functions, add the missing
-- indexes, and enforce the rules of docs/rule-inventory.md that were still open and fit the database.
-- supabase/tests/policies.test.mjs holds the access matrix (every table x caller x action) that this file leaves, and
-- supabase/tests/hardening.test.mjs the rules added here.
--
-- 1. Direct writes that a gate replaces are dropped. A policy is dropped only when (a) no code path performs that
--    write directly and (b) a gate function performs it, or the table is history that must not change. Proof, on
--    2026-12-14: `grep -rn "\.insert(\|\.update(\|\.delete(\|\.upsert(" apps/web/src packages/mcp/src supabase/functions`
--    writes only to activities (insert), companies (insert, update, delete), contacts (insert, update, delete), leads
--    (insert, update), tasks (insert, update, delete), watch_lists (delete) and exclusions (update category). The MCP
--    server writes nothing directly (all through rpc). tools/import-legacy writes a SQL file run by the owner (no policy
--    applies). So no direct write to meetings, search_sessions, search_templates, search_template_versions, settings,
--    watch_list_entries, evidence_sources, evidence_facts or message_templates exists, nor an insert into watch_lists or
--    an insert or delete on exclusions.
-- 2. The gates that wrote those tables with the caller's rights become SECURITY DEFINER (each starts with
--    private.require_person(), so only a listed person, never an agent, gets past it). The audit and via_agent triggers
--    read the caller's token, so rows still record the real person.
-- 3. Kept on purpose (no gate exists, a screen may need them): companies, contacts, leads, tasks, activities, offerings
--    and profiles (allow-list) writes; watch_lists update and delete; watch_list_entries delete; exclusions update;
--    search_templates delete; message_templates delete.
--
-- Errors: 42501 not allowed, P0002 not found, 23514 a rule refused, 23505 already there. Messages are plain English.

-- ================================================================ 1. agents: only through the session gates

-- start_search_session, record_skipped_company, submit_lead, next_watch_list_entries, mark_watch_list_checked and
-- finish_search_session (all SECURITY DEFINER) write sessions and watch-list checks. A direct insert let an agent open
-- a session past the owner, size and watch-list checks (R-SES-02 to R-SES-04); a direct update let it change the
-- counts and the skipped list (R-SES-12, R-CARD-17).
drop policy agent_insert on public.search_sessions;
drop policy agent_update_own on public.search_sessions;
drop policy agent_update on public.watch_list_entries;

-- ================================================================ 2. persons: only through the gates

-- Meetings: schedule_meeting, change_meeting, cancel_meeting, complete_meeting (R-MEET-01 to R-MEET-08). A direct
-- write skipped the attendee checks (R-MEET-02, R-MEET-04). Cancelling replaces deleting.
drop policy person_insert on public.meetings;
drop policy person_update on public.meetings;
drop policy person_delete on public.meetings;

-- Search sessions: the session gates above; a session is a log (a template's deletion still removes its sessions by
-- the foreign key, which no policy checks).
drop policy person_insert on public.search_sessions;
drop policy person_update on public.search_sessions;
drop policy person_delete on public.search_sessions;

-- Search templates: save_search_template, set_search_template_status (R-TPL-02 to R-TPL-10). Delete stays.
drop policy person_insert on public.search_templates;
drop policy person_update on public.search_templates;

-- Template versions: written by save_search_template only; never changed (R-TPL-08). A template's deletion removes
-- them by the foreign key.
drop policy person_insert on public.search_template_versions;
drop policy person_delete on public.search_template_versions;

-- Settings: save_outreach_settings (R-SET-01, R-ORS-01 to R-ORS-03).
drop policy person_insert on public.settings;
drop policy person_update on public.settings;
drop policy person_delete on public.settings;

-- Watch lists: import_watch_list creates them (R-WL-01 to R-WL-03). Rename and delete stay.
drop policy person_insert on public.watch_lists;

-- Watch-list entries: import_watch_list, add_watch_list_rows, send_watch_list_entries_to_review. Delete stays.
drop policy person_insert on public.watch_list_entries;
drop policy person_update on public.watch_list_entries;

-- Exclusions: exclude_company, remove_exclusion, replace_shepha_list, add_do_not_contact, remove_do_not_contact,
-- opt_out_contact, and the decisions that exclude a company (R-EXC-*, R-SHE-*, R-DNC-*). The category edit stays.
drop policy person_insert on public.exclusions;
drop policy person_delete on public.exclusions;

-- Evidence: written by submit_lead, suggest_contact and send_watch_list_entries_to_review only; it records what a
-- source said and is not edited (R-CO-13, R-EVI-*). A company's deletion removes its facts by the foreign key.
drop policy person_insert on public.evidence_sources;
drop policy person_update on public.evidence_sources;
drop policy person_delete on public.evidence_sources;
drop policy person_insert on public.evidence_facts;
drop policy person_update on public.evidence_facts;
drop policy person_delete on public.evidence_facts;

-- Message templates: save_message_template. Delete stays.
drop policy person_insert on public.message_templates;
drop policy person_update on public.message_templates;

-- The gates that wrote these tables with the caller's rights.
alter function public.schedule_meeting(text, timestamptz, bigint, bigint, integer, text, bigint[], uuid[]) security definer;
alter function public.change_meeting(bigint, text, timestamptz, integer, text, bigint[], uuid[]) security definer;
alter function public.cancel_meeting(bigint, text) security definer;
alter function public.complete_meeting(bigint, text, text, jsonb, text) security definer;
alter function public.save_search_template(bigint, jsonb, jsonb, text) security definer;
alter function public.set_search_template_status(bigint, text) security definer;
alter function public.import_watch_list(text, text, text, jsonb) security definer;
alter function public.add_watch_list_rows(bigint, jsonb) security definer;
alter function public.send_watch_list_entries_to_review(bigint, bigint[], bigint) security definer;
alter function public.exclude_company(text, text, text, text, bigint) security definer;
alter function public.remove_exclusion(bigint) security definer;
alter function public.replace_shepha_list(jsonb) security definer;
-- Called by decide_lead, close_lead and set_lead_step (which keep the caller's rights: leads, companies, activities
-- and tasks stay writable by a person). In the private schema, which the API does not expose.
alter function private.exclude_company(bigint, text) security definer;

-- ================================================================ 3. indexes

-- Every foreign key gets an index that starts with its column (deletes and joins on the referenced row; the
-- performance advisor's unindexed_foreign_keys). The tables are small, so the cost on writes is negligible.
create index activities_contact on public.activities (contact_id);
create index activities_user on public.activities (user_id);
create index audit_log_actor on public.audit_log (actor_id);
create index companies_outreach_owner on public.companies (outreach_owner_id);
create index contacts_source on public.contacts (source_id);
create index contacts_verified_by on public.contacts (verified_by);
create index drafts_company on public.drafts (company_id);
create index drafts_created_by on public.drafts (created_by);
create index drafts_reviewed_by on public.drafts (reviewed_by);
create index drafts_sent_by on public.drafts (sent_by);
create index evidence_facts_session on public.evidence_facts (search_session_id);
create index evidence_facts_source on public.evidence_facts (source_id);
create index exclusions_contact on public.exclusions (contact_id);
create index exclusions_created_by on public.exclusions (created_by);
create index leads_decided_by on public.leads (decided_by);
create index leads_evidence_source on public.leads (evidence_source_id);
create index leads_owner on public.leads (owner_id);
create index leads_template on public.leads (search_template_id);
create index leads_template_version on public.leads (search_template_version_id);
create index meetings_contact on public.meetings (contact_id);
create index search_sessions_requested_by on public.search_sessions (requested_by);
create index search_sessions_template_version on public.search_sessions (search_template_version_id);
create index search_sessions_watch_list on public.search_sessions (watch_list_id);
create index search_template_versions_created_by on public.search_template_versions (created_by);
create index search_templates_current_version on public.search_templates (current_version_id);
create index search_templates_owner on public.search_templates (owner_id);
create index tasks_meeting on public.tasks (meeting_id);
create index watch_list_entries_lead on public.watch_list_entries (lead_id);
create index watch_lists_created_by on public.watch_lists (created_by);

-- drafts_contact_status (contact_id, status) covers every lookup by contact.
drop index public.drafts_contact;

-- ================================================================ 4. rules still open

-- R-TPL-10: an active template has an owner. Removing a person from the allow-list is refused while they own an active
-- template (pause it or give it another owner first; docs/OPERATIONS.md).
alter table public.search_templates
  add constraint search_templates_active_owner check (status <> 'active' or owner_id is not null);

-- R-TPL-08: every version has a change note of at most 3,000 characters (save_search_template checked it only for a
-- new version, not for version 1).
alter table public.search_template_versions
  add constraint search_template_versions_change_note check (char_length(change_note) between 1 and 3000);

-- R-SET-04: an offering's code and line never change; its two names are 1 to 200 characters.
alter table public.offerings
  add constraint offerings_names check (char_length(name_en) between 1 and 200 and char_length(name_he) between 1 and 200);

create function private.offering_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.code is distinct from old.code or new.line is distinct from old.line then
    raise exception 'An offering''s code and line cannot change.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger offering_rules before update on public.offerings
  for each row execute function private.offering_rules();

-- R-CO-02: a contact's e-mail looks like x@y.z (the web form's check).
alter table public.contacts
  add constraint contacts_email_format check (email is null or email ~ '^[^[:space:]]+@[^[:space:]]+\.[^[:space:]]+$');

-- R-SUG-05, R-SUG-06, R-SUG-07: a contact's status moves only from suggested to confirmed or dismissed. Confirming a
-- suggestion makes it verified from its source (who and when are set by the contact_verification trigger, which runs
-- after this one) and sets a preferred channel when none is given: email, else linkedin, else switchboard. It is
-- refused (23505, DETAIL the contact id) when the company already has a confirmed contact with the same name key.
-- Rows written outside a request (data copy, maintenance) are kept as given.
create function private.contact_confirm() returns trigger
language plpgsql set search_path = ''
as $$
declare
  other_id bigint;
  source_url text;
begin
  if (select auth.uid()) is null or new.status is not distinct from old.status then
    return new;
  end if;
  if old.status <> 'suggested' or new.status not in ('confirmed', 'dismissed') then
    raise exception 'Only a suggested contact can be confirmed or dismissed.' using errcode = '23514';
  end if;
  if new.status = 'dismissed' then
    return new;
  end if;
  select c.id into other_id from public.contacts c
  where c.company_id = new.company_id and c.id <> new.id and c.status = 'confirmed'
    and private.name_key(c.full_name) = private.name_key(new.full_name)
  order by c.id limit 1;
  if other_id is not null then
    raise exception '% is already a confirmed contact of this company (contact %).', new.full_name, other_id
      using errcode = '23505', detail = other_id::text;
  end if;
  if not new.verified and new.source_id is not null then
    select s.url into source_url from public.evidence_sources s where s.id = new.source_id;
    if source_url is not null and char_length(source_url) <= 300 then
      new.verified := true;
      new.verified_source := source_url;
    end if;
  end if;
  new.preferred_channel := coalesce(new.preferred_channel,
    case when new.email is not null then 'email' when new.linkedin_url is not null then 'linkedin' else 'switchboard' end);
  return new;
end $$;

create trigger contact_confirm before update of status on public.contacts
  for each row execute function private.contact_confirm();

-- R-EVI-09: a job posting or distributor page counts only while it is live. A person marks it live or gone; the time
-- is stored. Other trigger kinds cannot be checked here. (No table constraint: the score replay in tools/score-parity
-- sets the mark on every trigger kind, as the old score did, and the real data has none on other kinds.)

create function public.set_trigger_live(p_lead_id bigint, p_live boolean) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  lead public.leads;
begin
  perform private.require_person();
  if p_live is null then
    raise exception 'Say whether the page is still live.' using errcode = '22023';
  end if;
  select * into lead from public.leads l where l.id = p_lead_id for update;
  if lead.id is null then
    raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
  end if;
  if lead.trigger_kind is null or lead.trigger_kind not in ('job_posting', 'distributor_search') then
    raise exception 'Only a job posting or a distributor search can be checked as live.' using errcode = '23514';
  end if;
  update public.leads set trigger_live = p_live, trigger_checked_at = now() where id = p_lead_id returning * into lead;
  return lead;
end $$;

-- R-TASK-04: 1 to 500 tasks are marked done at once; every id must exist, or none is changed. Returns how many.
create function public.complete_tasks(p_ids bigint[]) returns integer
language plpgsql set search_path = ''
as $$
declare
  wanted integer;
  found integer;
begin
  perform private.require_person();
  select count(distinct i) into wanted from unnest(coalesce(p_ids, '{}')) i where i is not null;
  if wanted = 0 or wanted > 500 or array_position(p_ids, null) is not null then
    raise exception 'Choose 1 to 500 tasks.' using errcode = '22023';
  end if;
  select count(*) into found from (select t.id from public.tasks t where t.id = any (p_ids) for update) x;
  if found <> wanted then
    raise exception 'Some of the chosen tasks were not found; nothing was changed.' using errcode = 'P0002';
  end if;
  update public.tasks set done = true where id = any (p_ids) and not done;
  return wanted;
end $$;

-- ================================================================ 5. who may call what

revoke all on function private.offering_rules(), private.contact_confirm() from public, anon, authenticated;
revoke all on function public.set_trigger_live(bigint, boolean), public.complete_tasks(bigint[]) from public, anon;
grant execute on function public.set_trigger_live(bigint, boolean), public.complete_tasks(bigint[]) to authenticated;

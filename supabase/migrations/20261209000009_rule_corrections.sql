-- Five corrections to the rules of migration 8. Rule ids refer to docs/rule-inventory.md.
--  1. R-REV-02: a lead is decided only once it has an owner; assign_lead gives it one.
--  2. R-DEAL-09: a timeline activity always has a company.
--  3. R-MEET-07 to R-MEET-09: a meeting becomes done only through complete_meeting.
--  4. R-CO-16: other names are stored without blanks or repeats.
--  5. R-EXC-04: an exclusion made by name gets linked to the company once the company is known.

-- ================================================================ 1. leads: an owner before a decision (R-REV-02)

-- Gives a lead its owner, in any status. A lead waiting for an owner (manual_assignment) goes to the review queue.
create function public.assign_lead(p_lead_id bigint, p_owner_id uuid) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  lead public.leads;
begin
  perform private.require_person();
  if p_owner_id is null or not exists (select 1 from public.profiles p where p.id = p_owner_id) then
    raise exception 'The owner must be a listed person.' using errcode = '23514';
  end if;
  update public.leads l set
    owner_id = p_owner_id,
    status = case when l.status = 'manual_assignment' then 'needs_review' else l.status end
  where l.id = p_lead_id returning * into lead;
  if lead.id is null then
    raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
  end if;
  return lead;
end $$;

-- As in migration 8, except that a lead without an owner is refused for every decision (so the decider no longer
-- becomes the owner, and the defer and verify tasks always go to the owner).
create or replace function public.decide_lead(
  p_lead_id bigint, p_decision text, p_reason text default null, p_note text default null, p_defer_until date default null
) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  lead public.leads;
  note text := nullif(btrim(coalesce(p_note, '')), '');
  come_back date;
  evidence_url text;
  template public.search_templates;
begin
  select * into lead from public.leads l where l.id = p_lead_id for update;
  if lead.id is null then
    raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
  end if;
  if lead.status not in ('needs_review', 'manual_assignment', 'verify', 'deferred') then
    raise exception 'This lead was already decided.' using errcode = '23514';
  end if;
  if lead.owner_id is null then
    raise exception 'Assign an owner before deciding.' using errcode = '23514';
  end if;
  if p_decision not in ('accept', 'verify', 'defer', 'reject') then
    raise exception 'The decision must be accept, verify, defer or reject.' using errcode = '23514';
  end if;
  if char_length(coalesce(note, '')) > 1000 then
    raise exception 'The note can be at most 1,000 characters.' using errcode = '23514';
  end if;
  if p_decision = 'reject' and p_reason is null then
    raise exception 'Rejecting needs a reason.' using errcode = '23514';
  end if;
  if p_decision <> 'reject' and p_reason is not null then
    raise exception 'A reason is given only when rejecting.' using errcode = '23514';
  end if;
  if note is null and (p_decision in ('verify', 'defer') or (p_decision = 'reject' and p_reason = 'other')) then
    raise exception 'This decision needs a note.' using errcode = '23514';
  end if;
  if p_defer_until is not null and p_decision <> 'defer' then
    raise exception 'A come-back date is given only when deferring.' using errcode = '23514';
  end if;
  if p_decision = 'defer' then
    come_back := coalesce(p_defer_until, (now() at time zone 'utc')::date + 90);
    if come_back <= (now() at time zone 'utc')::date then
      raise exception 'The come-back date must be after today.' using errcode = '23514';
    end if;
  end if;
  select * into template from public.search_templates t where t.id = lead.search_template_id;

  -- Accept opens the lead at the first stage (or the stage it already had), with the template's deal model, else retainer.
  update public.leads set
    status = case p_decision when 'accept' then 'open' when 'verify' then 'verify' when 'defer' then 'deferred' else 'rejected' end,
    stage = case when p_decision = 'accept' then coalesce(stage, 'approach') else stage end,
    deal_model = case when p_decision = 'accept' then coalesce(deal_model, template.default_deal_model, 'retainer') else deal_model end,
    decision_reason = p_reason,
    decision_note = note,
    defer_until = come_back,
    decided_by = actor,
    decided_at = now(),
    review_seconds = case when opened_at is null then null else greatest(0, extract(epoch from now() - opened_at)::integer) end
  where id = p_lead_id returning * into lead;

  if p_decision = 'accept' then
    update public.companies set outreach_owner_id = lead.owner_id
    where id = lead.company_id and outreach_owner_id is null;
    select s.url into evidence_url from public.evidence_sources s where s.id = lead.evidence_source_id;
    insert into public.activities (company_id, lead_id, channel, direction, summary, occurred_at, user_id)
    values (lead.company_id, lead.id, 'note', 'internal',
            left('Lead accepted' || coalesce(' (' || template.code || ')', '') || ': ' || lead.business_need
                 || coalesce(E'\nEvidence: ' || evidence_url, '') || coalesce(E'\n' || note, ''), 5000),
            now(), actor);
  elsif p_decision = 'reject' then
    perform private.exclude_company(lead.company_id, note);
  elsif p_decision = 'defer' then
    insert into public.tasks (company_id, lead_id, description, assignee_id, due_date)
    values (lead.company_id, lead.id, left('Come back (deferred): ' || lead.business_need || ' – ' || note, 500),
            lead.owner_id, come_back);
  else
    insert into public.tasks (company_id, lead_id, description, assignee_id, due_date)
    values (lead.company_id, lead.id, left('Verify: ' || note, 500), lead.owner_id,
            (now() at time zone 'utc')::date + 7);
  end if;
  return lead;
end $$;

-- ================================================================ 2. an activity always has a company (R-DEAL-09)

-- Not null when no row lacks a company (none in the rehearsal or the old data); otherwise a check that holds from now on.
do $$
begin
  if exists (select 1 from public.activities a where a.company_id is null) then
    alter table public.activities add constraint activities_company_required check (company_id is not null) not valid;
  else
    alter table public.activities alter column company_id set not null;
  end if;
end $$;

-- ================================================================ 3. meetings: done only with a summary (R-MEET-07 to R-MEET-09)

-- As in migration 8, plus: a plain update moves the status only between scheduled and cancelled.
create or replace function private.meeting_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.lead_id is not null and not exists (
    select 1 from public.leads l where l.id = new.lead_id and l.company_id is not distinct from new.company_id) then
    raise exception 'A lead linked to a meeting must belong to the meeting''s company.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.status = 'done' then
    raise exception 'A summarised meeting cannot be changed.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.status = 'done' and coalesce(current_setting('ymt.meeting_complete', true), '') <> 'on' then
    raise exception 'A meeting is completed with its summary, not by changing its status.' using errcode = '23514';
  end if;
  return new;
end $$;

-- Completes a scheduled meeting: summary and decisions, the tasks it produced, a timeline note and, optionally, the
-- linked lead's next stage. p_tasks: [{"description", "assignee_id", "due_date"?, "is_client_commitment"?}].
create function public.complete_meeting(
  p_meeting_id bigint, p_summary text, p_decisions text default null, p_tasks jsonb default '[]', p_stage text default null
) returns public.meetings
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  meeting public.meetings;
  lead public.leads;
  v_summary text := nullif(btrim(coalesce(p_summary, '')), '');
  v_decisions text := nullif(btrim(coalesce(p_decisions, '')), '');
  v_tasks jsonb := coalesce(p_tasks, '[]');
  v_task jsonb;
  v_contact bigint;
begin
  select * into meeting from public.meetings m where m.id = p_meeting_id for update;
  if meeting.id is null then
    raise exception 'Meeting % was not found.', p_meeting_id using errcode = 'P0002';
  end if;
  if meeting.status <> 'scheduled' then
    raise exception 'Only a scheduled meeting can be completed.' using errcode = '23514';
  end if;
  if v_summary is null then
    raise exception 'A meeting summary is required.' using errcode = '23514';
  end if;
  if char_length(v_summary) > 10000 then
    raise exception 'The summary can be at most 10,000 characters.' using errcode = '23514';
  end if;
  if char_length(coalesce(v_decisions, '')) > 5000 then
    raise exception 'The decisions can be at most 5,000 characters.' using errcode = '23514';
  end if;

  if jsonb_typeof(v_tasks) <> 'array' then
    raise exception 'The tasks must be a list.' using errcode = '23514';
  end if;
  for v_task in select t.value from jsonb_array_elements(v_tasks) t loop
    if jsonb_typeof(v_task) <> 'object' then
      raise exception 'Each task must be an object.' using errcode = '23514';
    end if;
    if coalesce(btrim(v_task ->> 'description'), '') = '' then
      raise exception 'Each task needs a description.' using errcode = '23514';
    end if;
    if char_length(btrim(v_task ->> 'description')) > 500 then
      raise exception 'A task description can be at most 500 characters.' using errcode = '23514';
    end if;
    if coalesce(v_task ->> 'assignee_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.profiles p where p.id = (v_task ->> 'assignee_id')::uuid) then
      raise exception 'Each task needs an assignee who is a listed person.' using errcode = '23514';
    end if;
    if v_task ->> 'due_date' is not null and (v_task ->> 'due_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'A task due date must be written YYYY-MM-DD.' using errcode = '23514';
    end if;
    if v_task -> 'is_client_commitment' is not null and jsonb_typeof(v_task -> 'is_client_commitment') not in ('boolean', 'null') then
      raise exception 'A task''s client commitment must be true or false.' using errcode = '23514';
    end if;
  end loop;

  if p_stage is not null then
    if meeting.lead_id is null then
      raise exception 'Moving a stage needs a lead linked to the meeting.' using errcode = '23514';
    end if;
    select * into lead from public.leads l where l.id = meeting.lead_id for update;
    if lead.status <> 'open' then
      raise exception 'Only an open lead can move to another stage.' using errcode = '23514';
    end if;
    if p_stage not in ('approach', 'meeting', 'quote') then
      raise exception 'The stage must be approach, meeting or quote.' using errcode = '23514';
    end if;
  end if;

  perform set_config('ymt.meeting_complete', 'on', true);
  update public.meetings set status = 'done', summary = v_summary, decisions = v_decisions
  where id = p_meeting_id returning * into meeting;
  perform set_config('ymt.meeting_complete', 'off', true);

  insert into public.tasks (company_id, meeting_id, lead_id, description, assignee_id, due_date, is_client_commitment)
  select meeting.company_id, meeting.id, meeting.lead_id, btrim(t.value ->> 'description'), (t.value ->> 'assignee_id')::uuid,
         (t.value ->> 'due_date')::date, coalesce((t.value ->> 'is_client_commitment')::boolean, false)
  from jsonb_array_elements(v_tasks) with ordinality as t(value, ord)
  order by t.ord;

  -- The timeline belongs to a company: a meeting with none gets no note. Its person is named when they are of that company.
  if meeting.company_id is not null then
    select c.id into v_contact from public.contacts c where c.id = meeting.contact_id and c.company_id = meeting.company_id;
    insert into public.activities (company_id, lead_id, contact_id, channel, direction, summary, occurred_at, user_id)
    values (meeting.company_id, meeting.lead_id, v_contact, 'meeting', 'internal', left(meeting.title || ': ' || v_summary, 5000),
            now(), actor);
  end if;

  -- The lead's own trigger times the change and writes the "stage:" note.
  if p_stage is not null then
    update public.leads set stage = p_stage where id = meeting.lead_id;
  end if;
  return meeting;
end $$;

-- ================================================================ 4. other names without blanks or repeats (R-CO-16)

-- Keeps the first of each name key, in order, trimmed; leaves out a name whose key is empty or is the company name's.
create function private.clean_other_names(p_name text, p_other_names text[]) returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array(
    select o.name from (
      select btrim(u.name) as name, private.name_key(u.name) as key, u.ord,
             row_number() over (partition by private.name_key(u.name) order by u.ord) as nth
      from unnest(coalesce(p_other_names, '{}')) with ordinality as u(name, ord)
      where u.name is not null) o
    where o.nth = 1 and o.key <> '' and o.key is distinct from private.name_key(p_name)
    order by o.ord), '{}')
$$;

create or replace function private.company_name_keys() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.other_names := private.clean_other_names(new.name, new.other_names);
  new.name_keys := array(
    select k.key from (
      select private.name_key(u.name) as key, min(u.ord) as ord
      from unnest(array[new.name] || new.other_names) with ordinality as u(name, ord)
      group by 1) k
    where k.key <> ''
    order by k.ord);
  return new;
end $$;

-- ================================================================ 5. an exclusion made by name finds its company (R-EXC-04)

-- The host of a web address, lower-case and without "www." ("https://www.Acme.com/about" -> "acme.com").
create function private.website_host(p_url text) returns text
language sql immutable set search_path = ''
as $$
  select nullif(regexp_replace(regexp_replace(regexp_replace(lower(btrim(coalesce(p_url, ''))),
    '^[a-z][a-z0-9+.-]*://', ''), '[/?#:].*$', ''), '^www\.', ''), '')
$$;

-- Security definer because an agent adding a company cannot update exclusions; it does only this link.
create function private.link_company_exclusion() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  host text := private.website_host(new.website);
begin
  if exists (select 1 from public.exclusions e where e.kind = 'company' and e.company_id = new.id) then
    return null;
  end if;
  update public.exclusions set company_id = new.id
  where id = (
    select e.id from public.exclusions e
    where e.kind = 'company' and e.company_id is null
      and (e.name_key = any(new.name_keys) or (host is not null and private.website_host(e.domain) = host))
    order by e.id limit 1);
  return null;
end $$;

-- After the name-keys trigger has set name_keys. The website is watched too: the domain is the second way to match.
create trigger link_company_exclusion after insert or update of name, other_names, website on public.companies
  for each row execute function private.link_company_exclusion();

-- ================================================================ 6. rows already there (not history, like the move in migration 8)

alter table public.companies disable trigger audit;
alter table public.companies disable trigger companies_touch;
alter table public.exclusions disable trigger audit;

-- Other names stored before this rule are cleaned the same way (only rows that change are touched).
update public.companies c set other_names = c.other_names
where c.other_names is distinct from private.clean_other_names(c.name, c.other_names);

-- Exclusions made by name whose company is already known get linked: each company to at most one entry, each entry to
-- at most one company, the oldest first.
with candidates as (
  select e.id as exclusion_id, c.id as company_id,
         row_number() over (partition by c.id order by e.id) as per_company,
         row_number() over (partition by e.id order by c.id) as per_exclusion
  from public.exclusions e
  join public.companies c on e.name_key = any(c.name_keys)
    or (private.website_host(c.website) is not null and private.website_host(e.domain) = private.website_host(c.website))
  where e.kind = 'company' and e.company_id is null
    and not exists (select 1 from public.exclusions x where x.kind = 'company' and x.company_id = c.id))
update public.exclusions e set company_id = k.company_id
from candidates k
where k.exclusion_id = e.id and k.per_company = 1 and k.per_exclusion = 1;

alter table public.companies enable trigger audit;
alter table public.companies enable trigger companies_touch;
alter table public.exclusions enable trigger audit;

-- ================================================================ 7. who may call what

revoke all on all functions in schema private from public, anon;
grant execute on function private.clean_other_names(text, text[]), private.website_host(text) to authenticated;
revoke all on function public.assign_lead(bigint, uuid),
  public.complete_meeting(bigint, text, text, jsonb, text) from public, anon;
grant execute on function public.assign_lead(bigint, uuid),
  public.complete_meeting(bigint, text, text, jsonb, text) to authenticated;

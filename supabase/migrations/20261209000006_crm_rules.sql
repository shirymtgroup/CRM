-- CRM core rules, enforced by the database because the browser writes to it directly.
-- Rule ids refer to docs/rule-inventory.md.

-- ---------------------------------------------------------------- field limits (R-CO-03, R-CO-30, R-DEAL-01, R-TASK-01, R-MEET-01)
-- "not valid": applies to every new or changed row; rows copied from the old app are not re-checked.
alter table public.companies
  add constraint companies_text_limits check (
    char_length(name) between 1 and 200 and char_length(industry) between 1 and 120 and char_length(country) between 1 and 80
    and (notes is null or char_length(notes) <= 5000)) not valid,
  add constraint companies_numbers check (
    (employee_count is null or employee_count >= 0) and (annual_revenue_usd is null or annual_revenue_usd >= 0)) not valid;
alter table public.contacts
  add constraint contacts_text_limits check (
    char_length(full_name) between 1 and 120 and (job_title is null or char_length(job_title) <= 120)
    and (phone is null or char_length(phone) <= 40) and (country is null or char_length(country) <= 80)) not valid;
alter table public.deals
  add constraint deals_text_limits check (char_length(title) between 1 and 200 and (close_note is null or char_length(close_note) <= 1000)) not valid,
  add constraint deals_numbers check (expected_value_usd >= 0 and actual_revenue_usd >= 0 and followups_sent >= 0) not valid;
alter table public.tasks
  add constraint tasks_text_limits check (char_length(description) between 1 and 500 and char_length(assignee) between 1 and 120) not valid;
alter table public.meetings
  add constraint meetings_text_limits check (
    char_length(title) between 1 and 200 and (location is null or char_length(location) <= 200)
    and (attendees is null or char_length(attendees) <= 500) and (summary is null or char_length(summary) <= 10000)
    and (decisions is null or char_length(decisions) <= 5000)) not valid;
alter table public.activities
  add constraint activities_text_limits check (char_length(summary) between 1 and 5000) not valid;
alter table public.workflows
  add constraint workflows_text_limits check (char_length(name_he) between 1 and 120 and char_length(name_en) between 1 and 120) not valid;

-- ---------------------------------------------------------------- workflows (R-DEAL-07, R-DEAL-08)

create function private.workflow_rules() returns trigger
language plpgsql set search_path = ''
as $$
declare
  known text[] := array['research', 'outreach', 'call', 'meeting', 'proposal', 'contract'];
  given text[];
begin
  if jsonb_typeof(new.stages) <> 'array' or jsonb_array_length(new.stages) = 0 then
    raise exception 'A workflow needs at least one stage.' using errcode = '23514';
  end if;
  select array_agg(value) into given from jsonb_array_elements_text(new.stages);
  if exists (select 1 from unnest(given) s where s <> all (known)) then
    raise exception 'A workflow can only use the known stages: %.', array_to_string(known, ', ') using errcode = '23514';
  end if;
  if (select count(distinct s) from unnest(given) s) <> array_length(given, 1) then
    raise exception 'A workflow cannot list a stage twice.' using errcode = '23514';
  end if;
  -- Stages are stored in the fixed order, whatever order was sent.
  select jsonb_agg(k order by ord) into new.stages from unnest(known) with ordinality as u(k, ord) where k = any (given);
  if tg_op = 'UPDATE' and exists (
    select 1 from public.deals d where d.workflow_id = new.id and d.status = 'open' and d.stage <> all (given)) then
    raise exception 'A stage cannot be removed from a workflow while an open deal is in it.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger workflow_rules before insert or update of stages on public.workflows
  for each row execute function private.workflow_rules();

-- ---------------------------------------------------------------- deals (R-DEAL-01 to R-DEAL-06, R-DEAL-13)

create function private.deal_rules() returns trigger
language plpgsql set search_path = ''
as $$
declare
  workflow public.workflows;
begin
  select * into workflow from public.workflows w where w.id = new.workflow_id;
  if tg_op = 'INSERT' then
    if not workflow.active then
      raise exception 'A deal cannot be created on an inactive workflow.' using errcode = '23514';
    end if;
    -- A new deal starts at the first stage of its workflow unless a stage is given.
    new.stage := coalesce(nullif(new.stage, ''), workflow.stages ->> 0);
    new.owner_id := coalesce(new.owner_id, (select auth.uid()));
  end if;
  if tg_op = 'INSERT' or new.stage is distinct from old.stage or new.workflow_id is distinct from old.workflow_id then
    if not workflow.stages ? new.stage then
      raise exception 'The stage "%" is not part of this deal''s workflow.', new.stage using errcode = '23514';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if new.stage is distinct from old.stage then
      new.stage_changed_at := now();
      new.last_activity_at := now();
    end if;
    if new.status is distinct from old.status then
      if new.status = 'open' then
        -- Reopening: back to open at the stage it had, with nothing left of the closing.
        new.closed_at := null;
        new.close_reason := null;
        new.close_note := null;
      else
        new.closed_at := coalesce(new.closed_at, now());
      end if;
    end if;
  elsif new.status <> 'open' then
    new.closed_at := coalesce(new.closed_at, now());
  end if;
  if new.status = 'won' and new.close_reason is not null then
    raise exception 'A won deal has no close reason.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger deal_rules before insert or update on public.deals
  for each row execute function private.deal_rules();

-- A stage change is written to the company's timeline.
create function private.deal_stage_note() returns trigger
language plpgsql set search_path = ''
as $$
begin
  insert into public.activities (company_id, deal_id, channel, direction, summary, occurred_at, user_id)
  values (new.company_id, new.id, 'note', 'internal', 'stage: ' || old.stage || ' → ' || new.stage, now(), (select auth.uid()));
  return null;
end $$;

create trigger deal_stage_note after update of stage on public.deals
  for each row when (old.stage is distinct from new.stage) execute function private.deal_stage_note();

-- ---------------------------------------------------------------- activities (R-DEAL-09)

create function private.activity_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.deal_id is not null and not exists (
    select 1 from public.deals d where d.id = new.deal_id and d.company_id is not distinct from new.company_id) then
    raise exception 'The deal of an activity must belong to the same company.' using errcode = '23514';
  end if;
  if new.contact_id is not null and new.company_id is not null and exists (
    select 1 from public.contacts c where c.id = new.contact_id and c.company_id is distinct from new.company_id) then
    raise exception 'The contact of an activity must belong to the same company.' using errcode = '23514';
  end if;
  -- Moves the deal's last activity forward, never back.
  if new.deal_id is not null then
    update public.deals set last_activity_at = new.occurred_at where id = new.deal_id and last_activity_at < new.occurred_at;
  end if;
  return new;
end $$;

create trigger activity_rules before insert on public.activities
  for each row execute function private.activity_rules();

-- ---------------------------------------------------------------- contacts: role verification (R-CO-31 to R-CO-34)

create function private.contact_verification() returns trigger
language plpgsql set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if actor is null then
    return new; -- not a request from the app (data copy, maintenance): values are kept as given
  end if;
  if not new.verified then
    new.verified_source := null;
    new.verified_by := null;
    new.verified_at := null;
    return new;
  end if;
  if coalesce(btrim(new.verified_source), '') = '' then
    raise exception 'A contact can be marked verified only with a source.' using errcode = '23514';
  end if;
  if char_length(new.verified_source) > 300 then
    raise exception 'The verification source can be at most 300 characters.' using errcode = '23514';
  end if;
  -- The date moves only when the verification is new, its source changed, or the role was checked again on purpose.
  if tg_op = 'INSERT' or not old.verified or old.verified_source is distinct from new.verified_source
     or current_setting('ymt.role_check', true) = 'on' then
    new.verified_by := actor;
    new.verified_at := now();
  else
    new.verified_by := old.verified_by;
    new.verified_at := old.verified_at;
  end if;
  return new;
end $$;

create trigger contact_verification before insert or update on public.contacts
  for each row execute function private.contact_verification();

-- "Role checked today": the person confirms, with a source, that the contact still holds the role.
create function public.check_contact_role(p_contact_id bigint, p_source text) returns public.contacts
language plpgsql set search_path = ''
as $$
declare
  result public.contacts;
begin
  if not (select private.is_person()) then
    raise exception 'Only a signed-in person can confirm a role.' using errcode = '42501';
  end if;
  perform set_config('ymt.role_check', 'on', true);
  update public.contacts set verified = true, verified_source = p_source where id = p_contact_id returning * into result;
  perform set_config('ymt.role_check', 'off', true);
  if result.id is null then
    raise exception 'Contact % was not found.', p_contact_id using errcode = 'P0002';
  end if;
  return result;
end $$;

-- ---------------------------------------------------------------- meetings (R-MEET-06, R-MEET-07)

create function private.meeting_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.deal_id is not null and not exists (
    select 1 from public.deals d where d.id = new.deal_id and d.company_id is not distinct from new.company_id) then
    raise exception 'A deal linked to a meeting must belong to the meeting''s company.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.status = 'done' then
    raise exception 'A summarised meeting cannot be changed.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger meeting_rules before insert or update on public.meetings
  for each row execute function private.meeting_rules();

-- ---------------------------------------------------------------- who may call what

revoke all on all functions in schema private from public, anon;
grant execute on function private.is_agent(), private.is_member(), private.is_person() to authenticated;
revoke all on function public.check_contact_role(bigint, text) from public, anon;
grant execute on function public.check_contact_role(bigint, text) to authenticated;

-- Meeting gates (step 5 of the rewrite): scheduling a meeting from a lead or a company with its attendees, changing
-- (rescheduling) it and cancelling it with a reason. Completing it with the summary, decisions and tasks is
-- public.complete_meeting (migration 9). Rule ids refer to docs/rule-inventory.md, area 7 (R-MEET-*); the old code is
-- server/src/routes/meetings.js.
--
-- What migrations 6, 8 and 9 already enforce, unchanged here: title 1-200, location and attendees at most 200 and 500,
-- duration 5-720 (R-MEET-01, constraints); a linked lead belongs to the meeting's company (R-MEET-06, trigger); a done
-- meeting cannot change and a plain update moves the status only between scheduled and cancelled (R-MEET-07, trigger);
-- create, change and cancel are audited (R-MEET-11, audit trigger).
--
-- Added here:
--  * attendees as lists: the company's confirmed people (attendee_contact_ids) and YMT people (attendee_person_ids).
--    `attendees` keeps the names as text (written by these functions; free text in rows from the old app).
--  * cancel_reason.
--  * schedule_meeting: R-MEET-01, R-MEET-02, R-MEET-04, attendees checked; from an open lead at stage approach the
--    lead moves to stage meeting (the lead's trigger writes the "stage:" note).
--  * change_meeting: R-MEET-07 (rename, move, change place and attendees) for a scheduled meeting.
--  * cancel_meeting: R-MEET-07 (cancel), with an optional reason.
-- Not built: R-MEET-03 (a typed organisation name creates a company) and R-MEET-05 (a new person typed while
-- scheduling): the screens schedule from a lead or a company, and a new person is added to the company first.
--
-- Who may call what: a person only (private.require_person). An agent may not schedule, change or cancel meetings.
-- Plain inserts and updates by a person stay allowed by the policies (as before); the screens use these functions.
--
-- Errors: 42501 not allowed, P0002 not found, 23514 a rule refused, 22023 a bad value. Messages are plain English.

-- ================================================================ 1. columns

alter table public.meetings
  add column attendee_contact_ids bigint[] not null default '{}',
  add column attendee_person_ids uuid[] not null default '{}',
  add column cancel_reason text;

alter table public.meetings
  add constraint meetings_cancel_reason check (cancel_reason is null or char_length(cancel_reason) <= 1000) not valid;

-- The Meetings screen reads by status and time; "mine" is the organiser or a YMT attendee.
create index meetings_status_time on public.meetings (status, scheduled_at);
create index meetings_organizer on public.meetings (organizer_id);
create index meetings_attendee_people on public.meetings using gin (attendee_person_ids);

-- ================================================================ 2. helpers

-- Trimmed text, null when empty.
create function private.meeting_text(p_value text) returns text
language sql immutable set search_path = ''
as $$ select nullif(btrim(coalesce(p_value, '')), '') $$;

-- Checks the fields every scheduled meeting has (R-MEET-01). A null argument is not checked (change_meeting keeps it).
create function private.check_meeting_fields(p_title text, p_duration_minutes integer, p_location text) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_title is not null and char_length(p_title) > 200 then
    raise exception 'The meeting title can be at most 200 characters.' using errcode = '23514';
  end if;
  if p_duration_minutes is not null and p_duration_minutes not between 5 and 720 then
    raise exception 'A meeting lasts 5 to 720 minutes.' using errcode = '23514';
  end if;
  if p_location is not null and char_length(p_location) > 200 then
    raise exception 'The place or link can be at most 200 characters.' using errcode = '23514';
  end if;
end $$;

-- Resolves and checks the attendees of a meeting (R-MEET-02, R-MEET-04):
--  * each contact exists (P0002) and is confirmed;
--  * the company is p_company_id, else the company of the first contact that has one;
--  * a contact of another company is refused; a contact without a company is attached to the meeting's company;
--  * without a company there must be at least one contact;
--  * each YMT attendee is a listed person.
-- Returns the company, the lists without repeats (in the given order) and the names as one text.
create function private.meeting_attendees(
  p_company_id bigint, p_contact_ids bigint[], p_person_ids uuid[],
  out company_id bigint, out contact_ids bigint[], out person_ids uuid[], out names text
)
language plpgsql set search_path = ''
as $$
declare
  v_id bigint;
  v_person uuid;
  v_contact public.contacts;
begin
  company_id := p_company_id;
  contact_ids := '{}';
  person_ids := '{}';

  foreach v_id in array coalesce(p_contact_ids, '{}') loop
    if v_id is null then
      raise exception 'A person invited to a meeting needs an id.' using errcode = '22023';
    end if;
    if not v_id = any (contact_ids) then
      contact_ids := contact_ids || v_id;
    end if;
  end loop;
  foreach v_person in array coalesce(p_person_ids, '{}') loop
    if v_person is null then
      raise exception 'A YMT attendee needs an id.' using errcode = '22023';
    end if;
    if not v_person = any (person_ids) then
      person_ids := person_ids || v_person;
    end if;
  end loop;

  -- First pass: every contact exists and is confirmed; the company comes from the first one that has one.
  foreach v_id in array contact_ids loop
    select * into v_contact from public.contacts c where c.id = v_id;
    if v_contact.id is null then
      raise exception 'Contact % was not found.', v_id using errcode = 'P0002';
    end if;
    if v_contact.status <> 'confirmed' then
      raise exception '% is not a confirmed contact: confirm them before inviting them.', v_contact.full_name using errcode = '23514';
    end if;
    if company_id is null then
      company_id := v_contact.company_id;
    end if;
  end loop;

  if company_id is null and cardinality(contact_ids) = 0 then
    raise exception 'A meeting needs a company or a person.' using errcode = '23514';
  end if;

  -- Second pass: nobody belongs to another company; a person without one joins the meeting's company.
  foreach v_id in array contact_ids loop
    select * into v_contact from public.contacts c where c.id = v_id;
    if company_id is not null and v_contact.company_id is not null and v_contact.company_id <> company_id then
      raise exception '% belongs to another company.', v_contact.full_name using errcode = '23514';
    end if;
    if company_id is not null and v_contact.company_id is null then
      update public.contacts set company_id = meeting_attendees.company_id where id = v_id;
    end if;
  end loop;

  foreach v_person in array person_ids loop
    if not exists (select 1 from public.profiles p where p.id = v_person) then
      raise exception 'Each YMT attendee must be a listed person.' using errcode = '23514';
    end if;
  end loop;

  select left(string_agg(n.name, ', ' order by n.ord), 500) into names
  from (
    select c.full_name as name, a.ord from unnest(contact_ids) with ordinality as a(id, ord) join public.contacts c on c.id = a.id
    union all
    select p.display_name, 100000 + a.ord from unnest(person_ids) with ordinality as a(id, ord) join public.profiles p on p.id = a.id
  ) n;
end $$;

-- ================================================================ 3. schedule (R-MEET-01, R-MEET-02, R-MEET-04, R-MEET-06)

-- Schedules a meeting. With p_lead_id the meeting belongs to that open lead and its company; else to p_company_id, or
-- to the company of the first person invited. The first person invited is the meeting's person (contact_id). The
-- signed-in person organises it. A lead at stage approach moves to stage meeting.
create function public.schedule_meeting(
  p_title text,
  p_scheduled_at timestamptz,
  p_lead_id bigint default null,
  p_company_id bigint default null,
  p_duration_minutes integer default 60,
  p_location text default null,
  p_contact_ids bigint[] default '{}',
  p_person_ids uuid[] default '{}'
) returns public.meetings
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  v_title text := private.meeting_text(p_title);
  v_location text := private.meeting_text(p_location);
  v_company bigint := p_company_id;
  v_contacts bigint[];
  v_people uuid[];
  v_names text;
  lead public.leads;
  meeting public.meetings;
begin
  if v_title is null then
    raise exception 'A meeting needs a title.' using errcode = '23514';
  end if;
  if p_scheduled_at is null then
    raise exception 'A meeting needs a date and time.' using errcode = '23514';
  end if;
  perform private.check_meeting_fields(v_title, coalesce(p_duration_minutes, 60), v_location);

  if p_lead_id is not null then
    select * into lead from public.leads l where l.id = p_lead_id for update;
    if lead.id is null then
      raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
    end if;
    if lead.status <> 'open' then
      raise exception 'A meeting is scheduled from an open lead.' using errcode = '23514';
    end if;
    if p_company_id is not null and p_company_id <> lead.company_id then
      raise exception 'The lead belongs to another company.' using errcode = '23514';
    end if;
    v_company := lead.company_id;
  elsif v_company is not null and not exists (select 1 from public.companies c where c.id = v_company) then
    raise exception 'Company % was not found.', v_company using errcode = 'P0002';
  end if;

  select a.company_id, a.contact_ids, a.person_ids, a.names into v_company, v_contacts, v_people, v_names
  from private.meeting_attendees(v_company, p_contact_ids, p_person_ids) a;

  insert into public.meetings (company_id, lead_id, contact_id, title, scheduled_at, duration_minutes, location, attendees,
    attendee_contact_ids, attendee_person_ids, organizer_id)
  values (v_company, lead.id, v_contacts[1], v_title, p_scheduled_at, coalesce(p_duration_minutes, 60), v_location,
    v_names, v_contacts, v_people, actor)
  returning * into meeting;

  if lead.id is not null and lead.stage = 'approach' then
    update public.leads set stage = 'meeting' where id = lead.id;
  end if;
  return meeting;
end $$;

-- ================================================================ 4. change and cancel (R-MEET-07)

-- Changes a scheduled meeting: title, time, length, place and attendees. A null argument keeps the value; an empty
-- p_location clears the place. Attendee lists, when given, replace the old ones (and the names in `attendees`).
create function public.change_meeting(
  p_meeting_id bigint,
  p_title text default null,
  p_scheduled_at timestamptz default null,
  p_duration_minutes integer default null,
  p_location text default null,
  p_contact_ids bigint[] default null,
  p_person_ids uuid[] default null
) returns public.meetings
language plpgsql set search_path = ''
as $$
declare
  meeting public.meetings;
  v_contacts bigint[];
  v_title text := private.meeting_text(p_title);
  v_location text := private.meeting_text(p_location);
begin
  perform private.require_person();
  select * into meeting from public.meetings m where m.id = p_meeting_id for update;
  if meeting.id is null then
    raise exception 'Meeting % was not found.', p_meeting_id using errcode = 'P0002';
  end if;
  if meeting.status <> 'scheduled' then
    raise exception 'Only a scheduled meeting can be changed.' using errcode = '23514';
  end if;
  if p_title is not null and v_title is null then
    raise exception 'A meeting needs a title.' using errcode = '23514';
  end if;
  perform private.check_meeting_fields(v_title, p_duration_minutes, v_location);

  if p_contact_ids is not null or p_person_ids is not null then
    select a.company_id, a.contact_ids, a.person_ids, a.names
    into meeting.company_id, v_contacts, meeting.attendee_person_ids, meeting.attendees
    from private.meeting_attendees(meeting.company_id,
      coalesce(p_contact_ids, meeting.attendee_contact_ids), coalesce(p_person_ids, meeting.attendee_person_ids)) a;
    meeting.attendee_contact_ids := v_contacts;
    meeting.contact_id := v_contacts[1];
  end if;

  update public.meetings set
    title = coalesce(v_title, title),
    scheduled_at = coalesce(p_scheduled_at, scheduled_at),
    duration_minutes = coalesce(p_duration_minutes, duration_minutes),
    location = case when p_location is null then location else v_location end,
    company_id = meeting.company_id,
    contact_id = meeting.contact_id,
    attendee_contact_ids = meeting.attendee_contact_ids,
    attendee_person_ids = meeting.attendee_person_ids,
    attendees = meeting.attendees
  where id = p_meeting_id
  returning * into meeting;
  return meeting;
end $$;

-- Cancels a scheduled meeting, with an optional reason (at most 1,000 characters).
create function public.cancel_meeting(p_meeting_id bigint, p_reason text default null) returns public.meetings
language plpgsql set search_path = ''
as $$
declare
  meeting public.meetings;
  v_reason text := private.meeting_text(p_reason);
begin
  perform private.require_person();
  select * into meeting from public.meetings m where m.id = p_meeting_id for update;
  if meeting.id is null then
    raise exception 'Meeting % was not found.', p_meeting_id using errcode = 'P0002';
  end if;
  if meeting.status <> 'scheduled' then
    raise exception 'Only a scheduled meeting can be cancelled.' using errcode = '23514';
  end if;
  if char_length(coalesce(v_reason, '')) > 1000 then
    raise exception 'The reason can be at most 1,000 characters.' using errcode = '23514';
  end if;
  update public.meetings set status = 'cancelled', cancel_reason = v_reason where id = p_meeting_id returning * into meeting;
  return meeting;
end $$;

-- ================================================================ 5. who may call what

revoke all on function private.meeting_text(text), private.check_meeting_fields(text, integer, text),
  private.meeting_attendees(bigint, bigint[], uuid[]) from public, anon;
grant execute on function private.meeting_text(text), private.check_meeting_fields(text, integer, text),
  private.meeting_attendees(bigint, bigint[], uuid[]) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.schedule_meeting(text, timestamptz, bigint, bigint, integer, text, bigint[], uuid[])',
    'public.change_meeting(bigint, text, timestamptz, integer, text, bigint[], uuid[])',
    'public.cancel_meeting(bigint, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

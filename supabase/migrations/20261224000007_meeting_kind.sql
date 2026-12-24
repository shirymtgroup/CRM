-- R-MEET-12: a meeting says how it is held: by phone, by video or in person. The lead's card, the call preparation and
-- the timeline then speak of the same thing. Meetings made before have no kind. The two gates below are those of
-- migration 12 with one more argument, p_kind; a caller that leaves it out works as before.

set local lock_timeout = '5s';

alter table public.meetings add column kind text
  constraint meetings_kind_check check (kind in ('phone', 'video', 'in_person'));

-- contract: nothing loses a function here. Both are made again below, in this transaction, under the same name; the deployed
-- app names its arguments and does not send p_kind, which has a default.
drop function public.schedule_meeting(text, timestamptz, bigint, bigint, integer, text, bigint[], uuid[]);
drop function public.change_meeting(bigint, text, timestamptz, integer, text, bigint[], uuid[]);

create function public.schedule_meeting(
  p_title text,
  p_scheduled_at timestamptz,
  p_lead_id bigint default null,
  p_company_id bigint default null,
  p_duration_minutes integer default 60,
  p_location text default null,
  p_contact_ids bigint[] default '{}',
  p_person_ids uuid[] default '{}',
  p_kind text default null
) returns public.meetings
language plpgsql security definer set search_path = ''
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
    attendee_contact_ids, attendee_person_ids, organizer_id, kind)
  values (v_company, lead.id, v_contacts[1], v_title, p_scheduled_at, coalesce(p_duration_minutes, 60), v_location,
    v_names, v_contacts, v_people, actor, p_kind)
  returning * into meeting;

  if lead.id is not null and lead.stage = 'approach' then
    update public.leads set stage = 'meeting' where id = lead.id;
  end if;
  return meeting;
end $$;

-- A null argument keeps the value.
create function public.change_meeting(
  p_meeting_id bigint,
  p_title text default null,
  p_scheduled_at timestamptz default null,
  p_duration_minutes integer default null,
  p_location text default null,
  p_contact_ids bigint[] default null,
  p_person_ids uuid[] default null,
  p_kind text default null
) returns public.meetings
language plpgsql security definer set search_path = ''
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
    kind = coalesce(p_kind, kind),
    company_id = meeting.company_id,
    contact_id = meeting.contact_id,
    attendee_contact_ids = meeting.attendee_contact_ids,
    attendee_person_ids = meeting.attendee_person_ids,
    attendees = meeting.attendees
  where id = p_meeting_id
  returning * into meeting;
  return meeting;
end $$;

revoke all on function public.schedule_meeting(text, timestamptz, bigint, bigint, integer, text, bigint[], uuid[], text),
  public.change_meeting(bigint, text, timestamptz, integer, text, bigint[], uuid[], text) from public, anon;
grant execute on function public.schedule_meeting(text, timestamptz, bigint, bigint, integer, text, bigint[], uuid[], text),
  public.change_meeting(bigint, text, timestamptz, integer, text, bigint[], uuid[], text) to authenticated;

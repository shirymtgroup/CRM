-- LinkedIn in three steps (R-FLOW-28, R-BOARD-03, R-BOARD-06 in docs/rule-inventory.md). "linkedin_sent" was used both for a
-- connection request and for a message. A request comes first, and only an accepted one lets a message go out, so:
--  1. leads.approach_step takes two more values: invite_sent and invite_accepted. linkedin_sent now means a message.
--  2. private.board_status and set_tracker_status know them. A request sent is an outbound LinkedIn entry, so that its day is
--     known; an accepted one is an internal note. Setting invite_sent on a lead that said linkedin_sent or invite_accepted
--     corrects the status: nothing went out at that moment, and the note says so.
-- No row changes here: which of today's linkedin_sent leads are requests is for a person to say. The rest of the two
-- functions is as in 20261220000001_companies_board.sql and 20261224000002_status_correction.sql.
set local lock_timeout = '5s';

alter table public.leads
  drop constraint leads_approach_step_check,
  add constraint leads_approach_step_check check (approach_step in ('not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent'));

create or replace function private.board_status(p_status text, p_stage text, p_close_reason text, p_approach_step text) returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_status in ('needs_review', 'manual_assignment', 'verify') then 'in_review'
    when p_status = 'deferred' then 'deferred'
    when p_status = 'rejected' then 'rejected'
    when p_status = 'won' then 'won'
    when p_status = 'lost' then
      case when p_close_reason in ('not_interested', 'no_answer', 'not_relevant') then p_close_reason else 'closed_other' end
    when p_stage = 'meeting' then 'meeting'
    when p_stage = 'quote' then 'proposal'
    when p_approach_step in ('not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent') then p_approach_step
    else 'not_started'
  end
$$;

create or replace function public.set_tracker_status(p_company_id bigint, p_status text, p_note text default null) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  note text := nullif(private.trim_text(coalesce(p_note, '')), '');
  company public.companies;
  lead public.leads;
  previous text;
  to_lost boolean;
  new_stage text;
  new_step text;
  was_accepted boolean;
  default_model text;
  message_channel text;
begin
  if p_status is null or p_status not in ('not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent',
                                           'meeting', 'proposal',
                                           'not_interested', 'no_answer', 'not_relevant') then
    raise exception 'The status must be one of the board statuses.' using errcode = '23514';
  end if;
  if char_length(coalesce(note, '')) > 1000 then
    raise exception 'The note can be at most 1,000 characters.' using errcode = '23514';
  end if;
  -- The company row is locked so that two people setting the status of a company without a lead make one lead.
  select * into company from public.companies c where c.id = p_company_id for update;
  if company.id is null then
    raise exception 'Company % was not found.', p_company_id using errcode = 'P0002';
  end if;

  to_lost := p_status in ('not_interested', 'no_answer', 'not_relevant');
  new_stage := case p_status when 'meeting' then 'meeting' when 'proposal' then 'quote'
                             when 'not_interested' then null when 'no_answer' then null when 'not_relevant' then null
                             else 'approach' end;
  new_step := case when p_status in ('not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent') then p_status end;

  select * into lead from public.leads l where l.company_id = company.id
  order by (l.status = 'open') desc, l.created_at desc, l.id desc limit 1 for update;
  if lead.id is null then
    previous := 'no_lead';
    insert into public.leads (company_id, origin, status, stage, owner_id, relationship_role, target_country, need_type,
                              business_need, deal_model)
    values (company.id, 'manual', 'open', coalesce(new_stage, 'approach'), coalesce(company.outreach_owner_id, actor), 'unknown',
            'Unknown', 'other', company.name, 'retainer')
    returning * into lead;
  else
    previous := private.board_status(lead.status, lead.stage, lead.close_reason, lead.approach_step);
    if previous = p_status and note is null then
      return lead;
    end if;
  end if;

  was_accepted := lead.status in ('open', 'won', 'lost');
  select t.default_deal_model into default_model from public.search_templates t where t.id = lead.search_template_id;
  update public.leads l set
    status = case when to_lost then 'lost' else 'open' end,
    stage = coalesce(new_stage, l.stage, 'approach'),
    approach_step = coalesce(new_step, l.approach_step),
    deal_model = coalesce(l.deal_model, default_model, 'retainer'),
    owner_id = coalesce(l.owner_id, actor),
    decision_reason = case when was_accepted then l.decision_reason end,
    decided_by = case when was_accepted then l.decided_by else actor end,
    decided_at = case when was_accepted then l.decided_at else now() end,
    defer_until = case when was_accepted then l.defer_until end,
    close_reason = case when to_lost then p_status end,
    close_note = case when to_lost then coalesce(note, l.close_note) end,
    closed_at = case when not to_lost then null when l.status = 'lost' then l.closed_at else now() end
  where l.id = lead.id returning * into lead;

  if previous <> p_status and previous not in ('meeting', 'proposal')
     and (new_step in ('linkedin_sent', 'email_sent', 'reminder_sent')
          or (new_step = 'invite_sent' and previous not in ('invite_accepted', 'linkedin_sent'))) then
    message_channel := case when new_step in ('invite_sent', 'linkedin_sent') then 'linkedin' when new_step = 'email_sent' then 'email' else
      coalesce((select a.channel from public.activities a where a.lead_id = lead.id and a.direction = 'outbound'
                order by a.occurred_at desc, a.id desc limit 1), 'email') end;
    insert into public.activities (company_id, lead_id, channel, direction, summary, occurred_at, user_id)
    values (lead.company_id, lead.id, message_channel, 'outbound',
            left(case new_step when 'invite_sent' then 'LinkedIn connection request sent' when 'linkedin_sent' then 'LinkedIn message sent' when 'email_sent' then 'Email sent'
                 else 'Reminder sent' end || ' (set on the board)' || coalesce(' – ' || note, ''), 5000), now(), actor);
  else
    insert into public.activities (company_id, lead_id, channel, direction, summary, occurred_at, user_id)
    values (lead.company_id, lead.id, 'note', 'internal',
            left('Status set on the board: ' || p_status || coalesce(' – ' || note, ''), 5000), now(), actor);
  end if;
  -- The activity moved the lead's last activity time.
  select * into lead from public.leads l where l.id = lead.id;
  return lead;
end $$;

revoke all on function public.set_tracker_status(bigint, text, text) from public, anon;
grant execute on function public.set_tracker_status(bigint, text, text) to authenticated;

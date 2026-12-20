-- The companies board (R-BOARD-01 to R-BOARD-09 in docs/rule-inventory.md). The team kept its outreach in a tracker
-- sheet: one row per company with a status, an owner, a next step, "approach again?" and the original reason it was
-- disqualified. The board shows the same, read from the company and its current lead.
--  1. companies: reapproach, original_disqualification, search_template_codes. A person edits them directly (the
--     existing person_update policy; an agent has no write policy on companies).
--  2. leads: approach_step, how far the first approach got while the lead is open in stage approach.
--  3. The board status is not stored. It is computed from the current lead (private.board_status, the SQL copy of
--     boardStatus in packages/domain/src/tracker.ts) and written back through one gate, set_tracker_status, which applies
--     trackerFields of the same file.

-- ================================================================ 1. companies

-- A list of search template codes: each in the format of search_templates.code, at most 20.
create function private.valid_template_codes(p text[]) returns boolean
language sql immutable set search_path = ''
as $$
  select cardinality(p) <= 20 and not exists (select 1 from unnest(p) c where c is null or c !~ '^[A-Z0-9]{2,12}$')
$$;

alter table public.companies
  -- Whether to approach the company again after its lead was closed. Empty: not decided.
  add column reapproach text check (reapproach in ('approach', 'check_first', 'do_not_approach')),
  -- Why the company was first left out, as the tracker sheet had it. Free text.
  add column original_disqualification text check (char_length(original_disqualification) <= 500),
  -- The codes of the search templates the company is worked under ("mandate" on screen), e.g. {SH1,SH3}. A code need
  -- not name a template in the CRM (the sheet has codes of its own).
  add column search_template_codes text[] not null default '{}' check (private.valid_template_codes(search_template_codes));

-- ================================================================ 2. leads

-- Meaningful while the lead is open in stage approach; kept as it is when the lead moves on or closes. Empty reads as
-- not_started. Set by set_tracker_status (or a person's direct update); an agent has no write on leads.
alter table public.leads
  add column approach_step text check (approach_step in ('not_started', 'linkedin_sent', 'email_sent', 'reminder_sent'));

-- ================================================================ 3. the board status

-- boardStatus() of packages/domain/src/tracker.ts. Kept equal by supabase/tests/board.test.mjs.
create function private.board_status(p_status text, p_stage text, p_close_reason text, p_approach_step text) returns text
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
    when p_approach_step in ('not_started', 'linkedin_sent', 'email_sent', 'reminder_sent') then p_approach_step
    else 'not_started'
  end
$$;

-- R-BOARD-03 to R-BOARD-09. A person sets the board status of a company. p_status is one of the nine tracker statuses:
-- not_started, linkedin_sent, email_sent, reminder_sent, meeting, proposal, not_interested, no_answer, not_relevant.
-- The current lead is the company's newest open lead, else its newest lead (currentLead in tracker.ts); a company
-- without a lead gets one made by hand. Then trackerFields(p_status) is applied:
--  open statuses -> open; stage approach (with the approach step) / meeting / quote; a closing is cleared
--  lost statuses -> lost with the close reason = the status; closed_at kept when it was already lost; note kept unless
--                   a new one is given; the stage kept
-- A lead not accepted before is accepted by hand (decided by and at, come-back date and decision reason cleared). The
-- lead gets a deal model and an owner when it has none. One timeline entry: an outbound message for the three
-- message statuses when the status changes, else an internal note (the stage trigger adds its "stage:" note). Nothing
-- happens when the status is already the one asked and no note is given.
create function public.set_tracker_status(p_company_id bigint, p_status text, p_note text default null) returns public.leads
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
  if p_status is null or p_status not in ('not_started', 'linkedin_sent', 'email_sent', 'reminder_sent', 'meeting', 'proposal',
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
  new_step := case when p_status in ('not_started', 'linkedin_sent', 'email_sent', 'reminder_sent') then p_status end;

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

  if new_step in ('linkedin_sent', 'email_sent', 'reminder_sent') and previous <> p_status then
    message_channel := case new_step when 'linkedin_sent' then 'linkedin' when 'email_sent' then 'email' else
      coalesce((select a.channel from public.activities a where a.lead_id = lead.id and a.direction = 'outbound'
                order by a.occurred_at desc, a.id desc limit 1), 'email') end;
    insert into public.activities (company_id, lead_id, channel, direction, summary, occurred_at, user_id)
    values (lead.company_id, lead.id, message_channel, 'outbound',
            left(case new_step when 'linkedin_sent' then 'LinkedIn message sent' when 'email_sent' then 'Email sent'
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

revoke all on function private.board_status(text, text, text, text), private.valid_template_codes(text[]) from public, anon;
grant execute on function private.board_status(text, text, text, text), private.valid_template_codes(text[]) to authenticated;
revoke all on function public.set_tracker_status(bigint, text, text) from public, anon;
grant execute on function public.set_tracker_status(bigint, text, text) to authenticated;

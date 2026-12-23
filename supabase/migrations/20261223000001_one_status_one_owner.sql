-- One status and one owner on every screen (R-BOARD-10, R-BOARD-11, R-FLOW-27 in docs/rule-inventory.md).
-- The companies board read the approach step and the lead flow read the drafts, so a message recorded in one did not
-- show in the other; and a company could stay without an owner although its lead had one.
--  1. A message marked sent in the CRM moves the lead's approach step. (The other way round, the lead flow now reads the
--     approach step: packages/domain/src/leadFlow.ts.)
--  2. The company's outreach owner follows the owner of its current accepted lead.
--  3. Setting a lead back to "approved" by hand also puts its approach step back to not started.
--  4. The rows that are out of step today are put right, once.

set local lock_timeout = '5s';

-- ================================================================ 1. a sent draft moves the approach step

-- The step a sent draft means. A follow-up is a reminder; a first approach is named after its channel.
create function private.approach_step_of(p_kind text, p_channel text) returns text
language sql immutable set search_path = ''
as $$
  select case when p_kind = 'approach_followup' then 'reminder_sent' when p_channel = 'linkedin' then 'linkedin_sent' else 'email_sent' end
$$;

-- Only an open lead in stage approach moves. A first approach to a second person does not take back a reminder.
create function private.draft_moves_approach() returns trigger
language plpgsql set search_path = ''
as $$
declare
  step text := private.approach_step_of(new.kind, new.channel);
begin
  if new.status = 'sent' and new.lead_id is not null and (tg_op = 'INSERT' or old.status is distinct from 'sent') then
    update public.leads l set approach_step = step
    where l.id = new.lead_id and l.status = 'open' and l.stage = 'approach' and l.approach_step is distinct from step
      and (step = 'reminder_sent' or l.approach_step is distinct from 'reminder_sent');
  end if;
  return new;
end $$;

create trigger draft_moves_approach after insert or update of status on public.drafts
  for each row execute function private.draft_moves_approach();

-- ================================================================ 2. the company's owner follows its lead

-- Only an accepted lead counts (the owner of a lead in review is its reviewer), and only the company's current one
-- (R-BOARD-09). A lead without an owner leaves the company as it is.
create function private.company_owner_follows_lead() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.owner_id is not null and new.status in ('open', 'won', 'lost') and new.id = (
    select l.id from public.leads l where l.company_id = new.company_id
    order by (l.status = 'open') desc, l.created_at desc, l.id desc limit 1) then
    update public.companies c set outreach_owner_id = new.owner_id
    where c.id = new.company_id and c.outreach_owner_id is distinct from new.owner_id;
  end if;
  return new;
end $$;

create trigger company_owner_follows_lead after insert or update of owner_id, status on public.leads
  for each row execute function private.company_owner_follows_lead();

revoke all on function private.approach_step_of(text, text), private.draft_moves_approach(), private.company_owner_follows_lead() from public, anon;
grant execute on function private.approach_step_of(text, text), private.draft_moves_approach(), private.company_owner_follows_lead() to authenticated;

-- ================================================================ 3. the step "approved" set by hand

-- As in migration 10, with the approach_step line added: "approved" is the place before the first message (R-FLOW-27).
create or replace function public.set_lead_step(p_lead_id bigint, p_step text, p_note text default null) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  lead public.leads;
  note text := nullif(private.trim_text(coalesce(p_note, '')), '');
  default_model text;
begin
  if p_step is null or p_step not in ('review', 'approved', 'meeting', 'quote', 'won', 'rejected', 'deferred') then
    raise exception 'The step must be review, approved, meeting, quote, won, rejected or deferred.' using errcode = '23514';
  end if;
  if char_length(coalesce(note, '')) > 1000 then
    raise exception 'The note can be at most 1,000 characters.' using errcode = '23514';
  end if;
  select * into lead from public.leads l where l.id = p_lead_id for update;
  if lead.id is null then
    raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
  end if;

  if p_step = 'review' then
    update public.leads l set status = case when l.owner_id is null then 'manual_assignment' else 'needs_review' end,
      decision_reason = null, decision_note = null, decided_by = null, decided_at = null, defer_until = null
    where l.id = lead.id returning * into lead;
  elsif p_step = 'rejected' then
    update public.leads l set status = 'rejected', decision_reason = 'other', decision_note = coalesce(note, 'Set by hand'),
      decided_by = actor, decided_at = now()
    where l.id = lead.id returning * into lead;
    perform private.exclude_company(lead.company_id, note);
  elsif p_step = 'deferred' then
    update public.leads l set status = 'deferred', decision_reason = null, decision_note = note, decided_by = actor, decided_at = now(),
      defer_until = (now() at time zone 'utc')::date + 90
    where l.id = lead.id returning * into lead;
  else
    if lead.owner_id is null then
      raise exception 'Assign an owner before setting this step.' using errcode = '23514';
    end if;
    select t.default_deal_model into default_model from public.search_templates t where t.id = lead.search_template_id;
    update public.leads l set
      status = case when p_step = 'won' then 'won' else 'open' end,
      stage = case p_step when 'approved' then 'approach' when 'meeting' then 'meeting' else 'quote' end,
      approach_step = case when p_step = 'approved' then 'not_started' else l.approach_step end,
      deal_model = coalesce(l.deal_model, default_model, 'retainer'),
      decision_reason = case when l.status in ('open', 'won', 'lost') then l.decision_reason end,
      decided_by = case when l.status in ('open', 'won', 'lost') then l.decided_by else actor end,
      decided_at = case when l.status in ('open', 'won', 'lost') then l.decided_at else now() end,
      defer_until = case when l.status in ('open', 'won', 'lost') then l.defer_until end,
      close_reason = null,
      close_note = case when p_step = 'won' then l.close_note end,
      closed_at = case when p_step <> 'won' then null when l.status = 'won' then l.closed_at else now() end
    where l.id = lead.id returning * into lead;
  end if;
  insert into public.activities (company_id, lead_id, channel, direction, summary, occurred_at, user_id)
  values (lead.company_id, lead.id, 'note', 'internal', left('Step set by hand: ' || p_step || coalesce(' – ' || note, ''), 5000), now(), actor);
  return lead;
end $$;

-- ================================================================ 4. what is out of step today

-- Leads with a message sent in the CRM that the board still shows as not started. A later step is never taken back.
update public.leads l set approach_step = (
  select private.approach_step_of(d.kind, d.channel) from public.drafts d where d.lead_id = l.id and d.status = 'sent'
  order by (d.kind = 'approach_followup') desc, d.sent_at desc nulls last, d.id desc limit 1)
where l.status = 'open' and l.stage = 'approach' and coalesce(l.approach_step, 'not_started') = 'not_started'
  and exists (select 1 from public.drafts d where d.lead_id = l.id and d.status = 'sent');

-- Companies whose current accepted lead has an owner the company does not show.
update public.companies c set outreach_owner_id = x.owner_id
from (select distinct on (l.company_id) l.company_id, l.owner_id, l.status from public.leads l
      order by l.company_id, (l.status = 'open') desc, l.created_at desc, l.id desc) x
where x.company_id = c.id and x.owner_id is not null and x.status in ('open', 'won', 'lost')
  and c.outreach_owner_id is distinct from x.owner_id;

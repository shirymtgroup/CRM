-- Gate functions for lead cards: the review decision, closing a company and reopening it.
-- Each one is several writes that must happen together, so the browser calls the function instead of writing rows.
-- They run with the caller's rights: the access policies still apply. Rule ids refer to docs/rule-inventory.md.

-- ---------------------------------------------------------------- helpers

-- The same result as normalizeName() in packages/domain (compared in the tests).
create function private.name_key(p_name text) returns text
language sql immutable set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(
      replace(regexp_replace(lower(p_name), 'בע"?מ', '', 'g'), '(demo)', ''),
      '\m(ltd|limited|inc|incorporated|corp|corporation|llc|plc|gmbh|co|company|group|holdings|bm|b\.m)\M\.?', '', 'g'),
    '[^[:alnum:]]+', ' ', 'g'))
$$;

create function private.require_person() returns uuid
language plpgsql stable set search_path = ''
as $$
begin
  if not (select private.is_person()) then
    raise exception 'Only a signed-in person can do this.' using errcode = '42501';
  end if;
  return (select auth.uid());
end $$;

-- R-EXC-03, R-EXC-04: a company already on the list stays as it is.
create function private.exclude_company(p_company_id bigint, p_reason text) returns void
language plpgsql set search_path = ''
as $$
declare
  company_name text;
begin
  if exists (select 1 from public.excluded_companies e where e.company_id = p_company_id) then
    return;
  end if;
  select c.name into company_name from public.companies c where c.id = p_company_id;
  insert into public.excluded_companies (company_id, name, name_key, reason)
  values (p_company_id, company_name, private.name_key(company_name), nullif(btrim(left(p_reason, 500)), ''));
end $$;

-- R-REV-10 to R-REV-13: the card's one deal; opened when missing.
create function private.open_default_deal(p_card public.lead_cards) returns bigint
language plpgsql set search_path = ''
as $$
declare
  deal_id bigint;
  template public.search_templates;
  workflow_id bigint;
  deal_title text;
begin
  select d.id into deal_id from public.deals d where d.lead_card_id = p_card.id;
  if deal_id is not null then
    return deal_id;
  end if;
  select * into template from public.search_templates t where t.id = p_card.search_template_id;
  select w.id into workflow_id from public.workflows w where w.id = template.default_workflow_id and w.active;
  if workflow_id is null then
    select w.id into workflow_id from public.workflows w where w.active order by w.id limit 1;
  end if;
  if workflow_id is null then
    raise exception 'There is no active workflow to open a deal in.' using errcode = '23514';
  end if;
  deal_title := left(coalesce(template.code || ': ', '') || p_card.business_need, 120);
  insert into public.deals (company_id, workflow_id, title, stage, deal_model, owner_id, lead_card_id)
  values (p_card.company_id, workflow_id, deal_title, '', coalesce(template.default_deal_model, 'retainer'),
          coalesce(p_card.owner_id, (select auth.uid())), p_card.id)
  returning id into deal_id;
  insert into public.activities (company_id, deal_id, channel, direction, summary, occurred_at, user_id)
  values (p_card.company_id, deal_id, 'note', 'internal', 'Deal opened from lead card: ' || deal_title, now(), (select auth.uid()));
  return deal_id;
end $$;

create function private.display_name_of(p_profile uuid) returns text
language sql stable set search_path = ''
as $$ select p.display_name from public.profiles p where p.id = p_profile $$;

-- ---------------------------------------------------------------- the review decision (R-REV-01 to R-REV-17)

create function public.decide_lead_card(
  p_card_id bigint, p_decision text, p_reason text default null, p_note text default null, p_defer_until date default null
) returns public.lead_cards
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  card public.lead_cards;
  note text := nullif(btrim(coalesce(p_note, '')), '');
  come_back date;
  assignee text;
  evidence_url text;
  template_code text;
begin
  select * into card from public.lead_cards c where c.id = p_card_id for update;
  if card.id is null then
    raise exception 'Lead card % was not found.', p_card_id using errcode = 'P0002';
  end if;
  if card.status not in ('draft', 'needs_review', 'manual_assignment', 'verify', 'deferred') then
    raise exception 'This lead card was already decided.' using errcode = '23514';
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

  update public.lead_cards set
    status = case p_decision when 'accept' then 'accepted' when 'verify' then 'verify' when 'defer' then 'deferred' else 'rejected' end,
    decision_reason = p_reason,
    decision_note = note,
    defer_until = come_back,
    decided_by = actor,
    decided_at = now(),
    review_seconds = case when opened_at is null then null else greatest(0, extract(epoch from now() - opened_at)::integer) end
  where id = p_card_id returning * into card;

  assignee := coalesce(private.display_name_of(coalesce(card.owner_id, actor)), 'YMT');
  if p_decision = 'accept' then
    update public.companies set outreach_owner_id = coalesce(card.owner_id, actor)
    where id = card.company_id and outreach_owner_id is null;
    select s.url into evidence_url from public.evidence_sources s where s.id = card.evidence_source_id;
    select t.code into template_code from public.search_templates t where t.id = card.search_template_id;
    insert into public.activities (company_id, channel, direction, summary, occurred_at, user_id)
    values (card.company_id, 'note', 'internal',
            left('Lead card accepted' || coalesce(' (' || template_code || ')', '') || ': ' || card.business_need
                 || coalesce(E'\nEvidence: ' || evidence_url, '') || coalesce(E'\n' || note, ''), 5000),
            now(), actor);
    perform private.open_default_deal(card);
  elsif p_decision = 'reject' then
    perform private.exclude_company(card.company_id, note);
  elsif p_decision = 'defer' then
    insert into public.tasks (company_id, description, assignee, due_date)
    values (card.company_id, left('Come back (deferred): ' || card.business_need || ' – ' || note, 500), assignee, come_back);
  else
    insert into public.tasks (company_id, description, assignee, due_date)
    values (card.company_id, left('Verify: ' || note, 500), assignee, (now() at time zone 'utc')::date + 7);
  end if;
  return card;
end $$;

-- ---------------------------------------------------------------- closing a company (R-DEAL-11, R-DEAL-12)

create function public.close_lead_card(
  p_card_id bigint, p_outcome text, p_reason text default null, p_note text default null, p_dont_suggest boolean default false
) returns public.deals
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  card public.lead_cards;
  deal public.deals;
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into card from public.lead_cards c where c.id = p_card_id for update;
  if card.id is null then
    raise exception 'Lead card % was not found.', p_card_id using errcode = 'P0002';
  end if;
  if card.status <> 'accepted' then
    raise exception 'Only an accepted lead card can be closed.' using errcode = '23514';
  end if;
  if p_outcome not in ('won', 'lost') then
    raise exception 'The outcome must be won or lost.' using errcode = '23514';
  end if;
  if p_outcome = 'lost' and p_reason is null then
    raise exception 'Closing as lost needs a reason.' using errcode = '23514';
  end if;
  if p_outcome = 'won' and p_reason is not null then
    raise exception 'A won deal has no close reason.' using errcode = '23514';
  end if;
  update public.deals set status = p_outcome, close_reason = p_reason, close_note = note, closed_at = now(), last_activity_at = now()
  where id = private.open_default_deal(card) and status = 'open' returning * into deal;
  if deal.id is null then
    raise exception 'This company is already closed.' using errcode = '23514';
  end if;
  insert into public.activities (company_id, deal_id, channel, direction, summary, occurred_at, user_id)
  values (card.company_id, deal.id, 'note', 'internal',
          'Closed: ' || p_outcome || coalesce(' (' || p_reason || ')', '') || coalesce(' – ' || note, ''), now(), actor);
  if p_outcome = 'lost' and (p_dont_suggest or p_reason = 'not_relevant') then
    perform private.exclude_company(card.company_id, coalesce(note, p_reason));
  end if;
  return deal;
end $$;

-- R-DEAL-13: back to open at the stage it had.
create function public.reopen_lead_card(p_card_id bigint) returns public.deals
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  deal public.deals;
begin
  update public.deals set status = 'open' where lead_card_id = p_card_id and status <> 'open' returning * into deal;
  if deal.id is null then
    raise exception 'Only a closed company can be reopened.' using errcode = '23514';
  end if;
  insert into public.activities (company_id, deal_id, channel, direction, summary, occurred_at, user_id)
  values (deal.company_id, deal.id, 'note', 'internal', 'Reopened', now(), actor);
  return deal;
end $$;

-- ---------------------------------------------------------------- tasks: "mine" is matched by name, so store it trimmed

create function private.task_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.assignee := btrim(new.assignee);
  new.description := btrim(new.description);
  return new;
end $$;

create trigger task_rules before insert or update of assignee, description on public.tasks
  for each row execute function private.task_rules();

-- ---------------------------------------------------------------- indexes for the lists the screens read

create index tasks_open_company on public.tasks (company_id) where not done;
create index tasks_open_assignee on public.tasks (lower(assignee)) where not done;
create index drafts_lead_card on public.drafts (lead_card_id);
create index excluded_companies_company on public.excluded_companies (company_id);
create index meetings_company on public.meetings (company_id);
create index suggested_contacts_lead_card on public.suggested_contacts (lead_card_id);
create index deals_status on public.deals (status, last_activity_at);

-- ---------------------------------------------------------------- who may call what

revoke all on all functions in schema private from public, anon;
grant execute on function private.is_agent(), private.is_member(), private.is_person(), private.require_person(),
  private.name_key(text), private.exclude_company(bigint, text), private.open_default_deal(public.lead_cards),
  private.display_name_of(uuid) to authenticated;
revoke all on function public.decide_lead_card(bigint, text, text, text, date),
  public.close_lead_card(bigint, text, text, text, boolean), public.reopen_lead_card(bigint) from public, anon;
grant execute on function public.decide_lead_card(bigint, text, text, text, date),
  public.close_lead_card(bigint, text, text, text, boolean), public.reopen_lead_card(bigint) to authenticated;

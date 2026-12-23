-- A company or an investment fund (R-CO-26, R-VIEW-06 in docs/rule-inventory.md).
-- The funds were told apart only by the text in `industry`, so no list and no report could separate them.
--  1. Every company says which it is; a company is the default.
--  2. The funds of the tracker's funds tab are marked, by the sectors that import gave them (124 rows on 23 Dec 2026).
--  3. The outreach report can count companies only, or funds only.

set local lock_timeout = '5s';

-- ================================================================ 1. the kind

alter table public.companies add column kind text not null default 'company'
  constraint companies_kind_check check (kind in ('company', 'fund'));
comment on column public.companies.kind is 'company, or fund: an investment fund, family office or other investor.';

-- ================================================================ 2. the funds of today

update public.companies set kind = 'fund'
where industry in ('VC', 'PE / growth', 'Family office', 'Infrastructure fund', 'Secondaries', 'Mezzanine / credit', 'Investment house / institutional');

-- ================================================================ 3. the outreach report, per kind

-- contract: nothing stops working. The deployed app calls outreach_report with p_from and p_to by name, which the new function takes as well.
drop function public.outreach_report(date, date);

-- The report of migration 20261209000011 (its rules are written there), with p_kind: only the leads of companies or of
-- funds; null counts both.
create function public.outreach_report(p_from date default null, p_to date default null, p_kind text default null)
returns table (
  owner_id uuid, owner_name text, search_template_id bigint, template_code text,
  approached integer, messages_sent integer, first_approaches_sent integer, followups_sent integer,
  sent_email integer, sent_linkedin integer, sent_whatsapp integer, replied integer, meetings integer,
  positive integer, negative integer, no_answer integer, waiting integer, won integer, close_reasons jsonb, response_rate integer,
  drafts_waiting integer, drafts_rejected integer)
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
declare
  v_to date := coalesce(p_to, (now() at time zone 'utc')::date);
  v_from date := coalesce(p_from, (now() at time zone 'utc')::date - 30);
  t0 timestamptz;
  t1 timestamptz;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if v_from > v_to then
    raise exception 'The start date must not be after the end date.' using errcode = '22023';
  end if;
  if p_kind is not null and p_kind not in ('company', 'fund') then
    raise exception 'Unknown company kind "%".', p_kind using errcode = '22023';
  end if;
  t0 := v_from::timestamp at time zone 'UTC';
  t1 := (v_to + 1)::timestamp at time zone 'UTC';
  return query
  with scope as (
    select l.* from public.leads l join public.companies c on c.id = l.company_id
    where l.status not in ('needs_review', 'manual_assignment') and (p_kind is null or c.kind = p_kind)),
  sent as (
    select d.lead_id, d.kind, d.channel from public.drafts d
    where d.status = 'sent' and d.sent_at >= t0 and d.sent_at < t1 and d.lead_id is not null),
  outcome as (
    select s.owner_id, s.search_template_id, s.status, s.closed_at, s.replied_at,
      case when not exists (select 1 from sent x where x.lead_id = s.id) then null
           when s.status = 'won' or s.stage in ('meeting', 'quote') then 'positive'
           when s.status = 'lost' and s.close_reason in ('not_interested', 'not_relevant') then 'negative'
           when s.status = 'lost' then 'no_answer'
           else 'waiting' end as result
    from scope s),
  per_lead as (
    select o.owner_id, o.search_template_id,
      count(*) filter (where o.result is not null)::integer as approached,
      count(*) filter (where o.result = 'positive')::integer as positive,
      count(*) filter (where o.result = 'negative')::integer as negative,
      count(*) filter (where o.result = 'no_answer')::integer as no_answer,
      count(*) filter (where o.result = 'waiting')::integer as waiting,
      count(*) filter (where o.status = 'won' and o.closed_at >= t0 and o.closed_at < t1)::integer as won,
      count(*) filter (where o.replied_at >= t0 and o.replied_at < t1)::integer as replied
    from outcome o group by 1, 2),
  reasons as (
    select s.owner_id, s.search_template_id,
      jsonb_build_object(
        'no_answer', count(*) filter (where s.close_reason = 'no_answer'),
        'not_interested', count(*) filter (where s.close_reason = 'not_interested'),
        'not_relevant', count(*) filter (where s.close_reason = 'not_relevant'),
        'other', count(*) filter (where s.close_reason = 'other')) as reasons
    from scope s where s.status = 'lost' and s.closed_at >= t0 and s.closed_at < t1 group by 1, 2),
  messages as (
    select s.owner_id, s.search_template_id, count(*)::integer as n,
      count(*) filter (where x.kind = 'first_approach')::integer as firsts,
      count(*) filter (where x.kind = 'approach_followup')::integer as followups,
      count(*) filter (where x.channel = 'email')::integer as email,
      count(*) filter (where x.channel = 'linkedin')::integer as linkedin,
      count(*) filter (where x.channel = 'whatsapp')::integer as whatsapp
    from sent x join scope s on s.id = x.lead_id group by 1, 2),
  met as (
    select s.owner_id, s.search_template_id, count(*)::integer as n
    from public.meetings m join scope s on s.id = m.lead_id
    where m.status <> 'cancelled' and m.scheduled_at >= t0 and m.scheduled_at < t1 group by 1, 2),
  queue as (
    select s.owner_id, s.search_template_id,
      count(*) filter (where d.status in ('pending', 'approved'))::integer as waiting,
      count(*) filter (where d.status = 'rejected' and d.reviewed_at >= t0 and d.reviewed_at < t1)::integer as rejected
    from public.drafts d join scope s on s.id = d.lead_id group by 1, 2)
  select p.owner_id, pr.display_name, p.search_template_id, t.code,
    p.approached, coalesce(m.n, 0), coalesce(m.firsts, 0), coalesce(m.followups, 0),
    coalesce(m.email, 0), coalesce(m.linkedin, 0), coalesce(m.whatsapp, 0), p.replied, coalesce(met.n, 0),
    p.positive, p.negative, p.no_answer, p.waiting, p.won,
    coalesce(r.reasons, '{"no_answer": 0, "not_interested": 0, "not_relevant": 0, "other": 0}'::jsonb),
    case when p.approached > 0 then round((p.positive + p.negative) * 100.0 / p.approached)::integer end,
    coalesce(q.waiting, 0), coalesce(q.rejected, 0)
  from per_lead p
  left join messages m on m.owner_id is not distinct from p.owner_id and m.search_template_id is not distinct from p.search_template_id
  left join reasons r on r.owner_id is not distinct from p.owner_id and r.search_template_id is not distinct from p.search_template_id
  left join met on met.owner_id is not distinct from p.owner_id and met.search_template_id is not distinct from p.search_template_id
  left join queue q on q.owner_id is not distinct from p.owner_id and q.search_template_id is not distinct from p.search_template_id
  left join public.profiles pr on pr.id = p.owner_id
  left join public.search_templates t on t.id = p.search_template_id
  where p.approached > 0 or p.won > 0 or p.replied > 0 or r.reasons is not null or coalesce(met.n, 0) > 0
     or coalesce(q.waiting, 0) > 0 or coalesce(q.rejected, 0) > 0
  order by pr.display_name nulls last, t.code nulls last;
end $$;

revoke all on function public.outreach_report(date, date, text) from public, anon;
grant execute on function public.outreach_report(date, date, text) to authenticated;

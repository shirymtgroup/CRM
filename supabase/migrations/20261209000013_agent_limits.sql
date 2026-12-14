-- Agent limits (step 4 of the rewrite): what a person's own agent may write goes through gate functions only, and the
-- agent cannot read SHEPHA's list. The MCP server (packages/mcp, docs/AGENT_ACCESS.md) calls these functions with the
-- agent's own token; private.is_agent() is true for it (the token's client_id claim). Plan section 6 is the table of
-- what an agent may and may not do; supabase/tests/agent.test.mjs checks every row of it.
--
-- Changed here:
--  * exclusions: an agent does not read SHEPHA rows (restrictive select policy). It asks check_company, which answers
--    yes or no (R-SHE-04); submit_lead keeps checking the list itself.
--  * the agent insert policies on leads, companies, evidence_sources and evidence_facts are dropped: findings arrive
--    only through submit_lead, which checks them (R-CARD-*, R-EVI-*, R-CO-*).
--  * contacts, activities and tasks: the agent insert policies are replaced by gates, suggest_contact, add_note and
--    create_task. A person keeps the plain writes the screens use.
--  * check_company: what the CRM knows about a company before an agent researches it.
-- Kept: the agent policies on search_sessions and watch_list_entries (sessions are opened and closed by the gates of
-- migration 10; watch-list entries take checks only, trigger agent_checks_only).
--
-- Who may call what: a person or that person's agent (private.is_member): check_company, suggest_contact, add_note,
-- create_task. They are SECURITY DEFINER (an agent has no insert policy left on these tables, and check_company reads
-- SHEPHA's list) and check membership themselves. The audit and via_agent triggers read the caller's token, so rows
-- written here still record the real person and whether an agent wrote them.
--
-- Errors: 42501 not allowed, P0002 not found, 23514 a rule refused, 23505 already there, 22023 a bad value in a
-- payload. Messages are plain English.

-- ================================================================ 1. SHEPHA's list is not for agents (R-SHE-04)

create policy agent_no_shepha on public.exclusions as restrictive for select to authenticated
  using (kind <> 'shepha' or not (select private.is_agent()));

-- ================================================================ 2. findings only through submit_lead

drop policy agent_insert on public.leads;
drop policy agent_insert on public.companies;
drop policy agent_insert on public.evidence_sources;
drop policy agent_insert on public.evidence_facts;

-- Contacts, notes and tasks: through the gates below.
drop policy agent_insert on public.contacts;
drop policy agent_insert on public.activities;
drop policy agent_insert on public.tasks;

-- ================================================================ 3. check_company

-- Before an agent researches a company (R-CO-14, R-EXC-01, R-SHE-03, R-SHE-04, R-SES-13): is it in the CRM (same
-- domain, registry number, or name key and HQ country), with its leads and last activity; is it on YMT's exclusion list
-- (yes/no and the category); is it on SHEPHA's list (yes/no only, nothing of the entry); and was it checked or skipped
-- recently: a search session's skipped entry or a watch-list check with the same name key or domain, within the
-- freshness of that session's template (90 days when unknown). p_country: the HQ country for the name match, default
-- Israel. Returns
-- {in_crm: null | {company_id, name, website, country, is_client, matched_by, leads: [{id, status, stage, need_type,
--   target_country, created_at}], last_activity: null | {at, channel, summary}},
--  excluded, exclusion_category, on_shepha_list, recently_checked: [{session_id, template_code, at, reason}]}.
create function public.check_company(p_name text, p_website text default null, p_registry text default null, p_country text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_name text := private.trim_text(coalesce(p_name, ''));
  v_website text := nullif(private.trim_text(coalesce(p_website, '')), '');
  v_registry text := nullif(private.trim_text(coalesce(p_registry, '')), '');
  v_country text := coalesce(nullif(private.trim_text(coalesce(p_country, '')), ''), 'Israel');
  v_key text;
  v_domain text;
  found_id bigint;
  found_how text;
  company public.companies;
  exclusion public.exclusions;
  in_crm jsonb;
  recent jsonb;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 300 then
    perform private.fail('name is required (at most 300 characters)');
  end if;
  if char_length(coalesce(v_website, '')) > 2000 or char_length(coalesce(v_registry, '')) > 40 or char_length(v_country) > 80 then
    perform private.fail('website, registry number or country is too long');
  end if;
  v_key := private.name_key(v_name);
  v_domain := private.normalize_domain(v_website);

  select f.company_id, f.matched_by into found_id, found_how from private.find_company(v_website, v_registry, array[v_name], v_country) f;
  if found_id is not null then
    select * into company from public.companies c where c.id = found_id;
    in_crm := jsonb_build_object(
      'company_id', company.id, 'name', company.name, 'website', company.website, 'country', company.country,
      'is_client', company.is_client, 'matched_by', found_how,
      'leads', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'status', l.status, 'stage', l.stage, 'need_type', l.need_type,
          'target_country', l.target_country, 'created_at', private.utc_text(l.created_at)) order by l.created_at desc)
        from (select * from public.leads l where l.company_id = company.id order by l.created_at desc limit 10) l), '[]'),
      'last_activity', (select jsonb_build_object('at', private.utc_text(a.occurred_at), 'channel', a.channel, 'summary', private.summary_text(a.summary, 200))
        from public.activities a where a.company_id = company.id order by a.occurred_at desc, a.id desc limit 1));
  end if;

  select * into exclusion from public.exclusions e
  where e.id = private.find_exclusion('company', found_id, coalesce(v_website, company.website), coalesce(v_registry, company.registry_number),
    array[v_name] || coalesce(company.name, v_name) || coalesce(company.other_names, '{}'));

  select coalesce(jsonb_agg(x.item order by x.at desc), '[]') into recent from (
    select jsonb_build_object('session_id', s.id, 'template_code', t.code, 'at', coalesce(e.value ->> 'at', private.utc_text(s.created_at)),
             'reason', e.value ->> 'reason') as item,
           coalesce((e.value ->> 'at')::timestamptz, s.created_at) as at
    from public.search_sessions s
    join public.search_templates t on t.id = s.search_template_id
    cross join lateral jsonb_array_elements(s.skipped) e
    where s.created_at > now() - make_interval(days => coalesce(t.freshness_days, 90))
      and ((v_key <> '' and private.name_key(e.value ->> 'company_name') = v_key)
        or (v_domain is not null and private.normalize_domain(e.value ->> 'website') = v_domain))
    union all
    select jsonb_build_object('session_id', (c.value ->> 'session_id')::bigint, 'template_code', t.code, 'at', c.value ->> 'at',
             'reason', 'checked_from_watch_list'),
           (c.value ->> 'at')::timestamptz
    from public.watch_list_entries w
    cross join lateral jsonb_each(w.checks) c
    join public.search_templates t on t.id::text = c.key
    where ((v_key <> '' and w.name_key = v_key) or (v_domain is not null and w.domain = v_domain))
      and (c.value ->> 'at')::timestamptz > now() - make_interval(days => coalesce(t.freshness_days, 90))
    order by 2 desc limit 20) x;

  return jsonb_build_object(
    'in_crm', in_crm,
    'excluded', exclusion.id is not null,
    'exclusion_category', exclusion.category,
    'on_shepha_list', private.find_exclusion('shepha', null, coalesce(v_website, company.website), coalesce(v_registry, company.registry_number),
      array[v_name] || coalesce(company.other_names, '{}')) is not null,
    'recently_checked', recent);
end $$;

-- ================================================================ 4. suggest_contact (R-SUG-*)

-- An agent (or a person) proposes a decision maker at a company: p_contact {company_id, full_name, job_title,
-- source_url, quote, lead_id?, email?, linkedin_url?, phone?}. Stored as a suggested contact with the evidence source
-- (one row per normalised address, R-CO-13) and the quote; a person confirms or dismisses it. As in submit_lead
-- (private.suggest_contacts): an e-mail is kept only when the quote shows it and it is a business address (R-SUG-02), a
-- LinkedIn address only as a personal https profile (R-SUG-03); likewise a phone only when the quote shows its digits.
-- Refused: a person the company already has (same name key, e-mail or LinkedIn profile; 23505, DETAIL the contact id),
-- an address on the do-not-contact list (23514), a lead of another company (23514). Returns the contact row.
create function public.suggest_contact(p_contact jsonb) returns public.contacts
language plpgsql security definer set search_path = ''
as $$
declare
  v_company_id bigint;
  v_lead_id bigint;
  v_name text;
  v_title text;
  v_source_url text;
  v_quote text;
  v_email text;
  v_linkedin text;
  v_phone text;
  v_key text;
  known public.contacts;
  contact public.contacts;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if p_contact is null or jsonb_typeof(p_contact) <> 'object' then
    perform private.fail('contact must be an object');
  end if;
  perform private.json_known_keys(p_contact, 'contact',
    array['company_id', 'lead_id', 'full_name', 'job_title', 'source_url', 'quote', 'email', 'linkedin_url', 'phone']);
  v_company_id := private.json_id(p_contact -> 'company_id', 'company_id');
  v_lead_id := private.json_id(p_contact -> 'lead_id', 'lead_id', true);
  v_name := private.json_text(p_contact -> 'full_name', 'full_name', 120);
  v_title := private.json_text(p_contact -> 'job_title', 'job_title', 150);
  v_source_url := private.json_url(p_contact -> 'source_url', 'source_url');
  v_quote := private.json_text(p_contact -> 'quote', 'quote', 600);
  v_email := private.json_text(p_contact -> 'email', 'email', 200, true);
  v_linkedin := private.json_text(p_contact -> 'linkedin_url', 'linkedin_url', 300, true);
  v_phone := private.json_text(p_contact -> 'phone', 'phone', 40, true);

  if not exists (select 1 from public.companies c where c.id = v_company_id) then
    raise exception 'Company % was not found.', v_company_id using errcode = 'P0002';
  end if;
  if v_lead_id is not null and not exists (select 1 from public.leads l where l.id = v_lead_id and l.company_id = v_company_id) then
    raise exception 'Lead % is not a lead of this company.', v_lead_id using errcode = '23514';
  end if;
  v_key := private.name_key(v_name);
  if v_key = '' then
    perform private.fail('full_name has no letters');
  end if;
  if private.is_do_not_contact(v_email, v_phone, v_linkedin) then
    raise exception 'This person''s address is on the do-not-contact list.' using errcode = '23514';
  end if;

  if v_email is not null and strpos(lower(v_quote), lower(v_email)) = 0 then
    v_email := null;
  end if;
  v_email := private.business_email(v_email);
  v_linkedin := regexp_replace(v_linkedin, '^http://', 'https://', 'i');
  if v_linkedin !~* '^https://([a-z]{2,3}\.)?(www\.)?linkedin\.com/in/[^/?#]+/?$' then
    v_linkedin := null;
  end if;
  if v_phone is not null and (char_length(private.phone_digits(v_phone)) < 7
      or strpos(private.phone_digits(v_quote), private.phone_digits(v_phone)) = 0) then
    v_phone := null;
  end if;

  select * into known from public.contacts c
  where c.company_id = v_company_id
    and (private.name_key(c.full_name) = v_key
      or (v_email is not null and lower(c.email) = lower(v_email))
      or (v_linkedin is not null and private.normalize_linkedin(c.linkedin_url) = private.normalize_linkedin(v_linkedin)))
  order by c.id limit 1;
  if known.id is not null then
    raise exception '% is already a contact of this company (contact %, %).', known.full_name, known.id, known.status
      using errcode = '23505', detail = known.id::text;
  end if;

  insert into public.contacts (company_id, lead_id, full_name, job_title, email, linkedin_url, phone, status, source_id, source_quote)
  values (v_company_id, v_lead_id, v_name, v_title, v_email, v_linkedin, v_phone, 'suggested',
          private.upsert_source(v_source_url, null, null, 'web'), v_quote)
  returning * into contact;
  return contact;
end $$;

-- ================================================================ 5. notes and tasks

-- An internal note on a company's timeline (optionally about one of its leads or contacts), written as the caller
-- (user_id) now. Summary 1 to 5,000 characters. The activity trigger checks the lead and contact belong to the company
-- and moves the lead's last activity forward (R-DEAL-09).
create function public.add_note(p_company_id bigint, p_summary text, p_lead_id bigint default null, p_contact_id bigint default null)
returns public.activities
language plpgsql security definer set search_path = ''
as $$
declare
  v_summary text := private.trim_text(coalesce(p_summary, ''));
  note public.activities;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if v_summary = '' or char_length(v_summary) > 5000 then
    perform private.fail('The note must have 1 to 5000 characters');
  end if;
  if not exists (select 1 from public.companies c where c.id = p_company_id) then
    raise exception 'Company % was not found.', p_company_id using errcode = 'P0002';
  end if;
  insert into public.activities (company_id, lead_id, contact_id, channel, direction, summary, occurred_at, user_id)
  values (p_company_id, p_lead_id, p_contact_id, 'note', 'internal', v_summary, now(), auth.uid())
  returning * into note;
  return note;
end $$;

-- A task for a listed person (default: the caller), optionally due on a day and about a company or lead (the lead's
-- company when only the lead is given). Never done, never a client commitment. Description 1 to 500 characters.
create function public.create_task(
  p_description text, p_assignee_id uuid default null, p_due_date date default null, p_company_id bigint default null, p_lead_id bigint default null
) returns public.tasks
language plpgsql security definer set search_path = ''
as $$
declare
  v_description text := private.trim_text(coalesce(p_description, ''));
  v_assignee uuid := coalesce(p_assignee_id, auth.uid());
  v_company_id bigint := p_company_id;
  lead public.leads;
  task public.tasks;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if v_description = '' or char_length(v_description) > 500 then
    perform private.fail('The task must have 1 to 500 characters');
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_assignee) then
    raise exception 'The assignee is not on the YMT list.' using errcode = 'P0002';
  end if;
  if p_lead_id is not null then
    select * into lead from public.leads l where l.id = p_lead_id;
    if lead.id is null then
      raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
    end if;
    if v_company_id is not null and v_company_id is distinct from lead.company_id then
      raise exception 'The lead of a task must belong to the task''s company.' using errcode = '23514';
    end if;
    v_company_id := lead.company_id;
  end if;
  if v_company_id is not null and not exists (select 1 from public.companies c where c.id = v_company_id) then
    raise exception 'Company % was not found.', v_company_id using errcode = 'P0002';
  end if;
  insert into public.tasks (description, assignee_id, due_date, company_id, lead_id, done, is_client_commitment)
  values (v_description, v_assignee, p_due_date, v_company_id, p_lead_id, false, false)
  returning * into task;
  return task;
end $$;

-- ================================================================ 6. who may call

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.check_company(text, text, text, text)', 'public.suggest_contact(jsonb)',
    'public.add_note(bigint, text, bigint, bigint)', 'public.create_task(text, uuid, date, bigint, bigint)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

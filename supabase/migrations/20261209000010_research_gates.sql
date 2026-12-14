-- Research gates (step 2 of the rewrite): search templates, search sessions, the submit gate, exclusions, the SHEPHA
-- list, watch lists, setting a lead's step by hand, review timing, replies and research metrics.
-- There is no server: the browser and the agent's MCP server call these functions directly, so every research rule that
-- writes several rows, or that an agent must not be able to skip, lives here. Rule ids refer to docs/rule-inventory.md.
--
-- Who may call what:
--  * person only (private.require_person): templates, exclusions, the SHEPHA list, watch-list imports and sending to
--    review, lead steps, review timing, replies. These run with the caller's rights, so the access policies still apply.
--  * a person or that person's agent: start_search_session, submit_lead, record_skipped_company, finish_search_session,
--    next_watch_list_entries, mark_watch_list_checked. These are SECURITY DEFINER (an agent may not update companies,
--    exclusions or leads itself) and check membership and session ownership themselves. The audit and via_agent
--    triggers read the caller's token, so rows written here still record the real person and whether an agent wrote them.
--
-- Errors: a refused call raises with errcode 42501 (not allowed), P0002 (not found), 23514 (a rule) or 22023 (a bad
-- value in a payload). Messages are plain English for the screens.

-- ================================================================ 1. helpers that mirror packages/domain

-- JavaScript's String.prototype.trim(): every leading and trailing white space, line breaks included.
create function private.trim_text(p text) returns text
language sql immutable set search_path = ''
as $$ select regexp_replace(p, '^[[:space:]]+|[[:space:]]+$', '', 'g') $$;

-- normalizeDomain() (R-CO-10): the registrable part of a website, "https://shop.Example.co.il/x" -> "example.co.il".
create function private.normalize_domain(p_website text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  t text := private.trim_text(coalesce(p_website, ''));
  host text;
  labels text[];
  n integer;
begin
  if t = '' then
    return null;
  end if;
  if t !~* '^[a-z]+://' then
    t := 'https://' || t;
  end if;
  host := substring(t from '^[A-Za-z]+://([^/?#\\]*)');
  host := lower(regexp_replace(regexp_replace(coalesce(host, ''), '^.*@', ''), ':[0-9]*$', ''));
  if host = '' or host ~ '[^[:alnum:]._-]' then
    return null;  -- what new URL() cannot parse
  end if;
  labels := string_to_array(regexp_replace(host, '^www\.', ''), '.');
  n := cardinality(labels);
  if n < 2 then
    return null;
  end if;
  if n >= 3 and char_length(labels[n]) = 2
     and labels[n - 1] = any (array['co', 'com', 'org', 'net', 'ac', 'gov', 'muni', 'edu', 'ltd', 'plc', 'or', 'ne', 'go']) then
    return array_to_string(labels[n - 2:n], '.');
  end if;
  return array_to_string(labels[n - 1:n], '.');
end $$;

-- normalizeUrl() (R-CO-13): no fragment, lower-case scheme and host, no default port, "/" for an empty path, and no
-- trailing slash except the root. Null when it is not an address with a scheme.
create function private.normalize_url(p_url text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  m text[];
  scheme text;
  authority text;
  path text;
  query text;
  userinfo text := '';
  hostport text;
  port text;
  result text;
begin
  m := regexp_match(private.trim_text(coalesce(p_url, '')), '^([A-Za-z][A-Za-z0-9+.-]*)://([^/?#]*)([^?#]*)(\?[^#]*)?');
  if m is null then
    return null;
  end if;
  scheme := lower(m[1]);
  authority := m[2];
  path := m[3];
  query := coalesce(m[4], '');
  if position('@' in authority) > 0 then
    userinfo := substring(authority from '^(.*@)');
    hostport := substring(authority from '^.*@(.*)$');
  else
    hostport := authority;
  end if;
  port := substring(hostport from ':([0-9]+)$');
  if port is not null and ((scheme = 'https' and port = '443') or (scheme = 'http' and port = '80')) then
    port := null;
  end if;
  if path = '' then
    path := '/';
  end if;
  result := scheme || '://' || userinfo || lower(regexp_replace(hostport, ':[0-9]*$', '')) || coalesce(':' || port, '') || path || query;
  if right(result, 1) = '/' and path <> '/' then
    result := left(result, -1);
  end if;
  return result;
end $$;

-- normalizeRegistry() (R-CO-12): digits only; fewer than 6 digits is no number.
create function private.normalize_registry(p text) returns text
language sql immutable set search_path = ''
as $$ select case when char_length(d) >= 6 then d end from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x $$;

-- An http or https address without spaces (what the old code accepted with URL.canParse and the protocol check).
create function private.is_http_url(p text) returns boolean
language sql immutable set search_path = ''
as $$ select coalesce(p ~* '^https?://[^[:space:]/?#]+([/?#][^[:space:]]*)?$', false) $$;

-- summaryText() (R-CARD-02): a text the search wrote in its own words is cut at a word and ends with "…".
create function private.summary_text(p text, p_max integer) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  cut text;
  last_space integer;
begin
  if p is null or char_length(p) <= p_max then
    return p;
  end if;
  cut := left(p, p_max - 1);
  last_space := case when strpos(reverse(cut), ' ') = 0 then -1 else char_length(cut) - strpos(reverse(cut), ' ') end;
  return regexp_replace(case when last_space > p_max / 2.0 then left(cut, last_space) else cut end, '[[:space:]]+$', '') || '…';
end $$;

-- marketOf() (R-CO-25): target country -> market key.
create function private.market_of(p_country text) returns text
language sql immutable set search_path = ''
as $$
  select case lower(private.trim_text(coalesce(p_country, '')))
    when 'india' then 'india' when 'japan' then 'japan'
    when 'thailand' then 'thailand_vietnam' when 'vietnam' then 'thailand_vietnam' when 'viet nam' then 'thailand_vietnam'
    when 'china' then 'china' end
$$;

-- isStrongTrigger() (R-CARD-16) for a trigger not checked live yet: worth 20 points or more, evidence at most 183 days old.
create function private.is_strong_trigger(p_kind text, p_evidence_date date, p_now timestamptz default now()) returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(p_kind in ('distributor_search', 'mou', 'market_office_or_hire', 'regulatory', 'trade_show', 'delegation')
    and extract(epoch from p_now - (p_evidence_date::timestamp at time zone 'UTC')) / 86400 <= 183, false)
$$;

-- isStale() (R-CARD-04): published before now minus the freshness days.
create function private.is_stale(p_evidence_date date, p_freshness_days integer) returns boolean
language sql stable set search_path = ''
as $$ select (p_evidence_date::timestamp at time zone 'UTC') < now() - make_interval(secs => p_freshness_days * 86400) $$;

-- Times in jsonb are written as UTC "YYYY-MM-DDTHH:MM:SS.sssZ" (as in migration 8).
create function private.utc_text(p timestamptz) returns text
language sql immutable set search_path = ''
as $$ select to_char(p at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

-- businessEmail() (R-SUG-02): a valid address that is not a personal mailbox, else null.
create function private.business_email(p text) returns text
language sql immutable set search_path = ''
as $$
  select case when p ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and lower(split_part(p, '@', 2)) <> all (array['gmail.com', 'googlemail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'live.com',
      'icloud.com', 'walla.co.il', 'walla.com', 'aol.com', 'proton.me', 'protonmail.com']) then p end
$$;

-- ---------------------------------------------------------------- reading a jsonb payload (errcode 22023 names the field)

create function private.fail(p_message text) returns void
language plpgsql set search_path = ''
as $$
begin
  raise exception '%', p_message using errcode = '22023';
end $$;

-- Text: trimmed; empty is null when optional, else refused; longer than p_max is refused.
create function private.json_text(p_value jsonb, p_name text, p_max integer, p_optional boolean default false) returns text
language plpgsql set search_path = ''
as $$
declare
  t text;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    if p_optional then
      return null;
    end if;
    perform private.fail(p_name || ' is required');
  end if;
  if jsonb_typeof(p_value) <> 'string' then
    perform private.fail(p_name || ' must be text');
  end if;
  t := private.trim_text(p_value #>> '{}');
  if t = '' then
    if p_optional then
      return null;
    end if;
    perform private.fail(p_name || ' is empty');
  end if;
  if char_length(t) > p_max then
    perform private.fail(format('%s is longer than %s characters', p_name, p_max));
  end if;
  return t;
end $$;

create function private.json_url(p_value jsonb, p_name text, p_optional boolean default false) returns text
language plpgsql set search_path = ''
as $$
declare
  t text := private.json_text(p_value, p_name, 2000, p_optional);
begin
  if t is not null and not private.is_http_url(t) then
    perform private.fail(p_name || ' must be an http(s) address');
  end if;
  return t;
end $$;

create function private.json_enum(p_value jsonb, p_name text, p_allowed text[], p_optional boolean default false) returns text
language plpgsql set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    if p_optional then
      return null;
    end if;
    perform private.fail(p_name || ' is required');
  end if;
  if jsonb_typeof(p_value) <> 'string' or not ((p_value #>> '{}') = any (p_allowed)) then
    perform private.fail(p_name || ' must be one of: ' || array_to_string(p_allowed, ', '));
  end if;
  return p_value #>> '{}';
end $$;

-- A whole number of 0 or more, or null.
create function private.json_int(p_value jsonb, p_name text) returns bigint
language plpgsql set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric)
     or (p_value #>> '{}')::numeric < 0 or (p_value #>> '{}')::numeric > 9e15 then
    perform private.fail(p_name || ' must be a whole number of 0 or more');
  end if;
  return (p_value #>> '{}')::numeric::bigint;
end $$;

create function private.json_list(p_value jsonb, p_name text) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return '[]';
  end if;
  if jsonb_typeof(p_value) <> 'array' then
    perform private.fail(p_name || ' must be a list');
  end if;
  return p_value;
end $$;

-- A list of texts: at most p_max_items, each trimmed, not empty, at most p_item_max, from p_allowed when given (R-TPL-03).
create function private.json_text_list(p_value jsonb, p_name text, p_max_items integer, p_item_max integer, p_allowed text[] default null)
returns text[]
language plpgsql set search_path = ''
as $$
declare
  items jsonb := private.json_list(p_value, p_name);
  result text[] := '{}';
  item jsonb;
begin
  if jsonb_array_length(items) > p_max_items then
    perform private.fail(format('%s can have at most %s items', p_name, p_max_items));
  end if;
  for item in select value from jsonb_array_elements(items) loop
    if p_allowed is null then
      result := result || private.json_text(item, p_name || ' item', p_item_max);
    else
      result := result || private.json_enum(item, p_name || ' item', p_allowed);
    end if;
  end loop;
  return result;
end $$;

create function private.json_date(p_value jsonb, p_name text, p_optional boolean default false) returns date
language plpgsql set search_path = ''
as $$
declare
  t text := private.json_text(p_value, p_name, 10, p_optional);
  d date;
begin
  if t is null then
    return null;
  end if;
  if t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    perform private.fail(p_name || ' must be a date YYYY-MM-DD');
  end if;
  begin
    d := t::date;
  exception when others then
    perform private.fail(p_name || ' must be a date YYYY-MM-DD');
  end;
  return d;
end $$;

-- Refuses keys that are not in p_known (the old parseBody refused unknown fields).
create function private.json_known_keys(p_value jsonb, p_name text, p_known text[]) returns void
language plpgsql set search_path = ''
as $$
declare
  unknown text;
begin
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    perform private.fail(p_name || ' must be an object');
  end if;
  select string_agg(k, ', ' order by k) into unknown from jsonb_object_keys(p_value) k where not (k = any (p_known));
  if unknown is not null then
    perform private.fail(p_name || ' has unknown field(s): ' || unknown);
  end if;
end $$;

-- ================================================================ 2. finding companies, exclusions and earlier leads

-- R-CO-14: an existing company by, in this order, the same domain; the same registry number; the same name key (name or
-- other name) and the same HQ country (case ignored). matched_by: domain, registry or name.
create function private.find_company(p_website text, p_registry text, p_names text[], p_country text)
returns table (company_id bigint, matched_by text)
language sql stable set search_path = ''
as $$
  with k as (
    select private.normalize_domain(p_website) as domain, private.normalize_registry(p_registry) as registry,
           array(select private.name_key(n) from unnest(coalesce(p_names, '{}')) n
                 where n is not null and private.name_key(n) <> '') as keys,
           lower(private.trim_text(coalesce(p_country, ''))) as country)
  select x.id, x.how from (
    (select c.id, 'domain' as how, 1 as rank from public.companies c, k
      where k.domain is not null and private.normalize_domain(c.website) = k.domain order by c.id limit 1)
    union all
    (select c.id, 'registry', 2 from public.companies c, k
      where k.registry is not null and private.normalize_registry(c.registry_number) = k.registry order by c.id limit 1)
    union all
    (select c.id, 'name', 3 from public.companies c, k
      where c.name_keys && k.keys and lower(private.trim_text(c.country)) = k.country order by c.id limit 1)
  ) x order by x.rank limit 1
$$;

-- R-EXC-01, R-SHE-03: the first exclusion of a kind that matches by company, domain, registry number or name key.
create function private.find_exclusion(p_kind text, p_company_id bigint, p_website text, p_registry text, p_names text[]) returns bigint
language sql stable set search_path = ''
as $$
  with k as (
    select private.normalize_domain(p_website) as domain, private.normalize_registry(p_registry) as registry,
           array(select private.name_key(n) from unnest(coalesce(p_names, '{}')) n
                 where n is not null and private.name_key(n) <> '') as keys)
  select x.id from (
    (select e.id, 1 as rank from public.exclusions e
      where e.kind = p_kind and p_company_id is not null and e.company_id = p_company_id order by e.id limit 1)
    union all
    (select e.id, 2 from public.exclusions e, k
      where e.kind = p_kind and k.domain is not null and private.normalize_domain(e.domain) = k.domain order by e.id limit 1)
    union all
    (select e.id, 3 from public.exclusions e, k
      where e.kind = p_kind and k.registry is not null and private.normalize_registry(e.registry_number) = k.registry order by e.id limit 1)
    union all
    (select e.id, 4 from public.exclusions e, k
      where e.kind = p_kind and e.name_key = any (k.keys) order by e.id limit 1)
  ) x order by x.rank limit 1
$$;

-- R-CARD-07: the company already has this initiative: a lead with the same evidence address, or a lead still in play
-- (needs_review, manual_assignment, verify, open) for the same need type and target country (case ignored).
create function private.known_initiative(p_company_id bigint, p_source_url text, p_need_type text, p_target_country text) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
      select 1 from public.leads l join public.evidence_sources s on s.id = l.evidence_source_id
      where l.company_id = p_company_id and s.url = private.normalize_url(p_source_url))
    or exists (
      select 1 from public.leads l
      where l.company_id = p_company_id and l.need_type = p_need_type and lower(l.target_country) = lower(p_target_country)
        and l.status in ('needs_review', 'manual_assignment', 'verify', 'open'))
$$;

-- R-CO-13: one evidence source per normalised address; the first title, date and kind are kept.
create function private.upsert_source(p_url text, p_title text, p_published_on date, p_kind text) returns bigint
language plpgsql set search_path = ''
as $$
declare
  canonical text := private.normalize_url(p_url);
  source_id bigint;
begin
  if canonical is null then
    perform private.fail('The source address must be an http(s) address');
  end if;
  select s.id into source_id from public.evidence_sources s where s.url = canonical;
  if source_id is null then
    insert into public.evidence_sources (url, title, published_on, kind)
    values (canonical, left(p_title, 300), p_published_on, p_kind)
    on conflict (url) do nothing
    returning id into source_id;
    if source_id is null then
      select s.id into source_id from public.evidence_sources s where s.url = canonical;
    end if;
  end if;
  return source_id;
end $$;

-- ================================================================ 3. search templates (R-TPL-*)

-- R-TPL-01: the code format (unique exists). "not valid": rows already there are not re-checked.
alter table public.search_templates
  add constraint search_templates_code_format check (code ~ '^[A-Z0-9]{2,12}$') not valid;

-- The criteria of one version, checked (R-TPL-02 to R-TPL-07). Returns the values to store.
create function private.parse_criteria(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  need_list constant text[] := array['market_entry_distribution', 'implementation_partner', 'production_jv', 'operating_review',
    'domestic_sales_growth', 'executive_search', 'growth_exit', 'technology_scouting', 'sourcing', 'other'];
  sector_list constant text[] := array['agri_food', 'industry_manufacturing', 'energy_resources', 'construction_real_estate',
    'consumer_trade', 'tech_comms', 'health_life', 'financial_business', 'transport_logistics', 'education_leisure',
    'defence_dual_use', 'other', 'unknown'];
  countries text[];
  needs text[];
  extra_needs text[];
  codes text[];
  missing text;
  emp_min bigint;
  emp_max bigint;
  rev_min bigint;
  rev_max bigint;
begin
  perform private.json_known_keys(p, 'criteria', array['target_countries', 'need_types', 'accept_rule', 'false_positives',
    'employees_min', 'employees_max', 'revenue_min_usd', 'revenue_max_usd', 'sectors', 'search_terms', 'exclusions',
    'proposed_service', 'revenue_floor_usd', 'service_codes', 'extra_needs', 'extra_sectors', 'instructions']);
  countries := private.json_text_list(p -> 'target_countries', 'target_countries', 20, 100);
  if cardinality(countries) = 0 then
    perform private.fail('target_countries needs at least one country');
  end if;
  needs := private.json_text_list(p -> 'need_types', 'need_types', 10, 100, need_list);
  extra_needs := private.json_text_list(p -> 'extra_needs', 'extra_needs', 30, 300);
  if cardinality(needs) = 0 and cardinality(extra_needs) = 0 then
    perform private.fail('Choose at least one need, or write your own');
  end if;
  -- R-TPL-06: the team's own needs are found as need type "other".
  if cardinality(extra_needs) > 0 and not ('other' = any (needs)) then
    needs := needs || 'other'::text;
  end if;
  codes := private.json_text_list(p -> 'service_codes', 'service_codes', 60, 20);
  select string_agg(c, ', ') into missing from unnest(codes) c where not exists (select 1 from public.offerings o where o.code = c);
  if missing is not null then
    perform private.fail('Unknown offering code: ' || missing);
  end if;
  emp_min := private.json_int(p -> 'employees_min', 'employees_min');
  emp_max := private.json_int(p -> 'employees_max', 'employees_max');
  rev_min := private.json_int(p -> 'revenue_min_usd', 'revenue_min_usd');
  rev_max := private.json_int(p -> 'revenue_max_usd', 'revenue_max_usd');
  if emp_min > emp_max then
    perform private.fail('employees_min must not be above employees_max');
  end if;
  if rev_min > rev_max then
    perform private.fail('revenue_min_usd must not be above revenue_max_usd');
  end if;
  return jsonb_build_object(
    'target_countries', to_jsonb(countries),
    'need_types', to_jsonb(needs),
    'accept_rule', private.json_text(p -> 'accept_rule', 'accept_rule', 3000),
    'false_positives', to_jsonb(private.json_text_list(p -> 'false_positives', 'false_positives', 50, 500)),
    'employees_min', emp_min, 'employees_max', emp_max, 'revenue_min_usd', rev_min, 'revenue_max_usd', rev_max,
    'sectors', to_jsonb(private.json_text_list(p -> 'sectors', 'sectors', 13, 100, sector_list)),
    'search_terms', to_jsonb(private.json_text_list(p -> 'search_terms', 'search_terms', 60, 300)),
    'exclusions', to_jsonb(private.json_text_list(p -> 'exclusions', 'exclusions', 200, 300)),
    'proposed_service', private.json_text(p -> 'proposed_service', 'proposed_service', 300),
    'revenue_floor_usd', private.json_int(p -> 'revenue_floor_usd', 'revenue_floor_usd'),
    'service_codes', to_jsonb(codes),
    'extra_needs', to_jsonb(extra_needs),
    'extra_sectors', to_jsonb(private.json_text_list(p -> 'extra_sectors', 'extra_sectors', 30, 200)),
    'instructions', coalesce(private.json_text(p -> 'instructions', 'instructions', 20000, true), ''));
end $$;

-- R-TPL-08: a new immutable version numbered last + 1, made current.
create function private.add_template_version(p_template_id bigint, p_criteria jsonb, p_change_note text) returns bigint
language plpgsql set search_path = ''
as $$
declare
  c jsonb := private.parse_criteria(p_criteria);
  version_id bigint;
begin
  insert into public.search_template_versions (search_template_id, version, target_countries, need_types, accept_rule, false_positives,
    employees_min, employees_max, revenue_min_usd, revenue_max_usd, sectors, search_terms, exclusions, proposed_service,
    revenue_floor_usd, service_codes, extra_needs, extra_sectors, instructions, change_note)
  values (p_template_id,
    coalesce((select max(v.version) from public.search_template_versions v where v.search_template_id = p_template_id), 0) + 1,
    c -> 'target_countries', c -> 'need_types', c ->> 'accept_rule', c -> 'false_positives',
    (c ->> 'employees_min')::integer, (c ->> 'employees_max')::integer, (c ->> 'revenue_min_usd')::bigint, (c ->> 'revenue_max_usd')::bigint,
    c -> 'sectors', c -> 'search_terms', c -> 'exclusions', c ->> 'proposed_service', (c ->> 'revenue_floor_usd')::bigint,
    c -> 'service_codes', c -> 'extra_needs', c -> 'extra_sectors', c ->> 'instructions', p_change_note)
  returning id into version_id;
  update public.search_templates set current_version_id = version_id where id = p_template_id;
  return version_id;
end $$;

-- Creates a template with version 1, or changes a template and, when criteria are given, adds a version.
-- p_template: {code (new only), name, owner_id, status, default_batch, freshness_days, default_deal_model}; on a change only
--   the keys given are changed. p_criteria: the criteria of plpgsql private.parse_criteria, or null for no new version.
-- R-TPL-01 to R-TPL-12 (R-TPL-13: the deal-model list is a constraint; R-TPL-14 is packages/domain).
create function public.save_search_template(
  p_template_id bigint, p_template jsonb default '{}', p_criteria jsonb default null, p_change_note text default null
) returns public.search_templates
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  t jsonb := coalesce(p_template, '{}');
  template public.search_templates;
  note text := private.trim_text(coalesce(p_change_note, ''));
  v_owner uuid;
  k text;
begin
  perform private.json_known_keys(t, 'template', array['code', 'name', 'owner_id', 'status', 'default_batch', 'freshness_days', 'default_deal_model']);
  if t ? 'owner_id' and jsonb_typeof(t -> 'owner_id') <> 'null' then
    if jsonb_typeof(t -> 'owner_id') <> 'string' or (t ->> 'owner_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.profiles p where p.id = (t ->> 'owner_id')::uuid) then
      perform private.fail('The owner must be a listed person.');
    end if;
    v_owner := (t ->> 'owner_id')::uuid;
  end if;
  -- R-TPL-12: these cannot be set to empty.
  foreach k in array array['name', 'status', 'default_batch', 'freshness_days'] loop
    if t ? k and jsonb_typeof(t -> k) = 'null' then
      perform private.fail(k || ' cannot be empty');
    end if;
  end loop;
  if t ? 'default_batch' and (jsonb_typeof(t -> 'default_batch') <> 'number' or (t ->> 'default_batch')::numeric not between 10 and 20
                              or (t ->> 'default_batch')::numeric <> trunc((t ->> 'default_batch')::numeric)) then
    perform private.fail('default_batch must be 10 to 20');  -- R-TPL-11
  end if;
  if t ? 'freshness_days' and (jsonb_typeof(t -> 'freshness_days') <> 'number' or (t ->> 'freshness_days')::numeric not between 7 and 1095
                               or (t ->> 'freshness_days')::numeric <> trunc((t ->> 'freshness_days')::numeric)) then
    perform private.fail('freshness_days must be 7 to 1,095');
  end if;
  perform private.json_enum(t -> 'status', 'status', array['active', 'paused'], true);
  perform private.json_enum(t -> 'default_deal_model', 'default_deal_model', array['commission', 'brokerage_fee', 'future_orders_pct', 'retainer'], true);

  if p_template_id is null then
    if p_criteria is null then
      perform private.fail('A new search template needs its criteria.');
    end if;
    if coalesce(t ->> 'code', '') !~ '^[A-Z0-9]{2,12}$' then
      perform private.fail('The code must be 2 to 12 capital letters or digits, e.g. SH4.');
    end if;
    if exists (select 1 from public.search_templates x where x.code = t ->> 'code') then
      raise exception 'Search template % already exists.', t ->> 'code' using errcode = '23505';
    end if;
    -- R-TPL-09 (starts paused), R-TPL-10 (active needs an owner).
    if coalesce(t ->> 'status', 'paused') = 'active' and v_owner is null then
      perform private.fail('An active search template needs an owner.');
    end if;
    insert into public.search_templates (code, name, owner_id, status, default_batch, freshness_days, default_deal_model)
    values (t ->> 'code', private.json_text(t -> 'name', 'name', 120), v_owner, coalesce(t ->> 'status', 'paused'),
            coalesce((t ->> 'default_batch')::integer, 10), coalesce((t ->> 'freshness_days')::integer, 183), t ->> 'default_deal_model')
    returning * into template;
    -- R-TPL-08: version 1 has the note "Initial version" unless one is given.
    perform private.add_template_version(template.id, p_criteria, coalesce(nullif(note, ''), 'Initial version'));
  else
    select * into template from public.search_templates x where x.id = p_template_id for update;
    if template.id is null then
      raise exception 'Search template % was not found.', p_template_id using errcode = 'P0002';
    end if;
    if t ? 'code' and t ->> 'code' is distinct from template.code then
      perform private.fail('The code of a search template cannot change.');
    end if;
    if (case when t ? 'status' then t ->> 'status' else template.status end) = 'active'
       and (case when t ? 'owner_id' then v_owner else template.owner_id end) is null then
      perform private.fail('An active search template needs an owner.');
    end if;
    update public.search_templates x set
      name = case when t ? 'name' then private.json_text(t -> 'name', 'name', 120) else x.name end,
      owner_id = case when t ? 'owner_id' then v_owner else x.owner_id end,
      status = case when t ? 'status' then t ->> 'status' else x.status end,
      default_batch = case when t ? 'default_batch' then (t ->> 'default_batch')::integer else x.default_batch end,
      freshness_days = case when t ? 'freshness_days' then (t ->> 'freshness_days')::integer else x.freshness_days end,
      default_deal_model = case when t ? 'default_deal_model' then t ->> 'default_deal_model' else x.default_deal_model end
    where x.id = template.id;
    if p_criteria is not null then
      if note = '' then
        perform private.fail('A new version needs a change note.');
      end if;
      if char_length(note) > 3000 then
        perform private.fail('The change note can be at most 3,000 characters.');
      end if;
      perform private.add_template_version(template.id, p_criteria, note);
    end if;
  end if;
  select * into template from public.search_templates x where x.id = template.id;
  return template;
end $$;

-- R-TPL-10: an active template has an owner (and criteria to search with).
create function public.set_search_template_status(p_template_id bigint, p_status text) returns public.search_templates
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  template public.search_templates;
begin
  if p_status is null or p_status not in ('active', 'paused') then
    raise exception 'The status must be active or paused.' using errcode = '23514';
  end if;
  select * into template from public.search_templates t where t.id = p_template_id for update;
  if template.id is null then
    raise exception 'Search template % was not found.', p_template_id using errcode = 'P0002';
  end if;
  if p_status = 'active' and template.owner_id is null then
    raise exception 'An active search template needs an owner.' using errcode = '23514';
  end if;
  if p_status = 'active' and template.current_version_id is null then
    raise exception 'Search template % has no criteria yet.', template.code using errcode = '23514';
  end if;
  update public.search_templates t set status = p_status where t.id = template.id returning * into template;
  return template;
end $$;

-- ================================================================ 4. search sessions (R-SES-*)

-- The caller's open session, locked: the caller must be a listed person (or their agent) who started it.
create function private.caller_session(p_session_id bigint) returns public.search_sessions
language plpgsql set search_path = ''
as $$
declare
  session public.search_sessions;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  select * into session from public.search_sessions s where s.id = p_session_id for update;
  if session.id is null then
    raise exception 'Search session % was not found.', p_session_id using errcode = 'P0002';
  end if;
  if session.requested_by is distinct from auth.uid() then
    raise exception 'This search session belongs to someone else.' using errcode = '42501';
  end if;
  if session.status <> 'open' then
    raise exception 'This search session is closed.' using errcode = '23514';
  end if;
  return session;
end $$;

-- Opens a session for a template (R-SES-01 to R-SES-04, R-SES-13, R-SES-15, R-EXC-10). p_lead_id: research that one
-- lead again (size 1, its own template; p_template_id may be null). Returns
-- {session, template: {id, code, name, owner_id, freshness_days}, version, published_after,
--  skip: {companies: ["Name (domain)", … newest 3,000], excluded: ["Name (domain)", … newest 200]}}.
-- The SHEPHA list is never handed out (R-SHE-04): submit_lead checks it.
create function public.start_search_session(
  p_template_id bigint, p_batch_size integer, p_watch_list_id bigint default null, p_lead_id bigint default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  template public.search_templates;
  version public.search_template_versions;
  lead public.leads;
  company public.companies;
  session public.search_sessions;
  batch integer := p_batch_size;
  template_id bigint := p_template_id;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if p_lead_id is not null then
    select * into lead from public.leads l where l.id = p_lead_id;
    if lead.id is null then
      raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
    end if;
    if p_watch_list_id is not null then
      raise exception 'Researching one lead again does not use a watch list.' using errcode = '23514';
    end if;
    select * into company from public.companies c where c.id = lead.company_id;
    if private.find_exclusion('company', company.id, company.website, null, array[company.name] || company.other_names) is not null then
      raise exception 'This company is on the exclusion list; remove it there first.' using errcode = '23514';
    end if;
    if lead.search_template_id is null then
      raise exception 'Choose a search template for this lead first.' using errcode = '23514';
    end if;
    if template_id is not null and template_id <> lead.search_template_id then
      raise exception 'A lead is researched again with its own search template.' using errcode = '23514';
    end if;
    template_id := lead.search_template_id;
    if coalesce(batch, 1) <> 1 then
      raise exception 'Researching one lead again has size 1.' using errcode = '23514';
    end if;
    batch := 1;
    if exists (select 1 from public.search_sessions s where s.lead_id = p_lead_id and s.status = 'open') then
      raise exception 'This lead is already being researched.' using errcode = '23514';
    end if;
  elsif batch is null or batch not between 10 and 20 then
    raise exception 'A search session looks for 10 to 20 companies.' using errcode = '23514';
  end if;

  select * into template from public.search_templates t where t.id = template_id;
  if template.id is null then
    raise exception 'Search template % was not found.', template_id using errcode = 'P0002';
  end if;
  if template.owner_id is null then
    raise exception 'Assign an owner to search template % before running it.', template.code using errcode = '23514';
  end if;
  if template.current_version_id is null then
    raise exception 'Search template % has no criteria yet.', template.code using errcode = '23514';
  end if;
  if p_watch_list_id is not null then
    if not exists (select 1 from public.watch_lists w where w.id = p_watch_list_id) then
      raise exception 'Watch list % was not found.', p_watch_list_id using errcode = 'P0002';
    end if;
    if not exists (select 1 from public.watch_list_entries e where e.watch_list_id = p_watch_list_id) then
      raise exception 'This watch list has no companies yet.' using errcode = '23514';
    end if;
  end if;

  insert into public.search_sessions (search_template_id, search_template_version_id, requested_by, batch_size, watch_list_id, lead_id,
    status, started_at)
  values (template.id, template.current_version_id, auth.uid(), batch, p_watch_list_id, p_lead_id, 'open', now())
  returning * into session;
  select * into version from public.search_template_versions v where v.id = template.current_version_id;

  return jsonb_build_object(
    'session', to_jsonb(session),
    'template', jsonb_build_object('id', template.id, 'code', template.code, 'name', template.name, 'owner_id', template.owner_id,
                                   'freshness_days', template.freshness_days),
    'version', to_jsonb(version),
    'published_after', ((now() - make_interval(secs => template.freshness_days * 86400)) at time zone 'UTC')::date,
    'skip', jsonb_build_object(
      'companies', coalesce((select jsonb_agg(x.label order by x.id desc) from (
        select c.id, c.name || coalesce(' (' || private.normalize_domain(c.website) || ')', '') as label
        from public.companies c order by c.id desc limit 3000) x), '[]'),
      'excluded', coalesce((select jsonb_agg(x.label order by x.id desc) from (
        select e.id, e.name || coalesce(' (' || coalesce(private.normalize_domain(e.domain), private.normalize_domain(c.website)) || ')', '') as label
        from public.exclusions e left join public.companies c on c.id = e.company_id
        where e.kind = 'company' order by e.id desc limit 200) x), '[]')));
end $$;

-- Closes the caller's open session: finished, or failed with the error. An agent finishes only a session of its own
-- person; a person may also close a colleague's open session.
create function public.finish_search_session(p_session_id bigint, p_status text, p_summary text default null, p_error text default null)
returns public.search_sessions
language plpgsql security definer set search_path = ''
as $$
declare
  session public.search_sessions;
  v_summary text := nullif(private.trim_text(coalesce(p_summary, '')), '');
  v_error text := nullif(private.trim_text(coalesce(p_error, '')), '');
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  select * into session from public.search_sessions s where s.id = p_session_id for update;
  if session.id is null then
    raise exception 'Search session % was not found.', p_session_id using errcode = 'P0002';
  end if;
  if private.is_agent() and session.requested_by is distinct from auth.uid() then
    raise exception 'An agent can finish only its own search session.' using errcode = '42501';
  end if;
  if session.status <> 'open' then
    raise exception 'This search session is closed.' using errcode = '23514';
  end if;
  if p_status is null or p_status not in ('finished', 'failed') then
    raise exception 'The status must be finished or failed.' using errcode = '23514';
  end if;
  if p_status = 'failed' and v_error is null then
    raise exception 'A failed session needs the error.' using errcode = '23514';
  end if;
  if char_length(coalesce(v_summary, '')) > 5000 or char_length(coalesce(v_error, '')) > 2000 then
    raise exception 'The summary can be at most 5,000 characters and the error 2,000.' using errcode = '23514';
  end if;
  update public.search_sessions s set status = p_status, summary = v_summary, error = v_error,
    finished_at = now()
  where s.id = session.id returning * into session;
  return session;
end $$;

-- R-CARD-17: one skipped company on its session ({company_name, website, reason, detail, source_url, at, via_agent}).
create function private.skipped_entry(p_name text, p_website text, p_reason text, p_detail text, p_source_url text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('company_name', left(coalesce(nullif(private.trim_text(p_name), ''), 'unknown'), 200), 'website', p_website,
    'reason', p_reason, 'detail', left(p_detail, 1000), 'source_url', p_source_url, 'at', private.utc_text(now()), 'via_agent', private.is_agent())
$$;

-- A company the agent looked at and left out itself, with the reason (R-CARD-17, R-SES-12).
create function public.record_skipped_company(
  p_session_id bigint, p_company_name text, p_reason text, p_website text default null, p_detail text default null, p_source_url text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  session public.search_sessions := private.caller_session(p_session_id);
  name text := private.json_text(to_jsonb(p_company_name), 'company_name', 200);
  entry jsonb;
begin
  perform private.json_text(to_jsonb(p_website), 'website', 300, true);
  perform private.json_text(to_jsonb(p_detail), 'detail', 1000, true);
  perform private.json_url(to_jsonb(p_source_url), 'source_url', true);
  if p_reason is null or p_reason not in ('shepha_exclusion', 'excluded', 'no_israeli_connection', 'no_export', 'already_established',
      'below_floor', 'below_minimum', 'not_a_match', 'stale', 'unverifiable_source', 'invalid_result', 'duplicate', 'other') then
    perform private.fail('reason must be a skip reason');
  end if;
  entry := private.skipped_entry(name, nullif(private.trim_text(coalesce(p_website, '')), ''), p_reason,
    nullif(private.trim_text(coalesce(p_detail, '')), ''), nullif(private.trim_text(coalesce(p_source_url, '')), ''));
  update public.search_sessions s set
    skipped = s.skipped || jsonb_build_array(entry),
    candidates_found = s.candidates_found + 1,
    filtered = s.filtered + 1,
    companies_checked = s.companies_checked + case when s.watch_list_id is null then 1 else 0 end
  where s.id = session.id;
  return entry;
end $$;

-- ================================================================ 5. the submit gate

-- One finding, checked and made tidy the way the old parsers did (R-CARD-01, R-CARD-02, R-EVI-01 to R-EVI-07).
-- Raises 22023 with the reason when the finding is not valid. See public.submit_lead for the payload.
create function private.parse_finding(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  classified_fields constant text[] := array['entity_name', 'parent_company', 'business_unit', 'israel_connection', 'incorporation_country',
    'hq_country', 'model_primary', 'model_secondary', 'sector', 'subsector', 'customer_types', 'customer_markets', 'employees', 'revenue',
    'ownership', 'export_proof', 'registry_number', 'other_names'];
  -- Values that need a cited fact of their own field, in the order the old parser listed missing ones.
  kept_fields constant text[] := array['parent_company', 'business_unit', 'israel_connection', 'incorporation_country', 'hq_country',
    'model_primary', 'model_secondary', 'sector', 'subsector', 'customer_types', 'customer_markets', 'ownership', 'export_proof',
    'registry_number', 'other_names'];
  models constant text[] := array['product_owner', 'contract_producer', 'software_ip', 'distributor_retailer', 'service_project', 'platform',
    'asset_operator', 'other', 'unknown'];
  c jsonb;
  item jsonb;
  facts jsonb := '[]';
  cited text[] := '{}';
  unknowns text[] := '{}';
  raw jsonb;
  k text;
  secondary text;
  emp_min bigint;
  emp_max bigint;
  rev_min bigint;
  rev_max bigint;
  basis text;
  has_emp boolean;
  has_rev boolean;
  markets jsonb := '{}';
  m_source text;
  m_cited boolean;
  m_market text;
  m_status text;
  idx integer := 0;
  published date;
  service_code text;
  company jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    perform private.fail('The finding must be an object');
  end if;

  -- The finding itself (R-CARD-01); a business need is cut at 500, quotes and sources are never cut (R-CARD-02).
  published := private.json_date(p -> 'published_on', 'published_on');
  if published > (now() at time zone 'utc')::date then
    perform private.fail('published_on is in the future');
  end if;
  service_code := private.json_text(p -> 'service_code', 'service_code', 20, true);
  if service_code = 'none' then
    service_code := null;
  end if;
  if service_code is not null and not exists (select 1 from public.offerings o where o.code = service_code) then
    perform private.fail('service_code must be an offering of the catalogue or none');  -- R-EVI-07
  end if;

  -- The classification: a value counts only when a fact cites its field (R-EVI-01 to R-EVI-04).
  c := coalesce(p -> 'company', '{}');
  if jsonb_typeof(c) = 'null' then
    c := '{}';
  end if;
  if jsonb_typeof(c) <> 'object' then
    perform private.fail('company must be an object');
  end if;
  for item in select value from jsonb_array_elements(private.json_list(p -> 'facts', 'facts')) loop
    if jsonb_typeof(item) = 'object' and (item ->> 'field') = any (classified_fields)
       and jsonb_typeof(item -> 'source_url') = 'string' and private.is_http_url(item ->> 'source_url') then
      facts := facts || jsonb_build_object(
        'field', item ->> 'field',
        'value', private.json_text(item -> 'value', 'fact.value', 500),
        'source_url', private.json_url(item -> 'source_url', 'fact.source_url'),
        'quote', private.json_text(item -> 'quote', 'fact.quote', 1000, true),
        'entity_covered', private.json_text(item -> 'entity_covered', 'fact.entity_covered', 200, true));
      cited := cited || (item ->> 'field');
    end if;
  end loop;
  for item in select value from jsonb_array_elements(private.json_list(p -> 'unknowns', 'unknowns')) loop
    unknowns := unknowns || private.json_text(item, 'unknowns item', 200);
  end loop;

  secondary := private.json_enum(c -> 'model_secondary', 'model_secondary', models || 'none'::text, true);
  raw := jsonb_build_object(
    'parent_company', private.json_text(c -> 'parent_company', 'parent_company', 200, true),
    'business_unit', private.json_text(c -> 'business_unit', 'business_unit', 200, true),
    'israel_connection', private.json_enum(c -> 'israel_connection', 'israel_connection',
      array['hq_israel', 'israeli_unit', 'other_connection', 'none', 'unknown'], true),
    'incorporation_country', private.json_text(c -> 'incorporation_country', 'incorporation_country', 100, true),
    'hq_country', private.json_text(c -> 'hq_country', 'hq_country', 100, true),
    'model_primary', private.json_enum(c -> 'model_primary', 'model_primary', models, true),
    'model_secondary', case when secondary = 'none' then null else secondary end,
    'sector', private.json_enum(c -> 'sector', 'sector', array['agri_food', 'industry_manufacturing', 'energy_resources',
      'construction_real_estate', 'consumer_trade', 'tech_comms', 'health_life', 'financial_business', 'transport_logistics',
      'education_leisure', 'defence_dual_use', 'other', 'unknown'], true),
    'subsector', private.json_text(c -> 'subsector', 'subsector', 200, true),
    'customer_types', to_jsonb(private.json_text_list(c -> 'customer_types', 'customer_types', 3, 20, array['business', 'consumer', 'public_sector'])),
    'customer_markets', to_jsonb(private.json_text_list(c -> 'customer_markets', 'customer_markets', 50, 100)),
    'ownership', private.json_text(c -> 'ownership', 'ownership', 200, true),
    'export_proof', private.json_enum(c -> 'export_proof', 'export_proof', array['proven', 'none', 'unknown'], true),
    'registry_number', private.json_text(c -> 'registry_number', 'registry_number', 40, true),
    'other_names', to_jsonb(private.json_text_list(c -> 'other_names', 'other_names', 50, 200)));
  foreach k in array kept_fields loop
    if not (k = any (cited)) then
      if jsonb_typeof(raw -> k) <> 'null' and raw -> k <> '[]'::jsonb then
        unknowns := unknowns || k;
      end if;
      raw := jsonb_set(raw, array[k], 'null');
    end if;
  end loop;

  emp_min := private.json_int(c -> 'employees_min', 'employees_min');
  emp_max := private.json_int(c -> 'employees_max', 'employees_max');
  rev_min := private.json_int(c -> 'revenue_usd_min', 'revenue_usd_min');
  rev_max := private.json_int(c -> 'revenue_usd_max', 'revenue_usd_max');
  if emp_min > emp_max then
    perform private.fail('employees_min is above employees_max');
  end if;
  if rev_min > rev_max then
    perform private.fail('revenue_usd_min is above revenue_usd_max');
  end if;
  basis := private.json_enum(c -> 'revenue_basis', 'revenue_basis', array['reported', 'estimated', 'unknown'], true);
  has_emp := 'employees' = any (cited);
  has_rev := 'revenue' = any (cited);

  company := raw || jsonb_build_object(
    'entity_name', case when 'entity_name' = any (cited) then private.json_text(c -> 'entity_name', 'entity_name', 200, true) end,
    'website', private.json_text(c -> 'website', 'company.website', 300, true),
    'israel_connection', coalesce(raw ->> 'israel_connection', 'unknown'),        -- R-EVI-03
    'export_proof', coalesce(raw ->> 'export_proof', 'unknown'),
    'customer_types', coalesce(nullif(raw -> 'customer_types', 'null'), '[]'),
    'customer_markets', coalesce(nullif(raw -> 'customer_markets', 'null'), '[]'),
    'other_names', coalesce(nullif(raw -> 'other_names', 'null'), '[]'),
    'employees_min', case when has_emp then emp_min end,
    'employees_max', case when has_emp then emp_max end,
    'employees_as_of', case when has_emp then private.json_text(c -> 'employees_as_of', 'employees_as_of', 40, true) end,
    'revenue_usd_min', case when has_rev then rev_min end,
    'revenue_usd_max', case when has_rev then rev_max end,
    'revenue_fiscal_year', case when has_rev then private.json_int(c -> 'revenue_fiscal_year', 'revenue_fiscal_year') end,
    'revenue_basis', case when has_rev and basis <> 'unknown' then basis end,
    'revenue_original', case when has_rev then private.json_text(c -> 'revenue_original', 'revenue_original', 100, true) end,
    'description', private.summary_text(private.json_text(c -> 'description', 'description', 1000000, true), 600));

  -- Markets: a status without a usable source is "unknown" (the fit is kept); the first entry per market (R-EVI-06, R-CO-24).
  for item in select value from jsonb_array_elements(private.json_list(p -> 'markets', 'markets')) loop
    if jsonb_typeof(item) <> 'object' then
      perform private.fail(format('markets[%s] must be an object', idx));
    end if;
    m_market := private.json_enum(item -> 'market', format('markets[%s].market', idx), array['india', 'japan', 'thailand_vietnam', 'china']);
    m_source := private.json_text(item -> 'source_url', format('markets[%s].source_url', idx), 2000, true);
    m_cited := m_source is not null and private.is_http_url(m_source);
    m_status := case when m_cited then private.json_enum(item -> 'status', format('markets[%s].status', idx),
      array['not_active', 'exploring', 'distributor', 'established', 'main_market', 'unknown']) else 'unknown' end;
    if not markets ? m_market then
      markets := markets || jsonb_build_object(m_market, jsonb_build_object(
        'status', m_status,
        'fit', private.json_enum(item -> 'fit', format('markets[%s].fit', idx), array['fit', 'possible', 'no_fit', 'unknown']),
        'note', private.json_text(item -> 'note', format('markets[%s].note', idx), 300, true),
        'source_url', case when m_cited then m_source end));
    end if;
    idx := idx + 1;
  end loop;

  -- R-EVI-05: missing size and export proof are always listed; no value twice.
  if not has_emp then
    unknowns := unknowns || 'employees'::text;
  end if;
  if not has_rev then
    unknowns := unknowns || 'revenue'::text;
  end if;
  if company ->> 'export_proof' = 'unknown' then
    unknowns := unknowns || 'export_proof'::text;
  end if;

  return jsonb_build_object(
    'company_name', private.json_text(p -> 'company_name', 'company_name', 200),
    'website', private.json_text(p -> 'website', 'website', 300, true),
    'source_url', private.json_url(p -> 'source_url', 'source_url'),
    'source_title', private.json_text(p -> 'source_title', 'source_title', 300, true),
    'source_kind', private.json_enum(p -> 'source_kind', 'source_kind', array['web', 'job']),
    'published_on', published,
    'quote', private.json_text(p -> 'quote', 'quote', 1000),
    'target_country', private.json_text(p -> 'target_country', 'target_country', 100),
    'need_type', private.json_enum(p -> 'need_type', 'need_type', array['market_entry_distribution', 'implementation_partner',
      'production_jv', 'operating_review', 'domestic_sales_growth', 'executive_search', 'growth_exit', 'technology_scouting', 'sourcing', 'other']),
    'relationship_role', private.json_enum(p -> 'relationship_role', 'relationship_role', array['client', 'delivery_partner', 'supplier', 'unknown']),
    'business_need', private.summary_text(private.json_text(p -> 'business_need', 'business_need', 1000000), 500),
    'verdict', private.json_enum(p -> 'verdict', 'verdict', array['match', 'weak', 'defer', 'no_match']),
    'verdict_reason', private.summary_text(private.json_text(p -> 'verdict_reason', 'verdict_reason', 1000000), 600),
    'reason_to_act', private.summary_text(private.json_text(p -> 'reason_to_act', 'reason_to_act', 1000000, true), 600),
    'trigger_kind', private.json_enum(p -> 'trigger_kind', 'trigger_kind', array['distributor_search', 'mou', 'market_office_or_hire',
      'regulatory', 'trade_show', 'delegation', 'job_posting', 'statement', 'none']),
    'trigger_strength', private.summary_text(private.json_text(p -> 'trigger_strength', 'trigger_strength', 1000000, true), 400),
    'subsector_fit', private.json_enum(p -> 'subsector_fit', 'subsector_fit', array['priority', 'shepha_sector', 'accepted_model',
      'distributor_or_service', 'unknown']),
    'service_code', service_code,
    'proposed_service', private.summary_text(private.json_text(p -> 'proposed_service', 'proposed_service', 1000000, true), 300),
    'company', company,
    'facts', facts,
    'markets', markets,
    'unknowns', to_jsonb(array(select u.x from unnest(unknowns) with ordinality u(x, o) group by u.x order by min(u.o))),
    'contacts', private.json_list(p -> 'contacts', 'contacts'),
    'routes', case when jsonb_typeof(p -> 'routes') = 'object' then p -> 'routes' end);
end $$;

-- Market entries as stored on companies.markets, with the check time.
create function private.dated_markets(p_markets jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_object_agg(m.key, m.value || jsonb_build_object('checked_at', private.utc_text(now()))), '{}')
  from jsonb_each(coalesce(p_markets, '{}')) m
$$;

-- A new company from research, or the empty fields of an existing one filled (never overwritten), with the facts, other
-- names, markets and general routes of the finding. R-CO-16 to R-CO-18, R-CO-24, R-EVI-02, R-SUG-09, R-SUG-10.
create function private.save_research_company(p_company_id bigint, p_name text, p_website text, f jsonb, p_session_id bigint) returns bigint
language plpgsql set search_path = ''
as $$
declare
  co jsonb := f -> 'company';
  company public.companies;
  was jsonb;
  fact jsonb;
  m record;
  cur jsonb;
  r jsonb := f -> 'routes';
  r_source text;
  r_quote text;
  r_email text;
  r_phone text;
  r_linkedin text;
  r_page text;
  r_page_host text;
  domain text;
begin
  if p_company_id is null then
    insert into public.companies (name, industry, country, website, origin, parent_company, business_unit, israel_connection,
      incorporation_country, model_primary, model_secondary, sector, subsector, customer_types, customer_markets, employees_min,
      employees_max, employees_as_of, revenue_usd_min, revenue_usd_max, revenue_fiscal_year, revenue_basis, revenue_original, ownership,
      export_proof, registry_number, description, other_names, markets)
    values (left(coalesce(co ->> 'entity_name', p_name), 200), left(coalesce(co ->> 'subsector', co ->> 'sector', 'unknown'), 120),
      left(coalesce(co ->> 'hq_country', 'unknown'), 80), coalesce(p_website, co ->> 'website'), 'research',
      co ->> 'parent_company', co ->> 'business_unit', co ->> 'israel_connection', co ->> 'incorporation_country', co ->> 'model_primary',
      co ->> 'model_secondary', co ->> 'sector', co ->> 'subsector', co -> 'customer_types', co -> 'customer_markets',
      (co ->> 'employees_min')::integer, (co ->> 'employees_max')::integer, co ->> 'employees_as_of', (co ->> 'revenue_usd_min')::bigint,
      (co ->> 'revenue_usd_max')::bigint, (co ->> 'revenue_fiscal_year')::integer, co ->> 'revenue_basis', co ->> 'revenue_original',
      co ->> 'ownership', co ->> 'export_proof', co ->> 'registry_number', co ->> 'description',
      array(select jsonb_array_elements_text(co -> 'other_names')), private.dated_markets(f -> 'markets'))
    returning * into company;
  else
    select * into company from public.companies c where c.id = p_company_id for update;
    was := to_jsonb(company);
    company.parent_company := coalesce(company.parent_company, co ->> 'parent_company');
    company.business_unit := coalesce(company.business_unit, co ->> 'business_unit');
    company.israel_connection := coalesce(company.israel_connection, co ->> 'israel_connection');
    company.incorporation_country := coalesce(company.incorporation_country, co ->> 'incorporation_country');
    -- country is the HQ country; "unknown" is what research writes when it does not know it, so it counts as empty.
    if lower(company.country) = 'unknown' and co ->> 'hq_country' is not null then
      company.country := left(co ->> 'hq_country', 80);
    end if;
    company.model_primary := coalesce(company.model_primary, co ->> 'model_primary');
    company.model_secondary := coalesce(company.model_secondary, co ->> 'model_secondary');
    company.sector := coalesce(company.sector, co ->> 'sector');
    company.subsector := coalesce(company.subsector, co ->> 'subsector');
    if company.customer_types = '[]'::jsonb then
      company.customer_types := co -> 'customer_types';
    end if;
    if company.customer_markets = '[]'::jsonb then
      company.customer_markets := co -> 'customer_markets';
    end if;
    company.employees_min := coalesce(company.employees_min, (co ->> 'employees_min')::integer);
    company.employees_max := coalesce(company.employees_max, (co ->> 'employees_max')::integer);
    company.employees_as_of := coalesce(company.employees_as_of, co ->> 'employees_as_of');
    company.revenue_usd_min := coalesce(company.revenue_usd_min, (co ->> 'revenue_usd_min')::bigint);
    company.revenue_usd_max := coalesce(company.revenue_usd_max, (co ->> 'revenue_usd_max')::bigint);
    company.revenue_fiscal_year := coalesce(company.revenue_fiscal_year, (co ->> 'revenue_fiscal_year')::integer);
    company.revenue_basis := coalesce(company.revenue_basis, co ->> 'revenue_basis');
    company.revenue_original := coalesce(company.revenue_original, co ->> 'revenue_original');
    company.ownership := coalesce(company.ownership, co ->> 'ownership');
    company.export_proof := coalesce(company.export_proof, co ->> 'export_proof');
    company.registry_number := coalesce(company.registry_number, co ->> 'registry_number');
    company.description := coalesce(company.description, co ->> 'description');
    -- Other names are added (the name-keys trigger drops repeats); markets: a known status is never replaced by "unknown".
    company.other_names := company.other_names || array(select jsonb_array_elements_text(co -> 'other_names'));
    for m in select key, value from jsonb_each(private.dated_markets(f -> 'markets')) loop
      cur := company.markets -> m.key;
      if cur is null or m.value ->> 'status' <> 'unknown' or cur ->> 'status' = 'unknown' then
        company.markets := company.markets || jsonb_build_object(m.key, m.value);
      end if;
    end loop;
    if to_jsonb(company) is distinct from was then
      update public.companies c set
        parent_company = company.parent_company, business_unit = company.business_unit, israel_connection = company.israel_connection,
        incorporation_country = company.incorporation_country, country = company.country, model_primary = company.model_primary,
        model_secondary = company.model_secondary, sector = company.sector, subsector = company.subsector,
        customer_types = company.customer_types, customer_markets = company.customer_markets, employees_min = company.employees_min,
        employees_max = company.employees_max, employees_as_of = company.employees_as_of, revenue_usd_min = company.revenue_usd_min,
        revenue_usd_max = company.revenue_usd_max, revenue_fiscal_year = company.revenue_fiscal_year, revenue_basis = company.revenue_basis,
        revenue_original = company.revenue_original, ownership = company.ownership, export_proof = company.export_proof,
        registry_number = company.registry_number, description = company.description, other_names = company.other_names,
        markets = company.markets
      where c.id = company.id returning * into company;
    end if;
  end if;

  for fact in select value from jsonb_array_elements(f -> 'facts') loop
    insert into public.evidence_facts (company_id, field, value, source_id, quote, entity_covered, search_session_id)
    values (company.id, fact ->> 'field', fact ->> 'value', private.upsert_source(fact ->> 'source_url', null, null, 'web'),
            fact ->> 'quote', fact ->> 'entity_covered', p_session_id);
  end loop;

  -- General routes (R-SUG-09, R-SUG-10): kept only when backed; they fill only empty fields. A bad routes object is ignored.
  if r is not null then
    begin
      r_source := private.json_text(r -> 'source_url', 'routes.source_url', 2000, true);
      if not private.is_http_url(r_source) then
        r_source := null;
      end if;
      r_quote := lower(coalesce(private.json_text(r -> 'quote', 'routes.quote', 600, true), ''));
      r_email := private.business_email(private.json_text(r -> 'email', 'routes.email', 200, true));
      r_phone := private.json_text(r -> 'phone', 'routes.phone', 40, true);
      if r_source is null or strpos(r_quote, lower(coalesce(r_email, ''))) = 0 then
        r_email := null;
      end if;
      if r_source is null or strpos(r_quote, lower(coalesce(r_phone, ''))) = 0 then
        r_phone := null;
      end if;
      r_linkedin := regexp_replace(private.json_text(r -> 'linkedin_page_url', 'routes.linkedin_page_url', 300, true), '^http://', 'https://', 'i');
      if r_linkedin !~* '^https://([a-z]{2,3}\.)?(www\.)?linkedin\.com/company/[^/?#]+/?$' then
        r_linkedin := null;
      end if;
      r_page := private.json_text(r -> 'contact_page_url', 'routes.contact_page_url', 500, true);
      domain := private.normalize_domain(company.website);
      r_page_host := regexp_replace(lower(substring(r_page from '^[A-Za-z]+://([^/?#:]*)')), '^www\.', '');
      if domain is null or not private.is_http_url(r_page) or not (r_page_host = domain or r_page_host like '%.' || domain) then
        r_page := null;
      end if;
    exception when invalid_parameter_value then
      r_email := null;
      r_phone := null;
      r_linkedin := null;
      r_page := null;
    end;
    if (company.general_email is null and r_email is not null) or (company.general_phone is null and r_phone is not null)
       or (company.linkedin_page_url is null and r_linkedin is not null) or (company.contact_page_url is null and r_page is not null) then
      update public.companies c set
        general_email = coalesce(c.general_email, r_email),
        general_phone = coalesce(c.general_phone, r_phone),
        linkedin_page_url = coalesce(c.linkedin_page_url, r_linkedin),
        contact_page_url = coalesce(c.contact_page_url, r_page),
        routes_source_url = case when (c.general_email is null and r_email is not null) or (c.general_phone is null and r_phone is not null)
                                 then r_source else c.routes_source_url end
      where c.id = company.id;
    end if;
  end if;
  return company.id;
end $$;

-- Suggested contacts of a finding (R-SUG-01 to R-SUG-04): at most 3; a person without a usable source is left out, the
-- others stay; an e-mail only when the quote shows it and it is a business one; LinkedIn only a personal profile; nobody
-- already at the company (any status, by name key). Returns how many were added.
create function private.suggest_contacts(p_lead_id bigint, p_company_id bigint, p_contacts jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare
  item jsonb;
  known text[];
  full_name text;
  job_title text;
  source_url text;
  quote text;
  email text;
  linkedin text;
  key text;
  added integer := 0;
begin
  select coalesce(array_agg(private.name_key(c.full_name)), '{}') into known from public.contacts c where c.company_id = p_company_id;
  for item in select x.value from jsonb_array_elements(coalesce(p_contacts, '[]')) with ordinality x(value, ord) order by x.ord limit 3 loop
    begin
      full_name := private.json_text(item -> 'full_name', 'full_name', 120);
      job_title := private.json_text(item -> 'job_title', 'job_title', 150);
      source_url := private.json_url(item -> 'source_url', 'source_url');
      quote := private.json_text(item -> 'quote', 'quote', 600);
      email := private.json_text(item -> 'email', 'email', 200, true);
      linkedin := private.json_text(item -> 'linkedin_url', 'linkedin_url', 300, true);
    exception when invalid_parameter_value then
      continue;
    end;
    if email is not null and strpos(lower(quote), lower(email)) = 0 then
      email := null;
    end if;
    email := private.business_email(email);
    linkedin := regexp_replace(linkedin, '^http://', 'https://', 'i');
    if linkedin !~* '^https://([a-z]{2,3}\.)?(www\.)?linkedin\.com/in/[^/?#]+/?$' then
      linkedin := null;
    end if;
    key := private.name_key(full_name);
    if key = '' or key = any (known) then
      continue;
    end if;
    known := known || key;
    insert into public.contacts (company_id, lead_id, full_name, job_title, email, linkedin_url, status, source_id, source_quote)
    values (p_company_id, p_lead_id, full_name, job_title, email, linkedin, 'suggested',
            private.upsert_source(source_url, null, null, 'web'), quote);
    added := added + 1;
  end loop;
  return added;
end $$;

-- Who reviews a new lead (R-ASG-01 to R-ASG-06). Returns {status, template_id, version_id, owner_id, flags}.
-- The session's template is tried first with the session's version (even when paused), then the other active templates in
-- code order with their current version. "draft" of the old app is needs_review.
create function private.route_lead(p_session public.search_sessions, f jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  co jsonb := f -> 'company';
  session_template public.search_templates;
  flags jsonb := case when f ->> 'verdict' = 'weak' then '["weak_evidence"]'::jsonb else '[]'::jsonb end;   -- R-ASG-05
  pick record;
  employees bigint := coalesce((co ->> 'employees_max')::bigint, (co ->> 'employees_min')::bigint);
  revenue bigint := coalesce((co ->> 'revenue_usd_max')::bigint, (co ->> 'revenue_usd_min')::bigint);
begin
  select * into session_template from public.search_templates t where t.id = p_session.search_template_id;
  if co ->> 'israel_connection' = 'unknown' then
    return jsonb_build_object('status', 'manual_assignment', 'template_id', session_template.id,
      'version_id', p_session.search_template_version_id, 'owner_id', null, 'flags', flags);
  end if;
  if co ->> 'israel_connection' not in ('hq_israel', 'israeli_unit') then
    -- A lead with no owner waits for one (R-REV-02), whatever the old status was.
    return jsonb_build_object('status', case when session_template.owner_id is null then 'manual_assignment' else 'needs_review' end,
      'template_id', session_template.id, 'version_id', p_session.search_template_version_id, 'owner_id', session_template.owner_id,
      'flags', flags);
  end if;
  select x.template_id, x.version_id, x.owner_id, v.employees_min, v.employees_max, v.revenue_min_usd, v.revenue_max_usd into pick
  from (
    select t.id as template_id, p_session.search_template_version_id as version_id, t.owner_id, 0 as rank, t.code
    from public.search_templates t where t.id = p_session.search_template_id
    union all
    select t.id, t.current_version_id, t.owner_id, 1, t.code
    from public.search_templates t
    where t.status = 'active' and t.id <> p_session.search_template_id and t.current_version_id is not null
  ) x
  join public.search_template_versions v on v.id = x.version_id
  where v.need_types ? (f ->> 'need_type')
    and exists (select 1 from jsonb_array_elements_text(v.target_countries) tc
                where lower(private.trim_text(tc)) = lower(private.trim_text(f ->> 'target_country')))
  order by x.rank, x.code
  limit 1;
  if pick.template_id is null then
    return jsonb_build_object('status', 'manual_assignment', 'template_id', null, 'version_id', null, 'owner_id', null, 'flags', flags);
  end if;
  -- R-ASG-06: known size outside the template's range; unknown size is not "outside".
  if (employees is not null and ((pick.employees_min is not null and employees < pick.employees_min) or (pick.employees_max is not null and employees > pick.employees_max)))
     or (revenue is not null and ((pick.revenue_min_usd is not null and revenue < pick.revenue_min_usd) or (pick.revenue_max_usd is not null and revenue > pick.revenue_max_usd))) then
    flags := flags || '["outside_preferred_size"]'::jsonb;
  end if;
  return jsonb_build_object('status', case when pick.owner_id is null then 'manual_assignment' else 'needs_review' end,
    'template_id', pick.template_id, 'version_id', pick.version_id, 'owner_id', pick.owner_id, 'flags', flags);
end $$;

-- R-CARD-13 to R-CARD-16: the size gate for a company new to the CRM. Returns the skip reason, 'below_floor_flag' when it
-- enters below the floor with a strong trigger, or null when it passes.
create function private.size_gate(p_version public.search_template_versions, f jsonb) returns text
language plpgsql stable set search_path = ''
as $$
declare
  co jsonb := f -> 'company';
  revenue bigint := coalesce((co ->> 'revenue_usd_max')::bigint, (co ->> 'revenue_usd_min')::bigint);
  employees bigint := coalesce((co ->> 'employees_max')::bigint, (co ->> 'employees_min')::bigint);
begin
  if revenue is not null then
    if p_version.revenue_min_usd is not null and revenue < p_version.revenue_min_usd then
      return 'below_minimum';
    end if;
    if p_version.revenue_floor_usd is not null and revenue < p_version.revenue_floor_usd then
      return case when private.is_strong_trigger(f ->> 'trigger_kind', (f ->> 'published_on')::date) then 'below_floor_flag' else 'below_floor' end;
    end if;
    return null;
  end if;
  -- A template without an employee minimum uses 10.
  if employees is not null and employees < coalesce(p_version.employees_min, 10) then
    return 'below_minimum';
  end if;
  return null;
end $$;

-- Re-research of one lead (R-SES-16): the same lead is updated and the company is never dropped. New evidence replaces the
-- old only when the finding is about the lead's company, its source is not used by another lead of that company and it is
-- not stale; then the live check starts again. Verdict, trigger, subsector fit and offering are replaced; weak_evidence is
-- worked out again and other flags stay; the unknowns are the finding's.
create function private.research_update(p_session public.search_sessions, f jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  lead public.leads;
  company public.companies;
  template public.search_templates;
  domain text := private.normalize_domain(f ->> 'website');
  fresh boolean;
begin
  select * into lead from public.leads l where l.id = p_session.lead_id for update;
  select * into company from public.companies c where c.id = lead.company_id;
  select * into template from public.search_templates t where t.id = p_session.search_template_id;
  fresh := ((domain is not null and domain = private.normalize_domain(company.website))
            or private.name_key(f ->> 'company_name') = any (company.name_keys))
    and not private.is_stale((f ->> 'published_on')::date, template.freshness_days)
    and not exists (select 1 from public.leads l join public.evidence_sources s on s.id = l.evidence_source_id
                    where l.company_id = company.id and l.id <> lead.id and s.url = private.normalize_url(f ->> 'source_url'));
  perform private.save_research_company(company.id, company.name, company.website, f, p_session.id);
  update public.leads l set
    evidence_source_id = case when fresh then private.upsert_source(f ->> 'source_url', f ->> 'source_title', (f ->> 'published_on')::date, f ->> 'source_kind') else l.evidence_source_id end,
    evidence_date = case when fresh then (f ->> 'published_on')::date else l.evidence_date end,
    evidence_quote = case when fresh then f ->> 'quote' else l.evidence_quote end,
    business_need = case when fresh then f ->> 'business_need' else l.business_need end,
    need_type = case when fresh then f ->> 'need_type' else l.need_type end,
    target_country = case when fresh then f ->> 'target_country' else l.target_country end,
    relationship_role = case when fresh then f ->> 'relationship_role' else l.relationship_role end,
    evidence_check = case when fresh then 'unchecked' else l.evidence_check end,
    trigger_live = case when fresh then null else l.trigger_live end,
    trigger_checked_at = case when fresh then null else l.trigger_checked_at end,
    verdict = f ->> 'verdict',
    verdict_reason = f ->> 'verdict_reason',
    reason_to_act = f ->> 'reason_to_act',
    proposed_service = coalesce(f ->> 'proposed_service', l.proposed_service),
    trigger_kind = f ->> 'trigger_kind',
    trigger_strength = f ->> 'trigger_strength',
    subsector_fit = f ->> 'subsector_fit',
    service_code = f ->> 'service_code',
    unknowns = f -> 'unknowns',
    flags = coalesce((select jsonb_agg(x.value) from jsonb_array_elements(l.flags) x where x.value <> '"weak_evidence"'::jsonb), '[]'::jsonb)
            || case when f ->> 'verdict' = 'weak' then '["weak_evidence"]'::jsonb else '[]'::jsonb end
  where l.id = lead.id;
  perform private.suggest_contacts(lead.id, company.id, f -> 'contacts');
  return jsonb_build_object('result', 'updated', 'lead_id', lead.id, 'company_id', company.id, 'evidence_replaced', fresh);
end $$;

-- The submit gate: one finding of a search session.
-- p_lead: {
--   company_name, website?, source_url, source_title?, source_kind: web|job, published_on: YYYY-MM-DD, quote, target_country,
--   need_type, relationship_role, business_need,
--   verdict: match|weak|defer|no_match, verdict_reason, reason_to_act?, trigger_kind, trigger_strength?, subsector_fit,
--   service_code? (an offering code or "none"), proposed_service?,
--   company?: {entity_name, website, parent_company, business_unit, israel_connection, incorporation_country, hq_country,
--     model_primary, model_secondary, sector, subsector, customer_types[], customer_markets[], employees_min, employees_max,
--     employees_as_of, revenue_usd_min, revenue_usd_max, revenue_fiscal_year, revenue_basis, revenue_original, ownership,
--     export_proof, registry_number, description, other_names[]}   -- each value counts only with a fact citing its field
--   facts?: [{field, value, source_url, quote?, entity_covered?}],   -- field: a company field, or employees / revenue
--   markets?: [{market, status, fit, note?, source_url?}],
--   unknowns?: [text],
--   contacts?: [{full_name, job_title, source_url, quote, email?, linkedin_url?}],   -- at most 3 are read
--   routes?: {email?, phone?, quote?, source_url?, linkedin_page_url?, contact_page_url?}
-- }
-- Returns {result: created|updated|duplicate|skipped, lead_id?, company_id?, status?, flags?, reason?, detail?}.
-- A finding that is not valid, or that a rule leaves out, is "skipped" with its reason (recorded on the session, except
-- not_listed); the session goes on. Rules: R-SES-09 to R-SES-12, R-SES-16, R-CARD-01 to R-CARD-17 (R-CARD-03 is replaced
-- by the evidence check), R-EVI-01 to R-EVI-08, R-ASG-01 to R-ASG-09, R-SUG-01 to R-SUG-04, R-SUG-09, R-SUG-10,
-- R-CO-13 to R-CO-18, R-CO-24, R-EXC-01, R-SHE-03.
create function public.submit_lead(p_session_id bigint, p_lead jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  session public.search_sessions := private.caller_session(p_session_id);
  template public.search_templates;
  version public.search_template_versions;
  f jsonb;
  co jsonb;
  outcome text;
  reason text;
  detail text;
  result jsonb;
  skip_name text;
  skip_website text;
  skip_source text;
  d_checked integer := case when session.watch_list_id is null then 1 else 0 end;
  d_found integer := 1;
  v_name text;
  v_website text;
  v_domain text;
  v_key text;
  entry public.watch_list_entries;
  first_id bigint;
  first_how text;
  found_id bigint;
  found_how text;
  id_name text;
  id_website text;
  id_names text[];
  market_entry jsonb;
  size text;
  route jsonb;
  flags jsonb;
  company_id bigint;
  source_id bigint;
  lead public.leads;
begin
  select * into template from public.search_templates t where t.id = session.search_template_id;
  select * into version from public.search_template_versions v where v.id = session.search_template_version_id;
  -- R-SES-10: a session stops at its size.
  if session.lead_id is null and session.cards_created >= session.batch_size then
    raise exception 'This search session already has its % leads; finish it.', session.batch_size using errcode = '23514';
  end if;

  begin
    f := private.parse_finding(p_lead);
  exception when invalid_parameter_value then
    outcome := 'skipped';
    reason := 'invalid_result';
    detail := sqlerrm;
    skip_name := case when jsonb_typeof(p_lead -> 'company_name') = 'string' then p_lead ->> 'company_name' end;
    if session.lead_id is not null then
      d_found := 0;
    end if;
  end;

  <<gate>>
  loop
    exit gate when outcome is not null;
    co := f -> 'company';
    v_name := f ->> 'company_name';
    v_website := f ->> 'website';
    skip_name := v_name;
    skip_website := v_website;
    skip_source := f ->> 'source_url';

    if session.lead_id is not null then
      result := private.research_update(session, f);
      outcome := 'updated';
      d_found := case when (result ->> 'evidence_replaced')::boolean then 1 else 0 end;
      exit gate;
    end if;

    -- R-SES-11: reported again in this session.
    v_key := private.name_key(v_name);
    v_domain := private.normalize_domain(v_website);
    if exists (select 1 from jsonb_array_elements(session.skipped) e
               where (v_key <> '' and private.name_key(e ->> 'company_name') = v_key)
                  or (v_domain is not null and private.normalize_domain(e ->> 'website') = v_domain))
       or exists (select 1 from public.leads l join public.companies c on c.id = l.company_id
                  where l.search_session_id = session.id
                    and (v_key = any (c.name_keys) or (v_domain is not null and private.normalize_domain(c.website) = v_domain))) then
      outcome := 'duplicate';
      exit gate;
    end if;

    -- R-SES-09: a watch-list session counts listed companies only (by domain, else name key); the listed website fills in.
    if session.watch_list_id is not null then
      select * into entry from public.watch_list_entries e
      where e.watch_list_id = session.watch_list_id and v_domain is not null and e.domain = v_domain order by e.id limit 1;
      if entry.id is null then
        select * into entry from public.watch_list_entries e
        where e.watch_list_id = session.watch_list_id and e.name_key = v_key order by e.id limit 1;
      end if;
      if entry.id is null then
        outcome := 'skipped';
        reason := 'not_listed';
        exit gate;
      end if;
      if v_website is null then
        v_website := entry.website;
        skip_website := v_website;
      end if;
    end if;

    -- R-CARD-04
    if private.is_stale((f ->> 'published_on')::date, template.freshness_days) then
      outcome := 'skipped';
      reason := 'stale';
      detail := f ->> 'published_on';
      exit gate;
    end if;

    -- Before classification (R-CARD-05 to R-CARD-07, R-CO-15: the name match assumes HQ "Israel").
    select x.company_id, x.matched_by into first_id, first_how from private.find_company(v_website, null, array[v_name], 'Israel') x;
    if private.find_exclusion('shepha', null, v_website, null, array[v_name]) is not null then
      outcome := 'skipped';
      reason := 'shepha_exclusion';
      exit gate;
    end if;
    if private.find_exclusion('company', first_id, v_website, null, array[v_name]) is not null then
      outcome := 'skipped';
      reason := 'excluded';
      exit gate;
    end if;
    if first_id is not null and private.known_initiative(first_id, f ->> 'source_url', f ->> 'need_type', f ->> 'target_country') then
      outcome := 'duplicate';
      exit gate;
    end if;

    -- After classification: entity name, website, registry number and other names; HQ country as found, else "Israel".
    id_name := coalesce(co ->> 'entity_name', v_name);
    id_website := coalesce(v_website, co ->> 'website');
    id_names := array[id_name, v_name] || array(select jsonb_array_elements_text(co -> 'other_names'));
    if private.find_exclusion('shepha', null, id_website, co ->> 'registry_number', id_names) is not null then
      outcome := 'skipped';
      reason := 'shepha_exclusion';
      exit gate;
    end if;
    found_id := first_id;
    found_how := first_how;
    if found_id is null then
      select x.company_id, x.matched_by into found_id, found_how
      from private.find_company(id_website, co ->> 'registry_number', id_names, coalesce(co ->> 'hq_country', 'Israel')) x;
    end if;
    if private.find_exclusion('company', found_id, id_website, null, id_names) is not null then
      outcome := 'skipped';
      reason := 'excluded';
      exit gate;
    end if;
    -- R-CARD-09 to R-CARD-11
    if co ->> 'israel_connection' = 'none' then
      outcome := 'skipped';
      reason := 'no_israeli_connection';
      exit gate;
    end if;
    if co ->> 'export_proof' = 'none' then
      outcome := 'skipped';
      reason := 'no_export';
      exit gate;
    end if;
    market_entry := f -> 'markets' -> private.market_of(f ->> 'target_country');
    if market_entry ->> 'status' in ('established', 'main_market') then
      outcome := 'skipped';
      reason := 'already_established';
      detail := private.market_of(f ->> 'target_country') || ': ' || (market_entry ->> 'status') || coalesce(' – ' || (market_entry ->> 'note'), '');
      exit gate;
    end if;
    if found_id is not null and private.known_initiative(found_id, f ->> 'source_url', f ->> 'need_type', f ->> 'target_country') then
      outcome := 'duplicate';
      exit gate;
    end if;
    -- R-CARD-12
    if f ->> 'verdict' = 'no_match' then
      outcome := 'skipped';
      reason := 'not_a_match';
      detail := f ->> 'verdict_reason';
      exit gate;
    end if;
    -- R-CARD-13 to R-CARD-15: new companies only.
    size := case when found_id is null then private.size_gate(version, f) end;
    if size in ('below_minimum', 'below_floor') then
      outcome := 'skipped';
      reason := size;
      exit gate;
    end if;

    -- Routing and flags (R-ASG-01 to R-ASG-09).
    route := private.route_lead(session, f);
    flags := (route -> 'flags')
      || case when found_how = 'name' then '["possible_duplicate"]'::jsonb else '[]'::jsonb end
      || case when size = 'below_floor_flag' then '["below_floor"]'::jsonb else '[]'::jsonb end
      || case when market_entry ->> 'status' = 'distributor' and f ->> 'verdict' <> 'defer' then '["lower_priority"]'::jsonb else '[]'::jsonb end
      || case when found_id is not null and exists (select 1 from public.leads l where l.company_id = found_id and l.status = 'rejected')
              then '["rejected_before"]'::jsonb else '[]'::jsonb end;

    company_id := private.save_research_company(found_id, v_name, v_website, f, session.id);
    source_id := private.upsert_source(f ->> 'source_url', f ->> 'source_title', (f ->> 'published_on')::date, f ->> 'source_kind');
    insert into public.leads (company_id, origin, status, owner_id, search_template_id, search_template_version_id, search_session_id,
      relationship_role, target_country, need_type, business_need, evidence_source_id, evidence_date, evidence_quote, verdict,
      verdict_reason, reason_to_act, trigger_kind, trigger_strength, subsector_fit, service_code, proposed_service, originator,
      unknowns, flags)
    values (company_id, 'research', route ->> 'status', (route ->> 'owner_id')::uuid, (route ->> 'template_id')::bigint,
      (route ->> 'version_id')::bigint, session.id, f ->> 'relationship_role', f ->> 'target_country', f ->> 'need_type',
      f ->> 'business_need', source_id, (f ->> 'published_on')::date, f ->> 'quote', f ->> 'verdict', f ->> 'verdict_reason',
      f ->> 'reason_to_act', f ->> 'trigger_kind', f ->> 'trigger_strength', f ->> 'subsector_fit', f ->> 'service_code',
      coalesce(f ->> 'proposed_service', version.proposed_service), 'agent:' || template.code, f -> 'unknowns', flags)   -- R-EVI-08
    returning * into lead;
    perform private.suggest_contacts(lead.id, company_id, f -> 'contacts');
    outcome := 'created';
    exit gate;
  end loop;

  -- R-SES-12: the counts, and the skipped company with its reason (R-CARD-17).
  update public.search_sessions s set
    companies_checked = s.companies_checked + d_checked,
    candidates_found = s.candidates_found + d_found,
    cards_created = s.cards_created + case when outcome = 'created' then 1 else 0 end,
    duplicates = s.duplicates + case when outcome = 'duplicate' then 1 else 0 end,
    filtered = s.filtered + case when outcome = 'skipped' then 1 else 0 end,
    skipped = case when outcome = 'skipped' and reason <> 'not_listed'
                   then s.skipped || jsonb_build_array(private.skipped_entry(skip_name, skip_website, reason, detail, skip_source))
                   else s.skipped end
  where s.id = session.id;

  if outcome = 'updated' then
    return result;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('result', outcome, 'lead_id', lead.id, 'company_id', coalesce(lead.company_id, found_id),
    'status', lead.status, 'flags', lead.flags, 'reason', reason, 'detail', detail));
end $$;

-- ================================================================ 6. exclusions (R-EXC-*, R-SHE-*)

-- Excludes a company by hand (R-EXC-02 to R-EXC-04): a company in the CRM (given, or found by R-CO-14 with HQ "Israel") is
-- linked and gives its name and domain; an entry that already matches is returned as it is (and linked when it was made
-- by name). Returns the entry.
create function public.exclude_company(
  p_name text, p_website text default null, p_category text default null, p_reason text default null, p_company_id bigint default null
) returns public.exclusions
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  v_name text := private.json_text(to_jsonb(p_name), 'name', 200, p_company_id is not null);
  v_website text := private.json_text(to_jsonb(p_website), 'website', 300, true);
  v_category text := private.json_text(to_jsonb(p_category), 'category', 100, true);
  v_reason text := private.json_text(to_jsonb(p_reason), 'reason', 500, true);
  company public.companies;
  existing public.exclusions;
  names text[];
begin
  if v_website is not null and private.normalize_domain(v_website) is null then
    perform private.fail(format('website "%s" is not a web address', v_website));
  end if;
  if p_company_id is not null then
    select * into company from public.companies c where c.id = p_company_id;
    if company.id is null then
      raise exception 'Company % was not found.', p_company_id using errcode = 'P0002';
    end if;
  else
    select * into company from public.companies c
    where c.id = (select x.company_id from private.find_company(v_website, null, array[v_name], 'Israel') x);
  end if;
  names := case when company.id is not null then array[company.name] || company.other_names else array[v_name] end;
  select * into existing from public.exclusions e
  where e.id = private.find_exclusion('company', company.id, coalesce(v_website, company.website), null, names);
  if existing.id is not null then
    if existing.company_id is null and company.id is not null
       and not exists (select 1 from public.exclusions e where e.kind = 'company' and e.company_id = company.id) then
      update public.exclusions e set company_id = company.id where e.id = existing.id returning * into existing;
    end if;
    return existing;
  end if;
  insert into public.exclusions (kind, company_id, name, name_key, domain, category, reason)
  values ('company', company.id, coalesce(company.name, v_name), private.name_key(coalesce(company.name, v_name)),
          private.normalize_domain(coalesce(v_website, company.website)), v_category, v_reason)
  returning * into existing;
  return existing;
end $$;

-- Removes an excluded company (R-EXC-06, R-EXC-07: its leads show again; audited by the trigger). Only kind "company":
-- the SHEPHA list is replaced as a whole and do-not-contact entries belong to outreach.
create function public.remove_exclusion(p_id bigint) returns public.exclusions
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  removed public.exclusions;
begin
  delete from public.exclusions e where e.id = p_id and e.kind = 'company' returning * into removed;
  if removed.id is null then
    if exists (select 1 from public.exclusions e where e.id = p_id) then
      raise exception 'Only an excluded company can be removed here.' using errcode = '23514';
    end if;
    raise exception 'Exclusion % was not found.', p_id using errcode = 'P0002';
  end if;
  return removed;
end $$;

-- R-SHE-01, R-SHE-02: the SHEPHA list is replaced as a whole. p_rows: [{name, website?, registry_number?, note?}], 1 to
-- 5,000 rows; an error names the row. Returns the number of rows.
create function public.replace_shepha_list(p_rows jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  item jsonb;
  n integer := 0;
  rows jsonb := '[]';
  website text;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    perform private.fail('rows must be a list');
  end if;
  if jsonb_array_length(p_rows) = 0 then
    perform private.fail('The file has no rows');
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    perform private.fail('At most 5,000 rows per import');
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      perform private.json_known_keys(item, 'row', array['name', 'website', 'registry_number', 'note']);
      website := private.json_text(item -> 'website', 'website', 300, true);
      rows := rows || jsonb_build_object(
        'name', private.json_text(item -> 'name', 'name', 200),
        'domain', private.normalize_domain(website),
        'registry_number', private.normalize_registry(private.json_text(item -> 'registry_number', 'registry_number', 40, true)),
        'note', private.json_text(item -> 'note', 'note', 300, true));
    exception when invalid_parameter_value then
      perform private.fail(format('Row %s: %s', n, sqlerrm));
    end;
  end loop;
  delete from public.exclusions e where e.kind = 'shepha';
  insert into public.exclusions (kind, name, name_key, domain, registry_number, reason)
  select 'shepha', r ->> 'name', private.name_key(r ->> 'name'), r ->> 'domain', r ->> 'registry_number', r ->> 'note'
  from jsonb_array_elements(rows) with ordinality x(r, ord) order by x.ord;
  return n;
end $$;

-- ================================================================ 7. watch lists (R-WL-*, R-SES-05 to R-SES-08)

-- Adds checked rows to a list (R-WL-02, R-WL-03, R-WL-05 shape only). p_rows: [{name, website?, country?, notes?,
-- card_data?: {"<column header>": "<cell text>"}}], 1 to 5,000; one bad row refuses the whole import and names the row.
-- A row is skipped when its name key is empty or the list or the file already has its name key or domain.
create function private.add_watch_rows(p_list_id bigint, p_rows jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  item jsonb;
  n integer := 0;
  checked jsonb := '[]';
  name text;
  website text;
  card jsonb;
  keys text[];
  domains text[];
  key text;
  domain text;
  added integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    perform private.fail('rows must be a non-empty list');
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    perform private.fail('At most 5,000 companies per import');
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      perform private.json_known_keys(item, 'row', array['name', 'website', 'country', 'notes', 'card_data']);
      name := private.json_text(item -> 'name', 'name', 200);
      website := private.json_text(item -> 'website', 'website', 300, true);
      if website is not null and private.normalize_domain(website) is null then
        perform private.fail(format('website "%s" is not a web address', website));
      end if;
      card := null;
      if jsonb_typeof(item -> 'card_data') = 'object' then
        if exists (select 1 from jsonb_each(item -> 'card_data') c where jsonb_typeof(c.value) <> 'string') then
          perform private.fail('card_data cells must be text');
        end if;
        select jsonb_object_agg(c.key, private.trim_text(c.value #>> '{}')) into card
        from jsonb_each(item -> 'card_data') c where private.trim_text(c.value #>> '{}') <> '';
      elsif item ? 'card_data' and jsonb_typeof(item -> 'card_data') <> 'null' then
        perform private.fail('card_data must be an object');
      end if;
      checked := checked || jsonb_build_object('name', name, 'website', website,
        'country', private.json_text(item -> 'country', 'country', 100, true),
        'notes', private.json_text(item -> 'notes', 'notes', 5000, true), 'card_data', card);
    exception when invalid_parameter_value then
      perform private.fail(format('Row %s: %s', n, sqlerrm));
    end;
  end loop;

  select coalesce(array_agg(e.name_key), '{}'), coalesce(array_agg(e.domain) filter (where e.domain is not null), '{}')
  into keys, domains from public.watch_list_entries e where e.watch_list_id = p_list_id;
  for item in select value from jsonb_array_elements(checked) loop
    key := private.name_key(item ->> 'name');
    domain := private.normalize_domain(item ->> 'website');
    if key = '' or key = any (keys) or (domain is not null and domain = any (domains)) then
      continue;
    end if;
    insert into public.watch_list_entries (watch_list_id, name, name_key, website, domain, country, notes, card_data)
    values (p_list_id, item ->> 'name', key, item ->> 'website', domain, item ->> 'country', item ->> 'notes',
            nullif(item -> 'card_data', 'null'::jsonb));
    keys := keys || key;
    if domain is not null then
      domains := domains || domain;
    end if;
    added := added + 1;
  end loop;
  return jsonb_build_object('added', added, 'skipped', n - added);
end $$;

-- A new list with its rows (R-WL-01 to R-WL-03). Returns {watch_list_id, added, skipped}.
create function public.import_watch_list(p_name text, p_source_url text, p_source_note text, p_rows jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  list_id bigint;
begin
  insert into public.watch_lists (name, source_url, source_note)
  values (private.json_text(to_jsonb(p_name), 'name', 120), private.json_url(to_jsonb(p_source_url), 'source_url', true),
          private.json_text(to_jsonb(p_source_note), 'source_note', 500, true))
  returning id into list_id;
  return jsonb_build_object('watch_list_id', list_id) || private.add_watch_rows(list_id, p_rows);
end $$;

-- More rows for a list (R-WL-02, R-WL-03). Returns {added, skipped}.
create function public.add_watch_list_rows(p_watch_list_id bigint, p_rows jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
begin
  if not exists (select 1 from public.watch_lists w where w.id = p_watch_list_id) then
    raise exception 'Watch list % was not found.', p_watch_list_id using errcode = 'P0002';
  end if;
  return private.add_watch_rows(p_watch_list_id, p_rows);
end $$;

-- The companies of the session's watch list to check next (R-SES-05, R-SES-06): this template's longest-unchecked first
-- (never checked first, then by entry), leaving out those whose domain or name key is excluded. p_limit 1 to 25, default
-- min(max(size × 2, 5), 25). When none may be checked the session fails with a message (R-SES-07) and nothing is returned.
create function public.next_watch_list_entries(p_session_id bigint, p_limit integer default null)
returns table (entry_id bigint, name text, website text, domain text, country text, notes text, last_checked_at text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  session public.search_sessions := private.caller_session(p_session_id);
  n integer := coalesce(p_limit, least(greatest(session.batch_size * 2, 5), 25));
begin
  if session.watch_list_id is null then
    raise exception 'This search session does not use a watch list.' using errcode = '23514';
  end if;
  if n not between 1 and 25 then
    raise exception 'Ask for 1 to 25 companies at a time.' using errcode = '23514';
  end if;
  return query
  select e.id, e.name, e.website, e.domain, e.country, e.notes, e.checks -> session.search_template_id::text ->> 'at'
  from public.watch_list_entries e
  where e.watch_list_id = session.watch_list_id
    and not exists (select 1 from public.exclusions x
                    where x.kind = 'company' and (x.name_key = e.name_key or (e.domain is not null and private.normalize_domain(x.domain) = e.domain)))
  order by e.checks -> session.search_template_id::text ->> 'at' asc nulls first, e.id
  limit n;
  if not found then
    update public.search_sessions s set status = 'failed', finished_at = now(),
      error = 'The watch list has no companies that may be checked (the others are on the exclusion list).'
    where s.id = session.id;
  end if;
end $$;

-- R-SES-08: the companies the session checked, for its template, found or not, so the rotation moves on. Returns how
-- many were newly marked in this session (added to companies_checked).
create function public.mark_watch_list_checked(p_session_id bigint, p_entry_ids bigint[]) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  session public.search_sessions := private.caller_session(p_session_id);
  missing bigint;
  newly integer;
begin
  if session.watch_list_id is null then
    raise exception 'This search session does not use a watch list.' using errcode = '23514';
  end if;
  if p_entry_ids is null or cardinality(p_entry_ids) = 0 then
    raise exception 'Name the companies that were checked.' using errcode = '23514';
  end if;
  select i into missing from unnest(p_entry_ids) i
  where not exists (select 1 from public.watch_list_entries e where e.id = i and e.watch_list_id = session.watch_list_id) limit 1;
  if missing is not null then
    raise exception 'Company % is not in this watch list.', missing using errcode = '23514';
  end if;
  select count(*) into newly from public.watch_list_entries e
  where e.id = any (p_entry_ids) and (e.checks -> session.search_template_id::text ->> 'session_id') is distinct from session.id::text;
  update public.watch_list_entries e
  set checks = e.checks || jsonb_build_object(session.search_template_id::text,
                                              jsonb_build_object('at', private.utc_text(now()), 'session_id', session.id))
  where e.id = any (p_entry_ids);
  update public.search_sessions s set companies_checked = s.companies_checked + newly where s.id = session.id;
  return newly;
end $$;

-- One cell of an entry's card columns, trimmed, or null.
create function private.cell(p_card jsonb, p_header text) returns text
language sql immutable set search_path = ''
as $$ select nullif(private.trim_text(p_card ->> p_header), '') $$;

create function private.cell_int(p_card jsonb, p_header text) returns bigint
language plpgsql set search_path = ''
as $$
declare
  v text := replace(private.cell(p_card, p_header), ',', '');
begin
  if v is null then
    return null;
  end if;
  if v !~ '^[0-9]{1,15}$' then
    perform private.fail(p_header || ' must be a whole number of 0 or more');
  end if;
  return v::bigint;
end $$;

create function private.cell_list(p_card jsonb, p_header text) returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array(select private.trim_text(x) from unnest(string_to_array(p_card ->> p_header, ' | ')) x
                        where private.trim_text(x) <> ''), '{}')
$$;

-- One watch-list entry into review (R-WL-09 to R-WL-13, R-EXC-10). Raises 22023 with the reason when it cannot become a lead.
create function private.send_entry_to_review(p_entry public.watch_list_entries, p_list public.watch_lists,
  p_chosen public.search_templates, p_actor uuid)
returns table (lead_id bigint, created boolean)
language plpgsql set search_path = ''
as $$
#variable_conflict use_variable
declare
  card jsonb := coalesce(p_entry.card_data, '{}');
  progress_headers constant text[] := array['Contacts (data)', 'Messages (data)', 'Meetings (data)', 'Decision reason', 'Decision note',
    'Decided on', 'Come back on', 'Deal stage', 'Deal status', 'Close reason', 'Close note', 'Next step', 'Next step date'];
  found_id bigint;
  existing_lead bigint;
  evidence_url text;
  template public.search_templates;
  version public.search_template_versions;
  company_id bigint;
  source_id bigint;
  flags text[];
  new_lead bigint;
  label text := p_entry.name || ': ';
begin
  -- R-WL-14 to R-WL-21 (contacts, decisions, deals, messages, meetings, next steps from the file) are not built yet.
  if card ?| progress_headers or coalesce(private.cell(card, 'Card status'), 'needs_review') not in ('draft', 'needs_review', 'manual_assignment') then
    perform private.fail(label || 'carries contacts or progress columns; importing those is not built yet');
  end if;
  select x.company_id into found_id from private.find_company(p_entry.website, private.cell(card, 'Registry number'), array[p_entry.name],
    coalesce(p_entry.country, private.cell(card, 'HQ country'), 'Israel')) x;
  -- R-WL-09: a company that already has a lead keeps it.
  if found_id is not null then
    select l.id into existing_lead from public.leads l where l.company_id = found_id order by l.id desc limit 1;
    if existing_lead is not null then
      return query select existing_lead, false;
      return;
    end if;
  end if;
  if private.find_exclusion('company', found_id, p_entry.website, null, array[p_entry.name]) is not null then
    perform private.fail(label || 'is on the exclusion list – remove it there to send it to review');  -- R-EXC-10
  end if;
  -- R-WL-10
  evidence_url := coalesce(private.cell(card, 'Evidence URL'), p_entry.website);
  if evidence_url is null then
    perform private.fail(label || 'needs a website (or an evidence link) to become a lead');
  end if;
  if evidence_url !~* '^[a-z][a-z0-9+.-]*://' then
    evidence_url := 'https://' || evidence_url;
  end if;
  if not private.is_http_url(evidence_url) then
    perform private.fail(label || 'the evidence link must be an http(s) address');
  end if;
  -- R-WL-11: the file's template, else the chosen one, else none.
  select * into template from public.search_templates t where t.code = private.cell(card, 'Agent');
  if template.id is null and p_chosen.id is not null then
    template := p_chosen;
  end if;
  if template.id is not null then
    if template.current_version_id is null then
      perform private.fail(label || 'search template ' || template.code || ' has no criteria yet');
    end if;
    select * into version from public.search_template_versions v where v.id = template.current_version_id;
  end if;
  flags := private.cell_list(card, 'Flags');
  if exists (select 1 from unnest(flags) x where x not in ('outside_preferred_size', 'weak_evidence', 'possible_duplicate', 'below_floor',
                                                            'lower_priority', 'rejected_before')) then
    perform private.fail(label || 'Flags has an unknown flag');
  end if;

  -- R-WL-13: a company new from a list shows in the company lists at once (origin manual).
  if found_id is null then
    insert into public.companies (name, website, country, industry, origin, israel_connection, incorporation_country, parent_company,
      business_unit, model_primary, model_secondary, sector, subsector, customer_types, customer_markets, employees_min, employees_max,
      employees_as_of, revenue_usd_min, revenue_usd_max, revenue_fiscal_year, revenue_basis, revenue_original, ownership, export_proof,
      registry_number, description, notes, general_email, general_phone, linkedin_page_url, contact_page_url, routes_source_url, other_names)
    values (p_entry.name, p_entry.website, left(coalesce(p_entry.country, private.cell(card, 'HQ country'), 'unknown'), 80),
      coalesce(private.cell(card, 'Industry'), 'unknown'), 'manual', private.cell(card, 'Israel connection'),
      private.cell(card, 'Incorporation country'), private.cell(card, 'Parent company'), private.cell(card, 'Business unit'),
      private.cell(card, 'Business model'), private.cell(card, 'Secondary model'), private.cell(card, 'Sector'), private.cell(card, 'Subsector'),
      to_jsonb(private.cell_list(card, 'Customer types')), to_jsonb(private.cell_list(card, 'Customer markets')),
      private.cell_int(card, 'Employees min'), private.cell_int(card, 'Employees max'), private.cell(card, 'Employees as of'),
      private.cell_int(card, 'Revenue USD min'), private.cell_int(card, 'Revenue USD max'), private.cell_int(card, 'Revenue fiscal year'),
      private.cell(card, 'Revenue basis'), private.cell(card, 'Revenue as reported'), private.cell(card, 'Ownership'),
      private.cell(card, 'Proven export'), private.cell(card, 'Registry number'), private.cell(card, 'Description'),
      private.cell(card, 'Company notes'), private.cell(card, 'General email'), private.cell(card, 'General phone'),
      private.cell(card, 'LinkedIn company page'), private.cell(card, 'Contact page'), private.cell(card, 'Routes source'),
      private.cell_list(card, 'Other names'))
    returning id into company_id;
  else
    company_id := found_id;
    update public.companies c set
      israel_connection = coalesce(c.israel_connection, private.cell(card, 'Israel connection')),
      incorporation_country = coalesce(c.incorporation_country, private.cell(card, 'Incorporation country')),
      parent_company = coalesce(c.parent_company, private.cell(card, 'Parent company')),
      business_unit = coalesce(c.business_unit, private.cell(card, 'Business unit')),
      model_primary = coalesce(c.model_primary, private.cell(card, 'Business model')),
      model_secondary = coalesce(c.model_secondary, private.cell(card, 'Secondary model')),
      sector = coalesce(c.sector, private.cell(card, 'Sector')),
      subsector = coalesce(c.subsector, private.cell(card, 'Subsector')),
      customer_types = case when c.customer_types = '[]'::jsonb then to_jsonb(private.cell_list(card, 'Customer types')) else c.customer_types end,
      customer_markets = case when c.customer_markets = '[]'::jsonb then to_jsonb(private.cell_list(card, 'Customer markets')) else c.customer_markets end,
      employees_min = coalesce(c.employees_min, private.cell_int(card, 'Employees min')),
      employees_max = coalesce(c.employees_max, private.cell_int(card, 'Employees max')),
      employees_as_of = coalesce(c.employees_as_of, private.cell(card, 'Employees as of')),
      revenue_usd_min = coalesce(c.revenue_usd_min, private.cell_int(card, 'Revenue USD min')),
      revenue_usd_max = coalesce(c.revenue_usd_max, private.cell_int(card, 'Revenue USD max')),
      revenue_fiscal_year = coalesce(c.revenue_fiscal_year, private.cell_int(card, 'Revenue fiscal year')),
      revenue_basis = coalesce(c.revenue_basis, private.cell(card, 'Revenue basis')),
      revenue_original = coalesce(c.revenue_original, private.cell(card, 'Revenue as reported')),
      ownership = coalesce(c.ownership, private.cell(card, 'Ownership')),
      export_proof = coalesce(c.export_proof, private.cell(card, 'Proven export')),
      registry_number = coalesce(c.registry_number, private.cell(card, 'Registry number')),
      description = coalesce(c.description, private.cell(card, 'Description')),
      notes = coalesce(c.notes, private.cell(card, 'Company notes')),
      general_email = coalesce(c.general_email, private.cell(card, 'General email')),
      general_phone = coalesce(c.general_phone, private.cell(card, 'General phone')),
      linkedin_page_url = coalesce(c.linkedin_page_url, private.cell(card, 'LinkedIn company page')),
      contact_page_url = coalesce(c.contact_page_url, private.cell(card, 'Contact page')),
      routes_source_url = coalesce(c.routes_source_url, private.cell(card, 'Routes source')),
      other_names = c.other_names || private.cell_list(card, 'Other names')
    where c.id = found_id;
  end if;

  -- R-WL-12: the defaults of a lead from a list.
  source_id := private.upsert_source(evidence_url, private.cell(card, 'Evidence title'),
    private.json_date(to_jsonb(private.cell(card, 'Evidence date')), 'Evidence date', true),
    case when private.cell(card, 'Evidence URL') is not null then 'web' else 'list' end);
  insert into public.leads (company_id, origin, status, owner_id, search_template_id, search_template_version_id, relationship_role,
    target_country, need_type, business_need, evidence_source_id, evidence_date, evidence_quote, verdict, verdict_reason, reason_to_act,
    trigger_kind, trigger_strength, subsector_fit, service_code, proposed_service, originator, flags, unknowns)
  values (company_id, 'research', 'needs_review', p_actor, template.id, version.id,
    coalesce(private.cell(card, 'Relationship role'), 'client'),
    coalesce(private.cell(card, 'Target country'), version.target_countries ->> 0, 'unknown'),
    coalesce(private.cell(card, 'Need type'), version.need_types ->> 0, 'other'),
    coalesce(private.cell(card, 'Business need'), format('Imported from the watch list "%s" – not researched yet.', p_list.name)),
    source_id,
    coalesce(private.json_date(to_jsonb(private.cell(card, 'Evidence date')), 'Evidence date', true), (now() at time zone 'utc')::date),
    coalesce(private.cell(card, 'Evidence quote'), format('Listed in "%s".', p_list.name)),
    private.cell(card, 'Agent verdict'), private.cell(card, 'Verdict reason'), private.cell(card, 'Reason to act now'),
    private.cell(card, 'Trigger'), private.cell(card, 'Trigger strength'), private.cell(card, 'Subsector fit'),
    private.cell(card, 'Service code'), coalesce(private.cell(card, 'Proposed service'), version.proposed_service),
    coalesce(private.cell(card, 'Lead originator'), 'staff:' || coalesce((select p.display_name from public.profiles p where p.id = p_actor), 'unknown')),
    to_jsonb(flags), to_jsonb(private.cell_list(card, 'Missing facts')))
  returning id into new_lead;
  return query select new_lead, true;
end $$;

-- Sends chosen companies of a list to review as leads of the sender (R-WL-08 to R-WL-13, R-EXC-10). 1 to 200 entries of
-- that list. A company that cannot become a lead is skipped with its reason and leaves nothing behind.
-- Returns {created: [{entry_id, lead_id}], existing: [{entry_id, lead_id}], skipped: [{entry_id, name, reason}]}.
create function public.send_watch_list_entries_to_review(p_watch_list_id bigint, p_entry_ids bigint[], p_template_id bigint default null)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  list public.watch_lists;
  chosen public.search_templates;
  entry public.watch_list_entries;
  missing bigint;
  sent record;
  result jsonb := jsonb_build_object('created', '[]'::jsonb, 'existing', '[]'::jsonb, 'skipped', '[]'::jsonb);
begin
  select * into list from public.watch_lists w where w.id = p_watch_list_id;
  if list.id is null then
    raise exception 'Watch list % was not found.', p_watch_list_id using errcode = 'P0002';
  end if;
  if p_entry_ids is null or cardinality(p_entry_ids) = 0 then
    raise exception 'Choose at least one company.' using errcode = '23514';
  end if;
  if cardinality(p_entry_ids) > 200 then
    raise exception 'At most 200 companies at a time.' using errcode = '23514';
  end if;
  if p_template_id is not null then
    select * into chosen from public.search_templates t where t.id = p_template_id;
    if chosen.id is null then
      raise exception 'Search template % was not found.', p_template_id using errcode = 'P0002';
    end if;
  end if;
  select i into missing from unnest(p_entry_ids) i
  where not exists (select 1 from public.watch_list_entries e where e.id = i and e.watch_list_id = list.id) limit 1;
  if missing is not null then
    raise exception 'Company % is not in this list.', missing using errcode = '23514';
  end if;
  for entry in select e.* from public.watch_list_entries e where e.id = any (p_entry_ids) order by array_position(p_entry_ids, e.id) loop
    begin
      select * into sent from private.send_entry_to_review(entry, list, chosen, actor);
      update public.watch_list_entries e set lead_id = sent.lead_id where e.id = entry.id;
      result := jsonb_set(result, array[case when sent.created then 'created' else 'existing' end],
        (result -> case when sent.created then 'created' else 'existing' end) || jsonb_build_object('entry_id', entry.id, 'lead_id', sent.lead_id));
    exception when data_exception or integrity_constraint_violation then
      result := jsonb_set(result, '{skipped}', (result -> 'skipped') || jsonb_build_object('entry_id', entry.id, 'name', entry.name, 'reason', sqlerrm));
    end;
  end loop;
  return result;
end $$;

-- ================================================================ 8. a lead's step by hand, review time, replies

-- R-FLOW-20 to R-FLOW-26 on the one-lead model. p_step: review, approved, meeting, quote, won, rejected, deferred ("lost"
-- goes through close_lead; the message steps follow from the drafts). A note is optional (at most 1,000).
--  review   -> needs_review (manual_assignment when there is no owner); decision fields and come-back date cleared
--  rejected -> rejected, reason "other", the note or "Set by hand"; the company joins the exclusion list (R-EXC-09)
--  deferred -> deferred, come back in 90 days (no task, as before)
--  approved / meeting / quote / won -> accepted (open, or won) at stage approach / meeting / quote / quote; needs an owner
-- Every step writes a timeline note "Step set by hand: …" (the stage trigger adds its "stage:" note) and is audited.
create function public.set_lead_step(p_lead_id bigint, p_step text, p_note text default null) returns public.leads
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

-- R-VIEW-02: review time starts when the owner first opens a lead that waits for review; it is stored once.
create function public.open_lead_for_review(p_lead_id bigint) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  lead public.leads;
begin
  update public.leads l set opened_at = now()
  where l.id = p_lead_id and l.opened_at is null and l.owner_id = actor and l.status in ('needs_review', 'manual_assignment')
  returning * into lead;
  if lead.id is null then
    select * into lead from public.leads l where l.id = p_lead_id;
    if lead.id is null then
      raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
    end if;
  end if;
  return lead;
end $$;

-- R-FUP-06, R-FLOW-07: a person records that the company answered (the "replied" step) or clears it (p_replied_at null).
create function public.record_lead_reply(p_lead_id bigint, p_replied_at timestamptz default now()) returns public.leads
language plpgsql set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  lead public.leads;
begin
  select * into lead from public.leads l where l.id = p_lead_id for update;
  if lead.id is null then
    raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
  end if;
  if p_replied_at is not null and lead.status not in ('open', 'won', 'lost') then
    raise exception 'A reply is recorded only on an accepted lead.' using errcode = '23514';
  end if;
  if p_replied_at > now() then
    raise exception 'The reply time cannot be in the future.' using errcode = '23514';
  end if;
  update public.leads l set replied_at = p_replied_at where l.id = lead.id returning * into lead;
  return lead;
end $$;

-- ================================================================ 9. research metrics (R-VIEW-03, R-VIEW-04)

-- One row per search template, plus a row without template when it has reviewed or pending leads or skip reasons.
-- Range: p_from to p_to (UTC days, both included); default the last 30 days. Sessions and skip reasons by when they
-- happened; decisions by decided_at; pending is now (leads of an excluded company are left out, R-EXC-05).
-- Accepted = decided leads now open, won or lost. Duplicates = session duplicates + leads rejected as duplicate.
-- Contacts decided = suggested contacts confirmed or dismissed in the range (from the audit log).
create function public.research_metrics(p_from date default null, p_to date default null)
returns table (
  search_template_id bigint, code text, name text, owner_id uuid,
  sessions integer, companies_checked integer, candidates_found integer, leads_created integer, duplicates integer, filtered integer,
  skip_reasons jsonb,
  reviewed integer, accepted integer, rejected integer, verify integer, deferred integer, acceptance_rate numeric,
  wrong_market integer, reject_reasons jsonb, avg_review_seconds numeric, median_review_seconds numeric, review_by_version jsonb,
  pending integer, contacts_decided integer, contacts_wrong integer)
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
  t0 := v_from::timestamp at time zone 'UTC';
  t1 := (v_to + 1)::timestamp at time zone 'UTC';
  return query
  with tpl as (
    select t.id, t.code, t.name, t.owner_id from public.search_templates t
    union all select null::bigint, null::text, null::text, null::uuid),
  ses as (
    select s.search_template_id as tid, count(*)::integer as n, sum(s.companies_checked)::integer as checked,
           sum(s.candidates_found)::integer as found, sum(s.cards_created)::integer as created, sum(s.duplicates)::integer as dup,
           sum(s.filtered)::integer as filtered
    from public.search_sessions s where s.created_at >= t0 and s.created_at < t1 group by s.search_template_id),
  skips as (
    select r.tid, jsonb_object_agg(r.reason, r.n) as reasons from (
      select s.search_template_id as tid, e ->> 'reason' as reason, count(*)::integer as n
      from public.search_sessions s, jsonb_array_elements(s.skipped) e
      where coalesce((e ->> 'at')::timestamptz, s.created_at) >= t0 and coalesce((e ->> 'at')::timestamptz, s.created_at) < t1
      group by 1, 2) r group by r.tid),
  decided as (
    select l.search_template_id as tid, count(*)::integer as reviewed,
           count(*) filter (where l.status in ('open', 'won', 'lost'))::integer as accepted,
           count(*) filter (where l.status = 'rejected')::integer as rejected,
           count(*) filter (where l.status = 'verify')::integer as verify,
           count(*) filter (where l.status = 'deferred')::integer as deferred,
           count(*) filter (where l.decision_reason = 'wrong_market')::integer as wrong_market,
           count(*) filter (where l.decision_reason = 'duplicate')::integer as dup,
           avg(l.review_seconds) as avg_seconds,
           percentile_cont(0.5) within group (order by l.review_seconds) as median_seconds
    from public.leads l where l.decided_at >= t0 and l.decided_at < t1 group by l.search_template_id),
  reasons as (
    select r.tid, jsonb_object_agg(r.reason, r.n) as reasons from (
      select l.search_template_id as tid, l.decision_reason as reason, count(*)::integer as n
      from public.leads l where l.status = 'rejected' and l.decision_reason is not null and l.decided_at >= t0 and l.decided_at < t1
      group by 1, 2) r group by r.tid),
  versions as (
    select r.tid, jsonb_agg(jsonb_build_object('version', r.version, 'reviewed', r.n, 'avg_review_seconds', r.avg_seconds) order by r.version) as list
    from (select l.search_template_id as tid, v.version, count(*)::integer as n, avg(l.review_seconds) as avg_seconds
          from public.leads l join public.search_template_versions v on v.id = l.search_template_version_id
          where l.decided_at >= t0 and l.decided_at < t1 group by 1, 2) r group by r.tid),
  waiting as (
    select l.search_template_id as tid, count(*)::integer as n from public.leads l
    where l.status = 'needs_review'
      and not exists (select 1 from public.exclusions x where x.kind = 'company' and x.company_id = l.company_id)
    group by l.search_template_id),
  contacts as (
    select l.search_template_id as tid, count(distinct c.id)::integer as decided,
           count(distinct c.id) filter (where c.status = 'dismissed' and c.dismiss_reason = 'wrong_or_outdated')::integer as wrong
    from public.audit_log a
    join public.contacts c on c.id::text = a.entity_id
    join public.leads l on l.id = c.lead_id
    where a.entity = 'contacts' and a.action = 'update' and a.detail ~ 'status: (suggested|proposed) -> (confirmed|dismissed)'
      and a.created_at >= t0 and a.created_at < t1
    group by l.search_template_id)
  select tpl.id, tpl.code, tpl.name, tpl.owner_id,
    coalesce(ses.n, 0), coalesce(ses.checked, 0), coalesce(ses.found, 0), coalesce(ses.created, 0),
    coalesce(ses.dup, 0) + coalesce(decided.dup, 0), coalesce(ses.filtered, 0), coalesce(skips.reasons, '{}'::jsonb),
    coalesce(decided.reviewed, 0), coalesce(decided.accepted, 0), coalesce(decided.rejected, 0), coalesce(decided.verify, 0),
    coalesce(decided.deferred, 0),
    case when coalesce(decided.reviewed, 0) > 0 then round(decided.accepted::numeric / decided.reviewed, 4) end,
    coalesce(decided.wrong_market, 0), coalesce(reasons.reasons, '{}'::jsonb), round(decided.avg_seconds, 1),
    decided.median_seconds::numeric, coalesce(versions.list, '[]'::jsonb), coalesce(waiting.n, 0),
    coalesce(contacts.decided, 0), coalesce(contacts.wrong, 0)
  from tpl
  left join ses on ses.tid is not distinct from tpl.id
  left join skips on skips.tid is not distinct from tpl.id
  left join decided on decided.tid is not distinct from tpl.id
  left join reasons on reasons.tid is not distinct from tpl.id
  left join versions on versions.tid is not distinct from tpl.id
  left join waiting on waiting.tid is not distinct from tpl.id
  left join contacts on contacts.tid is not distinct from tpl.id
  where tpl.id is not null or coalesce(decided.reviewed, 0) > 0 or coalesce(waiting.n, 0) > 0 or skips.reasons is not null
  order by tpl.code nulls last;
end $$;

-- ================================================================ 10. indexes for the gate's lookups

create index companies_domain on public.companies (private.normalize_domain(website));
create index companies_registry on public.companies (private.normalize_registry(registry_number)) where registry_number is not null;
create index leads_session on public.leads (search_session_id);
create index watch_list_entries_domain on public.watch_list_entries (watch_list_id, domain);

-- ================================================================ 11. who may call what

revoke all on all functions in schema private from public, anon;
-- Helpers the person-only gates (which run with the caller's rights) call.
grant execute on function
  private.trim_text(text), private.normalize_domain(text), private.normalize_url(text), private.normalize_registry(text),
  private.is_http_url(text), private.summary_text(text, integer), private.market_of(text), private.is_strong_trigger(text, date, timestamptz),
  private.is_stale(date, integer), private.utc_text(timestamptz), private.business_email(text), private.fail(text),
  private.json_text(jsonb, text, integer, boolean), private.json_url(jsonb, text, boolean), private.json_enum(jsonb, text, text[], boolean),
  private.json_int(jsonb, text), private.json_list(jsonb, text), private.json_text_list(jsonb, text, integer, integer, text[]),
  private.json_date(jsonb, text, boolean), private.json_known_keys(jsonb, text, text[]),
  private.find_company(text, text, text[], text), private.find_exclusion(text, bigint, text, text, text[]),
  private.upsert_source(text, text, date, text), private.parse_criteria(jsonb), private.add_template_version(bigint, jsonb, text),
  private.add_watch_rows(bigint, jsonb), private.cell(jsonb, text), private.cell_int(jsonb, text), private.cell_list(jsonb, text),
  private.send_entry_to_review(public.watch_list_entries, public.watch_lists, public.search_templates, uuid)
  to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_search_template(bigint, jsonb, jsonb, text)', 'public.set_search_template_status(bigint, text)',
    'public.start_search_session(bigint, integer, bigint, bigint)', 'public.finish_search_session(bigint, text, text, text)',
    'public.record_skipped_company(bigint, text, text, text, text, text)', 'public.submit_lead(bigint, jsonb)',
    'public.exclude_company(text, text, text, text, bigint)', 'public.remove_exclusion(bigint)', 'public.replace_shepha_list(jsonb)',
    'public.import_watch_list(text, text, text, jsonb)', 'public.add_watch_list_rows(bigint, jsonb)',
    'public.next_watch_list_entries(bigint, integer)', 'public.mark_watch_list_checked(bigint, bigint[])',
    'public.send_watch_list_entries_to_review(bigint, bigint[], bigint)', 'public.set_lead_step(bigint, text, text)',
    'public.open_lead_for_review(bigint)', 'public.record_lead_reply(bigint, timestamptz)', 'public.research_metrics(date, date)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

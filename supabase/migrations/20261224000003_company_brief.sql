-- The short brief of a company for the weekly review (R-CO-27 in docs/rule-inventory.md): what it does, why now, the
-- open question, and whether it already works abroad, what it is worth and whether its decisions are taken in Israel.
-- One jsonb object and not twelve columns: the parts are read and shown together, and none is filtered or reported on.
-- The keys and their reading are in apps/web/src/shared/lib/companyBrief.ts.

set local lock_timeout = '5s';

alter table public.companies add column brief jsonb not null default '{}'::jsonb
  constraint companies_brief_check check (jsonb_typeof(brief) = 'object' and pg_column_size(brief) <= 20000);
comment on column public.companies.brief is 'Short brief for the weekly review: about, why, question, abroad, worth, home, each with a note and a source.';

-- An agent has no direct write on companies, so it writes the brief here. A part that is given replaces the stored one,
-- the others stay. The brief is marked as the agent's until a person changes it in the app.
create function public.save_company_brief(p_company_id bigint, p_brief jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  answers constant text[] := array['yes', 'no', 'check'];
  given jsonb;
  saved jsonb;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  perform private.json_known_keys(p_brief, 'brief', array['about', 'why', 'question', 'abroad', 'abroad_note', 'abroad_url',
    'worth', 'worth_note', 'worth_url', 'home', 'home_note', 'home_url']);
  given := jsonb_strip_nulls(jsonb_build_object(
    'about', private.json_text(p_brief -> 'about', 'about', 600, true),
    'why', private.json_text(p_brief -> 'why', 'why', 600, true),
    'question', private.json_text(p_brief -> 'question', 'question', 600, true),
    'abroad', private.json_enum(p_brief -> 'abroad', 'abroad', answers, true),
    'abroad_note', private.json_text(p_brief -> 'abroad_note', 'abroad_note', 600, true),
    'abroad_url', private.json_url(p_brief -> 'abroad_url', 'abroad_url', true),
    'worth', private.json_text(p_brief -> 'worth', 'worth', 600, true),
    'worth_note', private.json_text(p_brief -> 'worth_note', 'worth_note', 600, true),
    'worth_url', private.json_url(p_brief -> 'worth_url', 'worth_url', true),
    'home', private.json_enum(p_brief -> 'home', 'home', answers, true),
    'home_note', private.json_text(p_brief -> 'home_note', 'home_note', 600, true),
    'home_url', private.json_url(p_brief -> 'home_url', 'home_url', true)));
  if given = '{}'::jsonb then
    perform private.fail('Give at least one part of the brief');
  end if;
  -- An answer without its page cannot be checked by the people who decide on it.
  if (given ? 'abroad' and not given ? 'abroad_url') or (given ? 'worth' and not given ? 'worth_url')
    or (given ? 'home' and not given ? 'home_url') then
    perform private.fail('abroad, worth and home each need the address of their source');
  end if;
  update public.companies c set brief = c.brief || given || '{"via_agent": true}'::jsonb
  where c.id = p_company_id returning c.brief into saved;
  if saved is null then
    raise exception 'Company % was not found.', p_company_id using errcode = 'P0002';
  end if;
  return saved;
end $$;
revoke all on function public.save_company_brief(bigint, jsonb) from public, anon;
grant execute on function public.save_company_brief(bigint, jsonb) to authenticated;

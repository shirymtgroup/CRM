-- Outreach gates (step 3 of the rewrite): drafts and their approval, do-not-contact, opt-out, follow-ups, outreach
-- settings, message templates and the outreach screens' reads.
-- Nothing is ever sent by the system: a person approves a draft, sends it from their own account and marks it sent.
-- There is no server: the browser and the person's agent call these functions, so every outreach rule of the old server
-- (server/src/outreachRules.js, outreach.js, conversations.js, approvalQueue.js, routes/outreach.js, routes/approvals.js,
-- routes/conversations.js, routes/settings.js) is a gate here. Rule ids refer to docs/rule-inventory.md.
--
-- Who may call what:
--  * a person or that person's agent: create_draft (an agent only for its own person's leads; always pending),
--    update_draft (an agent only on drafts of its own person), add_do_not_contact, and the reads.
--  * a person only (private.require_person): approve_draft, reject_draft, mark_draft_sent, approve_and_mark_draft_sent,
--    log_sent_message, remove_do_not_contact, opt_out_contact, save_outreach_settings, save_message_template.
-- The writing functions are SECURITY DEFINER: nobody may insert or change a draft, or an address-kind exclusion, directly
-- any more (section 7). The audit and via_agent triggers read the caller's token, so rows written here still record the
-- real person and whether an agent wrote them.
--
-- Errors: 42501 not allowed, P0002 not found, 23514 a rule refused (DETAIL holds the blocker codes, comma separated),
-- 23505 already there, 22023 a bad value in a payload. Messages are plain English for the screens.

-- ================================================================ 1. settings: limits, defaults, reading (R-SET-*, R-ORS-*, R-FUP-11)

-- The allowed value of each known setting (R-SET-01, R-FUP-11, R-ORS-01, R-ORS-02). Unknown keys are not checked.
create function private.valid_setting(p_key text, p_value text) returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  list jsonb;
begin
  if p_value is null then
    return false;
  end if;
  case p_key
    when 'company_name' then
      return char_length(private.trim_text(p_value)) between 1 and 120;
    when 'stale_days' then
      return p_value ~ '^[0-9]{1,3}$' and p_value::integer between 1 and 365;
    when 'max_followups' then
      return p_value ~ '^[1-3]$';                 -- 3 is the hard limit that settings cannot raise
    when 'followup_after_days' then
      return p_value ~ '^[0-9]{1,2}$' and p_value::integer between 1 and 60;
    when 'target_new_leads_monthly', 'target_meetings_monthly', 'target_revenue_yearly_usd' then
      return p_value ~ '^[0-9]{1,15}$';
    when 'outreach_optout_he', 'outreach_optout_en' then
      return p_value = private.trim_text(p_value) and char_length(p_value) between 1 and 300;
    when 'outreach_cleared_countries' then
      begin
        list := p_value::jsonb;
      exception when others then
        return false;
      end;
      return jsonb_typeof(list) = 'array' and jsonb_array_length(list) <= 100
        and not exists (select 1 from jsonb_array_elements(list) e
                        where jsonb_typeof(e) <> 'string' or private.trim_text(e #>> '{}') = '' or char_length(e #>> '{}') > 80)
        and (select count(distinct e #>> '{}') from jsonb_array_elements(list) e) = jsonb_array_length(list);
    else
      return true;
  end case;
end $$;

alter table public.settings add constraint settings_values check (private.valid_setting(key, value)) not valid;

-- R-SET-02: the defaults, for a database that has none yet (not history: no audit rows by nobody).
alter table public.settings disable trigger audit;
insert into public.settings (key, value) values
  ('company_name', 'YMT Group'),
  ('stale_days', '14'),
  ('max_followups', '3'),
  ('followup_after_days', '7'),
  ('outreach_cleared_countries', '["Israel"]'),
  ('outreach_optout_he', 'אם אינכם מעוניינים לקבל מאיתנו פניות נוספות, השיבו "הסר" ולא נפנה אליכם שוב.'),
  ('outreach_optout_en', 'If you would prefer not to hear from us, reply "remove" and we will not contact you again.')
on conflict (key) do nothing;
alter table public.settings enable trigger audit;

-- A setting's value; the default when the row is missing (R-SET-02).
create function private.setting(p_key text) returns text
language sql stable set search_path = ''
as $$
  select coalesce((select s.value from public.settings s where s.key = p_key), case p_key
    when 'company_name' then 'YMT Group'
    when 'stale_days' then '14'
    when 'max_followups' then '3'
    when 'followup_after_days' then '7'
    when 'outreach_cleared_countries' then '["Israel"]'
    when 'outreach_optout_he' then 'אם אינכם מעוניינים לקבל מאיתנו פניות נוספות, השיבו "הסר" ולא נפנה אליכם שוב.'
    when 'outreach_optout_en' then 'If you would prefer not to hear from us, reply "remove" and we will not contact you again.' end)
$$;

-- R-SET-03: a setting that should be a number and is not stops the action.
create function private.int_setting(p_key text) returns integer
language plpgsql stable set search_path = ''
as $$
declare
  v text := private.setting(p_key);
begin
  if v is null or v !~ '^[0-9]{1,9}$' then
    raise exception 'The setting % is not a number (%).', p_key, coalesce(v, 'missing') using errcode = '23514';
  end if;
  return v::integer;
end $$;

-- R-FUP-04, R-FUP-11, R-FUP-12: min(settings, 3).
create function private.max_followups() returns integer
language sql stable set search_path = ''
as $$ select least(private.int_setting('max_followups'), 3) $$;

create function private.opt_out_sentence(p_language text) returns text
language sql stable set search_path = ''
as $$ select private.setting('outreach_optout_' || p_language) $$;

create function private.cleared_countries() returns text[]
language sql stable set search_path = ''
as $$ select coalesce(array(select jsonb_array_elements_text(private.setting('outreach_cleared_countries')::jsonb)), '{}') $$;

-- The outreach settings as the screens use them, defaults applied.
create function public.outreach_settings() returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'company_name', private.setting('company_name'),
    'stale_days', private.int_setting('stale_days'),
    'max_followups', private.max_followups(),
    'followup_after_days', private.int_setting('followup_after_days'),
    'cleared_countries', to_jsonb(private.cleared_countries()),
    'opt_out_he', private.opt_out_sentence('he'),
    'opt_out_en', private.opt_out_sentence('en'));
end $$;

-- ================================================================ 2. do-not-contact: normalising and matching (R-DNC-01, R-DNC-02, R-LEG-02)

-- phoneDigits(): digits only, without a leading 00.
create function private.phone_digits(p text) returns text
language sql immutable set search_path = ''
as $$ select case when d like '00%' then substr(d, 3) else d end from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x $$;

-- normalizeSuppression('linkedin'): lower case, no query or fragment, normalizeUrl(), "www." or a two-letter country
-- prefix removed ("https://IL.LinkedIn.com/in/Dana/?trk=x" -> "https://linkedin.com/in/dana"). Null when not an address.
create function private.normalize_linkedin(p text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := lower(private.trim_text(coalesce(p, '')));
  u text;
begin
  if v !~ '^[a-z][a-z0-9+.-]*://[^/?#]' then
    return null;
  end if;
  u := private.normalize_url(regexp_replace(v, '[?#].*$', ''));
  if u is null then
    return null;
  end if;
  return regexp_replace(u, '//(www\.|[a-z]{2}\.)linkedin\.com', '//linkedin.com');
end $$;

-- normalizeSuppression() (R-DNC-02): the stored form of an address; an invalid value is refused (22023).
create function private.normalize_do_not_contact(p_kind text, p_value text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := lower(private.trim_text(coalesce(p_value, '')));
  host text;
begin
  if p_kind = 'email' then
    if v !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      perform private.fail('Enter a valid email address');
    end if;
    return v;
  elsif p_kind = 'domain' then
    host := regexp_replace(regexp_replace(regexp_replace(v, '^[a-z]+://', ''), '[/?#].*$', ''), '^www\.', '');
    if host !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' then
      perform private.fail('Enter a domain such as example.co.il');
    end if;
    return host;
  elsif p_kind = 'phone' then
    if char_length(private.phone_digits(v)) < 7 then
      perform private.fail('Enter a phone number');
    end if;
    return private.phone_digits(v);
  elsif p_kind = 'linkedin' then
    host := private.normalize_linkedin(v);
    if host is null then
      perform private.fail('Enter the LinkedIn profile URL');
    end if;
    return host;
  end if;
  perform private.fail('kind must be one of: email, phone, linkedin, domain');
  return null;
end $$;

-- isSuppressed(suppressionKeys()): the e-mail, its domain, the phone digits (7 or more) or the LinkedIn profile is listed.
create function private.is_do_not_contact(p_email text, p_phone text, p_linkedin text) returns boolean
language sql stable set search_path = ''
as $$
  with k as (
    select nullif(lower(private.trim_text(coalesce(p_email, ''))), '') as email,
           nullif(split_part(lower(private.trim_text(coalesce(p_email, ''))), '@', 2), '') as domain,
           case when char_length(private.phone_digits(p_phone)) >= 7 then private.phone_digits(p_phone) end as phone,
           private.normalize_linkedin(p_linkedin) as linkedin)
  select exists (
    select 1 from public.exclusions e, k
    where (e.kind = 'email' and e.value = k.email) or (e.kind = 'domain' and e.value = k.domain)
       or (e.kind = 'phone' and e.value = k.phone) or (e.kind = 'linkedin' and e.value = k.linkedin))
$$;

-- ================================================================ 3. the gates (R-LEG-01 to R-LEG-13, R-OUT-*, R-FUP-*)

-- What a blocker code says (the old PROBLEM_TEXT plus the creation and follow-up rules).
create function private.problem_text(p_code text) returns text
language sql immutable set search_path = ''
as $$
  select case p_code
    when 'no_contact' then 'A first approach or a follow-up needs a contact.'
    when 'contact_not_confirmed' then 'A message can be addressed only to a confirmed contact.'
    when 'lead_not_open' then 'Messages are written only for an open (accepted) lead.'
    when 'other_company' then 'This person does not work at the lead''s company.'
    when 'approach_sent' then 'A first approach to this person was already sent. Write a follow-up instead.'
    when 'approach_waiting' then 'A first approach to this person is already waiting in the approval queue.'
    when 'no_first_approach' then 'No first approach was sent to this person yet.'
    when 'replied' then 'The company replied: answer the reply instead of following up.'
    when 'in_queue' then 'A message to this person is already waiting in the approval queue.'
    when 'limit' then 'The follow-up limit for this person is reached.'
    when 'not_due' then 'A follow-up is not due yet.'
    when 'opted_out' then 'This person asked not to be contacted.'
    when 'suppressed' then 'This recipient is on the do-not-contact list.'
    when 'no_country' then 'Set the person''s country first (the company has no HQ country).'
    when 'country_not_cleared' then 'Outreach to this country is not cleared. It can be cleared under Settings → Outreach rules.'
    when 'role_unchecked' then 'Check the person''s current role on LinkedIn or the company website first (a message needs a check from the last 30 days).'
    when 'no_email' then 'This person has no email address.'
    when 'no_linkedin' then 'This person has no LinkedIn profile link.'
    when 'no_phone' then 'This person has no phone number.'
    when 'phone_format' then 'WhatsApp needs the phone number in international format, starting with + and the country code.'
    when 'no_whatsapp_consent' then 'This person has not agreed to WhatsApp messages.'
    when 'missing_opt_out' then 'The opt-out sentence of the message''s language, as the outreach rules say it now, must stay in the message.'
    when 'missing_mark' then 'For recipients in Israel the message must start with "פרסומת".'
    else p_code end
$$;

-- Raises the first blocker (23514); DETAIL lists every blocker code.
create function private.refuse(p_blockers text[], p_message text default null) returns void
language plpgsql set search_path = ''
as $$
begin
  if coalesce(cardinality(p_blockers), 0) = 0 then
    return;
  end if;
  raise exception '%', coalesce(p_message, private.problem_text(p_blockers[1]))
    using errcode = '23514', detail = array_to_string(p_blockers, ',');
end $$;

-- R-LEG-04: the contact's own country; else the company's HQ country (companies.country) unless "unknown"; else
-- "Israel" when the company's Israeli connection is hq_israel. Null when nothing is known.
create function private.recipient_country(p_contact public.contacts) returns text
language sql stable set search_path = ''
as $$
  select coalesce(nullif(private.trim_text(coalesce(p_contact.country, '')), ''),
    (select case when nullif(private.trim_text(c.country), '') is not null and lower(private.trim_text(c.country)) <> 'unknown'
                 then private.trim_text(c.country)
                 when c.israel_connection = 'hq_israel' then 'Israel' end
     from public.companies c where c.id = p_contact.company_id))
$$;

create function private.is_israel(p_country text) returns boolean
language sql immutable set search_path = ''
as $$ select coalesce(lower(private.trim_text(p_country)) = 'israel', false) $$;

-- R-LEG-07: verified, with a source and a date, in the last 30 days.
create function private.role_checked_recently(p_contact public.contacts) returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(p_contact.verified and p_contact.verified_at is not null
    and nullif(private.trim_text(coalesce(p_contact.verified_source, '')), '') is not null
    and now() - p_contact.verified_at <= make_interval(secs => 30 * 86400), false)
$$;

-- The recipient gate (R-LEG-01 to R-LEG-10; R-LEG-03 no contact). p_email/p_phone/p_linkedin are the details the
-- message goes to (the contact's when drafting, the draft's own when approving and marking sent); the do-not-contact
-- list is also checked against the contact's current details (R-LEG-02). Every unsolicited kind (first approach and
-- follow-up) gets the cleared-country and role checks. Codes in the old order; empty when nothing blocks.
create function private.recipient_blockers(p_contact public.contacts, p_channel text, p_email text, p_phone text, p_linkedin text)
returns text[]
language plpgsql stable set search_path = ''
as $$
declare
  b text[] := '{}';
  country text;
  digits integer;
begin
  if p_contact.id is null then
    return array['no_contact'];
  end if;
  if p_contact.status <> 'confirmed' then
    b := b || 'contact_not_confirmed'::text;
  end if;
  if p_contact.opted_out_at is not null then
    b := b || 'opted_out'::text;
  end if;
  if private.is_do_not_contact(p_email, p_phone, p_linkedin)
     or private.is_do_not_contact(p_contact.email, p_contact.phone, p_contact.linkedin_url) then
    b := b || 'suppressed'::text;
  end if;
  country := private.recipient_country(p_contact);
  if country is null then
    b := b || 'no_country'::text;
  elsif not exists (select 1 from unnest(private.cleared_countries()) c where lower(private.trim_text(c)) = lower(private.trim_text(country))) then
    b := b || 'country_not_cleared'::text;
  end if;
  if not private.role_checked_recently(p_contact) then
    b := b || 'role_unchecked'::text;
  end if;
  if p_channel = 'email' then
    if nullif(private.trim_text(coalesce(p_email, '')), '') is null then
      b := b || 'no_email'::text;
    end if;
  elsif p_channel = 'linkedin' then
    if nullif(private.trim_text(coalesce(p_linkedin, '')), '') is null then
      b := b || 'no_linkedin'::text;
    end if;
  elsif p_channel = 'whatsapp' then
    digits := char_length(private.phone_digits(p_phone));
    if nullif(private.trim_text(coalesce(p_phone, '')), '') is null then
      b := b || 'no_phone'::text;
    elsif private.trim_text(p_phone) !~ '^\+[0-9[:space:]()-]+$' or digits not between 8 and 15 then
      b := b || 'phone_format'::text;
    elsif not p_contact.whatsapp_consent then
      b := b || 'no_whatsapp_consent'::text;
    end if;
  end if;
  return b;
end $$;

-- The message check (R-LEG-11, R-LEG-12): the exact opt-out sentence of the language as the setting says it now (so a
-- changed setting blocks drafts written before), and for a recipient in Israel the mark at the start of the e-mail
-- subject or the WhatsApp text.
create function private.text_blockers(p_contact public.contacts, p_channel text, p_language text, p_subject text, p_content text)
returns text[]
language plpgsql stable set search_path = ''
as $$
declare
  b text[] := '{}';
  mark constant text := 'פרסומת';
begin
  if strpos(coalesce(p_content, ''), coalesce(private.opt_out_sentence(p_language), E'\x01')) = 0 then
    b := b || 'missing_opt_out'::text;
  end if;
  if p_contact.id is not null and private.is_israel(private.recipient_country(p_contact)) then
    if (p_channel = 'email' and left(private.trim_text(coalesce(p_subject, '')), char_length(mark)) <> mark)
       or (p_channel = 'whatsapp' and left(private.trim_text(coalesce(p_content, '')), char_length(mark)) <> mark) then
      b := b || 'missing_mark'::text;
    end if;
  end if;
  return b;
end $$;

-- What stops a draft now: p_step 'approve' (R-OUT-13: recipient gate on the draft's own details + message check) or
-- 'send' (R-OUT-15: recipient gate again, so an opt-out after the approval still blocks; no message check).
create function private.draft_blockers(p_draft public.drafts, p_step text) returns text[]
language plpgsql stable set search_path = ''
as $$
declare
  contact public.contacts;
begin
  select * into contact from public.contacts c where c.id = p_draft.contact_id;
  return private.recipient_blockers(contact, p_draft.channel, p_draft.recipient_email, p_draft.recipient_phone, p_draft.recipient_linkedin)
    || case when p_step = 'approve' and contact.id is not null
            then private.text_blockers(contact, p_draft.channel, p_draft.language, p_draft.subject, p_draft.content)
            else '{}'::text[] end;
end $$;

-- What stops a first approach to this person on this channel (R-OUT-02, R-OUT-03, R-OUT-05, R-OUT-06, R-LEG-13).
create function private.approach_blockers(p_lead public.leads, p_contact public.contacts, p_channel text) returns text[]
language plpgsql stable set search_path = ''
as $$
declare
  b text[] := '{}';
begin
  if p_lead.id is null or p_lead.status <> 'open' then
    b := b || 'lead_not_open'::text;
  end if;
  if p_contact.id is not null and p_contact.company_id is distinct from p_lead.company_id then
    b := b || 'other_company'::text;
  end if;
  if exists (select 1 from public.drafts d where d.contact_id = p_contact.id and d.kind = 'first_approach' and d.status = 'sent') then
    b := b || 'approach_sent'::text;
  elsif exists (select 1 from public.drafts d where d.contact_id = p_contact.id and d.kind = 'first_approach' and d.status in ('pending', 'approved')) then
    b := b || 'approach_waiting'::text;
  end if;
  return b || private.recipient_blockers(p_contact, p_channel, p_contact.email, p_contact.phone, p_contact.linkedin_url);
end $$;

-- The latest sent first approach to a person (R-FUP-01).
create function private.first_approach_of(p_contact_id bigint) returns public.drafts
language sql stable set search_path = ''
as $$
  select d.* from public.drafts d
  where d.contact_id = p_contact_id and d.kind = 'first_approach' and d.status = 'sent'
  order by d.id desc limit 1
$$;

-- followupState() of packages/domain/src/leadFlow.ts, for one person (R-FUP-03 to R-FUP-06): null when nothing was sent;
-- else {due, blocker: replied|in_queue|limit|null, due_at, number, max, last_sent_at} (times UTC "…Z"). "Replied" is the
-- reply recorded on the lead of the person's first approach (leads.replied_at).
create function private.followup_state(p_contact_id bigint, p_now timestamptz default now()) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  last_sent timestamptz;
  is_open boolean;
  done integer;
  replied boolean;
  v_max integer := private.max_followups();
  due_at timestamptz;
  blocker text;
begin
  select max(d.sent_at) into last_sent from public.drafts d
  where d.contact_id = p_contact_id and d.status = 'sent' and d.sent_at is not null;
  if last_sent is null then
    return null;
  end if;
  is_open := exists (select 1 from public.drafts d where d.contact_id = p_contact_id and d.status in ('pending', 'approved'));
  select count(*) into done from public.drafts d
  where d.contact_id = p_contact_id and d.status = 'sent' and d.sent_at is not null and d.kind = 'approach_followup';
  replied := exists (select 1 from public.leads l where l.id = (private.first_approach_of(p_contact_id)).lead_id and l.replied_at is not null);
  due_at := last_sent + make_interval(secs => private.int_setting('followup_after_days') * 86400);
  blocker := case when replied then 'replied' when is_open then 'in_queue' when done >= v_max then 'limit' end;
  return jsonb_build_object('due', blocker is null and due_at <= p_now, 'blocker', blocker, 'due_at', private.utc_text(due_at),
    'number', done + 1, 'max', v_max, 'last_sent_at', private.utc_text(last_sent));
end $$;

-- What stops a follow-up to this person now (R-FUP-01 to R-FUP-07).
create function private.followup_blockers(p_lead public.leads, p_contact public.contacts, p_channel text) returns text[]
language plpgsql stable set search_path = ''
as $$
declare
  b text[] := '{}';
  state jsonb;
begin
  if p_lead.id is null or p_lead.status <> 'open' then
    b := b || 'lead_not_open'::text;
  end if;
  if p_contact.company_id is distinct from p_lead.company_id then
    b := b || 'other_company'::text;
  end if;
  state := private.followup_state(p_contact.id);
  if (private.first_approach_of(p_contact.id)).id is null or state is null then
    b := b || 'no_first_approach'::text;
  elsif state ->> 'blocker' is not null then
    b := b || (state ->> 'blocker');
  elsif not (state ->> 'due')::boolean then
    b := b || 'not_due'::text;
  end if;
  return b || private.recipient_blockers(p_contact, p_channel, p_contact.email, p_contact.phone, p_contact.linkedin_url);
end $$;

-- firstLine() (R-OUT-16): the first non-empty line that is not the mark, cut at 200.
create function private.first_line(p text) returns text
language sql immutable set search_path = ''
as $$
  select left(x.line, 200) from (
    select private.trim_text(u.line) as line, u.ord from unnest(string_to_array(coalesce(p, ''), E'\n')) with ordinality as u(line, ord)) x
  where x.line <> '' and x.line <> 'פרסומת' order by x.ord limit 1
$$;

-- A positive whole number in a payload (an id), or null when optional.
create function private.json_id(p_value jsonb, p_name text, p_optional boolean default false) returns bigint
language plpgsql set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    if p_optional then
      return null;
    end if;
    perform private.fail(p_name || ' is required');
  end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric)
     or (p_value #>> '{}')::numeric < 1 or (p_value #>> '{}')::numeric > 9e15 then
    perform private.fail(p_name || ' must be an id');
  end if;
  return (p_value #>> '{}')::numeric::bigint;
end $$;

-- ================================================================ 4. drafts (R-OUT-*, R-FUP-*)

-- A new draft: a first approach or a follow-up, by a person or the person's agent.
-- p_draft: {kind: first_approach|approach_followup, contact_id, lead_id (first approach; a follow-up takes its first
--   approach's lead), channel: email|linkedin|whatsapp (first approach; a follow-up takes its first approach's), language?
--   (default: the contact's), subject? (e-mail only; a follow-up without one gets "Re: " + the first subject), content}.
-- The opt-out sentence of the language is added after a blank line when the text lacks it, and for a recipient in Israel
-- the mark "פרסומת" is put on the e-mail subject or the WhatsApp text (R-OUT-09 to R-OUT-11, R-FUP-08). Stored pending,
-- with the recipient address of the channel, the company of the lead and original_content (R-OUT-07, R-OUT-08).
-- Rules: R-OUT-01 to R-OUT-11, R-OUT-19, R-LEG-01 to R-LEG-12, R-FUP-01 to R-FUP-08, R-FUP-12.
create function public.create_draft(p_draft jsonb) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  mark constant text := 'פרסומת';
  v_kind text;
  v_channel text;
  v_lead_id bigint;
  v_contact_id bigint;
  v_language text;
  v_subject text;
  v_content text;
  lead public.leads;
  contact public.contacts;
  v_first public.drafts;
  state jsonb;
  blockers text[];
  opt_out text;
  draft public.drafts;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  perform private.json_known_keys(p_draft, 'draft', array['kind', 'channel', 'lead_id', 'contact_id', 'language', 'subject', 'content']);
  v_kind := private.json_enum(p_draft -> 'kind', 'kind', array['first_approach', 'approach_followup']);
  v_channel := private.json_enum(p_draft -> 'channel', 'channel', array['email', 'linkedin', 'whatsapp'], v_kind = 'approach_followup');
  v_lead_id := private.json_id(p_draft -> 'lead_id', 'lead_id', v_kind = 'approach_followup');
  v_contact_id := private.json_id(p_draft -> 'contact_id', 'contact_id');
  v_language := private.json_enum(p_draft -> 'language', 'language', array['he', 'en'], true);
  v_subject := private.json_text(p_draft -> 'subject', 'subject', 300, true);
  v_content := private.json_text(p_draft -> 'content', 'content', 20000);

  -- One person at a time: the one-first-approach and "already waiting" checks hold under concurrent calls.
  select * into contact from public.contacts c where c.id = v_contact_id for update;
  if contact.id is null then
    raise exception 'Contact % was not found.', v_contact_id using errcode = 'P0002';
  end if;

  if v_kind = 'approach_followup' then
    v_first := private.first_approach_of(contact.id);
    if v_first.id is null then
      perform private.refuse(array['no_first_approach']);
    end if;
    if v_channel is not null and v_channel <> v_first.channel then
      raise exception 'A follow-up goes on the same channel as the first approach (%).', v_first.channel using errcode = '23514';
    end if;
    v_channel := v_first.channel;
    if v_lead_id is not null and v_first.lead_id is not null and v_lead_id <> v_first.lead_id then
      raise exception 'A follow-up belongs to the lead of the first approach (%).', v_first.lead_id using errcode = '23514';
    end if;
    v_lead_id := coalesce(v_first.lead_id, v_lead_id);
    if v_lead_id is null then
      perform private.fail('lead_id is required (the first approach has no lead)');
    end if;
  end if;

  select * into lead from public.leads l where l.id = v_lead_id;
  if lead.id is null then
    raise exception 'Lead % was not found.', v_lead_id using errcode = 'P0002';
  end if;
  if private.is_agent() and lead.owner_id is distinct from actor then
    raise exception 'An agent writes drafts only for its own person''s leads.' using errcode = '42501';
  end if;

  if v_kind = 'first_approach' then
    blockers := private.approach_blockers(lead, contact, v_channel);
    perform private.refuse(blockers);
  else
    state := private.followup_state(contact.id);
    blockers := private.followup_blockers(lead, contact, v_channel);
    perform private.refuse(blockers, case blockers[1]
      when 'limit' then format('The follow-up limit (%s) for this person is reached.', state ->> 'max')
      when 'not_due' then format('A follow-up is due from %s.', left(state ->> 'due_at', 10)) end);
  end if;

  -- The text (R-OUT-09 to R-OUT-11, R-FUP-08).
  v_language := coalesce(v_language, contact.preferred_language);
  if v_channel <> 'email' and v_subject is not null then
    perform private.fail('Only an e-mail has a subject');
  end if;
  if v_channel = 'email' and v_subject is null then
    if v_kind = 'approach_followup' then
      v_subject := 'Re: ' || regexp_replace(regexp_replace(coalesce(v_first.subject, ''), '^פרסומת:?\s*', ''), '^(Re:\s*)+', '', 'i');
    else
      perform private.fail('An e-mail needs a subject');
    end if;
  end if;
  opt_out := private.opt_out_sentence(v_language);
  if strpos(v_content, opt_out) = 0 then
    v_content := v_content || E'\n\n' || opt_out;
  end if;
  if private.is_israel(private.recipient_country(contact)) then
    if v_channel = 'email' and left(v_subject, char_length(mark)) <> mark then
      v_subject := mark || ': ' || v_subject;
    elsif v_channel = 'whatsapp' and left(v_content, char_length(mark)) <> mark then
      v_content := mark || E'\n' || v_content;
    end if;
  end if;
  if char_length(v_content) > 20000 or char_length(coalesce(v_subject, '')) > 300 then
    perform private.fail('The message with its opt-out sentence and mark is too long (subject at most 300, content at most 20,000 characters)');
  end if;
  perform private.refuse(private.text_blockers(contact, v_channel, v_language, v_subject, v_content));

  insert into public.drafts (kind, channel, lead_id, company_id, contact_id, language, subject, content, original_content,
    recipient_email, recipient_phone, recipient_linkedin, status, created_by)
  values (v_kind, v_channel, lead.id, lead.company_id, contact.id, v_language, v_subject, v_content, v_content,
    case when v_channel = 'email' then contact.email end, case when v_channel = 'whatsapp' then contact.phone end,
    case when v_channel = 'linkedin' then contact.linkedin_url end, 'pending', actor)
  returning * into draft;
  return draft;
end $$;

-- R-OUT-12: only a pending draft is edited; original_content stays. A null argument keeps the value; an empty one is
-- refused. A person edits any pending draft; an agent only those of its own person.
create function public.update_draft(p_draft_id bigint, p_subject text default null, p_content text default null) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.drafts;
  v_subject text;
  v_content text;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  select * into draft from public.drafts d where d.id = p_draft_id for update;
  if draft.id is null then
    raise exception 'Draft % was not found.', p_draft_id using errcode = 'P0002';
  end if;
  if private.is_agent() and draft.created_by is distinct from auth.uid() then
    raise exception 'An agent edits only its own person''s drafts.' using errcode = '42501';
  end if;
  if draft.status <> 'pending' then
    raise exception 'Only a pending draft can be edited; this one is %.', draft.status using errcode = '23514';
  end if;
  if p_subject is null and p_content is null then
    perform private.fail('Nothing to change');
  end if;
  if p_subject is not null then
    if draft.channel <> 'email' then
      perform private.fail('Only an e-mail has a subject');
    end if;
    v_subject := private.json_text(to_jsonb(p_subject), 'subject', 300);
  end if;
  if p_content is not null then
    v_content := private.json_text(to_jsonb(p_content), 'content', 20000);
  end if;
  update public.drafts d set subject = coalesce(v_subject, d.subject), content = coalesce(v_content, d.content)
  where d.id = draft.id returning * into draft;
  return draft;
end $$;

-- R-OUT-13: a person approves a pending draft; the recipient gate and the message check run now. Note at most 500.
create function public.approve_draft(p_draft_id bigint, p_note text default null) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  note text := private.json_text(to_jsonb(p_note), 'note', 500, true);
  draft public.drafts;
begin
  select * into draft from public.drafts d where d.id = p_draft_id for update;
  if draft.id is null then
    raise exception 'Draft % was not found.', p_draft_id using errcode = 'P0002';
  end if;
  if draft.status <> 'pending' then
    raise exception 'Only a pending draft can be approved; this one is %.', draft.status using errcode = '23514';
  end if;
  perform private.refuse(private.draft_blockers(draft, 'approve'));
  update public.drafts d set status = 'approved', reviewed_by = actor, reviewed_at = now(), review_note = note
  where d.id = draft.id returning * into draft;
  return draft;
end $$;

-- R-OUT-14: a person rejects a pending draft, with a note (at most 500).
create function public.reject_draft(p_draft_id bigint, p_note text) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  note text := private.json_text(to_jsonb(p_note), 'note', 500);
  draft public.drafts;
begin
  select * into draft from public.drafts d where d.id = p_draft_id for update;
  if draft.id is null then
    raise exception 'Draft % was not found.', p_draft_id using errcode = 'P0002';
  end if;
  if draft.status <> 'pending' then
    raise exception 'Only a pending draft can be rejected; this one is %.', draft.status using errcode = '23514';
  end if;
  update public.drafts d set status = 'rejected', reviewed_by = actor, reviewed_at = now(), review_note = note
  where d.id = draft.id returning * into draft;
  return draft;
end $$;

-- R-OUT-15 to R-OUT-17: the person who sent an approved draft from their own account marks it sent. The recipient gate
-- runs again (not the message check). Writes the outbound timeline activity on the draft's channel; the activity
-- trigger moves the lead's last_activity_at forward. p_sent_at: not in the future, not before the approval.
create function public.mark_draft_sent(p_draft_id bigint, p_sent_at timestamptz default now()) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  v_at timestamptz := coalesce(p_sent_at, now());
  draft public.drafts;
  contact public.contacts;
  v_company bigint;
begin
  select * into draft from public.drafts d where d.id = p_draft_id for update;
  if draft.id is null then
    raise exception 'Draft % was not found.', p_draft_id using errcode = 'P0002';
  end if;
  if draft.status <> 'approved' then
    raise exception 'Only an approved draft can be marked sent; this one is %.', draft.status using errcode = '23514';
  end if;
  if v_at > now() then
    raise exception 'The send time cannot be in the future.' using errcode = '23514';
  end if;
  if v_at < draft.reviewed_at then
    raise exception 'The send time cannot be before the approval.' using errcode = '23514';
  end if;
  perform private.refuse(private.draft_blockers(draft, 'send'));
  select * into contact from public.contacts c where c.id = draft.contact_id;
  v_company := coalesce(draft.company_id, contact.company_id, (select l.company_id from public.leads l where l.id = draft.lead_id));
  if v_company is null then
    raise exception 'This draft has no company to write the timeline entry on.' using errcode = '23514';
  end if;
  update public.drafts d set status = 'sent', sent_by = actor, sent_at = v_at where d.id = draft.id returning * into draft;
  insert into public.activities (company_id, lead_id, contact_id, channel, direction, summary, occurred_at, user_id)
  values (v_company,
    (select l.id from public.leads l where l.id = draft.lead_id and l.company_id = v_company),
    case when contact.company_id = v_company then contact.id end,
    draft.channel, 'outbound', coalesce(nullif(private.trim_text(coalesce(draft.subject, '')), ''), private.first_line(draft.content), 'Message sent'),
    v_at, actor);
  return draft;
end $$;

-- R-OUT-18: "approve and send": approves a pending draft (every check of approving) and marks it sent (every check of
-- marking sent). An approved draft is only marked sent.
create function public.approve_and_mark_draft_sent(p_draft_id bigint) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
begin
  if exists (select 1 from public.drafts d where d.id = p_draft_id and d.status = 'pending') then
    perform public.approve_draft(p_draft_id, null);
  end if;
  return public.mark_draft_sent(p_draft_id, now());
end $$;

-- R-FUP-09 (decided): a follow-up a person sent outside the CRM is logged as a sent follow-up on the first approach's
-- channel with a fixed text, so the count moves on. Unlike the old app it writes the outbound timeline activity and it is
-- refused when the person opted out or is on the do-not-contact list (R-LEG-01, R-LEG-02), and when the follow-up limit
-- is already reached (the cap of 3 holds). It is not refused for "not due yet", a waiting draft, the country or the role
-- check: the message already went. p_sent_at: not in the future, not before the first approach was sent.
create function public.log_sent_message(p_contact_id bigint, p_sent_at timestamptz default now()) returns public.drafts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  v_at timestamptz := coalesce(p_sent_at, now());
  contact public.contacts;
  v_first public.drafts;
  state jsonb;
  v_company bigint;
  v_content text;
  draft public.drafts;
begin
  select * into contact from public.contacts c where c.id = p_contact_id for update;
  if contact.id is null then
    raise exception 'Contact % was not found.', p_contact_id using errcode = 'P0002';
  end if;
  v_first := private.first_approach_of(contact.id);
  if v_first.id is null then
    perform private.refuse(array['no_first_approach']);
  end if;
  if v_at > now() then
    raise exception 'The send time cannot be in the future.' using errcode = '23514';
  end if;
  if v_at < v_first.sent_at then
    raise exception 'The send time cannot be before the first approach was sent.' using errcode = '23514';
  end if;
  if contact.opted_out_at is not null then
    perform private.refuse(array['opted_out']);
  end if;
  if private.is_do_not_contact(contact.email, contact.phone, contact.linkedin_url)
     or private.is_do_not_contact(v_first.recipient_email, v_first.recipient_phone, v_first.recipient_linkedin) then
    perform private.refuse(array['suppressed']);
  end if;
  state := private.followup_state(contact.id);
  if (state ->> 'number')::integer > (state ->> 'max')::integer then
    raise exception 'The follow-up limit (%) for this person is reached; record it as a note instead.', state ->> 'max'
      using errcode = '23514', detail = 'limit';
  end if;
  v_company := coalesce(v_first.company_id, contact.company_id);
  v_content := case contact.preferred_language when 'he' then 'פנייה חוזרת שנשלחה מחוץ למערכת; נרשמה ידנית.'
                                               else 'Follow-up sent outside the CRM; logged by hand.' end;
  insert into public.drafts (kind, channel, lead_id, company_id, contact_id, language, content, original_content,
    recipient_email, recipient_phone, recipient_linkedin, status, created_by, reviewed_by, reviewed_at, sent_by, sent_at)
  values ('approach_followup', v_first.channel, v_first.lead_id, v_company, contact.id, contact.preferred_language, v_content, v_content,
    case when v_first.channel = 'email' then contact.email end, case when v_first.channel = 'whatsapp' then contact.phone end,
    case when v_first.channel = 'linkedin' then contact.linkedin_url end, 'sent', actor, actor, now(), actor, v_at)
  returning * into draft;
  insert into public.activities (company_id, lead_id, contact_id, channel, direction, summary, occurred_at, user_id)
  values (v_company, (select l.id from public.leads l where l.id = v_first.lead_id and l.company_id = v_company),
    case when contact.company_id = v_company then contact.id end, v_first.channel, 'outbound', v_content, v_at, actor);
  return draft;
end $$;

-- ================================================================ 5. do-not-contact and opt-out (R-DNC-*)

-- R-DNC-02 to R-DNC-04: adds an address (normalised) to the do-not-contact list. A person or the person's agent (adding
-- only makes outreach safer); the audit log marks an agent's entry. Value at most 300, reason at most 300.
create function public.add_do_not_contact(p_kind text, p_value text, p_reason text default null, p_contact_id bigint default null)
returns public.exclusions
language plpgsql security definer set search_path = ''
as $$
declare
  v_value text;
  v_reason text := private.json_text(to_jsonb(p_reason), 'reason', 300, true);
  entry public.exclusions;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('email', 'phone', 'linkedin', 'domain') then
    perform private.fail('kind must be one of: email, phone, linkedin, domain');
  end if;
  v_value := private.normalize_do_not_contact(p_kind, private.json_text(to_jsonb(p_value), 'value', 300));
  if p_contact_id is not null and not exists (select 1 from public.contacts c where c.id = p_contact_id) then
    raise exception 'Contact % was not found.', p_contact_id using errcode = 'P0002';
  end if;
  if exists (select 1 from public.exclusions e where e.kind = p_kind and e.value = v_value) then
    raise exception 'Already on the do-not-contact list.' using errcode = '23505';
  end if;
  insert into public.exclusions (kind, value, reason, contact_id) values (p_kind, v_value, v_reason, p_contact_id)
  returning * into entry;
  return entry;
end $$;

-- R-DNC-04: only a person removes an address (roles are postponed: admin-only waits). Agents never.
create function public.remove_do_not_contact(p_id bigint) returns public.exclusions
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  removed public.exclusions;
begin
  delete from public.exclusions e where e.id = p_id and e.kind in ('email', 'phone', 'linkedin', 'domain') returning * into removed;
  if removed.id is null then
    if exists (select 1 from public.exclusions e where e.id = p_id) then
      raise exception 'Only a do-not-contact entry can be removed here.' using errcode = '23514';
    end if;
    raise exception 'Do-not-contact entry % was not found.', p_id using errcode = 'P0002';
  end if;
  return removed;
end $$;

-- R-DNC-05 to R-DNC-08: a person records that a contact asked not to be contacted, with a reason (at most 300). In one
-- transaction: the date on the contact; the contact's e-mail, phone and LinkedIn on the list (those that are valid and
-- not there yet, linked to the contact; never the domain); every pending or approved draft to the contact rejected with
-- the note "Recipient opted out" (sent ones stay). Audited by the triggers. There is no undo (the old app had none).
create function public.opt_out_contact(p_contact_id bigint, p_reason text) returns public.contacts
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  v_reason text := private.json_text(to_jsonb(p_reason), 'reason', 300);
  contact public.contacts;
begin
  select * into contact from public.contacts c where c.id = p_contact_id for update;
  if contact.id is null then
    raise exception 'Contact % was not found.', p_contact_id using errcode = 'P0002';
  end if;
  if contact.opted_out_at is not null then
    raise exception 'This person is already opted out.' using errcode = '23514';
  end if;
  update public.contacts c set opted_out_at = now() where c.id = contact.id returning * into contact;
  insert into public.exclusions (kind, value, reason, contact_id)
  select k.kind, k.value, v_reason, contact.id
  from (values
      ('email', case when lower(private.trim_text(coalesce(contact.email, ''))) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
                     then lower(private.trim_text(contact.email)) end),
      ('phone', case when char_length(private.phone_digits(contact.phone)) >= 7 then private.phone_digits(contact.phone) end),
      ('linkedin', private.normalize_linkedin(contact.linkedin_url))) as k(kind, value)
  where k.value is not null
    and not exists (select 1 from public.exclusions e where e.kind = k.kind and e.value = k.value);
  update public.drafts d set status = 'rejected', reviewed_by = actor, reviewed_at = now(), review_note = 'Recipient opted out'
  where d.contact_id = contact.id and d.status in ('pending', 'approved');
  return contact;
end $$;

-- ================================================================ 6. outreach settings and message templates

-- R-SET-01, R-ORS-01 to R-ORS-03, R-FUP-11: a person changes the outreach settings. p_settings, every key optional:
-- {company_name (≤120), stale_days (1–365), max_followups (1–3), followup_after_days (1–60), cleared_countries
-- ([text ≤80], ≤100, repeats dropped, [] allowed), opt_out_he, opt_out_en (≤300, trimmed, never empty)}.
-- A key that is absent or null keeps the old value. Returns public.outreach_settings().
create function public.save_outreach_settings(p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  s jsonb := p_settings;
  k text;
  limits constant jsonb := '{"stale_days": [1, 365], "max_followups": [1, 3], "followup_after_days": [1, 60]}';
  n numeric;
  countries text[];
  changes jsonb := '{}';
  c record;
begin
  perform private.json_known_keys(s, 'settings', array['company_name', 'stale_days', 'max_followups', 'followup_after_days',
    'cleared_countries', 'opt_out_he', 'opt_out_en']);
  if jsonb_typeof(s -> 'company_name') = 'string' and private.trim_text(s ->> 'company_name') <> '' then
    changes := changes || jsonb_build_object('company_name', private.json_text(s -> 'company_name', 'company_name', 120));
  elsif s ? 'company_name' and jsonb_typeof(s -> 'company_name') not in ('null', 'string') then
    perform private.fail('company_name must be text');
  end if;
  foreach k in array array['stale_days', 'max_followups', 'followup_after_days'] loop
    if s ? k and jsonb_typeof(s -> k) <> 'null' then
      if jsonb_typeof(s -> k) <> 'number' then
        perform private.fail(k || ' must be a whole number');
      end if;
      n := (s ->> k)::numeric;
      if n <> trunc(n) or n < (limits -> k ->> 0)::numeric or n > (limits -> k ->> 1)::numeric then
        perform private.fail(format('%s must be a whole number from %s to %s', k, limits -> k ->> 0, limits -> k ->> 1));
      end if;
      changes := changes || jsonb_build_object(k, n::integer::text);
    end if;
  end loop;
  if s ? 'cleared_countries' and jsonb_typeof(s -> 'cleared_countries') <> 'null' then
    countries := private.json_text_list(s -> 'cleared_countries', 'cleared_countries', 100, 80);
    changes := changes || jsonb_build_object('outreach_cleared_countries',
      to_jsonb(array(select u.c from unnest(countries) with ordinality u(c, ord) group by u.c order by min(u.ord)))::text);
  end if;
  foreach k in array array['he', 'en'] loop
    if s ? ('opt_out_' || k) and jsonb_typeof(s -> ('opt_out_' || k)) <> 'null' then
      changes := changes || jsonb_build_object('outreach_optout_' || k, private.json_text(s -> ('opt_out_' || k), 'opt_out_' || k, 300));
    end if;
  end loop;
  for c in select key, value #>> '{}' as value from jsonb_each(changes) loop
    insert into public.settings (key, value) values (c.key, c.value)
    on conflict (key) do update set value = excluded.value where public.settings.value is distinct from excluded.value;
  end loop;
  return public.outreach_settings();
end $$;

-- A person saves the text a follow-up starts from (one per kind and language). Name ≤120, subject ≤300, body required
-- ≤20,000 (the old template rules). Placeholders are checked when the text is used (R-FUP-14, packages/domain).
create function public.save_message_template(p_kind text, p_language text, p_name text, p_subject text, p_body text)
returns public.message_templates
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.require_person();
  template public.message_templates;
begin
  perform private.json_enum(to_jsonb(p_kind), 'kind', array['approach_followup']);
  perform private.json_enum(to_jsonb(p_language), 'language', array['he', 'en']);
  insert into public.message_templates (kind, language, name, subject, body, updated_at)
  values (p_kind, p_language, private.json_text(to_jsonb(p_name), 'name', 120), private.json_text(to_jsonb(p_subject), 'subject', 300, true),
          private.json_text(to_jsonb(p_body), 'body', 20000), now())
  on conflict (kind, language) do update set name = excluded.name, subject = excluded.subject, body = excluded.body, updated_at = now()
  returning * into template;
  return template;
end $$;

-- ================================================================ 7. no direct writes that skip the gates (R-OUT-01)

-- Drafts: everyone reads; nobody inserts, changes or deletes a draft directly. The functions above are the only way.
-- (The import runs as the database owner, which row level security does not apply to.)
drop policy person_insert on public.drafts;
drop policy person_update on public.drafts;
drop policy person_delete on public.drafts;
drop policy agent_insert on public.drafts;

-- Exclusions: a person still writes excluded companies and the SHEPHA list directly; addresses go through
-- add_do_not_contact, remove_do_not_contact and opt_out_contact. Agents have no write policy at all.
drop policy person_insert on public.exclusions;
drop policy person_update on public.exclusions;
drop policy person_delete on public.exclusions;
create policy person_insert on public.exclusions for insert to authenticated
  with check ((select private.is_person()) and kind in ('company', 'shepha'));
create policy person_update on public.exclusions for update to authenticated
  using ((select private.is_person()) and kind in ('company', 'shepha'))
  with check ((select private.is_person()) and kind in ('company', 'shepha'));
create policy person_delete on public.exclusions for delete to authenticated
  using ((select private.is_person()) and kind in ('company', 'shepha'));

create index drafts_contact_status on public.drafts (contact_id, status);
create index drafts_sent on public.drafts (sent_at) where status = 'sent';

-- ================================================================ 8. reads for the screens (security invoker)

-- The approval queue (R-OUT-13, R-OUT-15, R-LEG-13): drafts of the given statuses, newest first, with lead, company and
-- contact, and the blockers the next step would meet now (pending: approve; approved: mark sent; others: none), computed
-- by the same gate functions.
create function public.outreach_queue(p_statuses text[] default array['pending', 'approved'], p_limit integer default 300)
returns table (
  draft_id bigint, kind text, channel text, status text, language text, subject text, content text, original_content text,
  edited boolean, recipient_email text, recipient_phone text, recipient_linkedin text,
  created_by uuid, created_by_name text, via_agent boolean, created_at timestamptz,
  reviewed_by uuid, reviewed_at timestamptz, review_note text, sent_by uuid, sent_at timestamptz,
  lead_id bigint, lead_title text, lead_status text, lead_owner_id uuid, lead_owner_name text,
  company_id bigint, company_name text, contact_id bigint, contact_name text, contact_job_title text, recipient_country text,
  blockers text[])
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'Ask for 1 to 1,000 drafts.' using errcode = '22023';
  end if;
  return query
  select d.id, d.kind, d.channel, d.status, d.language, d.subject, d.content, d.original_content,
    d.content is distinct from d.original_content, d.recipient_email, d.recipient_phone, d.recipient_linkedin,
    d.created_by, cp.display_name, d.via_agent, d.created_at, d.reviewed_by, d.reviewed_at, d.review_note, d.sent_by, d.sent_at,
    l.id, l.business_need, l.status, l.owner_id, op.display_name,
    co.id, co.name, k.id, k.full_name, k.job_title, case when k.id is not null then private.recipient_country(k) end,
    case d.status when 'pending' then private.draft_blockers(d, 'approve') when 'approved' then private.draft_blockers(d, 'send')
                  else '{}'::text[] end
  from public.drafts d
  left join public.leads l on l.id = d.lead_id
  left join public.companies co on co.id = d.company_id
  left join public.contacts k on k.id = d.contact_id
  left join public.profiles cp on cp.id = d.created_by
  left join public.profiles op on op.id = l.owner_id
  where d.status = any (coalesce(p_statuses, array['pending', 'approved']))
  order by d.created_at desc, d.id desc
  limit p_limit;
end $$;

-- R-LEG-13: per confirmed contact of the lead's company and per channel, why a first approach is not allowed now (empty
-- blockers: it is). Verified people first, then by name.
create function public.first_approach_options(p_lead_id bigint)
returns table (contact_id bigint, full_name text, job_title text, recipient_country text, channel text, blockers text[])
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
declare
  lead public.leads;
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  select * into lead from public.leads l where l.id = p_lead_id;
  if lead.id is null then
    raise exception 'Lead % was not found.', p_lead_id using errcode = 'P0002';
  end if;
  return query
  select c.id, c.full_name, c.job_title, private.recipient_country(c), ch.channel, private.approach_blockers(lead, c, ch.channel)
  from public.contacts c
  cross join unnest(array['email', 'linkedin', 'whatsapp']) with ordinality as ch(channel, ord)
  where c.company_id = lead.company_id and c.status = 'confirmed'
  order by c.verified desc, c.full_name, c.id, ch.ord;
end $$;

-- R-FUP-05, R-FUP-10, R-FLOW-08: the people a follow-up is due to now, by the same rule as create_draft: a sent first
-- approach, its lead open, the person not opted out, and private.followup_state due. blockers: the recipient gate on the
-- first approach's channel (e.g. the role check ran out); empty when the follow-up can be written. Earliest due first.
-- p_owner_id: only that owner's leads.
create function public.followups_due(p_owner_id uuid default null)
returns table (contact_id bigint, contact_name text, company_id bigint, company_name text, lead_id bigint, lead_owner_id uuid,
  first_approach_id bigint, channel text, number integer, max integer, last_sent_at timestamptz, due_at timestamptz, blockers text[])
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_member() then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  return query
  select x.contact_id, k.full_name, l.company_id, co.name, l.id, l.owner_id, x.first_id, x.channel,
    (x.state ->> 'number')::integer, (x.state ->> 'max')::integer, (x.state ->> 'last_sent_at')::timestamptz,
    (x.state ->> 'due_at')::timestamptz, private.recipient_blockers(k, x.channel, k.email, k.phone, k.linkedin_url)
  from (
    select distinct on (f.contact_id) f.contact_id, f.id as first_id, f.channel, f.lead_id, private.followup_state(f.contact_id) as state
    from public.drafts f
    where f.kind = 'first_approach' and f.status = 'sent' and f.contact_id is not null
    order by f.contact_id, f.id desc) x
  join public.contacts k on k.id = x.contact_id
  join public.leads l on l.id = x.lead_id
  join public.companies co on co.id = l.company_id
  where l.status = 'open' and k.opted_out_at is null and (x.state ->> 'due')::boolean
    and (p_owner_id is null or l.owner_id = p_owner_id)
  order by (x.state ->> 'due_at'), x.contact_id;
end $$;

-- R-VIEW-05, R-VIEW-06: the outreach report, per lead owner and search template, for p_from to p_to (UTC days, both
-- included; default the last 30 days). Leads still in review are left out. Messages count by sent_at in the range.
-- approached = leads with a message sent in the range; each is positive (won, or stage meeting or quote), negative (lost
-- as not_interested or not_relevant), no_answer (lost otherwise) or waiting. won and close_reasons count closings in the
-- range; replied counts replies recorded in the range; meetings counts meetings of the leads (not cancelled) scheduled
-- in the range; drafts_waiting is now; drafts_rejected by the review time. response_rate = (positive + negative) ÷
-- approached, whole percent, null when nothing was sent. Reply classes wait with stored replies (COMING_SOON).
create function public.outreach_report(p_from date default null, p_to date default null)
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
  t0 := v_from::timestamp at time zone 'UTC';
  t1 := (v_to + 1)::timestamp at time zone 'UTC';
  return query
  with scope as (
    select l.* from public.leads l where l.status not in ('needs_review', 'manual_assignment')),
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

-- ================================================================ 9. who may call what

revoke all on all functions in schema private from public, anon;
-- Helpers that run with the caller's rights (the check constraint, the reads and the security-invoker functions).
grant execute on function
  private.valid_setting(text, text), private.setting(text), private.int_setting(text), private.max_followups(),
  private.opt_out_sentence(text), private.cleared_countries(), private.phone_digits(text), private.normalize_linkedin(text),
  private.normalize_do_not_contact(text, text), private.is_do_not_contact(text, text, text), private.problem_text(text),
  private.refuse(text[], text), private.recipient_country(public.contacts), private.is_israel(text),
  private.role_checked_recently(public.contacts), private.recipient_blockers(public.contacts, text, text, text, text),
  private.text_blockers(public.contacts, text, text, text, text), private.draft_blockers(public.drafts, text),
  private.approach_blockers(public.leads, public.contacts, text), private.first_approach_of(bigint),
  private.followup_state(bigint, timestamptz), private.followup_blockers(public.leads, public.contacts, text),
  private.first_line(text), private.json_id(jsonb, text, boolean)
  to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.outreach_settings()', 'public.create_draft(jsonb)', 'public.update_draft(bigint, text, text)',
    'public.approve_draft(bigint, text)', 'public.reject_draft(bigint, text)', 'public.mark_draft_sent(bigint, timestamptz)',
    'public.approve_and_mark_draft_sent(bigint)', 'public.log_sent_message(bigint, timestamptz)',
    'public.add_do_not_contact(text, text, text, bigint)', 'public.remove_do_not_contact(bigint)', 'public.opt_out_contact(bigint, text)',
    'public.save_outreach_settings(jsonb)', 'public.save_message_template(text, text, text, text, text)',
    'public.outreach_queue(text[], integer)', 'public.first_approach_options(bigint)', 'public.followups_due(uuid)',
    'public.outreach_report(date, date)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

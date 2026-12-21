-- A person's agent may edit a search template (asked by the templates' owner, 21 December 2026): save a new version of
-- its criteria with a change note, and change its owner. Every save is a new version, so the template page's version
-- list shows what the agent changed and the change can be undone there; the audit triggers record "by <person>'s
-- agent". Still a person's only: creating a template, its code, name, status, batch, freshness and deal model
-- (save_search_template and set_search_template_status keep refusing agents).
--
-- p_changes holds only the criteria fields that change (the keys of private.parse_criteria); the others are taken from
-- the current version. p_owner_id, when given, becomes the owner. At least one of the two is needed.

create function public.agent_save_search_template(
  p_template_id bigint, p_changes jsonb default null, p_change_note text default null, p_owner_id uuid default null
) returns public.search_templates
language plpgsql security definer set search_path = ''
as $$
declare
  criteria_keys constant text[] := array['target_countries', 'need_types', 'accept_rule', 'false_positives',
    'employees_min', 'employees_max', 'revenue_min_usd', 'revenue_max_usd', 'sectors', 'search_terms', 'exclusions',
    'proposed_service', 'revenue_floor_usd', 'service_codes', 'extra_needs', 'extra_sectors', 'instructions'];
  template public.search_templates;
  current_criteria jsonb;
  note text := private.trim_text(coalesce(p_change_note, ''));
begin
  if not (select private.is_member()) then
    raise exception 'Only a listed person or their agent can do this.' using errcode = '42501';
  end if;
  select * into template from public.search_templates t where t.id = p_template_id for update;
  if template.id is null then
    raise exception 'Search template % was not found.', p_template_id using errcode = 'P0002';
  end if;
  if p_changes is null and p_owner_id is null then
    perform private.fail('Give the criteria that change, a new owner, or both.');
  end if;

  if p_owner_id is not null then
    if not exists (select 1 from public.profiles p where p.id = p_owner_id) then
      perform private.fail('The owner must be a listed person.');
    end if;
    update public.search_templates t set owner_id = p_owner_id where t.id = template.id;
  end if;

  if p_changes is not null then
    if jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then
      perform private.fail('The changes must name at least one criteria field.');
    end if;
    perform private.json_known_keys(p_changes, 'changes', criteria_keys);
    if note = '' then
      perform private.fail('A new version needs a change note.');
    end if;
    if char_length(note) > 3000 then
      perform private.fail('The change note can be at most 3,000 characters.');
    end if;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into current_criteria
    from public.search_template_versions v, jsonb_each(to_jsonb(v)) e
    where v.id = template.current_version_id and e.key = any (criteria_keys) and e.value <> 'null'::jsonb;
    perform private.add_template_version(template.id, coalesce(current_criteria, '{}'::jsonb) || p_changes, note);
  end if;

  select * into template from public.search_templates t where t.id = p_template_id;
  return template;
end $$;

revoke all on function public.agent_save_search_template(bigint, jsonb, text, uuid) from public, anon;
grant execute on function public.agent_save_search_template(bigint, jsonb, text, uuid) to authenticated;

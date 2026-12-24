-- A decision that replaces "check first" or "defer" also closes the task that decision opened (R-REV-20 in
-- docs/rule-inventory.md). The task stayed open after the lead was accepted, so the lead flow and Today went on
-- showing "Verify: …" as the company's next step. A trigger, because a lead leaves these statuses through three gates:
-- decide_lead, set_lead_step and set_tracker_status. Only the tasks decide_lead wrote are closed, known by their first
-- words; decide_lead writes the task of a new decision after this runs, so that one stays open.
-- No row changes here: on 24 Dec 2026 no live lead has left "verify" or "deferred".
set local lock_timeout = '5s';

create function private.decision_closes_its_task() returns trigger
language plpgsql set search_path = ''
as $$
begin
  update public.tasks t set done = true
  where t.lead_id = new.id and not t.done
    and t.description like case old.status when 'verify' then 'Verify: %' else 'Come back (deferred): %' end;
  return new;
end $$;

create trigger decision_closes_its_task after update of status on public.leads
  for each row when (old.status in ('verify', 'deferred') and new.status is distinct from old.status)
  execute function private.decision_closes_its_task();

revoke all on function private.decision_closes_its_task() from public, anon;
grant execute on function private.decision_closes_its_task() to authenticated;

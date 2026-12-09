-- Gaps found while writing docs/rule-inventory.md.

-- R-TPL-11: a search template asks for 10 to 20 companies per session. Sessions keep 1 to 20, because older
-- sessions with fewer are history; the 10 to 20 rule for new sessions is in the gate that starts a session.
alter table public.search_templates drop constraint search_templates_default_batch_check;
alter table public.search_templates add constraint search_templates_default_batch_check check (default_batch between 10 and 20);

-- R-OUT-05: one first approach per person; a new one is allowed only after the earlier one was rejected.
create unique index drafts_one_first_approach on public.drafts (contact_id)
  where kind = 'first_approach' and status <> 'rejected' and contact_id is not null;

-- R-FUP-06, R-FLOW-07: reading replies is postponed, but a person can still record that the company answered.
-- A recorded reply moves the card to the "replied" step and stops follow-ups.
alter table public.lead_cards add column replied_at timestamptz;

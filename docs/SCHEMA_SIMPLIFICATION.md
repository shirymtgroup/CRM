# A simpler data model

Status: applied to the project on 2026-12-10. Where the migration differs from this proposal is listed under "As built"
at the end.

## Why

The first schema of the rewrite (migrations 1–7) is the old app's model with new names: 29 tables. The real data is
small and uses a fraction of it:

| Fact in the live project (2026-12-10) | Count |
|---|---|
| Companies / lead cards / deals / contacts | 35 / 35 / 30 / 18 |
| Deals without a lead card | 0 |
| Accepted lead cards without a deal | 0 |
| Companies with more than one lead card | 0 |
| Rows in `do_not_contact_entries`, `shepha_exclusions`, `watch_list_checks` | 0 |
| Rows in `meetings` / `suggested_contacts` / `skipped_companies` / `workflows` | 1 / 2 / 2 / 2 |
| Task assignees that are not a listed person | 0 |

Every table costs access rules, tests, a data layer and screens. The aim is the smallest model that does today's
job and is easy to extend, so that later steps add to it instead of working around it.

## Result: 29 tables become 20

| Stays as it is | Changes | Goes away (folded into another) |
|---|---|---|
| `profiles`, `settings`, `audit_log`, `offerings`, `search_template_versions`, `evidence_sources`, `evidence_facts`, `watch_lists`, `message_templates` | `leads` (was `lead_cards` + `deals`), `exclusions` (three lists in one), `companies`, `contacts`, `search_templates`, `search_sessions`, `watch_list_entries`, `drafts`, `activities`, `meetings`, `tasks` | `deals`, `workflows`, `suggested_contacts`, `company_aliases`, `company_markets`, `excluded_companies`, `shepha_exclusions`, `do_not_contact_entries`, `skipped_companies`, `watch_list_checks` |

No information is deleted: every row and value of the old tables has a place in the new ones, except the three
items listed under "What is dropped".

## The changes

### 1. A lead card and its deal become one record: `leads`

Today a card is reviewed, then a deal is opened for it, and the lead flow is worked out by joining the two with
drafts and meetings. In the data they are always one-to-one.

- `leads` = the columns of `lead_cards` plus the deal's own: `deal_model`, `expected_value_usd`,
  `actual_revenue_usd`, `stage`, `stage_changed_at`, `last_activity_at`, `closed_at`, `close_reason`, `close_note`.
- **One status** for the whole life of a lead:

  | `status` | Meaning | Was |
  |---|---|---|
  | `needs_review` | waiting for the owner's decision | card `draft`, `needs_review` |
  | `manual_assignment` | has no owner yet | same |
  | `verify` | the owner asked to check something first | same |
  | `deferred` | come back on `defer_until` | same |
  | `rejected` | decided against | same |
  | `open` | accepted and being worked | card `accepted` + deal `open` |
  | `won` / `lost` | closed | card `accepted` + deal `won` / `lost` |

- **Three hand-set stages** while a lead is open, instead of six stages chosen per workflow:
  `approach` (was research, outreach), `meeting` (was call, meeting), `quote` (was proposal, contract). Inside
  `approach` the lead-flow step (approved, first message, waiting, replied) is still worked out from the drafts and
  the recorded reply, as now.
- A lead made by hand (no research behind it) is the same record with `origin = 'manual'` and empty evidence
  fields. The evidence fields are required only for `origin = 'research'`.
- The deal's `title` goes: the lead's `business_need` is its title. `followups_sent` goes: follow-ups are counted
  from the sent drafts (already the rule).
- `drafts.deal_id`, `activities.deal_id`, `meetings.deal_id` become `lead_id`; `drafts.lead_card_id` becomes
  `lead_id`. `tasks` gains an optional `lead_id`.
- Accepting a lead no longer "opens a deal": it sets `status = 'open'`, `stage = 'approach'`. The functions become
  `decide_lead`, `close_lead`, `reopen_lead`.

### 2. Workflows go

Two rows, and the lead flow already has fixed steps. `workflows` and `search_templates.default_workflow_id` are
removed; the three stages above are a fixed list. `search_templates.default_deal_model` stays.

### 3. One exclusion list: `exclusions`

Excluded companies, the SHEPHA list and the do-not-contact list are all "do not touch this, because…".

- `exclusions (id, kind, name, name_key, domain, registry_number, value, company_id, contact_id, category, reason,
  created_by, created_at)`
- `kind`: `company` (no search suggests it again), `shepha` (SHEPHA's list), and for outreach `email`, `phone`,
  `linkedin`, `domain` (the address is in `value`).
- Unique on (`kind`, `value`) for the address kinds; one `company` row per linked company.

### 4. Suggested contacts are contacts with a status

- `contacts.status`: `suggested` (found by an agent, not yet confirmed), `confirmed` (default), `dismissed`.
- New columns on `contacts`: `lead_id`, `source_id`, `source_quote`, `dismiss_reason`, `via_agent`.
- An agent may add only `suggested` contacts. A draft can be addressed only to a `confirmed` contact.
- Confirming is a status change, not a copy from one table to another.

### 5. Small side tables become columns

| Was a table | Becomes |
|---|---|
| `company_aliases` | `companies.other_names text[]`; `companies.name_keys text[]` (kept by a trigger: the key of the name and of each other name; indexed for the duplicate check) |
| `company_markets` | `companies.markets jsonb`: per market `{status, fit, note, source_url, checked_at}` |
| `skipped_companies` | `search_sessions.skipped jsonb`: list of `{company_name, website, reason, detail, source_url}` |
| `watch_list_checks` | `watch_list_entries.checks jsonb`: per search template `{at, session_id}` |

### 6. Company columns that say the same thing twice

- `employee_count` and `employees_min`/`employees_max` → only min/max (a single known number is min = max).
- `annual_revenue_usd` and `revenue_usd_min`/`revenue_usd_max` → only min/max.
- `country` and `hq_country` → only `country` (the HQ country). `incorporation_country` stays.

### 7. Tasks belong to a person

`tasks.assignee` (typed name) becomes `assignee_id` (a listed person). "My tasks" stops depending on spelling. All
17 existing tasks map to a listed person.

## What is dropped

1. The difference between deal stages that are merged: research vs outreach, call vs meeting, proposal vs contract.
   The stage change notes already written to the timeline keep the old words.
2. The source address stored per other name of a company (5 rows).
3. The names and Hebrew/English titles of the two workflows.

## What does not change

- The access model: allow-listed people, agents limited to adding and proposing, audit of every change.
- Search templates with immutable versions, search sessions, evidence sources and facts, watch lists.
- Drafts and their statuses; activities; meetings.
- The lead-flow steps a person sees (review, approved, first message, waiting, replied, meeting, quote, closed).
- The redesigned screens and components. Their data comes from a different shape; their layout stays.

## How it is done

1. One forward migration (`supabase/migrations/20261209000008_simplify.sql`) creates the new shape, moves every row,
   re-creates the rules, policies, audit triggers and live-update list for the new tables, and drops the old tables.
   It is rehearsed on an in-process copy with data in the old shape before it touches the project, and the row counts
   are compared before and after.
2. The import tool writes the new shape directly, so a fresh copy from the old app's file stays possible until the
   old app is switched off.
3. `packages/domain`: the status and stage lists and the lead-flow input follow the new record.
4. `apps/web`: the data layer and the screens already built (Today, lead flow, companies, company, lead page) are
   moved to the new shape. `/deals/:id` redirects to `/leads/:id`; there is one page for a lead.
5. `docs/GLOSSARY.md`, `docs/rule-inventory.md` and `docs/REWRITE_PLAN.md` section 5 are updated: "deal" and
   "lead card" become "lead"; rule homes that named dropped tables are re-pointed.

Order: 1–3 are built first and applied to the project only when the two screen builders have finished, so nobody
builds on a moving base. Then 4, then 5.

## As built

Migration `20261209000008_simplify.sql` differs from the proposal above in these points:

- **Owner of a lead.** When a lead card and its deal had different owners, the lead takes the deal's owner (the person
  working it).
- **`contacts.department` is optional until a contact is confirmed.** A suggested or dismissed contact may have none; a
  constraint requires it for `status = 'confirmed'`.
- **Who decided a suggestion, and when, is in the audit log**, not in columns. The old decisions were written there as
  status changes of the contact, with the old time and person.
- **Company figures.** Where a company already had a size or revenue range and its old single figure lay outside that
  range, the range was kept and the single figure was appended to the company's notes. Where the HQ country differed from
  `country`, the HQ country was kept in `country` and the old `country` was appended to the notes.
- **Agents can no longer add other names or markets to an existing company.** These were rows an agent could insert;
  they are now columns of `companies`, which an agent cannot update. An agent can still set them when it adds a new
  company.
- **`tasks.assignee_id` is required.** Every task belongs to a listed person; the migration stops if a typed assignee does
  not match exactly one person.

Live counts after applying:

| What | Count |
|---|---|
| Tables | 20 |
| Leads | 35: 21 open (18 in approach, 1 in meeting, 2 in quote), 9 lost, 4 to review, 1 rejected |
| Contacts | 20: 18 confirmed, 2 suggested |
| Exclusions | 31 |

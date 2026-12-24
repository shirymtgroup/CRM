# Glossary

The vocabulary of the rebuilt YMT CRM. One concept, one word, the same in the screens, the code and the database
(`docs/REWRITE_PLAN.md` section 5). A new concept is added here before it is added to the code.

"Old name" is the name in the old code (`server/`, `client/`, `shared/`). Empty means the name did not change. Where the
first schema of the rewrite (before `docs/SCHEMA_SIMPLIFICATION.md`) used another name, that name is noted too.
Screen labels in Hebrew and English are added to this file when the translation files are ported.

## People and access

| Term (code name) | Meaning | Old name |
|---|---|---|
| Person (`profiles`) | Someone on the allow-list who may sign in with Google. Every person has full access for now. | `users` |
| Allow-list | The e-mail addresses in `profiles`. Anyone else is refused at sign-in. | usernames and passwords |
| Agent | A person's own Claude, connected to the CRM through the MCP server. It only adds and proposes. | (new; "agent" used to mean a mandate) |
| `via_agent` | Mark on a row that an agent wrote it. | (new) |
| Audit log (`audit_log`) | Who changed what and when. Written by the database. | `audit_log`, written by route code |
| Setting (`settings`) | One key and its value: outreach rules, follow-up limits, stale days. Changed only through `save_outreach_settings`. | `settings` |
| Member (`private.is_member()`) | The caller is on the allow-list: a person or that person's agent. Members read every table. | (new) |
| Signed-in person (`private.is_person()`, `private.require_person()`) | A member who is not an agent. Only a person decides, approves, sends, moves and changes settings. | (new) |
| Access policy | A row-level security rule on a table: who may read and write it directly. The full matrix is `supabase/tests/policies.test.mjs`. | route checks (`requireAuth`, `requireAdmin`) |
| Gate (gate function) | A database function the app and the MCP server call for a change that has rules (`decide_lead`, `submit_lead`, `approve_draft`, `schedule_meeting` …). Where a gate exists, the table has no direct write policy for that change. | route handlers |
| SECURITY DEFINER | A gate that writes as the database owner, past the policies, after checking the caller itself. Each one is listed with its reason in `supabase/tests/policies.test.mjs`. | (new) |

## Companies and people at them

| Term (code name) | Meaning | Old name |
|---|---|---|
| Company (`companies`) | An organisation YMT knows. `origin` says who added it: `manual` or `research`. `country` is the HQ country. | (`country` and `hq_country` were two columns) |
| Other name (`companies.other_names`) | Hebrew name, former name or group name of a company. Used to find duplicates. | first rewrite schema: table `company_aliases` |
| Kind (`companies.kind`) | `company`, or `fund`: an investment fund, a family office or another investor. "Company or fund" on screen. Not the relationship (client or prospect), which is `is_client`. | (new; was only told by the sector text) |
| Name key (`name_key`; `companies.name_keys`) | A name in lower case without legal suffixes or punctuation. Two names with the same key are the same company. `companies.name_keys` holds the key of the name and of each other name, kept by the database. | `normalizeName()` |
| Domain | The registrable part of a website (`example.co.il`). The first duplicate key. | `normalizeDomain()` |
| Registry number | Israeli company number or other registry id, digits only. The second duplicate key. | |
| Size band | micro, small, medium, large, enterprise, unknown or spans_multiple. Computed from the employee or revenue range (`employees_min`/`max`, `revenue_usd_min`/`max`; one known figure is min = max). | `employeeBand()`, `revenueBand()` |
| Market status (`companies.markets`) | Where a company stands in one target market (india, japan, thailand_vietnam, china), and how well it fits. One entry per market. | first rewrite schema: table `company_markets` |
| Contact (`contacts`) | A person at a company. Status `confirmed` (the default), `suggested` or `dismissed`. Only a confirmed contact can be written to. | |
| Role check | A person confirmed the contact's current role against a public source. Stored as `verified`, `verified_source`, `verified_at`. Counts for 30 days. | "verified" |
| General route | A way to reach a company when no person has one: general e-mail, switchboard, LinkedIn page, contact page. | |
| Reapproach (`companies.reapproach`) | "Approach again?" after the company's lead was closed: `approach`, `check_first`, `do_not_approach`, or empty (not decided). | tracker sheet column |
| Original disqualification (`companies.original_disqualification`) | Why the company was first left out, as the team wrote it. Free text, at most 500 characters. | tracker sheet column |
| Search template codes (`companies.search_template_codes`) | The codes of the search templates (SH1, SH3 …) the company is worked under; "mandate" on screen. A code need not name a template in the CRM. | tracker sheet "mandate" |

## Research

| Term (code name) | Meaning | Old name |
|---|---|---|
| Search template (`search_templates`) | The saved criteria of a search: target countries, needs, size, sectors, instructions. | `mandates` ("agents" on screen) |
| Template version (`search_template_versions`) | One immutable set of criteria. Every change makes a new version. | `mandate_versions` |
| Search session (`search_sessions`) | One sitting in which an agent searched for one template. | `research_runs` |
| Lead (`leads`) | One business initiative of one company, from review until it is won or lost. `origin = research`: found with evidence, which is required; `origin = manual`: made by hand, no evidence needed. Its status and stage are below. | `opportunities` plus the deal opened for it; first rewrite schema: "lead card" (`lead_cards`) and "deal" (`deals`) |
| Evidence source (`evidence_sources`) | A page or file used as evidence. Stored once per address. | `sources` |
| Evidence fact (`evidence_facts`) | One value about a company with the source that states it. | `facts` |
| Evidence check (`evidence_check`) | Whether the quoted sentence was found on the source page: unchecked, confirmed, not_confirmed, not_checkable. | (new; replaces "source came from the AI's own search") |
| Trigger | The dated event behind a lead: distributor_search, mou, market_office_or_hire, regulatory, trade_show, delegation, job_posting, statement, none. A job posting or distributor search can be marked still live or gone (`trigger_live`, `set_trigger_live`); a gone one scores 0. | `trigger_kind` |
| Verdict | The agent's recommendation on a lead: match, weak, defer, no_match. Not a decision. | `verdict` (`JUDGE_VERDICTS`) |
| Flag | A warning on a lead: outside_preferred_size, weak_evidence, possible_duplicate, below_floor, lower_priority, rejected_before. | `OPPORTUNITY_FLAGS` |
| Unknowns | Facts no source states. Listed on the lead as missing. | `unknowns` |
| Score and tier | 0–100 from five parts (subsector, trigger, decision maker, service, evidence). Tier A from 80, B from 65, else C. Computed when read. | |
| Suggested contact (`contacts` with `status = 'suggested'`) | A decision maker an agent found, with the source and quote that name them. A person confirms it (status `confirmed`, department required; it becomes verified from its source, and is refused when the company already has a confirmed contact of that name) or dismisses it (status `dismissed`, with a reason). The status never changes again. An agent may add only suggested contacts. | `contact_proposals`; first rewrite schema: table `suggested_contacts` |
| Skipped company (`search_sessions.skipped`) | A company a search looked at and left out, with the reason. Kept as a list on its session. | `run_drops`; first rewrite schema: table `skipped_companies` |
| Skip reason | shepha_exclusion, excluded, no_israeli_connection, no_export, already_established, below_floor, below_minimum, not_a_match, stale, unverifiable_source, invalid_result, duplicate, other. | `DROP_REASONS` (`ymt_blocked` is now `excluded`) |
| Watch list (`watch_lists`, `watch_list_entries`) | An imported list of companies. A session can work through it instead of the open web. | |
| Watch-list check (`watch_list_entries.checks`) | When a listed company was last checked for a template, per template. Sets the rotation order. | `watch_checks`; first rewrite schema: table `watch_list_checks` |
| Exclusion list (`exclusions`) | Everything YMT must not touch, one list. Each entry has a `kind`: `company`, `shepha`, or one of the do-not-contact kinds `email`, `phone`, `linkedin`, `domain`. | three lists, see the next rows |
| Excluded company (`exclusions`, kind `company`) | A company no search may suggest again. Matched by company, domain or name key. One entry per linked company. | `blocked_companies` ("Don't suggest"); first rewrite schema: `excluded_companies` |
| SHEPHA exclusion (`exclusions`, kind `shepha`) | A company on SHEPHA's own list. A match disqualifies it. | first rewrite schema: `shepha_exclusions` |
| Offering (`offerings`) | One line of the catalogue (IL-* YMT Consulting, GL-* Development Partnerships) with status ready, in_build, in_review or not_offered. | `services` |
| Originator | Who brought the lead: `agent:<code>`, `staff:<name>`, `partner:<name>`, `referral:<name>`, `web:<name>`. | |

## Outreach

| Term (code name) | Meaning | Old name |
|---|---|---|
| Draft (`drafts`) | A drafted message with a status. Nothing is sent by the system. Addressed only to a confirmed contact. | `approvals` |
| Draft kind | `first_approach` or `approach_followup`. | `APPROVAL_KINDS` (the other kinds are dropped) |
| Draft status | pending → approved → sent, or pending → rejected. | `APPROVAL_STATUSES` |
| First approach | The first message to one person, written from an open (accepted) lead. One per person. | |
| Follow-up | A later message to a person who did not answer. Capped by `max_followups` (at most 3). Counted from the sent drafts. | `approach_followup`; also the older `followup_email` |
| Unsolicited kinds (`UNSOLICITED_KINDS`) | Message kinds the legal gate applies to: first approach and follow-up. | `COLD_KINDS` |
| Outreach rules | Cleared countries and the opt-out sentence in each language. Kept in `settings`. | |
| Cleared country | A country where unsolicited outreach is allowed. Israel by default. | `outreach_cleared_countries` |
| Opt-out sentence | The sentence every unsolicited message must keep. | `outreach_optout_he`, `outreach_optout_en` |
| Advertisement mark | The word "פרסומת" at the start of a message to a recipient in Israel (e-mail subject, WhatsApp text). | `ADVERTISEMENT_MARK` |
| Opt-out | A contact asked not to be contacted (`opted_out_at`). Blocks every channel. | |
| Do-not-contact entry (`exclusions`, kind `email`, `phone`, `linkedin` or `domain`) | A blocked address, normalised, in `value`. A domain blocks everyone at it. One entry per kind and value. | `suppressions`; first rewrite schema: `do_not_contact_entries` |
| Message template (`message_templates`) | The text a follow-up starts from, one per language. | `templates` of kind `followup_email` |

## CRM

| Term (code name) | Meaning | Old name |
|---|---|---|
| Deal model (`leads.deal_model`) | commission, brokerage_fee, future_orders_pct, retainer. Set when a lead is accepted: the search template's default, else retainer. | the deal's model |
| Activity (`activities`) | One entry on a company's timeline: phone, email, linkedin, whatsapp, meeting, note; outbound, inbound or internal. May point at a lead. | `interactions` |
| Meeting (`meetings`) | A scheduled talk with its summary and decisions. Status: scheduled, done, cancelled. May point at a lead. Written only through `schedule_meeting`, `change_meeting`, `cancel_meeting` and `complete_meeting`. | |
| Call tool (`call_tools`) | One HTML page: the live presentation and what to say at each slide. Uploaded, never in the repository, which is public. The newest version is in use. | |
| Call preparation (`call_preps`) | A call prepared in the call tool for one company, with the answers written in it. | |
| Task (`tasks`) | Something to do, for a listed person (`assignee_id`), with an optional due date and an optional lead. Many are marked done at once with `complete_tasks`. | (the assignee was a typed name, `assignee`) |
| Client commitment | A task the client owes, not YMT. Left out of "my tasks". | `is_client_commitment` |
| Stale lead | An open lead with no activity for `stale_days` days or more (14 unless Settings › Outreach says otherwise). "Gone quiet" on screen. | stale deal |
| Win rate | Won leads ÷ all leads closed (won or lost), over this month and the eleven before it. Not shown below ten closed leads. | |
| Open value | The expected values (`expected_value_usd`) of the open leads, added up. Revenue is what won leads brought in (`actual_revenue_usd`). | pipeline value |
| Current lead | The lead the companies board reads for a company: its newest open lead, else its newest lead (`currentLead`). | (new) |
| Approach step (`leads.approach_step`) | How far the first approach got while the lead is open at stage `approach`: `not_started`, `invite_sent` (LinkedIn connection request), `invite_accepted`, `linkedin_sent` (LinkedIn message), `email_sent`, `reminder_sent`. Empty reads as `not_started`. | tracker sheet status |
| Board status | What the companies board shows for a company, the status of the tracker sheet. Computed, see below. Set with `set_tracker_status`. | tracker sheet status |

Workflows (ordered lists of deal stages, `workflows`) are gone: the three stages below are a fixed list.

## The three status ideas

They are different things. Do not mix them.

The board status of a company (`boardStatus`, `packages/domain/src/tracker.ts`) is not a fourth one: it is computed
from the status, stage, close reason and approach step of the company's current lead, never stored. The eleven statuses a
person picks are not_started, invite_sent, invite_accepted, linkedin_sent, email_sent, reminder_sent, meeting, proposal, not_interested, no_answer,
not_relevant; the board also shows no_lead, in_review, deferred, rejected, won and closed_other.

### 1. Status of a lead (`leads.status`)

Stored. Only a person changes it. One status for the whole life of a lead. Old name: `OPPORTUNITY_STATUSES`
(`shared/enums.js`) together with the deal status.

| Value | Meaning | Was |
|---|---|---|
| `needs_review` | Waiting for its owner's decision. Also every imported lead. | card `draft`, `needs_review` |
| `manual_assignment` | No owner yet. | same |
| `verify` | The reviewer wants something checked first. A task is created. | same |
| `deferred` | Fits, but not now. Comes back on `defer_until` (90 days by default). A task is created. | same |
| `rejected` | Not relevant. The company joins the exclusion list (kind `company`). | same |
| `open` | Accepted and being worked. Has a stage and a deal model. | card `accepted` + deal `open` |
| `won` | Closed as won. | card `accepted` + deal `won` |
| `lost` | Closed as lost, with a close reason: no_answer, not_interested, not_relevant, other. | card `accepted` + deal `lost` |

Waiting for a decision: `needs_review`, `manual_assignment`. Can be decided: `needs_review`, `manual_assignment`,
`verify`, `deferred` (`decide_lead`). Decisions: accept (→ `open`), verify, defer, reject. Reject reasons: duplicate,
wrong_buyer, wrong_market, no_current_initiative, no_israeli_connection, other. Closing is `close_lead`, reopening a
closed lead is `reopen_lead`.

### 2. Lead-flow step (`lead_flow_step`)

Not stored. Computed from the lead, its drafts, its meetings and a recorded reply. Old name: journey (`JOURNEY_STAGES`,
`server/src/research/journey.js`). A rejected or deferred lead has no step.

| Value | Meaning |
|---|---|
| `review` | Status is needs_review, manual_assignment or verify. |
| `approved` | Open, no message written yet. |
| `message` | A first message is pending or approved, nothing sent yet. |
| `waiting` | A message was sent, no reply yet. |
| `replied` | The person answered. |
| `meeting` | A meeting exists, or the stage is `meeting`. |
| `quote` | The stage is `quote`. |
| `closed` | The lead is won or lost. |

Each step has one next action: decide, assign, pick_contact, find_route, draft_message, send, wait, followup, answer,
schedule, meeting_upcoming, summarize, close, done. All except wait, meeting_upcoming and done wait on the owner
("needs you").

### 3. Stage (`leads.stage`)

Stored. A person sets it by hand while the lead is open; it is kept when the lead is closed. Empty until the lead is
accepted, which sets `approach`. A stage change is written to the company's timeline.

| Value | Was (`PIPELINE_STAGES` of the old deals) |
|---|---|
| `approach` | research, outreach |
| `meeting` | call, meeting |
| `quote` | proposal, contract |

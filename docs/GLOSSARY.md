# Glossary

The vocabulary of the rebuilt YMT CRM. One concept, one word, the same in the screens, the code and the database
(`docs/REWRITE_PLAN.md` section 5). A new concept is added here before it is added to the code.

"Old name" is the name in the old code (`server/`, `client/`, `shared/`). Empty means the name did not change.
Screen labels in Hebrew and English are added to this file when the translation files are ported.

## People and access

| Term (code name) | Meaning | Old name |
|---|---|---|
| Person (`profiles`) | Someone on the allow-list who may sign in with Google. Every person has full access for now. | `users` |
| Allow-list | The e-mail addresses in `profiles`. Anyone else is refused at sign-in. | usernames and passwords |
| Agent | A person's own Claude, connected to the CRM through the MCP server. It only adds and proposes. | (new; "agent" used to mean a mandate) |
| `via_agent` | Mark on a row that an agent wrote it. | (new) |
| Audit log (`audit_log`) | Who changed what and when. Written by the database. | `audit_log`, written by route code |
| Setting (`settings`) | One key and its value: outreach rules, follow-up limits, stale days. | `settings` |

## Companies and people at them

| Term (code name) | Meaning | Old name |
|---|---|---|
| Company (`companies`) | An organisation YMT knows. `origin` says who added it: `manual` or `research`. | |
| Other name (`company_aliases`) | Hebrew name, former name or group name of a company. Used to find duplicates. | |
| Name key (`name_key`) | A name in lower case without legal suffixes or punctuation. Two names with the same key are the same company. | `normalizeName()` |
| Domain | The registrable part of a website (`example.co.il`). The first duplicate key. | `normalizeDomain()` |
| Registry number | Israeli company number or other registry id, digits only. The second duplicate key. | |
| Size band | micro, small, medium, large, enterprise, unknown or spans_multiple. Computed from employees or revenue. | `employeeBand()`, `revenueBand()` |
| Market status (`company_markets`) | Where a company stands in one target market (india, japan, thailand_vietnam, china), and how well it fits. | |
| Contact (`contacts`) | A person at a company. | |
| Role check | A person confirmed the contact's current role against a public source. Stored as `verified`, `verified_source`, `verified_at`. Counts for 30 days. | "verified" |
| General route | A way to reach a company when no person has one: general e-mail, switchboard, LinkedIn page, contact page. | |

## Research

| Term (code name) | Meaning | Old name |
|---|---|---|
| Search template (`search_templates`) | The saved criteria of a search: target countries, needs, size, sectors, instructions. | `mandates` ("agents" on screen) |
| Template version (`search_template_versions`) | One immutable set of criteria. Every change makes a new version. | `mandate_versions` |
| Search session (`search_sessions`) | One sitting in which an agent searched for one template. | `research_runs` |
| Lead card (`lead_cards`) | One business initiative of one company, with its evidence. What a person reviews. | `opportunities` |
| Evidence source (`evidence_sources`) | A page or file used as evidence. Stored once per address. | `sources` |
| Evidence fact (`evidence_facts`) | One value about a company with the source that states it. | `facts` |
| Evidence check (`evidence_check`) | Whether the quoted sentence was found on the source page: unchecked, confirmed, not_confirmed, not_checkable. | (new; replaces "source came from the AI's own search") |
| Trigger | The dated event behind a card: distributor_search, mou, market_office_or_hire, regulatory, trade_show, delegation, job_posting, statement, none. | `trigger_kind` |
| Verdict | The agent's recommendation on a card: match, weak, defer, no_match. Not a decision. | `verdict` (`JUDGE_VERDICTS`) |
| Flag | A warning on a card: outside_preferred_size, weak_evidence, possible_duplicate, below_floor, lower_priority, rejected_before. | `OPPORTUNITY_FLAGS` |
| Unknowns | Facts no source states. Listed on the card as missing. | `unknowns` |
| Score and tier | 0–100 from five parts (subsector, trigger, decision maker, service, evidence). Tier A from 80, B from 65, else C. Computed when read. | |
| Suggested contact (`suggested_contacts`) | A decision maker an agent found. Becomes a contact only when a person confirms. | `contact_proposals` |
| Skipped company (`skipped_companies`) | A company a search looked at and left out, with the reason. | `run_drops` |
| Skip reason | shepha_exclusion, excluded, no_israeli_connection, no_export, already_established, below_floor, below_minimum, not_a_match, stale, unverifiable_source, invalid_result, duplicate, other. | `DROP_REASONS` (`ymt_blocked` is now `excluded`) |
| Watch list (`watch_lists`, `watch_list_entries`) | An imported list of companies. A session can work through it instead of the open web. | |
| Watch-list check (`watch_list_checks`) | When a listed company was last checked for a template. Sets the rotation order. | `watch_checks` |
| Excluded company (`excluded_companies`) | A company no search may suggest again. Matched by company, domain or name key. | `blocked_companies` ("Don't suggest") |
| SHEPHA exclusion (`shepha_exclusions`) | A company on SHEPHA's own list. A match disqualifies it. | |
| Offering (`offerings`) | One line of the catalogue (IL-* YMT Consulting, GL-* Development Partnerships) with status ready, in_build, in_review or not_offered. | `services` |
| Originator | Who brought the lead: `agent:<code>`, `staff:<name>`, `partner:<name>`, `referral:<name>`, `web:<name>`. | |

## Outreach

| Term (code name) | Meaning | Old name |
|---|---|---|
| Draft (`drafts`) | A drafted message with a status. Nothing is sent by the system. | `approvals` |
| Draft kind | `first_approach` or `approach_followup`. | `APPROVAL_KINDS` (the other kinds are dropped) |
| Draft status | pending → approved → sent, or pending → rejected. | `APPROVAL_STATUSES` |
| First approach | The first message to one person, written from an accepted lead card. One per person. | |
| Follow-up | A later message to a person who did not answer. Capped by `max_followups` (at most 3). | `approach_followup`; also the older `followup_email` |
| Unsolicited kinds (`UNSOLICITED_KINDS`) | Message kinds the legal gate applies to: first approach and follow-up. | `COLD_KINDS` |
| Outreach rules | Cleared countries and the opt-out sentence in each language. Kept in `settings`. | |
| Cleared country | A country where unsolicited outreach is allowed. Israel by default. | `outreach_cleared_countries` |
| Opt-out sentence | The sentence every unsolicited message must keep. | `outreach_optout_he`, `outreach_optout_en` |
| Advertisement mark | The word "פרסומת" at the start of a message to a recipient in Israel (e-mail subject, WhatsApp text). | `ADVERTISEMENT_MARK` |
| Opt-out | A contact asked not to be contacted (`opted_out_at`). Blocks every channel. | |
| Do-not-contact entry (`do_not_contact_entries`) | A blocked e-mail, phone, LinkedIn profile or domain. A domain blocks everyone at it. | `suppressions` |
| Message template (`message_templates`) | The text a follow-up starts from, one per language. | `templates` of kind `followup_email` |

## CRM

| Term (code name) | Meaning | Old name |
|---|---|---|
| Deal (`deals`) | One piece of business with a company. A lead card has at most one deal. | |
| Deal model | commission, brokerage_fee, future_orders_pct, retainer. | |
| Workflow (`workflows`) | An ordered list of deal stages a deal moves through. | |
| Activity (`activities`) | One entry on a company's timeline: phone, email, linkedin, whatsapp, meeting, note; outbound, inbound or internal. | `interactions` |
| Meeting (`meetings`) | A scheduled talk with its summary and decisions. Status: scheduled, done, cancelled. | |
| Task (`tasks`) | Something to do, with an assignee (free text) and a due date. | |
| Client commitment | A task the client owes, not YMT. Left out of "my tasks". | `is_client_commitment` |
| Stale deal | An open deal with no activity for more than `stale_days`. | |

## The three status ideas

They are different things. Do not mix them.

### 1. Review status of a lead card (`lead_cards.status`)

Stored. Only a person changes it. Old name: `OPPORTUNITY_STATUSES` (`shared/enums.js`).

| Value | Meaning |
|---|---|
| `draft` | New card, waiting for its owner's review. |
| `needs_review` | Waiting for review, with a doubt (for example the Israeli connection is indirect). Also every imported card. |
| `manual_assignment` | No owner yet. Someone must assign it before it can be decided. |
| `accepted` | Approved. It has a deal and is on the board. |
| `verify` | The reviewer wants something checked first. A task is created. |
| `deferred` | Fits, but not now. Comes back on `defer_until` (90 days by default). |
| `rejected` | Not relevant. The company joins the excluded companies. |

Waiting for a decision: `draft`, `needs_review`, `manual_assignment`. Can be decided: `draft`, `needs_review`, `verify`, `deferred`.
Decisions: accept, verify, defer, reject. Reject reasons: duplicate, wrong_buyer, wrong_market, no_current_initiative,
no_israeli_connection, other.

### 2. Lead-flow step (`lead_flow_step`)

Not stored. Computed from the card, its drafts, meetings and deal. Old name: journey (`JOURNEY_STAGES`,
`server/src/research/journey.js`). A rejected or deferred card has no step.

| Value | Meaning |
|---|---|
| `review` | Review status is draft, needs_review, manual_assignment or verify. |
| `approved` | Accepted, no message written yet. |
| `message` | A first message is pending or approved, nothing sent yet. |
| `waiting` | A message was sent, no reply yet. |
| `replied` | The person answered. |
| `meeting` | A meeting exists, or the deal stage is call or meeting. |
| `quote` | The deal stage is proposal or contract. |
| `closed` | The deal is won or lost. |

Each step has one next action: decide, assign, pick_contact, find_route, draft_message, send, wait, followup, answer,
schedule, meeting_upcoming, summarize, close, done. All except wait, meeting_upcoming and done wait on the owner
("needs you").

### 3. Deal stage (`deals.stage`)

Stored. A person moves it. Allowed values (`PIPELINE_STAGES`): research, outreach, call, meeting, proposal, contract.
A workflow uses a subset, always in this order. Separate from it, the deal status is open, won or lost; a lost deal
has a close reason: no_answer, not_interested, not_relevant, other.

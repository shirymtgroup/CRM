# Rule inventory

Every business rule the old server enforces, so the rewrite can be checked against it (`docs/REWRITE_PLAN.md` section 9).
Built from the old code on 2026-12-09, not from the README. Where the code and its comments disagree, the code is described.

How to read it:

- **Old code**: paths are under `server/src/` unless they start with `shared/`. `fn()` names the function; `:n` is a line.
- **New home**: one of the homes of plan section 3 – *database constraint*, *database gate function*, *access policy*,
  *database trigger*, *packages/domain*, *UI only*. "(exists)" means the step-0 migrations already hold it.
- **Done**: tick when the rule is ported and a test proves it. Write the test name next to the tick.
- Names: old names are used when describing old code. New names are in `docs/GLOSSARY.md`.
- "Ambiguous" in a rule means the old behaviour is unclear or looks unintended. Decide before porting.

Left out on purpose (plan section 1 and `docs/COMING_SOON.md`): AI calls, AI budget and the worker queue; weekly
scheduled runs; Gmail; Google Calendar; Apollo and Lusha; documents and signatures; share links; the discovery form;
replies, reply classification and approved answers; calibration; suppliers; the old trigger log; company brief and
template outreach e-mail; the old dashboard and Inbox; passwords and sessions (replaced by Sign in with Google).
Where a kept rule touches one of these, the entry says so.

Roles (admin and member) are postponed, so "admin only" rules are listed once, in section 8, and not repeated as work
for the first version.

---

## 1. Companies and duplicates

### Input and visibility

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-CO-01 | Every write is checked against a field list: unknown fields are refused, text is trimmed, empty optional values become null. Default limits: 300 characters for a short text, 20,000 for a long one, 2,000 for a URL. | `validate.js` `parseBody()` | packages/domain | [ ] |
| R-CO-02 | A URL must be http or https. An e-mail must match `x@y.z`. A date is `YYYY-MM-DD`. A date-time is stored in UTC. | `validate.js` `CONVERTERS` | packages/domain | [ ] |
| R-CO-03 | A company needs name (≤200), industry (≤120) and country (≤80). Website is a URL. Employee count and revenue are whole numbers ≥ 0. Notes ≤ 5,000. | `routes/companies.js` `COMPANY_SPEC` | packages/domain + database constraint | [ ] |
| R-CO-04 | A company made by hand gets `origin = manual` and `is_client = false` unless stated. | `routes/companies.js` POST `/companies`; `schema.sql` default | database constraint (default exists) | [ ] |
| R-CO-05 | A company created by research shows in company lists, the industry list and the global search only after one of its cards is accepted. Hand-made companies always show. | `research/visibility.js` `visibleCompanySql()`; used in `routes/companies.js`, `routes/inbox.js` `/search` | UI only (one database view for the lists) | [ ] |
| R-CO-06 | Editing a company sets `updated_at`. | `routes/companies.js` PATCH | database trigger (exists) | [x] simplify.test.mjs "the move itself is not audited; auditing, marks and the rules are back on afterwards" |
| R-CO-07 | Deleting a company deletes its contacts, cards, deals, drafts, activities, meetings, tasks, other names, facts and market rows. Admin only. | `routes/companies.js` DELETE; `schema.sql` `ON DELETE CASCADE` | database constraint (cascade exists) + access policy | [ ] |
| R-CO-08 | From the board, a person can delete the companies of up to 100 chosen cards. Allowed for an admin, or when the person owns every card of each company. All or nothing. | `routes/research.js` POST `/opportunities/delete-companies` | database gate function | [ ] |
| R-CO-09 | Global search needs at least 2 characters and returns at most 8 companies, 8 contacts and 8 open deals. Contact search returns at most 20. | `routes/inbox.js` `/search`; `routes/companies.js` GET `/contacts` | UI only | [ ] |

### Duplicate detection

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-CO-10 | The domain of a website is its registrable part: lower case, no `www.`, last two labels, or last three when the top level has two letters and the label before it is one of co, com, org, net, ac, gov, muni, edu, ltd, plc, or, ne, go. Empty or unparseable gives null. | `research/classification.js` `normalizeDomain()` | packages/domain | [ ] |
| R-CO-11 | The name key is the name in lower case, without `בע"מ`, without `(demo)`, without legal suffixes (ltd, limited, inc, incorporated, corp, corporation, llc, plc, gmbh, co, company, group, holdings, bm, b.m), with every run of non-letters and non-digits turned into one space. | `classification.js` `normalizeName()` | packages/domain | [ ] |
| R-CO-12 | A registry number is compared by digits only. Fewer than 6 digits counts as no number. | `classification.js` `normalizeRegistry()` | packages/domain | [ ] |
| R-CO-13 | A source URL is stored without its fragment, with a lower-case host and without a trailing slash (except the root). One row per URL; the first title, date and kind are kept. | `classification.js` `normalizeUrl()`; `research/runner.js` `upsertSource()` | packages/domain + database constraint (unique exists) | [ ] |
| R-CO-14 | An existing company is found by, in this order: same domain; same registry number; same name key (the company's name or one of its other names) **and** the same HQ country. The HQ country of a stored company is `hq_country`, else `country`. Country compare ignores case. | `classification.js` `findExistingCompany()` | database gate function (uses packages/domain keys) | [ ] |
| R-CO-15 | Before a company is classified, the name match assumes HQ country "Israel". After, it uses the found HQ country, else "Israel". Ambiguous: a foreign company with the same name as an Israeli one is not matched by name. | `runner.js` `processCandidate()` :295, :311 | database gate function | [ ] |
| R-CO-16 | Other names are unique per company by name key. A name with an empty key is not stored. | `runner.js` `saveAliases()`; `schema.sql` `company_aliases` | database trigger (`companies.name_keys`: one key per name, empty keys left out; exists) | [ ] |
| R-CO-17 | Research and file import never overwrite a filled company field. They fill only fields that are null or an empty list. | `runner.js` `saveCompany()`; `research/importCards.js` `saveCompany()` | database gate function | [ ] |
| R-CO-18 | A company new from research gets: name = the classified entity name, else the found name; industry = subsector, else sector, else "unknown"; country = HQ country, else "unknown"; `employee_count` and `annual_revenue_usd` only when min equals max; `origin = research`. | `runner.js` `saveCompany()` | database gate function | [ ] |
| R-CO-19 | Merge moves a research-only duplicate into another company. Refused when: same company; the source was not created by research; the source has contacts, deals, activities, drafts, meetings or tasks. Cards move; a card whose evidence source the target already has is deleted; facts move; the source company is deleted. Admin only. Ambiguous: other names and market rows of the source are not moved, they are deleted with it. | `routes/research.js` POST `/companies/:id/merge` | database gate function | [ ] |

### Size bands and markets

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-CO-20 | Employee bands (upper limit included): micro 1–9, small 10–49, medium 50–249, large 250–999, enterprise 1,000+. | `shared/enums.js` `EMPLOYEE_BANDS`; `classification.js` `employeeBand()` | packages/domain | [ ] |
| R-CO-21 | Revenue bands in USD (upper limit not included): micro < 1M, small < 10M, medium < 100M, large < 500M, enterprise from 500M. | `shared/enums.js` `REVENUE_BANDS`; `classification.js` `revenueBand()` | packages/domain | [ ] |
| R-CO-22 | A band is computed from a range. One number is a range with min = max. Both missing gives `unknown`. A range that crosses a band limit gives `spans_multiple`. Min above max is an error. Ambiguous: 0 employees fits no band and throws. | `classification.js` `bandForRange()`, `bandOf()` | packages/domain | [ ] |
| R-CO-23 | A company has at most one row per market (india, japan, thailand_vietnam, china). A person can set status, fit, a note (≤300) and a source URL; the check date is set to now. | `routes/companies.js` PUT `/companies/:id/markets/:market`; `schema.sql` | database constraint (`companies.markets`: one entry per market, allowed values; exists) + packages/domain | [ ] |
| R-CO-24 | Research never replaces a known market status with "unknown". A status without a usable source is stored as "unknown"; the fit is kept. | `runner.js` `saveMarkets()`; `research/tasks.js` `parseClassification()` :380 | database gate function | [ ] |
| R-CO-25 | A target country maps to a market: India → india; Japan → japan; Thailand, Vietnam, Viet Nam → thailand_vietnam; China → china; anything else → none. | `research/spec.js` `marketOf()` | packages/domain | [ ] |

### Contacts

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-CO-30 | A contact needs a full name (≤120) and a department (sales, growth, asia_desk, management, other). Defaults: language `he`, not verified, no WhatsApp consent. Job title ≤120, phone ≤40, country ≤80, e-mail valid, LinkedIn a URL. | `routes/companies.js` `CONTACT_SPEC`, POST `/companies/:id/contacts` | packages/domain + database constraint | [ ] |
| R-CO-31 | A contact can be marked verified only with a source. The server sets who and when; the client cannot. | `routes/companies.js` `contactVerificationFields()` | database gate function | [x] crm.test.mjs "a contact is verified only with a source; the database sets who and when" |
| R-CO-32 | The verification date moves only when the verification is new or its source changed. Saving the form again does not count as a new role check. | `contactVerificationFields()` | database gate function | [x] crm.test.mjs "a contact is verified only with a source; the database sets who and when" |
| R-CO-33 | Un-verifying a contact clears who, when and the source. | `contactVerificationFields()` | database gate function | [x] crm.test.mjs "a contact is verified only with a source; the database sets who and when" |
| R-CO-34 | "Role checked today" needs a source (≤300). It sets verified, the source, who and now. | `routes/companies.js` POST `/contacts/:id/role-check` | database gate function | [x] crm.test.mjs "a contact is verified only with a source; the database sets who and when" |
| R-CO-35 | Any staff member can delete a contact. Its drafts, activities and meetings stay, without the contact link. | `routes/companies.js` DELETE `/contacts/:id`; `schema.sql` `ON DELETE SET NULL` | access policy + database constraint (exists) | [ ] |
| R-CO-36 | A contact can exist without a company (a person met before the company is known). | `schema.sql` `contacts.company_id` nullable; `routes/meetings.js` `resolveParticipants()` | database constraint (exists) | [ ] |

---

## 2. Research

### Search templates

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-TPL-01 | A template code is 2–12 capital letters or digits and is unique. | `routes/research.js` `MANDATE_CODE_RE`, POST `/mandates` | database constraint (unique exists; format check to add) | [ ] |
| R-TPL-02 | Required: name (≤120), at least one target country (≤20, each ≤100), accept rule (≤3,000), proposed service (≤300). | `routes/research.js` `CRITERIA_SPEC`; `shared/criteriaLimits.js` | packages/domain | [ ] |
| R-TPL-03 | List limits: false positives 50 × 500; search terms 60 × 300; exclusions 200 × 300; own needs 30 × 300; own sectors 30 × 200; instructions ≤20,000; offering codes ≤60. No empty list items. | `shared/criteriaLimits.js`; `validate.js` `list` | packages/domain | [ ] |
| R-TPL-04 | Need types and sectors must come from the fixed lists. Every offering code must exist in the catalogue. | `CRITERIA_SPEC`; `routes/research.js` `assertServiceCodes()` | packages/domain + database gate function | [ ] |
| R-TPL-05 | A template needs at least one need: a fixed need type or one in the team's own words. | `routes/research.js` `criteriaFrom()` | packages/domain | [ ] |
| R-TPL-06 | When own needs are given, need type `other` is added to the version. | `research/mandates.js` `createVersion()` :44 | database gate function | [ ] |
| R-TPL-07 | Employees min ≤ max and revenue min ≤ max. All four and the revenue floor are whole numbers ≥ 0. | `routes/research.js` `assertRanges()` | packages/domain + database constraint | [ ] |
| R-TPL-08 | Criteria are never edited. Each change writes a new version numbered last + 1, with a change note (required, ≤3,000), and makes it current. Version 1 has the note "Initial version". | `mandates.js` `createVersion()`, `createMandate()`; `routes/research.js` POST `/mandates/:id/versions` | database gate function; access policy (append-only exists) | [ ] |
| R-TPL-09 | A new template starts paused. | `mandates.js` `createMandate()` | database constraint (default exists) | [ ] |
| R-TPL-10 | An active template must have an owner. Checked on create and on every edit. The owner must be an active user. | `routes/research.js` POST and PATCH `/mandates` | database constraint | [ ] |
| R-TPL-11 | Default session size is 10–20 (default 10). Freshness is 7–1,095 days (default 183). Ambiguous: the new schema allows 1–20. | `routes/research.js` `MANDATE_FIELDS_SPEC`; `shared/enums.js` `MIN_RUN_BATCH`, `MAX_RUN_BATCH` | database constraint | [ ] |
| R-TPL-12 | Name, status, session size and freshness cannot be set to empty. | `routes/research.js` PATCH `/mandates/:id` :395 | database constraint (not null exists) | [ ] |
| R-TPL-13 | The default workflow must exist. The default deal model is one of the four deal models. Both may be empty. (The workflow part is moot: workflows are gone.) | `routes/research.js` PATCH `/mandates/:id` | database constraint (`search_templates.default_deal_model`, exists) | [ ] |
| R-TPL-14 | A template can be filled from an Excel sheet: column A the field name (Hebrew, English or code name; `*`, `:` and case ignored), column B the value. Lists are one item per line. Numbers accept `,`, `$`, spaces and `.0`. A field given twice, a number that is not a number and an unknown field with a value are reported with the row number. | `shared/agentSheet.js` `readAgentSheet()` | packages/domain | [ ] |

### Search sessions

In the old app the server ran the search. In the new one an agent does, and these rules move to the session tools
and the submit gate (plan section 9, guard 5).

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-SES-01 | A session records the template and the template version current when it started. Cards keep that version. | `routes/research.js` POST `/mandates/:id/runs` | database gate function (`start_search_session`) | [ ] |
| R-SES-02 | A template without an owner cannot be run. | POST `/mandates/:id/runs` :417 | database gate function | [ ] |
| R-SES-03 | Session size is 10–20 companies. Re-research of one card has size 1. | `routes/research.js` `RUN_SPEC`, `queueCardResearch()` | database constraint | [ ] |
| R-SES-04 | A watch list used for a session must exist and have at least one company. | `routes/research.js` `assertUsableWatchList()` | database gate function | [ ] |
| R-SES-05 | A watch-list session checks `min(max(size × 2, 5), 25)` companies. | `research/watchLists.js` `entriesPerRun()` | packages/domain | [ ] |
| R-SES-06 | It takes the companies this template checked longest ago, never-checked first, then by entry id. Entries whose domain or name key is on the excluded list are left out. | `watchLists.js` `pickEntries()`; `research/blocked.js` `ENTRY_NOT_BLOCKED_SQL` | database gate function | [ ] |
| R-SES-07 | When no listed company may be checked, the session fails with a message. | `runner.js` `executeRun()` :416 | database gate function | [ ] |
| R-SES-08 | Every picked company is marked as checked for this template, even when nothing was found, so the rotation moves on. | `watchLists.js` `recordChecks()`; `runner.js` :427 | database gate function | [ ] |
| R-SES-09 | In a watch-list session only listed companies count. A found company is matched to a listed one by domain, else by name key. One that is not listed is counted as filtered and not recorded as skipped. A listed website fills in when the finding has none. | `watchLists.js` `matchEntry()`; `runner.js` `processCandidates()` :372 | database gate function | [ ] |
| R-SES-10 | A session stops creating cards when it reached its size. | `runner.js` `processCandidates()` :363 | database gate function | [ ] |
| R-SES-11 | A company reported twice in one session is counted as a duplicate the second time and not checked again. | `runner.js` `processCandidates()` :370 | database gate function | [ ] |
| R-SES-12 | The session keeps counts: companies checked, candidates found, cards created, duplicates, filtered. | `runner.js` `executeRun()`, `finishRun()` | database gate function | [ ] |
| R-SES-13 | The search is told which companies to skip: every company in the CRM (newest 3,000, as "Name (domain)") and the excluded companies (newest 200). | `runner.js` `skippedCompanies()`; `blocked.js` `blockedNames()` | database gate function (answers `start_search_session` and `check_company`) | [ ] |
| R-SES-14 | The search accepts evidence published on or after today minus the template's freshness days. | `runner.js` `publishedAfterFor()` | packages/domain | [ ] |
| R-SES-15 | Re-research of one card is refused when: the company is excluded; the card has no template; the template has no version; a session for this card is already open. | `routes/research.js` `cardResearchProblem()` | database gate function | [ ] |
| R-SES-16 | Re-research updates the same card and never drops the company. New evidence replaces the old only when it belongs to the card's company, is not used by another card of that company and is not stale; then the live check is reset. Verdict, trigger, subsector fit and offering are replaced. `weak_evidence` is recomputed; other flags stay. Unknowns are the union. Ambiguous in the new design: an agent has no right to update a card. | `runner.js` `researchCard()`, `freshInitiative()` | database gate function | [ ] |
| R-SES-17 | For several cards at once (1–100), cards that cannot be researched are skipped with the reason; the rest are queued. | `routes/research.js` POST `/opportunities/research` | UI only | [ ] |

### Lead cards: the submit gate

The order below is the order the old runner checks. A company that fails is recorded as skipped with the reason.

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-CARD-01 | A finding must have: company name (≤200), source URL (http/https), source kind `web` or `job`, publication date (`YYYY-MM-DD`, not in the future), quote (≤1,000), target country (≤100), need type and relationship role from the lists, business need. Website (≤300) and source title (≤300) are optional. A bad finding is skipped as `invalid_result` with the message; the session goes on. | `research/tasks.js` `parseCandidate()`; `runner.js` `processCandidates()` :382 | packages/domain + database gate function | [ ] |
| R-CARD-02 | A business need longer than 500 characters is cut at a word and ends with "…". Quotes and sources are never cut; too long is invalid. | `tasks.js` `summaryText()` | packages/domain | [ ] |
| R-CARD-03 | The source URL must be one the AI provider's own search returned; else `unverifiable_source`. **Replaced** by the evidence check (plan section 6). | `runner.js` `processCandidates()` :376 | Supabase function `evidence-check` | [ ] |
| R-CARD-04 | Evidence published before today minus the template's freshness days is `stale`. The date is stored as the detail. | `research/assign.js` `isStale()`; `runner.js` :380 | database gate function (uses packages/domain) | [ ] |
| R-CARD-05 | A company on the SHEPHA list is skipped as `shepha_exclusion`. Checked first by name and website, and again after classification by entity name, website, registry number and other names. | `runner.js` `processCandidate()` :293, :306; `research/exclusions.js` `findExclusion()` | database gate function | [ ] |
| R-CARD-06 | An excluded company is skipped (old reason `ymt_blocked`, new `excluded`). Checked at the same two points, by domain and names. | `runner.js` :294, :307; `blocked.js` `findBlock()` | database gate function | [ ] |
| R-CARD-07 | A finding is a duplicate when the company already has a card with the same evidence URL, or an open card (draft, needs_review, manual_assignment, accepted, verify) for the same need type and target country (case ignored). It is counted, not recorded as skipped. Checked before and after classification. | `runner.js` `isKnownInitiative()` | database gate function | [ ] |
| R-CARD-08 | One card per company and evidence source. | `schema.sql` `UNIQUE (company_id, evidence_source_id)` | database constraint (exists) | [ ] |
| R-CARD-09 | Israeli connection `none` → skipped as `no_israeli_connection`. | `runner.js` `disqualify()` | database gate function | [ ] |
| R-CARD-10 | Export proof `none` → skipped as `no_export`. Checked after R-CARD-09. | `runner.js` `disqualify()` | database gate function | [ ] |
| R-CARD-11 | Status `established` or `main_market` in the card's target market → skipped as `already_established`. The detail is "market: status – note". | `runner.js` `disqualify()`, `targetMarketEntry()` | database gate function | [ ] |
| R-CARD-12 | Verdict `no_match` → skipped as `not_a_match`, with the reason as detail. | `runner.js` `processCandidate()` :316 | database gate function | [ ] |
| R-CARD-13 | The size gate applies to new companies only. A company already in the CRM passes whatever its size. | `runner.js` :317 | database gate function | [ ] |
| R-CARD-14 | Size gate, revenue known (max, else min): below the template's revenue minimum → `below_minimum`. Below the revenue floor → enters only with a strong trigger, flagged `below_floor`; else skipped as `below_floor`. | `runner.js` `sizeGate()` | database gate function (uses packages/domain) | [ ] |
| R-CARD-15 | Size gate, revenue unknown: employees (max, else min) below the template's employee minimum → `below_minimum`. A template without an employee minimum uses 10. Both unknown → passes. | `runner.js` `sizeGate()`, `MIN_EMPLOYEES_WITHOUT_RANGE` | database gate function | [ ] |
| R-CARD-16 | A strong trigger is one worth 20 points or more (distributor_search, mou, market_office_or_hire, regulatory, trade_show, delegation) with evidence at most 183 days old. | `research/score.js` `isStrongTrigger()` | packages/domain | [ ] |
| R-CARD-17 | Skip reasons are stored per session with company name, website, reason, detail and source URL. | `runner.js` `recordDrop()` | database gate function (`record_skipped_company`, appends to `search_sessions.skipped`) + database constraint (shape and reasons of `skipped`, exists) | [ ] |

### Lead cards: classification values and evidence

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-EVI-01 | A company value is kept only when a fact cites a source for that field. A value without one is dropped and its field is listed under unknowns. The entity name is the exception. | `tasks.js` `parseClassification()` `keep()` | database gate function | [ ] |
| R-EVI-02 | A fact is stored only when its field is a known company field and its source is allowed. Fact value ≤500, quote ≤1,000, entity covered ≤200. | `parseClassification()` :321 | database gate function | [ ] |
| R-EVI-03 | Israeli connection and export proof without a cited source are stored as `unknown`. | `parseClassification()` :357, :375 | database gate function | [ ] |
| R-EVI-04 | Employee numbers are kept only with a cited `employees` fact; revenue numbers, year, basis and original text only with a cited `revenue` fact. Min above max is invalid. | `parseClassification()` :341–373 | database gate function | [ ] |
| R-EVI-05 | Unknowns always list `employees`, `revenue` and `export_proof` when they are missing. No value appears twice. | `parseClassification()` :394 | packages/domain | [ ] |
| R-EVI-06 | At most one market entry per market is kept (the first). | `parseClassification()` :393 | database gate function | [ ] |
| R-EVI-07 | The verdict must be match, weak, defer or no_match; trigger kind and subsector fit from their lists; the offering code must be in the catalogue or empty. Reasons are cut at 600 (trigger strength 400, proposed service 300). | `tasks.js` `parseJudgement()` | packages/domain + database constraint | [ ] |
| R-EVI-08 | A new card stores originator `agent:<template code>`; proposed service = the finding's, else the template version's; unknowns = classification and verdict unknowns together. | `runner.js` `processCandidate()` :336 | database gate function | [ ] |
| R-EVI-09 | A job posting or distributor page counts only while it is live. A person marks it live or gone on the card; the time is stored. Other trigger kinds cannot be checked. | `routes/research.js` POST `/opportunities/:id/trigger-check`; `shared/enums.js` `LIVE_TRIGGER_KINDS` | database gate function | [ ] |

### Lead cards: routing and flags

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-ASG-01 | Israeli connection `unknown` → status `manual_assignment`, the session's template, no owner. | `research/assign.js` `assignOpportunity()` | packages/domain (called by the gate) | [ ] |
| R-ASG-02 | Israeli connection other than `hq_israel` or `israeli_unit` → status `needs_review`, the session's template, owner = that template's owner. | `assignOpportunity()`; `shared/enums.js` `ISRAEL_TARGET_CONNECTIONS` | packages/domain | [ ] |
| R-ASG-03 | Otherwise the card goes to the first template that covers its target country (case ignored) and need type: the session's template first (even when paused), then the other **active** templates in code order. | `assignOpportunity()`, `versionMatches()`; `mandates.js` `loadMandates()` | packages/domain | [ ] |
| R-ASG-04 | No template covers it → `manual_assignment`, no template, no owner. The template has no owner → `manual_assignment` with that template. Else → `draft` for the template's owner. | `assignOpportunity()` | packages/domain | [ ] |
| R-ASG-05 | Flag `weak_evidence`: the verdict is `weak`. | `assignOpportunity()` | packages/domain | [ ] |
| R-ASG-06 | Flag `outside_preferred_size`: known employees (max, else min) or revenue (max, else min) is outside the template's range. Unknown size is not "outside". Not set for R-ASG-01 and R-ASG-02 cards. | `assign.js` `outsidePreferredSize()` | packages/domain | [ ] |
| R-ASG-07 | Flag `possible_duplicate`: the company was matched to an existing one by name only. | `runner.js` `processCandidate()` :326 | database gate function | [ ] |
| R-ASG-08 | Flag `lower_priority`: the company has a distributor in the target market and the verdict is not `defer`. | `runner.js` :328 | database gate function | [ ] |
| R-ASG-09 | Flag `rejected_before`: the company already has a rejected card. | `runner.js` `hasRejection()` | database gate function | [ ] |
| R-ASG-10 | Admin can assign a card that waits for review (draft, needs_review, manual_assignment) to an active user, optionally to another template (the card takes that template's current version). `manual_assignment` becomes `draft`. Review time starts again. | `routes/research.js` POST `/opportunities/:id/assign` | database gate function | [ ] |
| R-ASG-11 | A person can add a card by hand. Needs: company id or name; role, target country, need type, business need (≤500), evidence URL, evidence date (not in the future), quote (≤1,000). Originator name is required for a partner or referral. The offering code must exist. | `routes/research.js` POST `/opportunities` | database gate function | [ ] |
| R-ASG-12 | For a hand-added card the company is found by R-CO-14 or created (industry "unknown", country "Israel", origin `research`). Source kind is `staff`. Same company and evidence → refused. Owner = the template's owner; without one → `manual_assignment`, else `draft`. Originator = `staff:<user>` or `<kind>:<name>`. | `routes/research.js` POST `/opportunities` | database gate function | [ ] |

### Scoring

Computed when read, never stored, because age and verification change with time.

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-SCO-01 | Score = subsector (max 25) + trigger (25) + decision maker (20) + offering (20) + evidence (10), minus deductions, rounded, never below 0. | `research/score.js` `computeScore()` | packages/domain | [ ] |
| R-SCO-02 | Subsector points: priority 25, shepha_sector 20, accepted_model 12, distributor_or_service 5, unknown or empty 0. | `score.js` `SUBSECTOR_POINTS` | packages/domain | [ ] |
| R-SCO-03 | Trigger points: distributor_search, mou, market_office_or_hire, regulatory 25; trade_show, delegation 20; job_posting 18; statement 10; none or empty 0. | `score.js` `TRIGGER_POINTS` | packages/domain | [ ] |
| R-SCO-04 | Trigger points are multiplied by age of the evidence date: up to 183 days × 1; up to 365 days × 0.5; older × 0. | `score.js` `triggerPoints()` | packages/domain | [ ] |
| R-SCO-05 | A trigger marked "gone" in the live check scores 0. Not checked yet counts as live. | `triggerPoints()` (`trigger_live === 0`) | packages/domain | [ ] |
| R-SCO-06 | People who count for decision-maker access: the card's suggested contacts that are not dismissed (verified on the day they were found; phone ignored), and the company's contacts that are verified, have a verification date and are not opted out. | `research/scoring.js` `peopleFor()` | packages/domain (input built by one query) | [ ] |
| R-SCO-07 | Decision-maker level: nobody → `none` 0; names but no e-mail, LinkedIn or phone → `named_no_route` 8; a route, none verified in the last 30 days → `route_unverified` 14; a route verified in the last 30 days → `verified_route` 20. Ambiguous: `general_route` (4 points) is defined but never given. | `score.js` `decisionMakerLevel()`, `DECISION_MAKER_POINTS` | packages/domain | [ ] |
| R-SCO-08 | Offering fit: no code or unknown code → `none` 0; a code that is not among the offerings of the card's template version → `other_mandate` 8; else by status: ready 20, in_build 12, in_review 12, not_offered 0. | `score.js` `serviceLevel()` | packages/domain | [ ] |
| R-SCO-09 | Evidence level: no facts → 0. `two_sources` 10 when at least one key fact (revenue, employees, israel_connection, export_proof) has facts and each key fact that has facts cites two different hosts. Else `primary_source` 7 when any fact comes from the company's own domain or gov.il, tase.co.il, maya.tase.co.il, export.gov.il, mca.gov.in, zaubacorp.com, bis.gov.in, cdsco.gov.in (subdomains count). Else `secondary_only` 4. | `score.js` `evidenceLevel()`, `isPrimary()` | packages/domain | [ ] |
| R-SCO-10 | Flag `lower_priority` takes 10 points off. | `score.js` `LOWER_PRIORITY_DEDUCTION` | packages/domain | [ ] |
| R-SCO-11 | Tier A from 80, B from 65, else C. `has_trigger` is true when trigger points are above 0. | `score.js` `tierOf()` | packages/domain | [ ] |
| R-SCO-12 | The review queue shows cards with a trigger first, then by score (high first), then by id. | `routes/research.js` `withScores()` | UI only (order in the queue view) | [ ] |

### Suggested contacts and general routes

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-SUG-01 | A suggested person needs a full name (≤120), a job title (≤150), a source URL and the quote that names them (≤600). At most 3 per search. A person without a usable source is skipped; the others stay. | `tasks.js` `parseContact()`, `MAX_CONTACTS`; `runner.js` `executeContactSearch()` | packages/domain + database constraint | [ ] |
| R-SUG-02 | An e-mail is kept only when it appears in the quote, is valid and is not a personal mailbox (gmail.com, googlemail.com, yahoo.com, hotmail.com, outlook.com, live.com, icloud.com, walla.co.il, walla.com, aol.com, proton.me, protonmail.com). Else it is dropped, not the person. | `tasks.js` `parseContact()`, `businessEmail()` | packages/domain | [ ] |
| R-SUG-03 | A LinkedIn link is kept only when it is a personal profile (`linkedin.com/in/…`). `http` becomes `https`. The old rule "and the search returned it" is replaced by the evidence check. | `tasks.js` `linkedinProfile()` | packages/domain | [ ] |
| R-SUG-04 | A person already at the company, as a contact or as an earlier suggestion with the same name key, is not suggested again. | `runner.js` `proposeContacts()`; `schema.sql` `UNIQUE (company_id, name_key)` | database gate function (on `contacts`, which have no unique name key) | [ ] |
| R-SUG-05 | Only a suggestion with status `proposed` can be confirmed or dismissed. | `routes/research.js` `proposalFor()` | database gate function (`contacts.status` `suggested`) | [ ] |
| R-SUG-06 | Confirm needs department and language. It creates a verified contact (source = the suggestion's source URL, verified now, by the person). Preferred channel when not given: email if there is one, else linkedin, else switchboard. (Now confirming changes the contact's status to `confirmed`; no row is copied.) | `routes/research.js` POST `/contact-proposals/:id/confirm` | database gate function + database constraint (department required once confirmed, exists) | [ ] |
| R-SUG-07 | When the company already has a contact with the same name key, confirm links to it and creates nothing. That contact is not changed. | same :844 | database gate function (on `contacts`) | [ ] |
| R-SUG-08 | Dismiss stores a reason: not_relevant (default) or wrong_or_outdated. | POST `/contact-proposals/:id/dismiss` | database gate function + database constraint (`contacts.dismiss_reason`, exists) | [ ] |
| R-SUG-09 | A company's general e-mail and phone are kept only when they appear in the quoted line of the source page; the e-mail must be a business one. The LinkedIn page must be a company page (`linkedin.com/company/…`). The contact page must be on the company's own domain. | `tasks.js` `parseCompanyRoutes()` | packages/domain | [ ] |
| R-SUG-10 | General routes fill only empty fields. The routes source is stored when an e-mail or phone was filled. | `runner.js` `saveCompanyRoutes()` | database gate function | [ ] |

### Excluded companies

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-EXC-01 | A company matches the excluded list by, in order: its CRM company; its domain; the name key of its name or of any other name. | `blocked.js` `findBlock()` | database gate function | [ ] |
| R-EXC-02 | Excluding by hand needs a name (≤200). Website (≤300) must be a web address. Category ≤100, reason ≤500. | `routes/blocked.js` `BLOCK_SPEC` | packages/domain | [ ] |
| R-EXC-03 | When the excluded company is in the CRM (found by R-CO-14 with HQ "Israel"), the entry is linked to it and takes its name and domain. | `blocked.js` `blockCompany()` | database gate function | [ ] |
| R-EXC-04 | Excluding a company that is already excluded changes nothing and returns the existing entry. An entry made by name gets linked when the company is later known. | `blockCompany()` :46 | database gate function | [ ] |
| R-EXC-05 | Cards of an excluded company are hidden from the review queue, its counters, the board, the segments and the pending counts – unless the card's deal is closed, so a closed company still shows under Closed. Only entries linked to the CRM company hide cards. | `blocked.js` `NOT_BLOCKED_SQL` | UI only (database views for the queue and the board) | [ ] |
| R-EXC-06 | Removing an entry brings the cards back. | `routes/blocked.js` DELETE; `NOT_BLOCKED_SQL` | UI only (follows from R-EXC-05) | [ ] |
| R-EXC-07 | Any staff member can exclude, edit the category and reason, and remove. Each change is audited. | `routes/blocked.js` | access policy (agent may not remove: exists) + database trigger (exists) | [ ] |
| R-EXC-08 | Up to 500 chosen watch-list companies can be excluded at once. Each must be in that list. An entry that has a card is linked to the card's company. | `routes/blocked.js` POST `/watch-lists/:id/block` | database gate function | [ ] |
| R-EXC-09 | A company joins the list automatically when its card is rejected (R-REV-08), when its step is set to rejected by hand (R-FLOW-22) and when it is closed as not relevant or with "don't suggest again" (R-DEAL-12). | `routes/research.js` :674, :697, :761 | database gate function | [ ] |
| R-EXC-10 | An excluded company cannot be sent from a watch list to review, and cannot be re-researched. | `importCards.js` `sendEntry()` :192; `routes/research.js` `cardResearchProblem()` | database gate function | [ ] |

### SHEPHA exclusion list

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-SHE-01 | An import replaces the whole list. 1–5,000 rows. | `exclusions.js` `replaceExclusions()`; `routes/research.js` POST `/shepha-exclusions` | database gate function (replaces the `exclusions` of kind `shepha`) | [ ] |
| R-SHE-02 | Each row needs a name (≤200). Website ≤300, registry number ≤40, note ≤300. An error names the row. | `routes/research.js` `exclusionRow()` | packages/domain | [ ] |
| R-SHE-03 | A company matches by any one of: domain; registry number; name key of its name or of any other name. | `exclusions.js` `findExclusion()` | database gate function | [ ] |
| R-SHE-04 | Only admins see or import the list. It is compared in code and never sent to the AI. Ambiguous in the new design: every listed person and their agent can read every table. | `routes/research.js` GET and POST `/shepha-exclusions`; `exclusions.js` header | access policy | [ ] |

### Watch lists and import

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-WL-01 | A list needs a name (≤120). Source URL is a URL; source note ≤500. | `routes/watchLists.js` `LIST_SPEC` | packages/domain | [ ] |
| R-WL-02 | An import has 1–5,000 rows. A row needs a name (≤200); website (≤300) must be a web address; country ≤100; notes ≤5,000. One bad row refuses the whole import and names the row. | `routes/watchLists.js` `parseEntries()`, `parseEntry()` | packages/domain | [ ] |
| R-WL-03 | A row is skipped when its name key is empty, or when the list or the file already has the same name key or the same domain. The result says how many were added and skipped. | `watchLists.js` `importEntries()`; `schema.sql` `UNIQUE (list_id, name_key)` | database gate function + database constraint (exists) | [ ] |
| R-WL-04 | A list can be deleted by the person who imported it, or an admin. | `routes/watchLists.js` DELETE | access policy | [ ] |
| R-WL-05 | A row may carry company-card columns. Only known headers are accepted; each value is checked against its type and list; lists are split on `" \| "`. Empty cells are not stored. | `importCards.js` `parseCardData()`, `cardDataJson()`; `shared/cardColumns.js` | packages/domain | [ ] |
| R-WL-06 | Impossible combinations are refused: rejected without a decision reason; deferred without a come-back date; a deal stage or status without status accepted; a close reason without deal status lost; a next-step date without a next step. | `importCards.js` `assertProgress()` | packages/domain | [ ] |
| R-WL-07 | Contacts, sent messages and meetings come as JSON lists of at most 50 items, each checked field by field. Message kind is first_approach or approach_followup. | `importCards.js` `parseJsonList()`, `CONTACT_SPEC`, `MESSAGE_SPEC`, `MEETING_SPEC` | packages/domain | [ ] |
| R-WL-08 | 1–200 chosen companies are sent to review at a time. Each must be in the list. A company that cannot become a card is skipped with its reason and leaves nothing behind; the others go in. | `importCards.js` `sendToReview()`; `routes/watchLists.js` `parseEntryIds()` | database gate function | [ ] |
| R-WL-09 | A company that already has any card keeps it: the entry links to its newest card and nothing is created. | `importCards.js` `sendEntry()`, `existingCard()` | database gate function | [ ] |
| R-WL-10 | A company needs a website or an evidence link to become a card. | `sendEntry()` :197 | database gate function | [ ] |
| R-WL-11 | The card's template is the one named in the file, else the one chosen in the dialog, else none. A template without a version is refused. | `sendEntry()` :199 | database gate function | [ ] |
| R-WL-12 | Defaults for a card from a list: owner = the sender; status `needs_review`; role `client`; target country = the template's first, else empty; need type = the template's first, else `other`; business need "Imported from the watch list … – not researched yet."; evidence date today; quote "Listed in …"; source kind `web` with an evidence link, else `list`; originator from the file, else `staff:<user>`. | `sendEntry()` :204–230 | database gate function | [ ] |
| R-WL-13 | A company new from a list has `origin = manual` (so it shows in company lists at once), country = the row's, else HQ country, else "unknown", industry from the file, else "unknown". | `importCards.js` `saveCompany()` | database gate function | [ ] |
| R-WL-14 | A contact from the file is added unless the company has one with the same e-mail (case ignored) or the same name key. WhatsApp consent and role check are "no" unless the file says yes. Ambiguous: an opt-out date in the file is stored, but no do-not-contact entry is made. | `importCards.js` `saveContacts()` | database gate function | [ ] |
| R-WL-15 | Card status draft, needs_review or manual_assignment in the file becomes `needs_review`. Any other status is set as the importer's decision, dated from the file or now. | `importCards.js` `applyProgress()` | database gate function | [ ] |
| R-WL-16 | An imported accepted card gets its default deal (R-REV-10). A deal stage from the file must be in the deal's workflow. A deal status won or lost closes the deal; the close reason is kept only for lost. (The default deal and the workflow check are moot: an imported accepted lead is `open`, `won` or `lost` with one of the three stages.) | `applyProgress()` :271–283 | database gate function | [ ] |
| R-WL-17 | Messages from the file are stored as already sent, with no gate and no send. The contact is the named one (must exist), else the company's only contact; else the company is skipped. Without text, a fixed note in the contact's language is stored. Ambiguous: no timeline activity is written for them. | `applyProgress()` :284; `contactFor()` | database gate function | [ ] |
| R-WL-18 | Meetings from the file are stored with the importer as organiser. A named contact must exist; without a name the only contact is used, else none. | `applyProgress()` :295 | database gate function | [ ] |
| R-WL-19 | A next step in the file becomes a task for the importer with the given date. | `applyProgress()` :302 | database gate function | [ ] |
| R-WL-20 | Ambiguous: a card imported as rejected does not add the company to the excluded list, unlike a rejection in review. | `applyProgress()` | database gate function | [ ] |
| R-WL-21 | Plain progress columns (Hebrew or English headers) are turned into card columns. Stage words map to: review; approved → deal stage research; first message or waiting → outreach; replied or call → call; meeting → meeting; quote → proposal; won; lost; rejected (with decision reason `other`). An unknown stage word leaves the row out with a reason. (Now the deal stages map to the three stages: research and outreach → approach, call and meeting → meeting, proposal → quote.) | `shared/simpleColumns.js` `simpleCardData()`, `STAGES` | packages/domain | [ ] |
| R-WL-22 | Close reason words map to no_answer, not_interested, not_relevant, other. Without the column, the stage words "not interested" and "no answer" set it. It is stored only for a lost deal. | `simpleColumns.js` `CLOSE_REASONS`, `REASON_FROM_STAGE` | packages/domain | [ ] |
| R-WL-23 | Dates are read as `YYYY-MM-DD`, `D/M/YYYY`, `D.M.YYYY` or `D-M-YY` (day first; two-digit year is 20xx). An unreadable date leaves the row out. | `simpleColumns.js` `readDate()` | packages/domain | [ ] |
| R-WL-24 | Touch dates become sent messages at 06:00 UTC: the earliest is the first approach, the rest follow-ups. Channel = the channel column, else email when the contact has an e-mail, else linkedin. A touch without a contact name leaves the row out. | `simpleCardData()` :112–125 | packages/domain | [ ] |
| R-WL-25 | A contact from plain columns gets department `other`, language `he` when the name has Hebrew letters, else `en`. A LinkedIn value without `http` gets `https://`. | `simpleCardData()` :102 | packages/domain | [ ] |
| R-WL-26 | CSV reading: the delimiter is the one of comma, semicolon and tab that the header line uses most; a leading BOM is removed; quoted fields and doubled quotes are read; cells are trimmed; empty lines are dropped. | `shared/csv.js` `detectDelimiter()`, `parseCsv()` | packages/domain | [ ] |

### Export

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-EXP-01 | The export has one row per card with everything known about it. The first four columns (Company, Website, Country, Notes) and the card columns of `shared/cardColumns.js` load back through the watch-list import. | `research/exportCards.js` `COLUMNS` | packages/domain | [ ] |
| R-EXP-02 | Values are stored codes. Lists are joined with `" \| "`, parts of one entry with `" · "`. Country "unknown" is exported empty. | `exportCards.js` | packages/domain | [ ] |
| R-EXP-03 | Only sent first approaches and follow-ups go into the "Messages (data)" column. The next step is the company's earliest open task. | `exportCards.js` `IMPORTABLE_MESSAGES`, `byCompany.task` | packages/domain | [ ] |
| R-EXP-04 | The file starts with a UTF-8 byte-order mark so Excel shows Hebrew. A cell with a comma, quote or line break is quoted. Lines end with CRLF. | `routes/settings.js` GET `/exports/companies.csv`; `shared/csv.js` `toCsv()` | packages/domain | [ ] |
| R-EXP-05 | A member exports their own cards. An admin can export everyone's. Each export is audited. (The copy kept on the server's disk is dropped.) | `routes/settings.js` :97 | UI only | [ ] |

### Review queue views and metrics

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-VIEW-01 | Review tabs: queue = draft and needs_review; manual = manual_assignment; verify; deferred; accepted; rejected. At most 300 cards. Waiting tabs are ordered by R-SCO-12, the others by decision date, newest first. | `routes/research.js` `VIEWS`, GET `/research/review` | UI only (database view) | [ ] |
| R-VIEW-02 | Review time starts when the owner first opens a card that waits for review. It is stored once. | `routes/research.js` GET `/opportunities/:id` :613 | database gate function | [ ] |
| R-VIEW-03 | Research metrics cover a date range (default the last 30 days; "from" not after "to"). Per template: reviewed = cards decided in the range; acceptance rate = accepted ÷ reviewed; duplicates = session duplicates + cards rejected as duplicate; average review minutes, also per template version; reject reasons; sessions, cards created, filtered; pending now; skip reasons; suggested contacts decided and how many were wrong or outdated. | `routes/research.js` GET `/research/metrics`, `dateRange()` | UI only (one database function) | [ ] |
| R-VIEW-04 | The row "no template" shows only when it has reviewed cards, pending cards or skip reasons. | GET `/research/metrics` :1189 | UI only | [ ] |
| R-VIEW-05 | Outreach result per company: none when nothing was sent. `positive` when the deal is won or its stage is call, meeting, proposal or contract. `negative` when the deal is lost as not_interested or not_relevant. `no_answer` when lost otherwise. Else `waiting`. (Reply classes also counted; replies are postponed.) | `routes/research.js` `outreachOutcome()` | packages/domain | [ ] |
| R-VIEW-06 | Outreach report, per company and not per message: approached, messages sent, positive, negative, no answer, waiting, won, each close reason. Response rate = (positive + negative) ÷ approached, in whole percent. Cards still in review are left out. | GET `/reports/outreach` | UI only (one database function) | [ ] |
| R-VIEW-07 | Segment = the company's industry, else `sector:<sector>`. Strength = average score × 0.5 + percent approved × 0.25 + percent positive × 0.25, leaving out parts with no data and dividing by the weights used. Deferred cards are left out; rejected cards do not count in the average. Ordered by strength, then number of companies. | GET `/research/segments` | packages/domain | [ ] |

---

## 3. Review decisions

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-REV-01 | A card can be decided only in status draft, needs_review, verify or deferred. | `routes/research.js` `DECIDABLE_STATUSES`, POST `/opportunities/:id/decision` | database gate function | [ ] |
| R-REV-02 | A card in `manual_assignment` must get an owner first. | same :739 | database gate function | [ ] |
| R-REV-03 | An accepted or rejected card cannot be decided again through the decision. (It can be moved by hand: R-FLOW-20.) | same :739 | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "accept: open at the first stage, template model, who and when, one timeline note, outreach owner" |
| R-REV-04 | Decisions and resulting status: accept → accepted; verify → verify; defer → deferred; reject → rejected. (Now accept → `open`.) | `STATUS_FOR_DECISION` | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "accept: open at the first stage, …", "reject needs a reason …", "defer and verify need a note and leave a task for the owner" |
| R-REV-05 | Reject needs a reason from the list. A reason is refused for any other decision. | same :743 | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "reject needs a reason (and a note for "other") and excludes the company once" |
| R-REV-06 | A note (≤1,000) is required for verify, for defer, and for reject with reason `other`. | same :745 | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "reject needs a reason …", "defer and verify need a note and leave a task for the owner" |
| R-REV-07 | A come-back date is allowed only when deferring. Default: 90 days ahead. It must be after today (UTC). | same :742, :751; `DEFER_DEFAULT_DAYS` | database gate function (`decide_lead`, exists; default in packages/domain) | [x] gates.test.mjs "defer and verify need a note and leave a task for the owner" |
| R-REV-08 | Reject adds the company to the excluded list, with the note as reason. | same :761 | database gate function (`decide_lead`, exists; `exclusions` kind `company`) | [x] gates.test.mjs "reject needs a reason (and a note for "other") and excludes the company once" |
| R-REV-09 | Every decision stores who, when and the review seconds (decision time minus first-open time, never below 0; empty when the card was never opened). It is audited. | same :749 | database gate function + database trigger (both exist) | [x] gates.test.mjs "accept: open at the first stage, …", "reject needs a reason …", "decisions, closing and reopening are audited" |
| R-REV-10 | Accept opens exactly one deal for the card, in the same transaction. If the card already has a deal, that one is used. (Moot: there is no separate deal. Accept sets the lead's status to `open` and keeps a stage and model it already had.) | same :775; `research/deals.js` `openDefaultDeal()` | — (moot; `decide_lead` on `leads`) | [ ] |
| R-REV-11 | The default deal: workflow = the template's default, else the first active workflow; model = the template's default, else `retainer`; title = "CODE: business need" cut at 120; stage = the workflow's first; owner = the card's owner, else the acting person; expected value 0. (Workflow and title are moot: stage = `approach`; the business need is the title.) | `deals.js` `openDefaultDeal()`, `openDeal()` | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "accept: open at the first stage, …", "accept without a template default uses a retainer; a lead without an owner gets the decider" |
| R-REV-12 | A deal cannot be opened on an inactive workflow. (Moot: workflows are gone.) | `deals.js` `openDeal()` :14 | — (moot) | [ ] |
| R-REV-13 | Opening the deal writes a timeline note "Deal opened from research card: …". (Moot: no deal is opened; the accept note of R-REV-15 is the only one.) | `openDeal()` :20 | — (moot) | [ ] |
| R-REV-14 | Accept sets the company's outreach owner to the card's owner when the company has none. | decision :762 | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "accept: open at the first stage, template model, who and when, one timeline note, outreach owner" |
| R-REV-15 | Accept writes a timeline note with the template code, the business need, the evidence URL and the note. | decision :769 | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "accept: open at the first stage, …", "accept without a template default uses a retainer; …" |
| R-REV-16 | Defer creates a task "Come back (deferred): need – note" for the card's owner (else the decider), due on the come-back date. | decision :777 | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "defer and verify need a note and leave a task for the owner" |
| R-REV-17 | Verify creates a task "Verify: note" for the card's owner (else the decider), due in 7 days. | decision :782; `VERIFY_TASK_DAYS` | database gate function (`decide_lead`, exists) | [x] gates.test.mjs "defer and verify need a note and leave a task for the owner" |
| R-REV-18 | A deal can also be opened by hand from an accepted card, with title (≤200), workflow and model. Refused when the card is not accepted or already has a deal. (Moot: an accepted lead is already the deal; its model is edited on the lead.) | POST `/opportunities/:id/deal` | — (moot) | [ ] |
| R-REV-19 | Only the card's owner or an admin can open, decide or act on a card. | `research/access.js` `assertCanSee()` | access policy (waits for roles; agents are refused now) | [ ] |

---

## 4. Outreach

### Drafts and approval

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-OUT-01 | A message leaves only this way: pending → approved by a person → marked sent by a person. One item per action. No bulk send. The system never sends. | `approvalQueue.js` header; `routes/approvals.js` | database gate function + access policy (agent limits exist) | [ ] |
| R-OUT-02 | A first approach is drafted only from an accepted card. | `outreach.js` `loadAcceptedCard()` | database gate function | [ ] |
| R-OUT-03 | The contact must work at the card's company. | `outreach.js` `draftFirstApproach()` :61 | database gate function | [ ] |
| R-OUT-04 | The channel is email, linkedin or whatsapp. | `draftFirstApproach()` :58; `routes/outreach.js` `APPROACH_SPEC` | database constraint (exists) | [ ] |
| R-OUT-05 | One first approach per person: a new one is refused while another is pending, approved or sent. It is allowed again only after the earlier one was rejected. | `outreach.js` `assertNoOtherApproach()` | database constraint (partial unique index, exists) | [x] crm.test.mjs "a suggested person is confirmed by a status change, needs a department, and only then can be written to" |
| R-OUT-06 | The recipient gate (R-LEG-01 to R-LEG-10) runs before a first approach is drafted. | `outreach.js` `assertSendable()` | database gate function | [ ] |
| R-OUT-07 | A draft takes the contact's preferred language, the contact's address for the channel as recipient, the card, the company and the card's deal when one exists. | `outreach.js` `queueMessage()` | database gate function | [ ] |
| R-OUT-08 | The text as first written is kept beside the edited text. | `approvalQueue.js` `enqueueApproval()` | database gate function | [ ] |
| R-OUT-09 | The opt-out sentence in the draft's language is added to every first approach and follow-up, after a blank line. | `outreachRules.js` `composeMessage()` | packages/domain (applied by the gate) | [ ] |
| R-OUT-10 | For a recipient in Israel: an e-mail subject gets the prefix "פרסומת: " unless it already starts with "פרסומת"; a WhatsApp text gets a first line "פרסומת". LinkedIn gets no mark. | `composeMessage()`, `markedField()` | packages/domain | [ ] |
| R-OUT-11 | Only e-mail has a subject. | `composeMessage()` :179 | packages/domain | [ ] |
| R-OUT-12 | Only a pending draft can be edited. Editable: subject (≤300), content (required), recipient e-mail, phone (≤40), LinkedIn URL. | `approvalQueue.js` `editPendingApproval()`; `routes/approvals.js` `EDIT_SPEC` | database gate function / access policy | [ ] |
| R-OUT-13 | Only a pending draft can be approved. The recipient gate and the message check (R-LEG-11, R-LEG-12) run at that moment. An optional note (≤500) is stored with who and when. | `approvalQueue.js` `approve()` | database gate function | [ ] |
| R-OUT-14 | Only a pending draft can be rejected. A note is required (≤500). | `approvalQueue.js` `reject()`; `routes/approvals.js` `REJECT_SPEC` | database gate function | [ ] |
| R-OUT-15 | Only an approved draft can be marked sent. The recipient gate runs again, so an opt-out that came after the approval still blocks. The message check does not run again. | `approvalQueue.js` `markSent()` | database gate function | [ ] |
| R-OUT-16 | Marking sent stores who and when, and writes an outbound timeline activity on the draft's channel. Its summary is the subject, else the first non-empty line that is not the mark, cut at 200. | `markSent()`, `firstLine()` | database gate function | [ ] |
| R-OUT-17 | The activity moves the deal's last-activity time forward (R-DEAL-09). | `timeline.js` `recordInteraction()` | database gate function | [ ] |
| R-OUT-18 | "Approve and send" does both steps for a pending draft, with every check of both. | `approvalQueue.js` `approveAndSend()` | database gate function | [ ] |
| R-OUT-19 | Each of create, edit, approve, reject and mark sent is audited. | `approvalQueue.js` | database trigger (exists) | [ ] |

### Legal gates

Checked in this order. The first problem found is reported. "Unsolicited" means first approach and follow-up.

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-LEG-01 | A contact who opted out gets no message, on any channel, of any kind. | `outreachRules.js` `recipientProblem()` | database gate function | [ ] |
| R-LEG-02 | A recipient on the do-not-contact list gets no message. Checked against the draft's own recipient details and the contact's current details: exact e-mail, the e-mail's domain, phone digits, LinkedIn profile. | `recipientProblem()`, `isSuppressed()`, `suppressionKeys()` | database gate function | [ ] |
| R-LEG-03 | An unsolicited message needs a contact. | `outreachRules.js` `assertRecipientAllowed()` :195 | database gate function + database constraint | [ ] |
| R-LEG-04 | The recipient's country is: the contact's own country; else the company's HQ country; else "Israel" when the company's Israeli connection is `hq_israel`; else the company's country unless it is "unknown". | `outreachRules.js` `recipientCountry()` | packages/domain (used by the gate) | [ ] |
| R-LEG-05 | An unsolicited message is refused when the country is not known. | `recipientProblem()` `no_country` | database gate function | [ ] |
| R-LEG-06 | An unsolicited message goes only to a cleared country. Compare ignores case and outer spaces. | `outreachRules.js` `isCleared()` | database gate function | [ ] |
| R-LEG-07 | An unsolicited message needs the contact's role checked in the last 30 days (verified, with a date). This also applies to follow-ups, and again at approve and at mark sent. | `outreachRules.js` `roleCheckedRecently()`, `ROLE_CHECK_DAYS` | database gate function | [ ] |
| R-LEG-08 | E-mail needs an e-mail address. LinkedIn needs a profile link. | `outreachRules.js` `channelDetailProblem()` | database gate function | [ ] |
| R-LEG-09 | WhatsApp needs a phone number in international form: starts with `+`, only digits, spaces, brackets and hyphens, 8–15 digits. | `channelDetailProblem()`, `INTERNATIONAL_PHONE_RE` | packages/domain + database gate function | [ ] |
| R-LEG-10 | WhatsApp needs the contact's consent to WhatsApp messages. | `channelDetailProblem()` | database gate function | [ ] |
| R-LEG-11 | An unsolicited message can be approved only when its text still contains the exact opt-out sentence of its language. Ambiguous: the sentence compared is the current setting, so changing the setting blocks drafts written before. | `outreachRules.js` `assertMessageCompliant()` | database gate function | [ ] |
| R-LEG-12 | For a recipient in Israel, the e-mail subject or the WhatsApp text must still start with "פרסומת" when approved. | `assertMessageCompliant()` | database gate function | [ ] |
| R-LEG-13 | The screen shows, per contact and channel, why a first approach is not allowed, using the same checks. | `outreach.js` `outreachPanel()`; `outreachRules.js` `contactChannelProblem()` | packages/domain (same code as the gate's messages) | [ ] |

### Do-not-contact and opt-out

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-DNC-01 | Entry kinds: email, phone, linkedin, domain. A domain blocks everyone at it. | `shared/enums.js` `SUPPRESSION_KINDS`; `suppressionKeys()` | database constraint (`exclusions.kind`, exists) | [ ] |
| R-DNC-02 | Values are normalised before storing and before comparing: lower case and trimmed; e-mail must be valid; domain without scheme, path and `www.`; phone as digits only without a leading `00`, at least 7 digits; LinkedIn URL without query, canonical, with `www.` or a two-letter country prefix removed. An invalid value is refused. | `outreachRules.js` `normalizeSuppression()` | packages/domain | [ ] |
| R-DNC-03 | One entry per kind and value. Adding it again is refused. | `routes/outreach.js` POST `/suppressions`; `schema.sql` `UNIQUE (kind, value)` | database constraint (`exclusions` unique on kind and value, exists) | [x] crm.test.mjs "one exclusion list: a company once, an address once, each kind with its own fields" |
| R-DNC-04 | Any staff member can add an entry. Only an admin can remove one. | `routes/outreach.js` POST, DELETE `/suppressions` | access policy (agent may not remove: exists; admin-only waits for roles) | [ ] |
| R-DNC-05 | Opting a contact out needs a reason (≤300). A contact already opted out is refused. | `outreach.js` `applyOptOut()`; `routes/outreach.js` `OPT_OUT_SPEC` | database gate function | [ ] |
| R-DNC-06 | Opt-out sets the date on the contact and adds the contact's e-mail, phone and LinkedIn to the list (entries that are not there yet), linked to the contact. The domain is **not** added: one person does not block the company. | `applyOptOut()` :109 | database gate function | [ ] |
| R-DNC-07 | Opt-out withdraws every pending or approved draft to that contact: status rejected, note "Recipient opted out". Sent drafts stay. | `applyOptOut()` :116 | database gate function | [ ] |
| R-DNC-08 | The whole opt-out happens in one transaction and is audited. | `outreach.js` `optOutContact()` | database gate function | [ ] |
| R-DNC-09 | An opted-out contact does not count as the company's main contact, as a reachable contact or for the score. | `research/journey.js` `reachKind()`; `routes/research.js` `flowCards()`; `scoring.js` `peopleFor()` | packages/domain | [ ] |

### Follow-ups

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-FUP-01 | A follow-up needs a sent first approach to that person. | `conversations.js` `firstApproachOf()` | database gate function | [ ] |
| R-FUP-02 | The card behind the first approach must still be accepted. | `conversations.js` `draftFollowup()` → `loadAcceptedCard()` | database gate function | [ ] |
| R-FUP-03 | No follow-up while another message to the person is pending or approved. | `conversations.js` `followupState()` `in_queue` | database gate function | [ ] |
| R-FUP-04 | No follow-up once the number of sent follow-ups to the person reached `max_followups`. | `followupState()` `limit` | database gate function | [ ] |
| R-FUP-05 | A follow-up is due `followup_after_days` after the last message sent to the person (first approach or follow-up). Before that it is refused, with the date. | `followupState()`, `draftFollowup()` | database gate function (date in packages/domain) | [ ] |
| R-FUP-06 | No follow-up to a person who replied. Depends on stored replies, which are postponed; "Replied" is set by hand in the first version. Ambiguous: where that mark is stored is not decided. | `followupState()` `replied` | database gate function | [ ] |
| R-FUP-07 | A follow-up goes on the same channel as the first approach and passes the full recipient gate, including cleared country and role check. | `draftFollowup()` → `assertMayContact()` | database gate function | [ ] |
| R-FUP-08 | An e-mail follow-up has the subject "Re: " + the first approach's subject without the mark and without earlier "Re:". Then R-OUT-09 and R-OUT-10 apply. | `draftFollowup()`, `withoutMark()` | packages/domain | [ ] |
| R-FUP-09 | A follow-up sent outside the CRM can be logged: it is stored as a sent follow-up on the first approach's channel with a fixed text, so the count moves on. No gate runs. Ambiguous: no timeline activity is written. | `routes/conversations.js` POST `/conversations/:contactId/log-sent` | database gate function | [ ] |
| R-FUP-10 | "Follow-up due" is shown only when the contact is not opted out, the card is not rejected or deferred and its deal is not closed. | `conversations.js` `conversationRows()` `followup_due` | packages/domain | [ ] |
| R-FUP-11 | `max_followups` is 1–3. 3 is a hard limit that settings cannot raise. `followup_after_days` is 1–60, default 7. | `routes/settings.js` `SETTINGS_SPEC`; `shared/enums.js` `MAX_FOLLOWUPS_HARD_LIMIT` | database constraint | [ ] |
| R-FUP-12 | Older second mechanism, per deal (`followup_email`): only for an open deal; the contact must belong to the deal's company; follow-ups sent plus queued must be below `min(max_followups, 3)`; the text comes from the follow-up template of the chosen language. Ambiguous: the new `drafts` has no such kind, but the two templates and `deals.followups_sent` are kept. Decide whether the template and this cap join R-FUP-01 to R-FUP-08. (`deals.followups_sent` is gone: follow-ups are counted from the sent drafts.) | `routes/crm.js` POST `/deals/:id/followup`; `approvalQueue.js` `followupsCommitted()` | database gate function | [ ] |
| R-FUP-13 | Marking a per-deal follow-up as sent adds 1 to the deal's `followups_sent`, and is refused when the limit is already reached. (Moot: `followups_sent` is gone; the count comes from the sent drafts, R-FUP-04.) | `approvalQueue.js` `markSent()` :116 | — (moot) | [ ] |
| R-FUP-14 | A template placeholder that has no value is an error, not an empty text. A missing template for the language is an error. | `generators.js` `renderTemplate()`, `findTemplate()` | packages/domain | [ ] |

### Outreach rules (settings)

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-ORS-01 | Cleared countries: a list of at most 100 names (each ≤80), stored without repeats. Default: Israel only. | `routes/outreach.js` PUT `/outreach/rules`; `constants.js` `DEFAULT_SETTINGS` | packages/domain + database constraint | [ ] |
| R-ORS-02 | An opt-out sentence is required in Hebrew and in English (each ≤300, trimmed). | `routes/outreach.js` `RULES_SPEC` | database constraint | [ ] |
| R-ORS-03 | Only an admin changes the outreach rules. The change is audited. | `routes/outreach.js` PUT `/outreach/rules` | access policy (agent may not: exists; admin-only waits for roles) | [ ] |

---

## 5. Deals and lead flow

### Deals and workflows

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-DEAL-01 | A deal needs a company, a workflow, a title (≤200) and a deal model. Expected value is a whole number ≥ 0, default 0. Owner defaults to the creator. (Now a lead: the workflow is moot, `business_need` is the title, and the deal model is required once the lead is open.) | `routes/crm.js` `DEAL_CREATE_SPEC`, POST `/deals` | packages/domain + database constraint and trigger (`leads`, exist) | [ ] |
| R-DEAL-02 | A deal cannot be created on an inactive workflow. (Moot: workflows are gone.) | POST `/deals` :116 | — (moot) | [ ] |
| R-DEAL-03 | A new deal starts at the first stage of its workflow, with status open. (Now: an open lead starts at stage `approach`.) | POST `/deals`; `deals.js` `openDeal()` | database trigger (`leads`, exists) | [x] crm.test.mjs "an accepted lead starts open at the first stage, with a deal model, and belongs to its creator" |
| R-DEAL-04 | A deal's stage must be one of the six stages and part of the deal's workflow. (Now one of the three stages approach, meeting, quote; the workflow part is moot.) | `routes/crm.js` PATCH `/deals/:id` :158 | database constraint (`leads.stage`, exists) | [x] crm.test.mjs "a stage is one of three" |
| R-DEAL-05 | A stage change sets `stage_changed_at` and `last_activity_at` and writes a timeline note "stage: old → new". | PATCH `/deals/:id` | database trigger (`leads`, exists) | [x] crm.test.mjs "a stage change is timed and written to the timeline; other edits are not" |
| R-DEAL-06 | A status change to won or lost sets `closed_at`; back to open clears it. Ambiguous: this edit asks for no close reason, unlike R-DEAL-11. | PATCH `/deals/:id` :161 | database trigger (`leads`, exists) | [x] crm.test.mjs "closing sets the closed time; reopening clears everything about the closing" |
| R-DEAL-07 | A workflow needs a Hebrew and an English name (≤120) and a non-empty list of known stages without repeats. Stages are stored in the fixed order, whatever order was sent. (Moot: workflows are gone; the three stages are a fixed list.) | `routes/crm.js` `parseStages()`, `WORKFLOW_SPEC` | — (moot) | [ ] |
| R-DEAL-08 | A stage cannot be removed from a workflow while an open deal of that workflow is in it. (Moot: workflows are gone.) | `routes/crm.js` PATCH `/workflows/:id` :92 | — (moot) | [ ] |
| R-DEAL-09 | A timeline activity needs a company, a channel, a direction, a summary (≤5,000) and a time. Its deal and its contact must belong to that company. It moves the deal's `last_activity_at` forward, never back. | `timeline.js` `recordInteraction()`; `routes/crm.js` `INTERACTION_SPEC` | database trigger + database constraint | [ ] |
| R-DEAL-10 | A deal is stale when it is open and had no activity for more than `stale_days` (1–365, default 14). Days idle are whole days, rounded down. | `reminders.js` `buildReminders()`, `daysSince()` | packages/domain | [ ] |
| R-DEAL-11 | Closing a company: only for an accepted card. Outcome won or lost. Lost needs a reason (no_answer, not_interested, not_relevant, other); won must have none. Note ≤1,000. | `routes/research.js` POST `/opportunities/:id/close` | database gate function (`close_lead`, exists) | [x] gates.test.mjs "closing: only open leads, lost needs a reason, the company may join the exclusion list"; crm.test.mjs "closing sets the closed time; …" (note limit) |
| R-DEAL-12 | Closing opens the default deal if the card has none, sets status, reason, note, closed time and last activity, and writes a timeline note. The company joins the excluded list when "don't suggest again" is ticked or the reason is not_relevant (reason = the note, else the close reason). (Opening a deal is moot: the lead itself is closed.) | same :666–676 | database gate function (`close_lead`, exists) | [x] gates.test.mjs "closing: only open leads, …", ""do not suggest again" excludes the company whatever the reason" |
| R-DEAL-13 | Reopening works only on a closed deal. It becomes open at the stage it had; close reason, note and time are cleared. | POST `/opportunities/:id/reopen` | database gate function (`reopen_lead`, exists) | [x] gates.test.mjs "closing: only open leads, lost needs a reason, the company may join the exclusion list" |
| R-DEAL-14 | Close and reopen are audited. | same | database trigger (exists) | [x] gates.test.mjs "decisions, closing and reopening are audited" |

### Lead-flow step (derived)

Rules are tried from the top. The first that fits gives the step.

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-FLOW-01 | A rejected or deferred card has no step and is not on the board. | `research/journey.js` `journeyFor()` :41 | packages/domain | [ ] |
| R-FLOW-02 | Status draft, needs_review, manual_assignment or verify → step `review`. Next action `assign` for manual_assignment, else `decide`. | `journeyFor()` :42 | packages/domain | [ ] |
| R-FLOW-03 | A deal that is won or lost → step `closed`, next action `done` with outcome, reason and note. "Reached" is the step the open rules below give, so the bar does not claim steps that never happened. | `journeyFor()` :48 | packages/domain | [ ] |
| R-FLOW-04 | Meetings that count: not cancelled, and linked to the card's deal or made for the company after the card was decided. If any exists → step `meeting`. The latest by time decides the next action: done → `close`; still ahead → `meeting_upcoming`; time passed → `summarize`. | `journey.js` `openJourney()` :73 | packages/domain | [ ] |
| R-FLOW-05 | Else deal stage proposal or contract → step `quote`, next action `close`. (Now stage `quote`.) | `openJourney()` :86 | packages/domain | [ ] |
| R-FLOW-06 | Else deal stage call or meeting → step `meeting`, next action `schedule`. (Now stage `meeting`.) | `openJourney()` :87 | packages/domain | [ ] |
| R-FLOW-07 | Else a reply from a person who was sent a message → step `replied`. Depends on stored replies (postponed); in the first version a person sets it by hand. | `openJourney()` :96 | packages/domain | [ ] |
| R-FLOW-08 | Else at least one sent message → step `waiting`. Next action: `send` when another draft is pending or approved; `followup` when one is due (R-FUP-03 to R-FUP-05); else `wait` with the due date, or no date when the limit is reached. | `openJourney()` :108 | packages/domain | [ ] |
| R-FLOW-09 | Else a pending or approved draft → step `message`, next action `send` (says whether it is already approved). | `openJourney()` :121 | packages/domain | [ ] |
| R-FLOW-10 | Else → step `approved`. Next action: `draft_message` when a contact who is not opted out has an e-mail, LinkedIn or phone; else `pick_contact` when a suggested contact with an e-mail or LinkedIn waits, or the company has a general e-mail or phone; else `find_route`. | `journey.js` `reachKind()` | packages/domain | [ ] |
| R-FLOW-11 | Steps marked "did not really happen": message and waiting when nothing was sent; replied when there is no reply; meeting when there is no meeting that is not cancelled. | `journey.js` `skippedSteps()` | packages/domain | [ ] |
| R-FLOW-12 | "Since" of a step: review → card created; approved → decided; message → draft created; waiting → last send; meeting → meeting created or its time; quote and stage-based meeting → stage change; closed → closed time. | `journey.js` | packages/domain | [ ] |
| R-FLOW-13 | "Needs you" actions: decide, assign, pick_contact, find_route, draft_message, send, followup, answer, schedule, summarize, close. The board badge counts my cards with one of them. | `shared/enums.js` `NEEDS_YOU_ACTIONS`; `routes/research.js` GET `/research/counts` | packages/domain | [ ] |
| R-FLOW-14 | The board holds every card that is not rejected or deferred and not hidden by R-EXC-05, newest first, at most 500. | `routes/research.js` `flowCards()` | UI only (database view) | [ ] |
| R-FLOW-15 | A card's main contact on the board: not opted out, verified first, then the oldest. | `flowCards()` :552 | UI only (database view) | [ ] |
| R-FLOW-16 | A card's next date: the due date of the company's earliest open task; else the follow-up due date or the meeting time. | `flowCards()` :570 | packages/domain | [ ] |
| R-FLOW-17 | A card's last action: the latest of last sent message, last reply and last meeting that already took place. | `flowCards()` :561 | UI only (database view) | [ ] |

### Setting the step by hand

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-FLOW-20 | A person can set a card's step by hand to: review, approved, meeting, quote, won, rejected, deferred. A note is optional (≤1,000). The message steps cannot be set by hand. | `routes/research.js` POST `/opportunities/:id/stage`, `MANUAL_STAGES` | database gate function | [ ] |
| R-FLOW-21 | "review" → status needs_review; decision reason, note, who, when and come-back date are cleared. Ambiguous: an existing deal stays as it is. | same :693 | database gate function | [ ] |
| R-FLOW-22 | "rejected" → status rejected, reason `other`, note (default "Set by hand"); the company joins the excluded list. | same :695 | database gate function | [ ] |
| R-FLOW-23 | "deferred" → status deferred, come-back date 90 days ahead. Ambiguous: no come-back task is created, unlike R-REV-16. | same :698 | database gate function | [ ] |
| R-FLOW-24 | "approved", "meeting", "quote", "won" → the card becomes accepted if it was not, and gets its default deal. Ambiguous: R-REV-14 and R-REV-15 do not run here. (The default deal is moot: the lead's status becomes `open`.) | same :702 | database gate function | [ ] |
| R-FLOW-25 | The deal stage is then set to the first of these that the workflow has: approved → research; meeting → meeting, call; quote → proposal, contract; won → contract, proposal. "won" also sets status won and the closed time; the others set status open and clear close reason and note. Ambiguous: when the workflow has none of the stages the code has no stage to set. (The workflow part is moot: approved → `approach`, meeting → `meeting`, quote and won → `quote`.) | same :708; `MANUAL_DEAL_STAGES` | database gate function | [ ] |
| R-FLOW-26 | Every manual step writes a timeline note "Step set by hand: …" and is audited. | same :714 | database gate function | [ ] |

---

## 6. Tasks

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-TASK-01 | A task needs a description (≤500) and an assignee (≤120, free text). Due date is optional. "Client commitment" defaults to no. (The free-text assignee is moot: `tasks.assignee_id`, a listed person, is required.) | `routes/meetings.js` `TASK_SPEC` | packages/domain + database constraint | [ ] |
| R-TASK-02 | A task made by hand needs a company. Ambiguous: the column allows none, and tasks from a meeting without a company have none. | `routes/meetings.js` `NEW_TASK_SPEC`, POST `/tasks` | packages/domain | [ ] |
| R-TASK-03 | The task list shows open tasks, earliest due date first, tasks without a date last. | `routes/meetings.js` GET `/tasks` | UI only | [ ] |
| R-TASK-04 | 1–500 tasks can be marked done at once. Every id must exist, or none is changed. | POST `/tasks/done` | UI only (one request) | [ ] |
| R-TASK-05 | "My tasks" are open tasks whose assignee equals my display name, ignoring case and outer spaces. Client commitments are left out. (Matching by name is moot: my tasks are those with `assignee_id` = me.) | `routes/inbox.js` GET `/my-work`, `openTasks` | packages/domain | [ ] |
| R-TASK-06 | A task is overdue when its due date is before today (UTC). | `routes/inbox.js` :70; `reminders.js` | packages/domain | [ ] |
| R-TASK-07 | "My work" also lists my meetings whose time passed and that are still scheduled (to summarise), and my stale deals. | `routes/inbox.js` GET `/my-work` | UI only (one database function) | [ ] |
| R-TASK-08 | Tasks are created automatically by: defer (R-REV-16), verify (R-REV-17), a meeting summary (R-MEET-08) and an imported next step (R-WL-19). The assignee is the person's display name. (Now the person's id, `assignee_id`.) | see those rules | database gate function | [ ] |

---

## 7. Meetings

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-MEET-01 | A meeting needs a title (≤200) and a time. Duration is 5–720 minutes, default 60. Location ≤200, attendees ≤500. | `routes/meetings.js` `MEETING_CREATE_SPEC` | packages/domain + database constraint (duration exists) | [ ] |
| R-MEET-02 | A meeting needs a person or an organisation. Give an existing contact or a new one, not both. Give an existing company or a typed name, not both. | `routes/meetings.js` `resolveParticipants()` | database gate function | [ ] |
| R-MEET-03 | A typed organisation name uses the company with exactly that name (case ignored), else creates one. | `routes/meetings.js` `companyForOrganization()` | database gate function | [ ] |
| R-MEET-04 | A contact who belongs to another company than the chosen one is refused. A contact without a company is attached to the chosen one. Without a chosen company the meeting takes the contact's. | `resolveParticipants()` :113 | database gate function | [ ] |
| R-MEET-05 | A new person added while scheduling needs a name; gets language `he` unless given, department `other`, not verified. | `resolveParticipants()` :121; `NEW_PERSON_SPEC` | database gate function | [ ] |
| R-MEET-06 | A deal linked to a meeting must belong to the meeting's company. (Now the lead linked to it.) | POST `/meetings` :168 | database trigger (`meetings`, exists) | [x] crm.test.mjs "a meeting lead must match the company, and a summarised meeting is final" |
| R-MEET-07 | A scheduled meeting can be renamed, moved or cancelled. A summarised (done) meeting cannot be changed. The status can only be set to scheduled or cancelled here. | PATCH `/meetings/:id` | database gate function / trigger | [ ] |
| R-MEET-08 | Only a scheduled meeting can be completed. A summary is required (≤10,000); decisions ≤5,000. It becomes done, each listed task is created for the meeting and its company, and a timeline activity "title: summary" (channel meeting, internal) is written. | POST `/meetings/:id/complete` | database gate function | [ ] |
| R-MEET-09 | Completing can move the deal's stage. That needs a linked deal and a stage of the deal's workflow. (Now a linked open lead and one of its three stages; the workflow part is moot.) Ambiguous: here only `stage_changed_at` is set and no "stage:" note is written, unlike R-DEAL-05. | same :284 | database gate function | [ ] |
| R-MEET-10 | A meeting to summarise is one still scheduled whose time passed. A meeting to prepare is one scheduled in the next 24 hours. | `routes/inbox.js` `meetingsBetween`, `meetingsToSummarize` | packages/domain | [ ] |
| R-MEET-11 | Creating, changing and cancelling a meeting are audited. | `routes/meetings.js` | database trigger (exists) | [ ] |

Not carried: the follow-up e-mail after a meeting (draft kind `meeting_followup_email`), the summary document, the
prep sheet, the AI summary draft and Google sync. The new `drafts` table has no kind for the first; confirm it is
meant to be dropped.

---

## 8. Settings and permissions

### Settings and catalogue

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-SET-01 | General settings and their limits: company name ≤120; stale days 1–365; max follow-ups 1–3; follow-up after days 1–60. An empty value keeps the old one. | `routes/settings.js` `SETTINGS_SPEC`, PATCH `/settings` | database constraint + packages/domain | [ ] |
| R-SET-02 | Defaults: stale days 14; max follow-ups 3; follow-up after 7 days; cleared countries Israel; the two opt-out sentences. | `constants.js` `DEFAULT_SETTINGS` | database constraint (seed migration) | [ ] |
| R-SET-03 | A setting that should be a number and is not stops the action with an error. | `db.js` `getNumericSetting()` | packages/domain | [ ] |
| R-SET-04 | An offering can have its status and its two names (≤200) changed. Its code and line cannot. | `routes/research.js` PATCH `/services/:code` | access policy / database trigger | [ ] |
| R-SET-05 | A new offering gets the next code of its line (highest number + 1, e.g. GL-14) and the next sort position. | `routes/research.js` POST `/services` | database gate function | [ ] |
| R-SET-06 | The catalogue seed adds missing codes and never changes a status someone set. | `research/catalogue.js` `seedServices()` | database constraint (seed migration) | [ ] |
| R-SET-07 | Two default workflows exist on an empty database: all six stages; and research, outreach, call, proposal, contract. (Moot: workflows are gone.) | `constants.js` `DEFAULT_WORKFLOWS`; `db.js` `seedDefaults()` | — (moot) | [ ] |
| R-SET-08 | Every listed change is written to the audit log with who did it, what, on which row and a detail. | `db.js` `audit()`; all routes | database trigger (exists) | [ ] |

### Who may do what in the old app

The first version gives every listed person full access (roles are postponed). This table records the old rules so they
can return with roles. The agent limits of plan section 6 are new and are not listed here.

| ID | Rule | Old code | New home | Done |
|---|---|---|---|---|
| R-PERM-01 | Nothing is readable or writable without signing in. | `app.js` `requireAuth()` | access policy (exists) | [x] access.test.mjs "a signed-out request reads nothing", "a signed-in account that is not a member reads nothing and writes nothing" |
| R-PERM-02 | A member sees and acts on their own cards only: card page, decision, close, step, deal, block, re-research, first approach, suggested contacts, trigger check. An admin sees all. | `research/access.js` `assertCanSee()` | access policy (waits for roles) | [ ] |
| R-PERM-03 | A member sees their own review queue, board, counters, reports, segments and export. "Everyone's" and the manual-assignment tab are admin only. | `routes/research.js` (`owner=all` checks); `routes/settings.js` :100 | access policy (waits for roles) | [ ] |
| R-PERM-04 | On a company page a member sees only their own cards of that company. | `routes/research.js` GET `/companies/:id/research` | access policy (waits for roles) | [ ] |
| R-PERM-05 | Admin only: create a template and edit its fields; assign a card; merge companies; delete a company; edit the catalogue; read and import the SHEPHA list; change outreach rules; remove a do-not-contact entry; read the audit log. | `requireAdmin` in `routes/research.js`, `routes/companies.js`, `routes/outreach.js`, `routes/settings.js` | access policy (waits for roles) | [ ] |
| R-PERM-06 | Template owner or admin: write a new version of the criteria; start a session. | `routes/research.js` `assertMandateManager()` | access policy (waits for roles) | [ ] |
| R-PERM-07 | Any staff member: general settings; companies, contacts, deals, workflows, activities, meetings, tasks; watch lists (delete: importer or admin); excluded companies (add, edit, remove); do-not-contact (add); opt a contact out; the whole draft queue (see, edit, approve, reject, mark sent), whoever owns the card. | `routes/*.js` without `requireAdmin` | access policy (exists for persons) | [ ] |

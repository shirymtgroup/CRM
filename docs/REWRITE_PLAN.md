# YMT rewrite plan (draft 3)

Status: steps 0 to 5 built and live; step 6 in progress · last updated 2026-12-14 (first draft 2026-12-09)

This draft replaces drafts 1 and 2. The earlier stack (Python, SQLAlchemy, SQLite, a FastAPI or Cloudflare Workers backend, a server-side cache) is gone: the decisions of 2026-12-09 led to a simpler design with no custom backend.

## 1. Goal

Recreate the YMT app with the same CRM behaviour and data, on a structure that is easier to change, and move all AI work out of the app to each person's own Claude.

| | Today | Target |
|---|---|---|
| Frontend | React 19 + Vite, JavaScript | **React 19 + Vite, TypeScript (strict)**, TanStack Query |
| Backend | Node, Express, 325 hand-written SQL queries | **No custom backend.** The app talks to Supabase directly |
| Database | SQLite, one file | **Supabase Postgres**, from the first day |
| Login | The app's own accounts and sessions | **Sign in with Google**, through Supabase Auth, for listed e-mail addresses only |
| Business rules | Mixed into the route files | Calculations and validation in one shared TypeScript package; the gates that must never be skipped in the database |
| AI | Inside the app through API keys | **None in the app.** Each person's own Claude works on the CRM through an MCP server (section 6) |
| Hosting | One container with a disk | Supabase + static files on Cloudflare |
| Tests | 14 API test files, no UI tests, no CI | Rule tests, database policy tests, component tests, **Playwright** end-to-end with visual checks, Storybook, CI |
| Names | Code names lag behind the product | One glossary (section 5) |
| Caching | None; every screen refetches | Browser query cache, kept fresh by live updates from the database |

Not goals: new features, a visual redesign, or changing the rule that a person decides and a person sends.

### Scope: what is not rebuilt

The new app contains only what the **Focused** view shows today (list from `client/src/app/viewMode.jsx`), minus all in-app AI.

| Dropped | What it was |
|---|---|
| Inbox | The old daily hub. Today and the lead-flow board replace it |
| Old lead search and trigger log | Manual criteria search; triggers on a company; the company's Triggers tab |
| Documents and signatures | Quotes, agreements, finalise, drawn signatures, the public signing page |
| Suppliers & experts (Network) | The directory and the company's Matches tab |
| Old Dashboard | Research metrics stays |
| Pipeline board | The drag-and-drop deals board. Leads, the lead page and the stages of an open lead stay. On the coming-soon list |
| Meeting prep sheet | |
| Company brief and template email | First approaches start from a lead |
| Partner share links | The company's Sharing tab and the public share page |
| Client discovery form | The company's Discovery tab, its settings screen and the public form. On the coming-soon list |
| Template editing screen | The two follow-up email templates stay as data and are used as they are |
| Old company fields | India activity, export markets, exports |
| Focused/Full switch | Only one view exists |
| All in-app AI | Claude and OpenAI adapters; the research runner and worker; server-side weekly runs; cost cap, AI usage log and AI settings; version comparison; "Run" and "Draft with AI" buttons; AI meeting summary; automatic reply classification |

### Start small: left out for now

Decided 2026-12-09: the first version carries only what is in real use. The local database shows these features were never used (0 rows on 2026-12-09), so they wait in `docs/COMING_SOON.md`:

| Left out for now | Evidence |
|---|---|
| Reply handling: stored replies, classification, answer drafts, the approved-answers library | 0 replies, 0 approved answers. A person still sets "Replied" on the board by hand |
| Reading replies from Gmail | No Google account was ever connected |
| Google Calendar sync and the day/week/month calendar | No Google account connected; 1 meeting in total. A simple meeting record stays |
| Apollo and Lusha contact search | No key was ever saved |
| The team's own criteria entries | 0 rows |
| Roles (admin and staff) | One user today. Every listed person gets full access; roles return with the second kind of user |

What is in real use and therefore built first: search templates (7), leads (35, made from 35 lead cards and their 30 deals), companies (35), contacts (18), first-approach and follow-up drafts (13), activities (39), tasks (17), watch lists (6, with 215 entries), excluded companies (31, kind `company` of the exclusion list), the offerings catalogue (26).

The do-not-contact and SHEPHA kinds of the exclusion list are empty too, but they are gates, not features, so they are built.

With these gone, **no page is public any more**: everyone who reaches the data is signed-in YMT staff or their agent. That is what makes the direct design safe enough.

In the local database on 2026-12-09 the tables behind the dropped features were empty (documents, signatures, share links, suppliers, triggers, discovery forms: 0 rows). The import script repeats that check and stops if any of them holds data.

## 2. Decisions (all 2026-12-09)

1. Only the Focused view is rebuilt. Dropped features that may return are kept in `docs/COMING_SOON.md`.
2. No AI inside the app. Agents work through MCP, on each person's own Claude subscription.
3. An agent only adds and proposes. It never decides, moves a stage, approves or sends.
4. Agents read the whole CRM, contact details included. Restrict later if it becomes a problem.
5. **Supabase direct, no custom backend.** Supabase from the first day; no SQLite stage.
6. Login is Supabase Auth from the start, for people and for agents, using **Sign in with Google**. Only e-mail addresses on an allow-list get in.
7. Everything is TypeScript: the app, the shared rules, the MCP server and the Supabase functions.
8. The data interface is designed fresh. The old app is not kept running against the new system.
9. The old app is frozen during the rewrite.
10. The names in section 5 are approved.
11. Scheduled searches use Claude routines. Nothing is scheduled for AI on the server.
12. Playwright tests are written in TypeScript. Visual checks and Storybook are included.
13. **Start small.** Whatever is not in real use today is left out and listed in `docs/COMING_SOON.md`, to be added back one piece at a time.
14. No timelines are tracked in this plan. Steps have an order and a "done when", nothing else.
15. One Supabase project on the free plan for now, in London (eu-west-2), under the YMT organisation. People sign in again from scratch; nothing is carried over from the old accounts.

## 3. Architecture

```
 Each person's browser                    Each person's Claude
 React app (static files                  (Claude Code / Claude app)
 served by Cloudflare)                             |
        |                                     MCP server
        |  signed in as the person            (thin TypeScript layer)
        |                                          |  signed in as the person,
        +---------------------+--------------------+  marked as an agent
                              |
                         S U P A B A S E
        Auth  ·  Postgres with access policies, gate functions, audit triggers
        Live updates  ·  a few functions for secrets and scheduled jobs
```

### Where each kind of rule lives

| Kind of rule | Lives in | Examples |
|---|---|---|
| Calculations and validation | `packages/domain` (pure TypeScript, used by the app, the MCP server and the Supabase functions) | Score and tier, size bands, lead-flow step, next action, opt-out words, message rules ("פרסומת", opt-out sentence), input checks |
| Who may read or change what | Database access policies | Signed-out and unlisted callers get nothing; what an agent may touch |
| Gates that must never be skipped, and changes that touch several tables at once | Database functions, called by the app and the MCP server | Submit a lead (duplicates, exclusions); review a lead (Accept opens it at the first stage); approve a draft; mark it sent; opt-out hold; close a company |
| Things that must always be true | Database constraints | One first approach per person; one lead per company and evidence source; valid status values |
| Who did what | Database triggers | The audit log, with a mark when the writer was an agent |
| Anything the browser cannot do | Supabase functions | Confirming a quoted source; later the hosted MCP server |

Plain edits with no gate (a company's fields, a contact, a task, a note) go straight to the tables, protected by the access policies.

### Security model

- **The address and the public key of the Supabase project are inside the app and are not secrets.** Anyone can send requests to the project. What protects the data is that every table has access policies, and they give a caller without a valid sign-in nothing.
- **Signing in yields a personal token.** Every request carries it, and the database evaluates the policies for that person.
- **A signed-in person can also call Supabase without the app** (a script, a tool, their agent). This is accepted and expected. It is why the rules that matter legally or for data integrity sit in the database, where the caller's tool makes no difference, and only convenience rules sit in the app.
- **The one key that bypasses all policies (the secret key) never reaches the browser or the MCP server.** Only Supabase functions hold it.
- **Sign-in is by Google, and only for e-mail addresses on an allow-list.** Anyone else who signs in with Google is refused before an account is created. The exact switch for this is confirmed in the foundations step.
- **An agent's token says which client it came from.** Policies and gate functions read that mark and refuse decisions, approvals, sends and stage moves from an agent, so "only add and propose" is enforced by the database, not by good behaviour.
- **Every table gets policy tests** (section 10). A table without policies is the classic mistake of this design, so CI fails if any table has none.

### Supabase functions (the only server-side code)

| Function | Why it cannot run in the browser |
|---|---|
| `evidence-check` | Fetches a source page and confirms the quoted sentence is on it; browsers are not allowed to fetch other sites' pages |
| `mcp` (at deployment) | The MCP server reachable from Claude's cloud routines |

Functions for Google Calendar, Gmail and the contact providers come back with those features (`docs/COMING_SOON.md`).

## 4. Directory structure

```
apps/web/                     the React app
  src/
    app/                      shell, router, providers, navigation, PWA
    features/<area>/          companies, crm, drafts, outreach, meetings,
                              research-templates, research-cards,
                              research-lists, settings, agent-access
      api.ts                  typed queries and mutations for the area
      pages/  components/  hooks/
    shared/
      ui/                     design-system primitives, each with a .stories.tsx file
      supabase/               client, generated database types, query keys, live updates
      i18n/  lib/
  .storybook/
packages/
  domain/                     pure rules and their tests; enums; glossary names
  mcp/                        MCP tools and prompts; entry points for local use and for the Supabase function
supabase/
  migrations/                 SQL: tables, policies, gate functions, triggers
  functions/                  the functions of section 3
  tests/                      policy and gate tests
  seed/                       scenarios for tests
e2e/                          Playwright specs, fixtures, page objects
tools/import-legacy/          one-time copy from ymt.db
tools/backup/                 export the whole database to a dated file
docs/                         this plan, GLOSSARY.md, COMING_SOON.md, rule inventory
```

Rules for what goes where:

| Place | Holds | Must not hold |
|---|---|---|
| `packages/domain` | Pure functions: input in, result out | Network calls, database access, React |
| `features/<area>/api.ts` | Every read and write of that area | Rules, UI |
| `features/<area>/pages`, `components` | Screens | Direct Supabase calls (they go through `api.ts`) |
| `supabase/migrations` | Structure, policies, gates | Calculations that `domain` owns |
| `packages/mcp` | Tool definitions that call `domain` and Supabase | Rules of its own |

A lint rule enforces the import directions. The old `server/`, `client/` and `shared/` folders are deleted at cut-over.

## 5. Naming (approved)

One rule: **one concept, one word, the same in the screens, the code and the database.** The new schema uses the new names from the start; the import script maps old to new.

The data model was simplified on 2026-12-10 (29 tables became 20): `docs/SCHEMA_SIMPLIFICATION.md` has the changes and where every old row went. The table below shows the result.

| Today in code | New name | Why |
|---|---|---|
| `mandates`, `mandate_versions` | `search_templates`, `search_template_versions` (screen: "Search templates") | Saved criteria for a search. "Agent" now means a person's own Claude |
| `research_runs` | `search_sessions` | One sitting in which an agent searched for one template |
| `opportunities` and `deals` | `leads` | One record from review until won or lost: a card and its deal were always one to one. "Opportunity" in a CRM normally means a deal |
| `workflows` | (gone) | A lead has three fixed stages: approach, meeting, quote |
| journey | `lead_flow_step` | Matches the board |
| `run_drops` | `search_sessions.skipped` | The companies a session left out, kept on the session |
| `facts`, `sources` | `evidence_facts`, `evidence_sources` | Too generic alone |
| `contact_proposals` | `contacts` with status `suggested` | Confirming is a status change, not a copy to another table |
| `blocked_companies`, SHEPHA exclusions, `suppressions` | `exclusions`, with a `kind`: `company`, `shepha`, `email`, `phone`, `linkedin`, `domain` | All three say "do not touch this, because…" |
| `approvals` | `drafts` | A row is a drafted text with a status; "approved" is one of its states |
| `interactions` | `activities` | Standard CRM word |
| `services` (catalogue) | `offerings` | "Service" is overloaded |
| `COLD_KINDS` | `UNSOLICITED_KINDS` | The legal term |
| `spec2211`, `applySpec2211`, `release5.test.js` and similar | Named by content | Dates and release numbers mean nothing later |

Three "status" ideas get fixed names: the **status** of a lead (one for its whole life: needs_review, manual_assignment, verify, deferred, rejected, open, won, lost), the **lead-flow step** of a company on the board, and the **stage** of an open lead.

Names that stay: companies, contacts, meetings, tasks, watch lists. A company's other names and its market status are columns of `companies`; a task belongs to a listed person (`tasks.assignee_id`).

`docs/GLOSSARY.md` is the reference: each term, its Hebrew and English label, its code name and a one-line meaning. A new concept is added there before it is added to the code.

## 6. Agent access (MCP)

"Agent" means a person's own Claude connected to the CRM.

### How it is built

- A thin TypeScript MCP server (`packages/mcp`). Each tool validates with `packages/domain` and then calls Supabase **as the signed-in person**. It has no rules of its own and no special key.
- The agent signs in through Supabase Auth, which supports the sign-in that MCP clients expect: the person signs in with Google and confirms on an "allow my agent" page in the app. No separate tokens to manage; removing a person from the allow-list cuts their agent off too.
- **Proof of concept:** the MCP server runs on the person's own computer, started by Claude. Nothing is hosted.
- **After deployment:** the same code also runs as a Supabase function at a public address, so Claude's cloud routines and the Claude apps can reach it. Until then, scheduled searches must run from the person's computer.

### What an agent may do

| May | May not (refused by the database) |
|---|---|
| Read the whole CRM: companies, contacts with e-mail and phone, leads and their stages, activities, tasks, meetings, drafts, search templates, past sessions, lists, outreach rules | Use the key that bypasses the policies (it is never given to it) |
| Log a search session, its findings and skipped companies | Accept, reject or defer a lead |
| Create a lead (enters the review queue as needs_review) | Approve a draft or mark it sent |
| Suggest a contact (a contact with status suggested, waiting for confirmation) | Move a lead's stage or lead-flow step, close a company |
| Write a draft message: first approach or follow-up | Change settings, users, outreach rules, search templates |
| Add a note, create a task, propose a stage change as a task | Delete anything; remove a do-not-contact or excluded entry |

Everything an agent writes is marked "by <person>'s agent" on the record and in the audit log.

### Tools (first set)

| Tool | What it does |
|---|---|
| `list_search_templates`, `get_search_template` | The criteria defined in the UI |
| `start_search_session` | Opens a session; returns the criteria, the evidence rules and what to skip |
| `check_company` | Already in the CRM, excluded, on SHEPHA's list or checked recently? Returns stage and history |
| `submit_lead` | One finding with classification levels and evidence for every value |
| `record_skipped_company` | A company looked at and left out, with the reason |
| `finish_search_session` | Closes the session with a summary |
| `search_companies`, `get_company`, `get_lead`, `list_leads`, `list_drafts`, `list_tasks`, `list_search_sessions` | Reading, with filters and paging |
| `suggest_contact` | A decision maker with job title and the source naming them |
| `create_draft_message` | Applies the outreach rules and puts the text in the approval queue |
| `add_note`, `create_task` | Timeline note; task for a person |

Each active search template also appears in Claude as a ready-made prompt.

### How a search works

1. The team defines search templates in the UI.
2. The person asks their agent to run one, or a Claude routine does.
3. The agent opens a session, searches the web with its own tools and calls `check_company` per candidate.
4. For each fit it calls `submit_lead`. The database function checks duplicates and exclusions again and stores the lead as needs_review; `domain` computes size band and score.
5. The lead appears on the person's review queue at once (live update). The person reviews as today.

### Evidence

The old rule "a source link counts only if it came from the AI provider's own search" cannot be kept, because the search happens outside. Replacement: `evidence-check` fetches each source and confirms the quoted sentence is on the page. Unconfirmed cards still enter the queue, marked "evidence not confirmed" and sorted last. Pages that cannot be fetched (LinkedIn, logins) are marked "not checkable".

### What changes for the team

- No AI cost in the app, no cap, no AI settings.
- A search runs when a person or their Claude routine starts it.
- **Privacy:** what the agent reads passes through that person's Claude account, including contact details, notes, meetings and leads. Section 12 lists the two checks to make.

## 7. Caching and speed

There is no server cache, because there is no server of ours. Speed comes from three things:

1. **Browser query cache (TanStack Query).** A screen you return to shows at once and refreshes in the background. Reference data (settings, offerings, custom criteria) is kept for ten minutes or more; lists and detail pages for seconds. Each mutation names the queries it invalidates; keys are built in one file per area. Optimistic updates for moving a card, ticking a task and approving. Prefetch on hover for card and company links. The cache is in memory only and cleared on sign-out.
2. **Live updates instead of polling.** The app subscribes to changes on the tables behind the board, the review queue, the approval queue and the counters. When anyone, including an agent, changes a row, the matching queries refresh. So the cache can be kept long without showing stale data.
3. **Few round trips.** Each request to Supabase crosses the internet, so a screen should need one or two, not thirty: a card or company is fetched with its related rows in one request; the board, Today, the counters and the metrics each come from one database view or function; lists are paged; indexes are checked with `EXPLAIN` on the real data.

Gates never depend on any cache: the database checks them at the moment of the write.

## 8. Order of work

Each step ends in something that works on real data, and its tests are written inside the step.

| Step | Content | Done when |
|---|---|---|
| 0. Foundations | Supabase project; repository skeleton and CI; full schema with the new names; baseline policies; Sign in with Google with the allow-list; `import-legacy` run on the real data; two short trials: `domain` code inside a Supabase function, and the agent mark in the token | Real data is visible in Supabase; a signed-out request gets nothing; CI is green |
| 1. Shell and CRM core | App shell, navigation, both languages, design system in TypeScript with stories; companies, contacts, leads and their stages, tasks, activities, Today, the lead-flow board | These screens work on real data |
| 2. Research | Search templates, leads in review, the submit and review gates, scoring in `domain`, watch lists, the exclusion list (excluded companies and the SHEPHA list), import and export, metrics | Scores match the old code on every real lead; review works end to end |
| 3. Outreach | Drafts and the approval gates, do-not-contact (the address kinds of the exclusion list), outreach rules, first approach, follow-ups | Every legal gate has a database test and is refused when violated |
| 4. Agent access | MCP server, tools, prompts from templates, the "allow my agent" page, agent limits in the database | A real Claude session runs a search from a template and the leads appear in review; each "may not" is refused |
| 5. Meetings | A meeting record with time, people, summary, decisions and tasks | A meeting can be scheduled and closed from a lead |
| 6. Hardening | The Playwright flows, visual reference images, policy tests for every table, the rule inventory fully ticked | The proof-of-concept checklist in section 11 is complete |
| Deployment | Static hosting on Cloudflare, the address, the MCP function for cloud routines | The deployment checklist in section 11 is complete |

### Status (2026-12-14)

| Step | Status | Where it stands |
|---|---|---|
| 0. Foundations | Done, live | Project `CRM` in London; migrations 1–5; sign-in with Google and the allow-list; real data imported (`tools/import-legacy`) |
| 1. Shell and CRM core | Done, live | Web shell, companies, contacts, leads and stages, tasks, activities, Today, the lead-flow board; migrations 6–9 |
| 2. Research | Done, live | Search templates, review and its gates, scoring in `packages/domain` (replayed against the old code by `tools/score-parity`), watch lists, the exclusion list; migration 10 |
| 3. Outreach | Done, live | Drafts and the approval gates, do-not-contact, outreach rules, follow-ups; migration 11 |
| 4. Agent access | Done, live | MCP server (`packages/mcp`), the `mcp` function deployed, agent limits in the database; migration 13 (`docs/AGENT_ACCESS.md`) |
| 5. Meetings | Done, live | Schedule, change, cancel and complete a meeting; migration 12 |
| 6. Hardening | In progress | **Database half done, not yet pushed:** migration 14 (no direct writes beside the gates, foreign-key indexes, the remaining database rules), the access matrix for every table (`supabase/tests/policies.test.mjs`), the rule inventory reconciled (`docs/rule-inventory.md`: 13 rules open), `docs/OPERATIONS.md`. **Open:** Playwright flows and visual reference images (being built in `apps/web/e2e`), a backup taken and one restore tried, the old app switched off |
| Deployment | Partly | The `mcp` function answers at its address; the web app is not yet on Cloudflare |

## 9. Keeping behaviour identical

The app encodes many small rules: legal outreach gates, duplicate detection, scoring, the approval states. Five guards:

1. **A rule inventory** (`docs/rule-inventory.md`), built in step 0 from the README, the route code and the 14 old test files. Each rule gets one of four homes: `domain`, a database gate, "dropped with its feature", or "waits with its feature in COMING_SOON". Each kept rule names the test that proves it.
2. **The old tests are rewritten**, not ported line by line: a rule in `domain` gets a unit test, a gate gets a database test. Tests of dropped and postponed features and of AI runs are left out, and the inventory records that.
3. **Replay on real data.** Old and new code are both JavaScript, so the old scoring, size-band, lead-flow-step and next-action functions are run side by side with the new ones over every real row, and the outputs compared.
4. **The research instructions are carried over.** Today's prompts (how to search, what counts as evidence, what to skip, how to classify) become the text the MCP server hands to the agent, stored as files with a snapshot test.
5. **What the runner enforced moves to the submit gate.** Every reason the runner dropped a company (no Israeli connection, no proven export, already in the target market, below minimum size, revenue floor, SHEPHA list, stale source) becomes a check on `submit_lead`, each with a test.

## 10. Test strategy

| Layer | Tool | Covers | Target |
|---|---|---|---|
| Rules | Vitest on `packages/domain` | Scoring, bands, steps, message rules, validators | 90% lines |
| Database policies and gates | SQL tests run by the Supabase CLI | Every table: signed-out gets nothing, a listed person gets access, an unlisted Google account gets nothing; every gate refuses its violation; every "may not" refuses an agent | Every table and every gate; CI fails on a table without policies |
| Supabase functions | Deno tests | Each function: success, refusal, bad input | Each function |
| Agent access | Vitest with an in-memory MCP client against a test database | Every tool; one scripted full search session | Every tool |
| Components | Vitest + Testing Library | Forms, tables, feature components, both languages | 75% lines |
| Design-system stories | Storybook, run as tests | Every primitive in `shared/ui` | Every primitive has stories |
| End-to-end | Playwright (TypeScript) | The flows below, desktop and phone, Hebrew and English | All green |
| Accessibility | axe inside Playwright | Every main screen | No serious or critical findings |
| Visual | Playwright screenshot comparison | The key screens below | No unapproved difference |

**Where the tests run.** CI starts a complete throwaway Supabase on the build machine, applies the migrations, seeds a scenario and runs everything against it. Day-to-day work uses the hosted project and needs no Docker; tests that wipe data run only in CI, never against the hosted project.

Playwright flows, each from a seeded scenario, with a test sign-in in place of Google. Where a flow needs an agent, a script plays it by calling the MCP tools:

1. Sign in and out; an e-mail address that is not on the allow-list is refused.
2. An agent submits a lead for a search template → it appears in review with its score → Accept → the lead opens at the first stage. A duplicate and an excluded company are refused.
3. Reject and Defer a lead, with the required reason and date.
4. First approach: pick a person → write the message, or open the draft an agent created → edit → approve → mark as sent → the timeline shows it.
5. Outreach blocked by do-not-contact and by an uncleared country.
6. Follow-up: a first approach with no reply becomes due → draft → approve; the cap on follow-ups holds.
7. Lead-flow board: move a lead; set "Replied" by hand; close a company as won and as lost.
8. Import a company list (CSV and Excel, including Windows-1255); bad rows reported.
9. Schedule a meeting from a lead → write the summary → tasks created.
10. Settings: change the outreach rules, edit a search template, edit the offerings catalogue.
11. An agent tries each forbidden action and is refused; its entries are marked as an agent's.
12. Right-to-left layout and language switch on the main screens.
13. Installable-app checks: manifest; the service worker caches the app shell only.

### Storybook for the design system

Storybook shows each design-system primitive (button, badge, card, dialog, table, tabs, tooltip, toast, stepper, file picker and the rest of `shared/ui`, about 18 components) on its own page, in every state, without starting the app or the backend.

- **A story per state:** for example a button as primary, secondary, danger, disabled and busy; a table empty, loading, with rows and with an error.
- **Switches in the toolbar** for Hebrew/English (which also flips the direction) and for light/dark theme, so every primitive can be looked at in all four combinations.
- **Stories are also tests.** Storybook's Vitest addon runs every story in a real browser as part of the frontend test run: the story must render, its scripted interaction (open the dialog, press Escape, focus returns) must pass, and the accessibility check must pass. So a story cannot go stale without failing CI.
- **Scope limit:** primitives only. Feature screens need data, login and routing; they are covered by component tests and Playwright. Stories for whole pages are not written.
- **No second set of screenshots.** Pictures are compared only at page level (below). If primitives later need their own, Playwright can photograph the stories with the same mechanism.
- **In CI:** the stories run with the frontend tests, and the static Storybook site is built to prove it still builds. Publishing that site somewhere for the team to browse is optional and not in the first round.
- **Rule for new primitives:** a component enters `shared/ui` together with its stories, in the same pull request.

### Visual checks

Playwright takes a screenshot of each key screen and compares it with an approved reference image stored in the repository. A difference fails the test. This catches layout breaks that no other test sees, above all in right-to-left layout, where a mirrored screen can break without any error.

- **Screens (about ten):** login, lead-flow board, Today, research review, a lead page, a company file, the approval queue with a draft open, a search template, the watch lists, and the settings screen.
- **Variants:** each screen in Hebrew (RTL) and English (LTR), on a desktop and a phone viewport, in the light theme. That is about 40 images. Dark theme is checked on three screens only (login, board, lead page).
- **Stable input:** the same seeded database, a fixed clock, animations switched off, and the app's bundled Heebo font, so the same code always gives the same picture.
- **One rendering environment:** reference images are created and compared only inside the Playwright Docker image, in CI and locally through one script. Fonts render differently on Windows and Linux, so images made on a developer's PC would fail in CI.
- **Tolerance:** a small pixel-difference allowance (about 1%) to ignore anti-aliasing noise.
- **Changing a design on purpose:** the developer runs the update command, and the changed images appear in the pull request, where the reviewer sees before and after. Approving the pull request approves the new look.
- **Scope limit:** only the listed screens. More screens mean more images to re-approve after every design change, so the list grows only when a real layout bug escapes.

CI (GitHub Actions) on every push: lint and type-check, rule tests, database tests, function tests, MCP tests, component tests with the stories, build, Storybook build, Playwright (flows, accessibility, visual). There is no CI today, so this is new.

## 11. Tooling, deployment and checklists

- **Workspace:** npm workspaces, TypeScript strict everywhere, ESLint with import-direction rules, Prettier, Vitest, the Supabase CLI for migrations, tests and generated database types (regenerated on every migration, so a schema change that breaks the app fails the type check).
- **The Hebrew/English key check** is kept and made type-safe.

| Piece | Where | Notes |
|---|---|---|
| Database, login, functions, live updates | **Supabase**, one project, free plan, region London (eu-west-2) | The project was created there by the team; moving region means a new project |
| The app's files | **Cloudflare** static hosting | Free; serves the built React app over HTTPS |
| MCP server | The person's computer at first; a Supabase function at deployment | Same code |

No data passes through Cloudflare: it only delivers the app's files. The browser and the MCP server talk to Supabase directly.

**What the free plan means, and what the plan does about it**

- **A free project is paused after about a week with no activity.** It wakes from the dashboard. With daily use this does not happen.
- **No automatic backups on the free plan** (Supabase backs up Pro, Team and Enterprise projects daily; it recommends that free projects export their data regularly). So `tools/backup` (not built yet; until then the commands in `docs/OPERATIONS.md`) exports the whole database to a dated file on your computer; run it weekly, and before every migration. This replaces the old "Download backup" button.
- **One project means development and real use share one database.** Migrations are therefore tried on CI's throwaway database first, and a backup is taken before each one is applied. A second project for production is on the coming-soon list.

**What you need to set up for Sign in with Google** (about 15 minutes, once; the secrets are typed by you, never by an agent)

1. In Google Cloud Console: create a project, set up the consent screen (type External, published; only the basic e-mail and profile permissions, which need no Google review).
2. Create an OAuth client of type "Web application" and add this redirect address: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. In the Supabase dashboard → Authentication → Providers → Google: switch it on and paste the client ID and client secret.
4. In Supabase → Authentication → URL configuration: add the app's addresses (`http://localhost:5173` now, the Cloudflare address at deployment).
5. Add your own e-mail address to the allow-list.

**Moving the data**

- `import-legacy` copies every kept table from `ymt.db` into the new schema with the new names, in dependency order, then compares row counts per table. Tables of dropped and postponed features are skipped after confirming they are empty.
- The old database has one user. Everything that user owned is assigned to the first person who signs in with Google.

**Proof-of-concept checklist (end of step 6)**

- [ ] Every rule in the inventory has a home and a passing test. (311 of 324 have a status of done, moot or postponed; 13 are open, listed at the top of the inventory.)
- [x] Every table has policies and policy tests; a signed-out request gets nothing. (`supabase/tests/policies.test.mjs`, migration 14.)
- [ ] All Playwright flows pass, including visual checks.
- [ ] You have connected your Claude and run one real search from a template.
- [ ] A backup file exists and one restore has been tried on CI's throwaway database.
- [ ] The old app is switched off; `server/`, `client/`, `shared/` are deleted; README and install guide rewritten. (The README describes the new app; the old app's README is kept in `docs/OLD_APP_README.md` until cut-over.)

**Deployment checklist**

- [ ] The app is served over HTTPS at its address and installs on phone and desktop.
- [ ] The app's address is added to Supabase and to the Google client.
- [ ] The MCP function answers at its public address, refuses unsigned calls, and a Claude routine completes a search through it.
- [ ] Removing an e-mail address from the allow-list cuts off that person and their agent at once.
- [ ] The Data & privacy screen and the README describe the new data flows.

## 12. Open items

Nothing blocks the start. Two checks remain for you, outside the code:

1. **The data terms of your Claude plan.** What the agent reads passes through your Claude account; training and retention settings differ between personal and team plans.
2. **What your NDAs with partners allow**, before partner or client data is read by an agent.

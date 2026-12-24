# YMT CRM redesign

Status: Phase 1 complete · 2026-12-09 · Prototype: `design/prototype/index.html` · Judgement calls: `design/decisions.md`

This document is the specification for the user interface of the rebuilt app (`apps/web`). It uses the vocabulary of
`docs/GLOSSARY.md`. Where it disagrees with `docs/DESIGN_SYSTEM.md` (the old design), this document wins. Sections 1 to 10
are the plan of the redesign; **where section 11 disagrees with them, section 11 wins**.

Contents: 1 Audit · 2 Principles · 3 Information architecture · 4 Tokens · 5 Components · 6 Shared layouts ·
7 Screens · 8 Keyboard · 9 States, accessibility, RTL · 10 What Phase 2 changes in code · 11 The app today

---

## 1. Audit of the old UI

### 1.1 Problems that repeat on every screen

| Problem | Where it shows | Effect |
|---|---|---|
| Everything is a card | Every page stacks bordered, shadowed cards with 18px titles; the lead-card page has about 14 | No hierarchy. The eye cannot tell the one important block from the thirteen others |
| Navigation mirrors the database, not the work | 13 sidebar items in 4 groups; "Research" alone has 8 | The daily loop (review → approach → follow up → meet → close) is spread over Review, Lead flow, Conversations, Approvals and Calendar |
| Tabs hide unrelated things | Review has 7 tabs (one is "Tasks"); Settings has 12; the company page has 5 | People hunt. Counts sit on tabs nobody opens |
| The same decision in several places | A lead card can be decided from the Next-action hero, the Decision panel and the Step select | Nobody is sure which control is "the" one |
| Page hops for small jobs | Lists link to full pages; editing swaps a card for a form; a draft opens in a sheet over a page that already shows it | Context is lost; Back is the main navigation tool |
| Forms instead of inline editing | Company details, deal details, template criteria (a 5-section form in a dialog, with nested dialogs) | Changing one value costs a whole form |
| Tables are weak | No sticky header, no sort, no row actions, cells wrap freely, `align-top` with mixed content heights | Hard to scan, impossible to compare |
| Heavy chrome | Navy sidebar, 2px+ shadows on every card, coloured group headers in the flow table (blue, amber, green, solid green, red) | Colour carries no meaning because everything is coloured |
| Phone is an afterthought | Wide tables scroll sideways; the board is 8 columns; the bottom bar has 6 items | The two things done on a phone (approve a draft, check today) take many taps |
| Agent-written content looks like human content | Drafts, cards and contacts from an agent have no visual mark | The rule "an agent proposes, a person decides" is invisible |

### 1.2 Screen by screen

| Old screen | What is wrong |
|---|---|
| Sign-in (`LoginPage`) | Username and password (gone). The brand panel explains the product in three bullets to people who use it daily. The lock note is the only useful text |
| Shell (`AppShell`) | 13 destinations. The count badge is the same amber for "6 cards" and "3 drafts" and never says which is urgent. Theme, language, install, shortcuts and logout are five loose icon buttons. On a phone: six tabs plus "More" |
| Today (`TodayPage`) | Nine equal tiles (one per lead-flow step) take the top of the screen and answer "how many", not "what now". The work list is three cards of text rows with no action on the row: every item needs a click, a page load and a search for the button |
| Approval queue (`ApprovalsPage`) | A vertical stack of full editors, each with a 14-row textarea, so one draft fills the screen and the queue is invisible. Up to four competing buttons (Approve & send, Approve, Save, Reject). The legal rule is a yellow notice to read, not a check that passes or fails. The manual-send sequence repeats the main action in a collapsed block |
| Calendar | A day/week/month grid for one meeting in total. Google sync is postponed. The useful parts (meetings waiting for a summary, open tasks) are under the grid |
| Meeting summary (`MeetingCompletePage`) | A three-step wizard on its own page for what is one form; the AI box leads |
| Lead flow table (`FlowTable`) | Nine colour-coded group headers. Seven columns of similar weight; the next action is plain text among them. A native select in the Stage cell and a native date input in every row make the table look like a spreadsheet of form controls. Header has six actions (toggle, export, import, select, add, run) |
| Lead flow board | Eight columns at 208px minimum: about four fit on a laptop. Cards say the company and a chip, no date, no person |
| Lead-card page (`CardPage`) | The longest page in the app. After the header, step bar and next-action hero come: evidence, two notices, a 13-row "initiative" list, the first-approach panel with a full editor nested in it, a 16-row classification list, a markets table, a facts table, other initiatives; and a side column of up to seven cards (score, assign, decision, pipeline, decision makers with three selects per person, calibration). The reader has to assemble "why is this a lead" from four blocks |
| Review (`ReviewPage`) | A table of eight dense columns where each cell has two lines; deciding needs a page load per card. Two different "mine / everyone" toggles. "Tasks and reminders" is a tab here |
| Conversations | A third list of the same companies (after Lead flow and Review). Actions only on one of three tabs. The thread page nests editors inside the thread and keeps an "add a reply" form open at all times |
| Search templates ("Agents") list and page | The page is five cards: criteria (14 rows), runs table, calibration, settings (10 fields), versions. Editing opens a five-section form in a dialog with nested dialogs. AI budget and price tables lead the list page |
| Watch lists | Fine as a list; the detail table mixes selection, status and navigation in one cell ("Excluded" / "Open card" / "card in file") |
| Excluded companies | The add form sits permanently above the list; filter chips grow without limit |
| Outreach report | Seven equal tiles, no period, no trend |
| Research metrics | A 14-column table with two free-text columns (reject reasons, skip reasons) |
| Companies list | Five thin columns; nothing says where each company stands or what is next |
| Company page | Four summary tiles, a blue "next step" panel, then five tabs. The timeline (the thing people come for) is on the third tab, sharing it with deals and a form |
| Deal page | A stepper that cannot be clicked, a details card that turns into a form, a follow-up card, an origin card, a timeline and a log form |
| Settings | 12 tabs. Two cards with the same Hebrew title. Legal outreach rules live here, far from the drafts they govern |

---

## 2. Principles

1. **One next step, in one place.** Every record (lead card, company, deal, draft) shows its next step in the same
   block, in the same position: under the title, above everything else, with exactly one primary button. Lists show
   the same next step as a column. A decision has one control, never three.
2. **Queues, not pages.** Work that repeats (reviewing cards, approving drafts) happens in a split view: the queue on
   the start side, the open item beside it, a fixed decision bar under it, `J`/`K` to move. No page load between items.
3. **Hierarchy by type and space, not by boxes.** The main surface is one white sheet. Sections are separated by
   space and a small bold title. Borders are hairlines. A filled background means something: amber = waits for you,
   blue = selected or the next step, green = done or confirmed, red = overdue or refused, violet = written by an agent.
4. **Dense where people scan, generous where people read.** Lists are 44px rows of 13px text. Evidence quotes and
   message bodies are 15px with 24–26px line height.
5. **Edit in place.** A value is changed where it is shown: click, change, Enter. Forms are kept for creating a
   record and for decisions that need a reason.
6. **Keyboard first.** `Ctrl K` reaches everything. Every queue action has a single key. Shortcuts are printed on the
   buttons they trigger.
7. **Agent work is always visible as agent work.** Violet, with the sparkle icon, wherever a row has `via_agent`.
8. **Both directions and the phone are first-class.** Logical properties only; every screen has a specified phone
   layout; the two phone jobs (today's list, approving a draft) take one tap from the tab bar.
9. **Calm.** Motion is 160–240ms, and only for things that appear, leave or move. No decoration without a meaning.

The brand stays recognisable through the logo mark, the sky-blue gradient of the mark (`#5DD3FA → #128EDD`) used as
the accent of the next-step block and on the sign-in page, the deep brand blue as the primary colour, the brand green
for "won", and Heebo.

---

## 3. Information architecture

### 3.1 Navigation: 13 destinations become 9

| Group | Destination | Route | Holds | Count shown |
|---|---|---|---|---|
| Work | **Today** | `/today` | What needs me, by date; my tasks; meetings to summarize | – |
| Work | **Review** | `/review` | Lead cards waiting for a decision, and the decided ones | cards to review (amber) |
| Work | **Lead flow** | `/flow` | Every accepted card by lead-flow step, as table or board | cards that need me (amber) |
| Work | **Outreach** | `/outreach` | Drafts to approve, approved drafts to send, people waiting for a reply or a follow-up, sent messages | drafts to approve + follow-ups due (amber) |
| Work | **Meetings** | `/meetings` | Upcoming, waiting for a summary, past | waiting for a summary (amber), else none |
| Work | **Call preparation** | `/calls` | Calls prepared in the call tool: the live presentation with what to say at each slide | – |
| Work | **Companies** | `/companies` | Every company; company and deal pages | – |
| Research | **Search templates** | `/search` | Templates, their versions and search sessions | – |
| Research | **Lists** | `/lists` | Watch lists, excluded companies, SHEPHA exclusions, do-not-contact entries | – |
| Research | **Reports** | `/reports` | Research metrics, outreach report | – |
| (footer) | Settings | `/settings` | Everything else | – |

Sidebar footer: Settings, then the signed-in person with agent status ("Agent connected" / "Agent not connected") and
two icon buttons (language, theme). Clicking the person opens a menu: Shortcuts (`?`), Install app, Allow my agent,
Sign out.

Phone tab bar (5): Today, Review, Lead flow, Outreach, More. "More" opens a sheet with the remaining destinations,
Settings and the person menu.

### 3.2 Routes

| Route | Screen | Notes |
|---|---|---|
| `/sign-in` | Sign-in | Only page outside the shell |
| `/today` | Today | Home; `/` redirects here |
| `/review` | Review queue | `?view=to-review` (default) `verify` `deferred` `decided`; `?card=<id>` selects a card in the split view |
| `/flow` | Lead flow | `?view=table` (default) or `board`; `?peek=<cardId>` opens the quick-view panel; filters in the query string |
| `/leads/:id` | Lead-card page | `?tab=lead` (default) `evidence` `outreach` `activity` |
| `/outreach` | Outreach | `?tab=approve` (default) `send` `waiting` `sent`; `?draft=<id>` or `?person=<contactId>` selects the item |
| `/meetings` | Meetings | `?meeting=<id>` opens the meeting panel (details, or the summary form when it is over) |
| `/calls`, `/calls/:id` | Call preparation | The list; one call in the tool. `?new=1` asks which company; `/calls/meeting/:id` goes to the preparation of a meeting |
| `/companies` | Companies list | `?new=1` opens the New company dialog |
| `/companies/:id` | Company page | `?tab=activity` (default) `tasks` `meetings` `outreach` |
| `/deals/:id` | Deal page | |
| `/search` | Search templates list | |
| `/search/:id` | Search template page | `?edit=<section>` puts one section in edit mode; `?version=<n>` shows an old version read-only |
| `/lists` | Lists | `?tab=watch` (default) `excluded` `shepha` `do-not-contact` |
| `/lists/watch/:id` | Watch list page | |
| `/reports` | Reports | `?tab=research` (default) `outreach` |
| `/settings` | Settings | `/settings/:section`: `general`, `workflows`, `outreach-rules`, `offerings`, `people`, `agent-access`, `data`, `audit` |

### 3.3 Old routes to new

| Old | New | What changed |
|---|---|---|
| `/today` | `/today` | Rebuilt as an action list; also takes the "Tasks and reminders" tab of old Review |
| `/approvals` (rewrite: `/drafts`) | `/outreach?tab=approve` and `?tab=send`, `?tab=sent` | A split queue; rejected drafts are a filter of Sent |
| `/conversations`, `/conversations/:contactId` | `/outreach?tab=waiting&person=:contactId` | The third list disappears; the thread is the detail pane, and also the Outreach tab of the lead card |
| `/calendar` | `/meetings` | A list, not a grid (calendar sync is postponed) |
| `/meetings/:id/complete` | `/meetings?meeting=:id` | One form in a panel instead of a three-step page |
| `/flow` | `/flow` | Quiet table, quick-view panel, fewer header actions |
| `/research` | `/review` | Split view. Its tabs: To review, To verify, Keep in touch → the view switch; Accepted, Rejected → "Decided"; Manual assignment → the filter "No owner"; Tasks → Today |
| `/research/cards/:id` | `/leads/:id` | Rebuilt as a workspace with four tabs and a rail |
| `/research/mandates`, `/:id` (rewrite: `/research/templates`) | `/search`, `/search/:id` | Read-first page with per-section editing |
| `/research/watch-lists`, `/:id` | `/lists?tab=watch`, `/lists/watch/:id` | |
| `/research/blocked` (rewrite: `/research/excluded`) | `/lists?tab=excluded` | |
| Settings → SHEPHA list, Outreach rules → suppression list | `/lists?tab=shepha`, `/lists?tab=do-not-contact` | Every list that blocks a company or an address is in one place |
| `/research/metrics`, `/reports/outreach` | `/reports?tab=research`, `/reports?tab=outreach` | |
| `/clients`, `/clients/new` | `/companies`, `/companies?new=1` | "Companies" everywhere; New company is a dialog |
| `/companies/:id`, `/deals/:id` | same | Rebuilt |
| `/settings` | `/settings/:section` | 12 tabs become 8 sections in a side list |

The rewrite's `RENAMED_PATHS` map is extended with every old address in this table so old bookmarks keep working.

---

## 4. Design tokens

Runtime tokens are CSS variables on `:root`, switched by `html[data-theme="dark"]` (unchanged mechanism). Paste the
first block into `apps/web/src/shared/ui/tokens.css` and the second into `apps/web/src/index.css`.

### 4.1 Colour, elevation, motion (`tokens.css`)

```css
:root {
  color-scheme: light;
  /* Brand */
  --brand-navy: #0A2E5C; --brand-blue: #0B4A8F; --brand-sky: #22B4F0; --brand-cyan: #5DD3FA; --brand-green: #6AB04C;
  --brand-gradient: linear-gradient(135deg, #5DD3FA 0%, #22B4F0 50%, #128EDD 100%);
  /* Surfaces: canvas is the app frame and sidebar, surface is the content sheet */
  --canvas: #F3F5F8; --surface: #FFFFFF; --raised: #FFFFFF; --sunken: #F6F8FA; --hover: #F1F4F8; --selected: #E9F2FD;
  --line: #E4E8EE; --line-strong: #CDD4DE;
  /* Text */
  --fg: #0F1B2D; --muted: #45556B; --subtle: #5F6E84;
  /* Primary */
  --primary: #0B5CAD; --primary-hover: #094B8F; --on-primary: #FFFFFF; --primary-soft: #E9F2FD; --primary-line: #BBD7F5;
  --link: #0B5CAD; --focus: #1B7FE0;
  /* Meaning */
  --signal: #F59E0B; --on-signal: #0F1B2D; --signal-fg: #8A4B08; --signal-soft: #FFF4DF; --signal-line: #F6D9A0;
  --success: #2E7D32; --success-fg: #256B2A; --success-soft: #E8F5E4; --success-line: #BFE0B8;
  --danger: #C62828; --danger-fg: #B42318; --danger-soft: #FDEEEC; --danger-line: #F4C3BD;
  --agent-fg: #5B3FC4; --agent-soft: #F1EDFD; --agent-line: #D6CCF7;
  /* Charts */
  --chart: #22A3E6; --chart-2: #6AB04C; --chart-track: #E4E8EE;
  /* Kept for compatibility with existing components */
  --info-soft: var(--primary-soft); --info-line: var(--primary-line);
  --sidebar: var(--canvas); --sidebar-fg: var(--fg); --sidebar-muted: var(--muted); --sidebar-active: var(--surface);
  /* Elevation */
  --shadow-color: 15 27 45;
  --e1: 0 1px 2px rgb(var(--shadow-color) / 0.06);
  --e2: 0 4px 12px -2px rgb(var(--shadow-color) / 0.10), 0 0 0 1px rgb(var(--shadow-color) / 0.04);
  --e3: 0 20px 48px -12px rgb(var(--shadow-color) / 0.25), 0 0 0 1px rgb(var(--shadow-color) / 0.06);
  --scrim: rgb(10 18 32 / 0.40);
  /* Motion */
  --dur-instant: 90ms; --dur-quick: 160ms; --dur-base: 240ms; --dur-slow: 360ms;
  --ease-standard: cubic-bezier(0.2, 0, 0, 1); --ease-exit: cubic-bezier(0.4, 0, 1, 1); --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  /* Layout */
  --sidebar-w: 240px; --rail-w: 340px; --head-h: 56px;
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --canvas: #080C14; --surface: #0F1622; --raised: #162031; --sunken: #0B111B; --hover: #182233; --selected: #13294A;
  --line: #1E2939; --line-strong: #2D3B50;
  --fg: #E7ECF3; --muted: #A7B3C4; --subtle: #8593A8;
  --primary: #4C9CF0; --primary-hover: #6BB0F5; --on-primary: #06121F; --primary-soft: #12263F; --primary-line: #1F426E;
  --link: #7DB8F7; --focus: #7DB8F7;
  --signal: #FBBF24; --on-signal: #0F1B2D; --signal-fg: #FCD27A; --signal-soft: #2A2010; --signal-line: #5A4416;
  --success: #2E7D32; --success-fg: #86D08B; --success-soft: #10271A; --success-line: #1F4A2A;
  --danger: #C62828; --danger-fg: #F58B82; --danger-soft: #2D1516; --danger-line: #5A2424;
  --agent-fg: #B9A5F5; --agent-soft: #1E1A38; --agent-line: #3A3170;
  --chart: #4CB8F0; --chart-2: #8BC34A; --chart-track: #1E2939;
  --shadow-color: 0 0 0;
  --e1: 0 1px 2px rgb(0 0 0 / 0.4);
  --e2: 0 4px 12px -2px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(255 255 255 / 0.04);
  --e3: 0 20px 48px -12px rgb(0 0 0 / 0.7), 0 0 0 1px rgb(255 255 255 / 0.06);
  --scrim: rgb(0 0 0 / 0.6);
}
@media (prefers-reduced-motion: reduce) { :root { --dur-instant: 0ms; --dur-quick: 0ms; --dur-base: 0ms; --dur-slow: 0ms; } }
@media (max-width: 1180px) { :root { --sidebar-w: 60px; --rail-w: 300px; } }
```

Contrast ratios, computed with the WCAG formula on 2026-12-10 (AA needs 4.5:1 for text):

| Pair | Light | Dark |
|---|---|---|
| `--fg` on `--surface` | 17.3 | 15.3 |
| `--muted` on `--surface` | 7.6 | 8.5 |
| `--subtle` on `--surface` / `--canvas` / `--sunken` / `--selected` | 5.2 / 4.7 / 4.9 / 4.6 | 5.8 / 6.3 / 6.1 / 4.7 |
| `--on-primary` on `--primary` | 6.7 | 6.6 |
| `--link` on `--primary-soft` | 5.9 | 7.3 |
| `--signal-fg` on `--signal-soft` | 6.2 | 11.2 |
| `--on-signal` on `--signal` | 8.0 | 8.0 |
| `--success-fg` on `--success-soft` | 5.8 | 8.6 |
| `--danger-fg` on `--danger-soft` | 5.8 | 7.2 |
| `--agent-fg` on `--agent-soft` | 6.2 | 7.7 |
| white on `--success` / `--danger` (solid buttons) | 5.1 / 5.6 | 5.1 / 5.6 |

`--signal` (amber) is only ever a background under `--on-signal`, never text. The prototype was not run through an
automated accessibility checker; Phase 2 runs axe on the stories and screens.

### 4.2 Tailwind 4 mapping (`index.css`, replaces the current `@theme inline` block)

```css
@theme inline {
  --color-canvas: var(--canvas); --color-surface: var(--surface); --color-raised: var(--raised); --color-sunken: var(--sunken);
  --color-hover: var(--hover); --color-selected: var(--selected);
  --color-line: var(--line); --color-line-strong: var(--line-strong);
  --color-fg: var(--fg); --color-muted: var(--muted); --color-subtle: var(--subtle);
  --color-primary: var(--primary); --color-primary-hover: var(--primary-hover); --color-on-primary: var(--on-primary);
  --color-primary-soft: var(--primary-soft); --color-primary-line: var(--primary-line);
  --color-link: var(--link); --color-focus: var(--focus);
  --color-signal: var(--signal); --color-on-signal: var(--on-signal); --color-signal-fg: var(--signal-fg); --color-signal-soft: var(--signal-soft); --color-signal-line: var(--signal-line);
  --color-success: var(--success); --color-success-fg: var(--success-fg); --color-success-soft: var(--success-soft); --color-success-line: var(--success-line);
  --color-danger: var(--danger); --color-danger-fg: var(--danger-fg); --color-danger-soft: var(--danger-soft); --color-danger-line: var(--danger-line);
  --color-agent-fg: var(--agent-fg); --color-agent-soft: var(--agent-soft); --color-agent-line: var(--agent-line);
  --color-info-soft: var(--info-soft); --color-info-line: var(--info-line);
  --color-chart: var(--chart); --color-chart-2: var(--chart-2); --color-chart-track: var(--chart-track);
  --color-brand-blue: var(--brand-blue); --color-brand-sky: var(--brand-sky); --color-brand-cyan: var(--brand-cyan); --color-brand-green: var(--brand-green);
  --color-sidebar: var(--sidebar); --color-sidebar-fg: var(--sidebar-fg); --color-sidebar-muted: var(--sidebar-muted); --color-sidebar-active: var(--sidebar-active);
  --shadow-e1: var(--e1); --shadow-e2: var(--e2); --shadow-e3: var(--e3);
  --font-sans: "Heebo Variable", system-ui, "Segoe UI", Arial, sans-serif;
  /* Type scale: size and line height */
  --text-2xs: 11px; --text-2xs--line-height: 16px;
  --text-xs: 12px;  --text-xs--line-height: 16px;
  --text-sm: 13px;  --text-sm--line-height: 20px;
  --text-base: 14px; --text-base--line-height: 20px;
  --text-md: 15px;  --text-md--line-height: 24px;
  --text-lg: 16px;  --text-lg--line-height: 24px;
  --text-xl: 18px;  --text-xl--line-height: 26px;
  --text-2xl: 22px; --text-2xl--line-height: 28px;
  --text-3xl: 28px; --text-3xl--line-height: 34px;
  --text-4xl: 36px; --text-4xl--line-height: 42px;
  --radius-xs: 4px; --radius-control: 6px; --radius-card: 10px; --radius-panel: 14px; --radius-sheet: 14px;
  --ease-standard: var(--ease-standard);
}
body { background: var(--canvas); color: var(--fg); font-size: 14px; line-height: 20px; -webkit-font-smoothing: antialiased; }
```

### 4.3 Type

Heebo Variable only (self-hosted, weights 400, 500, 600, 700).

| Role | Size / line | Weight | Used for |
|---|---|---|---|
| `2xs` | 11 / 16 | 500–600 | Group labels in the sidebar, keyboard hints, counts |
| `xs` | 12 / 16 | 400–500 | Meta lines, badges, table headers, timestamps |
| `sm` | 13 / 20 | 400–600 | Tables, navigation, buttons, property lists, section titles (600) |
| `base` | 14 / 20 | 400 | Default body |
| `md` | 15 / 24 (26 in messages) | 400 | Reading text: evidence, quotes, message bodies, page title in the header bar (600) |
| `lg` | 16 / 24 | 600 | Next-step title, phone page title |
| `xl` | 18 / 26 | 700 | Panel and dialog titles, person name in the draft editor |
| `2xl` | 22 / 28 | 700 | Record title (company, lead card, deal) |
| `3xl` | 28 / 34 | 700 | Stat value, Today greeting, sign-in title |
| `4xl` | 36 / 42 | 700 | Sign-in brand headline (40/46 on desktop) |

Rules: negative letter-spacing (−0.01em on `2xl`, −0.02em on `3xl`+) only for Latin text (`:lang(en)`); never track
Hebrew. Uppercase only for English eyebrow and group labels. Numbers in tables and stats use `tabular-nums`.

### 4.4 Space, size, radius

- Spacing steps (Tailwind's 4px scale): 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64. Section gap in a record column 20;
  page padding 24 (desktop), 12–16 (phone); gap inside a row 8; inside a card 16.
- Control heights: 28 (`sm`), 32 (`md`, default), 40 (`lg`, the one primary action of a block). On a phone: 36, 40, 40,
  and every tap target is at least 40px high with 8px between targets.
- Row heights: table row 44 (56 on a phone, two lines), table header 34, group row 34, list item 52, nav item 32
  (44 on a phone), page header bar 56 (48 on a phone), phone top bar 52, phone tab bar 58 + safe area.
- Radius: 4 (keyboard hints, text marks), 6 (controls, small tags), 8 (segmented track, board cards, icon tiles),
  10 (cards, lists, the next-step block), 14 (the content sheet, panels, dialogs, the palette), 999 (badges, chips).
- Breakpoints: phone below 768; compact 768–1180 (sidebar becomes a 60px icon rail); wide above 1180. The record
  rail moves under the main column below 960. Split views stack below 768.

### 4.5 Elevation

`e1`: buttons, the content sheet, the active nav item, board cards. `e2`: hovered board card, menus, tooltips.
`e3`: side panel, dialogs, command palette, toasts. Cards inside the sheet have a hairline border and no shadow.

### 4.6 Motion

| What | Duration, easing |
|---|---|
| Hover, press, colour changes | `--dur-quick` standard; press scale 0.98 at `--dur-instant` |
| Panel slide-in (24px from the end edge + fade), palette and dialog rise (8px + fade) | `--dur-base` standard |
| An item leaving a queue after a decision (height collapses, then the next item is selected) | `--dur-base` exit |
| Progress and score fills | `--dur-slow` standard, from the reading start edge |
| Skeleton shimmer | 1.4s loop; off under reduced motion |

Removed: the floating sign-in logo, the pulsing step dot, the section flash (there is nothing to scroll to any more).

---

## 5. Components

`shared/ui` keeps its exported names. "Changes" lists what differs from the old component.

### 5.1 Existing components

| Component | Changes |
|---|---|
| `Button`, `IconButton`, `ButtonLink` | Default height 32 (was 40). New `size="lg"` (40) for the one primary action of a block. Variants: `primary`, `secondary` (white, hairline, `e1`), `ghost`, `success` (Accept, Won), `danger` (now red text on white that fills `danger-soft` on hover; a solid red button exists only inside a confirm dialog as `variant="danger" solid`). New optional `kbd` prop renders the shortcut inside the button. `loading`, `disabledReason`, `offlineOk` unchanged |
| `Badge`, `StatusBadge` | Height 20, 12px, with a 6px dot of the tone colour and a 1px inner line; tones `neutral`, `info`, `signal`, `success`, `danger`, new `agent`. `StatusBadge` drops the per-tone icon (the dot replaces it). `STATUS_TONES` gains `leadFlowStep` |
| `CountBadge` | Two tones: `hot` (amber: waits for you) and `quiet` (sunken grey: just a number). Height 18 |
| `Card` | Hairline border, no shadow, 10px radius, header 13px/600 with 12×16 padding. `accent` prop removed (the next-step block replaces accented cards). Used for grouped content only, never as the default wrapper of a page section |
| `PageHeader` | Becomes the 56px header bar of the content sheet: breadcrumb + title (15px/600) at the start, actions at the end. `subtitle` and `eyebrow` props are kept but render nothing on the bar; `subtitle` moves into the page body where a page needs it. Still sets `document.title` |
| `DefinitionList` | Becomes `PropertyList` (old name re-exported): 112px label column, 13px, rows 30px; an item may be editable (see `InlineEdit`) |
| `Table` | Replaced by `DataTable` (5.2). `Table` stays as a thin wrapper for simple read-only tables in Settings |
| `Tabs` | Underline tabs, 40px high, 20px gap, 13px; selected = 600 weight + 2px primary underline. `sticky` kept. Arrow keys mirrored in RTL (unchanged) |
| `Dialog` | Modal: 14px radius, `e3`, max width 520 by default. The `sheet` variant becomes `SidePanel` (5.2); `Dialog variant="sheet"` keeps working and renders a modal side panel |
| `ConfirmProvider`, `useConfirm`, `usePrompt` | Unchanged behaviour; restyled |
| `ToastProvider`, `useToast` | Dark pill on both themes (`--fg` background, `--surface` text), bottom end corner, above the tab bar on a phone. Action link ("Undo") inline |
| `Tooltip` | 12px, `--fg` background, shows the shortcut when given `kbd` |
| `Stepper` | Replaced by `StepTracker` (5.2); `Stepper` re-exported with the same props |
| `KpiTile`, `ProgressBar` | `KpiTile` becomes `StatTile`: label (12px) above value (28px/700) above one line of detail; `attention` gives the amber surface. `ProgressBar` height 6 |
| `ErrorBox`, `Notice`, `Skeleton`, `SkeletonRows`, `EmptyState`, `Loaded` | `Notice` tones: `neutral`, `signal`, `success`, `agent`; 13px, 8px radius. `EmptyState` icon tile 44px with 12px radius. Others restyled only |
| `InfoTip`, `ExternalLink`, `FilePicker`, `GeneratedText` | Restyled. `ExternalLink` shows the host in 12px LTR with the external icon (the "source" style) |
| `EntityForm`, `FieldInput`, `FieldRow` | Inputs 32px high, 13px, 6px radius; labels 12px/500 muted above the field. Used for create dialogs and Settings only |
| `ThemeProvider`, `OnlineProvider`, hooks | Unchanged |

### 5.2 New components

| Component | What it is | Variants and states |
|---|---|---|
| `AppFrame` | The shell: sidebar on the canvas, content sheet (white, 14px radius, 8px from the window edge), phone top bar and tab bar | Wide, compact (icon rail), phone |
| `DataTable` | Dense table: sticky header (34px), 44px rows, sortable headers (`aria-sort`), optional group rows (sticky under the header, collapsible), row selection, row actions that appear on hover or focus at the end of the row, a whole-row click target, keyboard row navigation (`J`/`K`, `Enter`). Cells truncate with a tooltip, never wrap. Columns carry a `priority`; on a phone only priority-1 columns show and each row becomes two lines | Loading (8 skeleton rows), empty (`EmptyState` in the body), error (`ErrorBox` with Retry), selected row (`--selected` + 2px primary start edge) |
| `FilterBar`, `FilterChip` | One row under the header bar: search field, filter chips, a spacer, view controls. A chip is dashed and grey when unset ("+ Market"), solid blue with its value when set; clicking opens a small menu | On a phone the filters scroll sideways in one row and the view controls have their own row under it; `wrap` wraps everything instead |
| `SegmentedControl` | Sunken track with a raised selected segment, 26px segments; for 2–4 exclusive views | With counts; `radiogroup` semantics |
| `SplitView` | Master list (380px; 320 in compact) and a detail pane, each scrolling on its own. On a phone the list is the page and the detail is a pushed page with a back link | Empty selection shows the first item |
| `QueueItem` | A row of the master list: title line (name, tier, score or time), two-line summary, meta line with badges | Selected, unread (bold title), agent-written |
| `DecisionBar` | Fixed bar at the bottom of a detail pane: the primary decision first, the others after it, a keyboard hint at the end. Translucent with a hairline above | On a phone it sits above the tab bar and buttons share the width |
| `SidePanel` | Non-modal panel on the end edge of the content sheet (520px), for a quick view of a record or a short task. `Esc` closes; the list behind stays usable | Full-screen on a phone |
| `CommandPalette` | Already in `app/`; restyled: 600px, 14px radius, groups "Your next step", records, actions; footer with key hints | Loading, no results |
| `StatTile` | See `KpiTile` above | `attention` |
| `StepTracker` | The eight lead-flow steps, or a workflow's deal stages. Two forms: `pills` (lead card: compact pills joined by short lines; done = green with a check, current = primary, skipped = struck through, lost = red) and `stages` (deal page: equal blocks with the stage name and the date it was reached, each a button that moves the deal) | Scrolls sideways on a phone with the current step in view |
| `NextStep` | The one next-step block: icon tile, eyebrow "Next step", title (16px/600), one line of help, one primary button (`lg`) and at most one secondary. Start edge carries the brand gradient | `tone="you"` (blue surface), `wait` (grey surface, no primary button), `won` (green), `agent` (violet; used on the search template) |
| `Timeline`, `TimelineItem` | Vertical line with 32px round icon nodes, title (600), one muted line, timestamp at the end, optional quoted body in a bubble. Icons for phone, email, linkedin, whatsapp, meeting, note, step change, agent | Agent items use the violet node |
| `Composer` | The box above a timeline: tabs Note, Call, Email, WhatsApp, Task; a text area; chips for person and time; Save (`Ctrl Enter`) | Collapsed (one line) until focused |
| `InlineEdit` | A value that turns into an input, select or date field on click or `Enter`; saves on `Enter` or blur, cancels on `Esc`; shows a hairline and hover background on hover, a spinner while saving, the old value and an error toast on failure | Empty ("Add"), read-only, saving, error |
| `PropertyList` | Label and value rows built from `InlineEdit` | |
| `Avatar` | Initials in a circle (person) or rounded square (company), 24, 32 or 40px | `agent` (violet with the sparkle) |
| `Kbd` | Keyboard hint, 18px high | |
| `ScoreRing`, `TierBadge`, `ScoreParts` | Score 0–100 as a ring (56 or 36px) in brand green; tier letter in a 20px square (A green, B blue, C grey); the five score parts as labelled 6px bars with `points/max` | |
| `Quote`, `SourceLink`, `EvidenceFact` | A quoted sentence (15/24) with a sky-blue start border; the source host as a link; a fact row: label, value, then source and the evidence-check badge (Confirmed = green, Not confirmed = red, Not checkable = grey, Unchecked = grey) | |
| `AgentMark` | The violet badge with the sparkle: "Found by Shir's agent", "Agent draft" | |
| `Menu` | Dropdown for "more" actions and for `FilterChip`; roving focus, type-ahead | |
| `Checkbox`, `TextInput`, `Select`, `Textarea` | Standalone form primitives (today they exist only inside `EntityForm`) | Invalid, disabled |
| `BoardColumn`, `BoardCard` | Lead-flow board: 264px columns on a sunken surface; a card shows name, tier, market and days at the step, then the next step and its date under a hairline; amber start edge when it needs you | Empty column collapses to 150px |
| `MessageEditor` (in `features/drafts`) | The draft: channel, recipient, subject and body as one bordered block; legal marks highlighted in the text | Read-only (approved, sent) |
| `CheckList` | Pass/fail lines for the outreach gates | |

Every new primitive enters `shared/ui` with stories for each state, in both languages and themes (plan section 10).

---

## 6. Shared layouts

Four page layouts cover every screen.

| Layout | Structure | Used by |
|---|---|---|
| **List** | Header bar → filter bar → full-bleed `DataTable` (no page padding, the table touches the sheet edges) | Lead flow (table), Companies, Search templates, Lists, Meetings |
| **Split** | Header bar → `SplitView` (master + detail + `DecisionBar`) | Review, Outreach |
| **Record** | Header bar (breadcrumb, record actions) → two columns: main column (title block, `StepTracker` if any, `NextStep`, tabs, content; padding 20×24, gap 20) and a rail (340px, sunken background, hairline at its start edge) with people and properties | Lead card, Company, Deal, Search template, Watch list |
| **Page** | Header bar → centred column, max width 1180, padding 24 | Today, Reports, Settings |

Shell at each width:

- **Wide (above 1180):** sidebar 240px: logo and name, search button with `Ctrl K`, group "Work", group "Research",
  footer. Content sheet with 8px margin.
- **Compact (768–1180):** the sidebar is a 60px icon rail; labels become tooltips; counts sit on the icon corner.
- **Phone (below 768):** no sidebar. Sticky top bar (logo or back arrow, page title, search). The header bar shows
  only the page actions (hidden when there are none). Fixed tab bar. The content sheet has no margin or radius.

---

## 7. Screens

For each screen: regions, what each width shows, the primary action, secondary actions, states and shortcuts.
"Phone" means below 768.

### 7.1 Sign-in (`/sign-in`) · prototype `sign-in.html`

- **Regions.** Two columns. Start: brand panel (deep navy radial gradient, the logo mark as a large faint watermark at
  the top end corner, small logo and name at the top, headline 40/46, one sentence, three small pills). End: the form,
  centred, 360px wide: title "Welcome back", one line, the **Sign in with Google** button (44px, full width),
  an error notice when present, and the lock note. Language and theme buttons in the top end corner.
- **Phone.** Brand panel on top (250px, headline 26/32, no pills), form under it.
- **Primary action.** Sign in with Google. There is no other field.
- **States.** Signing in (button shows a spinner and "Opening Google…"); refused (`notice signal`: "<address> is not
  on the allow-list. Ask the administrator to add you, or sign in with another account."); network error (`ErrorBox`
  with Retry); signed out on purpose (neutral notice "You are signed out").

### 7.2 Today (`/today`) · prototype `today.html`

- **Regions.** Main column and a 320px side column.
  - Main: greeting (28px) and one sentence: date, how many things need you, how many are overdue. Four `StatTile`s,
    each a link: Lead cards to review, Drafts to approve (both amber when above zero), Waiting for reply, Meetings this
    week. Then three sections, each a bordered list: **Overdue** (red title), **Today**, **Next 7 days**.
  - A list row: icon tile coloured by state (red overdue, amber needs you, blue scheduled), company name (600) and one
    line saying what to do and why, the date, and **one button that does the next step from here** (Review, Open draft,
    Write follow-up, Schedule, Summarize, Choose). Plain tasks are rows with a checkbox instead of an icon; ticking is
    optimistic with an Undo toast.
  - Side: "My lead flow" (the eight steps as labelled bars with counts; amber bar = a card there needs you; each row
    links to the flow filtered by that step) and "Your agent" (connected or not, last search session, counts of new
    cards, skipped companies and drafts, link to the template).
- **Compact.** Side column moves under the main column below 1040.
- **Phone.** Tiles 2×2. Rows keep icon, text and button; the date is hidden (the section says it). Side blocks follow.
- **Primary action.** The first row's button. Header bar: "Task" (secondary) and "New company" (`N`).
- **Whose.** Everyone's day, with the person's name on each row; "Only mine" (`?mine=1`) narrows it. Today comes first,
  then Overdue (six rows, then "Show all"), then Next 7 days. Leads before their first message without a date are one row.
- **Row sources.** Cards whose next step needs me and has a date; my tasks with a due date; meetings in the next 7
  days; meetings that ended without a summary (Overdue). Sorted by date, overdue first.
- **States.** Loading: tiles and six rows as skeletons. Nothing due: one calm block "You are clear for today" with the
  next dated item and links to Review and Lead flow. Error: `ErrorBox` with Retry in place of the lists.
- **Shortcuts.** `J`/`K` move through rows, `Enter` runs the row's button, `X` ticks a task, `N` new company, `T` new task.

### 7.3 Review (`/review`)

Made to be shown in the weekly meeting: one card, at most 768px wide, one company at a time.

- **Start.** How many wait, whose (everyone or one person), one primary button.
- **Company.** Avatar 32px, name 20px, what it does; three facts (abroad, worth, decisions in Israel) with a note and a source; "Why yes" (green) beside "Open question" (amber); who to approach and the owner.
- **Decision.** Two clicks: fits / check first / not a fit, then the person or the reason. Nothing is saved at the first. The arrow keys move between companies.
- **Summary.** Three lists of what was decided in this meeting, and how many are left.

### 7.3a All leads (`/review/list`) · prototype `review.html`

- **Layout.** Split.
- **Header bar.** Title with the count; a `SegmentedControl`: To review · To verify · Deferred · Decided; "Add card".
- **Master (380px).** A slim sticky line: sort ("Sorted by score") and Filter (template, market, owner, "No owner",
  flag). Then `QueueItem`s: company name, tier and score; the need in two lines; market · template code · when found;
  a flag badge when present (amber; red for "Quote not confirmed"). Cards with unconfirmed evidence sort last. A quiet
  last line: "That's all. New cards appear here the moment an agent adds them." (live update).
- **Detail.** Title block: company avatar, name (22px), sector · target market, `AgentMark` with the template and
  version, the agent's verdict as a badge, "1 / 6" at the end. Then two columns:
  - Reading column: "Why now" (the business need, 15/24), the evidence `Quote` with its `SourceLink`, check badge and
    publish date, four to six `EvidenceFact` rows (Israeli connection, employees, export proof, trigger, market
    status), and one neutral notice listing the unknowns. A possible duplicate or "rejected before" shows as an amber
    notice above "Why now" with a link to the other card.
  - 260px column: a card with `ScoreRing`, tier and `ScoreParts`; a `PropertyList` (offering, size, owner editable,
    duplicates).
  - "Open full card" link at the end of the title block (`O`).
- **Decision bar.** **Accept** (`A`, success, `lg`) · Verify (`V`) · Defer (`D`) · Reject (`R`, danger) · hint
  "`J` `K` move between cards · Accept opens one deal". Accept acts at once and shows an Undo toast (5s). Verify,
  Defer and Reject open a small popover above the bar: Reject asks for a reason (select) and an optional note
  (required for "Other"); Defer asks for a date (default +90 days) and a note; Verify asks what to check (creates a
  task). `Enter` confirms, `Esc` cancels. After a decision the item collapses out of the list and the next is selected.
  A card with no owner shows "Assign an owner" as the only primary button.
- **Decided view.** Same split; the bar is replaced by a read-only line: decision, who, when, reason, and "Reopen".
- **Compact.** Master 320px; the two detail columns stack below 1100.
- **Phone.** The list is the page. Tapping a card pushes the detail with a back link "All cards · 1 of 6"; the bar
  shows four equal buttons above the tab bar. The view switch becomes a select in the master line.
- **States.** Loading: five skeleton items and a skeleton detail. Empty queue: `EmptyState` across the whole split:
  "Nothing to review", "Ask your Claude to run a search template" with a link to Search templates. Error: `ErrorBox`.
  A gate refusal from the database (duplicate, excluded) appears as an error toast and the card stays.
- **Shortcuts.** `J`/`K`, `A`, `V`, `D`, `R`, `O` open full card, `U` undo last decision, `1`–`4` switch view.

### 7.4 Lead flow (`/flow`) · prototype `flow.html` (`?view=board`, `?peek=1`)

- **Overview** (`?view=overview`, and what a bare `/flow` opens on). For the daily work and the weekly meeting. On top a
  row with every status of an open lead: its colour, its count and how many each person owns; a status without leads
  keeps its place. Under it, in amber, what leads are missing: nothing logged of what was sent, no date for the next
  step, a date that has passed. A click on a count lists its leads below (`?status=`, `?gap=`); at first those of the
  status with the most. The list: company, contact, owner, last activity, date of the next step; companies before
  funds, the nearest date first, eight of each until "Show all". A row opens the quick view. Up to three owners are a
  `SegmentedControl` beside the search instead of a menu. "Needs me" and "Overdue" are not offered here. Going to
  the table or the board keeps the choice. A link that carries filters and no view opens the table.
- **Layout.** List.
- **Header bar.** Title with the total; a "more" menu (Import a list, Export CSV, Select several); **Add company**.
- **Filter bar.** Search (company or contact) · chip "Needs me" (on by default, with its count) · chip "Overdue" ·
  "+ Market" · "+ Template" · "+ Owner" (only with more than one person) · spacer · `SegmentedControl` Overview | Table | Board.
- **Table.** Grouped by lead-flow step in order; group rows are quiet (sunken, 12px/600): chevron, step icon, name,
  count, and "· N need you" in amber text. Closed is split into Won and Lost and collapsed by default. Columns:
  1. **Company** (priority 1): 32px company avatar, name (600), sector · market (12px).
  2. **Next step** (priority 1): icon + label. Amber and 500 weight when it needs you; grey when waiting.
  3. **Due**: date, sortable (default sort, ascending). Red with the alert icon when overdue. Click edits in place.
  4. **Contact**: main person, or "2 suggested".
  5. **Last activity**: "Email sent 28 Nov".
  6. **Score**: tier badge and number.
  7. Row actions on hover: Set date, More (Move step, Close…, Open company).
  The step is the group, so there is no Step column and no select in the row.
- **Row click.** Opens the **quick-view panel** (`SidePanel`): header (avatar, name, "Open card" `Enter`, close); the
  next step with its primary button on a sunken band; properties (step, due editable, market, score, deal, owner);
  "Why this lead" (quote, source, check badge); the last three timeline items. `J`/`K` move the selection while it is open.
- **Board.** One column per step (264px, horizontal scroll). `BoardCard` as in 5.2. Empty columns are 150px with a
  dashed "Nothing here". Dragging a card is not offered: the step is computed (glossary), so a card moves when the
  work is done; "Move step" in the card menu covers the manual cases.
- **Compact.** "Last activity" hides below 1100; the panel covers the table's end half.
- **Phone.** Table: two columns (Company; Next step with the date under it), rows 56px, group rows scroll with the
  list. Tapping a row opens the lead card (no panel). Board: columns are 82% of the screen wide and snap. The filter
  bar scrolls sideways.
- **Primary action.** Add company. Per row: the next step, through the panel.
- **States.** Loading: skeleton rows under real group headers. No cards at all: `EmptyState` "No companies in the flow
  yet" with "Go to Review" and "Add company". Filters hide everything: "Nothing matches these filters" with "Clear
  filters". Error: `ErrorBox`.
- **Shortcuts.** `J`/`K`, `Enter` open card, `Space` toggle panel, `D` set date, `M` move step, `B`/`L` board/table,
  `/` focus search, `Esc` close panel.

### 7.5 Lead-card page (`/leads/:id`) · prototype `lead-card.html`

- **Layout.** Record.
- **Header bar.** Breadcrumb "Lead flow › <company>"; previous/next arrows (`K`/`J`, following the list the user came
  from); **Move step** menu (Back to review, Approved, Meeting, Quote, Won, Close without a deal…, Defer…, Reject…;
  the last three open their reason dialog); "more" (Open company, Exclude company, Copy link).
- **Main column, top to bottom.**
  1. Title block: company avatar (40px), name (22px), sector · target market · template code and version (link),
     `AgentMark`, and the `ScoreRing` at the end.
  2. `StepTracker` (pills).
  3. `NextStep`. One block for all fourteen next actions:

     | Next action | Title | Primary button | Secondary |
     |---|---|---|---|
     | decide | Approve or reject | Accept (`A`) | Other decision (menu: Verify, Defer, Reject) |
     | assign | Assign an owner | Assign (owner select in the block) | – |
     | pick_contact | Choose who to contact | Confirm <suggested person> | See all people |
     | find_route | Find a way to reach them | Add contact | Use the general e-mail |
     | draft_message | Write the first message | Write message | Ask your agent (copies the prompt) |
     | send | Approve & send the message to <person> | Open the draft | – |
     | wait | Waiting for a reply · follow-up due <date> (grey) | – | Log a reply |
     | followup | Send a second message | Write follow-up | Log a reply |
     | answer | Answer the reply | Open conversation | – |
     | schedule | Schedule a meeting | Schedule | – |
     | meeting_upcoming | Meeting on <date> (grey) | – | Meeting details |
     | summarize | Summarize the meeting | Summarize | – |
     | close | Close the deal | Won | Lost… |
     | done | Won – became a client (green) / Closed: <reason> (grey) | – | Reopen |

     "Open the draft", "Write message", "Schedule" and "Summarize" open a `SidePanel` over this page; the user never
     leaves the card to do its next step.
  4. Tabs:
     - **The lead** (default): three small boxes in a row (The need · The trigger · What YMT offers); the evidence
       `Quote` with source, check badge and date; the unknowns notice; "Facts and sources" (first four
       `EvidenceFact`s, "Show all"); then Activity (the `Composer` and the last items of the `Timeline`).
     - **Evidence**: every fact, grouped (Company classification · Size · Markets · Trigger), each with value, quote,
       source, check state and date; other lead cards of the same company.
     - **Outreach**: the thread with each person: messages as timeline bubbles with status badges; an open draft
       shows "Open the draft"; "Log a reply" is a button that opens a small form.
     - **Activity**: the full timeline with the composer.
- **Rail.** **People**: confirmed contacts (avatar, name, job title, role-check badge: green "Checked", amber "Check
  role" after 30 days, red "Opted out"); suggested contacts on a violet surface with the source quote on hover and
  two buttons, Confirm and Dismiss. **Score**: tier, number, `ScoreParts`. **Details** (`PropertyList`): owner
  (editable), next date (editable), deal (link and stage), need type, originator, found on. **Company**: size, HQ,
  website, status in the target market, link "Company page".
- **Compact.** Rail 300px; below 960 it moves under the main column (People first).
- **Phone.** Title block without the ring (score shows in the rail section), tracker scrolls sideways, `NextStep`
  button full width, tabs scroll, the three boxes stack.
- **States.** Loading: skeleton title, tracker and three lines. Not found: `EmptyState` "This lead card does not
  exist" with a link to Lead flow. Rejected or deferred card: no tracker; a neutral notice with the decision and
  "Reopen". Company excluded: red notice with "Remove from the list".
- **Shortcuts.** `J`/`K` next/previous card, `Enter` primary next-step button, `E` edit owner, `C` focus composer,
  `1`–`4` tabs, `M` move step.

### 7.6 Outreach (`/outreach`) · prototype `drafts.html`

- **Layout.** Split. One screen replaces the approval queue, Conversations and the conversation page.
- **Header bar.** Title; "New message" (pick a person, starts an empty first approach).
- **Master.** Tabs with counts at the top of the list: **To approve** (pending drafts) · **To send** (approved, not
  yet marked sent) · **Waiting** (people written to with no reply: follow-up due first, then by date) · **Sent**.
  `QueueItem`: channel icon, company (600), time; the subject or first line; "To <person>", the kind badge (First
  approach = blue, Follow-up 1 of 2 = amber), `AgentMark` when an agent wrote it. Under the list, one quiet notice:
  "Nothing is sent automatically. After approval the message opens in Gmail, LinkedIn or WhatsApp and you send it."
- **Detail: a draft.** Person block (40px avatar, name 18px, job title · company link, kind badge, `AgentMark`).
  Then two columns:
  - `MessageEditor`: a row for Channel (`SegmentedControl`: Email, LinkedIn, WhatsApp; a channel the person cannot be
    reached on is disabled with a reason) and the language badge; a row for To (the address, LTR, with the role-check
    badge); a row for Subject (e-mail only), where the word "פרסומת" is shown as an amber mark; the body (15/26,
    direction from the message language), where the opt-out sentence has a green background. Everything is editable
    in place; changes save on blur ("Saved a moment ago"). Under it: "Show changes against the agent draft".
  - 250px column: **Checks before approval** (`CheckList`): advertisement mark present, opt-out sentence kept,
    country is cleared, not on the do-not-contact list, only first approach to this person (or "follow-up 1 of 2"),
    role checked within 30 days. A failing line is red, says how to fix it, and disables Approve. Below: **What the
    message relies on**: the evidence quote and a link to the lead card.
- **Decision bar, by status.**
  - Pending: **Approve & open in Gmail / LinkedIn / WhatsApp** (`Ctrl Enter`) · Approve only · Reject (`R`, asks for
    a reason). Approve & open marks it approved, opens the channel with the text (LinkedIn: copies the text first)
    and turns the bar into the next state.
  - Approved: **I sent it – mark as sent** (`Ctrl Enter`) · Open in <channel> again · Copy text · Back to draft.
  - Sent: read-only line "Sent by Shir on 9 Dec, 14:02" · Log a reply.
- **Detail: a person (Waiting, Sent).** The thread as a `Timeline` of message bubbles; above it a `NextStep`: "Send a
  second message" (primary "Write follow-up", amber when due), or "Waiting for a reply · follow-up due 14 Dec" (grey),
  or "Follow-up limit reached" (grey, with "Close company…"). Secondary: "Log a reply" (sets Replied by hand: channel,
  date, text).
- **Compact.** Master 320px; the checks column moves under the editor below 1100.
- **Phone.** The list is the page; tapping pushes the detail with a back link. Editor rows wrap; the checks follow
  the editor; the bar shows the primary action and Reject.
- **States.** Loading: skeleton list and editor. Empty "To approve": "No drafts are waiting" with "Go to Lead flow";
  each tab has its own empty line. A refused approval (gate in the database) shows the failing check in red and an
  error toast; nothing else changes. Offline: Approve is disabled with the reason.
- **Shortcuts.** `J`/`K`, `Ctrl Enter` approve / mark sent, `R` reject, `E` focus the body, `1`–`4` tabs.

### 7.7 Meetings (`/meetings`)

- **Layout.** List. Header bar: title; **Schedule a meeting**.
- **Filter bar.** `SegmentedControl`: Upcoming · To summarize (amber count) · Past. Search.
- **Table.** When (date and time, sortable; "Tomorrow 10:30") · Company and meeting title · With (person) · Where ·
  State (badge: Scheduled blue, Needs a summary amber, Done green, Cancelled grey) · row action (Summarize / Details).
  Upcoming is grouped by This week / Later.
- **Meeting panel (`SidePanel`, `?meeting=<id>`).** Before the meeting: time, duration, person, company and deal
  links, location; editable in place; "Cancel meeting". After the meeting: the **summary form** in one scroll: What
  happened (required), Decisions, New deal stage (when there is a deal), Tasks (rows: description, assignee, due
  date, "client owes this" checkbox; "Add task"); footer **Save summary** (`Ctrl Enter`). It autosaves a local draft.
- **Schedule dialog.** Person (search or new), company (fixed when opened from a record), title, date and time,
  duration, how (phone, video, in person), location, deal. Primary: Schedule.
- **Phone.** Rows show When and Company · With; the panel is full screen.
- **States.** Empty Upcoming: "No meetings booked" with "Schedule a meeting". Empty To summarize: "Every meeting has
  its summary". Loading and error as in `DataTable`.
- **Shortcuts.** `N` schedule, `J`/`K`, `Enter` open panel.

### 7.7a Call preparation (`/calls`)

- **List.** Company and its need · State (In preparation / Summarised on a date) · Meeting (phone, video or in person, and when) ·
  Last change. **Prepare a call** in the
  header; the version of the tool and **Replace the tool** in the filter bar. Before the first upload the screen asks for the file.
- **One call (`/calls/:id`).** The tool fills the sheet, in a frame closed off from the app. The header bar has the company,
  whether everything is saved, and the way to the lead. A change made elsewhere stops the saving and says so.
- **The card and the call.** A meeting ahead has "Call preparation" as its main button, on the lead, in the lead flow and in the
  meeting panel. A phone call opens the tool for the phone, another meeting the presentation; the header names the meeting.
- **Phone.** The bar stays one row (the link to the lead or company is an icon) and the tool fills the space down to the tab bar.
  Saving the summary closes the meeting on the card, and the next meeting or task opens filled in, for a person to confirm.
- **From a record.** "Call preparation" in the Add menu of a lead and of a company opens the one in preparation, or a new one.
- **Shortcuts.** `N` prepare a call.

### 7.8 Companies (`/companies`) · prototype `companies.html`

- **Layout.** List. Header bar: title with total; Export (icon); **New company** (`N`).
- **Filter bar.** Search (name, sector, contact) · `SegmentedControl`: All · In flow · Clients · "+ Market" ·
  "+ Size" · "+ Sector" · "12 of 35" at the end.
- **Table.** Company (avatar, name, sector) · Status (lead-flow step badge, or "Client", or "Excluded") · Size band ·
  Target market · Main contact (24px avatar and name) · Deal value (number, end-aligned) · Last activity. Sort on
  Company, Deal value, Last activity. Row click opens the company page.
- **New company dialog.** Name, sector, country (required); website; "More details" (employees, revenue, registry
  number). Primary: Create, then the company page opens. A duplicate found by name key or domain shows inline with a
  link to the existing company before saving.
- **Phone.** The groups hold cards instead of the table: name, owner, next step with its date, and the status, which is
  changed on the card. A tap opens the company. Selecting several and sorting stay on the wide screen.
- **States.** As `DataTable`. Empty: "No companies yet" with "New company".

### 7.9 Company page (`/companies/:id`) · prototype `company.html`

- **Layout.** Record. Header bar: breadcrumb; Meeting (schedule); Deal (new deal dialog: title, workflow, model,
  expected value); "more" (Exclude company, Delete company with a confirm dialog).
- **Main column.** Title block (avatar, name, sector · city, lead-flow step badge, "Prospect" or "Client"). `NextStep`
  (the next step of the company's most advanced open lead card; grey when it waits on someone else; absent when there
  is no open card). Then a row of small link cards: each open **deal** (title, stage badge, value, model) and each
  **lead card** (title, tier, score, template). Then tabs:
  - **Activity** (default): `Composer`, open tasks (a short list with checkboxes), the `Timeline`.
  - **Tasks**: open tasks, then done; add a task inline (description, assignee, due date, client commitment).
  - **Meetings**: the company's meetings (same rows as 7.7).
  - **Outreach**: every draft and message to people at the company, grouped by person, linking into `/outreach`.
- **Rail.** **People**: rows with avatar, name, job title, mail and phone icon buttons, role-check badge; a row menu
  (Edit, Write a message, Check role, Opt out…, Delete); "+" adds a contact in a `SidePanel` form. **Company
  details** (`PropertyList`, every row editable): website, sector, employees and band, revenue, registry number,
  other names, export proof, origin. **Asian markets**: one row per market (India, Japan, Thailand/Vietnam, China):
  status text and a fit badge; clicking a row edits status, fit, note and source in a popover.
- **Phone.** Link cards stack; the rail follows the main column.
- **States.** Loading skeleton; not found; an excluded company shows a red notice under the title.
- **Shortcuts.** `C` composer, `1`–`4` tabs, `E` edit the first detail, `N` new deal.

### 7.10 Deal page (`/deals/:id`) · prototype `deal.html`

- **Layout.** Record. Header bar: breadcrumb "Companies › <company> › <deal>"; **Close as lost** (danger; dialog with
  reason, note and "don't suggest again") and **Mark as won** (success).
- **Main column.** Title block (briefcase tile, title 22px, company link, workflow, status badge, "5 days at this
  stage"; amber "Stale: no activity for 16 days" when stale). `StepTracker` in `stages` form: each stage is a button
  showing the date it was reached; clicking a later or earlier stage moves the deal after an inline confirm ("Move to
  Proposal?" with Undo toast). `NextStep` (same rules as the lead card of this deal). A three-cell strip: Expected
  value · Model · Actual revenue (each editable). Then "Deal activity": `Composer` and the `Timeline` filtered to this deal.
- **Rail.** Deal details (`PropertyList`: title, owner, expected value, model, opened, last activity). Follow-ups
  (meter "1 / 3" and one line of state; "Write follow-up" when one is due). Lead origin (link card to the lead card).
  People on the deal.
- **Phone.** The stage strip scrolls sideways; header actions stay visible.
- **States.** Won: green `NextStep` "Won – became a client", stages all green, header actions replaced by "Reopen".
  Lost: grey block with the reason. Loading, not found as elsewhere.
- **Shortcuts.** `[` `]` previous/next stage, `W` won, `C` composer.

### 7.11 Search templates (`/search`, `/search/:id`) · prototype `template.html`

- **List (`/search`).** List layout. Header bar: **New template**. Table: Template (code tag and name) · Status
  (Active / Paused) · Owner · Version · Last search (date and "4 cards · 11 skipped") · Waiting for review (amber
  count, links to Review filtered) · Acceptance rate (bar and %). Row click opens the page. Empty: "No search
  templates yet. A template tells your agent what to look for."
- **Page (`/search/:id`).** Record layout. Header bar: Export (the prompt as a file); Pause / Resume.
  - Main column: title block (target tile, name, code tag, status badge, "Version 4 · updated 1 Dec", owner).
    `NextStep` in the **agent** tone: "Ask your Claude to run this template", one line explaining that the search runs
    in the person's own Claude and cards appear in Review at once, the prompt name, and **Copy the prompt**. Four
    `StatTile`s: Cards found, Acceptance rate, Waiting for review (amber, links to Review), Skipped (with the most
    common skip reason). Then the criteria as three read-first sections, each a bordered block with rows (label 150px,
    value) and its own **Edit** button:
    1. **What to look for**: target countries, need types (tags), accept rule (text), false positives.
    2. **Which companies**: preferred employees, preferred revenue, revenue floor, sectors (tags).
    3. **How to search**: search terms (tags, "+9"), source (open web and a watch list), instructions to the agent
       (clamped to three lines, "more").
    Edit turns that one section into fields in place; saving asks for a one-line change note and creates a new
    version. Unsaved edits in several sections are saved together as one version.
  - Rail: **Recent search sessions** (date, cards, skipped, version; a row opens a panel with the session's cards and
    skipped companies by reason). **Versions** (number, change note, who, when; a row shows that version read-only
    with a "Current" link back). **Settings** (`PropertyList`: owner, deal workflow, deal model, source freshness,
    offerings).
- **New template.** A full-page form with the same three sections plus code and name, and "Load from an Excel file"
  at the top. This is the one long form in the app.
- **Phone.** Rows stack label over value; stat tiles 2×2; rail follows.
- **States.** Paused: grey `NextStep` "This template is paused" with Resume. No sessions yet: the tiles show "–" and
  the sessions box says "No searches yet". Agent not connected: the `NextStep` button becomes "Connect your agent"
  and links to Settings → Agent access.

### 7.12 Lists (`/lists`, `/lists/watch/:id`)

- **Layout.** List, with `Tabs` under the header bar: Watch lists · Excluded companies · SHEPHA exclusions ·
  Do-not-contact. The primary action changes with the tab.
- **Watch lists.** **Import a list** (dialog: file, encoding, source, note). Table: Name (and source host) ·
  Companies · Checked (bar and "62 of 86") · Cards found · Imported by, date.
- **Watch list page.** Record layout without a rail. Title block (name, count, source link, note). Filter bar:
  search; `SegmentedControl` All · Not checked · Has a card · Excluded. Table with a selection column: Name ·
  Website · Country · Notes · Last checked · Status (badge: "Lead card" link, "Excluded", or empty). When rows are
  selected, the filter bar is replaced by a selection bar: "12 selected" · **Send to review** · Exclude… · Clear.
  Header "more": Add companies, Delete list (confirm).
- **Excluded companies.** **Exclude a company** (dialog: company, website, category, reason). Filter bar: search;
  "+ Category" chip (a menu with counts, not a row of buttons). Table: Company · Website · Category (editable) ·
  Reason · Excluded by, date · row action "Remove" (confirm).
- **SHEPHA exclusions.** **Import a new list** (dialog with column mapping and a preview; warns that it replaces the
  current list). Table: Name · Website · Registry number · Note. A line above: "214 companies · imported 12 Nov".
- **Do-not-contact.** **Add an entry** (kind, value, reason). Table: Kind (E-mail, Phone, LinkedIn, Domain) · Value
  (LTR) · Reason · Added by, date · Remove.
- **Phone.** Tabs scroll; tables show the first column and one status column.
- **States.** Each tab has its own empty state with its primary action. Loading and error as `DataTable`.

### 7.13 Reports (`/reports`)

- **Layout.** Page, with `Tabs`: Research · Outreach. A period control at the end of the tab row (This month · Last 90
  days · This year · Custom).
- **Research.** Four `StatTile`s (Cards reviewed, Acceptance rate, Waiting for review, Duplicates). Then one table,
  a row per search template: Template · Reviewed · Accepted · Rate (bar) · Duplicates · Wrong market · Skipped ·
  Waiting. A row expands to show reject reasons and skip reasons as small horizontal bars (instead of text blobs in
  columns). Cost columns are gone with in-app AI.
- **Outreach.** A funnel as five horizontal bars with counts and percentages: Companies written to → Replied → Said
  yes → Meetings → Became clients. Then "How it ended": close reasons as bars; and "Still waiting" with a link to
  Outreach → Waiting.
- **Phone.** Tiles 2×2; the template table shows Template, Reviewed and Rate; rows expand for the rest.
- **States.** No data in the period: "Nothing in this period" with a link to widen it.

### 7.14 Settings (`/settings/:section`)

- **Layout.** Page with a 200px section list at the start (a select on a phone) and the section beside it, max width
  720. Sections:
  1. **General**: business settings as a `PropertyList` (stale days, follow-up after days, maximum follow-ups,
     monthly targets); appearance (theme, language, install app).
  2. **Workflows**: one bordered block per workflow: names in both languages, the stages as toggles in fixed order,
     active switch.
  3. **Outreach rules**: cleared countries (tags), the opt-out sentence in each language. A link to Lists →
     Do-not-contact.
  4. **Offerings**: the catalogue table (code, name, line, status badge), editable in place.
  5. **People**: the allow-list: e-mail, name, last sign-in, agent connected or not; "Add a person"; remove (confirm:
     "This also cuts off their agent").
  6. **Agent access**: "Allow my agent": status, how to connect Claude (three numbered steps with copy buttons),
     what an agent may and may not do (the table of plan section 6), "Disconnect".
  7. **Data & privacy**: where the data lives, what passes through a person's Claude, backup instructions.
  8. **Audit log**: `DataTable`: When · Who (with `AgentMark` when an agent wrote) · Action · Record · Detail; filter
     by person and by "agent only".
- **States.** Saving shows on the changed row; errors as toasts.

### 7.15 Shell pieces

- **Command palette (`Ctrl K`, `/`).** Groups in order: "Your next step" (the top two items of Today), matching
  companies (with their lead-flow step), people, deals, then actions (New company, Schedule a meeting, switch
  language, switch theme) and screens. Arrow keys move, `Enter` opens, `Esc` closes. Typing two characters starts
  the search (200ms debounce).
- **Shortcuts dialog (`?`).** Three columns: Go to, In a list, On a record.
- **Offline.** A 28px amber line at the top of the content sheet: "You are offline. Changes are paused." Primary
  buttons are disabled with that reason.
- **Toasts.** Bottom end corner; success and info are quiet pills; errors stay until dismissed.
- **404 inside the shell.** `EmptyState` "This page does not exist" with "Go to Today".

---

## 8. Keyboard

| Scope | Keys |
|---|---|
| Anywhere | `Ctrl K` or `/` palette · `?` shortcuts · `G` then `T` Today, `R` Review, `F` Lead flow, `O` Outreach, `M` Meetings, `D` Call preparation, `K` Tasks, `C` Companies, `S` Search templates, `L` Lists, `P` Reports, `,` Settings · `N` new (company, or the screen's own "new") · `Esc` close panel, popover or dialog |
| Any list or queue | `J` / `K` or arrows move · `Enter` open · `Space` quick view · `X` select |
| Review | `A` accept · `V` verify · `D` defer · `R` reject · `O` open full card · `U` undo |
| Outreach | `Ctrl Enter` approve & open / mark as sent · `R` reject · `E` edit body |
| Records | `C` composer · `E` edit · `1`–`4` tabs · `M` move step (lead card) · `[` `]` stage (deal) · `Ctrl Enter` save |

Single-letter keys are ignored while typing in a field. Every shortcut is shown on its button or in its tooltip.

---

## 9. States, accessibility, right-to-left

- **Loading.** Skeletons in the shape of the content (rows, title block, editor); never a spinner in the middle of a
  page. Data already in the query cache shows at once and refreshes silently.
- **Empty.** One icon tile, one sentence saying what belongs here, one button that creates it or leads to where it
  comes from.
- **Error.** `ErrorBox` with Retry in place of the failed region; the rest of the page stays. A refused write is a
  toast with the database's reason in plain words.
- **Focus.** One style: 2px `--focus` outline with 2px offset, keyboard only. Panels and dialogs trap focus and return
  it to the opener.
- **Semantics.** Split master lists are `listbox` with `option`s; segmented controls are `radiogroup`s; the tracker
  is an ordered list with a text state per step; sortable headers carry `aria-sort`; counts have a text label
  ("6 lead cards to review"); colour is never the only signal (amber "needs you" also has its own icon and weight,
  overdue has the alert icon).
- **Right-to-left.** Logical properties only (`ms`, `me`, `ps`, `pe`, `start`, `end`, `border-s`, `text-start`).
  Direction-dependent icons (arrows, chevrons, back) are mirrored; clocks, checks and the send icon are not. E-mail
  addresses, URLs, template codes and phone numbers are LTR islands aligned to the start. Free text (notes, quotes,
  message bodies) uses `dir="auto"`. Mixed names are wrapped in `<bdi>`. The panel slides in from the end edge, which
  is the left in Hebrew. Dates are short numeric in Hebrew ("5.12") and short month in English ("5 Dec").
- **Phone.** Tap targets at least 40px; the decision bar and tab bar respect the bottom safe area; no horizontal page
  scroll on any screen (only tabs, the filter bar, the tracker and the board scroll sideways, inside themselves).

---

## 10. What Phase 2 changes in code

1. `apps/web/src/shared/ui/tokens.css` and `apps/web/src/index.css`: the blocks of section 4; remove the sign-in
   float, the journey pulse and the section flash.
2. `apps/web/src/shared/ui`: restyle the existing components (5.1), keep exports and props; add the new components
   (5.2) with stories and tests; `Table`, `Stepper`, `KpiTile`, `DefinitionList` stay as re-exports.
3. `apps/web/src/app`: `AppFrame` (sidebar on canvas, content sheet, phone bars), the nine-item `navigation.ts`, the
   extended `RENAMED_PATHS`, the restyled `CommandPalette` and `ShortcutsDialog`, the new shortcut map.
4. Sign-in and Today pages (they already exist) move to the new layouts.
5. Storybook, typecheck, lint, tests and both builds stay green; visual check in both languages, both themes, desktop
   and phone.

---

## 11. The app today: say each thing once

Written on 2026-12-21, after a pass over every screen that took away what was said twice. New screens follow these rules.

### 11.1 Rules

1. **Say each thing once.** A fact has one place on a screen. A title is not repeated as a heading, a breadcrumb and a
   row. A panel does not repeat what the row behind it says. Column titles show once, above the first group.
2. **One place per action.** A record's actions are one **Add** menu in its header and, where it can end, one **Close**
   menu. The next step is the only other button. The same action is never offered twice on one screen.
3. **Empty is quiet.** An empty section is hidden, or is one line or one small button ("+ India"). An empty field shows
   only while the person asks to see all fields. No box says "nothing here" beside content that matters.
4. **Amber separates.** It marks the rows that wait for you among rows that do not. In a list where every row waits for
   you, no row is amber.
5. **No filler.** No subtitle that explains a screen its title already names, no counts of zero, no number that leads
   nowhere. A figure that would mislead is left out with the reason (the win rate below ten closed leads).
6. **Colour is a hint, words carry the meaning.** A status is its name with a dot, on a 14% tint of the dot's colour.

### 11.2 What this changed

- **Navigation.** Eleven destinations: **Call preparation** (`/calls`, `G` then `D`) and **Tasks** (`/tasks`, `G` then `K`) stand between
  Meetings and Companies.
- **Search.** `Ctrl K` finds companies, people and open leads as well as screens, from two characters on.
- **Record pages** (lead, company, search template). One title, `RecordTitle`: the page's `h1`, in the body,
  edited in place, with `Enter` to save. The header bar holds only the way back and the menus.
- **Today** has no tiles: the list itself, overdue first, then the lead flow at the side.
- **Meetings** has a **week** view, and a meeting's panel prepares it: who comes, what was said last, open tasks. A
  meeting is added to a calendar by link or file.
- **The company board** has no footers or totals per group.
- **Reports** opens on **Pipeline**: four figures, the valuable leads that went quiet, open value by stage, revenue by
  month, and one table of where the business comes from (market, sector, owner or deal model).
- **Phone.** The header's actions share the title's row when they fit.

### 11.3 Charts

- `BarList` compares amounts by name; `ColumnChart` shows one series over time. One series has one colour (`--chart`) and
  no legend, because its title names it. Bars are at most 24px thick, rounded at the value's end and square at the base.
- Every column carries its value on its cap, so there is no value axis. Pointing at a column gives the exact figure, and
  the same figures are a table for screen readers. Text is never in the chart's colour.
- Time runs left to right in both languages; bars grow from the reading start edge.

### 11.4 Two scripts in one line

A name may be in the other script than the screen. `dir="auto"` goes on the element that truncates (or it is a `<bdi>` with
`block truncate`), never on a child of it, so that the ellipsis falls at the end of the name. `index.css` gives such
elements `text-align: match-parent`, so that an English name in a Hebrew list still lines up with the rows around it.

# Design decisions and open questions

Phase 1 of the redesign, 2026-12-09/10. Each line is a call I made without asking, with the reason. The specification
is `design/DESIGN.md`; the prototype is `design/prototype/`.

## Decisions

### Navigation and structure

1. **Nine destinations instead of thirteen.** Drafts and Conversations merge into **Outreach**; Watch lists, Excluded
   companies, SHEPHA exclusions and the do-not-contact list merge into **Lists**; Research metrics and the Outreach
   report merge into **Reports**. Reason: the old menu followed the tables, and the same companies appeared in three
   lists.
2. **"Research review" becomes "Review"; "Clients" becomes "Companies".** Most rows on that screen are not clients,
   and the glossary term is company.
3. **Routes change** (`/review`, `/leads/:id`, `/outreach`, `/meetings`, `/companies`, `/search`, `/lists`,
   `/reports`). `apps/web` currently uses `/drafts`, `/research/templates`, `/research/excluded`, `/clients`. Phase 2
   changes them and keeps redirects from every old address.
4. **The lead-card route is `/leads/:id`**, not `/lead-cards/:id`: shorter, and the screen label still says
   "lead card".
5. **Tasks have no screen of their own.** They live on Today and on the company page. The old "Tasks and reminders"
   tab under Review is removed.
6. **Calendar becomes a Meetings list.** There is one meeting in the data and Google Calendar sync is postponed, so
   a day/week/month grid would be empty decoration. The grid can return with the sync.
7. **The meeting summary is one form in a side panel**, not a three-step page. The third step (recap e-mail and
   document) belonged to features that are dropped.
8. **New company and New deal are dialogs**, not pages.
9. **SHEPHA exclusions and do-not-contact move out of Settings into Lists.** They are data people look things up in,
   not configuration. The outreach rules themselves (cleared countries, opt-out sentence) stay in Settings.
10. **Settings: 12 tabs become 8 sections** in a side list. Dropped with their features: View mode, Templates,
    Approved answers, Discovery form, Data sources, Users with passwords (replaced by People = the allow-list).

### Interaction

11. **One next-step block per record, one decision control.** The Decision panel, the Step select and the hero's
    Approve button of the old lead-card page collapse into the next-step block plus a "Move step" menu for manual
    corrections.
12. **Review and Outreach are split views with a fixed decision bar and single-key shortcuts.** Accept acts at once
    with an Undo toast; Verify, Defer and Reject ask for their reason in a popover over the bar.
13. **The lead-flow table has no Step column and no selects in rows.** The step is the group. Moving a step and
    closing are in the row menu and on the card.
14. **No drag and drop on the board.** The lead-flow step is computed from what happened (glossary), so dragging a
    card would not be true. "Move step" covers manual cases.
15. **Row click in Lead flow opens a quick-view panel**, and `Enter` opens the full card. On a phone a tap opens the
    card directly.
16. **"Needs me" is on by default in Lead flow.** The screen opens on work, not on inventory.
17. **Inline editing for single values**; forms only for creating a record, deciding with a reason, and the new
    search template.
18. **Editing a search template is per section**, and saving asks for a change note and makes a new version (the
    existing rule). The five-section dialog with nested dialogs is gone.
19. **The draft editor shows legal rules as pass/fail checks** next to the message instead of a notice to read. The
    database gate stays the real enforcement; the checks only show it early.
20. **One send path.** "Approve & open in <channel>", then "I sent it – mark as sent". The old collapsed
    "send manually" sequence is covered by "Copy text" and "Open again" on the approved state.

### Visual

21. **Light, quiet sidebar on the canvas; the content is one white sheet.** The navy sidebar is gone. The brand shows
    in the logo, the primary blue, the sky gradient on the next-step block and the sign-in panel, and brand green for
    "won" and scores.
22. **Primary blue is `#0B5CAD`**, slightly brighter than the logo navy `#0B4A8F` (which becomes the hover colour), so
    buttons read as interactive on white and pass AA with white text (6.7:1).
23. **A fifth meaning colour: violet for anything an agent wrote.** The rule "an agent proposes, a person decides"
    needed to be visible.
24. **Amber means "waits for you" everywhere**, and nothing else is amber. Group headers in the flow table lose their
    five colours.
25. **Base text is 14px, lists 13px** (was 15px), with 15px kept for reading text. Heebo is legible at 13px in both
    scripts; the gain is about 30% more rows per screen.
26. **Default control height is 32px on desktop** (was 40) and 40px on a phone.
27. **Cards lose their shadows**; hairlines and space do the grouping.
28. **Removed animations:** the floating sign-in logo, the pulsing step dot, the section flash.
29. **Radius set is 4 / 6 / 8 / 10 / 14.** 12 and 16 are dropped.

### Prototype

30. The prototype is plain HTML, CSS and JavaScript with invented companies and people. It needs a static file server
    because pages load shared scripts. Icons are copied from `lucide-react` (same set as the app); the font files are
    copied from `@fontsource-variable/heebo`.
31. Screens without a prototype (Meetings, Lists, Reports, Settings, Search templates list) are specified in
    `DESIGN.md` section 7 and reuse the List, Record and Page layouts shown in the prototype.
32. In the prototype the Meetings, Lists, Reports and Settings links in the sidebar go nowhere.

## What I verified, and what I did not

- Looked at every prototype screen in the built-in browser at 1440×900 and 390×844. Hebrew and English, light and
  dark, were each checked on most screens but not every one of the 48 combinations of 12 screens.
- Checked for horizontal overflow at 390px on Outreach, Companies, Company, Deal and Search template: none after
  fixes. Fixed along the way: fact rows wrapping word by word, the phone flow table columns, the draft editor
  overflowing, the deal stage strip.
- Contrast ratios in `DESIGN.md` 4.1 are computed, lowest 4.6:1.
- The compact width (icon rail) was checked at 1024×768 on the lead card, Review and Lead flow only.
- Not done: no automated accessibility check; no test with a screen reader; the command palette was opened once and its keyboard navigation is not
  implemented in the prototype.

## Open questions for the owner

1. **Names.** Are "Outreach / פניות", "Lists / רשימות", "Review / סקירה" and "Companies / חברות" the right words in
   Hebrew for the team? They become glossary entries.
2. **The light sidebar.** It is the largest visual break from the old app. If the navy sidebar is part of how the
   team recognises the product, a navy variant is a token change, not a redesign.
3. **Meetings as a list.** Is losing the week grid acceptable until calendar sync returns?
4. **Accept with Undo instead of a confirm step.** Accept opens a deal; I chose speed plus a 5-second Undo. If
   opening a deal must never happen by a slip of the `A` key, it becomes a two-step confirm.
5. **"Needs me" on by default** in Lead flow: right default, or should it open on everything?
6. **How a search is started.** The template page says "Ask your Claude to run this template" and offers "Copy the
   prompt". The exact wording depends on how the MCP prompts are named (plan section 6); the `/ymt:search IN-AGRI`
   text in the prototype is a placeholder I invented.
7. **Roles.** The plan has one kind of user. "Owner" filters and the People section assume everyone sees everything.
8. **Deal value in the Companies list.** Useful, or sensitive on a shared screen?
9. **Reports period control.** The old reports had no period (Outreach) or free dates (Metrics). I specified presets
   plus custom; this needs the report views to accept a date range.

## Needs from the data layer (for the main session)

These are things the screens assume; none is built by this work.

- Today: one query returning cards whose next step needs the person (with date), their dated tasks, meetings in the
  next 7 days and meetings without a summary.
- Counts for the sidebar: cards to review; cards that need me; drafts to approve plus follow-ups due; meetings
  waiting for a summary.
- Lead flow rows: next action, next date, main contact, last activity, score and tier per card (the old `/flow` shape).
- Outreach "Waiting" tab: one row per contact with the last sent message, the follow-up state and its due date.
- Draft checks: the gate results for a draft before approval (advertisement mark, opt-out sentence, cleared country,
  do-not-contact, first-approach uniqueness, role check age), so the editor can show them as pass/fail.
- Search template stats: cards found, decided, accepted, waiting, skipped with the most common reason; sessions list.
- Reports: both report views accepting a date range.
- `via_agent` and the person whose agent it was, on lead cards, drafts, suggested contacts, activities and the audit log.

## Changes feature code must follow

Phase 2 applied the design to `apps/web/src/shared/ui`, `apps/web/src/app` and `apps/web/src/index.css`. What
changed for code that uses them:

### Routes

- Destinations: `/today`, `/review`, `/flow`, `/outreach`, `/meetings`, `/companies`, `/search`, `/lists`,
  `/reports`, `/settings`. Tabs inside a destination are a query: `/outreach?tab=approve|waiting`,
  `/lists?tab=watch|excluded`, `/reports?tab=outreach|research`.
- Record pages: `/leads/:id`, `/companies/:id`, `/deals/:id`, `/search/:id`, `/lists/watch/:id`,
  `/settings/:section`. `App.tsx` renders a placeholder for every entry of `NAV_ITEMS` and `DETAIL_ROUTES`;
  a feature page replaces its placeholder there.
- Every old address redirects (`RENAMED_PATHS` in `app/navigation.ts`), so old links such as `/clients` and
  `/research` in `TodayPage` still work, but new code should link to the new paths.
- `NavCounts` keys are now `review`, `flow`, `outreach`, `meetings`.

### Page frame

- `PageHeader` puts the title and the actions into the shell's header bar. New props: `breadcrumb`
  (`{ label, to }[]`, for record pages), `documentTitle` (when `title` is not a string). `subtitle` shows from
  768px only. Outside the shell (tests, stories) it renders in place.
- A page is centred and padded by default. Lists, queues and records start with `<PageBody layout="flush">`;
  `layout="wide"` keeps the padding and drops the width limit. `RecordLayout` gives the main column and the rail;
  `Section` is a titled block.

### Changed components

- `Card`: the `accent` prop is gone. Use `NextStep` for the one highlighted block of a page.
- `Button`: default height is 32px (40px on a phone); new `size="lg"`, new `kbd` hint. `variant="danger"` is a
  quiet red button; add `solid` for the filled one (confirm dialogs do this themselves).
- `Badge`: tones are `neutral`, `info`, `signal`, `success`, `danger`, `agent`; `dot` adds the state dot.
  `StatusBadge` shows a dot, not an icon. `CountBadge` tones are `hot` and `quiet` (was `sidebar`).
- `Notice`: the default tone is `neutral`; `success` and `agent` are new.
- `StatTile` is the tile for a number (`detail`, `attention`, optional `to`). `KpiTile` stays for existing code.
- `Dialog`: `placement="top"` and `chrome="none"` are new; the default width is 520px.
- Toasts: an error stays until closed (`duration: 0`).
- Text scale: `text-sm` is 13px and `text-base` 14px; `text-2xs`, `text-md` (15px) and `text-4xl` exist.
- Strings: the `nav.*` and `navGroup.*` keys follow the new destinations, and `shortcuts.*` gained the list and
  record groups. I edited `shared/i18n/strings/{en,he}.ts` for these, outside my folders.

### New components

`PageBody`, `RecordLayout`, `Section`, `Kbd`, `StatTile`, `DataTable`, `FilterBar`, `SearchField`, `FilterChip`,
`Menu`, `SegmentedControl`, `SplitView`, `QueueList`, `QueueItem`, `DecisionBar`, `SidePanel`, `Board`,
`BoardColumn`, `BoardCard`, `StepTracker`, `NextStep`, `Timeline`, `TimelineItem`, `Composer`, `InlineEdit`,
`PropertyList`, `Avatar`, `ScoreRing`, `ScoreParts`, `TierBadge`, `EvidenceList`, `EvidenceFact`, `Quote`,
`SourceLink`, `AgentMark`, `CheckList`, `TextInput`, `Textarea`, `Select`, `Checkbox`, `FieldLabel`. All are
exported from `@/shared/ui/index.ts`, each with stories. `app/AppFrame.stories.tsx` shows four whole screens built
from them (Today, list, review queue, record): copy from there.

- `DataTable` on a phone shows only columns with `priority` 1 (the default) and no row actions.
- `QueueItem` must sit inside a `QueueList`, which owns the selection.
- Components take their visible words as props; none reads feature strings.

### Where the code differs from DESIGN.md

- The sidebar footer has Settings, theme, language, shortcuts, the person's name and sign out. The person menu and
  the agent status line are not built.
- An unknown address still redirects to Today; there is no "not found" page.
- The lead-flow step colours are not in `STATUS_TONES`, because the step list lives in feature code.
  `StepTracker` takes each step's state from the caller.
- The command palette goes to screens and switches theme and language only; record search comes with the data.


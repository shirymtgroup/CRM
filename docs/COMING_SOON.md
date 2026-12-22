# Coming soon

Features left out of the first version of the rebuilt YMT app, to be added back one at a time. Each entry says what it is and what it needs. Order is a suggestion, not a commitment.

## Was built in the old app, not in real use yet

| Feature | What it needs when added |
|---|---|
| Reply handling: store a reply, let the agent classify and summarise it, draft an answer, the approved-answers library, opt-out hold raised by a reply | Tables for replies and approved answers; an MCP tool `record_reply`; a Conversations screen; the opt-out word check from the old code |
| Reading replies from Gmail | Google permission to read mail (needs Google's review for personal Gmail accounts); a scheduled Supabase function |
| Google Calendar sync | Google calendar permission; a Supabase function that keeps each person's Google tokens. Until then a meeting is added to a calendar with its file or link, and Meetings has a week view |
| Apollo and Lusha contact search | A Supabase function holding the keys; an MCP tool so the agent can use it too |
| The team's own criteria entries on search templates | One table and a small form |
| Roles (admin and staff) | A role per person; admin-only policies on settings, outreach rules, the allow-list, removing a do-not-contact entry and the SHEPHA list; a member sees and acts on their own leads (rule inventory R-PERM-02 to R-PERM-06); a watch list is deleted by its importer or an admin |
| Progress columns in a watch-list import | A file row that carries a lead's decision, deal stage and status, contacts, sent messages, meetings and a next step (rule inventory R-WL-06, R-WL-07, R-WL-14 to R-WL-25). Today `send_watch_list_entries_to_review` refuses these columns as "not built yet"; the old data came over through `tools/import-legacy` instead |

## Was hidden in the old app's Focused view

| Feature | Note |
|---|---|
| Pipeline board | Drag-and-drop deals by stage. The data (deals and stages) is already in the first version |
| Client discovery form | Brings back a public page, so it needs its own careful access policy or a small function |
| Documents and signatures | Quotes, agreements, signing link. Also a public page |
| Partner share links | Also a public page |
| Suppliers & experts network | |
| Template editing screen | The two follow-up templates are editable in the database only until then |
| Business dashboard | Targets per person or quarter. Reports → Pipeline already shows open value, won revenue, win rate and the split by market, sector, owner and deal model |

## New ideas raised during planning

| Idea | Note |
|---|---|
| A second Supabase project for production, on a paid plan | Separates development from real data; adds automatic backups and no pausing |
| Hiding e-mail addresses and phone numbers from agents | Only if full access turns out to be a problem |
| Letting an agent move stages | Decided against for now; it proposes a task instead |
| Publishing the Storybook site for the team | |
| Inbox-style daily hub | Today and the board cover it for now |

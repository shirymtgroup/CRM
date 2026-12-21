---
name: lead-search
description: Run a YMT CRM lead search from a search template (SH1, OM3, GE1 …), finding Israeli companies with a dated business signal and submitting them to the CRM's review queue with evidence. Use when asked to search for leads, run a search template or a search session, or find companies for YMT.
argument-hint: "<template code> [time budget, e.g. 45m]"
---

# Lead search

One run = one search session of one template. The **template** decides *what* to look for (accept rule, grading,
false positives, search terms, sources, and which methods to use). This skill decides *how* to search. Where the
template's instructions are more specific than this skill (run limits, sources per company, contacts), the template
wins.

Every write goes through the YMT CRM tools. The server's instructions and the tool schemas carry the evidence rules
and the field lists: follow them as written. Write everything you record (business needs, reasons, notes, the
summary) in English; search in Hebrew and English.

## 1. Set up

- Confirm the YMT CRM tools are available (`list_search_templates`, `start_search_session`, `check_company`,
  `submit_lead`). If they are not, stop and tell the person to connect the CRM: in the CRM, Settings › My agent.
- The template: the code from the arguments. With none, call `list_search_templates` and ask which active one to run.
- The **budget**: from the arguments (`45m`, `1h`), default **30 minutes**. With a shell, the clock is the budget:
  read it now (`date +%s`) and at every candidate. Without one, count web searches and page fetches instead: 2 per
  minute of budget (60 for 30 minutes).
- **Page access**: fetch one news page. Every quote and fact you submit must be read on the page itself; the search
  tool's own summary and extracts only point to pages, and they mix in text from pages you never read. A site that
  refuses you (403, a bot wall) stays refused: leave headers and user agents as they are, and use another site. If no page can be read, tell the person (their network settings must allow
  news sites) and choose with them: stop, or run a screen-only session that records clear skips and leaves every
  possible lead unfinished.
- `get_search_template` for the criteria. Find the line `Methods:` in its instructions and read each named method
  file in `methods/` (below). With no such line, choose the methods that match the template's accept rule and say
  in the summary which you chose.
- The template's instructions are binding: start with the queries and sources they list as proven, skip what they
  say to avoid, and drop the false positives they name before `check_company`. A line marked `[ניחוש]` or `[guess]`
  is untested: try it, and say in the summary whether it worked.

Done when you hold the criteria, the budget and the method files.

## 2. Learn from past runs

`list_search_sessions` with the template's `search_template_id`; read the summaries of its last 5 finished
sessions. A summary that is empty or cut off gives nothing; `check_company` still shows each company's recent
checks and skips. Note the queries and sources that produced candidates, the dead ends, the companies left unfinished, and
the skip reasons that recur (a run that skipped mostly `already_established` needs a sharper screen, not more
searching). Where a past summary and the template's instructions disagree, the instructions win.

An open session of yours from an earlier run: finish it with status `failed` and the error `left open by an earlier
run`.

Done when you have a short list: what to try first, what to leave, which unfinished companies to pick up.

## 3. Start the session

`start_search_session` with the template code (and `watch_list_id` when the methods include `watch-list`).
`batch_size` is the number of **leads** the session looks for, 10 to 20; leave it at the template's default unless
the template sets a number in that range. A template's cap on **companies** ("up to 5 companies") is yours to keep:
count the companies that reach the check and stop there. Keep the `session_id` and the `published_after` date;
`check_company` is the skip check, so the long name list the session returns needs no reading. Nothing found before
`published_after` can be submitted. The template's "first run" means no earlier finished session of the template
created a lead.

## 4. Hunt for signals

Search for the **signal** (a dated event: a distributor search, a delegation, a vacancy, a registration, an
announcement), using each chosen method's queries and the template's search terms, starting with what past runs
say worked. The company comes out of the signal; a list of companies with no signal is not a starting point.
Search one outlet at a time with the search tool's domain filter (`site:` written in the query is often ignored),
and put the year, or the month and year, in the query: the search does not sort by date.

For each company a signal names, in this order, cheapest first:

1. **Drop on sight**, unrecorded: a signal dated before `published_after`, or a company plainly outside the
   template (a defence prime, a multinational, a company far beyond its size limits).
2. **Check**: `check_company` with the name, website and registry number when known. Follow its `advice`:
   excluded, on SHEPHA's list, or the same initiative already in play → `record_skipped_company` and move on. A
   recent check or skip under **another** template: do not submit; list it under Unfinished with that template's
   code, so a person decides, and move on. Under the same template it is a block unless the evidence is newer.
3. **Screen** in a search or two:
   - **Israeli**: HQ in Israel, or an Israeli unit that decides for itself. HQ abroad with founders or R&D in Israel:
     `israel_connection` `israeli_unit`, grade at most B, and "whether the Israeli unit decides" in `unknowns`. A
     lead with `israel_connection` `unknown` goes to manual assignment, not review: spend one source on the HQ when
     the signal page does not state it.
   - **The market**: not already established there. A local subsidiary or a national distributor or reseller means
     `already_established`; a pilot partner alone is grade B, with "the route is partly taken" in `verdict_reason`.
   - **Size** as the template treats it. Where it says size is information, submit with the figure (the server
     flags `outside_preferred_size`) and put an unknown size in `unknowns`. Where it does not say, a figure within
     about 25% of a limit goes on as grade B with the figure in `verdict_reason`; beyond that, skip (`below_minimum`,
     `below_floor`, or `not_a_match` with the figure in `detail` when it is too big).
   - **Still open**: a reported process (a sale, an IPO, a round, a deal) may have closed since the article. Search
     the company with `completed` / `הושלמה` / `IPO`. Closed with a stated next step (a growth target, an
     acquisition search, the use of the money) → the next step is the signal. Closed into what the template
     rejects (the JV or plant now exists) → skip, quoting the template's false positive. Closed with nothing next →
     skip. A restructuring stays open while it is being carried out, about 12 months from its announcement.

   A clear miss → `record_skipped_company` with the matching reason and the page that shows it. When the deciding
   fact is plain but its page could not be read (a subsidiary, a named distributor), the skip may rest on the
   search extract: write "extract only, page not read" in `detail`; when it is not plain, the company is
   unfinished. A skip is final for the session (a later `submit_lead` answers `duplicate`), so search once for a
   newer signal of the same company before you record it.
4. **Research** the survivors: the signal's page with its date and a word-for-word quote, one fact with a source
   per classification value, and whatever no source states in `unknowns`. Keep to the template's limit on sources
   per company.
   - Only the signal must be newer than `published_after`; a fact may cite an older page (founding, HQ). For
     headcount, prefer the newest page and set `employees_as_of`.
   - Revenue in another currency: convert at a rough current rate into `revenue_usd_min` / `revenue_usd_max`, keep
     the figure as stated in `revenue_original`, and set `revenue_basis`.
   - One sentence may support several fields: repeat it in one fact per field.
   - Market status (`markets`) only for a foreign target market; leave it empty when the target is Israel.
   - Quotes stay in the page's language; everything you write yourself is in English.
   - A page that cannot be read: look once for the same facts on another readable site; otherwise the company is
     unfinished.
5. **Contacts**: up to 3 decision makers, the roles the template names (else owner, CEO, the VP or head for the
   need; in a small company, the CEO). The quote must contain the person's name and title (`said Jane Doe, CEO`);
   their words alone do not show it. LinkedIn is read only in a browser where the person is signed in, and only read: no likes, messages or
   connection requests. Without such a browser, leave LinkedIn out. A LinkedIn link only as a personal `/in/` profile you opened; when the budget
   is short, leave it out and put `LinkedIn profile` in `unknowns`. One well-sourced contact beats three guessed
   ones.
6. **Grade** with the template's ladder, then map it to the verdict: A → `match`, B → `weak`, Defer → `defer`. A
   reject is a skip, not a submit. A template with no ladder: A = the company's own statement of an open
   initiative, within the size range; B = a third party's report, an estimated size, or a size just outside the
   range; Defer = the signal waits for a confirmation. Grade B instead of A when the initiative is open but the part
   YMT would do (finding the partner, choosing the model) is already settled, and say so in `verdict_reason`. A
   sponsored or paid article is the company's own statement.
7. **Close** the candidate: `submit_lead` or `record_skipped_company`. Read `submit_lead`'s answer: created,
   duplicate or skipped with the reason, the status (`manual_assignment` means a person must place it, mostly for
   an unknown Israeli connection) and the `flags` (`weak_evidence` comes with every B; `outside_preferred_size`
   with a size outside the template's range); note the flags in the summary. Every company that reached step 2
   ends in exactly one of the two, or is **unfinished**: checked, but neither submitted nor skipped (step 5).

## 5. Stop

Stop at the first of: the session's batch of leads, the template's cap on companies, the budget, or about 6 searches
in a row, across the methods, without a new dated candidate (say so in the summary). A candidate this run could not
decide is **unfinished**: the budget ran out, the deciding page could not be read, or its only signal still waits
for confirmation (an exhibitor list). Leave it unrecorded (a skip would hide it from the next runs) and list it in
the summary with the signal found.

## 6. Finish

`finish_search_session` with status `finished` and a summary in this shape, so the next run learns from it:

```
Leads: <n submitted> (<names, grade, flags>). Skipped: <n> (<reasons counted>).
Worked: <queries and sources that produced candidates>.
Dead ends: <queries and sources that produced nothing>.
Unfinished: <companies and the signal found, for the next run>.
Guesses: <each [ניחוש] line tried, and whether it worked>.
Methods: <the methods used>. Budget: <used of allowed>.
Blocked: <tools or sites that failed, or none>.
```

If the search could not be done (the tools failed, a refusal you cannot resolve), finish with status `failed` and
the error. A session is never left open. Then report to the person in their own language (Hebrew for this team): the
leads submitted (company and need, one line each), the companies skipped and why, the duplicates caught, and what is
left unfinished for the next run.

## Methods

One file per method, read in step 1 for the methods the template names:

| Method | File |
|---|---|
| `company-announcements` | `methods/company-announcements.md` |
| `business-press` | `methods/business-press.md` |
| `trade-shows-delegations` | `methods/trade-shows-delegations.md` |
| `job-postings` | `methods/job-postings.md` |
| `regulatory-registrations` | `methods/regulatory-registrations.md` |
| `executive-moves` | `methods/executive-moves.md` |
| `watch-list` | `methods/watch-list.md` |

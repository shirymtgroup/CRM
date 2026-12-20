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
- **Page access**: fetch one news page. Every quote you submit must be read on the page itself; a search result's
  extract is only a pointer to the page. If no page can be read, tell the person (their network settings must allow
  news sites) and choose with them: stop, or run a screen-only session that records clear skips and leaves every
  possible lead unfinished.
- `get_search_template` for the criteria. Find the line `Methods:` in its instructions and read each named method
  file in `methods/` (below). With no such line, choose the methods that match the template's accept rule and say
  in the summary which you chose.

Done when you hold the criteria, the budget and the method files.

## 2. Learn from past runs

`list_search_sessions` with the template's `search_template_id`; read the summaries of its last 5 finished
sessions. A summary that is empty or cut off gives nothing; `check_company` still shows each company's recent
checks and skips. Note the queries and sources that produced candidates, the dead ends, the companies left unfinished, and
the skip reasons that recur (a run that skipped mostly `already_established` needs a sharper screen, not more
searching).

An open session of yours from an earlier run: finish it with status `failed` and the error `left open by an earlier
run`.

Done when you have a short list: what to try first, what to leave, which unfinished companies to pick up.

## 3. Start the session

`start_search_session` with the template code (and `watch_list_id` when the methods include `watch-list`). Keep the `session_id`, the `published_after` date and the skip list.
Nothing found before `published_after` can be submitted. The template's "first run" means no earlier finished session
of the template created a lead.

## 4. Hunt for signals

Search for the **signal** (a dated event: a distributor search, a delegation, a vacancy, a registration, an
announcement), using each chosen method's queries and the template's search terms, starting with what past runs
say worked. The company comes out of the signal; a list of companies with no signal is not a starting point.

For each company a signal names, in this order, cheapest first:

1. **Check**: `check_company` with the name, website and registry number when known. Follow its `advice`.
   Excluded, on SHEPHA's list, or the same initiative already in play → `record_skipped_company` and move on.
2. **Screen** in a search or two: Israeli (HQ in Israel, or an Israeli unit that decides for itself), a proven
   product or export where the template asks for it, roughly the template's size, not already established in the
   target market, and the signal dated after `published_after`. A clear miss →
   `record_skipped_company` with the matching reason and the page that shows it.
3. **Research** the survivors: the signal's page with its date and a word-for-word quote, one fact with a source
   per classification value, the market status with its own source, and whatever no source states in `unknowns`.
   Keep to the template's limit on sources per company.
4. **Contacts**: up to 3 decision makers (owner, CEO, the VP or head for the need; in a small company, the CEO). The
   quote must contain the person's name and title (`said Jane Doe, CEO`); their words alone do not show it. A
   LinkedIn link only as a personal `/in/` profile. One well-sourced contact beats three guessed ones: put the roles
   you could not source in `unknowns`.
5. **Grade** with the template's ladder, then map it to the verdict: A → `match`, B → `weak`, Defer → `defer`. A
   reject is a skip, not a submit.
6. **Close** the candidate: `submit_lead` (read the answer: created, duplicate or skipped, with the reason) or
   `record_skipped_company`. Every company that reached step 1 ends in exactly one of the two, or is
   **unfinished** (step 5).

## 5. Stop

Stop when the session's batch of leads is reached, or the budget is spent. A candidate this run could not decide is
**unfinished**: the budget ran out, the deciding page could not be read, or its only signal still waits for
confirmation (an exhibitor list). Leave it unrecorded (a skip would hide it from the next runs) and list it in the
summary with the signal found.

## 6. Finish

`finish_search_session` with status `finished` and a summary in this shape, so the next run learns from it:

```
Leads: <n submitted> (<names, grade>). Skipped: <n> (<reasons counted>).
Worked: <queries and sources that produced candidates>.
Dead ends: <queries and sources that produced nothing>.
Unfinished: <companies and the signal found, for the next run>.
Methods: <the methods used>. Budget: <used of allowed>.
Blocked: <tools or sites that failed, or none>.
```

If the search could not be done (the tools failed, a refusal you cannot resolve), finish with status `failed` and
the error. A session is never left open. Then tell the person what was submitted and what waits in Review.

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

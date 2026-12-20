# job-postings

A live vacancy: a dated signal that only counts while the posting is still up.

**Where:** AllJobs, Drushim, JobMaster, LinkedIn Jobs, the company's careers page; for a market move, postings for a
role in the target market (country manager, business development for the market).

**Queries:** the template's role terms in Hebrew and English (`דרוש סמנכ"ל …`, `VP … job Israel`), `site:` one board
at a time, the company's careers page once a company is found.

**The signal:** a posting by the company itself, open now, at the level the template asks. A posting by a staffing
agency counts only when it names the company; note the agency in `verdict_reason`.

**Traps:** a posting with no date (use the board's date, or the page's first appearance in search results, and say
so); a role already filled; a mid-level role with a senior title; an agency posting for an unnamed client (skip).

**Record as:** `source_kind` `job`; `trigger_kind` `job_posting` (for a role in the target market:
`market_office_or_hire`). Reviewers re-check that the page is still live, so cite the posting itself, not a copy.

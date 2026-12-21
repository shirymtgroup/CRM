# job-postings

A live vacancy: a dated signal that only counts while the posting is still up.

**Where:** LinkedIn Jobs first (search the role with location Israel and the past two weeks; most senior postings
there come from the company itself, with an exact date), then AllJobs, Drushim, JobMaster and the company's careers
page; for a market move, postings for a
role in the target market (country manager, business development for the market).

**Queries:** the template's role terms in Hebrew and English (`דרוש סמנכ"ל …`, `VP … job Israel`), one board
at a time, the company's careers page once a company is found.

**The signal:** a posting by the company itself, open now, at the level the template asks. A posting by a staffing
agency counts only when it names the company; note the agency in `verdict_reason`.

**Drushim:** read the category page (for example `drushim.co.il/jobs/subcat/386/` for VP Sales) and take
`companyName`, `jobUrl` and `publishedAtIso` from the JSON in the page; matching the visible text to links by
position opens the wrong posting. The visible "לפני X שעות" is a refresh time, not the posting date.

**Traps:** on AllJobs, "חברה חסויה" posted by "חברת השמה / כח אדם" is an agency posting, which counts only when the
ad text names the company (then grade B, and say who posted it in `trigger_strength`); a posting with no date (use the board's date, or the page's first appearance in search results, and say
so); a role already filled; a mid-level role with a senior title; an agency posting for an unnamed client (skip).

**Record as:** `source_kind` `job`; `trigger_kind` `job_posting` (for a role in the target market:
`market_office_or_hire`). Reviewers re-check that the page is still live, so cite the posting itself (for LinkedIn, the
`linkedin.com/jobs/view/…` address), not a copy.

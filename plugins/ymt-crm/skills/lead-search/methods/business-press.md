# business-press

Reporting by a third party: finds many candidates, usually grade B unless the company is quoted directly.

**Where:** Globes, Calcalist, TheMarker, Bizportal, Techtime, Israel Defense, sector trade press, and the target
market's trade press (for India, Indian trade publications).

**Queries:** the template's search terms; Hebrew and English versions of each; the target market's name with the
need (`מפיץ ב<market>`, `<market> distribution agreement Israeli`); one outlet at a time (the search tool's domain filter) when a
broad search returns noise.

**The signal:** an article dated after `published_after` that names the company and its initiative. A direct quote
from the company's own people counts as the company's statement (grade as the template says for a company
statement).

**Traps:** a process the article reports as under way that has closed since (search for the outcome before
researching); a date in the page header or a "Thursday, June 4, 2026" banner, which is often today's date (use the
article's byline date); government-to-government deals and deals of the big defence primes, which name no
candidate; an industry trend piece with no named initiative; a paywalled page whose quote you cannot read (use a free
copy or another source, and skip as `unverifiable_source` when there is none); a story about the deal's other side
(a local firm offering services is a supplier, not a client).

**Record as:** `source_kind` `web`; `trigger_kind` by the content, `statement` for a reported intention.

# company-announcements

The company itself states the move: the strongest evidence, usually grade A.

**Where:** the company's news or press page, press releases (PR wires, the company's LinkedIn page), investor
presentations and immediate reports on the Tel Aviv Stock Exchange (maya.tase.co.il) for listed companies.

**Queries:** the template's terms with `press release`, `announces`, `הודעה לעיתונות`, `דיווח מיידי`; a company's
own site with `site:<domain>` and the target market or need.

**The signal:** a dated statement by the company (press release, filing, interview quote, official post) naming the
initiative: a distributor or partner search, a signed distributor or MoU, a new office or hire, an investment or a
sale process.

**Traps:** an undated page (find the date in the page, a filing or an archived copy, or leave it); a statement older
than `published_after`; a group's announcement about a different unit (set `entity_covered` on the fact).

**Record as:** `source_kind` `web`; `trigger_kind` by the content (`distributor_search`, `mou`,
`market_office_or_hire`, `statement`).

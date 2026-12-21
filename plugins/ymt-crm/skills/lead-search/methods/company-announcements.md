# company-announcements

The company itself states the move: the strongest evidence, usually grade A.

**Where:** the company's news or press page, press releases (PR wires, the company's LinkedIn page), investor
presentations and immediate reports on the Tel Aviv Stock Exchange (maya.tase.co.il) for listed companies.

**Queries:** press-release wires first (globenewswire.com, prnewswire.com, businesswire.com; restrict the search to
those domains when the tool allows it), with the target market and the need; the template's terms with `press release`, `announces`, `הודעה לעיתונות`, `דיווח מיידי`; a company's
own site (domain filter) with the target market or need.

**The signal:** a dated statement by the company (press release, filing, interview quote, official post) naming the
initiative: a distributor or partner search, a signed distributor or MoU, a new office or hire, an investment or a
sale process.

**Unreadable:** PR wires (GlobeNewswire, Business Wire) and Bizportal usually block automated readers: go to the
fallback first. Maya's filings are PDFs on
mayafiles.tase.co.il. When the release cannot be read, find the same facts in Globes, Calcalist or ice, which
report TASE filings, and cite that page.

**Traps:** a LinkedIn post shows a relative age (`1w`): take its date from the page's `datePublished`; a date in a
page header or banner, which is often today's date (use the release's own dateline); an
undated page (find the date in the page, a filing or an archived copy, or leave it); a statement older
than `published_after`; a group's announcement about a different unit (set `entity_covered` on the fact).

**Record as:** `source_kind` `web`; `trigger_kind` by the content (`distributor_search`, `mou`,
`market_office_or_hire`, `statement`).

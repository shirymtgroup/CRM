# trade-shows-delegations

Exhibitor lists and business delegations: a starting point for candidates, rarely proof on its own.

**Where:** exhibitor lists of trade shows in the target market (and Israel pavilions in them), the Israel Export
Institute's events and delegations, bilateral chambers of commerce (for example the Israel-Asia chamber), the
target market's embassy or economic mission news. For Japan: JETRO, the Israel-Japan chamber of commerce, the Israel
Innovation Authority's joint calls with NEDO, and exhibitor lists of Tokyo shows (Japan IT Week, Automotive World,
DSEI Japan).

**Queries:** `<show name> exhibitors Israel`, `Israel pavilion <show>`, `משלחת עסקית ל<market>`, `מכון היצוא
<market> משלחת`.

**The signal:** the company's own confirmation that it takes part (its post, release or news page), dated after
`published_after`. An exhibitor list alone is unconfirmed: use it to find the company, then look for the
confirmation.

**Unconfirmed:** an exhibitor with no confirmation found is **unfinished**, not skipped: list it in the summary for
the next run.

**Traps:** a past edition of the show; a list naming a distributor or agent rather than the Israeli company; an
industry-level delegation that does not name the company.

**Record as:** `source_kind` `web`; `trigger_kind` `trade_show` or `delegation`. Without the company's confirmation,
grade at most B and say in `verdict_reason` that participation is unconfirmed.

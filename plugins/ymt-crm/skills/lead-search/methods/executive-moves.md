# executive-moves

Appointments, departures and successions: a sign that a role is open or about to be.

**Where:** appointment columns of Globes, Calcalist and TheMarker; company announcements; LinkedIn posts by the
company or the departing executive.

**Queries:** `מינוי סמנכ"ל`, `עוזב את החברה`, `פורש`, `appointed CEO Israeli company`, `steps down`, with the role
names the template asks for, plus the month and year, one outlet at a time. Check whether a successor is already
named before `check_company`.

**The signal:** a dated report that a senior person is leaving or retiring with no successor named, or that a
search for a successor is on.

**Traps:** a successor already named (the role is filled); an appointment that only reshuffles internally; a
departure older than the template's freshness.

**Record as:** `source_kind` `web`; `trigger_kind` `statement` (`market_office_or_hire` when the role is in a
target market). Usually grade B: no posted vacancy yet.

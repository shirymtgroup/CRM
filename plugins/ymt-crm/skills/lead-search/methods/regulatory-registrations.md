# regulatory-registrations

A registration or certification in the target market: a concrete step, usually grade B unless the company announced
it.

**Where:** the target market's regulators and registries, for example India's BIS (product certification) and CDSCO
(medical devices and drugs), Japan's PMDA and MHLW approvals (shonin); the company's own news about the registration.

**Queries:** `<regulator> certification Israeli company`, `<regulator> <product type> Israel`, the company's name on
the regulator's search pages once a company is found.

**The signal:** a registration, licence or application dated after `published_after` that names the company or its
local entity.

**Traps:** a marketing authorisation holder (for Japan, the MAH or DMAH) that is a local company, which means the
route is taken; a holder or announcer that is the company's own local investor or exclusive distributor (the market route
is taken: skip as `not_a_match` unless the company itself states a further need there); a registration held by a local importer (the importer is the client's distributor, not the client: check
who the holder is); an old registration renewed with no new move; registries that cannot be quoted from a stable
page (use `unverifiable_source` when no citable page exists).

**Record as:** `source_kind` `web`; `trigger_kind` `regulatory`.

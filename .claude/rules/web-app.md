---
paths:
  - "apps/web/src/**/*.{ts,tsx}"
---

# Web app code

- Look for an existing piece first: `shared/ui` (a story per component), `shared/lib`, then the area's `api.ts`.
- A read is a `queryOptions` factory in the area's `api.ts`; its key starts with the table's name. When the query also
  reads a second table, name it under `ALSO_REFRESH` in `shared/supabase/useRealtimeInvalidation.ts`, or the screen goes
  stale without an error.
- The database cuts every answer at 1,000 rows silently. A list that can grow uses `readAll()` with an order that ends in
  `id`; any other has `.limit()` and tells the person when it was reached.
- Changes go through `useAction(fn, { invalidates })`. A change with a rule calls its gate with `supabase.rpc`; look for
  the gate in `supabase/migrations` before writing to the table.
- Another area is imported by its `index.ts` (queries, actions, types), or by `components/…` and `hooks/…` for the rest.
  Keep components out of `index.ts`: it would pull them into the first download.
- Decide in a pure function with a test, show in the component. Derive in render; put what a click causes in its handler.

Before adding an area, a dependency between areas or a new kind of state, read `docs/ARCHITECTURE.md` sections 3 and 4.

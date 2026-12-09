// Step 0 trial: the shared rules package runs unchanged inside a Supabase function.
// Returns a few computed values; it reads no data. Kept as a health check of the deployed rules.
import { computeScore, normalizeDomain, normalizeName, LEAD_FLOW_STEPS } from '../../../packages/domain/src/index.ts';

Deno.serve(() => {
  const score = computeScore({
    card: { trigger_kind: 'trade_show', trigger_live: null, evidence_date: '2026-11-01', subsector_fit: 'priority', service_code: null, flags: [] },
    people: [], facts: [], companyDomain: null, templateServiceCodes: [], offeringsByCode: new Map(),
    now: new Date('2026-12-01T00:00:00Z'),
  });
  return Response.json({
    domain: normalizeDomain('https://shop.Example.co.il/about'),
    name: normalizeName('Acme Foods Ltd.'),
    score: score.total,
    tier: score.tier,
    steps: LEAD_FLOW_STEPS.length,
  });
});

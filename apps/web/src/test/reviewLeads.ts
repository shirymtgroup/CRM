// Leads as the review queue reads them (`LeadEvidence`), for the Review tests.

import type { LeadEvidence } from '@/features/leads/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

export const SHIR = { id: 'u1', display_name: 'Shir' };
export const DANA = { id: 'u2', display_name: 'Dana' };

export function personAt(over: Partial<Tables<'contacts'>> = {}): Tables<'contacts'> {
  return {
    id: 1, company_id: 7, lead_id: null, full_name: 'Noa Levi', job_title: 'VP Sales', status: 'suggested', email: null, phone: null,
    linkedin_url: 'https://linkedin.com/in/noa', verified: false, verified_at: null, verified_by: null, verified_source: null, opted_out_at: null,
    source_id: 1, source_quote: 'Noa Levi, VP Sales', via_agent: true, created_at: '2026-12-01T09:00:00Z', department: null, country: null,
    dismiss_reason: null, preferred_channel: null, preferred_language: 'en', whatsapp_consent: false, ...over,
  };
}

export function reviewLead(over: Partial<LeadEvidence> & { companyName?: string } = {}): LeadEvidence {
  const { companyName = 'AquaPure Systems', ...rest } = over;
  const id = rest.id ?? 12;
  return {
    id, company_id: 7, status: 'needs_review', owner_id: SHIR.id, origin: 'research', target_country: 'India', need_type: 'market_entry_distribution',
    business_need: 'A distributor for drip systems in western India', reason_to_act: 'Opened a Mumbai office.', proposed_service: null,
    evidence_date: '2026-11-01', evidence_quote: 'We are looking for a distribution partner.', evidence_check: 'confirmed', verdict: 'match',
    verdict_reason: null, trigger_kind: 'distributor_search', trigger_live: null, trigger_checked_at: null, subsector_fit: 'priority', service_code: 'IL-1',
    originator: null, defer_until: null, decision_reason: null, decision_note: null, decided_at: null, opened_at: null, via_agent: true,
    created_at: '2026-12-08T09:00:00Z', flags: [], unknowns: ['revenue'], owner: SHIR, decider: null,
    source: { id: 3, url: 'https://aquapure.example/news', title: null, published_on: '2026-11-01', kind: 'web' },
    template: { id: 2, code: 'IN-WATER', name: 'Water in India' }, version: { id: 4, version: 3, service_codes: ['IL-1'] },
    company: {
      id: 7, name: companyName, industry: 'Water', sector: null, subsector: null, country: 'Israel', website: 'aquapure.example', employees_min: 50,
      employees_max: 200, revenue_usd_min: null, revenue_usd_max: null, israel_connection: 'hq_israel', export_proof: 'proven', markets: {}, excluded: [],
      description: 'Makes drip irrigation systems.', customer_markets: ['Spain'], brief: {},
      contacts: [personAt({ lead_id: id })],
      facts: [{ id: 1, field: 'employees', value: '120', quote: null, checked_at: '2026-11-25T09:00:00Z', source: { url: 'https://aquapure.example/about', published_on: null } }],
    },
    ...rest,
  };
}

export const OFFERINGS = [{ code: 'IL-1', line: 'IL', name_en: 'Market entry', name_he: 'כניסה לשוק', status: 'ready' }];

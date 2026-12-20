// Synthetic funds tab and snapshot for the funds and excluded parts. Made-up firms and people only.
import { normalizeName } from '@ymt/domain';
import { FUNDS_HEADERS, parseFundsTable } from '../src/fundsSheet.ts';
import { IMPORTED_AT, SHIR, snapshot } from './fixtures.mjs';

/** The funds tab's 13 columns in the order of the real file. */
export const FUND_COLUMNS = ['Tier', 'Name', 'Firm', 'Type', 'Role / note', 'YMT angle', 'Before contacting', 'Tomer connected since',
  'LinkedIn', 'Email (LinkedIn export)', 'אחראי', 'סטטוס', 'הערות שלנו'];

/** A row of the funds tab by field name (FundRow names); the rest take plain defaults. */
export function fundRow(fields) {
  const values = {
    tier: 'B', type: 'VC', role: 'Partner. Leads seed rounds', angle: 'Portfolio growth', beforeContacting: 'Free to approach (mention Tomer)',
    tomerSince: '3 Mar 2015', owner: 'שיר', status: 'Not started', ...fields,
  };
  return FUND_COLUMNS.map((title) => {
    const field = Object.entries(FUNDS_HEADERS).find(([, header]) => header === title)?.[0];
    return field === undefined ? null : values[field] ?? null;
  });
}

export function fundsTable(rows, columns = FUND_COLUMNS) {
  const order = columns.map((title) => FUND_COLUMNS.indexOf(title));
  return [columns, ...rows.map((fields) => order.map((at) => fundRow(fields)[at]))];
}

export const parseFunds = (rows) => parseFundsTable(fundsTable(rows));

const exclusion = (fields) => ({
  kind: 'company', name: null, name_key: null, domain: null, registry_number: null, value: null, company_id: null, contact_id: null,
  category: null, reason: null, created_by: SHIR, created_at: '2026-11-01T10:00:00+00:00', ...fields,
  ...(fields.name ? { name_key: normalizeName(fields.name) } : {}),
});

const companyRow = (fields) => ({
  industry: 'unknown', country: 'Israel', website: null, notes: null, description: null, origin: 'manual', is_client: false,
  outreach_owner_id: null, other_names: [], markets: {}, customer_types: [], customer_markets: [], via_agent: false,
  created_at: '2026-11-01T10:00:00+00:00', updated_at: '2026-11-01T10:00:00+00:00', reapproach: null,
  original_disqualification: null, search_template_codes: [], ...fields,
});

/**
 * The companies part's small CRM plus: Cedar Ventures (a fund with an open lead and a contact), Birch Capital (a fund
 * without a lead, with notes), and exclusion entries: Willow Tech on both lists (one name key), Gamma on SHEPHA's list
 * (reapproach empty), Outside Co linked and marked "approach", Delta Metals already "do not approach", Rowan Labs (no
 * domain, no reason), an e-mail entry (not a company) and a LinkedIn entry.
 */
export function partsSnapshot() {
  const base = snapshot();
  base.companies = base.companies.map((c) => ({
    reapproach: null, original_disqualification: null, search_template_codes: [], ...c,
    ...(c.id === 6 ? { reapproach: 'approach' } : {}),
    ...(c.id === 4 ? { reapproach: 'do_not_approach', original_disqualification: 'Old reason' } : {}),
  }));
  base.companies.push(
    companyRow({ id: 9, name: 'Cedar Ventures', name_keys: ['cedar ventures'], industry: 'VC', notes: 'Met at a conference' }),
    companyRow({ id: 10, name: 'Birch Capital', name_keys: ['birch capital'], notes: 'Old note' }),
  );
  base.contacts.push({
    id: 2, company_id: 9, full_name: 'Tal Oren', job_title: null, department: 'other', email: 'tal@cedar.test', phone: null, linkedin_url: null,
    status: 'confirmed', preferred_language: 'en', whatsapp_consent: false, verified: false, via_agent: false, created_at: '2026-11-01T10:00:00+00:00',
  });
  base.leads.push({ ...base.leads[0], id: 6, company_id: 9, approach_step: 'email_sent' });
  base.exclusions = [
    exclusion({ id: 1, kind: 'company', name: 'Willow Tech Ltd', domain: 'willow.test', reason: 'Competitor' }),
    exclusion({ id: 2, kind: 'shepha', name: 'WILLOW TECH', reason: "On SHEPHA's list" }),
    exclusion({ id: 3, kind: 'shepha', name: 'Gamma', reason: 'SHEPHA client' }),
    exclusion({ id: 4, kind: 'company', name: 'Outside Co', company_id: 6, reason: 'Asked not to be contacted' }),
    exclusion({ id: 5, kind: 'company', name: 'Delta Metals', company_id: 4, reason: 'Competitor' }),
    exclusion({ id: 6, kind: 'company', name: 'Rowan Labs' }),
    exclusion({ id: 7, kind: 'email', value: 'blocked@oak.test', reason: 'Unsubscribed' }),
    exclusion({ id: 8, kind: 'linkedin', value: 'https://linkedin.com/in/blocked-person', reason: 'Asked' }),
  ];
  return base;
}

export { IMPORTED_AT };

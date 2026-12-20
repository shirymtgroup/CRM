// Synthetic sheets and snapshots for the tests. No real rows: made-up companies and people only.
import { zipSync, strToU8 } from 'fflate';
import { HEADERS, parseTrackerTable } from '../src/sheet.ts';

export const SHIR = '00000000-0000-4000-8000-000000000001';
export const OMER = '00000000-0000-4000-8000-000000000002';
export const IMPORTED_AT = '2026-12-20T19:00:00.000Z';

/** The sheet's 26 columns in the order of the real file. */
export const COLUMNS = ['חברה', 'ורטיקלים', 'סטטוס', 'תגובה', 'איש קשר ראשי', 'תפקיד', 'מייל', 'טלפון', 'לינקדין',
  'אנשי קשר נוספים', 'נגיעה אחרונה', 'נגיעות', 'צעד הבא', 'תאריך צעד הבא', 'משימה פתוחה', 'סגמנט', 'אתר', 'מה החברה עושה',
  'מקור', 'נוספה בתאריך', 'סיבת סגירה', 'הערות', 'אחראי', 'מנדט', 'פנייה מחדש', 'סיבת הפסילה המקורית'];

/** A row of the sheet by field name (TrackerRow names); the rest are empty. Status defaults to Not started. */
export function sheetRow(fields) {
  const values = { status: 'Not started', owner: 'שיר', mandate: 'SH1', reapproach: 'לפנות', source: 'מחקר שלי', touches: 0, ...fields };
  return COLUMNS.map((title) => {
    const field = Object.entries(HEADERS).find(([, header]) => header === title)?.[0];
    return field === undefined ? null : values[field] ?? null;
  });
}

/** A sheet as a table (header row first), in the given column order. */
export function sheetTable(rows, columns = COLUMNS) {
  const order = columns.map((title) => COLUMNS.indexOf(title));
  return [columns, ...rows.map((fields) => order.map((at) => sheetRow(fields)[at]))];
}

export const parseRows = (rows) => parseTrackerTable(sheetTable(rows));

const lead = (fields) => ({
  origin: 'manual', status: 'open', stage: 'approach', owner_id: SHIR, search_template_id: null, search_template_version_id: null,
  search_session_id: null, relationship_role: 'client', target_country: 'India', need_type: 'market_entry_distribution',
  business_need: 'Need', evidence_source_id: null, evidence_date: null, evidence_quote: null, deal_model: 'retainer',
  decided_at: '2026-11-01T10:00:00+00:00', decided_by: SHIR, decision_reason: null, defer_until: null, replied_at: null,
  stage_changed_at: '2026-11-01T10:00:00+00:00', last_activity_at: '2026-11-01T10:00:00+00:00', closed_at: null,
  close_reason: null, close_note: null, created_at: '2026-11-01T10:00:00+00:00', via_agent: false, unknowns: [], flags: [],
  evidence_check: 'unchecked', expected_value_usd: 0, actual_revenue_usd: 0, ...fields,
});

const company = (fields) => ({
  industry: 'unknown', country: 'Israel', website: null, notes: null, description: null, origin: 'manual', is_client: false,
  outreach_owner_id: null, other_names: [], markets: {}, customer_types: [], customer_markets: [], via_agent: false,
  created_at: '2026-11-01T10:00:00+00:00', updated_at: '2026-11-01T10:00:00+00:00', ...fields,
});

/**
 * A small CRM: Alpha (open lead, a contact with no e-mail), Beta (needs_review research lead, notes), Gamma (rejected),
 * Delta (lost/no_answer, an outbound activity and an open task), Epsilon (no lead), Outside (not in any sheet).
 */
export function snapshot() {
  return {
    taken_at: IMPORTED_AT,
    profiles: [
      { id: SHIR, email: 'shir@example.test', display_name: 'Shir', created_at: '2026-11-01T00:00:00+00:00' },
      { id: OMER, email: 'omer@example.test', display_name: 'Omer', created_at: '2026-11-01T00:00:00+00:00' },
    ],
    search_templates: [
      { id: 1, code: 'SH1', name: 'India', default_deal_model: 'commission' },
      { id: 2, code: 'SH3', name: 'Suppliers', default_deal_model: null },
    ],
    companies: [
      company({ id: 1, name: 'Alpha Systems Ltd', name_keys: ['alpha systems'], website: 'https://www.alpha.test', industry: 'Tech' }),
      company({ id: 2, name: 'Beta Foods', name_keys: ['beta foods'], notes: 'Old CRM note' }),
      company({ id: 3, name: 'Gamma', name_keys: ['gamma'], website: 'gamma.test' }),
      company({ id: 4, name: 'Delta Metals', name_keys: ['delta metals'] }),
      company({ id: 5, name: 'Epsilon', name_keys: ['epsilon'], website: 'https://epsilon.test', notes: 'Same text' }),
      company({ id: 6, name: 'Outside Co', name_keys: ['outside'], notes: 'untouched' }),
      company({ id: 7, name: 'Twin One', name_keys: ['twin one'], website: 'https://twins.test' }),
      company({ id: 8, name: 'Twin Two', name_keys: ['twin two'] }),
    ],
    contacts: [
      { id: 1, company_id: 1, full_name: 'Dana Levi', job_title: null, department: 'sales', email: null, phone: '', linkedin_url: null,
        status: 'confirmed', preferred_language: 'en', whatsapp_consent: false, verified: false, via_agent: false, created_at: '2026-11-01T10:00:00+00:00' },
    ],
    leads: [
      lead({ id: 1, company_id: 1 }),
      lead({ id: 2, company_id: 2, origin: 'research', status: 'needs_review', stage: null, deal_model: null, decided_at: null, decided_by: null,
        stage_changed_at: null, last_activity_at: null, evidence_source_id: 1, evidence_date: '2026-10-01', evidence_quote: 'q', search_template_id: 1 }),
      lead({ id: 3, company_id: 3, origin: 'research', status: 'rejected', stage: null, deal_model: null, decision_reason: 'wrong_market',
        stage_changed_at: null, last_activity_at: null, evidence_source_id: 2, evidence_date: '2026-10-01', evidence_quote: 'q' }),
      lead({ id: 4, company_id: 4, search_template_id: 1, status: 'lost', close_reason: 'no_answer', closed_at: '2026-11-15T10:00:00+00:00' }),
      lead({ id: 5, company_id: 6 }),
    ],
    activities: [
      { id: 1, company_id: 4, lead_id: 4, contact_id: null, channel: 'email', direction: 'outbound', summary: 'Sent',
        occurred_at: '2026-11-10T21:30:00+00:00', user_id: SHIR, via_agent: false, created_at: '2026-11-10T21:30:00+00:00' },
    ],
    tasks: [
      { id: 1, company_id: 4, lead_id: 4, description: 'Call again', due_date: null, assignee_id: SHIR, done: false,
        is_client_commitment: false, via_agent: false, created_at: '2026-11-01T10:00:00+00:00', meeting_id: null },
    ],
    exclusions: [],
  };
}

const xmlText = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const column = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/**
 * A real .xlsx file (bytes) with the given sheets: { name: table }. Strings are inline strings; a Date is a date cell
 * (an Excel day number with a date format), as a spreadsheet program writes it.
 */
export function xlsx(sheets) {
  const names = Object.keys(sheets);
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name, i) => `<sheet name="${xmlText(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  names.forEach((name, i) => {
    const rows = sheets[name].map((cells, r) => `<row r="${r + 1}">${cells.map((cell, c) => {
      const ref = `${column(c)}${r + 1}`;
      if (cell === null || cell === undefined) return '';
      if (cell instanceof Date) return `<c r="${ref}" s="1"><v>${(cell.getTime() - EXCEL_EPOCH) / 86_400_000}</v></c>`;
      if (typeof cell === 'number') return `<c r="${ref}"><v>${cell}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cell)}</t></is></c>`;
    }).join('')}</row>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));
}

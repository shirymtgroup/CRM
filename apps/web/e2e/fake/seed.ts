// The scenario every browser test starts from: a small team, a week of work. Invented companies and people.
// The browser's clock is fixed at NOW (Monday 14 December 2026, 11:00 in Israel), so "overdue", "due", "upcoming" and
// "to summarise" are the same on every run. Shapes follow src/test (reviewLeads.ts, flowRows.ts, outreachDrafts.ts).

import type { Seed } from './db.ts';
import type { Row } from './schema.ts';

export const NOW = '2026-12-14T09:00:00.000Z';
const days = (count: number, hour = 9) => new Date(Date.parse('2026-12-14T00:00:00.000Z') + count * 86_400_000 + hour * 3_600_000).toISOString();
const day = (count: number) => days(count).slice(0, 10);

export const SHIR = { id: '0b4e1c2a-0000-4000-8000-000000000001', display_name: 'Shir Cohen', email: 'shir@ymtgroup.example' };
export const DANA = { id: '0b4e1c2a-0000-4000-8000-000000000002', display_name: 'Dana Mizrahi', email: 'dana@ymtgroup.example' };
export const YOSSI = { id: '0b4e1c2a-0000-4000-8000-000000000003', display_name: 'Yossi Peretz', email: 'yossi@ymtgroup.example' };

const OPT_OUT_EN = 'If you would prefer not to hear from us, reply "remove" and we will not contact you again.';
const OPT_OUT_HE = 'אם אינכם מעוניינים לקבל מאיתנו פניות נוספות, השיבו "הסר" ולא נפנה אליכם שוב.';

/** Ids the tests refer to. */
export const IDS = {
  review: { aquapure: 12, negev: 13, tavor: 14 },
  companies: {
    aquapure: 7, negev: 8, tavor: 9, arava: 101, galil: 102, carmel: 103, sharon: 104, hermon: 105, golan: 106, yarden: 107, kinneret: 108, ayalon: 109,
    tabor: 110,
  },
  leads: { arava: 1, galil: 3, carmel: 4, sharon: 5, hermon: 6, golan: 7, yarden: 8, kinneret: 9 },
  drafts: { galilSent: 31, sharonBlocked: 32, hermonPending: 33 },
  meetings: { golanPast: 40, hermonNext: 41 },
  templates: { water: 2, agri: 3 },
  watchList: 1,
};

/** A small call tool that speaks the messages of the real one (which is not in this repository). */
const CALL_TOOL = `<!DOCTYPE html><html lang="en"><head><title>Tool</title></head><body><main>
<h1 id="name">…</h1><label>Answer <input id="answer"></label>
<button id="sum">Save the summary</button><button id="out">Call out</button>
<p data-testid="storage" id="storage"></p><p data-testid="parent" id="parent"></p><p data-testid="network" id="network"></p><p id="kept"></p><p data-testid="mode" id="mode"></p>
<label>Agreed <select id="agreed"><option value="">-</option><option>booked</option><option>material</option><option>no_fit</option></select></label></main>
<script>
const CRM_BRIDGE = 'ymt.call.bridge.1', $ = (id) => document.getElementById(id);
let state = {};
const send = (message) => parent.postMessage({ ymt: 'call', bridge: CRM_BRIDGE, ...message }, '*');
const closed = (id, look) => { try { look(); $(id).textContent = 'open'; } catch { $(id).textContent = 'closed'; } };
closed('storage', () => localStorage.length);
closed('parent', () => parent.document.title);
addEventListener('message', ({ data }) => {
  if (data.type === 'open') {
    state = data.state ?? { company: data.company.name, answer: '' };
    $('name').textContent = state.company;
    $('answer').value = state.answer;
  } else if (data.type === 'meeting') $('mode').textContent = data.meeting?.kind ?? 'none';
  else $('kept').textContent = 'Kept: ' + data.type;
});
$('answer').oninput = () => { state.answer = $('answer').value; send({ type: 'state', state }); };
$('sum').onclick = () => send({ type: 'summary', mode: 'phone', text: 'Summary: ' + state.answer, state,
  outcome: { kind: $('agreed').value, at: '2026-12-28T10:00:00+02:00', format: 'in_person' } });
$('out').onclick = () => fetch('https://example.com').then(() => 'open', () => 'closed').then((text) => { $('network').textContent = text; });
send({ type: 'ready' });
</script></body></html>`;

function company(id: number, name: string, extra: Row = {}): Row {
  return {
    id, name, kind: 'company', country: 'Israel', industry: 'Water', origin: 'research', website: `${name.toLowerCase().split(' ')[0]}.example`, israel_connection: 'hq_israel',
    export_proof: 'proven', employees_min: 50, employees_max: 200, created_at: days(-30), updated_at: days(-3), name_keys: [name.toLowerCase()], ...extra,
  };
}

function person(id: number, companyId: number, fullName: string, extra: Row = {}): Row {
  return {
    id, company_id: companyId, full_name: fullName, job_title: 'VP Sales', status: 'confirmed', department: 'sales',
    email: `${fullName.toLowerCase().split(' ')[0]}@${String(companyId)}.example`, linkedin_url: `https://linkedin.com/in/${fullName.toLowerCase().replace(' ', '-')}`,
    verified: true, verified_at: days(-5), verified_by: SHIR.id, verified_source: 'LinkedIn profile', preferred_language: 'en', created_at: days(-20), ...extra,
  };
}

function openLead(id: number, companyId: number, need: string, extra: Row = {}): Row {
  return {
    id, company_id: companyId, origin: 'research', status: 'open', stage: 'approach', owner_id: SHIR.id, business_need: need, target_country: 'India',
    need_type: 'market_entry_distribution', deal_model: 'retainer', expected_value_usd: 12000, created_at: days(-40), decided_at: days(-30), decided_by: SHIR.id,
    stage_changed_at: days(-30), evidence_check: 'confirmed', search_template_id: 2, search_template_version_id: 4, last_activity_at: days(-2), ...extra,
  };
}

function reviewLead(id: number, companyId: number, need: string, extra: Row = {}): Row {
  return {
    id, company_id: companyId, origin: 'research', status: 'needs_review', stage: null, owner_id: SHIR.id, business_need: need, target_country: 'India',
    need_type: 'market_entry_distribution', reason_to_act: 'Opened a Mumbai office this autumn.', evidence_date: day(-40), evidence_quote: 'We are looking for a distribution partner in India.',
    evidence_check: 'confirmed', verdict: 'match', trigger_kind: 'distributor_search', subsector_fit: 'priority', service_code: 'IL-1', evidence_source_id: 1,
    search_template_id: 2, search_template_version_id: 4, search_session_id: 1, via_agent: true, flags: [], unknowns: ['revenue'], created_at: days(-1, 7), ...extra,
  };
}

export function scenario(): Seed {
  return {
    me: SHIR.id,
    now: NOW,
    tables: {
      profiles: [{ ...SHIR, created_at: days(-60) }, { ...DANA, created_at: days(-60) }, { ...YOSSI, created_at: days(-10) }],
      settings: [
        { key: 'company_name', value: 'YMT Group' }, { key: 'stale_days', value: '30' }, { key: 'max_followups', value: '2' },
        { key: 'followup_after_days', value: '5' }, { key: 'outreach_cleared_countries', value: '["Israel","India"]' },
        { key: 'outreach_optout_en', value: OPT_OUT_EN }, { key: 'outreach_optout_he', value: OPT_OUT_HE },
      ],
      offerings: [
        { code: 'IL-1', line: 'IL', name_en: 'Market entry', name_he: 'כניסה לשוק', status: 'ready', sort: 1, updated_at: days(-60) },
        { code: 'IL-2', line: 'IL', name_en: 'Distributor search', name_he: 'איתור מפיץ', status: 'ready', sort: 2, updated_at: days(-60) },
      ],
      evidence_sources: [
        { id: 1, url: 'https://aquapure.example/news/mumbai', title: 'AquaPure opens in Mumbai', published_on: day(-40), kind: 'web', retrieved_at: days(-2) },
        { id: 2, url: 'https://negev.example/about', title: null, published_on: null, kind: 'web', retrieved_at: days(-2) },
      ],
      search_templates: [
        { id: 2, code: 'INWATER', name: 'Water technology for India', status: 'active', owner_id: SHIR.id, current_version_id: 4, default_batch: 10,
          freshness_days: 180, default_deal_model: 'retainer', created_at: days(-50) },
        { id: 3, code: 'JPAGRI', name: 'Agritech for Japan', status: 'paused', owner_id: DANA.id, current_version_id: 5, default_batch: 10, freshness_days: 365,
          default_deal_model: null, created_at: days(-20) },
      ],
      search_template_versions: [
        { id: 3, search_template_id: 2, version: 1, change_note: 'Initial version', created_by: SHIR.id, created_at: days(-50), target_countries: ['India'],
          need_types: ['market_entry_distribution'], accept_rule: 'A named plan for India.', sectors: ['water'], search_terms: ['India distributor'],
          proposed_service: 'Market entry', service_codes: ['IL-1'], instructions: 'Look for Israeli water companies.' },
        { id: 4, search_template_id: 2, version: 2, change_note: 'Added the revenue floor', created_by: SHIR.id, created_at: days(-20), target_countries: ['India'],
          need_types: ['market_entry_distribution'], accept_rule: 'A named plan for India.', sectors: ['water'], search_terms: ['India distributor'],
          revenue_floor_usd: 5_000_000, proposed_service: 'Market entry', service_codes: ['IL-1'], instructions: 'Look for Israeli water companies.' },
        { id: 5, search_template_id: 3, version: 1, change_note: 'Initial version', created_by: DANA.id, created_at: days(-20), target_countries: ['Japan'],
          need_types: ['implementation_partner'], accept_rule: 'A pilot in Japan.', sectors: ['agritech'], search_terms: ['Japan pilot'],
          proposed_service: 'Partner search', service_codes: ['IL-2'], instructions: 'Agritech with a Japan angle.' },
      ],
      search_sessions: [
        { id: 1, search_template_id: 2, search_template_version_id: 4, status: 'finished', requested_by: SHIR.id, via_agent: true, batch_size: 10,
          companies_checked: 14, candidates_found: 5, cards_created: 3, duplicates: 1, filtered: 2, summary: 'Three leads from the water list.',
          skipped: [{ company_name: 'Hula Pumps', website: 'hula.example', reason: 'no_israeli_connection', detail: null, source_url: null, at: days(-1), via_agent: true }],
          created_at: days(-1, 6), started_at: days(-1, 6), finished_at: days(-1, 7) },
      ],
      companies: [
        company(7, 'AquaPure Systems'), company(8, 'Negev Solar', { industry: 'Energy' }), company(9, 'Tavor Dairy Tech', { industry: 'Food' }),
        company(101, 'Arava Agritech', { industry: 'Agriculture', search_template_codes: ['INWATER'] }),
        company(102, 'Galil Foods', { industry: 'Food', search_template_codes: ['INWATER'] }),
        company(103, 'Carmel Robotics', { industry: 'Robotics', is_client: true }),
        company(104, 'Sharon Medical', { industry: 'Health', search_template_codes: ['JPAGRI'], outreach_owner_id: DANA.id }),
        company(105, 'Hermon Analytics', { industry: 'Software', origin: 'manual', is_client: true }),
        company(106, 'Golan Water', { industry: 'Water', search_template_codes: ['INWATER', 'JPAGRI'] }),
        // The companies board: two closed approaches and two companies not approached yet.
        company(107, 'Yarden Irrigation', { industry: 'Agriculture', origin: 'manual', reapproach: 'check_first', search_template_codes: ['INWATER'],
          original_disqualification: 'Too small for a distributor in 2025' }),
        company(108, 'Kinneret Pumps', { industry: 'Water', origin: 'manual', reapproach: 'approach' }),
        company(109, 'Ayalon Sensors', { industry: 'Water', origin: 'manual', outreach_owner_id: YOSSI.id, search_template_codes: ['INWATER', 'JPAGRI'],
          description: 'Soil and water sensors for farms.' }),
        company(110, 'Tabor Labs', { industry: 'Food', origin: 'manual' }),
      ],
      evidence_facts: [
        { id: 1, company_id: 7, field: 'employees', value: '120', quote: 'A team of 120', source_id: 1, checked_at: days(-2) },
      ],
      contacts: [
        person(1, 7, 'Noa Levi', { status: 'suggested', verified: false, verified_at: null, verified_source: null, department: null, lead_id: 12, via_agent: true,
          source_id: 1, source_quote: 'Noa Levi, VP Sales' }),
        person(5, 101, 'Dana Levi', { country: 'India' }),
        person(10, 101, 'Omer Shani', { job_title: 'CEO', verified: false, verified_at: null, verified_source: null, email: null }),
        person(11, 101, 'Lior Ben-David', { status: 'suggested', verified: false, verified_at: null, verified_source: null, department: null, via_agent: true }),
        person(6, 102, 'Itai Golan', { country: 'India' }),
        person(7, 104, 'Noa Bar', { email: 'noa.bar@sharon.example', country: 'India' }),
        person(8, 105, 'Maya Katz', { email: 'maya@hermon.example', country: 'India' }),
        person(9, 106, 'Ron Avraham', { job_title: 'Export manager' }),
      ],
      leads: [
        reviewLead(12, 7, 'A distributor for drip systems in western India'),
        reviewLead(13, 8, 'A solar EPC partner in Gujarat', { evidence_source_id: 2, verdict: 'weak', subsector_fit: 'unknown', created_at: days(-1, 8) }),
        reviewLead(14, 9, 'A dairy technology pilot in Punjab', { owner_id: DANA.id, created_at: days(-2) }),
        openLead(1, 101, 'A distributor for greenhouse controllers in India', { approach_step: 'email_sent' }),
        openLead(3, 102, 'A food-tech distributor in Bangalore', { approach_step: 'linkedin_sent', expected_value_usd: 18000 }),
        openLead(4, 103, 'Robotics integrator in Pune', { status: 'won', stage: 'quote', closed_at: days(-10), actual_revenue_usd: 30000 }),
        openLead(5, 104, 'A hospital supplier in Japan', { owner_id: DANA.id, target_country: 'Japan', approach_step: 'reminder_sent', expected_value_usd: 45000,
          created_at: days(-60), decided_at: days(-55), stage_changed_at: days(-55), last_activity_at: days(-35) }),
        openLead(6, 105, 'Analytics reseller in Delhi', { origin: 'manual', search_template_id: null, search_template_version_id: null }),
        openLead(7, 106, 'Desalination partner in Chennai', { stage: 'meeting', stage_changed_at: days(-6), expected_value_usd: 60000 }),
        openLead(8, 107, 'A drip-irrigation distributor in Rajasthan', { origin: 'manual', status: 'lost', close_reason: 'not_interested',
          close_note: 'They chose to wait a year.', closed_at: days(-140), created_at: days(-220), decided_at: days(-215), stage_changed_at: days(-215),
          last_activity_at: days(-140), search_template_id: null, search_template_version_id: null }),
        openLead(9, 108, 'A pump distributor in Kerala', { origin: 'manual', status: 'lost', close_reason: 'no_answer', owner_id: DANA.id, closed_at: days(-150),
          created_at: days(-230), decided_at: days(-225), stage_changed_at: days(-225), last_activity_at: days(-150), search_template_id: null,
          search_template_version_id: null }),
      ],
      drafts: [
        { id: 31, kind: 'first_approach', channel: 'email', status: 'sent', language: 'en', subject: 'Food-tech in Bangalore',
          content: `Dear Itai,\nWe help Israeli food companies reach India.\n\n${OPT_OUT_EN}`, lead_id: 3, company_id: 102, contact_id: 6, created_by: SHIR.id,
          created_at: days(-8), reviewed_by: SHIR.id, reviewed_at: days(-8), sent_by: SHIR.id, sent_at: days(-8, 10), recipient_email: 'itai@102.example' },
        { id: 32, kind: 'first_approach', channel: 'email', status: 'pending', language: 'en', subject: 'Hospital supply in Japan',
          content: `Dear Noa,\nWe help Israeli medical companies reach Japan.\n\n${OPT_OUT_EN}`, lead_id: 5, company_id: 104, contact_id: 7, created_by: DANA.id,
          created_at: days(-1, 8), recipient_email: 'noa.bar@sharon.example' },
        { id: 33, kind: 'first_approach', channel: 'email', status: 'pending', language: 'en', subject: 'Analytics resellers in Delhi',
          content: `Dear Maya,\nWe help Israeli software companies find resellers in India.\n\n${OPT_OUT_EN}`, lead_id: 6, company_id: 105, contact_id: 8,
          created_by: SHIR.id, created_at: days(-1, 10), recipient_email: 'maya@hermon.example' },
      ],
      meetings: [
        { id: 40, title: 'First call about desalination', scheduled_at: days(-2, 8), duration_minutes: 60, location: 'https://meet.example.com/golan',
          lead_id: 7, company_id: 106, contact_id: 9, attendee_contact_ids: [9], attendee_person_ids: [SHIR.id], organizer_id: SHIR.id, status: 'scheduled',
          kind: 'video', created_at: days(-9) },
        { id: 41, title: 'Reseller terms', scheduled_at: days(2, 11), duration_minutes: 45, location: 'Hermon office', lead_id: 6, company_id: 105, contact_id: 8,
          attendee_contact_ids: [8], attendee_person_ids: [SHIR.id], organizer_id: SHIR.id, status: 'scheduled', kind: 'phone', created_at: days(-3) },
      ],
      tasks: [
        { id: 71, description: 'Call Dana about the controller price list', company_id: 101, lead_id: 1, assignee_id: SHIR.id, due_date: day(-2), created_at: days(-9) },
        { id: 72, description: 'Send Hermon the reseller deck', company_id: 105, lead_id: 6, assignee_id: SHIR.id, due_date: day(1), created_at: days(-3) },
        { id: 73, description: 'Ask Noa Bar who runs procurement', company_id: 104, lead_id: 5, assignee_id: DANA.id, due_date: day(4), created_at: days(-2) },
        { id: 74, description: 'Check the new sensor line', company_id: 109, assignee_id: YOSSI.id, due_date: null, created_at: days(-1) },
      ],
      activities: [
        { id: 1, company_id: 102, lead_id: 3, contact_id: 6, channel: 'email', direction: 'outbound', summary: 'First approach sent: Food-tech in Bangalore',
          occurred_at: days(-8, 10), user_id: SHIR.id },
        { id: 2, company_id: 101, lead_id: 1, contact_id: 5, channel: 'call', direction: 'outbound', summary: 'Short intro call with Dana Levi', occurred_at: days(-2),
          user_id: SHIR.id },
        { id: 3, company_id: 104, lead_id: 5, contact_id: 7, channel: 'linkedin', direction: 'outbound', summary: 'Connection request to Noa Bar',
          occurred_at: days(-12), user_id: DANA.id },
        { id: 4, company_id: 104, lead_id: 5, contact_id: 7, channel: 'email', direction: 'outbound', summary: 'Reminder to Noa Bar', occurred_at: days(-5),
          user_id: DANA.id },
      ],
      call_tools: [{ id: 1, file_name: 'YMT-call-tool.html', html: CALL_TOOL, uploaded_by: SHIR.id, created_at: days(-3) }],
      call_preps: [],
      exclusions: [
        { id: 1, kind: 'company', name: 'Dead Sea Minerals', name_key: 'dead sea minerals', domain: 'deadsea.example', category: 'competitor',
          reason: 'Works with a competitor', created_by: DANA.id, created_at: days(-30) },
        { id: 2, kind: 'email', value: 'noa.bar@sharon.example', reason: 'Asked by phone not to be contacted', created_by: DANA.id, created_at: days(-4) },
        { id: 3, kind: 'shepha', name: 'Kinneret Defence', name_key: 'kinneret defence', registry_number: '510000001', created_by: SHIR.id, created_at: days(-40) },
      ],
      watch_lists: [{ id: 1, name: 'Israeli water exporters', source_url: 'https://export.example/water', source_note: 'Export institute list', created_by: SHIR.id,
        created_at: days(-15) }],
      watch_list_entries: [
        { id: 1, watch_list_id: 1, name: 'AquaPure Systems', name_key: 'aquapure systems', website: 'aquapure.example', domain: 'aquapure.example',
          country: 'Israel', checks: { 2: { at: days(-1), session_id: 1 } }, lead_id: 12, created_at: days(-15) },
        { id: 2, watch_list_id: 1, name: 'Yarden Filters', name_key: 'yarden filters', website: 'yarden.example', domain: 'yarden.example', country: 'Israel',
          checks: {}, created_at: days(-15) },
        { id: 3, watch_list_id: 1, name: 'Ayalon Pipes', name_key: 'ayalon pipes', website: 'ayalon.example', domain: 'ayalon.example', country: 'Israel',
          checks: {}, created_at: days(-15) },
      ],
      message_templates: [
        { id: 1, kind: 'approach_followup', language: 'en', name: 'Follow-up (English)', subject: 'Following up',
          body: 'Dear {name},\nI wanted to follow up on my note about {need}.', updated_at: days(-30) },
        { id: 2, kind: 'approach_followup', language: 'he', name: 'מעקב (עברית)', subject: 'בהמשך לפנייתי',
          body: 'שלום {name},\nרציתי לחזור לפנייה שלי בנושא {need}.', updated_at: days(-30) },
      ],
      audit_log: [
        { id: 1, actor_id: SHIR.id, via_agent: false, action: 'update', entity: 'leads', entity_id: '4', detail: 'status | status: open -> won', created_at: days(-10) },
        { id: 2, actor_id: SHIR.id, via_agent: true, action: 'insert', entity: 'leads', entity_id: '12', detail: null, created_at: days(-1, 7) },
        { id: 3, actor_id: DANA.id, via_agent: false, action: 'insert', entity: 'exclusions', entity_id: '2', detail: null, created_at: days(-4) },
      ],
    },
  };
}

// Turns the tracker sheet into one SQL transaction that brings the CRM in line with it (the sheet wins), plus a report.
// Pure: reads the sheet rows and a snapshot of the live tables, writes text. Nothing is sent anywhere.
//
// The SQL is safe to run twice: every insert is guarded by its natural key (the company's name key, the lead of the
// company, the contact's name, the outbound activity of that day, the open task with that text) and every update only
// touches a row when a value differs. Rows that exist are found by their snapshot id, rows it creates by those keys.
// It runs as the database owner: row-level policies are bypassed, the triggers run (audit log, name keys, the lead
// rules); see the notes at each step for how the SQL works with them.
import {
  boardStatus, currentLead, normalizeDomain, normalizeName, trackerFields,
  type BoardStatus, type TrackerStatus,
} from '@ymt/domain';
import { BLOCK_TAG, dateLiteral, literal, timeLiteral } from './sql.ts';
import type { TrackerRow } from './sheet.ts';

type Row = Record<string, unknown>;

/** The read-only dump of the live tables the import is matched against. */
export interface Snapshot {
  taken_at?: string;
  profiles: Row[];
  search_templates: Row[];
  companies: Row[];
  contacts: Row[];
  leads: Row[];
  activities: Row[];
  tasks: Row[];
  exclusions: Row[];
}

export interface ImportOptions {
  rows: TrackerRow[];
  snapshot: Snapshot;
  /** The sheet's owner name -> a profile's display name. Defaults: שיר -> Shir, עומר -> Omer. */
  owners?: Record<string, string>;
  /** The one moment used where the sheet has no date (ISO). Defaults to the snapshot's taken_at. */
  importedAt?: string;
  /** File names for the SQL header and the report (names only, no paths needed). */
  sourceName?: string;
  snapshotName?: string;
}

export type LeadAction =
  | { kind: 'insert'; to: BoardStatus }
  | { kind: 'update'; id: number; from: BoardStatus; to: BoardStatus; fromFields: string; toFields: string; changes: string[] }
  | { kind: 'none' };

export interface CompanyPlan {
  row: TrackerRow;
  status: TrackerStatus;
  /** Snapshot id of the matched company; null for a new one. */
  companyId: number | null;
  leftOut: string | null;
  ownerName: string | null;
  reapproach: string | null;
  templateCodes: string[];
  companyChanges: string[];
  lead: LeadAction;
  contact: 'insert' | 'fill' | 'unchanged' | 'none';
  activity: { kind: 'insert'; channel: string } | { kind: 'exists' } | { kind: 'none' };
  task: 'insert' | 'exists' | 'none';
}

export interface Totals {
  rows: number;
  newCompanies: number;
  matchedCompanies: number;
  leftOut: number;
  leadsCreated: number;
  leadsUpdated: number;
  leadsUnchanged: number;
  /** "open/approach → lost/not_relevant": number of leads. */
  transitions: Record<string, number>;
  contactsCreated: number;
  contactsFilled: number;
  activitiesCreated: number;
  tasksCreated: number;
}

export interface ImportResult {
  sql: string;
  report: string;
  plans: CompanyPlan[];
  totals: Totals;
  warnings: string[];
  importedAt: string;
}

// ---------------------------------------------------------------- sheet values

const STATUSES: Record<string, TrackerStatus> = {
  'not started': 'not_started', 'linkedin sent': 'linkedin_sent', 'email sent': 'email_sent', 'reminder sent': 'reminder_sent',
  'call / meeting': 'meeting', 'proposal': 'proposal', 'not interested': 'not_interested',
  'closed - no response': 'no_answer', 'not relevant': 'not_relevant',
};

/** The sheet's status text -> a tracker status (case, spacing and the kind of dash do not matter). Throws when unknown. */
export function sheetStatus(text: string): TrackerStatus {
  const key = text.toLowerCase().replace(/[\u2013\u2014\u2212]/g, '-').replace(/\s+/g, ' ').trim();
  const status = STATUSES[key];
  if (!status) throw new Error(`Unknown status "${text}". Known: ${Object.keys(STATUSES).join(', ')}.`);
  return status;
}

const REAPPROACH: Record<string, string> = { 'לפנות': 'approach', 'לבדוק': 'check_first', 'לא לפנות': 'do_not_approach' };

export function sheetReapproach(text: string | null): string | null {
  if (text === null) return null;
  const value = REAPPROACH[text.replace(/\s+/g, ' ').trim()];
  if (!value) throw new Error(`Unknown "פנייה מחדש" value "${text}". Known: ${Object.keys(REAPPROACH).join(', ')}.`);
  return value;
}

/** "SH1 + SH3" -> ["SH1", "SH3"]. Throws on a code that is not a template code. */
export function mandateCodes(text: string | null): string[] {
  if (text === null) return [];
  const codes = text.split(/[+,;/&]/).map((part) => part.trim().toUpperCase()).filter((part) => part !== '');
  for (const code of codes) {
    if (!/^[A-Z0-9]{2,12}$/.test(code)) throw new Error(`"${code}" in the mandate "${text}" is not a template code.`);
  }
  return [...new Set(codes)];
}

export const DEFAULT_OWNERS: Record<string, string> = { 'שיר': 'Shir', 'עומר': 'Omer' };
const NO_OWNER = /^[\s\-\u2013\u2014]*$/;

const SEGMENT_PLACEHOLDER = 'לסיווג — to classify';
const realSegment = (segment: string | null): string | null =>
  segment === null || segment.replace(/[\u2013\u2014]/g, '—').replace(/\s+/g, ' ').trim() === SEGMENT_PLACEHOLDER ? null : segment;

/** A website as stored: with https:// when it has no scheme; null when it is not a web address. */
export function cleanWebsite(text: string | null): string | null {
  if (text === null) return null;
  const trimmed = text.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (/\s/.test(withScheme) || !URL.canParse(withScheme)) return null;
  const url = new URL(withScheme);
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username !== '' || url.password !== '') return null;
  if (!/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(url.hostname)) return null;
  return withScheme;
}

export function cleanEmail(text: string | null): string | null {
  if (text === null) return null;
  const email = text.trim().replace(/^mailto:/i, '').toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) && email.length <= 254 ? email : null;
}

/** A personal or company LinkedIn address, with https://; null when it is not one. */
export function cleanLinkedin(text: string | null): string | null {
  if (text === null) return null;
  const trimmed = text.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (/\s/.test(withScheme) || !URL.canParse(withScheme)) return null;
  const url = new URL(withScheme);
  const host = url.hostname.toLowerCase();
  if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null;
  if (!/^\/(in|company|pub|profile)\/[^/]+/i.test(url.pathname)) return null;
  return withScheme.length <= 300 ? withScheme : null;
}

export function cleanPhone(text: string | null): string | null {
  if (text === null) return null;
  const phone = text.trim();
  const digits = phone.replace(/\D/g, '');
  // Free text up to 40 characters (an extension or a name next to the number is kept) with at least 7 digits.
  return digits.length >= 7 && phone.length <= 40 ? phone : null;
}

const NOTES_SEPARATOR = '\n\n— לפני הייבוא מהגיליון —\n';
export const NOTES_LIMIT = 5000;

/** The notes the sheet gives a company: הערות, then the other contacts as a last paragraph. */
export function sheetNotes(row: Pick<TrackerRow, 'notes' | 'otherContacts'>): string | null {
  const parts = [row.notes, row.otherContacts === null ? null : `אנשי קשר נוספים: ${row.otherContacts}`].filter((p) => p !== null);
  return parts.length === 0 ? null : parts.join('\n\n');
}

/** The notes after the import: the sheet's text first, then the CRM's old text under a separator. Nothing is lost. */
export function mergedNotes(sheet: string | null, crm: string | null): string | null {
  if (sheet === null) return crm;
  if (crm === null || crm.trim() === '') return sheet;
  if (crm === sheet || crm.startsWith(sheet + NOTES_SEPARATOR)) return crm;
  const merged = sheet + NOTES_SEPARATOR + crm;
  return merged.length > NOTES_LIMIT ? crm : merged;
}

/** 12:00 UTC of a calendar date: the same day in Israel and in UTC. */
export const noonUtc = (day: string | null): string | null => (day === null ? null : `${day}T12:00:00Z`);

const israelDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayInIsrael = (moment: unknown): string | null => (moment ? israelDay.format(new Date(String(moment))) : null);
const sameMoment = (a: unknown, b: unknown) =>
  (a === null || a === undefined) ? (b === null || b === undefined) : (b !== null && b !== undefined && new Date(String(a)).getTime() === new Date(String(b)).getTime());

export const GENERIC_DOMAINS = new Set(['linkedin.com', 'facebook.com', 'google.com', 'wix.com', 'wixsite.com', 'instagram.com', 'youtube.com', 'x.com', 'twitter.com']);
export const lower = (text: unknown) => String(text ?? '').trim().toLowerCase();
export const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
export const num = (value: unknown): number => Number(value);

// ---------------------------------------------------------------- the import

export function buildImport(options: ImportOptions): ImportResult {
  const { rows, snapshot } = options;
  const importedAt = new Date(options.importedAt ?? snapshot.taken_at ?? '').toISOString();
  if (Number.isNaN(new Date(importedAt).getTime())) throw new Error('No import time: pass importedAt or a snapshot with taken_at.');
  const owners = { ...DEFAULT_OWNERS, ...(options.owners ?? {}) };
  const warnings: string[] = [];
  const warn = (row: TrackerRow | null, text: string) => warnings.push(row ? `Row ${row.row} (${row.name}): ${text}` : text);

  // People: the sheet's owner names must each be exactly one profile.
  const profileByName = new Map<string, Row[]>();
  for (const profile of snapshot.profiles) {
    const key = String(profile.display_name);
    profileByName.set(key, [...(profileByName.get(key) ?? []), profile]);
  }
  const requireProfile = (displayName: string, why: string) => {
    const found = profileByName.get(displayName) ?? [];
    const [profile] = found;
    if (profile === undefined || found.length !== 1) throw new Error(`${why}: expected exactly one profile whose display name is "${displayName}", found ${found.length}.`);
    return profile;
  };
  const fallbackAssignee = 'Shir';
  requireProfile(fallbackAssignee, 'Tasks without an owner go to Shir');
  const ownerOf = (row: TrackerRow): string | null => {
    if (row.owner === null || NO_OWNER.test(row.owner)) return null;
    const displayName = owners[row.owner.trim()];
    if (!displayName) {
      throw new Error(`Row ${row.row} (${row.name}): unknown owner "${row.owner}". Map it with --owner "${row.owner.trim()}=<display name>".`);
    }
    requireProfile(displayName, `Row ${row.row} (${row.name}), owner "${row.owner}"`);
    return displayName;
  };
  const profileId = (displayName: string | null) => (displayName === null ? null : String(requireProfile(displayName, displayName).id));

  const templateByCode = new Map(snapshot.search_templates.map((t) => [String(t.code), t]));
  const templateById = new Map(snapshot.search_templates.map((t) => [num(t.id), t]));

  // Matching: by name key and by website domain.
  const byKey = new Map<string, Set<number>>();
  const byDomain = new Map<string, Set<number>>();
  const add = (map: Map<string, Set<number>>, key: string | null, id: number) => {
    if (!key) return;
    map.set(key, (map.get(key) ?? new Set()).add(id));
  };
  const companyById = new Map<number, Row>();
  for (const company of snapshot.companies) {
    const id = num(company.id);
    companyById.set(id, company);
    const keys = Array.isArray(company.name_keys) && company.name_keys.length > 0 ? (company.name_keys as string[]) : [normalizeName(String(company.name))];
    for (const key of keys) add(byKey, key, id);
    const domain = normalizeDomain(str(company.website));
    if (domain && !GENERIC_DOMAINS.has(domain)) add(byDomain, domain, id);
  }
  const leadsOf = (companyId: number) => snapshot.leads.filter((lead) => num(lead.company_id) === companyId)
    .map((lead) => ({ ...lead, status: String(lead.status), created_at: String(lead.created_at) }));
  const companyExclusion = (companyId: number | null, key: string) => snapshot.exclusions.find((e) =>
    (e.kind === 'company' && companyId !== null && num(e.company_id) === companyId)
    || (e.kind === 'company' && e.company_id === null && companyId === null && e.name_key === key));
  const shephaEntry = (key: string) => snapshot.exclusions.find((e) => e.kind === 'shepha' && e.name_key === key);

  const plans: CompanyPlan[] = [];
  const blocks: string[] = [];
  const usedCompanies = new Map<number, number>();
  const newKeys = new Map<string, number>();

  for (const row of rows) {
    const status = sheetStatus(row.status);
    const fields = trackerFields(status);
    const ownerName = ownerOf(row);
    const reapproach = sheetReapproach(row.reapproach);
    const codes = mandateCodes(row.mandate);
    const key = normalizeName(row.name);
    const plan: CompanyPlan = {
      row, status, companyId: null, leftOut: null, ownerName, reapproach, templateCodes: codes, companyChanges: [],
      lead: { kind: 'none' }, contact: 'none', activity: { kind: 'none' }, task: 'none',
    };
    plans.push(plan);

    // ---- which company
    const website = cleanWebsite(row.website);
    if (row.website !== null && website === null) warn(row, `the website "${row.website}" is not a web address; left out.`);
    if (key === '') { plan.leftOut = 'the name has no letters or digits'; warn(row, `left out: ${plan.leftOut}.`); continue; }
    const domain = normalizeDomain(website);
    const candidates = new Set([...(byKey.get(key) ?? []), ...(domain && !GENERIC_DOMAINS.has(domain) ? byDomain.get(domain) ?? [] : [])]);
    if (candidates.size > 1) {
      const names = [...candidates].map((id) => `#${id} ${companyById.get(id)?.name}`).join(', ');
      plan.leftOut = `matches more than one CRM company (${names})`;
      warn(row, `left out: ${plan.leftOut}.`);
      continue;
    }
    const companyId = [...candidates][0] ?? null;
    if (companyId !== null) {
      if (usedCompanies.has(companyId)) {
        plan.leftOut = `matches the same CRM company (#${companyId}) as row ${usedCompanies.get(companyId)}`;
        warn(row, `left out: ${plan.leftOut}.`);
        continue;
      }
      usedCompanies.set(companyId, row.row);
    } else {
      if (newKeys.has(key)) {
        plan.leftOut = `has the same name key as row ${newKeys.get(key)}`;
        warn(row, `left out: ${plan.leftOut}.`);
        continue;
      }
      newKeys.set(key, row.row);
    }
    plan.companyId = companyId;
    const company = companyId === null ? null : companyById.get(companyId)!;
    if (companyId !== null && candidates.size === 1 && !(byKey.get(key)?.has(companyId))) {
      warn(row, `matched to CRM company #${companyId} "${company!.name}" by its website only (the names differ).`);
    }

    // ---- company values
    const segment = realSegment(row.segment);
    if (segment !== null && segment.length > 120) warn(row, 'the segment is longer than 120 characters; cut.');
    const industry = segment === null ? null : segment.slice(0, 120);
    const notes = sheetNotes(row);
    let disqualification = row.originalDisqualification;
    if (disqualification !== null && disqualification.length > 500) {
      warn(row, 'the original disqualification is longer than 500 characters; cut.');
      disqualification = disqualification.slice(0, 500);
    }
    const ownerId = profileId(ownerName);
    const added = noonUtc(row.addedOn);
    if (row.name.length > 200) throw new Error(`Row ${row.row}: the company name is longer than 200 characters.`);
    if (notes !== null && notes.length > NOTES_LIMIT) throw new Error(`Row ${row.row} (${row.name}): the notes are longer than ${NOTES_LIMIT} characters.`);

    if (company) {
      const crmNotes = str(company.notes);
      const merged = mergedNotes(notes, crmNotes);
      if (notes !== null && crmNotes !== null && crmNotes.trim() !== '' && merged === crmNotes && crmNotes !== notes
          && !crmNotes.startsWith(notes + NOTES_SEPARATOR)) {
        warn(row, `the sheet's notes and the CRM's together are longer than ${NOTES_LIMIT} characters; the CRM's notes are kept as they are.`);
      }
      const changes = plan.companyChanges;
      if (industry !== null && industry !== company.industry) changes.push(`industry "${company.industry}" → "${industry}"`);
      if (website !== null && !company.website) changes.push('website added');
      if (row.description !== null && row.description !== company.description) changes.push('description');
      if (merged !== crmNotes) changes.push(crmNotes === null || crmNotes.trim() === '' ? 'notes added' : 'notes merged (sheet first, old text kept)');
      if (reapproach !== (company.reapproach ?? null)) changes.push(`reapproach ${reapproach ?? 'empty'}`);
      if (disqualification !== (company.original_disqualification ?? null)) changes.push('original disqualification');
      if (JSON.stringify(codes) !== JSON.stringify(company.search_template_codes ?? [])) changes.push(`mandate {${codes.join(',')}}`);
      if (ownerId !== null && ownerId !== company.outreach_owner_id) changes.push(`owner ${ownerName}`);
    }
    const exclusion = companyExclusion(companyId, key);
    if (exclusion && fields.status === 'open') {
      warn(row, `the company is on the exclusion list ("${exclusion.name}"${exclusion.reason ? `: ${exclusion.reason}` : ''}) and the sheet has it open (${status}); the exclusion stays, so searches keep skipping it.`);
    } else if (exclusion && companyId === null) {
      warn(row, `a new company with the name of an exclusion entry ("${exclusion.name}"); the database links the entry to it.`);
    }
    const shepha = shephaEntry(key);
    if (shepha) warn(row, `the name is on SHEPHA's list ("${shepha.name}").`);

    // ---- lead
    const firstCode = codes[0] ?? null;
    const sheetTemplate = firstCode === null ? null : templateByCode.get(firstCode) ?? null;
    if (firstCode !== null && sheetTemplate === null) warn(row, `no search template has the code ${firstCode}; the lead gets none.`);
    const lastTouch = noonUtc(row.lastTouch);
    const closedFallback = lastTouch ?? added ?? importedAt;
    let closeNote = row.closeReason;
    if (closeNote !== null && closeNote.length > 1000) { warn(row, 'the close reason is longer than 1,000 characters; cut.'); closeNote = closeNote.slice(0, 1000); }
    const positive = row.response?.trim() === 'חיובי';
    const leads = companyId === null ? [] : leadsOf(companyId);
    const current = currentLead(leads);
    const to = boardStatus({ status: fields.status, stage: fields.stage ?? 'approach', close_reason: fields.close_reason, approach_step: fields.approach_step });
    if (current === null) {
      plan.lead = { kind: 'insert', to };
    } else {
      const lead = current as Row;
      const accepted = ['open', 'won', 'lost'].includes(String(lead.status));
      const leadTemplate = lead.search_template_id === null ? sheetTemplate : templateById.get(num(lead.search_template_id)) ?? null;
      const target: Row = {
        status: fields.status,
        stage: fields.stage ?? lead.stage ?? 'approach',
        approach_step: fields.approach_step ?? lead.approach_step ?? null,
        close_reason: fields.close_reason,
        close_note: fields.status === 'lost' ? closeNote ?? lead.close_note ?? null : null,
        closed_at: fields.status === 'lost' ? lead.closed_at ?? closedFallback : null,
        owner_id: ownerId ?? lead.owner_id ?? null,
        deal_model: lead.deal_model ?? leadTemplate?.default_deal_model ?? 'retainer',
        search_template_id: lead.search_template_id ?? (sheetTemplate === null ? null : num(sheetTemplate.id)),
        replied_at: positive ? lead.replied_at ?? lastTouch ?? added ?? importedAt : lead.replied_at ?? null,
        decided_at: accepted ? lead.decided_at ?? null : importedAt,
        decided_by: accepted ? lead.decided_by ?? null : ownerId ?? profileId(fallbackAssignee),
        decision_reason: accepted ? lead.decision_reason ?? null : null,
        defer_until: accepted ? lead.defer_until ?? null : null,
      };
      const changes = Object.keys(target).filter((field) => (field.endsWith('_at')
        ? !sameMoment(target[field], lead[field]) : (target[field] ?? null) !== (lead[field] ?? null)));
      const shape = (l: Row) => `${l.status}/${l.stage ?? 'none'}${l.close_reason ? `/${l.close_reason}` : ''}${l.approach_step ? `/${l.approach_step}` : ''}`;
      plan.lead = {
        kind: 'update', id: num(lead.id), changes,
        from: boardStatus({ status: String(lead.status), stage: str(lead.stage), close_reason: str(lead.close_reason), approach_step: str(lead.approach_step) }),
        to, fromFields: shape(lead), toFields: shape(target),
      };
    }

    // ---- contact
    let contactEmail: string | null = null;
    let contactLinkedin: string | null = null;
    let contactSql = '';
    const contactName = row.contactName;
    if (contactName === null && (row.email !== null || row.phone !== null || cleanLinkedin(row.linkedin) !== null)) {
      warn(row, 'contact details without a main contact name; no contact is added.');
    }
    if (contactName !== null) {
      const email = cleanEmail(row.email);
      if (row.email !== null && email === null) warn(row, `the e-mail "${row.email}" is not an address; left out.`);
      const linkedin = cleanLinkedin(row.linkedin);
      if (row.linkedin !== null && linkedin === null) warn(row, `the LinkedIn value "${row.linkedin}" is not a LinkedIn address; left out.`);
      const phone = cleanPhone(row.phone);
      if (row.phone !== null && phone === null) warn(row, `the phone "${row.phone}" is not a phone number; left out.`);
      let jobTitle = row.jobTitle;
      if (jobTitle !== null && jobTitle.length > 150) { warn(row, 'the job title is longer than 150 characters; cut.'); jobTitle = jobTitle.slice(0, 150); }
      for (const [kind, value] of [['email', email], ['linkedin', linkedin]] as const) {
        if (value !== null && snapshot.exclusions.some((e) => e.kind === kind && lower(e.value) === value.toLowerCase())) {
          warn(row, `the contact's ${kind} is on the do-not-contact list; the contact is added, the list still blocks outreach.`);
        }
      }
      if (contactName.length > 120) {
        warn(row, 'the main contact\'s name is longer than 120 characters; the contact is left out.');
      } else {
        const existing = companyId === null ? undefined : snapshot.contacts
          .filter((c) => num(c.company_id) === companyId && lower(c.full_name) === lower(contactName))
          .sort((a, b) => num(a.id) - num(b.id))[0];
        const empty = (value: unknown) => value === null || value === undefined || String(value).trim() === '';
        if (existing) {
          const fills = ([['job_title', jobTitle], ['email', email], ['phone', phone], ['linkedin_url', linkedin]] as const)
            .filter(([column, value]) => value !== null && empty(existing[column]));
          plan.contact = fills.length > 0 ? 'fill' : 'unchanged';
          contactEmail = empty(existing.email) ? email : String(existing.email);
          contactLinkedin = empty(existing.linkedin_url) ? linkedin : String(existing.linkedin_url);
        } else {
          plan.contact = 'insert';
          contactEmail = email;
          contactLinkedin = linkedin;
        }
        const fill = (column: string, value: string | null) => `${column} = coalesce(nullif(btrim(${column}), ''), ${literal(value)})`;
        const fillColumns = ([['job_title', jobTitle], ['email', email], ['phone', phone], ['linkedin_url', linkedin]] as const)
          .filter(([, value]) => value !== null);
        contactSql = `
  -- Main contact: found by name in the company (case and spaces ignored); added confirmed, or its empty fields filled.
  select c.id into v_contact from public.contacts c
  where c.company_id = v_company and lower(btrim(c.full_name)) = lower(btrim(${literal(contactName)})) order by c.id limit 1;
  if v_contact is null then
    insert into public.contacts (company_id, full_name, job_title, department, email, phone, linkedin_url, preferred_channel, status)
    values (v_company, ${literal(contactName.trim())}, ${literal(jobTitle)}, 'other', ${literal(email)}, ${literal(phone)}, ${literal(linkedin)},
            ${literal(email !== null ? 'email' : linkedin !== null ? 'linkedin' : null)}, 'confirmed')
    returning id into v_contact;
${fillColumns.length === 0 ? '' : `  else
    update public.contacts set ${fillColumns.map(([c, v]) => fill(c, v)).join(', ')}
    where id = v_contact and (${fillColumns.map(([c]) => `nullif(btrim(${c}), '') is null`).join(' or ')});
`}  end if;`;
      }
    }

    // ---- last touch
    let activitySql = '';
    if (row.lastTouch !== null) {
      const exists = companyId !== null && snapshot.activities.some((a) => num(a.company_id) === companyId
        && a.direction === 'outbound' && dayInIsrael(a.occurred_at) === row.lastTouch);
      const channel = status === 'linkedin_sent' ? 'linkedin' : contactEmail !== null ? 'email' : contactLinkedin !== null ? 'linkedin' : 'email';
      plan.activity = exists ? { kind: 'exists' } : { kind: 'insert', channel };
      const summary = `נגיעה אחרונה לפי הגיליון (${row.touches} נגיעות בסך הכול) · יובא מהגיליון`;
      activitySql = `
  -- Last touch: one outbound activity that day (Israel time), unless the company has one. Its insert trigger moves the
  -- lead's last activity forward to that day, never back, and touches nothing else on the lead.
  if not exists (select 1 from public.activities a where a.company_id = v_company and a.direction = 'outbound'
                 and (a.occurred_at at time zone 'Asia/Jerusalem')::date = ${dateLiteral(row.lastTouch)}) then
    insert into public.activities (company_id, lead_id, contact_id, channel, direction, summary, occurred_at, user_id)
    values (v_company, v_lead, v_contact, ${literal(channel)}, 'outbound', ${literal(summary)}, ${timeLiteral(lastTouch)}, v_owner);
  end if;`;
    }

    // ---- next step
    let taskSql = '';
    if (row.nextStep !== null) {
      let description = row.nextStep;
      if (description.length > 500) { warn(row, 'the next step is longer than 500 characters; cut.'); description = description.slice(0, 500); }
      const exists = companyId !== null && snapshot.tasks.some((t) => num(t.company_id) === companyId && !t.done
        && String(t.description).trim() === description.trim());
      plan.task = exists ? 'exists' : 'insert';
      taskSql = `
  -- Next step: an open task with this text, unless the company has one.
  if not exists (select 1 from public.tasks t where t.company_id = v_company and not t.done and btrim(t.description) = btrim(${literal(description)})) then
    insert into public.tasks (company_id, lead_id, description, due_date, assignee_id, is_client_commitment)
    values (v_company, v_lead, ${literal(description)}, ${dateLiteral(row.nextStepDate)}, coalesce(v_owner, v_fallback), false);
  end if;`;
    } else if (row.nextStepDate !== null) {
      warn(row, 'a next-step date without a next step; no task.');
    }

    // ---- the SQL of the row
    const ownerSql = ownerName === null ? 'null' : `(select p.id from public.profiles p where p.display_name = ${literal(ownerName)})`;
    const companyValues = {
      reapproach: literal(reapproach),
      original_disqualification: literal(disqualification),
      search_template_codes: `${literal(codes)}`,
    };
    const updates: [string, string][] = [
      ...(industry === null ? [] : [['industry', literal(industry)] as [string, string]]),
      ...(website === null ? [] : [['website', `coalesce(nullif(btrim(website), ''), ${literal(website)})`] as [string, string]]),
      ...(row.description === null ? [] : [['description', literal(row.description)] as [string, string]]),
      ...(notes === null ? [] : [['notes', `case
      when notes is null or btrim(notes) = '' then ${literal(notes)}
      when notes = ${literal(notes)} or starts_with(notes, ${literal(notes + NOTES_SEPARATOR)}) then notes
      when char_length(${literal(notes + NOTES_SEPARATOR)} || notes) > ${NOTES_LIMIT} then notes
      else ${literal(notes + NOTES_SEPARATOR)} || notes end`] as [string, string]]),
      ['reapproach', companyValues.reapproach],
      ['original_disqualification', companyValues.original_disqualification],
      ['search_template_codes', companyValues.search_template_codes],
      ...(ownerName === null ? [] : [['outreach_owner_id', 'v_owner'] as [string, string]]),
    ];
    const companySql = companyId !== null ? `
  v_company := ${companyId};
  if not exists (select 1 from public.companies c where c.id = v_company) then
    raise exception 'Company % of the snapshot is not in the database any more (sheet row ${row.row}).', v_company;
  end if;` : `
  -- A new company, found again by its name key when the import runs a second time.
  select c.id into v_company from public.companies c where private.name_key(${literal(row.name)}) = any(c.name_keys) order by c.id limit 1;
  if v_company is null then
    insert into public.companies (name, industry, country, website, description, notes, origin, reapproach, original_disqualification,
                                  search_template_codes, outreach_owner_id, created_at)
    values (${literal(row.name)}, ${literal(industry ?? 'unknown')}, 'Israel', ${literal(website)}, ${literal(row.description)}, ${literal(notes)}, 'manual',
            ${companyValues.reapproach}, ${companyValues.original_disqualification}, ${companyValues.search_template_codes}, v_owner,
            coalesce(${timeLiteral(added)}, v_imported_at))
    returning id into v_company;
  end if;`;
    const companyUpdateSql = `
  -- The sheet's values; the row is written only when one differs (the update trigger would move updated_at).
  update public.companies set
    ${updates.map(([column, value]) => `${column} = ${value}`).join(',\n    ')}
  where id = v_company and (
    ${updates.map(([column, value]) => `${column} is distinct from ${value}`).join('\n    or ')});`;

    const templateSql = sheetTemplate === null ? 'null' : `(select t.id from public.search_templates t where t.code = ${literal(firstCode)})`;
    const lost = fields.status === 'lost';
    const isSh3Only = codes.length === 1 && codes[0] === 'SH3';
    const leadInsertSql = `
    insert into public.leads (company_id, origin, status, stage, approach_step, owner_id, search_template_id, relationship_role,
                              target_country, need_type, business_need, deal_model, originator, created_at, decided_at, decided_by,
                              stage_changed_at, last_activity_at, closed_at, close_reason, close_note, replied_at)
    values (v_company, 'manual', ${literal(fields.status)}, ${literal(fields.stage ?? 'approach')}, ${literal(fields.approach_step)}, v_owner,
            ${templateSql}, ${literal(isSh3Only ? 'supplier' : 'client')}, 'India',
            ${literal(isSh3Only ? 'sourcing' : 'market_entry_distribution')},
            ${literal(isSh3Only ? 'חיבור חד-פעמי לספק או יצרן' : 'כניסה לשוק ההודי עם SHEPHA')},
            coalesce((select t.default_deal_model from public.search_templates t where t.id = ${templateSql}), 'retainer'),
            ${literal(row.source?.trim() === 'בנק מקורי' ? 'partner:SHEPHA' : 'staff:shir')},
            coalesce(${timeLiteral(added)}, v_imported_at), coalesce(${timeLiteral(added)}, v_imported_at), coalesce(v_owner, v_fallback),
            coalesce(${timeLiteral(added)}, v_imported_at), coalesce(${timeLiteral(added)}, v_imported_at),
            ${lost ? timeLiteral(closedFallback) : 'null'}, ${literal(fields.close_reason)}, ${lost ? literal(closeNote) : 'null'},
            ${positive ? timeLiteral(lastTouch ?? added ?? importedAt) : 'null'});`;
    const leadSet: [string, string][] = [
      ['status', literal(fields.status)],
      ['stage', fields.stage === null ? `coalesce(stage, 'approach')` : literal(fields.stage)],
      ['approach_step', fields.approach_step === null ? 'approach_step' : literal(fields.approach_step)],
      ['close_reason', literal(fields.close_reason)],
      ['close_note', lost ? (closeNote === null ? 'close_note' : literal(closeNote)) : 'null'],
      ['closed_at', lost ? `coalesce(closed_at, ${timeLiteral(closedFallback)})` : 'null'],
      ['owner_id', ownerName === null ? 'owner_id' : 'v_owner'],
      ['deal_model', `coalesce(deal_model, (select t.default_deal_model from public.search_templates t
                            where t.id = coalesce(leads.search_template_id, ${templateSql})), 'retainer')`],
      ['search_template_id', `coalesce(search_template_id, ${templateSql})`],
      ['replied_at', positive ? `coalesce(replied_at, ${timeLiteral(lastTouch ?? added ?? importedAt)})` : 'replied_at'],
      // A lead never accepted is accepted now, by its owner (as set_tracker_status does).
      ['decided_at', `case when status in ('open', 'won', 'lost') then decided_at else v_imported_at end`],
      ['decided_by', `case when status in ('open', 'won', 'lost') then decided_by else coalesce(v_owner, v_fallback) end`],
      ['decision_reason', `case when status in ('open', 'won', 'lost') then decision_reason end`],
      ['defer_until', `case when status in ('open', 'won', 'lost') then defer_until end`],
    ];
    const leadSql = plan.lead.kind === 'update' ? `
  -- The current lead (newest open, else newest) of the snapshot, set to the sheet's status (trackerFields).
  v_lead := ${plan.lead.id};
  select l.stage, l.last_activity_at into v_old_stage, v_old_last from public.leads l where l.id = v_lead and l.company_id = v_company;
  if not found then
    raise exception 'Lead % of the snapshot is not in the database any more (sheet row ${row.row}).', v_lead;
  end if;
  update public.leads set
    ${leadSet.map(([column, value]) => `${column} = ${value}`).join(',\n    ')}
  where id = v_lead and (
    ${leadSet.map(([column, value]) => `${column} is distinct from ${value}`).join('\n    or ')});${lost ? `
  -- A lead closed here that had no stage: the lead trigger stamped its stage time and last activity with now(); a closed
  -- lead keeps the dates of the sheet instead.
  if v_old_stage is null then
    update public.leads set stage_changed_at = closed_at, last_activity_at = coalesce(v_old_last, closed_at) where id = v_lead;
  end if;` : ''}` : `
  -- No lead: one made by hand, found again by its company when the import runs a second time.
  if not exists (select 1 from public.leads l where l.company_id = v_company) then${leadInsertSql}
  end if;
  select l.id into v_lead from public.leads l where l.company_id = v_company
  order by (l.status = 'open') desc, l.created_at desc, l.id desc limit 1;`;

    blocks.push(`-- Sheet row ${row.row}: ${companyId === null ? 'new company' : `company #${companyId}`}, ${plan.lead.kind === 'update' ? `lead #${plan.lead.id}` : 'new lead'}
do ${BLOCK_TAG}
declare
  v_imported_at constant timestamptz := ${timeLiteral(importedAt)};
  v_owner uuid := ${ownerSql};
  v_fallback uuid := (select p.id from public.profiles p where p.display_name = ${literal(fallbackAssignee)});
  v_company bigint;
  v_lead bigint;
  v_contact bigint;
  v_old_stage text;
  v_old_last timestamptz;
begin${companySql}${companyUpdateSql}${leadSql}${contactSql}${activitySql}${taskSql}
end ${BLOCK_TAG};`);
  }

  // ---------------------------------------------------------------- totals, SQL, report
  const kept = plans.filter((p) => p.leftOut === null);
  const transitions: Record<string, number> = {};
  for (const plan of kept) {
    if (plan.lead.kind === 'update' && plan.lead.changes.length > 0) {
      const name = `${plan.lead.fromFields} → ${plan.lead.toFields}`;
      transitions[name] = (transitions[name] ?? 0) + 1;
    }
  }
  const totals: Totals = {
    rows: rows.length,
    newCompanies: kept.filter((p) => p.companyId === null).length,
    matchedCompanies: kept.filter((p) => p.companyId !== null).length,
    leftOut: plans.length - kept.length,
    leadsCreated: kept.filter((p) => p.lead.kind === 'insert').length,
    leadsUpdated: kept.filter((p) => p.lead.kind === 'update' && p.lead.changes.length > 0).length,
    leadsUnchanged: kept.filter((p) => p.lead.kind === 'update' && p.lead.changes.length === 0).length,
    transitions,
    contactsCreated: kept.filter((p) => p.contact === 'insert').length,
    contactsFilled: kept.filter((p) => p.contact === 'fill').length,
    activitiesCreated: kept.filter((p) => p.activity.kind === 'insert').length,
    tasksCreated: kept.filter((p) => p.task === 'insert').length,
  };

  const neededOwners = [...new Set(kept.map((p) => p.ownerName).filter((n) => n !== null)), fallbackAssignee];
  const neededTemplates = [...new Set(kept.map((p) => p.templateCodes[0]).filter((c): c is string => c !== undefined && templateByCode.has(c)))];
  const header = [
    `-- Tracker sheet import, generated by tools/import-tracker. Review it, then run it once as the database owner.`,
    `-- Source: ${options.sourceName ?? 'the tracker sheet'} (sheet "חברות"), matched against ${options.snapshotName ?? 'the snapshot'}${snapshot.taken_at ? ` taken ${snapshot.taken_at}` : ''}.`,
    `-- Import time (used where the sheet has no date): ${importedAt}`,
    `-- Rows ${totals.rows}: new companies ${totals.newCompanies}, matched ${totals.matchedCompanies}, left out ${totals.leftOut}.`,
    `-- Leads created ${totals.leadsCreated}, updated ${totals.leadsUpdated}, unchanged ${totals.leadsUnchanged}; contacts created ${totals.contactsCreated}, filled ${totals.contactsFilled}; activities ${totals.activitiesCreated}; tasks ${totals.tasksCreated}.`,
    `-- One transaction. Safe to run again: a second run changes nothing and adds nothing.`,
  ].join('\n');
  const preflight = `-- The people and templates the import names must be there, each exactly once.
do ${BLOCK_TAG}
declare
  missing text;
begin
  select string_agg(n.name, ', ') into missing from unnest(${literal(neededOwners)}) as n(name)
  where (select count(*) from public.profiles p where p.display_name = n.name) <> 1;
  if missing is not null then
    raise exception 'These display names are not exactly one profile: %', missing;
  end if;
  select string_agg(n.code, ', ') into missing from unnest(${literal(neededTemplates)}) as n(code)
  where not exists (select 1 from public.search_templates t where t.code = n.code);
  if missing is not null then
    raise exception 'These search template codes are missing: %', missing;
  end if;
end ${BLOCK_TAG};`;
  const sql = [header, 'begin;', preflight, ...blocks, 'commit;', ''].join('\n\n');

  const report = buildReport({ plans, totals, warnings, importedAt, sourceName: options.sourceName, snapshotName: options.snapshotName });
  return { sql, report, plans, totals, warnings, importedAt };
}

function buildReport(input: { plans: CompanyPlan[]; totals: Totals; warnings: string[]; importedAt: string; sourceName?: string; snapshotName?: string }): string {
  const { plans, totals, warnings } = input;
  const lines = [
    '# Tracker sheet import',
    '',
    `Source: ${input.sourceName ?? 'the tracker sheet'} · snapshot: ${input.snapshotName ?? 'the snapshot'} · import time ${input.importedAt}`,
    '',
    '## Totals',
    '',
    `- Rows in the sheet: ${totals.rows}`,
    `- New companies: ${totals.newCompanies}`,
    `- Matched companies: ${totals.matchedCompanies}`,
    `- Left out: ${totals.leftOut}`,
    `- Leads created: ${totals.leadsCreated}`,
    `- Leads updated: ${totals.leadsUpdated}`,
    ...Object.entries(totals.transitions).sort(([, a], [, b]) => b - a).map(([name, n]) => `  - ${name}: ${n}`),
    `- Leads unchanged: ${totals.leadsUnchanged}`,
    `- Contacts created: ${totals.contactsCreated}; filled in: ${totals.contactsFilled}`,
    `- Activities (last touch) created: ${totals.activitiesCreated}`,
    `- Tasks (next step) created: ${totals.tasksCreated}`,
    '',
    '## Companies',
    '',
  ];
  for (const plan of plans) {
    const parts: string[] = [];
    if (plan.leftOut !== null) {
      parts.push(`left out: ${plan.leftOut}`);
    } else {
      parts.push(plan.companyId === null ? 'new company' : `company #${plan.companyId}${plan.companyChanges.length ? ` (${plan.companyChanges.join(', ')})` : ' (no change)'}`);
      if (plan.lead.kind === 'insert') parts.push(`new lead ${plan.lead.to}`);
      if (plan.lead.kind === 'update') {
        parts.push(plan.lead.changes.length === 0 ? `lead #${plan.lead.id} unchanged (${plan.lead.to})`
          : `lead #${plan.lead.id} ${plan.lead.fromFields} → ${plan.lead.toFields} (${plan.lead.changes.join(', ')})`);
      }
      if (plan.contact !== 'none') parts.push(`contact ${plan.contact === 'insert' ? 'added' : plan.contact === 'fill' ? 'filled in' : 'unchanged'}`);
      if (plan.activity.kind === 'insert') parts.push(`last touch ${plan.row.lastTouch} (${plan.activity.channel})`);
      if (plan.activity.kind === 'exists') parts.push(`last touch ${plan.row.lastTouch} already there`);
      if (plan.task !== 'none') parts.push(plan.task === 'insert' ? 'task added' : 'task already there');
    }
    lines.push(`- Row ${plan.row.row} · ${plan.row.name} · ${plan.status}: ${parts.join('; ')}`);
  }
  lines.push('', `## Warnings (${warnings.length})`, '', ...(warnings.length ? warnings.map((w) => `- ${w}`) : ['None.']), '');
  return lines.join('\n');
}

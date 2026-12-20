// The funds tab ("קרנות PE-VC") as one SQL transaction plus a report: one company per firm, one contact per person row,
// one lead per company (only when it has none), and an outbound activity for a message whose date the notes give.
// Pure: reads the sheet rows and a snapshot of the live tables, writes text. Nothing is sent anywhere.
//
// Safe to run twice: a new company is found again by its name key, the notes block is appended only when the notes do
// not hold it already, reapproach is set only when empty, the lead is made only when the company has none, a contact is
// found by its name in the company, and an activity is made only when that contact has no outbound activity that day.
// Existing leads are never changed (the companies tab owns their status).
import { boardStatus, normalizeName, trackerFields, type BoardStatus, type TrackerStatus } from '@ymt/domain';
import {
  DEFAULT_OWNERS, NOTES_LIMIT, cleanEmail, cleanLinkedin, dayInIsrael, lower, noonUtc, num, sheetStatus, str, type Snapshot,
} from './buildImport.ts';
import { companyIndex, type CompanyExpectation, type PartResult } from './companyIndex.ts';
import type { FundRow } from './fundsSheet.ts';
import { BLOCK_TAG, dateLiteral, literal, timeLiteral } from './sql.ts';

type Row = Record<string, unknown>;

export interface FundsOptions {
  rows: FundRow[];
  snapshot: Snapshot;
  /** The sheet's owner name -> a profile's display name. Defaults: שיר -> Shir, עומר -> Omer. Others have no profile. */
  owners?: Record<string, string>;
  /** The one moment used where the sheet has no date (ISO), and whose year a note date without a year takes. */
  importedAt?: string;
  /**
   * Firm as a row writes it -> the firm of the sheet it belongs to, for a person the sheet lists under another name of
   * the same fund. That row joins the other firm's company; the name it was written under is not used.
   */
  sameFirm?: Record<string, string>;
  sourceName?: string;
  snapshotName?: string;
}

// ---------------------------------------------------------------- sheet values

/** The statuses the funds tab uses. */
export const FUND_STATUSES = ['not_started', 'linkedin_sent', 'email_sent', 'reminder_sent', 'meeting', 'not_relevant', 'not_interested'] as const;
export type FundStatus = (typeof FUND_STATUSES)[number];

/** "אל תפנו — אותה קרן": another person at this firm is the one being approached. Dashes and spaces do not matter. */
export const isSameFirmMark = (text: string) =>
  text.replace(/[-\u05BE\u2010-\u2015\u2212]/g, ' ').replace(/\s+/g, ' ').trim().startsWith('אל תפנו');

/** A row's status text -> a funds status, or "same_firm" for "אל תפנו…". Throws on anything else. */
export function fundRowStatus(text: string): FundStatus | 'same_firm' {
  if (isSameFirmMark(text)) return 'same_firm';
  let status: TrackerStatus | null;
  try {
    status = sheetStatus(text);
  } catch {
    status = null;
  }
  if (status === null || !(FUND_STATUSES as readonly string[]).includes(status)) {
    throw new Error(`Unknown status "${text}". Known: ${FUND_STATUS_TEXTS}, אל תפנו — אותה קרן.`);
  }
  return status as FundStatus;
}
const FUND_STATUS_TEXTS = 'Not started, LinkedIn sent, Email sent, Reminder sent, Call / meeting, Not relevant, Not interested';

/** Open statuses, the most advanced first. */
const OPEN_ORDER: readonly FundStatus[] = ['meeting', 'reminder_sent', 'email_sent', 'linkedin_sent', 'not_started'];
/** Closed statuses, the one that wins first. */
const CLOSED_ORDER: readonly FundStatus[] = ['not_interested', 'not_relevant'];

/**
 * The firm's status from its status-bearing rows: the most advanced open one; a closed one only when every row is
 * closed (not_interested before not_relevant); not_started when there is none. `at` is the first row that has it
 * (-1 when there are no rows).
 */
export function firmStatus(statuses: readonly FundStatus[]): { status: FundStatus; at: number } {
  if (statuses.length === 0) return { status: 'not_started', at: -1 };
  const open = OPEN_ORDER.find((status) => statuses.includes(status));
  const status = open ?? CLOSED_ORDER.find((s) => statuses.includes(s))!;
  return { status, at: statuses.indexOf(status) };
}

/** "Before contacting" -> reapproach: free to approach / already a lead -> approach; anything else -> check_first. */
export function fundReapproach(text: string | null): 'approach' | 'check_first' | null {
  if (text === null) return null;
  const start = text.trim().toLowerCase();
  return start.startsWith('free to approach') || start.startsWith('already a ymt lead') ? 'approach' : 'check_first';
}

/** The stricter of several reapproach values (check_first wins); null when none is given. */
export const stricterReapproach = (values: readonly (string | null)[]) =>
  values.includes('check_first') ? 'check_first' : values.includes('approach') ? 'approach' : null;

export const JOB_TITLE_LIMIT = 150;

/** The job title of "Role / note": the text before the first ". " (all of it when there is none). */
export function jobTitleOf(role: string | null): string | null {
  if (role === null) return null;
  const at = role.indexOf('. ');
  const title = (at === -1 ? role : role.slice(0, at)).trim();
  return title === '' ? null : title;
}

/**
 * The dates written in a note as D.M or D/M, optionally with a 2- or 4-digit year (no year: `year`), as "YYYY-MM-DD",
 * in the order they appear. Not a date: a number glued to a letter, %, a currency sign or more digits ("1.5M", "2.5%").
 */
export function noteDates(text: string | null, year: number): string[] {
  if (text === null) return [];
  const days: string[] = [];
  const pattern = /(?<![\d./$€₪£])(\d{1,2})([./])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![\d%A-Za-z]|[./]\d)/g;
  for (const match of text.matchAll(pattern)) {
    const day = Number(match[1]);
    const month = Number(match[3]);
    const y = match[4] === undefined ? year : match[4].length === 2 ? 2000 + Number(match[4]) : Number(match[4]);
    const date = new Date(Date.UTC(y, month - 1, day));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
    days.push(`${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  return days;
}

const distinct = (values: readonly (string | null)[]) => [...new Set(values.filter((v): v is string => v !== null))];

/** The notes block the import owns for a firm. `ownerless(row)`: the row's owner has no profile. */
export function fundsNotesBlock(rows: readonly FundRow[], ownerless: (row: FundRow) => boolean): string {
  const tiers = distinct(rows.map((r) => r.tier));
  const types = distinct(rows.map((r) => r.type));
  const first = [tiers.length ? `Tier ${tiers.join('/')}` : null, types.length ? types.join(' / ') : null].filter((p) => p !== null).join(' · ');
  const lines = [
    ...(first ? [first] : []),
    ...distinct(rows.map((r) => r.angle)).map((angle) => `YMT angle: ${angle}`),
    ...distinct(rows.map((r) => r.beforeContacting)).map((text) => `Before contacting: ${text}`),
    ...rows.map((r) => [
      r.role === null ? r.name : `${r.name}: ${r.role}`,
      r.tomerSince === null ? null : `connected with Tomer since ${r.tomerSince}`,
      r.notes,
      ownerless(r) && r.owner !== null ? `אחראי: ${r.owner}` : null,
    ].filter((p) => p !== null).join(' · ')),
  ];
  return lines.join('\n');
}

const NO_OWNER = /^[\s\-\u2013\u2014]*$/;
const BUSINESS_NEED = 'קרן השקעות: הפניות לחברות פורטפוליו';
const CLOSE_NOTE_LIMIT = 1000;
const SUMMARY_LIMIT = 5000;

// ---------------------------------------------------------------- the plan

interface RowPlan {
  row: FundRow;
  status: FundStatus | 'same_firm';
  ownerName: string | null;
  ownerless: boolean;
  contact: 'insert' | 'fill' | 'unchanged' | 'left out';
  activity: { kind: 'insert' | 'exists'; day: string; channel: 'linkedin' | 'email' } | null;
}

export interface FirmPlan {
  firm: string;
  key: string;
  rows: RowPlan[];
  companyId: number | null;
  leftOut: string | null;
  status: FundStatus;
  /** The row that gave the firm its status (null when no row has one). */
  statusRow: FundRow | null;
  ownerName: string | null;
  reapproach: string | null;
  notes: 'new company' | 'added' | 'appended' | 'already there' | 'too long, kept';
  reapproachChange: string | null;
  lead: { kind: 'insert'; to: BoardStatus } | { kind: 'kept'; id: number; board: BoardStatus };
}

export function buildFunds(options: FundsOptions): PartResult & { plans: FirmPlan[] } {
  const { rows, snapshot } = options;
  const importedAt = new Date(options.importedAt ?? snapshot.taken_at ?? '').toISOString();
  if (Number.isNaN(new Date(importedAt).getTime())) throw new Error('No import time: pass importedAt or a snapshot with taken_at.');
  const importDay = dayInIsrael(importedAt)!;
  const importYear = Number(importDay.slice(0, 4));
  const owners = { ...DEFAULT_OWNERS, ...(options.owners ?? {}) };
  const warnings: string[] = [];
  const index = companyIndex(snapshot);

  const profileByName = new Map<string, Row[]>();
  for (const profile of snapshot.profiles) {
    const key = String(profile.display_name);
    profileByName.set(key, [...(profileByName.get(key) ?? []), profile]);
  }
  const requireProfile = (displayName: string, why: string) => {
    const found = profileByName.get(displayName) ?? [];
    if (found.length !== 1) throw new Error(`${why}: expected exactly one profile whose display name is "${displayName}", found ${found.length}.`);
    return found[0];
  };
  const fallbackAssignee = 'Shir';
  requireProfile(fallbackAssignee, 'A lead without an owner is accepted by Shir');
  /** The row's owner as a profile display name; ownerless = the sheet names someone who has no profile. */
  const ownerOf = (row: FundRow): { name: string | null; ownerless: boolean } => {
    if (row.owner === null || NO_OWNER.test(row.owner)) return { name: null, ownerless: false };
    const displayName = owners[row.owner.trim()];
    if (!displayName) return { name: null, ownerless: true };
    requireProfile(displayName, `Row ${row.row} (${row.name}), owner "${row.owner}"`);
    return { name: displayName, ownerless: false };
  };
  const ownerSql = (displayName: string | null) =>
    (displayName === null ? 'null' : `(select p.id from public.profiles p where p.display_name = ${literal(displayName)})`);

  // Firms by name key, in the order of their first row.
  const sameFirm = new Map(Object.entries(options.sameFirm ?? {}).map(([written, firm]) => [normalizeName(written), firm]));
  for (const [written, firm] of sameFirm) {
    if (!rows.some((row) => normalizeName(row.firm) === written)) throw new Error(`sameFirm: no row is written under "${written}".`);
    if (!rows.some((row) => normalizeName(row.firm) === normalizeName(firm))) throw new Error(`sameFirm: no row of the sheet has the firm "${firm}".`);
  }
  const firmOf = (row: FundRow) => sameFirm.get(normalizeName(row.firm)) ?? row.firm;
  const firms = new Map<string, FundRow[]>();
  for (const row of rows) {
    const key = normalizeName(firmOf(row));
    firms.set(key, [...(firms.get(key) ?? []), row]);
  }

  const plans: FirmPlan[] = [];
  const blocks: string[] = [];
  const usedCompanies = new Map<number, string>();
  const ownerlessCount = new Map<string, number>();
  const neededOwners = new Set<string>([fallbackAssignee]);
  const totals = {
    rows: rows.length, firms: 0, newCompanies: 0, matchedCompanies: 0, leftOut: 0, leadsCreated: 0, leadsKept: 0,
    contactsCreated: 0, contactsFilled: 0, contactsUnchanged: 0, contactsLeftOut: 0, activitiesCreated: 0, sameFirmRows: 0,
    ownerlessRows: 0,
  };
  let addedActivities = 0;
  const filledContacts = new Set<number>();

  for (const [key, firmRows] of firms) {
    totals.firms += 1;
    const firm = firmOf(firmRows[0]!);
    const label = `Firm "${firm}" (row${firmRows.length > 1 ? 's' : ''} ${firmRows.map((r) => r.row).join(', ')})`;
    const warn = (text: string) => warnings.push(`${label}: ${text}`);
    const spellings = distinct(firmRows.map((r) => r.firm));
    if (spellings.length > 1) warn(`written ${spellings.map((s) => `"${s}"`).join(', ')}; one company under the first.`);

    // ---- statuses and owners of the rows
    const rowPlans: RowPlan[] = firmRows.map((row) => {
      let status: FundStatus | 'same_firm';
      try {
        status = fundRowStatus(row.status);
      } catch (error) {
        throw new Error(`Row ${row.row} (${row.name}, ${firm}): ${(error as Error).message}`);
      }
      const owner = ownerOf(row);
      if (owner.ownerless) {
        totals.ownerlessRows += 1;
        ownerlessCount.set(row.owner!.trim(), (ownerlessCount.get(row.owner!.trim()) ?? 0) + 1);
      }
      if (status === 'same_firm') totals.sameFirmRows += 1;
      return { row, status, ownerName: owner.name, ownerless: owner.ownerless, contact: 'left out', activity: null };
    });
    const bearing = rowPlans.filter((p) => p.status !== 'same_firm');
    const { status, at } = firmStatus(bearing.map((p) => p.status as FundStatus));
    const statusPlan = at === -1 ? null : bearing[at];
    if (statusPlan === null) {
      warn('every row is "אל תפנו — אותה קרן", so no row gives the firm a status (not_started); if it is the same fund as another row under another name, write the firm as that row does.');
    }
    // No row with a status (every row "אל תפנו"): the first row's owner.
    const ownerName = (statusPlan ?? rowPlans[0]!).ownerName;
    const reapproach = stricterReapproach(firmRows.map((r) => fundReapproach(r.beforeContacting)));
    const types = distinct(firmRows.map((r) => r.type));
    if (types.length > 1) warn(`the rows give different types (${types.join(', ')}); a new company takes the first.`);
    let industry = types[0] ?? 'unknown';
    if (industry.length > 120) { warn('the type is longer than 120 characters; cut.'); industry = industry.slice(0, 120); }

    const plan: FirmPlan = {
      firm, key, rows: rowPlans, companyId: null, leftOut: null, status, statusRow: statusPlan?.row ?? null, ownerName, reapproach,
      notes: 'new company', reapproachChange: null, lead: { kind: 'insert', to: status },
    };
    plans.push(plan);

    // ---- which company
    if (key === '') { plan.leftOut = 'the firm name has no letters or digits'; warn(`left out: ${plan.leftOut}.`); totals.leftOut += 1; continue; }
    if (firm.length > 200) { plan.leftOut = 'the firm name is longer than 200 characters'; warn(`left out: ${plan.leftOut}.`); totals.leftOut += 1; continue; }
    const candidates = index.match(key);
    if (candidates.length > 1) {
      plan.leftOut = `matches more than one CRM company (${candidates.map((id) => `#${id} ${index.companyById.get(id)?.name}`).join(', ')})`;
      warn(`left out: ${plan.leftOut}.`);
      totals.leftOut += 1;
      continue;
    }
    const companyId = candidates[0] ?? null;
    if (companyId !== null) {
      if (usedCompanies.has(companyId)) {
        plan.leftOut = `matches the same CRM company (#${companyId}) as ${usedCompanies.get(companyId)}`;
        warn(`left out: ${plan.leftOut}.`);
        totals.leftOut += 1;
        continue;
      }
      usedCompanies.set(companyId, label);
    }
    plan.companyId = companyId;
    const company = companyId === null ? null : index.companyById.get(companyId)!;
    if (company) totals.matchedCompanies += 1; else totals.newCompanies += 1;
    if (ownerName !== null) neededOwners.add(ownerName);
    for (const p of rowPlans) if (p.ownerName !== null) neededOwners.add(p.ownerName);

    const excluded = snapshot.exclusions.filter((e) => (e.kind === 'company' || e.kind === 'shepha')
      && (e.name_key === key || (companyId !== null && e.company_id !== null && num(e.company_id) === companyId)));
    if (excluded.length > 0) {
      warn(`the firm is on the exclusion list (${distinct(excluded.map((e) => String(e.kind))).join(', ')}); this part sets reapproach only when it is empty, the excluded part reports a different value.`);
    }

    // ---- company values
    let block = fundsNotesBlock(firmRows, (row) => rowPlans.find((p) => p.row === row)!.ownerless);
    if (block.length > NOTES_LIMIT) { warn(`the notes block is longer than ${NOTES_LIMIT} characters; cut.`); block = block.slice(0, NOTES_LIMIT); }
    if (company) {
      const crmNotes = str(company.notes);
      if (crmNotes === null || crmNotes.trim() === '') plan.notes = 'added';
      else if (crmNotes.includes(block)) plan.notes = 'already there';
      else if ([...crmNotes].length + 2 + [...block].length > NOTES_LIMIT) { // characters, as char_length counts them
        plan.notes = 'too long, kept';
        warn(`the CRM's notes and the funds block together are longer than ${NOTES_LIMIT} characters; the CRM's notes are kept as they are.`);
      } else plan.notes = 'appended';
      if (reapproach !== null && (company.reapproach ?? null) === null) plan.reapproachChange = reapproach;
      else if (reapproach !== null && company.reapproach !== reapproach) {
        warn(`the sheet gives reapproach ${reapproach}, the CRM has ${company.reapproach}; the CRM's value is kept.`);
      }
    }

    // ---- lead
    const fields = trackerFields(status);
    const to = boardStatus({ status: fields.status, stage: fields.stage ?? 'approach', close_reason: fields.close_reason, approach_step: fields.approach_step });
    const current = companyId === null ? null : index.currentLeadOf(companyId);
    if (current !== null) {
      plan.lead = { kind: 'kept', id: num(current.id), board: index.boardOf(companyId!) };
      totals.leadsKept += 1;
      warn(`the company already has a lead (#${current.id}, ${plan.lead.board}); it is left as it is (the companies tab owns its status), the funds status ${status} is not applied.`);
    } else {
      totals.leadsCreated += 1;
    }
    const lost = fields.status === 'lost';
    let closeNote: string | null = null;
    if (lost) {
      const notes = bearing.map((p) => p.row.notes).filter((n) => n !== null);
      closeNote = notes.length === 0 ? null : notes.join('\n');
      if (closeNote !== null && closeNote.length > CLOSE_NOTE_LIMIT) { warn(`the close note is longer than ${CLOSE_NOTE_LIMIT} characters; cut.`); closeNote = closeNote.slice(0, CLOSE_NOTE_LIMIT); }
    }

    // ---- contacts and activities, row by row
    /** The contacts of this firm so far, by lower-case name: snapshot id (null for one this run adds) and values. */
    const planned = new Map<string, { id: number | null; values: Record<string, unknown> }>();
    const plannedActivities = new Set<string>();
    const rowSql: string[] = [];
    for (const p of rowPlans) {
      const row = p.row;
      const rowWarn = (text: string) => warnings.push(`Row ${row.row} (${row.name}, ${firm}): ${text}`);
      const email = cleanEmail(row.email);
      if (row.email !== null && email === null) rowWarn(`the e-mail "${row.email}" is not an address; left out.`);
      const linkedin = cleanLinkedin(row.linkedin);
      if (row.linkedin !== null && linkedin === null) rowWarn(`the LinkedIn value "${row.linkedin}" is not a LinkedIn address; left out.`);
      let jobTitle = jobTitleOf(row.role);
      if (jobTitle !== null && jobTitle.length > JOB_TITLE_LIMIT) { rowWarn(`the job title is longer than ${JOB_TITLE_LIMIT} characters; cut.`); jobTitle = jobTitle.slice(0, JOB_TITLE_LIMIT); }
      for (const [kind, value] of [['email', email], ['linkedin', linkedin]] as const) {
        if (value !== null && snapshot.exclusions.some((e) => e.kind === kind && lower(e.value) === value.toLowerCase())) {
          rowWarn(`the contact's ${kind} is on the do-not-contact list; the contact is added, the list still blocks outreach.`);
        }
      }
      if (row.name.length > 120) {
        rowWarn('the name is longer than 120 characters; the contact is left out.');
        totals.contactsLeftOut += 1;
      } else {
        const values: Record<string, string | null> = { job_title: jobTitle, email, linkedin_url: linkedin };
        const nameKey = lower(row.name);
        const empty = (value: unknown) => value === null || value === undefined || String(value).trim() === '';
        const earlier = planned.get(nameKey);
        if (earlier) rowWarn('the same name as an earlier row of this firm; one contact, its empty fields filled.');
        const found = earlier ? undefined : companyId === null ? undefined : snapshot.contacts
          .filter((c) => num(c.company_id) === companyId && lower(c.full_name) === nameKey)
          .sort((a, b) => num(a.id) - num(b.id))[0];
        const target = earlier ?? (found ? { id: num(found.id), values: { ...found } as Record<string, unknown> } : undefined);
        if (target) {
          const fills = Object.entries(values).filter(([column, value]) => value !== null && empty(target.values[column]));
          for (const [column, value] of fills) target.values[column] = value;
          p.contact = fills.length > 0 ? 'fill' : 'unchanged';
          if (fills.length > 0 && target.id !== null) filledContacts.add(target.id);
          if (fills.length === 0) totals.contactsUnchanged += 1;
          if (!earlier) planned.set(nameKey, target);
        } else {
          p.contact = 'insert';
          totals.contactsCreated += 1;
          planned.set(nameKey, { id: null, values: { ...values } });
        }

        const fillColumns = Object.entries(values).filter(([, value]) => value !== null);
        const fill = (column: string, value: string | null) => `${column} = coalesce(nullif(btrim(${column}), ''), ${literal(value)})`;
        rowSql.push(`
  -- Row ${row.row}: the contact, found by name in the company (case and spaces ignored); added confirmed, or its empty fields filled.
  v_contact := null;
  select c.id into v_contact from public.contacts c
  where c.company_id = v_company and lower(btrim(c.full_name)) = lower(btrim(${literal(row.name)})) order by c.id limit 1;
  if v_contact is null then
    insert into public.contacts (company_id, full_name, job_title, department, email, linkedin_url, preferred_channel, status)
    values (v_company, ${literal(row.name.trim())}, ${literal(jobTitle)}, 'other', ${literal(email)}, ${literal(linkedin)},
            ${literal(email !== null ? 'email' : linkedin !== null ? 'linkedin' : null)}, 'confirmed')
    returning id into v_contact;
${fillColumns.length === 0 ? '' : `  else
    update public.contacts set ${fillColumns.map(([c, v]) => fill(c, v)).join(', ')}
    where id = v_contact and (${fillColumns.map(([c]) => `nullif(btrim(${c}), '') is null`).join(' or ')});
`}  end if;`);
      }
      if (p.contact === 'left out') rowSql.push(`
  v_contact := null;`);

      // ---- the message the row's status says was sent, when the notes date it
      if (p.status === 'linkedin_sent' || p.status === 'email_sent' || p.status === 'reminder_sent') {
        const days = noteDates(row.notes, importYear);
        const future = days.filter((d) => d > importDay);
        if (future.length > 0) rowWarn(`the notes give ${future.join(', ')}, after the import day ${importDay}; not used as the message's date.`);
        const usable = days.filter((d) => d <= importDay).sort();
        const day = usable.at(-1);
        if (day !== undefined) {
          const channel = p.status === 'email_sent' ? 'email' : 'linkedin';
          const existingContact = companyId === null ? undefined : snapshot.contacts
            .filter((c) => num(c.company_id) === companyId && lower(c.full_name) === lower(row.name)).sort((a, b) => num(a.id) - num(b.id))[0];
          const seen = `${lower(row.name)}|${day}`;
          const exists = plannedActivities.has(seen) || (existingContact !== undefined && snapshot.activities.some((a) =>
            num(a.company_id) === companyId && a.contact_id !== null && num(a.contact_id) === num(existingContact.id)
            && a.direction === 'outbound' && dayInIsrael(a.occurred_at) === day));
          plannedActivities.add(seen);
          p.activity = { kind: exists ? 'exists' : 'insert', day, channel };
          if (!exists) { totals.activitiesCreated += 1; addedActivities += 1; }
          let summary = row.notes!;
          if (summary.length > SUMMARY_LIMIT) { rowWarn(`the note is longer than ${SUMMARY_LIMIT} characters; the activity's summary is cut.`); summary = summary.slice(0, SUMMARY_LIMIT); }
          rowSql.push(`
  -- Row ${row.row}: the ${p.status} message on the latest day its notes give, unless that contact has an outbound activity that day
  -- (Israel time). On the lead only when this part made it: an existing lead is left exactly as it is.
  if not exists (select 1 from public.activities a where a.company_id = v_company and a.contact_id is not distinct from v_contact
                 and a.direction = 'outbound' and (a.occurred_at at time zone 'Asia/Jerusalem')::date = ${dateLiteral(day)}) then
    insert into public.activities (company_id, lead_id, contact_id, channel, direction, summary, occurred_at, user_id)
    values (v_company, v_lead, v_contact, ${literal(channel)}, 'outbound', ${literal(summary)}, ${timeLiteral(noonUtc(day))}, ${ownerSql(p.ownerName)});
  end if;`);
        }
      }
    }

    // ---- the SQL of the firm
    const companySql = company ? `
  v_company := ${companyId};
  if not exists (select 1 from public.companies c where c.id = v_company) then
    raise exception 'Company % of the snapshot is not in the database any more (funds tab, sheet row ${firmRows[0]!.row}).', v_company;
  end if;` : `
  -- A new company, found again by its name key when the import runs a second time.
  select c.id into v_company from public.companies c where private.name_key(${literal(firm)}) = any(c.name_keys) order by c.id limit 1;
  if v_company is null then
    insert into public.companies (name, industry, country, website, description, notes, origin, reapproach, outreach_owner_id, created_at)
    values (${literal(firm)}, ${literal(industry)}, 'Israel', null, null, v_block, 'manual', ${literal(reapproach)}, v_owner, v_imported_at)
    returning id into v_company;
  end if;`;
    const notesSql = `
  -- The funds block: the notes when they are empty, else appended once (never past ${NOTES_LIMIT} characters).
  update public.companies set notes = case when nullif(btrim(notes), '') is null then v_block else notes || E'\n\n' || v_block end
  where id = v_company and (nullif(btrim(notes), '') is null
    or (strpos(notes, v_block) = 0 and char_length(notes) + 2 + char_length(v_block) <= ${NOTES_LIMIT}));`;
    const reapproachSql = reapproach === null ? '' : `
  update public.companies set reapproach = ${literal(reapproach)} where id = v_company and reapproach is null;`;
    const leadSql = plan.lead.kind === 'kept' ? `
  -- The company has a lead (#${plan.lead.id}); it is left as it is.` : `
  -- No lead: one made by hand, unless the company has one by now.
  if not exists (select 1 from public.leads l where l.company_id = v_company) then
    insert into public.leads (company_id, origin, status, stage, approach_step, owner_id, search_template_id, relationship_role,
                              target_country, need_type, business_need, deal_model, originator, created_at, decided_at, decided_by,
                              stage_changed_at, last_activity_at, closed_at, close_reason, close_note, replied_at)
    values (v_company, 'manual', ${literal(fields.status)}, ${literal(fields.stage ?? 'approach')}, ${literal(fields.approach_step)}, v_owner,
            null, 'unknown', 'Israel', 'other', ${literal(BUSINESS_NEED)}, 'retainer', 'staff:shir',
            v_imported_at, v_imported_at, coalesce(v_owner, v_fallback), v_imported_at, v_imported_at,
            ${lost ? 'v_imported_at' : 'null'}, ${literal(fields.close_reason)}, ${literal(closeNote)}, null)
    returning id into v_lead;
  end if;`;

    blocks.push(`-- ${sqlComment(label)}: ${company ? `company #${companyId}` : 'new company'}, ${plan.lead.kind === 'kept' ? `lead #${plan.lead.id} left as it is` : `new lead ${status}`}
do ${BLOCK_TAG}
declare
  v_imported_at constant timestamptz := ${timeLiteral(importedAt)};
  v_owner uuid := ${ownerSql(ownerName)};
  v_fallback uuid := (select p.id from public.profiles p where p.display_name = ${literal(fallbackAssignee)});
  v_block constant text := ${literal(block)};
  v_company bigint;
  v_lead bigint;
  v_contact bigint;
begin${companySql}${notesSql}${reapproachSql}${leadSql}${rowSql.join('')}
end ${BLOCK_TAG};`);
  }

  totals.contactsFilled = filledContacts.size;
  if (ownerlessCount.size > 0) {
    warnings.push(`${totals.ownerlessRows} rows name an owner with no profile (${[...ownerlessCount].map(([n, c]) => `${n}: ${c}`).join(', ')}): `
      + 'a lead they give gets no owner, and their line in the notes says who it is ("אחראי: …").');
  }

  const kept = plans.filter((p) => p.leftOut === null);
  const expectations: CompanyExpectation[] = kept.map((p) => {
    const company = p.companyId === null ? null : index.companyById.get(p.companyId)!;
    return {
      label: `Firm "${p.firm}"`, companyId: p.companyId, nameKey: p.key,
      board: p.lead.kind === 'kept' ? p.lead.board : p.lead.to,
      reapproach: company ? str(company.reapproach) ?? p.reapproach : p.reapproach,
    };
  });

  const header = [
    '-- Funds tab import, generated by tools/import-tracker (--part funds). Review it, then run it once as the database owner.',
    `-- Source: ${options.sourceName ?? 'the tracker sheet'} (sheet "קרנות PE-VC"), matched against ${options.snapshotName ?? 'the snapshot'}${snapshot.taken_at ? ` taken ${snapshot.taken_at}` : ''}.`,
    `-- Import time (used where the sheet has no date): ${importedAt}`,
    `-- Rows ${totals.rows} in ${totals.firms} firms: new companies ${totals.newCompanies}, matched ${totals.matchedCompanies}, left out ${totals.leftOut}.`,
    `-- Leads created ${totals.leadsCreated}, left as they are ${totals.leadsKept}; contacts created ${totals.contactsCreated}, filled ${totals.contactsFilled}; activities ${totals.activitiesCreated}; tasks 0.`,
    '-- One transaction. Safe to run again: a second run changes nothing and adds nothing.',
  ].join('\n');
  const preflight = `-- The people the import names must be there, each exactly once.
do ${BLOCK_TAG}
declare
  missing text;
begin
  select string_agg(n.name, ', ') into missing from unnest(${literal([...neededOwners])}) as n(name)
  where (select count(*) from public.profiles p where p.display_name = n.name) <> 1;
  if missing is not null then
    raise exception 'These display names are not exactly one profile: %', missing;
  end if;
end ${BLOCK_TAG};`;
  const sql = [header, 'begin;', preflight, ...blocks, 'commit;', ''].join('\n\n');
  const report = fundsReport({ plans, totals, warnings, importedAt, sourceName: options.sourceName, snapshotName: options.snapshotName });
  return {
    part: 'funds', sql, report, totals, warnings, importedAt, expectations, plans,
    added: { companies: totals.newCompanies, leads: totals.leadsCreated, contacts: totals.contactsCreated, activities: addedActivities, tasks: 0 },
    contactsFilled: totals.contactsFilled,
  };
}

function fundsReport(input: {
  plans: FirmPlan[]; totals: Record<string, number>; warnings: string[]; importedAt: string; sourceName?: string; snapshotName?: string;
}): string {
  const { plans, totals: t, warnings } = input;
  const lines = [
    '# Funds tab import',
    '',
    `Source: ${input.sourceName ?? 'the tracker sheet'} (sheet "קרנות PE-VC") · snapshot: ${input.snapshotName ?? 'the snapshot'} · import time ${input.importedAt}`,
    '',
    '## Totals',
    '',
    `- Rows (people): ${t.rows}, of them "אל תפנו — אותה קרן": ${t.sameFirmRows}`,
    `- Firms: ${t.firms}`,
    `- New companies: ${t.newCompanies}`,
    `- Matched companies: ${t.matchedCompanies}`,
    `- Left out: ${t.leftOut}`,
    `- Leads created: ${t.leadsCreated}`,
    ...Object.entries(countBy(plans.filter((p) => p.leftOut === null && p.lead.kind === 'insert').map((p) => p.status)))
      .sort(([, a], [, b]) => b - a).map(([status, n]) => `  - ${status}: ${n}`),
    `- Leads left as they are (the company has one): ${t.leadsKept}`,
    `- Contacts created: ${t.contactsCreated}; filled in: ${t.contactsFilled}; unchanged: ${t.contactsUnchanged}; left out: ${t.contactsLeftOut}`,
    `- Activities (a dated message) created: ${t.activitiesCreated}`,
    `- Rows whose owner has no profile: ${t.ownerlessRows}`,
    '- Tasks created: 0',
    '',
    '## Firms',
    '',
  ];
  for (const plan of plans) {
    const parts: string[] = [];
    if (plan.leftOut !== null) {
      parts.push(`left out: ${plan.leftOut}`);
    } else {
      const changes = [plan.notes === 'new company' ? null : `notes ${plan.notes}`, plan.reapproachChange ? `reapproach ${plan.reapproachChange}` : null]
        .filter((c) => c !== null);
      parts.push(plan.companyId === null ? `new company (reapproach ${plan.reapproach ?? 'empty'})` : `company #${plan.companyId} (${changes.join(', ') || 'no change'})`);
      parts.push(plan.lead.kind === 'insert' ? `new lead ${plan.lead.to}, owner ${plan.ownerName ?? 'none'}${plan.statusRow ? ` (row ${plan.statusRow.row})` : ''}`
        : `lead #${plan.lead.id} left as it is (${plan.lead.board})`);
      const contacts = countBy(plan.rows.map((r) => r.contact));
      parts.push(`contacts: ${Object.entries(contacts).map(([k, n]) => `${n} ${k === 'insert' ? 'added' : k === 'fill' ? 'filled in' : k}`).join(', ')}`);
      const activities = plan.rows.filter((r) => r.activity !== null)
        .map((r) => `row ${r.row.row} ${r.activity!.channel} ${r.activity!.day}${r.activity!.kind === 'exists' ? ' (already there)' : ''}`);
      if (activities.length) parts.push(`activities: ${activities.join(', ')}`);
    }
    lines.push(`- Rows ${plan.rows.map((r) => r.row.row).join(', ')} · ${plan.firm} · ${plan.status}: ${parts.join('; ')}`);
  }
  lines.push('', `## Warnings (${warnings.length})`, '', ...(warnings.length ? warnings.map((w) => `- ${w}`) : ['None.']), '');
  return lines.join('\n');
}

/** Text for a SQL "--" comment: on one line, without the block tag. */
export const sqlComment = (text: string) => text.replace(/\s+/g, ' ').replaceAll(BLOCK_TAG, '');

const countBy = (values: readonly string[]) => values.reduce<Record<string, number>>((m, v) => ({ ...m, [v]: (m[v] ?? 0) + 1 }), {});

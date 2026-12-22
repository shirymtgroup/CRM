// Replays the lead score of the old app next to the new one, on every lead card of an old SQLite file
// (docs/REWRITE_PLAN.md, section 9, guard 3: "Replay on real data").
//
// Old side: the old server's own scoreOpportunity(), run against the old file opened read-only. Nothing is re-implemented.
// New side: the old file is copied into a throwaway in-process Postgres by the real import (tools/import-legacy), so the
// rows are mapped exactly as the import maps them; computeScore() then reads the new rows.
//
// Where a score differs, the old code is run once more on an in-memory copy of the old rows with the deliberate changes
// of the rewrite (EXCEPTIONS) applied. A lead whose score then matches is "explained" and named with its exceptions;
// anything else is a difference. Reads only: the old file is opened read-only, the copies live in memory.
import { DatabaseSync } from 'node:sqlite';
// The old server is plain JavaScript without type declarations.
import { scoreOpportunity, servicesMap } from '../../../server/src/research/scoring.js';
import { computeScore, normalizeDomain } from '../../../packages/domain/src/index.ts';
import type { OfferingStatus, ScoredCard, ScoredFact, ScoredPerson } from '../../../packages/domain/src/index.ts';
import { buildImport } from '../../import-legacy/src/buildImport.ts';
import { createDatabase } from '../../../supabase/tests/helpers.mjs';

type Row = Record<string, unknown>;

/** The level renamed with mandates -> search templates (docs/REWRITE_PLAN.md section 5). Same 8 points. Always applied. */
export const RENAMED_LEVEL = { part: 'service', from: 'other_mandate', to: 'other_template' } as const;

/**
 * Deliberate changes of the rewrite that can change a score. Each is a change to the old rows, made on an in-memory copy
 * before the old code runs again, and each has its own test.
 */
export const EXCEPTIONS = {
  /**
   * docs/SCHEMA_SIMPLIFICATION.md section 4 ("Suggested contacts are contacts with a status"; confirming is a status
   * change, not a copy) and tools/import-legacy: a suggestion confirmed onto a contact adds no second person. It counts
   * with that contact's e-mail, LinkedIn and creation time, and for the one lead the contact is linked to (the import
   * links it to the last suggestion carried onto it). A suggestion confirmed onto a contact deleted since is dismissed.
   */
  confirmedSuggestionIsItsContact: 'A confirmed suggestion counts as its contact (docs/SCHEMA_SIMPLIFICATION.md section 4)',
  /**
   * tools/import-legacy (isoTime) and Postgres timestamptz: old times written without a zone are UTC. The old code read
   * them as the server's local time.
   */
  timesWithoutZoneAreUtc: 'Old times without a zone are UTC (tools/import-legacy)',
  /** The evidence date is a `date` in the new schema (the old schema documented YYYY-MM-DD): a time part is dropped. */
  evidenceDateIsADate: 'The evidence date is a date without a time (supabase/migrations, leads.evidence_date)',
} as const;
export type ExceptionName = keyof typeof EXCEPTIONS;

/** The numbers and levels of one score, flattened so two scores can be compared field by field. */
export type Comparable = Record<string, string | number | boolean>;
export type Outcome = Comparable | { error: string };

export interface LeadComparison {
  leadId: number;
  old: Outcome;
  new: Outcome;
  /** Field names whose values differ. */
  differences: string[];
}

export interface ParityReport {
  now: string;
  compared: number;
  identical: number;
  /** Leads whose old score equals the new one only with the named exceptions applied. */
  explained: (LeadComparison & { exceptions: ExceptionName[] })[];
  different: LeadComparison[];
  /** Leads whose offering level was renamed (counted as identical). */
  renamed: number[];
  /** Old cards without a lead after the import, and leads without an old card (made by hand from a deal). */
  onlyOld: number[];
  onlyNew: number[];
}

interface ScoreLike {
  total: number;
  tier: string;
  deduction: number;
  has_trigger: boolean;
  parts: Record<string, { level: string; points: number; factor?: number }>;
}

const PART_NAMES = ['subsector', 'trigger', 'decision_maker', 'service', 'evidence'];

/** Flattens a score (old or new) into comparable fields. */
export function comparable(score: ScoreLike): Comparable {
  const fields: Comparable = { total: score.total, tier: score.tier, deduction: score.deduction, has_trigger: score.has_trigger };
  for (const name of PART_NAMES) {
    const part = score.parts[name];
    if (part === undefined) throw new Error(`The score has no part ${name}.`);
    fields[`${name}.level`] = part.level;
    fields[`${name}.points`] = part.points;
    if (part.factor !== undefined) fields[`${name}.factor`] = part.factor;
  }
  return fields;
}

/** The old result in the new words (RENAMED_LEVEL). */
export function oldInNewWords(score: ScoreLike): Comparable {
  const fields = comparable(score);
  const key = `${RENAMED_LEVEL.part}.level`;
  if (fields[key] === RENAMED_LEVEL.from) fields[key] = RENAMED_LEVEL.to;
  return fields;
}

export function differencesOf(a: Outcome, b: Outcome): string[] {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys.filter((key) => (a as Comparable)[key] !== (b as Comparable)[key]);
}

const attempt = (work: () => Comparable): Outcome => {
  try {
    return work();
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};

/** Runs the old server's scoreOpportunity() on every card of an open old database. */
function scoreAll(db: DatabaseSync, now: Date): Map<number, Outcome> {
  const services = servicesMap(db);
  const cards = db.prepare('select * from opportunities order by id').all() as Row[];
  return new Map(cards.map((card) => [Number(card.id), attempt(() => oldInNewWords(scoreOpportunity(db, card, services, now)))]));
}

/** Old scores of every card, by card id, from the old server code itself on the old file opened read-only. */
export function oldScores(sqlitePath: string, now: Date): Map<number, Outcome> {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    return scoreAll(db, now);
  } finally {
    db.close();
  }
}

/** The tables the old score reads. */
const SCORED_TABLES = ['opportunities', 'companies', 'mandate_versions', 'services', 'facts', 'sources', 'contact_proposals', 'contacts'];
const ZONELESS = /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d(\.\d+)?)?$/;

/**
 * An in-memory copy of the tables the old score reads, with EXCEPTIONS applied. Returns the copy and, per lead, the
 * exceptions that changed one of its rows.
 */
export function oldRowsInNewModel(sqlitePath: string): { db: DatabaseSync; touched: Map<number, Set<ExceptionName>> } {
  const source = new DatabaseSync(sqlitePath, { readOnly: true });
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  for (const table of SCORED_TABLES) {
    const { sql } = source.prepare("select sql from sqlite_master where type = 'table' and name = ?").get(table) as { sql: string };
    db.exec(sql);
    const rows = source.prepare(`select * from ${table}`).all() as Row[];
    const [first] = rows;
    if (first === undefined) continue;
    const columns = Object.keys(first);
    const insert = db.prepare(`insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`);
    for (const row of rows) insert.run(...(columns.map((column) => row[column]) as (string | number | null)[]));
  }
  source.close();

  const touched = new Map<number, Set<ExceptionName>>();
  const touch = (leadId: unknown, name: ExceptionName) => touched.set(Number(leadId), (touched.get(Number(leadId)) ?? new Set()).add(name));
  const leadsOfCompany = (companyId: unknown) =>
    (db.prepare('select id from opportunities where company_id = ?').all(companyId as number) as Row[]).map((row) => row.id);

  // Old times without a zone are UTC.
  const utc = (value: string) => `${value.replace(' ', 'T')}Z`;
  for (const row of db.prepare('select id, company_id, created_at, verified_at from contacts').all() as Row[]) {
    const created = typeof row.created_at === 'string' && ZONELESS.test(row.created_at);
    const verified = typeof row.verified_at === 'string' && ZONELESS.test(row.verified_at);
    if (!created && !verified) continue;
    db.prepare('update contacts set created_at = ?, verified_at = ? where id = ?').run(
      created ? utc(String(row.created_at)) : row.created_at as string, verified ? utc(String(row.verified_at)) : row.verified_at as string | null, row.id as number);
    for (const lead of leadsOfCompany(row.company_id)) touch(lead, 'timesWithoutZoneAreUtc');
  }
  for (const row of db.prepare('select id, opportunity_id, created_at from contact_proposals').all() as Row[]) {
    if (typeof row.created_at !== 'string' || !ZONELESS.test(row.created_at)) continue;
    db.prepare('update contact_proposals set created_at = ? where id = ?').run(utc(row.created_at), row.id as number);
    touch(row.opportunity_id, 'timesWithoutZoneAreUtc');
  }

  // A confirmed suggestion counts as its contact (the import keeps the last suggestion carried onto a contact).
  const proposals = db.prepare("select * from contact_proposals where status = 'confirmed' order by id").all() as Row[];
  const winner = new Map<number, number>();
  for (const row of proposals) if (row.contact_id !== null) winner.set(Number(row.contact_id), Number(row.id));
  for (const row of proposals) {
    const contact = row.contact_id === null ? undefined
      : db.prepare('select email, linkedin_url, created_at from contacts where id = ?').get(row.contact_id as number) as Row | undefined;
    const before = JSON.stringify([row.status, row.email, row.linkedin_url, row.created_at]);
    if (!contact || winner.get(Number(row.contact_id)) !== Number(row.id)) {
      db.prepare("update contact_proposals set status = 'dismissed' where id = ?").run(row.id as number);
    } else {
      db.prepare('update contact_proposals set email = ?, linkedin_url = ?, created_at = ? where id = ?')
        .run(contact.email as string | null, contact.linkedin_url as string | null, contact.created_at as string, row.id as number);
    }
    const after = db.prepare('select status, email, linkedin_url, created_at from contact_proposals where id = ?').get(row.id as number) as Row;
    if (JSON.stringify([after.status, after.email, after.linkedin_url, after.created_at]) !== before) touch(row.opportunity_id, 'confirmedSuggestionIsItsContact');
  }

  // The evidence date is a date.
  for (const row of db.prepare('select id from opportunities where length(evidence_date) > 10').all() as Row[]) touch(row.id, 'evidenceDateIsADate');
  db.exec('update opportunities set evidence_date = substr(evidence_date, 1, 10) where length(evidence_date) > 10');

  return { db, touched };
}

/** A Postgres time as the ISO text the score expects (UTC). */
const isoOf = (value: unknown): string | null =>
  value === null || value === undefined ? null : value instanceof Date ? value.toISOString() : String(value);

interface Queryable { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }

/**
 * People who count for decision-maker access to a lead, in the new model (R-SCO-06):
 * - contacts suggested for this lead (status suggested, or confirmed from a suggestion: `lead_id` is the lead), counted
 *   as verified on the day they were added, phone ignored, as the old app counted its suggestions;
 * - the company's confirmed contacts that are verified, have a verification date and have not opted out.
 */
export async function peopleOfLead(db: Queryable, leadId: number, companyId: number): Promise<ScoredPerson[]> {
  const { rows } = await db.query(`
    select status, email, linkedin_url, null as phone, created_at as verified_at
      from public.contacts where lead_id = $1 and status <> 'dismissed'
    union all
    select status, email, linkedin_url, phone, verified_at
      from public.contacts where company_id = $2 and status = 'confirmed' and verified and verified_at is not null and opted_out_at is null`,
  [leadId, companyId]);
  return (rows as Row[]).map((row) => ({
    status: String(row.status), email: row.email as string | null, linkedin_url: row.linkedin_url as string | null,
    phone: row.phone as string | null, verified_at: isoOf(row.verified_at),
  }));
}

/** New scores of every lead that came from a card, by lead id, from computeScore over the imported rows. */
export async function newScores(db: Queryable, now: Date): Promise<Map<number, Outcome>> {
  const offerings = new Map((await db.query('select code, status from public.offerings')).rows
    .map((row) => [String((row as Row).code), { status: (row as Row).status as OfferingStatus }]));
  const leads = (await db.query(`
    select l.id, l.company_id, l.trigger_kind, l.trigger_live, l.evidence_date::text as evidence_date, l.subsector_fit,
           l.service_code, l.flags, c.website, coalesce(v.service_codes, '[]'::jsonb) as service_codes
      from public.leads l join public.companies c on c.id = l.company_id
      left join public.search_template_versions v on v.id = l.search_template_version_id
     where l.origin = 'research' order by l.id`)).rows as Row[];
  const scores = new Map<number, Outcome>();
  for (const lead of leads) {
    const facts = (await db.query(`select f.field, s.url from public.evidence_facts f join public.evidence_sources s on s.id = f.source_id
      where f.company_id = $1`, [lead.company_id])).rows as ScoredFact[];
    const people = await peopleOfLead(db, Number(lead.id), Number(lead.company_id));
    const card: ScoredCard = {
      trigger_kind: lead.trigger_kind as ScoredCard['trigger_kind'], trigger_live: lead.trigger_live as boolean | null,
      evidence_date: String(lead.evidence_date), subsector_fit: lead.subsector_fit as ScoredCard['subsector_fit'],
      service_code: lead.service_code as string | null, flags: lead.flags as string[],
    };
    scores.set(Number(lead.id), attempt(() => comparable(computeScore({
      card, people, facts, now, offeringsByCode: offerings,
      companyDomain: normalizeDomain(lead.website as string | null), templateServiceCodes: lead.service_codes as string[],
    }))));
  }
  return scores;
}

/** Copies the old file into a fresh in-memory Postgres with the real import (old users get placeholder addresses). */
export async function importedCopy(sqlitePath: string) {
  const old = new DatabaseSync(sqlitePath, { readOnly: true });
  const users = old.prepare('select username from users').all() as { username: string }[];
  old.close();
  const emails = Object.fromEntries(users.map((user) => [user.username, `${user.username}@parity.invalid`]));
  const db = await createDatabase();
  await db.exec(buildImport(sqlitePath, { emails }).sql);
  return db;
}

export async function checkParity(sqlitePath: string, now = new Date()): Promise<ParityReport> {
  const strict = oldScores(sqlitePath, now);
  const pg = await importedCopy(sqlitePath);
  const after = await newScores(pg, now);
  await pg.close();
  const report: ParityReport = {
    now: now.toISOString(), compared: 0, identical: 0, explained: [], different: [], renamed: [], onlyOld: [], onlyNew: [],
  };
  let adjusted: { scores: Map<number, Outcome>; touched: Map<number, Set<ExceptionName>> } | undefined;
  for (const [leadId, old] of strict) {
    const fresh = after.get(leadId);
    if (!fresh) { report.onlyOld.push(leadId); continue; }
    report.compared += 1;
    if ((fresh as Comparable)[`${RENAMED_LEVEL.part}.level`] === RENAMED_LEVEL.to) report.renamed.push(leadId);
    const differences = differencesOf(old, fresh);
    if (differences.length === 0) { report.identical += 1; continue; }
    if (!adjusted) {
      const { db, touched } = oldRowsInNewModel(sqlitePath);
      adjusted = { scores: scoreAll(db, now), touched };
      db.close();
    }
    const exceptions = [...(adjusted.touched.get(leadId) ?? [])].sort();
    const again = adjusted.scores.get(leadId);
    if (exceptions.length > 0 && again && differencesOf(again, fresh).length === 0) {
      report.explained.push({ leadId, old, new: fresh, differences, exceptions });
    } else {
      report.different.push({ leadId, old, new: fresh, differences });
    }
  }
  report.onlyNew = [...after.keys()].filter((id) => !strict.has(id));
  return report;
}

/** True when every card was compared and every score is identical or explained by a named exception. */
export const passed = (report: ParityReport) => report.different.length === 0 && report.onlyOld.length === 0 && report.onlyNew.length === 0;

const partLine = (fields: Comparable) => PART_NAMES.map((name) => `${name} ${fields[`${name}.level`]}=${fields[`${name}.points`]}`).join(', ');
const sideLine = (side: string, fields: Outcome) => ('error' in fields
  ? `  ${side}: error ${fields.error}`
  : `  ${side}: total ${fields.total}, tier ${fields.tier}, deduction ${fields.deduction}, trigger factor ${fields['trigger.factor']}; ${partLine(fields)}`);

/** The summary printed by the CLI: counts, then each difference with totals, tiers and part numbers. Ids and numbers only. */
export function formatReport(report: ParityReport): string {
  const lines = [
    `Score parity at ${report.now}`,
    `Leads compared: ${report.compared}`,
    `Identical: ${report.identical}${report.renamed.length > 0 ? ` (offering level ${RENAMED_LEVEL.from} -> ${RENAMED_LEVEL.to} on ${report.renamed.length})` : ''}`,
    `Explained by a deliberate change: ${report.explained.length}`,
    `Different: ${report.different.length}`,
  ];
  if (report.onlyOld.length > 0) lines.push(`Old cards with no lead after the import: ${report.onlyOld.join(', ')}`);
  if (report.onlyNew.length > 0) lines.push(`Leads with no old card: ${report.onlyNew.join(', ')}`);
  for (const item of report.explained) {
    lines.push('', `Lead ${item.leadId}: explained by ${item.exceptions.map((name) => `${name} (${EXCEPTIONS[name]})`).join('; ')}`,
      `  differs in ${item.differences.join(', ')}`, sideLine('old', item.old), sideLine('new', item.new));
  }
  for (const item of report.different) {
    lines.push('', `Lead ${item.leadId}: DIFFERENT in ${item.differences.join(', ')}`, sideLine('old', item.old), sideLine('new', item.new));
  }
  return lines.join('\n');
}

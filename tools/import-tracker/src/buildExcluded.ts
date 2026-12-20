// The excluded companies onto the board: every company on the exclusion lists (kinds company and shepha) becomes a
// company marked "do not approach" (companies.reapproach = do_not_approach), so the board shows it under that label.
// Pure: reads a snapshot of the live tables, writes text. Nothing is sent anywhere.
//
// Several entries with one name key (the same company on both lists) are one company. A company that is not in the CRM
// is made (no lead, contact, activity or task); one that is gets do_not_approach when its reapproach is empty, and one
// marked otherwise is left alone and listed in the report. public.exclusions is never written by this SQL; the
// database's own trigger link_company_exclusion (migration 9) links an unlinked "company" entry to a company made with
// its name or domain, as it does for every new company.
//
// Run it after the funds part, on a snapshot taken after the funds SQL ran: then it sees the companies that part made.
// (Run on an older snapshot, a "new" company that exists by then is found by its name key and treated as existing.)
import { normalizeDomain, normalizeName, type BoardStatus } from '@ymt/domain';
import { NOTES_LIMIT, cleanWebsite, num, str, type Snapshot } from './buildImport.ts';
import { companyIndex, type CompanyExpectation, type PartResult } from './companyIndex.ts';
import { sqlComment } from './buildFunds.ts';
import { BLOCK_TAG, literal, timeLiteral } from './sql.ts';

type Row = Record<string, unknown>;

export interface ExcludedOptions {
  snapshot: Snapshot;
  /** The moment a new company is created at (ISO). Defaults to the snapshot's taken_at. */
  importedAt?: string;
  snapshotName?: string;
}

export const DISQUALIFICATION_LIMIT = 500;

/** One company of the exclusion lists: its entries (one name key), oldest first. */
export interface ExcludedGroup {
  nameKey: string;
  entries: Row[];
  /** The shepha entry's spelling when there is one (the oldest such), else the oldest entry's. */
  name: string;
  kinds: string[];
  reasons: string[];
  website: string | null;
}

/** The company and shepha entries grouped by name key, in the order of each group's oldest entry. */
export function excludedGroups(exclusions: readonly Row[]): ExcludedGroup[] {
  const entries = exclusions.filter((e) => e.kind === 'company' || e.kind === 'shepha').sort((a, b) => num(a.id) - num(b.id));
  const groups = new Map<string, Row[]>();
  for (const entry of entries) {
    const key = String(entry.name_key ?? normalizeName(String(entry.name)));
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups].map(([nameKey, group]) => {
    const named = group.find((e) => e.kind === 'shepha') ?? group[0]!;
    const reasons = [...new Set(group.map((e) => str(e.reason)?.replace(/\s+/g, ' ').trim() ?? '').filter((r) => r !== ''))];
    const domain = group.map((e) => str(e.domain)?.trim() ?? '').find((d) => d !== '') ?? null;
    return {
      nameKey, entries: group, name: String(named.name).trim(), reasons, website: domain === null ? null : cleanWebsite(domain),
      kinds: ['company', 'shepha'].filter((kind) => group.some((e) => e.kind === kind)),
    };
  });
}

/** original_disqualification: the distinct reasons, " · " between them, at most 500 characters. */
export const disqualificationOf = (group: Pick<ExcludedGroup, 'reasons'>) =>
  (group.reasons.length === 0 ? null : group.reasons.join(' · ').slice(0, DISQUALIFICATION_LIMIT));

/** The note a new company gets: which lists it is on, and why. */
export const exclusionNote = (group: Pick<ExcludedGroup, 'kinds' | 'reasons'>) =>
  `ברשימת ההחרגות (${group.kinds.join(', ')})${group.reasons.length ? `: ${group.reasons.join(' · ')}` : ''}`.slice(0, NOTES_LIMIT);

export interface ExcludedPlan {
  group: ExcludedGroup;
  companyId: number | null;
  leftOut: string | null;
  action: 'create' | 'tag' | 'already' | 'marked otherwise';
  /** For an existing company: its reapproach and board status in the snapshot. */
  current: { reapproach: string | null; board: BoardStatus } | null;
  fillsDisqualification: boolean;
}

export function buildExcluded(options: ExcludedOptions): PartResult & { plans: ExcludedPlan[] } {
  const { snapshot } = options;
  const importedAt = new Date(options.importedAt ?? snapshot.taken_at ?? '').toISOString();
  if (Number.isNaN(new Date(importedAt).getTime())) throw new Error('No import time: pass --at or a snapshot with taken_at.');
  const index = companyIndex(snapshot);
  const warnings: string[] = [];
  const plans: ExcludedPlan[] = [];
  const blocks: string[] = [];
  const used = new Map<number, string>();

  for (const group of excludedGroups(snapshot.exclusions)) {
    const label = `"${group.name}" (${group.entries.map((e) => `${e.kind} #${e.id}`).join(', ')})`;
    const warn = (text: string) => warnings.push(`${label}: ${text}`);
    const plan: ExcludedPlan = { group, companyId: null, leftOut: null, action: 'create', current: null, fillsDisqualification: false };
    plans.push(plan);
    const rawDomain = group.entries.map((e) => str(e.domain)?.trim() ?? '').find((d) => d !== '') ?? null;
    if (rawDomain !== null && group.website === null) warn(`the domain "${rawDomain}" is not a web address; no website.`);
    if (group.nameKey === '') { plan.leftOut = 'the name has no letters or digits'; warn(`left out: ${plan.leftOut}.`); continue; }
    if (group.name.length > 200) { plan.leftOut = 'the name is longer than 200 characters'; warn(`left out: ${plan.leftOut}.`); continue; }
    if (normalizeName(group.name) !== group.nameKey) warn(`the name's key "${normalizeName(group.name)}" differs from the entry's "${group.nameKey}"; both are looked for.`);

    // ---- which company: an entry's link, else the name key, else the website domain (as the companies part matches)
    const linked = [...new Set(group.entries.filter((e) => e.company_id !== null && e.company_id !== undefined).map((e) => num(e.company_id)))]
      .filter((id) => index.companyById.has(id));
    const byName = index.match(group.nameKey, normalizeDomain(group.website));
    const candidates = linked.length > 0 ? linked : byName;
    if (candidates.length > 1) {
      plan.leftOut = `matches more than one CRM company (${candidates.map((id) => `#${id} ${index.companyById.get(id)?.name}`).join(', ')})`;
      warn(`left out: ${plan.leftOut}.`);
      continue;
    }
    const companyId = candidates[0] ?? null;
    if (companyId !== null && used.has(companyId)) {
      plan.leftOut = `matches the same CRM company (#${companyId}) as ${used.get(companyId)}`;
      warn(`left out: ${plan.leftOut}.`);
      continue;
    }
    if (companyId !== null) used.set(companyId, label);
    if (companyId !== null && linked.length === 0 && !index.hasKey(companyId, group.nameKey)) {
      warn(`matched to CRM company #${companyId} "${index.companyById.get(companyId)!.name}" by its website only (the names differ).`);
    }
    plan.companyId = companyId;
    const disqualification = disqualificationOf(group);
    if (group.reasons.join(' · ').length > DISQUALIFICATION_LIMIT) warn(`the reasons are longer than ${DISQUALIFICATION_LIMIT} characters; the original disqualification is cut.`);

    if (companyId !== null) {
      const company = index.companyById.get(companyId)!;
      const reapproach = str(company.reapproach);
      plan.current = { reapproach, board: index.boardOf(companyId) };
      plan.action = reapproach === null ? 'tag' : reapproach === 'do_not_approach' ? 'already' : 'marked otherwise';
      plan.fillsDisqualification = plan.action === 'tag' && disqualification !== null
        && (str(company.original_disqualification)?.trim() ?? '') === '';
    }
    if (plan.action === 'marked otherwise' || plan.action === 'already') continue;

    const tagSql = `
  update public.companies set reapproach = 'do_not_approach' where id = v_company and reapproach is null;${disqualification === null ? '' : `
  update public.companies set original_disqualification = ${literal(disqualification)}
  where id = v_company and nullif(btrim(original_disqualification), '') is null and reapproach = 'do_not_approach';`}`;
    // (A company marked do_not_approach before this part is not written: already there, nothing to do.)
    const companySql = companyId !== null ? `
  v_company := ${companyId};
  if not exists (select 1 from public.companies c where c.id = v_company) then
    raise exception 'Company % of the snapshot is not in the database any more (exclusion entry ${num(group.entries[0]!.id)}).', v_company;
  end if;` : `
  -- A new company, found again by its name key when the SQL runs a second time (or when the company exists by then).
  select c.id into v_company from public.companies c
  where private.name_key(${literal(group.name)}) = any(c.name_keys) or ${literal(group.nameKey)} = any(c.name_keys) order by c.id limit 1;
  if v_company is null then
    insert into public.companies (name, industry, country, website, description, notes, origin, reapproach, original_disqualification, created_at)
    values (${literal(group.name)}, 'unknown', 'Israel', ${literal(group.website)}, null, ${literal(exclusionNote(group))}, 'manual', 'do_not_approach',
            ${literal(disqualification)}, v_imported_at)
    returning id into v_company;
  end if;`;
    blocks.push(`-- Exclusion ${sqlComment(label)}: ${companyId === null ? 'new company' : `company #${companyId}`}, do not approach
do ${BLOCK_TAG}
declare
  v_imported_at constant timestamptz := ${timeLiteral(importedAt)};
  v_company bigint;
begin${companySql}${tagSql}
end ${BLOCK_TAG};`);
  }

  const kept = plans.filter((p) => p.leftOut === null);
  const count = (action: ExcludedPlan['action']) => kept.filter((p) => p.action === action).length;
  const totals = {
    entries: plans.reduce((n, p) => n + p.group.entries.length, 0),
    companies: plans.length,
    newCompanies: count('create'),
    tagged: count('tag'),
    alreadyDoNotApproach: count('already'),
    markedOtherwise: count('marked otherwise'),
    disqualificationsFilled: kept.filter((p) => p.fillsDisqualification).length,
    leftOut: plans.length - kept.length,
  };
  const expectations: CompanyExpectation[] = kept.map((p) => ({
    label: `Exclusion "${p.group.name}"`, companyId: p.companyId, nameKey: p.group.nameKey,
    board: p.current?.board ?? 'no_lead',
    reapproach: p.action === 'marked otherwise' ? p.current!.reapproach : 'do_not_approach',
  }));

  const header = [
    '-- Excluded companies onto the board, generated by tools/import-tracker (--part excluded). Review it, then run it once as the database owner.',
    `-- Source: the exclusion lists (kinds company and shepha) of ${options.snapshotName ?? 'the snapshot'}${snapshot.taken_at ? ` taken ${snapshot.taken_at}` : ''}.`,
    `-- Import time (a new company's created_at): ${importedAt}`,
    `-- Entries ${totals.entries} in ${totals.companies} companies: new ${totals.newCompanies}, tagged ${totals.tagged}, already do not approach ${totals.alreadyDoNotApproach}, marked otherwise ${totals.markedOtherwise} (left alone), left out ${totals.leftOut}.`,
    '-- No lead, contact, activity or task. public.exclusions is not written (its link trigger may link an entry to a new company).',
    '-- One transaction. Safe to run again: a second run changes nothing and adds nothing.',
  ].join('\n');
  const sql = [header, 'begin;', ...blocks, 'commit;', ''].join('\n\n');
  const report = excludedReport({ plans, totals, warnings, importedAt, snapshotName: options.snapshotName });
  return {
    part: 'excluded', sql, report, totals, warnings, importedAt, expectations, plans,
    added: { companies: totals.newCompanies, leads: 0, contacts: 0, activities: 0, tasks: 0 }, contactsFilled: 0,
  };
}

function excludedReport(input: { plans: ExcludedPlan[]; totals: Record<string, number>; warnings: string[]; importedAt: string; snapshotName?: string }): string {
  const { plans, totals: t, warnings } = input;
  const otherwise = plans.filter((p) => p.leftOut === null && p.action === 'marked otherwise');
  const lines = [
    '# Excluded companies onto the board',
    '',
    `Source: the exclusion lists of ${input.snapshotName ?? 'the snapshot'} · import time ${input.importedAt}`,
    '',
    '## Totals',
    '',
    `- Entries (company and shepha): ${t.entries}`,
    `- Companies (one per name key): ${t.companies}`,
    `- New companies, marked do not approach: ${t.newCompanies}`,
    `- Existing companies tagged do not approach (reapproach was empty): ${t.tagged}`,
    `- Already do not approach: ${t.alreadyDoNotApproach}`,
    `- Original disqualification filled in (was empty): ${t.disqualificationsFilled}`,
    `- Excluded, but marked otherwise (left alone): ${t.markedOtherwise}`,
    `- Left out: ${t.leftOut}`,
    '',
    '## Excluded, but marked otherwise',
    '',
    ...(otherwise.length === 0 ? ['None.'] : otherwise.map((p) =>
      `- ${p.group.name} · company #${p.companyId} · reapproach ${p.current!.reapproach} · board ${p.current!.board} · lists: ${p.group.kinds.join(', ')}${p.group.reasons.length ? ` (${p.group.reasons.join(' · ')})` : ''}`)),
    '',
    '## Companies',
    '',
  ];
  for (const plan of plans) {
    const what = plan.leftOut !== null ? `left out: ${plan.leftOut}`
      : plan.action === 'create' ? `new company${plan.group.website ? ` (${plan.group.website})` : ''}`
        : plan.action === 'tag' ? `company #${plan.companyId} tagged do not approach${plan.fillsDisqualification ? ', original disqualification filled in' : ''} (board ${plan.current!.board})`
          : plan.action === 'already' ? `company #${plan.companyId} already do not approach, no change`
            : `company #${plan.companyId} marked ${plan.current!.reapproach}, left alone`;
    lines.push(`- ${plan.group.name} · ${plan.group.kinds.join(' + ')} (${plan.group.entries.length} ${plan.group.entries.length === 1 ? 'entry' : 'entries'}): ${what}`);
  }
  lines.push('', `## Warnings (${warnings.length})`, '', ...(warnings.length ? warnings.map((w) => `- ${w}`) : ['None.']), '');
  return lines.join('\n');
}

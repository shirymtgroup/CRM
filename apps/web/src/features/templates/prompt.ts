// "The prompt to give your agent": the search runs in the person's own Claude, connected to the CRM (step 4 of the
// rewrite), not in the app. The short prompt is what to paste into Claude; the export is the whole template as a
// Markdown file, to read or to give an agent that has no access to the CRM yet. Both are in English, the language the
// agent's instructions are written in. Nothing here runs or stores anything.

import type { Criteria } from './criteria.ts';

export interface PromptTemplate {
  code: string;
  name: string;
  default_batch: number;
  freshness_days: number;
}

/** What to paste into Claude to run one search of the template. */
export function agentPrompt(template: PromptTemplate): string {
  return `Run the YMT search template ${template.code} ("${template.name}") with the YMT CRM tools: start a search session for `
    + `${template.default_batch} companies, check each candidate with the CRM before you submit it, submit every lead that fits with its `
    + 'evidence, record each company you leave out with the reason, and finish the session with a short summary.';
}

const list = (items: readonly string[]): string => (items.length === 0 ? '–' : items.map((item) => `- ${item}`).join('\n'));
const range = (min: number | null, max: number | null): string => {
  if (min === null && max === null) return 'any';
  return `${min ?? 0} to ${max ?? 'no limit'}`;
};

export interface PromptExportInput {
  template: PromptTemplate & { status: string; default_deal_model: string | null; owner: string | null };
  version: number;
  criteria: Criteria;
  /** Offering code → name, for the codes of the criteria. */
  offerings: ReadonlyMap<string, string>;
}

/** The template as one Markdown file: settings, the prompt, then every criterion as the agent receives it. */
export function promptMarkdown({ template, version, criteria, offerings }: PromptExportInput): string {
  const services = criteria.service_codes.map((code) => (offerings.has(code) ? `${code} – ${offerings.get(code) ?? ''}` : code));
  return [
    `# ${template.code} · ${template.name}`,
    '',
    `Version ${version} · ${template.status} · owner: ${template.owner ?? 'none'} · ${template.default_batch} companies per session · `
      + `sources at most ${template.freshness_days} days old · deal model: ${template.default_deal_model ?? 'retainer'}`,
    '',
    '## The prompt',
    '',
    agentPrompt(template),
    '',
    '## What to look for',
    '',
    `Target countries:\n${list(criteria.target_countries)}`,
    '',
    `Need types:\n${list([...criteria.need_types, ...criteria.extra_needs])}`,
    '',
    `Accept rule:\n${criteria.accept_rule}`,
    '',
    `False positives (do not suggest):\n${list(criteria.false_positives)}`,
    '',
    '## Which companies',
    '',
    `Preferred employees: ${range(criteria.employees_min, criteria.employees_max)}`,
    `Preferred revenue (USD): ${range(criteria.revenue_min_usd, criteria.revenue_max_usd)}`,
    `Revenue floor (USD): ${criteria.revenue_floor_usd ?? 'none'}`,
    '',
    `Sectors:\n${criteria.sectors.length === 0 && criteria.extra_sectors.length === 0 ? 'any' : list([...criteria.sectors, ...criteria.extra_sectors])}`,
    '',
    '## How to search',
    '',
    `Search terms:\n${list(criteria.search_terms)}`,
    '',
    `Leave out:\n${list(criteria.exclusions)}`,
    '',
    `Instructions:\n${criteria.instructions === '' ? '–' : criteria.instructions}`,
    '',
    '## What YMT offers',
    '',
    `Proposed service: ${criteria.proposed_service}`,
    '',
    `Offerings:\n${list(services)}`,
    '',
  ].join('\n');
}

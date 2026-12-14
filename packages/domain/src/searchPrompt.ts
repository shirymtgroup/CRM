// "The prompt to give your agent": a search runs in the person's own Claude, connected to the CRM through the MCP
// server (docs/AGENT_ACCESS.md), not in the app. One builder for both places the text appears, so they never drift:
//  * the web app's template page (copy the short prompt, export the whole template as Markdown), and
//  * the MCP server, which offers every active template to Claude as a ready-made prompt with the same Markdown.
// Both are in English, the language the agent's instructions are written in. Nothing here runs or stores anything.

/** The settings of a search template the prompt names. */
export interface PromptTemplate {
  code: string;
  name: string;
  default_batch: number;
  freshness_days: number;
}

/** The criteria of one template version, as stored (search_template_versions). */
export interface SearchCriteria {
  target_countries: readonly string[];
  need_types: readonly string[];
  extra_needs: readonly string[];
  accept_rule: string;
  false_positives: readonly string[];
  employees_min: number | null;
  employees_max: number | null;
  revenue_min_usd: number | null;
  revenue_max_usd: number | null;
  revenue_floor_usd: number | null;
  sectors: readonly string[];
  extra_sectors: readonly string[];
  search_terms: readonly string[];
  exclusions: readonly string[];
  proposed_service: string;
  service_codes: readonly string[];
  instructions: string;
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
  criteria: SearchCriteria;
  /** Offering code → name, for the codes of the criteria. */
  offerings: ReadonlyMap<string, string>;
}

/** The template as one Markdown text: settings, the prompt, then every criterion as the agent receives it. */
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

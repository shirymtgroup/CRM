// Every read of the reports. The pipeline report reads the leads themselves and works its figures out in pipeline.ts.
// The research report is one database function, research_metrics (rules R-VIEW-03 and
// R-VIEW-04): one row per search template, plus a row without a template when it has reviewed or pending leads or
// skip reasons. The query key starts with "leads", the table it mostly counts; sessions and templates refresh it
// through ALSO_REFRESH.

import { queryOptions } from '@tanstack/react-query';
import { LEAD_STAGES, companyKindOf, type CompanyKind } from '@ymt/domain';
import { todayUtc } from '@/shared/lib/days.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { readAll, unwrap } from '@/shared/supabase/index.ts';
import type { Json } from '@/shared/supabase/index.ts';
import type { PipelineLead } from './pipeline.ts';

/** A range of whole UTC days, both included, as YYYY-MM-DD. */
export interface DayRange {
  from: string;
  to: string;
}

/** Review time per template version. */
export interface VersionReview {
  version: number;
  reviewed: number;
  avg_review_seconds: number | null;
}

export interface TemplateMetrics {
  /** Null on the row of leads without a template. */
  search_template_id: number | null;
  code: string | null;
  name: string | null;
  owner_id: string | null;
  sessions: number;
  companies_checked: number;
  candidates_found: number;
  leads_created: number;
  duplicates: number;
  filtered: number;
  /** Skipped companies by skip reason. */
  skip_reasons: Record<string, number>;
  reviewed: number;
  accepted: number;
  rejected: number;
  verify: number;
  deferred: number;
  /** accepted ÷ reviewed, 0 to 1; null when nothing was reviewed. */
  acceptance_rate: number | null;
  wrong_market: number;
  reject_reasons: Record<string, number>;
  avg_review_seconds: number | null;
  median_review_seconds: number | null;
  review_by_version: VersionReview[];
  /** Waiting for review now (not limited to the range). */
  pending: number;
  contacts_decided: number;
  contacts_wrong: number;
}

/** A jsonb object of counts ({ "reason": 3 }); anything else in it is left out. */
export function countsOf(value: Json): Record<string, number> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const counts: Record<string, number> = {};
  for (const [key, count] of Object.entries(value)) if (typeof count === 'number') counts[key] = count;
  return counts;
}

function versionsOf(value: Json): VersionReview[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [];
    const { version, reviewed, avg_review_seconds: seconds } = item;
    if (typeof version !== 'number' || typeof reviewed !== 'number') return [];
    return [{ version, reviewed, avg_review_seconds: typeof seconds === 'number' ? seconds : null }];
  });
}

/** A count that may come back as text (numeric columns) or null. */
const numberOrNull = (value: unknown): number | null => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
};

/** The research figures per template for a range of days; without a range the database takes the last 30 days. */
export function researchMetricsQuery(range: DayRange | null = null) {
  return queryOptions({
    queryKey: ['leads', 'metrics', range],
    queryFn: async (): Promise<TemplateMetrics[]> => {
      const rows = unwrap(await supabase.rpc('research_metrics', range === null ? {} : { p_from: range.from, p_to: range.to }));
      return rows.map((row) => ({
        ...row,
        search_template_id: numberOrNull(row.search_template_id),
        code: row.code ?? null,
        name: row.name ?? null,
        owner_id: row.owner_id ?? null,
        skip_reasons: countsOf(row.skip_reasons),
        reject_reasons: countsOf(row.reject_reasons),
        review_by_version: versionsOf(row.review_by_version),
        acceptance_rate: numberOrNull(row.acceptance_rate),
        avg_review_seconds: numberOrNull(row.avg_review_seconds),
        median_review_seconds: numberOrNull(row.median_review_seconds),
      }));
    },
  });
}

/** Since the first day anything could have been recorded: the template list and page show their whole history. */
export const ALL_TIME_FROM = '2020-01-01';

export const PERIODS = ['month', 'quarter', 'year', 'custom'] as const;
export type Period = (typeof PERIODS)[number];

/** The days of a period, ending today: this month, the last 90 days, this year. */
export function periodRange(period: Exclude<Period, 'custom'>, now: Date = new Date()): DayRange {
  const to = todayUtc(now);
  if (period === 'month') return { from: `${to.slice(0, 8)}01`, to };
  if (period === 'year') return { from: `${to.slice(0, 4)}-01-01`, to };
  return { from: todayUtc(new Date(now.getTime() - 89 * 86_400_000)), to };
}

/** The most common key of a counts object, or null when it is empty. */
export function topReason(counts: Record<string, number>): string | null {
  let best: string | null = null;
  let most = 0;
  for (const [key, count] of Object.entries(counts)) {
    if (count > most) {
      best = key;
      most = count;
    }
  }
  return best;
}

export const sumOf = (counts: Record<string, number>): number => Object.values(counts).reduce((sum, count) => sum + count, 0);

// ---------------------------------------------------------------- outreach

export interface OutreachReportRow {
  owner_id: string | null;
  owner_name: string | null;
  search_template_id: number | null;
  template_code: string | null;
  /** Leads with a message sent in the range. */
  approached: number;
  messages_sent: number;
  first_approaches_sent: number;
  followups_sent: number;
  sent_email: number;
  sent_linkedin: number;
  sent_whatsapp: number;
  replied: number;
  meetings: number;
  positive: number;
  negative: number;
  no_answer: number;
  waiting: number;
  won: number;
  /** Lost leads closed in the range, by close reason. */
  close_reasons: Record<string, number>;
  /** (positive + negative) ÷ approached in whole percent; null when nothing was sent. */
  response_rate: number | null;
  /** Waiting now, whatever the range. */
  drafts_waiting: number;
  drafts_rejected: number;
}

/**
 * The outreach report per lead owner and search template (rules R-VIEW-05, R-VIEW-06), one database function. The key
 * starts with "drafts", the table it mostly counts; leads, meetings and companies refresh it through ALSO_REFRESH.
 */
export function outreachReportQuery(range: DayRange, kind: CompanyKind | null = null) {
  return queryOptions({
    queryKey: ['drafts', 'report', range, kind],
    queryFn: async (): Promise<OutreachReportRow[]> => {
      const rows = unwrap(await supabase.rpc('outreach_report', { p_from: range.from, p_to: range.to, ...(kind === null ? {} : { p_kind: kind }) }));
      return rows.map((row) => ({
        ...row,
        owner_id: row.owner_id ?? null,
        owner_name: row.owner_name ?? null,
        search_template_id: numberOrNull(row.search_template_id),
        template_code: row.template_code ?? null,
        close_reasons: countsOf(row.close_reasons),
        response_rate: numberOrNull(row.response_rate),
      }));
    },
  });
}

// ---------------------------------------------------------------- pipeline

const PIPELINE_COLUMNS = `id, business_need, status, stage, owner_id, target_country, deal_model, expected_value_usd, actual_revenue_usd,
  created_at, decided_at, closed_at, last_activity_at, owner:profiles!leads_owner_id_fkey(display_name),
  company:companies!inner(name, kind, industry, excluded:exclusions(id, kind))`;

/** The leads that are open, won or lost. An open lead of an excluded company is left out, as on the Lead flow (rule R-EXC-05). */
export function pipelineLeadsQuery() {
  return queryOptions({
    queryKey: ['leads', 'pipeline'],
    queryFn: async (): Promise<PipelineLead[]> => {
      const rows = await readAll((from, to) => supabase.from('leads').select(PIPELINE_COLUMNS)
        .in('status', ['open', 'won', 'lost']).eq('company.excluded.kind', 'company').order('id').range(from, to));
      return rows.flatMap((row): PipelineLead[] => {
        const status = row.status === 'won' || row.status === 'lost' ? row.status : 'open';
        if (status === 'open' && row.company.excluded.length > 0) return [];
        const started = row.decided_at ?? row.created_at;
        return [{
          id: row.id, company_name: row.company.name, kind: companyKindOf(row.company.kind), business_need: row.business_need, status, stage: LEAD_STAGES.find((stage) => stage === row.stage) ?? null,
          owner_id: row.owner_id, owner_name: row.owner?.display_name ?? null, country: row.target_country, industry: row.company.industry,
          deal_model: row.deal_model, expected_usd: Number(row.expected_value_usd), revenue_usd: Number(row.actual_revenue_usd),
          started_at: started, closed_at: row.closed_at, last_activity_at: row.last_activity_at ?? started,
        }];
      });
    },
  });
}

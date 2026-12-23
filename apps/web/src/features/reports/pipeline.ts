// The figures of the Pipeline report, worked out from the leads that are open, won or lost. Pure, so the rules are
// tested without a screen. "Closed" figures cover this month and the eleven before it, by UTC month.

import { LEAD_STAGES } from '@ymt/domain';
import type { CompanyKind, LeadStage } from '@ymt/domain';

export interface PipelineLead {
  id: number;
  company_name: string;
  kind: CompanyKind;
  business_need: string;
  status: 'open' | 'won' | 'lost';
  stage: LeadStage | null;
  owner_id: string | null;
  owner_name: string | null;
  country: string;
  industry: string;
  deal_model: string | null;
  expected_usd: number;
  /** What a won lead brought in; 0 until someone enters it. */
  revenue_usd: number;
  /** When the lead entered the flow. */
  started_at: string;
  closed_at: string | null;
  last_activity_at: string;
}

export const REPORT_MONTHS = 12;
/** With fewer closed leads than this, a win rate says more about chance than about the work, so none is shown. */
export const MIN_CLOSED_FOR_RATE = 10;
export const QUIET_SHOWN = 5;
const DAY_MS = 86_400_000;

export interface QuietLead {
  lead: PipelineLead;
  days: number;
}

export interface PipelineReport {
  open: { count: number; value: number };
  /** The open value times the win rate; null while there is no win rate. */
  forecast: number | null;
  won: { count: number; revenue: number; withoutRevenue: number };
  closed: number;
  /** Won ÷ closed, 0 to 1; null below MIN_CLOSED_FOR_RATE. */
  winRate: number | null;
  /** The middle number of days from entering the flow to being won; null when nothing was won. */
  daysToWin: number | null;
  stages: { stage: LeadStage; count: number; value: number }[];
  /** Oldest first, YYYY-MM. */
  months: { month: string; count: number; revenue: number }[];
  /** Open leads without activity for `staleDays` or more, the most valuable first. */
  quiet: QuietLead[];
}

/** The last twelve months as YYYY-MM, oldest first, this month included. */
export function reportMonths(now: Date): string[] {
  return Array.from({ length: REPORT_MONTHS }, (_none, index) => (
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (REPORT_MONTHS - 1 - index), 1)).toISOString().slice(0, 7)
  ));
}

const monthOf = (moment: string): string => new Date(moment).toISOString().slice(0, 7);
const sum = <Item>(items: readonly Item[], pick: (item: Item) => number): number => items.reduce((total, item) => total + pick(item), 0);
const daysBetween = (from: string, to: number): number => Math.max(0, Math.floor((to - Date.parse(from)) / DAY_MS));

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : Math.round(((sorted[middle - 1] ?? 0) + upper) / 2);
}

/** The leads that were closed in the months the report covers. */
function closedIn(leads: readonly PipelineLead[], months: readonly string[]): PipelineLead[] {
  return leads.filter((lead) => lead.status !== 'open' && lead.closed_at !== null && months.includes(monthOf(lead.closed_at)));
}

const rateOf = (won: number, closed: number): number | null => (closed < MIN_CLOSED_FOR_RATE ? null : won / closed);

export function pipelineReport(leads: readonly PipelineLead[], { now, staleDays }: { now: Date; staleDays: number }): PipelineReport {
  const months = reportMonths(now);
  const open = leads.filter((lead) => lead.status === 'open');
  const closed = closedIn(leads, months);
  const won = closed.filter((lead) => lead.status === 'won');
  const value = sum(open, (lead) => lead.expected_usd);
  const winRate = rateOf(won.length, closed.length);
  return {
    open: { count: open.length, value },
    forecast: winRate === null ? null : value * winRate,
    won: { count: won.length, revenue: sum(won, (lead) => lead.revenue_usd), withoutRevenue: won.filter((lead) => lead.revenue_usd <= 0).length },
    closed: closed.length,
    winRate,
    daysToWin: median(won.map((lead) => daysBetween(lead.started_at, Date.parse(lead.closed_at ?? '')))),
    // A lead that is open always has a stage; one without is counted at the first.
    stages: LEAD_STAGES.map((stage) => {
      const at = open.filter((lead) => (lead.stage ?? LEAD_STAGES[0]) === stage);
      return { stage, count: at.length, value: sum(at, (lead) => lead.expected_usd) };
    }),
    months: months.map((month) => {
      const inMonth = won.filter((lead) => monthOf(lead.closed_at ?? '') === month);
      return { month, count: inMonth.length, revenue: sum(inMonth, (lead) => lead.revenue_usd) };
    }),
    quiet: open.map((lead) => ({ lead, days: daysBetween(lead.last_activity_at, now.getTime()) }))
      .filter(({ days }) => days >= staleDays)
      .sort((a, b) => b.lead.expected_usd - a.lead.expected_usd || b.days - a.days),
  };
}

export const SPLITS = ['market', 'industry', 'kind', 'owner', 'model'] as const;
export type Split = (typeof SPLITS)[number];

export interface SplitRow {
  /** What the group is by: a market, an industry, a kind of company, a person's id or a deal model. Empty when the leads have none. */
  key: string;
  /** The name as it is stored; null when there is none, or when the screen has its own words for the key (deal model, kind). */
  name: string | null;
  open: number;
  value: number;
  won: number;
  closed: number;
  revenue: number;
}

function splitKey(lead: PipelineLead, split: Split): { key: string; name: string | null } {
  if (split === 'owner') return { key: lead.owner_id ?? '', name: lead.owner_name };
  if (split === 'kind') return { key: lead.kind, name: null };
  if (split === 'model') return { key: lead.deal_model ?? '', name: null };
  const text = (split === 'market' ? lead.country : lead.industry).trim();
  // Typed by hand: "india" and "India" are one market.
  return { key: text.toLowerCase(), name: text === '' ? null : text };
}

/** The open and the closed leads per market, industry, kind, owner or deal model; the largest open value first. */
export function splitBy(leads: readonly PipelineLead[], split: Split, now: Date): SplitRow[] {
  const recentlyClosed = new Set(closedIn(leads, reportMonths(now)));
  const rows = new Map<string, SplitRow>();
  for (const lead of leads) {
    const open = lead.status === 'open';
    if (!open && !recentlyClosed.has(lead)) continue;
    const { key, name } = splitKey(lead, split);
    const row = rows.get(key) ?? { key, name, open: 0, value: 0, won: 0, closed: 0, revenue: 0 };
    const won = lead.status === 'won';
    rows.set(key, {
      ...row,
      open: row.open + (open ? 1 : 0),
      value: row.value + (open ? lead.expected_usd : 0),
      won: row.won + (won ? 1 : 0),
      closed: row.closed + (open ? 0 : 1),
      revenue: row.revenue + (won ? lead.revenue_usd : 0),
    });
  }
  return [...rows.values()].sort((a, b) => b.value - a.value || b.revenue - a.revenue || b.closed - a.closed || a.key.localeCompare(b.key));
}

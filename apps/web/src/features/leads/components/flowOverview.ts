// The lead flow from above: how many open leads stand at each status and how many miss something (rule R-FLOW-18).
// Leads that wait for a decision belong to Review, and closed ones to Reports: neither is counted.

import { APPROACH_STEPS, type BoardStatus } from '@ymt/domain';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { isOverdueCard, nextDayOf } from '@/features/flow/components/flowText.ts';

export const FLOW_GAPS = ['not_logged', 'no_date', 'overdue'] as const;
export type FlowGap = (typeof FLOW_GAPS)[number];

/** The statuses an open lead can have, in the order of the work. */
export const OPEN_STATUSES = [...APPROACH_STEPS, 'meeting', 'proposal'] as const satisfies readonly BoardStatus[];
export type OpenStatus = (typeof OPEN_STATUSES)[number];

const isOpen = (card: LeadFlowBoardCard): boolean => card.status === 'open';

/** A status that says something was sent, with nothing recorded of it. */
export function isNotLogged(card: LeadFlowBoardCard): boolean {
  return card.stage === 'approach' && card.board_status !== 'not_started' && card.last_action === null;
}

/** Whether an open lead is missing this. One lead can miss several. */
export function hasGap(card: LeadFlowBoardCard, gap: FlowGap, today: string): boolean {
  if (!isOpen(card)) return false;
  switch (gap) {
    case 'not_logged': return isNotLogged(card);
    case 'no_date': return nextDayOf(card) === null;
    case 'overdue': return isOverdueCard(card, today);
  }
}

export interface OverviewCount<Key extends string> {
  key: Key;
  cards: LeadFlowBoardCard[];
  /** How many of them each person owns, everyone in the same order. A null name is nobody. */
  owners: { name: string | null; count: number }[];
}

export interface Overview {
  total: number;
  /** Every status, also one without leads, so that a status keeps its place. */
  statuses: OverviewCount<OpenStatus>[];
  /** Only what some lead misses. */
  gaps: OverviewCount<FlowGap>[];
}

export function overviewOf(cards: readonly LeadFlowBoardCard[], today: string, locale: string): Overview {
  const open = cards.filter(isOpen);
  const people = [...new Set(open.map((card) => card.owner_name))]
    .sort((a, b) => Number(a === null) - Number(b === null) || (a ?? '').localeCompare(b ?? '', locale));
  const count = <Key extends string>(key: Key, found: LeadFlowBoardCard[]): OverviewCount<Key> => ({
    key, cards: found, owners: people.map((name) => ({ name, count: found.filter((card) => card.owner_name === name).length })),
  });
  return {
    total: open.length,
    statuses: OPEN_STATUSES.map((status) => count(status, open.filter((card) => card.board_status === status))),
    gaps: FLOW_GAPS.map((gap) => count(gap, open.filter((card) => hasGap(card, gap, today)))).filter((row) => row.cards.length > 0),
  };
}

export type OverviewChoice = { by: 'status'; key: OpenStatus } | { by: 'gap'; key: FlowGap };

/** What the list under the counts shows: what the address asks for, else the status with the most leads. */
export function overviewChoice(overview: Overview, asked: { status: BoardStatus | null; gap: FlowGap | null }): OverviewChoice {
  if (asked.gap !== null) return { by: 'gap', key: asked.gap };
  const status = OPEN_STATUSES.find((item) => item === asked.status);
  if (status !== undefined) return { by: 'status', key: status };
  const [first, ...rest] = overview.statuses;
  return { by: 'status', key: rest.reduce((most, row) => (row.cards.length > (most?.cards.length ?? 0) ? row : most), first)?.key ?? 'not_started' };
}

/** The leads of the choice: companies before funds, the nearest date first, those without a date last. */
export function chosenCards(overview: Overview, choice: OverviewChoice, locale: string): LeadFlowBoardCard[] {
  const rows: readonly OverviewCount<string>[] = choice.by === 'gap' ? overview.gaps : overview.statuses;
  const isFund = (card: LeadFlowBoardCard) => Number(card.company_kind === 'fund');
  // After every real date.
  const day = (card: LeadFlowBoardCard) => nextDayOf(card) ?? '9999';
  return [...(rows.find((row) => row.key === choice.key)?.cards ?? [])].sort((a, b) =>
    isFund(a) - isFund(b) || day(a).localeCompare(day(b)) || a.company_name.localeCompare(b.company_name, locale) || a.id - b.id);
}

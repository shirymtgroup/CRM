// The lead flow from above: how many open leads stand at each status, what comes next for them, and what they are
// missing (rule R-FLOW-18). Leads that wait for a decision belong to Review, and closed ones to Reports: neither is counted.

import { BOARD_STATUSES, LEAD_FLOW_ACTIONS, type BoardStatus, type LeadFlowAction } from '@ymt/domain';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { isOverdueCard, nextDayOf } from '@/features/flow/components/flowText.ts';

export const FLOW_GAPS = ['not_approached', 'not_logged', 'no_email', 'no_date', 'overdue'] as const;
export type FlowGap = (typeof FLOW_GAPS)[number];

const isOpen = (card: LeadFlowBoardCard): boolean => card.status === 'open';

/** Whether an open lead is missing this. One lead can miss several. */
export function hasGap(card: LeadFlowBoardCard, gap: FlowGap, today: string): boolean {
  if (!isOpen(card)) return false;
  const approach = card.stage === 'approach';
  switch (gap) {
    case 'not_approached': return approach && card.board_status === 'not_started' && card.last_action === null;
    case 'not_logged': return approach && card.board_status !== 'not_started' && card.last_action === null;
    // Past the approach we already talk to someone, whatever the address book says.
    case 'no_email': return approach && !card.contact?.email;
    case 'no_date': return nextDayOf(card) === null;
    case 'overdue': return isOverdueCard(card, today);
  }
}

export interface OverviewRow<Key extends string> {
  key: Key;
  count: number;
  companies: number;
  funds: number;
  /** How many of them each person owns, the most first. A null name is nobody. */
  owners: { name: string | null; count: number }[];
  cards: LeadFlowBoardCard[];
}

export interface Overview {
  total: number;
  /** In the order of the work. */
  statuses: OverviewRow<BoardStatus>[];
  /** The largest first. */
  next: OverviewRow<LeadFlowAction>[];
  /** The largest first: the first one is where the flow is weakest. */
  gaps: OverviewRow<FlowGap>[];
}

function rowsOf<Key extends string>(keys: readonly Key[], cards: readonly LeadFlowBoardCard[], has: (card: LeadFlowBoardCard, key: Key) => boolean): OverviewRow<Key>[] {
  return keys.flatMap((key) => {
    const found = cards.filter((card) => has(card, key));
    if (found.length === 0) return [];
    const owners = new Map<string | null, number>();
    for (const card of found) owners.set(card.owner_name, (owners.get(card.owner_name) ?? 0) + 1);
    const funds = found.filter((card) => card.company_kind === 'fund').length;
    return [{
      key, cards: found, count: found.length, funds, companies: found.length - funds,
      owners: [...owners].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    }];
  });
}

export function overviewOf(cards: readonly LeadFlowBoardCard[], today: string): Overview {
  const open = cards.filter(isOpen);
  const largestFirst = (a: { count: number }, b: { count: number }) => b.count - a.count;
  return {
    total: open.length,
    statuses: rowsOf(BOARD_STATUSES, open, (card, status) => card.board_status === status),
    next: rowsOf(LEAD_FLOW_ACTIONS, open, (card, action) => card.flow.next.kind === action).sort(largestFirst),
    gaps: rowsOf(FLOW_GAPS, open, (card, gap) => hasGap(card, gap, today)).sort(largestFirst),
  };
}

/** The table with the leads behind one row: the overview's own filters, and the one the row stands for. */
export function listHref(params: URLSearchParams, filter: 'status' | 'next' | 'gap', key: string): string {
  const list = new URLSearchParams({ view: 'table', needs: 'all', [filter]: key });
  for (const name of ['q', 'kind', 'market', 'owner']) {
    const value = params.get(name);
    if (value !== null) list.set(name, value);
  }
  return `/flow?${list.toString()}`;
}

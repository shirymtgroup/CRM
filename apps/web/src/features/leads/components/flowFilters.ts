// The Lead flow screen's filters and order. The filters live in the address, so a filtered view can be linked to.

import { BOARD_STATUSES, COMPANY_KINDS, LEAD_FLOW_ACTIONS, type BoardStatus, type CompanyKind, type LeadFlowAction, type LeadFlowStep } from '@ymt/domain';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { FLOW_GROUPS, flowGroupOf, isFlowStep, isOverdueCard, nextDayOf } from '@/features/flow/components/flowText.ts';
import { FLOW_GAPS, hasGap, type FlowGap } from './flowOverview.ts';

/** The value of the owner filter for cards nobody owns. */
export const NO_OWNER = 'none';

export interface FlowFilters {
  query: string;
  /** Only cards whose next action waits on the signed-in person. On unless the address says `needs=all`. */
  needsMe: boolean;
  overdue: boolean;
  market: string | null;
  /** Companies only or funds only. */
  kind: CompanyKind | null;
  /** A profile id, or `none`. */
  owner: string | null;
  step: LeadFlowStep | null;
  /** The company's status, as on the companies board. */
  status: BoardStatus | null;
  /** The lead's next action. */
  next: LeadFlowAction | null;
  /** What the lead is missing; the overview counts them. */
  gap: FlowGap | null;
}

export const FLOW_VIEWS = ['overview', 'table', 'board'] as const;
export type FlowView = (typeof FLOW_VIEWS)[number];
export interface FlowSort {
  key: 'due' | 'company';
  direction: 'asc' | 'desc';
}

/** The view in the address. A bare address opens on the overview; one that carries filters is a link to a list. */
export function readView(params: URLSearchParams): FlowView {
  return FLOW_VIEWS.find((view) => view === params.get('view')) ?? (params.size === 0 ? 'overview' : 'table');
}

export function readFilters(params: URLSearchParams): FlowFilters {
  const step = params.get('step');
  return {
    query: params.get('q') ?? '',
    needsMe: params.get('needs') !== 'all',
    overdue: params.get('overdue') === '1',
    market: params.get('market'),
    kind: COMPANY_KINDS.find((kind) => kind === params.get('kind')) ?? null,
    owner: params.get('owner'),
    step: isFlowStep(step) ? step : null,
    status: BOARD_STATUSES.find((status) => status === params.get('status')) ?? null,
    next: LEAD_FLOW_ACTIONS.find((action) => action === params.get('next')) ?? null,
    gap: FLOW_GAPS.find((gap) => gap === params.get('gap')) ?? null,
  };
}

/** Whether any filter narrows the list. */
export function isFiltered(filters: FlowFilters): boolean {
  return filters.query.trim() !== '' || filters.needsMe || filters.overdue || filters.market !== null || filters.kind !== null || filters.owner !== null || filters.step !== null
    || filters.status !== null || filters.next !== null || filters.gap !== null;
}

/** The card's next action waits on this person: they own it, or nobody does yet. */
export function needsPerson(card: Pick<LeadFlowBoardCard, 'flow' | 'owner_id'>, userId: string): boolean {
  return needsYou(card) && (card.owner_id === userId || card.owner_id === null);
}

export function applyFilters(cards: readonly LeadFlowBoardCard[], filters: FlowFilters, userId: string, today: string): LeadFlowBoardCard[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return cards.filter((card) => {
    if (query !== '' && ![card.company_name, card.contact?.full_name ?? ''].some((text) => text.toLocaleLowerCase().includes(query))) return false;
    if (filters.needsMe && !needsPerson(card, userId)) return false;
    if (filters.overdue && !isOverdueCard(card, today)) return false;
    if (filters.market !== null && card.target_country !== filters.market) return false;
    if (filters.kind !== null && card.company_kind !== filters.kind) return false;
    if (filters.owner !== null && (card.owner_id ?? NO_OWNER) !== filters.owner) return false;
    if (filters.step !== null && card.flow.step !== filters.step) return false;
    if (filters.status !== null && card.board_status !== filters.status) return false;
    if (filters.next !== null && card.flow.next.kind !== filters.next) return false;
    if (filters.gap !== null && !hasGap(card, filters.gap, today)) return false;
    return true;
  });
}

/** By step in the flow's order; inside a step by the chosen column. Cards without a date come last either way. */
export function sortCards(cards: readonly LeadFlowBoardCard[], sort: FlowSort, locale: string): LeadFlowBoardCard[] {
  const turn = sort.direction === 'asc' ? 1 : -1;
  const byName = (a: LeadFlowBoardCard, b: LeadFlowBoardCard) => a.company_name.localeCompare(b.company_name, locale);
  return [...cards].sort((a, b) => {
    const group = FLOW_GROUPS.indexOf(flowGroupOf(a)) - FLOW_GROUPS.indexOf(flowGroupOf(b));
    if (group !== 0) return group;
    if (sort.key === 'company') return turn * byName(a, b) || a.id - b.id;
    const [dayA, dayB] = [nextDayOf(a), nextDayOf(b)];
    if (dayA === dayB) return byName(a, b) || a.id - b.id;
    if (dayA === null) return 1;
    if (dayB === null) return -1;
    return turn * (dayA < dayB ? -1 : 1);
  });
}

export interface FilterChoices {
  markets: string[];
  owners: { key: string; name: string | null }[];
}

/** The markets and owners that occur on the board, for the filter menus. */
export function filterChoices(cards: readonly LeadFlowBoardCard[], locale: string): FilterChoices {
  const markets = [...new Set(cards.map((card) => card.target_country).filter((market) => market !== ''))].sort((a, b) => a.localeCompare(b, locale));
  const owners = new Map<string, string | null>();
  for (const card of cards) owners.set(card.owner_id ?? NO_OWNER, card.owner_id === null ? null : (card.owner_name ?? card.owner_id));
  return { markets, owners: [...owners].map(([key, name]) => ({ key, name })) };
}

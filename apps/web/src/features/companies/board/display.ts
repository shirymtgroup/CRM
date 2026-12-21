// How the board shows its values: the words for a status, an approach-again choice and a group, and the colour
// tokens of each (tokens.css, "Companies board"). Colour never stands alone: it is a dot (on a light tint of itself in a cell) beside the label.

import type { BoardStatus, Reapproach } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';
import { NONE_KEY, type GroupBy, type SortKey } from './model.ts';

const tracker = (name: string): string => `var(--tracker-${name})`;

const STATUS_COLORS: Record<BoardStatus, string> = {
  not_started: tracker('not-started'),
  linkedin_sent: tracker('linkedin'),
  email_sent: tracker('email'),
  reminder_sent: tracker('reminder'),
  meeting: tracker('meeting'),
  proposal: tracker('proposal'),
  not_interested: tracker('not-interested'),
  no_answer: tracker('no-answer'),
  not_relevant: tracker('not-relevant'),
  // Shown, never picked: they borrow the colour closest in meaning; the label tells them apart.
  no_lead: tracker('none'),
  in_review: tracker('review'),
  deferred: tracker('not-relevant'),
  rejected: tracker('not-interested'),
  won: tracker('proposal'),
  closed_other: tracker('no-answer'),
};

const REAPPROACH_COLORS: Record<Reapproach, string> = {
  approach: tracker('proposal'),
  check_first: tracker('reminder'),
  do_not_approach: tracker('not-interested'),
};

const NONE_COLOR = tracker('none');

/** People take these in the order of their names; "unassigned" is the quiet one. Not violet: that colour means an agent. */
const PERSON_FILLS = ['var(--primary)', 'var(--chart-2)', 'var(--chart)', 'var(--signal)', 'var(--success-fg)', 'var(--muted)'];

export const statusColor = (status: BoardStatus): string => STATUS_COLORS[status];
export const reapproachColor = (value: Reapproach): string => REAPPROACH_COLORS[value];
export function personFill(order: readonly string[], id: string | null): string {
  if (id === null) return 'var(--line-strong)';
  const index = order.indexOf(id);
  return PERSON_FILLS[(index === -1 ? order.length : index) % PERSON_FILLS.length] ?? 'var(--primary)';
}

export const statusLabel = (t: Translate, status: BoardStatus) => t(`companies.boardStatus.${status}` satisfies StringKey);
export const reapproachLabel = (t: Translate, value: Reapproach) => t(`companies.reapproach.${value}` satisfies StringKey);
export const groupByLabel = (t: Translate, by: GroupBy) => t(`companies.board.group.${by}` satisfies StringKey);

const COLUMN_KEYS: Record<SortKey, StringKey> = {
  name: 'companies.board.column.company',
  status: 'companies.board.column.status',
  owner: 'companies.board.column.owner',
  contact: 'companies.board.column.contact',
  last_touch: 'companies.board.column.lastTouch',
  next_step: 'companies.board.column.nextStep',
  next_date: 'companies.board.column.nextDate',
  mandate: 'companies.board.column.mandate',
  reapproach: 'companies.board.column.reapproach',
  segment: 'companies.board.column.segment',
};
export const columnLabel = (t: Translate, key: SortKey) => t(COLUMN_KEYS[key]);

/** The title of a group, and its colour (the edge of its table and the dot before its title). */
export function groupLook(
  t: Translate, by: GroupBy, key: string, personName: (id: string) => string, personOrder: readonly string[],
): { label: string; color: string } {
  switch (by) {
    case 'status': return { label: statusLabel(t, key as BoardStatus), color: statusColor(key as BoardStatus) };
    case 'owner': return key === NONE_KEY
      ? { label: t('companies.board.unassigned'), color: personFill(personOrder, null) }
      : { label: personName(key), color: personFill(personOrder, key) };
    case 'reapproach': return key === NONE_KEY
      ? { label: t('companies.board.noReapproach'), color: NONE_COLOR }
      : { label: reapproachLabel(t, key as Reapproach), color: reapproachColor(key as Reapproach) };
    case 'mandate': return { label: key === NONE_KEY ? t('companies.board.noMandate') : key, color: key === NONE_KEY ? NONE_COLOR : 'var(--primary)' };
    case 'segment': return { label: key === NONE_KEY ? t('companies.board.noSegment') : key, color: key === NONE_KEY ? NONE_COLOR : 'var(--primary)' };
  }
}

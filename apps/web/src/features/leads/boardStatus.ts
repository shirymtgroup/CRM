// The words and the colour of a company's board status. The companies board and the lead flow both take them from here,
// so the two screens agree. The colour tokens are in tokens.css, "Companies board".

import type { BoardStatus } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';

const tracker = (name: string): string => `var(--tracker-${name})`;

const STATUS_COLORS: Record<BoardStatus, string> = {
  not_started: tracker('not-started'),
  invite_sent: tracker('invite'),
  invite_accepted: tracker('connected'),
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

export const boardStatusColor = (status: BoardStatus): string => STATUS_COLORS[status];
export const boardStatusLabel = (t: Translate, status: BoardStatus) => t(`companies.boardStatus.${status}` satisfies StringKey);

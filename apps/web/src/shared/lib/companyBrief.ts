// The short brief of a company (companies.brief, rule R-CO-27): written in plain words for the weekly review and shown
// on the company's page. Stored as one flat object of texts; anything else in it is ignored.

import { webAddress } from '@ymt/domain';

/** The longest text of one part; the database limits the whole brief. */
export const BRIEF_TEXT_MAX = 600;

export const BRIEF_ANSWERS = ['yes', 'no', 'check'] as const;
export type BriefAnswer = (typeof BRIEF_ANSWERS)[number];

const TEXT_KEYS = ['about', 'why', 'question', 'abroad_note', 'worth', 'worth_note', 'home_note'] as const;
const URL_KEYS = ['abroad_url', 'worth_url', 'home_url'] as const;
type TextKey = (typeof TEXT_KEYS)[number] | (typeof URL_KEYS)[number];

export type CompanyBrief = Partial<Record<TextKey, string>> & {
  /** Whether the company already sells or works outside Israel. */
  abroad?: BriefAnswer;
  /** Whether the decisions are taken in Israel. */
  home?: BriefAnswer;
  /** An agent wrote it last. The mark goes when a person changes a part. */
  via_agent?: true;
};

const isAnswer = (value: unknown): value is BriefAnswer => BRIEF_ANSWERS.some((answer) => answer === value);

export function readBrief(value: unknown): CompanyBrief {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const stored = value as Record<string, unknown>;
  const brief: CompanyBrief = {};
  for (const key of TEXT_KEYS) {
    const text = stored[key];
    if (typeof text === 'string' && text.trim() !== '') brief[key] = text.trim();
  }
  // Shown as links, so only web addresses are taken.
  for (const key of URL_KEYS) {
    const address = typeof stored[key] === 'string' ? webAddress(stored[key]) : null;
    if (address !== null) brief[key] = address;
  }
  if (isAnswer(stored.abroad)) brief.abroad = stored.abroad;
  if (isAnswer(stored.home)) brief.home = stored.home;
  if (stored.via_agent === true) brief.via_agent = true;
  return brief;
}

/** The brief with some parts changed by a person; an empty part is removed. */
export function changeBrief(brief: CompanyBrief, changes: Record<string, string | null>): CompanyBrief {
  return readBrief({ ...brief, ...changes, via_agent: false });
}

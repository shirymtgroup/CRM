// The words for a lead's status, stage, deal model, need type and close reason. Values come from the database as
// text, so each lookup checks the value against the domain list first; an unknown one is shown as it is.

import { CLOSE_REASONS, DEAL_MODELS, LEAD_STAGES, LEAD_STATUSES, NEED_TYPES } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';

function oneOf<Value extends string>(list: readonly Value[], value: string): value is Value {
  return list.some((item) => item === value);
}

export function leadStageLabel(t: Translate, stage: string): string {
  return oneOf(LEAD_STAGES, stage) ? t(`leadStage.${stage}` satisfies StringKey) : stage;
}

export function leadStatusLabel(t: Translate, status: string): string {
  return oneOf(LEAD_STATUSES, status) ? t(`leadStatus.${status}` satisfies StringKey) : status;
}

export function dealModelLabel(t: Translate, model: string): string {
  return oneOf(DEAL_MODELS, model) ? t(`leads.model.${model}` satisfies StringKey) : model;
}

export function needTypeLabel(t: Translate, need: string): string {
  return oneOf(NEED_TYPES, need) ? t(`needType.${need}` satisfies StringKey) : need;
}

export function closeReasonLabel(t: Translate, reason: string): string {
  return oneOf(CLOSE_REASONS, reason) ? t(`closeReason.${reason}` satisfies StringKey) : reason;
}

/** Whole days from a moment until now, never negative. */
export function daysSince(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

// The words for a lead's status, stage, deal model, need type and close reason. Values come from the database as
// text, so each lookup checks the value against the domain list first; an unknown one is shown as it is.

import {
  CLOSE_REASONS, DEAL_MODELS, DECISION_MAKER_LEVELS, EVIDENCE_CHECKS, EVIDENCE_LEVELS, LEAD_FLAGS, LEAD_STAGES, LEAD_STATUSES, NEED_TYPES,
  REJECT_REASONS, SERVICE_FIT_LEVELS, SUBSECTOR_FITS, TRIGGER_KINDS, VERDICTS, type SCORE_PARTS,
} from '@ymt/domain';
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

export function rejectReasonLabel(t: Translate, reason: string): string {
  return oneOf(REJECT_REASONS, reason) ? t(`rejectReason.${reason}` satisfies StringKey) : reason;
}

export function flagLabel(t: Translate, flag: string): string {
  return oneOf(LEAD_FLAGS, flag) ? t(`flag.${flag}` satisfies StringKey) : flag;
}

export function verdictLabel(t: Translate, verdict: string): string {
  return oneOf(VERDICTS, verdict) ? t(`verdict.${verdict}` satisfies StringKey) : verdict;
}

export function evidenceCheckLabel(t: Translate, check: string): string {
  return oneOf(EVIDENCE_CHECKS, check) ? t(`evidence.check.${check}` satisfies StringKey) : check;
}

export function triggerLabel(t: Translate, kind: string): string {
  return oneOf(TRIGGER_KINDS, kind) ? t(`trigger.${kind}` satisfies StringKey) : kind;
}

/** The fields an agent cites facts for (and lists as unknown). */
export const FACT_FIELDS = ['entity_name', 'parent_company', 'business_unit', 'israel_connection', 'incorporation_country', 'hq_country',
  'model_primary', 'model_secondary', 'sector', 'subsector', 'customer_types', 'customer_markets', 'employees', 'revenue', 'ownership',
  'export_proof', 'registry_number', 'other_names'] as const;

/** The name of a fact field; free text (an unknown that is not a field) is shown as it is. */
export function factFieldLabel(t: Translate, field: string): string {
  return oneOf(FACT_FIELDS, field) ? t(`evidence.field.${field}` satisfies StringKey) : field;
}

export function scorePartLabel(t: Translate, part: (typeof SCORE_PARTS)[number]): string {
  return t(`score.part.${part}` satisfies StringKey);
}

/** What the level of one score part means: "Priority subsector", "Two sources". */
export function scoreLevelLabel(t: Translate, part: (typeof SCORE_PARTS)[number], level: string): string {
  switch (part) {
    case 'subsector': return oneOf(SUBSECTOR_FITS, level) ? t(`score.subsector.${level}` satisfies StringKey) : level;
    case 'trigger': return triggerLabel(t, level);
    case 'decision_maker': return oneOf(DECISION_MAKER_LEVELS, level) ? t(`score.dm.${level}` satisfies StringKey) : level;
    case 'service': return oneOf(SERVICE_FIT_LEVELS, level) ? t(`score.service.${level}` satisfies StringKey) : level;
    case 'evidence': return oneOf(EVIDENCE_LEVELS, level) ? t(`score.evidence.${level}` satisfies StringKey) : level;
  }
}

/** Whole days from a moment until now, never negative. */
export function daysSince(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

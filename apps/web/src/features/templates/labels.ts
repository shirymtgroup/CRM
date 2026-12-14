// The words for the research values: sectors, skip reasons, template and session statuses. Values come from the
// database as text; an unknown one is shown as it is.

import { SEARCH_SESSION_STATUSES, SEARCH_TEMPLATE_STATUSES, SECTORS, SKIP_REASONS } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';
import type { Problem } from './criteria.ts';

function oneOf<Value extends string>(list: readonly Value[], value: string): value is Value {
  return list.some((item) => item === value);
}

export function sectorLabel(t: Translate, sector: string): string {
  return oneOf(SECTORS, sector) ? t(`sector.${sector}` satisfies StringKey) : sector;
}

export function skipReasonLabel(t: Translate, reason: string): string {
  return oneOf(SKIP_REASONS, reason) ? t(`skipReason.${reason}` satisfies StringKey) : reason;
}

export function templateStatusLabel(t: Translate, status: string): string {
  return oneOf(SEARCH_TEMPLATE_STATUSES, status) ? t(`templateStatus.${status}` satisfies StringKey) : status;
}

export function sessionStatusLabel(t: Translate, status: string): string {
  return oneOf(SEARCH_SESSION_STATUSES, status) ? t(`sessionStatus.${status}` satisfies StringKey) : status;
}

/** A field problem in words, with its numbers in the language's format. */
export function problemText(t: Translate, problem: Problem, number: (value: number) => string): string {
  switch (problem.problem) {
    case 'required': return t('form.required');
    case 'needOne': return t('templates.problem.needOne');
    case 'notNumber': return t('templates.problem.notNumber');
    case 'minAboveMax': return t('templates.problem.minAboveMax');
    case 'code': return t('templates.problem.code');
    case 'tooLong': return t('templates.problem.tooLong', { count: number(problem.count), max: number(problem.max) });
    case 'lineTooLong': return t('templates.problem.lineTooLong', { line: problem.line, count: number(problem.count), max: number(problem.max) });
    case 'tooManyLines': return t('templates.problem.tooManyLines', { count: number(problem.count), max: number(problem.max) });
    case 'tooMany': return t('templates.problem.tooMany', { count: number(problem.count), max: number(problem.max) });
    case 'range': return t('templates.problem.range', { min: number(problem.min), max: number(problem.max) });
  }
}

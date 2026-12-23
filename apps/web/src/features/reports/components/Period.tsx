// The period of a report: this month, the last 90 days, this year, or two dates; shared by the research and the
// outreach report.

import { useState, type ReactNode } from 'react';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { FieldLabel, FilterBar, SegmentedControl, TextInput } from '@/shared/ui/index.ts';
import { PERIODS, periodRange, type DayRange, type Period } from '../api.ts';

const PERIOD_LABELS: Record<Period, StringKey> = {
  month: 'reports.period.month', quarter: 'reports.period.quarter', year: 'reports.period.year', custom: 'reports.period.custom',
};

export interface PeriodState {
  period: Period;
  setPeriod: (period: Period) => void;
  custom: DayRange;
  setCustom: (range: DayRange) => void;
  /** Why the custom dates cannot be used; null when they can (or the period is not custom). */
  problem: string | null;
  range: DayRange;
}

export function usePeriod(initial: Exclude<Period, 'custom'> = 'month'): PeriodState {
  const { t } = useI18n();
  const [period, setPeriod] = useState<Period>(initial);
  const [custom, setCustom] = useState<DayRange>(() => periodRange(initial));
  const problem = period !== 'custom' ? null
    : custom.from === '' || custom.to === '' ? t('reports.rangeMissing')
      : custom.from > custom.to ? t('reports.rangeBackwards')
        : custom.to > todayUtc() ? t('reports.rangeFuture') : null;
  return { period, setPeriod, custom, setCustom, problem, range: period === 'custom' ? custom : periodRange(period) };
}

/** `children`: a report's own filters, after the period. */
export function PeriodBar({ state, idPrefix, children }: { state: PeriodState; idPrefix: string; children?: ReactNode }) {
  const { t } = useI18n();
  const format = useFormat();
  const { period, setPeriod, custom, setCustom, problem, range } = state;
  return (
    <FilterBar>
      <SegmentedControl label={t('reports.period.label')} value={period} onChange={setPeriod}
        options={PERIODS.map((key) => ({ key, label: t(PERIOD_LABELS[key]) }))} />
      {period === 'custom' && (
        <span className="flex items-end gap-2">
          <FieldLabel label={t('reports.from')} htmlFor={`${idPrefix}-from`}>
            <TextInput id={`${idPrefix}-from`} type="date" value={custom.from} max={todayUtc()} invalid={problem !== null}
              onChange={(event) => setCustom({ ...custom, from: event.target.value })} />
          </FieldLabel>
          <FieldLabel label={t('reports.to')} htmlFor={`${idPrefix}-to`}>
            <TextInput id={`${idPrefix}-to`} type="date" value={custom.to} max={todayUtc()} invalid={problem !== null}
              onChange={(event) => setCustom({ ...custom, to: event.target.value })} />
          </FieldLabel>
        </span>
      )}
      {children}
      <span className="text-sm text-muted max-md:hidden">{t('reports.rangeLine', { from: format.date(`${range.from}T12:00:00Z`), to: format.date(`${range.to}T12:00:00Z`) })}</span>
    </FilterBar>
  );
}

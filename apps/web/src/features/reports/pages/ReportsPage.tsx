// Reports. Research: per search template, how many companies the agents checked, how many leads were reviewed and
// accepted, and why the others were rejected or skipped, for a period. Outreach comes with the Outreach screen.

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { rejectReasonLabel } from '@/features/leads/index.ts';
import { skipReasonLabel } from '@/features/templates/labels.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import {
  Button, DataTable, EmptyState, FieldLabel, FilterBar, Notice, PageBody, PageHeader, ProgressBar, PropertyList, Section, SegmentedControl, SidePanel,
  StatTile, Tabs, TextInput, type DataColumn, type Tab,
} from '@/shared/ui/index.ts';
import { PERIODS, periodRange, researchMetricsQuery, sumOf, todayUtc, type DayRange, type Period, type TemplateMetrics } from '../api.ts';

const REPORT_TABS = ['research', 'outreach'] as const;
type ReportTab = (typeof REPORT_TABS)[number];
const PERIOD_LABELS: Record<Period, StringKey> = {
  month: 'reports.period.month', quarter: 'reports.period.quarter', year: 'reports.period.year', custom: 'reports.period.custom',
};

const percent = (part: number, whole: number) => (whole <= 0 ? 0 : Math.round((part / whole) * 100));
const keyOf = (row: TemplateMetrics) => row.search_template_id ?? 0;

function ReasonBars({ title, counts, label }: { title: string; counts: Record<string, number>; label: (reason: string) => string }) {
  const { t } = useI18n();
  const format = useFormat();
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const most = entries[0]?.[1] ?? 0;
  return (
    <Section title={title}>
      {entries.length === 0 ? <p className="text-sm text-subtle">{t('reports.none')}</p> : (
        <ul className="flex flex-col gap-2">
          {entries.map(([reason, count]) => (
            <li key={reason} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
              <span className="truncate">{label(reason)}</span>
              <span className="tabular text-muted">{format.number(count)}</span>
              <span className="col-span-2"><ProgressBar value={count} max={most} label={label(reason)} /></span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Breakdown({ row, onClose }: { row: TemplateMetrics | null; onClose: () => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const seconds = (value: number | null) => (value === null ? '—' : t('reports.seconds', { count: format.number(Math.round(value)) }));
  const title = row ? (row.search_template_id === null ? t('reports.noTemplate') : `${row.code ?? ''} · ${row.name ?? ''}`) : '';
  return (
    <SidePanel open={row !== null} onClose={onClose} title={title}>
      {row && (
        <div className="flex flex-col gap-5">
          {row.search_template_id !== null && <Link to={`/search/${row.search_template_id}`} className="text-sm font-medium text-link hover:underline">{t('reports.openTemplate')}</Link>}
          <PropertyList items={[
            { key: 'sessions', label: t('reports.column.sessions'), value: format.number(row.sessions) },
            { key: 'checked', label: t('reports.column.checked'), value: format.number(row.companies_checked) },
            { key: 'found', label: t('reports.column.found'), value: format.number(row.candidates_found) },
            { key: 'created', label: t('reports.column.created'), value: format.number(row.leads_created) },
            { key: 'verify', label: t('reports.verify'), value: format.number(row.verify) },
            { key: 'deferred', label: t('reports.deferred'), value: format.number(row.deferred) },
            { key: 'avg', label: t('reports.avgReview'), value: seconds(row.avg_review_seconds) },
            { key: 'median', label: t('reports.medianReview'), value: seconds(row.median_review_seconds) },
            { key: 'contacts', label: t('reports.contacts'), value: t('reports.contactsValue', { decided: row.contacts_decided, wrong: row.contacts_wrong }) },
          ]} />
          <ReasonBars title={t('reports.rejectReasons')} counts={row.reject_reasons} label={(reason) => rejectReasonLabel(t, reason)} />
          <ReasonBars title={t('reports.skipReasons')} counts={row.skip_reasons} label={(reason) => skipReasonLabel(t, reason)} />
          {row.review_by_version.length > 0 && (
            <Section title={t('reports.byVersion')}>
              <ul className="flex flex-col gap-1 text-sm">
                {row.review_by_version.map((version) => (
                  <li key={version.version} className="flex gap-3">
                    <span className="w-20">{t('templates.versionTitle', { version: version.version })}</span>
                    <span className="text-muted">{t('reports.versionLine', { reviewed: version.reviewed, time: seconds(version.avg_review_seconds) })}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </SidePanel>
  );
}

function Research() {
  const { t } = useI18n();
  const format = useFormat();
  const [period, setPeriod] = useState<Period>('month');
  const [custom, setCustom] = useState<DayRange>(() => periodRange('month'));
  const [open, setOpen] = useState<TemplateMetrics | null>(null);
  const customProblem = period !== 'custom' ? null
    : custom.from === '' || custom.to === '' ? t('reports.rangeMissing')
      : custom.from > custom.to ? t('reports.rangeBackwards')
        : custom.to > todayUtc() ? t('reports.rangeFuture') : null;
  const range = period === 'custom' ? custom : periodRange(period);
  const metrics = useQuery({ ...researchMetricsQuery(range), enabled: customProblem === null });
  const all = metrics.data ?? [];
  const rows = all.filter((row) => row.reviewed + row.leads_created + row.sessions + row.pending > 0);
  const total = (pick: (row: TemplateMetrics) => number) => all.reduce((sum, row) => sum + pick(row), 0);
  const reviewed = total((row) => row.reviewed);
  const accepted = total((row) => row.accepted);
  const waiting = total((row) => row.pending);

  const columns: DataColumn<TemplateMetrics>[] = [
    { key: 'template', label: t('reports.column.template'), render: (row) => (row.search_template_id === null
      ? <span className="text-muted">{t('reports.noTemplate')}</span>
      : <span className="truncate"><bdi dir="ltr" className="font-semibold">{row.code}</bdi> · <bdi>{row.name}</bdi></span>) },
    { key: 'reviewed', label: t('reports.column.reviewed'), numeric: true, width: '96px', render: (row) => format.number(row.reviewed) },
    { key: 'accepted', label: t('reports.column.accepted'), numeric: true, width: '96px', priority: 2, render: (row) => format.number(row.accepted) },
    { key: 'rate', label: t('reports.column.rate'), width: '140px', render: (row) => (row.reviewed === 0 ? <span className="text-subtle">—</span> : (
      <span className="flex items-center gap-2">
        <span className="w-16"><ProgressBar value={percent(row.accepted, row.reviewed)} max={100} label={t('reports.column.rate')} /></span>
        <span className="tabular text-xs">{percent(row.accepted, row.reviewed)}%</span>
      </span>
    )) },
    { key: 'duplicates', label: t('reports.column.duplicates'), numeric: true, width: '96px', priority: 2, render: (row) => format.number(row.duplicates) },
    { key: 'wrong', label: t('reports.column.wrongMarket'), numeric: true, width: '110px', priority: 3, render: (row) => format.number(row.wrong_market) },
    { key: 'skipped', label: t('reports.column.skipped'), numeric: true, width: '96px', priority: 3, render: (row) => format.number(sumOf(row.skip_reasons)) },
    { key: 'waiting', label: t('reports.column.waiting'), numeric: true, width: '96px', render: (row) => format.number(row.pending) },
  ];

  return (
    <>
      <FilterBar>
        <SegmentedControl label={t('reports.period.label')} value={period} onChange={setPeriod}
          options={PERIODS.map((key) => ({ key, label: t(PERIOD_LABELS[key]) }))} />
        {period === 'custom' && (
          <span className="flex items-end gap-2">
            <FieldLabel label={t('reports.from')} htmlFor="reports-from">
              <TextInput id="reports-from" type="date" value={custom.from} max={todayUtc()} invalid={customProblem !== null}
                onChange={(event) => setCustom({ ...custom, from: event.target.value })} />
            </FieldLabel>
            <FieldLabel label={t('reports.to')} htmlFor="reports-to">
              <TextInput id="reports-to" type="date" value={custom.to} max={todayUtc()} invalid={customProblem !== null}
                onChange={(event) => setCustom({ ...custom, to: event.target.value })} />
            </FieldLabel>
          </span>
        )}
        <span className="text-sm text-muted">{t('reports.rangeLine', { from: format.date(`${range.from}T12:00:00Z`), to: format.date(`${range.to}T12:00:00Z`) })}</span>
      </FilterBar>
      <div className="flex flex-col gap-4 p-3 md:p-5">
        {customProblem && <Notice tone="signal">{customProblem}</Notice>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label={t('reports.tile.reviewed')} value={reviewed} detail={t('reports.tile.reviewedDetail', { count: total((row) => row.leads_created) })} />
          <StatTile label={t('reports.tile.rate')} value={percent(accepted, reviewed)} detail={reviewed > 0 ? t('reports.tile.rateDetail', { accepted, reviewed }) : undefined} />
          <StatTile label={t('reports.tile.waiting')} value={waiting} to="/review" attention={waiting > 0} detail={t('reports.tile.waitingDetail')} />
          <StatTile label={t('reports.tile.duplicates')} value={total((row) => row.duplicates)} detail={t('reports.tile.duplicatesDetail')} />
        </div>
        <DataTable caption={t('reports.table')} columns={columns} rows={rows} rowKey={keyOf} onRowClick={setOpen} selectedKey={open ? keyOf(open) : null}
          loading={customProblem === null && metrics.data === undefined && !metrics.error}
          error={metrics.data === undefined ? metrics.error?.message : null} onRetry={() => { void metrics.refetch(); }}
          empty={(
            <EmptyState icon={BarChart3} title={t('reports.empty')}
              action={period !== 'year' ? <Button variant="secondary" onClick={() => setPeriod('year')}>{t('reports.widen')}</Button> : undefined}>
              {t('reports.emptyHint')}
            </EmptyState>
          )} />
      </div>
      <Breakdown row={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function ReportsPage() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: ReportTab = REPORT_TABS.find((key) => key === asked) ?? 'research';
  const tabs: Tab<ReportTab>[] = [{ key: 'research', label: t('reports.tab.research') }, { key: 'outreach', label: t('reports.tab.outreach') }];
  return (
    <PageBody layout="flush">
      <PageHeader title={t('nav.reports')} />
      <Tabs tabs={tabs} active={tab} label={t('nav.reports')} onChange={(key) => setParams(key === 'research' ? {} : { tab: key }, { replace: true })}>
        {tab === 'research' ? <Research /> : <div className="p-5"><Notice tone="info">{t('reports.outreachSoon')}</Notice></div>}
      </Tabs>
    </PageBody>
  );
}

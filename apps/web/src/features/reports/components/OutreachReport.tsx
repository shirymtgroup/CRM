// Reports → Outreach: for a period, how many companies were written to and how it went, as tiles, a funnel
// (written to → replied → said yes → meetings → became clients), how the lost ones ended, and one row per lead owner
// and search template (outreach_report, rules R-VIEW-05 and R-VIEW-06).

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { CLOSE_REASONS, type CompanyKind } from '@ymt/domain';
import { closeReasonLabel } from '@/features/leads/index.ts';
import { CompanyKindControl } from '@/features/leads/components/CompanyKind.tsx';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { BarList, Button, DataTable, EmptyState, Notice, ProgressBar, Section, StatTile, type DataColumn } from '@/shared/ui/index.ts';
import { outreachReportQuery, type OutreachReportRow } from '../api.ts';
import { PeriodBar, usePeriod } from './Period.tsx';

const percent = (part: number, whole: number) => (whole <= 0 ? 0 : Math.round((part / whole) * 100));
const rowKey = (row: OutreachReportRow) => `${row.owner_id ?? 'none'}-${row.search_template_id ?? 'none'}`;

type Totals = Omit<OutreachReportRow, 'owner_id' | 'owner_name' | 'search_template_id' | 'template_code' | 'response_rate'>;

/** The rows added up; the close reasons per reason. */
export function totalsOf(rows: readonly OutreachReportRow[]): Totals {
  const numbers = ['approached', 'messages_sent', 'first_approaches_sent', 'followups_sent', 'sent_email', 'sent_linkedin', 'sent_whatsapp', 'replied',
    'meetings', 'positive', 'negative', 'no_answer', 'waiting', 'won', 'drafts_waiting', 'drafts_rejected'] as const;
  const totals = Object.fromEntries(numbers.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)])) as Record<(typeof numbers)[number], number>;
  const reasons: Record<string, number> = {};
  for (const row of rows) for (const [reason, count] of Object.entries(row.close_reasons)) reasons[reason] = (reasons[reason] ?? 0) + count;
  return { ...totals, close_reasons: reasons };
}

interface OutcomeBar {
  key: string;
  label: string;
  count: number;
  /** The whole the count is a part of: its share is written after it. */
  of?: number;
}

function Bars({ label, items }: { label: string; items: readonly OutcomeBar[] }) {
  const format = useFormat();
  return (
    <Section title={label}>
      <BarList label={label} max={Math.max(0, ...items.map((item) => item.of ?? item.count))} items={items.map((item) => ({
        key: item.key, label: item.label, value: item.count,
        text: item.of !== undefined && item.of > 0 ? `${format.number(item.count)} · ${format.percent(item.count / item.of)}` : format.number(item.count),
      }))} />
    </Section>
  );
}

export function OutreachReport() {
  const { t } = useI18n();
  const format = useFormat();
  const period = usePeriod();
  const [kind, setKind] = useState<CompanyKind | null>(null);
  const report = useQuery({ ...outreachReportQuery(period.range, kind), enabled: period.problem === null });
  const rows = report.data ?? [];
  const total = totalsOf(rows);
  const answered = total.positive + total.negative;

  const columns: DataColumn<OutreachReportRow>[] = [
    { key: 'owner', label: t('outreach.report.column.owner'), render: (row) => <bdi className="font-semibold">{row.owner_name ?? t('outreach.report.noOwner')}</bdi> },
    { key: 'template', label: t('outreach.report.column.template'), width: '130px', render: (row) => (row.template_code
      ? <bdi dir="ltr">{row.template_code}</bdi> : <span className="text-subtle">{t('outreach.report.noTemplate')}</span>) },
    { key: 'approached', label: t('outreach.report.column.approached'), numeric: true, width: '96px', render: (row) => format.number(row.approached) },
    { key: 'sent', label: t('outreach.report.column.sent'), numeric: true, width: '96px', priority: 2, render: (row) => (
      <span title={t('outreach.report.sentSplit', { first: row.first_approaches_sent, followups: row.followups_sent })}>{format.number(row.messages_sent)}</span>
    ) },
    { key: 'replied', label: t('outreach.report.column.replied'), numeric: true, width: '96px', priority: 2, render: (row) => format.number(row.replied) },
    { key: 'meetings', label: t('outreach.report.column.meetings'), numeric: true, width: '96px', priority: 2, render: (row) => format.number(row.meetings) },
    { key: 'positive', label: t('outreach.report.column.positive'), numeric: true, width: '96px', priority: 3, render: (row) => format.number(row.positive) },
    { key: 'negative', label: t('outreach.report.column.negative'), numeric: true, width: '96px', priority: 3, render: (row) => format.number(row.negative) },
    { key: 'noAnswer', label: t('outreach.report.column.noAnswer'), numeric: true, width: '96px', priority: 3, render: (row) => format.number(row.no_answer) },
    { key: 'won', label: t('outreach.report.column.won'), numeric: true, width: '80px', priority: 2, render: (row) => format.number(row.won) },
    { key: 'rate', label: t('outreach.report.column.rate'), width: '120px', render: (row) => (row.response_rate === null ? <span className="text-subtle">—</span> : (
      <span className="flex items-center gap-2">
        <span className="w-12"><ProgressBar value={row.response_rate} max={100} label={t('outreach.report.column.rate')} /></span>
        <span className="tabular text-xs">{format.percent(row.response_rate / 100)}</span>
      </span>
    )) },
    { key: 'rejected', label: t('outreach.report.column.rejected'), numeric: true, width: '96px', priority: 3, render: (row) => format.number(row.drafts_rejected) },
  ];

  return (
    <>
      <PeriodBar state={period} idPrefix="outreach-report"><CompanyKindControl value={kind} onChange={setKind} /></PeriodBar>
      <div className="flex flex-col gap-4 p-3 md:p-5">
        {period.problem && <Notice tone="signal">{period.problem}</Notice>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label={t('outreach.report.tile.approached')} value={total.approached}
            detail={t('outreach.report.tile.approachedDetail', { messages: total.messages_sent, followups: total.followups_sent })} />
          <StatTile label={t('outreach.report.tile.rate')} value={total.approached > 0 ? percent(answered, total.approached) : null} format={(value) => format.percent(value / 100)}
            detail={total.approached > 0 ? t('outreach.report.tile.rateDetail', { answered, approached: total.approached }) : undefined} />
          <StatTile label={t('outreach.report.tile.meetings')} value={total.meetings} detail={t('outreach.report.tile.meetingsDetail', { won: total.won })} />
          <StatTile label={t('outreach.report.tile.waiting')} value={total.drafts_waiting} to="/outreach" attention={total.drafts_waiting > 0}
            detail={t('outreach.report.tile.waitingDetail', { rejected: total.drafts_rejected })} />
        </div>
        {report.data !== undefined && rows.length > 0 && (
          <div className="grid gap-5 md:grid-cols-2">
            <Bars label={t('outreach.report.funnel')} items={[
              { key: 'approached', label: t('outreach.report.step.approached'), count: total.approached, of: total.approached },
              { key: 'replied', label: t('outreach.report.step.replied'), count: total.replied, of: total.approached },
              { key: 'positive', label: t('outreach.report.step.positive'), count: total.positive, of: total.approached },
              { key: 'meetings', label: t('outreach.report.step.meetings'), count: total.meetings, of: total.approached },
              { key: 'won', label: t('outreach.report.step.won'), count: total.won, of: total.approached },
            ]} />
            <div className="flex flex-col gap-5">
              <Bars label={t('outreach.report.ended')} items={CLOSE_REASONS.map((reason) => ({ key: reason, label: closeReasonLabel(t, reason), count: total.close_reasons[reason] ?? 0 }))} />
              <Bars label={t('outreach.report.channels')} items={[
                { key: 'email', label: t('channel.email'), count: total.sent_email },
                { key: 'linkedin', label: t('channel.linkedin'), count: total.sent_linkedin },
                { key: 'whatsapp', label: t('channel.whatsapp'), count: total.sent_whatsapp },
              ]} />
              {total.waiting > 0 && <p className="text-sm text-muted">{t('outreach.report.stillWaiting', { count: total.waiting })}</p>}
            </div>
          </div>
        )}
        <DataTable caption={t('outreach.report.table')} columns={columns} rows={rows} rowKey={rowKey}
          loading={period.problem === null && report.data === undefined && !report.error}
          error={report.data === undefined ? report.error?.message : null} onRetry={() => { void report.refetch(); }}
          empty={(
            <EmptyState icon={BarChart3} title={t('reports.empty')}
              action={period.period !== 'year' ? <Button variant="secondary" onClick={() => period.setPeriod('year')}>{t('reports.widen')}</Button> : undefined}>
              {t('outreach.report.emptyHint')}
            </EmptyState>
          )} />
      </div>
    </>
  );
}

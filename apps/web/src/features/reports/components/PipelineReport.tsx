// Reports → Pipeline: what is open, what was won in the last twelve months, which valuable leads have gone quiet, and
// where the business comes from. The figures are worked out in ../pipeline.ts.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { DEAL_MODELS, companyKindOf, type CompanyKind } from '@ymt/domain';
import { leadStageLabel } from '@/features/flow/index.ts';
import { useProfile } from '@/features/auth/index.ts';
import { dealModelLabel } from '@/features/leads/index.ts';
import { CompanyKindControl } from '@/features/leads/components/CompanyKind.tsx';
import { DEFAULT_STALE_DAYS, outreachSettingsQuery } from '@/features/outreach/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import {
  BarList, Button, ButtonLink, ColumnChart, CountBadge, DataTable, EmptyState, FilterBar, Loaded, ProgressBar, Section, SegmentedControl, SkeletonRows, StatTile,
  type DataColumn,
} from '@/shared/ui/index.ts';
import { pipelineLeadsQuery } from '../api.ts';
import { MIN_CLOSED_FOR_RATE, QUIET_SHOWN, SPLITS, pipelineReport, splitBy, type PipelineLead, type PipelineReport as Figures, type Split, type SplitRow } from '../pipeline.ts';

const SPLIT_ROWS = 8;

function useMonthNames() {
  const { language } = useI18n();
  return useMemo(() => {
    const locale = language === 'he' ? 'he-IL' : 'en-GB';
    const short = new Intl.DateTimeFormat(locale, { month: language === 'he' ? 'numeric' : 'short', timeZone: 'UTC' });
    const long = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const first = (month: string) => new Date(`${month}-01T00:00:00Z`);
    return { short: (month: string) => short.format(first(month)), long: (month: string) => long.format(first(month)) };
  }, [language]);
}

function Tiles({ figures }: { figures: Figures }) {
  const { t } = useI18n();
  const format = useFormat();
  const { open, won, closed, winRate, forecast, daysToWin } = figures;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label={t('reports.pipeline.open')} value={open.value} format={format.usdShort} to="/flow?needs=all"
        detail={[t('reports.pipeline.leads', { count: open.count }), forecast === null ? null : t('reports.pipeline.forecast', { value: format.usdShort(forecast) })].filter(Boolean).join(' · ')} />
      <StatTile label={t('reports.pipeline.won')} value={won.revenue} format={format.usdShort}
        detail={[t('reports.pipeline.clients', { count: won.count }), won.withoutRevenue === 0 ? null : t('reports.pipeline.noAmount', { count: won.withoutRevenue })].filter(Boolean).join(' · ')} />
      <StatTile label={t('reports.pipeline.rate')} value={winRate === null ? null : Math.round(winRate * 100)} format={(value) => format.percent(value / 100)}
        detail={winRate === null ? t('reports.pipeline.rateTooFew', { closed, needed: MIN_CLOSED_FOR_RATE }) : t('reports.pipeline.rateOf', { won: won.count, closed })} />
      <StatTile label={t('reports.pipeline.days')} value={daysToWin} format={format.number} detail={daysToWin === null ? t('reports.pipeline.daysNone') : t('reports.pipeline.daysHint')} />
    </div>
  );
}

function QuietLeads({ quiet, staleDays }: { quiet: Figures['quiet']; staleDays: number }) {
  const { t } = useI18n();
  const format = useFormat();
  if (quiet.length === 0) return null;
  const more = quiet.length - QUIET_SHOWN;
  return (
    <Section title={t('reports.pipeline.quiet')} badge={<CountBadge count={quiet.length} tone="quiet" label={t('reports.pipeline.leads', { count: quiet.length })} />}>
      <p className="-mt-1.5 mb-2.5 text-sm text-muted">{t('reports.pipeline.quietHint', { days: staleDays })}</p>
      <ul aria-label={t('reports.pipeline.quiet')} className="divide-y divide-line rounded-card border border-line">
        {quiet.slice(0, QUIET_SHOWN).map(({ lead, days }) => (
          <li key={lead.id}>
            <Link to={`/leads/${lead.id}`} className="flex min-h-[52px] items-center gap-3 px-4 py-2 text-sm transition-colors transition-ui hover:bg-hover">
              <span className="min-w-0 flex-1">
                <bdi className="block truncate font-semibold text-fg">{lead.company_name}</bdi>
                <bdi className="block truncate text-xs text-subtle">{lead.business_need}</bdi>
              </span>
              <span className="shrink-0 text-xs text-muted max-md:hidden">{lead.owner_name}</span>
              <span className="tabular w-24 shrink-0 text-end text-xs text-signal-fg">{t('reports.pipeline.quietDays', { count: days })}</span>
              <span className="tabular w-20 shrink-0 text-end font-medium">{lead.expected_usd > 0 ? format.usdShort(lead.expected_usd) : '—'}</span>
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="mt-2 text-xs text-subtle">{t('reports.pipeline.quietMore', { count: more })}</p>}
    </Section>
  );
}

function WhereFrom({ leads, now }: { leads: readonly PipelineLead[]; now: Date }) {
  const { t } = useI18n();
  const format = useFormat();
  const [split, setSplit] = useState<Split>('market');
  const [all, setAll] = useState(false);
  const rows = useMemo(() => splitBy(leads, split, now), [leads, split, now]);
  const most = Math.max(0, ...rows.map((row) => row.value));
  const nameOf = (row: SplitRow): string => {
    if (split === 'kind') return t(`companies.kind.${companyKindOf(row.key)}`);
    if (split === 'model') {
      const model = DEAL_MODELS.find((value) => value === row.key);
      return model === undefined ? t('reports.pipeline.noModel') : dealModelLabel(t, model);
    }
    return row.name ?? (split === 'owner' ? t('outreach.report.noOwner') : t('reports.pipeline.unknown'));
  };
  const columns: DataColumn<SplitRow>[] = [
    { key: 'name', label: t(`reports.pipeline.by.${split}`), render: (row) => <span dir="auto" className="block truncate font-semibold">{nameOf(row)}</span> },
    { key: 'value', label: t('reports.pipeline.openValue'), width: '220px', render: (row) => (row.open === 0 ? <span className="text-subtle">—</span> : (
      <span className="flex items-center gap-3">
        <span className="w-20 max-md:hidden"><ProgressBar value={row.value} max={most} label={t('reports.pipeline.openValue')} /></span>
        <span className="tabular">{format.usdShort(row.value)}</span>
        <span className="text-xs text-subtle">{t('reports.pipeline.leads', { count: row.open })}</span>
      </span>
    )) },
    { key: 'won', label: t('reports.pipeline.wonOfClosed'), numeric: true, width: '130px', priority: 2, render: (row) => (row.closed === 0
      ? <span className="text-subtle">—</span> : t('reports.pipeline.rateOf', { won: row.won, closed: row.closed })) },
    { key: 'revenue', label: t('reports.pipeline.revenue'), numeric: true, width: '120px', priority: 2, render: (row) => (row.revenue === 0
      ? <span className="text-subtle">—</span> : format.usdShort(row.revenue)) },
  ];
  return (
    <Section title={t('reports.pipeline.whereFrom')} actions={(
      <SegmentedControl<Split> label={t('reports.pipeline.whereFrom')} value={split} onChange={(next) => { setSplit(next); setAll(false); }}
        options={SPLITS.map((key) => ({ key, label: t(`reports.pipeline.by.${key}`) }))} />
    )}>
      <DataTable caption={t('reports.pipeline.whereFrom')} columns={columns} rows={all ? rows : rows.slice(0, SPLIT_ROWS)} rowKey={(row) => row.key} />
      {!all && rows.length > SPLIT_ROWS && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(true)}>{t('reports.pipeline.showAll', { count: rows.length })}</Button>}
    </Section>
  );
}

function Report({ leads }: { leads: readonly PipelineLead[] }) {
  const { t } = useI18n();
  const format = useFormat();
  const months = useMonthNames();
  const settings = useQuery(outreachSettingsQuery());
  const staleDays = settings.data?.stale_days ?? DEFAULT_STALE_DAYS;
  const [now] = useState(() => new Date());
  const figures = useMemo(() => pipelineReport(leads, { now, staleDays }), [leads, now, staleDays]);
  return (
    <>
      <Tiles figures={figures} />
      <QuietLeads quiet={figures.quiet} staleDays={staleDays} />
      <div className="grid gap-x-10 gap-y-7 md:grid-cols-2">
        <Section title={t('reports.pipeline.byStage')}>
          <BarList label={t('reports.pipeline.byStage')} items={figures.stages.map(({ stage, count, value }) => ({
            key: stage, label: leadStageLabel(t, stage), value,
            text: count === 0 ? '—' : `${format.usd(value)} · ${t('reports.pipeline.leads', { count })}`,
          }))} />
        </Section>
        <Section title={t('reports.pipeline.byMonth')}>
          {figures.won.revenue === 0 ? <p className="text-sm text-subtle">{t('reports.pipeline.byMonthEmpty')}</p> : (
            <ColumnChart label={t('reports.pipeline.byMonth')} heads={[t('reports.pipeline.month'), t('reports.pipeline.revenue')]}
              columns={figures.months.map(({ month, count, revenue }) => ({
                key: month, tick: months.short(month), label: months.long(month), value: revenue, cap: format.usdShort(revenue),
                detail: count === 0 ? format.usd(0) : `${format.usd(revenue)} · ${t('reports.pipeline.clients', { count })}`,
              }))} />
          )}
        </Section>
      </div>
      <WhereFrom leads={leads} now={now} />
    </>
  );
}

export function PipelineReport() {
  const { t } = useI18n();
  const profile = useProfile();
  const [mine, setMine] = useState(false);
  const [kind, setKind] = useState<CompanyKind | null>(null);
  const query = useQuery(pipelineLeadsQuery());
  return (
    <>
      <FilterBar>
        <SegmentedControl label={t('reports.pipeline.whose')} value={mine ? 'mine' : 'all'} onChange={(next) => setMine(next === 'mine')}
          options={[{ key: 'all', label: t('reports.pipeline.everyone') }, { key: 'mine', label: t('reports.pipeline.mine') }]} />
        <CompanyKindControl value={kind} onChange={setKind} />
      </FilterBar>
      <div className="mx-auto flex max-w-[1080px] flex-col gap-7 p-3 md:p-5">
        <Loaded query={query} skeleton={<SkeletonRows rows={6} />}>
          {(all) => {
            const shown = all.filter((lead) => (!mine || lead.owner_id === profile.id) && (kind === null || lead.kind === kind));
            return shown.length === 0 ? (
              <EmptyState icon={BarChart3} title={t('reports.pipeline.empty')} action={<ButtonLink to="/review" variant="primary">{t('leads.goReview')}</ButtonLink>}>
                {t('reports.pipeline.emptyHint')}
              </EmptyState>
            ) : <Report leads={shown} />;
          }}
        </Loaded>
      </div>
    </>
  );
}

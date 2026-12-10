// Companies: every company the team works with or may work with, as one dense list. Search and the filters work on
// the loaded list (at most 500 companies); a row opens the company page.

import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Download, Plus } from 'lucide-react';
import { MARKETS, SIZE_BANDS, type SizeBand } from '@ymt/domain';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import {
  Avatar, Badge, Button, CountBadge, DataTable, EmptyState, FilterBar, FilterChip, IconButton, Notice, PageBody, PageHeader, SearchField, SegmentedControl,
  useHotkeys, type DataColumn, type DataSort,
} from '@/shared/ui/index.ts';
import { COMPANY_LIST_LIMIT, companiesListQuery } from '../api.ts';
import { NewCompanyDialog } from '../components/NewCompanyDialog.tsx';
import { marketLabel, rangeText, sizeBandLabel, sizeBandOf } from '../labels.ts';
import type { CompanyListRow, Market } from '../types.ts';

type Segment = 'all' | 'flow' | 'clients';
type SortKey = 'name' | 'deal_value' | 'last_activity';
const LISTED_BANDS: readonly SizeBand[] = SIZE_BANDS.filter((band) => band !== 'unknown' && band !== 'spans_multiple');

/** The markets the company fits, in the fixed order of the markets. */
function targetMarkets(row: CompanyListRow): Market[] {
  return MARKETS.filter((market) => row.markets[market]?.fit === 'fit');
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function CompaniesPage() {
  const { t, language } = useI18n();
  const format = useFormat();
  const navigate = useNavigate();
  const list = useQuery(companiesListQuery());
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<Segment>('all');
  const [market, setMarket] = useState<Market | null>(null);
  const [size, setSize] = useState<SizeBand | null>(null);
  const [sector, setSector] = useState<string | null>(null);
  const [sort, setSort] = useState<DataSort>({ key: 'name', direction: 'asc' });
  // The old address of the new-company form arrives here as /companies?new=1.
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(() => params.get('new') === '1');
  useHotkeys({ n: () => setCreating(true) });

  const all = useMemo(() => list.data ?? [], [list.data]);
  const sectors = useMemo(() => [...new Set(all.map((row) => row.industry))].sort((a, b) => a.localeCompare(b, language)), [all, language]);

  const rows = useMemo(() => {
    const wanted = search.trim().toLocaleLowerCase();
    const matching = all.filter((row) => {
      if (segment === 'clients' && !row.is_client) return false;
      if (segment === 'flow' && (!row.in_flow || row.is_client)) return false;
      if (market !== null && !targetMarkets(row).includes(market)) return false;
      if (size !== null && sizeBandOf(row.employees_min, row.employees_max) !== size) return false;
      if (sector !== null && row.industry !== sector) return false;
      if (wanted === '') return true;
      return [row.name, row.industry, row.main_contact?.full_name ?? ''].some((text) => text.toLocaleLowerCase().includes(wanted));
    });
    const direction = sort.direction === 'asc' ? 1 : -1;
    const compare: Record<SortKey, (a: CompanyListRow, b: CompanyListRow) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, language),
      deal_value: (a, b) => a.open_lead_value - b.open_lead_value,
      last_activity: (a, b) => a.last_activity_at.localeCompare(b.last_activity_at),
    };
    const by = compare[sort.key as SortKey] ?? compare.name;
    return [...matching].sort((a, b) => direction * by(a, b));
  }, [all, search, segment, market, size, sector, sort, language]);

  function onSort(key: string) {
    // A first click on a number or a date shows the largest or the latest first.
    setSort((previous) => (previous.key === key
      ? { key, direction: previous.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: key === 'name' ? 'asc' : 'desc' }));
  }

  function exportCsv() {
    const header = [t('companies.column.company'), t('companies.field.industry'), t('companies.field.country'), t('companies.column.status'),
      t('companies.field.employees'), t('companies.column.market'), t('companies.column.contact'), t('companies.column.dealValue'), t('companies.column.lastActivity')];
    const lines = rows.map((row) => [
      row.name, row.industry, row.country, statusText(row), rangeText(row.employees_min, row.employees_max, String), targetMarkets(row).map((item) => marketLabel(t, item)).join(' / '),
      row.main_contact?.full_name ?? null, row.open_leads > 0 ? row.open_lead_value : null, row.last_activity_at.slice(0, 10),
    ].map(csvCell).join(','));
    // The byte-order mark makes spreadsheet programs read Hebrew correctly.
    const url = URL.createObjectURL(new Blob([String.fromCharCode(0xfeff) + [header.map(csvCell).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'companies.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  const statusText = (row: CompanyListRow) => (row.is_client ? t('companies.client') : row.in_flow ? t('companies.inFlow') : t('companies.prospect'));

  const columns: DataColumn<CompanyListRow>[] = [
    { key: 'name', label: t('companies.column.company'), sortable: true, render: (row) => (
      <span className="flex items-center gap-2.5">
        <Avatar name={row.name} shape="company" size={32} />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-fg"><bdi>{row.name}</bdi></span>
          <span className="block truncate text-xs text-subtle"><bdi>{row.industry}</bdi></span>
        </span>
      </span>
    ) },
    { key: 'status', label: t('companies.column.status'), width: '110px', render: (row) => (
      <Badge tone={row.is_client ? 'success' : row.in_flow ? 'info' : 'neutral'} dot>{statusText(row)}</Badge>
    ) },
    { key: 'size', label: t('companies.column.size'), width: '110px', priority: 3, render: (row) => {
      const band = sizeBandOf(row.employees_min, row.employees_max);
      return band ? sizeBandLabel(t, band) : null;
    } },
    { key: 'market', label: t('companies.column.market'), width: '140px', priority: 2, render: (row) => {
      const fits = targetMarkets(row);
      return fits.length === 0 ? null : fits.map((item) => marketLabel(t, item)).join(' · ');
    } },
    { key: 'contact', label: t('companies.column.contact'), width: '18%', priority: 2, render: (row) => (row.main_contact ? (
      <span className="flex items-center gap-1.5"><Avatar name={row.main_contact.full_name} /><span className="truncate"><bdi>{row.main_contact.full_name}</bdi></span></span>
    ) : null) },
    { key: 'deal_value', label: t('companies.column.dealValue'), width: '120px', priority: 2, numeric: true, sortable: true,
      render: (row) => (row.open_leads > 0 ? <bdi>{format.usd(row.open_lead_value)}</bdi> : null) },
    { key: 'last_activity', label: t('companies.column.lastActivity'), width: '120px', priority: 3, sortable: true,
      render: (row) => <time dateTime={row.last_activity_at} className="text-subtle">{format.date(row.last_activity_at)}</time> },
  ];

  const total = all.length;
  const clients = all.filter((row) => row.is_client).length;
  const inFlow = all.filter((row) => row.in_flow && !row.is_client).length;
  const newButton = <Button icon={Plus} kbd="N" onClick={() => setCreating(true)}>{t('companies.new')}</Button>;
  const clear = t('companies.filter.clear');

  return (
    <PageBody layout="flush">
      <PageHeader
        title={<span className="flex items-center gap-2">{t('nav.companies')}<CountBadge tone="quiet" count={total} label={t('companies.total', { count: total })} /></span>}
        documentTitle={t('nav.companies')}
        actions={<><IconButton icon={Download} label={t('companies.export')} disabled={rows.length === 0} onClick={exportCsv} />{newButton}</>}
      />
      <FilterBar end={list.data && <span className="text-xs text-subtle max-md:hidden">{t('companies.shown', { shown: rows.length, total })}</span>}>
        <SearchField label={t('companies.search')} value={search} onChange={setSearch} />
        <SegmentedControl
          label={t('companies.filter.kind')}
          value={segment}
          onChange={setSegment}
          options={[
            { key: 'all', label: t('companies.filter.all'), count: total },
            { key: 'flow', label: t('companies.inFlow'), count: inFlow },
            { key: 'clients', label: t('companies.filter.clients'), count: clients },
          ]}
        />
        <FilterChip label={t('companies.column.market')} value={market ? marketLabel(t, market) : undefined} clearLabel={clear} onClear={() => setMarket(null)}
          options={MARKETS.map((key) => ({ key, label: marketLabel(t, key) }))} onSelect={(key) => setMarket(MARKETS.find((item) => item === key) ?? null)} />
        <FilterChip label={t('companies.column.size')} value={size ? sizeBandLabel(t, size) : undefined} clearLabel={clear} onClear={() => setSize(null)}
          options={LISTED_BANDS.map((key) => ({ key, label: sizeBandLabel(t, key) }))} onSelect={(key) => setSize(LISTED_BANDS.find((item) => item === key) ?? null)} />
        <FilterChip label={t('companies.field.industry')} value={sector ?? undefined} clearLabel={clear} onClear={() => setSector(null)}
          options={sectors.map((key) => ({ key, label: key }))} onSelect={setSector} />
      </FilterBar>
      {total >= COMPANY_LIST_LIMIT && <div className="px-3 pt-3 md:px-5"><Notice tone="signal" className="mb-0">{t('companies.limitReached', { limit: COMPANY_LIST_LIMIT })}</Notice></div>}
      <DataTable
        caption={t('nav.companies')}
        columns={columns}
        rows={rows}
        sort={sort}
        onSort={onSort}
        onRowClick={(row) => { void navigate(`/companies/${row.id}`); }}
        loading={list.data === undefined && !list.error}
        error={list.data === undefined ? list.error?.message : null}
        onRetry={() => { void list.refetch(); }}
        empty={total === 0
          ? <EmptyState icon={Building2} title={t('companies.empty')} action={newButton}>{t('companies.emptyHint')}</EmptyState>
          : <EmptyState icon={Building2} title={t('companies.noMatch')} />}
      />
      <NewCompanyDialog open={creating} onClose={() => setCreating(false)} />
    </PageBody>
  );
}

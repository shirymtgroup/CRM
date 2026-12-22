// One watch list: its companies, which searches checked them, which became leads and which YMT excluded. Chosen
// companies can be sent to Review as leads or excluded. Searches over the list run in the person's own agent.

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ListChecks, Plus, Send, Trash2, X } from 'lucide-react';
import { leadStatusLabel } from '@/features/leads/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  Badge, Button, ButtonLink, Checkbox, DataTable, EmptyState, ErrorBox, FilterBar, Loaded, PageBody, PageHeader, SearchField, SegmentedControl, Skeleton,
  SkeletonRows, SourceLink, StatusBadge, statusTone, useConfirm, useToast, type DataColumn,
} from '@/shared/ui/index.ts';
import { deleteWatchList, excludeCompany, exclusionsQuery, watchListQuery, type Exclusion, type SendResult, type WatchEntry, type WatchListDetail } from '../api.ts';
import { ImportListDialog, type ImportDone } from '../components/ImportListDialog.tsx';
import { MAX_SEND, SendToReviewDialog } from '../components/SendToReviewDialog.tsx';

const FILTERS = ['all', 'unchecked', 'lead', 'excluded'] as const;
type Filter = (typeof FILTERS)[number];
/** Rows drawn at once; the search finds the others. */
const SHOWN = 300;

/** Entries matching an excluded company, by name key or website domain. */
export function excludedIds(entries: readonly WatchEntry[], exclusions: readonly Pick<Exclusion, 'name_key' | 'domain'>[]): Set<number> {
  const keys = new Set(exclusions.flatMap((row) => (row.name_key ? [row.name_key] : [])));
  const domains = new Set(exclusions.flatMap((row) => (row.domain ? [row.domain] : [])));
  return new Set(entries.filter((entry) => keys.has(entry.name_key) || (entry.domain !== null && domains.has(entry.domain))).map((entry) => entry.id));
}

const lastCheck = (entry: WatchEntry): string | null => Object.values(entry.checks).map((check) => check.at).filter(Boolean).sort().at(-1) ?? null;

function ListRecord({ list }: { list: WatchListDetail }) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const exclusions = useQuery(exclusionsQuery('company'));
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [dialog, setDialog] = useState<'add' | 'send' | null>(null);
  const remove = useAction(async () => {
    await deleteWatchList(list.id);
    return true;
  }, { invalidates: [['watch_lists']] });
  const exclude = useAction(async (entries: WatchEntry[]) => {
    const failed: string[] = [];
    for (const entry of entries) {
      try {
        await excludeCompany({ name: entry.name, website: entry.website, category: null, reason: t('lists.watch.excludeReason', { list: list.name }) });
      } catch (error) {
        failed.push(`${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { done: entries.length - failed.length, failed };
  }, { invalidates: [['exclusions'], ['companies'], ['watch_lists', 'detail']] });

  const excluded = excludedIds(list.entries, exclusions.data ?? []);
  const needle = search.trim().toLowerCase();
  const inFilter = (entry: WatchEntry) => (filter === 'unchecked' ? Object.keys(entry.checks).length === 0
    : filter === 'lead' ? entry.lead !== null : filter === 'excluded' ? excluded.has(entry.id) : true);
  const shown = list.entries.filter((entry) => inFilter(entry)
    && (needle === '' || [entry.name, entry.website, entry.country].some((value) => value?.toLowerCase().includes(needle))));
  const visible = shown.slice(0, SHOWN);
  const chosen = list.entries.filter((entry) => selected.has(entry.id));
  const allShownChosen = visible.length > 0 && visible.every((entry) => selected.has(entry.id));
  const counts: Record<Filter, number> = {
    all: list.entries.length,
    unchecked: list.entries.filter((entry) => Object.keys(entry.checks).length === 0).length,
    lead: list.entries.filter((entry) => entry.lead !== null).length,
    excluded: excluded.size,
  };

  const toggle = (id: number, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  };

  async function onDelete() {
    const sure = await confirm({ title: t('lists.watch.deleteTitle', { name: list.name }), body: t('lists.watch.deleteBody', { count: list.entries.length }),
      confirmLabel: t('lists.watch.delete'), tone: 'danger' });
    if (!sure) return;
    if (await remove.run()) {
      toast({ tone: 'success', title: t('lists.watch.deleted', { name: list.name }) });
      void navigate('/lists');
    }
  }

  async function onExclude() {
    const sure = await confirm({ title: t('lists.watch.excludeTitle', { count: chosen.length }), body: t('lists.watch.excludeBody'), confirmLabel: t('lists.watch.exclude') });
    if (!sure) return;
    const result = await exclude.run(chosen);
    if (!result) return;
    setSelected(new Set());
    toast(result.failed.length === 0
      ? { tone: 'success', title: t('lists.watch.excluded', { count: result.done }) }
      : { tone: 'error', title: t('lists.watch.excludedSome', { count: result.done, failed: result.failed.length }), body: result.failed.slice(0, 5).join(' · ') });
  }

  function sent(result: SendResult) {
    setDialog(null);
    setSelected(new Set());
    const skipped = result.skipped.map((item) => `${item.name}: ${item.reason}`);
    toast({
      tone: result.skipped.length > 0 ? 'error' : 'success',
      title: t('lists.send.done', { created: result.created.length, existing: result.existing.length, skipped: result.skipped.length }),
      body: skipped.length > 0 ? skipped.slice(0, 5).join(' · ') : undefined,
      action: result.created.length > 0 ? { label: t('lists.send.openReview'), onClick: () => { void navigate('/review'); } } : undefined,
    });
  }

  function added(result: ImportDone) {
    setDialog(null);
    toast({ tone: 'success', title: t('lists.import.done', { added: format.number(result.added), skipped: format.number(result.skipped) }) });
  }

  const columns: DataColumn<WatchEntry>[] = [
    { key: 'select', width: '44px', label: (
      <Checkbox aria-label={t('lists.watch.selectShown')} checked={allShownChosen}
        onChange={(event) => setSelected(event.target.checked ? new Set([...selected, ...visible.map((entry) => entry.id)]) : new Set([...selected].filter((id) => !visible.some((entry) => entry.id === id))))} />
    ), render: (entry) => (
      <Checkbox aria-label={t('lists.watch.select', { name: entry.name })} checked={selected.has(entry.id)} onClick={(event) => event.stopPropagation()}
        onChange={(event) => toggle(entry.id, event.target.checked)} />
    ) },
    { key: 'name', label: t('lists.column.name'), render: (entry) => (
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span dir="auto" className="truncate font-semibold text-fg">{entry.name}</span>
          {excluded.has(entry.id) && <Badge tone="danger">{t('lists.watch.excludedBadge')}</Badge>}
          {entry.card_data && <Badge tone="agent">{t('lists.watch.cardData')}</Badge>}
        </span>
        {entry.website && <span dir="ltr" className="block truncate text-xs text-subtle">{entry.domain ?? entry.website}</span>}
      </span>
    ) },
    { key: 'country', label: t('lists.column.country'), width: '14%', priority: 2, render: (entry) => <bdi>{entry.country}</bdi> },
    { key: 'checked', label: t('lists.column.lastChecked'), width: '16%', priority: 2, render: (entry) => {
      const at = lastCheck(entry);
      return at ? format.date(at) : <span className="text-subtle">{t('lists.watch.notChecked')}</span>;
    } },
    { key: 'lead', label: t('lists.column.lead'), width: '18%', render: (entry) => (entry.lead
      ? (
        <Link to={`/leads/${entry.lead.id}`} onClick={(event) => event.stopPropagation()} className="inline-flex">
          <StatusBadge tone={statusTone('lead', entry.lead.status)}>{leadStatusLabel(t, entry.lead.status)}</StatusBadge>
        </Link>
      )
      : null) },
  ];

  return (
    <>
      <PageHeader
        title={list.name}
        breadcrumb={[{ label: t('nav.lists'), to: '/lists' }]}
        actions={(
          <>
            <Button variant="secondary" icon={Trash2} loading={remove.busy} onClick={() => { void onDelete(); }}>{t('lists.watch.delete')}</Button>
            <Button icon={Plus} onClick={() => setDialog('add')}>{t('lists.watch.addCompanies')}</Button>
          </>
        )}
      />
      <div className="flex flex-col gap-1 px-3 pt-4 md:px-5">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span>{t('lists.watch.summary', { count: format.number(counts.all), checked: format.number(counts.all - counts.unchecked), leads: format.number(counts.lead) })}</span>
          <span>{list.creator ? `${list.creator} · ` : ''}{format.date(list.created_at)}</span>
          {list.source_url && <SourceLink href={list.source_url} />}
        </p>
        {list.source_note && <p dir="auto" className="text-sm text-muted">{list.source_note}</p>}
        <ErrorBox message={remove.error ?? exclude.error} />
      </div>
      <FilterBar end={(
        <SegmentedControl label={t('lists.watch.show')} value={filter} onChange={setFilter}
          options={FILTERS.map((key) => ({ key, label: t(`lists.watch.filter.${key}`), count: counts[key] }))} />
      )}>
        <SearchField label={t('lists.watch.search')} value={search} onChange={setSearch} />
      </FilterBar>
      {chosen.length > 0 && (
        <div role="region" aria-label={t('lists.watch.selection')} className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-primary-soft px-3 py-2 md:px-5">
          <span className="text-sm font-semibold">{t('lists.watch.selected', { count: chosen.length })}</span>
          <Button size="sm" icon={Send} disabled={chosen.length > MAX_SEND} disabledReason={t('lists.send.tooMany', { max: MAX_SEND })} onClick={() => setDialog('send')}>
            {t('lists.watch.sendToReview')}
          </Button>
          <Button size="sm" variant="secondary" loading={exclude.busy} onClick={() => { void onExclude(); }}>{t('lists.watch.exclude')}</Button>
          <Button size="sm" variant="ghost" icon={X} offlineOk onClick={() => setSelected(new Set())}>{t('lists.watch.clear')}</Button>
        </div>
      )}
      <DataTable caption={list.name} columns={columns} rows={visible} onRowClick={(entry) => toggle(entry.id, !selected.has(entry.id))}
        empty={list.entries.length === 0
          ? <EmptyState icon={ListChecks} title={t('lists.watch.noCompanies')} action={<Button icon={Plus} onClick={() => setDialog('add')}>{t('lists.watch.addCompanies')}</Button>} />
          : <EmptyState title={t('lists.noMatch')} />} />
      {shown.length > SHOWN && <p className="px-5 py-3 text-sm text-subtle">{t('lists.showing', { shown: SHOWN, count: format.number(shown.length) })}</p>}
      <ImportListDialog open={dialog === 'add'} list={list} onClose={() => setDialog(null)} onDone={added} />
      <SendToReviewDialog open={dialog === 'send'} listId={list.id} entryIds={chosen.map((entry) => entry.id)} onClose={() => setDialog(null)} onDone={sent} />
    </>
  );
}

export function WatchListPage() {
  const { t } = useI18n();
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const list = useQuery({ ...watchListQuery(valid ? id : 0), enabled: valid });
  const notFound = (
    <>
      <PageHeader title={t('lists.watch.notFound')} breadcrumb={[{ label: t('nav.lists'), to: '/lists' }]} />
      <EmptyState icon={ListChecks} title={t('lists.watch.notFound')} action={<ButtonLink to="/lists">{t('lists.watch.backToLists')}</ButtonLink>} />
    </>
  );
  return (
    <PageBody layout="flush">
      {valid
        ? (
          <Loaded query={list} skeleton={<div className="flex flex-col gap-4 p-5"><Skeleton className="h-6 w-64" /><SkeletonRows rows={8} /></div>}>
            {(data) => (data === null ? notFound : <ListRecord key={data.id} list={data} />)}
          </Loaded>
        )
        : notFound}
    </PageBody>
  );
}

// Lists: the watch lists the agents check, the companies YMT does not want suggested again, and SHEPHA's list.
// Do-not-contact is Outreach's list (features/outreach/components/DoNotContact.tsx). The tab is in the address (?tab=watch|excluded|shepha|contact).

import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, Building2, ListChecks, Plus, Trash2, Upload } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  Button, DataTable, EmptyState, ErrorBox, FilterBar, IconButton, InlineEdit, PageBody, PageHeader, SearchField, Tabs, useConfirm, useToast,
  type DataColumn, type Tab,
} from '@/shared/ui/index.ts';
import { exclusionsQuery, removeExclusion, updateExclusionCategory, watchListsQuery, type Exclusion, type WatchListRow } from '../api.ts';
import { AddDoNotContactDialog, DoNotContactList } from '@/features/outreach/components/DoNotContact.tsx';
import { ExcludeDialog } from '../components/ExcludeDialog.tsx';
import { ImportListDialog, type ImportDone } from '../components/ImportListDialog.tsx';
import { ShephaImportDialog } from '../components/ShephaImportDialog.tsx';

export const LIST_TABS = ['watch', 'excluded', 'shepha', 'contact'] as const;
type ListTab = (typeof LIST_TABS)[number];
/** Rows shown at once in the long lists; the search finds the others. */
const SHOWN = 200;

type ExclusionRow = Exclusion & { creator: { display_name: string } | null };

function matches(row: ExclusionRow, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === '') return true;
  return [row.name, row.domain, row.category, row.reason, row.registry_number].some((value) => value?.toLowerCase().includes(needle));
}

function WatchLists() {
  const { t } = useI18n();
  const format = useFormat();
  const navigate = useNavigate();
  const lists = useQuery(watchListsQuery());
  const columns: DataColumn<WatchListRow>[] = [
    { key: 'name', label: t('lists.column.list'), render: (row) => (
      <span className="min-w-0">
        <span dir="auto" className="block truncate font-semibold text-fg">{row.name}</span>
        {(row.source_note || row.source_url) && <span dir="auto" className="block truncate text-xs text-subtle">{row.source_note ?? row.source_url}</span>}
      </span>
    ) },
    { key: 'entries', label: t('lists.column.companies'), numeric: true, width: '110px', render: (row) => format.number(row.entries) },
    { key: 'checked', label: t('lists.column.checked'), numeric: true, width: '110px', priority: 2, render: (row) => format.number(row.checked) },
    { key: 'found', label: t('lists.column.found'), numeric: true, width: '110px', priority: 2, render: (row) => format.number(row.found) },
    { key: 'added', label: t('lists.column.added'), width: '180px', priority: 3, render: (row) => (
      <span className="text-muted">{row.creator ? `${row.creator} · ` : ''}{format.date(row.created_at)}</span>
    ) },
  ];
  return (
    <DataTable caption={t('lists.tab.watch')} columns={columns} rows={lists.data ?? []} onRowClick={(row) => { void navigate(`/lists/watch/${row.id}`); }}
      loading={lists.data === undefined && !lists.error} error={lists.data === undefined ? lists.error?.message : null} onRetry={() => { void lists.refetch(); }}
      empty={<EmptyState icon={ListChecks} title={t('lists.watch.empty')}>{t('lists.watch.emptyHint')}</EmptyState>} />
  );
}

function ExcludedCompanies() {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const confirm = useConfirm();
  const rows = useQuery(exclusionsQuery('company'));
  const [search, setSearch] = useState('');
  const remove = useAction(async (id: number) => {
    await removeExclusion(id);
    return true;
  }, { invalidates: [['exclusions'], ['companies'], ['watch_lists', 'detail']] });
  const all = rows.data ?? [];
  const shown = all.filter((row) => matches(row, search));

  async function onRemove(row: ExclusionRow) {
    const sure = await confirm({ title: t('lists.excluded.removeTitle', { name: row.name ?? '' }), body: t('lists.excluded.removeBody'), confirmLabel: t('lists.excluded.remove'), tone: 'danger' });
    if (!sure) return;
    if (await remove.run(row.id)) toast({ tone: 'success', title: t('lists.excluded.removed', { name: row.name ?? '' }) });
  }

  const columns: DataColumn<ExclusionRow>[] = [
    { key: 'name', label: t('lists.column.name'), render: (row) => <span className="font-semibold text-fg"><bdi>{row.name}</bdi></span> },
    { key: 'domain', label: t('lists.column.website'), width: '18%', priority: 2, render: (row) => (row.domain ? <span dir="ltr" className="text-muted">{row.domain}</span> : null) },
    { key: 'category', label: t('lists.column.category'), width: '18%', render: (row) => (
      <InlineEdit label={t('lists.excluded.editCategory', { name: row.name ?? '' })} placeholder={t('lists.excluded.addCategory')} value={row.category}
        onError={(message) => toast({ tone: 'error', title: message })}
        onSave={async (next) => {
          if ((next ?? '').length > 100) throw new Error(t('lists.problem.tooLong', { max: 100 }));
          await updateExclusionCategory(row.id, next);
          await rows.refetch();
        }} />
    ) },
    { key: 'reason', label: t('lists.column.reason'), priority: 3, render: (row) => <span dir="auto" className="line-clamp-2 text-muted">{row.reason}</span> },
    { key: 'added', label: t('lists.column.added'), width: '150px', priority: 3, render: (row) => <span className="text-muted">{format.date(row.created_at)}</span> },
    { key: 'remove', label: <span className="sr-only">{t('lists.excluded.remove')}</span>, width: '68px', render: (row) => (
      <IconButton icon={Trash2} size="sm" label={t('lists.excluded.removeName', { name: row.name ?? '' })} disabled={remove.busy} onClick={(event) => { event.stopPropagation(); void onRemove(row); }} />
    ) },
  ];

  return (
    <>
      <FilterBar>
        <SearchField label={t('lists.excluded.search')} value={search} onChange={setSearch} />
      </FilterBar>
      {remove.error && <div className="px-5 pt-3"><ErrorBox message={t('lists.excluded.removeFailed', { reason: remove.error })} /></div>}
      <DataTable caption={t('lists.tab.excluded')} columns={columns} rows={shown.slice(0, SHOWN)}
        loading={rows.data === undefined && !rows.error} error={rows.data === undefined ? rows.error?.message : null} onRetry={() => { void rows.refetch(); }}
        empty={search ? <EmptyState title={t('lists.noMatch')} /> : <EmptyState icon={Ban} title={t('lists.excluded.empty')}>{t('lists.excluded.emptyHint')}</EmptyState>} />
      {shown.length > SHOWN && <p className="px-5 py-3 text-sm text-subtle">{t('lists.showing', { shown: SHOWN, count: format.number(shown.length) })}</p>}
    </>
  );
}

function ShephaList() {
  const { t } = useI18n();
  const format = useFormat();
  const rows = useQuery(exclusionsQuery('shepha'));
  const [search, setSearch] = useState('');
  const all = rows.data ?? [];
  const shown = all.filter((row) => matches(row, search));
  const columns: DataColumn<ExclusionRow>[] = [
    { key: 'name', label: t('lists.column.name'), render: (row) => <span className="font-semibold text-fg"><bdi>{row.name}</bdi></span> },
    { key: 'domain', label: t('lists.column.website'), width: '22%', priority: 2, render: (row) => (row.domain ? <span dir="ltr" className="text-muted">{row.domain}</span> : null) },
    { key: 'registry', label: t('lists.column.registry'), width: '140px', priority: 2, render: (row) => <bdi dir="ltr" className="tabular">{row.registry_number}</bdi> },
    { key: 'note', label: t('lists.column.notes'), priority: 3, render: (row) => <span dir="auto" className="line-clamp-2 text-muted">{row.reason}</span> },
  ];
  return (
    <>
      <FilterBar end={all.length > 0 ? <span className="text-sm text-muted">{t('lists.shepha.count', { count: format.number(all.length) })}</span> : undefined}>
        <SearchField label={t('lists.shepha.search')} value={search} onChange={setSearch} />
      </FilterBar>
      <DataTable caption={t('lists.tab.shepha')} columns={columns} rows={shown.slice(0, SHOWN)}
        loading={rows.data === undefined && !rows.error} error={rows.data === undefined ? rows.error?.message : null} onRetry={() => { void rows.refetch(); }}
        empty={search ? <EmptyState title={t('lists.noMatch')} /> : <EmptyState icon={Building2} title={t('lists.shepha.empty')}>{t('lists.shepha.emptyHint')}</EmptyState>} />
      {shown.length > SHOWN && <p className="px-5 py-3 text-sm text-subtle">{t('lists.showing', { shown: SHOWN, count: format.number(shown.length) })}</p>}
    </>
  );
}

export function ListsPage() {
  const { t } = useI18n();
  const format = useFormat();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: ListTab = LIST_TABS.find((key) => key === asked) ?? 'watch';
  const [dialog, setDialog] = useState<'import' | 'exclude' | 'shepha' | 'contact' | null>(null);
  const excluded = useQuery({ ...exclusionsQuery('company'), enabled: tab === 'excluded' });
  const shepha = useQuery({ ...exclusionsQuery('shepha'), enabled: tab === 'shepha' });
  const categories = [...new Set((excluded.data ?? []).flatMap((row) => (row.category ? [row.category] : [])))].sort();

  const tabs: Tab<ListTab>[] = [
    { key: 'watch', label: t('lists.tab.watch') },
    { key: 'excluded', label: t('lists.tab.excluded') },
    { key: 'shepha', label: t('lists.tab.shepha') },
    { key: 'contact', label: t('lists.tab.contact') },
  ];
  const action = {
    watch: <Button icon={Plus} onClick={() => setDialog('import')}>{t('lists.watch.new')}</Button>,
    excluded: <Button icon={Plus} onClick={() => setDialog('exclude')}>{t('lists.excluded.add')}</Button>,
    shepha: <Button icon={Upload} variant="secondary" onClick={() => setDialog('shepha')}>{t('lists.shepha.importTitle')}</Button>,
    contact: <Button icon={Plus} onClick={() => setDialog('contact')}>{t('dnc.add')}</Button>,
  }[tab];

  function imported(result: ImportDone) {
    setDialog(null);
    toast({ tone: 'success', title: t('lists.import.done', { added: format.number(result.added), skipped: format.number(result.skipped) }) });
    void navigate(`/lists/watch/${result.listId}`);
  }

  return (
    <PageBody layout="flush">
      <PageHeader title={t('nav.lists')} actions={action} />
      <Tabs inset tabs={tabs} active={tab} label={t('nav.lists')} onChange={(key) => setParams(key === 'watch' ? {} : { tab: key }, { replace: true })}>
        {tab === 'watch' && <WatchLists />}
        {tab === 'excluded' && <ExcludedCompanies />}
        {tab === 'shepha' && <ShephaList />}
        {tab === 'contact' && <DoNotContactList />}
      </Tabs>
      <AddDoNotContactDialog open={dialog === 'contact'} onClose={() => setDialog(null)}
        onDone={() => { setDialog(null); toast({ tone: 'success', title: t('dnc.added') }); }} />
      <ImportListDialog open={dialog === 'import'} onClose={() => setDialog(null)} onDone={imported} />
      <ExcludeDialog open={dialog === 'exclude'} categories={categories} onClose={() => setDialog(null)}
        onDone={() => { setDialog(null); toast({ tone: 'success', title: t('lists.excluded.added') }); }} />
      <ShephaImportDialog open={dialog === 'shepha'} current={shepha.data?.length ?? 0} onClose={() => setDialog(null)}
        onDone={(count) => { setDialog(null); toast({ tone: 'success', title: t('lists.shepha.replaced', { count: format.number(count) }) }); }} />
    </PageBody>
  );
}

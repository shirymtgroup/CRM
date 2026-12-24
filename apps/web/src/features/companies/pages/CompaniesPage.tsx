// Companies: the board the team works its outreach from, in place of its tracker sheet. Every company once, grouped
// (by status unless the person chose otherwise) and sorted inside the groups; cells edit in place, several companies
// can be changed at once, and a side panel shows one company in full. The list is read in one query (at most 500
// companies); search, filters, grouping and sorting run on it in the browser.

import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Download, Plus } from 'lucide-react';
import type { CompanyKind } from '@ymt/domain';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { downloadText } from '@/shared/lib/download.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { useAddressSwitch } from '@/shared/lib/useAddressSwitch.ts';
import {
  Button, Checkbox, CountBadge, EmptyState, ErrorBox, FilterBar, IconButton, Notice, PageBody, PageHeader, SearchField, Select, SkeletonRows, useHotkeys,
} from '@/shared/ui/index.ts';
import { CompanyKindControl } from '@/features/leads/components/CompanyKind.tsx';
import { COMPANY_LIST_LIMIT, companiesListQuery, mandateOptionsQuery } from '../api.ts';
import { BoardGroupSection } from '../board/BoardGroup.tsx';
import { BulkBar } from '../board/BulkBar.tsx';
import { CompanyDrawer } from '../board/CompanyDrawer.tsx';
import { groupByLabel, groupLook } from '../board/display.ts';
import { boardCsv } from '../board/exportCsv.ts';
import { GROUP_BYS, filterRows, groupRows, sortRows, type BoardPeople, type GroupBy, type OwnerFilter, type SortKey } from '../board/model.ts';
import { collapsedId, useBoardPrefs } from '../board/prefs.ts';
import { useBoardEdits } from '../board/useBoardEdits.ts';
import { NewCompanyDialog } from '../components/NewCompanyDialog.tsx';

const OWNER_ALL = '*';
const OWNER_NONE = '-';

function ownerFilterOf(value: string): OwnerFilter {
  if (value === OWNER_ALL) return { kind: 'all' };
  if (value === OWNER_NONE) return { kind: 'none' };
  return { kind: 'person', id: value };
}

/** Focuses the company's name on the board once React has drawn it. */
function focusCompany(id: number) {
  window.setTimeout(() => document.querySelector<HTMLElement>(`[data-focus-key="open-${id}"]`)?.focus(), 0);
}

export function CompaniesPage() {
  const { t, language } = useI18n();
  const list = useQuery(companiesListQuery());
  const peopleList = useQuery(peopleQuery());
  const mandateList = useQuery(mandateOptionsQuery());
  const { edit, editMany } = useBoardEdits();
  const [prefs, setPrefs] = useBoardPrefs();
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState(OWNER_ALL);
  const [kind, setKind] = useState<CompanyKind | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  // The old address of the new-company form arrives here as /companies?new=1.
  const [params] = useSearchParams();
  const [creating, setCreating] = useAddressSwitch('new', ['name']);
  useHotkeys({ n: () => setCreating(true) });
  const today = todayUtc();

  const people = useMemo<BoardPeople>(() => {
    const rows = peopleList.data ?? [];
    const names = new Map(rows.map((person) => [person.id, person.display_name]));
    return { order: rows.map((person) => person.id), name: (id) => names.get(id) ?? '—' };
  }, [peopleList.data]);
  const mandates = mandateList.data ?? [];

  const all = useMemo(() => list.data ?? [], [list.data]);
  const groups = useMemo(() => {
    const shown = filterRows(all, { search, owner: ownerFilterOf(owner), kind, hideClosed: prefs.hideClosed });
    return groupRows(sortRows(shown, prefs.sort, people, language), prefs.groupBy, people, language);
  }, [all, search, owner, kind, prefs.hideClosed, prefs.sort, prefs.groupBy, people, language]);
  const shownRows = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  // The companies the filters show, collapsed groups included: only these can be selected and changed together.
  const shownIds = useMemo(() => new Set(shownRows.map((row) => row.id)), [shownRows]);
  if (list.data !== undefined && [...selected].some((id) => !shownIds.has(id))) {
    // A company the search or a filter hides leaves the selection, so a bulk change never reaches a row out of sight.
    setSelected(new Set([...selected].filter((id) => shownIds.has(id))));
  }
  const isCollapsed = useCallback((key: string) => prefs.collapsed.includes(collapsedId(prefs.groupBy, key)), [prefs.collapsed, prefs.groupBy]);
  /** The companies the side panel steps through: those in the open groups, in the board's order. */
  const stepRows = useMemo(() => groups.filter((group) => !isCollapsed(group.key)).flatMap((group) => group.rows), [groups, isCollapsed]);

  const openRow = openId === null ? null : (all.find((row) => row.id === openId) ?? null);
  const openIndex = openRow === null ? -1 : stepRows.findIndex((row) => row.id === openRow.id);

  function onSort(key: SortKey) {
    setPrefs((previous) => ({
      sort: previous.sort.key === key ? { key, direction: previous.sort.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' },
    }));
  }

  function toggleGroup(key: string) {
    setPrefs((previous) => {
      const id = collapsedId(previous.groupBy, key);
      return { collapsed: previous.collapsed.includes(id) ? previous.collapsed.filter((item) => item !== id) : [...previous.collapsed, id] };
    });
  }

  function onSelect(ids: readonly number[], on: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function closeDrawer() {
    if (openId !== null) focusCompany(openId);
    setOpenId(null);
  }

  function step(direction: -1 | 1) {
    const next = openIndex === -1 ? stepRows[0] : stepRows[openIndex + direction];
    if (next) setOpenId(next.id);
  }

  const total = all.length;
  const newButton = <Button icon={Plus} kbd="N" onClick={() => setCreating(true)}>{t('companies.new')}</Button>;

  let body;
  if (list.data === undefined && list.error) body = <div className="p-3 md:p-5"><ErrorBox message={list.error.message} onRetry={() => { void list.refetch(); }} /></div>;
  else if (list.data === undefined) body = <div className="p-3 md:p-5"><SkeletonRows rows={6} /></div>;
  else if (total === 0) body = <EmptyState icon={Building2} title={t('companies.empty')} action={newButton}>{t('companies.emptyHint')}</EmptyState>;
  else if (groups.length === 0) body = <EmptyState icon={Building2} title={t('companies.noMatch')} />;
  else {
    const firstOpen = groups.find((group) => !isCollapsed(group.key))?.key;
    body = groups.map((group) => {
      const look = groupLook(t, prefs.groupBy, group.key, people.name, people.order);
      return (
        <BoardGroupSection
          key={`${prefs.groupBy}:${group.key}`}
          groupBy={prefs.groupBy}
          group={group}
          label={look.label}
          color={look.color}
          collapsed={isCollapsed(group.key)}
          onToggle={() => toggleGroup(group.key)}
          sort={prefs.sort}
          onSort={onSort}
          selected={selected}
          onSelect={onSelect}
          openId={openId}
          onOpen={setOpenId}
          titled={group.key === firstOpen}
          people={people}
          mandates={mandates}
          onEdit={edit}
          today={today}
        />
      );
    });
  }

  return (
    <PageBody layout="flush" className="flex flex-col">
      <PageHeader
        title={<span className="flex items-center gap-2">{t('nav.companies')}<CountBadge tone="quiet" count={total} label={t('companies.total', { count: total })} /></span>}
        documentTitle={t('nav.companies')}
        actions={(
          <>
            <IconButton icon={Download} label={t('companies.export')} disabled={shownRows.length === 0}
              onClick={() => downloadText('companies.csv', boardCsv(shownRows, t, people), 'text/csv')} />
            {newButton}
          </>
        )}
      />
      <FilterBar
        wrap
        className="z-10 bg-surface md:sticky md:top-0"
        end={list.data && shownRows.length < total && <span className="text-xs text-subtle">{t('companies.shown', { shown: shownRows.length, total })}</span>}
      >
        <label className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted">
          {t('companies.board.groupBy')}
          <Select
            className="w-auto"
            value={prefs.groupBy}
            onChange={(event) => {
              const groupBy = GROUP_BYS.find((item) => item === event.target.value);
              if (groupBy) setPrefs(() => ({ groupBy: groupBy satisfies GroupBy }));
            }}
          >
            {GROUP_BYS.map((by) => <option key={by} value={by}>{groupByLabel(t, by)}</option>)}
          </Select>
        </label>
        <SearchField label={t('companies.board.search')} placeholder={t('companies.board.searchPlaceholder')} value={search} onChange={setSearch} />
        <label className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted">
          {t('companies.board.ownerFilter')}
          <Select className="w-auto" value={owner} onChange={(event) => setOwner(event.target.value)}>
            <option value={OWNER_ALL}>{t('companies.board.ownerAll')}</option>
            {people.order.map((id) => <option key={id} value={id}>{people.name(id)}</option>)}
            <option value={OWNER_NONE}>{t('companies.board.unassigned')}</option>
          </Select>
        </label>
        <CompanyKindControl value={kind} onChange={setKind} />
        <label className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted">
          <Checkbox checked={prefs.hideClosed} onChange={(event) => { const hideClosed = event.target.checked; setPrefs(() => ({ hideClosed })); }} />
          {t('companies.board.hideClosed')}
        </label>
      </FilterBar>
      {total >= COMPANY_LIST_LIMIT && <div className="px-3 pt-3 md:px-5"><Notice tone="signal" className="mb-0">{t('companies.limitReached', { limit: COMPANY_LIST_LIMIT })}</Notice></div>}
      <div className="flex min-h-0 flex-1">
        <div role="region" aria-label={t('companies.board.label')} className="relative min-h-0 min-w-0 flex-1 overflow-auto px-3 pb-28 pt-4 md:px-5">
          {body}
        </div>
        {openRow && (
          <CompanyDrawer
            row={openRow}
            people={people}
            mandates={mandates}
            onEdit={edit}
            onClose={closeDrawer}
            onStep={step}
            canStep={{ previous: openIndex > 0, next: openIndex === -1 ? stepRows.length > 0 : openIndex < stepRows.length - 1 }}
            today={today}
          />
        )}
      </div>
      <BulkBar
        count={selected.size}
        people={people}
        onClear={() => setSelected(new Set())}
        onApply={(change) => {
          const ids = [...selected].filter((id) => shownIds.has(id));
          setSelected(new Set());
          void editMany(ids, change);
        }}
      />
      {creating && <NewCompanyDialog open name={params.get('name') ?? ''} onClose={() => setCreating(false)} />}
    </PageBody>
  );
}

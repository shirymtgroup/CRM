// Search templates: what each person's agent looks for. One dense list; a row opens the template. The searches
// themselves run in each person's own Claude, so this screen starts none.

import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Target } from 'lucide-react';
import { ALL_TIME_FROM, researchMetricsQuery } from '@/features/reports/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import {
  Badge, ButtonLink, CountBadge, DataTable, EmptyState, PageBody, PageHeader, ProgressBar, StatusBadge, statusTone, useHotkeys, type DataColumn,
} from '@/shared/ui/index.ts';
import { templatesListQuery, type TemplateListRow } from '../api.ts';
import { templateStatusLabel } from '../labels.ts';

export function TemplatesPage() {
  const { t } = useI18n();
  const format = useFormat();
  const navigate = useNavigate();
  const list = useQuery(templatesListQuery());
  const metrics = useQuery(researchMetricsQuery({ from: ALL_TIME_FROM, to: todayUtc() }));
  useHotkeys({ n: () => { void navigate('/search/new'); } });

  const byTemplate = new Map((metrics.data ?? []).map((row) => [row.search_template_id, row]));
  const rows = list.data ?? [];
  const newButton = <ButtonLink to="/search/new" variant="primary" icon={Plus}>{t('templates.new')}</ButtonLink>;

  const columns: DataColumn<TemplateListRow>[] = [
    { key: 'template', label: t('templates.column.template'), render: (row) => (
      <span className="flex min-w-0 items-center gap-2.5">
        <Badge><bdi dir="ltr">{row.code}</bdi></Badge>
        <span dir="auto" className="truncate font-semibold text-fg">{row.name}</span>
      </span>
    ) },
    { key: 'status', label: t('templates.column.status'), width: '100px', render: (row) => (
      <StatusBadge tone={statusTone('searchTemplate', row.status)}>{templateStatusLabel(t, row.status)}</StatusBadge>
    ) },
    { key: 'owner', label: t('templates.column.owner'), width: '14%', priority: 2, render: (row) => row.owner?.display_name ?? <span className="text-subtle">{t('templates.noOwner')}</span> },
    { key: 'version', label: t('templates.column.version'), width: '80px', priority: 3, render: (row) => (row.version === null ? null : t('templates.versionShort', { version: row.version })) },
    { key: 'last', label: t('templates.column.lastSearch'), width: '20%', priority: 2, render: (row) => (row.last_session === null
      ? <span className="text-subtle">{t('templates.noSearchYet')}</span>
      : (
        <span className="min-w-0">
          <span className="block">{format.date(row.last_session.created_at)}</span>
          <span className="block text-xs text-subtle">{t('templates.sessionLine', { cards: row.last_session.cards_created, skipped: row.last_session.skipped })}</span>
        </span>
      )) },
    { key: 'waiting', label: t('templates.column.waiting'), width: '110px', numeric: true, priority: 2, render: (row) => {
      const waiting = byTemplate.get(row.id)?.pending ?? 0;
      return waiting > 0 ? <CountBadge count={waiting} label={t('templates.waitingCount', { count: waiting })} /> : null;
    } },
    { key: 'rate', label: t('templates.column.rate'), width: '150px', priority: 3, render: (row) => {
      const rate = byTemplate.get(row.id)?.acceptance_rate ?? null;
      if (rate === null) return <span className="text-subtle">—</span>;
      const percent = Math.round(rate * 100);
      return (
        <span className="flex items-center gap-2">
          <span className="w-16"><ProgressBar value={percent} max={100} label={t('templates.column.rate')} /></span>
          <span className="tabular text-xs">{percent}%</span>
        </span>
      );
    } },
  ];

  return (
    <PageBody layout="flush">
      <PageHeader
        title={<span className="flex items-center gap-2">{t('nav.searchTemplates')}<CountBadge tone="quiet" count={rows.length} label={t('templates.total', { count: rows.length })} /></span>}
        documentTitle={t('nav.searchTemplates')}
        actions={newButton}
      />
      <DataTable
        caption={t('nav.searchTemplates')}
        columns={columns}
        rows={rows}
        onRowClick={(row) => { void navigate(`/search/${row.id}`); }}
        loading={list.data === undefined && !list.error}
        error={list.data === undefined ? list.error?.message : null}
        onRetry={() => { void list.refetch(); }}
        empty={<EmptyState icon={Target} title={t('templates.empty')} action={newButton}>{t('templates.emptyHint')}</EmptyState>}
      />
    </PageBody>
  );
}

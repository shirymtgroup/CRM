// Settings › Audit log (/settings/audit): the latest changes, newest first, filtered by person, kind of record and
// whether an agent made them. Read-only: the database writes the log itself.

import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/index.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { AgentMark, Checkbox, DataTable, FieldLabel, PageHeader, Select, type DataColumn } from '@/shared/ui/index.ts';
import { AUDIT_LIMIT, AUDITED_TABLES, auditQuery, peopleQuery, type AuditEntry, type AuditFilters } from '../api.ts';

const ACTIONS = ['insert', 'update', 'delete'] as const;

export function AuditSettingsPage() {
  const { t } = useI18n();
  const format = useFormat();
  const { profile } = useAuth();
  const formId = useId();
  const [filters, setFilters] = useState<AuditFilters>({ actorId: null, entity: null, agentOnly: false });
  const entries = useQuery(auditQuery(filters));
  const people = useQuery(peopleQuery());
  const entityLabel = (entity: string) => (AUDITED_TABLES.some((table) => table === entity) ? t(`settings.audit.entity.${entity}` as StringKey) : entity);
  const actionLabel = (action: string) => (ACTIONS.some((item) => item === action) ? t(`settings.audit.action.${action}` as StringKey) : action);

  const columns: DataColumn<AuditEntry>[] = [
    { key: 'when', label: t('settings.audit.when'), width: '170px', render: (entry) => <time dateTime={entry.created_at}>{format.dateTime(entry.created_at)}</time> },
    { key: 'who', label: t('settings.audit.who'), render: (entry) => (
      <span className="flex flex-wrap items-center gap-1.5">
        <bdi>{entry.actor?.display_name ?? t('settings.audit.system')}</bdi>
        {entry.via_agent && <AgentMark>{t('settings.audit.viaAgent')}</AgentMark>}
      </span>
    ) },
    { key: 'what', label: t('settings.audit.what'), render: (entry) => (
      <span>{actionLabel(entry.action)} · {entityLabel(entry.entity)}{entry.entity_id && <span className="text-subtle" dir="ltr"> #{entry.entity_id}</span>}</span>
    ) },
    { key: 'detail', label: t('settings.audit.detail'), priority: 2, render: (entry) => (entry.detail
      ? <span dir="ltr" className="break-words text-xs text-muted">{entry.detail}</span>
      : <span className="text-subtle">—</span>) },
  ];

  return (
    <>
      <PageHeader title={t('settings.audit.title')} breadcrumb={[{ label: t('nav.settings'), to: '/settings' }]}
        subtitle={t('settings.audit.subtitle', { count: AUDIT_LIMIT })} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <FieldLabel label={t('settings.audit.person')} htmlFor={`${formId}-person`}>
          <Select id={`${formId}-person`} value={filters.actorId ?? ''} onChange={(event) => setFilters({ ...filters, actorId: event.target.value || null })}>
            <option value="">{t('settings.audit.everyone')}</option>
            {(people.data ?? []).map((person) => (
              <option key={person.id} value={person.id}>{person.id === profile?.id ? t('settings.audit.me', { name: person.display_name }) : person.display_name}</option>
            ))}
          </Select>
        </FieldLabel>
        <FieldLabel label={t('settings.audit.record')} htmlFor={`${formId}-record`}>
          <Select id={`${formId}-record`} value={filters.entity ?? ''} onChange={(event) => setFilters({ ...filters, entity: event.target.value || null })}>
            <option value="">{t('settings.audit.allRecords')}</option>
            {AUDITED_TABLES.map((table) => <option key={table} value={table}>{entityLabel(table)}</option>)}
          </Select>
        </FieldLabel>
        <label className="flex h-8 items-center gap-2 text-sm text-fg">
          <Checkbox checked={filters.agentOnly} onChange={(event) => setFilters({ ...filters, agentOnly: event.target.checked })} />
          {t('settings.audit.agentOnly')}
        </label>
      </div>
      <DataTable caption={t('settings.audit.title')} columns={columns} rows={entries.data ?? []} loading={entries.isPending}
        error={entries.error?.message ?? null} onRetry={() => { void entries.refetch(); }} empty={t('settings.audit.empty')} />
    </>
  );
}

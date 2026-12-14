// Settings › People (/settings/people): who is on the allow-list and may sign in, with when each last changed
// something. Read-only: the list is kept in the database by the administrator.

import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Avatar, Badge, DataTable, Notice, PageHeader, type DataColumn } from '@/shared/ui/index.ts';
import { useAuth } from '@/features/auth/index.ts';
import { peopleQuery, type Person } from '../api.ts';

export function PeopleSettingsPage() {
  const { t } = useI18n();
  const format = useFormat();
  const { profile } = useAuth();
  const people = useQuery(peopleQuery());
  const columns: DataColumn<Person>[] = [
    { key: 'name', label: t('settings.people.name'), render: (person) => (
      <span className="flex items-center gap-2.5">
        <Avatar name={person.display_name} size={32} />
        <span className="min-w-0">
          <span className="block font-medium text-fg"><bdi>{person.display_name}</bdi></span>
          <span className="block text-xs text-subtle" dir="ltr">{person.email}</span>
        </span>
        {person.id === profile?.id && <Badge tone="neutral">{t('settings.people.you')}</Badge>}
      </span>
    ) },
    { key: 'state', label: t('settings.people.state'), width: '140px', render: (person) => (person.active
      ? <Badge tone="success" dot>{t('settings.people.active')}</Badge>
      : <Badge tone="neutral" dot>{t('settings.people.quiet')}</Badge>) },
    { key: 'last', label: t('settings.people.lastActive'), priority: 2, render: (person) => (person.last_active ? format.dateTime(person.last_active) : t('settings.people.never')) },
    { key: 'since', label: t('settings.people.since'), priority: 3, render: (person) => format.date(person.created_at) },
  ];
  return (
    <>
      <PageHeader title={t('settings.people.title')} breadcrumb={[{ label: t('nav.settings'), to: '/settings' }]} subtitle={t('settings.people.subtitle')} />
      <div className="flex flex-col gap-4">
        <Notice tone="info" icon={Users}>{t('settings.people.howToChange')}</Notice>
        <DataTable caption={t('settings.people.title')} columns={columns} rows={people.data ?? []} loading={people.isPending}
          error={people.error?.message ?? null} onRetry={() => { void people.refetch(); }} empty={t('settings.people.empty')} />
      </div>
    </>
  );
}

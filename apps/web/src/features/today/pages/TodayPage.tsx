// Placeholder for the Today screen: it proves the whole chain (sign-in, policies, query cache, live updates) on real
// data. The real screen (steps strip, overdue, today, next 7 days) replaces it.

import { useQueries } from '@tanstack/react-query';
import { Briefcase, Building2, ListTodo, ScanSearch, Users, type LucideIcon } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { ErrorBox, KpiTile, PageHeader, Skeleton } from '@/shared/ui/index.ts';
import { COUNTED_TABLES, rowCountQuery, type CountedTable } from '../api.ts';

const TILES: Record<CountedTable, { label: StringKey; icon: LucideIcon; to: string }> = {
  companies: { label: 'today.count.companies', icon: Building2, to: '/clients' },
  contacts: { label: 'today.count.contacts', icon: Users, to: '/clients' },
  lead_cards: { label: 'today.count.leadCards', icon: ScanSearch, to: '/research' },
  deals: { label: 'today.count.deals', icon: Briefcase, to: '/flow' },
  tasks: { label: 'today.count.tasks', icon: ListTodo, to: '/research' },
};

export function TodayPage() {
  const { t } = useI18n();
  const profile = useProfile();
  const counts = useQueries({ queries: COUNTED_TABLES.map((table) => rowCountQuery(table)) });
  const failed = counts.find((query) => query.error);

  return (
    <>
      <PageHeader title={t('today.title')} subtitle={<bdi>{t('today.greeting', { name: profile.display_name })}</bdi>} />
      <ErrorBox message={failed?.error?.message} onRetry={() => counts.forEach((query) => { void query.refetch(); })} />
      <section aria-label={t('today.counts')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {COUNTED_TABLES.map((table, index) => {
          const count = counts[index]?.data;
          const tile = TILES[table];
          return count === undefined
            ? <Skeleton key={table} className="h-[104px] rounded-[10px]" />
            : <KpiTile key={table} label={t(tile.label)} value={count} to={tile.to} icon={tile.icon} />;
        })}
      </section>
    </>
  );
}

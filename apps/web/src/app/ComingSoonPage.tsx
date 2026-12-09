import { Construction } from 'lucide-react';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { Card, EmptyState, PageHeader } from '@/shared/ui/index.ts';

/** Stands in for a screen that has not been rebuilt yet. */
export function ComingSoonPage({ titleKey }: { titleKey: StringKey }) {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t(titleKey)} />
      <Card><EmptyState icon={Construction} title={t('comingSoon.body')} /></Card>
    </>
  );
}

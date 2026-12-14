// An address no screen answers to, inside the app frame (design/DESIGN.md 7.15).

import { MapPinOff } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { ButtonLink, EmptyState, PageHeader } from '@/shared/ui/index.ts';
import { HOME_PATH } from './navigation.ts';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('notFound.title')} />
      <EmptyState icon={MapPinOff} title={t('notFound.title')} action={<ButtonLink to={HOME_PATH} variant="primary">{t('notFound.home')}</ButtonLink>}>
        {t('notFound.body')}
      </EmptyState>
    </>
  );
}

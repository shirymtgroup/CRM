import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Badge } from '@/shared/ui/index.ts';
import type { Contact } from '../api.ts';

/** Says that the person asked not to be contacted, and when. Every list of people shows it; their contact links are then gone. */
export function OptOutMark({ contact }: { contact: Pick<Contact, 'opted_out_at'> }) {
  const { t } = useI18n();
  const format = useFormat();
  if (!contact.opted_out_at) return null;
  return <Badge tone="danger">{t('outreach.optOut.mark', { date: format.date(contact.opted_out_at) })}</Badge>;
}

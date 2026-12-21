// One lead in the review queue, kept short: the company, a small dot when the lead has a flag (red when the quote was
// not found on its page; its name in the tooltip and for screen readers) and the day the lead was added.

import { shortDay, useFormat, useI18n } from '@/shared/i18n/index.ts';
import { QueueItem } from '@/shared/ui/index.ts';
import { flagLabel } from '@/features/leads/index.ts';
import { localDay } from '@/shared/lib/days.ts';
import type { QueueEntry } from '../queue.ts';

export function ReviewItem({ entry }: { entry: QueueEntry }) {
  const { t, language } = useI18n();
  const format = useFormat();
  const { lead } = entry;
  const firstFlag = lead.flags[0];
  const flag = lead.evidence_check === 'not_confirmed'
    ? { label: t('review.quoteNotConfirmed'), color: 'bg-danger' }
    : firstFlag && { label: flagLabel(t, firstFlag), color: 'bg-signal' };
  return (
    <QueueItem
      dense
      itemKey={String(lead.id)}
      title={<bdi>{lead.company.name}</bdi>}
      unread={lead.opened_at === null && (lead.status === 'needs_review' || lead.status === 'manual_assignment')}
      end={(
        <>
          {flag && <span role="img" aria-label={flag.label} title={flag.label} className={`size-2 shrink-0 rounded-full ${flag.color}`} />}
          <time dateTime={lead.created_at} className="tabular" title={t('review.found', { when: format.date(lead.created_at) })}>
            {shortDay(localDay(lead.created_at), language)}
          </time>
        </>
      )}
    />
  );
}

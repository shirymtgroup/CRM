// One lead in the review queue: company, tier and score; the need in two lines; market, template and when it was found;
// a flag when there is one (red when the quote was not found on its page).

import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Badge, QueueItem, TierBadge } from '@/shared/ui/index.ts';
import { flagLabel } from '@/features/leads/index.ts';
import type { QueueEntry } from '../queue.ts';

export function ReviewItem({ entry }: { entry: QueueEntry }) {
  const { t } = useI18n();
  const format = useFormat();
  const { lead, score } = entry;
  const firstFlag = lead.flags[0];
  return (
    <QueueItem
      itemKey={String(lead.id)}
      title={<bdi>{lead.company.name}</bdi>}
      unread={lead.opened_at === null && (lead.status === 'needs_review' || lead.status === 'manual_assignment')}
      end={(
        <>
          <TierBadge tier={score.tier} label={t('score.tier', { tier: score.tier })} />
          <span className="tabular font-semibold text-fg" aria-label={t('score.ring', { score: score.total })}>{score.total}</span>
        </>
      )}
      summary={lead.business_need}
      meta={(
        <>
          <span><bdi>{lead.target_country}</bdi></span>
          {lead.template && <span dir="ltr">{lead.template.code}</span>}
          <span>{t('review.found', { when: format.relative(lead.created_at) })}</span>
          {lead.owner_id === null && <Badge tone="signal">{t('review.noOwnerBadge')}</Badge>}
          {lead.evidence_check === 'not_confirmed'
            ? <Badge tone="danger">{t('review.quoteNotConfirmed')}</Badge>
            : firstFlag && <Badge tone="signal">{flagLabel(t, firstFlag)}</Badge>}
        </>
      )}
    />
  );
}

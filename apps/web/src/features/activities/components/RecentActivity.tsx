// The last few entries of a company's timeline, for a side panel.

import { useQuery } from '@tanstack/react-query';
import { ACTIVITY_CHANNELS } from '@ymt/domain';
import { shortDay, useI18n } from '@/shared/i18n/index.ts';
import { dayOf } from '@/shared/lib/days.ts';
import { Loaded, SkeletonRows, Timeline, TimelineItem } from '@/shared/ui/index.ts';
import { companyTimelineQuery } from '../api.ts';

const ENTRIES = 3;

export function RecentActivity({ companyId }: { companyId: number }) {
  const { t, language } = useI18n();
  const timeline = useQuery(companyTimelineQuery(companyId));
  return (
    <Loaded query={timeline} skeleton={<SkeletonRows rows={3} />}>
      {(entries) => (entries.length === 0
        ? <p className="text-sm text-subtle">{t('flow.peek.noActivity')}</p>
        : (
          <Timeline label={t('flow.peek.activity')}>
            {entries.slice(0, ENTRIES).map((entry) => (
              <TimelineItem
                key={entry.id}
                kind={entry.via_agent ? 'agent' : (ACTIVITY_CHANNELS.find((channel) => channel === entry.channel) ?? 'note')}
                title={<span dir="auto">{entry.summary}</span>}
                actor={entry.user?.display_name ?? undefined}
                time={shortDay(dayOf(entry.occurred_at), language)}
              />
            ))}
          </Timeline>
        ))}
    </Loaded>
  );
}

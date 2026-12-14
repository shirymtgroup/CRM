// One draft in the outreach queue: channel, company and when; the subject or first line; to whom, the kind, who
// wrote it (an agent is marked) and, when something stops the next step, a red "Blocked".

import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { AgentMark, Badge, QueueItem } from '@/shared/ui/index.ts';
import type { QueueDraft } from '../api.ts';
import { kindLabel, kindTone } from '../labels.ts';
import { ChannelIcon } from './ChannelIcon.tsx';
import { firstLine } from '../text.ts';

export function DraftItem({ draft }: { draft: QueueDraft }) {
  const { t } = useI18n();
  const format = useFormat();
  const when = draft.status === 'sent' ? draft.sent_at : draft.status === 'rejected' ? draft.reviewed_at : draft.created_at;
  return (
    <QueueItem
      itemKey={String(draft.id)}
      title={(
        <span className="flex min-w-0 items-center gap-1.5">
          <ChannelIcon channel={draft.channel} labelled size={14} className="shrink-0 text-subtle" />
          <bdi className="truncate">{draft.company_name ?? t('outreach.noCompany')}</bdi>
        </span>
      )}
      end={when ? <span>{format.relative(when)}</span> : undefined}
      summary={draft.subject ?? firstLine(draft.content)}
      meta={(
        <>
          <span>{t('outreach.to', { name: draft.contact_name ?? t('outreach.noContact') })}</span>
          <Badge tone={kindTone(draft.kind)}>{kindLabel(t, draft.kind)}</Badge>
          {draft.via_agent && <AgentMark>{t('outreach.agentShort')}</AgentMark>}
          {draft.edited && <Badge>{t('outreach.edited')}</Badge>}
          {draft.blockers.length > 0 && <Badge tone="danger">{t('outreach.blocked')}</Badge>}
        </>
      )}
    />
  );
}

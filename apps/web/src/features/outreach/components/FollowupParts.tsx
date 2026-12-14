// A person a follow-up is due to: the row in the list, and the detail with the next step: write the follow-up (it
// starts from the template of the person's language), or "I already sent it" for one that went outside the CRM.

import { Link } from 'react-router-dom';
import { CheckCheck, PenLine } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Avatar, Badge, Button, CheckList, NextStep, Notice, QueueItem, Section } from '@/shared/ui/index.ts';
import type { FollowupDue } from '../api.ts';
import { blockerText, firstBlocker } from '../blockers.ts';
import { channelLabel } from '../labels.ts';
import { ChannelIcon } from './ChannelIcon.tsx';

export const followupKey = (row: FollowupDue): string => `p${row.contact_id}`;

export function FollowupItem({ row }: { row: FollowupDue }) {
  const { t } = useI18n();
  const format = useFormat();
  return (
    <QueueItem
      itemKey={followupKey(row)}
      title={(
        <span className="flex min-w-0 items-center gap-1.5">
          <ChannelIcon channel={row.channel} labelled size={14} className="shrink-0 text-subtle" />
          <bdi className="truncate">{row.company_name ?? t('outreach.noCompany')}</bdi>
        </span>
      )}
      end={row.due_at ? <span>{t('outreach.followup.dueShort', { date: format.date(row.due_at) })}</span> : undefined}
      summary={t('outreach.to', { name: row.contact_name ?? t('outreach.noContact') })}
      meta={(
        <>
          <Badge tone="signal">{t('outreach.followup.number', { number: row.number, max: row.max })}</Badge>
          {row.blockers.length > 0 && <Badge tone="danger">{t('outreach.blocked')}</Badge>}
        </>
      )}
    />
  );
}

interface FollowupDetailProps {
  row: FollowupDue;
  position: number;
  total: number;
  busy: boolean;
  onWrite: () => void;
  onLogged: () => void;
}

export function FollowupDetail({ row, position, total, busy, onWrite, onLogged }: FollowupDetailProps) {
  const { t } = useI18n();
  const format = useFormat();
  const blocked = firstBlocker(t, row.blockers);
  return (
    <div className="flex flex-col gap-5 px-3 pb-24 pt-4 md:px-6 md:pb-6 md:pt-5">
      <div className="flex items-start gap-3">
        <Avatar name={row.contact_name ?? '?'} size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-fg"><bdi>{row.contact_name ?? t('outreach.noContact')}</bdi></h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {row.company_id !== null && <Link to={`/companies/${row.company_id}`} className="font-medium text-link hover:underline"><bdi>{row.company_name}</bdi></Link>}
            {row.lead_id !== null && <Link to={`/leads/${row.lead_id}`} className="text-link hover:underline">{t('outreach.followup.openLead')}</Link>}
            <span>{channelLabel(t, row.channel)}</span>
          </p>
        </div>
        <span className="tabular shrink-0 text-xs text-subtle">{position} / {total}</span>
      </div>
      <NextStep
        icon={PenLine}
        eyebrow={t('outreach.followup.eyebrow')}
        title={t('outreach.followup.title', { number: row.number, max: row.max })}
        action={<Button size="lg" icon={PenLine} kbd="W" disabled={blocked !== null} disabledReason={blocked ?? undefined} onClick={onWrite}>{t('outreach.followup.write')}</Button>}
        secondary={<Button size="lg" variant="secondary" icon={CheckCheck} loading={busy} onClick={onLogged}>{t('outreach.followup.alreadySent')}</Button>}
      >
        {t('outreach.followup.since', { last: format.date(row.last_sent_at), due: format.date(row.due_at) })}
      </NextStep>
      {row.blockers.length > 0 && (
        <Section title={t('outreach.checks.followup')}>
          <CheckList label={t('outreach.checks.followup')} passedLabel={t('outreach.check.passed')} failedLabel={t('outreach.check.failed')}
            items={row.blockers.map((code) => ({ key: code, label: blockerText(t, code), passed: false }))} />
        </Section>
      )}
      <Notice>{t('outreach.followup.alreadySentHint')}</Notice>
    </div>
  );
}

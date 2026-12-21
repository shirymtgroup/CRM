// The quick view of one lead, beside the Lead flow table: the next step with its button, the properties
// (the date is edited here), and the last entries of the company's timeline.

import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ACTIVITY_CHANNELS, LEAD_FLOW_STEPS } from '@ymt/domain';
import { companyTimelineQuery } from '@/features/activities/index.ts';
import { useProfile } from '@/features/auth/index.ts';
import { CloseDialog } from '@/features/leads/components/CloseDialog.tsx';
import { REPLY_STATUSES, ReplyDialog, StepDialog } from '@/features/leads/components/StepDialog.tsx';
import { dealModelLabel, leadStageLabel, reopenLead } from '@/features/leads/index.ts';
import { ScheduleMeetingDialog } from '@/features/meetings/components/MeetingDialog.tsx';
import { WriteFirstApproach } from '@/features/outreach/components/LeadOutreach.tsx';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  Badge, Button, ButtonLink, ErrorBox, InlineEdit, Kbd, Loaded, NextStep, PropertyList, Section, SidePanel, SkeletonRows, Timeline, TimelineItem, useToast,
  type PropertyItem,
} from '@/shared/ui/index.ts';
import { needsYou, setNextStepDate } from '../api.ts';
import type { LeadFlowBoardCard } from '../types.ts';
import { ACTION_ICONS, actionTarget, isOverdueCard, isWon, nextDayOf, useFlowText } from './flowText.ts';

interface FlowPeekProps {
  /** The lead on show; null closes the panel. */
  card: LeadFlowBoardCard | null;
  today: string;
  onClose: () => void;
}

const TIMELINE_ENTRIES = 3;

function RecentActivity({ companyId }: { companyId: number }) {
  const { t } = useI18n();
  const text = useFlowText();
  const timeline = useQuery(companyTimelineQuery(companyId));
  return (
    <Loaded query={timeline} skeleton={<SkeletonRows rows={3} />}>
      {(entries) => (entries.length === 0
        ? <p className="text-sm text-subtle">{t('flow.peek.noActivity')}</p>
        : (
          <Timeline label={t('flow.peek.activity')}>
            {entries.slice(0, TIMELINE_ENTRIES).map((entry) => (
              <TimelineItem
                key={entry.id}
                kind={entry.via_agent ? 'agent' : (ACTIVITY_CHANNELS.find((channel) => channel === entry.channel) ?? 'note')}
                title={<span dir="auto">{entry.summary}</span>}
                actor={entry.user?.display_name ?? undefined}
                time={text.day(entry.occurred_at)}
              />
            ))}
          </Timeline>
        ))}
    </Loaded>
  );
}

function PeekBody({ card, today }: { card: LeadFlowBoardCard; today: string }) {
  const { t } = useI18n();
  const format = useFormat();
  const text = useFlowText();
  const toast = useToast();
  const profile = useProfile();
  const [closing, setClosing] = useState(false);
  const [correcting, setCorrecting] = useState<'step' | 'reply' | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const setDate = useAction(async (date: string | null) => {
    await setNextStepDate(card, date, { description: text.actionLabel(card), assigneeId: profile.id });
    return true;
  }, { invalidates: [['leads'], ['tasks']] });
  const reopen = useAction(reopenLead, { invalidates: [['leads'], ['exclusions'], ['activities'], ['companies']] });

  const mine = needsYou(card);
  const closed = card.flow.step === 'closed';
  const doLabel = text.doLabel(card);
  const writing = card.flow.next.kind === 'draft_message';
  const approachLead = { id: card.id, status: card.status, company_name: card.company_name };
  const day = nextDayOf(card);
  const stepNumber = LEAD_FLOW_STEPS.indexOf(card.flow.step) + 1;

  const properties: PropertyItem[] = [
    { key: 'step', label: t('flow.prop.step'), value: <Badge tone={closed ? (isWon(card) ? 'success' : 'danger') : mine ? 'signal' : 'info'} dot>{text.stepLabel(card.flow.step)}</Badge> },
    ...(closed ? [] : [{
      key: 'due',
      label: t('flow.prop.due'),
      value: (
        <InlineEdit
          type="date"
          label={t('flow.due.label')}
          placeholder={t('flow.due.set')}
          value={day}
          display={(value) => <span className={isOverdueCard(card, today) ? 'text-danger-fg' : undefined}>{text.day(value)}</span>}
          onSave={async (next) => {
            if (await setDate.run(next) === undefined) toast({ tone: 'error', title: t('flow.due.failed') });
          }}
        />
      ),
    }]),
    ...(card.next_task === null ? [] : [{ key: 'task', label: t('flow.prop.task'), value: card.next_task.description }]),
    { key: 'market', label: t('flow.prop.market'), value: card.target_country },
    { key: 'contact', label: t('flow.prop.contact'), value: card.contact === null ? null : [card.contact.full_name, card.contact.job_title].filter(Boolean).join(' · ') },
    { key: 'stage', label: t('flow.prop.stage'), value: card.stage === null ? null : leadStageLabel(t, card.stage) },
    {
      key: 'deal',
      label: t('flow.prop.deal'),
      value: card.deal_model === null ? null : <bdi>{format.usd(card.expected_value_usd)} · {dealModelLabel(t, card.deal_model)}</bdi>,
    },
    { key: 'owner', label: t('flow.prop.owner'), value: card.owner_name ?? t('flow.owner.none') },
    { key: 'last', label: t('flow.prop.last'), value: text.lastActivity(card) },
  ];

  let action: ReactNode;
  if (writing) action = <WriteFirstApproach lead={approachLead} size="lg" variant="primary" />;
  else if (card.flow.next.kind === 'schedule') action = <Button size="lg" onClick={() => setScheduling(true)}>{doLabel}</Button>;
  else if (doLabel !== null) action = <ButtonLink to={actionTarget(card)} variant="primary" size="lg">{doLabel}</ButtonLink>;

  return (
    <>
      <NextStep
        tone={closed ? (isWon(card) ? 'won' : 'wait') : mine ? 'you' : 'wait'}
        icon={ACTION_ICONS[card.flow.next.kind]}
        eyebrow={t('flow.peek.eyebrow', { step: stepNumber, total: LEAD_FLOW_STEPS.length })}
        title={text.actionLabel(card)}
        action={action}
        secondary={card.flow.next.kind === 'meeting_upcoming' && typeof card.flow.next.meeting_id === 'number'
          ? <ButtonLink to={`/meetings?meeting=${card.flow.next.meeting_id}`} size="lg">{t('meetings.lead.details')}</ButtonLink>
          : undefined}
        className="shrink-0"
      >
        {card.contact === null ? undefined : <bdi>{[card.contact.full_name, card.contact.job_title].filter(Boolean).join(', ')}</bdi>}
      </NextStep>
      <ErrorBox message={setDate.error ?? reopen.error} />
      <Section title={t('flow.peek.properties')}>
        <PropertyList items={properties} />
      </Section>
      <Section title={t('flow.peek.activity')}>
        <RecentActivity companyId={card.company_id} />
      </Section>
      <div className="mt-auto flex flex-wrap justify-end gap-2 border-t border-line pt-3">
        {!writing && <WriteFirstApproach lead={approachLead} variant="ghost" />}
        {card.status === 'open' && card.flow.next.kind !== 'schedule' && (
          <Button variant="ghost" onClick={() => setScheduling(true)}>{t('meetings.lead.meeting')}</Button>
        )}
        <Button variant="ghost" onClick={() => setCorrecting('step')}>{t('leads.step.menu')}</Button>
        {REPLY_STATUSES.includes(card.status) && (
          <Button variant="ghost" onClick={() => setCorrecting('reply')}>{card.replied_at ? t('leads.reply.change') : t('leads.reply.menu')}</Button>
        )}
        {(closed || card.status === 'open') && (closed
            ? (
              <Button
                variant="secondary"
                loading={reopen.busy}
                onClick={() => {
                  void reopen.run(card.id).then((lead) => {
                    if (lead !== undefined) toast({ tone: 'success', title: t('flow.reopened', { company: card.company_name }) });
                  });
                }}
              >
                {t('flow.reopen')}
              </Button>
            )
            : <Button variant="danger" onClick={() => setClosing(true)}>{t('flow.close')}</Button>
        )}
      </div>
      <CloseDialog lead={closing ? card : null} onClose={() => setClosing(false)} />
      <ScheduleMeetingDialog
        from={scheduling ? { kind: 'lead', lead: { id: card.id, company_id: card.company_id, company_name: card.company_name, business_need: card.business_need } } : null}
        onClose={() => setScheduling(false)}
      />
      <StepDialog lead={correcting === 'step' ? card : null} onClose={() => setCorrecting(null)} />
      <ReplyDialog lead={correcting === 'reply' ? card : null} onClose={() => setCorrecting(null)} />
    </>
  );
}

export function FlowPeek({ card, today, onClose }: FlowPeekProps) {
  const { t } = useI18n();
  return (
    <SidePanel
      open={card !== null}
      onClose={onClose}
      title={card?.company_name ?? ''}
      actions={card && <ButtonLink to={`/leads/${card.id}`} size="sm">{t('flow.peek.open')} <Kbd keys="O" className="ms-1 max-md:hidden" /></ButtonLink>}
    >
      {card && <PeekBody key={card.id} card={card} today={today} />}
    </SidePanel>
  );
}

// The one next-step block of a lead page. A lead in review is decided here; an open lead shows the same next step as
// the Lead flow screen and Today, worked out by the same rules (@/features/flow), with the button that does it; a
// closed lead says how it ended.

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, Check, CircleSlash, Clock, Ellipsis, Presentation, Search, Trophy, UserPlus } from 'lucide-react';
import type { LeadStage } from '@ymt/domain';
import { ACTION_ICONS, actionTarget, upcomingLabel, useFlowText } from '@/features/flow/components/flowText.ts';
import { leadFlowCardQuery, leadStageLabel, needsYou, type LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useMeetingText } from '@/features/meetings/components/meetingText.ts';
import { WriteFirstApproach } from '@/features/outreach/components/LeadOutreach.tsx';
import type { Person } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Button, ButtonLink, ErrorBox, Menu, NextStep, Skeleton, buttonClasses } from '@/shared/ui/index.ts';
import type { LeadDetail, LeadEvidence } from '../api.ts';
import type { DecisionKind } from '../decision.ts';
import type { LeadProgress } from '../hooks/useLeadProgress.ts';
import { closeReasonLabel, rejectReasonLabel } from '../labels.ts';
import { AssignOwner, DecidedBy } from './LeadDecision.tsx';

interface ReviewStepProps {
  lead: LeadDetail;
  evidence: LeadEvidence | undefined;
  people: readonly Person[];
  onDecide: (decision: DecisionKind) => void;
  busy: boolean;
}

/**
 * The next step of a lead that was not accepted: assign an owner, or decide (Accept, or another decision from the
 * menu); for a deferred lead, when it comes back; for a rejected one, why, with no way to decide again.
 */
export function ReviewStep({ lead, evidence, people, onDecide, busy }: ReviewStepProps) {
  const { t } = useI18n();
  const format = useFormat();
  const decidedBy = evidence ? <span className="mt-1 block text-xs"><DecidedBy lead={evidence} /></span> : null;
  const note = lead.decision_note ? <span dir="auto" className="block">{lead.decision_note}</span> : null;

  if (lead.status === 'rejected') {
    return (
      <NextStep tone="wait" icon={CircleSlash} eyebrow={t('leadStatus.rejected')}
        title={lead.decision_reason ? t('leads.review.rejectedTitle', { reason: rejectReasonLabel(t, lead.decision_reason) }) : t('leads.review.rejectedTitlePlain')}>
        {note}{t('leads.review.rejectedHelp')}{decidedBy}
      </NextStep>
    );
  }
  if (lead.owner_id === null) {
    return (
      <NextStep icon={UserPlus} eyebrow={t('leads.nextStep')} title={t('leads.review.assignTitle')} action={<AssignOwner leadId={lead.id} people={people} />}>
        {t('leads.review.assignHelp')}
      </NextStep>
    );
  }
  const deferred = lead.status === 'deferred';
  const title = deferred && lead.defer_until ? t('leads.review.deferredTitle', { date: format.date(lead.defer_until) })
    : lead.status === 'verify' ? t('leads.review.verifyTitle') : t('leads.review.nextTitle');
  return (
    <NextStep
      icon={deferred ? Clock : lead.status === 'verify' ? Search : Check}
      eyebrow={t('leads.nextStep')}
      title={title}
      action={<Button size="lg" variant="success" icon={Check} kbd="A" loading={busy} onClick={() => onDecide('accept')}>{t('leads.review.accept')}</Button>}
      secondary={(
        <Menu
          label={t('leads.review.otherDecision')}
          trigger={(props) => (
            <button type="button" {...props} className={buttonClasses({ variant: 'secondary', size: 'lg' })}>
              <Ellipsis aria-hidden="true" size={16} />{t('leads.review.otherDecision')}
            </button>
          )}
          items={[
            { key: 'verify', label: t('leads.review.verify'), icon: Search, onSelect: () => onDecide('verify') },
            { key: 'defer', label: t('leads.review.defer'), icon: Clock, onSelect: () => onDecide('defer') },
            { key: 'reject', label: t('leads.review.reject'), icon: CircleSlash, danger: true, onSelect: () => onDecide('reject') },
          ]}
        />
      )}
    >
      {deferred || lead.status === 'verify' ? <>{note}{deferred ? t('leads.review.deferredHelp') : t('leads.review.nextHelp')}{decidedBy}</> : t('leads.review.nextHelp')}
    </NextStep>
  );
}

/** How a won or lost lead ended. */
export function ClosedStep({ lead }: { lead: LeadDetail }) {
  const { t } = useI18n();
  const format = useFormat();
  const closedOn = lead.closed_at ? t('leads.closedOn', { date: format.date(lead.closed_at) }) : undefined;
  if (lead.status === 'won') return <NextStep tone="won" icon={Trophy} eyebrow={t('leads.closedEyebrow')} title={t('leads.wonTitle')}>{closedOn}</NextStep>;
  return (
    <NextStep tone="wait" icon={CircleSlash} eyebrow={t('leads.closedEyebrow')}
      title={lead.close_reason ? t('leads.lostTitleBecause', { reason: closeReasonLabel(t, lead.close_reason) }) : t('leads.lostTitle')}>
      {lead.close_note ? <bdi>{lead.close_note}</bdi> : closedOn}
    </NextStep>
  );
}

interface OpenStepProps {
  lead: LeadDetail;
  progress: LeadProgress;
  onSchedule: () => void;
  onOpenMeeting: (id: number) => void;
  /** Record that the company answered. */
  onReply: () => void;
  /** Close the lead without a deal. */
  onLost: () => void;
}

/** The parts of the block that differ from one kind of next step to another. */
interface StepParts {
  help?: ReactNode;
  action?: ReactNode;
  secondary?: ReactNode;
}

function useStepParts({ lead, progress, onSchedule, onOpenMeeting, onReply, onLost }: OpenStepProps): (card: LeadFlowBoardCard) => StepParts {
  const { t } = useI18n();
  const text = useFlowText();
  const { nextStage, moveTo, markWon, moving } = progress;

  const moveButton = (stage: LeadStage | undefined) => (stage === undefined ? undefined : (
    <Button size="lg" variant="secondary" loading={moving} onClick={() => { void moveTo(stage); }}>{t('leads.moveTo', { stage: leadStageLabel(t, stage) })}</Button>
  ));
  const reply = <Button size="lg" variant="secondary" onClick={onReply}>{t('leads.reply.menu')}</Button>;

  const accepted = (primary: boolean) => (
    <Button size="lg" variant={primary ? 'primary' : 'secondary'} loading={progress.accepting} onClick={() => { void progress.acceptInvite(); }}>{t('leads.markInviteAccepted')}</Button>
  );

  return (card) => {
    const { next } = card.flow;
    const person = card.contact ? <bdi>{[card.contact.full_name, card.contact.job_title].filter(Boolean).join(', ')}</bdi> : null;
    const link = <ButtonLink to={actionTarget(card)} variant="primary" size="lg">{text.doLabel(card)}</ButtonLink>;
    const details = (id: unknown, primary: boolean) => (typeof id !== 'number' ? undefined
      : <Button size="lg" variant={primary ? 'primary' : 'secondary'} onClick={() => onOpenMeeting(id)}>{t(primary ? 'flowAction.do.summarize' : 'meetings.lead.details')}</Button>);
    const prepare = (id: unknown, primary: boolean) => (typeof id !== 'number' ? undefined
      : <ButtonLink to={`/calls/meeting/${id}`} size="lg" variant={primary ? 'primary' : 'secondary'} icon={Presentation}>{t('nav.calls')}</ButtonLink>);
    switch (next.kind) {
      case 'draft_message':
        return {
          help: <>{person && <>{person} · </>}{t('leads.next.draft_message')}</>,
          action: <WriteFirstApproach lead={{ id: lead.id, status: lead.status, company_name: lead.company.name }} size="lg" variant="primary" />,
          // They may have agreed on the phone, before anything was written.
          secondary: <Button size="lg" variant="secondary" icon={CalendarPlus} onClick={onSchedule}>{t('flowAction.schedule')}</Button>,
        };
      case 'pick_contact': return { help: t('leads.next.pick_contact'), action: link };
      case 'find_route': return { help: t('leads.next.find_route'), action: link };
      case 'send': return { help: t(next.approved === true ? 'leads.next.sendApproved' : 'leads.next.sendPending'), action: link };
      case 'check_invite': return { help: t('leads.next.checkInvite'), action: accepted(true), secondary: reply };
      case 'wait':
        if (card.board_status === 'invite_sent') {
          return { help: typeof next.due_at === 'string' ? t('leads.next.waitInvite', { date: text.day(next.due_at) }) : undefined, action: accepted(false) };
        }
        return { help: typeof next.due_at === 'string' ? t('leads.next.waitUntil', { date: text.day(next.due_at) }) : t('leads.next.waitLimit'), secondary: reply };
      case 'followup': return { help: t('leads.next.followup', { number: Number(next.number) }), action: link, secondary: reply };
      case 'schedule':
        return {
          help: t(card.flow.step === 'replied' ? 'leads.next.replied' : 'meetings.lead.scheduleHelp'),
          action: <Button size="lg" icon={CalendarPlus} onClick={onSchedule}>{t('flowAction.do.schedule')}</Button>,
          secondary: moveButton(nextStage),
        };
      case 'meeting_upcoming': return { help: person, action: prepare(next.meeting_id, true), secondary: details(next.meeting_id, false) };
      case 'summarize': return { help: person, action: details(next.meeting_id, true), secondary: prepare(next.meeting_id, false) };
      case 'close':
        return {
          help: t(nextStage === undefined ? 'leads.nextCloseHelp' : 'leads.next.closeHeld'),
          action: <Button size="lg" variant="success" icon={Trophy} loading={progress.winning} onClick={() => { void markWon(); }}>{t('leads.markWon')}</Button>,
          secondary: moveButton(nextStage) ?? <Button size="lg" variant="secondary" onClick={onLost}>{t('leads.closeLost')}</Button>,
        };
      // Steps of a lead that is not open; this block is drawn for open leads only.
      case 'answer':
      case 'assign':
      case 'decide':
      case 'done': return {};
    }
  };
}

/** The next step of an open lead. */
export function OpenStep(props: OpenStepProps) {
  const { t } = useI18n();
  const text = useFlowText();
  const meetingText = useMeetingText();
  const partsOf = useStepParts(props);
  const query = useQuery(leadFlowCardQuery(props.lead.id));
  const card = query.data;
  if (card === undefined) {
    return query.error
      ? <ErrorBox message={t('leads.next.failed', { reason: query.error.message })} onRetry={() => { void query.refetch(); }} />
      : <div role="status" aria-label={t('leads.next.loading')}><Skeleton className="h-[74px] rounded-card" /></div>;
  }
  // Another person closed or rejected the lead a moment ago: the page itself is about to change.
  if (card === null || card.flow.step === 'closed') return null;
  const { next } = card.flow;
  const { help, action, secondary } = partsOf(card);
  return (
    <NextStep
      tone={needsYou(card) ? 'you' : 'wait'}
      icon={ACTION_ICONS[next.kind]}
      eyebrow={t('leads.nextStep')}
      // A meeting is shown with its hour, which the flow table has no room for.
      title={next.kind === 'meeting_upcoming' && typeof next.at === 'string' ? upcomingLabel(t, card, meetingText.when(next.at)) : text.actionLabel(card)}
      action={action}
      secondary={secondary}
    >
      {help}
    </NextStep>
  );
}

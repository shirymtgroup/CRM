// The lead page: what the company needs, where an accepted lead stands among the three stages, the one next step, its
// money, what happened with it and the company's open tasks. A lead still in review is decided here too.

import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, CalendarPlus, Ellipsis, ListRestart, MessageSquareReply, RotateCcw, TriangleAlert, Trophy } from 'lucide-react';
import { ACCEPTED_STATUSES, LEAD_STAGES } from '@ymt/domain';
import { ActivityComposer } from '@/features/activities/components/ActivityComposer.tsx';
import { ActivityTimeline, parseSystemNote } from '@/features/activities/components/ActivityTimeline.tsx';
import { leadTimelineQuery, type TimelineEntry } from '@/features/activities/index.ts';
import { companyContactsQuery } from '@/features/contacts/index.ts';
import { ScheduleMeetingDialog } from '@/features/meetings/components/MeetingDialog.tsx';
import { MeetingPanel } from '@/features/meetings/components/MeetingPanel.tsx';
import { MeetingRows } from '@/features/meetings/components/MeetingRows.tsx';
import { leadMeetingsQuery } from '@/features/meetings/index.ts';
import { LeadOutreach } from '@/features/outreach/components/LeadOutreach.tsx';
import { outreachSettingsQuery } from '@/features/outreach/index.ts';
import { useRememberRecord } from '@/features/search/index.ts';
import { TaskDialog } from '@/features/tasks/components/TaskDialog.tsx';
import { TaskList } from '@/features/tasks/components/TaskList.tsx';
import { companyTasksQuery, peopleQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { daysSince } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useAddressSwitch } from '@/shared/lib/useAddressSwitch.ts';
import {
  AgentMark, Badge, Button, ButtonLink, CountBadge, EmptyState, Loaded, Menu, PageBody, PageHeader, RecordLayout, ScoreRing, Section, Skeleton, SkeletonRows,
  StatusBadge, StepTracker, buttonClasses, statusTone, useHotkeys, useToast, type StepState, type TrackerStep,
} from '@/shared/ui/index.ts';
import { leadDetailQuery, leadEvidenceQuery, offeringsQuery, updateLead, type LeadChanges, type LeadDecision, type LeadDetail } from '../api.ts';
import { CloseDialog } from '../components/CloseDialog.tsx';
import { DecisionDialog, decisionDoneText } from '../components/LeadDecision.tsx';
import { CompanyFacts, LeadFlags, UnknownsNotice, WhyNow } from '../components/LeadEvidence.tsx';
import { LeadMoney } from '../components/LeadMoney.tsx';
import { ClosedStep, OpenStep, ReviewStep } from '../components/LeadNextStep.tsx';
import { LeadRail } from '../components/LeadRail.tsx';
import { REPLY_STATUSES, ReplyDialog, StepDialog, type StepLead } from '../components/StepDialog.tsx';
import { isDecidable, type AskedDecision, type DecisionKind } from '../decision.ts';
import { useDecideLead } from '../hooks/useDecideLead.ts';
import { LEAD_CHANGE, useLeadProgress } from '../hooks/useLeadProgress.ts';
import { leadStageLabel, leadStatusLabel } from '../labels.ts';
import { leadScore } from '../score.ts';

/** An open lead without activity for this many days is marked stale, until the setting is read (Settings › Outreach). */
const DEFAULT_STALE_DAYS = 14;
const COMPOSER_ID = 'lead-composer';
const NO_ENTRIES: readonly TimelineEntry[] = [];

const isAccepted = (status: string) => ACCEPTED_STATUSES.some((value) => value === status);

function RecordSkeleton() {
  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <div className="flex items-center gap-3.5"><Skeleton className="h-10 w-10 rounded-card" /><Skeleton className="h-6 w-64" /></div>
      <Skeleton className="h-14 w-full" />
      <SkeletonRows rows={5} />
    </div>
  );
}

/** The stages with the day each was reached: the acceptance for the first one, then the stage notes of the timeline. */
function useStageSteps(lead: LeadDetail, entries: readonly TimelineEntry[]): TrackerStep[] {
  const { t } = useI18n();
  const format = useFormat();
  const position = LEAD_STAGES.findIndex((stage) => stage === lead.stage);
  const reached = new Map<string, string>([[LEAD_STAGES[0], lead.decided_at ?? lead.created_at]]);
  for (const entry of [...entries].reverse()) {
    const note = parseSystemNote(entry);
    if (note?.kind === 'stage') reached.set(note.to, entry.occurred_at);
  }
  if (position > 0 && lead.stage_changed_at) reached.set(LEAD_STAGES[position] ?? '', lead.stage_changed_at);
  return LEAD_STAGES.map((stage, index) => {
    const state: StepState = lead.status === 'won' || index < position ? 'done'
      : index === position ? (lead.status === 'lost' ? 'lost' : 'current') : 'todo';
    const date = reached.get(stage);
    return { key: stage, label: leadStageLabel(t, stage), state, detail: state !== 'todo' && date ? format.date(date) : t('leads.notYet') };
  });
}

type OpenDialog = 'close' | 'step' | 'reply' | 'task';

function LeadRecord({ lead }: { lead: LeadDetail }) {
  useRememberRecord({ kind: 'lead', id: lead.id, title: lead.business_need, detail: lead.company.name, to: `/leads/${lead.id}` });
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [asking, setAsking] = useState<AskedDecision | null>(null);
  const [openMeeting, setOpenMeeting] = useState<number | null>(null);
  // "Schedule" on Today and in the lead flow opens this page with ?schedule=1.
  const [scheduling, setScheduling] = useAddressSwitch('schedule');

  const accepted = isAccepted(lead.status);
  const open = lead.status === 'open';
  const decidable = isDecidable(lead.status);
  const meetings = useQuery(leadMeetingsQuery(lead.id));
  const contacts = useQuery(companyContactsQuery(lead.company_id));
  const tasks = useQuery(companyTasksQuery(lead.company_id));
  const timeline = useQuery(leadTimelineQuery(lead.id));
  const evidenceQuery = useQuery(leadEvidenceQuery(lead.id));
  const offerings = useQuery(offeringsQuery());
  const settings = useQuery(outreachSettingsQuery());
  const owners = useQuery({ ...peopleQuery(), enabled: decidable && lead.owner_id === null });
  const { decide, busy: deciding } = useDecideLead();
  const update = useAction((changes: LeadChanges) => updateLead(lead.id, changes), { invalidates: LEAD_CHANGE });
  const progress = useLeadProgress(lead);

  const entries = timeline.data ?? NO_ENTRIES;
  const steps = useStageSteps(lead, entries);
  const evidence = evidenceQuery.data ?? undefined;
  const score = useMemo(() => (evidence && !offerings.isPending ? leadScore(evidence, offerings.data ?? []) : null), [evidence, offerings.data, offerings.isPending]);
  const researched = evidence !== undefined && (evidence.origin === 'research' || evidence.evidence_quote !== null);
  const idleDays = daysSince(lead.last_activity_at ?? lead.created_at);
  const stale = open && idleDays >= (settings.data?.stale_days ?? DEFAULT_STALE_DAYS);
  const openTasks = (tasks.data ?? []).filter((task) => !task.done);

  async function sendDecision(choice: LeadDecision) {
    setAsking(null);
    const failure = await decide(lead.id, choice);
    toast(failure === null
      ? { tone: 'success', title: decisionDoneText(t, format, choice, lead.company.name) }
      : { tone: 'error', title: t('leads.review.failed', { reason: failure }) });
  }

  function onDecide(decision: DecisionKind) {
    if (!decidable || lead.owner_id === null || asking !== null || deciding) return;
    if (decision === 'accept') void sendDecision({ decision: 'accept' });
    else setAsking(decision);
  }

  /** Saves one field; a refused save is thrown so that the field puts the old value back. */
  async function save(changes: LeadChanges) {
    if (!(await update.run(changes))) throw new Error(t('leads.saveFailed'));
  }
  const onError = (message: string) => { toast({ tone: 'error', title: message }); };

  useHotkeys({
    '[': () => { if (progress.previousStage) void progress.moveTo(progress.previousStage); },
    ']': () => { if (progress.nextStage) void progress.moveTo(progress.nextStage); },
    w: () => { void progress.markWon(); },
    c: () => document.querySelector<HTMLTextAreaElement>(`#${COMPOSER_ID} textarea`)?.focus(),
    a: () => onDecide('accept'),
    v: () => onDecide('verify'),
    d: () => onDecide('defer'),
    r: () => onDecide('reject'),
    m: () => setDialog('step'),
  });

  const closeDialog = () => setDialog(null);
  const company = { id: lead.company_id, name: lead.company.name };
  const stepLead: StepLead = { id: lead.id, company_name: lead.company.name, status: lead.status, owner_id: lead.owner_id, replied_at: lead.replied_at };
  const corrections = (
    <Menu
      label={t('leads.correct')}
      align="end"
      trigger={(props) => (
        <button type="button" {...props} aria-label={t('leads.correct')} className={buttonClasses({ variant: 'ghost' })}>
          <Ellipsis aria-hidden="true" size={16} />
        </button>
      )}
      items={[
        { key: 'step', label: t('leads.step.menu'), icon: ListRestart, onSelect: () => setDialog('step') },
        ...(REPLY_STATUSES.includes(lead.status)
          ? [{ key: 'reply', label: lead.replied_at ? t('leads.reply.change') : t('leads.reply.menu'), icon: MessageSquareReply, onSelect: () => setDialog('reply') }]
          : []),
      ]}
    />
  );

  return (
    <>
      <PageHeader
        title={lead.business_need}
        breadcrumb={[{ label: t('nav.flow'), to: '/flow' }, { label: lead.company.name, to: `/companies/${lead.company.id}` }]}
        actions={(
          <>
            {corrections}
            {open ? (
              <>
                {/* On a phone the Meetings section below has the same button, and the header keeps room for the closing ones. */}
                <Button variant="secondary" icon={CalendarPlus} className="max-md:hidden" onClick={() => setScheduling(true)}>{t('meetings.lead.meeting')}</Button>
                <Button variant="danger" onClick={() => setDialog('close')}>{t('leads.closeLost')}</Button>
                <Button variant="success" icon={Trophy} kbd="W" loading={progress.winning} onClick={() => { void progress.markWon(); }}>{t('leads.markWon')}</Button>
              </>
            ) : accepted ? <Button variant="secondary" icon={RotateCcw} loading={progress.reopening} onClick={() => { void progress.reopen(); }}>{t('leads.reopen')}</Button> : null}
          </>
        )}
      />
      <RecordLayout
        railLabel={t('leads.rail')}
        rail={<LeadRail lead={lead} accepted={accepted} evidence={evidence} score={score} entries={entries} contacts={contacts.data ?? []} onSave={save} onError={onError} />}
      >
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary"><Briefcase aria-hidden="true" size={20} /></span>
          <div className="min-w-0">
            <h2 dir="auto" className="tight text-2xl font-bold">{lead.business_need}</h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <Link to={`/companies/${lead.company.id}`} className="font-medium text-link hover:underline"><bdi>{lead.company.name}</bdi></Link>
              <span aria-hidden="true">·</span>
              <bdi>{lead.target_country}</bdi>
              <StatusBadge tone={statusTone('lead', lead.status)}>{leadStatusLabel(t, lead.status)}</StatusBadge>
              {lead.via_agent && <AgentMark>{t('leads.foundByAgent')}</AgentMark>}
              {open && lead.stage_changed_at && <span className="text-subtle">{t('leads.daysAtStage', { count: daysSince(lead.stage_changed_at) })}</span>}
              {stale && <Badge tone="signal"><TriangleAlert aria-hidden="true" size={12} />{t('leads.stale', { count: idleDays })}</Badge>}
            </p>
          </div>
          {score && <ScoreRing score={score.total} label={t('score.ring', { score: score.total })} className="ms-auto max-md:hidden" />}
        </div>

        {accepted ? (
          <>
            <StepTracker
              variant="stages"
              label={t('leads.stages')}
              steps={steps}
              onStepClick={open ? (key) => { void progress.moveTo(key); } : undefined}
              stateLabels={{ done: t('leads.step.done'), current: t('leads.step.current'), todo: t('leads.step.todo'), skipped: t('leads.step.skipped'), lost: t('leads.step.lost') }}
            />
            {open
              ? <OpenStep lead={lead} progress={progress} onSchedule={() => setScheduling(true)} onOpenMeeting={setOpenMeeting} onReply={() => setDialog('reply')} />
              : <ClosedStep lead={lead} />}
            <LeadMoney lead={lead} onSave={save} onError={onError} />
            {evidence && researched && <WhyNow lead={evidence} title={t('evidence.whyThisLead')} showNeed={false} />}
            {evidence && (researched || evidence.company.facts.length > 0) && <CompanyFacts facts={evidence.company.facts} />}
            <Section
              title={t('meetings.lead.section')}
              badge={<CountBadge tone="quiet" count={meetings.data?.length ?? 0} label={t('meetings.lead.count', { count: meetings.data?.length ?? 0 })} />}
              actions={open ? <Button size="sm" variant="ghost" icon={CalendarPlus} onClick={() => setScheduling(true)}>{t('flowAction.do.schedule')}</Button> : undefined}
            >
              <Loaded query={meetings}>{(list) => <MeetingRows meetings={list} label={t('meetings.lead.section')} onOpen={(meeting) => setOpenMeeting(meeting.id)} />}</Loaded>
            </Section>
            <LeadOutreach lead={{ id: lead.id, status: lead.status, company_name: lead.company.name }} />
          </>
        ) : (
          <>
            <ReviewStep lead={lead} evidence={evidence} people={owners.data ?? []} onDecide={onDecide} busy={deciding} />
            {evidence && (
              <>
                <LeadFlags lead={evidence} />
                <WhyNow lead={evidence} title={t('evidence.whyNow')} showNeed={false} />
                <UnknownsNotice unknowns={evidence.unknowns} />
                <CompanyFacts facts={evidence.company.facts} />
              </>
            )}
            <Link to="/review" className="self-start text-sm font-medium text-link hover:underline">{t('leads.goReview')}</Link>
          </>
        )}

        <Section title={t('leads.activity')}>
          <div className="flex flex-col gap-4">
            <ActivityComposer id={COMPOSER_ID} companyId={lead.company_id} leadId={lead.id} contacts={contacts.data ?? []} />
            <Loaded query={timeline}>{(list) => <ActivityTimeline entries={list} label={t('leads.activity')} />}</Loaded>
          </div>
        </Section>
        <Section
          title={t('tasks.open')}
          badge={<CountBadge tone="quiet" count={openTasks.length} label={t('tasks.openCount', { count: openTasks.length })} />}
          actions={<Button size="sm" variant="ghost" onClick={() => setDialog('task')}>{t('tasks.new')}</Button>}
        >
          <Loaded query={tasks}>{() => <TaskList tasks={openTasks} label={t('tasks.open')} empty={t('tasks.noneOpen')} />}</Loaded>
        </Section>
      </RecordLayout>
      <MeetingPanel meetingId={openMeeting} onClose={() => setOpenMeeting(null)} />
      <ScheduleMeetingDialog
        from={scheduling && open ? { kind: 'lead', lead: { id: lead.id, company_id: lead.company_id, company_name: lead.company.name, business_need: lead.business_need } } : null}
        onClose={() => setScheduling(false)}
      />
      <TaskDialog mode={dialog === 'task' ? { kind: 'new', company, leadId: lead.id } : null} onClose={closeDialog} />
      <CloseDialog lead={dialog === 'close' ? { id: lead.id, company_name: lead.company.name } : null} onClose={closeDialog} />
      <StepDialog lead={dialog === 'step' ? stepLead : null} onClose={closeDialog} />
      <ReplyDialog lead={dialog === 'reply' ? stepLead : null} onClose={closeDialog} />
      <DecisionDialog
        lead={asking === null ? null : { id: lead.id, company_name: lead.company.name, owner_id: lead.owner_id }}
        decision={asking}
        onClose={() => setAsking(null)}
        onDecide={(choice) => { void sendDecision(choice); }}
      />
    </>
  );
}

export function LeadPage() {
  const { t } = useI18n();
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const lead = useQuery({ ...leadDetailQuery(valid ? id : 0), enabled: valid });
  const notFound = (
    <>
      <PageHeader title={t('leads.notFound')} breadcrumb={[{ label: t('nav.flow'), to: '/flow' }]} />
      <EmptyState icon={Briefcase} title={t('leads.notFound')} action={<ButtonLink to="/flow">{t('leads.backToFlow')}</ButtonLink>}>{t('leads.notFoundHint')}</EmptyState>
    </>
  );
  return (
    <PageBody layout="flush">
      {valid
        ? <Loaded query={lead} skeleton={<RecordSkeleton />}>{(data) => (data === null ? notFound : <LeadRecord key={data.id} lead={data} />)}</Loaded>
        : notFound}
    </PageBody>
  );
}

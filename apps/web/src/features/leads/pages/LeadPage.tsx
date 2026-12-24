// The lead page: what the company needs, where an accepted lead stands among the three stages, the one next step, its
// money, what happened with it and the company's open tasks. A lead still in review is decided here too.

import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Briefcase, CalendarPlus, CircleSlash, Ellipsis, ListRestart, ListTodo, MessageSquareReply, PenLine, Presentation, RotateCcw, TriangleAlert, Trophy } from 'lucide-react';
import { ACCEPTED_STATUSES, LEAD_STAGES } from '@ymt/domain';
import { leadStageLabel } from '@/features/flow/index.ts';
import { ActivityComposer } from '@/features/activities/components/ActivityComposer.tsx';
import { ActivityTimeline, parseSystemNote } from '@/features/activities/components/ActivityTimeline.tsx';
import { leadTimelineQuery, type TimelineEntry } from '@/features/activities/index.ts';
import { useOpenCallPrep } from '@/features/calls/hooks/useOpenCallPrep.ts';
import { companyContactsQuery } from '@/features/contacts/index.ts';
import { ScheduleMeetingDialog } from '@/features/meetings/components/MeetingDialog.tsx';
import { MeetingPanel } from '@/features/meetings/components/MeetingPanel.tsx';
import { MeetingRows } from '@/features/meetings/components/MeetingRows.tsx';
import { leadMeetingsQuery, type MeetingItem } from '@/features/meetings/index.ts';
import { FirstApproachDialog } from '@/features/outreach/components/ComposeDialog.tsx';
import { LeadOutreach } from '@/features/outreach/components/LeadOutreach.tsx';
import { DEFAULT_STALE_DAYS, outreachSettingsQuery } from '@/features/outreach/index.ts';
import { useRememberRecord } from '@/features/search/index.ts';
import { TaskDialog } from '@/features/tasks/components/TaskDialog.tsx';
import { TaskList } from '@/features/tasks/components/TaskList.tsx';
import { companyTasksQuery, peopleQuery, type TaskWithAssignee } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { daysSince } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useAddressSwitch } from '@/shared/lib/useAddressSwitch.ts';
import {
  AgentMark, Badge, Button, ButtonLink, CountBadge, EmptyState, InlineEdit, Loaded, Menu, PageBody, PageHeader, RecordLayout, RecordTitle, Section, Skeleton, SkeletonRows,
  StepTracker, buttonClasses, useHotkeys, useToast, type MenuItem, type StepState, type TrackerStep,
} from '@/shared/ui/index.ts';
import { leadDetailQuery, leadEvidenceQuery, offeringsQuery, updateLead, type LeadChanges, type LeadDecision, type LeadDetail } from '../api.ts';
import { CloseDialog } from '../components/CloseDialog.tsx';
import { FundBadge } from '../components/CompanyKind.tsx';
import { DecisionDialog, decisionDoneText } from '../components/LeadDecision.tsx';
import { CompanyFacts, LeadFlags, UnknownsNotice, WhyNow } from '../components/LeadEvidence.tsx';
import { LeadMoney } from '../components/LeadMoney.tsx';
import { ClosedStep, OpenStep, ReviewStep } from '../components/LeadNextStep.tsx';
import { LeadRail } from '../components/LeadRail.tsx';
import { REPLY_STATUSES, ReplyDialog, StepDialog, type StepLead } from '../components/StepDialog.tsx';
import { isDecidable, type AskedDecision, type DecisionKind } from '../decision.ts';
import { useDecideLead } from '../hooks/useDecideLead.ts';
import { LEAD_CHANGE, useLeadProgress } from '../hooks/useLeadProgress.ts';
import { leadScore } from '../score.ts';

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

type OpenDialog = 'close' | 'step' | 'reply' | 'task' | 'approach';

/** The open tasks of the company; nothing when there are none (a new one is made from "Add"). */
function LeadTasks({ query }: { query: UseQueryResult<TaskWithAssignee[]> }) {
  const { t } = useI18n();
  const open = (query.data ?? []).filter((task) => !task.done);
  if (open.length === 0 && !query.error) return null;
  return (
    <Section title={t('tasks.open')} badge={<CountBadge tone="quiet" count={open.length} label={t('tasks.openCount', { count: open.length })} />}>
      <Loaded query={query}>{() => <TaskList tasks={open} label={t('tasks.open')} empty="" />}</Loaded>
    </Section>
  );
}

/** The meetings of the lead; nothing when there are none. */
function LeadMeetings({ query, onOpen }: { query: UseQueryResult<MeetingItem[]>; onOpen: (id: number) => void }) {
  const { t } = useI18n();
  if ((query.data ?? []).length === 0 && !query.error) return null;
  return (
    <Section title={t('meetings.lead.section')}>
      <Loaded query={query}>{(list) => <MeetingRows meetings={list} label={t('meetings.lead.section')} onOpen={(meeting) => onOpen(meeting.id)} />}</Loaded>
    </Section>
  );
}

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
  const { openCall } = useOpenCallPrep();

  const entries = timeline.data ?? NO_ENTRIES;
  const steps = useStageSteps(lead, entries);
  const evidence = evidenceQuery.data ?? undefined;
  const score = useMemo(() => (evidence && !offerings.isPending ? leadScore(evidence, offerings.data ?? []) : null), [evidence, offerings.data, offerings.isPending]);
  const reasoned = evidence !== undefined && [evidence.evidence_quote, evidence.reason_to_act, evidence.proposed_service].some(Boolean);
  const idleDays = daysSince(lead.last_activity_at ?? lead.created_at);
  const stale = open && idleDays >= (settings.data?.stale_days ?? DEFAULT_STALE_DAYS);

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
  const hasReply = REPLY_STATUSES.includes(lead.status);
  const add: MenuItem[] = [
    { key: 'call', label: t('nav.calls'), icon: Presentation, onSelect: () => { void openCall(lead.company_id, lead.id); } },
    { key: 'meeting', label: t('meetings.lead.meeting'), icon: CalendarPlus, onSelect: () => setScheduling(true) },
    { key: 'task', label: t('tasks.task'), icon: ListTodo, onSelect: () => setDialog('task') },
    { key: 'approach', label: t('outreach.kind.first_approach'), icon: PenLine, onSelect: () => setDialog('approach') },
  ];
  const more: MenuItem[] = [
    { key: 'step', label: t('leads.step.menu'), icon: ListRestart, onSelect: () => setDialog('step') },
    ...(hasReply ? [{ key: 'reply', label: lead.replied_at ? t('leads.reply.change') : t('leads.reply.menu'), icon: MessageSquareReply, onSelect: () => setDialog('reply') }] : []),
  ];

  return (
    <>
      <PageHeader
        record
        title={lead.business_need}
        breadcrumb={[{ label: t('nav.flow'), to: '/flow' }]}
        actions={(
          <>
            {decidable && <ButtonLink to="/review" variant="ghost">{t('leads.goReview')}</ButtonLink>}
            {open && (
              <>
                <Menu label={t('leads.addMenu')} align="end" items={add} />
                <Menu
                  label={t('leads.closeMenu')}
                  align="end"
                  items={[
                    { key: 'won', label: t('leads.markWon'), icon: Trophy, onSelect: () => { void progress.markWon(); } },
                    { key: 'lost', label: t('leads.closeLost'), icon: CircleSlash, danger: true, onSelect: () => setDialog('close') },
                  ]}
                />
              </>
            )}
            {accepted && !open && <Button variant="secondary" icon={RotateCcw} loading={progress.reopening} onClick={() => { void progress.reopen(); }}>{t('leads.reopen')}</Button>}
            <Menu
              label={t('leads.correct')}
              align="end"
              trigger={(props) => (
                <button type="button" {...props} aria-label={t('leads.correct')} className={buttonClasses({ variant: 'ghost' })}><Ellipsis aria-hidden="true" size={16} /></button>
              )}
              items={more}
            />
          </>
        )}
      />
      <RecordLayout
        railLabel={t('leads.rail')}
        rail={<LeadRail lead={lead} accepted={accepted} evidence={evidence} score={score} entries={entries} contacts={contacts.data ?? []} onError={onError} />}
      >
        <RecordTitle
          mark={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary"><Briefcase aria-hidden="true" size={20} /></span>}
          title={lead.business_need}
          edit={{
            label: t('leads.editField', { field: t('leads.field.businessNeed') }),
            onError,
            onSave: async (next) => {
              if (next === null) throw new Error(t('leads.needRequired'));
              await save({ business_need: next });
            },
          }}
        >
          <Link to={`/companies/${lead.company.id}`} className="font-medium text-link hover:underline"><bdi>{lead.company.name}</bdi></Link>
          <FundBadge kind={lead.company.kind} />
          <span aria-hidden="true">·</span>
          <span className="min-w-0">
            <InlineEdit
              label={t('leads.editField', { field: t('leads.field.targetCountry') })}
              placeholder={t('leads.add')}
              value={lead.target_country}
              onError={onError}
              onSave={async (next) => {
                if (next === null) throw new Error(t('leads.countryRequired'));
                await save({ target_country: next });
              }}
            />
          </span>
          {lead.via_agent && <AgentMark>{t('leads.foundByAgent')}</AgentMark>}
          {stale && <Badge tone="signal"><TriangleAlert aria-hidden="true" size={12} />{t('leads.stale', { count: idleDays })}</Badge>}
        </RecordTitle>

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
              ? <OpenStep lead={lead} progress={progress} onSchedule={() => setScheduling(true)} onOpenMeeting={setOpenMeeting} onReply={() => setDialog('reply')} onLost={() => setDialog('close')} />
              : <ClosedStep lead={lead} />}
            <LeadMoney lead={lead} onSave={save} onError={onError} />
            <LeadTasks query={tasks} />
            <LeadMeetings query={meetings} onOpen={setOpenMeeting} />
            <LeadOutreach leadId={lead.id} />
            {evidence && reasoned && <WhyNow lead={evidence} title={t('evidence.whyThisLead')} showNeed={false} />}
            {evidence && <CompanyFacts facts={evidence.company.facts} folded />}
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
          </>
        )}

        <Section title={t('leads.activity')}>
          <div className="flex flex-col gap-4">
            <ActivityComposer id={COMPOSER_ID} companyId={lead.company_id} leadId={lead.id} contacts={contacts.data ?? []} />
            <Loaded query={timeline}>{(list) => <ActivityTimeline entries={list} label={t('leads.activity')} />}</Loaded>
          </div>
        </Section>
        {!accepted && <LeadTasks query={tasks} />}
      </RecordLayout>
      <MeetingPanel meetingId={openMeeting} onClose={() => setOpenMeeting(null)} />
      <ScheduleMeetingDialog
        from={scheduling && open ? { kind: 'lead', lead: { id: lead.id, company_id: lead.company_id, company_name: lead.company.name, business_need: lead.business_need } } : null}
        onClose={() => setScheduling(false)}
      />
      <TaskDialog mode={dialog === 'task' ? { kind: 'new', company, leadId: lead.id } : null} onClose={closeDialog} />
      <FirstApproachDialog lead={dialog === 'approach' && open ? { id: lead.id, company_name: lead.company.name } : null} onClose={closeDialog} />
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

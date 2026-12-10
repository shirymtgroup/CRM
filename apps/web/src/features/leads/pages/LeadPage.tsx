// The lead page: what the company needs, where an accepted lead stands among the three stages, the one next step, its
// money, what happened with it and the company's open tasks. A lead still in review shows its status; deciding it
// comes with the Review screen.

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Briefcase, CircleSlash, RotateCcw, TriangleAlert, Trophy } from 'lucide-react';
import { ACCEPTED_STATUSES, DEAL_MODELS, LEAD_STAGES, MAX_FOLLOWUPS_HARD_LIMIT, type LeadStage } from '@ymt/domain';
import { ActivityComposer } from '@/features/activities/components/ActivityComposer.tsx';
import { ActivityTimeline, parseSystemNote } from '@/features/activities/components/ActivityTimeline.tsx';
import { leadTimelineQuery, type TimelineEntry } from '@/features/activities/index.ts';
import { companyContactsQuery } from '@/features/contacts/index.ts';
import { TaskList } from '@/features/tasks/components/TaskList.tsx';
import { companyTasksQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  AgentMark, Avatar, Badge, Button, ButtonLink, CountBadge, EmptyState, InlineEdit, Loaded, NextStep, Notice, PageBody, PageHeader, ProgressBar, PropertyList,
  RecordLayout, Section, Skeleton, SkeletonRows, StatusBadge, StepTracker, statusTone, useConfirm, useHotkeys, useToast, type PropertyItem, type StepState,
  type TrackerStep,
} from '@/shared/ui/index.ts';
import { closeLead, leadDetailQuery, reopenLead, setLeadStage, updateLead, type LeadChanges, type LeadDetail } from '../api.ts';
import { CloseDialog } from '../components/CloseDialog.tsx';
import { closeReasonLabel, daysSince, dealModelLabel, leadStageLabel, leadStatusLabel, needTypeLabel } from '../labels.ts';

/** An open lead without activity for this many days is marked stale. */
export const STALE_AFTER_DAYS = 14;
const COMPOSER_ID = 'lead-composer';
const INVALIDATES = [['leads'], ['companies'], ['activities'], ['exclusions']] as const;
const NO_ENTRIES: readonly TimelineEntry[] = [];

/** A whole amount of dollars, zero or more; undefined when the text is not one. Empty text is zero. */
function amount(text: string | null): number | undefined {
  const trimmed = (text ?? '').trim().replace(/,/g, '');
  if (trimmed === '') return 0;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
}

function RecordSkeleton() {
  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <div className="flex items-center gap-3.5"><Skeleton className="h-10 w-10 rounded-card" /><Skeleton className="h-6 w-64" /></div>
      <Skeleton className="h-14 w-full" />
      <SkeletonRows rows={5} />
    </div>
  );
}

const isAccepted = (status: string) => ACCEPTED_STATUSES.some((value) => value === status);

function LeadRecord({ lead }: { lead: LeadDetail }) {
  const { t, dir } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const confirm = useConfirm();
  const [closing, setClosing] = useState(false);
  const contacts = useQuery(companyContactsQuery(lead.company_id));
  const tasks = useQuery(companyTasksQuery(lead.company_id));
  const timeline = useQuery(leadTimelineQuery(lead.id));

  const update = useAction((changes: LeadChanges) => updateLead(lead.id, changes), { invalidates: INVALIDATES });
  const move = useAction((stage: LeadStage) => setLeadStage(lead.id, stage), { invalidates: INVALIDATES });
  const win = useAction(() => closeLead(lead.id, { outcome: 'won' }), { invalidates: INVALIDATES });
  const reopen = useAction(() => reopenLead(lead.id), { invalidates: INVALIDATES });

  const accepted = isAccepted(lead.status);
  const open = lead.status === 'open';
  const current = LEAD_STAGES.find((stage) => stage === lead.stage);
  const position = current === undefined ? -1 : LEAD_STAGES.indexOf(current);
  const nextStage = open && position >= 0 ? LEAD_STAGES[position + 1] : undefined;
  const previousStage = open && position > 0 ? LEAD_STAGES[position - 1] : undefined;
  const entries = timeline.data ?? NO_ENTRIES;

  // When each stage was reached: the acceptance for the first one, then the stage notes of the timeline.
  const reached = new Map<string, string>();
  reached.set(LEAD_STAGES[0], lead.decided_at ?? lead.created_at);
  for (const entry of [...entries].reverse()) {
    const note = parseSystemNote(entry);
    if (note?.kind === 'stage') reached.set(note.to, entry.occurred_at);
  }
  if (position > 0 && lead.stage_changed_at) reached.set(LEAD_STAGES[position] ?? '', lead.stage_changed_at);

  const steps: TrackerStep[] = LEAD_STAGES.map((stage, index) => {
    const state: StepState = lead.status === 'won' ? 'done'
      : index < position ? 'done'
        : index === position ? (lead.status === 'lost' ? 'lost' : 'current') : 'todo';
    const date = reached.get(stage);
    return { key: stage, label: leadStageLabel(t, stage), state, detail: state !== 'todo' && date ? format.date(date) : t('leads.notYet') };
  });

  /** Writes the stage. With `undoFrom`, the toast offers the way back (which itself cannot be undone). */
  async function writeStage(target: LeadStage, undoFrom?: LeadStage) {
    const moved = await move.run(target);
    if (!moved) {
      toast({ tone: 'error', title: t('leads.saveFailed') });
      return;
    }
    toast({
      tone: 'success',
      title: t('leads.moved', { stage: leadStageLabel(t, target) }),
      action: undoFrom ? { label: t('leads.undo'), onClick: () => { void writeStage(undoFrom); } } : undefined,
    });
  }

  async function moveTo(stage: string) {
    const target = LEAD_STAGES.find((value) => value === stage);
    if (!open || !target || target === current) return;
    const sure = await confirm({ title: t('leads.moveTitle', { stage: leadStageLabel(t, target) }), body: t('leads.moveBody'), confirmLabel: t('leads.moveConfirm') });
    if (sure) await writeStage(target, current);
  }

  async function markWon() {
    if (!open) return;
    if (!(await confirm({ title: t('leads.wonConfirmTitle'), body: t('leads.wonConfirmBody'), confirmLabel: t('leads.markWon'), tone: 'success' }))) return;
    const closed = await win.run();
    toast(closed ? { tone: 'success', title: t('leads.wonToast') } : { tone: 'error', title: t('leads.saveFailed') });
  }

  async function reopenIt() {
    const reopened = await reopen.run();
    toast(reopened ? { tone: 'success', title: t('leads.reopened') } : { tone: 'error', title: t('leads.saveFailed') });
  }

  useHotkeys({
    '[': () => { if (previousStage) void moveTo(previousStage); },
    ']': () => { if (nextStage) void moveTo(nextStage); },
    w: () => { void markWon(); },
    c: () => document.querySelector<HTMLTextAreaElement>(`#${COMPOSER_ID} textarea`)?.focus(),
  });

  /** Saves one field; a refused save is thrown so that the field puts the old value back. */
  async function save(changes: LeadChanges) {
    const saved = await update.run(changes);
    if (!saved) throw new Error(t('leads.saveFailed'));
  }
  const saveAmount = (field: 'expected_value_usd' | 'actual_revenue_usd') => async (next: string | null) => {
    const value = amount(next);
    if (value === undefined) throw new Error(t('leads.amountInvalid'));
    await save({ [field]: value });
  };
  const onError = (message: string) => { toast({ tone: 'error', title: message }); };
  const edit = (label: string) => t('leads.editField', { field: label });
  const labels = {
    need: t('leads.field.businessNeed'), expected: t('leads.field.expectedValue'), model: t('leads.field.model'), actual: t('leads.field.actualRevenue'),
  };

  const lastActivity = lead.last_activity_at ?? lead.created_at;
  const idleDays = daysSince(lastActivity);
  const stale = open && idleDays >= STALE_AFTER_DAYS;
  const followups = lead.drafts.filter((draft) => draft.kind === 'approach_followup' && draft.status === 'sent').length;
  const openTasks = (tasks.data ?? []).filter((task) => !task.done);
  const people = [...new Map(entries.flatMap((entry) => (entry.contact ? [[entry.contact.id, entry.contact] as const] : []))).values()];
  const jobTitles = new Map((contacts.data ?? []).map((contact) => [contact.id, contact.job_title]));
  const Forward = dir === 'rtl' ? ArrowLeft : ArrowRight;

  const details: PropertyItem[] = [
    { key: 'need', label: labels.need, value: (
      <InlineEdit label={edit(labels.need)} placeholder={t('leads.add')} type="textarea" value={lead.business_need} onError={onError}
        display={(value) => <span dir="auto" className="whitespace-pre-wrap font-normal">{value}</span>}
        onSave={async (next) => {
          if (next === null) throw new Error(t('leads.needRequired'));
          await save({ business_need: next });
        }} />
    ) },
    { key: 'status', label: t('leads.field.status'), value: <StatusBadge tone={statusTone('lead', lead.status)}>{leadStatusLabel(t, lead.status)}</StatusBadge> },
    { key: 'owner', label: t('leads.field.owner'), value: lead.owner?.display_name },
    { key: 'market', label: t('leads.field.targetCountry'), value: lead.target_country },
    { key: 'needType', label: t('leads.field.needType'), value: needTypeLabel(t, lead.need_type) },
    { key: 'origin', label: t('leads.field.origin'), value: t(lead.origin === 'research' ? 'leads.origin.research' : 'leads.origin.manual') },
    { key: 'found', label: t('leads.field.created'), value: format.date(lead.created_at) },
    ...(lead.decided_at ? [{ key: 'decided', label: t('leads.field.decided'), value: format.date(lead.decided_at) }] : []),
    ...(accepted ? [{ key: 'lastActivity', label: t('leads.field.lastActivity'), value: format.relative(lastActivity) }] : []),
    ...(lead.closed_at ? [{ key: 'closed', label: t('leads.field.closed'), value: format.date(lead.closed_at) }] : []),
  ];

  return (
    <>
      <PageHeader
        title={lead.business_need}
        breadcrumb={[{ label: t('nav.flow'), to: '/flow' }, { label: lead.company.name, to: `/companies/${lead.company.id}` }]}
        actions={open ? (
          <>
            <Button variant="danger" onClick={() => setClosing(true)}>{t('leads.closeLost')}</Button>
            <Button variant="success" icon={Trophy} kbd="W" loading={win.busy} onClick={() => { void markWon(); }}>{t('leads.markWon')}</Button>
          </>
        ) : accepted ? <Button variant="secondary" icon={RotateCcw} loading={reopen.busy} onClick={() => { void reopenIt(); }}>{t('leads.reopen')}</Button> : undefined}
      />
      <RecordLayout
        railLabel={t('leads.rail')}
        rail={(
          <>
            <Section title={t('leads.details')}><PropertyList items={details} /></Section>
            {accepted && (
              <Section title={t('leads.followups')}>
                <div className="rounded-card border border-line bg-surface p-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1"><ProgressBar value={followups} max={MAX_FOLLOWUPS_HARD_LIMIT} label={t('leads.followups')} /></div>
                    <b className="tabular text-sm"><bdi>{followups} / {MAX_FOLLOWUPS_HARD_LIMIT}</bdi></b>
                  </div>
                  <p className="mt-2 text-xs text-subtle">{t('leads.followupsSent', { count: followups, max: MAX_FOLLOWUPS_HARD_LIMIT })}</p>
                </div>
              </Section>
            )}
            <Section title={t('leads.people')}>
              {people.length === 0 ? <p className="text-sm text-subtle">{t('leads.noPeople')}</p> : (
                <ul className="divide-y divide-line rounded-card border border-line bg-surface">
                  {people.map((person) => (
                    <li key={person.id} className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
                      <Avatar name={person.full_name} size={32} />
                      <div className="min-w-0">
                        <div className="truncate font-semibold"><bdi>{person.full_name}</bdi></div>
                        {jobTitles.get(person.id) && <div className="truncate text-xs text-subtle"><bdi>{jobTitles.get(person.id)}</bdi></div>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Link to={`/companies/${lead.company.id}`} className="mt-2 block text-sm font-medium text-link hover:underline">{t('leads.companyPage')}</Link>
            </Section>
          </>
        )}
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
        </div>

        {!accepted && (
          <Notice className="mb-0">
            <p className="font-medium">{t('leads.inReview', { status: leadStatusLabel(t, lead.status) })}</p>
            <p className="mt-1">{t('leads.inReviewBody')} <Link to="/review" className="font-medium underline underline-offset-2">{t('leads.goReview')}</Link></p>
          </Notice>
        )}

        {accepted && (
          <StepTracker
            variant="stages"
            label={t('leads.stages')}
            steps={steps}
            onStepClick={open ? (key) => { void moveTo(key); } : undefined}
            stateLabels={{ done: t('leads.step.done'), current: t('leads.step.current'), todo: t('leads.step.todo'), skipped: t('leads.step.skipped'), lost: t('leads.step.lost') }}
          />
        )}

        {lead.status === 'won' && (
          <NextStep tone="won" icon={Trophy} eyebrow={t('leads.closedEyebrow')} title={t('leads.wonTitle')}>
            {lead.closed_at ? t('leads.closedOn', { date: format.date(lead.closed_at) }) : undefined}
          </NextStep>
        )}
        {lead.status === 'lost' && (
          <NextStep tone="wait" icon={CircleSlash} eyebrow={t('leads.closedEyebrow')}
            title={lead.close_reason ? t('leads.lostTitleBecause', { reason: closeReasonLabel(t, lead.close_reason) }) : t('leads.lostTitle')}>
            {lead.close_note ? <bdi>{lead.close_note}</bdi> : lead.closed_at ? t('leads.closedOn', { date: format.date(lead.closed_at) }) : undefined}
          </NextStep>
        )}
        {open && nextStage && (
          <NextStep icon={Forward} eyebrow={t('leads.nextStep')} title={t('leads.nextMove', { stage: leadStageLabel(t, nextStage) })}
            action={<Button size="lg" icon={Forward} kbd="]" loading={move.busy} onClick={() => { void moveTo(nextStage); }}>{t('leads.moveTo', { stage: leadStageLabel(t, nextStage) })}</Button>}>
            {t('leads.nextMoveHelp')}
          </NextStep>
        )}
        {open && !nextStage && (
          <NextStep icon={Trophy} eyebrow={t('leads.nextStep')} title={t('leads.nextClose')}
            action={<Button size="lg" variant="success" icon={Trophy} onClick={() => { void markWon(); }}>{t('leads.markWon')}</Button>}>
            {t('leads.nextCloseHelp')}
          </NextStep>
        )}

        {accepted && (
          <div className="grid grid-cols-3 divide-x divide-line rounded-card border border-line rtl:divide-x-reverse">
            <div className="min-w-0 px-3 py-2.5 md:px-4">
              <div className="text-xs text-subtle">{labels.expected}</div>
              <InlineEdit className="tabular" label={edit(labels.expected)} placeholder={t('leads.add')} type="number" value={String(lead.expected_value_usd)}
                display={(value) => <bdi className="text-lg font-bold">{format.usd(Number(value))}</bdi>} onSave={saveAmount('expected_value_usd')} onError={onError} />
            </div>
            <div className="min-w-0 px-3 py-2.5 md:px-4">
              <div className="text-xs text-subtle">{labels.model}</div>
              <InlineEdit label={edit(labels.model)} placeholder={t('leads.add')} type="select" value={lead.deal_model}
                options={DEAL_MODELS.map((value) => ({ value, label: dealModelLabel(t, value) }))} onError={onError}
                onSave={async (next) => {
                  const model = DEAL_MODELS.find((value) => value === next);
                  if (!model) throw new Error(t('leads.modelRequired'));
                  await save({ deal_model: model });
                }} />
            </div>
            <div className="min-w-0 px-3 py-2.5 md:px-4">
              <div className="text-xs text-subtle">{labels.actual}</div>
              <InlineEdit className="tabular" label={edit(labels.actual)} placeholder={t('leads.add')} type="number"
                value={lead.actual_revenue_usd === 0 ? null : String(lead.actual_revenue_usd)}
                display={(value) => <bdi className="text-lg font-bold">{format.usd(Number(value))}</bdi>} onSave={saveAmount('actual_revenue_usd')} onError={onError} />
            </div>
          </div>
        )}

        <Section title={t('leads.activity')}>
          <div className="flex flex-col gap-4">
            <ActivityComposer id={COMPOSER_ID} companyId={lead.company_id} leadId={lead.id} contacts={contacts.data ?? []} />
            <Loaded query={timeline}>{(list) => <ActivityTimeline entries={list} label={t('leads.activity')} />}</Loaded>
          </div>
        </Section>
        <Section title={t('tasks.open')} badge={<CountBadge tone="quiet" count={openTasks.length} label={t('tasks.openCount', { count: openTasks.length })} />}>
          <Loaded query={tasks}>{() => <TaskList tasks={openTasks} label={t('tasks.open')} empty={t('tasks.noneOpen')} />}</Loaded>
        </Section>
      </RecordLayout>
      <CloseDialog lead={closing ? { id: lead.id, company_name: lead.company.name } : null} onClose={() => setClosing(false)} />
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

// One call: the call tool with this company's preparation in it. Everything written in the tool is saved as it is
// written, and its summary goes to the company's timeline: as the
// summary of the meeting on the card when the call is that meeting. What was agreed then goes on in the CRM's own dialogs.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Presentation, TriangleAlert } from 'lucide-react';
import { logActivity } from '@/features/activities/index.ts';
import { useProfile } from '@/features/auth/index.ts';
import { ScheduleMeetingDialog } from '@/features/meetings/components/MeetingDialog.tsx';
import { useMeetingText } from '@/features/meetings/components/meetingText.ts';
import { updateContact } from '@/features/contacts/index.ts';
import { completeMeeting } from '@/features/meetings/index.ts';
import { TaskDialog } from '@/features/tasks/components/TaskDialog.tsx';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { addDays, todayUtc } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { ButtonLink, Button, EmptyState, ErrorBox, Notice, PageBody, PageHeader, SkeletonRows, useConfirm, useToast } from '@/shared/ui/index.ts';
import { callPrepQuery, callPrepWriter, callToolPageQuery, callToolQuery, prepMeetingQuery, type CallPrep } from '../api.ts';
import { contactCorrection, isHeldNow, meetingMessage, openMessage, type CallOutcome, type ContactCorrection, type FrameMessage } from '../bridge.ts';
import { CallToolFrame } from '../components/CallToolFrame.tsx';
import { createSaver, type SaveStatus } from '../saver.ts';

const STATUS: Record<SaveStatus, StringKey> = { saved: 'calls.save.saved', saving: 'calls.save.saving', failed: 'calls.save.failed', conflict: 'calls.save.conflict' };

/** What was agreed on the call, carried on in the CRM: the next meeting, a task, or the way to close the lead. A person confirms each. */
function AfterCall({ prep, outcome, onDone }: { prep: CallPrep; outcome: CallOutcome; onDone: () => void }) {
  const { t } = useI18n();
  const company = { id: prep.company.id, name: prep.company.name };
  if (outcome.kind === 'booked') {
    return (
      <ScheduleMeetingDialog onClose={onDone}
        preset={{ title: t('calls.next.meetingTitle', { name: company.name }), scheduled_at: outcome.at, kind: outcome.format }}
        from={prep.lead ? { kind: 'lead', lead: { id: prep.lead.id, company_id: company.id, company_name: company.name, business_need: prep.lead.business_need } }
          : { kind: 'company', company }} />
    );
  }
  if (outcome.kind === 'no_fit') {
    return prep.lead && (
      <Notice tone="signal" className="m-3">
        {t('calls.next.noFit')} <Link to={`/leads/${prep.lead.id}`} className="font-medium text-link hover:underline">{t('calls.next.closeLead')}</Link>
      </Notice>
    );
  }
  return (
    <TaskDialog onClose={onDone} mode={{ kind: 'new', company, leadId: prep.lead?.id,
      preset: { description: t(`calls.next.${outcome.kind}`, { name: company.name }), due_date: addDays(todayUtc(), outcome.kind === 'material' ? 1 : 3) } }} />
  );
}

/** Details of the person that were corrected on the call, for someone to put on the card (rule R-CALL-09). */
function CorrectContact({ correction, onDone }: { correction: ContactCorrection; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const update = useAction(updateContact, { invalidates: [['contacts'], ['companies'], ['leads']] });
  async function onUpdate() {
    if (await update.run(correction.id, correction.changes) === undefined) return;
    toast({ tone: 'success', title: t('calls.contact.updated') });
    onDone();
  }
  return (
    <Notice tone="signal" className="m-3">
      <span className="block">{t('calls.contact.changed', { name: correction.name })} <bdi>{Object.values(correction.changes).join(' · ')}</bdi></span>
      {update.error && <span role="alert" className="block text-danger-fg">{update.error}</span>}
      <span className="mt-2 flex gap-2">
        <Button size="sm" loading={update.busy} onClick={() => { void onUpdate(); }}>{t('calls.contact.update')}</Button>
        <Button size="sm" variant="ghost" onClick={onDone}>{t('calls.contact.leave')}</Button>
      </span>
    </Notice>
  );
}

function CallRecord({ prep, page, onReload }: { prep: CallPrep; page: string; onReload: () => void }) {
  const { t } = useI18n();
  const profile = useProfile();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const toast = useToast();
  const meetingText = useMeetingText();
  const card = useQuery(prepMeetingQuery(prep.id));
  const meeting = card.data;
  const update = useMemo(() => (meeting === undefined ? undefined : meetingMessage(meeting)), [meeting]);
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [correction, setCorrection] = useState<ContactCorrection | null>(null);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const state = useRef(prep.state);
  const summarised = useRef(prep.summarised_at !== null);
  const saver = useMemo(() => createSaver(callPrepWriter(prep.id, prep.updated_at), setStatus), [prep.id, prep.updated_at]);

  // Leaving the page, or the window going to the background, does not wait for the pause.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void saver.flush(); };
    // Closing the tab before the last answers are saved asks first.
    const onClose = (event: BeforeUnloadEvent) => {
      if (!saver.pending()) return;
      void saver.flush();
      event.preventDefault();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onClose);
    return () => {
      window.removeEventListener('beforeunload', onClose);
      document.removeEventListener('visibilitychange', onHide);
      void saver.flush();
    };
  }, [saver]);

  async function onMessage(message: Extract<FrameMessage, { type: 'state' | 'summary' }>) {
    state.current = message.state;
    saver.push({ state: message.state });
    if (message.type === 'state') return null;
    if (summarised.current && !(await confirm({ title: t('calls.summary.againTitle'), body: t('calls.summary.againBody'), confirmLabel: t('calls.summary.again') }))) return null;
    let held = false;
    try {
      // The card may have changed since the page opened: rescheduled, cancelled or already summarised.
      const current = (await card.refetch({ throwOnError: true })).data ?? null;
      held = isHeldNow(current);
      if (isHeldNow(current)) await completeMeeting(current.id, { summary: message.text, decisions: '', tasks: [], stage: null });
      else await logActivity({ company_id: prep.company_id, lead_id: prep.lead_id, channel: message.phone ? 'phone' : 'meeting',
        direction: message.phone ? 'outbound' : 'internal', summary: message.text });
    } catch {
      return 'failed' as const;
    }
    summarised.current = true;
    saver.push({ state: state.current as typeof message.state, summarised_at: new Date().toISOString() });
    void saver.flush();
    for (const queryKey of [['activities'], ['leads'], ['companies'], ['meetings'], ['call_preps', 'meeting']]) void queryClient.invalidateQueries({ queryKey });
    if (held) toast({ tone: 'success', title: t('calls.meetingSummarised') });
    setOutcome(message.outcome);
    setCorrection(contactCorrection(prep, message.person));
    return 'saved' as const;
  }

  return (
    <>
      <PageHeader title={prep.company.name} breadcrumb={[{ label: t('nav.calls'), to: '/calls' }]} subtitle={(prep.lead || meeting) && (
          <>
            {meeting && (
              <Link to={`/meetings?meeting=${meeting.id}`} className="font-medium text-link hover:underline">
                {meetingText.kindLabel(meeting.kind) ?? t('calls.meetingUntyped')} · <bdi>{meetingText.when(meeting.scheduled_at)}</bdi>
              </Link>
            )}
            {prep.lead && <>{meeting && ' · '}<bdi>{prep.lead.business_need}</bdi></>}
          </>
        )}
        actions={(
          <>
            <span role="status" className={`text-sm ${status === 'failed' || status === 'conflict' ? 'text-danger-fg' : 'text-subtle'}`}>{t(STATUS[status])}</span>
            {/* On a phone only the icon shows, so the bar stays one row and the tool gets the height. */}
            <ButtonLink to={prep.lead ? `/leads/${prep.lead.id}` : `/companies/${prep.company.id}`} variant="ghost" icon={Building2}>
              <span className="max-md:sr-only">{t(prep.lead ? 'calls.openLead' : 'calls.openCompany')}</span>
            </ButtonLink>
          </>
        )} />
      <PageBody layout="flush" className="flex flex-col">
        {status === 'conflict' && (
          <Notice tone="signal" icon={TriangleAlert} className="m-3">
            <span className="block">{t('calls.conflictBody')}</span>
            <Button size="sm" className="mt-2" onClick={onReload}>{t('calls.reload')}</Button>
          </Notice>
        )}
        {correction && <CorrectContact correction={correction} onDone={() => setCorrection(null)} />}
        {outcome && <AfterCall prep={prep} outcome={outcome} onDone={() => setOutcome(null)} />}
        <div className="min-h-0 flex-1">
          <CallToolFrame title={t('calls.toolTitle', { name: prep.company.name })} html={page}
            opening={() => openMessage({ ...prep, state: state.current }, profile.display_name)} update={update} onMessage={onMessage} />
        </div>
      </PageBody>
    </>
  );
}

/** Reads the preparation once: after that the tool holds the newest answers, and a refresh would only bring old ones. */
function CallLoader({ id, onReload }: { id: number; onReload: () => void }) {
  const { t } = useI18n();
  const [prep, setPrep] = useState<CallPrep | null>(null);
  const detail = useQuery({ ...callPrepQuery(id), enabled: prep === null });
  const tool = useQuery({ ...callToolQuery(), enabled: prep === null });
  const page = useQuery({ ...callToolPageQuery(tool.data?.id ?? 0), enabled: Boolean(tool.data) });
  if (prep === null && detail.data && detail.isFetchedAfterMount) setPrep(detail.data);

  if (prep && page.data) return <CallRecord prep={prep} page={page.data} onReload={onReload} />;
  const failed = [detail, tool, page].find((query) => query.error);
  const missing = detail.data === null || tool.data === null;
  return (
    <>
      <PageHeader title={t('nav.calls')} breadcrumb={[{ label: t('nav.calls'), to: '/calls' }]} />
      {failed?.error ? <ErrorBox message={failed.error.message} onRetry={() => { void failed.refetch(); }} />
        : missing ? (
          <EmptyState icon={Presentation} title={detail.data === null ? t('calls.notFound') : t('calls.tool.none')}
            action={<ButtonLink to="/calls">{t('calls.back')}</ButtonLink>}>
            {detail.data === null ? t('calls.notFoundHint') : t('calls.tool.noneHint')}
          </EmptyState>
        ) : <SkeletonRows rows={6} />}
    </>
  );
}

export function CallPage() {
  const { id } = useParams();
  const [round, setRound] = useState(0);
  return <CallLoader key={`${id}-${round}`} id={Number(id)} onReload={() => setRound((value) => value + 1)} />;
}

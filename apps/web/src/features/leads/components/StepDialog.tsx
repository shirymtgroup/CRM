// Two small hand corrections of a lead, from the lead page or the Lead flow: setting its step by hand (for what
// happened outside the CRM) and recording when the company replied. The database checks both and writes the
// timeline note; its reason is shown when it refuses.

import { useId, useState, type SubmitEvent } from 'react';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Notice, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import { LEAD_STEPS, OWNED_STEPS, STEP_NOTE_MAX, recordLeadReply, setLeadStep, type LeadStep } from '../api.ts';

/** The lead to correct: its id, company, status and whether it has an owner. */
export interface StepLead {
  id: number;
  company_name: string;
  status: string;
  owner_id: string | null;
  replied_at?: string | null;
}

const INVALIDATES = [['leads'], ['companies'], ['activities'], ['exclusions'], ['tasks']] as const;
export const STEP_LABELS: Record<LeadStep, StringKey> = {
  review: 'leads.step.review', approved: 'leads.step.approved', meeting: 'leads.step.meeting', quote: 'leads.step.quote', won: 'leads.step.won',
  rejected: 'leads.step.rejected', deferred: 'leads.step.deferred',
};
const STEP_HELP: Record<LeadStep, StringKey> = {
  review: 'leads.step.reviewHelp', approved: 'leads.step.approvedHelp', meeting: 'leads.step.meetingHelp', quote: 'leads.step.quoteHelp',
  won: 'leads.step.wonHelp', rejected: 'leads.step.rejectedHelp', deferred: 'leads.step.deferredHelp',
};
/** Statuses on which a reply can be recorded. */
export const REPLY_STATUSES: readonly string[] = ['open', 'won', 'lost'];

function StepForm({ lead, onClose }: { lead: StepLead; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [step, setStep] = useState<LeadStep | null>(null);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const save = useAction((chosen: LeadStep, text: string) => setLeadStep(lead.id, chosen, text), { invalidates: INVALIDATES });
  const noOwner = step !== null && OWNED_STEPS.includes(step) && lead.owner_id === null;
  const problem = step === null ? t('leads.step.choose') : noOwner ? t('leads.step.needsOwner') : note.trim().length > STEP_NOTE_MAX
    ? t('leads.step.noteTooLong', { max: STEP_NOTE_MAX }) : null;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setTried(true);
    if (problem || step === null) return;
    if (await save.run(step, note)) {
      toast({ tone: 'success', title: t('leads.step.saved', { step: t(STEP_LABELS[step]) }) });
      onClose();
    }
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => { void submit(event); }}>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-xs font-medium text-muted">{t('leads.step.label')}</legend>
        {LEAD_STEPS.map((item) => (
          <div key={item} className={`flex items-start gap-2.5 rounded-control border px-3 py-2 text-sm ${step === item ? 'border-primary-line bg-primary-soft' : 'border-line'}`}>
            <input id={`${formId}-${item}`} type="radio" name={`${formId}-step`} value={item} checked={step === item} onChange={() => setStep(item)}
              aria-describedby={`${formId}-${item}-help`} className="mt-1 accent-[var(--primary)]" />
            <span className="min-w-0">
              <label htmlFor={`${formId}-${item}`} className="block cursor-pointer font-semibold">{t(STEP_LABELS[item])}</label>
              <span id={`${formId}-${item}-help`} className="block text-xs text-muted">{t(STEP_HELP[item])}</span>
            </span>
          </div>
        ))}
      </fieldset>
      {noOwner && <Notice tone="signal">{t('leads.step.needsOwner')}</Notice>}
      <FieldLabel label={t('leads.step.note')} htmlFor={`${formId}-note`} hint={t('leads.step.noteHint')}
        error={tried && note.trim().length > STEP_NOTE_MAX ? t('leads.step.noteTooLong', { max: STEP_NOTE_MAX }) : undefined}>
        <Textarea id={`${formId}-note`} dir="auto" rows={2} value={note} aria-describedby={`${formId}-note-hint`} onChange={(event) => setNote(event.target.value)} />
      </FieldLabel>
      {tried && problem && !noOwner && <ErrorBox message={problem} />}
      <ErrorBox message={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.busy} loadingLabel={t('common.saving')}>{t('leads.step.save')}</Button>
        <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function StepDialog({ lead, onClose }: { lead: StepLead | null; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={lead !== null} onClose={onClose} title={t('leads.step.title', { company: lead?.company_name ?? '' })} description={t('leads.step.description')}>
      {lead && <StepForm key={lead.id} lead={lead} onClose={onClose} />}
    </Dialog>
  );
}

/** Today in the person's time zone as yyyy-mm-dd, for the date field. */
function localToday(now = new Date()): string {
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function ReplyForm({ lead, onClose }: { lead: StepLead; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const today = localToday();
  const [day, setDay] = useState(lead.replied_at ? localToday(new Date(lead.replied_at)) : today);
  const [tried, setTried] = useState(false);
  const save = useAction((at: string | null) => recordLeadReply(lead.id, at), { invalidates: INVALIDATES });
  const problem = day === '' ? t('form.required') : day > today ? t('leads.reply.future') : null;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setTried(true);
    if (problem) return;
    // A reply today is recorded as now; an earlier day at noon, local time.
    const at = day === today ? new Date().toISOString() : new Date(`${day}T12:00:00`).toISOString();
    if (await save.run(at)) {
      toast({ tone: 'success', title: t('leads.reply.done') });
      onClose();
    }
  }

  async function clear() {
    if (await save.run(null)) {
      toast({ tone: 'success', title: t('leads.reply.cleared') });
      onClose();
    }
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => { void submit(event); }}>
      <FieldLabel label={t('leads.reply.date')} htmlFor={`${formId}-day`} required requiredLabel={t('form.requiredShort')} error={tried ? problem ?? undefined : undefined}>
        <TextInput id={`${formId}-day`} type="date" value={day} max={today} invalid={tried && problem !== null} aria-describedby={`${formId}-day-hint`}
          onChange={(event) => setDay(event.target.value)} />
      </FieldLabel>
      <ErrorBox message={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.busy} loadingLabel={t('common.saving')}>{t('leads.reply.save')}</Button>
        {lead.replied_at && <Button variant="secondary" disabled={save.busy} onClick={() => { void clear(); }}>{t('leads.reply.clear')}</Button>}
        <Button variant="ghost" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function ReplyDialog({ lead, onClose }: { lead: StepLead | null; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={lead !== null} onClose={onClose} title={t('leads.reply.title', { company: lead?.company_name ?? '' })} description={t('leads.reply.description')}>
      {lead && <ReplyForm key={lead.id} lead={lead} onClose={onClose} />}
    </Dialog>
  );
}

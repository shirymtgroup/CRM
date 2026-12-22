// Deciding a lead in review: the four decision buttons, the form that asks Verify, Defer and Reject for their note,
// date or reason, assigning an owner (needed before any decision), and the read-only line of a decided lead. The
// rules are in ../decision.ts; the database checks them again.

import { useId, useState, type SubmitEvent } from 'react';
import { Check, CircleSlash, Clock, Search, UserPlus } from 'lucide-react';
import { REJECT_REASONS } from '@ymt/domain';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormat, useI18n, type Format, type StringKey, type Translate } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Select, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import { assignLead, type LeadDecision } from '../api.ts';
import {
  DECISION_NOTE_MAX, checkDecision, emptyDraft, isRejectReason, needsNote, type AskedDecision, type DecisionDraft, type DecisionKind,
  type DecisionProblem,
} from '../decision.ts';
import { rejectReasonLabel } from '../labels.ts';

/** The lead a decision is about. */
export interface DecidingLead {
  id: number;
  company_name: string;
  owner_id: string | null;
}

export function problemText(t: Translate, problem: DecisionProblem): string {
  return problem === 'noteTooLong'
    ? t('leads.review.problem.noteTooLong', { max: DECISION_NOTE_MAX })
    : t(`leads.review.problem.${problem}` satisfies StringKey);
}

/** The toast after a decision was saved. */
export function decisionDoneText(t: Translate, format: Format, choice: LeadDecision, company: string): string {
  if (choice.decision === 'defer') return t('leads.review.done.defer', { company, date: format.date(choice.deferUntil) });
  return t(`leads.review.done.${choice.decision}` satisfies StringKey, { company });
}

interface DecisionButtonsProps {
  onDecide: (decision: DecisionKind) => void;
  /** Set when no decision can be taken yet (no owner); the buttons stay focusable and say why. */
  disabledReason?: string;
  busy?: boolean;
}

/** Accept first (it acts at once), then Verify, Defer and Reject, which ask for more. Keys A, V, D, R. */
export function DecisionButtons({ onDecide, disabledReason, busy = false }: DecisionButtonsProps) {
  const { t } = useI18n();
  const disabled = disabledReason !== undefined;
  return (
    <>
      <Button variant="success" size="lg" icon={Check} kbd="A" loading={busy} disabled={disabled} disabledReason={disabledReason} onClick={() => onDecide('accept')}>
        {t('leads.review.accept')}
      </Button>
      <Button variant="secondary" icon={Search} kbd="V" disabled={disabled} disabledReason={disabledReason} onClick={() => onDecide('verify')}>{t('leads.review.verify')}</Button>
      <Button variant="secondary" icon={Clock} kbd="D" disabled={disabled} disabledReason={disabledReason} onClick={() => onDecide('defer')}>{t('leads.review.defer')}</Button>
      <Button variant="danger" icon={CircleSlash} kbd="R" disabled={disabled} disabledReason={disabledReason} onClick={() => onDecide('reject')}>{t('leads.review.reject')}</Button>
    </>
  );
}

const SUBMIT_VARIANT: Record<AskedDecision, 'primary' | 'danger'> = { verify: 'primary', defer: 'primary', reject: 'danger' };

function DecisionForm({ lead, decision, onClose, onDecide }: { lead: DecidingLead; decision: AskedDecision; onClose: () => void; onDecide: (choice: LeadDecision) => void }) {
  const { t } = useI18n();
  const formId = useId();
  const today = todayUtc();
  const [draft, setDraft] = useState<DecisionDraft>(() => emptyDraft(decision, today));
  const [problem, setProblem] = useState<DecisionProblem | null>(null);
  const change = (changes: Partial<DecisionDraft>) => {
    setDraft({ ...draft, ...changes });
    setProblem(null);
  };

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const checked = checkDecision(draft, { today, hasOwner: lead.owner_id !== null });
    if ('problem' in checked) {
      setProblem(checked.problem);
      return;
    }
    onDecide(checked.decision);
  }

  const noteError = problem === 'noteRequired' || problem === 'noteTooLong' ? problemText(t, problem) : undefined;
  const noteLabel = decision === 'verify' ? t('leads.review.verifyNote') : decision === 'defer' ? t('leads.review.deferNote') : t('leads.review.note');
  const noteHint = decision === 'verify'
    ? t('leads.review.verifyHint', { max: DECISION_NOTE_MAX })
    : needsNote(draft) ? t('leads.review.noteRequired', { max: DECISION_NOTE_MAX }) : t('leads.review.noteOptional', { max: DECISION_NOTE_MAX });
  const dateError = problem === 'dateRequired' || problem === 'dateNotAfterToday' ? problemText(t, problem) : undefined;
  const reasonError = problem === 'reasonRequired' ? problemText(t, problem) : undefined;

  return (
    <Dialog
      open
      onClose={onClose}
      placement="top"
      title={t(`leads.review.title.${decision}` satisfies StringKey, { company: lead.company_name })}
      footer={(
        <>
          <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant={SUBMIT_VARIANT[decision]} solid={decision === 'reject'}>
            {t(`leads.review.submit.${decision}` satisfies StringKey)}
          </Button>
        </>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        {problem === 'noOwner' && <ErrorBox message={problemText(t, problem)} />}
        {decision === 'reject' && (
          <FieldLabel label={t('leads.review.reason')} htmlFor={`${formId}-reason`} required error={reasonError}>
            <Select
              id={`${formId}-reason`}
              data-autofocus="true"
              value={draft.reason}
              invalid={reasonError !== undefined}
              aria-describedby={reasonError ? `${formId}-reason-hint` : undefined}
              onChange={(event) => change({ reason: isRejectReason(event.target.value) ? event.target.value : '' })}
            >
              <option value="">{t('leads.review.pickReason')}</option>
              {REJECT_REASONS.map((reason) => <option key={reason} value={reason}>{rejectReasonLabel(t, reason)}</option>)}
            </Select>
          </FieldLabel>
        )}
        {decision === 'defer' && (
          <FieldLabel label={t('leads.review.deferUntil')} htmlFor={`${formId}-date`} required hint={t('leads.review.deferUntilHint')} error={dateError}>
            <TextInput
              id={`${formId}-date`}
              type="date"
              min={today}
              value={draft.deferUntil}
              invalid={dateError !== undefined}
              aria-describedby={`${formId}-date-hint`}
              onChange={(event) => change({ deferUntil: event.target.value })}
            />
          </FieldLabel>
        )}
        <FieldLabel label={noteLabel} htmlFor={`${formId}-note`} required={needsNote(draft)} hint={noteHint} error={noteError}>
          <Textarea
            id={`${formId}-note`}
            rows={3}
            {...(decision === 'reject' ? {} : { 'data-autofocus': 'true' })}
            value={draft.note}
            invalid={noteError !== undefined}
            aria-describedby={`${formId}-note-hint`}
            onChange={(event) => change({ note: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
        </FieldLabel>
        {decision === 'reject' && <p className="text-xs text-subtle">{t('leads.review.rejectHint')}</p>}
      </form>
    </Dialog>
  );
}

interface DecisionDialogProps {
  lead: DecidingLead | null;
  /** The decision being asked for; null keeps the dialog shut. */
  decision: AskedDecision | null;
  onClose: () => void;
  /** Called with a decision that passed the checks; the caller sends it and closes the dialog. */
  onDecide: (choice: LeadDecision) => void;
}

export function DecisionDialog({ lead, decision, onClose, onDecide }: DecisionDialogProps) {
  // Mounted per lead and decision, so every opening starts from an empty form.
  if (lead === null || decision === null) return null;
  return <DecisionForm key={`${lead.id}-${decision}`} lead={lead} decision={decision} onClose={onClose} onDecide={onDecide} />;
}

interface AssignOwnerProps {
  leadId: number;
  people: readonly { id: string; display_name: string }[];
  /** Extra classes for the row. */
  className?: string;
}

/** Choose a listed person and make them the lead's owner (assign_lead). */
export function AssignOwner({ leadId, people, className = '' }: AssignOwnerProps) {
  const { t } = useI18n();
  const toast = useToast();
  const fieldId = useId();
  const [ownerId, setOwnerId] = useState('');
  const [missing, setMissing] = useState(false);
  const queryClient = useQueryClient();
  const assign = useMutation<unknown, Error, string>({
    mutationFn: (owner) => assignLead(leadId, owner),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['leads'] }),
  });

  async function save() {
    const person = people.find((item) => item.id === ownerId);
    if (!person) {
      setMissing(true);
      return;
    }
    try {
      await assign.mutateAsync(person.id);
      toast({ tone: 'success', title: t('leads.review.assigned', { name: person.display_name }) });
    } catch (error) {
      toast({ tone: 'error', title: t('leads.review.assignFailed', { reason: error instanceof Error ? error.message : String(error) }) });
    }
  }

  return (
    <div className={`flex flex-wrap items-end gap-2 ${className}`}>
      <FieldLabel label={t('leads.review.owner')} htmlFor={fieldId} error={missing && ownerId === '' ? t('leads.review.ownerRequired') : undefined} className="min-w-[200px] flex-1">
        <Select id={fieldId} value={ownerId} invalid={missing && ownerId === ''} onChange={(event) => { setOwnerId(event.target.value); setMissing(false); }}>
          <option value="">{t('leads.review.pickOwner')}</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}
        </Select>
      </FieldLabel>
      <Button icon={UserPlus} loading={assign.isPending} onClick={() => { void save(); }}>{t('leads.review.assign')}</Button>
    </div>
  );
}

/** Who decided and when, as one line. */
export function DecidedBy({ lead }: { lead: { decider: { display_name: string } | null; decided_at: string | null } }) {
  const { t } = useI18n();
  const format = useFormat();
  if (!lead.decided_at) return null;
  return (
    <span>
      {lead.decider
        ? t('leads.review.decidedBy', { name: lead.decider.display_name, date: format.date(lead.decided_at) })
        : t('leads.review.decidedOn', { date: format.date(lead.decided_at) })}
    </span>
  );
}

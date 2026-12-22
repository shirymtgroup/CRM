// Closing an open lead, from the Lead flow or the lead's page: won, or lost with a reason. The database does the rest
// (timeline note, excluded list).

import { useId, useState, type SubmitEvent } from 'react';
import { CLOSE_REASONS } from '@ymt/domain';
import type { CloseReason } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Checkbox, Dialog, ErrorBox, FieldLabel, SegmentedControl, Select, Textarea, useToast } from '@/shared/ui/index.ts';
import { CLOSE_NOTE_MAX, closeLead } from '../api.ts';
import { closeReasonLabel } from '../labels.ts';

/** The lead to close: its id and the name of its company. */
export interface ClosingLead {
  id: number;
  company_name: string;
}

interface CloseDialogProps {
  /** The lead to close; null keeps the dialog shut. */
  lead: ClosingLead | null;
  onClose: () => void;
}

type Outcome = 'won' | 'lost';

function CloseForm({ lead, onClose }: { lead: ClosingLead; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [outcome, setOutcome] = useState<Outcome>('lost');
  const [reason, setReason] = useState<CloseReason | ''>('');
  const [note, setNote] = useState('');
  const [dontSuggest, setDontSuggest] = useState(true);
  const [reasonMissing, setReasonMissing] = useState(false);
  const close = useAction(closeLead, { invalidates: [['leads'], ['exclusions'], ['activities'], ['companies']] });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (outcome === 'lost' && reason === '') {
      setReasonMissing(true);
      return;
    }
    const closed = await close.run(lead.id, outcome === 'won' || reason === '' ? { outcome: 'won', note } : { outcome: 'lost', reason, note, dontSuggest });
    if (closed === undefined) return;
    toast({ tone: 'success', title: t('leads.close.closed', { company: lead.company_name }) });
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('leads.close.title', { company: lead.company_name })}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant={outcome === 'won' ? 'success' : 'danger'} solid loading={close.busy}>{t('leads.close.submit')}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={close.error} />
        <SegmentedControl
          label={t('leads.close.outcome')}
          value={outcome}
          onChange={(next) => { setOutcome(next); close.clearError(); }}
          options={[{ key: 'lost', label: t('leads.close.lost') }, { key: 'won', label: t('leads.close.won') }]}
          className="self-start"
        />
        {outcome === 'lost' && (
          <FieldLabel label={t('leads.close.reason')} htmlFor={`${formId}-reason`} required error={reasonMissing && reason === '' ? t('leads.close.reasonNeeded') : undefined}>
            <Select
              id={`${formId}-reason`}
              value={reason}
              invalid={reasonMissing && reason === ''}
              aria-describedby={reasonMissing && reason === '' ? `${formId}-reason-hint` : undefined}
              onChange={(event) => setReason(CLOSE_REASONS.find((item) => item === event.target.value) ?? '')}
            >
              <option value="">{t('leads.close.pickReason')}</option>
              {CLOSE_REASONS.map((item) => <option key={item} value={item}>{closeReasonLabel(t, item)}</option>)}
            </Select>
          </FieldLabel>
        )}
        <FieldLabel label={t('leads.close.note')} htmlFor={`${formId}-note`} hint={t('leads.close.noteHint', { max: CLOSE_NOTE_MAX })}>
          <Textarea id={`${formId}-note`} rows={3} maxLength={CLOSE_NOTE_MAX} value={note} aria-describedby={`${formId}-note-hint`} onChange={(event) => setNote(event.target.value)} />
        </FieldLabel>
        {outcome === 'lost' && (
          <label className="flex items-start gap-2.5 text-sm text-fg">
            <Checkbox checked={dontSuggest} onChange={(event) => setDontSuggest(event.target.checked)} className="mt-0.5" />
            <span>
              {t('leads.close.dontSuggest')}
              <span className="block text-xs text-subtle">{t('leads.close.dontSuggestHint')}</span>
            </span>
          </label>
        )}
      </form>
    </Dialog>
  );
}

export function CloseDialog({ lead, onClose }: CloseDialogProps) {
  // Mounted per lead, so every opening starts from an empty form.
  return lead === null ? null : <CloseForm key={lead.id} lead={lead} onClose={onClose} />;
}

// The decision under a company in the weekly review, in two clicks: whether it fits, then who takes it (or why not).
// Nothing is saved before the second click, so a wrong first one costs nothing.

import { useId, useState } from 'react';
import { REJECT_REASONS } from '@ymt/domain';
import { DECISION_NOTE_MAX, rejectReasonLabel, type LeadDecision } from '@/features/leads/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, FieldLabel, TextInput } from '@/shared/ui/index.ts';
import type { WeeklyOutcome } from '../weekly.ts';

interface WeeklyDecisionProps {
  people: readonly { id: string; display_name: string }[];
  /** What to check, filled in for "check first". */
  question: string;
  busy: boolean;
  /** `ownerId` is null for a company that does not fit. */
  onDecide: (choice: LeadDecision, ownerId: string | null) => void;
}

export function WeeklyDecision({ people, question, busy, onDecide }: WeeklyDecisionProps) {
  const { t } = useI18n();
  const id = useId();
  const [outcome, setOutcome] = useState<WeeklyOutcome | null>(null);
  const [note, setNote] = useState(question);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);

  function choose(next: WeeklyOutcome | null) {
    setOutcome(next);
    setMissing(false);
  }

  function take(ownerId: string) {
    if (outcome === 'accept') onDecide({ decision: 'accept' }, ownerId);
    else if (note.trim() === '') setMissing(true);
    else onDecide({ decision: 'verify', note: note.trim() }, ownerId);
  }

  function reject(why: (typeof REJECT_REASONS)[number]) {
    const text = reason.trim();
    // The database asks for a note with "other" (rule R-REV-06).
    if (why === 'other' && text === '') setMissing(true);
    else onDecide(text === '' ? { decision: 'reject', reason: why } : { decision: 'reject', reason: why, note: text }, null);
  }

  const title = outcome === null ? t('review.weekly.ask') : outcome === 'reject' ? t('review.weekly.whyNot') : t('review.weekly.who');
  const error = missing ? t('leads.review.problem.noteRequired') : undefined;
  return (
    <section aria-label={title} className="flex flex-col gap-2.5 border-t border-line pt-3">
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {outcome === 'verify' && (
        <FieldLabel label={t('review.weekly.whatToCheck')} htmlFor={`${id}-note`} required error={error}>
          <TextInput id={`${id}-note`} dir="auto" maxLength={DECISION_NOTE_MAX} value={note} invalid={missing} aria-describedby={error ? `${id}-note-hint` : undefined}
            onChange={(event) => { setNote(event.target.value); setMissing(false); }} />
        </FieldLabel>
      )}
      {outcome === 'reject' && (
        <FieldLabel label={t('review.weekly.rejectNote')} htmlFor={`${id}-reason`} hint={t('review.weekly.rejectHint')} error={error}>
          <TextInput id={`${id}-reason`} dir="auto" maxLength={DECISION_NOTE_MAX} value={reason} invalid={missing} aria-describedby={`${id}-reason-hint`}
            onChange={(event) => { setReason(event.target.value); setMissing(false); }} />
        </FieldLabel>
      )}
      <div className="flex flex-wrap gap-2">
        {outcome === null && (
          <>
            <Button variant="success" size="lg" onClick={() => choose('accept')}>{t('review.weekly.accept')}</Button>
            <Button variant="secondary" size="lg" onClick={() => choose('verify')}>{t('review.weekly.verify')}</Button>
            <Button variant="danger" size="lg" onClick={() => choose('reject')}>{t('review.weekly.reject')}</Button>
          </>
        )}
        {(outcome === 'accept' || outcome === 'verify') && people.map((person) => (
          <Button variant="secondary" key={person.id} size="lg" disabled={busy} onClick={() => take(person.id)}><bdi>{person.display_name}</bdi></Button>
        ))}
        {outcome === 'reject' && REJECT_REASONS.map((why) => (
          <Button variant="secondary" key={why} disabled={busy} onClick={() => reject(why)}>{rejectReasonLabel(t, why)}</Button>
        ))}
        {outcome !== null && <Button variant="ghost" size={outcome === 'reject' ? 'md' : 'lg'} onClick={() => choose(null)}>{t('review.weekly.back')}</Button>}
      </div>
    </section>
  );
}

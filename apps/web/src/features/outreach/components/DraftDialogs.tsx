// The small dialogs of the outreach queue: change a pending draft's subject and text; reject with a note (required);
// say when a message went out ("Mark as sent", "I already sent it"), now unless another time is given.

import { useId, useState, type SubmitEvent } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, Dialog, ErrorBox, FieldLabel, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import { updateDraft, type QueueDraft } from '../api.ts';
import { useOutreachAction } from '../hooks/useOutreachAction.ts';
import { localInputToIso } from '../text.ts';

export const NOTE_MAX = 500;
export const SUBJECT_MAX = 300;
export const CONTENT_MAX = 20_000;

function EditForm({ draft, onClose }: { draft: QueueDraft; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [subject, setSubject] = useState(draft.subject ?? '');
  const [content, setContent] = useState(draft.content);
  const [problem, setProblem] = useState<string | null>(null);
  const save = useOutreachAction(updateDraft, { invalidates: [['drafts']] });
  const email = draft.channel === 'email';
  const dir = draft.language === 'he' ? 'rtl' : 'ltr';

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (content.trim() === '') return setProblem(t('outreach.edit.contentRequired'));
    if (email && subject.trim() === '') return setProblem(t('outreach.edit.subjectRequired'));
    setProblem(null);
    const changes = {
      ...(email && subject !== (draft.subject ?? '') ? { subject } : {}),
      ...(content !== draft.content ? { content } : {}),
    };
    if (Object.keys(changes).length === 0) return onClose();
    if (await save.run(draft.id, changes)) {
      toast({ tone: 'success', title: t('outreach.edit.saved') });
      onClose();
    }
    return undefined;
  }

  return (
    <Dialog open onClose={onClose} width="680px" title={t('outreach.edit.title', { name: draft.contact_name ?? '' })} description={t('outreach.edit.hint')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={save.busy}>{t('common.save')}</Button>
        </>
      )}>
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={problem ?? save.error} />
        {email && (
          <FieldLabel label={t('outreach.field.subject')} htmlFor={`${formId}-subject`} required>
            <TextInput id={`${formId}-subject`} dir={dir} maxLength={SUBJECT_MAX} value={subject} onChange={(event) => setSubject(event.target.value)} />
          </FieldLabel>
        )}
        <FieldLabel label={t('outreach.field.content')} htmlFor={`${formId}-content`} required>
          <Textarea id={`${formId}-content`} dir={dir} rows={12} maxLength={CONTENT_MAX} value={content} onChange={(event) => setContent(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function EditDraftDialog({ draft, onClose }: { draft: QueueDraft | null; onClose: () => void }) {
  return draft === null ? null : <EditForm key={draft.id} draft={draft} onClose={onClose} />;
}

function RejectForm({ draft, onClose, onReject }: { draft: QueueDraft; onClose: () => void; onReject: (note: string) => void }) {
  const { t } = useI18n();
  const formId = useId();
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (note.trim() === '') return setMissing(true);
    onReject(note.trim());
    return undefined;
  }

  return (
    <Dialog open onClose={onClose} title={t('outreach.reject.title', { name: draft.contact_name ?? '' })} description={t('outreach.reject.hint')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="danger" solid>{t('outreach.reject.confirm')}</Button>
        </>
      )}>
      <form id={formId} onSubmit={submit}>
        <FieldLabel label={t('outreach.reject.note')} htmlFor={`${formId}-note`} required error={missing && note.trim() === '' ? t('outreach.reject.noteRequired') : undefined}>
          <Textarea id={`${formId}-note`} rows={3} maxLength={NOTE_MAX} value={note} invalid={missing && note.trim() === ''} onChange={(event) => setNote(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function RejectDialog({ draft, onClose, onReject }: { draft: QueueDraft | null; onClose: () => void; onReject: (note: string) => void }) {
  return draft === null ? null : <RejectForm key={draft.id} draft={draft} onClose={onClose} onReject={onReject} />;
}

interface SentTimeDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  /** The time it went out, as ISO; undefined for now. */
  onConfirm: (sentAt: string | undefined) => void;
}

function SentTimeForm({ title, body, confirmLabel, busy = false, error = null, onClose, onConfirm }: Omit<SentTimeDialogProps, 'open'>) {
  const { t } = useI18n();
  const formId = useId();
  const [when, setWhen] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (when === '') return onConfirm(undefined);
    const iso = localInputToIso(when);
    if (iso === null) return setProblem(t('outreach.sent.timeInvalid'));
    if (Date.parse(iso) > Date.now()) return setProblem(t('outreach.sent.timeFuture'));
    setProblem(null);
    onConfirm(iso);
    return undefined;
  }

  return (
    <Dialog open onClose={onClose} title={title} description={body}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="success" loading={busy}>{confirmLabel}</Button>
        </>
      )}>
      <form id={formId} onSubmit={submit} className="flex flex-col gap-3">
        <ErrorBox message={problem ?? error} />
        <FieldLabel label={t('outreach.sent.when')} htmlFor={`${formId}-when`} hint={t('outreach.sent.whenHint')}>
          <TextInput id={`${formId}-when`} type="datetime-local" value={when} aria-describedby={`${formId}-when-hint`}
            onChange={(event) => setWhen(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function SentTimeDialog({ open, ...rest }: SentTimeDialogProps) {
  return open ? <SentTimeForm {...rest} /> : null;
}

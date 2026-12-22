// Cancelling a scheduled meeting, with an optional reason that stays on the meeting.

import { useId, useState, type SubmitEvent } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Textarea, useToast } from '@/shared/ui/index.ts';
import { CANCEL_REASON_MAX, cancelMeeting } from '../api.ts';

export interface CancellingMeeting {
  id: number;
  title: string;
}

function CancelForm({ meeting, onClose }: { meeting: CancellingMeeting; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [reason, setReason] = useState('');
  const cancel = useAction(cancelMeeting, { invalidates: [['meetings'], ['leads']] });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (await cancel.run(meeting.id, reason) === undefined) return;
    toast({ tone: 'success', title: t('meetings.cancel.done') });
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('meetings.cancel.title')}
      description={<bdi>{meeting.title}</bdi>}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('meetings.cancel.keep')}</Button>
          <Button type="submit" form={formId} variant="danger" solid loading={cancel.busy}>{t('meetings.cancel.submit')}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={cancel.error} />
        <FieldLabel label={t('meetings.cancel.reason')} htmlFor={`${formId}-reason`} hint={t('meetings.cancel.reasonHint', { max: CANCEL_REASON_MAX })}>
          <Textarea id={`${formId}-reason`} data-autofocus rows={3} maxLength={CANCEL_REASON_MAX} value={reason} aria-describedby={`${formId}-reason-hint`}
            onChange={(event) => setReason(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function CancelMeetingDialog({ meeting, onClose }: { meeting: CancellingMeeting | null; onClose: () => void }) {
  return meeting === null ? null : <CancelForm key={meeting.id} meeting={meeting} onClose={onClose} />;
}

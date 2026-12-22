// "Opted out": the person asked not to be contacted. A reason is required. It cannot be undone, and it rejects every
// draft to the person that still waits for approval or sending; the dialog says so before it is confirmed.

import { useId, useState, type SubmitEvent } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Notice, Textarea, useToast } from '@/shared/ui/index.ts';
import { optOutContact, type Contact } from '../api.ts';

export const OPT_OUT_REASON_MAX = 300;
const INVALIDATES = [['contacts'], ['companies'], ['leads'], ['drafts'], ['exclusions']] as const;

function OptOutForm({ contact, onClose }: { contact: Pick<Contact, 'id' | 'full_name'>; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const optOut = useAction(optOutContact, { invalidates: INVALIDATES });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (reason.trim() === '') return setMissing(true);
    if (await optOut.run(contact.id, reason)) {
      toast({ tone: 'success', title: t('outreach.optOut.done', { name: contact.full_name }) });
      onClose();
    }
    return undefined;
  }

  return (
    <Dialog open onClose={onClose} title={t('outreach.optOut.title', { name: contact.full_name })}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="danger" solid loading={optOut.busy}>{t('outreach.optOut.confirm')}</Button>
        </>
      )}>
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <Notice tone="signal">{t('outreach.optOut.explain')}</Notice>
        <ErrorBox message={optOut.error} />
        <FieldLabel label={t('outreach.optOut.reason')} htmlFor={`${formId}-reason`} required
          error={missing && reason.trim() === '' ? t('outreach.optOut.reasonRequired') : undefined}>
          <Textarea id={`${formId}-reason`} rows={3} maxLength={OPT_OUT_REASON_MAX} value={reason} invalid={missing && reason.trim() === ''}
            onChange={(event) => setReason(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function OptOutDialog({ contact, onClose }: { contact: Pick<Contact, 'id' | 'full_name'> | null; onClose: () => void }) {
  return contact === null ? null : <OptOutForm key={contact.id} contact={contact} onClose={onClose} />;
}

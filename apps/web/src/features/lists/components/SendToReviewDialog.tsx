// Chosen companies of a watch list sent to Review as leads (at most 200 at a time). A template is optional: it gives
// the leads its target country and offer. Companies the database cannot send come back with the reason.

import { useState, type SubmitEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { templatesListQuery } from '@/features/templates/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Select } from '@/shared/ui/index.ts';
import { sendEntriesToReview, type SendResult } from '../api.ts';

export const MAX_SEND = 200;
const ID = 'send-to-review';

interface SendToReviewDialogProps {
  open: boolean;
  listId: number;
  entryIds: readonly number[];
  onClose: () => void;
  onDone: (result: SendResult) => void;
}

function DialogBody({ listId, entryIds, onClose, onDone }: Omit<SendToReviewDialogProps, 'open'>) {
  const { t } = useI18n();
  const templates = useQuery(templatesListQuery());
  const [templateId, setTemplateId] = useState('');
  const send = useAction((template: number | null) => sendEntriesToReview(listId, entryIds, template), {
    invalidates: [['watch_lists'], ['leads'], ['companies'], ['watch_list_entries']],
  });
  const tooMany = entryIds.length > MAX_SEND;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (tooMany) return;
    const result = await send.run(templateId === '' ? null : Number(templateId));
    if (result) onDone(result);
  }

  return (
    <form id={ID} noValidate className="flex flex-col gap-4" onSubmit={(event) => { void submit(event); }}>
      <FieldLabel label={t('lists.send.template')} htmlFor={`${ID}-template`} hint={t('lists.send.templateHint')}>
        <Select id={`${ID}-template`} value={templateId} aria-describedby={`${ID}-template-hint`} onChange={(event) => setTemplateId(event.target.value)}>
          <option value="">{t('lists.send.noTemplate')}</option>
          {(templates.data ?? []).map((template) => <option key={template.id} value={template.id}>{template.code} · {template.name}</option>)}
        </Select>
      </FieldLabel>
      {tooMany && <ErrorBox message={t('lists.send.tooMany', { max: MAX_SEND })} />}
      <ErrorBox message={send.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={tooMany} disabledReason={t('lists.send.tooMany', { max: MAX_SEND })} loading={send.busy} loadingLabel={t('lists.send.sending')}>
          {t('lists.send.confirm', { count: entryIds.length })}
        </Button>
        <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function SendToReviewDialog({ open, listId, entryIds, onClose, onDone }: SendToReviewDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={t('lists.send.title', { count: entryIds.length })} description={t('lists.send.description')}>
      {open && <DialogBody listId={listId} entryIds={entryIds} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}

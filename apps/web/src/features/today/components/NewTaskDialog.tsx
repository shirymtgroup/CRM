// A new task of mine, from Today. A task belongs to a company (rule R-TASK-02): the choice is the companies of my
// lead flow.

import { useId, useState, type FormEvent } from 'react';
import { createTask } from '@/features/tasks/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Notice, Select, TextInput, useToast } from '@/shared/ui/index.ts';

export interface TaskCompany {
  id: number;
  name: string;
}

interface NewTaskDialogProps {
  open: boolean;
  onClose: () => void;
  companies: readonly TaskCompany[];
  /** The signed-in person's profile id: the task is theirs. */
  assigneeId: string;
}

function NewTaskForm({ onClose, companies, assigneeId }: Omit<NewTaskDialogProps, 'open'>) {
  const { t } = useI18n();
  const toast = useToast();
  const formId = useId();
  const [companyId, setCompanyId] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const create = useAction(createTask, { invalidates: [['tasks'], ['leads']] });
  const ready = companyId !== '' && description.trim() !== '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const task = await create.run({ company_id: Number(companyId), description, assignee_id: assigneeId, due_date: due === '' ? null : due });
    if (task === undefined) return;
    toast({ tone: 'success', title: t('today.newTask.created') });
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('today.newTask.title')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} disabled={!ready} loading={create.busy}>{t('today.newTask.create')}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={create.error} />
        {companies.length === 0 && <Notice className="mb-0">{t('today.newTask.noCompanies')}</Notice>}
        <FieldLabel label={t('today.newTask.company')} htmlFor={`${formId}-company`} required>
          <Select id={`${formId}-company`} data-autofocus value={companyId} required onChange={(event) => setCompanyId(event.target.value)}>
            <option value="">{t('today.newTask.pickCompany')}</option>
            {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </Select>
        </FieldLabel>
        <FieldLabel label={t('today.newTask.description')} htmlFor={`${formId}-description`} required>
          <TextInput id={`${formId}-description`} dir="auto" required maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} />
        </FieldLabel>
        <FieldLabel label={t('today.newTask.due')} htmlFor={`${formId}-due`}>
          <TextInput id={`${formId}-due`} type="date" value={due} onChange={(event) => setDue(event.target.value)} />
        </FieldLabel>
      </form>
    </Dialog>
  );
}

export function NewTaskDialog({ open, ...rest }: NewTaskDialogProps) {
  // Mounted while open, so every opening starts from an empty form.
  return open ? <NewTaskForm {...rest} /> : null;
}

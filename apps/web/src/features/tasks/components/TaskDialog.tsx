// A task's form: a new one, or changes to one. A task belongs to a company (rule R-TASK-02), which is chosen by name;
// the due date has the days people mostly mean one tap away.

import { useId, useState, type SubmitEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useProfile } from '@/features/auth/index.ts';
import { CompanyPicker } from '@/features/companyPicker/components/CompanyPicker.tsx';
import type { CompanyChoice } from '@/features/companyPicker/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { addDays, todayUtc } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Checkbox, Dialog, ErrorBox, FieldLabel, Select, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import { TASK_DESCRIPTION_MAX, createTask, peopleQuery, updateTask, type Task, type TaskWithCompany } from '../api.ts';

const INVALIDATES = [['tasks'], ['leads']] as const;

/** What the dialog is open for. */
export type TaskDialogMode =
  | { kind: 'new'; company?: CompanyChoice; leadId?: number; preset?: { description: string; due_date: string } }
  | { kind: 'edit'; task: TaskWithCompany };

interface TaskFormProps {
  mode: TaskDialogMode;
  onClose: () => void;
  /** Companies offered before anything is typed. */
  suggestions?: readonly CompanyChoice[];
}

function TaskForm({ mode, onClose, suggestions }: TaskFormProps) {
  const { t } = useI18n();
  const toast = useToast();
  const profile = useProfile();
  const formId = useId();
  const people = useQuery(peopleQuery());
  const existing = mode.kind === 'edit' ? mode.task : null;
  const given = mode.kind === 'edit' ? mode.task : mode.preset;
  const [company, setCompany] = useState<CompanyChoice | null>(existing ? existing.company : mode.kind === 'new' ? (mode.company ?? null) : null);
  const [description, setDescription] = useState(given?.description ?? '');
  const [assignee, setAssignee] = useState(existing?.assignee_id ?? profile.id);
  const [due, setDue] = useState(given?.due_date ?? '');
  const [commitment, setCommitment] = useState(existing?.is_client_commitment ?? false);
  const [checked, setChecked] = useState(false);
  const today = todayUtc();

  const save = useAction(async (): Promise<Task> => {
    const values = { description, assignee_id: assignee, due_date: due === '' ? null : due, is_client_commitment: commitment };
    if (existing) return updateTask(existing.id, values);
    if (company === null) throw new Error(t('tasks.companyNeeded'));
    return createTask({ ...values, company_id: company.id, lead_id: mode.kind === 'new' ? (mode.leadId ?? null) : null });
  }, { invalidates: INVALIDATES });

  const noCompany = existing === null && company === null;
  const noDescription = description.trim() === '';

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setChecked(true);
    if (noCompany || noDescription) return;
    if (await save.run() === undefined) return;
    toast({ tone: 'success', title: existing ? t('tasks.saved') : t('tasks.added') });
    onClose();
  }

  const choices = people.data ?? [existing?.assignee ?? profile];
  const quickDays = [
    { label: t('tasks.postpone.today'), day: today }, { label: t('tasks.postpone.tomorrow'), day: addDays(today, 1) }, { label: t('tasks.postpone.week'), day: addDays(today, 7) },
  ];
  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? t('tasks.editTitle') : t('tasks.new')}
      footer={(
        <>
          <Button variant="secondary" offlineOk onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={save.busy}>{existing ? t('tasks.save') : t('tasks.create')}</Button>
        </>
      )}
    >
      <form id={formId} noValidate onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-4">
        <ErrorBox message={save.error} />
        <FieldLabel label={t('tasks.field.company')} htmlFor={`${formId}-company`} required={existing === null} error={checked && noCompany ? t('tasks.companyNeeded') : undefined}>
          {existing
            ? <p id={`${formId}-company`} className="text-sm font-semibold"><bdi>{company?.name ?? '—'}</bdi></p>
            : <CompanyPicker id={`${formId}-company`} value={company} onChange={setCompany} suggestions={suggestions} invalid={checked && noCompany} />}
        </FieldLabel>
        <FieldLabel label={t('tasks.field.description')} htmlFor={`${formId}-description`} required error={checked && noDescription ? t('form.required') : undefined}>
          <Textarea id={`${formId}-description`} rows={2} dir="auto" maxLength={TASK_DESCRIPTION_MAX} value={description} invalid={checked && noDescription}
            data-autofocus={existing || company ? true : undefined} onChange={(event) => setDescription(event.target.value)} />
        </FieldLabel>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldLabel label={t('tasks.field.assignee')} htmlFor={`${formId}-assignee`} required>
            <Select id={`${formId}-assignee`} value={assignee} onChange={(event) => setAssignee(event.target.value)}>
              {choices.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}
            </Select>
          </FieldLabel>
          <div>
            <FieldLabel label={t('tasks.field.dueDate')} htmlFor={`${formId}-due`}>
              <TextInput id={`${formId}-due`} type="date" value={due} onChange={(event) => setDue(event.target.value)} />
            </FieldLabel>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {quickDays.map(({ label, day }) => (
                <Button key={day} size="sm" variant={due === day ? 'secondary' : 'ghost'} aria-pressed={due === day} onClick={() => setDue(due === day ? '' : day)}>{label}</Button>
              ))}
            </div>
          </div>
        </div>
        <label htmlFor={`${formId}-commitment`} className="flex items-start gap-2 text-sm text-fg">
          <Checkbox id={`${formId}-commitment`} className="mt-0.5" checked={commitment} onChange={(event) => setCommitment(event.target.checked)} />
          {t('tasks.field.commitment')}
        </label>
      </form>
    </Dialog>
  );
}

interface TaskDialogProps extends Omit<TaskFormProps, 'mode'> {
  /** Null keeps the dialog shut. */
  mode: TaskDialogMode | null;
}

export function TaskDialog({ mode, ...rest }: TaskDialogProps) {
  // Mounted while open, so every opening starts from a fresh form.
  return mode === null ? null : <TaskForm mode={mode} {...rest} />;
}

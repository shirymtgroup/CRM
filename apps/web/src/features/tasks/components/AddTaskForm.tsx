// Adds a task to a company (and, on a lead page, to the lead): what, who, until when, and whether it was promised to the client.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useProfile } from '@/features/auth/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { EntityForm, type Field } from '@/shared/ui/index.ts';
import { createTask, peopleQuery } from '../api.ts';

export const TASK_DESCRIPTION_MAX = 500;

type Name = 'description' | 'assignee_id' | 'due_date' | 'is_client_commitment';

export function AddTaskForm({ companyId, leadId }: { companyId: number; leadId?: number }) {
  const { t } = useI18n();
  const profile = useProfile();
  const queryClient = useQueryClient();
  const people = useQuery(peopleQuery());
  const choices = people.data ?? [profile];
  const fields: Field<Name>[] = [
    { name: 'description', label: t('tasks.field.description'), type: 'text', required: true, wide: true },
    { name: 'assignee_id', label: t('tasks.field.assignee'), type: 'select', required: true,
      options: choices.map((person) => ({ value: person.id, label: person.display_name })) },
    { name: 'due_date', label: t('tasks.field.dueDate'), type: 'date' },
    { name: 'is_client_commitment', label: t('tasks.field.commitment'), type: 'checkbox', wide: true },
  ];
  return (
    <EntityForm
      fields={fields}
      initial={{ assignee_id: profile.id }}
      submitLabel={t('tasks.add')}
      successMessage={t('tasks.added')}
      resetOnSuccess
      onSubmit={async (values) => {
        const description = String(values.description ?? '').trim();
        const assignee = String(values.assignee_id ?? '');
        if (description === '' || assignee === '') throw new Error(t('form.required'));
        if (description.length > TASK_DESCRIPTION_MAX) throw new Error(t('tasks.tooLong', { field: t('tasks.field.description'), max: TASK_DESCRIPTION_MAX }));
        await createTask({
          company_id: companyId, lead_id: leadId ?? null, description, assignee_id: assignee,
          due_date: typeof values.due_date === 'string' ? values.due_date : null,
          is_client_commitment: values.is_client_commitment === true,
        });
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }}
    />
  );
}

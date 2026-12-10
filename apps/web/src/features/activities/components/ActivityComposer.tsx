// The box above a timeline: write a note, log a call, an e-mail, a WhatsApp or LinkedIn message or a meeting, or add
// a task for the company. Saves with the button or Ctrl/⌘+Enter.

import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ListTodo, Mail, MessageCircle, Phone, StickyNote, UserRound } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { createTask, peopleQuery } from '@/features/tasks/index.ts';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Checkbox, Composer, ErrorBox, Select, TextInput, useToast, type ComposerMode } from '@/shared/ui/index.ts';
import { logActivity, type ActivityChannel, type ActivityDirection } from '../api.ts';

export const ACTIVITY_SUMMARY_MAX = 5000;
export const TASK_DESCRIPTION_MAX = 500;

type Mode = ActivityChannel | 'task';

interface ActivityComposerProps {
  companyId: number;
  /** Given on a lead page: what is logged (and a task added) belongs to this lead. */
  leadId?: number;
  /** The people of the company, for "with whom". */
  contacts: readonly { id: number; full_name: string }[];
  /** Id of the element around the box, so a page can move focus into it (the `C` shortcut). */
  id?: string;
}

export function ActivityComposer({ companyId, leadId, contacts, id }: ActivityComposerProps) {
  const { t } = useI18n();
  const toast = useToast();
  const profile = useProfile();
  const fieldId = useId();
  const [mode, setMode] = useState<Mode>('note');
  const [text, setText] = useState('');
  const [direction, setDirection] = useState<Exclude<ActivityDirection, 'internal'>>('outbound');
  const [contactId, setContactId] = useState('');
  const [occurredAt, setOccurredAt] = useState('');
  const [assignee, setAssignee] = useState(profile.id);
  const people = useQuery(peopleQuery());
  const [dueDate, setDueDate] = useState('');
  const [commitment, setCommitment] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);

  const log = useAction(logActivity, { invalidates: [['activities'], ['leads'], ['companies']] });
  const addTask = useAction(createTask, { invalidates: [['tasks']] });

  const modes: ComposerMode<Mode>[] = [
    { key: 'note', label: t('channel.note'), icon: StickyNote },
    { key: 'phone', label: t('channel.phone'), icon: Phone },
    { key: 'email', label: t('channel.email'), icon: Mail },
    { key: 'whatsapp', label: t('channel.whatsapp'), icon: MessageCircle },
    { key: 'linkedin', label: t('channel.linkedin'), icon: UserRound },
    { key: 'meeting', label: t('channel.meeting'), icon: CalendarDays },
    { key: 'task', label: t('activities.mode.task'), icon: ListTodo },
  ];

  function tooLong(field: StringKey, value: string, max: number): string | null {
    return value.trim().length > max ? t('activities.tooLong', { field: t(field), max }) : null;
  }

  async function submit() {
    log.clearError();
    addTask.clearError();
    if (mode === 'task') {
      const problem = tooLong('tasks.field.description', text, TASK_DESCRIPTION_MAX) ?? (assignee === '' ? t('tasks.assigneeRequired') : null);
      setInvalid(problem);
      if (problem) return;
      const task = await addTask.run({ company_id: companyId, lead_id: leadId ?? null, description: text, assignee_id: assignee, due_date: dueDate === '' ? null : dueDate, is_client_commitment: commitment });
      if (!task) return;
      toast({ tone: 'success', title: t('tasks.added') });
      setDueDate('');
      setCommitment(false);
    } else {
      const problem = tooLong('activities.field.summary', text, ACTIVITY_SUMMARY_MAX);
      setInvalid(problem);
      if (problem) return;
      const saved = await log.run({
        company_id: companyId,
        lead_id: leadId ?? null,
        contact_id: contactId === '' ? null : Number(contactId),
        channel: mode,
        direction: mode === 'note' ? 'internal' : direction,
        summary: text,
        occurred_at: occurredAt === '' ? undefined : new Date(occurredAt).toISOString(),
      });
      if (!saved) return;
      toast({ tone: 'success', title: t('activities.logged') });
      setOccurredAt('');
    }
    setText('');
  }

  const chips = mode === 'task' ? (
    <>
      <span className="w-36">
        <Select aria-label={t('tasks.field.assignee')} value={assignee} onChange={(event) => setAssignee(event.target.value)}>
          {(people.data ?? [profile]).map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}
        </Select>
      </span>
      <span className="w-36"><TextInput type="date" aria-label={t('tasks.field.dueDate')} value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></span>
      <label htmlFor={`${fieldId}-commitment`} className="flex items-center gap-1.5 text-xs text-muted">
        <Checkbox id={`${fieldId}-commitment`} checked={commitment} onChange={(event) => setCommitment(event.target.checked)} />
        {t('tasks.field.commitment')}
      </label>
    </>
  ) : (
    <>
      {mode !== 'note' && (
        <span className="w-32">
          <Select aria-label={t('activities.field.direction')} value={direction} onChange={(event) => setDirection(event.target.value === 'inbound' ? 'inbound' : 'outbound')}>
            <option value="outbound">{t('activities.direction.outbound')}</option>
            <option value="inbound">{t('activities.direction.inbound')}</option>
          </Select>
        </span>
      )}
      {contacts.length > 0 && (
        <span className="w-40">
          <Select aria-label={t('activities.field.contact')} value={contactId} onChange={(event) => setContactId(event.target.value)}>
            <option value="">{t('activities.noContact')}</option>
            {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.full_name}</option>)}
          </Select>
        </span>
      )}
      <span className="w-48"><TextInput type="datetime-local" aria-label={t('activities.field.when')} value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} /></span>
    </>
  );

  return (
    <div id={id}>
      <Composer
        label={t('activities.composer')}
        modes={modes}
        mode={mode}
        onModeChange={setMode}
        value={text}
        onChange={(value) => { setText(value); setInvalid(null); }}
        placeholder={mode === 'task' ? t('activities.taskPlaceholder') : t('activities.placeholder')}
        onSubmit={() => { void submit(); }}
        submitLabel={t('common.save')}
        busy={log.busy || addTask.busy}
        chips={chips}
      />
      {(invalid ?? log.error ?? addTask.error) && <div className="mt-2"><ErrorBox message={invalid ?? log.error ?? addTask.error} /></div>}
    </div>
  );
}

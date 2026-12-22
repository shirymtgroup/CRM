// "Summarise": the one form for a meeting whose time has passed. What happened (required), the decisions, where the
// lead goes next, and the follow-up tasks (each with an assignee and a due date), saved together by complete_meeting.
// A person types the summary; nothing is written for them. The form keeps a local draft until it is saved.

import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { LEAD_STAGES, type LeadStage } from '@ymt/domain';
import { useProfile } from '@/features/auth/index.ts';
import { leadStageLabel } from '@/features/leads/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { TASK_DESCRIPTION_MAX } from '@/features/tasks/index.ts';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Checkbox, ErrorBox, FieldLabel, IconButton, Select, TextInput, Textarea, useToast } from '@/shared/ui/index.ts';
import {
  DECISIONS_MAX, SUMMARY_MAX, completeMeeting, summaryProblems, type MeetingItem, type SummaryProblem, type SummaryTask,
} from '../api.ts';

const INVALIDATES = [['meetings'], ['tasks'], ['activities'], ['leads']] as const;
const PROBLEM_KEYS: Record<SummaryProblem, StringKey> = {
  summary: 'meetings.summary.summaryNeeded', summaryLong: 'meetings.summary.tooLong', decisionsLong: 'meetings.summary.tooLong',
  taskDescription: 'meetings.summary.taskNeeded', taskLong: 'meetings.summary.taskLong', taskAssignee: 'meetings.summary.assigneeNeeded',
};

interface Draft {
  summary: string;
  decisions: string;
  stage: string;
  tasks: SummaryTask[];
}

export const draftKey = (meetingId: number) => `ymt.meetingSummary.${meetingId}`;

function readDraft(meetingId: number): Draft | null {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(draftKey(meetingId)) ?? 'null');
    if (typeof stored !== 'object' || stored === null) return null;
    const draft = stored as Partial<Draft>;
    return {
      summary: typeof draft.summary === 'string' ? draft.summary : '',
      decisions: typeof draft.decisions === 'string' ? draft.decisions : '',
      stage: typeof draft.stage === 'string' ? draft.stage : '',
      tasks: Array.isArray(draft.tasks) ? draft.tasks.filter((task): task is SummaryTask => typeof task === 'object' && task !== null) : [],
    };
  } catch {
    return null;
  }
}

interface SummaryFormProps {
  meeting: MeetingItem;
  onSaved: () => void;
}

export function SummaryForm({ meeting, onSaved }: SummaryFormProps) {
  const { t } = useI18n();
  const toast = useToast();
  const profile = useProfile();
  const formId = useId();
  const people = useQuery(peopleQuery());
  const [draft, setDraft] = useState<Draft>(() => readDraft(meeting.id) ?? { summary: '', decisions: '', stage: '', tasks: [] });
  const [checked, setChecked] = useState(false);
  const complete = useAction(completeMeeting, { invalidates: INVALIDATES });

  useEffect(() => {
    const empty = draft.summary === '' && draft.decisions === '' && draft.stage === '' && draft.tasks.length === 0;
    if (empty) window.localStorage.removeItem(draftKey(meeting.id));
    else window.localStorage.setItem(draftKey(meeting.id), JSON.stringify(draft));
  }, [draft, meeting.id]);

  const leadOpen = meeting.lead !== null && meeting.lead.status === 'open';
  const stage = LEAD_STAGES.find((value) => value === draft.stage) ?? null;
  const input = { summary: draft.summary, decisions: draft.decisions, tasks: draft.tasks, stage: leadOpen ? stage : null };
  const problems = summaryProblems(input);
  const problem = (...which: SummaryProblem[]) => {
    const found = checked ? which.find((item) => problems.includes(item)) : undefined;
    return found === undefined ? undefined : t(PROBLEM_KEYS[found], { max: found === 'summaryLong' ? SUMMARY_MAX : found === 'decisionsLong' ? DECISIONS_MAX : TASK_DESCRIPTION_MAX });
  };
  const change = (changes: Partial<Draft>) => setDraft((previous) => ({ ...previous, ...changes }));
  const changeTask = (index: number, changes: Partial<SummaryTask>) => change({ tasks: draft.tasks.map((task, at) => (at === index ? { ...task, ...changes } : task)) });

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    setChecked(true);
    if (problems.length > 0) return;
    if (await complete.run(meeting.id, input) === undefined) return;
    window.localStorage.removeItem(draftKey(meeting.id));
    toast({ tone: 'success', title: t('meetings.summary.saved', { count: draft.tasks.length }) });
    onSaved();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    }
  }

  const taskError = problem('taskDescription', 'taskLong', 'taskAssignee');
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Ctrl Enter saves from any field of the form
    <form id={formId} noValidate aria-label={t('meetings.summary.title')} onSubmit={(event) => { void submit(event); }} onKeyDown={onKeyDown} className="flex flex-col gap-4">
      <ErrorBox message={complete.error} />
      <FieldLabel label={t('meetings.summary.what')} htmlFor={`${formId}-summary`} required error={problem('summary', 'summaryLong')}>
        <Textarea id={`${formId}-summary`} rows={6} maxLength={SUMMARY_MAX} value={draft.summary} invalid={problem('summary', 'summaryLong') !== undefined}
          placeholder={t('meetings.summary.whatPlaceholder')} onChange={(event) => change({ summary: event.target.value })} />
      </FieldLabel>
      <FieldLabel label={t('meetings.summary.decisions')} htmlFor={`${formId}-decisions`} hint={t('meetings.summary.decisionsHint')} error={problem('decisionsLong')}>
        <Textarea id={`${formId}-decisions`} rows={3} maxLength={DECISIONS_MAX} value={draft.decisions} aria-describedby={`${formId}-decisions-hint`}
          onChange={(event) => change({ decisions: event.target.value })} />
      </FieldLabel>
      {leadOpen && meeting.lead && (
        <FieldLabel label={t('meetings.summary.outcome')} htmlFor={`${formId}-stage`} hint={t('meetings.summary.outcomeHint')}>
          <Select id={`${formId}-stage`} value={draft.stage} aria-describedby={`${formId}-stage-hint`} onChange={(event) => change({ stage: event.target.value })}>
            <option value="">{meeting.lead.stage ? t('meetings.summary.keepStage', { stage: leadStageLabel(t, meeting.lead.stage) }) : t('meetings.summary.keepStagePlain')}</option>
            {LEAD_STAGES.filter((value) => value !== meeting.lead?.stage).map((value: LeadStage) => (
              <option key={value} value={value}>{t('meetings.summary.moveTo', { stage: leadStageLabel(t, value) })}</option>
            ))}
          </Select>
        </FieldLabel>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-medium text-muted">{t('meetings.summary.tasks')}</legend>
        {draft.tasks.length === 0 && <p className="text-xs text-subtle">{t('meetings.summary.noTasks')}</p>}
        {draft.tasks.map((task, index) => {
          const number = index + 1;
          return (
            <div key={index} role="group" aria-label={t('meetings.summary.taskNumber', { number })} className="flex flex-col gap-2 rounded-card border border-line p-2.5">
              <div className="flex items-center gap-2">
                <TextInput dir="auto" aria-label={t('meetings.summary.taskDescription', { number })} maxLength={TASK_DESCRIPTION_MAX} value={task.description}
                  invalid={checked && task.description.trim() === ''} placeholder={t('meetings.summary.taskPlaceholder')}
                  onChange={(event) => changeTask(index, { description: event.target.value })} />
                <IconButton icon={Trash2} size="sm" label={t('meetings.summary.removeTask', { number })}
                  onClick={() => change({ tasks: draft.tasks.filter((_, at) => at !== index) })} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select aria-label={t('meetings.summary.taskAssignee', { number })} className="w-auto min-w-40 flex-1" value={task.assignee_id}
                  invalid={checked && task.assignee_id === ''} onChange={(event) => changeTask(index, { assignee_id: event.target.value })}>
                  <option value="">{t('meetings.summary.pickAssignee')}</option>
                  {(people.data ?? [profile]).map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}
                </Select>
                <TextInput type="date" aria-label={t('meetings.summary.taskDue', { number })} className="w-auto" value={task.due_date}
                  onChange={(event) => changeTask(index, { due_date: event.target.value })} />
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  <Checkbox checked={task.is_client_commitment} onChange={(event) => changeTask(index, { is_client_commitment: event.target.checked })} />
                  {t('meetings.summary.clientOwes')}
                </label>
              </div>
            </div>
          );
        })}
        {taskError && <p className="text-xs font-medium text-danger-fg">{taskError}</p>}
        <Button variant="secondary" size="sm" icon={Plus} className="self-start"
          onClick={() => change({ tasks: [...draft.tasks, { description: '', assignee_id: profile.id, due_date: '', is_client_commitment: false }] })}>
          {t('meetings.summary.addTask')}
        </Button>
      </fieldset>

      <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
        <Button type="submit" variant="primary" kbd="Ctrl Enter" loading={complete.busy}>{t('meetings.summary.save')}</Button>
      </div>
    </form>
  );
}

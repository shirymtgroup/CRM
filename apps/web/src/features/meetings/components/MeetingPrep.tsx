// What to know before a meeting, gathered from the company: how to reach the people who come, what is still open with
// the company (theirs and ours), and what happened last.

import { useQuery } from '@tanstack/react-query';
import { RecentActivity } from '@/features/activities/components/RecentActivity.tsx';
import { ContactLinks } from '@/features/contacts/components/ContactLinks.tsx';
import { OptOutMark } from '@/features/contacts/components/OptOutMark.tsx';
import { companyContactsQuery } from '@/features/contacts/index.ts';
import { companyTasksQuery, isOverdue } from '@/features/tasks/index.ts';
import { shortDay, useI18n } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { Avatar, Badge, Section } from '@/shared/ui/index.ts';
import type { MeetingItem } from '../api.ts';

const OPEN_TASKS = 5;

export function MeetingPrep({ meeting, companyId }: { meeting: Pick<MeetingItem, 'attendee_contact_ids'>; companyId: number }) {
  const { t, language } = useI18n();
  const contacts = useQuery(companyContactsQuery(companyId));
  const tasks = useQuery(companyTasksQuery(companyId));
  const attending = meeting.attendee_contact_ids.map(Number);
  const people = (contacts.data ?? []).filter((contact) => attending.includes(contact.id));
  const open = (tasks.data ?? []).filter((task) => !task.done).slice(0, OPEN_TASKS);
  const today = todayUtc();
  return (
    <>
      {people.length > 0 && (
        <Section title={t('meetings.prep.people')}>
          <ul className="divide-y divide-line rounded-card border border-line">
            {people.map((contact) => (
              <li key={contact.id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                <Avatar name={contact.full_name} size={32} />
                <span className="min-w-0 flex-1">
                  <bdi className="block truncate font-semibold">{contact.full_name}</bdi>
                  {contact.job_title && <bdi className="block truncate text-xs text-subtle">{contact.job_title}</bdi>}
                  <OptOutMark contact={contact} />
                </span>
                <ContactLinks contact={contact} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {open.length > 0 && (
        <Section title={t('meetings.prep.open')}>
          <ul aria-label={t('meetings.prep.open')} className="divide-y divide-line rounded-card border border-line">
            {open.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span dir="auto" className="min-w-0 flex-1 font-medium">{task.description}</span>
                {task.is_client_commitment && <Badge tone="signal">{t('tasks.commitment')}</Badge>}
                {task.due_date && (
                  <time dateTime={task.due_date} className={`tabular text-xs ${isOverdue(task, today) ? 'font-semibold text-danger-fg' : 'text-subtle'}`}>
                    {isOverdue(task, today) && <span className="sr-only">{t('tasks.overdue')} </span>}{shortDay(task.due_date, language)}
                  </time>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t('meetings.prep.activity')}><RecentActivity companyId={companyId} /></Section>
    </>
  );
}

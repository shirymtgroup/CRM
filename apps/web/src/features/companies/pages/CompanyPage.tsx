// The company page: who the company is, its leads, what happened with it and what is still to do,
// with its people, details and Asian markets in the rail.

import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, Building2, CalendarPlus, Ellipsis, ListTodo, Presentation, Trash2 } from 'lucide-react';
import { ActivityComposer } from '@/features/activities/components/ActivityComposer.tsx';
import { ActivityTimeline } from '@/features/activities/components/ActivityTimeline.tsx';
import { companyTimelineQuery } from '@/features/activities/index.ts';
import { useOpenCallPrep } from '@/features/calls/hooks/useOpenCallPrep.ts';
import { PeopleSection } from '@/features/contacts/components/PeopleSection.tsx';
import { LeadLinkCard } from '@/features/leads/components/LeadLinkCard.tsx';
import { NewLeadDialog } from '@/features/leads/components/NewLeadDialog.tsx';
import { ScheduleMeetingDialog } from '@/features/meetings/components/MeetingDialog.tsx';
import { MeetingPanel } from '@/features/meetings/components/MeetingPanel.tsx';
import { MeetingRows } from '@/features/meetings/components/MeetingRows.tsx';
import { companyMeetingsQuery } from '@/features/meetings/index.ts';
import { useRememberRecord } from '@/features/search/index.ts';
import { TaskDialog } from '@/features/tasks/components/TaskDialog.tsx';
import { TaskList } from '@/features/tasks/components/TaskList.tsx';
import { companyTasksQuery } from '@/features/tasks/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  AgentMark, Avatar, Badge, ButtonLink, EmptyState, InlineEdit, Loaded, Menu, PageBody, PageHeader, RecordLayout, RecordTitle, Section, Skeleton, SkeletonRows,
  Tabs, buttonClasses, useConfirm, useHotkeys, useToast,
} from '@/shared/ui/index.ts';
import { FundBadge } from '@/features/leads/components/CompanyKind.tsx';
import { companyDetailQuery, deleteCompany } from '../api.ts';
import { CompanyBriefSection } from '../components/CompanyBriefSection.tsx';
import { CompanyDetails } from '../components/CompanyDetails.tsx';
import { MarketsSection } from '@/features/markets/components/MarketsSection.tsx';
import { useCompanyEdit } from '../hooks/useCompanyEdit.ts';
import type { CompanyDetail } from '../types.ts';

type TabKey = 'activity' | 'tasks' | 'meetings';
const COMPOSER_ID = 'company-composer';

function RecordSkeleton() {
  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <div className="flex items-center gap-3.5"><Skeleton className="h-10 w-10 rounded-tile" /><Skeleton className="h-6 w-64" /></div>
      <SkeletonRows rows={6} />
    </div>
  );
}

function CompanyRecord({ company }: { company: CompanyDetail }) {
  useRememberRecord({ kind: 'company', id: company.id, title: company.name, detail: company.industry, to: `/companies/${company.id}` });
  const { t } = useI18n();
  const { saveRequired, onError } = useCompanyEdit(company.id);
  const labels = { name: t('companies.field.name'), industry: t('companies.field.industry'), country: t('companies.field.country') };
  const editLabel = (field: string) => t('companies.editField', { field });
  const navigate = useNavigate();
  const { openCall } = useOpenCallPrep();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<TabKey>('activity');
  const [newLead, setNewLead] = useState(false);
  const [newTask, setNewTask] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [openMeeting, setOpenMeeting] = useState<number | null>(null);
  // Read when the tab is first shown.
  const meetings = useQuery({ ...companyMeetingsQuery(company.id), enabled: tab === 'meetings' });
  const tasks = useQuery(companyTasksQuery(company.id));
  const timeline = useQuery(companyTimelineQuery(company.id));
  const remove = useAction(async (id: number) => { await deleteCompany(id); return true; }, { invalidates: [['companies'], ['contacts'], ['leads'], ['tasks']] });

  useHotkeys({
    c: () => {
      setTab('activity');
      // The composer is on the Activity tab: wait for it to be on the page.
      window.setTimeout(() => document.querySelector<HTMLTextAreaElement>(`#${COMPOSER_ID} textarea`)?.focus(), 0);
    },
    1: () => setTab('activity'),
    2: () => setTab('tasks'),
    3: () => setTab('meetings'),
    n: () => setNewLead(true),
    t: () => setNewTask(true),
  });

  async function removeCompany() {
    const sure = await confirm({ title: t('companies.deleteTitle', { name: company.name }), body: t('companies.deleteBody'), confirmLabel: t('companies.delete'), tone: 'danger' });
    if (!sure) return;
    if (await remove.run(company.id)) {
      toast({ tone: 'success', title: t('companies.deleted') });
      void navigate('/companies');
    } else {
      toast({ tone: 'error', title: t('companies.saveFailed') });
    }
  }

  const openTasks = (tasks.data ?? []).filter((task) => !task.done);
  const doneTasks = (tasks.data ?? []).filter((task) => task.done);
  const people = company.contacts.filter((contact) => contact.status !== 'dismissed');
  const confirmed = company.contacts.filter((contact) => contact.status === 'confirmed');

  return (
    <>
      <PageHeader
        record
        title={company.name}
        breadcrumb={[{ label: t('nav.companies'), to: '/companies' }]}
        actions={(
          <>
            <Menu
              label={t('companies.addMenu')}
              align="end"
              items={[
                { key: 'lead', label: t('leads.lead'), icon: Briefcase, onSelect: () => setNewLead(true) },
                { key: 'call', label: t('nav.calls'), icon: Presentation, onSelect: () => { void openCall(company.id); } },
                { key: 'meeting', label: t('meetings.lead.meeting'), icon: CalendarPlus, onSelect: () => setScheduling(true) },
                { key: 'task', label: t('tasks.task'), icon: ListTodo, onSelect: () => setNewTask(true) },
              ]}
            />
            <Menu
              label={t('companies.more')}
              align="end"
              trigger={(props) => (
                <button type="button" {...props} aria-label={t('companies.more')} className={buttonClasses({ variant: 'ghost' })}><Ellipsis aria-hidden="true" size={16} /></button>
              )}
              items={[{ key: 'delete', label: t('companies.delete'), icon: Trash2, danger: true, onSelect: () => { void removeCompany(); } }]}
            />
          </>
        )}
      />
      <RecordLayout
        railLabel={t('companies.rail')}
        rail={(
          <>
            <PeopleSection companyId={company.id} contacts={people} />
            {company.kind !== 'fund' && <CompanyBriefSection company={company} />}
            <CompanyDetails company={company} />
            <MarketsSection companyId={company.id} markets={company.markets} />
          </>
        )}
      >
        <RecordTitle
          mark={<Avatar name={company.name} shape="company" size={40} />}
          title={company.name}
          edit={{ label: editLabel(labels.name), onSave: saveRequired('name', labels.name), onError }}
        >
          {(['industry', 'country'] as const).map((field, index) => (
            <span key={field} className="-ms-1.5 inline-flex max-w-full items-center">
              {index > 0 && <span aria-hidden="true">·</span>}
              <span>
                <InlineEdit label={editLabel(labels[field])} placeholder={t('companies.add')} value={company[field]} onSave={saveRequired(field, labels[field])} onError={onError} />
              </span>
            </span>
          ))}
          <FundBadge kind={company.kind} />
          {company.is_client && <Badge tone="success">{t('companies.client')}</Badge>}
          {company.via_agent && <AgentMark>{t('companies.foundByAgent')}</AgentMark>}
        </RecordTitle>

        {company.leads.length > 0 && (
          <section aria-label={t('companies.links')} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {company.leads.map((lead) => <LeadLinkCard key={lead.id} lead={lead} />)}
          </section>
        )}

        <Tabs
          label={t('companies.tabs')}
          active={tab}
          onChange={setTab}
          tabs={[
            { key: 'activity', label: t('companies.tab.activity') },
            { key: 'tasks', label: t('companies.tab.tasks'), count: openTasks.length, attention: openTasks.some((task) => task.due_date !== null && task.due_date < todayUtc()) },
            { key: 'meetings', label: t('nav.meetings') },
          ]}
        >
          {tab === 'activity' ? (
            <div className="flex flex-col gap-5">
              <ActivityComposer id={COMPOSER_ID} companyId={company.id} contacts={confirmed} />
              <Loaded query={timeline}>{(entries) => <ActivityTimeline entries={entries} label={t('activities.title')} />}</Loaded>
            </div>
          ) : tab === 'meetings' ? (
            <Loaded query={meetings}>{(list) => <MeetingRows meetings={list} label={t('nav.meetings')} onOpen={(meeting) => setOpenMeeting(meeting.id)} />}</Loaded>
          ) : (
            <div className="flex flex-col gap-5">
              <Loaded query={tasks}>{() => <TaskList tasks={openTasks} label={t('tasks.open')} empty={t('tasks.noneOpen')} />}</Loaded>
              {doneTasks.length > 0 && <Section title={t('tasks.done')}><TaskList tasks={doneTasks} label={t('tasks.done')} empty="" /></Section>}
            </div>
          )}
        </Tabs>
      </RecordLayout>
      <MeetingPanel meetingId={openMeeting} onClose={() => setOpenMeeting(null)} />
      <ScheduleMeetingDialog from={scheduling ? { kind: 'company', company: { id: company.id, name: company.name } } : null} onClose={() => setScheduling(false)} />
      <TaskDialog mode={newTask ? { kind: 'new', company: { id: company.id, name: company.name } } : null} onClose={() => setNewTask(false)} />
      <NewLeadDialog open={newLead} onClose={() => setNewLead(false)} companyId={company.id} />
    </>
  );
}

export function CompanyPage() {
  const { t } = useI18n();
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const company = useQuery({ ...companyDetailQuery(valid ? id : 0), enabled: valid });
  const notFound = (
    <>
      <PageHeader title={t('companies.notFound')} breadcrumb={[{ label: t('nav.companies'), to: '/companies' }]} />
      <EmptyState icon={Building2} title={t('companies.notFound')} action={<ButtonLink to="/companies">{t('companies.backToList')}</ButtonLink>}>{t('companies.notFoundHint')}</EmptyState>
    </>
  );
  return (
    <PageBody layout="flush">
      {valid
        ? <Loaded query={company} skeleton={<RecordSkeleton />}>{(data) => (data === null ? notFound : <CompanyRecord key={data.id} company={data} />)}</Loaded>
        : notFound}
    </PageBody>
  );
}

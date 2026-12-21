// The company page: who the company is, its leads, what happened with it and what is still to do,
// with its people, details and Asian markets in the rail.

import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, CalendarPlus, Ellipsis, Plus, Trash2 } from 'lucide-react';
import { ActivityComposer } from '@/features/activities/components/ActivityComposer.tsx';
import { ActivityTimeline } from '@/features/activities/components/ActivityTimeline.tsx';
import { companyTimelineQuery } from '@/features/activities/index.ts';
import { PeopleSection } from '@/features/contacts/components/PeopleSection.tsx';
import { LeadLinkCard } from '@/features/leads/components/LeadLinkCard.tsx';
import { NewLeadDialog } from '@/features/leads/components/NewLeadDialog.tsx';
import { ScheduleMeetingDialog } from '@/features/meetings/components/MeetingDialog.tsx';
import { MeetingPanel } from '@/features/meetings/components/MeetingPanel.tsx';
import { MeetingRows } from '@/features/meetings/components/MeetingRows.tsx';
import { companyMeetingsQuery } from '@/features/meetings/index.ts';
import { useRememberRecord } from '@/features/search/index.ts';
import { AddTaskForm } from '@/features/tasks/components/AddTaskForm.tsx';
import { TaskList } from '@/features/tasks/components/TaskList.tsx';
import { companyTasksQuery } from '@/features/tasks/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import {
  AgentMark, Avatar, Badge, Button, ButtonLink, CountBadge, EmptyState, Loaded, Menu, PageBody, PageHeader, RecordLayout, Section, Skeleton, SkeletonRows,
  Tabs, buttonClasses, useConfirm, useHotkeys, useToast,
} from '@/shared/ui/index.ts';
import { companyDetailQuery, deleteCompany } from '../api.ts';
import { CompanyDetails } from '../components/CompanyDetails.tsx';
import { MarketsSection } from '../components/MarketsSection.tsx';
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
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<TabKey>('activity');
  const [newLead, setNewLead] = useState(false);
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
  const openCount = t('tasks.openCount', { count: openTasks.length });
  const people = company.contacts.filter((contact) => contact.status !== 'dismissed');
  const confirmed = company.contacts.filter((contact) => contact.status === 'confirmed');

  return (
    <>
      <PageHeader
        title={company.name}
        breadcrumb={[{ label: t('nav.companies'), to: '/companies' }]}
        actions={(
          <>
            <Button variant="secondary" icon={CalendarPlus} onClick={() => setScheduling(true)}>{t('meetings.lead.meeting')}</Button>
            <Button variant="secondary" icon={Plus} kbd="N" onClick={() => setNewLead(true)}>{t('leads.lead')}</Button>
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
            <CompanyDetails company={company} />
            <MarketsSection companyId={company.id} markets={company.markets} />
          </>
        )}
      >
        <div className="flex items-start gap-3.5">
          <Avatar name={company.name} shape="company" size={40} />
          <div className="min-w-0">
            <h2 className="tight text-2xl font-bold"><bdi>{company.name}</bdi></h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <bdi>{company.industry}</bdi><span aria-hidden="true">·</span><bdi>{company.country}</bdi>
              <Badge tone={company.is_client ? 'success' : 'neutral'}>{company.is_client ? t('companies.client') : t('companies.prospect')}</Badge>
              {company.via_agent && <AgentMark>{t('companies.foundByAgent')}</AgentMark>}
            </p>
          </div>
        </div>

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
            { key: 'tasks', label: t('companies.tab.tasks'), count: openTasks.length },
            { key: 'meetings', label: t('nav.meetings') },
          ]}
        >
          {tab === 'activity' ? (
            <div className="flex flex-col gap-5">
              <ActivityComposer id={COMPOSER_ID} companyId={company.id} contacts={confirmed} />
              <Section title={t('tasks.open')} badge={<CountBadge tone="quiet" count={openTasks.length} label={openCount} />}>
                <Loaded query={tasks}>{() => <TaskList tasks={openTasks} label={t('tasks.open')} empty={t('tasks.noneOpen')} />}</Loaded>
              </Section>
              <Section title={t('activities.title')}>
                <Loaded query={timeline}>{(entries) => <ActivityTimeline entries={entries} label={t('activities.title')} />}</Loaded>
              </Section>
            </div>
          ) : tab === 'meetings' ? (
            <Section title={t('nav.meetings')} actions={<Button size="sm" variant="ghost" icon={CalendarPlus} onClick={() => setScheduling(true)}>{t('flowAction.do.schedule')}</Button>}>
              <Loaded query={meetings}>{(list) => <MeetingRows meetings={list} label={t('nav.meetings')} onOpen={(meeting) => setOpenMeeting(meeting.id)} />}</Loaded>
            </Section>
          ) : (
            <div className="flex flex-col gap-5">
              <Section title={t('tasks.open')} badge={<CountBadge tone="quiet" count={openTasks.length} label={openCount} />}>
                <Loaded query={tasks}>{() => <TaskList tasks={openTasks} label={t('tasks.open')} empty={t('tasks.noneOpen')} />}</Loaded>
              </Section>
              <Section title={t('tasks.addTitle')}><AddTaskForm companyId={company.id} /></Section>
              {doneTasks.length > 0 && <Section title={t('tasks.done')}><TaskList tasks={doneTasks} label={t('tasks.done')} empty="" /></Section>}
            </div>
          )}
        </Tabs>
      </RecordLayout>
      <MeetingPanel meetingId={openMeeting} onClose={() => setOpenMeeting(null)} />
      <ScheduleMeetingDialog from={scheduling ? { kind: 'company', company: { id: company.id, name: company.name } } : null} onClose={() => setScheduling(false)} />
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

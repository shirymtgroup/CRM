// The frame with demo screens built from the design-system components only: no sign-in, no database.
// These are the four page layouts of design/DESIGN.md section 6, for looking at the whole in Storybook.

import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { CalendarClock, Mail, Plus, Send } from 'lucide-react';
import {
  AgentMark, Avatar, Badge, Button, CountBadge, DataTable, DecisionBar, FilterBar, FilterChip, Kbd, NextStep, PageBody, PageHeader, PropertyList,
  QueueItem, QueueList, Quote, RecordLayout, ScoreRing, SearchField, Section, SegmentedControl, SplitView, StatTile, StatusBadge, StepTracker, Tabs,
  TierBadge, Timeline, TimelineItem, type DataColumn,
} from '@/shared/ui/index.ts';
import { AppFrame } from './AppFrame.tsx';

const ACCOUNT = { id: null, person: 'Shir Levi', onSignOut: () => undefined };

interface Lead { id: string; company: string; tier: 'A' | 'B' | 'C'; market: string; step: string; next: string; mine: boolean; due: string }
const LEADS: Lead[] = [
  { id: 'l1', company: 'Negev Irrigation Systems', tier: 'A', market: 'India', step: 'Outreach', next: 'Approve the first approach', mine: true, due: 'Today' },
  { id: 'l2', company: 'Galil Food Tech', tier: 'A', market: 'Japan', step: 'Outreach', next: 'Follow up by phone', mine: true, due: 'Tomorrow' },
  { id: 'l3', company: 'Carmel Sensors', tier: 'B', market: 'India', step: 'Meeting', next: 'Summarize the meeting', mine: true, due: '2 days late' },
  { id: 'l4', company: 'Arava Solar', tier: 'B', market: 'Vietnam', step: 'Meeting', next: 'Waiting for their reply', mine: false, due: '14 Dec' },
  { id: 'l5', company: 'Sharon Biotech', tier: 'C', market: 'Japan', step: 'Proposal', next: 'Waiting for their reply', mine: false, due: '18 Dec' },
];
const COLUMNS: DataColumn<Lead>[] = [
  { key: 'company', label: 'Company', sortable: true, render: (row) => <span className="flex items-center gap-2.5"><Avatar name={row.company} shape="company" /><span className="truncate font-semibold">{row.company}</span></span> },
  { key: 'tier', label: 'Tier', width: '64px', priority: 2, render: (row) => <TierBadge tier={row.tier} label={`Tier ${row.tier}`} /> },
  { key: 'market', label: 'Market', width: '110px', priority: 3 },
  { key: 'next', label: 'Next step', render: (row) => <span className={row.mine ? 'font-medium text-signal-fg' : 'text-subtle'}>{row.next}</span> },
  { key: 'due', label: 'Due', width: '110px', priority: 2, numeric: true },
];

function TodayScreen() {
  return (
    <>
      <PageHeader title="Today" subtitle="Thursday, 10 December" actions={<Button icon={Plus} variant="secondary">New task</Button>} />
      <h2 className="tight mb-4 text-3xl font-bold">Good morning, Shir</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 rail:grid-cols-4">
        <StatTile label="Lead cards to review" value={6} detail="2 from this week" attention />
        <StatTile label="Drafts to approve" value={3} detail="1 follow-up" attention />
        <StatTile label="Meetings this week" value={4} detail="Next: tomorrow 10:00" />
        <StatTile label="Open deals" value={12} detail="3 at proposal" />
      </div>
      <Section title="Needs you" badge={<CountBadge count={3} label="3 waiting" />}>
        <DataTable caption="Lead cards that need you" columns={COLUMNS} rows={LEADS.filter((lead) => lead.mine)} onRowClick={() => undefined} />
      </Section>
    </>
  );
}

function ListScreen() {
  const [view, setView] = useState<'table' | 'board'>('table');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>('l2');
  return (
    <PageBody layout="flush">
      <PageHeader title="Lead flow" actions={<Button icon={Plus}>New lead card</Button>} />
      <FilterBar end={<SegmentedControl label="View" value={view} onChange={setView} options={[{ key: 'table', label: 'Table' }, { key: 'board', label: 'Board' }]} />}>
        <SearchField label="Search companies" placeholder="Search companies" value={query} onChange={setQuery} />
        <FilterChip label="Needs me" value="Yes" onClear={() => undefined} clearLabel="Clear" onClick={() => undefined} />
        <FilterChip label="Market" onClick={() => undefined} />
        <FilterChip label="Tier" onClick={() => undefined} />
      </FilterBar>
      <DataTable
        caption="Lead flow"
        columns={COLUMNS}
        rows={LEADS.filter((lead) => lead.company.toLowerCase().includes(query.toLowerCase()))}
        groupBy={(row) => row.step}
        groupLabel={(group, rows) => `${group} · ${rows.length}`}
        selectedKey={selected}
        onRowClick={(row) => setSelected(row.id)}
        empty="No lead cards match"
      />
    </PageBody>
  );
}

function ReviewScreen() {
  const [selected, setSelected] = useState('l1');
  const [open, setOpen] = useState(false);
  const lead = LEADS.find((item) => item.id === selected) ?? LEADS[0];
  return (
    <PageBody layout="flush">
      <PageHeader title="Review" subtitle="6 lead cards to review" />
      <SplitView
        detailOpen={open}
        onBack={() => setOpen(false)}
        backLabel="Back to the list"
        master={(
          <QueueList label="Lead cards to review" selectedKey={selected} onSelect={(key) => { setSelected(key); setOpen(true); }}>
            {LEADS.map((item, index) => (
              <QueueItem
                key={item.id}
                itemKey={item.id}
                title={item.company}
                unread={index < 2}
                summary="Looking for a distributor in Maharashtra; posted a job for an India sales lead last week."
                end={<TierBadge tier={item.tier} label={`Tier ${item.tier}`} />}
                meta={<><Badge>{item.market}</Badge><AgentMark>Shir&apos;s agent</AgentMark><span>2 days ago</span></>}
              />
            ))}
          </QueueList>
        )}
        detail={(
          <>
            <div className="flex flex-col gap-5 p-4 md:p-6">
              <div className="flex items-start gap-3.5">
                <ScoreRing score={82} label="Score 82 of 100" />
                <div className="min-w-0">
                  <h2 className="tight text-2xl font-bold">{lead?.company}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted"><StatusBadge tone="signal">To review</StatusBadge>Agri-tech · {lead?.market}</p>
                </div>
              </div>
              <Section title="Why now">
                <Quote source="negev-irrigation.example · 3 Dec">We are looking for a distribution partner for drip systems in western India.</Quote>
              </Section>
            </div>
            <DecisionBar label="Decide on this lead card" hint={<><Kbd keys="J" /><Kbd keys="K" />move</>}>
              <Button variant="success" kbd="A">Accept</Button>
              <Button variant="secondary" kbd="V">Verify</Button>
              <Button variant="secondary" kbd="D">Defer</Button>
              <Button variant="danger" kbd="R">Reject</Button>
            </DecisionBar>
          </>
        )}
      />
    </PageBody>
  );
}

const STATE_LABELS = { done: 'done', current: 'current step', todo: 'not started', skipped: 'skipped', lost: 'lost' };

function RecordScreen() {
  const [tab, setTab] = useState<'activity' | 'evidence'>('activity');
  return (
    <PageBody layout="flush">
      <PageHeader title="Negev Irrigation Systems" breadcrumb={[{ label: 'Lead flow', to: '/flow' }]} actions={<Button variant="secondary" icon={CalendarClock}>Schedule a meeting</Button>} />
      <RecordLayout
        railLabel="People and properties"
        rail={(
          <>
            <Section title="People">
              <div className="flex items-center gap-2.5 text-sm"><Avatar name="Dana Cohen" size={32} /><div><div className="font-semibold">Dana Cohen</div><div className="text-xs text-subtle">VP Business Development</div></div></div>
            </Section>
            <Section title="Properties">
              <PropertyList items={[{ key: 'sector', label: 'Sector', value: 'Agri-tech' }, { key: 'market', label: 'Market', value: 'India' }, { key: 'owner', label: 'Owner', value: 'Shir Levi' }, { key: 'site', label: 'Website', value: null }]} />
            </Section>
          </>
        )}
      >
        <div className="flex items-start gap-3.5">
          <Avatar name="Negev Irrigation Systems" shape="company" size={40} />
          <div className="min-w-0">
            <h2 className="tight text-2xl font-bold">Negev Irrigation Systems</h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted"><TierBadge tier="A" label="Tier A" />Agri-tech · India<AgentMark>Found by Shir&apos;s agent</AgentMark></p>
          </div>
        </div>
        <StepTracker
          label="Lead flow steps"
          stateLabels={STATE_LABELS}
          steps={[
            { key: 'review', label: 'Review', state: 'done' }, { key: 'contact', label: 'Contact', state: 'done' }, { key: 'outreach', label: 'Outreach', state: 'current' },
            { key: 'reply', label: 'Reply', state: 'todo' }, { key: 'meeting', label: 'Meeting', state: 'todo' }, { key: 'deal', label: 'Deal', state: 'todo' },
          ]}
        />
        <NextStep icon={Mail} eyebrow="Next step" title="Approve the first approach to Dana Cohen" action={<Button size="lg" icon={Send} kbd="Ctrl Enter">Approve and open</Button>} secondary={<Button variant="secondary" size="lg">Edit</Button>}>
          The agent wrote an e-mail from the lead card. Nothing is sent until you approve it.
        </NextStep>
        <Tabs label="Lead card" active={tab} onChange={setTab} tabs={[{ key: 'activity', label: 'Activity', count: 3 }, { key: 'evidence', label: 'Evidence' }]}>
          <Timeline label="Activity">
            <TimelineItem kind="agent" title="Draft written" time="Today 08:12">First approach by e-mail, in English.</TimelineItem>
            <TimelineItem kind="phone" title="Call with Dana Cohen" time="3 Dec" body="Interested, asked for references in Maharashtra.">Shir Levi · 12 minutes</TimelineItem>
            <TimelineItem kind="step" title="Moved to Outreach" time="1 Dec" />
          </Timeline>
        </Tabs>
      </RecordLayout>
    </PageBody>
  );
}

const meta = {
  title: 'App/Frame',
  component: AppFrame,
  parameters: { layout: 'fullscreen' },
  args: { account: ACCOUNT, children: null },
  decorators: [(Story) => <div className="-m-4"><Story /></div>],
} satisfies Meta<typeof AppFrame>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Today: Story = { args: { children: <TodayScreen /> } };
export const List: Story = { args: { children: <ListScreen /> } };
export const Review: Story = { args: { children: <ReviewScreen /> } };
export const RecordPage: Story = { args: { children: <RecordScreen /> } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { Timeline, TimelineItem } from './Timeline.tsx';

const meta = { title: 'UI/Timeline', component: Timeline, args: { label: 'Activity', children: null } } satisfies Meta<typeof Timeline>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Activity: Story = {
  render: () => (
    <Timeline label="Activity">
      <TimelineItem kind="phone" title="Call with Dana Levi" actor="Shir" time="Today 10:20">Interested; asked for a one-page summary.</TimelineItem>
      <TimelineItem kind="email" title="First approach sent" actor="Shir" time="5 Dec" body={'Hello Dana,\nI saw that Negev Foods is looking for a distributor in India…'} />
      <TimelineItem kind="linkedin" title="Connection request accepted" time="4 Dec" />
      <TimelineItem kind="whatsapp" title="WhatsApp message" actor="Dana Levi" time="4 Dec" body="נדבר ביום חמישי?" />
      <TimelineItem kind="meeting" title="Meeting scheduled" time="3 Dec">Thursday 12 Dec, 14:00, video call.</TimelineItem>
      <TimelineItem kind="note" title="Note" actor="Shir" time="2 Dec" body="Their export manager changed in October." />
      <TimelineItem kind="task" title="Task done: find the export manager" time="1 Dec" />
      <TimelineItem kind="step" title="Moved to Contact found" time="1 Dec" />
      <TimelineItem kind="agent" title="Found by Shir's agent" time="28 Nov">Search template IN-AGRI-01, session 14.</TimelineItem>
    </Timeline>
  ),
};
export const OneItem: Story = {
  render: () => <Timeline label="Activity"><TimelineItem kind="note" title="Note" time="2 Dec" /></Timeline>,
};

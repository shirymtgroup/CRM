import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge, CountBadge, STATUS_TONES, StatusBadge, statusTone } from './Badge.tsx';

const meta = { title: 'UI/Badge', component: Badge, args: { children: 'Prospect' } } satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};
export const Tones: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {(['neutral', 'info', 'signal', 'success', 'danger'] as const).map((tone) => <StatusBadge key={tone} tone={tone}>{tone}</StatusBadge>)}
    </div>
  ),
};
export const DraftStatuses: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {Object.keys(STATUS_TONES.draft).map((status) => <StatusBadge key={status} tone={statusTone('draft', status)}>{status}</StatusBadge>)}
    </div>
  ),
};
export const Counts: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <CountBadge count={3} label="3 waiting" />
      <CountBadge count={120} label="120 waiting" />
      <span className="rounded bg-sidebar p-2"><CountBadge count={7} tone="sidebar" label="7 waiting" /></span>
    </div>
  ),
};

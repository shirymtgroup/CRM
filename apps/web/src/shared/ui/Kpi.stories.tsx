import type { Meta, StoryObj } from '@storybook/react-vite';
import { ListChecks } from 'lucide-react';
import { KpiTile, ProgressBar, StatTile } from './Kpi.tsx';

const meta = { title: 'UI/Kpi', component: KpiTile, args: { label: 'Drafts to approve', value: 12, to: '/drafts' } } satisfies Meta<typeof KpiTile>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Tile: Story = { decorators: [(Story) => <div className="max-w-56"><Story /></div>] };
export const TileNeedingAttention: Story = { ...Tile, args: { icon: ListChecks, attention: true } };
export const WithDetail: Story = { render: () => <div className="max-w-56"><StatTile label="Lead cards to review" value={6} detail="2 from this week's search" attention /></div> };
export const Progress: Story = {
  render: () => (
    <div className="max-w-sm space-y-4">
      <ProgressBar value={1} max={3} label="Follow-ups used" />
      <ProgressBar value={3} max={3} tone="success" label="Steps done" />
      <ProgressBar value={2} max={3} tone="signal" label="Follow-ups used" />
      <ProgressBar value={0} max={0} label="Nothing to measure" />
    </div>
  ),
};

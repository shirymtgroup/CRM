import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Columns3, Rows3 } from 'lucide-react';
import { SegmentedControl } from './SegmentedControl.tsx';

function Views() {
  const [view, setView] = useState<'table' | 'board'>('table');
  return <SegmentedControl label="View" value={view} onChange={setView} options={[{ key: 'table', label: 'Table', icon: Rows3 }, { key: 'board', label: 'Board', icon: Columns3 }]} />;
}

function Counts() {
  const [view, setView] = useState<'review' | 'verify' | 'deferred' | 'decided'>('review');
  return (
    <SegmentedControl
      label="Lead cards"
      value={view}
      onChange={setView}
      options={[{ key: 'review', label: 'To review', count: 6 }, { key: 'verify', label: 'To verify', count: 2 }, { key: 'deferred', label: 'Deferred' }, { key: 'decided', label: 'Decided' }]}
    />
  );
}

const meta = { title: 'UI/SegmentedControl', component: Views } satisfies Meta<typeof Views>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithIcons: Story = {};
export const WithCounts: Story = { render: () => <Counts /> };

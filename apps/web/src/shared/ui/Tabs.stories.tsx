import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tabs, type Tab } from './Tabs.tsx';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'contacts', label: 'Contacts', count: 3 },
  { key: 'deals', label: 'Deals & timeline' },
] as const satisfies readonly Tab[];

function Demo({ sticky = false }: { sticky?: boolean }) {
  const [active, setActive] = useState<(typeof TABS)[number]['key']>('overview');
  return <Tabs tabs={TABS} active={active} onChange={setActive} label="Company sections" sticky={sticky}><p>Panel: {active}</p></Tabs>;
}

const meta = { title: 'UI/Tabs', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Sticky: Story = { args: { sticky: true } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { InfoTip } from './InfoTip.tsx';

const meta = {
  title: 'UI/InfoTip',
  component: InfoTip,
  args: { label: 'Export proof', children: 'Proven: a public source shows the company already sells abroad. Unknown: no source says either way.' },
} satisfies Meta<typeof InfoTip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NextToALabel: Story = { render: (args) => <span className="text-sm font-medium">Export proof<InfoTip {...args} /></span> };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { BarList } from './BarList.tsx';

const meta = {
  title: 'UI/BarList',
  component: BarList,
  args: {
    label: 'Open value by stage',
    items: [
      { key: 'approach', label: 'Approach', value: 36_000, text: 'US$36,000 · 3 leads' },
      { key: 'meeting', label: 'Meeting', value: 24_000, text: 'US$24,000 · 2 leads' },
      { key: 'quote', label: 'Quote', value: 0, text: '—' },
    ],
  },
  decorators: [(Story) => <div className="max-w-sm"><Story /></div>],
} satisfies Meta<typeof BarList>;
export default meta;

export const Default: StoryObj<typeof meta> = {};

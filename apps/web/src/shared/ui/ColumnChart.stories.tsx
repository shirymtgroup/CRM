import type { Meta, StoryObj } from '@storybook/react-vite';
import { ColumnChart } from './ColumnChart.tsx';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const VALUES = [0, 12, 0, 0, 30, 8, 0, 0, 0, 24, 0, 41];

const meta = {
  title: 'UI/ColumnChart',
  component: ColumnChart,
  args: {
    label: 'Won by month',
    heads: ['Month', 'Revenue'],
    columns: MONTHS.map((tick, index) => ({
      key: tick, tick, label: `${tick} 2026`, value: (VALUES[index] ?? 0) * 1000, cap: `$${VALUES[index]}k`, detail: `US$${VALUES[index]},000`,
    })),
  },
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof ColumnChart>;
export default meta;

export const Default: StoryObj<typeof meta> = {};

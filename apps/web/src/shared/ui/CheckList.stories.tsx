import type { Meta, StoryObj } from '@storybook/react-vite';
import { CheckList } from './CheckList.tsx';

const meta = {
  title: 'UI/CheckList',
  component: CheckList,
  args: {
    label: 'Checks before sending',
    passedLabel: 'Passed',
    failedLabel: 'Failed',
    items: [
      { key: 'dnc', label: 'Not on the do-not-contact list', passed: true },
      { key: 'legal', label: 'Has the sender details and the opt-out line', passed: true },
      { key: 'limit', label: 'Within the weekly limit', passed: false, detail: '3 of 3 first approaches were sent to this company this week.' },
    ],
  },
} satisfies Meta<typeof CheckList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Mixed: Story = {};
export const AllPassed: Story = { args: { items: [{ key: 'dnc', label: 'Not on the do-not-contact list', passed: true }, { key: 'limit', label: 'Within the weekly limit', passed: true }] } };

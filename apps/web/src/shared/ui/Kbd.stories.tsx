import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './Button.tsx';
import { Kbd } from './Kbd.tsx';

const meta = { title: 'UI/Kbd', component: Kbd, args: { keys: 'Ctrl K' } } satisfies Meta<typeof Kbd>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Combination: Story = {};
export const SingleKey: Story = { args: { keys: 'A' } };
export const InsideButtons: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button variant="success" kbd="A">Accept</Button>
      <Button variant="secondary" kbd="D">Defer</Button>
      <Button variant="danger" kbd="R">Reject</Button>
      <Button size="lg" kbd="Ctrl Enter">Approve and open</Button>
    </div>
  ),
};

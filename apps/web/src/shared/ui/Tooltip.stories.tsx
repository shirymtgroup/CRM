import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tooltip } from './Tooltip.tsx';

const meta = { title: 'UI/Tooltip', component: Tooltip } satisfies Meta<typeof Tooltip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const OnHoverOrFocus: Story = {
  args: { label: 'Shown on hover and on keyboard focus', children: (id) => <button type="button" aria-describedby={id} className="underline">Hover or focus me</button> },
  decorators: [(Story) => <div className="pt-12 ps-24"><Story /></div>],
};
export const WithoutLabel: Story = {
  args: { label: undefined, children: () => <span>No label: nothing is added around the content</span> },
};

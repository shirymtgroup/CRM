import type { Meta, StoryObj } from '@storybook/react-vite';
import { Avatar } from './Avatar.tsx';

const meta = { title: 'UI/Avatar', component: Avatar, args: { name: 'Dana Levi' } } satisfies Meta<typeof Avatar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Person: Story = {};
export const HebrewName: Story = { args: { name: 'שיר כהן', size: 32 } };
export const Company: Story = { args: { name: 'Negev Foods', shape: 'company', size: 40 } };
export const Agent: Story = { args: { name: "Shir's agent", agent: true, size: 32 } };
export const Labelled: Story = { args: { label: 'Dana Levi', size: 40 } };
export const Sizes: Story = {
  render: () => <div className="flex items-center gap-3"><Avatar name="Dana Levi" size={24} /><Avatar name="Dana Levi" size={32} /><Avatar name="Dana Levi" size={40} /></div>,
};

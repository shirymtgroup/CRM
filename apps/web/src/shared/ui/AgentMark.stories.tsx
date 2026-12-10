import type { Meta, StoryObj } from '@storybook/react-vite';
import { AgentMark } from './AgentMark.tsx';

const meta = { title: 'UI/AgentMark', component: AgentMark, args: { children: "Found by Shir's agent" } } satisfies Meta<typeof AgentMark>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Found: Story = {};
export const Draft: Story = { args: { children: 'Agent draft' } };

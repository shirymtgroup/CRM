import type { Meta, StoryObj } from '@storybook/react-vite';
import { Clock, Send, Sparkles, Trophy } from 'lucide-react';
import { Button } from './Button.tsx';
import { NextStep } from './NextStep.tsx';

const meta = {
  title: 'UI/NextStep',
  component: NextStep,
  args: { icon: Send, eyebrow: 'Next step', title: 'Approve the first approach to Dana Levi', children: 'The agent wrote a draft on 8 Dec. It waits for you.' },
} satisfies Meta<typeof NextStep>;
export default meta;
type Story = StoryObj<typeof meta>;

export const You: Story = {
  args: { action: <Button size="lg" offlineOk>Open the draft</Button>, secondary: <Button size="lg" variant="secondary">Not now</Button> },
};
export const Waiting: Story = {
  args: { tone: 'wait', icon: Clock, title: 'Waiting for a reply from Dana Levi', children: 'Sent 3 days ago. A follow-up is due on 14 Dec.', secondary: <Button variant="secondary">Log a reply</Button> },
};
export const Won: Story = { args: { tone: 'won', icon: Trophy, eyebrow: 'Deal won', title: 'Contract signed on 2 Dec', children: 'Commission, 8% of first-year orders.' } };
export const Agent: Story = {
  args: { tone: 'agent', icon: Sparkles, eyebrow: 'Agent', title: 'The next search session runs tonight', children: 'Up to 20 companies in India, agri-food.' },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { Building2, Clock } from 'lucide-react';
import { Button } from './Button.tsx';
import { EmptyState, ErrorBox, Notice, Skeleton, SkeletonRows } from './Feedback.tsx';

const meta = { title: 'UI/Feedback', component: ErrorBox, args: { message: 'The company could not be saved.' } } satisfies Meta<typeof ErrorBox>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ErrorMessage: Story = {};
export const ErrorWithRetry: Story = { args: { onRetry: () => undefined } };
export const InfoNotice: Story = { render: () => <Notice>Nothing is sent by the system: a person approves and sends.</Notice> };
export const SuccessNotice: Story = { render: () => <Notice tone="success">Marked as sent. A follow-up is due in 4 days.</Notice> };
export const AgentNotice: Story = { render: () => <Notice tone="agent">Written by Shir's agent from the lead card.</Notice> };
export const SignalNotice: Story = { render: () => <Notice tone="signal" icon={Clock}>The follow-up is due tomorrow.</Notice> };
export const LoadingRows: Story = { render: () => <SkeletonRows rows={5} /> };
export const LoadingBlock: Story = { render: () => <Skeleton className="h-24 rounded-[10px]" /> };
export const Empty: Story = {
  render: () => <EmptyState icon={Building2} title="No companies yet" action={<Button>New company</Button>}>Add the first one or import a list.</EmptyState>,
};

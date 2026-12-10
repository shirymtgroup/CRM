import type { Meta, StoryObj } from '@storybook/react-vite';
import { Plus, Trash2 } from 'lucide-react';
import { Button, ButtonLink, IconButton } from './Button.tsx';

const meta = { title: 'UI/Button', component: Button, args: { children: 'Save' } } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};
export const Secondary: Story = { args: { variant: 'secondary' } };
export const Ghost: Story = { args: { variant: 'ghost' } };
export const Success: Story = { args: { variant: 'success', children: 'Approve' } };
export const Danger: Story = { args: { variant: 'danger', children: 'Delete' } };
export const Small: Story = { args: { size: 'sm' } };
export const Large: Story = { args: { size: 'lg', children: 'Approve and open' } };
export const SolidDanger: Story = { args: { variant: 'danger', solid: true, children: 'Delete' } };
export const WithShortcut: Story = { args: { variant: 'success', kbd: 'A', children: 'Accept' } };
export const WithIcon: Story = { args: { icon: Plus, children: 'New company' } };
export const Loading: Story = { args: { loading: true, loadingLabel: 'Saving…' } };
export const Disabled: Story = { args: { disabled: true } };
export const DisabledWithReason: Story = { args: { disabled: true, disabledReason: 'Pick a contact first' } };
export const IconOnly: Story = { render: () => <IconButton icon={Trash2} label="Delete" /> };
export const AsLink: Story = { render: () => <ButtonLink to="/companies?new=1" variant="primary" icon={Plus}>New company</ButtonLink> };

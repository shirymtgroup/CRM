import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './Button.tsx';
import { useToast, type ToastOptions } from './Toast.tsx';

function Demo(options: ToastOptions) {
  const toast = useToast();
  return <Button variant="secondary" offlineOk onClick={() => toast(options)}>Show toast</Button>;
}

const meta = { title: 'UI/Toast', component: Demo, args: { title: 'Saved' } } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Success: Story = {};
export const ErrorToast: Story = { args: { tone: 'error', title: 'Could not save', body: 'Check the connection and try again.' } };
export const Info: Story = { args: { tone: 'info', title: 'A new lead card arrived' } };
export const WithUndo: Story = { args: { title: 'Task done', action: { label: 'Undo', onClick: () => undefined }, duration: 6000 } };

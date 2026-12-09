import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './Button.tsx';
import { useConfirm, usePrompt } from './Confirm.tsx';
import { Dialog, type DialogProps } from './Dialog.tsx';

function Demo({ variant, startOpen = true }: Pick<DialogProps, 'variant'> & { startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <Button variant="secondary" offlineOk onClick={() => setOpen(true)}>Open</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Schedule a meeting"
        description="The meeting is added to the company's timeline."
        variant={variant}
        footer={<Button onClick={() => setOpen(false)}>Schedule</Button>}
      >
        <p>Dialog body</p>
      </Dialog>
    </>
  );
}

function AskDemo() {
  const confirm = useConfirm();
  const prompt = usePrompt();
  const [answer, setAnswer] = useState('—');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="danger"
        offlineOk
        onClick={() => { void confirm({ title: 'Delete the contact?', body: 'This cannot be undone.', confirmLabel: 'Delete', tone: 'danger' }).then((yes) => setAnswer(String(yes))); }}
      >
        Confirm
      </Button>
      <Button
        variant="secondary"
        onClick={() => { void prompt({ title: 'Opt out', label: 'Reason', confirmLabel: 'Opt out', minLength: 3, invalidReason: 'Write a reason' }).then((text) => setAnswer(text ?? 'cancelled')); }}
      >
        Prompt
      </Button>
      <output>Answer: {answer}</output>
    </div>
  );
}

const meta = { title: 'UI/Dialog', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Modal: Story = {};
export const Sheet: Story = { args: { variant: 'sheet' } };
export const Closed: Story = { args: { startOpen: false } };
export const ConfirmAndPrompt: Story = { render: () => <AskDemo /> };

import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ListTodo, Mail, MessageCircle, Phone, StickyNote } from 'lucide-react';
import { Badge } from './Badge.tsx';
import { Composer, type ComposerMode } from './Composer.tsx';

type Mode = 'note' | 'call' | 'email' | 'whatsapp' | 'task';
const MODES: ComposerMode<Mode>[] = [
  { key: 'note', label: 'Note', icon: StickyNote },
  { key: 'call', label: 'Call', icon: Phone },
  { key: 'email', label: 'Email', icon: Mail },
  { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { key: 'task', label: 'Task', icon: ListTodo },
];

function Demo({ start = '', busy = false }: { start?: string; busy?: boolean }) {
  const [mode, setMode] = useState<Mode>('note');
  const [value, setValue] = useState(start);
  return (
    <Composer
      modes={MODES}
      mode={mode}
      onModeChange={setMode}
      value={value}
      onChange={setValue}
      placeholder="Write a note, log a call…"
      onSubmit={() => setValue('')}
      submitLabel="Save"
      busy={busy}
      label="Add to the timeline"
      chips={<><Badge>Dana Levi</Badge><Badge>Now</Badge></>}
    />
  );
}

const meta = { title: 'UI/Composer', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};
export const WithText: Story = { args: { start: 'Dana asked for a one-page summary by Thursday.' } };
export const Saving: Story = { args: { start: 'Dana asked for a one-page summary by Thursday.', busy: true } };

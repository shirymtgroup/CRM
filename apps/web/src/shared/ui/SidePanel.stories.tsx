import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Maximize2 } from 'lucide-react';
import { Button, IconButton } from './Button.tsx';
import { SidePanel } from './SidePanel.tsx';

function Demo({ startOpen = true, withFooter = true }: { startOpen?: boolean; withFooter?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="relative h-[420px] overflow-hidden rounded-card border border-line bg-surface p-4">
      <Button variant="secondary" offlineOk onClick={() => setOpen(true)}>Quick view</Button>
      <SidePanel
        open={open}
        onClose={() => setOpen(false)}
        title="Negev Irrigation Systems"
        actions={<IconButton icon={Maximize2} label="Open the full page" />}
        footer={withFooter ? <><Button>Approve the first approach</Button><Button variant="secondary" offlineOk onClick={() => setOpen(false)}>Close</Button></> : undefined}
      >
        <p className="text-sm text-muted">Looking for a distributor in Maharashtra. Next step: approve the first approach to Dana Levi.</p>
      </SidePanel>
    </div>
  );
}

const meta = { title: 'UI/SidePanel', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};
export const WithoutFooter: Story = { args: { withFooter: false } };
export const Closed: Story = { args: { startOpen: false } };

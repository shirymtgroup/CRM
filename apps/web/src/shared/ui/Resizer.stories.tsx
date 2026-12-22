import { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ResizeHandle, paneWidthStyle, usePaneWidth } from './Resizer.tsx';

function Demo({ edge = 'end' }: { edge?: 'start' | 'end' }) {
  const ref = useRef<HTMLElement>(null);
  const pane = usePaneWidth({ key: `story-${edge}`, min: 160, max: 420 });
  return (
    <div className={`flex h-48 rounded-card border border-line bg-surface ${edge === 'start' ? 'flex-row-reverse' : ''}`}>
      <aside ref={ref} style={paneWidthStyle('--pane', pane.width)} className="relative w-[var(--pane,240px)] shrink-0 border-e border-line p-4 text-sm">
        Drag the edge, or focus it and use the arrow keys. Enter goes back to the default.
        <ResizeHandle pane={pane} paneRef={ref} edge={edge} />
      </aside>
      <p className="p-4 text-sm text-muted">The rest of the screen.</p>
    </div>
  );
}

const meta = { title: 'UI/ResizeHandle', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ListAtTheStart: Story = {};
export const PanelAtTheEnd: Story = { args: { edge: 'start' } };

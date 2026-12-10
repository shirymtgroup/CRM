import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from './Badge.tsx';
import { Button } from './Button.tsx';
import { Kbd } from './Kbd.tsx';
import { DecisionBar, QueueItem, QueueList, SplitView } from './SplitView.tsx';

const CARDS = [
  { id: 'c1', name: 'Negev Irrigation Systems', summary: 'Looking for a distributor in Maharashtra; posted a job for an India sales lead last week.', market: 'India', score: 82 },
  { id: 'c2', name: 'Galil Food Tech', summary: 'Signed an MOU with a Japanese retailer and exhibits at Foodex in March.', market: 'Japan', score: 74 },
  { id: 'c3', name: 'Carmel Sensors', summary: 'Opened a Bangalore office. No named decision maker yet.', market: 'India', score: 61 },
];

function Demo({ startOpen = false }: { startOpen?: boolean }) {
  const [selected, setSelected] = useState('c1');
  const [detailOpen, setDetailOpen] = useState(startOpen);
  const card = CARDS.find((item) => item.id === selected) ?? CARDS[0];
  return (
    <div className="h-[420px] overflow-hidden rounded-card border border-line bg-surface">
      <SplitView
        detailOpen={detailOpen}
        onBack={() => setDetailOpen(false)}
        backLabel="Back to the list"
        master={(
          <QueueList label="Lead cards to review" selectedKey={selected} onSelect={(key) => { setSelected(key); setDetailOpen(true); }}>
            {CARDS.map((item, index) => (
              <QueueItem
                key={item.id}
                itemKey={item.id}
                title={item.name}
                summary={item.summary}
                unread={index === 1}
                end={<span className="tabular font-semibold text-fg">{item.score}</span>}
                meta={<><Badge>{item.market}</Badge><span>Found 2 days ago</span></>}
              />
            ))}
          </QueueList>
        )}
        detail={(
          <>
            <div className="p-6">
              <h2 className="text-2xl font-bold">{card?.name}</h2>
              <p className="mt-2 text-md text-muted">{card?.summary}</p>
            </div>
            <DecisionBar label="Decide on this lead card" hint={<><Kbd keys="J" /><Kbd keys="K" />move</>}>
              <Button variant="success" kbd="A">Accept</Button>
              <Button variant="secondary" kbd="V">Verify</Button>
              <Button variant="secondary" kbd="D">Defer</Button>
              <Button variant="danger" kbd="R">Reject</Button>
            </DecisionBar>
          </>
        )}
      />
    </div>
  );
}

const meta = { title: 'UI/SplitView', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Queue: Story = {};
export const DetailOpenOnPhone: Story = { args: { startOpen: true } };

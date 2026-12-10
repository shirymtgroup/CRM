import type { Meta, StoryObj } from '@storybook/react-vite';
import { Clock, Send } from 'lucide-react';
import { Badge } from './Badge.tsx';
import { Board, BoardCard, BoardColumn } from './Board.tsx';

function Demo() {
  return (
    <div className="rounded-card border border-line bg-surface">
      <Board label="Lead flow board">
        <BoardColumn title="Outreach" count={2} hint="First approach and follow-ups" emptyLabel="None">
          <BoardCard to="/leads/l1" title="Negev Irrigation Systems" meta="India · 3 days at this step" end={<Badge tone="success">A</Badge>} next={<><Send aria-hidden="true" size={13} />Approve the first approach</>} needsYou />
          <BoardCard to="/leads/l2" title="Galil Food Tech" meta="Japan · 8 days at this step" end={<Badge tone="info">B</Badge>} next={<><Clock aria-hidden="true" size={13} />Waiting for a reply · 12 Dec</>} />
        </BoardColumn>
        <BoardColumn title="Call" count={0} empty emptyLabel="None" />
        <BoardColumn title="Meeting" count={1} emptyLabel="None">
          <BoardCard onClick={() => undefined} title="Carmel Sensors" meta="India · 1 day at this step" />
        </BoardColumn>
      </Board>
    </div>
  );
}

const meta = { title: 'UI/Board', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Columns: Story = {};

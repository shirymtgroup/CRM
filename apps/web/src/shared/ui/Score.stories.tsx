import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScoreParts, ScoreRing, TierBadge } from './Score.tsx';

const PARTS = [
  { key: 'subsector', label: 'Subsector fit', points: 25, max: 30 },
  { key: 'trigger', label: 'Current initiative', points: 20, max: 25 },
  { key: 'decision_maker', label: 'Decision maker', points: 12, max: 15 },
  { key: 'service', label: 'Service fit', points: 15, max: 15 },
  { key: 'evidence', label: 'Evidence', points: 0, max: 15 },
];

const meta = { title: 'UI/Score', component: ScoreRing, args: { score: 82, label: 'Score 82 of 100' } } satisfies Meta<typeof ScoreRing>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ring: Story = {};
export const SmallRing: Story = { args: { size: 36, score: 47, label: 'Score 47 of 100' } };
export const Tiers: Story = {
  render: () => <div className="flex gap-2"><TierBadge tier="A" label="Tier A" /><TierBadge tier="B" label="Tier B" /><TierBadge tier="C" label="Tier C" /></div>,
};
export const Parts: Story = { render: () => <div className="max-w-xs"><ScoreParts parts={PARTS} /></div> };
export const Together: Story = {
  render: () => (
    <div className="flex max-w-sm items-start gap-4">
      <ScoreRing score={72} label="Score 72 of 100" />
      <div className="flex-1"><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><TierBadge tier="B" label="Tier B" />Negev Foods</div><ScoreParts parts={PARTS} /></div>
    </div>
  ),
};

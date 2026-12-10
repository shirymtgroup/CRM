import type { Meta, StoryObj } from '@storybook/react-vite';
import { StepTracker, type StepState, type TrackerStep } from './StepTracker.tsx';

const STATE_LABELS: Record<StepState, string> = { done: 'Done', current: 'Current step', todo: 'Not reached', skipped: 'Skipped', lost: 'Lost here' };

const LEAD_FLOW: TrackerStep[] = [
  { key: 'accepted', label: 'Accepted', state: 'done' },
  { key: 'contact', label: 'Contact found', state: 'done' },
  { key: 'draft', label: 'Draft approved', state: 'skipped' },
  { key: 'sent', label: 'First approach sent', state: 'current' },
  { key: 'reply', label: 'Reply', state: 'todo' },
  { key: 'meeting', label: 'Meeting', state: 'todo' },
  { key: 'proposal', label: 'Proposal', state: 'todo' },
  { key: 'deal', label: 'Deal', state: 'todo' },
];

const DEAL_STAGES: TrackerStep[] = [
  { key: 'research', label: 'Research', state: 'done', detail: '12 Nov' },
  { key: 'outreach', label: 'Outreach', state: 'done', detail: '19 Nov' },
  { key: 'call', label: 'Call', state: 'current', detail: '3 Dec' },
  { key: 'meeting', label: 'Meeting', state: 'todo' },
  { key: 'proposal', label: 'Proposal', state: 'todo' },
  { key: 'contract', label: 'Contract', state: 'todo' },
];

const meta = { title: 'UI/StepTracker', component: StepTracker, args: { steps: LEAD_FLOW, label: 'Lead flow', stateLabels: STATE_LABELS } } satisfies Meta<typeof StepTracker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Pills: Story = {};
export const PillsLost: Story = {
  args: { steps: LEAD_FLOW.map((step) => (step.key === 'sent' ? { ...step, state: 'lost' } : step)) },
};
export const Stages: Story = { args: { variant: 'stages', steps: DEAL_STAGES, label: 'Deal stages' } };
export const StagesAsButtons: Story = { args: { variant: 'stages', steps: DEAL_STAGES, label: 'Deal stages', onStepClick: () => undefined } };

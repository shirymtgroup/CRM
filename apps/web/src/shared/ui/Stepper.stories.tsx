import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stepper } from './Stepper.tsx';

const STEPS = ['Research', 'Outreach', 'Call', 'Meeting', 'Proposal', 'Contract'].map((label) => ({ key: label, label }));

const meta = { title: 'UI/Stepper', component: Stepper, args: { steps: STEPS, label: 'Deal stages', current: 2 } } satisfies Meta<typeof Stepper>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InProgress: Story = {};
export const FirstStep: Story = { args: { current: 0 } };
export const AllDone: Story = { args: { current: STEPS.length } };

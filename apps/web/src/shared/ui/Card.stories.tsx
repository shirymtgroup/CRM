import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './Button.tsx';
import { Card, DefinitionList, PageHeader } from './Card.tsx';

const meta = { title: 'UI/Card', component: Card, args: { children: 'Card body' } } satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};
export const WithTitleAndActions: Story = { args: { title: 'Details', actions: <Button variant="secondary" size="sm">Edit</Button> } };
export const SignalAccent: Story = { args: { title: 'Needs you', accent: 'signal' } };
export const SuccessAccent: Story = { args: { title: 'Won', accent: 'success' } };
export const Header: Story = {
  render: () => <PageHeader eyebrow="Clients" title="Negev Irrigation" subtitle="Agri-tech · Israel" actions={<Button>New deal</Button>} />,
};
export const Definitions: Story = {
  render: () => <Card title="Details"><DefinitionList items={[['Industry', 'Agri-tech'], ['Country', 'ישראל'], ['Employees', 120], ['Website', null]]} /></Card>,
};
export const DefinitionsStacked: Story = {
  render: () => <DefinitionList stacked items={[['Owner', 'Shir'], ['Stage', 'Meeting']]} />,
};

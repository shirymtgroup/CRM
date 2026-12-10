import type { Meta, StoryObj } from '@storybook/react-vite';
import { Plus } from 'lucide-react';
import { Button } from './Button.tsx';
import { DefinitionList } from './Card.tsx';
import { PageBody, PageHeader, RecordLayout, Section } from './Page.tsx';

// Without the shell around it, the header renders in place: the stories show it that way.
const meta = { title: 'UI/Page', component: PageHeader, args: { title: 'Companies' } } satisfies Meta<typeof PageHeader>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Header: Story = {};
export const HeaderWithActions: Story = { args: { subtitle: '35 companies', actions: <Button icon={Plus} kbd="N">New company</Button> } };
export const RecordHeader: Story = {
  args: { title: 'Negev Irrigation', breadcrumb: [{ label: 'Companies', to: '/companies' }], actions: <Button variant="secondary">Schedule a meeting</Button> },
};
export const Record: Story = {
  render: () => (
    <PageBody layout="flush">
      <RecordLayout railLabel="Details" rail={<Section title="Properties"><DefinitionList items={[['Sector', 'Agri-tech'], ['Country', 'ישראל'], ['Employees', 120]]} /></Section>}>
        <h2 className="tight text-2xl font-bold">Negev Irrigation</h2>
        <Section title="Activity" actions={<Button variant="ghost" size="sm">Show all</Button>}><p className="text-sm text-muted">Call with Dana, 3 Dec.</p></Section>
      </RecordLayout>
    </PageBody>
  ),
};

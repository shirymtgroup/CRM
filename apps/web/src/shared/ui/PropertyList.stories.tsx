import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from './Badge.tsx';
import { InlineEdit } from './InlineEdit.tsx';
import { PropertyList } from './PropertyList.tsx';

const save = () => Promise.resolve();

const meta = {
  title: 'UI/PropertyList',
  component: PropertyList,
  args: {
    items: [
      { key: 'country', label: 'Country', value: 'ישראל' },
      { key: 'employees', label: 'Employees', value: 120 },
      { key: 'website', label: 'Website', value: null },
      { key: 'market', label: 'Market', value: <Badge tone="info">India</Badge> },
    ],
  },
  decorators: [(Story) => <div className="max-w-sm"><Story /></div>],
} satisfies Meta<typeof PropertyList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReadOnly: Story = {};
export const Editable: Story = {
  args: {
    items: [
      { key: 'name', label: 'Name', value: <InlineEdit value="Negev Foods Ltd" label="Name" placeholder="Add" onSave={save} /> },
      { key: 'email', label: 'E-mail', value: <InlineEdit value="info@negev-foods.example" type="email" label="E-mail" placeholder="Add" onSave={save} /> },
      { key: 'phone', label: 'Phone', value: <InlineEdit value={null} label="Phone" placeholder="Add" onSave={save} /> },
      { key: 'origin', label: 'Origin', value: 'Research' },
    ],
  },
};

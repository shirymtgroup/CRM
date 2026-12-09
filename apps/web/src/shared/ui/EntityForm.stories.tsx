import type { Meta, StoryObj } from '@storybook/react-vite';
import { EntityForm, type Field } from './EntityForm.tsx';

const FIELDS: Field<'name' | 'country' | 'website' | 'employee_count' | 'is_client' | 'next_contact' | 'notes'>[] = [
  { name: 'name', label: 'Name', type: 'text', required: true },
  { name: 'country', label: 'Country', type: 'select', required: true, options: [{ value: 'Israel', label: 'Israel' }, { value: 'India', label: 'India' }] },
  { name: 'website', label: 'Website', type: 'url', advanced: true, help: 'The full address, with https://' },
  { name: 'employee_count', label: 'Employees', type: 'number', advanced: true, info: 'Used for the size band when revenue is unknown.' },
  { name: 'next_contact', label: 'Next contact', type: 'datetime' },
  { name: 'is_client', label: 'Active client', type: 'checkbox' },
  { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
];

const meta = { title: 'UI/EntityForm' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const NewRow: Story = {
  render: () => <EntityForm fields={FIELDS} initial={{ country: 'Israel' }} onSubmit={() => Promise.resolve()} onCancel={() => undefined} />,
};
export const EditingWithDetails: Story = {
  render: () => <EntityForm fields={FIELDS} initial={{ name: 'Negev Irrigation', country: 'Israel', website: 'https://example.com', is_client: true }} onSubmit={() => Promise.resolve()} submitLabel="Update" />,
};
export const SaveFails: Story = {
  render: () => <EntityForm fields={FIELDS} initial={{ name: 'Negev Irrigation', country: 'Israel' }} columns={1} onSubmit={() => Promise.reject(new Error('name is already used by another company'))} />,
};

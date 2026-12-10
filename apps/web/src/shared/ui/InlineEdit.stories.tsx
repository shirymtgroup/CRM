import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { InlineEdit, type InlineEditType } from './InlineEdit.tsx';

const OPTIONS = [{ value: 'india', label: 'India' }, { value: 'japan', label: 'Japan' }, { value: 'china', label: 'China' }];

function Demo({ start, type = 'text', readOnly = false, refuse = false }: { start: string | null; type?: InlineEditType; readOnly?: boolean; refuse?: boolean }) {
  const [value, setValue] = useState(start);
  const [error, setError] = useState('');
  return (
    <div className="max-w-xs">
      <InlineEdit
        value={value}
        label="Value"
        type={type}
        options={type === 'select' ? OPTIONS : undefined}
        placeholder="Add"
        readOnly={readOnly}
        onError={setError}
        onSave={(next) => {
          if (refuse) return Promise.reject(new Error('permission denied'));
          setValue(next);
          return Promise.resolve();
        }}
      />
      {error && <p className="mt-1 text-xs text-danger-fg">{error}</p>}
    </div>
  );
}

const meta = { title: 'UI/InlineEdit', component: Demo, args: { start: 'Negev Foods Ltd' } } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Text: Story = {};
export const Empty: Story = { args: { start: null } };
export const Email: Story = { args: { start: 'dana@negev-foods.example', type: 'email' } };
export const SelectField: Story = { args: { start: 'india', type: 'select' } };
export const DateField: Story = { args: { start: '2026-12-14', type: 'date' } };
export const LongText: Story = { args: { start: 'Exports dates and date syrup to Europe; looking for a distributor in India.', type: 'textarea' } };
export const ReadOnly: Story = { args: { readOnly: true } };
export const ReadOnlyEmpty: Story = { args: { start: null, readOnly: true } };
export const RefusedSave: Story = { args: { refuse: true } };

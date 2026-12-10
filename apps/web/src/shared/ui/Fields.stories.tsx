import type { Meta, StoryObj } from '@storybook/react-vite';
import { Checkbox, FieldLabel, Select, TextInput, Textarea } from './Fields.tsx';

const meta = { title: 'UI/Fields', component: TextInput, args: { placeholder: 'Company name', 'aria-label': 'Company name' } } satisfies Meta<typeof TextInput>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Text: Story = {};
export const Invalid: Story = { args: { invalid: true, defaultValue: 'x' } };
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Negev Foods' } };
export const SelectField: Story = {
  render: () => <Select aria-label="Market" defaultValue="india"><option value="india">India</option><option value="japan">Japan</option></Select>,
};
export const LongText: Story = { render: () => <Textarea aria-label="Note" placeholder="Write a note…" /> };
export const Check: Story = {
  render: () => <label htmlFor="story-mine" className="flex items-center gap-2 text-sm"><Checkbox id="story-mine" defaultChecked />Only cards that need me</label>,
};
export const Labelled: Story = {
  render: () => (
    <div className="grid max-w-md gap-4">
      <FieldLabel label="Company name" htmlFor="story-name" required requiredLabel="required" hint="As it appears on the company's site.">
        <TextInput id="story-name" aria-describedby="story-name-hint" />
      </FieldLabel>
      <FieldLabel label="E-mail" htmlFor="story-email" error="This is not an e-mail address.">
        <TextInput id="story-email" type="email" dir="ltr" invalid defaultValue="dana@" aria-describedby="story-email-hint" />
      </FieldLabel>
    </div>
  ),
};

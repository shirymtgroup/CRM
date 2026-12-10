import type { Meta, StoryObj } from '@storybook/react-vite';
import { Archive, Ellipsis, Pencil, Trash2, UserPlus } from 'lucide-react';
import { buttonClasses } from './Button.tsx';
import { Menu, type MenuItem } from './Menu.tsx';

const ITEMS: MenuItem[] = [
  { key: 'edit', label: 'Edit company', icon: Pencil, onSelect: () => undefined },
  { key: 'contact', label: 'Add a contact', icon: UserPlus, onSelect: () => undefined },
  { key: 'archive', label: 'Archive', icon: Archive, disabled: true, onSelect: () => undefined },
  { key: 'delete', label: 'Delete', icon: Trash2, danger: true, onSelect: () => undefined },
];

const meta = { title: 'UI/Menu', component: Menu, args: { label: 'More actions', items: ITEMS }, decorators: [(Story) => <div className="min-h-56"><Story /></div>] } satisfies Meta<typeof Menu>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const AlignedToEnd: Story = { args: { align: 'end' }, decorators: [(Story) => <div className="flex justify-end"><Story /></div>] };
export const CustomTrigger: Story = {
  args: {
    trigger: (props) => (
      <button type="button" {...props} aria-label="More actions" className={`${buttonClasses({ variant: 'ghost' })} !px-0 w-10 md:w-8`}>
        <Ellipsis aria-hidden="true" size={16} />
      </button>
    ),
  },
};

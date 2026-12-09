import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from './Badge.tsx';
import { Table, type Column } from './Table.tsx';

interface Company {
  id: string;
  name: string;
  industry: string | null;
  employees: number | null;
  isClient: boolean;
}

const COLUMNS: Column<Company>[] = [
  { key: 'name', label: 'Name' },
  { key: 'industry', label: 'Industry' },
  { key: 'employees', label: 'Employees', numeric: true },
  { key: 'kind', label: 'Kind', render: (row) => <Badge tone={row.isClient ? 'success' : 'neutral'}>{row.isClient ? 'Client' : 'Prospect'}</Badge> },
];
const ROWS: Company[] = [
  { id: '1', name: 'Negev Irrigation', industry: 'Agri-tech', employees: 120, isClient: true },
  { id: '2', name: 'גליל מזון', industry: null, employees: null, isClient: false },
];

const meta = { title: 'UI/Table' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithRows: Story = { render: () => <Table caption="Companies" columns={COLUMNS} rows={ROWS} /> };
export const Empty: Story = { render: () => <Table caption="Companies" columns={COLUMNS} rows={[]} empty="No companies match the search" /> };

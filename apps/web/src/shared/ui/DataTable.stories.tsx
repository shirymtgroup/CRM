import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Eye, Pencil } from 'lucide-react';
import { Badge } from './Badge.tsx';
import { IconButton } from './Button.tsx';
import { DataTable, type DataColumn, type DataSort } from './DataTable.tsx';

interface Lead { id: string; company: string; market: string; step: string; next: string; score: number | null }

const LEADS: Lead[] = [
  { id: 'l1', company: 'Negev Irrigation Systems', market: 'India', step: 'Outreach', next: 'Approve the first approach', score: 82 },
  { id: 'l2', company: 'Galil Food Tech', market: 'Japan', step: 'Outreach', next: 'Follow up by phone', score: 74 },
  { id: 'l3', company: 'Carmel Sensors', market: 'India', step: 'Meeting', next: 'Summarize the meeting', score: 68 },
  { id: 'l4', company: 'Arava Solar', market: 'Vietnam', step: 'Meeting', next: 'Waiting for their reply', score: null },
];

const COLUMNS: DataColumn<Lead>[] = [
  { key: 'company', label: 'Company', sortable: true, render: (row) => <span className="font-semibold">{row.company}</span> },
  { key: 'market', label: 'Market', priority: 2, width: '120px', render: (row) => <Badge>{row.market}</Badge> },
  { key: 'next', label: 'Next step', priority: 2 },
  { key: 'score', label: 'Score', numeric: true, sortable: true, width: '90px' },
];

function Demo({ grouped = false, loading = false, error, rows = LEADS }: { grouped?: boolean; loading?: boolean; error?: string; rows?: Lead[] }) {
  const [sort, setSort] = useState<DataSort>({ key: 'score', direction: 'desc' });
  const [selected, setSelected] = useState<string | null>('l2');
  const sorted = [...rows].sort((a, b) => {
    const order = sort.key === 'company' ? a.company.localeCompare(b.company) : (a.score ?? 0) - (b.score ?? 0);
    return sort.direction === 'asc' ? order : -order;
  });
  return (
    <div className="rounded-card border border-line bg-surface">
      <DataTable
        caption="Lead cards"
        columns={COLUMNS}
        rows={grouped ? rows : sorted}
        sort={sort}
        onSort={(key) => setSort((previous) => ({ key, direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc' }))}
        groupBy={grouped ? (row) => row.step : undefined}
        groupLabel={(group, groupRows) => `${group} · ${groupRows.length}`}
        selectedKey={selected}
        onRowClick={(row) => setSelected(row.id)}
        rowActions={(row) => (
          <>
            <IconButton icon={Eye} label={`Quick view of ${row.company}`} size="sm" />
            <IconButton icon={Pencil} label={`Edit ${row.company}`} size="sm" />
          </>
        )}
        actionsLabel="Actions"
        empty="No lead cards match these filters"
        loading={loading}
        error={error}
        onRetry={() => undefined}
      />
    </div>
  );
}

const meta = { title: 'UI/DataTable', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Sortable: Story = {};
export const Grouped: Story = { args: { grouped: true } };
export const Loading: Story = { args: { loading: true } };
export const Empty: Story = { args: { rows: [] } };
export const Failed: Story = { args: { error: 'permission denied for table lead_cards' } };

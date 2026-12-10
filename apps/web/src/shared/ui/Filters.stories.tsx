import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './Button.tsx';
import { FilterBar, FilterChip, SearchField } from './Filters.tsx';

const MARKETS = [{ key: 'india', label: 'India' }, { key: 'japan', label: 'Japan' }, { key: 'china', label: 'China' }];

function Demo({ startMarket }: { startMarket?: string }) {
  const [query, setQuery] = useState('');
  const [market, setMarket] = useState<string | undefined>(startMarket);
  const [mine, setMine] = useState(false);
  return (
    <div className="min-h-48 rounded-card border border-line bg-surface">
      <FilterBar end={<Button variant="secondary" size="sm" offlineOk>Columns</Button>}>
        <SearchField label="Search companies" value={query} onChange={setQuery} />
        <FilterChip
          label="Market"
          value={MARKETS.find((option) => option.key === market)?.label}
          options={MARKETS}
          onSelect={setMarket}
          onClear={() => setMarket(undefined)}
          clearLabel="Clear market"
        />
        <FilterChip label="Owner" value={mine ? 'Me' : undefined} onClick={() => setMine(true)} onClear={() => setMine(false)} clearLabel="Clear owner" />
        <FilterChip label="Tier" />
      </FilterBar>
    </div>
  );
}

const meta = { title: 'UI/Filters', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unset: Story = {};
export const WithValue: Story = { args: { startMarket: 'india' } };

import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { pipelineLeadsQuery } from '../api.ts';
import { PipelineReport } from './PipelineReport.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'person-1', email: 'shir@example.com', display_name: 'Shir' }) }));

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const row = (id: number, extra: Record<string, unknown> = {}) => ({
  id, business_need: 'A distributor in India', status: 'open', stage: 'approach', owner_id: 'person-2', target_country: 'India', deal_model: 'retainer', expected_value_usd: 10_000,
  actual_revenue_usd: 0, created_at: daysAgo(40), decided_at: daysAgo(30), closed_at: null, last_activity_at: daysAgo(1), owner: { display_name: 'Dana Mizrahi' },
  company: { name: `Company ${id}`, kind: 'company', industry: 'Water', excluded: [] }, ...extra,
});

describe('pipelineLeadsQuery', () => {
  it('reads open, won and lost leads, without the open ones of excluded companies', async () => {
    const excluded = { name: 'Barred', industry: 'Water', excluded: [{ id: 1, kind: 'company' }] };
    const { leads } = answerTables({ leads: ok([row(1), row(2, { company: excluded }), row(3, { company: excluded, status: 'lost', closed_at: daysAgo(3) })]) });
    expect((await runQuery(pipelineLeadsQuery())).map((lead) => lead.id)).toEqual([1, 3]);
    expect(leads[0]?.calls).toContainEqual(['in', 'status', ['open', 'won', 'lost']]);
    expect(leads[0]?.argsOf('range')).toEqual([0, 999]);
  });
});

describe('PipelineReport', () => {
  it('shows the open value, says why there is no win rate yet, and what won leads brought in', async () => {
    answerTables({ leads: ok([row(1), row(2, { expected_value_usd: 25_000, stage: 'quote' }), row(3, { status: 'won', closed_at: daysAgo(1), actual_revenue_usd: 8_000 })]), settings: ok([]) });
    renderWithProviders(<PipelineReport />);
    expect(await screen.findByRole('link', { name: /Open now.*2 leads/ })).toHaveAttribute('href', '/flow?needs=all');
    expect(screen.getByText('Shown from 10 closed leads; 1 so far')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Open value by stage' })).getByText('US$25,000 · 1 lead')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Won by month' })).getByText('US$8,000 · 1 client')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Gone quiet/ })).not.toBeInTheDocument();
  });

  it('R-CO-26: counts the leads of funds only, and splits companies from funds', async () => {
    const user = userEvent.setup();
    const fund = { name: 'Gilboa Ventures', kind: 'fund', industry: 'VC', excluded: [] };
    answerTables({ leads: ok([row(1), row(2), row(3, { company: fund })]), settings: ok([]) });
    renderWithProviders(<PipelineReport />);
    expect(await screen.findByRole('link', { name: /Open now.*3 leads/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Type' }));
    expect(within(screen.getByRole('table', { name: 'Where the business comes from' })).getByText('Fund')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Funds' }));
    expect(screen.getByRole('link', { name: /Open now.*1 lead/ })).toBeInTheDocument();
  });

  it('lists the quiet leads by value, with a way into each', async () => {
    answerTables({ leads: ok([row(1, { last_activity_at: daysAgo(20) }), row(2, { last_activity_at: daysAgo(30), expected_value_usd: 90_000 }), row(3)]), settings: ok([]) });
    renderWithProviders(<PipelineReport />);
    const links = within(await screen.findByRole('list', { name: 'Gone quiet' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/leads/2', '/leads/1']);
    expect(links[0]).toHaveTextContent('30 days');
  });

  it('splits by owner, and offers the way to a first lead when the person has none', async () => {
    const user = userEvent.setup();
    answerTables({ leads: ok([row(1), row(2, { owner_id: null, owner: null })]), settings: ok([]) });
    renderWithProviders(<PipelineReport />);
    await user.click(await screen.findByRole('radio', { name: 'Owner' }));
    const table = within(screen.getByRole('table', { name: 'Where the business comes from' }));
    expect(table.getByRole('row', { name: /Dana Mizrahi/ })).toBeInTheDocument();
    expect(table.getByRole('row', { name: /No owner/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(screen.getByText('No leads in the flow yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Review' })).toHaveAttribute('href', '/review');
  });

  it('shows why the leads could not be read', async () => {
    answerTables({ leads: failed('permission denied for table leads'), settings: ok([]) });
    renderWithProviders(<PipelineReport />);
    expect(await screen.findByText('permission denied for table leads')).toBeInTheDocument();
  });
});

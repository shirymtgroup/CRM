import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { SETTINGS, answerRpc, optionRow, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { LeadOutreach, WriteFirstApproach } from './LeadOutreach.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const OPEN = { id: 12, status: 'open', company_name: 'AquaPure Systems' };
const draft = (extra: Record<string, unknown>) => ({
  id: 31, kind: 'first_approach', channel: 'email', status: 'sent', subject: 'Water in India', content: 'Dear Noa', created_at: '2026-12-01T08:00:00+00:00',
  reviewed_at: '2026-12-01T09:00:00+00:00', review_note: null, sent_at: '2026-12-01T10:00:00+00:00', via_agent: false, contact: { id: 70, full_name: 'Noa Levi' }, ...extra,
});

describe('LeadOutreach', () => {
  it("lists the lead's drafts with where each stands, each opening in Outreach", async () => {
    const { drafts } = answerTables({ drafts: ok([
      draft({ id: 32, kind: 'approach_followup', status: 'pending', subject: null, content: 'Following up\nMore', sent_at: null, reviewed_at: null, via_agent: true }),
      draft({}),
    ]) });
    renderWithProviders(<LeadOutreach lead={OPEN} />);
    const list = await screen.findByRole('list', { name: 'Outreach' });
    const rows = within(list).getAllByRole('link');
    expect(rows[0]).toHaveAttribute('href', '/outreach?view=approve&draft=32');
    expect(rows[0]).toHaveTextContent('Following up');
    expect(rows[0]).toHaveTextContent('To approve');
    expect(rows[0]).toHaveTextContent('Agent');
    expect(rows[1]).toHaveAttribute('href', '/outreach?view=sent&draft=31');
    expect(rows[1]).toHaveTextContent('Water in India');
    expect(rows[1]).toHaveTextContent('To Noa Levi');
    expect(drafts[0]?.calls).toContainEqual(['eq', 'lead_id', 12]);
    expect(screen.getByRole('button', { name: 'Write first approach' })).toBeInTheDocument();
  });

  it('says when nothing was written, and offers no button on a closed lead', async () => {
    answerTables({ drafts: ok([]) });
    renderWithProviders(<LeadOutreach lead={{ ...OPEN, status: 'lost' }} />);
    expect(await screen.findByText('Nothing was written to this lead.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Write first approach' })).not.toBeInTheDocument();
  });

  it('shows a failed read', async () => {
    answerTables({ drafts: failed('permission denied for table drafts') });
    renderWithProviders(<LeadOutreach lead={OPEN} />);
    expect(await screen.findByText('permission denied for table drafts')).toBeInTheDocument();
  });
});

describe('WriteFirstApproach', () => {
  it('opens the compose dialog for an open lead', async () => {
    const user = userEvent.setup();
    answerRpc({ first_approach_options: rpcOk([optionRow()]), outreach_settings: rpcOk(SETTINGS) });
    renderWithProviders(<WriteFirstApproach lead={OPEN} />);
    await user.click(screen.getByRole('button', { name: 'Write first approach' }));
    expect(await screen.findByRole('dialog', { name: 'First approach to AquaPure Systems' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is not there for a lead that is not open', () => {
    renderWithProviders(<WriteFirstApproach lead={{ ...OPEN, status: 'won' }} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

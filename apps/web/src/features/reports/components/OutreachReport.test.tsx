import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import type { OutreachReportRow } from '../api.ts';
import { OutreachReport, totalsOf } from './OutreachReport.tsx';

const row = (extra: Partial<OutreachReportRow>): OutreachReportRow => ({
  owner_id: 'u1', owner_name: 'Shir', search_template_id: 1, template_code: 'IN-WATER', approached: 10, messages_sent: 14, first_approaches_sent: 10,
  followups_sent: 4, sent_email: 9, sent_linkedin: 4, sent_whatsapp: 1, replied: 4, meetings: 2, positive: 3, negative: 1, no_answer: 5, waiting: 1, won: 1,
  close_reasons: { no_response: 3, not_relevant: 1 }, response_rate: 40, drafts_waiting: 2, drafts_rejected: 1, ...extra,
});
const ROWS = [row({}), row({ owner_id: null, owner_name: null, search_template_id: null, template_code: null, approached: 0, messages_sent: 0, first_approaches_sent: 0,
  followups_sent: 0, sent_email: 0, sent_linkedin: 0, sent_whatsapp: 0, replied: 0, meetings: 0, positive: 0, negative: 0, no_answer: 0, waiting: 0, won: 0,
  close_reasons: {}, response_rate: null, drafts_waiting: 1, drafts_rejected: 0 })];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T09:00:00+00:00'));
});
afterEach(() => vi.useRealTimers());

describe('OutreachReport', () => {
  it('reads this month and shows the tiles, the funnel and a row per owner and template', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: ROWS, error: null });
    renderWithProviders(<OutreachReport />);
    const shir = within((await screen.findByText('Shir')).closest('tr') as HTMLElement);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('outreach_report', { p_from: '2026-12-01', p_to: '2026-12-14' });
    expect(shir.getByText('IN-WATER')).toBeInTheDocument();
    expect(shir.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText('No owner')).toBeInTheDocument();
    expect(screen.getByText('No template')).toBeInTheDocument();
    expect(screen.getByText('Messages sent: 14, of them follow-ups: 4')).toBeInTheDocument();
    expect(screen.getByText('4 of 10 answered')).toBeInTheDocument();
    const funnel = within(screen.getByRole('list', { name: 'From first message to client' }));
    expect(funnel.getByText('Replied').parentElement).toHaveTextContent('4 · 40%');
    expect(screen.getByRole('list', { name: 'How the lost leads ended' })).toBeInTheDocument();
    expect(screen.getByText('1 still waits for a reply.')).toBeInTheDocument();
  });

  it('asks for another period and says when it is empty', async () => {
    const user = userEvent.setup();
    fakeSupabase.rpc.mockResolvedValue({ data: [], error: null });
    renderWithProviders(<OutreachReport />);
    expect(await screen.findByText('Nothing in this period')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show this year' }));
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('outreach_report', { p_from: '2026-01-01', p_to: '2026-12-14' });
  });

  it('R-CO-26: asks for funds only', async () => {
    const user = userEvent.setup();
    fakeSupabase.rpc.mockResolvedValue({ data: ROWS, error: null });
    renderWithProviders(<OutreachReport />);
    await user.click(await screen.findByRole('radio', { name: 'Funds' }));
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('outreach_report', { p_from: '2026-12-01', p_to: '2026-12-14', p_kind: 'fund' });
  });

  it('shows the error of a failed read', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for function outreach_report' } });
    renderWithProviders(<OutreachReport />);
    expect(await screen.findByText('permission denied for function outreach_report')).toBeInTheDocument();
  });

  it('adds the rows up', () => {
    const total = totalsOf([row({}), row({ approached: 5, close_reasons: { no_response: 2 } })]);
    expect(total.approached).toBe(15);
    expect(total.close_reasons).toEqual({ no_response: 5, not_relevant: 1 });
    expect(totalsOf([]).approached).toBe(0);
  });
});

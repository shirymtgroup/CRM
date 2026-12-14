import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { OptOutDialog } from './OptOutDialog.tsx';

const NOA = { id: 70, full_name: 'Noa Levi' };

describe('OptOutDialog', () => {
  it('explains what happens, needs a reason, then marks the person as opted out', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 70, opted_out_at: '2026-12-14T09:00:00+00:00' }, error: null });
    renderWithProviders(<OptOutDialog contact={NOA} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Noa Levi asked not to be contacted' })).toBeInTheDocument();
    expect(screen.getByText(/every draft to them that waits for approval or sending is rejected/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark as opted out' }));
    expect(screen.getByText('Write the reason')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/^Reason/), ' Replied STOP ');
    await user.click(screen.getByRole('button', { name: 'Mark as opted out' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('opt_out_contact', { p_contact_id: 70, p_reason: 'Replied STOP' }));
    expect(onClose).toHaveBeenCalled();
    expect(await screen.findByText('Noa Levi is marked as opted out')).toBeInTheDocument();
  });

  it('shows a refusal and stays open', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for function opt_out_contact' } });
    renderWithProviders(<OptOutDialog contact={NOA} onClose={onClose} />);
    await user.type(screen.getByLabelText(/^Reason/), 'Asked by phone');
    await user.click(screen.getByRole('button', { name: 'Mark as opted out' }));
    expect(await screen.findByText(/permission denied for function opt_out_contact/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows nothing without a person', () => {
    renderWithProviders(<OptOutDialog contact={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { answerRpc, queueRow, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { toQueueDraft } from '../api.ts';
import { EditDraftDialog, RejectDialog, SentTimeDialog } from './DraftDialogs.tsx';

const DRAFT = toQueueDraft(queueRow() as never);

describe('EditDraftDialog', () => {
  it('saves only what changed, and needs a text and an e-mail subject', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    answerRpc({ update_draft: rpcOk({ id: 31 }) });
    renderWithProviders(<EditDraftDialog draft={DRAFT} onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'Edit the draft to Noa Levi' });
    await user.clear(within(dialog).getByLabelText(/^Message/));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('The message cannot be empty')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Message/), 'Shorter text');
    await user.clear(within(dialog).getByLabelText(/^Subject/));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('An e-mail needs a subject')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Subject/), DRAFT.subject ?? '');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('update_draft', { p_draft_id: 31, p_content: 'Shorter text' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('closes without a call when nothing changed', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<EditDraftDialog draft={DRAFT} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClose).toHaveBeenCalled();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
  });
});

describe('RejectDialog', () => {
  it('needs a note', async () => {
    const user = userEvent.setup();
    const onReject = vi.fn();
    renderWithProviders(<RejectDialog draft={DRAFT} onClose={vi.fn()} onReject={onReject} />);
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByText('Write why it is rejected')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Why/), '  Wrong person  ');
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onReject).toHaveBeenCalledWith('Wrong person');
  });
});

describe('SentTimeDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T09:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  const renderDialog = (onConfirm = vi.fn()) => {
    renderWithProviders(<SentTimeDialog open title="Mark as sent to Noa" body="Only after you sent it." confirmLabel="Mark as sent" onClose={vi.fn()} onConfirm={onConfirm} />);
    return onConfirm;
  };

  it('means now when no time is given', async () => {
    const user = userEvent.setup();
    const onConfirm = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Mark as sent' }));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });

  it('takes an earlier time and refuses a future one', async () => {
    const user = userEvent.setup();
    const onConfirm = renderDialog();
    const when = screen.getByLabelText('When it was sent');
    await user.type(when, '2026-12-11T10:00');
    await user.click(screen.getByRole('button', { name: 'Mark as sent' }));
    expect(screen.getByText('The time cannot be in the future')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    await user.clear(when);
    await user.type(when, '2026-12-09T10:00');
    await user.click(screen.getByRole('button', { name: 'Mark as sent' }));
    expect(onConfirm).toHaveBeenCalledWith(new Date('2026-12-09T10:00').toISOString());
  });

  it('shows nothing while closed', () => {
    renderWithProviders(<SentTimeDialog open={false} title="x" body="y" confirmLabel="z" onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

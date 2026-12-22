import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { SETTINGS, answerRpc, followupRow, queueRow, refused, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { OutreachPage, nextKeyAfter } from './OutreachPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const PENDING = queueRow();
const BLOCKED = queueRow({ draft_id: 32, contact_name: 'Dan Cohen', company_name: 'Galil Foods', blockers: ['role_unchecked'], via_agent: true, created_by_name: 'Dana',
  created_at: '2026-12-08T08:00:00+00:00' });
const OTHERS = queueRow({ draft_id: 33, contact_name: 'Rina Bar', company_name: 'Negev Solar', lead_owner_id: 'u2', lead_owner_name: 'Dana' });
const APPROVED = queueRow({ draft_id: 34, status: 'approved', contact_name: 'Avi Ron', company_name: 'Carmel Labs', reviewed_by: 'u2', reviewed_at: '2026-12-09T09:00:00+00:00' });
const WHATSAPP = queueRow({ draft_id: 35, status: 'approved', channel: 'whatsapp', subject: null, contact_name: 'Moshe Tal', company_name: 'Tal Agro',
  recipient_email: null, recipient_phone: '+972501234567', content: 'Hello Moshe' });

function answers(extra: Record<string, Parameters<typeof answerRpc>[0][string]> = {}) {
  answerTables({ profiles: ok([{ id: 'u1', display_name: 'Shir' }, { id: 'u2', display_name: 'Dana' }]) });
  answerRpc({
    outreach_queue: (args) => rpcOk((args.p_statuses as string[]).includes('pending') ? [PENDING, BLOCKED, OTHERS, APPROVED, WHATSAPP]
      : (args.p_statuses as string[]).includes('sent') ? [queueRow({ draft_id: 40, status: 'sent', sent_by: 'u1', sent_at: '2026-12-07T08:00:00+00:00' })]
        : [queueRow({ draft_id: 41, status: 'rejected', reviewed_by: 'u2', reviewed_at: '2026-12-07T08:00:00+00:00', review_note: 'Too pushy' })]),
    followups_due: rpcOk([followupRow(), followupRow({ contact_id: 72, contact_name: 'Yael Gil', blockers: ['opted_out'] })]),
    outreach_settings: rpcOk(SETTINGS),
    approve_draft: rpcOk({ id: 31 }), reject_draft: rpcOk({ id: 31 }), mark_draft_sent: rpcOk({ id: 34 }), log_sent_message: rpcOk({ id: 50 }),
    ...extra,
  });
}

function renderPage(route = '/outreach', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/outreach" element={<OutreachPage />} />
      <Route path="/flow" element={<p>The lead flow</p>} />
    </Routes>,
    { route, language },
  );
}

const list = (name: string) => screen.findByRole('listbox', { name });
const items = (box: HTMLElement) => within(box).getAllByRole('option');

beforeEach(() => answers());

describe('OutreachPage', () => {
  it('lists my drafts to approve and opens the first with its checks and what is added', async () => {
    renderPage();
    const box = await list('Drafts to approve');
    expect(items(box).map((item) => item.textContent)).toEqual([expect.stringContaining('AquaPure Systems'), expect.stringContaining('Galil Foods')]);
    expect(within(box).getByText('Blocked')).toBeInTheDocument();
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('outreach_queue', { p_statuses: ['pending', 'approved'], p_limit: 300 });
    expect(await screen.findByText('Before approving')).toBeInTheDocument();
    expect(screen.getByText('Written by Shir')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /AquaPure Systems/ })).toHaveAttribute('href', '/companies/7');
    expect(screen.getByTitle('The opt-out sentence, added automatically')).toHaveTextContent('Reply STOP to stop these messages.');
    expect(screen.getByRole('button', { name: /^Approve/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /To approve/ })).toHaveTextContent('2');
  });

  it('shows what blocks a draft before the click, with Approve disabled and the reason', async () => {
    renderPage('/outreach?draft=32');
    expect(await screen.findByText("Written by Dana's agent")).toBeInTheDocument();
    // Disabled with a reason: still focusable, so the reason can be read.
    expect(screen.getByRole('button', { name: /^Approve/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText("The person's role was not checked. Check it on the company page.").length).toBeGreaterThan(0);
  });

  it('approves, takes the draft out of the list and opens the next', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Approve/ }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('approve_draft', { p_draft_id: 31 }));
    expect(await screen.findByText('Approved the draft to Noa Levi')).toBeInTheDocument();
  });

  it('puts a refusal into words and keeps the draft', async () => {
    const user = userEvent.setup();
    answers({ approve_draft: refused('The opt-out sentence is missing', 'missing_opt_out') });
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Approve/ }));
    expect(await screen.findByText(/^Not done: The opt-out sentence is missing or was changed/)).toBeInTheDocument();
    expect(items(await list('Drafts to approve'))).toHaveLength(2);
  });

  it('rejects only with a note', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Reject/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject the draft to Noa Levi' });
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(within(dialog).getByText('Write why it is rejected')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('reject_draft', expect.anything());
    await user.type(within(dialog).getByLabelText(/^Why/), 'Too long');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('reject_draft', { p_draft_id: 31, p_note: 'Too long' }));
  });

  it('edits a pending draft with the keyboard', async () => {
    const user = userEvent.setup();
    answers({ update_draft: rpcOk({ id: 31 }) });
    renderPage();
    await screen.findByText('Before approving');
    await user.keyboard('e');
    const dialog = await screen.findByRole('dialog', { name: 'Edit the draft to Noa Levi' });
    const subject = within(dialog).getByLabelText(/^Subject/);
    await user.clear(subject);
    await user.type(subject, 'Water in India');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('update_draft', { p_draft_id: 31, p_subject: 'Water in India' }));
  });

  it('shows everyone on request, and says when only others have drafts waiting', async () => {
    const user = userEvent.setup();
    renderPage();
    await list('Drafts to approve');
    await user.click(screen.getByRole('radio', { name: 'Everyone' }));
    expect(items(await list('Drafts to approve'))).toHaveLength(3);
  });

  it('opens the very draft a link names, also when it is on a colleague’s lead', async () => {
    const user = userEvent.setup();
    renderPage('/outreach?view=approve&draft=33');
    expect(items(await list('Drafts to approve'))).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Everyone' })).toBeChecked();
    await user.click(await screen.findByRole('button', { name: /^Approve/ }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('approve_draft', { p_draft_id: 33 }));
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('approve_draft', { p_draft_id: 31 });
  });

  it('opens the follow-up a link names, also when a colleague owns the lead', async () => {
    answers({ followups_due: rpcOk([followupRow(), followupRow({ contact_id: 73, contact_name: 'Rina Bar', lead_owner_id: 'u2' })]) });
    renderPage('/outreach?view=followups&person=73');
    expect(await screen.findByRole('option', { name: /Rina Bar/, selected: true })).toBeInTheDocument();
  });

  it('never opens another draft in place of the one a link names', async () => {
    const user = userEvent.setup();
    renderPage('/outreach?view=approve&draft=99');
    const box = await list('Drafts to approve');
    expect(screen.getByText('This message no longer waits here')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    await user.keyboard('a');
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('approve_draft', expect.anything());
    await user.click(within(box).getByText('Galil Foods'));
    expect(await screen.findByText("Written by Dana's agent")).toBeInTheDocument();
    expect(screen.queryByText('This message no longer waits here')).not.toBeInTheDocument();
  });

  it('to send: opens the message in the person’s own app, copies it, and marks it sent', async () => {
    const user = userEvent.setup();
    renderPage('/outreach?view=send');
    const box = await list('Approved drafts to send');
    expect(items(box)).toHaveLength(2);
    expect(await screen.findByRole('link', { name: 'Open in my mail' })).toHaveAttribute('href', expect.stringMatching(/^mailto:noa@aquapure\.example\?subject=Water/));
    expect(screen.getByRole('button', { name: 'Copy the subject' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Mark as sent/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark as sent to Avi Ron' });
    await user.click(within(dialog).getByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('mark_draft_sent', { p_draft_id: 34 }));
    expect(await screen.findByText('Marked as sent to Avi Ron')).toBeInTheDocument();
  });

  it('to send on WhatsApp opens wa.me with the text', async () => {
    const user = userEvent.setup();
    renderPage('/outreach?view=send');
    await user.click(within(await list('Approved drafts to send')).getByText('Tal Agro'));
    expect(await screen.findByRole('link', { name: 'Open in WhatsApp' })).toHaveAttribute('href', 'https://wa.me/972501234567?text=Hello%20Moshe');
  });

  it('follow-ups due: logs one already sent, and blocks one with a reason', async () => {
    const user = userEvent.setup();
    renderPage('/outreach?view=followups');
    const box = await list('Follow-ups that are due');
    expect(items(box)).toHaveLength(2);
    await user.click(await screen.findByRole('button', { name: 'I already sent it' }));
    const dialog = await screen.findByRole('dialog', { name: 'Log a follow-up sent to Dan Cohen' });
    await user.click(within(dialog).getByRole('button', { name: 'Log it' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('log_sent_message', { p_contact_id: 71 }));

    await user.click(within(box).getByText('Yael Gil', { exact: false }));
    expect(await screen.findByRole('button', { name: /^Write the follow-up/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('The person asked not to be contacted. Do not write to them.').length).toBeGreaterThan(0);
  });

  it('shows the history of sent and rejected drafts, read only', async () => {
    renderPage('/outreach?view=rejected');
    await list('Rejected drafts');
    expect((await screen.findAllByText(/^Rejected by Dana/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Too pushy').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
  });

  it('says when nothing waits, and points to the lead flow', async () => {
    answerRpc({ outreach_queue: rpcOk([]), followups_due: rpcOk([]), outreach_settings: rpcOk(SETTINGS) });
    renderPage();
    expect(await screen.findByText('No drafts wait for approval')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the lead flow' })).toHaveAttribute('href', '/flow');
  });

  it('shows the error of a failed read', async () => {
    answerRpc({ outreach_queue: { data: null, error: { message: 'permission denied for function outreach_queue' } }, followups_due: rpcOk([]), outreach_settings: rpcOk(SETTINGS) });
    renderPage();
    expect(await screen.findByText('permission denied for function outreach_queue')).toBeInTheDocument();
  });

  it('speaks Hebrew', async () => {
    renderPage('/outreach', 'he');
    expect(await screen.findByRole('heading', { name: 'פניות' })).toBeInTheDocument();
    expect(await screen.findByText('לפני אישור')).toBeInTheDocument();
  });
});

describe('nextKeyAfter', () => {
  it('goes to the next, else the one before, else none', () => {
    expect(nextKeyAfter(['1', '2', '3'], '2')).toBe('3');
    expect(nextKeyAfter(['1', '2', '3'], '3')).toBe('2');
    expect(nextKeyAfter(['1'], '1')).toBeNull();
    expect(nextKeyAfter(['1', '2'], 'x')).toBe('1');
  });
});

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { SETTINGS, answerRpc, followupRow, optionRow, refused, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import type { FollowupDue } from '../api.ts';
import { FirstApproachDialog, FollowupDialog, followupStart, peopleOf } from './ComposeDialog.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const LEAD = { id: 12, company_name: 'AquaPure Systems' };
const OPTIONS = [
  optionRow({ channel: 'email' }),
  optionRow({ channel: 'linkedin', blockers: ['no_linkedin'] }),
  optionRow({ contact_id: 71, full_name: 'Dan Cohen', job_title: null, recipient_country: 'Israel', channel: 'whatsapp' }),
];

describe('FirstApproachDialog', () => {
  it('lists each person with their channels, the blocked ones with the reason, and saves a draft', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    answerRpc({ first_approach_options: rpcOk(OPTIONS), outreach_settings: rpcOk(SETTINGS), create_draft: rpcOk({ id: 90 }) });
    renderWithProviders(<FirstApproachDialog lead={LEAD} onClose={onClose} />);
    const dialog = await screen.findByRole('dialog', { name: 'First approach to AquaPure Systems' });
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('first_approach_options', { p_lead_id: 12 });
    expect((await within(dialog).findAllByText(/The person has no LinkedIn profile/)).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: 'LinkedIn to Noa Levi' })).toHaveAttribute('aria-disabled', 'true');

    await user.click(within(dialog).getByRole('button', { name: 'Save the draft' }));
    expect(within(dialog).getByText('Pick a person and a channel')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'E-mail to Noa Levi' }));
    expect(within(dialog).getByRole('button', { name: 'E-mail to Noa Levi' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByText('Reply STOP to stop these messages.')).toBeInTheDocument();
    expect(within(dialog).queryByText(/the word פרסומת is added/)).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Message/), 'Dear Noa');
    await user.click(within(dialog).getByRole('button', { name: 'Save the draft' }));
    expect(within(dialog).getByText('An e-mail needs a subject')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Subject/), 'Water in India');
    await user.click(within(dialog).getByRole('button', { name: 'Save the draft' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('create_draft', { p_draft: {
      kind: 'first_approach', lead_id: 12, contact_id: 70, channel: 'email', language: 'en', content: 'Dear Noa', subject: 'Water in India',
    } }));
    expect(onClose).toHaveBeenCalled();
    expect(await screen.findByText('Draft saved; it waits for approval')).toBeInTheDocument();
  });

  it('for a person in Israel starts in Hebrew and says the mark is added', async () => {
    const user = userEvent.setup();
    answerRpc({ first_approach_options: rpcOk(OPTIONS), outreach_settings: rpcOk(SETTINGS), create_draft: rpcOk({ id: 91 }) });
    renderWithProviders(<FirstApproachDialog lead={LEAD} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'WhatsApp to Dan Cohen' }));
    expect(within(dialog).getByLabelText('Language')).toHaveValue('he');
    expect(within(dialog).getByText(/the word פרסומת is added/)).toBeInTheDocument();
    expect(within(dialog).getByText(SETTINGS.opt_out_he)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Subject/)).not.toBeInTheDocument();
  });

  it('shows a refusal of the database in words', async () => {
    const user = userEvent.setup();
    answerRpc({ first_approach_options: rpcOk(OPTIONS), outreach_settings: rpcOk(SETTINGS), create_draft: refused('x', 'approach_waiting') });
    renderWithProviders(<FirstApproachDialog lead={LEAD} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'WhatsApp to Dan Cohen' }));
    await user.type(within(dialog).getByLabelText(/^Message/), 'שלום');
    await user.click(within(dialog).getByRole('button', { name: 'Save the draft' }));
    expect(await within(dialog).findByText('A first approach on this lead already waits. Approve or reject it first.')).toBeInTheDocument();
  });

  it('says so when nobody can be written to', async () => {
    answerRpc({ first_approach_options: rpcOk([]), outreach_settings: rpcOk(SETTINGS) });
    renderWithProviders(<FirstApproachDialog lead={LEAD} onClose={vi.fn()} />);
    expect(await screen.findByText('No one to write to yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save the draft' })).toBeDisabled();
  });

  it('groups the options by person', () => {
    expect(peopleOf(OPTIONS as never).map((person) => [person.full_name, person.channels.length])).toEqual([['Noa Levi', 2], ['Dan Cohen', 1]]);
  });
});

const TEMPLATE = { id: 1, kind: 'approach_followup', language: 'he', name: 'מעקב', subject: 'המשך: {{company_name}}',
  body: 'שלום {{contact_name}}, זה מעקב {{followup_number}} מתוך {{max_followups}} מ-{{our_company}}.', updated_at: '2026-12-01T00:00:00+00:00' };

function answerFollowup(templates: unknown[] = [TEMPLATE]) {
  answerTables({
    contacts: ok({ id: 71, full_name: 'Dan Cohen', preferred_language: 'he' }),
    leads: ok({ id: 13, business_need: 'A partner in India' }),
    message_templates: ok(templates),
  });
  answerRpc({ outreach_settings: rpcOk(SETTINGS), create_draft: rpcOk({ id: 92 }) });
}

describe('FollowupDialog', () => {
  const FOLLOWUP = followupRow() as FollowupDue;

  it('starts from the template of the person’s language, filled in, and saves', async () => {
    const user = userEvent.setup();
    answerFollowup();
    renderWithProviders(<FollowupDialog followup={FOLLOWUP} onClose={vi.fn()} />);
    expect(await screen.findByLabelText(/^Message/)).toHaveValue('שלום Dan Cohen, זה מעקב 1 מתוך 2 מ-YMT Group.');
    const dialog = screen.getByRole('dialog', { name: 'Follow-up 1 of 2 to Dan Cohen' });
    expect(within(dialog).getByLabelText(/^Subject/)).toHaveValue('המשך: Galil Foods');
    await user.click(within(dialog).getByRole('button', { name: 'Save the draft' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('create_draft', { p_draft: {
      kind: 'approach_followup', contact_id: 71, lead_id: 13, language: 'he', content: 'שלום Dan Cohen, זה מעקב 1 מתוך 2 מ-YMT Group.', subject: 'המשך: Galil Foods',
    } }));
  });

  it('says when a language has no template, and points to Settings', async () => {
    const user = userEvent.setup();
    answerFollowup();
    renderWithProviders(<FollowupDialog followup={FOLLOWUP} onClose={vi.fn()} />);
    await user.selectOptions(await screen.findByLabelText('Language'), 'en');
    const dialog = screen.getByRole('dialog', { name: 'Follow-up 1 of 2 to Dan Cohen' });
    expect(within(dialog).getByText(/There is no follow-up text in English yet/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Write one in Settings' })).toHaveAttribute('href', '/settings/outreach');
    expect(within(dialog).getByLabelText(/^Message/)).toHaveValue('');
  });

  it('reports a template placeholder it does not know', () => {
    const values = { contact_name: 'Dan', company_name: '', deal_title: '', followup_number: '1', max_followups: '2', sender_name: '', our_company: '', today: '' };
    expect(followupStart({ ...TEMPLATE, body: 'Hi {{first_name}}' } as never, values)).toEqual({ subject: '', content: '', missing: 'first_name' });
    expect(followupStart(undefined, values)).toEqual({ subject: '', content: '', missing: null });
  });
});

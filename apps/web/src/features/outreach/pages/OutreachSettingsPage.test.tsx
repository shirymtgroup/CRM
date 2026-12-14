import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { SETTINGS, answerRpc, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { OutreachSettingsPage, rulesChanges, rulesProblem } from './OutreachSettingsPage.tsx';

const HE_TEMPLATE = { id: 1, kind: 'approach_followup', language: 'he', name: 'מעקב', subject: null, body: 'שלום {{contact_name}}', updated_at: '2026-12-01T00:00:00+00:00' };

function answers(save = rpcOk({ ...SETTINGS, stale_days: 45 })) {
  answerTables({ message_templates: ok([HE_TEMPLATE]) });
  answerRpc({ outreach_settings: rpcOk(SETTINGS), save_outreach_settings: save, save_message_template: rpcOk({ ...HE_TEMPLATE, id: 2, language: 'en' }) });
}

describe('OutreachSettingsPage', () => {
  it('shows the settings and saves only what changed', async () => {
    const user = userEvent.setup();
    answers();
    renderWithProviders(<OutreachSettingsPage />);
    expect(await screen.findByRole('heading', { name: 'Outreach settings' })).toBeInTheDocument();
    const stale = await screen.findByLabelText('A lead is stale after (days)');
    expect(stale).toHaveValue(30);
    expect(screen.getByLabelText('Our company name *', { exact: false })).toHaveValue('YMT Group');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(stale);
    await user.type(stale, '45');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_outreach_settings', { p_settings: { stale_days: 45 } }));
    expect(await screen.findByText('Outreach settings saved')).toBeInTheDocument();
  });

  it('checks the values before saving', async () => {
    const user = userEvent.setup();
    answers();
    renderWithProviders(<OutreachSettingsPage />);
    const after = await screen.findByLabelText('A follow-up is due after (days)');
    await user.clear(after);
    await user.type(after, '90');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Days to a follow-up is a whole number from 1 to 60.')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('save_outreach_settings', expect.anything());
  });

  it('adds and removes cleared countries, and warns that a new opt-out sentence blocks older drafts', async () => {
    const user = userEvent.setup();
    answers(rpcOk(SETTINGS));
    renderWithProviders(<OutreachSettingsPage />);
    const countries = await screen.findByRole('list', { name: 'Countries cleared for outreach' });
    expect(within(countries).getByText('Israel')).toBeInTheDocument();
    await user.click(within(countries).getByRole('button', { name: 'Remove India' }));
    const input = screen.getByRole('textbox', { name: 'Countries cleared for outreach' });
    await user.type(input, 'israel');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('israel is already listed')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'Japan{Enter}');
    expect(within(countries).getByText('Japan')).toBeInTheDocument();
    expect(screen.getByText(/blocks the drafts written before/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Opt-out sentence \(English\)/), ' Thanks.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_outreach_settings', { p_settings: {
      cleared_countries: ['Israel', 'Japan'], opt_out_en: 'Reply STOP to stop these messages. Thanks.',
    } }));
  });

  it('edits the follow-up text per language and refuses an unknown placeholder', async () => {
    const user = userEvent.setup();
    answers();
    renderWithProviders(<OutreachSettingsPage />);
    const english = await screen.findByRole('form', { name: 'Follow-up text in English' });
    expect(within(english).getByText('Not written yet')).toBeInTheDocument();
    const hebrew = screen.getByRole('form', { name: 'Follow-up text in Hebrew' });
    expect(within(hebrew).getByLabelText(/^Message/)).toHaveValue('שלום {{contact_name}}');
    await user.click(within(english).getByLabelText(/^Message/));
    await user.paste('Hi {{first_name}}');
    await user.click(within(english).getByRole('button', { name: 'Save the text' }));
    expect(within(english).getByText('Not known: {{first_name}}. Use only the names listed above.')).toBeInTheDocument();
    await user.clear(within(english).getByLabelText(/^Message/));
    await user.click(within(english).getByLabelText(/^Message/));
    await user.paste('Hi {{contact_name}}');
    await user.click(within(english).getByRole('button', { name: 'Save the text' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_message_template', {
      p_kind: 'approach_followup', p_language: 'en', p_name: 'Follow-up', p_subject: '', p_body: 'Hi {{contact_name}}',
    }));
  });
});

describe('rules form helpers', () => {
  const draft = { ...SETTINGS, stale_days: '30', max_followups: '2', followup_after_days: '7' };

  it('finds the first problem', () => {
    expect(rulesProblem(draft)).toBeNull();
    expect(rulesProblem({ ...draft, company_name: ' ' })).toBe('companyName');
    expect(rulesProblem({ ...draft, stale_days: '1.5' })).toBe('staleDays');
    expect(rulesProblem({ ...draft, followup_after_days: '0' })).toBe('followupAfter');
    expect(rulesProblem({ ...draft, opt_out_he: '' })).toBe('optOut');
    expect(rulesProblem({ ...draft, opt_out_en: 'x'.repeat(301) })).toBe('tooLong');
  });

  it('gives only the changes', () => {
    expect(rulesChanges(SETTINGS, draft)).toEqual({});
    expect(rulesChanges(SETTINGS, { ...draft, max_followups: '3', company_name: ' YMT ' })).toEqual({ max_followups: 3, company_name: 'YMT' });
  });
});

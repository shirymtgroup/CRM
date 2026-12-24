import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { BRIDGE_VERSION } from '../bridge.ts';
import { CallsPage } from './CallsPage.tsx';

const TOOL = { id: 1, file_name: 'tool.html', created_at: '2026-12-20T08:00:00Z', uploader: null };
const PREPS = [
  { id: 5, updated_at: '2026-12-23T08:00:00Z', summarised_at: null, company: { id: 1, name: 'Arava' }, lead: { id: 2, business_need: 'A distributor' }, meeting: { id: 4, title: 'First call', kind: 'phone', scheduled_at: '2027-01-10T08:00:00Z', status: 'scheduled' }, editor: { display_name: 'Shir' } },
  { id: 6, updated_at: '2026-12-22T08:00:00Z', summarised_at: '2026-12-22T08:00:00Z', company: { id: 3, name: 'Galil' }, lead: null, meeting: null, editor: null },
];

const renderPage = (route = '/calls') => renderWithProviders(
  <Routes><Route path="/calls" element={<CallsPage />} /><Route path="/calls/:id" element={<p>The call</p>} /></Routes>, { route });

describe('CallsPage', () => {
  it('lists the preparations with their state, finds one and opens it', async () => {
    const user = userEvent.setup();
    answerTables({ call_preps: ok(PREPS), call_tools: ok(TOOL) });
    renderPage();
    expect(await screen.findByText('In preparation')).toBeInTheDocument();
    expect(screen.getByText(/^Summarised/)).toBeInTheDocument();
    expect(screen.getByText(/^Phone call/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search a company or a need'), 'distributor');
    expect(screen.queryByText('Galil')).not.toBeInTheDocument();
    await user.click(screen.getByText('Arava'));
    expect(await screen.findByText('The call')).toBeInTheDocument();
  });

  it('asks for the tool first, and refuses a file that is not connected to the CRM', async () => {
    const user = userEvent.setup();
    const { call_tools: queries } = answerTables({ call_preps: ok([]), call_tools: ok(null) });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Upload the call tool' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.upload(dialog.getByLabelText(/^Tool file/), new File(['<p>version 2</p>'], 'v2.html', { type: 'text/html' }));
    expect(await dialog.findByText(/not connected to the CRM/)).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Use this version' })).toBeDisabled();
    await user.upload(dialog.getByLabelText(/^Tool file/), new File([BRIDGE_VERSION], 'v3.html', { type: 'text/html' }));
    await waitFor(() => expect(dialog.getByRole('button', { name: 'Use this version' })).toBeEnabled());
    await user.click(dialog.getByRole('button', { name: 'Use this version' }));
    expect(await screen.findByText('The new call tool is in use')).toBeInTheDocument();
    expect(queries.map((query) => query.argsOf('insert')?.[0]).filter(Boolean)).toEqual([{ file_name: 'v3.html', html: BRIDGE_VERSION }]);
  });

  it('deletes a preparation after asking', async () => {
    const user = userEvent.setup();
    const { call_preps: queries } = answerTables({ call_preps: ok(PREPS), call_tools: ok(TOOL) });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Delete the call preparation for Arava' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('The call preparation was deleted')).toBeInTheDocument();
    expect(queries.some((query) => query.argsOf('delete') !== undefined && query.calls.some((call) => call[2] === 5))).toBe(true);
  });

  it('says why the list could not be read', async () => {
    answerTables({ call_preps: failed('no access'), call_tools: ok(TOOL) });
    renderPage();
    expect(await screen.findByText('no access')).toBeInTheDocument();
  });
});

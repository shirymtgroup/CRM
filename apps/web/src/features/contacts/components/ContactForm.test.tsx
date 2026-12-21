import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { renderWithProviders } from '@/test/render.tsx';
import type { Contact } from '../api.ts';
import { ContactForm } from './ContactForm.tsx';
import { ContactLinks } from './ContactLinks.tsx';
import { OptOutMark } from './OptOutMark.tsx';

const NOA = {
  id: 1, company_id: 7, full_name: 'Noa Levi', department: 'sales', preferred_language: 'en', preferred_channel: null, email: null, phone: null, country: null, job_title: null,
  linkedin_url: null, whatsapp_consent: false, verified: false, verified_source: null, opted_out_at: null,
} as Contact;

describe('the LinkedIn address of a person', () => {
  const onDone = vi.fn();
  beforeEach(() => onDone.mockReset());

  async function saveWith(address: string) {
    const user = userEvent.setup();
    const tables = answerTables({ contacts: ok(NOA) });
    renderWithProviders(<ContactForm companyId={7} contact={NOA} onDone={onDone} />);
    const more = screen.queryByRole('button', { name: /more/i });
    if (more) await user.click(more);
    await user.type(screen.getByLabelText(/LinkedIn/), address);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    return tables;
  }

  it('is saved with https:// when it was typed without', async () => {
    const { contacts } = await saveWith('linkedin.com/in/noa');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(contacts[0]?.argsOf('update')).toEqual([expect.objectContaining({ linkedin_url: 'https://linkedin.com/in/noa' })]);
  });

  it('is refused when it is not a web address', async () => {
    const { contacts } = await saveWith('javascript:alert(1)');
    expect(await screen.findByText('The LinkedIn address does not look like a web address.')).toBeInTheDocument();
    expect(contacts).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('opens LinkedIn even when it was stored without https://, and is no link when it is not a web address', () => {
    const { rerender } = renderWithProviders(<ContactLinks contact={{ ...NOA, linkedin_url: 'www.linkedin.com/in/noa' }} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://www.linkedin.com/in/noa');
    rerender(<ContactLinks contact={{ ...NOA, linkedin_url: 'javascript:alert(1)' }} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('gives no way to reach a person who asked not to be contacted, and says so', () => {
    const contact = { ...NOA, email: 'noa@aquapure.example', phone: '+972501234567', linkedin_url: 'https://www.linkedin.com/in/noa' };
    const { rerender } = renderWithProviders(<><ContactLinks contact={contact} /><OptOutMark contact={contact} /></>);
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByText(/^Opted out/)).not.toBeInTheDocument();
    const optedOut = { ...contact, opted_out_at: '2026-12-01T09:00:00Z' };
    rerender(<><ContactLinks contact={optedOut} /><OptOutMark contact={optedOut} /></>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Opted out 01/12/2026')).toBeInTheDocument();
  });
});

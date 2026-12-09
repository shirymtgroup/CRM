import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render.tsx';
import { EntityForm, formToApi, initialFormState, isoToLocalInput, type Field } from './EntityForm.tsx';

type Name = 'name' | 'country' | 'email' | 'employee_count' | 'is_client' | 'met_at' | 'notes';

const FIELDS: Field<Name>[] = [
  { name: 'name', label: 'Name', type: 'text', required: true },
  { name: 'country', label: 'Country', type: 'select', required: true, options: [{ value: 'Israel', label: 'Israel' }, { value: 'India', label: 'India' }] },
  { name: 'email', label: 'E-mail', type: 'email', help: 'The address for first approaches' },
  { name: 'employee_count', label: 'Employees', type: 'number', advanced: true, info: 'Used for the size band.' },
  { name: 'is_client', label: 'Active client', type: 'checkbox' },
  { name: 'met_at', label: 'Met at', type: 'datetime', advanced: true },
  { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
];

describe('form values', () => {
  it('turns stored values into input values', () => {
    const state = initialFormState(FIELDS, { name: 'Negev', employee_count: 120, is_client: true, met_at: '2026-12-09T10:30:00.000Z', notes: null });
    expect(state).toEqual({
      name: 'Negev', country: '', email: '', employee_count: '120', is_client: true, met_at: isoToLocalInput('2026-12-09T10:30:00.000Z'), notes: '',
    });
    expect(state.met_at).toMatch(/^2026-12-09T\d\d:30$/);
  });

  it('turns input values into stored values: empty is null, numbers are numbers, date-times are UTC', () => {
    const state = initialFormState(FIELDS, { name: 'Negev', employee_count: 120, met_at: '2026-12-09T10:30:00.000Z' });
    expect(formToApi(FIELDS, state)).toEqual({
      name: 'Negev', country: null, email: null, employee_count: 120, is_client: false, met_at: '2026-12-09T10:30:00.000Z', notes: null,
    });
  });
});

describe('EntityForm', () => {
  it('saves the typed values and confirms with a toast', async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    renderWithProviders(<EntityForm fields={FIELDS} initial={{ country: 'Israel' }} onSubmit={onSubmit} successMessage="Company added" />);
    await userEvent.type(screen.getByLabelText(/^Name/), 'Negev Irrigation');
    await userEvent.type(screen.getByLabelText('E-mail'), 'office@negev.example');
    await userEvent.click(screen.getByLabelText('Active client'));
    await userEvent.type(screen.getByLabelText('Notes'), 'Met at the fair');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      name: 'Negev Irrigation', country: 'Israel', email: 'office@negev.example', employee_count: null, is_client: true, met_at: null, notes: 'Met at the fair',
    }));
    expect(await screen.findByText('Company added')).toBeInTheDocument();
  });

  it('marks missing required fields, focuses the first and does not save; typing clears the mark', async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    renderWithProviders(<EntityForm fields={FIELDS} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const name = screen.getByLabelText(/^Name/);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('This field is required');
    expect(screen.getByLabelText(/^Country/)).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(name, 'N');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  it('describes a field by its help text and marks required ones for screen readers', () => {
    renderWithProviders(<EntityForm fields={FIELDS} onSubmit={() => Promise.resolve()} />);
    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription('The address for first approaches');
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Name * (required)')).toHaveAttribute('aria-required', 'true');
  });

  it('keeps advanced fields behind "More details", open only when one has a value', () => {
    const { unmount } = renderWithProviders(<EntityForm fields={FIELDS} onSubmit={() => Promise.resolve()} />);
    expect(screen.getByText('More details').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'About: Employees', hidden: true })).toBeInTheDocument();
    unmount();
    renderWithProviders(<EntityForm fields={FIELDS} initial={{ employee_count: 40 }} onSubmit={() => Promise.resolve()} />);
    expect(screen.getByText('More details').closest('details')).toHaveAttribute('open');
    expect(screen.getByLabelText('Employees')).toHaveValue(40);
  });

  it('shows a failure at the top, and under the field when the message names one', async () => {
    const onSubmit = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('permission denied')).mockRejectedValueOnce(new Error('email must be a valid address'));
    renderWithProviders(<EntityForm fields={FIELDS} initial={{ name: 'Negev', country: 'Israel' }} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByText('permission denied')).closest('[role=alert]')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription('email must be a valid address'));
    expect(screen.queryByText('permission denied')).not.toBeInTheDocument();
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('empties the form after saving when asked to, and offers cancel', async () => {
    const onCancel = vi.fn();
    renderWithProviders(
      <EntityForm fields={FIELDS} initial={{ country: 'India' }} onSubmit={() => Promise.resolve()} resetOnSuccess onCancel={onCancel} submitLabel="Add" columns={1} />,
    );
    await userEvent.type(screen.getByLabelText(/^Name/), 'Galil');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByLabelText(/^Name/)).toHaveValue(''));
    expect(screen.getByLabelText(/^Country/)).toHaveValue('India');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

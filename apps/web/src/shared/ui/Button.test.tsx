import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Plus } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render.tsx';
import { Button, ButtonLink, IconButton, buttonClasses } from './Button.tsx';

function goOffline(offline: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(!offline);
  act(() => { window.dispatchEvent(new Event(offline ? 'offline' : 'online')); });
}

afterEach(() => vi.restoreAllMocks());

describe('Button', () => {
  it('is a plain button that does not submit a form by default', async () => {
    const onClick = vi.fn();
    renderWithProviders(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('shows the loading label, announces it is busy and ignores clicks', async () => {
    const onClick = vi.fn();
    renderWithProviders(<Button loading loadingLabel="Saving…" onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Saving…' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('without a reason, a disabled button is truly disabled', () => {
    renderWithProviders(<Button disabled>Save</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('with a reason, a disabled button stays focusable and explains itself', async () => {
    const onClick = vi.fn();
    renderWithProviders(<Button disabled disabledReason="Pick a contact first" onClick={onClick}>Send</Button>);
    const button = screen.getByRole('button', { name: 'Send' });
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Pick a contact first');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('blocks buttons that save while offline, and says why', async () => {
    const onClick = vi.fn();
    renderWithProviders(
      <>
        <Button onClick={onClick}>Save</Button>
        <Button variant="secondary" onClick={onClick}>Filter</Button>
        <Button offlineOk onClick={onClick}>Close</Button>
      </>,
    );
    goOffline(true);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAccessibleDescription('Offline – available again when you reconnect');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClick).toHaveBeenCalledTimes(2);
    goOffline(false);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(3);
  });
});

describe('IconButton', () => {
  it('is named by its label', () => {
    renderWithProviders(<IconButton icon={Plus} label="Add contact" />);
    expect(screen.getByRole('button', { name: 'Add contact' })).toHaveAccessibleDescription('Add contact');
  });
});

describe('ButtonLink', () => {
  it('is a link that looks like a button', () => {
    renderWithProviders(<ButtonLink to="/clients/new" variant="primary">New company</ButtonLink>);
    const link = screen.getByRole('link', { name: 'New company' });
    expect(link).toHaveAttribute('href', '/clients/new');
    expect(link).toHaveClass('bg-primary');
  });
});

describe('buttonClasses', () => {
  it('defaults to a secondary, medium button', () => {
    expect(buttonClasses()).toContain('border-line-strong');
    expect(buttonClasses()).toContain('min-h-11');
    expect(buttonClasses({ size: 'sm', className: 'w-full' })).toContain('min-h-9');
  });
});

// Primitives with behaviour of their own: tabs, dialog, confirm and prompt, toasts, info tip, theme, hooks.

import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMediaQuery } from '@/test/matchMedia.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { useConfirm, usePrompt } from './Confirm.tsx';
import { Dialog } from './Dialog.tsx';
import { InfoTip } from './InfoTip.tsx';
import { Tabs } from './Tabs.tsx';
import { useToast, type ToastOptions } from './Toast.tsx';
import { useCountUp, useHotkeys, usePageTitle, useReducedMotion } from './hooks.ts';
import { ThemeProvider, useTheme } from './theme.tsx';

afterEach(() => vi.useRealTimers());

describe('Tabs', () => {
  const TABS = [{ key: 'overview', label: 'Overview' }, { key: 'contacts', label: 'Contacts', count: 3 }, { key: 'deals', label: 'Deals', count: 0 }] as const;

  function Demo() {
    const [active, setActive] = useState<(typeof TABS)[number]['key']>('overview');
    return <Tabs tabs={TABS} active={active} onChange={setActive} label="Sections"><p>Panel of {active}</p></Tabs>;
  }

  it('selects on click and shows a count only when there is one', async () => {
    renderWithProviders(<Demo />);
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Contacts/ })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tab', { name: 'Deals' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Contacts/ }));
    expect(screen.getByRole('tabpanel', { name: /Contacts/ })).toHaveTextContent('Panel of contacts');
  });

  it('moves with the arrow keys, Home and End, wrapping around', async () => {
    renderWithProviders(<Demo />);
    screen.getByRole('tab', { name: 'Overview' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Contacts/ })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Deals' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{Home}');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel of overview');
  });

  it('mirrors the arrow keys in a right-to-left language', async () => {
    renderWithProviders(<Demo />, { language: 'he' });
    screen.getByRole('tab', { name: 'Overview' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: /Contacts/ })).toHaveFocus();
  });

  it('refuses an active tab that is not in the list', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderWithProviders(<Tabs tabs={TABS} active={'history' as 'deals'} onChange={() => undefined} label="Sections">x</Tabs>))
      .toThrow('Active tab "history" is not in tabs');
    vi.restoreAllMocks();
  });
});

describe('Dialog', () => {
  function Demo({ variant }: { variant?: 'modal' | 'sheet' }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open</button>
        <Dialog open={open} onClose={() => setOpen(false)} title="Schedule a meeting" description="Added to the timeline" variant={variant} footer={<button type="button">Schedule</button>}>
          <input data-autofocus="true" aria-label="When" />
        </Dialog>
      </>
    );
  }

  it('opens as a labelled modal and focuses the marked field', async () => {
    renderWithProviders(<Demo />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog', { name: 'Schedule a meeting' });
    expect(dialog).toHaveAccessibleDescription('Added to the timeline');
    expect(screen.getByLabelText('When')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Schedule' })).toBeInTheDocument();
  });

  it('closes from the close button and gives focus back to the opener', async () => {
    renderWithProviders(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('closes on Escape and on a click on the backdrop, but not on a click inside', async () => {
    renderWithProviders(<Demo variant="sheet" />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('ui-sheet');
    await userEvent.click(screen.getByLabelText('When'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('useConfirm and usePrompt', () => {
  function Demo() {
    const confirm = useConfirm();
    const prompt = usePrompt();
    const [answer, setAnswer] = useState('none');
    return (
      <>
        <button type="button" onClick={() => { void confirm({ title: 'Delete the contact?', body: 'This cannot be undone.', confirmLabel: 'Delete', tone: 'danger' }).then((yes) => setAnswer(String(yes))); }}>Ask</button>
        <button type="button" onClick={() => { void prompt({ title: 'Opt out', label: 'Reason', confirmLabel: 'Opt out', minLength: 3, invalidReason: 'Write a reason' }).then((text) => setAnswer(String(text))); }}>Prompt</button>
        <p>Answer: {answer}</p>
      </>
    );
  }

  it('resolves true on confirm, with the confirm button focused and styled by tone', async () => {
    renderWithProviders(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('dialog', { name: 'Delete the contact?' })).toHaveAccessibleDescription('This cannot be undone.');
    const confirmButton = screen.getByRole('button', { name: 'Delete' });
    expect(confirmButton).toHaveFocus();
    expect(confirmButton).toHaveClass('bg-danger');
    await userEvent.click(confirmButton);
    expect(screen.getByText('Answer: true')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('resolves false on cancel', async () => {
    renderWithProviders(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Answer: false')).toBeInTheDocument();
  });

  it('prompts for text, refuses a too-short answer with the reason, and resolves the text', async () => {
    renderWithProviders(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'Prompt' }));
    const input = screen.getByLabelText('Reason');
    expect(input).toHaveFocus();
    await userEvent.type(input, 'no');
    const submit = screen.getByRole('button', { name: 'Opt out' });
    expect(submit).toHaveAccessibleDescription('Write a reason');
    await userEvent.click(submit);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.type(input, 't interested');
    await userEvent.click(screen.getByRole('button', { name: 'Opt out' }));
    expect(screen.getByText('Answer: not interested')).toBeInTheDocument();
  });

  it('resolves null when a prompt is closed, and starts the next one empty', async () => {
    renderWithProviders(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'Prompt' }));
    await userEvent.type(screen.getByLabelText('Reason'), 'half an answer');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Answer: null')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Prompt' }));
    expect(screen.getByLabelText('Reason')).toHaveValue('');
  });

  it('refuses to work outside the provider', () => {
    expect(() => renderHook(() => useConfirm())).toThrow('must be used inside ConfirmProvider');
  });
});

describe('toasts', () => {
  function Demo(options: ToastOptions) {
    const toast = useToast();
    return <button type="button" onClick={() => toast(options)}>Show</button>;
  }

  it('announces success politely and errors assertively', async () => {
    const { rerender } = renderWithProviders(<Demo title="Saved" />);
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    rerender(<Demo tone="error" title="Could not save" body="Try again" />);
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not saveTry again');
  });

  it('keeps at most four on screen', async () => {
    renderWithProviders(<Demo title="Saved" />);
    for (let shown = 0; shown < 6; shown += 1) await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getAllByText('Saved')).toHaveLength(4);
  });

  it('runs the action and goes away; the close button also dismisses', async () => {
    const undo = vi.fn();
    renderWithProviders(<Demo title="Task done" action={{ label: 'Undo', onClick: undo }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText('Task done')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Task done')).not.toBeInTheDocument();
  });

  it('disappears after its time, but waits while the mouse is over it', () => {
    vi.useFakeTimers();
    renderWithProviders(<Demo title="Saved" duration={1000} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    const toast = screen.getByText('Saved').closest('li');
    if (!toast) throw new Error('toast not rendered');
    act(() => { vi.advanceTimersByTime(600); });
    fireEvent.mouseEnter(toast);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText('Saved')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('refuses to work outside the provider', () => {
    expect(() => renderHook(() => useToast())).toThrow('useToast must be used inside ToastProvider');
  });
});

describe('InfoTip', () => {
  it('opens on focus, describes the button, and closes on Escape', async () => {
    renderWithProviders(<InfoTip label="Export proof">A public source shows sales abroad.</InfoTip>);
    const button = screen.getByRole('button', { name: 'About: Export proof' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.tab();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAccessibleDescription(/A public source shows sales abroad\./);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('opens on hover and closes shortly after the mouse leaves', () => {
    vi.useFakeTimers();
    renderWithProviders(<InfoTip label="Export proof">Explanation</InfoTip>);
    const wrapper = screen.getByRole('button').parentElement;
    if (!wrapper) throw new Error('info tip not rendered');
    fireEvent.mouseEnter(wrapper);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Explanation');
    fireEvent.mouseLeave(wrapper);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('a keyboard press toggles it; a mouse click keeps it open', () => {
    renderWithProviders(<InfoTip label="Export proof">Explanation</InfoTip>);
    const button = screen.getByRole('button');
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 1 });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.click(button, { detail: 0 });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});

describe('theme', () => {
  const DARK = '(prefers-color-scheme: dark)';
  const renderTheme = () => renderHook(() => useTheme(), { wrapper: ThemeProvider });

  it('follows the device until a choice is made', () => {
    const { result } = renderTheme();
    expect(result.current).toMatchObject({ preference: 'system', resolved: 'light', preferences: ['system', 'light', 'dark'] });
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    act(() => setMediaQuery(DARK, true));
    expect(result.current.resolved).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('remembers an explicit choice and forgets it when set back to system', () => {
    const { result } = renderTheme();
    act(() => result.current.choose('dark'));
    expect(result.current).toMatchObject({ preference: 'dark', resolved: 'dark' });
    expect(window.localStorage.getItem('ymt.theme')).toBe('dark');
    act(() => setMediaQuery(DARK, false));
    expect(result.current.resolved).toBe('dark');
    act(() => result.current.choose('system'));
    expect(window.localStorage.getItem('ymt.theme')).toBeNull();
    expect(result.current.resolved).toBe('light');
  });

  it('starts from the remembered choice, ignoring a value it does not know', () => {
    window.localStorage.setItem('ymt.theme', 'dark');
    expect(renderTheme().result.current.preference).toBe('dark');
    window.localStorage.setItem('ymt.theme', 'sepia');
    expect(renderTheme().result.current.preference).toBe('system');
  });

  it('refuses to work outside the provider', () => {
    expect(() => renderHook(() => useTheme())).toThrow('useTheme must be used inside ThemeProvider');
  });
});

describe('hooks', () => {
  it('useReducedMotion follows the setting', () => {
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    act(() => setMediaQuery('(prefers-reduced-motion: reduce)', true));
    expect(result.current).toBe(true);
  });

  it('useCountUp climbs to the target', async () => {
    const { result } = renderHook(() => useCountUp(40, 30));
    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBe(40));
  });

  it('usePageTitle sets the title, and leaves it alone without one', () => {
    const initialProps: { title: string | undefined } = { title: 'Lead flow' };
    const { rerender } = renderHook(({ title }) => usePageTitle(title), { initialProps });
    expect(document.title).toBe('Lead flow · YMT Group');
    rerender({ title: undefined });
    expect(document.title).toBe('Lead flow · YMT Group');
  });

  describe('useHotkeys', () => {
    function setup() {
      const handlers = { slash: vi.fn(), goToday: vi.fn(), goFlow: vi.fn() };
      renderWithProviders(<input aria-label="Search" />);
      renderHook(() => useHotkeys({ '/': handlers.slash, 'g t': handlers.goToday, 'g f': handlers.goFlow }));
      return handlers;
    }

    it('runs single keys and two-key sequences', async () => {
      const handlers = setup();
      await userEvent.keyboard('/');
      expect(handlers.slash).toHaveBeenCalledOnce();
      await userEvent.keyboard('gt');
      expect(handlers.goToday).toHaveBeenCalledOnce();
      await userEvent.keyboard('gxt');
      expect(handlers.goToday).toHaveBeenCalledOnce();
      await userEvent.keyboard('gG F');
      expect(handlers.goFlow).not.toHaveBeenCalled();
      await userEvent.keyboard('gf');
      expect(handlers.goFlow).toHaveBeenCalledOnce();
    });

    it('the second key of a sequence is not also a key of its own, whoever bound it', async () => {
      const goSearch = vi.fn();
      const send = vi.fn();
      renderHook(() => useHotkeys({ 'g s': goSearch }, { fallback: true }));
      renderHook(() => useHotkeys({ s: send }));
      await userEvent.keyboard('gs');
      expect(goSearch).toHaveBeenCalledOnce();
      expect(send).not.toHaveBeenCalled();
      await userEvent.keyboard('s');
      expect(send).toHaveBeenCalledOnce();
    });

    it("a screen's key wins over the same key of the frame, until the screen is gone", async () => {
      const foldSidebar = vi.fn();
      const stageBack = vi.fn();
      renderHook(() => useHotkeys({ '[': foldSidebar }, { fallback: true }));
      const page = renderHook(() => useHotkeys({ '[': stageBack }));
      await userEvent.keyboard('[[');
      expect([stageBack.mock.calls.length, foldSidebar.mock.calls.length]).toEqual([1, 0]);
      page.unmount();
      await userEvent.keyboard('[[');
      expect([stageBack.mock.calls.length, foldSidebar.mock.calls.length]).toEqual([1, 1]);
    });

    it('forgets a first key that nothing followed for a while', async () => {
      const handlers = setup();
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        await userEvent.keyboard('g');
        vi.setSystemTime(Date.now() + 5000);
        await userEvent.keyboard('t');
      } finally {
        vi.useRealTimers();
      }
      expect(handlers.goToday).not.toHaveBeenCalled();
    });

    it('ignores keys typed into a field and keys with a modifier', async () => {
      const handlers = setup();
      await userEvent.type(screen.getByLabelText('Search'), '/gt');
      await userEvent.tab();
      (document.activeElement as HTMLElement | null)?.blur();
      await userEvent.keyboard('{Control>}/{/Control}');
      expect(handlers.slash).not.toHaveBeenCalled();
      expect(handlers.goToday).not.toHaveBeenCalled();
    });
  });
});

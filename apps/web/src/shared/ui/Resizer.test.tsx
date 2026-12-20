// Resizable panes: the separator's keys, the remembered width, the reset, and the panes that use it.

import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render.tsx';
import { SidePanel } from './SidePanel.tsx';
import { SplitView } from './SplitView.tsx';

const handle = () => screen.getByRole('separator');
const master = () => document.querySelector<HTMLElement>('[data-pane="master"]')?.parentElement;

function Split() {
  return <SplitView resizeKey="test" detailOpen={false} master={<p>List</p>} detail={<p>Detail</p>} />;
}

describe('resizable panes', () => {
  it('keeps the CSS width until the user resizes, then widens with the arrow toward the outside', async () => {
    renderWithProviders(<Split />);
    expect(master()?.style.getPropertyValue('--master-w')).toBe('');
    // jsdom lays nothing out: the pane measures as the minimum, and the first step starts there.
    expect(handle()).toHaveAttribute('aria-valuenow', '240');
    handle().focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(handle()).toHaveAttribute('aria-valuenow', '256');
    expect(master()?.style.getPropertyValue('--master-w')).toBe('256px');
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    expect(handle()).toHaveAttribute('aria-valuenow', '320');
    await userEvent.keyboard('{ArrowLeft}');
    expect(handle()).toHaveAttribute('aria-valuenow', '304');
    await userEvent.keyboard('{End}');
    expect(handle()).toHaveAttribute('aria-valuenow', '720');
    await userEvent.keyboard('{Home}');
    expect(handle()).toHaveAttribute('aria-valuenow', '240');
  });

  it('remembers the width per pane and forgets it on a double-click', () => {
    window.localStorage.setItem('ymt.pane.split.test', '500');
    const { unmount } = renderWithProviders(<Split />);
    expect(handle()).toHaveAttribute('aria-valuenow', '500');
    fireEvent.doubleClick(handle());
    expect(master()?.style.getPropertyValue('--master-w')).toBe('');
    expect(window.localStorage.getItem('ymt.pane.split.test')).toBeNull();
    unmount();
  });

  it('clamps a stored width and ignores one that is not a number', () => {
    window.localStorage.setItem('ymt.pane.split.test', '5000');
    const { unmount } = renderWithProviders(<Split />);
    expect(handle()).toHaveAttribute('aria-valuenow', '720');
    unmount();
    window.localStorage.setItem('ymt.pane.split.test', 'wide');
    renderWithProviders(<Split />);
    expect(master()?.style.getPropertyValue('--master-w')).toBe('');
  });

  it('follows the pointer from the edge the handle sits on', () => {
    renderWithProviders(<SidePanel open onClose={() => undefined} title="Version" />);
    const panel = screen.getByRole('complementary', { name: 'Version' });
    panel.getBoundingClientRect = () => ({ left: 600, right: 1000, top: 0, bottom: 800, width: 400, height: 800, x: 600, y: 0, toJSON: () => ({}) });
    const separator = handle();
    separator.setPointerCapture = () => undefined;
    separator.releasePointerCapture = () => undefined;
    // An end panel in LTR: its handle is on the left, so moving left widens it.
    act(() => { fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 600 }); });
    act(() => { fireEvent.pointerMove(separator, { pointerId: 1, clientX: 450 }); });
    act(() => { fireEvent.pointerUp(separator, { pointerId: 1, clientX: 450 }); });
    expect(separator).toHaveAttribute('aria-valuenow', '550');
    expect(panel.style.getPropertyValue('--panel-w')).toBe('550px');
    expect(window.localStorage.getItem('ymt.pane.side-panel')).toBe('550');
  });
});

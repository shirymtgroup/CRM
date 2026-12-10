import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createTestQueryClient } from '@/test/TestProviders.tsx';
import { useAction } from './useAction.ts';

function setup<Args extends unknown[], Result>(action: (...args: Args) => Promise<Result>, invalidates?: string[][]) {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, ...renderHook(() => useAction(action, { invalidates }), { wrapper }) };
}

describe('useAction', () => {
  it('runs the action with its arguments and resolves to the result', async () => {
    const { result } = setup((a: number, b: number) => Promise.resolve(a + b));
    let sum: number | undefined;
    await act(async () => {
      sum = await result.current.run(2, 3);
    });
    expect(sum).toBe(5);
    expect(result.current).toMatchObject({ busy: false, error: null });
  });

  it('is busy while the action runs', async () => {
    let finish: (value: string) => void = () => undefined;
    const { result } = setup(() => new Promise<string>((resolve) => { finish = resolve; }));
    act(() => { void result.current.run(); });
    await waitFor(() => expect(result.current.busy).toBe(true));
    await act(async () => finish('done'));
    await waitFor(() => expect(result.current.busy).toBe(false));
  });

  it('resolves to undefined on failure, keeps the message, and clears it on request', async () => {
    const { result } = setup(() => Promise.reject(new Error('The deal is already closed')));
    let outcome: unknown = 'not run';
    await act(async () => {
      outcome = await result.current.run();
    });
    expect(outcome).toBeUndefined();
    await waitFor(() => expect(result.current.error).toBe('The deal is already closed'));
    act(() => result.current.clearError());
    await waitFor(() => expect(result.current.error).toBeNull());
  });

  it('refreshes the named queries after success only', async () => {
    const action = vi.fn<(ok: boolean) => Promise<void>>((ok) => (ok ? Promise.resolve() : Promise.reject(new Error('no'))));
    const { result, queryClient } = setup(action, [['companies']]);
    queryClient.setQueryData(['companies', 'list'], []);
    queryClient.setQueryData(['leads', 'list'], []);
    await act(async () => { await result.current.run(false); });
    expect(queryClient.getQueryState(['companies', 'list'])?.isInvalidated).toBe(false);
    await act(async () => { await result.current.run(true); });
    expect(queryClient.getQueryState(['companies', 'list'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['leads', 'list'])?.isInvalidated).toBe(false);
  });
});

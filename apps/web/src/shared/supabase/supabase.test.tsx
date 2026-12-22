import { renderHook } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { createQueryClient } from './queryClient.ts';
import { SupabaseError, throwIfError, unwrap, unwrapCount } from './result.ts';
import { useRealtimeInvalidation } from './useRealtimeInvalidation.ts';

describe('unwrap', () => {
  it('returns the data of a successful answer, null included', () => {
    expect(unwrap({ data: [{ id: 1 }], error: null })).toEqual([{ id: 1 }]);
    expect(unwrap({ data: null, error: null })).toBeNull();
  });

  it('throws a readable error with the details and the code', () => {
    const failure = { message: 'new row violates row-level security policy', details: 'table "leads"', hint: null, code: '42501' };
    expect(() => unwrap({ data: null, error: failure })).toThrow('new row violates row-level security policy – table "leads"');
    try {
      unwrap({ data: null, error: failure });
    } catch (error) {
      expect(error).toBeInstanceOf(SupabaseError);
      expect(error).toMatchObject({ code: '42501', name: 'SupabaseError' });
    }
  });
});

describe('unwrapCount', () => {
  it('returns the count', () => {
    expect(unwrapCount({ count: 35, error: null })).toBe(35);
    expect(unwrapCount({ count: 0, error: null })).toBe(0);
  });

  it('throws on an error or when no count was asked for', () => {
    expect(() => unwrapCount({ count: null, error: { message: 'permission denied' } })).toThrow('permission denied');
    expect(() => unwrapCount({ count: null, error: null })).toThrow('did not ask for a count');
  });
});

describe('throwIfError', () => {
  it('throws only when there is an error', () => {
    expect(() => throwIfError(null)).not.toThrow();
    expect(() => throwIfError({ message: 'Signups not allowed' })).toThrow('Signups not allowed');
  });
});

describe('createQueryClient', () => {
  it('uses the agreed defaults', () => {
    expect(createQueryClient().getDefaultOptions().queries).toEqual({ staleTime: 30_000, gcTime: 300_000, retry: 1, refetchOnWindowFocus: true });
  });
});

describe('useRealtimeInvalidation', () => {
  function subscribe() {
    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    fakeSupabase.channel.mockReturnValue(channel);
    const queryClient = createQueryClient();
    const view = renderHook(() => useRealtimeInvalidation(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });
    const onChange = channel.on.mock.calls[0]?.[2] as (change: { table: string }) => void;
    return { channel, queryClient, onChange, view };
  }

  it('listens to every change in the public schema', () => {
    const { channel } = subscribe();
    expect(channel.on).toHaveBeenCalledWith('postgres_changes', { event: '*', schema: 'public' }, expect.any(Function));
    expect(channel.subscribe).toHaveBeenCalledOnce();
  });

  it('marks the queries of the changed table as stale, and no others', () => {
    const { queryClient, onChange } = subscribe();
    queryClient.setQueryData(['companies', 'list', { search: '' }], []);
    queryClient.setQueryData(['companies', 'detail', 'c1'], {});
    queryClient.setQueryData(['leads', 'list'], []);
    onChange({ table: 'companies' });
    const stale = (key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(['companies', 'list', { search: '' }])).toBe(true);
    expect(stale(['companies', 'detail', 'c1'])).toBe(true);
    expect(stale(['leads', 'list'])).toBe(false);
  });

  it('also refreshes the queries assembled from the changed table', () => {
    const { queryClient, onChange } = subscribe();
    queryClient.setQueryData(['leads', 'flow', { owner: 'me' }], []);
    queryClient.setQueryData(['leads', 'review', 'review'], []);
    queryClient.setQueryData(['leads', 'detail', 1], {});
    queryClient.setQueryData(['companies', 'detail', 7], {});
    onChange({ table: 'exclusions' });
    expect(queryClient.getQueryState(['leads', 'review', 'review'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['leads', 'flow', { owner: 'me' }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['companies', 'detail', 7])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['leads', 'detail', 1])?.isInvalidated).toBe(false);
    onChange({ table: 'drafts' });
    expect(queryClient.getQueryState(['leads', 'detail', 1])?.isInvalidated).toBe(true);
  });

  it('refreshes the review queue and the lead\'s evidence when people, facts, offerings or template versions change', () => {
    for (const table of ['contacts', 'evidence_facts', 'offerings', 'search_template_versions']) {
      const { queryClient, onChange, view } = subscribe();
      queryClient.setQueryData(['leads', 'review', 'queue'], []);
      queryClient.setQueryData(['leads', 'evidence', 12], {});
      queryClient.setQueryData(['leads', 'flow', { owner: 'me' }], []);
      onChange({ table });
      expect(queryClient.getQueryState(['leads', 'review', 'queue'])?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(['leads', 'evidence', 12])?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(['leads', 'flow', { owner: 'me' }])?.isInvalidated).toBe(table === 'contacts');
      view.unmount();
    }
  });

  it('refreshes the research metrics and template pages when sessions change, and the watch lists when entries change', () => {
    const { queryClient, onChange } = subscribe();
    queryClient.setQueryData(['leads', 'metrics', { from: 'a', to: 'b' }], []);
    queryClient.setQueryData(['search_templates', 'detail', 3], {});
    queryClient.setQueryData(['watch_lists', 'list'], []);
    onChange({ table: 'search_sessions' });
    expect(queryClient.getQueryState(['leads', 'metrics', { from: 'a', to: 'b' }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['search_templates', 'detail', 3])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['watch_lists', 'list'])?.isInvalidated).toBe(false);
    onChange({ table: 'watch_list_entries' });
    expect(queryClient.getQueryState(['watch_lists', 'list'])?.isInvalidated).toBe(true);
  });

  it('closes the channel when the shell goes away', () => {
    const { channel, view } = subscribe();
    view.unmount();
    expect(fakeSupabase.removeChannel).toHaveBeenCalledWith(channel);
  });
});

describe('client', () => {
  it('explains what to do when the configuration is missing', async () => {
    vi.doUnmock('@/shared/supabase/client.ts');
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', '');
    await expect(import('./client.ts')).rejects.toThrow('VITE_SUPABASE_URL is not set. Copy apps/web/.env.example');
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    await expect(import('./client.ts')).rejects.toThrow('VITE_SUPABASE_PUBLISHABLE_KEY is not set');
    vi.unstubAllEnvs();
  });
});

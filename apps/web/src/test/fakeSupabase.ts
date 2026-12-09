// Stands in for the Supabase client in every test (wired up in setup.ts). Each test sets the answers it needs:
//   fakeSupabase.from.mockReturnValue(...)

import { vi } from 'vitest';

export const fakeSupabase = {
  auth: {
    onAuthStateChange: vi.fn(),
    signInWithOAuth: vi.fn(),
    signOut: vi.fn(),
  },
  from: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
};

// Stands in for the Supabase client in every test (wired up in setup.ts). Each test sets the answers it needs:
//   fakeSupabase.from.mockReturnValue(...)        or, for whole queries, answerTables() from ./fakeQuery.ts

import { vi } from 'vitest';

export const fakeSupabase = {
  auth: {
    onAuthStateChange: vi.fn(),
    signInWithOAuth: vi.fn(),
    signOut: vi.fn(),
  },
  from: vi.fn(),
  rpc: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
};

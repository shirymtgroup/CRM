// The one Supabase client of the app. The address and the publishable key are public by design:
// the database's access policies decide what a caller may read or change.

import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set. Copy apps/web/.env.example to apps/web/.env.local and fill it in.`);
  return value;
}

export const supabase = createClient<Database>(
  required('VITE_SUPABASE_URL', import.meta.env.VITE_SUPABASE_URL),
  required('VITE_SUPABASE_PUBLISHABLE_KEY', import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
);

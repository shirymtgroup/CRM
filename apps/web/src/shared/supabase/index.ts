// The Supabase client itself is imported from './client.ts' by api.ts files only (enforced by lint).
export type { Database, Json, Tables, TablesInsert, TablesUpdate } from './database.types.ts';
export { createQueryClient } from './queryClient.ts';
export { SupabaseError, throwIfError, unwrap, unwrapCount, type SupabaseFailure } from './result.ts';
export { useRealtimeInvalidation } from './useRealtimeInvalidation.ts';

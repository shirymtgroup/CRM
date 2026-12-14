// The shared rules, imported by relative path so the same import works in Node (the tests) and in Deno (the Supabase
// function), with no import map to keep in step.
export * from '../../domain/src/index.ts';

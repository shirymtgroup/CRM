// Lint for everything but the web app, which has its own config (apps/web/eslint.config.js) for React and its layers.
// The rules are docs/CODING_STANDARDS.md and docs/ARCHITECTURE.md. The old app (client/, server/, shared/) is frozen.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const NO_CLOCK = [
  { object: 'Math', property: 'random', message: 'A rule gives the same answer for the same input: take the value as an argument.' },
  { object: 'Date', property: 'now', message: 'Take `now` as an argument, with new Date() as its default.' },
];
const NO_IO = ['fetch', 'console', 'process', 'Deno', 'window', 'document', 'localStorage', 'Buffer', 'setTimeout', 'setInterval']
  .map((name) => ({ name, message: 'packages/domain is pure: input in, result out.' }));
const NO_RUNTIME = ['process', 'Deno', 'Buffer', 'window', 'document']
  .map((name) => ({ name, message: 'packages/mcp runs in Deno and in Node: web-standard APIs only; the runtime is passed in.' }));

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/coverage/**', 'apps/**', 'client/**', 'server/**', 'shared/**', 'design/**'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: { eqeqeq: ['error', 'always', { null: 'ignore' }], '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }] },
  },
  {
    files: ['packages/*/{src,tests}/**/*.ts', 'tools/*/src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-deprecated': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
    },
  },
  {
    files: ['packages/domain/src/**'],
    rules: {
      'no-restricted-globals': ['error', ...NO_IO],
      'no-restricted-properties': ['error', ...NO_CLOCK],
      'no-restricted-imports': ['error', { patterns: [{ regex: '^(?!\\./)', message: 'packages/domain imports nothing outside itself.' }] }],
    },
  },
  {
    files: ['packages/mcp/src/**'],
    rules: {
      'no-restricted-globals': ['error', ...NO_RUNTIME],
      'no-restricted-properties': ['error', ...NO_CLOCK],
      'no-restricted-imports': ['error', { patterns: [
        { regex: '^(?!\\.)', message: 'packages/mcp has no dependencies: what it needs is passed in (see http.ts).' },
        { regex: '^\\.\\./\\.\\./(?!\\.\\./)|supabase|apps/', message: 'packages/mcp imports only itself and, through domain.ts, packages/domain.' },
      ] }],
    },
  },
  { files: ['packages/mcp/src/domain.ts'], rules: { 'no-restricted-imports': 'off' } },
  // One-time import scripts: they stop on bad data, so an asserted value is checked by the run and its rehearsal.
  { files: ['tools/**'], rules: { '@typescript-eslint/no-non-null-assertion': 'off', 'no-control-regex': 'off' } },
  { files: ['supabase/functions/**'], languageOptions: { globals: { Deno: 'readonly' } } },
);

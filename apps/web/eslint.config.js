import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Import directions (docs/REWRITE_PLAN.md section 4): shared code knows nothing about features or the shell,
// and screens reach Supabase only through their area's api.ts.
const restrict = (patterns) => ['error', { patterns }];

export default tseslint.config(
  { ignores: ['dist', 'dist-e2e', 'test-results', 'playwright-report', 'storybook-static', 'coverage', 'public', 'src/shared/supabase/database.types.ts'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['src/shared/**'],
    rules: {
      'no-restricted-imports': restrict([
        { group: ['@/features/*', '@/features/**', '@/app/*', '@/app/**'], message: 'shared/ must not import from features/ or app/.' },
      ]),
    },
  },
  {
    files: ['src/features/**'],
    rules: {
      'no-restricted-imports': restrict([
        { group: ['@/app/*', '@/app/**'], message: 'features/ must not import from app/.' },
      ]),
    },
  },
  {
    files: ['src/features/*/pages/**', 'src/features/*/components/**', 'src/features/*/hooks/**'],
    rules: {
      'no-restricted-imports': restrict([
        { group: ['@/app/*', '@/app/**'], message: 'features/ must not import from app/.' },
        { group: ['@/shared/supabase/client*'], message: "Screens reach Supabase through their area's api.ts." },
      ]),
    },
  },
  {
    files: ['src/app/**'],
    rules: {
      'no-restricted-imports': restrict([
        { group: ['@/shared/supabase/client*'], message: "Screens reach Supabase through their area's api.ts." },
      ]),
    },
  },
  { files: ['vite.config.ts', 'eslint.config.js', '.storybook/**'], languageOptions: { globals: { ...globals.node } } },
  // The browser tests run in Node (Playwright); `use` in a fixture is Playwright's, not React's.
  { files: ['e2e/**'], languageOptions: { globals: { ...globals.node } }, rules: { 'react-hooks/rules-of-hooks': 'off' } },
);

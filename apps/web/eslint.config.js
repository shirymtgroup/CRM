import js from '@eslint/js';
import query from '@tanstack/eslint-plugin-query';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// The rules of docs/CODING_STANDARDS.md, docs/ARCHITECTURE.md and docs/DESIGN_PRACTICES.md that a linter can see. The
// ones that need the whole import graph or the database are tests: tools/repo-rules and supabase/tests.

const TESTS = ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/*.stories.tsx', 'e2e/**'];

// ---- Import directions (docs/ARCHITECTURE.md). `**/` also catches a relative path into the same place.
const NO_CLIENT = { group: ['**/supabase/client*'], message: "Only an area's api.ts talks to Supabase; add the read or write there." };
const NO_APP = { group: ['**/app/**'], message: 'features/ and shared/ must not import from app/.' };
const NO_FEATURES = { group: ['**/features/**'], message: 'shared/ must not import from features/.' };
const PUBLIC_ONLY = {
  regex: '^@/features/[^/]+/(?!index\\.ts$|components/|hooks/)',
  message: "Of another area import only its index.ts, components/ or hooks/; export what you need from its index.ts.",
};
const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

// ---- Class names (docs/DESIGN_PRACTICES.md): checked in every string and template of a component.
const inStrings = (pattern, message) => [
  { selector: `Literal[value=/${pattern}/]`, message }, { selector: `TemplateElement[value.raw=/${pattern}/]`, message },
];
const START = '(^|[\\s:])';
const PHYSICAL = `${START}-?((m|p|border-|rounded-|scroll-m|scroll-p)[lr]-|(left|right)-(?!1\\u002F2)|(text|float|clear)-(left|right)\\b|border-[lr]\\b)`;
const PALETTE = `${START}(bg|text|border|ring|fill|stroke|from|via|to|outline|divide|shadow)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}\\b`;
const RAW_COLOUR = `-\\[(#|rgb|hsl|oklch)`;
const WORDS = '[A-Za-z\\u0590-\\u05FF]{2}';
const NAMES = '^\\s*(YMT Group|LinkedIn)\\s*$';

export default tseslint.config(
  { ignores: ['dist', 'dist-e2e', 'test-results', 'playwright-report', 'storybook-static', 'coverage', 'public', 'src/shared/supabase/database.types.ts'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  ...tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  ...query.configs['flat/recommended'],
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      eqeqeq: 'error',
      'no-console': ['error', { allow: ['error'] }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  // Rules that need types: a lost promise is a lost error, and a switch must name every value of a union.
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: TESTS,
    rules: {
      '@typescript-eslint/no-deprecated': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      'no-restricted-syntax': ['error',
        { selector: "CallExpression[callee.name=/^use(Suspense|Infinite)?Quer(y|ies)$/] Property[key.name='queryFn']", message: "Write the read as a queryOptions() factory in the area's api.ts." },
        ...inStrings(PHYSICAL, 'Use the logical class (ms, pe, start, end, text-start …): the app is right-to-left first.'),
        ...inStrings(PALETTE, 'Use a design token (bg-surface, text-danger-fg …), not a Tailwind palette colour.'),
        ...inStrings(RAW_COLOUR, 'Use a design token: colours live in shared/ui/tokens.css.'),
        { selector: `JSXText[value=/${WORDS}/]:not([value=/${NAMES}/])`, message: 'Text a person reads comes from t(): add the key to strings/en.ts and he.ts.' },
        { selector: `JSXAttribute[name.name=/^(aria-label|title|placeholder|alt|label)$/] > Literal[value=/${WORDS}/]:not([value=/${NAMES}/])`, message: 'Text a person reads comes from t(): add the key to strings/en.ts and he.ts.' },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [...TESTS, 'src/shared/lib/storage.ts'],
    rules: {
      'no-restricted-properties': ['error', ...['localStorage', 'sessionStorage'].map((property) => (
        { object: 'window', property, message: 'Browsers may refuse storage: use shared/lib/storage.ts.' }))],
      'no-restricted-globals': ['error', ...['localStorage', 'sessionStorage'].map((name) => (
        { name, message: 'Browsers may refuse storage: use shared/lib/storage.ts.' }))],
    },
  },
  // One block per zone: a later block replaces the patterns of an earlier one, so each names all of its own.
  { files: ['src/app/**'], ignores: TESTS, rules: restrict(NO_CLIENT) },
  { files: ['src/shared/**'], ignores: TESTS, rules: restrict(NO_FEATURES, NO_APP) },
  { files: ['src/features/**'], ignores: TESTS, rules: restrict(NO_APP, NO_CLIENT, PUBLIC_ONLY) },
  { files: ['src/features/*/api.ts'], rules: restrict(NO_APP, PUBLIC_ONLY) },
  { files: ['vite.config.ts', 'eslint.config.js', '.storybook/**'], languageOptions: { globals: { ...globals.node } } },
  // The browser tests run in Node (Playwright); `use` in a fixture is Playwright's, not React's.
  { files: ['e2e/**'], languageOptions: { globals: { ...globals.node } }, rules: { 'react-hooks/rules-of-hooks': 'off' } },
  { files: ['e2e/serve.ts', 'e2e/bundle-report.ts'], rules: { 'no-console': 'off' } },
);

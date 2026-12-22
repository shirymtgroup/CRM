// The documents people and agents work from: short enough to be read, and pointing at things that exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ROOT, exists, filesIn, read } from '../src/repo.mjs';

const RULES = filesIn('.claude/rules', /\.md$/);
const STANDARDS = ['docs/ARCHITECTURE.md', 'docs/CODING_STANDARDS.md', 'docs/DESIGN_PRACTICES.md'];

test('CLAUDE.md and each rule file stay short: they are read into every session they apply to', () => {
  const lines = (file) => read(file).trimEnd().split('\n').length;
  assert.ok(lines('CLAUDE.md') <= 120, `CLAUDE.md has ${lines('CLAUDE.md')} lines; move detail to docs/ or a rule file`);
  assert.ok(RULES.length > 0);
  for (const file of RULES) assert.ok(lines(file) <= 60, `${file} has ${lines(file)} lines`);
});

test('every rule file names the files it applies to, and there are such files', () => {
  const all = ['package.json', ...['apps', 'packages', 'supabase', 'tools', '.github'].flatMap((folder) => filesIn(folder))];
  for (const file of RULES) {
    const front = /^---\npaths:\n((?: {2}- ".+"\n)+)---\n/.exec(read(file));
    assert.ok(front, `${file} must start with a "paths:" list (each glob in double quotes)`);
    for (const [, glob] of front[1].matchAll(/- "(.+)"/g)) {
      assert.ok(all.some((name) => path.posix.matchesGlob(name, glob)), `${file}: no file matches ${glob}`);
    }
  }
});

test('a path named in the standards, the rules or CLAUDE.md exists', () => {
  const gone = [];
  for (const file of ['CLAUDE.md', ...RULES, ...STANDARDS]) {
    for (const [, name] of read(file).matchAll(/`((?:apps|packages|supabase|tools|docs|design|plugins|\.github|\.claude)\/[^`\s*<>{}]+)`/g)) {
      if (!exists(name)) gone.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(gone, []);
});

test('a business rule named in the code (R-…) is in the rule inventory', () => {
  const known = new Set(read('docs/rule-inventory.md').match(/R-[A-Z]+-\d+/g));
  assert.ok(known.size > 300);
  const unknown = ['apps/web/src', 'apps/web/e2e', 'packages', 'supabase/migrations', 'supabase/tests', 'tools'].flatMap((folder) => filesIn(folder, /\.(tsx?|mjs|sql)$/))
    .flatMap((file) => [...new Set(read(file).match(/\bR-[A-Z]+-\d+/g))].filter((rule) => !known.has(rule)).map((rule) => `${file}: ${rule}`));
  assert.deepEqual(unknown, []);
});

test('every tool of the MCP server is in docs/AGENT_ACCESS.md', async () => {
  const names = filesIn('packages/mcp/src/tools', /\.ts$/).flatMap((file) => [...read(file).matchAll(/defineTool<?[\s\S]*?\n {2}name: '(\w+)'/g)].map((match) => match[1]));
  assert.ok(names.length >= 20, `only ${names.length} tools found under ${ROOT}`);
  const guide = read('docs/AGENT_ACCESS.md');
  assert.deepEqual(names.filter((name) => !guide.includes(`\`${name}\``)), []);
});

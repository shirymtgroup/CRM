// docs/CODING_STANDARDS.md, "Workflows and dependencies": what runs with the project's secrets is a known version, and
// every workspace's checks run before a deployment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filesIn, read } from '../src/repo.mjs';

const FOLDER = '.github/workflows';
const workflows = filesIn(FOLDER, /\.ya?ml$/).map((file) => ({ file, text: read(file) }));
const ci = read(`${FOLDER}/ci.yml`);

test('an action is this repository\'s own or pinned to a full commit, with its version beside it', () => {
  const wrong = workflows.flatMap(({ file, text }) => [...text.matchAll(/^\s*-?\s*uses:\s*(.+)$/gm)].map((m) => m[1])
    .filter((name) => !name.startsWith('./') && !/@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(name)).map((name) => `${file}: ${name}`));
  assert.deepEqual(wrong, []);
});

test('a package run with npx has an exact version', () => {
  const versions = workflows.flatMap(({ file, text }) => [
    ...[...text.matchAll(/npx --yes ([^\s"]+)/g)].map((m) => ({ file, name: m[1] })),
    ...[...text.matchAll(/SUPABASE_CLI: (\S+)/g)].map((m) => ({ file, name: m[1] })),
  ]);
  assert.ok(versions.length >= 3);
  assert.deepEqual(versions.filter(({ name }) => !/@\d+\.\d+\.\d+$/.test(name)), []);
  const supabase = new Set(versions.map((v) => v.name).filter((name) => name.startsWith('supabase@')));
  assert.equal(supabase.size, 1, `one version of the Supabase CLI everywhere: ${[...supabase]}`);
});

test('a workflow starts with read-only permissions and does not run code of a stranger\'s pull request with secrets', () => {
  for (const { file, text } of workflows) {
    assert.match(text, /^permissions:\n {2}contents: read$/m, `${file} sets no top-level permissions`);
    assert.doesNotMatch(text, /pull_request_target|workflow_run/, file);
  }
});

test('no ${{ }} inside a script: values reach it through env', () => {
  const wrong = [];
  for (const { file, text } of workflows) {
    let script = null; // the indentation of the `run:` key while inside its block
    text.split('\n').forEach((line, index) => {
      const indent = line.search(/\S/);
      if (script !== null && indent !== -1 && indent <= script) script = null;
      const run = /^(\s*(?:- )?)run:/.exec(line);
      if (run) script = run[1].length;
      if (script !== null && line.includes('${{')) wrong.push(`${file}:${index + 1}`);
    });
  }
  assert.deepEqual(wrong, []);
});

test('CI runs the tests, types and lint of every workspace', () => {
  const missing = [];
  for (const file of ['supabase/package.json', ...filesIn('packages', /^packages\/[^/]+\/package\.json$/), ...filesIn('tools', /^tools\/[^/]+\/package\.json$/),
    ...filesIn('apps', /^apps\/[^/]+\/package\.json$/)]) {
    const folder = file.replace('/package.json', '');
    const scripts = JSON.parse(read(file)).scripts ?? {};
    for (const [script, command] of [['test', `npm test -w ${folder}`], ['typecheck', `npm run typecheck -w ${folder}`], ['lint', `npm run lint -w ${folder}`]]) {
      if (script in scripts && !ci.includes(command)) missing.push(command);
    }
  }
  for (const command of ['npm run lint', 'npm run typecheck']) if (!new RegExp(`${command}(?! -w)`).test(ci)) missing.push(command);
  assert.deepEqual(missing, []);
});

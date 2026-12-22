// docs/ARCHITECTURE.md: the parts that need the whole import graph. ESLint checks the direction of single imports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEB, exists, filesIn, importCycles, importsOf, isTestCode, read } from '../src/repo.mjs';

const CODE = /\.tsx?$/;
const web = filesIn(WEB, CODE).filter((file) => !isTestCode(file));
const areaOf = (file) => /^apps\/web\/src\/features\/([^/]+)\//.exec(file)?.[1] ?? null;
const areas = [...new Set(web.map(areaOf).filter(Boolean))].sort();

test('the helper sees a circle, and only a circle', () => {
  assert.deepEqual(importCycles(new Map([['a', ['b']], ['b', ['c']], ['c', ['a']], ['d', ['a']]])).map((group) => group.sort()), [['a', 'b', 'c']]);
  assert.deepEqual(importCycles(new Map([['a', ['b', 'c']], ['b', ['c']], ['c', []]])), []);
});

for (const [name, files] of Object.entries({
  'the web app': web,
  'packages/domain': filesIn('packages/domain/src', CODE),
  'packages/mcp': filesIn('packages/mcp/src', CODE),
})) {
  test(`${name}: no file imports itself in a circle`, () => {
    assert.ok(files.length > 5);
    const graph = new Map(files.map((file) => [file, importsOf(file).filter((i) => !i.typeOnly && !i.lazy).map((i) => i.to)]));
    assert.deepEqual(importCycles(graph), []);
  });
}

test('an area uses only the index.ts, components/ and hooks/ of another area, and names it by its @/ address', () => {
  const wrong = [];
  for (const file of web.filter((f) => areaOf(f))) {
    for (const { to, line } of importsOf(file)) {
      const other = areaOf(to);
      if (other === null || other === areaOf(file)) continue;
      if (!/^(index\.ts$|components\/|hooks\/)/.test(to.split('/').slice(5).join('/'))) wrong.push(`${file}:${line} imports ${to}`);
      else if (!read(file).split('\n').some((text) => text.includes(to.replace(`${WEB}/`, '@/')))) wrong.push(`${file}:${line} imports ${to} by a relative path`);
    }
  }
  assert.deepEqual(wrong, []);
});

// Areas that use each other, directly or through others, can only be understood and changed together. When this fails,
// move what both need to the lower area, to a new one below them (companyPicker, markets), to shared/ or to packages/domain,
// or let the page that shows both put them together.
test('areas do not depend on each other in a circle', () => {
  const uses = new Map(areas.map((area) => [area, new Set()]));
  for (const file of web.filter((f) => areaOf(f))) {
    for (const { to, typeOnly } of importsOf(file)) {
      const other = areaOf(to);
      if (!typeOnly && other !== null && other !== areaOf(file)) uses.get(areaOf(file)).add(other);
    }
  }
  assert.deepEqual(importCycles(new Map([...uses].map(([area, others]) => [area, [...others]]))), []);
});

test('every area has an index.ts, and every api.ts has its test', () => {
  for (const area of areas) assert.ok(exists(`${WEB}/features/${area}/index.ts`), `features/${area} has no index.ts`);
  const untested = web.filter((file) => file.endsWith('/api.ts') && !exists(file.replace(/\.ts$/, '.test.ts')));
  assert.deepEqual(untested, []);
});

test('every component file of shared/ui is shown in a story', () => {
  const ui = `${WEB}/shared/ui`;
  const stories = filesIn(ui, /\.stories\.tsx$/).map(read).join('\n');
  // They draw nothing of their own.
  const INVISIBLE = ['online.tsx'];
  const unseen = filesIn(ui, /\.tsx$/).filter((file) => !isTestCode(file) && !INVISIBLE.includes(file.slice(ui.length + 1))).filter((file) => {
    const names = [...read(file).matchAll(/export (?:function|const) (\w+)/g)].map((match) => match[1]);
    return !names.some((name) => new RegExp(`\\b${name}\\b`).test(stories));
  });
  assert.deepEqual(unseen, []);
});

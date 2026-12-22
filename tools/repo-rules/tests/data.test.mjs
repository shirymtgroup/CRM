// docs/ARCHITECTURE.md, "Reading and refreshing": query keys that live updates can find, and reads with an end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { WEB, filesIn, isTestCode, lineOf, parse, walk } from '../src/repo.mjs';

const files = filesIn(WEB, /\.tsx?$/).filter((file) => !isTestCode(file) && !file.endsWith('database.types.ts'));

function tableNames() {
  const names = [];
  walk(parse(`${WEB}/shared/supabase/database.types.ts`), (node) => {
    if (ts.isPropertySignature(node) && node.name.getText() === 'Tables' && ts.isTypeLiteralNode(node.type)) {
      names.push(...node.type.members.filter(ts.isPropertySignature).map((member) => member.name.getText()));
    }
  });
  return new Set(names);
}

// First parts of a query key that are not a table, and what they read. Live updates never refresh these.
const NOT_TABLES = { oauth: 'Supabase Auth: the consent request and the approved clients' };

test('every query key starts with the table it reads, so a change of a row refreshes it', () => {
  const tables = tableNames();
  assert.ok(tables.size >= 20);
  const wrong = [];
  let seen = 0;
  const check = (key, file) => {
    if (!ts.isArrayLiteralExpression(key) || !key.elements[0] || !ts.isStringLiteral(key.elements[0])) return;
    seen += 1;
    const first = key.elements[0].text;
    if (!tables.has(first) && !(first in NOT_TABLES)) wrong.push(`${file}:${lineOf(key)} '${first}'`);
  };
  for (const file of files) {
    walk(parse(file), (node) => {
      if (ts.isPropertyAssignment(node) && node.name.getText() === 'queryKey') check(node.initializer, file);
      const list = (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) && /^(invalidates|\w*INVALIDATES)$/.test(node.name.getText()) ? node.initializer : null;
      const keys = list && ts.isAsExpression(list) ? list.expression : list;
      if (keys && ts.isArrayLiteralExpression(keys)) for (const key of keys.elements) check(key, file);
      if (ts.isVariableDeclaration(node) && node.name.getText() === 'ALSO_REFRESH') {
        walk(node, (inner) => {
          if (ts.isPropertyAssignment(inner) && !tables.has(inner.name.getText())) wrong.push(`${file}:${lineOf(inner)} '${inner.name.getText()}'`);
          if (ts.isArrayLiteralExpression(inner)) check(inner, file);
        });
      }
    });
  }
  assert.ok(seen > 60, `only ${seen} keys found`);
  assert.deepEqual(wrong, []);
});

// The database answers with at most 1,000 rows and does not say that it cut the rest. A list read therefore has a
// .limit() the screen reports, or reads to the end with readAll(). These have neither, because the rows are few by nature:
const FEW_ROWS = {
  mandateOptionsQuery: 'the search templates',
  companyContactsQuery: 'the people of one company',
  settingRows: 'the settings named',
  offeringsQuery: 'the catalogue of offerings',
  watchListsQuery: 'the watch lists (their entries are counted, not read)',
  leadMeetingsQuery: 'the meetings of one lead',
  openLeadsQuery: 'the open leads of one company',
  leadDraftsQuery: 'the drafts of one lead',
  messageTemplatesQuery: 'the two follow-up templates per language',
  peopleQuery: 'the allow-list',
  companyTasksQuery: 'the tasks of one company',
  sessionLeadsQuery: 'the leads of one session (at most 20)',
};
/** Builders of a query that the caller ends. */
const UNFINISHED = { flowRows: ['fetchLeadFlowBoard', 'leadFlowCardQuery'] };
const ENDS = /\.(limit|range|single|maybeSingle)\(|head: true/;

/** The name of the outermost function around a node. */
function functionNameAround(node) {
  let name = null;
  for (let at = node; at; at = at.parent) {
    if (ts.isFunctionDeclaration(at) && at.name) name = at.name.text;
    else if (ts.isVariableDeclaration(at) && at.initializer && ts.isArrowFunction(at.initializer)) name = at.name.getText();
  }
  return name;
}

test('every list read has an end: .limit(), readAll(), or a reason in FEW_ROWS', () => {
  const endless = [];
  const used = new Set();
  let reads = 0;
  for (const file of files.filter((f) => /\/features\/[^/]+\/api\.ts$/.test(f))) {
    walk(parse(file), (node) => {
      if (!ts.isCallExpression(node) || node.expression.getText().replace(/\s/g, '') !== 'supabase.from') return;
      // The whole chain, and the statements around it: a filter added later still ends the same query.
      let chain = node;
      while (ts.isPropertyAccessExpression(chain.parent) || (ts.isCallExpression(chain.parent) && chain.parent.expression === chain)) chain = chain.parent;
      if (/\.(insert|update|delete|upsert)\(/.test(chain.getText())) return;
      reads += 1;
      if (ENDS.test(chain.getText())) return;
      if (ts.isVariableDeclaration(chain.parent)) {
        const variable = chain.parent.name.getText();
        let body = chain;
        while (!ts.isBlock(body)) body = body.parent;
        if (new RegExp(`await ${variable}\\b[^;]*${ENDS.source.split('|head')[0]}`).test(body.getText())) return;
      }
      const name = functionNameAround(node);
      if (name in FEW_ROWS || name in UNFINISHED) used.add(name);
      else endless.push(`${file}:${lineOf(node)} ${name}`);
    });
  }
  assert.ok(reads > 40, `only ${reads} reads found`);
  assert.deepEqual(endless, []);
  assert.deepEqual([...Object.keys(FEW_ROWS), ...Object.keys(UNFINISHED)].filter((name) => !used.has(name)), [], 'no longer needed on the list');
});

// Reads the repository for the tests: files, and what a TypeScript file imports.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const WEB = 'apps/web/src';

export const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
export const exists = (file) => existsSync(path.join(ROOT, file));

/** The files under a folder, as paths from the root with forward slashes. */
export function filesIn(folder, matches = /./) {
  if (!exists(folder)) return [];
  return readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/node_modules|coverage|[\\/]dist/.test(entry.parentPath))
    .map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'))
    .filter((file) => matches.test(file)).sort();
}

export const isTestCode = (file) => /\.(test|stories)\.|\/test\//.test(file);

const parsed = new Map();
export function parse(file) {
  if (!parsed.has(file)) {
    parsed.set(file, ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  }
  return parsed.get(file);
}

export const lineOf = (node) => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

export function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

const erased = (node) => {
  if (ts.isExportDeclaration(node)) return node.isTypeOnly;
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const names = clause.namedBindings;
  return !clause.name && names !== undefined && ts.isNamedImports(names) && names.elements.length > 0 && names.elements.every((name) => name.isTypeOnly);
};

/** What a file imports from this repository: { to, typeOnly, lazy, line }, with `to` a path from the root. */
export function importsOf(file) {
  const found = [];
  const add = (specifier, node, extra) => {
    const to = specifier.startsWith('@/') ? path.posix.join(WEB, specifier.slice(2))
      : specifier.startsWith('.') ? path.posix.join(path.posix.dirname(file), specifier) : null;
    if (to !== null) found.push({ to, typeOnly: false, lazy: false, line: lineOf(node), ...extra });
  };
  walk(parse(file), (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) add(node.moduleSpecifier.text, node, { typeOnly: erased(node) });
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0])) {
      add(node.arguments[0].text, node, { lazy: true });
    }
  });
  return found;
}

/** Groups of files that import each other in a circle when the modules load (types and lazy imports do not count). */
export function importCycles(graph) {
  const state = new Map();
  const stack = [];
  const cycles = [];
  let counter = 0;
  const visit = (node) => {
    const own = { index: counter, low: counter, open: true };
    counter += 1;
    state.set(node, own);
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (!graph.has(next)) continue;
      const seen = state.get(next);
      if (seen === undefined) own.low = Math.min(own.low, visit(next).low);
      else if (seen.open) own.low = Math.min(own.low, seen.index);
    }
    if (own.low === own.index) {
      const group = stack.splice(stack.indexOf(node));
      for (const member of group) state.get(member).open = false;
      if (group.length > 1 || (graph.get(node) ?? []).includes(node)) cycles.push(group);
    }
    return own;
  };
  for (const node of graph.keys()) if (!state.has(node)) visit(node);
  return cycles;
}

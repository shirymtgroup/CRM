// Serves a built app (dist-e2e by default) the way Cloudflare's static hosting does: every file as is, every other
// address gets index.html (single-page application), and the headers of public/_headers – the Content-Security-Policy
// among them – applied by path. The e2e build talks to a fake Supabase host, so the Supabase origin in the policy is
// rewritten to that host: the browser tests then run under the same policy as production, against the fake.
//
//   node e2e/serve.ts [directory] [port]

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..', process.argv[2] ?? 'dist-e2e');
const port = Number(process.argv[3] ?? process.env.E2E_PORT ?? 4319);
/** The host the e2e build uses for Supabase (e2e/.env.e2e); never the real project. */
export const FAKE_SUPABASE_HOST = 'ymt-e2e.supabase.test';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

interface HeaderRule {
  pattern: RegExp;
  headers: [name: string, value: string | null][];
}

/**
 * Cloudflare's _headers format: a path pattern (with * as a wildcard) on its own line, then indented "Name: value" lines,
 * or "! Name" to take away a header an earlier rule set (kept here as a null value).
 */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const source = line.trim().split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
      rules.push({ pattern: new RegExp(`^${source}$`), headers: [] });
      continue;
    }
    const at = line.indexOf(':');
    const rule = rules.at(-1);
    if (rule && line.trim().startsWith('!')) {
      rule.headers.push([line.trim().slice(1).trim(), null]);
      continue;
    }
    if (rule && at > 0) rule.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
  }
  return rules;
}

/** The policy as the e2e build needs it: any *.supabase.co origin becomes the fake host. */
export function forFakeSupabase(value: string): string {
  return value.replace(/(https|wss):\/\/[a-z0-9-]+\.supabase\.co/g, `$1://${FAKE_SUPABASE_HOST}`);
}

function headersFor(rules: readonly HeaderRule[], path: string): Record<string, string> {
  const headers = new Map<string, string>();
  for (const rule of rules) {
    if (!rule.pattern.test(path)) continue;
    for (const [name, value] of rule.headers) {
      if (value === null) headers.delete(name);
      else headers.set(name, name.toLowerCase() === 'content-security-policy' ? forFakeSupabase(value) : value);
    }
  }
  return Object.fromEntries(headers);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!existsSync(join(root, 'index.html'))) {
    console.error(`No build in ${root}. Run "npm run build:e2e -w apps/web" first.`);
    process.exit(1);
  }
  const headersFile = join(root, '_headers');
  const rules = existsSync(headersFile) ? parseHeaders(readFileSync(headersFile, 'utf8')) : [];
  createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const candidate = normalize(join(root, path));
    const isFile = candidate.startsWith(root) && existsSync(candidate) && statSync(candidate).isFile() && !path.endsWith('/_headers');
    const file = isFile ? candidate : join(root, 'index.html');
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...headersFor(rules, path) });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).pipe(response);
  }).listen(port, '127.0.0.1', () => console.log(`Serving ${root} on http://127.0.0.1:${port}`));
}

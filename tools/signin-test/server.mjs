// Throwaway page to prove Sign in with Google and the allow-list work, before the real app exists.
// Run: node tools/signin-test/server.mjs   then open http://localhost:5173
// The project's public (publishable) key is read from the Supabase CLI at start; nothing is stored in a file.
import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PROJECT_REF = 'znjrfzrymnwkeeffapvz';
const PORT = 5173;
const here = path.dirname(fileURLToPath(import.meta.url));

const listed = JSON.parse(execSync(`npx --yes supabase projects api-keys --project-ref ${PROJECT_REF} --output-format json`,
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const keys = listed.keys ?? listed.api_keys ?? listed;
const publicKey = keys.find((key) => /publishable|anon/.test(`${key.name} ${key.type ?? ''}`))?.api_key;
if (!publicKey) throw new Error('Could not read the public key. Is `npx supabase login` done on this PC?');
const config = JSON.stringify({ url: `https://${PROJECT_REF}.supabase.co`, key: publicKey });

createServer((request, response) => {
  if (request.url === '/config.json') {
    response.writeHead(200, { 'content-type': 'application/json' }).end(config);
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(path.join(here, 'index.html')));
}).listen(PORT, () => console.log(`Sign-in test: http://localhost:${PORT}`));

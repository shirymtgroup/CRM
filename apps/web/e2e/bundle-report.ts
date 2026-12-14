// The size of each file of a build, largest first, raw and gzipped, and the total of the first load (index.html's
// own script and style plus the chunks it preloads). Usage: node e2e/bundle-report.ts [dist]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = process.argv[2] ?? 'dist';
const assets = join(dir, 'assets');
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;

const files = readdirSync(assets).filter((name) => /\.(js|css)$/.test(name)).map((name) => {
  const data = readFileSync(join(assets, name));
  return { name, raw: statSync(join(assets, name)).size, gzip: gzipSync(data).length };
}).sort((a, b) => b.raw - a.raw);

const html = readFileSync(join(dir, 'index.html'), 'utf8');
const firstLoad = files.filter((file) => html.includes(`/assets/${file.name}`));

console.log('file'.padEnd(48), 'raw'.padStart(10), 'gzip'.padStart(10));
for (const file of files) console.log(file.name.padEnd(48), kb(file.raw).padStart(10), kb(file.gzip).padStart(10));
const sum = (list: typeof files, key: 'raw' | 'gzip') => list.reduce((total, file) => total + file[key], 0);
console.log(`\n${files.length} files, ${kb(sum(files, 'raw'))} (gzip ${kb(sum(files, 'gzip'))})`);
console.log(`first load (${firstLoad.length} files): ${kb(sum(firstLoad, 'raw'))} (gzip ${kb(sum(firstLoad, 'gzip'))})`);

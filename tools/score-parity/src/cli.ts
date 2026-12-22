// Compares the old and the new lead score on every lead of an old SQLite file. Exit code 1 on any difference.
// Usage: npm run check -w tools/score-parity -- <old SQLite file> [--now <ISO time>]
// Prints counts, lead ids and score numbers only: never names or other contents of the file.
import { checkParity, formatReport, passed } from './parity.ts';

const args = process.argv.slice(2);
const file = args.find((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--now');
if (!file) throw new Error('Pass the path of the old SQLite file.');
const nowArg = args[args.indexOf('--now') + 1];
const now = args.includes('--now') ? new Date(nowArg ?? '') : new Date();
if (Number.isNaN(now.getTime())) throw new Error(`Not a time: ${nowArg}`);

const report = await checkParity(file, now);
console.log(formatReport(report));
if (!passed(report)) process.exit(1);
console.log('\nEvery lead scores the same in the old and the new code.');

// Runs every check, a few at a time so they don't slow each other down. Start `npm run dev` first.
import { spawn } from 'node:child_process';
const run = (n, ...more) => new Promise(d => { const c = spawn(process.execPath, [`tests/${n}.mjs`, ...more]); let o = ''; const stop = setTimeout(() => { o += 'TIMED OUT\n'; c.kill(); }, 55000); c.stdout.on('data', x => o += x); c.stderr.on('data', x => o += x); c.on('close', k => { clearTimeout(stop); console.log(`== ${[n, ...more].join(' ')}\n${o}`); d(k); }); });
const left = [['doors'], ['ar'], ['world'], ['real'], ['fold'], ['screen'], ['places', 'space', 'reef'], ['places', 'cave', 'forest'], ['places', 'city', 'gallery']], all = [];
await Promise.all([1, 2, 3, 4].map(async () => { while (left.length) all.push(await run(...left.shift())); })); process.exit(all.every(k => k === 0) ? 0 : 1);

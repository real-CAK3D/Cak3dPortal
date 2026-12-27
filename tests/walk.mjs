// Runs the five checks side by side. Start `npm run dev` first.
import { spawn } from 'node:child_process';
const run = n => new Promise(d => { const c = spawn(process.execPath, [`tests/${n}.mjs`]); let o = ''; const stop = setTimeout(() => { o += 'TIMED OUT\n'; c.kill(); }, 55000); c.stdout.on('data', x => o += x); c.stderr.on('data', x => o += x); c.on('close', k => { clearTimeout(stop); console.log(`== ${n}\n${o}`); d(k); }); });
const all = await Promise.all(['screen', 'world', 'fold', 'ar', 'real'].map(run)); process.exit(all.every(k => k === 0) ? 0 : 1);

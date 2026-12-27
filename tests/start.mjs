import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
mkdirSync('.shots', { recursive: true });
export async function open(size, before, query = '?demo') {
  const b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: size }); const bad = [];
  p.on('pageerror', e => bad.push(String(e))); p.on('console', m => { if (m.type() === 'error' || /THREE|WebGL.*(error|invalid)/i.test(m.text())) bad.push(m.text().slice(0, 900)); });
  if (before) await before(p);
  await p.goto('http://127.0.0.1:5210/' + query); await p.waitForFunction(() => window.portal?.vault, null, { timeout: 25000 }); await p.waitForTimeout(1800);
  let failed = 0; const check = (n, ok, more = '') => { console.log(ok ? 'PASS' : 'FAIL', n, more); if (!ok) failed++; };
  const done = async () => { check('no errors', !bad.length, [...new Set(bad)].join('\n')); await b.close(); process.exit(failed ? 1 : 0); };
  const state = () => p.evaluate(() => portal.state), go = (x, z, y = 1.5) => p.evaluate(async ([x, z, y]) => { const e = portal.eye, a = e.toArray(); for (let i = 1; i <= 12; i++) { e.set(a[0] + (x - a[0]) * i / 12, y, a[2] + (z - a[2]) * i / 12); await new Promise(requestAnimationFrame); } await new Promise(requestAnimationFrame); }, [x, z, y]);
  const shot = n => p.screenshot({ path: `.shots/${n}.png` });
  return { p, check, done, state, go, shot };
}

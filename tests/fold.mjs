import { open } from './start.mjs';
const { p, check, done, shot } = await open({ width: 412, height: 960 });
for (const [n, w, h] of [['cover', 412, 960], ['inner', 880, 820], ['sideways', 900, 400]]) {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300);
  check(n + ' home fits', await p.evaluate(() => [...document.querySelectorAll('#home > *')].every(e => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; }))); await shot(n + '-home');
  await p.click('#screen'); await p.waitForTimeout(2200); check(n + ' buttons fit', await p.evaluate(() => [...document.querySelectorAll('#bar button')].filter(e => e.offsetWidth).every(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; }))); await shot(n + '-door'); await p.click('#leave');
}
await done();

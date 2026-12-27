// Visits the worlds named on the command line, uses each one's button and a tap, and takes pictures.
import { open } from './start.mjs';
const { p, check, done, state, go, shot } = await open({ width: 1000, height: 800 });
await p.waitForFunction(() => portal.state.ready, null, { timeout: 25000 });
const fps = () => p.evaluate(async () => { const t = performance.now(); let n = 0; while (performance.now() - t < 700) { await new Promise(requestAnimationFrame); n++; } return Math.round(n / .7); });
for (const id of process.argv.slice(2)) {
  await p.evaluate(id => [...document.querySelectorAll('#worlds button')][['space', 'reef', 'city', 'cave', 'forest', 'gallery'].indexOf(id)].click(), id); await p.waitForTimeout(400); await p.click('#screen'); await p.waitForTimeout(2300);
  check(id + ' has its door', (await state()).doors.join() === id); await shot(id + '-door');
  await go(.1, .3); await go(.1, -1.9); await p.evaluate(() => portal.look(.05, .06)); await p.waitForTimeout(700); check(id + ' lets you in', (await state()).where === id); await shot(id + '-in'); check(id + ' runs', true, await fps() + ' a second');
  await p.click('#act'); await p.waitForTimeout(id === 'reef' ? 12500 : 2600); await p.evaluate(id => portal.look(.05, id === 'cave' ? .1 : .3), id); await p.waitForTimeout(150); await shot(id + '-act');
  if (await p.locator('#more').isVisible()) { await p.click('#more'); await p.waitForTimeout(1500); await shot(id + '-changing'); await p.waitForTimeout(2300); await shot(id + '-later'); check(id + ' offers the way back', (await p.textContent('#more')) === 'Back to 2026'); }
  await p.evaluate(() => portal.look(.05, -.05)); await p.mouse.click(420, 430); await p.waitForTimeout(700); await shot(id + '-tap');
  await p.evaluate(() => portal.look(Math.PI + .1, 0)); await p.waitForTimeout(300); await shot(id + '-back'); await p.click('#leave');
}
await done();

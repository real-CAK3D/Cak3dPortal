import { open } from './start.mjs';
const { p, check, done, state, go, shot } = await open({ width: 1280, height: 800 });
await p.click('#screen'); await p.waitForTimeout(1900); await go(.1, .3); await go(.1, -1.6); check('inside', (await state()).inside);
await p.evaluate(() => portal.look(.1, 0)); await p.waitForTimeout(250); await shot('inside');
await go(.2, -2.6); await p.evaluate(() => portal.look(Math.PI - .1, 0)); await p.waitForTimeout(150); await shot('looking-back');
let b = await p.locator('#peek').boundingBox(); await p.mouse.move(b.x + 5, b.y + 5); await p.mouse.down(); await p.waitForTimeout(600); check('Room button fades the world', (await state()).see < .3); await p.mouse.up(); await p.waitForTimeout(700); check('and it comes back', (await state()).see === 1);
await go(.1, -1.9); const big = await p.evaluate(() => portal.vault.model.bodies.filter(b => b.kind === 'planet').sort((a, b) => b.r - a.r).slice(0, 3).map(b => b.i));
for (const i of big) { await p.evaluate(i => { portal.choose(null); portal.face(portal.vault.model.bodies[i]); }, i); await p.waitForTimeout(60); const [x, y, name] = await p.evaluate(i => { const b = portal.vault.model.bodies[i]; return [...portal.where(b).slice(0, 2), b.name]; }, i); await p.mouse.click(x, y); check('a tap opens something at ' + name, await p.locator('#card').isVisible(), await p.locator('#card h2').innerText()); }
await p.click('#bring'); await p.waitForTimeout(1900); const d = await p.evaluate(() => { const v = portal.vault; return [v.worldOf(v.focus).distanceTo(portal.eye), v.realSize(v.focus)]; }); check('Bring it here puts it at arm length', Math.abs(d[0] - .87) < .05, d.map(x => x.toFixed(2)).join(' m away, ') + ' m across the middle'); await shot('close-up');
const n = await p.locator('#near .link').count(); if (n) { await p.locator('#near .link').first().click(); check('a linked note opens', await p.locator('#card').isVisible()); }
await p.click('#shut'); await p.click('#size'); await p.waitForTimeout(1900); check('Shrink makes a small model', await p.evaluate(() => portal.vault.reach) < .4); await shot('small');
const q = () => p.evaluate(() => portal.vault.quat.toArray()), q0 = await q(), at = await p.evaluate(() => { const v = portal.where(portal.vault.model.core); return v; }); await p.mouse.move(at[0], at[1]); await p.mouse.down(); await p.mouse.move(at[0] + 90, at[1] + 30, { steps: 6 }); await p.mouse.up(); check('dragging the model turns it', (await q()).some((x, i) => Math.abs(x - q0[i]) > .05));
await p.mouse.wheel(0, -500); check('the wheel resizes it', await p.evaluate(() => portal.vault.reach) > .5);
const fps = await p.evaluate(() => new Promise(d => { let n = 0; const s = performance.now(); (function f() { n++; performance.now() - s > 1500 ? d(n / 1.5) : requestAnimationFrame(f); })(); })); check('smooth on this PC', fps > 45, fps.toFixed(0) + ' pictures a second');
await done();

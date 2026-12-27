// The AR path with a pretend headset. Floor finding is faked here, so real tracking still needs a real phone.
import { readFileSync } from 'node:fs'; import { open } from './start.mjs';
const lib = readFileSync('node_modules/iwer/build/iwer.min.js', 'utf8');
const { p, check, done, state, shot } = await open({ width: 900, height: 900 }, async p => {
  await p.addInitScript(() => { delete Navigator.prototype.xr; });
  await p.addInitScript(lib);
  await p.addInitScript(() => {
    const d = window.dev = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ polyfillLayers: false }); d.stereoEnabled = false; d.position.set(0, 1.5, 0);
    XRSession.prototype.requestHitTestSource = async () => ({ cancel() {} });
    XRFrame.prototype.getHitTestResults = function () { const s = window.space; if (!s) return []; const v = this.getViewerPose(s); if (!v) return []; const m = v.transform.matrix, o = v.transform.position, f = [-m[8], -m[9], -m[10]], floor = window.floorY; if (f[1] > -.05) return []; const k = (floor - o.y) / f[1]; const t = new XRRigidTransform({ x: o.x + f[0] * k, y: floor, z: o.z + f[2] * k }); return [{ getPose: () => ({ transform: t }) }]; };
    const q = XRSession.prototype.requestReferenceSpace; XRSession.prototype.requestReferenceSpace = async function (k) { const s = await q.call(this, k); if (k === 'local') window.space = s; return s; };
  });
});
check('AR is offered', await p.locator('#ar').isEnabled()); await p.click('#ar', { timeout: 4000 }).catch(e => console.log(String(e).slice(0, 200))); await p.waitForTimeout(1200);
check('AR starts', (await state()).mode === 'ar', JSON.stringify(await state()));
const h = (await state()).eye[1]; await p.evaluate(y => { window.floorY = y - 1.5; const a = -.6; dev.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); }, h); await p.waitForTimeout(500);
check('finds the floor', /Tap to put/.test((await state()).hint), (await state()).hint); await shot('ar-aim');
await p.evaluate(async () => { const c = dev.controllers.right; c.connected = true; c.updateButtonValue('trigger', 1); await new Promise(r => setTimeout(r, 150)); c.updateButtonValue('trigger', 0); }); await p.waitForTimeout(300);
check('tap places the door', (await state()).placed); await p.evaluate(() => dev.quaternion.set(0, 0, 0, 1)); await p.waitForTimeout(2200); await shot('ar-door');
const walk = z => p.evaluate(async z => { const a = dev.position.z; for (let i = 1; i <= 25; i++) { dev.position.z = a + (z - a) * i / 25; await new Promise(r => setTimeout(r, 16)); } await new Promise(r => setTimeout(r, 200)); }, z);
await walk(-3); check('walking through enters', (await state()).inside, JSON.stringify(await state())); await shot('ar-inside');
const v = () => p.evaluate(() => { const a = portal.vault; return { reach: a.reach, out: a.out, mid: a.middle().toArray(), q: a.quat.toArray() }; });
const touch = list => p.evaluate(async list => { for (const [t, id, x, y] of list) { document.getElementById('ui').dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' })); await new Promise(requestAnimationFrame); } }, list);
let a = await v(); await touch([['pointerdown', 1, 400, 400], ['pointerdown', 2, 500, 400], ['pointermove', 1, 350, 400], ['pointermove', 2, 550, 400], ['pointerup', 1, 350, 400], ['pointerup', 2, 550, 400]]); let b = await v(); check('pinch makes it bigger', Math.abs(b.reach / a.reach - 2) < .05, (b.reach / a.reach).toFixed(2) + ' times');
await p.evaluate(() => document.getElementById('out').click()); await p.waitForTimeout(1900); a = await v(); check('Take with me shrinks it', a.out && a.reach < .5, a.reach.toFixed(2) + ' m'); await shot('ar-small');
await touch([['pointerdown', 1, 400, 400], ...Array.from({ length: 10 }, (_, i) => ['pointermove', 1, 400 + i * 12, 400]), ['pointerup', 1, 508, 400]]); b = await v(); check('one finger turns it', Math.hypot(...a.q.map((x, i) => x - b.q[i])) > .2);
a = await v(); await p.evaluate(() => { const g = document.getElementById('grab'); g.setPointerCapture = () => {}; g.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7 })); }); await p.waitForTimeout(100); await walk(-2.4); await p.evaluate(() => document.getElementById('grab').dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }))); b = await v(); check('Grab carries it along', Math.abs(b.mid[2] - a.mid[2] - .6) < .06, (b.mid[2] - a.mid[2]).toFixed(2) + ' m for a .60 m step');
await walk(0); check('walking back leaves', !(await state()).inside); check('and it comes too', (await v()).out); await shot('ar-room');
await p.evaluate(() => document.getElementById('doors').click()); await p.evaluate(() => [...document.querySelectorAll('#rows button')].find(b => b.textContent === 'Add').click()); await p.evaluate(() => { const a = -.5, b = .9, q = [Math.sin(a / 2), Math.cos(a / 2)], w = [Math.sin(b / 2), Math.cos(b / 2)]; dev.quaternion.set(q[0] * w[1], q[1] * w[0], -q[0] * w[0], q[1] * w[1]); }); await p.waitForTimeout(400);
check('a second door can be aimed', /Reef door/.test((await state()).hint), (await state()).hint); await p.evaluate(async () => { const c = dev.controllers.right; c.updateButtonValue('trigger', 1); await new Promise(r => setTimeout(r, 150)); c.updateButtonValue('trigger', 0); }); await p.waitForTimeout(500); check('and placed', (await state()).doors.join() === 'space,reef', (await state()).doors.join());
await p.evaluate(() => { document.getElementById('doors').click(); [...document.querySelectorAll('#rows button')].find(b => b.textContent === 'Open them all').click(); }); await p.waitForTimeout(4200); check('the rest open beside them', (await state()).doors.length === 6); check('with room between every two', await p.evaluate(() => portal.gates.every((a, i) => portal.gates.every((b, j) => i === j || Math.hypot(a.spot.elements[12] - b.spot.elements[12], a.spot.elements[14] - b.spot.elements[14]) > 1.2)))); await p.evaluate(() => { dev.quaternion.set(0, 0, 0, 1); dev.position.z = 1.2; }); await p.waitForTimeout(500); await shot('ar-five');
await p.evaluate(() => document.getElementById('leave').click()); await p.waitForTimeout(800); check('Leave goes home', (await state()).mode === 'home'); await done();

import * as THREE from 'three';
import { Door, inOpening } from './door';
import { World } from './world';
import { Vault } from './vault';
import { load, type Source } from './notes';
import type { Body } from './model.js';
import { Room } from './room';
import { Sound } from './sound';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = $('ui'), hint = $('hint'), card = $('card'), canvas = $<HTMLCanvasElement>('view'), roomCanvas = $('room');
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
r.autoClear = false; r.setClearColor(0, 0); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.xr.enabled = true; r.xr.setReferenceSpaceType('local');
const cam = new THREE.PerspectiveCamera(62, 1, .01, 400); cam.rotation.order = 'YXZ';
let vault: Vault, src: Source;
const world = new World(r), door = new Door(r), room = new Room($<HTMLCanvasElement>('room')), sound = new Sound();

type Mode = 'home' | 'screen' | 'ar';
let mode: Mode = 'home', placed = true, inside = false, opened = 0, see = 1, peek = false, walking = false;
const eye = new THREE.Vector3(), was = new THREE.Vector3(); let hasWas = false;
const spot = new THREE.Matrix4(), flip = new THREE.Matrix4();
const say = (t: string) => { if (hint.textContent !== t) hint.textContent = t; };
let sayEnd = 0; const sayFor = (t: string, s: number) => { say(t); sayEnd = performance.now() + s * 1000; };

function put(m: THREE.Matrix4) { spot.copy(m); flip.copy(m).invert(); door.place(m); world.root.matrix.copy(m); vault?.place(m); }
const el = (tag: string, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; return e; };
const KIND = { core: 'Black hole', sun: 'Sun', planet: 'Planet', moon: 'Moon', star: 'Loose note' };
let shown: Body | null = null;
function show(b: Body | null) {
  shown = b; card.hidden = !b; if (!b) { vault?.select(null); return; }
  card.querySelector('h2')!.textContent = b.name;
  const n = b.count ?? 0, near = vault.model.bodyLinks.get(b.i) ?? [], bits = [KIND[b.kind]];
  if (b.kind === 'planet' || b.kind === 'sun') bits.push(`${n} note${n === 1 ? '' : 's'}`); if (b.parent && b.kind !== 'sun') bits.push(`in ${b.parent.name}`);
  if (b.path && b.mtime) bits.push(`changed ${new Date(b.mtime).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`);
  $('facts').textContent = bits.join(' · ');
  const text = $('text'); text.textContent = b.kind === 'core' ? `Everything turns around this: ${vault.model.noteCount} notes and ${vault.model.linkCount} links.` : b.path ? 'Opening the note…' : '';
  if (b.path) src.read(b.path).then(t => { if (shown === b) text.textContent = t.length > 6000 ? t.slice(0, 6000) + '…' : t || 'This note is empty.'; }, () => { if (shown === b) text.textContent = "Couldn't open this note. The PC or the vault may be out of reach."; });
  const go = (title: string, list: Body[]) => list.length ? [el('h3', title), ...list.slice(0, 40).map(x => { const k = el('button', x.name, 'link') as HTMLButtonElement; k.onclick = () => { choose(x); }; return k; })] : [];
  $('near').replaceChildren(...go('Linked notes', near), ...(b.kind === 'sun' || b.kind === 'core' ? go(b.kind === 'sun' ? 'Planets' : 'Suns', b.children) : []));
  const open = $<HTMLAnchorElement>('open'); open.hidden = !(b.path && src.obsidian && /Android/.test(navigator.userAgent)); if (!open.hidden) open.href = `obsidian://open?vault=${encodeURIComponent(src.obsidian)}&file=${encodeURIComponent(b.path!)}`;
  $('body').scrollTop = 0;
}
function choose(b: Body | null) { if (b) vault.select(b); show(b); }

// ---- Hands: one finger turns it, two fingers resize, twist and move it. ----
const fingers = new Map<number, { x: number; y: number }>(), camAt = new THREE.Matrix4(); let handled = 0, grabbing = false, turning = false, trail = 0, flick = { x: 0, y: 0, at: 0 };
const UP = new THREE.Vector3(0, 1, 0), dirs = () => { const e = camAt; return { x: new THREE.Vector3().setFromMatrixColumn(e, 0).normalize(), y: new THREE.Vector3().setFromMatrixColumn(e, 1).normalize(), look: new THREE.Vector3().setFromMatrixColumn(e, 2).normalize().negate() }; };
const inHand = () => placed && (inside || vault.out);
const rayAt = (x: number, y: number) => { const c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), cam); return c.ray; };
function down(e: PointerEvent) {
  if (mode === 'home' || (e.target as HTMLElement).closest?.('#bar, #card, #top')) return;
  vault.stop(); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 1) { trail = 0; flick = { x: 0, y: 0, at: 0 }; }
  // On a computer, dragging looks around, unless you start on a small model.
  turning = mode === 'ar' || e.button === 2 || e.shiftKey || (inHand() && vault.reach < 1.2 && rayAt(e.clientX, e.clientY).distanceToPoint(vault.middle()) < vault.reach * 1.1);
}
function drag(e: PointerEvent) {
  const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; trail += Math.abs(dx) + Math.abs(dy);
  if (fingers.size === 1) {
    f.x = e.clientX; f.y = e.clientY;
    if (!turning) { yaw += dx * .0035; pitch = Math.max(-1.4, Math.min(1.4, pitch + dy * .0035)); return; }
    if (!inHand() || trail < 8) return; handled = performance.now(); const d = dirs(); vault.turn(UP, dx * .008); vault.turn(d.x, dy * .008); flick = { x: dx, y: dy, at: performance.now() }; return;
  }
  const o = [...fingers].find(([id]) => id !== e.pointerId)![1], was = { x: f.x - o.x, y: f.y - o.y }; f.x = e.clientX; f.y = e.clientY; const now = { x: f.x - o.x, y: f.y - o.y };
  handled = performance.now(); if (!inHand()) return;
  const d = dirs(), P = cam.projectionMatrix.elements, far = Math.max(.2, vault.pivotWorld().sub(eye).dot(d.look)), per = 2 * far / P[5] / innerHeight;
  vault.zoom(Math.hypot(now.x, now.y) / Math.max(20, Math.hypot(was.x, was.y))); let a = Math.atan2(now.y, now.x) - Math.atan2(was.y, was.x); if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; vault.turn(d.look, a);
  vault.move(d.x.clone().multiplyScalar(dx / 2 * per).addScaledVector(d.y, -dy / 2 * per)); label();
}
function lift(e: PointerEvent) {
  if (!fingers.delete(e.pointerId)) return;
  if (mode === 'screen' && e.type === 'pointerup' && trail < 8 && inHand()) choose(vault.pick(rayAt(e.clientX, e.clientY), covered));
  if (turning && !fingers.size && flick.at && performance.now() - flick.at < 60 && inHand()) { const d = dirs(), v = Math.hypot(flick.x, flick.y); if (v > 3) vault.coast(UP.clone().multiplyScalar(flick.x).addScaledVector(d.x, flick.y), v * .22); }
}
for (const t of [canvas, ui]) { t.addEventListener('pointerdown', e => { if (e.currentTarget === ui && mode !== 'ar') return; down(e); }); t.addEventListener('pointermove', drag); t.addEventListener('pointerup', lift); t.addEventListener('pointercancel', lift); }
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'screen' && inHand()) { vault.zoom(Math.exp(-e.deltaY * .0012)); label(); } }, { passive: false });
/** From the room, the open door hides whatever of the vault is behind it. */
function covered(p: THREE.Vector3) { if (inside || !vault.out) return false; const a = eye.clone().applyMatrix4(flip), b = p.clone().applyMatrix4(flip); if ((a.z >= 0) === (b.z >= 0)) return false; const k = a.z / (a.z - b.z); return inOpening(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); }
/** Buttons say what they will do next. */
function label() { if (!vault) return; $('size').textContent = vault.reach > 1 ? 'Shrink' : 'Full size'; $('out').textContent = vault.out ? 'Put back' : inside ? 'Take with me' : 'Take out'; for (const id of ['size', 'grab']) $<HTMLButtonElement>(id).hidden = !inHand(); $('peek').hidden = !inside; }

// ---- Names beside things that are big enough to matter. ----
const tags = Array.from({ length: 16 }, () => { const e = el('span', '', 'tag'); $('tags').append(e); return e; }); let named: Body[] = [], tagTick = 0;
function names() {
  if (!inHand()) { if (named.length) { named = []; for (const t of tags) t.hidden = true; } return; }
  const w = innerWidth, h = innerHeight, k = cam.projectionMatrix.elements[5] * h / 2, v = new THREE.Vector3(), at = (b: Body) => { vault.worldOf(b, v); const d = v.distanceTo(eye), gone = covered(v); v.project(cam); if (gone) v.z = 2; return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, z: v.z, big: vault.realSize(b) / Math.max(.05, d) * k }; };
  if (tagTick++ % 12 === 0) {
    const all = vault.model.bodies.filter(b => b.kind !== 'core' && b.kind !== 'star' || b === vault.focus).map(b => ({ b, ...at(b) })).filter(o => o.z < 1 && o.x > 0 && o.x < w && o.y > 50 && o.y < h - 60 && (o.b === vault.focus || o.b.kind === 'sun' ? o.big > 2 : o.big > (o.b.kind === 'planet' ? 5 : 9))).sort((a, b) => +(b.b === vault.focus) - +(a.b === vault.focus) || b.big - a.big), kept: typeof all = [];
    for (const o of all) { if (kept.length === tags.length) break; const y = o.y + o.big, wide = o.b.name.length * 3.6 + 10; if (kept.every(p => Math.abs(p.y + p.big - y) > 20 || Math.abs(p.x - o.x) > wide + p.b.name.length * 3.6 + 10)) kept.push(o); }
    named = kept.map(o => o.b); tags.forEach((t, i) => { const b = named[i]; t.hidden = !b; if (b) { if (t.textContent !== b.name) t.textContent = b.name; t.classList.toggle('sun', b.kind === 'sun'); } });
  }
  named.forEach((b, i) => { const o = at(b); tags[i].style.transform = `translate(${o.x.toFixed(1)}px, ${(o.y + Math.min(o.big, h / 3) + 4).toFixed(1)}px) translateX(-50%)`; });
}
function setMode(m: Mode) { mode = m; ui.dataset.mode = m; roomCanvas.hidden = m === 'ar'; show(null); peek = walking = false; inside = false; hasWas = false; see = 1; opened = 0; say(''); vault?.reset(); grabbing = false; fingers.clear(); }

/** Did the last step go through the opening? Then you are on the other side now. */
function step() {
  const now = eye.clone().applyMatrix4(flip), old = was.clone(); was.copy(now);
  if (!hasWas) { hasWas = true; return; }
  if (!placed || opened < .9 || (old.z >= 0) === (now.z >= 0) || old.distanceTo(now) > .7) return;
  const k = old.z / (old.z - now.z), x = old.x + (now.x - old.x) * k, y = old.y + (now.y - old.y) * k;
  if (!inOpening(x, y)) return;
  inside = !inside; if (!inside && !vault.out) show(null);
  label(); sound.rush(); navigator.vibrate?.(inside ? [20, 40, 60] : 30);
  sayFor(inside ? 'Tap a planet to read it. Pinch to resize, drag to turn.' : vault.out ? 'You brought it with you.' : 'Back in your room.', 5);
}

// ---- AR ----
interface Hit { getPose(s: XRSpace): XRPose | undefined; createAnchor?(): Promise<{ anchorSpace: XRSpace; delete(): void }> }
let session: XRSession | null = null, hits: XRHitTestSource | null = null, hit: Hit | null = null, anchor: { anchorSpace: XRSpace; delete(): void } | null = null, anchorOff: THREE.Matrix4 | null = null, turn = 0;
const aim = new THREE.Group(); { const m = new THREE.Mesh(new THREE.RingGeometry(.42, .45, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb765 })), d = new THREE.Mesh(new THREE.PlaneGeometry(.96, .05).rotateX(-Math.PI / 2), m.material); aim.add(m, d); }
const aimScene = new THREE.Scene(); aimScene.add(aim);

async function startAR() {
  let s: XRSession;
  try { s = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local', 'hit-test'], optionalFeatures: ['dom-overlay', 'anchors'], domOverlay: { root: ui } } as XRSessionInit); }
  catch (e) { $('about').textContent = (e as Error).name === 'NotAllowedError' ? "The camera wasn't allowed. Tap the lock beside the web address, allow the camera and AR, then try again." : "AR couldn't start on this phone. You can still try it on this screen."; return; }
  sound.start(); setMode('ar'); session = s; placed = false;
  s.addEventListener('end', () => { session = null; hits = null; hit = null; anchor = null; sound.stop(); setMode('home'); placed = true; put(HOME); size(); });
  s.addEventListener('select', e => tap(e as XRInputSourceEvent));
  try {
    await r.xr.setSession(s);
    hits = await s.requestHitTestSource!({ space: await s.requestReferenceSpace('viewer') }) ?? null;
  } catch (e) { console.error(e); void s.end(); }
}
function tap(e: XRInputSourceEvent) {
  const space = r.xr.getReferenceSpace(); if (!space) return;
  if (!placed) {
    if (!hit || !aim.visible) return;
    placed = true; opened = 0; inside = false; hasWas = false; label();
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(aim.position); put(m);
    anchor?.delete(); anchor = null; const base = hit.getPose(space);
    if (base) { const off = new THREE.Matrix4().fromArray(base.transform.matrix).invert().multiply(m); hit.createAnchor?.().then(a => { anchor = a; anchorOff = off; }, () => {}); }
    sound.rush(.35, 1.8); sayFor('Walk through the door.', 6); return;
  }
  const p = e.frame.getPose(e.inputSource.targetRaySpace, space); if (!p || !(inside || vault.out) || performance.now() - handled < 350) return;
  const m = new THREE.Matrix4().fromArray(p.transform.matrix); choose(vault.pick(new THREE.Ray(new THREE.Vector3().setFromMatrixPosition(m), new THREE.Vector3(0, 0, -1).transformDirection(m)), covered));
}
function arFrame(f: XRFrame) {
  const space = r.xr.getReferenceSpace(); if (!space) return false;
  const pose = f.getViewerPose(space); if (!pose) { say('Hold still a moment, finding your room…'); return false; }
  const o = pose.transform.position; eye.set(o.x, o.y, o.z); camAt.fromArray(pose.transform.matrix);
  if (!placed) {
    const h = hits ? f.getHitTestResults(hits)[0] as unknown as Hit | undefined : undefined, p = h?.getPose(space); aim.visible = false; hit = null;
    if (h && p) {
      const m = new THREE.Matrix4().fromArray(p.transform.matrix), at = new THREE.Vector3().setFromMatrixPosition(m), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
      if (up.y > .9 && at.y < eye.y - .5) { const far = Math.hypot(at.x - eye.x, at.z - eye.z); turn = Math.atan2(eye.x - at.x, eye.z - at.z); aim.position.copy(at); aim.rotation.y = turn;
        if (far > .9) { hit = h; aim.visible = true; say('Tap to put the door here.'); } else say('A bit farther away, about 5 feet.'); return true; }
    }
    say('Point at the floor and move the phone slowly.');
  } else if (anchor && anchorOff) {
    // The phone keeps improving its idea of the room; follow it, but keep the door standing straight.
    const p = f.getPose(anchor.anchorSpace, space); if (p) { const m = new THREE.Matrix4().fromArray(p.transform.matrix).multiply(anchorOff), z = new THREE.Vector3().setFromMatrixColumn(m, 2); put(new THREE.Matrix4().makeRotationY(Math.atan2(z.x, z.z)).setPosition(new THREE.Vector3().setFromMatrixPosition(m))); }
  }
  return true;
}

// ---- On-screen version ----
const HOME = new THREE.Matrix4().makeRotationY(-.12).setPosition(.1, 0, -1.2);
const START = new THREE.Vector3(.45, 1.5, 2.1); let yaw = .13, pitch = -.08; const keys = new Set<string>();
function resetWalk() { eye.copy(START); yaw = .13; pitch = -.08; }
addEventListener('keydown', e => { if (mode === 'screen') keys.add(e.key.toLowerCase()); }); addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); walking = peek = false; });
function screenFrame(dt: number, t: number) {
  if (mode === 'home') { cam.position.set(.45 + Math.sin(t * .2) * .22, 1.45, 1.75); cam.lookAt(.1, innerWidth > innerHeight ? 1 : .75, -1.2); eye.copy(cam.position); }
  else {
    const has = (...k: string[]) => k.some(x => keys.has(x)) ? 1 : 0, f = has('w', 'arrowup') + (walking ? 1 : 0) - has('s', 'arrowdown'), s = has('d', 'arrowright') - has('a', 'arrowleft'), v = 1.3 * dt;
    eye.x += (-Math.sin(yaw) * f + Math.cos(yaw) * s) * v; eye.z += (-Math.cos(yaw) * f - Math.sin(yaw) * s) * v;
    cam.position.copy(eye); cam.rotation.set(pitch, yaw, 0);
  }
  cam.updateMatrixWorld(); camAt.copy(cam.matrixWorld);
}

function size() { if (r.xr.isPresenting) return; const w = innerWidth, h = innerHeight; r.setSize(w, h, false); room.size(w, h); cam.aspect = w / h; cam.fov = w < h ? 68 : 58; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size(); put(HOME); resetWalk();

let last = 0;
const loop = (ms: number, f?: XRFrame) => {
  const dt = Math.min(.05, (ms - last) / 1000 || 0), t = ms / 1000; last = ms;
  if (mode === 'ar') { if (!f || !r.xr.isPresenting) return; r.clear(); if (!arFrame(f)) return; } else { screenFrame(dt, t); r.clear(); room.draw(cam); }
  if (sayEnd && ms > sayEnd && placed) { say(''); sayEnd = 0; }
  if (placed) {
    opened = Math.min(1, opened + dt / 1.7); door.open.value = opened * opened * (3 - 2 * opened);
    see += ((peek ? .22 : 1) - see) * Math.min(1, dt * 12); if (!peek && see > .99) see = 1;
    step(); if (grabbing) vault.grab(camAt); world.update(t); vault.update(t, dt, eye, innerHeight * r.getPixelRatio()); door.draw(r, cam, world.scene, vault.scene, vault.out, inside, eye, see); names(); sound.near(eye.clone().applyMatrix4(flip).length(), inside);
  } else { names(); if (aim.visible) r.render(aimScene, cam); }
};

const hold = (id: string, set: (on: boolean) => void) => { const b = $(id); b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); set(true); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, () => set(false)); b.addEventListener('contextmenu', e => e.preventDefault()); };
hold('walk', on => { walking = on; }); hold('peek', on => { peek = on; }); hold('grab', on => { grabbing = on; if (!on) vault.grab(null); else sayFor('Move the phone and it moves with you.', 3); });
const look = () => dirs().look;
$('size').onclick = () => { show(null); if (vault.reach > 1) vault.shrink(eye, look()); else vault.grow(eye, look()); setTimeout(label, 1700); };
$('out').onclick = () => { show(null); if (vault.out) vault.putBack(); else { vault.out = true; vault.shrink(eye, look()); sayFor('Drag to turn it, pinch to resize, hold Grab to carry it.', 6); } sound.rush(.2, .9); label(); setTimeout(label, 1700); };
$('bring').onclick = () => { if (shown) { vault.bring(shown, eye, look()); setTimeout(label, 1700); } };
$('move').onclick = () => { placed = false; inside = false; hasWas = false; anchor?.delete(); anchor = null; show(null); vault.reset(); };
$('shut').onclick = () => show(null);
$('leave').onclick = () => { if (session) void session.end(); else { sound.stop(); setMode('home'); } };
$('screen').onclick = () => { sound.start(); setMode('screen'); resetWalk(); sound.rush(.35, 1.8); label(); sayFor(matchMedia('(pointer: coarse)').matches ? 'Drag to look. Hold Walk to go through the door.' : 'Drag to look. W, A, S and D to walk.', 7); };
$('ar').onclick = () => void startAR();
// A tap on a button should never also count as a tap on the room.
for (const e of [$('bar'), $('top'), card]) e.addEventListener('beforexrselect', x => x.preventDefault());

// Cards sit just above the buttons, however many rows those take.
new ResizeObserver(() => ui.style.setProperty('--bar', $('bar').offsetHeight + 'px')).observe($('bar'));

const go = $<HTMLButtonElement>('ar');
void (async () => {
  src = await load(); vault = new Vault(r, src.model, world.sky); vault.place(spot); label();
  $('which').textContent = src.real ? `Behind it: your vault, ${src.model.noteCount.toLocaleString()} notes. Private to your devices.` : 'Behind it: a made-up sample vault.';
  $<HTMLButtonElement>('screen').disabled = false; r.setAnimationLoop(loop);
  const ok = await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false);
  if (ok) { go.disabled = false; go.textContent = 'Put it in my room'; }
  else { go.textContent = 'AR is not available here'; if (!isSecureContext) $('about').textContent = 'AR needs a secure (https) address.'; else if (/iPhone|iPad/.test(navigator.userAgent)) $('about').textContent = "iPhones can't do walk-through AR from a web page yet. Try it on this screen."; }
})();

if (import.meta.env.DEV) Object.assign(window, { portal: { get state() { return { mode, placed, inside, opened, see, eye: eye.toArray(), hint: hint.textContent }; }, eye, look: (y: number, p: number) => { yaw = y; pitch = p; }, get vault() { return vault; }, get src() { return src; }, choose, where: (b: Body) => { const v = vault.worldOf(b).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z]; }, face: (b: Body) => { const v = vault.worldOf(b).sub(eye); yaw = Math.atan2(-v.x, -v.z); pitch = Math.atan2(v.y, Math.hypot(v.x, v.z)); } } });

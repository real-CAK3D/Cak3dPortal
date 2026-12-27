import * as THREE from 'three';
import { Gate, paint, seen, type Anchor } from './gate';
import { shared } from './glsl';
import type { Realm } from './worlds/kit';
import { Space } from './worlds/space';
import { Reef } from './worlds/reef';
import { City } from './worlds/city';
import { Cave } from './worlds/cave';
import { Forest } from './worlds/forest';
import { Gallery } from './worlds/gallery';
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
const world = new World(r), room = new Room($<HTMLCanvasElement>('room')), sound = new Sound();

type Mode = 'home' | 'screen' | 'ar';
let mode: Mode = 'home', see = 1, peek = false, walking = false, clock = 0;
const eye = new THREE.Vector3();
const say = (t: string) => { if (hint.textContent !== t) hint.textContent = t; };
let sayEnd = 0; const sayFor = (t: string, s: number) => { say(t); sayEnd = performance.now() + s * 1000; };

// ---- Settings, remembered on this device ----
const DEFAULTS = { first: 'space', volume: .8, speed: 1, visitors: true, names: true, frame: 'metal', detail: 'auto' };
const set = { ...DEFAULTS }; try { const o = JSON.parse(localStorage.getItem('portal') ?? '{}'); for (const k of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) if (typeof o?.[k] === typeof DEFAULTS[k]) Object.assign(set, { [k]: o[k] }); } catch { /* start fresh */ }
let slow = 0, light = false;
function apply() { sound.volume(set.volume); for (const g of gates) g.door.look(set.frame); light = set.detail === 'light' || (set.detail === 'auto' && slow > 2.5); shared.rich.value = light ? .5 : 1; if (!r.xr.isPresenting) { r.setPixelRatio(Math.min(devicePixelRatio, light ? 1.2 : 2)); size(); } }
function save() { try { localStorage.setItem('portal', JSON.stringify(set)); } catch { /* private window */ } apply(); }

// ---- Worlds and the doors to them ----
const WORLDS: Record<string, { name: string; about: string; tint: string; make: () => Realm }> = {
  space: { name: 'Vault', about: 'Notes as a solar system', tint: '#ffa956', make: () => new Space(sound, world, vault) },
  reef: { name: 'Reef', about: 'Fish, coral and a passing whale', tint: '#35d0d6', make: () => new Reef(sound) },
  city: { name: 'Rooftop', about: 'A city tonight, and in 2126', tint: '#ff3d86', make: () => new City(sound) },
  cave: { name: 'Crystal cave', about: 'Every crystal is a note', tint: '#a778ff', make: () => new Cave(sound) },
  forest: { name: 'Winter forest', about: 'Snow, a fire, northern lights', tint: '#6fe0a0', make: () => new Forest(sound) },
  gallery: { name: 'Gallery', about: 'A living wall and the CAK3D sign', tint: '#c9dbe8', make: () => new Gallery(sound) },
};
if (!WORLDS[set.first]) set.first = 'space';
const realms = new Map<string, Realm>(), realm = (id: string) => { let w = realms.get(id); if (!w) realms.set(id, w = WORLDS[id].make()); return w; };
const gates: Gate[] = []; let inside: Gate | null = null, placing: string | null = null, near: Gate | null = null;
const gate = (id: string) => gates.find(g => g.id === id);
function hang(id: string, m: THREE.Matrix4) { let g = gate(id); if (g) g.drop(); else gates.push(g = new Gate(r, realm(id), WORLDS[id].tint, set.frame)); for (const o of gates) if (o.lead === g) o.lead = null; g.opened = 0; g.closing = false; g.forget(); if (id === 'space') { show(null); vault.reset(); } g.put(m); return g; }
function unhang(g: Gate) { g.drop(); for (const o of gates) if (o.lead === g) o.lead = null; gates.splice(gates.indexOf(g), 1); if (near === g) near = null; if (g.id === 'space') { show(null); vault.reset(); } }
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
const inHand = () => !!gate('space') && (inside?.id === 'space' || vault.out);
const rayAt = (x: number, y: number) => { const c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), cam); return c.ray; };
function down(e: PointerEvent) {
  if (mode === 'home' || (e.target as HTMLElement).closest?.('#bar, #card, #top, #sheet')) return;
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
  if (mode === 'screen' && e.type === 'pointerup' && trail < 8) { const y = rayAt(e.clientX, e.clientY); if (placing) dropAt(y); else touch(y); }
  if (turning && !fingers.size && flick.at && performance.now() - flick.at < 60 && inHand()) { const d = dirs(), v = Math.hypot(flick.x, flick.y); if (v > 3) vault.coast(UP.clone().multiplyScalar(flick.x).addScaledVector(d.x, flick.y), v * .22); }
}
for (const t of [canvas, ui]) { t.addEventListener('pointerdown', e => { if (e.currentTarget === ui && mode !== 'ar') return; down(e); }); t.addEventListener('pointermove', drag); t.addEventListener('pointerup', lift); t.addEventListener('pointercancel', lift); }
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'screen' && inHand()) { vault.zoom(Math.exp(-e.deltaY * .0012)); label(); } }, { passive: false });
/** An open door hides whatever of the vault is behind it. */
const covered = (p: THREE.Vector3) => (inside ? [inside] : gates).some(g => g.opened > .5 && g.through(eye, p) >= 0);
/** A tap goes to the vault if you hold it, else to the world around you, or the one you see through a door. */
function touch(ray: THREE.Ray) {
  if (inHand()) { const b = vault.pick(ray, covered); if (b || inside?.id === 'space') { choose(b); return; } if (shown) choose(null); }
  const end = ray.at(60, new THREE.Vector3()); let g = inside, k = 0; if (!g) { let best = 2; for (const o of gates) { const at = o.opened > .9 ? o.through(ray.origin, end) : -1; if (at >= 0 && at < best) { best = at; g = o; } } k = best; } else if (g.through(ray.origin, end) >= 0 && g.through(ray.origin, end) < .06) return;
  if (!g) return; if (g.id === 'space') { if (!vault.out) { const o = g; choose(vault.pick(ray, p => o.through(eye, p) < 0)); } return; }
  g.realm.tap(new THREE.Ray(ray.at(k * 60, new THREE.Vector3()), ray.direction.clone()).applyMatrix4(g.flip), clock);
}
/** Buttons say what they will do next, for the world you are in or the door you face. */
let labelled = '';
function label() {
  if (!vault) return; const at = inside ?? near, mine = at?.id === 'space' || (vault.out && inHand()), hand = inHand(), f = [at?.id, at?.realm.action, at?.realm.more, inside?.id, vault.out, vault.reach > 1, hand, placing].join(); if (f === labelled) return; labelled = f;
  $('size').textContent = vault.reach > 1 ? 'Shrink' : 'Full size'; $('out').textContent = vault.out ? 'Put back' : inside ? 'Take with me' : 'Take out'; $('act').textContent = at?.realm.action ?? ''; $('more').textContent = at?.realm.more ?? '';
  $('act').hidden = !at || !!placing; $('more').hidden = !at?.realm.more || !!placing; $('out').hidden = !mine || !!placing; for (const id of ['size', 'grab']) $(id).hidden = !hand || !!placing; $('peek').hidden = !inside;
}

// ---- Names beside things that are big enough to matter. ----
const tags = Array.from({ length: 16 }, () => { const e = el('span', '', 'tag'); $('tags').append(e); return e; }); let named: Body[] = [], tagTick = 0;
function names() {
  if (!inHand() || !set.names) { if (named.length) { named = []; for (const t of tags) t.hidden = true; } return; }
  const w = innerWidth, h = innerHeight, k = cam.projectionMatrix.elements[5] * h / 2, v = new THREE.Vector3(), at = (b: Body) => { vault.worldOf(b, v); const d = v.distanceTo(eye), gone = covered(v); v.project(cam); if (gone) v.z = 2; return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, z: v.z, big: vault.realSize(b) / Math.max(.05, d) * k }; };
  if (tagTick++ % 12 === 0) {
    const all = vault.model.bodies.filter(b => b.kind !== 'core' && b.kind !== 'star' || b === vault.focus).map(b => ({ b, ...at(b) })).filter(o => o.z < 1 && o.x > 0 && o.x < w && o.y > 50 && o.y < h - 60 && (o.b === vault.focus || o.b.kind === 'sun' ? o.big > 2 : o.big > (o.b.kind === 'planet' ? 5 : 9))).sort((a, b) => +(b.b === vault.focus) - +(a.b === vault.focus) || b.big - a.big), kept: typeof all = [];
    for (const o of all) { if (kept.length === tags.length) break; const y = o.y + o.big, wide = o.b.name.length * 3.6 + 10; if (kept.every(p => Math.abs(p.y + p.big - y) > 20 || Math.abs(p.x - o.x) > wide + p.b.name.length * 3.6 + 10)) kept.push(o); }
    named = kept.map(o => o.b); tags.forEach((t, i) => { const b = named[i]; t.hidden = !b; if (b) { if (t.textContent !== b.name) t.textContent = b.name; t.classList.toggle('sun', b.kind === 'sun'); } });
  }
  named.forEach((b, i) => { const o = at(b); tags[i].style.transform = `translate(${o.x.toFixed(1)}px, ${(o.y + Math.min(o.big, h / 3) + 4).toFixed(1)}px) translateX(-50%)`; });
}
function setMode(m: Mode) {
  mode = m; ui.dataset.mode = m; roomCanvas.hidden = m === 'ar'; show(null); sheet(null); peek = walking = false; inside = near = null; placing = null; see = 1; say(''); grabbing = false; fingers.clear(); labelled = '';
  while (gates.length) unhang(gates[0]); vault?.reset(); if (m === 'ar') placing = set.first; else if (vault) hang(set.first, HOME); label();
}

/** Walk through an opening and you are on the other side. */
function step() {
  let hit: Gate | null = null; for (const g of gates) if (g.crossed(eye) && (!inside || inside === g)) hit = g; if (!hit) return;
  inside = inside ? null : hit; if (inside) near = null; if (!inside && !vault.out) show(null);
  label(); sound.rush(); navigator.vibrate?.(inside ? [20, 40, 60] : 30);
  sayFor(inside ? inside.realm.tip : vault.out ? 'You brought it with you.' : 'Back in your room.', 6);
}

// ---- AR ----
interface Hit { getPose(s: XRSpace): XRPose | undefined; createAnchor?(): Promise<Anchor> }
let session: XRSession | null = null, hits: XRHitTestSource | null = null, hit: Hit | null = null, turn = 0;
const aim = new THREE.Group(); { const m = new THREE.Mesh(new THREE.RingGeometry(.42, .45, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb765 })), d = new THREE.Mesh(new THREE.PlaneGeometry(.96, .05).rotateX(-Math.PI / 2), m.material); aim.add(m, d); }
const aimScene = new THREE.Scene(); aimScene.add(aim);

async function startAR() {
  let s: XRSession;
  try { s = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local', 'hit-test'], optionalFeatures: ['dom-overlay', 'anchors'], domOverlay: { root: ui } } as XRSessionInit); }
  catch (e) { $('about').textContent = (e as Error).name === 'NotAllowedError' ? "The camera wasn't allowed. Tap the lock beside the web address, allow the camera and AR, then try again." : "AR couldn't start on this phone. You can still try it on this screen."; return; }
  sound.start(); r.xr.setFramebufferScaleFactor(light ? .7 : 1); setMode('ar'); session = s;
  s.addEventListener('end', () => { session = null; hits = null; hit = null; sound.stop(); setMode('home'); size(); });
  s.addEventListener('select', e => tap(e as XRInputSourceEvent));
  try {
    await r.xr.setSession(s);
    hits = await s.requestHitTestSource!({ space: await s.requestReferenceSpace('viewer') }) ?? null;
  } catch (e) { console.error(e); void s.end(); }
}
function tap(e: XRInputSourceEvent) {
  const space = r.xr.getReferenceSpace(); if (!space) return;
  if (placing) {
    if (!hit || !aim.visible) return; const m = new THREE.Matrix4().makeRotationY(turn).setPosition(aim.position), g = hang(placing, m), base = hit.getPose(space); placing = null; aim.visible = false; label();
    if (base) { const off = new THREE.Matrix4().fromArray(base.transform.matrix).invert().multiply(m); hit.createAnchor?.().then(a => { if (!gates.includes(g) || !g.spot.equals(m)) { a.delete(); return; } g.anchor = a; g.off = off; }, () => {}); }
    sound.rush(.35, 1.8); sayFor(gates.length > 1 ? 'Another door is open.' : 'Walk through the door. Tap Doors to add more.', 6); return;
  }
  const p = e.frame.getPose(e.inputSource.targetRaySpace, space); if (!p || performance.now() - handled < 350) return;
  const m = new THREE.Matrix4().fromArray(p.transform.matrix); touch(new THREE.Ray(new THREE.Vector3().setFromMatrixPosition(m), new THREE.Vector3(0, 0, -1).transformDirection(m)));
}
function arFrame(f: XRFrame) {
  const space = r.xr.getReferenceSpace(); if (!space) return false;
  const pose = f.getViewerPose(space); if (!pose) { say('Hold still a moment, finding your room…'); return false; }
  const o = pose.transform.position; eye.set(o.x, o.y, o.z); camAt.fromArray(pose.transform.matrix);
  if (placing) {
    const h = hits ? f.getHitTestResults(hits)[0] as unknown as Hit | undefined : undefined, p = h?.getPose(space); aim.visible = false; hit = null;
    if (h && p) {
      const m = new THREE.Matrix4().fromArray(p.transform.matrix), at = new THREE.Vector3().setFromMatrixPosition(m), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
      if (up.y > .9 && at.y < eye.y - .5) { const far = Math.hypot(at.x - eye.x, at.z - eye.z); turn = Math.atan2(eye.x - at.x, eye.z - at.z); aim.position.copy(at); aim.rotation.y = turn;
        if (far > .9) { hit = h; aim.visible = true; say(`Tap to put the ${gates.length ? WORLDS[placing].name + ' ' : ''}door here.`); } else say('A bit farther away, about 5 feet.'); return true; }
    }
    say('Point at the floor and move the phone slowly.');
  }
  // The phone keeps improving its idea of the room; follow it, but keep the doors standing straight.
  for (const g of gates) if (g.anchor && g.off) { const p = f.getPose(g.anchor.anchorSpace, space); if (p) { const m = new THREE.Matrix4().fromArray(p.transform.matrix).multiply(g.off), z = new THREE.Vector3().setFromMatrixColumn(m, 2); g.put(new THREE.Matrix4().makeRotationY(Math.atan2(z.x, z.z)).setPosition(new THREE.Vector3().setFromMatrixPosition(m))); } }
  for (const g of gates) if (g.lead && g.off) g.put(g.lead.spot.clone().multiply(g.off));
  return true;
}

// ---- On-screen version ----
const HOME = new THREE.Matrix4().makeRotationY(-.12).setPosition(.1, 0, -1.2);
const stand = (x: number, z: number, a: number) => new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z), SLOTS = [HOME, stand(1.75, -1.35, -.55), stand(-1.35, -2.6, .3), stand(2.75, .55, -1.3), stand(-2.7, 1.3, 1.25), stand(1.9, 3.35, -2.6)];
function dropAt(y: THREE.Ray) {
  const k = y.direction.y < -.02 ? -y.origin.y / y.direction.y : 99, p = y.at(k, new THREE.Vector3()); if (k > 12 || Math.abs(p.x) > 3.5 || Math.abs(p.z) > 4) { sayFor('Tap an open spot on the floor.', 4); return; } if (Math.hypot(p.x - eye.x, p.z - eye.z) < .9) { sayFor('A bit farther away.', 3); return; }
  if (gates.some(g => g.id !== placing && Math.hypot(p.x - g.spot.elements[12], p.z - g.spot.elements[14]) < .9)) { sayFor('Too close to another door.', 3); return; }
  hang(placing!, stand(p.x, p.z, Math.atan2(eye.x - p.x, eye.z - p.z))); placing = null; sound.rush(.35, 1.8); label(); sayFor('The door is open.', 4);
}
const START = new THREE.Vector3(.45, 1.5, 2.1); let yaw = .13, pitch = -.08; const keys = new Set<string>();
function resetWalk() { eye.copy(START); yaw = .13; pitch = -.08; }
addEventListener('keydown', e => { if (mode === 'screen') keys.add(e.key.toLowerCase()); }); addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); walking = peek = false; });
function screenFrame(dt: number, t: number) {
  if (mode === 'home') { cam.position.set(.45 + Math.sin(t * .2) * .22, 1.45, 1.75); cam.lookAt(.1, innerWidth > innerHeight ? 1 : .75, -1.2); eye.copy(cam.position); }
  else {
    const has = (...k: string[]) => k.some(x => keys.has(x)) ? 1 : 0, f = has('w', 'arrowup') + (walking ? 1 : 0) - has('s', 'arrowdown'), s = has('d', 'arrowright') - has('a', 'arrowleft'), v = 1.3 * dt;
    eye.x += (-Math.sin(yaw) * f + Math.cos(yaw) * s) * v; eye.z += (-Math.cos(yaw) * f - Math.sin(yaw) * s) * v;
    if (f || s) { if (inside) { const d = Math.hypot(inside.eye.x, inside.eye.z); if (d > 9) { const c = new THREE.Vector3().setFromMatrixPosition(inside.spot); eye.x = c.x + (eye.x - c.x) * 9 / d; eye.z = c.z + (eye.z - c.z) * 9 / d; } } else { eye.x = Math.max(-3.7, Math.min(3.7, eye.x)); eye.z = Math.max(-4.2, Math.min(4.2, eye.z)); } }
    cam.position.copy(eye); cam.rotation.set(pitch, yaw, 0);
  }
  cam.updateMatrixWorld(); camAt.copy(cam.matrixWorld);
}

function size() { if (r.xr.isPresenting) return; const w = innerWidth, h = innerHeight; r.setSize(w, h, false); room.size(w, h); cam.aspect = w / h; cam.fov = w < h ? 68 : 58; cam.updateProjectionMatrix(); }
addEventListener('resize', size); apply(); resetWalk();

let last = 0;
const loop = (ms: number, f?: XRFrame) => {
  const dt = Math.min(.05, (ms - last) / 1000 || 0), t = ms / 1000; last = ms;
  if (mode === 'ar') { if (!f || !r.xr.isPresenting) return; r.clear(); if (!arFrame(f)) return; } else { screenFrame(dt, t); r.clear(); room.draw(cam); }
  if (sayEnd && ms > sayEnd && !placing) { say(''); sayEnd = 0; }
  // Too slow for a few seconds on Auto: draw a little less.
  if (set.detail === 'auto' && !light && dt > 0) { slow = dt > .036 ? slow + dt : Math.max(0, slow - dt * 2); if (slow > 2.5) apply(); }
  clock += dt * set.speed; shared.time.value = clock; see += ((peek ? .22 : 1) - see) * Math.min(1, dt * 12); if (!peek && see > .99) see = 1;
  for (const g of [...gates]) { g.opened = Math.max(0, Math.min(1, g.opened + (g.closing ? -dt / .9 : dt / 1.7))); g.door.open.value = g.opened * g.opened * (3 - 2 * g.opened); if (g.closing && !g.opened) unhang(g); }
  step(); if (grabbing) vault.grab(camAt);
  const list = seen(gates, cam, camAt, inside), look3 = dirs().look; if (!inside && mode !== 'home') { near = null; let best = 4; for (const g of list) { const d = g.far(eye), e = g.spot.elements; if (d < best && !g.closing && ((e[12] - eye.x) * look3.x + (e[14] - eye.z) * look3.z) / Math.max(.01, d) > .6) { best = d; near = g; } } } label();
  for (const g of gates) { const on = g === inside || list.includes(g); if (g.id === 'space' ? on || vault.out : on) { if (g.id === 'space') vault.update(clock, dt, eye, innerHeight * r.getPixelRatio()); if (on) g.realm.update(clock, dt * set.speed, g.eye); } }
  for (const id in WORLDS) { const g = gate(id); sound.hear(id, !g || mode === 'home' ? 0 : inside ? (g === inside ? 1 : 0) : g.opened * .55 / (1 + g.far(eye) ** 2)); }
  const loose = gate('space') && vault.out ? vault.scene : null; paint(r, cam, list, inside, eye, see, loose, !inside || inside.through(eye, vault.middle()) < 0, set.visitors); names();
  if (placing && aim.visible) { r.clearDepth(); r.render(aimScene, cam); }
};

// ---- The two panels: doors and settings ----
let opened: 'doors' | 'set' | null = null;
function sheet(which: typeof opened) {
  opened = which; $('sheet').hidden = !which; if (!which) return; show(null); $('sheet').querySelector('h2')!.textContent = which === 'doors' ? 'Doors' : 'Settings'; const rows = $('rows'), row = (name: string, note: string, ...more: HTMLElement[]) => { const d = el('div', '', 'row'), b = el('b', name); if (note) b.append(el('small', note)); d.append(b, ...more); return d; }, btn = (t: string, f: () => void, on?: boolean) => { const b = el('button', t) as HTMLButtonElement; b.onclick = f; if (on !== undefined) b.setAttribute('aria-pressed', String(on)); return b; };
  if (which === 'doors') {
    const start = (id: string) => { sheet(null); placing = id; label(); if (mode === 'screen') say('Tap the floor where the door should go.'); };
    rows.replaceChildren(...Object.entries(WORLDS).map(([id, w]) => { const g = gate(id), gone = !g || g.closing; return row(w.name, inside === g && g ? 'You are here' : w.about, ...(inside ? [] : gone ? [btn('Add', () => start(id))] : [btn('Move', () => start(id)), btn('Remove', () => { g.closing = true; sound.rush(.2, .9); sheet('doors'); })])); }));
    if (inside) rows.append(el('p', 'Step back into your room to change the doors.')); else if (gates.length && gates.length < Object.keys(WORLDS).length) rows.append(btn('Open them all', () => { sheet(null); placing = null; openAll(); }));
    return;
  }
  const slide = (k: 'volume' | 'speed', max: number, word: string) => { const i = document.createElement('input'); i.type = 'range'; i.min = '0'; i.max = String(max); i.step = '.05'; i.value = String(set[k]); i.setAttribute('aria-label', word); i.oninput = () => { set[k] = +i.value; save(); }; return i; }, pick = (k: 'frame' | 'detail', list: [string, string][]) => list.map(([v, t]) => btn(t, () => { set[k] = v; if (k === 'detail') slow = 0; save(); sheet('set'); }, set[k] === v)), flip = (k: 'visitors' | 'names') => [btn('On', () => { set[k] = true; save(); sheet('set'); }, set[k]), btn('Off', () => { set[k] = false; save(); sheet('set'); }, !set[k])];
  rows.replaceChildren(row('Sound', '', slide('volume', 1, 'Sound')), row('Speed of time', 'All the way left stops it', slide('speed', 2, 'Speed of time')), row('Visitors', 'Small creatures come out into your room', ...flip('visitors')), row('Names in the vault', '', ...flip('names')), row('Frame', '', ...pick('frame', [['metal', 'Dark'], ['brass', 'Brass'], ['stone', 'Stone'], ['white', 'White']])), row('Detail', 'Auto lowers it if the phone struggles', ...pick('detail', [['auto', 'Auto'], ['high', 'High'], ['light', 'Low']])), btn('Reset settings', () => { Object.assign(set, DEFAULTS, { first: set.first }); slow = 0; save(); sheet('set'); }));
}
/** The rest of the doors: around the pretend room, or in a curved row beside the first real one. */
function openAll() {
  const left = Object.keys(WORLDS).filter(id => !gate(id)), one = gates[0]; let wait = 0, n = 0; const from = mode, beside = (x: number) => new THREE.Matrix4().makeRotationY(-x * .22).setPosition(x, 0, x * x * .12), xs = [1.45, -1.45, 2.9, -2.9, 4.2, -4.2].filter(x => { const e = one.spot.clone().multiply(beside(x)).elements; return gates.every(g => Math.hypot(e[12] - g.spot.elements[12], e[14] - g.spot.elements[14]) > 1.3); }), free = mode === 'screen' ? SLOTS.filter(m => gates.every(g => Math.hypot(m.elements[12] - g.spot.elements[12], m.elements[14] - g.spot.elements[14]) > 1)) : [];
  for (const id of left) { const i = n++; setTimeout(() => { if (mode !== from || gate(id) || inside) return; if (mode === 'screen') { if (free[i]) hang(id, free[i]); } else if (gates.includes(one)) { const off = beside(xs[i]), g = hang(id, one.spot.clone().multiply(off)); g.lead = one; g.off = off; } sound.rush(.25, 1.6); label(); }, wait); wait += 450; }
  sayFor('Every door is open.', 6);
}
$('doors').onclick = () => sheet(opened === 'doors' ? null : 'doors'); $('set').onclick = () => sheet(opened === 'set' ? null : 'set'); $('done').onclick = () => sheet(null);
for (const id of ['act', 'more'] as const) $(id).onclick = () => { const g = inside ?? near; if (!g) return; show(null); sayFor(id === 'act' ? g.realm.act(clock) : g.realm.act2(clock), 5); labelled = ''; label(); };
function choosers() { $('worlds').replaceChildren(...Object.entries(WORLDS).map(([id, w]) => { const b = el('button', w.name) as HTMLButtonElement; b.setAttribute('aria-pressed', String(id === set.first)); b.onclick = () => { set.first = id; save(); setMode('home'); choosers(); }; return b; })); }

const hold = (id: string, set: (on: boolean) => void) => { const b = $(id); b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); set(true); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, () => set(false)); b.addEventListener('contextmenu', e => e.preventDefault()); };
hold('walk', on => { walking = on; }); hold('peek', on => { peek = on; }); hold('grab', on => { grabbing = on; if (!on) vault.grab(null); else sayFor('Move the phone and it moves with you.', 3); });
const look = () => dirs().look;
$('size').onclick = () => { show(null); if (vault.reach > 1) vault.shrink(eye, look()); else vault.grow(eye, look()); setTimeout(label, 1700); };
$('out').onclick = () => { show(null); if (vault.out) vault.putBack(); else { vault.out = true; vault.shrink(eye, look()); sayFor('Drag to turn it, pinch to resize, hold Grab to carry it.', 6); } sound.rush(.2, .9); label(); setTimeout(label, 1700); };
$('bring').onclick = () => { if (shown) { vault.bring(shown, eye, look()); setTimeout(label, 1700); } };
$('shut').onclick = () => show(null);
$('leave').onclick = () => { if (session) void session.end(); else { sound.stop(); setMode('home'); } };
$('screen').onclick = () => { sound.start(); setMode('screen'); resetWalk(); sound.rush(.35, 1.8); label(); sayFor(matchMedia('(pointer: coarse)').matches ? 'Drag to look. Hold Walk to go through the door.' : 'Drag to look. W, A, S and D to walk.', 7); };
$('ar').onclick = () => void startAR();
// A tap on a button should never also count as a tap on the room.
for (const e of [$('bar'), $('top'), $('sheet'), card]) e.addEventListener('beforexrselect', x => x.preventDefault());

// Cards sit just above the buttons, however many rows those take.
new ResizeObserver(() => ui.style.setProperty('--bar', $('bar').offsetHeight + 'px')).observe($('bar'));

let ready = false; const go = $<HTMLButtonElement>('ar');
void (async () => {
  src = await load(); vault = new Vault(r, src.model, world.sky); setMode('home'); choosers();
  $('which').textContent = src.real ? `The Vault holds your own ${src.model.noteCount.toLocaleString()} notes. Private to your devices.` : 'The Vault here holds made-up sample notes.';
  $<HTMLButtonElement>('screen').disabled = false; r.setAnimationLoop(loop);
  // Get the other worlds ready while you read the first page, so doors open without a stutter.
  void (async () => { for (const id in WORLDS) { await new Promise(d => setTimeout(d, 350)); const w = realm(id); for (const s of [...w.scenes, ...(w.guests ? [w.guests.scene] : [])]) await r.compileAsync(s, cam).catch(() => {}); } ready = true; })();
  const ok = await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false);
  if (ok) { go.disabled = false; go.textContent = 'Put it in my room'; }
  else { go.textContent = 'AR is not available here'; if (!isSecureContext) $('about').textContent = 'AR needs a secure (https) address.'; else if (/iPhone|iPad/.test(navigator.userAgent)) $('about').textContent = "iPhones can't do walk-through AR from a web page yet. Try it on this screen."; }
})();

if (import.meta.env.DEV) Object.assign(window, { portal: { get state() { const g = inside ?? gates[0]; return { mode, placed: !!gates.length && !placing, inside: !!inside, where: inside?.id ?? '', near: near?.id ?? '', doors: gates.map(g => g.id), opened: g?.opened ?? 0, see, eye: eye.toArray(), hint: hint.textContent, light, ready }; }, get gates() { return gates; }, set, tapAt: (x: number, y: number) => touch(rayAt(x, y)), eye, look: (y: number, p: number) => { yaw = y; pitch = p; }, get vault() { return vault; }, get src() { return src; }, choose, where: (b: Body) => { const v = vault.worldOf(b).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z]; }, face: (b: Body) => { const v = vault.worldOf(b).sub(eye); yaw = Math.atan2(-v.x, -v.z); pitch = Math.atan2(v.y, Math.hypot(v.x, v.z)); } } });

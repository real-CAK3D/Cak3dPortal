import * as THREE from 'three';
import { Door, inOpening } from './door';
import { shared } from './glsl';
import type { Realm } from './worlds/kit';

export interface Anchor { anchorSpace: XRSpace; delete(): void }
/** One doorway in the room and the world it leads to. */
export class Gate {
  door: Door; spot = new THREE.Matrix4(); flip = new THREE.Matrix4(); opened = 0; closing = false; eye = new THREE.Vector3(); private was = new THREE.Vector3(); private hasWas = false;
  anchor: Anchor | null = null; off: THREE.Matrix4 | null = null; /** Stands beside another door and moves with it. */ lead: Gate | null = null;
  constructor(r: THREE.WebGLRenderer, public realm: Realm, tint: string, frame: string) { this.door = new Door(r, tint); this.door.look(frame); }
  get id() { return this.realm.id; }
  put(m: THREE.Matrix4) { this.spot.copy(m); this.flip.copy(m).invert(); this.door.place(m); this.realm.place(m); }
  forget() { this.hasWas = false; }
  drop() { this.anchor?.delete(); this.anchor = null; this.off = this.lead = null; }
  /** Did the last step go through the opening? */
  crossed(eye: THREE.Vector3) {
    const old = this.was.clone(), now = this.eye.copy(eye).applyMatrix4(this.flip); this.was.copy(now); if (!this.hasWas) { this.hasWas = true; return false; }
    if (this.closing || this.opened < .9 || (old.z >= 0) === (now.z >= 0) || old.distanceTo(now) > .7) return false;
    const k = old.z / (old.z - now.z); return inOpening(old.x + (now.x - old.x) * k, old.y + (now.y - old.y) * k);
  }
  /** Where a straight line from a to b goes through the opening, from 0 to 1, or -1. */
  through(a: THREE.Vector3, b: THREE.Vector3) { const p = a.clone().applyMatrix4(this.flip), q = b.clone().applyMatrix4(this.flip); if ((p.z >= 0) === (q.z >= 0)) return -1; const k = p.z / (p.z - q.z); return inOpening(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k) ? k : -1; }
  far(eye: THREE.Vector3) { return Math.hypot(this.spot.elements[12] - eye.x, this.spot.elements[14] - eye.z); }
  /** Show only one side of the doorway: the viewer's (1) or the other (-1). */
  cut(side: number) { const e = this.spot.elements, s = (this.eye.z >= 0 ? 1 : -1) * side; shared.cut.value.set(e[8] * s, e[9] * s, e[10] * s, -s * (e[8] * e[12] + e[9] * e[13] + e[10] * e[14])); }
}
const view = new THREE.Frustum(), ball = new THREE.Sphere(), pv = new THREE.Matrix4();
/** Which doors could be on screen. */
export function seen(gates: Gate[], cam: THREE.Camera, at: THREE.Matrix4, inside: Gate | null) {
  view.setFromProjectionMatrix(pv.copy(at).invert().premultiply(cam.projectionMatrix)); const ok = (g: Gate) => { ball.center.set(0, 1.05, 0).applyMatrix4(g.spot); ball.radius = 1.7; return view.intersectsSphere(ball); };
  return inside && !ok(inside) ? [] : gates.filter(g => g !== inside && ok(g));
}
const free = () => shared.cut.value.set(0, 0, 0, 1);

/** One finished picture. The canvas starts clear, so whatever isn't drawn is the real room.
 *  `loose` is the vault when it has been taken out, `here` whether it is on your side of the door you went through. */
export function paint(r: THREE.WebGLRenderer, cam: THREE.Camera, list: Gate[], inside: Gate | null, eye: THREE.Vector3, see: number, loose: THREE.Scene | null, here: boolean, visitors: boolean) {
  list = [...list].sort((a, b) => b.far(eye) - a.far(eye));
  // Far to near, so a close door covers one behind it.
  for (const g of list) if (g.door.open.value > 0) { g.cut(-1); r.render(g.door.mask, cam); for (const s of g.realm.scenes) r.render(s, cam); if (visitors && g.realm.guests) r.render(g.realm.guests.scene, cam); r.clearDepth(); }
  free(); for (const g of list) r.render(g.door.pane, cam); for (const g of list) { g.door.ground(true); r.render(g.door.scene, cam); }
  if (visitors) for (const g of inside ? [...list, inside] : list) if (g.realm.guests && g.opened > .9) { g.cut(g === inside ? -1 : 1); r.render(g.realm.guests.scene, cam); }
  free(); if (loose && (!inside || !here)) r.render(loose, cam);
  if (!inside) return;
  // Around you is the other world; the doorway keeps the picture of the room painted above.
  r.clearDepth(); r.render(inside.door.pane, cam); for (const s of inside.realm.scenes) r.render(s, cam);
  if (visitors && inside.realm.guests) { inside.cut(1); r.render(inside.realm.guests.scene, cam); free(); }
  if (loose && here) r.render(loose, cam); if (see < 1) inside.door.dim(r, cam, see); inside.door.ground(false); r.render(inside.door.scene, cam);
}

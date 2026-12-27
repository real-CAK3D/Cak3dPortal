import * as THREE from 'three';
import { worldMat } from '../glsl';
import type { Sound } from '../sound';

/** A place a door can lead to. Everything in it is measured from the doorway: -z is straight in, the floor is 0. */
export abstract class Realm {
  abstract id: string; abstract action: string; abstract tip: string;
  scene = new THREE.Scene(); root = new THREE.Group(); inv = { value: new THREE.Matrix4() };
  guests: Guests | null = null;
  constructor(protected sound: Sound) { this.scene.add(this.root); this.root.matrixAutoUpdate = false; }
  get scenes(): THREE.Scene[] { return [this.scene]; }
  place(m: THREE.Matrix4) { this.root.matrix.copy(m); this.root.matrixWorldNeedsUpdate = true; this.root.updateMatrixWorld(true); this.inv.value.copy(m).invert(); this.guests?.place(m); }
  /** eye is where you are, from the doorway. */
  abstract update(t: number, dt: number, eye: THREE.Vector3): void;
  /** A tap, as a ray from the doorway's point of view. */
  abstract tap(ray: THREE.Ray, t: number): void;
  /** A second button, for worlds that have one. */
  get more(): string { return ''; }
  act2(_t: number): string { return ''; }
  /** The world's own button. Returns what to say. */
  abstract act(t: number): string;
}

// ---- Repeatable randomness, so a world looks the same each time ----
export function dice(seed: number) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const h3 = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
export function noise(x: number, y: number, z = 0) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); const f = (d: number) => mix(mix(h3(i, j, k + d), h3(i + 1, j, k + d), u), mix(h3(i, j + 1, k + d), h3(i + 1, j + 1, k + d), u), v); return mix(f(0), f(1), w); }
export const fbm = (x: number, y: number, z = 0, n = 4) => { let a = .5, s = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y, z); x = x * 2.03 + 17; y = y * 2.03 + 9; z = z * 2.03 + 5; a *= .5; } return s; };
export const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Many copies of one shape. `info` is four numbers per copy for the shader; `bend` moves p before it is placed. */
export const inst = (bend = '') => /* glsl */`attribute vec4 info; uniform float time; varying vec4 vInfo; varying vec3 vW, vN, vP, vS; varying vec2 vUv;
void main() { vec3 p = position; mat4 m = modelMatrix * instanceMatrix; vUv = uv; vInfo = info; vP = position; vec3 s2 = vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz)); vS = sqrt(s2); ${bend}
  vec4 w = m * vec4(p, 1.); vW = w.xyz; vN = normalize(mat3(m) * (normal / s2)); gl_Position = projectionMatrix * viewMatrix * w; }`;
export class Many {
  mesh: THREE.InstancedMesh; info: THREE.InstancedBufferAttribute;
  constructor(geo: THREE.BufferGeometry, n: number, frag: string, uniforms: Record<string, THREE.IUniform> = {}, bend = '', extra: THREE.ShaderMaterialParameters = {}) {
    const g = geo.clone(); this.info = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.info.setUsage(THREE.DynamicDrawUsage); g.setAttribute('info', this.info);
    this.mesh = new THREE.InstancedMesh(g, worldMat('varying vec4 vInfo; varying vec3 vS;\n' + frag, uniforms, extra, inst(bend).replace('uniform float time;', 'uniform float time; ' + Object.entries(uniforms).filter(([k]) => bend.includes(k)).map(([k]) => `uniform float ${k};`).join(' '))), n); this.mesh.frustumCulled = false;
  }
  set(i: number, at: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3 | number, info?: [number, number, number, number]) { M.compose(at, q, typeof s === 'number' ? S.setScalar(s) : s); this.mesh.setMatrixAt(i, M); if (info) this.info.set(info, i * 4); }
  /** Point a copy's nose (+z) along a direction. */
  aim(i: number, at: THREE.Vector3, dir: THREE.Vector3, s: number) { Z.copy(dir).normalize(); X.crossVectors(UP, Z); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(Z, X); M.makeBasis(X.multiplyScalar(s), Y.multiplyScalar(s), Z.multiplyScalar(s)).setPosition(at); this.mesh.setMatrixAt(i, M); }
  moved() { this.mesh.instanceMatrix.needsUpdate = true; } told() { this.info.needsUpdate = true; }
}
const M = new THREE.Matrix4(), S = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const spin = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

/** Glue shapes together, keeping place, direction and picture position. */
export function join(list: THREE.BufferGeometry[]) {
  const p: number[] = [], n: number[] = [], u: number[] = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; if (!g.attributes.normal) g.computeVertexNormals(); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); u.push(...(g.attributes.uv?.array ?? new Float32Array(g.attributes.position.count * 2))); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return o;
}
/** Ground with hills far out and a flat place to stand near the door. */
export function ground(size: number, cells: number, height: (x: number, z: number) => number) { const g = new THREE.PlaneGeometry(size, size, cells, cells).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); g.computeVertexNormals(); return g; }

/** A fish, one unit long, nose at +z. `flat` lays the tail level, as on a whale. */
export function fish(tall: number, wide: number, flat = false) {
  const rings = 14, seg = 10, p: number[] = [], uv: number[] = [], ix: number[] = [];
  for (let i = 0; i <= rings; i++) { const s = i / rings, z = .5 - s * .82, f = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, s * .97 + .015), flat ? .62 : .7)), .8) * (1 - s * .18) + .05 * s; for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2; p.push(Math.cos(a) * wide * f, Math.sin(a) * tall * f, z); uv.push(j / seg, s); } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const body = new THREE.BufferGeometry(); body.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); body.setIndex(ix); body.computeVertexNormals();
  const fin = (pts: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals(); return g; };
  const T = (y: number, z: number) => flat ? [y, 0, z] : [0, y, z], h = flat ? .15 : tall * 1.25, parts = [body, fin([T(0, -.27), T(h, -.5), T(h * .25, -.42), T(0, -.27), T(h * .25, -.42), T(-h * .25, -.42), T(0, -.27), T(-h * .25, -.42), T(-h, -.5)])];
  if (flat) for (const s of [1, -1]) parts.push(fin([[s * wide * .8, -.02, .2], [s * (wide + .17), -.07, .02], [s * wide * .85, -.02, .08]]));
  else parts.push(fin([[0, tall * .8, .18], [0, tall * 1.45, -.02], [0, tall * .6, -.16]]), fin([[wide * .7, -.02, .17], [wide * 2.4, -.07, .03], [wide * .7, -.05, .08]]), fin([[-wide * .7, -.02, .17], [-wide * 2.4, -.07, .03], [-wide * .7, -.05, .08]]));
  return join(parts);
}
/** A bird or moth, wings out along x, nose at +z. */
export function winged(long: number, deep: number) {
  const w = (s: number) => { const at: number[] = [], lead = [.17, .25, .2, -.02], back = [-.17, -.15, -.14, -.1]; for (let k = 0; k < 9; k++) { const q = (u: number) => { const n = Math.min(2, Math.floor(u * 3)), f = u * 3 - n, m = (a: number[]) => (a[n] + (a[n + 1] - a[n]) * f) * deep; return [s * u * .56 * long, m(lead), m(back) - .025 * (Math.floor(u * 9 + .01) % 2)]; }, [x0, a0, b0] = q(k / 9), [x1, a1, b1] = q((k + 1) / 9); at.push(x0, 0, a0, x1, 0, a1, x1, 0, b1, x0, 0, a0, x1, 0, b1, x0, 0, b0); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(at.length / 3).fill([0, 1, 0]).flat(), 3)); return g; };
  const b = new THREE.SphereGeometry(.09, 8, 6).scale(1, 1, 3.2), tail = new THREE.BufferGeometry(); tail.setAttribute('position', new THREE.Float32BufferAttribute([[0, .02, -.2], [.09, 0, -.5], [-.09, 0, -.5]].flat(), 3)); tail.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); return join([b, w(1), w(-1), tail]);
}

/** Bursts of bright or soft specks: sparks, fireworks, snow, crumbs. */
export class Burst {
  pts: THREE.Points; private next = 0; private at: THREE.Vector4[]; private hue: THREE.Vector4[];
  constructor(private o: { slots: number; each: number; life: number; size: number; fall: number; soft?: boolean }) {
    const p: number[] = [], k: number[] = [], roll = dice(5), v = v3(); for (let s = 0; s < o.slots; s++) for (let i = 0; i < o.each; i++) { const a = roll() * Math.PI * 2, y = roll() * 2 - 1, q = Math.sqrt(1 - y * y); v.set(Math.cos(a) * q, y, Math.sin(a) * q).multiplyScalar(.55 + .45 * roll()); p.push(v.x, v.y, v.z); k.push(s, roll()); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 2)); this.at = Array.from({ length: o.slots }, () => new THREE.Vector4(0, 0, 0, -99)); this.hue = Array.from({ length: o.slots }, () => new THREE.Vector4(1, 1, 1, 1));
    this.pts = new THREE.Points(g, worldMat(`varying vec4 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; float a = ${o.soft ? 'pow(max(0., 1. - d), 1.4)' : 'pow(max(0., 1. - d), 2.) + smoothstep(.35, .1, d)'}; gl_FragColor = vec4(vC.rgb${o.soft ? '' : ' * (1. + .8 * smoothstep(.4, 0., d))'}, a * vC.a); }`, { at: { value: this.at }, hue: { value: this.hue } }, { transparent: true, depthWrite: false, blending: o.soft ? THREE.NormalBlending : THREE.AdditiveBlending },
      `attribute vec2 k; uniform vec4 at[${o.slots}], hue[${o.slots}]; uniform float time; varying vec3 vW, vN, vP; varying vec2 vUv; varying vec4 vC; void main() { int i = int(k.x + .5); vec4 a = at[i], h = hue[i]; float t = time - a.w, life = ${o.life.toFixed(2)} * (.6 + .4 * k.y); vN = vP = vec3(0); vUv = vec2(0);
        vec3 p = a.xyz + position * h.w * (1. - exp(-t * 2.6)) + vec3(0, (${(-o.fall).toFixed(2)}) * t * t, 0); vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; float f = t < 0. || t > life ? 0. : 1. - t / life; vC = vec4(h.rgb, f * (${o.soft ? '.8' : '.6 + .4 * sin(time * 30. + k.y * 90.)'})); gl_PointSize = f <= 0. ? 0. : clamp(${o.size.toFixed(1)} / max(gl_Position.w, .1) * (.5 + .5 * k.y), 1.5, 60.); if (f <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`)); this.pts.frustumCulled = false;
  }
  pop(p: THREE.Vector3, t: number, color: THREE.ColorRepresentation, wide: number) { const i = this.next++ % this.o.slots, c = new THREE.Color(color).convertLinearToSRGB(); this.at[i].set(p.x, p.y, p.z, t); this.hue[i].set(c.r, c.g, c.b, wide); }
}

/** Floating specks that fall, rise or hang, wrapped in a box around the door. */
export function specks(n: number, box: [number, number, number], mid: [number, number, number], fall: number, sway: number, size: number, color: string, extra = '1.', soft = 1.5, add = false) {
  const p: number[] = [], roll = dice(n); for (let i = 0; i < n; i++) p.push(roll(), roll(), roll()); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const f = (a: number[]) => `vec3(${a.map(x => x.toFixed(3)).join(',')})`;
  const o = new THREE.Points(g, worldMat(`void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(${color}, pow(max(0., 1. - d), ${soft.toFixed(2)}) * vP.x); }`, {}, { transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending },
    `uniform float time; varying vec3 vW, vN, vP; varying vec2 vUv; void main() { vN = vec3(0); vUv = vec2(0); vec3 s = position; float k = s.x * 7. + s.z * 13.; vec3 p = s; p.y = fract(s.y - time * ${(fall / box[1]).toFixed(4)} * (.6 + .8 * s.x)); p = (p - .5) * ${f(box)} + ${f(mid)}; p += ${sway.toFixed(3)} * vec3(sin(time * .7 + k * 9.), .4 * sin(time * .5 + k * 5.), cos(time * .6 + k * 7.));
      vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; float z = max(gl_Position.w, .05); vP = vec3(smoothstep(.15, .5, z) * (${extra}), 0., 0.); gl_PointSize = clamp(${size.toFixed(1)} / z * (.6 + .6 * s.z), 1.2, 40.); }`)); o.frustumCulled = false; return o;
}

/** Small visitors that loop through the doorway, out into your room and back. */
export class Guests {
  scene = new THREE.Scene(); private root = new THREE.Group(); private many: Many; private a = v3(); private b = v3(); private roll: number[][];
  constructor(geo: THREE.BufferGeometry, private n: number, frag: string, bend: string, private size: number, private pace: number, private wild: number, extra: THREE.ShaderMaterialParameters = {}) {
    this.many = new Many(geo, n, frag, {}, bend, { side: THREE.DoubleSide, ...extra }); this.scene.add(this.root); this.root.add(this.many.mesh); this.root.matrixAutoUpdate = false; const d = dice(n + 3); this.roll = Array.from({ length: n }, () => [d(), d(), d(), d()]); this.roll.forEach((q, i) => this.many.info.set(q, i * 4));
  }
  place(m: THREE.Matrix4) { this.root.matrix.copy(m); this.root.matrixWorldNeedsUpdate = true; }
  private path(i: number, t: number, o: THREE.Vector3) { const [p, q, s, w] = this.roll[i], a = t * this.pace * (.85 + .3 * w) + (this.wild ? p * 6.28 : p * .9), out = 1.05 + .75 * s; return o.set(.42 * Math.sin(2 * a) * (.7 + q) + (q - .5) * .4, 1.25 + (s - .5) * .7 + .16 * Math.sin(a * 1.7 + q * 6) + this.wild * .06 * Math.sin(t * 7 + p * 40), out * Math.cos(a) * (Math.cos(a) > 0 ? 1 : 1.3)); }
  update(t: number) { for (let i = 0; i < this.n; i++) { this.path(i, t, this.a); this.path(i, t + .05, this.b); this.many.aim(i, this.a, this.b.sub(this.a), this.size * (.75 + .5 * this.roll[i][3])); } this.many.moved(); this.root.updateMatrixWorld(true); }
}

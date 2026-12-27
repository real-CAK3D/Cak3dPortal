import * as THREE from 'three';
import { bake, shared, worldMat } from './glsl';
import { GLOW_V, GROUND, HOLE_F } from './paint';
import type { Body, Model } from './model.js';

const HOLE_R = .03, HOLE_SIZE = HOLE_R * 13, V = () => new THREE.Vector3();
/** How far the whole system reaches from its middle, in metres. */
export const FULL = 2.9, SMALL = .38;
const MIDDLE = new THREE.Vector3(0, 1.3, -3.2);

// Many planets in one go. Each knows its own sun, colour, and how recently its notes changed.
const MANY = /* glsl */`attribute float home; attribute vec4 look; uniform vec3 suns[SUNS]; uniform float time; varying vec3 vW, vN, vP, vAxis, vSun; varying vec4 vLook; varying vec2 vUv;
void main() { mat4 m = modelMatrix * instanceMatrix; vUv = uv + vec2(look.w, 0.); vP = position; vLook = look; vec4 w = m * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(m) * normal); vAxis = normalize(m[1].xyz); vSun = suns[int(home + .5)]; gl_Position = projectionMatrix * viewMatrix * w; }`;
const PLANET = /* glsl */`uniform sampler2D map, sky; uniform float kind, fine; varying vec3 vAxis, vSun; varying vec4 vLook;
void main() { vec4 t = texture2D(map, vUv); vec3 c = t.rgb * t.rgb, N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(vSun - vW), air = vLook.rgb;
  vec3 e = normalize(cross(vAxis, N) + 1e-5), n2 = cross(N, e); float s = 1. / 1024.;
  if (kind < 1.5 || kind > 2.5) N = normalize(N - (e * (texture2D(map, vUv + vec2(s, 0)).a - t.a) + n2 * (texture2D(map, vUv + vec2(0, s * 2.)).a - t.a)) * fine);
  vec3 G = normalize(vN); float day = dot(G, L), lit = max(dot(N, L), 0.) * smoothstep(-.08, .12, day), rim = pow(1. - max(dot(G, V), 0.), 3.);
  c = mix(c, dot(c, vec3(.3, .6, .1)) * air * 1.9, kind > .5 && kind < 1.5 ? .12 : .38);
  if (kind > .5 && kind < 1.5) { float w = 1. - smoothstep(0., .1, t.a); c += w * pow(max(dot(normalize(L + V), G), 0.), 90.) * vec3(1.6, 1.3, 1.) * step(0., day); float cl = texture2D(sky, vUv + vec2(time * .0012, 0)).a; c = mix(c, vec3(.85), cl); }
  vec3 o = c * (lit * 2.5 + .085); if (kind > 3.5) o += (1. - t.a) * vec3(2.4, .42, .05) * .85;
  o += air * rim * smoothstep(-.35, .5, day) * .8; gl_FragColor = vec4(show(o), 1.); }`;
const SUN = /* glsl */`uniform vec3 tint; uniform float size; void main() { vec3 p = vP / size * 4.8; float n = fbm(p + vec3(0, time * .05, 0) + fbm(p * 1.6 - time * .04, 4) * 1.4, 5), f = max(dot(normalize(vN), normalize(cameraPosition - vW)), 0.); vec3 c = mix(tint * tint * .55, tint * 1.5, smoothstep(.28, .68, n)); c = mix(c, tint * 1.6 + .9, smoothstep(.6, .82, n)); gl_FragColor = vec4(show(c * (.25 + .7 * sqrt(f))), 1.); }`;

export class Vault {
  scene = new THREE.Scene();
  /** Out in your real room, instead of behind the door. */
  out = false;
  focus: Body | null = null;
  private g = new THREE.Group(); private root = new THREE.Matrix4(); private rootQ = new THREE.Quaternion(); private back = new THREE.Matrix4();
  // Where the model is, measured from the door, so it follows when the phone corrects the door's place.
  private pos = MIDDLE.clone(); private quat = new THREE.Quaternion(); private size = 1;
  private held = V(); private at: Float32Array; private spin = { axis: new THREE.Vector3(0, 1, 0), v: 0 };
  private go: { t: number; p0: THREE.Vector3; p1: THREE.Vector3; q0: THREE.Quaternion; q1: THREE.Quaternion; s0: number; s1: number } | null = null;
  private grip: THREE.Matrix4 | null = null;
  private suns: Body[]; private sunAt: THREE.Vector3[]; private sunM: THREE.Mesh[] = [];
  private groups: { mesh: THREE.InstancedMesh; list: Body[] }[] = []; private rings: { m: THREE.Mesh; b: Body }[] = [];
  private stars: Body[]; private starG = new THREE.BufferGeometry(); private px = { value: 1000 };
  private links: THREE.LineSegments; private linkG = new THREE.BufferGeometry();
  private hole: THREE.Mesh; private holeT = new THREE.WebGLRenderTarget(768, 768, { depthBuffer: false }); private holeS = new THREE.Scene(); private holeM: THREE.ShaderMaterial; private tick = 0; private still = new THREE.Camera();

  constructor(private r: THREE.WebGLRenderer, public model: Model, sky: THREE.CubeTexture) {
    const { bodies } = model; this.at = new Float32Array(bodies.length * 3); this.scene.add(this.g); this.g.matrixAutoUpdate = false;
    this.suns = model.core.children; this.sunAt = this.suns.map(V); const SUNS = Math.max(1, this.suns.length), sunU = { value: this.sunAt.length ? this.sunAt : [V()] };
    const many = (list: Body[], geo: THREE.BufferGeometry, map: THREE.Texture, clouds: THREE.Texture, kind: number, fine: number) => {
      if (!list.length) return; const home = new Float32Array(list.length), look = new Float32Array(list.length * 4), c = new THREE.Color();
      list.forEach((b, i) => { const sun = b.kind === 'planet' ? b.parent! : b.parent!.parent!; home[i] = this.suns.indexOf(sun); c.set(b.color).convertLinearToSRGB(); look.set([c.r, c.g, c.b, b.seed], i * 4); });
      const g = geo.clone(); g.setAttribute('home', new THREE.InstancedBufferAttribute(home, 1)); g.setAttribute('look', new THREE.InstancedBufferAttribute(look, 4));
      const m = new THREE.InstancedMesh(g, worldMat(PLANET, { map: { value: map }, sky: { value: clouds }, kind: { value: kind }, fine: { value: fine }, suns: sunU }, { defines: { SUNS } }, MANY), list.length);
      m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(m); this.groups.push({ mesh: m, list });
    };
    const clouds = bake(r, 1024, 512, GROUND, { kind: { value: 5 } }), planets = bodies.filter(b => b.kind === 'planet'), ball = new THREE.SphereGeometry(1, 48, 32), pebble = new THREE.SphereGeometry(1, 20, 12);
    // What a planet looks like comes from its name, so it is the same every visit. Big ones are gas giants with rings, as in Cosmos.
    const kindOf = (b: Body) => b.ring ? 2 : [0, 1, 1, 3, 0, 4, 3, 1][Math.floor(b.seed * 8)];
    let rock!: THREE.Texture; for (let k = 0; k < 5; k++) { const map = bake(r, 1024, 512, GROUND, { kind: { value: k } }); if (!k) rock = map; many(planets.filter(b => kindOf(b) === k), ball, map, clouds, k, 1.4); }
    many(bodies.filter(b => b.kind === 'moon'), pebble, rock, clouds, 0, 1.2);

    for (const b of planets.filter(b => b.ring)) {
      const m = new THREE.Mesh(new THREE.RingGeometry(1.35, 2.35, 128, 1), worldMat(`uniform vec3 mid, star, tint; uniform float real, seed; void main() { float d = length(vP.xy); float b = fbm(vec3(d * 22., seed * 40., 5.), 5) * .8 + .2 * noise(vec3(d * 90., 1., 1.)); float a = smoothstep(1.35, 1.45, d) * smoothstep(2.35, 2.25, d) * smoothstep(.2, .62, b) * (1. - .85 * smoothstep(.05, .02, abs(d - 1.95)));
        vec3 L = normalize(star - vW), m = mid - vW; float k = dot(m, L), sh = k > 0. ? smoothstep(real * .96, real * 1.03, length(m - L * k)) : 1.; gl_FragColor = vec4(show(mix(vec3(.7, .6, .5), tint, .3) * (.25 + b * .8) * (sh + .03)), a * .85); }`,
        { mid: { value: V() }, star: { value: this.sunAt[this.suns.indexOf(b.parent!)] }, tint: { value: new THREE.Color(b.color) }, real: { value: 1 }, seed: { value: b.seed } }, { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      m.matrixAutoUpdate = false; m.frustumCulled = false; this.g.add(m); this.rings.push({ m, b });
    }
    this.suns.forEach((b, i) => {
      const tint = { value: new THREE.Color(b.color) }, m = new THREE.Mesh(new THREE.SphereGeometry(b.r, 48, 32), worldMat(SUN, { tint, size: { value: b.r } }));
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), worldMat('uniform vec3 tint; void main() { float d = length(vP.xy), a = pow(max(0., 1. - d), 3.) * .7 + .025 / (d + .06) * max(0., 1. - d); gl_FragColor = vec4(tint * a, a * uAlpha); }'.replace('uniform vec3 tint;', 'uniform vec3 tint; uniform float uAlpha;'), { tint, size: { value: 1 }, uAlpha: { value: 0 } }, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, GLOW_V));
      glow.frustumCulled = false; m.add(glow); m.userData.glow = glow; m.userData.i = i; this.g.add(m); this.sunM.push(m);
      // Faint circles where its planets travel.
      const dots: number[] = []; for (const R of b.rings) for (let k = 0; k < 96; k++) for (const j of [k, k + 1]) { const a = j / 96 * Math.PI * 2, p = tilt(V().set(Math.cos(a) * R, 0, Math.sin(a) * R), b.tiltX, b.tiltZ); dots.push(p.x, p.y, p.z); }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3)); const l = new THREE.LineSegments(lg, worldMat('uniform vec3 tint; void main() { gl_FragColor = vec4(pow(tint, vec3(.45)), .13); }', { tint }, { transparent: true, depthWrite: false })); l.frustumCulled = false; m.add(l);
    });

    this.stars = bodies.filter(b => b.kind === 'star'); const col = new Float32Array(this.stars.length * 4), c = new THREE.Color(); this.stars.forEach((b, i) => { c.set(b.color).convertLinearToSRGB(); col.set([c.r * .5 + .5, c.g * .5 + .5, c.b * .5 + .5, b.r], i * 4); });
    this.starG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.stars.length * 3), 3).setUsage(THREE.DynamicDrawUsage)); this.starG.setAttribute('look', new THREE.BufferAttribute(col, 4));
    const pts = new THREE.Points(this.starG, worldMat('varying vec4 vLook; void main() { float d = length(gl_PointCoord - .5) * 2., a = (smoothstep(.42, .3, d) + .5 * pow(max(0., 1. - d), 2.)) * vLook.a; gl_FragColor = vec4(vLook.rgb, a); }', { px: this.px }, { transparent: true, depthWrite: false },
      'attribute vec4 look; uniform float px; varying vec3 vW, vN, vP; varying vec2 vUv; varying vec4 vLook; void main() { vN = vP = vec3(0); vUv = vec2(0); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; float real = look.w * length(modelMatrix[0].xyz) * projectionMatrix[1][1] * px / max(gl_Position.w, .01) * 2.6; gl_PointSize = clamp(real, 2.2, 90.); vLook = vec4(look.rgb, clamp(.35 + real * .25, 0., 1.)); }'));
    pts.frustumCulled = false; this.g.add(pts);

    this.linkG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(80 * 6), 3).setUsage(THREE.DynamicDrawUsage)); this.linkG.setDrawRange(0, 0);
    this.links = new THREE.LineSegments(this.linkG, worldMat('void main() { gl_FragColor = vec4(1., .74, .42, .6); }', {}, { transparent: true, depthWrite: false })); this.links.frustumCulled = false; this.g.add(this.links);

    this.holeM = new THREE.ShaderMaterial({ uniforms: { sky: { value: sky }, dir: { value: V() }, right: { value: V() }, up: { value: V() }, n: { value: new THREE.Vector3(0, 1, 0) }, wide: { value: .3 }, bare: { value: 0 }, time: shared.time }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: HOLE_F, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.holeM); q.frustumCulled = false; this.holeS.add(q);
    this.hole = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), worldMat('uniform sampler2D map; void main() { gl_FragColor = texture2D(map, vUv); }', { map: { value: this.holeT.texture } }, { transparent: true, depthWrite: false })); this.hole.matrixAutoUpdate = false; this.hole.frustumCulled = false; this.hole.renderOrder = -1; this.scene.add(this.hole);
    this.size = FULL / model.core.R;
  }

  /** Metres from its middle to its edge. */
  get reach() { return this.size * this.model.core.R; }
  place(m: THREE.Matrix4) { this.root.copy(m); this.back.copy(m).invert(); this.rootQ.setFromRotationMatrix(m); }
  reset() { this.out = false; this.go = null; this.grip = null; this.focus = null; this.spin.v = 0; this.pos.copy(MIDDLE); this.quat.identity(); this.size = FULL / this.model.core.R; }
  worldOf(b: Body, to = V()) { return to.fromArray(this.at, b.i * 3).applyMatrix4(this.g.matrixWorld); }
  /** Size of a body in metres right now. */
  realSize(b: Body) { return (b.kind === 'core' ? HOLE_R * 3 : b.r) * this.size; }
  middle() { return this.pos.clone().applyMatrix4(this.root); }
  private pivot() { return this.focus ? this.held : this.pos; }
  pivotWorld() { return this.pivot().clone().applyMatrix4(this.root); }

  // ---- Hands ---- everything comes in as real-world directions
  private local(v: THREE.Vector3) { return v.clone().applyQuaternion(this.rootQ.clone().invert()); }
  turn(axis: THREE.Vector3, by: number, keep = true) { this.go = null; if (!by) return; const a = this.local(axis).normalize(), q = new THREE.Quaternion().setFromAxisAngle(a, by), p = this.pivot(); this.quat.premultiply(q).normalize(); if (this.focus) this.pos.sub(p).applyQuaternion(q).add(p); if (keep) { this.spin.axis.copy(axis).normalize(); } }
  /** Let it coast after a flick. */
  coast(axis: THREE.Vector3, v: number) { this.spin.axis.copy(axis).normalize(); this.spin.v = Math.min(6, v); }
  stop() { this.spin.v = 0; }
  zoom(f: number) { this.go = null; const R = this.model.core.R, to = Math.max(.1 / R, Math.min(150 / R, this.size * f)); f = to / this.size; this.size = to; if (this.focus) this.pos.sub(this.held).multiplyScalar(f).add(this.held); }
  move(d: THREE.Vector3) { this.go = null; const l = this.local(d); this.pos.add(l); this.held.add(l); }
  /** Hold it as if it were stuck to the phone. Call with null to let go. */
  grab(cam: THREE.Matrix4 | null) { this.go = null; this.spin.v = 0; if (!cam) { this.grip = null; return; } const inv = cam.clone().invert(); if (this.grip) { const d = this.back.clone().multiply(cam).multiply(this.grip).multiply(this.root), q = new THREE.Quaternion().setFromRotationMatrix(d); this.pos.applyMatrix4(d); this.held.applyMatrix4(d); this.quat.premultiply(q).normalize(); } this.grip = inv; }

  private glide(p: THREE.Vector3, s: number, level: boolean, lean?: THREE.Quaternion) { this.spin.v = 0; this.go = { t: 0, p0: this.pivot().clone(), p1: p.clone().applyMatrix4(this.back), q0: this.quat.clone(), q1: lean ?? (level ? new THREE.Quaternion() : this.quat.clone()), s0: this.size, s1: s }; }
  private ahead(eye: THREE.Vector3, look: THREE.Vector3, far: number, drop: number) { const f = look.clone().setY(0); if (f.lengthSq() < .01) f.set(0, 0, -1); return eye.clone().addScaledVector(f.normalize(), far).add(new THREE.Vector3(0, -drop, 0)); }
  shrink(eye: THREE.Vector3, look: THREE.Vector3) { this.focus = null; /* leaning toward you, so you look into it */ const side = new THREE.Vector3(-look.z, 0, look.x); if (side.lengthSq() < .01) side.set(1, 0, 0); this.glide(this.ahead(eye, look, .95, .14), SMALL / this.model.core.R, true, new THREE.Quaternion().setFromAxisAngle(this.local(side.normalize()), .38)); }
  grow(eye: THREE.Vector3, look: THREE.Vector3) { this.focus = null; this.glide(this.out ? this.ahead(eye, look, 2.2, .15) : MIDDLE.clone().applyMatrix4(this.root), FULL / this.model.core.R, true); }
  putBack() { this.out = false; this.focus = null; this.glide(MIDDLE.clone().applyMatrix4(this.root), FULL / this.model.core.R, true); }
  /** Bring one body to arm's length. The whole system grows around it, so nothing is ever drawn out of proportion. */
  bring(b: Body, eye: THREE.Vector3, look: THREE.Vector3) { this.select(b); const want = { core: .3, sun: .22, planet: .15, moon: .07, star: .035 }[b.kind], r = b.kind === 'core' ? HOLE_R * 3 : b.r; /* a little high, clear of its card */ this.glide(this.ahead(eye, look, .85, -.17), Math.min(want / r, 150 / this.model.core.R), false); }
  select(b: Body | null) { this.go = null; this.focus = b; if (b) this.held.copy(this.worldOf(b)).applyMatrix4(this.back); }

  update(t: number, dt: number, eye: THREE.Vector3, px: number) {
    this.px.value = px / 2; const { bodies, core, bodyLinks } = this.model, at = this.at, v = V(), p = V();
    for (const b of bodies) { // parents always come before their children
      if (b.kind === 'core') continue; const a = b.phase + b.speed * t, i = b.i * 3, h = b.parent!.i * 3; v.set(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit);
      if (b.kind === 'sun') v.y = b.lift; else if (b.kind === 'planet') tilt(v, b.parent!.tiltX, b.parent!.tiltZ); else { v.y = v.z * Math.sin(b.tilt); v.z *= Math.cos(b.tilt); tilt(v, b.parent!.moonTiltX, b.parent!.moonTiltZ); }
      at[i] = at[h] + v.x; at[i + 1] = at[h + 1] + v.y; at[i + 2] = at[h + 2] + v.z;
    }
    if (this.go) { const g = this.go; g.t = Math.min(1, g.t + dt / 1.5); const k = g.t * g.t * g.t * (g.t * (g.t * 6 - 15) + 10); this.size = g.s0 * Math.pow(g.s1 / g.s0, k); this.quat.slerpQuaternions(g.q0, g.q1, k); this.pivot().lerpVectors(g.p0, g.p1, k); if (g.t === 1) this.go = null; }
    else if (this.spin.v && !this.grip) { const g = this.spin.v; this.turn(this.spin.axis, g * dt, false); this.spin.v = Math.abs(g) < .02 ? 0 : g * Math.exp(-dt * 1.8); }
    // The body you picked stays put; everything else moves around it.
    if (this.focus) this.pos.copy(this.held).sub(p.fromArray(at, this.focus.i * 3).multiplyScalar(this.size).applyQuaternion(this.quat));
    this.g.matrix.compose(this.pos, this.quat, p.setScalar(this.size)).premultiply(this.root); this.g.matrixWorldNeedsUpdate = true;

    this.suns.forEach((b, i) => { const m = this.sunM[i], glow = m.userData.glow as THREE.Mesh; m.position.fromArray(at, b.i * 3); this.sunAt[i].copy(m.position).applyMatrix4(this.g.matrix); const u = (glow.material as THREE.ShaderMaterial).uniforms; u.size.value = b.r * this.size * 3.6; });
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), E = new THREE.Euler();
    for (const { mesh, list } of this.groups) { list.forEach((b, i) => { q.setFromEuler(E.set((b.seed - .5) * .7, t * .08 + b.seed * 6, 0)); M.compose(p.fromArray(at, b.i * 3), q, v.setScalar(b.r)); mesh.setMatrixAt(i, M); }); mesh.instanceMatrix.needsUpdate = true; }
    for (const { m, b } of this.rings) { q.setFromEuler(E.set(-Math.PI / 2 + (b.seed - .5) * .7, 0, 0)); m.matrix.compose(p.fromArray(at, b.i * 3), q, v.setScalar(b.r)); m.matrixWorldNeedsUpdate = true; const u = (m.material as THREE.ShaderMaterial).uniforms; u.mid.value.copy(p).applyMatrix4(this.g.matrix); u.real.value = b.r * this.size; }
    const sp = this.starG.attributes.position as THREE.BufferAttribute; this.stars.forEach((b, i) => sp.setXYZ(i, at[b.i * 3], at[b.i * 3 + 1], at[b.i * 3 + 2])); sp.needsUpdate = true;
    const near = this.focus ? (bodyLinks.get(this.focus.i) ?? []).slice(0, 80) : [], lp = this.linkG.attributes.position as THREE.BufferAttribute; near.forEach((b, i) => { const f = this.focus!.i * 3; lp.setXYZ(i * 2, at[f], at[f + 1], at[f + 2]); lp.setXYZ(i * 2 + 1, at[b.i * 3], at[b.i * 3 + 1], at[b.i * 3 + 2]); }); this.linkG.setDrawRange(0, near.length * 2); lp.needsUpdate = true;
    this.scene.updateMatrixWorld(true);

    // The black hole always faces you, but its disc is worked out for the angle you really see it from.
    const mid = this.worldOf(core), to = mid.clone().sub(eye), far = Math.max(.05, to.length()); to.divideScalar(far); const right = V().crossVectors(to, new THREE.Vector3(0, 1, 0)); if (right.lengthSq() < 1e-4) right.set(1, 0, 0); right.normalize(); const up = V().crossVectors(right, to), half = HOLE_SIZE * this.size;
    this.hole.matrix.makeBasis(right.clone().multiplyScalar(half), up.clone().multiplyScalar(half), to.clone().negate()).setPosition(mid); this.hole.matrixWorldNeedsUpdate = true; this.hole.updateMatrixWorld(true);
    shared.sun.value.copy(mid); if (this.out || this.reach < 1) shared.sun.value.y -= 200;
    if (this.tick++ % 2) return;
    const u = this.holeM.uniforms, axis = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat).applyQuaternion(this.rootQ); u.n.value.set(axis.dot(right), axis.dot(up), -axis.dot(to)).normalize(); u.dir.value.copy(this.local(to)); u.right.value.copy(this.local(right)); u.up.value.copy(this.local(up)); u.wide.value = half / far; u.bare.value = this.out ? 1 : 0;
    const r = this.r, xr = r.xr.enabled, target = r.getRenderTarget(); r.xr.enabled = false; r.setRenderTarget(this.holeT); r.render(this.holeS, this.still); r.xr.enabled = xr; r.setRenderTarget(target);
  }

  /** What a tap landed on: the body nearest your finger, with bigger ones winning ties. */
  pick(ray: THREE.Ray, hidden: (p: THREE.Vector3) => boolean): Body | null {
    let best: Body | null = null, score = 1; const p = V();
    for (const b of this.model.bodies) { this.worldOf(b, p); const d = p.distanceTo(ray.origin); if (d < .02 || p.clone().sub(ray.origin).dot(ray.direction) < 0 || hidden(p)) continue; const off = ray.distanceToPoint(p) / d, own = this.realSize(b) / d, slack = { core: .012, sun: .03, planet: .03, moon: .016, star: .011 }[b.kind]; if (off < own) { const s = -1 / d; if (s < score) { score = s; best = b; } } else { const s = (off - own) / slack; if (s < 1 && s < score) { score = s; best = b; } } }
    return best;
  }
}
function tilt(v: THREE.Vector3, x: number, z: number) { const y = v.y - v.z * Math.sin(x), w = v.z * Math.cos(x) + v.y * Math.sin(x); v.z = w; const cx = v.x * Math.cos(z) - y * Math.sin(z); v.y = v.x * Math.sin(z) + y * Math.cos(z); v.x = cx; return v; }

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { NOISE, shared } from './glsl';

/** Opening, in metres: about 3 ft 2 in wide and 6 ft 11 in tall, round at the top. */
export const WIDE = .96, TALL = 2.1;
const R = WIDE / 2;
function arch(grow: number, foot: number) { const p = new THREE.Path(), w = R + grow, top = TALL - R; p.moveTo(-w, foot); p.lineTo(w, foot); p.lineTo(w, top); p.absarc(0, top, w, 0, Math.PI, false); p.lineTo(-w, foot); return p; }

/** Is this point of the door's plane inside the opening? */
export function inOpening(x: number, y: number) { const top = TALL - R; return y > -.2 && (y < top ? Math.abs(x) < R : Math.hypot(x, y - top) < R); }

const COPY = 'varying vec3 vP; varying vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
// The ragged edge while the door tears open. 0 is shut, 1 is open.
const EDGE = `uniform float open, time; varying vec3 vP;\n${NOISE}float edge() { return open * open * .62 - abs(vP.x) + (noise(vec3(vP.xy * 7., time * 1.6)) - .5) * .16 * (1. - open) * step(.001, open); }\n`;

/** The doorway: a frame you see in your room, plus the tricks that make it a hole into somewhere else. */
export class Door {
  /** Frame and glow, drawn in both places. */
  scene = new THREE.Scene(); root = new THREE.Group();
  /** From the room: blocks the other world everywhere except the opening. */
  mask = new THREE.Scene(); private maskRoot = new THREE.Group();
  /** From inside: cuts the opening out, so the real room shows through. */
  back = new THREE.Scene(); private backRoot = new THREE.Group();
  /** Fades the other world so the real room shows. */
  fade = new THREE.Scene(); private fadeBy = { value: 1 };
  /** The opening as a solid pane, so things in the room behind the door stay hidden by it. */
  private pane = new THREE.Scene(); private paneRoot = new THREE.Group();
  open = { value: 0 };
  private floorBits: THREE.Object3D[] = [];

  constructor(r: THREE.WebGLRenderer) {
    const u = { open: this.open, time: shared.time };
    this.scene.add(this.root); this.mask.add(this.maskRoot); this.back.add(this.backRoot);
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
    const hole = new THREE.ShapeGeometry(new THREE.Shape(arch(.004, 0).getPoints(40)));

    const full = new THREE.PlaneGeometry(2, 2);
    const block = new THREE.Mesh(full, new THREE.ShaderMaterial({ colorWrite: false, depthFunc: THREE.AlwaysDepth, vertexShader: 'void main() { gl_Position = vec4(position.xy, -1., 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.); }' }));
    block.frustumCulled = false; block.renderOrder = 0; this.mask.add(block);
    const clear = new THREE.Mesh(hole, new THREE.ShaderMaterial({ uniforms: u, colorWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .9999999; }', fragmentShader: `precision highp float; ${EDGE} void main() { if (edge() < 0.) discard; gl_FragColor = vec4(0.); }` }));
    clear.renderOrder = 1; clear.frustumCulled = false; this.maskRoot.add(clear);

    const out = new THREE.Mesh(hole, new THREE.ShaderMaterial({ blending: THREE.NoBlending, depthWrite: false, side: THREE.DoubleSide, vertexShader: COPY, fragmentShader: 'void main() { gl_FragColor = vec4(0.); }' }));
    out.frustumCulled = false; this.backRoot.add(out);

    const pane = new THREE.Mesh(hole, new THREE.ShaderMaterial({ colorWrite: false, uniforms: u, side: THREE.DoubleSide, vertexShader: COPY, fragmentShader: `precision highp float; ${EDGE} void main() { if (edge() < 0.) discard; gl_FragColor = vec4(0.); }` }));
    pane.frustumCulled = false; this.paneRoot.add(pane); this.pane.add(this.paneRoot);

    const f = new THREE.Mesh(full, new THREE.ShaderMaterial({ uniforms: { by: this.fadeBy }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform float by; void main() { gl_FragColor = vec4(by); }' }));
    f.frustumCulled = false; this.fade.add(f);

    const ring = (inner: number, outer: number, deep: number, bevel: number) => { const over = (grow: number) => Array.from({ length: 51 }, (_, i) => { const t = (i - 1) / 48 * Math.PI, w = R + grow; return i === 0 ? new THREE.Vector2(w, 0) : i === 50 ? new THREE.Vector2(-w, 0) : new THREE.Vector2(Math.cos(t) * w, TALL - R + Math.sin(t) * w); }); const s = new THREE.Shape([...over(outer), ...over(inner).reverse()]); const g = new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 48 }); g.translate(0, 0, -deep / 2); return g; };
    const metal = new THREE.MeshStandardMaterial({ color: 0x23272d, metalness: .92, roughness: .36 });
    this.root.add(new THREE.Mesh(ring(.012, .085, .13, .008), metal));
    this.root.add(new THREE.Mesh(ring(.001, .011, .05, 0), new THREE.MeshBasicMaterial({ color: 0xffc98f })));
    this.root.add(new THREE.Mesh(ring(.043, .05, .15, 0), new THREE.MeshBasicMaterial({ color: 0xffa956 })));
    const sill = new THREE.Mesh(new THREE.BoxGeometry(WIDE + .19, .012, .2), metal); sill.position.y = .006; this.root.add(sill);

    const add = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
    const film = new THREE.Mesh(hole, new THREE.ShaderMaterial({ ...add, uniforms: u, vertexShader: COPY, fragmentShader: `precision highp float; ${EDGE} void main() { float e = edge(), top = ${(TALL - R).toFixed(3)}; float side = ${R.toFixed(3)} - (vP.y < top ? abs(vP.x) : length(vec2(vP.x, vP.y - top)));
      float tear = exp(-abs(e) * 38.) * smoothstep(0., .08, open) * (1. - smoothstep(.75, 1., open)); float rim = exp(-side * 34.) * (.35 + .4 * noise(vec3(vP.xy * 9., time * .8))) * open; gl_FragColor = vec4(vec3(1., .62, .3) * (tear * 1.8 + rim * .55), 1.); }` }));
    film.renderOrder = 3; this.root.add(film);
    const flat = (w: number, d: number, frag: string, extra: object) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShaderMaterial({ uniforms: u, vertexShader: COPY, fragmentShader: `precision highp float; uniform float open; varying vec3 vP; void main() { ${frag} }`, transparent: true, depthWrite: false, ...extra })); m.rotation.x = -Math.PI / 2; m.position.y = .002; this.root.add(m); this.floorBits.push(m); return m; };
    flat(1.9, .9, 'vec2 q = vP.xy / vec2(.95, .45); q.x = max(0., abs(q.x) - .45) / .55; gl_FragColor = vec4(0., 0., 0., .5 * pow(max(0., 1. - length(q)), 1.6));', {}).renderOrder = 1;
    flat(3.2, 3.2, 'float x = max(0., abs(vP.x) - .4 - abs(vP.y) * .25), a = exp(-x * 6.) * exp(-abs(vP.y) * 2.4) * smoothstep(1.6, .9, length(vP.xy)); gl_FragColor = vec4(vec3(.62, .34, .15) * a * open, 1.);', add).renderOrder = 2;
  }

  place(m: THREE.Matrix4) { for (const g of [this.root, this.maskRoot, this.backRoot, this.paneRoot]) { g.matrixAutoUpdate = false; g.matrix.copy(m); g.updateMatrixWorld(true); } }

  /** One finished picture. The canvas starts clear, so whatever isn't drawn is the real room. `out`: the vault is in the room, not behind the door. */
  draw(r: THREE.WebGLRenderer, cam: THREE.Camera, world: THREE.Scene, vault: THREE.Scene, out: boolean, inside: boolean, eye: THREE.Vector3, see: number) {
    for (const b of this.floorBits) b.visible = !inside;
    const n = new THREE.Vector3().setFromMatrixColumn(this.root.matrixWorld, 2).normalize(), at = new THREE.Vector3().setFromMatrixPosition(this.root.matrixWorld), cut = shared.cut.value;
    if (inside) {
      cut.set(0, 0, 0, 1);
      r.render(world, cam); if (!out) r.render(vault, cam); r.render(this.back, cam);
      if (see < 1) { this.fadeBy.value = see; r.render(this.fade, cam); }
      r.render(this.scene, cam);
    } else {
      // Only things beyond the door may show, whichever side of it you stand on.
      const side = n.dot(eye.clone().sub(at)) > 0 ? -1 : 1; cut.set(n.x * side, n.y * side, n.z * side, -side * n.dot(at));
      if (this.open.value > 0) { r.render(this.mask, cam); r.render(world, cam); if (!out) r.render(vault, cam); r.clearDepth(); if (out) r.render(this.pane, cam); }
      r.render(this.scene, cam);
    }
    if (out) { cut.set(0, 0, 0, 1); r.render(vault, cam); }
  }
}

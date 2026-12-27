import * as THREE from 'three';
import { NOISE, shared, worldMat } from './glsl';

/** The place behind the door: sky, glass floor and dust. The solar system itself is in vault.ts. */
export class World {
  scene = new THREE.Scene();
  root = new THREE.Group();
  sky: THREE.CubeTexture;
  constructor(private r: THREE.WebGLRenderer) { this.scene.add(this.root); this.root.matrixAutoUpdate = false; this.sky = this.makeSky(); this.makeFloor(); this.makeDust(); }
  update(t: number) { shared.time.value = t; this.root.updateMatrixWorld(true); }

  private makeSky() {
    const t = new THREE.WebGLCubeRenderTarget(1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), s = new THREE.Scene();
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `precision highp float; varying vec3 vP;\n${NOISE}
      void main() { vec3 d = normalize(vP), n = normalize(vec3(.5, .8, .28)); float b = dot(d, n), w = fbm(d * 3. + 4., 6); float band = exp(-pow((b + (w - .5) * .28) * 3.4, 2.)); float dust = smoothstep(.42, .68, fbm(d * 5. + fbm(d * 9., 5), 7)) * exp(-pow(b * 7., 2.));
        vec3 c = vec3(.012, .015, .026); c += band * mix(vec3(.12, .14, .22), vec3(.42, .3, .24), smoothstep(.35, .7, w)) * (.4 + fbm(d * 11., 6)); c *= 1. - dust * .8;
        float g = fbm(d * 2.2 + 9. + fbm(d * 4., 5), 7); c += vec3(.3, .075, .06) * smoothstep(.55, .85, g) + vec3(.03, .11, .16) * smoothstep(.55, .85, fbm(d * 2. + 21. + g, 7));
        vec3 k = d * 170., i = floor(k); float r = hash(i); if (r > .986) c += (1. - smoothstep(.1, .42, length(fract(k) - .5))) * (r - .986) * 40. * (.35 + band); c += (hash(d * 911.) - .5) / 160.; gl_FragColor = vec4(c, 1.); }` });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), m); s.add(ball);
    new THREE.CubeCamera(.1, 50, t).update(this.r, s);
    m.dispose();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(95, 48, 32), worldMat('uniform samplerCube map; void main() { vec3 d = normalize(vP); gl_FragColor = vec4(textureCube(map, vec3(-d.x, d.yz)).rgb, 1.); }', { map: { value: t.texture } }, { side: THREE.BackSide, depthWrite: false }));
    dome.renderOrder = -10; dome.raycast = () => {}; this.root.add(dome);
    // The brighter stars are points, so they stay sharp on a phone.
    const at: number[] = [], look: number[] = [], v = new THREE.Vector3();
    for (let i = 0; i < 2600; i++) { v.randomDirection(); at.push(v.x * 90, v.y * 90, v.z * 90); look.push(Math.pow(Math.random(), 5), Math.random()); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(look, 2));
    const stars = new THREE.Points(g, worldMat('void main() { float d = length(gl_PointCoord - .5) * 2.; float a = pow(max(0., 1. - d), 2.) * vP.x; gl_FragColor = vec4(mix(vec3(1., .74, .52), vec3(.72, .85, 1.), vP.y), a); }', {}, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
      'attribute vec2 look; varying vec3 vW, vN, vP; varying vec2 vUv; void main() { vN = vec3(0); vUv = vec2(0); vP = vec3(.35 + look.x, look.y, 0.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_PointSize = 3. + look.x * 9.; gl_Position = projectionMatrix * viewMatrix * w; }'));
    stars.renderOrder = -9; stars.raycast = () => {}; stars.frustumCulled = false; this.root.add(stars);
    return t.texture;
  }

  /** Clear glass to stand on, so there is a floor under your feet that matches the real one. */
  private makeFloor() {
    const f = new THREE.Mesh(new THREE.CircleGeometry(6, 96), worldMat(`float hex(vec2 p) { p = abs(p); return max(dot(p, vec2(.5, .8660254)), p.x); }
      void main() { vec2 p = vP.xy * 1.5, r = vec2(1., 1.7320508), h = r * .5, a = mod(p, r) - h, b = mod(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b; float e = .5 - hex(g), w = fwidth(e) + .004, d = length(vP.xy); float line = 1. - smoothstep(.006, .006 + w, e);
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN), R = reflect(-V, N), S = sun - vW; float fr = .04 + .7 * pow(1. - abs(dot(V, N)), 4.); float k = pow(max(dot(R, normalize(S)), 0.), 60.) * 1.3 + pow(max(dot(R, normalize(S)), 0.), 8.) * .16;
        float rim = smoothstep(5.86, 5.9, d); vec3 c = vec3(.05, .07, .1) + line * vec3(.34, .42, .52) * exp(-d * .22) + k * vec3(1., .6, .28) + rim * vec3(1., .66, .34); gl_FragColor = vec4(c, clamp(.3 + fr * .5 + line * .4 + k + rim, 0., .95)); }`, {}, { transparent: true, side: THREE.DoubleSide }));
    f.rotation.x = -Math.PI / 2; f.position.set(0, 0, -2); f.renderOrder = -2; f.raycast = () => {}; this.root.add(f);
  }

  private makeDust() {
    const at: number[] = []; for (let i = 0; i < 420; i++) at.push((Math.random() - .5) * 11, Math.random() * 3.4, -2 + (Math.random() - .5) * 11);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    const d = new THREE.Points(g, worldMat('void main() { float a = pow(max(0., 1. - length(gl_PointCoord - .5) * 2.), 1.5) * vP.x; gl_FragColor = vec4(1., .86, .7, a); }', {}, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
      'uniform float time; varying vec3 vW, vN, vP; varying vec2 vUv; void main() { vN = vec3(0); vUv = vec2(0); vec3 p = position + .12 * sin(time * .13 + position.yzx * 7.); vec4 w = modelMatrix * vec4(p, 1.), v = viewMatrix * w; vW = w.xyz; float z = max(-v.z, .05); vP = vec3(.5 * smoothstep(.15, .6, z), 0., 0.); gl_PointSize = clamp(9. / z, 1.5, 14.); gl_Position = projectionMatrix * v; }'));
    d.raycast = () => {}; d.frustumCulled = false; this.root.add(d);
  }
}

import * as THREE from 'three';

/** Shared by everything in the other world. `cut` hides whatever sits on the viewer's side of the doorway. */
export const shared = { cut: { value: new THREE.Vector4(0, 0, 0, 1) }, time: { value: 0 }, sun: { value: new THREE.Vector3() }, /** 1 is full detail, less is lighter work for the phone. */ rich: { value: 1 } };

export const NOISE = /* glsl */`
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
// "none" is always 0. It keeps Windows from unrolling every loop, which took 20 seconds.
uniform int none;
float fbm(vec3 p, int n) { float a = .5, s = 0.; for (int i = 0; i < n + none; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;
/** Linear light to screen colour, with bright parts rolled off. */
export const SHOW = /* glsl */`vec3 show(vec3 c) { c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }\n`;

const VERT = /* glsl */`varying vec3 vW, vN, vP; varying vec2 vUv;
void main() { vUv = uv; vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

/** A material for the other world: `body` must set gl_FragColor. */
export function worldMat(body: string, uniforms: Record<string, THREE.IUniform> = {}, extra: THREE.ShaderMaterialParameters = {}, vertex = VERT) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...uniforms }, vertexShader: vertex,
    fragmentShader: `precision highp float; uniform vec4 cut; uniform float time, rich; uniform vec3 sun; varying vec3 vW, vN, vP; varying vec2 vUv;\n${NOISE}${SHOW}${body.replace(/void main\(\)\s*{/, 'void main() { if (dot(vec4(vW, 1.), cut) < 0.) discard;')}`,
    ...extra,
  });
}

/** Paint a picture once with a shader. */
export function bake(r: THREE.WebGLRenderer, w: number, h: number, frag: string, uniforms: Record<string, THREE.IUniform> = {}) {
  const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: 4 });
  const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 vUv;\n${NOISE}${frag}` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
  r.setRenderTarget(t); r.render(s, new THREE.Camera()); r.setRenderTarget(null);
  m.dispose(); q.geometry.dispose();
  return t.texture;
}

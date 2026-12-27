import * as THREE from 'three';
import type { Sound } from '../sound';
import type { Vault } from '../vault';
import type { World } from '../world';
import { Guests, Many, Realm, dice, join, v3 } from './kit';

const GLOW: THREE.ShaderMaterialParameters = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, N = 26;
/** The vault among the stars. vault.ts draws the notes; this adds shooting stars and the small comets that visit your room. */
export class Space extends Realm {
  id = 'space'; action = 'Shooting stars'; tip = 'Tap a planet to read it. Pinch to resize, drag to turn.';
  private streaks: Many; private s: { a: THREE.Vector3; d: THREE.Vector3; t: number; v: number }[] = []; private next = 3; private turn = 0; private roll = dice(17);
  constructor(sound: Sound, public world: World, public vault: Vault) {
    super(sound); const pair = [new THREE.PlaneGeometry(.05, 1).rotateX(-Math.PI / 2), new THREE.PlaneGeometry(1, .05).rotateY(Math.PI / 2)];
    this.streaks = new Many(join(pair), N, 'void main() { float z = vP.z + .5, w = max(abs(vP.x), abs(vP.y)) / .025; float a = pow(z, 2.6) * max(0., 1. - w) * vInfo.w; gl_FragColor = vec4(mix(vec3(.45, .65, 1.), vec3(1., .95, .85), z) * a * 1.6, a); }', {}, '', GLOW); this.root.add(this.streaks.mesh); for (let i = 0; i < N; i++) { this.s.push({ a: v3(), d: v3(1, 0, 0), t: -99, v: 1 }); this.streaks.aim(i, v3(0, -200, 0), v3(1, 0, 0), .01); }
    this.guests = new Guests(join([new THREE.SphereGeometry(.05, 12, 10), new THREE.ConeGeometry(.048, 1.5, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -.76)]), 5, 'void main() { float k = smoothstep(-1.5, .05, vP.z); vec3 c = mix(vec3(.35, .55, 1.), vec3(1., .75, .4), vInfo.x); float a = vP.z > -.005 ? 1. : pow(k, 3.) * .75; gl_FragColor = vec4(mix(c, vec3(1., .97, .9), pow(k, 14.) * .7) * a * .85, a * .45); }', '', .24, .6, .3, { ...GLOW, blendDst: THREE.OneMinusSrcAlphaFactor });
  }
  get scenes() { return this.vault.out ? [this.world.scene, this.scene] : [this.world.scene, this.scene, this.vault.scene]; }
  place(m: THREE.Matrix4) { super.place(m); this.world.root.matrix.copy(m); this.world.root.updateMatrixWorld(true); this.vault.place(m); }
  private shoot(t: number) { const s = this.s[this.turn++ % N], a = -Math.PI / 2 + (this.roll() - .5) * 2.2, far = 26 + this.roll() * 22; s.a.set(Math.cos(a) * far, 9 + this.roll() * 17, Math.sin(a) * far); s.d.set((this.roll() - .5) * 2, -.35 - this.roll() * .5, (this.roll() - .5) * .8).normalize(); s.t = t; s.v = 20 + this.roll() * 20; }
  update(t: number) {
    if (t > this.next) { this.next = t + 4 + this.roll() * 7; this.shoot(t); }
    this.s.forEach((s, i) => { const k = (t - s.t) / 1.1, on = k > 0 && k < 1; this.streaks.info.setW(i, on ? Math.sin(k * Math.PI) : 0); if (on) this.streaks.aim(i, v3().copy(s.a).addScaledVector(s.d, (k - .5) * s.v), s.d, 7); }); this.streaks.moved(); this.streaks.told(); this.guests!.update(t);
  }
  tap() {}
  act(t: number) { for (let i = 0; i < 22; i++) { this.shoot(t + i * .22 + this.roll() * .2); } this.sound.whoosh(); return 'Look up, past the suns.'; }
}

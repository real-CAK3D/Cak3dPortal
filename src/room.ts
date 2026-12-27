import * as THREE from 'three';

/** A stand-in room for the on-screen version, on its own canvas behind the main one, exactly where the camera picture sits in AR. */
export class Room {
  private r: THREE.WebGLRenderer; private s = new THREE.Scene();
  constructor(c: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas: c, antialias: true }); this.r.shadowMap.enabled = true; this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    const s = this.s; s.background = new THREE.Color(0x15171a);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rough = .9) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: rough })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; s.add(m); return m; };
    for (let i = 0; i < 38; i++) box(.2, .04, 9, -3.8 + i * .205, -.02, 0, [0x6b4a30, 0x73513a, 0x64452d, 0x6f4d33][i * 7 % 4], .55);
    box(8, 2.8, .1, 0, 1.4, -4.5, 0x8f8a80); box(8, 2.8, .1, 0, 1.4, 4.5, 0x8f8a80); box(.1, 2.8, 9, -4, 1.4, 0, 0x857f75); box(.1, 2.8, 9, 4, 1.4, 0, 0x857f75); box(8, .1, 9, 0, 2.85, 0, 0xb5b1a8);
    box(.9, .4, 2.2, -3.2, .22, -1.2, 0x3a4652); box(.24, .85, 2.2, -3.72, .43, -1.2, 0x3a4652); box(1.1, .05, .6, -2, .42, -1.2, 0x4b3424, .4);
    for (const [x, z] of [[-2.5, -1.45], [-1.5, -1.45], [-2.5, -.95], [-1.5, -.95]]) box(.05, .4, .05, x, .2, z, 0x4b3424);
    box(1.8, .5, .4, 2.6, .25, -4.2, 0x59402d); box(1.5, .85, .05, 2.6, 1.15, -4.3, 0x0b0c0e, .15); box(.04, 1.5, .04, 3.5, .75, 1.6, 0x222222);
    const shade = box(.34, .3, .34, 3.5, 1.6, 1.6, 0xffe2b8); shade.castShadow = false; (shade.material as THREE.MeshStandardMaterial).emissive.set(0xffb060); (shade.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2;
    const lamp = new THREE.PointLight(0xffc68a, 14, 9); lamp.position.set(3.3, 1.7, 1.6); s.add(lamp);
    const day = new THREE.SpotLight(0xdfe9ff, 60, 14, .7, .8); day.position.set(1.5, 2.7, 3.8); day.target.position.set(-.5, 0, -1.5); day.castShadow = true; day.shadow.mapSize.set(1024, 1024); day.shadow.bias = -.002; s.add(day, day.target, new THREE.HemisphereLight(0xe8eefc, 0x7a6654, 1.7));
  }
  size(w: number, h: number) { this.r.setSize(w, h, false); }
  draw(cam: THREE.Camera) { this.r.render(this.s, cam); }
}

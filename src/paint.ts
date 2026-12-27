import { NOISE, SHOW } from './glsl';

/** The shaders for planets' ground, soft glows and the black hole. */
export const GROUND = /* glsl */`uniform float kind; const float PI = 3.14159265;
float pits(vec3 p) { float h = 0.; for (int k = 0; k < 3; k++) { vec3 i = floor(p), f = fract(p); for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 g = vec3(x, y, z); vec3 o = i + g; float n = hash(o + 3.7); if (n < .55) continue; vec3 c = g + .5 + .4 * (vec3(hash(o), hash(o + 9.1), hash(o + 5.3)) - .5) - f; float d = length(c) / (.22 + .3 * (n - .55)); h += (smoothstep(1.35, 1., d) * smoothstep(.75, 1., d) * .5 - smoothstep(1., .4, d) * .5) / float(k + 1); } p = p * 2.1 + 4.; } return h; }
void main() { float lo = vUv.x * 2. * PI, la = (vUv.y - .5) * PI; vec3 p = vec3(-cos(lo) * cos(la), sin(la), sin(lo) * cos(la)); vec3 c; float h;
  if (kind < .5) { float n = fbm(p * 3.2, 7), m = fbm(p * 9. + 5., 6); h = .5 + (n - .5) * .7 + pits(p * 3.5) * .3; c = mix(vec3(.2, .09, .05), vec3(.62, .36, .2), smoothstep(.28, .68, n * .7 + m * .3)); c = mix(c, vec3(.8, .62, .45), smoothstep(.55, .75, m) * .5); c *= .75 + .5 * h; }
  else if (kind < 1.5) { float n = fbm(p * 2.1 + fbm(p * 4., 4) * .7, 8); float land = smoothstep(.555, .575, n), dry = fbm(p * 5. + 8., 5); c = mix(mix(vec3(.004, .018, .06), vec3(.015, .1, .16), smoothstep(.46, .56, n)), mix(vec3(.05, .11, .03), vec3(.34, .25, .13), smoothstep(.4, .62, dry - abs(p.y) * .2)), land); c = mix(c, vec3(.32, .29, .26), smoothstep(.66, .74, n)); float ice = smoothstep(.83, .89, abs(p.y) + (dry - .5) * .2); c = mix(c, vec3(.8, .86, .9), ice); h = max(land, ice) * (.3 + n); }
  else if (kind < 2.5) { float w = fbm(vec3(p.x * 2., p.y * 9., p.z * 2.), 6); vec3 q = p + vec3(0, (w - .5) * .16, 0); float b = fbm(vec3(q.y * 11., 1.3, 4.), 5) * .75 + .25 * fbm(vec3(p.x * 4., q.y * 26., p.z * 4.), 6); c = mix(vec3(.36, .2, .1), vec3(.78, .6, .4), smoothstep(.3, .62, b)); c = mix(c, vec3(.88, .8, .67), smoothstep(.55, .72, b)); vec2 s = vec2(atan(p.z, p.x) - .8, (p.y + .32) * 2.4); float e = length(s) + (w - .5) * .15; c = mix(c, vec3(.5, .17, .07), smoothstep(.27, .14, e)); h = .5; }
  else if (kind < 3.5) { float n = fbm(p * 3., 7); vec3 q = p + .12 * vec3(fbm(p * 5., 4), fbm(p * 5. + 7., 4), fbm(p * 5. + 3., 4)); float k = 1.; for (int i = 0; i < 4; i++) { q = q.yzx * 1.6 + 2.3; k = min(k, abs(fbm(q * 2., 4) - .47) * (7. + float(i) * 5.)); } float crack = 1. - smoothstep(0., .22, k); c = mix(mix(vec3(.5, .64, .72), vec3(.86, .92, .95), smoothstep(.3, .65, n)), vec3(.22, .13, .1), crack * .75); h = .5 + n * .2 - crack * .25; }
  else if (kind < 4.5) { float n = fbm(p * 4. + fbm(p * 8., 4), 7); float k = abs(fbm(p * 5. + 3., 6) - .48); h = n; c = vec3(.035, .028, .026) * (.6 + n * 1.6); float hot = smoothstep(.045, .0, k) + smoothstep(.36, .26, n); h = 1. - clamp(hot, 0., 1.); }
  else { float n = fbm(p * 2.6 + 1.2 * fbm(p * 5. + 2., 6), 8); c = vec3(1.); h = smoothstep(.72, .98, n * (1.1 + .25 * sin(p.y * 9.))); }
  gl_FragColor = vec4(sqrt(c), h); }`;

export const GLOW_V = /* glsl */`uniform float size; varying vec3 vW, vN, vP; varying vec2 vUv; void main() { vUv = uv; vP = position; vec3 c = (modelMatrix * vec4(0, 0, 0, 1)).xyz; vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vW = c + (r * position.x + u * position.y) * size; vN = vec3(0); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`;

/** Light really bends here: each ray is stepped past the black hole and either falls in, meets the disc, or reaches the sky. */
export const HOLE_F = /* glsl */`precision highp float; varying vec2 vUv; uniform samplerCube sky; uniform vec3 dir, right, up, n; uniform float time, wide, bare;
${NOISE}${SHOW}
void main() { vec2 q = (vUv - .5) * 2.; float R = length(q); if (R > 1.) { gl_FragColor = vec4(0); return; }
  vec3 p = vec3(q * 13., 24.), v = vec3(0, 0, -1), a = normalize(cross(n, vec3(.001, 0, 1))), b = cross(n, a);
  vec3 col = vec3(0); float see = 1., L2 = dot(cross(p, v), cross(p, v)); bool gone = false; float was = dot(p, n);
  for (int i = 0; i < 110; i++) { float r = length(p); if (r < 1.) { gone = true; break; } if (p.z < -24. || r > 32.) break;
    float dt = clamp(r * .13, .05, 2.2); vec3 old = p; v += -1.5 * L2 * p / pow(r, 5.) * dt; p += v * dt; float now = dot(p, n);
    if (now * was < 0.) { vec3 h = mix(old, p, was / (was - now)); float d = length(h); if (d > 2.6 && d < 9.) {
      float an = atan(dot(h, b), dot(h, a)), sp = time * 1.6 / pow(d, 1.5) * 3.; vec2 e = vec2(cos(an + sp), sin(an + sp));
      float g = fbm(vec3(e * d * 1.1, d * 1.3), 5), dens = smoothstep(2.6, 3.1, d) * smoothstep(9., 5., d) * smoothstep(.22, .72, g);
      vec3 flow = normalize(cross(n, h)); float dop = pow(1. / (1. - .5 * dot(flow, -normalize(v)) * sqrt(2.8 / d)), 3.);
      col += see * dens * mix(vec3(1., .33, .08), vec3(1., .82, .58), smoothstep(6.5, 2.8, d)) * dop * .95 * pow(3. / d, 1.4); see *= 1. - dens * .8; } }
    was = now; }
  float lit = max(col.r, max(col.g, col.b));
  if (bare > .5) { gl_FragColor = vec4(show(col), gone ? 1. : clamp(max(1. - see, lit), 0., 1.)); return; }
  if (!gone) { vec3 w = normalize(v), o = normalize(right * w.x + up * w.y - w.z * dir + (right * q.x + up * q.y) * wide); vec3 s = textureCube(sky, vec3(-o.x, o.yz)).rgb; gl_FragColor = vec4(show(col) + s * see, 1.); }
  else gl_FragColor = vec4(show(col), 1.);
  gl_FragColor.a = smoothstep(1., .72, R); }`;

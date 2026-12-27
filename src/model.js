// Turns notes and links into suns, planets, moons and stars. No drawing here.
// Folder decides the solar system and planet, so every note has a home even when nothing links to it.

/** Which folders make which sun. Yours come from the private settings file. */
export const DEFAULT_SUNS = '';

const COLORS = ['#ffbe55', '#ff6a3c', '#62e0a0', '#9fc4ff', '#fff0b8', '#ff86bd', '#46d4dc', '#b58cff'];
const MAX_MOONS = 9;

// ---- Gravity. Each body's mass comes from its size and what it is made of; every orbit then follows Kepler's law:
// the further out, the slower, and a heavier body swings its moons round faster. Same rule for everything.
const G = .0098, DENSITY = {core: 4, sun: 1, planet: 4, moon: 3, star: 3}; // rocky worlds are about four times as dense as a star, as in our own system
export const massOf = b => (DENSITY[b.kind] ?? 3) * b.r ** 3;
export const orbitRate = (mass, radius) => Math.sqrt(G * mass / radius ** 3); // turns per unit of time, in radians

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const tidy = name => name.replace(/^\d+[_\s-]+/, '').replace(/^_+/, '').replace(/_/g, ' ').trim() || name;

// The nearest folder that says something the title and planet don't.
const tidyFolder = (path, known) => {
  const names = path.split('/').slice(0, -1).reverse().map(f => /^\d{4}-\d\d-\d\d$/.test(f) ? f : tidy(f));
  return names.find(f => !known.includes(f)) || names[0] || 'Vault';
};

// "Name = folder, folder" per line. "/" means notes that are not in any folder.
export function parseSuns(text) {
  const byFolder = new Map();
  for (const line of String(text || '').split('\n')) {
    const at = line.indexOf('=');
    if (at < 1) continue;
    const name = line.slice(0, at).trim();
    for (const folder of line.slice(at + 1).split(',').map(f => f.trim())) if (name && folder) byFolder.set(folder, name);
  }
  return byFolder;
}

// notes: [{path, title, mtime}]   links: [[from, to]] note indexes, in the direction they were written
export function buildModel(notes, links, sunText = DEFAULT_SUNS) {
  const sunOf = parseSuns(sunText);
  const foldersIn = new Map();
  for (const [, sun] of sunOf) foldersIn.set(sun, (foldersIn.get(sun) || 0) + 1);

  // A very large folder made of several large subfolders becomes several planets.
  const sizes = new Map();
  for (const {path} of notes) {
    const p = path.split('/');
    if (p.length > 3) { const k = p.slice(0, 2).join('/'); const m = sizes.get(k) || new Map(); m.set(p[2], (m.get(p[2]) || 0) + 1); sizes.set(k, m); }
  }
  const split = new Map();
  for (const [k, m] of sizes) { const big = [...m].filter(([, n]) => n >= 20).map(([f]) => f); if (big.length >= 3) split.set(k, new Set(big)); }

  const degree = new Array(notes.length).fill(0);
  const near = notes.map(() => new Set());
  for (const [a, b] of links) { near[a].add(b); near[b].add(a); }
  near.forEach((s, i) => { degree[i] = s.size; });

  const suns = new Map();
  notes.forEach((note, i) => {
    const p = note.path.split('/'), top = p.length > 1 ? p[0] : '/';
    const sunName = sunOf.get(top) || (top === '/' ? 'Notes' : tidy(top));
    let planetName;
    if (p.length > 2) {
      planetName = tidy(p[1]);
      if (split.get(p.slice(0, 2).join('/'))?.has(p[2])) planetName = `${planetName}: ${tidy(p[2])}`;
    } else planetName = top === '/' ? 'Vault' : tidy(top) === sunName ? `${sunName} hub` : tidy(top);
    if (!suns.has(sunName)) suns.set(sunName, new Map());
    const planets = suns.get(sunName);
    if (!planets.has(planetName)) planets.set(planetName, []);
    planets.get(planetName).push(i);
  });

  const bodies = [];
  const add = body => { body.i = bodies.length; body.children = []; body.seed = hash(body.id); bodies.push(body); if (body.parent) body.parent.children.push(body); return body; };
  const core = add({id: 'core', kind: 'core', name: 'Black hole', parent: null, count: notes.length, r: .058, R: 1.12, color: '#ffb070'});
  const bodyOf = new Array(notes.length); // which body stands for each note
  const planetOf = new Array(notes.length);

  const order = [...sunOf.values()];
  const sunList = [...suns].sort((a, b) => {
    const ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a[0].localeCompare(b[0]);
  });
  sunList.forEach(([name, planets], s) => {
    const count = [...planets.values()].reduce((n, l) => n + l.length, 0);
    const sun = add({id: 'sun:' + name, kind: 'sun', name, parent: core, count, color: COLORS[s % COLORS.length], world: s % 6, r: .036 + .012 * Math.min(1, Math.log10(count + 1) / 3)});
    const list = [...planets].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    for (const [pname, members] of list) {
      const key = pname.toLowerCase().split(': ').pop();
      const rank = i => {
        const base = notes[i].path.split('/').pop().replace(/\.md$/i, '').toLowerCase();
        return (base === key ? 1e6 : /^(readme|index|home)$/.test(base) || base.endsWith(' moc') ? 1e4 : 0) + degree[i];
      };
      const sorted = [...members].sort((a, b) => rank(b) - rank(a) || notes[b].mtime - notes[a].mtime);
      const main = sorted[0], rest = sorted.slice(1);
      const n = members.length;
      const planet = add({id: `planet:${name}/${pname}`, kind: 'planet', name: pname, parent: sun, note: main, path: notes[main].path, mainTitle: notes[main].title,
        count: n, world: s % 6, mtime: notes[main].mtime || 0, born: notes[main].born || 0, color: sun.color, r: .0062 + .0024 * Math.log10(n + 1) * 1.6, ring: n >= 40, degree: degree[main]});
      const parts = notes[main].path.split('/');
      planet.depth = parts.length < 3 ? parts.length - 1 : split.get(parts.slice(0, 2).join('/'))?.has(parts[2]) ? 3 : 2;
      const titles = new Map();
      for (const i of members) titles.set(notes[i].title, (titles.get(notes[i].title) || 0) + 1);
      // several notes with one title: add the folder they are in
      const nameOf = i => titles.get(notes[i].title) > 1 ? `${notes[i].title} · ${tidyFolder(notes[i].path, [notes[i].title, planet.name])}` : notes[i].title;
      planet.moonTiltX = (hash(planet.id + 'mx') - .5) * .36; planet.moonTiltZ = (hash(planet.id + 'mz') - .5) * .36; // all its moons share one plane, like real moons

      bodyOf[main] = planet; planetOf[main] = planet;
      rest.forEach((i, k) => {
        const moon = k < MAX_MOONS, h = hash(notes[i].path), h2 = hash(notes[i].path + '~');
        const body = add({id: 'note:' + notes[i].path, kind: moon ? 'moon' : 'star', name: nameOf(i), path: notes[i].path, parent: planet, note: i, degree: degree[i], mtime: notes[i].mtime || 0, born: notes[i].born || 0, color: sun.color,
          r: moon ? .0014 + .0004 * Math.min(4, Math.sqrt(degree[i])) : .0006 + .0002 * Math.min(4, Math.sqrt(degree[i]))});
        if (moon) {
          body.phase = k * 2.39996 + h * .6; body.tilt = (h2 - .5) * .07; // orbits are set once all the moons are known
        } else {
          // Loose shell just outside the moons: flattened, denser near the planet.
          body.spread = h; body.phase = h2 * Math.PI * 2;
          body.tilt = (hash(notes[i].path + '^') - .5) * 1.5;
        }
        body.R = body.r * 9;
        bodyOf[i] = body; planetOf[i] = planet;
      });
      // Moons one outside the other, never touching, clear of the planet, its glow and its ring.
      let edge = planet.r * 2.6;
      for (const m of planet.children.filter(b => b.kind === 'moon')) { m.orbit = edge + m.r; edge = m.orbit + m.r + .0009; m.speed = orbitRate(massOf(planet), m.orbit); }
      planet.moonR = edge;
      const loose = planet.children.filter(b => b.kind === 'star'), inner = planet.moonR + .003;
      planet.R = loose.length ? inner + .004 + .0018 * Math.sqrt(loose.length) : planet.moonR;
      for (const b of loose) { b.orbit = inner + (planet.R - inner) * Math.sqrt(b.spread); b.speed = orbitRate(massOf(planet), b.orbit); } // a thin cloud of small ones further out
    }
    placePlanets(sun);
  });
  placeSuns(core);

  // Planet-to-planet and planet-to-moon routes. Each one stands for real links between notes.
  const routes = new Map();
  const route = (a, b, from, to) => {
    const key = a.i < b.i ? `${a.i},${b.i}` : `${b.i},${a.i}`;
    let r = routes.get(key);
    if (!r) routes.set(key, r = {a: a.i < b.i ? a : b, b: a.i < b.i ? b : a, forward: 0, back: 0, local: false, pairs: []});
    if (r.a === a) r.forward++; else r.back++;
    r.pairs.push([bodyOf[from], bodyOf[to], r.a === a]); // the note that has the link, the note it points to, a -> b?
    return r;
  };
  for (const [x, y] of links) {
    const a = bodyOf[x], b = bodyOf[y], pa = planetOf[x], pb = planetOf[y];
    if (a === b) continue;
    if (pa !== pb) route(pa, pb, x, y);
    else if (a.kind !== 'star' && b.kind !== 'star') route(a, b, x, y).local = true;
  }
  const bodyLinks = new Map(); // body index -> linked bodies, note level
  near.forEach((set, i) => bodyLinks.set(bodyOf[i].i, [...set].map(j => bodyOf[j])));
  const list = [...routes.values()];
  for (const r of list) r.weight = r.forward + r.back;
  return {bodies, core, routes: list, bodyLinks, noteCount: notes.length, linkCount: near.reduce((n, s) => n + s.size, 0) / 2,
    byId: new Map(bodies.map(b => [b.id, b]))};
}

// How lively each planet is (0-1), from when its notes last changed. Call again as time passes.
export function measureActivity(model, now = Date.now()) {
  for (const b of model.bodies) {
    if (b.path) b.fresh = b.mtime ? Math.exp(-Math.max(0, now - b.mtime) / 1.4e8) : 0; // fades over a couple of days
    if (b.kind !== 'planet') continue;
    b.latest = b.mtime; b.week = 0; let heat = 0;
    for (const x of [b, ...b.children]) {
      const days = Math.max(0, now - x.mtime) / 864e5;
      heat += x.mtime ? Math.exp(-days / 3) : 0; if (x.mtime > b.latest) b.latest = x.mtime; if (x.mtime && days < 7) b.week++;
    }
    b.glow = 1 - Math.exp(-heat * .9);
  }
}

// Fill rings from the inside out; planets on one ring share a speed, so they can never collide.
function placePlanets(sun) {
  const todo = [...sun.children].sort((a, b) => a.R - b.R || a.id.localeCompare(b.id));
  let edge = sun.r * 1.75, ring = 0;
  sun.rings = [];
  while (todo.length) {
    const row = [];
    let widest = 0;
    while (todo.length) {
      const next = todo[0], big = Math.max(widest, next.R), radius = edge + big;
      const need = [...row, next].reduce((n, p) => n + 2 * Math.asin(Math.min(1, p.R * 1.12 / radius)), 0);
      if (row.length && need > Math.PI * 2) break;
      row.push(todo.shift()); widest = big;
    }
    const radius = edge + widest;
    const widths = row.map(p => 2 * Math.asin(Math.min(1, p.R * 1.12 / radius)));
    const gap = (Math.PI * 2 - widths.reduce((a, b) => a + b, 0)) / row.length;
    let angle = hash(sun.id + ring) * Math.PI * 2;
    row.forEach((p, k) => {
      p.orbit = radius; p.phase = angle + widths[k] / 2; angle += widths[k] + gap;
      p.speed = orbitRate(massOf(sun), radius); // one ring, one speed: they can never catch each other
    });
    sun.rings.push(radius);
    edge = radius + widest + .006; ring++;
  }
  sun.R = edge;
  sun.tiltX = (hash(sun.id + 'x') - .5) * .5; sun.tiltZ = (hash(sun.id + 'z') - .5) * .5;
}

// One circle around the black hole, with as much room as each system needs. Scaled so everything fits.
function placeSuns(core) {
  const suns = core.children, inner = .37; // leaves room for the asteroid belt
  if (!suns.length) return;
  // big systems are separated by small ones
  const sorted = [...suns].sort((a, b) => b.R - a.R), seats = [];
  while (sorted.length) { seats.push(sorted.shift()); if (sorted.length) seats.push(sorted.pop()); }
  // Rings round the hole, filled from the inside; each ring turns at its own Kepler speed, and rings never overlap, so systems never collide.
  let edge = inner, ring = 0;
  while (seats.length) {
    const row = []; let widest = 0;
    while (seats.length) {
      const next = seats[0], big = Math.max(widest, next.R), radius = edge + big;
      if (row.length && [...row, next].reduce((n, s) => n + 2 * Math.asin(Math.min(1, s.R * 1.06 / radius)), 0) > Math.PI * 2) break;
      row.push(seats.shift()); widest = big;
    }
    const radius = edge + widest, widths = row.map(s => 2 * Math.asin(Math.min(1, s.R * 1.06 / radius))), gap = (Math.PI * 2 - widths.reduce((a, b) => a + b, 0)) / row.length;
    let angle = .4 + ring * 1.3;
    row.forEach((s, k) => { s.orbit = radius; s.phase = angle + widths[k] / 2; s.speed = orbitRate(massOf(core), radius); s.lift = (hash(s.id + 'y') - .5) * .10; angle += widths[k] + gap; });
    edge = radius + widest + .01; ring++;
  }
  core.R = Math.max(...suns.map(s => s.orbit + s.R));
}

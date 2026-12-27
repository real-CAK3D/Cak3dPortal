import { buildModel, hash, type Model } from './model.js';

export interface Source { model: Model; real: boolean; obsidian: string; read(path: string): Promise<string> }

/** Your own notes when the private server is there, otherwise a made-up set, so the public version never needs yours. */
export async function load(): Promise<Source> {
  if (!new URLSearchParams(location.search).has('demo')) try {
    const a = await fetch('api/vault', { signal: AbortSignal.timeout(20000) });
    if (a.ok && a.headers.get('content-type')?.includes('json')) { const v = await a.json(); if (v.notes?.length) return { model: buildModel(v.notes, v.links, v.suns), real: true, obsidian: v.obsidian, read: async p => { const r = await fetch('api/note/' + p.split('/').map(encodeURIComponent).join('/')); if (!r.ok) throw Error(); return plain((await r.json()).text); } }; }
  } catch { /* no private server here */ }
  return sample();
}

function sample(): Source {
  const say: Record<string, Record<string, string[]>> = {
    Workshop: { Bikes: ['Brake pads', 'Chain sizes', 'Wheel truing', 'Winter storage'], Woodwork: ['Oak table', 'Finishes', 'Joints', 'Clamps'], Tools: ['Sharpening', 'Torque settings', 'Wish list'] },
    Travel: { Iceland: ['Ring road', 'Hot springs', 'Packing'], Japan: ['Trains', 'Kyoto walks', 'Food list', 'Phrases'], Maine: ['Lighthouses', 'Camp sites'] },
    Kitchen: { Bread: ['Starter', 'Rye loaf', 'Oven notes'], Soups: ['Leek', 'Chowder', 'Stock'], Garden: ['Tomatoes', 'Herbs', 'Frost dates', 'Compost'] },
    Music: { Guitar: ['Scales', 'Songs to learn', 'String gauges'], Records: ['Jazz shelf', 'To buy'] },
    Sky: { Moon: ['Phases', 'Craters'], Planets: ['Saturn tonight', 'Jupiter moons'], Telescope: ['Eyepieces', 'Collimation', 'Log'] },
  };
  const notes: { path: string; title: string; mtime: number; born: number }[] = [], links: [number, number][] = [];
  for (const [s, ps] of Object.entries(say)) for (const [p, ts] of Object.entries(ps)) { const names = [p, ...ts]; const extra = Math.floor(hash(p) * 46); for (let i = 0; i < extra; i++) names.push(`${ts[i % ts.length]} ${i + 2}`); for (const t of names) { const age = hash(p + t) * 5e9; notes.push({ path: `${s}/${p}/${t}.md`, title: t, mtime: Date.now() - age, born: Date.now() - age * 2 }); } }
  notes.forEach((n, i) => { for (let k = 0; k < 2; k++) { const j = Math.floor(hash(n.path + k) * notes.length); if (j !== i && hash(n.path + k + 'x') > .45) links.push([i, j]); } });
  return { model: buildModel(notes, links), real: false, obsidian: '', read: async p => `A made-up note, only here to show how it works. It would live in ${p.split('/').slice(0, -1).join(', ')}.` };
}

const plain = (t: string) => t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).map(s => s.replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/!?\[\[([^\]]+)\]\]/g, (_, x: string) => x.split('/').pop()!.replace(/\.md$/, '')).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#{1,6}\s+|>\s?)+/, '').replace(/^(\s*)[-*+]\s+(\[.\]\s+)?/, '$1• ').replace(/^\s*\|?[\s|:-]+\|?\s*$/, '').replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, ' · ').replace(/\*\*|__|`+|~~|==/g, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();

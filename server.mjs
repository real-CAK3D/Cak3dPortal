// Serves the portal and, privately, the vault behind it. Only reads the notes, never changes them.
// Listens on this PC only. Other devices come through Tailscale, and only if they are signed in as the owner.
process.env.UV_THREADPOOL_SIZE ||= '32'; // the vault may be on a slow network drive: read many files at once
import http from 'node:http'; import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises'; import { join, extname, resolve, sep } from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFile } from 'node:child_process';
const HERE = fileURLToPath(new URL('.', import.meta.url)), PORT = +(process.env.PORT || 5211), STORE = join(HERE, '.private', 'index.json');
/** .private/settings.json (never in git): { vault: folder, obsidian: vault name, suns: "Name = folder, folder" lines, leaveOut: folder names } */
const SET = { suns: '', leaveOut: [], obsidian: '', ...JSON.parse(await readFile(join(HERE, '.private', 'settings.json'), 'utf8').catch(() => '{}')) }, VAULT = process.env.VAULT || SET.vault;
const leaveOut = p => p.split('/').some(x => x[0] === '.' || SET.leaveOut.some(w => x.replace(/\.md$/i, '').toLowerCase() === w.toLowerCase())) || p.includes('.sync-conflict-');

let notes = [], links = [], when = 0, busy = null; const kept = new Map();
async function pool(list, n, job) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await job(list[k], k); } })); }
async function walk(dir) {
  const out = [], todo = ['']; let running = 0;
  await new Promise((done, fail) => { const next = () => { if (!todo.length && !running) return done(); while (todo.length && running < 16) { const d = todo.pop(); running++; readdir(join(dir, d), { withFileTypes: true }).then(list => { for (const e of list) { const p = d ? d + '/' + e.name : e.name; if (leaveOut(p)) continue; if (e.isDirectory()) todo.push(p); else if (/\.md$/i.test(e.name)) out.push(p); } running--; next(); }, fail); } }; next(); });
  return out.sort((a, b) => a < b ? -1 : 1);
}
const pointers = text => { const t = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, ''), out = new Set(); for (const m of t.matchAll(/\[\[([^\]|#^]+)[^\]]*\]\]/g)) out.add(m[1].replace(/\\$/, '').trim()); for (const m of t.matchAll(/\]\(<?([^)>\s]+\.md)(?:#[^)]*)?>?\)/gi)) if (!/^[a-z]+:/i.test(m[1])) { try { out.add(decodeURIComponent(m[1])); } catch { out.add(m[1]); } } return [...out]; };
const born = (p, s) => { const d = p.match(/(20\d\d)-(\d\d)-(\d\d)/), t = d ? Date.UTC(+d[1], d[2] - 1, +d[3], 12) : 0; return t && t < Date.now() ? t : Math.min(s.ctimeMs || Infinity, s.mtimeMs); };
function resolver(paths) {
  const at = new Map(paths.map((p, i) => [p.toLowerCase(), i])), base = new Map(); paths.forEach((p, i) => { const b = p.split('/').pop().toLowerCase(); (base.get(b) || base.set(b, []).get(b)).push(i); });
  return (from, to) => { let t = to.toLowerCase().replace(/\\/g, '/'); if (!t.endsWith('.md')) t += '.md'; const dir = from.toLowerCase().split('/').slice(0, -1), rel = [...dir]; for (const x of t.split('/')) { if (x === '..') rel.pop(); else if (x !== '.') rel.push(x); }
    const direct = at.get(t.replace(/^\/+/, '')) ?? at.get(rel.join('/')); if (direct !== undefined) return direct;
    const some = (base.get(t.split('/').pop()) || []).filter(i => !t.includes('/') || paths[i].toLowerCase().endsWith('/' + t)); return some.sort((a, b) => (paths[b].toLowerCase().startsWith(dir.join('/') + '/') - paths[a].toLowerCase().startsWith(dir.join('/') + '/')) || paths[a].length - paths[b].length)[0]; };
}
const save = async () => { await mkdir(join(HERE, '.private'), { recursive: true }); await writeFile(STORE, JSON.stringify([...kept])); };
async function scan() {
  if (!VAULT) throw Error('No vault chosen yet: see README');
  const t = Date.now(), paths = await walk(VAULT); if (!paths.length) throw Error('No notes found in the vault');
  const seen = new Map(); let read = 0;
  await pool(paths, 32, async p => { try { const s = await stat(join(VAULT, p)); let k = kept.get(p); if (k?.m !== s.mtimeMs) { k = { m: s.mtimeMs, b: born(p, s), to: pointers(await readFile(join(VAULT, p), 'utf8')) }; kept.set(p, k); if (++read % 200 === 0) { console.log(read + ' read'); void save(); } } seen.set(p, k); } catch { /* gone or unreadable: leave it off the map */ } });
  const good = paths.filter(p => seen.has(p)), find = resolver(good), l = [];
  good.forEach((p, i) => { const mine = new Set(); for (const to of seen.get(p).to) { const j = find(p, to); if (j !== undefined && j !== i) mine.add(j); } for (const j of mine) l.push([i, j]); });
  kept.clear(); for (const [p, k] of seen) kept.set(p, k); notes = good; links = l; when = Date.now();
  await save();
  console.log(`${good.length} notes, ${l.length} links, ${read} read, ${((Date.now() - t) / 1000).toFixed(1)} s`);
}
const refresh = () => busy ||= scan().catch(e => console.error('Scan failed:', e.message)).finally(() => { busy = null; });

let owner = '';
execFile('C:\\Program Files\\Tailscale\\tailscale.exe', ['status', '--json'], { maxBuffer: 1e8 }, (e, out) => { try { const s = JSON.parse(out); owner = s.User[s.Self.UserID].LoginName; } catch { console.error('Tailscale is not answering, so only this PC can see the vault.'); } });
/** This PC directly, or the owner through Tailscale. Never through a public Funnel address. */
function allowed(q) {
  const host = (q.headers['x-forwarded-host'] || q.headers.host || '').replace(/:\d+$/, '');
  if (q.headers['tailscale-funnel-request']) return false;
  if (/^(localhost|127\.0\.0\.1)$/.test(host)) return !q.headers['x-forwarded-for'];
  return host.endsWith('.ts.net') && !!owner && q.headers['tailscale-user-login'] === owner;
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }, DIST = resolve(HERE, 'dist');
http.createServer(async (q, a) => {
  const send = (code, type, body) => { a.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }); a.end(body); }, json = (c, o) => send(c, 'application/json', JSON.stringify(o));
  try {
    if (q.method !== 'GET') return json(405, { error: 'Read only' });
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path.startsWith('/api/')) {
      if (!allowed(q)) return json(403, { error: 'Not for this device' });
      if (path === '/api/vault') { if (!notes.length) await refresh(); else if (Date.now() - when > 3e5) void refresh(); return notes.length ? json(200, { when, suns: SET.suns, obsidian: SET.obsidian, notes: notes.map(p => ({ path: p, title: p.split('/').pop().slice(0, -3), mtime: kept.get(p).m, born: kept.get(p).b })), links }) : json(503, { error: 'The vault is not reachable right now' }); }
      if (path.startsWith('/api/note/')) { const p = path.slice(10); if (!kept.has(p)) return json(404, { error: 'No such note' }); return json(200, { text: (await readFile(join(VAULT, p), 'utf8')).slice(0, 40000) }); }
      return json(404, { error: 'Nothing here' });
    }
    const f = resolve(DIST, '.' + (path === '/' ? '/index.html' : path)); if (!f.startsWith(DIST + sep)) return json(404, {});
    send(200, TYPES[extname(f)] || 'application/octet-stream', await readFile(f));
  } catch (e) { if (e.code !== 'ENOENT') console.error(e.message); json(e.code === 'ENOENT' ? 404 : 500, { error: 'Could not read that' }); }
}).listen(PORT, '127.0.0.1', async () => { console.log('Portal on http://127.0.0.1:' + PORT); try { for (const [p, k] of JSON.parse(await readFile(STORE, 'utf8'))) if (!leaveOut(p)) kept.set(p, k); } catch { /* first run */ } await refresh(); });

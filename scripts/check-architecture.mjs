// pnpm run check:architecture — the layering rules of docs/ARCHITECTURE.md,
// checked rather than remembered. Exit 1 on any violation.
//
// Main process (electron/)
//   domain/    pure: no fs, electron, network, child processes, OS; requires
//              nothing from infra/, services/ or ipc/
//   infra/     IO adapters: requires nothing from services/
//   services/  never push to a window themselves (webContents.send):
//              events go through infra/events.broadcast; replying to the
//              caller (event.sender.send) is fine
// IPC (electron/ipc/contract.js)
//   every ipcMain.handle is listed once, as invoke, internal or planned; every invoke,
//   send and event in the contract is handled, registered or emitted; the
//   preload's allowlists are the generated copy of the contract
// Renderer (src/)
//   only src/ipc/ touches window.electronAPI; listeners are removed with the
//   function on() returns, never removeAllListeners; every channel the renderer
//   names is in the contract under the right kind
//   features/<category>/<tab> imports no other feature; shared/ and
//   design-system/ import neither app/ nor features/; design-system/ does
//   not import shared/
//   folder names are kebab-case and every relative import names a file with
//   its exact case, so the tree builds on case-sensitive file systems
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, posix } from 'node:path';
import { createRequire } from 'node:module';
import { preloadIsCurrent } from './gen-ipc.mjs';

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const contract = require(join(ROOT, 'electron/ipc/contract.js'));
const problems = [];
const fail = (rule, where, what) => problems.push({ rule, where, what });
const rel = (p) => relative(ROOT, p).split('\\').join('/');

function walk(dir, re, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, re, out);
    else if (re.test(name)) out.push(p);
  }
  return out;
}
// Comments out, strings kept: good enough to keep "// require('fs')" in a
// comment from counting, without a full parser.
function code(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, pre) => pre + ' '.repeat(m.length - pre.length));
}
const lineOf = (src, index) => src.slice(0, index).split('\n').length;

// ── Main process ──────────────────────────────────────────────────────────────
const FORBIDDEN_IN_DOMAIN = /^(fs|fs\/promises|node:fs|electron|net|http|https|node:https|child_process|os|worker_threads|dgram|tls)$/;
const mainFiles = walk(join(ROOT, 'electron'), /\.(c?js)$/);
const handled = new Map();
const onChannels = new Set();
const emitted = new Set();
for (const f of mainFiles) {
  const r = rel(f);
  const raw = readFileSync(f, 'utf8');
  const s = code(raw);
  for (const m of s.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1];
    if (r.startsWith('electron/domain/')) {
      if (FORBIDDEN_IN_DOMAIN.test(spec)) fail('domain is pure', `${r}:${lineOf(s, m.index)}`, `requires '${spec}'`);
      if (/^\.\.\/(infra|services|ipc)\//.test(spec)) fail('domain depends on nothing', `${r}:${lineOf(s, m.index)}`, `requires '${spec}'`);
    }
    if (r.startsWith('electron/infra/') && /^\.\.\/services\//.test(spec)) fail('infra does not use services', `${r}:${lineOf(s, m.index)}`, `requires '${spec}'`);
  }
  if (r.startsWith('electron/services/')) {
    for (const m of s.matchAll(/\.webContents\.send\(/g)) fail('services push events through infra/events', `${r}:${lineOf(s, m.index)}`, 'webContents.send');
  }
  for (const m of s.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)) {
    if (!handled.has(m[1])) handled.set(m[1], []);
    handled.get(m[1]).push(`${r}:${lineOf(s, m.index)}`);
  }
  for (const m of s.matchAll(/(?:ipcMain\.on|_rawOn)\(\s*['"]([^'"]+)['"]/g)) onChannels.add(m[1]);
  for (const m of s.matchAll(/(?:broadcast|notifyRenderer|\.send)\(\s*['"]([^'"]+)['"]/g)) emitted.add(m[1]);
}

// ── Contract ─────────────────────────────────────────────────────────────────
const seen = new Map();
for (const kind of ['invoke', 'send', 'events', 'internal', 'planned']) {
  for (const ch of contract[kind] || []) {
    if (seen.has(ch)) fail('contract lists a channel once', 'electron/ipc/contract.js', `'${ch}' is in ${seen.get(ch)} and ${kind}`);
    seen.set(ch, kind);
  }
}
for (const [ch, where] of handled) {
  if (!seen.has(ch) || seen.get(ch) === 'send' || seen.get(ch) === 'events') fail('every handler is in the contract', where[0], `ipcMain.handle('${ch}') is not an invoke, internal or planned channel`);
}
for (const ch of [...contract.invoke, ...contract.internal, ...(contract.planned || [])]) {
  if (!handled.has(ch)) fail('every contract channel exists', 'electron/ipc/contract.js', `'${ch}' has no ipcMain.handle`);
}
for (const ch of contract.send) if (!onChannels.has(ch)) fail('every contract channel exists', 'electron/ipc/contract.js', `send '${ch}' has no ipcMain.on`);
for (const ch of contract.events) if (!emitted.has(ch)) fail('every contract channel exists', 'electron/ipc/contract.js', `event '${ch}' is never emitted`);
if (!preloadIsCurrent()) fail('preload is generated from the contract', 'electron/preload.js', 'out of date — run pnpm run gen:ipc');

// ── Renderer ─────────────────────────────────────────────────────────────────
const srcFiles = walk(join(ROOT, 'src'), /\.(jsx?|mjs)$/);
const cssFiles = walk(join(ROOT, 'src'), /\.css$/);
const allFiles = new Set([...walk(join(ROOT, 'src'), /./)].map(rel));
const lowerIndex = new Map([...allFiles].map((f) => [f.toLowerCase(), f]));
const area = (r) => {
  let m;
  if ((m = r.match(/^src\/features\/([^/]+)\/([^/]+)\//))) return { layer: 'features', feature: `${m[1]}/${m[2]}` };
  if ((m = r.match(/^src\/([^/]+)\//))) return { layer: m[1] };
  return { layer: 'root' };
};
const EXTS = ['', '.js', '.jsx', '.mjs', '.json', '.css', '/index.js', '/index.jsx'];
function checkImport(fromRel, spec, s, index) {
  if (!spec.startsWith('.')) return;
  const clean = spec.split(/[?#]/)[0];
  const base = posix.normalize(posix.join(posix.dirname(fromRel), clean));
  let exact = null, loose = null;
  for (const e of EXTS) {
    if (allFiles.has(base + e)) { exact = base + e; break; }
    if (!loose && lowerIndex.has((base + e).toLowerCase())) loose = lowerIndex.get((base + e).toLowerCase());
  }
  const where = `${fromRel}:${lineOf(s, index)}`;
  if (!exact) {
    if (loose) fail('imports name files with their exact case', where, `'${spec}' is '${loose}' on disk`);
    else if (!/^\.\.\/(\.\.\/)*public\//.test(clean)) fail('imports resolve', where, `'${spec}' not found`);
    return;
  }
  const a = area(fromRel), b = area(exact);
  if (a.layer === 'features' && b.layer === 'features' && a.feature !== b.feature) fail('a feature imports no other feature', where, `${a.feature} -> ${b.feature}`);
  if ((a.layer === 'shared' || a.layer === 'design-system') && (b.layer === 'app' || b.layer === 'features')) fail('shared code does not import the app or a feature', where, `${a.layer} -> ${b.layer} (${exact})`);
  if (a.layer === 'design-system' && b.layer === 'shared') fail('the design system does not import shared', where, exact);
}
const usedInvoke = new Map(), usedSend = new Map(), usedOn = new Map();
const note = (map, ch, where) => { if (!map.has(ch)) map.set(ch, where); };
for (const f of srcFiles) {
  const r = rel(f);
  const raw = readFileSync(f, 'utf8');
  const s = code(raw);
  if (!r.startsWith('src/ipc/')) {
    for (const m of s.matchAll(/window\.electronAPI\b/g)) fail('only src/ipc touches window.electronAPI', `${r}:${lineOf(s, m.index)}`, 'use electronAPI() from src/ipc');
    for (const m of s.matchAll(/\.removeAllListeners\??\.?\(/g)) fail('a listener is removed by the function on() returned', `${r}:${lineOf(s, m.index)}`, 'removeAllListeners also drops every other component\'s listener on that channel');
  }
  for (const m of s.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)(['"])([^'"]+)\1/g)) checkImport(r, m[2], s, m.index);
  for (const m of s.matchAll(/\.invoke\??\.?\(\s*['"]([^'"]+)['"]/g)) note(usedInvoke, m[1], `${r}:${lineOf(s, m.index)}`);
  for (const m of s.matchAll(/\.send\??\.?\(\s*['"]([^'"]+)['"]/g)) note(usedSend, m[1], `${r}:${lineOf(s, m.index)}`);
  for (const m of s.matchAll(/\.(?:on|once|removeAllListeners)\??\.?\(\s*['"]([a-z0-9-]+)['"]/g)) note(usedOn, m[1], `${r}:${lineOf(s, m.index)}`);
}
for (const f of cssFiles) {
  const r = rel(f);
  const s = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of s.matchAll(/@import\s+(?:url\()?\s*(['"])([^'"]+)\1/g)) checkImport(r, m[2], s, m.index);
}
const plannedUse = [...usedInvoke].filter(([ch]) => (contract.planned || []).includes(ch));
for (const [ch, where] of usedInvoke) if (!contract.invoke.includes(ch) && !(contract.planned || []).includes(ch)) fail('the renderer calls only contract channels', where, `invoke('${ch}') is not a contract invoke channel — the preload refuses it`);
for (const [ch, where] of usedSend) if (!contract.send.includes(ch)) fail('the renderer calls only contract channels', where, `send('${ch}') is not a contract send channel`);
for (const [ch, where] of usedOn) if (!contract.events.includes(ch)) fail('the renderer calls only contract channels', where, `on('${ch}') is not a contract event`);

// ── Folder names ─────────────────────────────────────────────────────────────
const dirs = (d, out = []) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { out.push(p); dirs(p, out); } } return out; };
for (const d of [...dirs(join(ROOT, 'src')), ...dirs(join(ROOT, 'electron'))]) {
  const name = d.split(/[\\/]/).pop();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) fail('folder names are kebab-case', rel(d), name);
}

// ── Report ───────────────────────────────────────────────────────────────────
const byRule = new Map();
for (const p of problems) { if (!byRule.has(p.rule)) byRule.set(p.rule, []); byRule.get(p.rule).push(p); }
for (const [rule, list] of byRule) {
  console.log(`\n✖ ${rule} (${list.length})`);
  for (const p of list.slice(0, 40)) console.log(`    ${p.where}  ${p.what}`);
  if (list.length > 40) console.log(`    … ${list.length - 40} more`);
}
if (plannedUse.length) console.log(`\nnote: ${plannedUse.length} call(s) to planned channels, from code no route reaches yet: ${plannedUse.map(([c, w]) => `${c} (${w.split(':')[0]})`).join(', ')}`);
console.log(`\n${problems.length ? '✖' : '✔'} architecture: ${problems.length} problem(s) — ${mainFiles.length} main-process files, ${srcFiles.length + cssFiles.length} renderer files, ${handled.size} handlers, ${contract.invoke.length} invoke / ${contract.send.length} send / ${contract.events.length} event channels`);
process.exit(problems.length ? 1 : 0);

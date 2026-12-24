// scripts/ipc-count.mjs — the channel lists of docs/IPC.md, from the code.
//
//   pnpm run docs:ipc           print the counts and what the document lacks
//   pnpm run docs:ipc --write   rewrite the lists and their counts as well
//
// Under every "### … — `service.js` (n)" heading the first ``` block is
// replaced; the prose is kept. A module without such a heading is reported.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contract = createRequire(import.meta.url)(join(root, 'electron/ipc/contract.js'));
const kindOf = new Map();
for (const kind of ['invoke', 'internal', 'planned']) for (const c of contract[kind]) kindOf.set(c, kind);

const byFile = new Map();
for (const dir of ['services', 'infra']) for (const f of readdirSync(join(root, 'electron', dir)).filter((n) => n.endsWith('.js'))) {
  const source = readFileSync(join(root, 'electron', dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [...source.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]\s*,\s*(withPathGuard)?/g)]
    .map((m) => ({ channel: m[1], guarded: !!m[2] }));
  if (found.length) byFile.set(f, found);
}

const MARK = { invoke: ' ', internal: 'i', planned: 'p' };
function block(files) {
  const cells = files.flatMap((f) => byFile.get(f)).sort((a, b) => a.channel.localeCompare(b.channel))
    .map(({ channel, guarded }) => `${guarded ? 'G' : ' '}${MARK[kindOf.get(channel)] ?? '?'} ${channel}`);
  const width = Math.max(...cells.map((c) => c.length)) + 2;
  const rows = [];
  for (let i = 0; i < cells.length; i += 3) rows.push(cells.slice(i, i + 3).map((c) => c.padEnd(width)).join('').trimEnd());
  return rows.join('\n');
}

const docPath = join(root, 'docs/IPC.md');
const before = readFileSync(docPath, 'utf8').replace(/\r\n/g, '\n');
const seen = new Set();
const after = before.replace(/^(### [^\n]*)\n```\n[\s\S]*?\n```/gm, (whole, heading) => {
  const files = [...heading.matchAll(/`([\w.-]+\.js)`/g)].map((m) => m[1]).filter((f) => byFile.has(f));
  if (!files.length) return whole;
  let title = heading;
  for (const f of files) {
    seen.add(f);
    const all = byFile.get(f).length;
    const guarded = byFile.get(f).filter((h) => h.guarded).length;
    const count = guarded === all ? `${all}, all guarded` : guarded ? `${all}, ${guarded} guarded` : `${all}`;
    title = title.replace(new RegExp(`\`${f.replace(/\./g, '\\.')}\` \\([^)]*\\)`), `\`${f}\` (${count})`);
  }
  return `${title}\n\`\`\`\n${block(files)}\n\`\`\``;
});

const handlers = [...byFile.values()].flat();
console.log(`${new Set(handlers.map((h) => h.channel)).size} channels, ${handlers.length} registrations in ${byFile.size} modules, ${handlers.filter((h) => h.guarded).length} guarded`);
console.log(Object.keys(contract).map((k) => `${contract[k].length} ${k}`).join(', '));
const missing = [...byFile.keys()].filter((f) => !seen.has(f));
if (missing.length) console.log(`no section in docs/IPC.md: ${missing.join(', ')}`);
if (after === before) console.log('docs/IPC.md is up to date');
else if (process.argv.includes('--write')) { writeFileSync(docPath, after); console.log('docs/IPC.md rewritten'); }
else console.log('docs/IPC.md differs: run with --write');

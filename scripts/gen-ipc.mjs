// pnpm run gen:ipc — writes the preload's channel allowlists from
// electron/ipc/contract.js. The preload runs sandboxed and cannot require a
// local file, so the lists are copied in between the generated markers.
//
//   node scripts/gen-ipc.mjs           rewrite electron/preload.js
//   node scripts/gen-ipc.mjs --check   exit 1 if it is out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const contract = require('../electron/ipc/contract.js');
const PRELOAD = 'electron/preload.js';
const BEGIN = '// <generated from electron/ipc/contract.js by scripts/gen-ipc.mjs — do not edit>';
const END = '// </generated>';

export function renderAllowlists(c = contract, nl = '\n') {
  const set = (name, list) => [
    `const ${name} = new Set([`,
    ...[...list].sort().map((ch) => `  '${ch}',`),
    ']);',
  ].join(nl);
  return [
    BEGIN,
    set('INVOKE_CHANNELS', c.invoke),
    '',
    set('SEND_CHANNELS', c.send),
    '',
    set('LISTEN_CHANNELS', c.events),
    END,
  ].join(nl);
}

export function preloadIsCurrent() {
  const src = readFileSync(PRELOAD, 'utf8');
  const nl = src.includes('\r\n') ? '\r\n' : '\n';
  const a = src.indexOf(BEGIN), b = src.indexOf(END);
  return a >= 0 && b > a && src.slice(a, b + END.length) === renderAllowlists(contract, nl);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const check = process.argv.includes('--check');
  let src = readFileSync(PRELOAD, 'utf8');
  const nl = src.includes('\r\n') ? '\r\n' : '\n';
  const a = src.indexOf(BEGIN), b = src.indexOf(END);
  if (a < 0 || b < a) { console.error(`${PRELOAD}: generated markers not found`); process.exit(1); }
  const next = src.slice(0, a) + renderAllowlists(contract, nl) + src.slice(b + END.length);
  if (check) {
    if (next !== src) { console.error(`${PRELOAD} is out of date with electron/ipc/contract.js — run pnpm run gen:ipc`); process.exit(1); }
    console.log('preload allowlists match the contract');
  } else {
    if (next !== src) writeFileSync(PRELOAD, next);
    console.log(`${PRELOAD}: ${contract.invoke.length} invoke, ${contract.send.length} send, ${contract.events.length} event channels`);
  }
}

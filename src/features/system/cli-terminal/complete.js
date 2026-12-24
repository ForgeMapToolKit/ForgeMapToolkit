/**
 * complete.js — Tab completion for the in-app terminal, after the `fmt`
 * commands electron/cli.js understands (see its printHelp).
 *
 *   complete('unp', ctx)          → { line: 'unpack ', options: ['unpack'] }
 *   complete('unpack bla', ctx)   → map folder names starting with "bla"
 *   complete('resize x 1', ctx)   → '1024', '128'
 *   complete('preview x --no', …) → its flags
 *
 * Pure: the map names come in through `ctx.maps`.
 */

import { BIOME_PRESETS } from '../../../shared/map-logic/biomePresets.js';

export const COMMANDS = {
  unpack: { second: null, flags: ['--out'] },
  repack: { second: null, flags: ['--from', '--out'] },
  resize: {
    second: ['128', '256', '512', '1024', '2048', '4096'],
    flags: ['--no-new-version', '--no-props', '--no-decals', '--no-markers', '--no-areas', '--no-textures', '--no-skybox', '--no-fog'],
  },
  preview: { second: ['512', '1024', '2048', '4096'], flags: ['--no-props', '--no-decals'] },
  symmetry: { second: null, flags: ['--mode', '--tolerance'] },
  rotate: {
    second: ['90', '180', '270'],
    flags: ['--no-new-version', '--sun', '--no-props', '--no-decals', '--no-water', '--no-terrain', '--no-scripts', '--no-markers', '--no-units', '--no-areas'],
  },
  convert: { second: ['53', '56', '60'], flags: ['--plan', '--no-new-version'] },
  stars: {
    second: null,
    flags: ['--count', '--clusters', '--spread', '--stddev', '--background', '--scale-min', '--scale-max', '--y-mode', '--y-max', '--y-center', '--y-stddev', '--replace', '--json', '--no-new-version'],
  },
  biome: {
    second: BIOME_PRESETS.map(p => p.id),
    flags: ['--plan', '--channels', '--props', '--adopt-scales', '--no-new-version'],
  },
};
const SLASH = ['/help', '/clear', '/session-list'];

/** Split like cli-runner's tokenize, but keep where the last token starts. */
function lastToken(line) {
  const re = /(?:[^\s"]+|"[^"]*"?)+/g;
  const tokens = [];
  let m;
  while ((m = re.exec(line))) tokens.push({ text: m[0], start: m.index });
  const endsInSpace = /\s$/.test(line) || line === '';
  if (endsInSpace) tokens.push({ text: '', start: line.length });
  return tokens;
}

function commonPrefix(list) {
  if (!list.length) return '';
  let p = list[0];
  for (const s of list) while (!s.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
  return p;
}

const quote = (s) => (/\s/.test(s) ? `"${s}"` : s);

export function complete(line, { maps = [] } = {}) {
  const tokens = lastToken(line);
  const idx = tokens.length - 1;
  const cur = tokens[idx];
  const typed = cur.text.replace(/^"/, '').replace(/"$/, '');
  let pool;
  if (idx === 0) {
    pool = [...Object.keys(COMMANDS), ...SLASH];
  } else {
    const cmd = COMMANDS[tokens[0].text];
    if (!cmd) return { line, options: [] };
    const positional = tokens.slice(1, idx).filter(t => !t.text.startsWith('--'));
    const prev = tokens[idx - 1]?.text;
    if (typed.startsWith('-') || prev === '--out' || prev === '--from') {
      pool = prev === '--out' || prev === '--from' ? [] : cmd.flags.filter(f => !tokens.some((t, i) => i !== idx && t.text === f));
    } else if (positional.length === 0) {
      pool = maps;
    } else if (positional.length === 1 && cmd.second) {
      pool = cmd.second;
    } else {
      pool = cmd.flags.filter(f => !tokens.some((t, i) => i !== idx && t.text === f));
    }
  }
  const options = pool.filter(o => o.toLowerCase().startsWith(typed.toLowerCase()));
  if (!options.length) return { line, options };
  const head = line.slice(0, cur.start);
  if (options.length === 1) return { line: `${head}${quote(options[0])} `, options };
  const prefix = commonPrefix(options);
  // Only extend when the prefix adds something; never cut what was typed.
  const next = prefix.length > typed.length ? `${head}${/\s/.test(prefix) ? `"${prefix}` : prefix}` : line;
  return { line: next, options };
}

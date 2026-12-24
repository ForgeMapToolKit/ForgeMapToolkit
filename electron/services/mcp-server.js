'use strict';
/**
 * mcp-server.js — the toolkit as an MCP server, for an AI assistant on the
 * same machine (Claude Code, Claude Desktop, any MCP client).
 *
 * Off until switched on in Settings → MCP Server. Then it listens on
 * http://127.0.0.1:<port>/mcp and speaks MCP's Streamable HTTP transport:
 * one JSON-RPC request per POST, answered as application/json. No streams,
 * no sessions: every tool here answers once.
 *
 * Who may talk to it:
 *   - only this machine: it binds 127.0.0.1, and a Host header naming any
 *     other host is refused, so a web page cannot reach it by DNS rebinding
 *   - no browser: a request carrying an Origin header is refused
 *   - only who holds the token: Authorization: Bearer <token>, generated
 *     here and shown in Settings, compared in constant time. It lives in
 *     its own file in userData, not in settings.json, so a window saving
 *     settings it loaded earlier can never put an old token back.
 *
 * What it may do:
 *   - read: list the maps, read a map's size, markers, props and .scmap
 *   - change maps only when "Allow changes" is on as well: a new map
 *     version, and the fmt CLI's unpack / repack / resize / preview
 *   - set a generator up (prepare_rock_erosion): the tab opens in the window
 *     with the assistant's rules and says so; nothing is written until the
 *     user checks it and presses Generate there, so every write the
 *     assistant asks for is approved by hand
 *   - work the window like a user (window_*): list and open tabs, read what
 *     a tab shows, take a screenshot; with "Allow changes" also fill fields,
 *     press buttons and answer dialogs. That reaches every tab, the ones
 *     whose generators run only in the window included
 *     (src/app/automation/windowControl.js), Settings excepted: the folders
 *     and the program the toolkit may use are the user's to choose. A native
 *     file dialog is out of its reach: it waits for the user
 *
 * The map tools go through the same IPC handlers the window uses
 * (infra/logger.js callIpc), so the path allowlist of infra/security.js
 * applies to the assistant exactly as to the user. Hand-written on purpose:
 * the protocol is four JSON-RPC methods, and the SDK would be the first new
 * dependency of the main process.
 *
 * IPC:
 *   INVOKE 'mcp-status'     → { enabled, running, port, error, url, token, allowWrites, tools }
 *   INVOKE 'mcp-new-token'  → the same, after a new token is saved
 */
const http   = require('http');
const { pickScmap } = require('../domain/map-files');
const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');
const { ipcMain } = require('electron');
const { log, callIpc } = require('../infra/logger');
const { isPathAllowed } = require('../infra/security');
const { readSettings, onSettingsSaved, USER_DATA } = require('./settings');
const { broadcast } = require('../infra/events');

const TOKEN_FILE = path.join(USER_DATA, 'mcp-token.txt');
function readToken() {
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) { return ''; }
}
function newToken() {
  const t = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, t, { mode: 0o600 });
  return t;
}

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_BODY = 1024 * 1024;

let server = null;
let running = { port: null, error: null };
let _version = '0.0.0';
try { _version = require('../../package.json').version; } catch (_) { /* packaged without it */ }

// ── map helpers ───────────────────────────────────────────────────────────────

function mapsRoot() {
  const root = (readSettings().mapsFolder || '').trim();
  if (!root) throw new Error('No maps folder is set in the toolkit settings.');
  return root;
}

/** A map folder by name, with or without its version: "Tartaron" or "Tartaron.v0006". */
function mapFolder(name) {
  const root = mapsRoot();
  const want = String(name || '').trim();
  if (!want || /[\\/]|\.\./.test(want)) throw new Error('Give a map folder name, e.g. "Tartaron.v0006".');
  const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const exact = dirs.find((d) => d.toLowerCase() === want.toLowerCase());
  if (exact) return path.join(root, exact);
  // without a version: the newest version of that map
  const base = want.toLowerCase();
  const versions = dirs.filter((d) => d.toLowerCase().replace(/\.v\d{4}$/, '') === base).sort();
  if (versions.length) return path.join(root, versions[versions.length - 1]);
  throw new Error(`No map folder "${want}" in ${root}.`);
}

function readScenario(folder) {
  const file = fs.readdirSync(folder).find((f) => f.toLowerCase().endsWith('_scenario.lua'));
  if (!file) return null;
  const s = fs.readFileSync(path.join(folder, file), 'utf8');
  const str = (k) => (s.match(new RegExp(`\\b${k}\\s*=\\s*'([^']*)'`)) || s.match(new RegExp(`\\b${k}\\s*=\\s*"([^"]*)"`)) || [])[1];
  const size = s.match(/\bsize\s*=\s*\{\s*(\d+)\s*,\s*(\d+)\s*\}/);
  const version = s.match(/\bmap_version\s*=\s*(\d+)/);
  const teams = s.match(/\bteams\s*=\s*\{[\s\S]*?armies\s*=\s*\{([^}]*)\}/);
  return {
    name: str('name') ?? null,
    description: str('description') ?? null,
    type: str('type') ?? null,
    size: size ? [Number(size[1]), Number(size[2])] : null,
    mapVersion: version ? Number(version[1]) : null,
    players: teams ? (teams[1].match(/'[^']+'|"[^"]+"/g) || []).length : null,
  };
}

const ok = (res) => {
  if (res && res.success === false) throw new Error(res.error || 'failed');
  return res;
};

// ── tools ─────────────────────────────────────────────────────────────────────

const mapArg = { map: { type: 'string', description: 'Map folder name, e.g. "Tartaron.v0006"; without the version, the newest one.' } };

const TOOLS = [
  {
    name: 'list_maps',
    description: 'List the maps in the toolkit\'s maps folder: folder, name, size in map units, players and version.',
    inputSchema: { type: 'object', properties: { filter: { type: 'string', description: 'Only folders whose name contains this text.' } } },
    run: async ({ filter }) => {
      const root = mapsRoot();
      const f = String(filter || '').toLowerCase();
      const out = [];
      for (const d of fs.readdirSync(root, { withFileTypes: true })) {
        if (!d.isDirectory() || (f && !d.name.toLowerCase().includes(f))) continue;
        let sc = null;
        try { sc = readScenario(path.join(root, d.name)); } catch (_) { /* unreadable folder */ }
        if (!sc) continue;
        out.push({ folder: d.name, name: sc.name, size: sc.size, players: sc.players, mapVersion: sc.mapVersion });
      }
      return { mapsFolder: root, count: out.length, maps: out };
    },
  },
  {
    name: 'map_info',
    description: 'One map in detail: scenario, playable area, marker counts and positions of starts, the .scmap\'s terrain shader, strata, water, lighting, decal and prop counts.',
    inputSchema: { type: 'object', properties: mapArg, required: ['map'] },
    run: async ({ map }) => {
      const folder = mapFolder(map);
      const scenario = readScenario(folder);
      const area = ok(await callIpc('read-map-info', { mapFolderPath: folder }));
      const read = ok(await callIpc('symmetry-read-map', { mapFolderPath: folder, includeMasks: false }));
      const byType = {};
      for (const m of read.markers || []) byType[m.type || 'other'] = (byType[m.type || 'other'] || 0) + 1;
      const starts = (read.markers || []).filter((m) => /^ARMY_\d+$/i.test(m.name || '')).map((m) => ({ name: m.name, position: m.position }));
      const scmap = pickScmap(fs.readdirSync(folder), folder);
      const summary = scmap ? ok(await callIpc('scmap-inspect', { scmapPath: path.join(folder, scmap) })).summary : null;
      return {
        folder: path.basename(folder), scenario,
        area: { mapSize: area.mapSize, km: area.km, playable: [area.x1, area.y1, area.x2, area.y2] },
        markers: byType, starts, scmap: summary,
      };
    },
  },
  {
    name: 'list_markers',
    description: 'The markers of a map\'s _save.lua with their positions, optionally of one type (e.g. "Mass", "Hydrocarbon", "Blank Marker").',
    inputSchema: { type: 'object', properties: { ...mapArg, type: { type: 'string' } }, required: ['map'] },
    run: async ({ map, type }) => {
      const read = ok(await callIpc('symmetry-read-map', { mapFolderPath: mapFolder(map), includeMasks: false }));
      const list = (read.markers || []).filter((m) => !type || String(m.type).toLowerCase() === String(type).toLowerCase());
      return { count: list.length, markers: list.map((m) => ({ name: m.name, type: m.type, position: m.position })) };
    },
  },
  {
    name: 'list_props',
    description: 'The props in a map\'s .scmap: a count per blueprint, and with "blueprint" the positions of that one (up to "limit", default 500).',
    inputSchema: { type: 'object', properties: { ...mapArg, blueprint: { type: 'string', description: 'Part of a blueprint path, e.g. "pine06".' }, limit: { type: 'number' } }, required: ['map'] },
    run: async ({ map, blueprint, limit = 500 }) => {
      const read = ok(await callIpc('symmetry-read-map', { mapFolderPath: mapFolder(map), includeMasks: false }));
      const props = read.props || [];
      const counts = {};
      for (const p of props) counts[p.path] = (counts[p.path] || 0) + 1;
      const out = { total: props.length, perBlueprint: Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([bp, n]) => ({ blueprint: bp, count: n })) };
      if (blueprint) {
        const want = String(blueprint).toLowerCase();
        const hits = props.filter((p) => String(p.path).toLowerCase().includes(want));
        out.matches = hits.length;
        out.positions = hits.slice(0, Math.max(1, Math.min(5000, Number(limit) || 500))).map((p) => p.position);
      }
      return out;
    },
  },
  {
    name: 'duplicate_map_version',
    write: true,
    description: 'Copy a map into its next version folder (v0004 → v0005), with every path in its Lua, blueprints and .scmap pointing at the new folder. The old version is not touched.',
    inputSchema: { type: 'object', properties: mapArg, required: ['map'] },
    run: async ({ map }) => ok(await callIpc('mr-duplicate-map-version', { mapFolder: mapFolder(map) })),
  },
  {
    name: 'prepare_rock_erosion',
    write: true,
    description: 'Set Rock Erosion up in the toolkit\'s window: the map, the mirror and one or more rules (a template, an amount, the rock blueprints). The tab opens with these settings and a note that the assistant prepared them; nothing is written until the user checks it and presses Generate. Templates: talus (scree below cliffs), boulderfield (loose rocks on gentle ground), gully (debris where water runs), erratics (lone boulders far apart).',
    inputSchema: {
      type: 'object',
      properties: {
        ...mapArg,
        mirror: { type: 'string', enum: ['none', 'diagonal', 'horizontal', 'vertical'], description: 'Mirror the rocks for a symmetric map.' },
        rules: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              template: { type: 'string', enum: ['talus', 'boulderfield', 'gully', 'erratics'] },
              amount: { type: 'number', minimum: 0, maximum: 100, description: 'Percent of the template\'s count or density, default 100.' },
              count: { type: 'integer', minimum: 1, maximum: 20000, description: 'Rockfall templates only: rocks per side, overrides the template\'s.' },
              blueprints: { type: 'array', items: { type: 'string' }, description: 'Rock prop blueprints, e.g. "/env/evergreen/props/rocks/rock01_prop.bp".' },
            },
            required: ['template', 'blueprints'],
          },
        },
      },
      required: ['map', 'rules'],
    },
    run: async ({ map, mirror, rules }) => prepareRockErosion(map, mirror, rules),
  },
  {
    name: 'run_cli',
    write: true,
    destructive: true,
    description: 'Run one command of the toolkit\'s fmt CLI and return what it printed: "unpack <map> [--out dir]", "repack <map> [--from dir --out file]", "resize <map> <size> [--no-new-version --no-props]", "preview <map> <resolution> [--no-props --no-decals]", "symmetry <map> [--mode auto|vertical|horizontal|point|diag-main|diag-anti|quad] [--tolerance 0.25]" (read-only: scores every mirror mode on heightmap, terrain types and props), "rotate <map> <angle> [--sun --no-new-version]", "convert <map> [53|56|60] [--plan]", "stars <map> [--count 50 --replace --json]", "biome <map> <preset> [--plan --channels textures,decals,water,lighting,skybox,minimap --props keep|any-type|drop]" (without a preset it lists them). resize, rotate, convert, stars and biome write a new map version unless --no-new-version; preview and repack write into the map itself. symmetry, convert without a version and --plan write nothing. "help" lists the options.',
    inputSchema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
    run: async ({ command }) => runCli(String(command || '')),
  },
];

// ── the window ────────────────────────────────────────────────────────────────

/** The main window: the app bundle, not a popped-out tool (#tool/…) or the log. */
async function appWindow() {
  const { BrowserWindow } = require('electron');
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    try {
      if (await w.webContents.executeJavaScript("!!window.__fmtControl && !location.hash.startsWith('#tool/')")) return w;
    } catch (_) { /* a window still loading */ }
  }
  throw new Error('The toolkit\'s window is not open.');
}

/** One call of windowControl.js in the window; the arguments go over as JSON. */
async function inWindow(fn, args = {}) {
  const w = await appWindow();
  const call = `window.__fmtControl.${fn}(${JSON.stringify(args)})`;
  try {
    return await w.webContents.executeJavaScript(`Promise.resolve(${call}).then(v => ({ ok: true, v }), e => ({ ok: false, e: String(e && e.message || e) }))`, true);
  } catch (e) {
    throw new Error(`The window did not answer: ${e.message}`);
  }
}
async function windowCall(fn, args) {
  const r = await inWindow(fn, args);
  if (!r?.ok) throw new Error(r?.e || 'The window gave no answer.');
  return r.v;
}

const controlArg = { control: { type: 'string', description: 'A ref from window_read ("c12"), or the control\'s label as shown ("Generate").' } };

const WINDOW_TOOLS = [
  {
    name: 'window_tabs',
    description: 'The toolkit\'s tabs (id, label, category, what each does) and which one is open. Every tab can be worked with window_open, window_read, window_set and window_click, as a user would.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => windowCall('tabs'),
  },
  {
    name: 'window_open',
    description: 'Open a tab (by id or label, see window_tabs) and/or one of its sections from the left rail ("Configuration", "Export", …), then return what window_read returns.',
    inputSchema: { type: 'object', properties: { tab: { type: 'string' }, section: { type: 'string' } } },
    run: async ({ tab, section }) => windowCall('open', { tab, section }),
  },
  {
    name: 'window_read',
    description: 'What the open tab shows: its sections, every visible control (ref, kind, label, value, options, min/max, disabled) and its text; an open dialog with its buttons. Refs name controls for window_set and window_click.',
    inputSchema: { type: 'object', properties: { text: { type: 'boolean', description: 'Include the tab\'s visible text (default true).' } } },
    run: async ({ text }) => windowCall('read', { text: text !== false }),
  },
  {
    name: 'window_screenshot',
    description: 'A PNG of the toolkit\'s window as it is now: previews, 3D views and maps that window_read can only name.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => {
      const w = await appWindow();
      const img = await w.webContents.capturePage();
      const size = img.getSize();
      const png = (size.width > 1600 ? img.resize({ width: 1600 }) : img).toPNG();
      return { __image: png.toString('base64'), width: size.width, height: size.height };
    },
  },
  {
    name: 'window_set',
    write: true,
    description: 'Set a field of the open tab: text and number fields, sliders, selects (by value or by the option\'s text), switches and checkboxes (true/false). The tab reacts as to a user\'s edit. Returns the control after the change and a dialog if one opened.',
    inputSchema: { type: 'object', properties: { ...controlArg, value: { description: 'The new value: text, number or true/false.' } }, required: ['control', 'value'] },
    run: async ({ control, value }) => windowCall('set', { control, value }),
  },
  {
    name: 'window_click',
    write: true,
    destructive: true,
    description: 'Press a button, tab, link or rail item of the open tab, or a button of an open dialog (a Generate, an Apply, a dialog\'s Confirm). This can write to a map exactly as the user\'s click would. Returns a dialog if one opened; a button that opens the system\'s file dialog waits for the user.',
    inputSchema: { type: 'object', properties: controlArg, required: ['control'] },
    run: async ({ control }) => windowCall('click', { control }),
  },
  {
    name: 'window_wait',
    description: 'Wait until a text shows in the open tab or dialog (e.g. "Done", "written"), for a generator that takes a while; at most 300 s.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' }, seconds: { type: 'number', minimum: 1, maximum: 300 } }, required: ['text'] },
    run: async ({ text, seconds }) => windowCall('waitFor', { text: String(text || ''), seconds: Number(seconds) || 30 }),
  },
];
TOOLS.push(...WINDOW_TOOLS);

const TEMPLATE_KEYS = ['talus', 'boulderfield', 'gully', 'erratics'];
const MIRRORS = ['none', 'diagonal', 'horizontal', 'vertical'];

// Checked here, filled into the tab by the window (ForgeMapToolkit.jsx), which
// owns the templates (rock-erosion/placement.js).
function prepareRockErosion(map, mirror, rules) {
  const folder = path.basename(mapFolder(map));
  if (mirror !== undefined && !MIRRORS.includes(mirror)) throw new Error(`mirror is one of ${MIRRORS.join(', ')}.`);
  if (!Array.isArray(rules) || !rules.length || rules.length > 12) throw new Error('Give 1 to 12 rules.');
  const clean = rules.map((r, i) => {
    if (!TEMPLATE_KEYS.includes(r?.template)) throw new Error(`Rule ${i + 1}: template is one of ${TEMPLATE_KEYS.join(', ')}.`);
    const bps = (Array.isArray(r.blueprints) ? r.blueprints : []).map((b) => String(b).trim()).filter((b) => /^\/[\w./-]+\.bp$/i.test(b));
    if (!bps.length) throw new Error(`Rule ${i + 1}: give at least one blueprint path ending in .bp.`);
    const out = { template: r.template, blueprints: bps.slice(0, 32), name: String(r.name || '').slice(0, 60) };
    if (Number.isFinite(+r.amount)) out.amount = Math.max(0, Math.min(100, Math.round(+r.amount)));
    if (Number.isFinite(+r.count)) out.count = Math.max(1, Math.min(20000, Math.round(+r.count)));
    return out;
  });
  const windows = require('electron').BrowserWindow?.getAllWindows?.() || [];
  if (!windows.length) throw new Error('The toolkit\'s window is not open.');
  broadcast('mcp-prepare', { tab: 'rockerosion', map: folder, mirror: mirror || null, rules: clean });
  return {
    prepared: true,
    map: folder,
    rules: clean.length,
    note: 'Rock Erosion is open in the toolkit with these rules. Nothing is written yet: the user checks the preview and presses Generate.',
  };
}

// The CLI prints; its output is the answer. One command at a time, as in the
// in-app terminal, because console is the process's own.
let cliBusy = false;
async function runCli(command) {
  if (cliBusy) throw new Error('Another CLI command is still running.');
  const cli = require('../cli');
  const tokens = (command.match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((t) => t.replace(/^"|"$/g, ''));
  if (/^\/?help$/i.test(tokens[0] || '')) tokens.length = 0;
  const lines = [];
  // eslint-disable-next-line no-control-regex
  const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
  const keep = { log: console.log, error: console.error };
  cliBusy = true;
  console.log = (...a) => lines.push(strip(a.join(' ')));
  console.error = (...a) => lines.push(strip(a.join(' ')));
  try {
    if (!tokens.length) { cli.printHelp(); return { output: lines.join('\n') }; }
    const { cmd, pos, flags } = cli.parseArgs(tokens);
    // The user's own terminal may name any folder, the assistant only those
    // the toolkit works in.
    for (const p of [flags.out, flags.from, path.isAbsolute(pos[0] || '') ? pos[0] : null]) {
      if (typeof p === 'string' && !isPathAllowed(path.resolve(p), readSettings)) {
        throw new Error(`Outside the folders set in the toolkit: ${p}`);
      }
    }
    await cli.dispatch(cmd, pos, flags);
    return { output: lines.join('\n') };
  } finally {
    console.log = keep.log; console.error = keep.error;
    cliBusy = false;
  }
}

function visibleTools(s) {
  return TOOLS.filter((t) => !t.write || s.mcpAllowWrites);
}

// ── JSON-RPC ──────────────────────────────────────────────────────────────────

async function rpc(msg) {
  const s = readSettings();
  const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid request');
  const isNote = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'forge-map-toolkit', title: 'Forge Map Toolkit', version: _version },
        instructions: 'Tools of the Forge Map Toolkit for Supreme Commander: Forged Alliance maps in the user\'s maps folder. '
          + 'Coordinates are map units (a 20 km map is 1024). Tools that change files appear only when the user allows changes. '
          + 'Map tools without a window run through run_cli; every tab of the window, generators included, is worked with window_open, window_read, window_set and window_click.',
      });
    }
    case 'ping': return reply({});
    case 'tools/list':
      return reply({ tools: visibleTools(s).map(({ name, description, inputSchema, write, destructive }) => ({
        name, description, inputSchema,
        annotations: { readOnlyHint: !write, destructiveHint: !!destructive, openWorldHint: false },
      })) });
    case 'tools/call': {
      const tool = visibleTools(s).find((t) => t.name === msg.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${msg.params?.name}`);
      try {
        const result = await tool.run(msg.params?.arguments || {});
        log.info(`[mcp] ${tool.name} done`);
        if (result && result.__image) {
          const { __image, ...rest } = result;
          return reply({ content: [{ type: 'image', data: __image, mimeType: 'image/png' }, { type: 'text', text: JSON.stringify(rest) }], isError: false });
        }
        return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false });
      } catch (e) {
        log.warn(`[mcp] ${tool.name} failed: ${e.message}`);
        return reply({ content: [{ type: 'text', text: e.message }], isError: true });
      }
    }
    default:
      if (isNote) return null;   // notifications/initialized and friends
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

// ── HTTP ──────────────────────────────────────────────────────────────────────

function tokenMatches(header, token) {
  const m = /^Bearer\s+(.+)$/i.exec(header || '');
  if (!m || !token) return false;
  const a = Buffer.from(m[1].trim()), b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function handle(req, res, port) {
  const send = (code, body, headers = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const host = String(req.headers.host || '').toLowerCase();
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(403, { error: 'Host not allowed' });
  if (req.headers.origin) return send(403, { error: 'Browsers may not call this server' });
  if (!/^\/mcp\/?$/.test(req.url.split('?')[0])) return send(404, { error: 'The MCP endpoint is /mcp' });
  if (!tokenMatches(req.headers.authorization, readToken())) {
    return send(401, { error: 'Missing or wrong token: see Settings → MCP Server in the toolkit' }, { 'WWW-Authenticate': 'Bearer' });
  }
  if (req.method !== 'POST') return send(405, { error: 'POST JSON-RPC to /mcp' }, { Allow: 'POST' });

  let size = 0;
  const chunks = [];
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) { send(413, { error: 'Request too large' }); req.destroy(); return; }
    chunks.push(c);
  });
  req.on('end', async () => {
    if (res.writableEnded) return;
    let msg;
    try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch (_) { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    if (Array.isArray(msg)) return send(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batches are not supported' } });
    try {
      const out = await rpc(msg);
      if (out === null) return send(202);
      return send(200, out);
    } catch (e) {
      log.error('[mcp] request failed:', e);
      return send(500, { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32603, message: e.message } });
    }
  });
}

// ── lifecycle ─────────────────────────────────────────────────────────────────

function stop() {
  return new Promise((resolve) => {
    if (!server) { resolve(); return; }
    const s = server;
    server = null;
    running = { port: null, error: null };
    s.close(() => resolve());
    s.closeAllConnections?.();
  });
}

async function apply(settings) {
  const want = settings.mcpEnabled ? Number(settings.mcpPort) || 39517 : null;
  if (server && running.port === want) return;
  await stop();
  if (!want) return;
  if (!readToken()) newToken();
  await new Promise((resolve) => {
    const s = http.createServer((req, res) => handle(req, res, want));
    s.on('error', (e) => {
      running = { port: null, error: e.code === 'EADDRINUSE' ? `Port ${want} is in use by another program` : e.message };
      log.warn('[mcp] server error:', e.message);
      if (server === s) server = null;
      resolve();
    });
    s.listen(want, '127.0.0.1', () => {
      server = s;
      running = { port: want, error: null };
      log.info(`[mcp] listening on http://127.0.0.1:${want}/mcp`);
      resolve();
    });
  });
}

function status() {
  const s = readSettings();
  return {
    enabled: !!s.mcpEnabled,
    running: !!server,
    port: Number(s.mcpPort) || 39517,
    error: running.error,
    url: `http://127.0.0.1:${Number(s.mcpPort) || 39517}/mcp`,
    token: readToken(),
    allowWrites: !!s.mcpAllowWrites,
    tools: visibleTools(s).map((t) => t.name),
  };
}

function register() {
  ipcMain.handle('mcp-status', async () => status());
  ipcMain.handle('mcp-new-token', async () => { newToken(); return status(); });
  onSettingsSaved((next) => { apply(next).catch((e) => log.warn('[mcp] apply failed:', e.message)); });
  apply(readSettings()).catch((e) => log.warn('[mcp] start failed:', e.message));
}

module.exports = { register, rpc, TOOLS };

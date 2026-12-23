import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import '../../../design-system/index.css';
import './Settings.css';
import { SettingsHelp, SettingsHelpButton } from './Help.jsx';
import { electronAPI } from '../../../ipc';
import Switch from '../../../design-system/components/switch/Switch.jsx';
import { Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { TOOLS, CATEGORIES } from '../../../app/home/data/toolRegistry.js';

// ─── Constants ────────────────────────────────────────────────────────────────
// Start Tab choices: every active tool by its navigation id, grouped as in
// the navbar. Built from the registry so a new tab is offered without an
// edit here, and no choice can name a route that does not exist.
const TAB_GROUPS = CATEGORIES
  .map(c => ({
    label: c.navLabel || c.homeLabel,
    options: TOOLS.filter(t => t.category === c.key && t.status === 'active').map(t => ({ value: t.id, label: t.label })),
  }))
  .filter(g => g.options.length > 0);
const TAB_OPTIONS = [
  { value: null, label: 'Homepage (default)' },
  ...TAB_GROUPS.flatMap(g => g.options),
];

const MAP_SIZES = ['256', '512', '1024', '2048'];

const LOG_LEVEL_OPTIONS = [
  { value: 'all',   label: 'All' },
  { value: 'debug', label: 'Debug' },
  { value: 'info',  label: 'Info' },
  { value: 'error', label: 'Errors only' },
  { value: 'off',   label: 'Off' },
];

const ATMOSPHERE_QUALITY_OPTIONS = [
  { value: 'performant', label: 'Performant' },
  { value: 'fast',       label: 'Fast' },
];

const AUTOSAVE_INTERVAL_OPTIONS = [
  { value: 5,    label: '5 min'  },
  { value: 15,   label: '15 min' },
  { value: 30,   label: '30 min' },
  { value: 60,   label: '1 h'    },
  { value: 720,  label: '12 h'   },
  { value: 1440, label: '24 h'   },
  { value: 10080,label: '7 d'    },
];

// `process` is unavailable in the context-isolated renderer (and undefined
// under the Vite dev server, where it threw a ReferenceError on load). Guard
// it so module load never crashes; these are only first-run fallbacks — real
// paths arrive from settings-load via IPC.
const OS_USER =
  (typeof process !== 'undefined' && process.env)
    ? (process.env.USERNAME || process.env.USER || '')
    : '';

const DEFAULT_PATHS = {
  faInstallPath:    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Supreme Commander Forged Alliance',
  fafPath:          'C:\\ProgramData\\FAForever',
  mapsFolder:       `C:\\Users\\${OS_USER}\\Documents\\My Games\\Gas Powered Games\\Supreme Commander Forged Alliance\\maps`,
  backupFolder:     `C:\\Users\\${OS_USER}\\Documents\\My Games\\Gas Powered Games\\Supreme Commander Forged Alliance\\maps\\MapBackups`,
  emitterBpFolder:  'C:\\ForgeMapToolkit\\public\\emitter',
  customPropsFolder: '',
  skyboxAssetsFolder: '',
  skyboxFolderPath: '',
};

const SETTINGS_DEFAULTS = {
  mapName:               '',
  logLevel:              'all',
  defaultMapSize:        '512',
  generateReadme:        true,
  defaultDecimalCoords:  2,
  defaultDecimalHeading: 2,
  backupEnabled:         false,
  maxBackups:            20,
  maxWorkers:            4,
  maxParallelFileReads:  2,
  hardwareAccel:         true,
  devTools:              false,
  autosaveEnabled:       false,
  autosaveInterval:      15,
  autosaveMapName:       '',
  autosavePath:          '',
  autosaveVersioned:     false,
  autosaveLastRun:       null,
  defaultPackTogether:   true,
  autoOpenExportFolder:  false,
  ddsCacheSize:          200,
  viewTexturePx:         1024,
  undoSteps:             100,
  mapPreviewView:        'last',
  scanOnStartup:         false,
  loadSkyboxPreviewsOnStart: true,
  cacheMaxAgeDays:       0,
  verboseIpc:            false,
  skyboxSaveMode:        'mapFolder',
  skyboxFolderPath:      '',
  contribSkyboxAutoSwitch: true,
  defaultMirrorMode:       'none',
  atmosphereQuality:       'performant',
  footerQuickLinks:        false,
  colorTheme:              'dark',
  mcpEnabled:              false,
  mcpPort:                 39517,
  mcpAllowWrites:          false,
};

function applyDefaultPaths(s) {
  const out = { ...SETTINGS_DEFAULTS, ...s };
  for (const [key, def] of Object.entries(DEFAULT_PATHS)) {
    if (out[key] === undefined || out[key] === null) out[key] = def;
  }
  const required = ['faInstallPath','fafPath','mapsFolder','backupFolder','emitterBpFolder'];
  for (const key of required) {
    if (!out[key] || !out[key].trim()) out[key] = DEFAULT_PATHS[key];
  }
  return out;
}

// Donation channels — fill in `url` to activate a tile. An empty url renders
// the tile as LINK PENDING (disabled, coming-soon style).
const DONATION_CHANNELS = [
  { id: 'paypal',  index: '01', label: 'PayPal',          url: '', color: '#00A8E8', desc: 'One-time donation — quick and direct.' },
  { id: 'github',  index: '02', label: 'GitHub Sponsors', url: '', color: '#DB61A2', desc: 'One-time or recurring sponsorship via GitHub.' },
  { id: 'patreon', index: '03', label: 'Patreon',         url: '', color: '#FF424D', desc: 'Monthly support with development updates.' },
  { id: 'kofi',    index: '04', label: 'Ko-fi',           url: '', color: '#FF5E5B', desc: 'Buy me a coffee — no account needed.' },
];

const SECTIONS = [
  { id: 'paths',       index: '01', label: 'Game Paths',   desc: 'Install directories, FAForever data, gamedata libraries & custom asset folders.' },
  { id: 'autosave',    index: '02', label: 'Autosave',     desc: 'Automatically save the current map at regular intervals.' },
  { id: 'backup',      index: '03', label: 'Backup',       desc: 'Backup before any overwrite — covers .lua, .scmap and copy operations. Configurable folder and retention limit.' },
  { id: 'defaults',    index: '04', label: 'Defaults',     desc: 'Map size, start tab, mirror mode and pack behaviour.' },
  { id: 'appearance',  index: '05', label: 'Appearance',   desc: 'Light or dark interface theme.' },
  { id: 'export',      index: '06', label: 'Export',       desc: 'Format, README generation, decimal precision and post-export actions.' },
  { id: 'performance', index: '07', label: 'Performance',  desc: 'Worker threads, DDS cache, library scan policy and hardware acceleration.' },
  { id: 'developer',   index: '08', label: 'Developer',    desc: 'Log level, verbose IPC, log viewer, DevTools and factory reset.' },
  { id: 'mcp',         index: '09', label: 'MCP Server',   desc: 'Let an AI assistant on this computer (Claude Code, Claude Desktop, any MCP client) read your maps and, if you allow it, change them.' },
  { id: 'donations',   index: '10', label: 'Donations',    desc: 'Support the development of ForgeMapToolkit — PayPal, GitHub, Patreon, Ko-fi.' },
];

// Keys that change without user intent — never counted as uncommitted changes.
const DIRTY_IGNORE_KEYS = new Set(['autosaveLastRun', 'firstRun']);

// ─── Live status readouts — shown in the ledger and the plate header ─────────
const REQUIRED_PATH_KEYS = ['faInstallPath', 'fafPath', 'mapsFolder'];

const intervalLabel = (min) => {
  const preset = AUTOSAVE_INTERVAL_OPTIONS.find(o => o.value === (min ?? 15));
  return preset ? preset.label.toUpperCase() : `${min} MIN`;
};

function sectionStatus(id, s) {
  switch (id) {
    case 'paths': {
      const total   = REQUIRED_PATH_KEYS.length;
      const set     = REQUIRED_PATH_KEYS.filter(k => s[k] && s[k].trim()).length;
      const missing = total - set;
      if (missing) return { text: `${set}/${total} SET · ${missing} MISSING`, tone: 'warn' };
      return { text: s.mapName ? `${total}/${total} SET · ${s.mapName.toUpperCase()}` : `${total}/${total} SET`, tone: 'ok' };
    }
    case 'autosave':
      return s.autosaveEnabled
        ? { text: `ON · ${intervalLabel(s.autosaveInterval)}`, tone: 'ok' }
        : { text: 'OFF', tone: 'dim' };
    case 'backup':
      return s.backupEnabled
        ? { text: `ON · ${(s.maxBackups ?? 20) > 0 ? `${s.maxBackups ?? 20} KEPT` : 'UNLIMITED'}`, tone: 'ok' }
        : { text: 'OFF', tone: 'dim' };
    case 'defaults': {
      const tab = TAB_OPTIONS.find(o => o.value === (s.startTab ?? null));
      const tabLabel = tab && tab.value ? tab.label.toUpperCase() : 'HOME';
      return { text: `${s.defaultMapSize || '512'} · ${(s.defaultMirrorMode || 'none').toUpperCase()} · ${tabLabel}`, tone: 'dim' };
    }
    case 'appearance':
      return { text: (s.colorTheme === 'light') ? 'LIGHT' : 'DARK', tone: 'dim' };
    case 'export':
      return { text: `${s.generateReadme !== false ? 'README' : 'NO README'} · ${s.defaultDecimalCoords ?? 2}/${s.defaultDecimalHeading ?? 2} DP`, tone: 'dim' };
    case 'performance':
      return { text: `${s.maxWorkers ?? 4} WORKERS · CACHE ${s.ddsCacheSize ?? 200}`, tone: 'dim' };
    case 'developer':
      return { text: `LOG ${(s.logLevel || 'all').toUpperCase()}${s.devTools ? ' · DEVTOOLS' : ''}`, tone: 'dim' };
    case 'mcp':
      return s.mcpEnabled
        ? { text: `ON · PORT ${s.mcpPort || 39517}${s.mcpAllowWrites ? ' · CHANGES' : ' · READ ONLY'}`, tone: 'ok' }
        : { text: 'OFF', tone: 'dim' };
    case 'donations': {
      const live = DONATION_CHANNELS.filter(c => c.url).length;
      return { text: live ? `${live} CHANNEL${live > 1 ? 'S' : ''}` : 'EXTERNAL LINKS', tone: 'dim' };
    }
    default:
      return { text: '', tone: 'dim' };
  }
}

// ─── Controls ─────────────────────────────────────────────────────────────────

// The toolkit's one on/off control (design-system/components/switch).
const Toggle = ({ value, onChange, label, sublabel }) => (
  <Switch value={!!value} onChange={onChange} label={label} sublabel={sublabel} />
);

const ChipSelector = ({ options, value, onChange }) => (
  <div className="st-chip-row">
    {options.map(o => (
      <button
        key={String(o.value)}
        className={`st-chip ${value === o.value ? 'active' : ''}`}
        onClick={() => onChange(o.value)}
      >
        {o.label}
      </button>
    ))}
  </div>
);

const PathField = ({ label, sublabel, value, onChange, pickerTitle, optional = false }) => {
  const pick = async () => {
    const res = await electronAPI().invoke('settings-pick-folder', { title: pickerTitle || label });
    if (res.success) onChange(res.path);
  };
  const isSet = value && value.trim().length > 3;
  return (
    <div className="st-field">
      <div className="st-field-header">
        <label className="st-label">
          {label}
          {optional && <span className="st-optional-tag">optional</span>}
        </label>
        {sublabel && <span className="st-sublabel">{sublabel}</span>}
      </div>
      <div className="st-path-row">
        <div className="st-path-input-wrap">
          <input
            type="text"
            className={`st-path-input ${isSet ? 'is-set' : ''}`}
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            placeholder={optional ? 'Not set' : 'Required'}
            spellCheck={false}
          />
          {value && <span className={`st-status-dot ${isSet ? 'ok' : 'bad'}`} />}
        </div>
        <button className="ctrl-btn-add" onClick={pick}>Browse</button>
      </div>
    </div>
  );
};

const FileField = ({ label, sublabel, value, onChange, pickerTitle, filter, optional = false }) => {
  const pick = async () => {
    const res = await electronAPI().invoke('settings-pick-file', {
      title:   pickerTitle || label,
      filters: filter || [{ name: 'Executable', extensions: ['exe'] }],
    });
    if (res.success) onChange(res.path);
  };
  const isSet = value && value.trim().length > 3;
  return (
    <div className="st-field">
      <div className="st-field-header">
        <label className="st-label">
          {label}
          {optional && <span className="st-optional-tag">optional</span>}
        </label>
        {sublabel && <span className="st-sublabel">{sublabel}</span>}
      </div>
      <div className="st-path-row">
        <div className="st-path-input-wrap">
          <input
            type="text"
            className={`st-path-input ${isSet ? 'is-set' : ''}`}
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            placeholder={optional ? 'Not set' : 'Required'}
            spellCheck={false}
          />
          {value && <span className={`st-status-dot ${isSet ? 'ok' : 'bad'}`} />}
        </div>
        <button className="ctrl-btn-add" onClick={pick}>Browse</button>
      </div>
    </div>
  );
};

const DerivedPath = ({ label, path }) => path ? (
  <div className="st-derived-path">
    <span className="st-derived-label">{label}</span>
    <code>{path}\gamedata</code>
    <span className="st-derived-auto">auto</span>
  </div>
) : null;

const Divider = () => <div className="st-divider" />;

// Allows free typing (including clearing the field) — only commits on blur.
// Reverts to last valid value if left empty or invalid.
const NumericInput = ({ value, onChange, min, max, step, className }) => {
  const [raw, setRaw] = useState(String(value ?? ''));

  useEffect(() => { setRaw(String(value ?? '')); }, [value]);

  const commit = () => {
    const n = parseFloat(raw);
    if (!isNaN(n)) {
      const clamped = min !== undefined && n < min ? min
                    : max !== undefined && n > max ? max
                    : n;
      onChange(clamped);
      setRaw(String(clamped));
    } else {
      setRaw(String(value ?? ''));
    }
  };

  return (
    <input
      type="number"
      className={className ?? 'st-number-input'}
      min={min} max={max} step={step}
      value={raw}
      onChange={e => setRaw(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); }}
    />
  );
};

const openLogWindow = () => electronAPI().invoke('open-log-window');

// ─── MCP server: state, token, how to connect ────────────────────────────────
// The server follows the saved settings (electron/services/mcp-server.js);
// this panel only shows where it stands and hands out the token.
function McpPanel({ settings }) {
  const [st, setSt] = useState(null);
  const [copied, setCopied] = useState('');
  const [reveal, setReveal] = useState(false);
  const refresh = useCallback(() => {
    electronAPI().invoke('mcp-status').then(setSt).catch(() => setSt(null));
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [refresh]);
  const copy = async (what, text) => {
    try { await electronAPI().invoke('clipboard-write-text', text); setCopied(what); setTimeout(() => setCopied(''), 1600); } catch (_) { /* clipboard busy */ }
  };
  if (!st) return null;
  const pending = st.enabled !== !!settings.mcpEnabled || st.port !== (Number(settings.mcpPort) || 39517) || st.allowWrites !== !!settings.mcpAllowWrites;
  const state = pending ? 'Save to apply the changes'
    : !st.enabled ? 'Off'
    : st.running ? `Running at ${st.url}`
    : `Not running${st.error ? `: ${st.error}` : ''}`;
  const claudeCode = `claude mcp add --transport http forge-map-toolkit ${st.url} --header "Authorization: Bearer ${st.token}"`;
  const json = JSON.stringify({ mcpServers: { 'forge-map-toolkit': { type: 'http', url: st.url, headers: { Authorization: `Bearer ${st.token}` } } } }, null, 2);
  return (
    <>
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">State</label>
          <span className="st-sublabel">Only this computer can connect, never a web page, and only with the token.</span>
        </div>
        <div className={`stc-mcp-state${st.running && !pending ? ' is-on' : ''}${st.error && !pending ? ' is-error' : ''}`} role="status">{state}</div>
        {st.enabled && !pending && <div className="stc-mcp-tools">Tools offered: {st.tools.join(', ')}</div>}
      </div>
      {st.enabled && st.token && (
        <>
          <Divider />
          <div className="st-field">
            <div className="st-field-header">
              <label className="st-label">Token</label>
              <span className="st-sublabel">Anyone with it can use the tools above. A new one locks out every client that has the old one.</span>
            </div>
            <div className="stc-mcp-row">
              <code className="stc-mcp-code">{reveal ? st.token : '•'.repeat(24)}</code>
              <button className="ctrl-btn-add" onClick={() => setReveal(r => !r)}>{reveal ? 'Hide' : 'Show'}</button>
              <button className="ctrl-btn-add" onClick={() => copy('token', st.token)}>{copied === 'token' ? 'Copied' : 'Copy'}</button>
              <button className="ctrl-btn-add" onClick={() => electronAPI().invoke('mcp-new-token').then(setSt)}>New Token</button>
            </div>
          </div>
          <Divider />
          <div className="st-field">
            <div className="st-field-header">
              <label className="st-label">Connect Claude Code</label>
              <span className="st-sublabel">Run this once in a terminal</span>
            </div>
            <div className="stc-mcp-row">
              <code className="stc-mcp-code">{claudeCode.replace(st.token, reveal ? st.token : '<token>')}</code>
              <button className="ctrl-btn-add" onClick={() => copy('cc', claudeCode)}>{copied === 'cc' ? 'Copied' : 'Copy'}</button>
            </div>
          </div>
          <div className="st-field">
            <div className="st-field-header">
              <label className="st-label">Other MCP clients</label>
              <span className="st-sublabel">Streamable HTTP; for a client configured by JSON</span>
            </div>
            <div className="stc-mcp-row">
              <pre className="stc-mcp-code">{json.replace(st.token, reveal ? st.token : '<token>')}</pre>
              <button className="ctrl-btn-add" onClick={() => copy('json', json)}>{copied === 'json' ? 'Copied' : 'Copy'}</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ─── Factory Reset button (needs confirm) ────────────────────────────────────
function FactoryResetButton() {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return (
    <button className="ctrl-btn-danger" onClick={() => setConfirm(true)}>
      Reset all settings to defaults
    </button>
  );
  return (
    <div className="st-factory-confirm">
      <span className="st-factory-warn">⚠ This cannot be undone — all paths will be cleared.</span>
      <div className="st-factory-actions">
        <button className="ctrl-btn-meta" onClick={() => setConfirm(false)}>Cancel</button>
        <button className="ctrl-btn-danger is-confirm" onClick={async () => {
          await electronAPI().invoke('settings-save', { ...SETTINGS_DEFAULTS, ...DEFAULT_PATHS, firstRun: true });
          window.location.reload();
        }}>Confirm Reset</button>
      </div>
    </div>
  );
}

// ─── Section content ──────────────────────────────────────────────────────────

const SectionContent = ({ id, settings, set, scanStatus, setScanStatus }) => {
  const canScan = !!(settings?.faInstallPath || settings?.fafPath);
  // Hoisted out of the `id === 'autosave'` branch below — a hook can never be
  // called conditionally (react-hooks/rules-of-hooks). The `key={section.id}`
  // at this component's call site remounts it on every section switch today,
  // which happened to mask the violation, but that's an incidental side effect
  // of the caller, not something this component should rely on.
  const [runBusy, setRunBusy] = useState(false);

  const handleScan = async () => {
    if (!canScan) return;
    setScanStatus('scanning');
    try {
      await electronAPI().invoke('settings-save', { ...settings, firstRun: false });
      const res = await electronAPI().invoke('library-scan');
      if (res.success) {
        setScanStatus({ emitters: res.counts.emitters, blueprints: res.counts.props, units: res.counts.units });
      } else {
        setScanStatus({ error: res.error || 'Scan failed' });
      }
    } catch (e) {
      setScanStatus({ error: e.message });
    }
  };

  // ── 01 Game Paths ────────────────────────────────────────────────────────────
  if (id === 'paths') return (
    <div className="st-content-stack">
      <PathField
        label="Supreme Commander Install Path"
        sublabel="Steam: …\steamapps\common\Supreme Commander Forged Alliance"
        value={settings.faInstallPath}
        onChange={v => set('faInstallPath', v)}
        pickerTitle="Select SC:FA Install Folder"
      />
      <DerivedPath label="Vanilla Gamedata" path={settings.faInstallPath} />
      <Divider />
      <PathField
        label="FAForever Data Path"
        sublabel="Usually C:\ProgramData\FAForever"
        value={settings.fafPath}
        onChange={v => set('fafPath', v)}
        pickerTitle="Select FAForever Data Folder"
      />
      <DerivedPath label="FAF Addon Gamedata" path={settings.fafPath} />
      <Divider />
      <PathField
        label="Maps Folder"
        sublabel="Folder containing all your SC:FA maps"
        value={settings.mapsFolder}
        onChange={v => set('mapsFolder', v)}
        pickerTitle="Select Maps Folder"
      />

      <Divider />

      {/* Active map — the project map name. Synced to every tab's map name field on save. */}
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Active Map</label>
          <span className="st-sublabel">Map folder name (e.g. Hades_Dust.v0002) — automatically fills every tab</span>
        </div>
        <input
          type="text"
          className={`st-path-input${settings.mapName ? ' is-set' : ''}`}
          placeholder="e.g. Hades_Dust.v0002"
          value={settings.mapName || ''}
          onChange={e => set('mapName', e.target.value)}
          spellCheck={false}
        />
        {settings.mapsFolder && settings.mapName && (
          <div className="st-derived-path st-derived-path--below">
            <span className="st-derived-label">Map folder</span>
            <code>{settings.mapsFolder}\{settings.mapName}</code>
          </div>
        )}
      </div>

      <Divider />
      <FileField
        label="FAForever Map Editor"
        sublabel="Path to FAForeverMapEditor.exe — required for Preview Image generation"
        value={settings.editorPath}
        onChange={v => set('editorPath', v)}
        pickerTitle="Select FAForeverMapEditor.exe"
        filter={[{ name: 'Executable', extensions: ['exe'] }, { name: 'All Files', extensions: ['*'] }]}
        optional
      />

      <Divider />
      <div className="st-scan-block">
        <div className="st-scan-info">
          <div className="st-scan-title">Scan Gamedata Libraries</div>
          <div className="st-scan-desc">
            Reads both gamedata folders — vanilla .scd first, FAF addons on top.
            Builds emitter, blueprint and unit libraries used across all tabs.
          </div>
        </div>
        <button
          className={`st-settings-btn ${scanStatus === 'scanning' ? 'is-loading' : ''}`}
          onClick={handleScan}
          disabled={!canScan || scanStatus === 'scanning'}
        >
          {scanStatus === 'scanning'
            ? <><span className="st-spinner" /> Scanning…</>
            : 'Scan Libraries'}
        </button>
      </div>
      {scanStatus && scanStatus !== 'scanning' && (
        <div className={`st-scan-result ${scanStatus.error ? 'err' : 'ok'}`}>
          <span className="st-result-dot" />
          {scanStatus.error
            ? <>Scan failed: {scanStatus.error}</>
            : <>
                <strong>{scanStatus.emitters}</strong> emitters
                &ensp;·&ensp;<strong>{scanStatus.blueprints}</strong> blueprints
                &ensp;·&ensp;<strong>{scanStatus.units}</strong> units
                <span className="st-result-note">across both gamedata sources</span>
              </>
          }
        </div>
      )}
    </div>
  );

  // ── 02 Autosave ──────────────────────────────────────────────────────────────
  if (id === 'autosave') {
    const intervalIsPreset = AUTOSAVE_INTERVAL_OPTIONS.some(
      o => o.value === (settings.autosaveInterval ?? 15)
    );

    return (
      <div className="st-content-stack">
        <Toggle
          value={!!settings.autosaveEnabled}
          onChange={v => set('autosaveEnabled', v)}
          label="Enable Autosave"
          sublabel="Automatically copies the map folder at the chosen interval — works even when the app is closed"
        />

        {settings.autosaveEnabled && <>
          <Divider />

          {/* Map name */}
          <div className="st-field">
            <div className="st-field-header">
              <label className="st-label">Map Name</label>
              <span className="st-sublabel">Folder name inside Maps Folder to back up (e.g. Hades_Dust.v0002)</span>
            </div>
            <input
              type="text"
              className="st-path-input"
              placeholder="Hades_Dust.v0002"
              value={settings.autosaveMapName || ''}
              onChange={e => set('autosaveMapName', e.target.value)}
              spellCheck={false}
            />
            {settings.mapsFolder && settings.autosaveMapName && (
              <div className="st-derived-path st-derived-path--below">
                <span className="st-derived-label">Source</span>
                <code>{settings.mapsFolder}\{settings.autosaveMapName}</code>
              </div>
            )}
          </div>

          <Divider />

          {/* Destination path */}
          <PathField
            label="Destination"
            sublabel="Folder where the map copy will be saved"
            value={settings.autosavePath || ''}
            onChange={v => set('autosavePath', v)}
            pickerTitle="Select Autosave Destination Folder"
          />
          {settings.autosavePath && settings.autosaveMapName && (
            <div className="st-derived-path">
              <span className="st-derived-label">Saves to</span>
              <code>
                {settings.autosavePath}\
                {settings.autosaveVersioned
                  ? `${settings.autosaveMapName}_YYYY-MM-DDTHH-MM-SS`
                  : settings.autosaveMapName}
              </code>
              <span className="st-derived-auto">{settings.autosaveVersioned ? 'versioned' : 'overwrite'}</span>
            </div>
          )}

          <Divider />

          {/* Interval */}
          <div className="st-field">
            <div className="st-field-header">
              <label className="st-label">Interval</label>
              <span className="st-sublabel">How often the copy is made</span>
            </div>
            <ChipSelector
              options={AUTOSAVE_INTERVAL_OPTIONS}
              value={intervalIsPreset ? (settings.autosaveInterval ?? 15) : null}
              onChange={v => set('autosaveInterval', v)}
            />
            <div className="st-custom-row">
              <span className="st-sublabel">Custom (min):</span>
              <NumericInput
                min={1} max={99999}
                value={settings.autosaveInterval ?? 15}
                onChange={v => set('autosaveInterval', v)}
              />
            </div>
          </div>

          <Divider />

          <Toggle
            value={!!settings.autosaveVersioned}
            onChange={v => set('autosaveVersioned', v)}
            label="Versioned copies"
            sublabel="Each save gets a timestamp suffix — keeps history, uses more disk space"
          />

          <Divider />

          {/* Last run */}
          <div className="st-field">
            <div className="st-field-header">
              <label className="st-label">Last Autosave</label>
              <span className="st-sublabel">
                {settings.autosaveLastRun
                  ? new Date(settings.autosaveLastRun).toLocaleString()
                  : 'Never'}
              </span>
            </div>
            <button
              className={`ctrl-btn-add${runBusy ? ' is-loading' : ''}`}
              disabled={runBusy}
              onClick={async () => {
                setRunBusy(true);
                await electronAPI().invoke('autosave-run-now');
                const updated = await electronAPI().invoke('settings-load');
                set('autosaveLastRun', updated.autosaveLastRun);
                setRunBusy(false);
              }}
            >
              ▶ Run Now
            </button>
          </div>

        </>}
      </div>
    );
  }

  // ── 03 Backup ────────────────────────────────────────────────────────────────
  if (id === 'backup') return (
    <div className="st-content-stack">
      <Toggle
        value={settings.backupEnabled}
        onChange={v => set('backupEnabled', v)}
        label="Backup before overwrite"
        sublabel="Creates a timestamped copy of any file before it is overwritten — covers .lua writes, .scmap pack and file copy operations"
      />
      {settings.backupEnabled && <>
        <Divider />
        <PathField
          label="Backup Folder"
          value={settings.backupFolder}
          onChange={v => set('backupFolder', v)}
          pickerTitle="Select Backup Folder"
        />
        <Divider />
        <div className="st-field">
          <div className="st-field-header">
            <label className="st-label">Max Backups Kept</label>
            <span className="st-sublabel">Per file name — oldest removed automatically when limit is reached · 0 = unlimited</span>
          </div>
          <NumericInput min={0} max={999}
            value={settings.maxBackups ?? 20}
            onChange={v => set('maxBackups', v)} />
        </div>
      </>}
    </div>
  );

  // ── 04 Defaults ──────────────────────────────────────────────────────────────
  if (id === 'defaults') return (
    <div className="st-content-stack">
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Default Map Size</label>
        </div>
        <ChipSelector
          options={MAP_SIZES.map(s => ({ value: s, label: s }))}
          value={settings.defaultMapSize || '512'}
          onChange={v => set('defaultMapSize', v)}
        />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Default Mirror Mode</label>
          <span className="st-sublabel">Pre-sets the mirror mode in the TreeMap tab</span>
        </div>
        <ChipSelector
          options={[
            { value: 'none',       label: 'None' },
            { value: 'diagonal',   label: 'Diagonal' },
            { value: 'horizontal', label: 'Horizontal' },
            { value: 'vertical',   label: 'Vertical' },
          ]}
          value={settings.defaultMirrorMode || 'none'}
          onChange={v => set('defaultMirrorMode', v)}
        />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Start Tab</label>
          <span className="st-sublabel">Which tab opens automatically on launch</span>
        </div>
        <Dropdown
          ariaLabel="Start tab"
          options={[
            { value: '', label: TAB_OPTIONS[0].label },
            ...TAB_GROUPS.flatMap(g => g.options.map(o => ({ value: o.value, label: `${g.label} · ${o.label}` }))),
          ]}
          value={TAB_OPTIONS.some(o => o.value === settings.startTab) ? settings.startTab : ''}
          onChange={v => set('startTab', v || null)}
        />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Map Preview Opens In</label>
          <span className="st-sublabel">The view a map preview starts in when a tab opens</span>
        </div>
        <Dropdown
          ariaLabel="Map preview opens in"
          options={[
            { value: 'last', label: 'The view used last' },
            { value: '2d', label: '2D' },
            { value: '3d', label: '3D' },
          ]}
          value={settings.mapPreviewView ?? 'last'}
          onChange={v => set('mapPreviewView', v)}
        />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Undo Steps</label>
          <span className="st-sublabel">How many Ctrl+Z steps each editor keeps — Emitter, Props, Wreckage, Texture Editor</span>
        </div>
        <NumericInput min={10} max={1000} step={10}
          value={settings.undoSteps ?? 100}
          onChange={v => set('undoSteps', v)} />
      </div>
      <Divider />
      <Toggle
        value={settings.defaultPackTogether !== false}
        onChange={v => set('defaultPackTogether', v)}
        label="Default Pack Together"
        sublabel="Pre-sets the Pack Together toggle when dropping a multi-prop folder"
      />
      <Divider />
      <Toggle
        value={settings.contribSkyboxAutoSwitch !== false}
        onChange={v => set('contribSkyboxAutoSwitch', v)}
        label="Auto-switch to Skybox Generator"
        sublabel="When loading a community skybox, automatically navigate to the Skybox Generator tab"
      />
      <Divider />
      <Toggle
        value={!!settings.footerQuickLinks}
        onChange={v => set('footerQuickLinks', v)}
        label="Footer Quick Links"
        sublabel="Skip the preview step — footer nav items open the full article directly"
      />
    </div>
  );

  // ── 05 Appearance ───────────────────────────────────────────────────────────
  if (id === 'appearance') return (
    <div className="st-content-stack">
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Interface Theme</label>
          <span className="st-sublabel">Switches the whole UI between the dark trace look and the light glacier palette</span>
        </div>
        <ChipSelector
          options={[
            { value: 'dark',  label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
          value={settings.colorTheme || 'dark'}
          onChange={v => set('colorTheme', v)}
        />
      </div>
    </div>
  );

  // ── 06 Export ────────────────────────────────────────────────────────────────
  if (id === 'export') return (
    <div className="st-content-stack">
      <Toggle
        value={settings.generateReadme !== false}
        onChange={v => set('generateReadme', v)}
        label="Generate README on export"
        sublabel="Adds README.md with usage notes alongside exported files"
      />
      <Divider />
      <Toggle
        value={!!settings.autoOpenExportFolder}
        onChange={v => set('autoOpenExportFolder', v)}
        label="Auto-open export folder"
        sublabel="Opens the output folder in Windows Explorer after every export"
      />
      <Divider />
      <div className="st-inline-numbers">
        <div className="st-field">
          <div className="st-field-header">
            <label className="st-label">Decimal Places — Coords</label>
          </div>
          <ChipSelector
            options={[1, 2, 3].map(n => ({ value: n, label: String(n) }))}
            value={settings.defaultDecimalCoords ?? 2}
            onChange={v => set('defaultDecimalCoords', v)}
          />
        </div>
        <div className="st-field">
          <div className="st-field-header">
            <label className="st-label">Decimal Places — Heading</label>
          </div>
          <ChipSelector
            options={[1, 2, 3].map(n => ({ value: n, label: String(n) }))}
            value={settings.defaultDecimalHeading ?? 2}
            onChange={v => set('defaultDecimalHeading', v)}
          />
        </div>
      </div>
    </div>
  );

  // ── 07 Performance ───────────────────────────────────────────────────────────
  if (id === 'performance') return (
    <div className="st-content-stack">
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Home Atmosphere</label>
          <span className="st-sublabel">
            Volumetric haze behind the home screen. Performant — full effect with
            motion and depth (two layers, uses the GPU). Fast — a single static
            layer with no motion, for weaker machines.
          </span>
        </div>
        <ChipSelector
          options={ATMOSPHERE_QUALITY_OPTIONS}
          value={settings.atmosphereQuality || 'performant'}
          onChange={v => set('atmosphereQuality', v)}
        />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Max Worker Threads</label>
          <span className="st-sublabel">Higher = faster generation, more CPU usage</span>
        </div>
        <NumericInput min={1} max={32}
          value={settings.maxWorkers ?? 4}
          onChange={v => set('maxWorkers', v)} />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Max Parallel File Reads</label>
          <span className="st-sublabel">
            Concurrent file reads during gamedata scan — must be lower than worker threads or the UI will become unresponsive
            {(settings.maxParallelFileReads ?? 2) >= (settings.maxWorkers ?? 4) && (
              <span className="st-inline-warn">⚠ should be less than worker threads ({settings.maxWorkers ?? 4})</span>
            )}
          </span>
        </div>
        <NumericInput min={1} max={Math.max(1, (settings.maxWorkers ?? 4) - 1)}
          value={settings.maxParallelFileReads ?? 2}
          onChange={v => set('maxParallelFileReads', v)} />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">DDS Preview Cache Size</label>
          <span className="st-sublabel">Max DDS thumbnails held in memory — higher = smoother browsing, more RAM</span>
        </div>
        <NumericInput min={10} max={2000} step={10}
          value={settings.ddsCacheSize ?? 200}
          onChange={v => set('ddsCacheSize', v)} />
      </div>
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">3D Texture Size</label>
          <span className="st-sublabel">Largest texture a 3D map view decodes, from the DDS's own mip of that size — higher is sharper up close and costs memory; the 3D Viewer uses twice this</span>
        </div>
        <Dropdown
          ariaLabel="3D texture size"
          options={[512, 1024, 2048, 4096].map(v => ({ value: String(v), label: `${v} px` }))}
          value={String(settings.viewTexturePx ?? 1024)}
          onChange={v => set('viewTexturePx', Number(v))}
        />
      </div>
      <Divider />
      <Toggle
        value={!!settings.scanOnStartup}
        onChange={v => set('scanOnStartup', v)}
        label="Scan library on startup"
        sublabel="Re-scans gamedata when the app launches, once the library is older than the maximum age below"
      />
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Library Cache Max Age (days)</label>
          <span className="st-sublabel">Re-scan if cache is older than this — 0 = never expire</span>
        </div>
        <NumericInput min={0} max={365}
          value={settings.cacheMaxAgeDays ?? 0}
          onChange={v => set('cacheMaxAgeDays', v)} />
      </div>
      <Divider />
      <Toggle
        value={settings.hardwareAccel !== false}
        onChange={v => set('hardwareAccel', v)}
        label="Hardware Acceleration"
        sublabel="Disable only if you see GPU-related rendering glitches — takes effect after a restart"
      />
      <Divider />
      <Toggle
        value={settings.loadSkyboxPreviewsOnStart !== false}
        onChange={v => set('loadSkyboxPreviewsOnStart', v)}
        label="Load Skybox Previews on Start"
        sublabel="Pre-loads skybox preview images when the Skybox Generator tab opens — disable to speed up initial load"
      />
    </div>
  );

  // ── 08 Developer ─────────────────────────────────────────────────────────────
  if (id === 'developer') return (
    <div className="st-content-stack">
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Log Level</label>
          <span className="st-sublabel">Controls verbosity of the application log</span>
        </div>
        <ChipSelector
          options={LOG_LEVEL_OPTIONS}
          value={settings.logLevel || 'all'}
          onChange={v => set('logLevel', v)}
        />
      </div>
      <Divider />
      <Toggle
        value={!!settings.verboseIpc}
        onChange={v => set('verboseIpc', v)}
        label="Verbose IPC Logging"
        sublabel="Logs every IPC call with full arguments — can produce a lot of output"
      />
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Application Log</label>
          <span className="st-sublabel">View all commands, processes and events in real time</span>
        </div>
        <button className="ctrl-btn-add" onClick={openLogWindow}>Show Log</button>
      </div>
      <Divider />
      <Toggle
        value={!!settings.devTools}
        onChange={v => set('devTools', v)}
        label="Open DevTools on Launch"
        sublabel="Auto-opens Chromium DevTools when the app starts"
      />
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Factory Reset</label>
          <span className="st-sublabel">Resets all settings to their default values — paths will need to be re-entered</span>
        </div>
        <FactoryResetButton />
      </div>
    </div>
  );

  // ── 09 MCP Server ────────────────────────────────────────────────────────────
  if (id === 'mcp') return (
    <div className="st-content-stack">
      <Toggle
        value={!!settings.mcpEnabled}
        onChange={v => set('mcpEnabled', v)}
        label="MCP Server"
        sublabel="Serve the toolkit's map tools to an AI assistant on this computer, at http://127.0.0.1:<port>/mcp"
      />
      <Divider />
      <div className="st-field">
        <div className="st-field-header">
          <label className="st-label">Port</label>
          <span className="st-sublabel">Change it only if another program uses 39517</span>
        </div>
        <NumericInput value={settings.mcpPort ?? 39517} onChange={v => set('mcpPort', Math.round(v))} min={1024} max={65535} step={1} />
      </div>
      <Divider />
      <Toggle
        value={!!settings.mcpAllowWrites}
        onChange={v => set('mcpAllowWrites', v)}
        label="Allow Changes"
        sublabel="Also offer the tools that write: a new map version, and the CLI's unpack, repack, resize and preview. Off: the assistant can only read."
      />
      <Divider />
      <McpPanel settings={settings} />
    </div>
  );

  // ── 10 Donations ─────────────────────────────────────────────────────────────
  if (id === 'donations') return (
    <div className="st-content-stack">
      <p className="stc-donate-lede">
        ForgeMapToolkit is free and always will be. If it saves you hours of
        mapping work, you can support its development through any of these channels.
      </p>
      <div className="stc-donate-grid">
        {DONATION_CHANNELS.map((c, i) => {
          const live = !!c.url;
          return (
            <button
              key={c.id}
              className={`stc-donate-tile${live ? '' : ' is-pending'}`}
              style={{ '--don-color': c.color, '--don-i': i }}
              onClick={live ? () => electronAPI().invoke('open-external', c.url) : undefined}
              disabled={!live}
            >
              <div className="stc-donate-tick" aria-hidden="true" />
              <span className="stc-donate-index">{c.index}</span>
              <span className="stc-donate-label">{c.label.toUpperCase()}</span>
              <span className="stc-donate-desc">{c.desc}</span>
              <span className="stc-donate-action">{live ? 'OPEN ↗' : 'LINK PENDING'}</span>
            </button>
          );
        })}
      </div>
      <p className="stc-donate-note">
        Donations never unlock features — everything in the toolkit stays free for everyone.
      </p>
    </div>
  );

  return null;
};

// ─── Console rail — collapsed index strip, expands on hover or pin ────────────

const ConsoleRail = ({
  activeSection, onSelect, pinned, onTogglePin, booting,
  settings, dirtyCount, saved,
}) => (
  <aside className={`stc-rail${pinned || booting ? ' stc-rail--open' : ''}`}>

    <button
      className="stc-rail-pin"
      onClick={onTogglePin}
      title={pinned ? 'Unpin rail' : 'Pin rail open'}
      aria-label={pinned ? 'Unpin rail' : 'Pin rail open'}
    >
      <span className={`stc-rail-pin-glyph${pinned ? ' pinned' : ''}`}>▸</span>
    </button>

    <nav className="stc-rail-slats">
      <button
        className={`stc-rail-slat${activeSection === null ? ' active' : ''}`}
        style={{ '--slat-i': 0 }}
        onClick={() => onSelect(null)}
      >
        <span className="stc-slat-tick" aria-hidden="true" />
        <span className="stc-slat-index">00</span>
        <span className="stc-slat-label">INDEX</span>
      </button>

      {SECTIONS.map((s, i) => {
        const status = sectionStatus(s.id, settings);
        return (
          <button
            key={s.id}
            className={`stc-rail-slat${activeSection === s.id ? ' active' : ''}`}
            style={{ '--slat-i': i + 1 }}
            onClick={() => onSelect(s.id)}
          >
            <span className="stc-slat-tick" aria-hidden="true" />
            <span className="stc-slat-index">{s.index}</span>
            <span className="stc-slat-label">{s.label.toUpperCase()}</span>
            {status.tone === 'warn' && <span className="stc-slat-warn" aria-hidden="true" />}
          </button>
        );
      })}
    </nav>

    {/* Save state — every change is written on its own, a moment after the
        last keystroke; the cell only reports it. */}
    <div className={`stc-commit${dirtyCount ? ' is-dirty' : ''}${saved ? ' is-saved' : ''}`} role="status">
      <div className="stc-commit-btn" title="Settings save on their own">
        <span className="stc-commit-lamp" aria-hidden="true" />
        <span className="stc-commit-count">{dirtyCount ? '…' : '✓'}</span>
        <span className="stc-commit-label">{dirtyCount ? 'SAVING' : saved ? 'SAVED' : 'SAVED AUTOMATICALLY'}</span>
      </div>
    </div>

  </aside>
);

// ─── Ledger — state A: the status overview of all registers ──────────────────

const LedgerView = ({ settings, version, updateInfo, onCheckUpdate, onSelect }) => {
  const statuses  = SECTIONS.map(s => sectionStatus(s.id, settings));
  const warnCount = statuses.filter(st => st.tone === 'warn').length;

  return (
    <div className="stc-ledger">

      <header className="stc-ledger-head">
        <span className="stc-ledger-caption">CONFIGURATION — {SECTIONS.length} REGISTERS</span>
        <div className="stc-ledger-status">
          {version && <span className="stc-status-part">v{version}</span>}
          {warnCount > 0 && (
            <span className="stc-status-part warn">{warnCount} WARNING{warnCount > 1 ? 'S' : ''}</span>
          )}
          <button className="stc-status-part stc-status-link" onClick={onCheckUpdate}>
            {updateInfo === 'checking' ? 'CHECKING…'
              : updateInfo?.latestVersion ? `UPDATE v${updateInfo.latestVersion}`
              : 'CHECK UPDATE'}
          </button>
        </div>
      </header>

      <div className="stc-ghost" aria-hidden="true">SETTINGS</div>

      <div className="stc-ledger-rows">
        {SECTIONS.map((s, i) => {
          const status = statuses[i];
          return (
            <button
              key={s.id}
              className="stc-row"
              style={{ '--row-i': i }}
              onClick={() => onSelect(s.id)}
            >
              <span className="stc-row-tick" aria-hidden="true" />
              <span className="stc-row-index">{s.index}</span>
              <span className="stc-row-label">{s.label.toUpperCase()}</span>
              <span className="stc-row-desc">{s.desc}</span>
              <span className={`stc-row-status ${status.tone}`}>{status.text}</span>
              <span className="stc-row-trace" aria-hidden="true" />
            </button>
          );
        })}
      </div>

    </div>
  );
};

// ─── Section plate — state B: one register, printed like the banner ──────────

const SectionPlate = ({ section, settings, set, scanStatus, setScanStatus }) => {
  const status = sectionStatus(section.id, settings);
  return (
    <div className="stc-section">

      <div className="stc-section-eyebrow">CONFIGURATION — REGISTER {section.index}</div>

      <div className="stc-section-titlerow">
        <h2 className="stc-section-title">{section.label}</h2>
        <span className={`stc-row-status ${status.tone}`}>{status.text}</span>
      </div>

      {/* Trace filament — prints once under the title, banner grammar */}
      <div className="stc-section-trace" aria-hidden="true">
        <div className="stc-trace-line" />
        <div className="stc-trace-hot" />
      </div>

      <p className="stc-section-desc">{section.desc}</p>

      <div className="stc-section-content">
        <SectionContent
          key={section.id}
          id={section.id}
          settings={settings}
          set={set}
          scanStatus={scanStatus}
          setScanStatus={setScanStatus}
        />
      </div>

    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────

const RAIL_PIN_KEY = 'stc-rail-pinned';
const BOOT_MS      = 2200; // rail stays extended after mount, then retracts

const SettingsTab = ({ onSave, compact = false }) => {
  const [settings, setSettings]           = useState(null);
  const [baseline, setBaseline]           = useState(null);
  const [scanStatus, setScanStatus]       = useState(null);
  const [saved, setSaved]                 = useState(false);
  const [version, setVersion]             = useState('');
  const [updateInfo, setUpdateInfo]       = useState(null);
  const [activeSection, setActiveSection] = useState(null);
  const [showHelp, setShowHelp]           = useState(false);
  const [booting, setBooting]             = useState(true);
  const [railPinned, setRailPinned]       = useState(() => {
    try { return localStorage.getItem(RAIL_PIN_KEY) === '1'; } catch { return false; }
  });

  useEffect(() => {
    electronAPI().invoke('settings-load').then(s => {
      const loaded = applyDefaultPaths(s);
      setSettings(loaded);
      setBaseline(loaded);
    });
    electronAPI().invoke('settings-get-version').then(v => setVersion(v));
  }, []);

  // Boot: rail extends once with labels printed, then retracts.
  useEffect(() => {
    const t = setTimeout(() => setBooting(false), BOOT_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (settings?.logLevel) electronAPI().send('set-log-level', settings.logLevel);
  }, [settings?.logLevel]);

  // Live preview — theme flips instantly as the chip is toggled, independent
  // of Save/Discard. Mirrors the global apply in ForgeMapToolkit.jsx, which
  // re-asserts the committed value on mount / after a real save.
  useEffect(() => {
    document.documentElement.dataset.theme = settings?.colorTheme === 'light' ? 'light' : 'dark';
  }, [settings?.colorTheme]);

  const set = useCallback((key, val) =>
    setSettings(prev => ({ ...prev, [key]: val })), []);

  // Uncommitted changes — shallow diff against the last loaded/saved state.
  const dirtyCount = useMemo(() => {
    if (!settings || !baseline) return 0;
    const keys = new Set([...Object.keys(settings), ...Object.keys(baseline)]);
    let n = 0;
    for (const k of keys) {
      if (DIRTY_IGNORE_KEYS.has(k)) continue;
      if (settings[k] !== baseline[k]) n++;
    }
    return n;
  }, [settings, baseline]);

  const handleCommit = async () => {
    const updated = { ...settings, firstRun: false };
    await electronAPI().invoke('settings-save', updated);
    setBaseline(updated);
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 2400);
    onSave?.(updated);
  };

  // Autosave: a change is written 450 ms after the last one, so typing a
  // path saves once, not per letter. The first-run modal keeps its own
  // "Save & Continue", which also closes it.
  const savedTimer = useRef(null);
  const commitRef = useRef(handleCommit);
  commitRef.current = handleCommit;
  useEffect(() => {
    if (compact || !dirtyCount) return undefined;
    const t = setTimeout(() => commitRef.current(), 450);
    return () => clearTimeout(t);
  }, [settings, dirtyCount, compact]);
  // Leaving the tab inside the delay still saves.
  const dirtyRef = useRef(0);
  dirtyRef.current = dirtyCount;
  useEffect(() => () => { if (!compact && dirtyRef.current) commitRef.current(); }, [compact]);

  const handleTogglePin = () => {
    setRailPinned(p => {
      const next = !p;
      try { localStorage.setItem(RAIL_PIN_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  };

  const handleCheckUpdate = async () => {
    setUpdateInfo('checking');
    setUpdateInfo(await electronAPI().invoke('check-update'));
  };

  const currentSection = SECTIONS.find(s => s.id === activeSection);

  if (!settings) return <div className="st-loading">Loading settings…</div>;

  // First-run modal: focused path setup only — no rail, no ledger.
  if (compact) return (
    <div className="stc-firstrun">
      <SectionContent
        id="paths"
        settings={settings}
        set={set}
        scanStatus={scanStatus}
        setScanStatus={setScanStatus}
      />
      <div className="stc-firstrun-footer">
        <button className={`st-settings-btn ${saved ? 'saved' : ''}`} onClick={handleCommit}>
          {saved ? '✓  Saved' : 'Save & Continue'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="stc-root">

      <ConsoleRail
        activeSection={activeSection}
        onSelect={setActiveSection}
        pinned={railPinned}
        onTogglePin={handleTogglePin}
        booting={booting}
        settings={settings}
        dirtyCount={dirtyCount}
        saved={saved}
      />

      <main className="stc-plate">
        {currentSection ? (
          <SectionPlate
            key={currentSection.id}
            section={currentSection}
            settings={settings}
            set={set}
            scanStatus={scanStatus}
            setScanStatus={setScanStatus}
          />
        ) : (
          <LedgerView
            settings={settings}
            version={version}
            updateInfo={updateInfo}
            onCheckUpdate={handleCheckUpdate}
            onSelect={setActiveSection}
          />
        )}

        {updateInfo && updateInfo !== 'checking' && updateInfo.latestVersion && (
          <div className="st-update-banner">
            <span>Update v{updateInfo.latestVersion} available</span>
            <button className="ctrl-btn-add"
              onClick={() => electronAPI().invoke('open-external', updateInfo.downloadUrl)}>
              Download →
            </button>
          </div>
        )}
      </main>

      {/* Film grain — the same surface as banner and home screen */}
      <div className="stc-grain" aria-hidden="true" />

      <SettingsHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />
      <SettingsHelp open={showHelp} onClose={() => setShowHelp(false)} section={activeSection} />

    </div>
  );
};

export default SettingsTab;

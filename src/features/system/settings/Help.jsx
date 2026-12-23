/**
 * Settings help — content + HelpConsole wiring in one file.
 *
 * Usage in Settings.jsx:
 *   import { SettingsHelp, SettingsHelpButton } from './Help.jsx';
 *
 * One help section per settings section, in the same order. Keep them in step
 * with SECTIONS in Settings.jsx.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'paths',       label: 'Game Paths',  hint: 'The four folders every tab depends on.' },
  { id: 'safety',      label: 'Autosave & Backup', hint: 'Copies of the map on a timer, and copies before an overwrite.' },
  { id: 'defaults',    label: 'Defaults',    hint: 'What new work in the tabs starts with.' },
  { id: 'export',      label: 'Export',      hint: 'README, export folder and decimal places.' },
  { id: 'performance', label: 'Performance', hint: 'Library scanning and graphics.' },
  { id: 'developer',   label: 'Developer',   hint: 'Logs, DevTools and the factory reset.' },
  { id: 'mcp',         label: 'MCP Server',  hint: 'Your maps for an AI assistant on this computer.' },
];

const HELP_CATEGORIES = [
  { id: 'setup',  label: 'First setup',     hint: 'What has to be set before anything works.', sectionIds: ['paths'] },
  { id: 'work',   label: 'Everyday',        hint: 'Safety nets and defaults.',                 sectionIds: ['safety', 'defaults', 'export'] },
  { id: 'system', label: 'When it misbehaves', hint: 'Performance and diagnostics.',           sectionIds: ['performance', 'developer', 'mcp'] },
];

function Section({ children }) { return <div className="hc-section">{children}</div>; }
function Block({ title, children }) {
  return <div className="hc-block">{title && <h3>{title}</h3>}{children}</div>;
}
function KV({ rows }) {
  return (
    <div className="hc-kv">
      {rows.map(([k, v], i) => (
        <div className="hc-kv__row" key={i}>
          <div className="hc-kv__key">{k}</div>
          <div className="hc-kv__val">{v}</div>
        </div>
      ))}
    </div>
  );
}
function Tag({ children }) { return <span className="hc-tag">{children}</span>; }

function SectionPaths() {
  return (
    <Section>
      <Block title="Set These First">
        <KV rows={[
          ['Supreme Commander Install', <>The game folder. Its <Tag>gamedata</Tag> holds the stock emitters, props and units the libraries are built from.</>],
          ['FAForever Data',            <>Usually <Tag>C:\ProgramData\FAForever</Tag>. FAF&apos;s own gamedata, scanned on top of the stock one.</>],
          ['Maps Folder',               'Where your maps are. Every tab looks a map up here by its folder name.'],
          ['FAF Map Editor',            <>Only needed for Preview Image and the CLI <Tag>preview</Tag> command.</>],
        ]} />
        <p>
          Saving a changed install path re-scans the libraries on its own; a banner shows the
          scan and its counts. Scan Libraries in this section starts one by hand.
        </p>
      </Block>
      <Block title="Active Map">
        <p>
          The map you are working on, by folder name: <Tag>Hades_Dust.v0002</Tag>. It fills the
          map field of every tab, so you type it once.
        </p>
      </Block>
    </Section>
  );
}

function SectionSafety() {
  return (
    <Section>
      <Block title="Autosave">
        <p>
          Copies the whole map folder to the Destination at the chosen interval. It runs as a
          Windows scheduled task, so it keeps going while the toolkit is closed. With Versioned
          copies on, every copy gets a timestamp; off, each copy replaces the last. The Destination
          cannot be the Maps Folder then, as the copy would replace the map itself.
        </p>
      </Block>
      <Block title="Backup Before Overwrite">
        <p>
          Before the toolkit overwrites a file — a <Tag>.lua</Tag> write, a <Tag>.scmap</Tag> pack,
          a file copy — it keeps a timestamped copy in the Backup Folder. Max Backups Kept counts
          per file name; the oldest goes first. 0 keeps all of them.
        </p>
        <p>The CLI terminal writes directly and makes no backup.</p>
      </Block>
    </Section>
  );
}

function SectionDefaults() {
  return (
    <Section>
      <KV rows={[
        ['Default Map Size',     'The map size the Skybox Generator starts with, until a map is loaded.'],
        ['Default Mirror Mode',  'The mirror mode the placement tabs (Emitter, Props, Wreckages, TreeMap, Rock Erosion) start with.'],
        ['Start Tab',            'The tab the toolkit opens with, instead of the start screen.'],
        ['Auto-switch to Skybox Generator', 'Loading a community skybox in Contributions opens it in the Skybox Generator.'],
        ['Footer Quick Links',   'Footer links open the full article instead of its preview.'],
        ['Interface Theme',      'Dark or light. Applies at once.'],
      ]} />
    </Section>
  );
}

function SectionExport() {
  return (
    <Section>
      <KV rows={[
        ['Generate README',       <>Emitter, Props and Wreckages exports write a <Tag>README.md</Tag> next to their files, saying how to use them in the map.</>],
        ['Auto-open export folder', 'Opens the output folder in Explorer after an SCMAP unpack or pack.'],
      ]} />
    </Section>
  );
}

function SectionPerformance() {
  return (
    <Section>
      <Block title="Library Scan">
        <p>
          The emitter, prop and unit libraries are built by scanning the gamedata once and kept
          until the paths change. With Scan library on startup, the toolkit scans again when it
          starts once the library is older than the maximum age; at 0 the library never expires. Your
          own emitter tags survive a re-scan.
        </p>
      </Block>
      <Block title="Hardware Acceleration">
        <p>
          Off makes Chromium draw without the GPU. Only for rendering glitches on unusual
          drivers: the 3D Viewer, Texture Editor and Wave Normals need the GPU and are slow or
          blank without it. Takes effect at the next start.
        </p>
      </Block>
      <Block title="Home Atmosphere">
        <p>Fast draws the start screen&apos;s moving background in one layer instead of two.</p>
      </Block>
    </Section>
  );
}

function SectionDeveloper() {
  return (
    <Section>
      <KV rows={[
        ['Log Level',       'How much goes into the log file. Info is enough for a bug report; Debug for a hard one.'],
        ['Application Log', 'Opens the live log in its own window. Help → Show Log in the menu does the same.'],
        ['Open DevTools on Launch', 'Chromium DevTools at every start. For development.'],
        ['Factory Reset',   'Every setting back to its default. Paths have to be entered again; maps, libraries and backups are not touched.'],
      ]} />
    </Section>
  );
}

function SectionMcp() {
  return (
    <Section>
      <Block title="What it is">
        <p>An AI assistant that speaks MCP (Claude Code, Claude Desktop and others) can use the toolkit while it runs: list your maps, read a map&apos;s size, start positions, mass points, props and terrain, and, if you allow it, make a new map version, run the CLI&apos;s commands (unpack, repack, resize, preview, rotate, convert, stars, biome; symmetry always), or set Rock Erosion up with its rules. A tab the assistant sets up opens here with a note; it writes nothing until you press Generate yourself.</p>
      </Block>
      <Block title="Working the window">
        <p>The assistant can also work this window as you would, every tab included: open a tab and a section, read the fields, buttons and dialogs it shows, and take a screenshot of the window. With Allow Changes on it can fill fields, press buttons and answer dialogs too, so a Generate or Inject it presses writes to the map exactly as your click would. You see each step happen here. A button that opens the system&apos;s file dialog waits for you.</p>
      </Block>
      <KV rows={[
        ['MCP Server',     'Off by default. On, the toolkit listens at http://127.0.0.1:<port>/mcp while it is open.'],
        ['Port',           '39517 unless another program needs it.'],
        ['Allow Changes',  'Off: the assistant can only read and look at the window. On: it also gets the tools that write files in your maps folder and the ones that press buttons and fill fields here.'],
        ['Token',          'The password of the server. Every client sends it; New Token locks out every client that has the old one.'],
        ['Connect',        'Copy the Claude Code line into a terminal once, or the JSON into another client\'s MCP settings.'],
      ]} />
      <Block title="Who can reach it">
        <p>Only programs on this computer that have the token. Web pages cannot, even ones open on this computer. The assistant reaches the same folders the toolkit itself may touch, and no others.</p>
      </Block>
    </Section>
  );
}

function SectionTroubleshoot({ onNavigate, contextLabel, mapContext }) {
  return (
    <Section>
      <TroubleshootSection
        contextLabel={contextLabel}
        mapContext={mapContext}
        helpLinks={HELP_LINKS}
        helpCategories={HELP_CATEGORIES}
        onNavigate={onNavigate}
      />
    </Section>
  );
}

const SECTIONS = [
  { id: 'paths',        index: '01', label: 'Game Paths',        render: () => <SectionPaths /> },
  { id: 'safety',       index: '02', label: 'Autosave & Backup', render: () => <SectionSafety /> },
  { id: 'defaults',     index: '03', label: 'Defaults',          render: () => <SectionDefaults /> },
  { id: 'export',       index: '04', label: 'Export',            render: () => <SectionExport /> },
  { id: 'performance',  index: '05', label: 'Performance',       render: () => <SectionPerformance /> },
  { id: 'developer',    index: '06', label: 'Developer',         render: () => <SectionDeveloper /> },
  { id: 'mcp',          index: '07', label: 'MCP Server',        render: () => <SectionMcp /> },
  { id: 'troubleshoot', index: '08', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

/** Settings section id → help section id, so the help opens where you are. */
const HELP_FOR_SECTION = {
  paths: 'paths', autosave: 'safety', backup: 'safety', defaults: 'defaults',
  appearance: 'defaults', export: 'export', performance: 'performance', developer: 'developer', mcp: 'mcp',
};

export function SettingsHelp({ open, onClose, section }) {
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id);
  // Follow the settings section the user is on each time the help opens.
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open && HELP_FOR_SECTION[section]) setActiveSection(HELP_FOR_SECTION[section]);
  }
  const active = SECTIONS.find(s => s.id === activeSection) || SECTIONS[0];
  return (
    <HelpConsole
      open={open}
      sections={SECTIONS}
      activeSection={activeSection}
      onSelect={setActiveSection}
      onClose={onClose}
    >
      {active.render({ onNavigate: setActiveSection, contextLabel: 'Settings', mapContext: '' })}
    </HelpConsole>
  );
}

export function SettingsHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

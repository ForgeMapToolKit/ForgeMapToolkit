/**
 * CLI Terminal help — content + HelpConsole wiring in one file.
 *
 * Usage in CliTerminal.jsx:
 *   import { CliTerminalHelp, CliTerminalHelpButton } from './Help.jsx';
 *
 * --tab-color is set on .cli-term-root — accent inherited automatically.
 * The commands are electron/cli.js's; keep this in step with its printHelp().
 */

import React, { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { TroubleshootSection, CodeSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',        hint: 'What the terminal runs and what it reads from Settings.' },
  { id: 'commands', label: 'Map Commands',    hint: 'unpack, repack, resize and preview, with their options.' },
  { id: 'terminal', label: 'Terminal Commands', hint: '/help, /clear, /session-list and the keys.' },
  { id: 'files',    label: 'Where It Writes', hint: 'Which folders each command writes, and what it replaces.' },
  { id: 'problems', label: 'Known Problems',  hint: 'What the error messages mean.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',       sectionIds: ['overview', 'terminal'] },
  { id: 'using',  label: 'Commands',         hint: 'The four map commands.',       sectionIds: ['commands'] },
  { id: 'safety', label: 'Files & failures', hint: 'What changes, what goes wrong.', sectionIds: ['files', 'problems'] },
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
function Code({ children }) { return <CodeSection lang="plain" code={String(children)} lineNumbers={false} />; }

function SectionOverview() {
  return (
    <Section>
      <Block title="What This Tab Does">
        <p>
          The terminal runs the toolkit&apos;s map commands by name instead of through a tab:
          unpack a <Tag>.scmap</Tag>, pack it again, resize a map, or render its lobby preview.
          It runs the same code as the Map Resizer, SCMAP and Preview Image tabs — a command
          here gives the same result as the tab.
        </p>
      </Block>
      <Block title="What It Reads From Settings">
        <KV rows={[
          ['Maps Folder', <>Every command finds the map by name inside it. <Tag>Settings → Game Paths</Tag>.</>],
          ['Map Editor',  <><Tag>preview</Tag> starts the FAF Map Editor to render the image. Also under Game Paths.</>],
        ]} />
      </Block>
      <Block title="Map Names">
        <p>
          Write the map folder&apos;s name: <Tag>blackstar.v0004</Tag>. Without a version suffix
          the command assumes <Tag>.v0001</Tag>, so <Tag>blackstar</Tag> means
          {' '}<Tag>blackstar.v0001</Tag>.
        </p>
      </Block>
    </Section>
  );
}

function SectionCommands() {
  return (
    <Section>
      <Block title="unpack">
        <Code>{'unpack <map-name> [--out <dir>]'}</Code>
        <p>Splits the map&apos;s .scmap into its parts: heightmap, textures, masks, water, lighting as files you can edit.</p>
      </Block>
      <Block title="repack">
        <Code>{'repack <map-name> [--out <output.scmap>]'}</Code>
        <p>Packs the parts from <Tag>unpack</Tag> back into a .scmap. Without <Tag>--out</Tag> it overwrites the map&apos;s own .scmap.</p>
      </Block>
      <Block title="resize">
        <Code>{'resize <map-name> <size> [options]'}</Code>
        <p>Scales the map to 128, 256, 512, 1024, 2048 or 4096, and with it everything placed on it. Each part can be left out:</p>
        <KV rows={[
          ['--no-new-version', 'Overwrite the map instead of writing a new .v000N next to it'],
          ['--no-props',       'Leave props where they are'],
          ['--no-decals',      'Leave decals unscaled'],
          ['--no-markers',     'Leave markers (spawns, mexes, AI markers) unscaled'],
          ['--no-areas',       'Leave areas unscaled'],
          ['--no-textures',    'Leave the terrain texture scale alone'],
          ['--no-skybox',      'Leave the skybox unscaled'],
          ['--no-fog',         'Leave the fog of war unscaled'],
        ]} />
      </Block>
      <Block title="preview">
        <Code>{'preview <map-name> <resolution> [--no-props] [--no-decals]'}</Code>
        <p>
          Has the FAF Map Editor render a top-down image at 512, 1024, 2048 or 4096 and writes it
          into the .scmap as the lobby preview. The editor runs without a window; the command
          waits for it.
        </p>
      </Block>
      <Block title="Examples">
        <Code>{`unpack blackstar.v0004
resize blackstar.v0004 1024 --no-props
preview blackstar.v0004 1024 --no-decals`}</Code>
      </Block>
    </Section>
  );
}

function SectionTerminal() {
  return (
    <Section>
      <Block title="Terminal Commands">
        <KV rows={[
          ['/help',         'The command list'],
          ['/clear',        'Clears the screen and starts a new session'],
          ['/session-list', 'Opens an earlier session: ↑/↓ to choose, Enter to open, Esc to cancel'],
        ]} />
      </Block>
      <Block title="Keys">
        <KV rows={[
          ['↑ / ↓',   'Earlier and later commands of this session'],
          ['Tab',     'Completes the command, the map name (the folders in your maps folder), the size or a flag; with several matches it lists them'],
          ['Ctrl+C',  'Stops the running command'],
        ]} />
      </Block>
      <Block title="Sessions">
        <p>
          Every session is saved as you go, so closing the app loses nothing. An opened session
          continues as a new one — the old one stays as it was.
        </p>
      </Block>
    </Section>
  );
}

function SectionFiles() {
  return (
    <Section>
      <KV rows={[
        ['unpack',  <>Writes to the toolkit&apos;s own <Tag>scmap/&lt;map-name&gt;</Tag> folder, or <Tag>--out</Tag>. <b>A folder that is already there is deleted first</b>, edits in it included.</>],
        ['repack',  <>Overwrites the map&apos;s .scmap unless <Tag>--out</Tag> is given — directly, without the backup copy the SCMAP tab makes. Use <Tag>--out</Tag> or copy the map first if you want to keep the old file.</>],
        ['resize',  <>Writes a new version next to the map (<Tag>.v0005</Tag> after <Tag>.v0004</Tag>), unless <Tag>--no-new-version</Tag>.</>],
        ['preview', <>Replaces the preview image inside the map&apos;s .scmap.</>],
      ]} />
    </Section>
  );
}

function SectionProblems() {
  return (
    <Section>
      <KV rows={[
        ['editorPath not configured', 'Set the FAF Map Editor under Settings → Game Paths.'],
        ['Editor not found',          'The path in Settings no longer points to FAForeverMapEditor.exe.'],
        ['Invalid resolution',        'preview takes 512, 1024, 2048 or 4096.'],
        ['Map not found',             'The name has to match the map folder in the Maps Folder, version suffix included.'],
        ['Nothing happens',           'A command is still running — the input is greyed out until it ends. Ctrl+C stops it.'],
      ]} />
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
  { id: 'overview',     index: '01', label: 'Overview',          render: () => <SectionOverview /> },
  { id: 'commands',     index: '02', label: 'Map Commands',      render: () => <SectionCommands /> },
  { id: 'terminal',     index: '03', label: 'Terminal Commands', render: () => <SectionTerminal /> },
  { id: 'files',        index: '04', label: 'Where It Writes',   render: () => <SectionFiles /> },
  { id: 'problems',     index: '05', label: 'Known Problems',    render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '06', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function CliTerminalHelp({ open, onClose, contextLabel, mapContext }) {
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id);
  const active = SECTIONS.find(s => s.id === activeSection) || SECTIONS[0];
  return (
    <HelpConsole
      open={open}
      sections={SECTIONS}
      activeSection={activeSection}
      onSelect={setActiveSection}
      onClose={onClose}
    >
      {active.render({ onNavigate: setActiveSection, contextLabel, mapContext })}
    </HelpConsole>
  );
}

export function CliTerminalHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

/**
 * CLI Terminal help — content + HelpConsole wiring in one file.
 *
 * Usage in CliTerminal.jsx:
 *   import { CliTerminalHelp, CliTerminalHelpButton } from './Help.jsx';
 *
 * --tab-color is set on .cli-term-root — accent inherited automatically.
 * The commands are electron/cli.js's; keep this in step with its printHelp().
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { TroubleshootSection, CodeSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',        hint: 'What the terminal runs and what it reads from Settings.' },
  { id: 'commands', label: 'Map Commands',    hint: 'unpack, repack, resize, preview, symmetry, rotate, convert, stars and biome.' },
  { id: 'terminal', label: 'Terminal Commands', hint: '/help, /clear, /session-list and the keys.' },
  { id: 'files',    label: 'Where It Writes', hint: 'Which folders each command writes, and what it replaces.' },
  { id: 'problems', label: 'Known Problems',  hint: 'What the error messages mean.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',       sectionIds: ['overview', 'terminal'] },
  { id: 'using',  label: 'Commands',         hint: 'The map commands.',       sectionIds: ['commands'] },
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
          unpack a <Tag>.scmap</Tag> and pack it again, resize, rotate or convert a map, render its
          lobby preview, check its symmetry, add stars to its sky or restyle it with a biome. It
          runs the same code as the Map Resizer, Map Rotator, Version Converter, SCMAP, Preview
          Image, Symmetry Checker, Stars and Biome Changer tabs — a command here gives the same
          result as the tab.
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
          Write the map folder&apos;s name: <Tag>blackstar.v0004</Tag>. <Tag>blackstar</Tag> alone
          means <Tag>blackstar.v0001</Tag>, unless a folder has exactly that name, as old vault maps
          do. A full path to a map folder or its .scmap works as well.
        </p>
        <p>
          Put a name with spaces in quotes, <Tag>&quot;10 Seton.v0001&quot;</Tag>, and the options after
          the names.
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
        <Code>{'repack <map-name> [--from <dir>] [--out <output.scmap>]'}</Code>
        <p>Packs the parts from <Tag>unpack</Tag> back into a .scmap. Without <Tag>--out</Tag> it overwrites the map&apos;s own .scmap. <Tag>--from</Tag> names the folder if you unpacked with <Tag>--out</Tag>.</p>
      </Block>
      <Block title="resize">
        <Code>{'resize <map-name> <size> [options]'}</Code>
        <p>Scales the map to 128, 256, 512, 1024, 2048 or 4096, and with it everything placed on it. On a rectangular map the size is the longer side; the other keeps its proportion and cannot get shorter than 128. Each part can be left out:</p>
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
      <Block title="symmetry">
        <Code>{'symmetry <map-name> [--mode auto|vertical|horizontal|point|diag-main|diag-anti|quad] [--tolerance 0.25]'}</Code>
        <p>Read-only: scores every mirror mode on the heightmap, the terrain types and the props, as the Symmetry Checker does, and names the best fit. <Tag>--tolerance</Tag> is the height still counted as equal, in game units.</p>
      </Block>
      <Block title="rotate">
        <Code>{'rotate <map-name> <angle> [options]'}</Code>
        <p>Turns the map clockwise as the Map Rotator does: terrain, props, decals, water, markers, units and areas. Only square maps can be rotated; an angle that is no quarter turn loses the corners outside the frame.</p>
        <KV rows={[
          ['--no-new-version', 'Rotate the map itself instead of a new .v000N'],
          ['--sun',            'Turn the sun with the map'],
          ['--no-props · --no-decals · --no-water · --no-terrain · --no-scripts', 'Leave that part as it is'],
          ['--no-markers · --no-units · --no-areas', 'Leave the save.lua part as it is'],
        ]} />
      </Block>
      <Block title="convert">
        <Code>{'convert <map-name> [53|56|60] [--plan] [--no-new-version]'}</Code>
        <p>Without a version it says which one the map is. With one it converts, as the Version Converter does: 53 the campaign format, 56 Forged Alliance, 60 current FAF (adds the standard FAF skybox). <Tag>--plan</Tag> only says what would be added or dropped.</p>
      </Block>
      <Block title="stars">
        <Code>{'stars <map-name> [options]'}</Code>
        <p>Draws stars with the Stars tab&apos;s generator and adds them to the map&apos;s sky. A v53 or v56 map becomes v60 first, which adds the standard FAF skybox.</p>
        <KV rows={[
          ['--count · --clusters · --spread · --stddev · --background', 'As in the tab (50, 10, 14000, 1800, 0.45)'],
          ['--scale-min · --scale-max', 'Star size range (10, 30)'],
          ['--y-mode · --y-max', 'flat, gaussian, disk_halo or curve; the highest star (1500)'],
          ['--y-center · --y-stddev', 'Middle and spread of the height, for gaussian (750, 300)'],
          ['--replace',          'Remove the sky\'s planets first'],
          ['--json',             'Write planets.json into the map folder instead of the .scmap'],
          ['--no-new-version',   'Write into the map itself'],
        ]} />
      </Block>
      <Block title="biome">
        <Code>{'biome <map-name> <preset> [options]'}</Code>
        <p>Restyles the map with a Biome Changer preset, with the layer roles the tab would guess. <Tag>biome &lt;map-name&gt;</Tag> alone lists the presets. The sky is changed only on a v60 map; convert an older one first.</p>
        <KV rows={[
          ['--plan',             'List per layer what would change, write nothing'],
          ['--channels <list>',  'textures, water, lighting, skybox, minimap, env, props (default: all but env and props)'],
          ['--props <policy>',   'keep, any-type or drop; turns the props channel on (needs a scanned library)'],
          ['--adopt-scales',     'Take the preset\'s texture scales too'],
          ['--no-new-version',   'Write into the map itself'],
        ]} />
      </Block>
      <Block title="Examples">
        <Code>{`unpack blackstar.v0004
resize blackstar.v0004 1024 --no-props
preview blackstar.v0004 1024 --no-decals
rotate blackstar.v0004 180
convert blackstar.v0004 60
stars blackstar.v0005 --count 300
biome blackstar.v0005 tropical --plan`}</Code>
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
          ['Ctrl+C',  'Stops the map editor while preview is rendering; the other commands run to their end'],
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
        ['unpack',  <>Writes to the toolkit&apos;s own <Tag>scmap/&lt;map-name&gt;</Tag> folder, or <Tag>--out</Tag>. <b>An earlier unpack there is deleted first</b>, edits in it included. An <Tag>--out</Tag> folder that holds anything else is refused.</>],
        ['repack',  <>Overwrites the map&apos;s .scmap unless <Tag>--out</Tag> is given — directly, without the backup copy the SCMAP tab makes. Use <Tag>--out</Tag> or copy the map first if you want to keep the old file.</>],
        ['resize',  <>Writes a new version next to the map (<Tag>.v0005</Tag> after <Tag>.v0004</Tag>), unless <Tag>--no-new-version</Tag>.</>],
        ['preview', <>Replaces the preview image inside the map&apos;s .scmap.</>],
        ['rotate · convert · stars · biome', <>Write a new version next to the map, unless <Tag>--no-new-version</Tag>. In place, <Tag>convert</Tag> keeps the old file as <Tag>&lt;name&gt;.scmap.v&lt;old&gt;.bak</Tag>, and so does <Tag>stars</Tag> when it has to convert the map; the others keep no copy.</>],
        ['Unpack folder', <>resize, rotate, stars and biome unpack the map they write into <Tag>scmap/&lt;map-name&gt;</Tag> as well. With <Tag>--no-new-version</Tag> that <b>replaces an unpack of yours</b> for the same map: repack your edits first.</>],
        ['symmetry', <>Writes nothing.</>],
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
        ['Map folder not found',      'The name has to match the map folder in the Maps Folder, version suffix included.'],
        ['Unpack dir not found',      'repack needs an unpack first, or --from with the folder it is in.'],
        ['The map editor does not know this map\'s terrain shader', 'The editor build is older than the shader. The map is unchanged; use an editor that supports it.'],
        ['PNG was not written',       'The editor ran but gave no image within two minutes. Check the paths under Settings → Game Paths.'],
        ['Nothing happens',           'A command is still running; the input is greyed out until it ends.'],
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

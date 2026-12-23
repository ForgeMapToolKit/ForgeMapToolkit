/**
 * AdaptiveMapHelper help — content + HelpConsole wiring in one file.
 *
 * Usage in AdaptiveMapHelper.jsx:
 *   import { AdaptiveMapHelperHelp, AdaptiveMapHelperHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .amh-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import {
  WorkflowSection,
  TroubleshootSection,
  ShortcutsSection,
  CodeSection,
} from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',          hint: 'What an adaptive map is and which three Lua files this tab writes.' },
  { id: 'workflow', label: 'Workflow',          hint: 'Enter map → assign markers → generate → test in a skirmish.' },
  { id: 'canvas',   label: 'Canvas',            hint: 'Marker shapes, click / right-click / zoom / pan, the preview image.' },
  { id: 'assign',   label: 'Mirror & Quick',    hint: 'The assignment popup, Mirror mode and the Quick army row.' },
  { id: 'export',   label: 'Export & Rename',   hint: 'What Generate writes, and the automatic adaptive_ rename.' },
  { id: 'tables',   label: 'tables.lua',        hint: 'The file format, and how the numbers map back to marker names.' },
  { id: 'runtime',  label: 'In-Game Behaviour', hint: 'The Dynamic Spawn lobby modes and Crazyrush.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented',    hint: 'What does this tab do?',                 sectionIds: ['overview', 'workflow'] },
  { id: 'assign', label: 'Assigning markers',   hint: 'Clicking, mirroring, quick-assign.',     sectionIds: ['canvas', 'assign'] },
  { id: 'output', label: 'Files and the game',  hint: 'What gets written and what it does.',    sectionIds: ['export', 'tables', 'runtime'] },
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

function SectionOverview() {
  return (
    <Section>
      <Block title="What An Adaptive Map Is">
        <p>
          An adaptive map spawns its mass and hydrocarbon deposits depending on which
          player slots are actually filled. One map then plays properly at several
          player counts, instead of an 8-player map dumping the resources of eight
          players onto a 1v1.
        </p>
        <p>
          The deciding data is a simple list: which resource marker belongs to which
          army slot. Building that list by hand means reading marker numbers out of
          {' '}<Tag>_save.lua</Tag> and typing them into Lua tables. This tab lets you
          click the markers on the map instead and writes the files for you.
        </p>
      </Block>
      <Block title="What It Writes">
        <KV rows={[
          [<Tag key="t">_tables.lua</Tag>,  'Your assignments: one list of mass and one of hydrocarbon marker numbers per army slot. The only file that changes between maps.'],
          [<Tag key="o">_options.lua</Tag>, 'The two lobby options — Dynamic Spawn Of Resources and Crazyrush.'],
          [<Tag key="s">_script.lua</Tag>,  'The runtime: replaces the engine\'s resource spawning with one that reads your tables, plus the Crazyrush thread.'],
        ]} />
      </Block>
      <Block title="The adaptive_ Name">
        <p>
          An adaptive map&apos;s folder starts with <Tag>adaptive_</Tag> and its
          {' '}<Tag>_scenario.lua</Tag> carries <Tag>AdaptiveMap = true</Tag>. If your
          map does not have the prefix yet, Generate renames it first — see
          Export &amp; Rename.
        </p>
      </Block>
    </Section>
  );
}

function SectionWorkflow() {
  return (
    <Section>
      <WorkflowSection
        duration={4}
        steps={[
          { title: 'Name the markers', body: 'In the editor, resource markers must be called "Mass 01", "Mass 02", … and "Hydrocarbon 01", …; spawns are ARMY_1 … ARMY_N. Those are the only names the tab reads from _save.lua.' },
          { title: 'Enter the map', body: 'Type the map folder name into the top bar, e.g. Tartaron.v0006 (.v0001 is assumed if you leave the version off). The Maps Folder from Settings is searched; the save file is read and every marker appears on the canvas.' },
          { title: 'Assign the markers', body: 'Click each mass and hydro marker and pick the army it belongs to. On a symmetric map switch on Mirror; for long runs pick a Quick army so one click assigns.' },
          { title: 'Generate', body: 'In Export, choose Tables.lua Only or the full set, then Generate & Save Files. A map without the adaptive_ prefix is renamed first. The tables.lua beside the options shows what is written, live.' },
          { title: 'Test it', body: 'Start a skirmish with some slots empty and check that only the expected resources appear before you upload the map.' },
        ]}
      />
    </Section>
  );
}

function SectionCanvas() {
  return (
    <Section>
      <Block title="Reading The Map">
        <KV rows={[
          ['Mass',     'Mass icon in a circle.'],
          ['Hydro',    'Energy icon in a square.'],
          ['Armies',   'ACU icon and slot name in the army\'s colour. ARMY_17 is shown but never offered for assignment.'],
          ['Assigned', 'A marker takes on the colour of the army it belongs to; unassigned ones keep a faint blue (mass) or green (hydro) ring.'],
          ['Labels',   'Marker numbers appear once you zoom in past roughly 2.8×. Hovering a marker shows its name and current army.'],
        ]} />
      </Block>
      <ShortcutsSection
        label="Controls"
        items={[
          { action: 'Assign a marker (popup, or instantly with a Quick army)', keys: 'Click' },
          { action: 'Clear a marker\'s assignment',                           keys: 'Right-click' },
          { action: 'Zoom around the cursor (0.3× – 10×)',                    keys: 'Wheel' },
          { action: 'Pan (middle or right button)',                           keys: 'Drag' },
          { action: 'Zoom in / reset view / zoom out',                        keys: ['+', '⊙', '−'] },
        ]}
      />
      <ShortcutsSection
        label="Controls in 3D"
        items={[
          { action: 'Assign a marker',      keys: 'Click' },
          { action: 'Clear its assignment', keys: 'Right-click' },
          { action: 'Orbit',                keys: 'Drag' },
          { action: 'Pan',                  keys: 'Shift-drag' },
          { action: 'Zoom',                 keys: 'Wheel' },
        ]}
      />
      <Block title="Preview Image">
        <p>
          The map&apos;s own preview is read out of the .scmap automatically and laid
          under the markers, so terrain gives you context while
          clicking. Nothing of it is written to the map.
        </p>
        <p>
          <Tag>+ Metadata</Tag> beside the map name folds out the map size, its
          size in km and the playable area.
        </p>
      </Block>
    </Section>
  );
}

function SectionAssign() {
  return (
    <Section>
      <Block title="The Assignment Popup">
        <p>
          Clicking a marker with no Quick army selected opens a small list of every
          army slot. The current owner carries a ✓; picking another one moves the
          marker. <Tag>✕ Remove</Tag> appears once the marker is assigned. A click
          anywhere else on the map closes the popup. Mass markers are written to the
          mass table, hydro markers to the hydro table — that follows from the
          marker, you do not choose it.
        </p>
      </Block>
      <Block title="Mirror">
        <p>
          With the <Tag>Mirror</Tag> switch on, assigning a marker also assigns its
          counterpart on the other side of the map to the same army.
        </p>
        <KV rows={[
          ['How it searches', 'It tries all three symmetries — flipped top-to-bottom, flipped left-to-right, and point-mirrored through the centre — and takes the nearest marker of the same kind.'],
          ['Tolerance',       'The match must lie within 8% of the map size. Further away, only the clicked marker is assigned.'],
          ['In the popup',    'A ⇌ in the popup header shows Mirror was on when it opened.'],
          ['Clearing',        'Right-click and Remove clear only the marker itself, never its mirror.'],
        ]} />
      </Block>
      <Block title="Quick Assign">
        <p>
          The <Tag>Quick</Tag> row in the canvas toolbar has one button per army
          slot. Selecting one skips the popup: each marker you click goes straight
          to that army, with its mirror too if Mirror is on. Click the same button
          again to go back to the popup.
        </p>
        <p>
          Quick plus Mirror is the fast way through a symmetric map — pick an army,
          click its half of the resources, move on to the next.
        </p>
      </Block>
    </Section>
  );
}

function SectionExport() {
  return (
    <Section>
      <Block title="Options">
        <KV rows={[
          ['Tables.lua Only', <>Writes only <Tag>_tables.lua</Tag>. Use it when options and script are already in place and you only changed assignments.</>],
          ['Generate README', <>Also writes <Tag>AdaptiveMapHelper_Generation_README.txt</Tag> listing the files and the assignment per army. On by default.</>],
        ]} />
      </Block>
      <Block title="What Generate Writes">
        <p>
          Files go straight into the map folder as <Tag>&lt;map&gt;_tables.lua</Tag>,
          {' '}<Tag>&lt;map&gt;_options.lua</Tag> and <Tag>&lt;map&gt;_script.lua</Tag>,
          and existing files of those names are overwritten. That includes the map
          script: any custom logic you had in <Tag>_script.lua</Tag> is replaced, so
          use Tables.lua Only once you have your own script.
        </p>
        <p>
          Beside the options, Export shows the <Tag>tables.lua</Tag> your assignments
          make, live as you assign, with a copy button; it is marked saved while
          it matches the file written last.
        </p>
      </Block>
      <Block title="The Automatic Rename">
        <p>
          If the map name does not start with <Tag>adaptive_</Tag>, Generate first
          turns <Tag>Tartaron.v0006</Tag> into <Tag>adaptive_Tartaron.v0006</Tag>:
        </p>
        <KV rows={[
          ['Lua and .bp files', 'Every path that names the old folder or map is rewritten.'],
          ['_scenario.lua',     <>The display name becomes &quot;Adaptive Tartaron&quot;, and <Tag>AdaptiveMap = true</Tag> is added if the file has no AdaptiveMap entry yet.</>],
          ['.scmap',            'Path strings inside the binary are rewritten with correct lengths. If that step fails it is logged and the rename carries on.'],
          ['Files and folder',  'Files starting with the old name are renamed, then the folder itself — retried up to 10 times, 300 ms apart, when Windows holds a lock on it.'],
        ]} />
        <p>
          The result shows as a badge in the canvas toolbar, and the map name in the
          top bar switches to the new folder. If the rename fails, the files are
          written into the original folder anyway.
        </p>
      </Block>
      <Block title="Assignments Are Not Kept">
        <p>
          Assignments live only while you work. They are not read back from an
          existing <Tag>_tables.lua</Tag>, and changing the map name — including the
          automatic rename — starts from a clean map. Generate before you move on.
        </p>
      </Block>
    </Section>
  );
}

function SectionTables() {
  return (
    <Section>
      <CodeSection
        label="example — 4 players"
        lang="lua"
        code={`--[[  Generated by ForgeMapToolkit - Adaptive Map Helper  ]]--

maxPlayerOnMap = 4

spwnMexArmy = {
    {1,2,3},    -- ARMY_1
    {4,5,6},    -- ARMY_2
    {7,8},      -- ARMY_3
    {},         -- ARMY_4: nothing assigned
}

spwnHydroArmy = {
    {1},
    {2},
    {},
    {},
}`}
      />
      <Block title="Rules">
        <KV rows={[
          ['Position = slot',   'The first sub-table is ARMY_1, the second ARMY_2, and so on. The tab writes one entry per army, ARMY_17 excluded.'],
          ['maxPlayerOnMap',    'The number of army slots, ARMY_17 excluded. The script pairs slots up to this number.'],
          ['Numbers',           <>A marker&apos;s number with leading zeros dropped: <Tag>Mass 07</Tag> is written as 7.</>],
          ['Unassigned',        'A marker in no list is never removed — it spawns in every game.'],
          ['Empty list',        'That slot owns no resources; a player there just gets none of their own.'],
          ['Same number twice', 'Only possible by editing the file. The marker is removed as soon as any one of the slots that list it is empty.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionRuntime() {
  return (
    <Section>
      <Block title="Which Slots Count As Present">
        <p>
          At game start the script takes every army in the game, plus any slot the
          lobby marked for spawning mexes, as present. Then the Dynamic Spawn lobby
          option decides which absent slots lose their resources. Slots are paired
          ARMY_1 with ARMY_2, ARMY_3 with ARMY_4, and so on.
        </p>
        <KV rows={[
          ['mirror slots (default)',   'A pair keeps its resources if at least one of the two is present. Balanced.'],
          ['used slots',               'Each empty slot loses its own resources. Unbalanced when the slots fill unevenly.'],
          ['no mirror = no resources', 'A pair keeps its resources only if both are present.'],
        ]} />
      </Block>
      <Block title="Crazyrush">
        <p>
          Off by default (<Tag>disabled</Tag>). Set to <Tag>crazyrush</Tag>, the script
          checks every second for new mass extractors and spawns a mass point 2 units
          away on each of the four sides of each one it has not seen yet. Each spot
          spawns only once, so the field grows outward as players build.
        </p>
      </Block>
    </Section>
  );
}

function SectionTroubleshoot({ onNavigate, contextLabel, mapContext }) {
  return (
    <Section>
      <Block title="Common Problems">
        <KV rows={[
          ['Map stays empty',          <>No <Tag>_save.lua</Tag> was found. Check that the name matches the folder exactly and that the Maps Folder in Settings is the folder that contains your maps.</>],
          ['Markers missing',          <>Only markers named <Tag>Mass …</Tag>, <Tag>Hydrocarbon …</Tag> and <Tag>ARMY_N</Tag> are read.</>],
          ['Resources ignore the tables', <>The script looks markers up as <Tag>Mass 01</Tag> … <Tag>Mass 09</Tag>, then <Tag>Mass 10</Tag> and up — exactly two digits below ten. A marker called <Tag>Mass 7</Tag> or <Tag>Mass 007</Tag> is never matched and always spawns. The same holds for Hydrocarbon.</>],
          ['Odd player count',         'In the two mirror modes the last slot of an odd count has no partner and keeps its resources in every game.'],
          ['Target folder already exists', 'An adaptive_ copy with the same version is already there. Move or rename it, then Generate again.'],
          ['Rename fails with a permission error', 'Close any Explorer window or program that has the map folder open, then Generate again.'],
          ['Badge says saved, file is missing', 'The tab does not report a failed write — the badge only means the code was generated. Check that the map folder is inside the Maps Folder set in Settings.'],
        ]} />
      </Block>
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
  { id: 'overview', index: '01', label: 'Overview',          render: () => <SectionOverview /> },
  { id: 'workflow', index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'canvas',   index: '03', label: 'Canvas',            render: () => <SectionCanvas /> },
  { id: 'assign',   index: '04', label: 'Mirror & Quick',    render: () => <SectionAssign /> },
  { id: 'export',   index: '05', label: 'Export & Rename',   render: () => <SectionExport /> },
  { id: 'tables',   index: '06', label: 'tables.lua',        render: () => <SectionTables /> },
  { id: 'runtime',  index: '07', label: 'In-Game Behaviour', render: () => <SectionRuntime /> },
  { id: 'troubleshoot', index: '08', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function AdaptiveMapHelperHelp({ open, onClose, contextLabel, mapContext }) {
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

export function AdaptiveMapHelperHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

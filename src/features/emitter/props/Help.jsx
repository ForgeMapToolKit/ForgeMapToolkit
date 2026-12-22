/**
 * Props help — content + HelpConsole wiring in one file.
 *
 * Usage in Props.jsx:
 *   import { PropsHelp, PropsHelpButton } from './Help.jsx';
 *
 *   <PropsHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />
 *   <PropsHelp open={showHelp} onClose={() => setShowHelp(false)} contextLabel={…} mapContext={mapName} />
 *
 * --tab-color is set by .props-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import {
  WorkflowSection,
  TroubleshootSection,
  CodeSection,
} from '../../../design-system/components/help-panel/sections/index.js';

/* ── Destinations for the Troubleshoot section's "I don't know how…"
   path — one sentence per Help Register section, no separate content. ── */
const HELP_LINKS = [
  { id: 'overview',      label: 'Overview',         hint: 'What the Props generator does and the core terms (Prop Card, Blueprint Path, Coordinate, Emitter).' },
  { id: 'workflow',      label: 'Workflow',         hint: 'The full pass: map name → emitters → prop cards → place coordinates → generate.' },
  { id: 'configuration', label: 'Configuration',    hint: 'Map name, auto-detected map size, the global emitter list and its Library.' },
  { id: 'cards',         label: 'Prop Cards',       hint: 'Name, colour, blueprint paths, coordinates, and Import from Map.' },
  { id: 'emitters',      label: 'Emitters per Card', hint: 'Which emitters a card may use, the empty-means-all fallback, and source cards.' },
  { id: 'canvas',        label: 'Preview & Canvas', hint: 'Auto-loaded preview, click-to-place, marker deletion, the legend rail.' },
  { id: 'mirror',        label: 'Mirror Modes',     hint: 'No Mirror / Diagonal / Horizontal / Vertical and their formulas.' },
  { id: 'export',        label: 'Export',           hint: 'What Generate writes, how props.lua reaches the .scmap, export options.' },
];

/* ── Narrowing questions for the "I don't know how…" path. `sectionIds`
   reference HELP_LINKS ids above. ── */
const HELP_CATEGORIES = [
  {
    id: 'orient',
    label: 'Getting oriented',
    hint: "I'm new here — what does the Props tab even do?",
    sectionIds: ['overview', 'workflow'],
  },
  {
    id: 'setup',
    label: 'Setting up a run',
    hint: 'Map name, emitter list, prop cards and their blueprints.',
    sectionIds: ['configuration', 'cards', 'emitters'],
  },
  {
    id: 'place',
    label: 'Placing on the canvas',
    hint: 'Clicking coordinates, reading the preview, mirror symmetry.',
    sectionIds: ['canvas', 'mirror'],
  },
  {
    id: 'finish',
    label: 'Generating output',
    hint: 'What Generate writes and how props.lua reaches the .scmap.',
    sectionIds: ['export'],
  },
];

/* ── Content primitives (hc-* classes defined in HelpConsole.css) ── */

/** Outer section wrapper — stacks Block children with xl gap */
function Section({ children }) {
  return <div className="hc-section">{children}</div>;
}

/** Groups one h3 heading with its directly following content */
function Block({ title, children }) {
  return (
    <div className="hc-block">
      {title && <h3>{title}</h3>}
      {children}
    </div>
  );
}

/** Key/value reference table */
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

/** Inline monospace badge */
function Tag({ children }) {
  return <span className="hc-tag">{children}</span>;
}

/* ════════════════════════════════════════════════════════════════
   SECTIONS
   ════════════════════════════════════════════════════════════════ */

/* 01 — OVERVIEW */
function SectionOverview() {
  return (
    <Section>
      <Block title="What the Props Generator Does">
        <p>
          The Props tab places existing prop blueprints — trees, rocks, rubble —
          on your map and attaches a particle emitter (mist, smoke, fire) to each
          one. You group placements into Prop Cards, click the map preview where
          each prop should stand, and Generate writes the files that spawn them
          in-game.
        </p>
        <p>
          For every placement it writes an invisible marker <Tag>_prop.bp</Tag>
          {' '}and a <Tag>_script.lua</Tag> that spawns the real blueprint and
          attaches the emitter. All placements go into one <Tag>props.lua</Tag>
          {' '}chunk that is injected straight into your <Tag>.scmap</Tag> — no
          external tools needed.
        </p>
      </Block>

      <Block title="Key Concepts">
        <KV rows={[
          ['Map Name',       <>The map folder inside <Tag>/maps</Tag>, e.g. <Tag>Hades_Dust.v0002</Tag>. Every output path is built from it.</>],
          ['Prop Card',      'One group of placements — its blueprint paths, canvas colour, emitter selection and list of coordinates.'],
          ['Blueprint Path', <>An in-game prop <Tag>.bp</Tag>. Every path on a card is spawned at every coordinate of that card.</>],
          ['Coordinate',     'One placement position (X / Z from a canvas click, plus Y).'],
          ['Emitter',        <>A particle-effect <Tag>.bp</Tag> attached to each spawned prop. One is picked at random per placement from the card's allowed emitters.</>],
          ['Mirror Mode',    'How many coordinates one click makes — one, or an automatic symmetric pair.'],
        ]} />
      </Block>
    </Section>
  );
}

/* 02 — WORKFLOW — the centerpiece route */
function SectionWorkflow() {
  return (
    <Section>
      <WorkflowSection
        duration={5}
        steps={[
          { title: 'Configure the map',   body: 'Enter the Map Name (e.g. Hades_Dust.v0002). Map size is read from the map automatically. The Maps folder is set once in Settings.' },
          { title: 'Add emitters & props', body: 'Add emitter paths via the Library, then create one Prop Card per prop group and fill its blueprint paths from the Library.' },
          { title: 'Place coordinates',    body: 'The preview loads from the .scmap. Pick a mirror mode, select a card, then click the canvas to drop positions.' },
          { title: 'Generate files',       body: 'GENERATE FILES writes every _prop.bp + _script.lua, injects a props.lua chunk into the .scmap and repacks it — one click.' },
        ]}
      />
    </Section>
  );
}

/* 03 — CONFIGURATION */
function SectionConfiguration() {
  return (
    <Section>
      <Block title="Map Info">
        <KV rows={[
          ['Map Name', <>Exact folder name in <Tag>/maps</Tag>, format <Tag>MapName.vXXXX</Tag>. Omitting the version appends <Tag>.v0001</Tag>. A wrong name breaks every output path.</>],
          ['Metadata', <><Tag>+ Metadata</Tag> shows the resolved map path and the map size read from the map's <Tag>save.lua</Tag> — no manual size input. If it cannot be read, the canvas falls back to 1024.</>],
          ['Maps Folder', 'Set once in Settings. Generate refuses to run without it.'],
        ]} />
      </Block>

      <Block title="Emitters">
        <p>
          The emitter list is the pool every Prop Card draws from. Use{' '}
          <Tag>Library</Tag> to browse game, map and toolkit emitters
          (multi-select), or <Tag>Add Emitter</Tag> for an empty row to type into.
        </p>
        <KV rows={[
          ['Absolute paths', <>Paths starting with <Tag>/maps/</Tag>, <Tag>/effects/</Tag>, <Tag>/env/</Tag>, <Tag>/textures/</Tag>, <Tag>/units/</Tag> or <Tag>/projectiles/</Tag> are used as-is.</>],
          ['Anything else',  <>Treated as a file in the map's <Tag>env/props/emitter/</Tag> folder.</>],
          ['Toolkit emitters', <>Picked from the Library, they are copied into the map's <Tag>env/props/emitter/</Tag> on Generate.</>],
          ['No emitters',    <>With an empty list every placement gets the stock <Tag>destruction_explosion_concussion_ring_03_emit.bp</Tag>.</>],
        ]} />
      </Block>
    </Section>
  );
}

/* 04 — PROP CARDS */
function SectionCards() {
  return (
    <Section>
      <Block title="Prop Card">
        <p>
          Each card is one group of placements with its own blueprint paths,
          colour, emitter selection and coordinates. Only the selected card is
          expanded, and only the selected card receives new canvas clicks.
          {' '}<Tag>Add Prop Type</Tag> creates a card; deleting the last card
          resets it instead of removing it.
        </p>
      </Block>

      <Block title="Fields">
        <KV rows={[
          ['Name',   'A label for you — shown as the card title, in the legend and in the README. Not used for any file name.'],
          ['Colour', 'Click the card\'s dot to pick one of the preset swatches. Canvas marker and legend colour only — no effect on output.'],
          ['Blueprint Paths', <>One or more prop <Tag>.bp</Tag> paths, e.g. <Tag>/env/Lava/props/Trees/Groups/Dead01_Group1_prop.bp</Tag>. Every path is spawned at every coordinate — two paths on one card means two props per position. Fill them from <Tag>Library</Tag>.</>],
          ['Coordinates', <>Expand the coordinate list to edit X / Y / Z by hand. A canvas click sets Y to <Tag>2</Tag>; Y is written into the spawn script.</>],
        ]} />
      </Block>

      <Block title="Import from Map">
        <p>
          <Tag>Import from Map</Tag> asks for a map folder, unpacks its{' '}
          <Tag>.scmap</Tag> and lists every <Tag>props*.lua</Tag> chunk inside.
          Deselect the chunks you don't want, then import. Entries are grouped by
          blueprint path: a path already on a card adds its new positions to that
          card (duplicates skipped), anything else becomes a new card.
        </p>
        <p>
          Chunks written by this tab list marker paths, not the original
          blueprints — importing them gives one card per marker rather than your
          original cards.
        </p>
      </Block>
    </Section>
  );
}

/* 05 — EMITTERS PER CARD */
function SectionEmitters() {
  return (
    <Section>
      <Block title="Choosing Emitters per Card">
        <p>
          Inside each card, the collapsed <Tag>Emitters (n / total)</Tag> row
          lists every emitter from Configuration as a switch. Switch on the ones
          this card may use — lava rocks get fire, forest trees get mist. At
          generation one of the card's active emitters is picked at random for
          each placement.
        </p>
      </Block>

      <Block title="The Fallback">
        <p>
          A card with <Tag>no</Tag> emitters switched on uses <Tag>all</Tag>
          {' '}configured emitters, so a prop is never left without an effect.
          Switches only matter once at least one is on.
        </p>
      </Block>

      <Block title="Source Cards">
        <KV rows={[
          ['Use as source', 'Declares this card\'s selection as a template other cards can follow.'],
          ['Inherit from',  'On any other card, pick a source to follow it live. The card\'s own switches turn read-only while it inherits.'],
          ['Un-declaring',  'Turning a source off detaches every card that followed it.'],
        ]} />
      </Block>
    </Section>
  );
}

/* 06 — PREVIEW & CANVAS */
function SectionCanvas() {
  return (
    <Section>
      <Block title="Map Preview">
        <p>
          The preview image is read from the <Tag>.scmap</Tag> as soon as a valid
          Map Name is set. <Tag>Upload Preview</Tag> / <Tag>Replace Preview</Tag>
          {' '}overrides it with any image — useful before the .scmap exists.
        </p>
      </Block>

      <Block title="Canvas Interaction">
        <KV rows={[
          ['Click empty',  'Adds a coordinate (or a mirror pair) to the selected card.'],
          ['Click marker', 'Deletes that coordinate — and its mirror pair, if any.'],
          ['Legend',       'Lists each card with its colour and placed-point count. Click a row to select that card; the rail collapses to the panel edge.'],
          ['Hint',         'Under the canvas: the active mirror mode.'],
        ]} />
      </Block>

      <Block title="Coordinate System">
        <p>
          Origin <Tag>(0, 0)</Tag> is the north-west corner. <Tag>X</Tag> runs
          {' '}West→East, <Tag>Z</Tag> runs North→South, both scaled to the map's
          playable size. <Tag>Y</Tag> is height.
        </p>
      </Block>
    </Section>
  );
}

/* 07 — MIRROR MODES */
function SectionMirror() {
  return (
    <Section>
      <Block title="How Mirroring Works">
        <p>
          A mirror mode makes one canvas click place a second, mirrored
          coordinate automatically. The mirror math uses the map's playable size,
          so set the Map Name before placing anything. The starting mode comes
          from Settings (Diagonal if none is set).
        </p>
      </Block>

      <Block title="Undo">
        <KV rows={[
          [<Tag>Ctrl+Z</Tag>, 'Takes back the last change to the cards: a placed or deleted point, a cleared list, an edited field.'],
          [<Tag>Drag a point</Tag>, 'Moves it. Its mirrored point follows to the mirror position.'],
          [<Tag>Shift+Click</Tag>, 'Picks a point without deleting it. Dragging a picked point moves all picked points together.'],
          [<Tag>Delete</Tag>, 'Removes the picked points and their mirrored points. Esc lets them go.'],
          [<Tag>Ctrl+Y</Tag>, <>Puts it back again, as does <Tag>Ctrl+Shift+Z</Tag>.</>],
        ]} />
        <p>
          While a text field has focus, the keys undo the typing in it instead.
          A mirror pair goes and comes back together.
        </p>
      </Block>

      <Block title="Modes">
        <KV rows={[
          [<Tag>No Mirror</Tag>,  '1 click = 1 coordinate. Freeform placement for asymmetric maps.'],
          [<Tag>Diagonal</Tag>,   <>1 click = 2. Mirror at <Tag>(S−X, S−Z)</Tag> — 180° rotational symmetry.</>],
          [<Tag>Horizontal</Tag>, <>1 click = 2. Mirror at <Tag>(X, S−Z)</Tag> — North/South symmetry.</>],
          [<Tag>Vertical</Tag>,   <>1 click = 2. Mirror at <Tag>(S−X, Z)</Tag> — East/West symmetry.</>],
        ]} />
        <p>
          <Tag>S</Tag> is the playable size: on a 512 map, a Diagonal click at
          {' '}<Tag>(200, 300)</Tag> also places <Tag>(312, 212)</Tag>. Maps with
          an offset playable area are mirrored around the playable centre.
        </p>
      </Block>

      <Block title="Good to Know">
        <p>
          Mirror pairs are deleted together. Switching mode only affects new
          clicks — existing coordinates keep their pairing. To drop a single
          point on a symmetric map, switch to No Mirror for that click.
        </p>
      </Block>
    </Section>
  );
}

/* 08 — EXPORT */
function SectionExport() {
  return (
    <Section>
      <Block title="What Generate Writes">
        <p>
          For every blueprint path × coordinate on every card, Generate writes a
          marker <Tag>_prop.bp</Tag> and a <Tag>_script.lua</Tag> into
          {' '}<Tag>env/props/emitter/props/&lt;blueprint&gt;/&lt;blueprint&gt;_NN/</Tag>
          {' '}in the map folder. <Tag>props.lua</Tag> places the invisible marker;
          the marker's script spawns the real blueprint at the coordinate,
          attaches the emitter, and removes itself.
        </p>
        <p>
          Instance names come from the blueprint file name plus the coordinate
          number (<Tag>Dead01_Group1_01</Tag>). Put each blueprint on one card
          only — the same blueprint on two cards produces the same names, and
          the second card overwrites the first.
        </p>
      </Block>

      <CodeSection
        label="…_script.lua · the per-placement logic (shortened)"
        lang="lua"
        code={`local Prop = import('/lua/sim/Prop.lua').Prop

Dead01_Group1_01 = Class(Prop) {
    OnCreate = function(self)
        Prop.OnCreate(self)
        -- (guarded to run once)

        local treeGroup = CreateProp(Vector(144.5, 2.0, 140.0),
            '/env/Lava/props/Trees/Groups/Dead01_Group1_prop.bp')

        treeGroup.Trash:Add(CreateEmitterAtBone(treeGroup, -1, -1,
            '/maps/Hades_Dust.v0002/env/props/emitter/forest_mist_emit.bp'))

        self:Destroy()
    end,
}
TypeClass = Dead01_Group1_01`}
      />

      <Block title="How props.lua Reaches the Map">
        <ol>
          <li>The map's <Tag>.scmap</Tag> is unpacked to a working folder.</li>
          <li>The new <Tag>props.lua</Tag> chunk is written into it.</li>
          <li>The folder is repacked and copied back over the original <Tag>.scmap</Tag>.</li>
        </ol>
        <p>
          This needs an existing <Tag>.scmap</Tag> in the map folder — create
          the map in the editor first.
        </p>
      </Block>

      <Block title="Export Options">
        <KV rows={[
          ['Generate README', <>Writes <Tag>Props_Generation_README.txt</Tag> to the map folder: map settings, emitter list, and every card with its paths and coordinate count.</>],
          [<>Export props.lua <Tag>no SCMAP</Tag></>, 'Skips the unpack/repack and writes the raw props.lua into the map folder instead — for inspecting output or packing by hand.'],
        ]} />
        <p>
          GENERATE FILES stays disabled until at least one card has a placed
          coordinate. If <Tag>Auto-open export folder</Tag> is on in Settings,
          the map folder opens when it finishes.
        </p>
      </Block>
    </Section>
  );
}

/* 09 — TROUBLESHOOT */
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

/* ════════════════════════════════════════════════════════════════
   SECTIONS REGISTRY
   ════════════════════════════════════════════════════════════════ */

const SECTIONS = [
  { id: 'overview',      index: '01', label: 'Overview',          render: () => <SectionOverview /> },
  { id: 'workflow',      index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'configuration', index: '03', label: 'Configuration',     render: () => <SectionConfiguration /> },
  { id: 'cards',         index: '04', label: 'Prop Cards',        render: () => <SectionCards /> },
  { id: 'emitters',      index: '05', label: 'Emitters per Card', render: () => <SectionEmitters /> },
  { id: 'canvas',        index: '06', label: 'Preview & Canvas',  render: () => <SectionCanvas /> },
  { id: 'mirror',        index: '07', label: 'Mirror Modes',      render: () => <SectionMirror /> },
  { id: 'export',        index: '08', label: 'Export',            render: () => <SectionExport /> },
  { id: 'troubleshoot',  index: '09', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

/* ════════════════════════════════════════════════════════════════
   EXPORTS
   ════════════════════════════════════════════════════════════════ */

export function PropsHelp({ open, onClose, contextLabel, mapContext }) {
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

export function PropsHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

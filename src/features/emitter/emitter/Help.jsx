/**
 * Emitter help — content + HelpConsole wiring in one file.
 *
 * Usage in Emitter.jsx:
 *   import { EmitterHelp, EmitterHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .emitter-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import {
  WorkflowSection,
  TroubleshootSection,
  CodeSection,
} from '../../../design-system/components/help-panel/sections/index.js';

/* ── Destinations for the Troubleshoot section's "I don't know how…" path ── */
const HELP_LINKS = [
  { id: 'overview',      label: 'Overview',         hint: 'What the Emitter generator does and the core terms (Emitter Path, Card, Coordinate, Mirror).' },
  { id: 'workflow',      label: 'Workflow',         hint: 'Map name → emitter paths → cards & coordinates → generate.' },
  { id: 'configuration', label: 'Configuration',    hint: 'Map name, the global emitter path list, Library, _prop.bp resolving.' },
  { id: 'cards',         label: 'Emitter Cards',    hint: 'Label (= output folder), colour, per-card emitter subset, coordinate list.' },
  { id: 'grid',          label: 'Grid & Area Mask', hint: 'Grid steps, Poisson min. distance, B/W area mask and Dark Pixel Behaviour.' },
  { id: 'canvas',        label: 'Preview & Canvas', hint: 'Auto-loaded preview, click-to-place, delete, legend, mirror modes.' },
  { id: 'export',        label: 'Export',           hint: 'What Generate writes, how props.lua reaches the .scmap, README.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented',  hint: "I'm new here — what does this tab do?",            sectionIds: ['overview', 'workflow'] },
  { id: 'setup',  label: 'Setting up a run',  hint: 'Map name, emitter paths, cards.',                   sectionIds: ['configuration', 'cards'] },
  { id: 'place',  label: 'Placing emitters',  hint: 'Clicking the canvas, grids, masks, mirroring.',     sectionIds: ['canvas', 'grid'] },
  { id: 'finish', label: 'Generating output', hint: 'What Generate writes and where it ends up.',        sectionIds: ['export'] },
];

/* ── Content primitives (hc-* classes defined in HelpConsole.css) ── */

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

/* ════════════════════════════════════════════════════════════════
   SECTIONS
   ════════════════════════════════════════════════════════════════ */

/* 01 — OVERVIEW */
function SectionOverview() {
  return (
    <Section>
      <Block title="What the Emitter Generator Does">
        <p>
          The Emitter tab places ambient particle effects — dust, fog, sand, smoke —
          onto your map. You click positions on the map preview (or fill the map
          with a grid), and the tool writes the marker props that spawn each
          emitter in-game.
        </p>
        <p>
          All placements are collected into a <Tag>props.lua</Tag> chunk that is
          injected straight into your <Tag>.scmap</Tag> — no external tools like
          BrewMapTool needed.
        </p>
      </Block>

      <Block title="Key Concepts">
        <KV rows={[
          ['Emitter Path', <>An in-game <Tag>_emit.bp</Tag> effect blueprint. The tab keeps one global list of them.</>],
          ['Emitter Card', 'One group of placements — its label, canvas colour, which emitter paths it may use, and its coordinates.'],
          ['Coordinate',   'One X / Z position. One emitter is spawned per coordinate, picked at random from the card\'s paths.'],
          ['Mirror Mode',  'Whether one click places one coordinate or an automatic symmetric pair.'],
          ['Area Mask',    'A black/white image that restricts where Generate Grid may place points.'],
        ]} />
      </Block>
    </Section>
  );
}

/* 02 — WORKFLOW */
function SectionWorkflow() {
  return (
    <Section>
      <WorkflowSection
        duration={5}
        steps={[
          { title: 'Configure the map',   body: 'Enter the Map Name (e.g. Hades_Dust.v0002). Map size is read from the map automatically. The Maps folder is set once in Settings.' },
          { title: 'Add emitter paths',   body: 'In Configuration, add emitter .bp paths via the Library or by typing them. This is the global list every card draws from.' },
          { title: 'Place coordinates',   body: 'In Emitters, give each card a label, then click the canvas — or open Grid Placement and Generate Grid to cover the map.' },
          { title: 'Generate files',      body: 'Generate Files writes the marker props and scripts, injects a props.lua chunk into the .scmap and repacks it — in one click.' },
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
          ['Map Name', <>Exact folder name in <Tag>/maps</Tag>, format <Tag>MapName.vXXXX</Tag>. Omitting the version appends <Tag>.v0001</Tag>. Every output path is built from it.</>],
          ['Metadata', <><Tag>+ Metadata</Tag> shows the resolved map folder and the detected size in units and km (plus the playable size if it differs).</>],
          ['Map Size', 'Read automatically from the map — no manual input. All canvas and grid coordinates scale with it; without a valid map it falls back to 1024.'],
        ]} />
      </Block>

      <Block title="Emitter Paths">
        <p>
          One global list of emitter blueprints. Every card draws from it — by
          default a card uses all of them, one picked at random per coordinate.
        </p>
        <KV rows={[
          ['Library',     'Browse and pick emitters instead of typing paths. Toolkit-bundled emitters are copied into the map on Generate.'],
          ['Add Emitter', 'Adds an empty row for a typed path; × removes a row.'],
          ['Game paths',  <>Paths starting with <Tag>/effects/</Tag>, <Tag>/env/</Tag> or <Tag>/maps/</Tag> are used as-is. Anything else is pointed at <Tag>/maps/&lt;map&gt;/env/props/emitter/&lt;file&gt;</Tag>.</>],
          ['_prop.bp',    <>A path ending in <Tag>_prop.bp</Tag> is a prop wrapper, not an effect. The tab tries to resolve it to the matching <Tag>_emit.bp</Tag>; if one is left over, Generate warns you before writing.</>],
        ]} />
      </Block>
    </Section>
  );
}

/* 04 — EMITTER CARDS */
function SectionCards() {
  return (
    <Section>
      <Block title="Emitter Card">
        <p>
          Each card is one group of placements. Only the selected card receives
          canvas clicks and shows its settings. Add cards with
          {' '}<Tag>Add Emitter Card</Tag>; <Tag>Delete All</Tag> resets to a single empty card.
        </p>
        <KV rows={[
          ['Label',      <>Names the card in the legend <em>and</em> its output folder: <Tag>env/props/emitter/plain/&lt;Label&gt;/</Tag> (spaces become <Tag>_</Tag>, other symbols are dropped). Empty = <Tag>emitter</Tag>.</>],
          ['Colour Dot', 'Canvas marker colour — visual only. New cards get a random colour; click the dot to pick one.'],
          ['Emitters (n / m)', 'Toggle which of the global emitter paths this card may use. None toggled = all of them.'],
          ['Coordinates', <>The X / Z list, filled by canvas clicks or Generate Grid. Edit values directly, <Tag>Add Coordinate</Tag> for a manual row, × or <Tag>Delete All</Tag> to remove.</>],
        ]} />
      </Block>

      <Block title="Good to Know">
        <p>
          Give every card a <Tag>unique label</Tag>. Two cards with the same label
          (or both empty) write into the same folder, and the second overwrites the
          first card's emitter files.
        </p>
      </Block>
    </Section>
  );
}

/* 05 — GRID & AREA MASK */
function SectionGrid() {
  return (
    <Section>
      <Block title="Grid Placement (per card)">
        <KV rows={[
          ['X / Z Step',    'Spacing between grid points in world units. A 1024 map at step 64 gives 16 × 16 = 256 points.'],
          ['Generate Grid', 'Replaces the card\'s coordinates with a fresh grid over the whole map. Enabled once both steps are set. Mirror mode adds a pair for each point.'],
        ]} />
      </Block>

      <Block title="Placement Settings (all cards)">
        <KV rows={[
          ['Poisson Min. Distance', <>Applies to grid generation only. <Tag>0</Tag> = exact grid. Above 0, each point is jittered by up to that distance and dropped if it lands closer than that to a point already placed. Roughly half the grid step gives an organic look; at or above the step, many points are dropped.</>],
          ['Area Mask',             <>A black/white image stretched over the whole map. Pixels with brightness above <Tag>127</Tag> allow placement; darker ones block it. A thumbnail and the pixel size show once loaded.</>],
        ]} />
      </Block>

      <Block title="Dark Pixel Behaviour">
        <KV rows={[
          [<Tag>Slide Right</Tag>, 'A blocked grid point moves right (increasing X) until it finds a bright pixel; it is dropped if it hits the map edge first. Default.'],
          [<Tag>Slide Left</Tag>,  'Same, moving left (decreasing X).'],
          [<Tag>Ignore</Tag>,      'A blocked point is simply dropped. The output gaps match the dark areas exactly.'],
        ]} />
        <p>
          The mask only filters <Tag>Generate Grid</Tag> — canvas clicks are never
          filtered. Slide modes can bunch points along the edge of a valid zone;
          use Ignore if you would rather have gaps. If the wrong zones are excluded,
          invert the image before loading it.
        </p>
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
          The preview is read from the <Tag>.scmap</Tag> as soon as a valid Map
          Name is set. <Tag>Upload Preview</Tag> / <Tag>Replace Preview</Tag> loads
          any image instead — reference only, it never affects coordinates or output.
        </p>
      </Block>

      <Block title="Canvas Interaction">
        <KV rows={[
          ['Click empty',  'Adds a coordinate to the selected card (and its mirror, if a mirror mode is on).'],
          ['Click a point','Deletes it — together with its mirror partner if it was placed as a pair. There is no undo.'],
          ['Legend',       'Lists every card with its colour and point count. Click a row to select that card; the rail can be collapsed.'],
        ]} />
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

      <Block title="Mirror Modes">
        <KV rows={[
          [<Tag>No Mirror</Tag>,  '1 click = 1 coordinate.'],
          [<Tag>Diagonal</Tag>,   <>1 click = 2. Partner at <Tag>(mapSize−X, mapSize−Z)</Tag> — 180° rotational symmetry.</>],
          [<Tag>Horizontal</Tag>, <>1 click = 2. Partner at <Tag>same X, mapSize−Z</Tag> — North/South symmetry.</>],
          [<Tag>Vertical</Tag>,   <>1 click = 2. Partner at <Tag>mapSize−X, same Z</Tag> — East/West symmetry.</>],
        ]} />
        <p>
          Diagonal is the default. Switching mode only affects new points;
          existing pairs stay linked.
        </p>
      </Block>
    </Section>
  );
}

/* 07 — EXPORT */
function SectionExport() {
  return (
    <Section>
      <Block title="What Generate Writes">
        <p>
          For each card, one marker <Tag>emitter_prop.bp</Tag> + <Tag>emitter_script.lua</Tag>
          {' '}pair is written per emitter path the card uses — not per coordinate.
          Each coordinate then becomes one <Tag>props.lua</Tag> entry pointing at one
          of those pairs, chosen at random.
        </p>
        <CodeSection
          label="output layout"
          lang="plain"
          code={`maps/MyMap.v0001/
  MyMap.scmap                       ← props.lua injected, repacked in place
  Emitter_Generation_README.txt     ← if Generate README is on
  env/props/emitter/
    <emitter>.bp                    ← toolkit emitters copied from the Library
    plain/<Label>/
      emitter_01/emitter_prop.bp
      emitter_01/emitter_script.lua
      emitter_02/…                  ← one folder per emitter path`}
        />
        <CodeSection
          label="emitter_script.lua"
          lang="lua"
          code={`local Prop = import('/lua/sim/Prop.lua').Prop

Dust_emitter_01 = Class(Prop) {
    OnCreate = function(self)
        Prop.OnCreate(self)
        CreateEmitterAtBone(self, -2, -1, '/effects/emitters/…_emit.bp')
    end,
}

TypeClass = Dust_emitter_01`}
        />
      </Block>

      <Block title="How props.lua Reaches the Map">
        <p>
          By default the map's <Tag>.scmap</Tag> is unpacked, the <Tag>props.lua</Tag>
          {' '}chunk is written into it, and it is repacked and copied back over the
          original. The map folder must already contain a <Tag>.scmap</Tag>.
          The chunk is named <Tag>props.lua</Tag>, or the next free
          {' '}<Tag>propsN.lua</Tag> if such files already sit in the map folder.
        </p>
      </Block>

      <Block title="Export Settings">
        <KV rows={[
          ['Generate README file',        <>Writes <Tag>Emitter_Generation_README.txt</Tag> to the map folder: map settings, mirror and mask mode, every card with its folder and point count, and the emitter paths.</>],
          ['Export props.lua (no SCMAP)', 'Skips the unpack/repack and writes the raw props.lua into the map folder instead — for inspecting output or packing by hand.'],
        ]} />
      </Block>
    </Section>
  );
}

/* 08 — TROUBLESHOOT */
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
  { id: 'cards',         index: '04', label: 'Emitter Cards',     render: () => <SectionCards /> },
  { id: 'grid',          index: '05', label: 'Grid & Area Mask',  render: () => <SectionGrid /> },
  { id: 'canvas',        index: '06', label: 'Preview & Canvas',  render: () => <SectionCanvas /> },
  { id: 'export',        index: '07', label: 'Export',            render: () => <SectionExport /> },
  { id: 'troubleshoot',  index: '08', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

/* ════════════════════════════════════════════════════════════════
   EXPORTS
   ════════════════════════════════════════════════════════════════ */

export function EmitterHelp({ open, onClose, contextLabel, mapContext }) {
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

export function EmitterHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

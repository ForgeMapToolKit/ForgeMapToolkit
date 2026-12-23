/**
 * RockErosion help — content + HelpConsole wiring in one file.
 *
 * Usage in RockErosion.jsx:
 *   import { RockErosionHelp, RockErosionHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .rockerosion-tab — accent inherited automatically.
 * Every default and label below is taken from Rules.jsx, Channels.jsx,
 * Configuration.jsx and placement.js — re-check them there when those change.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import {
  WorkflowSection,
  TroubleshootSection,
  CodeSection,
} from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview',  label: 'Overview',          hint: 'What the tab does, and the two placement styles.' },
  { id: 'workflow',  label: 'Workflow',          hint: 'Map → masks → rules → preview → generate.' },
  { id: 'config',    label: 'Configuration',     hint: 'Map name, what is read from the map, grid resolution, seed.' },
  { id: 'channels',  label: 'Erosion Channels',  hint: 'The four Gaea masks, Invert, and the heightmap slot.' },
  { id: 'rules',     label: 'Placement Rules',   hint: 'Blueprint pools, the Library, and why reclaim mass matters.' },
  { id: 'rockfall',  label: 'Rockfall',          hint: 'Rocks breaking off cliffs and rolling out below them.' },
  { id: 'scatter',   label: 'Mask Scatter',      hint: 'Rock fields wherever the masks allow, density and diffusion.' },
  { id: 'prefs',     label: 'Mask Preferences',  hint: 'Prefer Low / High and what Strength does to a mask.' },
  { id: 'preview',   label: 'Preview & Mirror',  hint: 'Legend, warnings in the hint line, half-map mirroring.' },
  { id: 'export',    label: 'Export',            hint: 'What Generate Rocks writes and where.' },
  { id: 'problems',  label: 'Common Problems',   hint: 'No rocks, too few rocks, rocks in the wrong place.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented',    hint: 'What does this tab do?',                    sectionIds: ['overview', 'workflow'] },
  { id: 'setup',  label: 'Inputs',              hint: 'The map, the Gaea masks, the seed.',        sectionIds: ['config', 'channels'] },
  { id: 'rules',  label: 'Shaping the rocks',   hint: 'Rules, the two styles, mask preferences.',  sectionIds: ['rules', 'rockfall', 'scatter', 'prefs'] },
  { id: 'finish', label: 'Checking and output', hint: 'Preview, mirror, generate, fixing results.', sectionIds: ['preview', 'export', 'problems'] },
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

function SectionOverview() {
  return (
    <Section>
      <Block title="What Rock Erosion Does">
        <p>
          This tab scatters rock props over a map procedurally — nothing is placed
          by hand. You describe <em>where</em> rocks belong with Placement Rules,
          watch the result on the preview, and Generate Rocks writes them into the
          map&apos;s <Tag>.scmap</Tag> as a <Tag>props.lua</Tag> chunk.
        </p>
        <p>
          Every rule uses one of two styles. <strong>Rockfall</strong> reads the
          real terrain out of the <Tag>.scmap</Tag> and drops rock below its
          cliffs. <strong>Mask Scatter</strong> places a rock field wherever your
          Gaea erosion masks allow it.
        </p>
      </Block>

      <Block title="Presets">
        <p>
          <strong>Save Current as Preset</strong> in Rules saves the rules, the grid and the reclaim values under a name; a click on it puts the values
          back. Loaded channels stay out: they belong to one map. Presets are kept by the app, not in the map, so they
          work on every map.
        </p>
      </Block>

      <Block title="Key Concepts">
        <KV rows={[
          ['Placement Rule',  'One named card: a blueprint pool, a placement style and how it reacts to each mask. Rules are placed in order and share one spacing grid, so rocks of different rules never overlap.'],
          ['Rockfall',        'Rocks break off ground steeper than the cliff angle, roll downhill and run out past the cliff foot. Needs the map’s terrain.'],
          ['Mask Scatter',    'A jittered grid over the map; each cell keeps one rock with a probability set by Density and the masks.'],
          ['Erosion Channels','Greyscale Gaea exports — Slope, Flow Accumulation, Curvature, Deposition / Sediment.'],
          ['Keep-clear zones',<>Mass extractors and <Tag>ARMY_</Tag> spawn markers are read from the map and kept free of rocks automatically.</>],
        ]} />
      </Block>
    </Section>
  );
}

function SectionWorkflow() {
  return (
    <Section>
      <WorkflowSection
        duration={5}
        steps={[
          { title: 'Enter the map',       body: 'Type the Map Name. Size, preview, terrain heights and mex / spawn positions are read from the map folder automatically. The Maps Folder itself is set once in Settings.' },
          { title: 'Load the masks',      body: 'Drop your Gaea exports into Erosion Channels. Rockfall works without any mask; Mask Scatter without masks simply fills the map evenly.' },
          { title: 'Build the rules',     body: 'Add blueprints through the Library (it also records reclaim mass, which sizes the rocks), pick Rockfall or Mask Scatter, and tune the numbers.' },
          { title: 'Read the preview',    body: 'Dots and the legend update live. The hint line under the preview reports the rock count, the mirror and any warning a rule produced. Randomize Seed for a different layout.' },
          { title: 'Generate',            body: 'Generate Rocks unpacks the .scmap, writes the rocks, records a History snapshot and repacks — or writes props.lua only, if you chose that.' },
        ]}
      />
    </Section>
  );
}

function SectionConfig() {
  return (
    <Section>
      <Block title="Map Info">
        <KV rows={[
          ['Map Name',  <>The map&apos;s folder name inside your maps folder, e.g. <Tag>Hades_Dust.v0002</Tag>. Without a version suffix <Tag>.v0001</Tag> is appended.</>],
          ['Metadata',  '+ Metadata shows the resolved folder path, the map size in units and km, and the playable area when it differs from the full map.'],
          ['Read from the map', 'The playable size and offset, the preview image, the terrain heightmap and water level, and the mex and spawn markers. If the size cannot be read, 1024 is assumed.'],
          ['Maps Folder', 'Not set here — it comes from Settings and is shared by every tab.'],
        ]} />
      </Block>
      <Block title="Sampling">
        <KV rows={[
          ['Grid Resolution', <>Default <Tag>128</Tag>. Cells per side of the Mask Scatter grid — <Tag>128</Tag> means 128 × 128 candidate positions. Rockfall does not use it.</>],
          ['Randomize Seed',  'Same settings, new layout. The seed is not saved, so reopening the tab also gives a fresh layout — the layout that counts is the one on screen when you generate.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionChannels() {
  return (
    <Section>
      <Block title="Four Masks, Read Literally">
        <p>
          Each slot takes a greyscale image — typically a Gaea export — and FMT
          uses its brightness as is, stretched over the playable area. No curves
          or noise are added; the meaning is whatever Gaea computed. What a mask
          <em> does</em> is decided per rule, in Mask Preferences.
        </p>
        <KV rows={[
          ['Slope',                 'Optional. Without an upload the real slope of the .scmap terrain is used instead (0° black … 90° white).'],
          ['Flow Accumulation',     'Where runoff gathers — the drainage lines.'],
          ['Curvature',             'Convex ridges versus concave hollows.'],
          ['Deposition / Sediment', 'Where Gaea’s erosion dropped material — the talus aprons. In Mask Scatter it also sets rock size.'],
          ['Invert',                'Appears once a mask is loaded. Flips that mask for every rule.'],
        ]} />
      </Block>
      <Block title="Heightmap">
        <p>
          Used only to orient Mask Scatter rocks across the slope. Without it the
          tab uses the terrain from the <Tag>.scmap</Tag>; with neither, the
          heading is random. Rockfall headings are always random.
        </p>
      </Block>
      <Block title="Not Saved">
        <p>
          Masks and the heightmap live for the session only — they are too large
          for the saved tab state. Re-upload them after restarting the app.
        </p>
      </Block>
    </Section>
  );
}

function SectionRules() {
  return (
    <Section>
      <Block title="A Rule Card">
        <KV rows={[
          ['Name',            'Shown in the legend and the README. Colour is for the preview only.'],
          ['Blueprint Paths', <>Game paths such as <Tag>/env/Rocks/Rock01_prop.bp</Tag>. A new empty row appears as soon as the last one is filled.</>],
          ['Library',         'Browse the scanned props and add several at once. It also records each prop’s reclaim mass and energy.'],
          ['Placement Style', <><Tag>Rockfall (below cliffs)</Tag> — the default for new rules — or <Tag>Mask Scatter</Tag>. The fields below change with the style.</>],
          ['Delete All',      'Resets to one empty rule. Deleting the only remaining rule resets it the same way.'],
        ]} />
      </Block>
      <Block title="Templates">
        <p>
          A template sets style, amounts and masks for a typical look; the name,
          the blueprints and everything below stay editable.
        </p>
        <KV rows={[
          ['Scree below cliffs', 'Rockfall off the cliffs, in short fans at their feet.'],
          ['Boulder field',      'A loose field of rocks on gentle ground, where the slope mask is low.'],
          ['Debris in gullies',  'Rubble where water runs and settles: high flow and deposition.'],
          ['Lone boulders',      'Single big rocks far apart, on flat ground.'],
        ]} />
      </Block>
      <Block title="The Two Styles">
        <KV rows={[
          ['Rockfall',     'Rocks break off the cliffs of the loaded map and roll out below them; big ones farther. Needs the .scmap.'],
          ['Mask Scatter', 'Rocks wherever the masks allow, one per kept grid cell.'],
        ]} />
      </Block>
      <Block title="Why Reclaim Mass Matters">
        <p>
          Within a rule, blueprints are ranked by reclaim mass. Light ones are
          picked more often (many small, few big), heavy ones claim a larger
          spacing radius, and in Rockfall heavy boulders roll farthest. Paths
          typed by hand have no known mass and are all treated alike — add them
          through the Library to get the size behaviour.
        </p>
      </Block>
      <Block title="Rule Order">
        <p>
          Rules run top to bottom and every rock reserves its spot. An earlier
          rule therefore claims space first; reorder by deleting and re-adding
          if a later rule is being crowded out.
        </p>
      </Block>
    </Section>
  );
}

function SectionRockfall() {
  return (
    <Section>
      <Block title="How A Rockfall Is Simulated">
        <p>
          Each event starts on a random stretch of cliff — terrain steeper than
          the Cliff Angle — and releases a small cluster of rocks. Every rock
          rolls down the steepest descent until the ground flattens below 12°,
          then keeps running in its fall direction with some spread. The run-out
          grows with the height it fell, with Runout, and with the
          blueprint&apos;s mass. A rock only comes to rest on ground of 25° or
          less, never under water and never inside a keep-clear zone.
        </p>
      </Block>
      <Block title="Fields">
        <KV rows={[
          ['Rocks (per side)', <>Default <Tag>150</Tag>. Rocks this rule places; with a mirror the twin side gets the same number again.</>],
          ['Cliff Angle °',    <>Default <Tag>35</Tag>. Ground steeper than this sheds rock. Lower it on gentle maps.</>],
          ['Runout',           <>Default <Tag>50</Tag> (0–100). How far rocks roll past the cliff foot.</>],
          ['Rocks per Event',  <>Default <Tag>6</Tag>. Higher means fewer, bigger debris fans with gaps between them.</>],
          ['Spacing',          <>Default <Tag>1</Tag>. Minimum gap in world units, scaled up for heavier blueprints.</>],
        ]} />
      </Block>
      <Block title="Landing Filter">
        <p>
          For a Rockfall rule the masks act on the <em>landing spot</em>. A good
          start is Deposition on Prefer High — that is the talus apron Gaea
          already found — and Flow on Prefer Low to keep runoff channels clear.
        </p>
      </Block>
      <Block title="Needs The Terrain">
        <p>
          Rockfall reads the heightmap inside the <Tag>.scmap</Tag>. Without a
          readable map, with no ground steeper than the Cliff Angle, or when it
          cannot fit every rock, the rule says so in the hint line under the
          preview.
        </p>
      </Block>
    </Section>
  );
}

function SectionScatter() {
  return (
    <Section>
      <Block title="How Mask Scatter Works">
        <p>
          The map is split into Grid Resolution × Grid Resolution cells, each
          with one jittered candidate position. A cell keeps its rock with a
          probability of Density times the mask factors. Ground steeper than 45°
          and water are skipped, and every rock keeps its spacing.
        </p>
      </Block>
      <Block title="Fields">
        <KV rows={[
          ['Density',   <>Default <Tag>100</Tag> (%). Share of candidate cells kept where the masks fully allow it.</>],
          ['Diffusion', <>Default <Tag>0</Tag> (0–100). Pulls each position towards a random point on the map; at 100 rocks land anywhere. The masks are read at the final position.</>],
          ['Spacing',   <>Default <Tag>1</Tag>. As in Rockfall — minimum gap in world units, larger for heavier blueprints.</>],
        ]} />
      </Block>
      <Block title="Size And Heading">
        <KV rows={[
          ['Size',    <>With a Deposition mask loaded, scale runs from <Tag>0.5</Tag> (black) to <Tag>1.75</Tag> (white). Without one every rock is <Tag>1</Tag>.</>],
          ['Heading', 'Turned across the downslope with ±30° variation, from the uploaded heightmap or else the .scmap terrain.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionPrefs() {
  return (
    <Section>
      <Block title="One Row Per Mask">
        <p>
          Every rule has a row for Slope, Flow Accumulation, Curvature and
          Deposition / Sediment: <Tag>Ignore</Tag>, <Tag>Prefer Low</Tag> or
          {' '}<Tag>Prefer High</Tag>, plus a Strength. A row marked
          {' '}<em>(no mask uploaded)</em> has no effect — except Slope, which falls
          back to the real terrain slope. The factors of all rows multiply.
        </p>
      </Block>
      <Block title="Strength (default 100)">
        <KV rows={[
          ['0',       'No influence.'],
          ['1 – 50',  'Blends towards the mask value. At 50 the probability is the mask brightness itself; black removes everything.'],
          ['51 – 99', 'Sharpens around mid-grey.'],
          ['100',     'Hard black / white cut at 50 % grey — the mask becomes a stencil.'],
        ]} />
      </Block>
      <Block title="Prefer Low vs Invert">
        <p>
          Prefer Low reads a mask upside down for one rule. The Invert switch on
          the channel flips it for every rule.
        </p>
      </Block>
    </Section>
  );
}

function SectionPreview() {
  return (
    <Section>
      <Block title="The Preview">
        <KV rows={[
          ['Background',  'Loaded from the .scmap automatically.'],
          ['Dots',        'One per rock, in its rule’s colour. Updates whenever a rule, mask, map value or the seed changes.'],
          ['Rule Legend', 'Rock count per rule, plus total reclaim mass and energy when known. Click a row to select that rule; the rail collapses.'],
          ['Hint line',   'Rock count · mirror state · any warning a rule raised (no terrain, no cliffs, not enough room).'],
          ['Overlay',     'The dropdown next to the mirror lays what the rules read over the 2D map. Cliffs ≥ N° marks the ground the selected rockfall rule counts as cliff, in its colour, from the same heightmap slope the placement tests: change the Cliff Angle and the band follows. Each loaded Gaea channel (Slope, Flow, Curvature, Deposition) shows as it is read, invert applied.'],
        ]} />
      </Block>
      <Block title="Mirror Modes">
        <p>
          With a mirror, rocks are generated on one half of the map only and each
          one gets its twin on the other half; both spots must be free. The
          result is exactly symmetric and the density you set is the density you
          get, while the total rock count doubles. The default comes from
          Settings.
        </p>
        <KV rows={[
          ['No Mirror',  'The whole map, each rock once.'],
          ['Diagonal',   'Twin at the point opposite the map centre — X and Z both flipped.'],
          ['Horizontal', 'Twin across the horizontal centre line — Z flipped.'],
          ['Vertical',   'Twin across the vertical centre line — X flipped.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionExport() {
  return (
    <Section>
      <Block title="Generate Rocks">
        <p>
          Enabled once a rule has a blueprint path. It needs the Maps Folder from
          Settings, a Map Name and at least one rock on the preview.
        </p>
        <KV rows={[
          ['Into the .scmap', 'Default. Unpacks the map’s .scmap, writes the rocks, records a snapshot for the History tab, repacks and copies the .scmap back.'],
          ['Export props.lua (no SCMAP)', 'Writes the rock files into the map folder and leaves the .scmap untouched.'],
          ['Chunks',          'Up to 5,000 rocks per file — props.lua first, numbered files after it.'],
          ['README',          <><Tag>RockErosion_Generation_README.txt</Tag> in the map folder: total, mode, files written and a per-rule, per-blueprint count.</>],
        ]} />
      </Block>
      <Block title="One Entry">
        <CodeSection
          label="props.lua · one rock"
          lang="lua"
          code={`return {
    {
        path = "/env/Rocks/Rock01_prop.bp",
        position = { 412.37, 63.18, 288.02 },   -- X, terrain height, Z
        rotationX = { 0.8660, 0, -0.5000 },     -- heading as a rotation matrix
        rotationY = { 0, 1, 0 },
        rotationZ = { 0.5000, 0, 0.8660 },
        scale = { 1.0000, 1.0000, 1.0000 },     -- uniform; from Deposition in Mask Scatter
    },
}`}
        />
      </Block>
      <Block title="Work On A New Version">
        <p>
          A run writes <Tag>props.lua</Tag> and can replace one that is already
          there. Generate into a fresh map version when the map already carries
          props you want to keep.
        </p>
      </Block>
    </Section>
  );
}

function SectionProblems() {
  return (
    <Section>
      <Block title="Common Problems">
        <KV rows={[
          ['No dots at all',              'Does a rule have a blueprint path? A Rockfall rule also needs the map name to resolve to a readable .scmap — check the hint line.'],
          ['“no ground steeper than …”',  'The map has no cliffs at that angle. Lower Cliff Angle.'],
          ['“placed X of Y”',             'Not enough free room below the cliffs. Lower Spacing, loosen the landing filter, or ask for fewer rocks.'],
          ['Mask Scatter places nothing', 'A row on Prefer High / Low at Strength 100 is a hard stencil — check that its mask has bright (or dark) areas, or lower the Strength.'],
          ['All rocks the same size',     'Sizes come from reclaim mass. Add the blueprints through the Library rather than typing them.'],
          ['Masks gone after restart',    'They are not saved. Upload them again.'],
          ['Rocks outside the masked area', 'Diffusion moves rocks away from their cell. Set it back towards 0.'],
        ]} />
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
  { id: 'overview',     index: '01', label: 'Overview',          render: () => <SectionOverview /> },
  { id: 'workflow',     index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'config',       index: '03', label: 'Configuration',     render: () => <SectionConfig /> },
  { id: 'channels',     index: '04', label: 'Erosion Channels',  render: () => <SectionChannels /> },
  { id: 'rules',        index: '05', label: 'Placement Rules',   render: () => <SectionRules /> },
  { id: 'rockfall',     index: '06', label: 'Rockfall',          render: () => <SectionRockfall /> },
  { id: 'scatter',      index: '07', label: 'Mask Scatter',      render: () => <SectionScatter /> },
  { id: 'prefs',        index: '08', label: 'Mask Preferences',  render: () => <SectionPrefs /> },
  { id: 'preview',      index: '09', label: 'Preview & Mirror',  render: () => <SectionPreview /> },
  { id: 'export',       index: '10', label: 'Export',            render: () => <SectionExport /> },
  { id: 'problems',     index: '11', label: 'Common Problems',   render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '12', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function RockErosionHelp({ open, onClose, contextLabel, mapContext }) {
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

export function RockErosionHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

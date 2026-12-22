/**
 * TreeMap help — content + HelpConsole wiring in one file.
 *
 * Usage in Trees.jsx:
 *   import { TreesHelp, TreesHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .treemap-tab — accent inherited automatically.
 * Every default and label below is taken from Trees.jsx, Configuration.jsx,
 * Channels.jsx and Cards.jsx — re-check them there when those change.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import {
  WorkflowSection,
  TroubleshootSection,
  CodeSection,
} from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',         hint: 'What TreeMap does and how a prop gets placed.' },
  { id: 'workflow', label: 'Workflow',         hint: 'Map → masks → prop cards → preview → generate.' },
  { id: 'config',   label: 'Configuration',    hint: 'Map name, grid resolution, density multiplier, diffusion, seed.' },
  { id: 'channels', label: 'Channels',         hint: 'Density map, treeline heightmap and the exclusion zone.' },
  { id: 'treeline', label: 'Treeline',         hint: 'The four treeline values and how the fade bands work.' },
  { id: 'cards',    label: 'Prop Cards',       hint: 'Blueprints, overrides, terrain rules and per-card masks.' },
  { id: 'preview',  label: 'Preview & Mirror', hint: 'Legend, live counts, and what the mirror does to the output.' },
  { id: 'export',   label: 'Export',           hint: 'What Generate Props writes and where.' },
  { id: 'problems', label: 'Common Problems',  hint: 'No props, too many props, props in the wrong place.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented',    hint: 'What does this tab do?',                      sectionIds: ['overview', 'workflow'] },
  { id: 'masks',  label: 'Masks and density',   hint: 'Where props go and how many.',                sectionIds: ['config', 'channels', 'treeline'] },
  { id: 'cards',  label: 'Prop types',          hint: 'Setting up and overriding individual cards.', sectionIds: ['cards'] },
  { id: 'finish', label: 'Checking and output', hint: 'Preview, mirror, generate, fixing results.',  sectionIds: ['preview', 'export', 'problems'] },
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
      <Block title="What TreeMap Does">
        <p>
          TreeMap distributes props — usually trees — from painted greyscale
          masks. A grid of sample points is laid over your Density Map; at every
          point each Prop Card rolls whether it places one of its blueprints
          there. Generate Props writes the result into the map&apos;s
          {' '}<Tag>.scmap</Tag> as a <Tag>props.lua</Tag> chunk.
        </p>
      </Block>
      <Block title="Presets">
        <p>
          <strong>Save Current as Preset</strong> in Configuration saves the rule set (densities, treelines, grid and the prop cards) under a name; a click on it puts the values
          back. Uploaded masks stay out: they belong to one map. Presets are kept by the app, not in the map, so they
          work on every map.
        </p>
      </Block>

      <Block title="How One Point Is Decided">
        <KV rows={[
          ['1 · Exclusion Zone', 'White here blocks every card.'],
          ['2 · Determine Area', 'If the card has one, black here blocks this card.'],
          ['3 · Probability',    <><Tag>brightness / 255 × Density Multiplier × treeline factor</Tag>, using the card&apos;s own density map if it has one.</>],
          ['4 · Diffusion',      'The placed prop may be pulled away from the point towards a random spot on the map.'],
          ['5 · Terrain Rules',  'Water and slope limits are checked at the final position, when the .scmap terrain is readable.'],
        ]} />
        <p>
          Cards roll independently and keep no distance from each other, so two
          cards can place on the same point.
        </p>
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
          { title: 'Enter the map',      body: 'Type the Map Name. Size, preview and terrain heights are read from the map folder automatically. The Maps Folder itself is set once in Settings.' },
          { title: 'Upload the masks',   body: 'The Density Map is required — without it nothing is placed. Add a Treeline Heightmap and an Exclusion Zone if you need them.' },
          { title: 'Set up prop cards',  body: 'One card per prop type. Add blueprints through the Library, then use the card’s own overrides, terrain rules and masks where one type should behave differently.' },
          { title: 'Tune on the preview', body: 'Dots and legend counts update live. Adjust Density Multiplier and Grid Resolution, and try a few seeds with Randomize Seed.' },
          { title: 'Generate',           body: 'Generate Props unpacks the .scmap, writes the props, records a History snapshot and repacks — or writes props.lua only, if you chose that.' },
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
          ['Map Name',   <>The map&apos;s folder name inside your maps folder, e.g. <Tag>Hades_Dust.v0002</Tag>. Without a version suffix <Tag>.v0001</Tag> is appended.</>],
          ['Metadata',   '+ Metadata shows the resolved folder path, the map size in units and km, and the playable area when it differs from the full map.'],
          ['Read from the map', 'The playable size and offset, the preview image, and the terrain heightmap and water level. If the size cannot be read, 1024 is assumed.'],
          ['Maps Folder', 'Not set here — it comes from Settings and is shared by every tab.'],
        ]} />
      </Block>
      <Block title="Sampling">
        <KV rows={[
          ['Grid Resolution', <>Default <Tag>100</Tag>, 1–2000. Sample points per side, laid over the Density Map — the badge shows the total (<Tag>100</Tag> → 10,000 points). Each point sits at a random spot inside its cell.</>],
          ['Minimum Distance', <>Default <Tag>0</Tag> (off), up to <Tag>64</Tag> map units. No two props stand closer than this, mirror images included. The grid points are visited in an order shuffled from the seed and each one too close to a prop already kept is dropped, so clumps and grid rows thin out while the masks still decide where props go. Raise Density Multiplier with it to keep the count.</>],
          ['Randomize Seed',  'Same settings, new layout. The seed is not saved, so reopening the tab also gives a fresh layout.'],
        ]} />
      </Block>
      <Block title="Generation">
        <KV rows={[
          ['Density Multiplier', <>Default <Tag>1.0</Tag>. Multiplies the probability at every point. Values above 1 saturate: bright areas are already at 100 %, only grey areas get denser.</>],
          ['Diffusion (0–100)',  <>Default <Tag>0</Tag>. Pulls each placed prop towards a random point on the map; at 100 props land anywhere. The masks were read at the original point, so high values carry props out of masked areas.</>],
        ]} />
        <p>
          Every card uses these two values unless its own Density &amp; Diffusion
          Override is open.
        </p>
      </Block>
    </Section>
  );
}

function SectionChannels() {
  return (
    <Section>
      <Block title="The Global Masks">
        <KV rows={[
          ['Density Map',        'Required. Greyscale, stretched over the playable area: white = every point places, black = none, grey in proportion. Its pixel size is the reference for the other masks.'],
          ['Treeline Heightmap', 'Optional. A greyscale heightmap that limits props to a height band — see the Treeline section. The four sliders appear once it is loaded. Any resolution; it is rescaled.'],
          ['Exclusion Zone',     'Optional. White (above mid-grey) blocks every card, before anything else is checked.'],
        ]} />
      </Block>
      <Block title="Matching Sizes">
        <p>
          The Exclusion Zone, a card&apos;s Determine Area and a card&apos;s Prop
          Density Map are read pixel for pixel against the Density Map. Export
          them at the same resolution, or they will not line up.
        </p>
      </Block>
      <Block title="Not Saved">
        <p>
          Masks are kept for the session only — they are too large for the saved
          tab state. Card settings are saved; the images on them are not.
          Re-upload after restarting the app.
        </p>
      </Block>
    </Section>
  );
}

function SectionTreeline() {
  return (
    <Section>
      <Block title="Four Values, Two Fades">
        <p>
          Heights are the heightmap brightness, 0–255. Props are at full density
          inside the band, fade out towards both edges and stop at the limits.
        </p>
        <KV rows={[
          ['Treeline Cutoff',    <>Default <Tag>200</Tag>. At or above this height nothing is placed.</>],
          ['Gradient Width',     <>Default <Tag>30</Tag>. Props thin out over this many steps below the Cutoff. <Tag>0</Tag> gives a hard line.</>],
          ['Treeline Min',       <>Default <Tag>0</Tag>. At or below this height nothing is placed.</>],
          ['Min Gradient Width', <>Default <Tag>30</Tag>. Props fade in over this many steps above the Min.</>],
        ]} />
        <p>
          With the defaults, full density runs from 30 to 170, fading in between
          0 and 30 and out between 170 and 200. To keep the lowlands at full
          density set Min Gradient Width to <Tag>0</Tag> as well — Min alone
          does not switch the lower fade off.
        </p>
      </Block>
      <Block title="Per-Card Treeline">
        <p>
          A card can bring its own heightmap and values under Custom Treeline.
          While that heightmap is loaded it replaces the global treeline for the
          card. Its upper Gradient Width is fixed at 30.
        </p>
      </Block>
    </Section>
  );
}

function SectionCards() {
  return (
    <Section>
      <Block title="A Prop Card">
        <KV rows={[
          ['Name',            'Shown in the legend and the README. Colour is for the preview only.'],
          ['Blueprint Paths', <>Game paths such as <Tag>/env/Lava/props/Trees/Groups/Dead01_Group1_prop.bp</Tag>. One is picked at random per prop.</>],
          ['Library',         'Browse the scanned props and add several at once. It also records reclaim mass and energy for the legend.'],
          ['Delete All',      'Resets to a single default card. Deleting the only remaining card resets it the same way.'],
        ]} />
      </Block>
      <Block title="Per-Card Settings">
        <KV rows={[
          ['Density & Diffusion Override', <>Opening this block <em>is</em> the switch: while open, the card uses its own Density Multiplier (<Tag>1.0</Tag>) and Diffusion (<Tag>0</Tag>); closed, it uses the global values.</>],
          ['Terrain Rules',    <>Allow Spawn In Water (off), Min Slope <Tag>0</Tag>°, Max Slope <Tag>90</Tag>°. Read from the .scmap terrain; skipped when it cannot be read.</>],
          ['Custom Treeline',  'Own heightmap, Cutoff, Min and Min Gradient Width for this card.'],
          ['Determine Area',   'This card places only where the mask is white (mid-grey or brighter).'],
          ['Prop Density Map', 'Replaces the global Density Map brightness for this card. The global Density Map must still be loaded.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionPreview() {
  return (
    <Section>
      <Block title="The Preview">
        <KV rows={[
          ['Background',  'Loaded from the .scmap automatically. Upload / Replace Preview swaps in your own image.'],
          ['Dots',        'One per prop, in its card’s colour — exactly what will be written.'],
          ['Prop Legend', 'Count per card, plus total reclaim mass and energy when known. Click a row to select that card; the rail collapses.'],
          ['Hint line',   'Prop count and mirror state, or the generation progress while writing.'],
        ]} />
      </Block>
      <Block title="Mirror Modes">
        <p>
          The mirror is part of the output, not just the preview. After the whole
          map is filled, every prop is copied to its mirrored position — the
          count doubles. Mirrored copies are not checked again against water or
          slope. For an even result, paint the Density Map on one half only;
          otherwise both halves are filled and then mirrored onto each other.
          The default comes from Settings.
        </p>
        <KV rows={[
          ['No Mirror',  'Props as placed.'],
          ['Diagonal',   'Copy at the point opposite the map centre — X and Z both flipped.'],
          ['Horizontal', 'Copy across the horizontal centre line — Z flipped.'],
          ['Vertical',   'Copy across the vertical centre line — X flipped.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionExport() {
  return (
    <Section>
      <Block title="Generate Props">
        <p>
          Enabled once a card has a blueprint path. It needs the Maps Folder from
          Settings, a Map Name and at least one prop on the preview.
        </p>
        <KV rows={[
          ['Into the .scmap', 'Default. Unpacks the map’s .scmap, writes the props, records a snapshot for the History tab, repacks and copies the .scmap back.'],
          ['Export props.lua (no SCMAP)', 'Writes the prop files into the map folder and leaves the .scmap untouched.'],
          ['Chunks',  'Up to 5,000 props per file. A single file is props.lua; larger runs, or a folder that already holds props files, get numbered files.'],
          ['README',  <><Tag>TreeMap_Generation_README.txt</Tag> in the map folder: counts per card and blueprint, and every setting used.</>],
        ]} />
      </Block>
      <Block title="One Entry">
        <CodeSection
          label="props.lua · one prop"
          lang="lua"
          code={`return {
    {
        path = "/env/Lava/props/Trees/Groups/Dead01_Group1_prop.bp",
        position = { 312.5, 41.2, 198.7 },   -- X, terrain height, Z
        rotationX = { 0.7, 0, -0.7 },        -- random heading as a rotation matrix
        rotationY = { 0, 1, 0 },
        rotationZ = { 0.7, 0, 0.7 },
        scale = { 1, 1, 1 },
    },
}`}
        />
        <p>
          Positions and rotations are written with one decimal. The height comes
          from the <Tag>.scmap</Tag> terrain, or <Tag>0</Tag> when it cannot be read.
        </p>
      </Block>
      <Block title="Work On A New Version">
        <p>
          A run can write <Tag>props.lua</Tag> over one that is already there.
          Generate into a fresh map version when the map already carries props
          you want to keep.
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
          ['No dots at all',               'Is a Density Map loaded, and does a card have a blueprint path? Without the Density Map nothing is placed.'],
          ['No props after loading a heightmap', 'The treeline band may be empty. Min must sit well below Cutoff, and both fades eat into the band. Defaults: Cutoff 200, Min 0.'],
          ['Hard line at the treeline',    'Gradient Width is 0. Raise it.'],
          ['Props in the exclusion zone',  'Diffusion moves props after the masks were read. Lower it.'],
          ['Masks do not line up',         'Exclusion Zone, Determine Area and Prop Density Map must be the same pixel size as the Density Map.'],
          ['Preview ignores a change',     'Mirror Mode and the global Diffusion do not re-run the preview by themselves. Any other change, or Randomize Seed, does.'],
          ['Twice as many props as expected', 'A mirror is active. It doubles the output — see Preview & Mirror.'],
          ['Masks gone after restart',     'They are not saved. Upload them again.'],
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
  { id: 'channels',     index: '04', label: 'Channels',          render: () => <SectionChannels /> },
  { id: 'treeline',     index: '05', label: 'Treeline',          render: () => <SectionTreeline /> },
  { id: 'cards',        index: '06', label: 'Prop Cards',        render: () => <SectionCards /> },
  { id: 'preview',      index: '07', label: 'Preview & Mirror',  render: () => <SectionPreview /> },
  { id: 'export',       index: '08', label: 'Export',            render: () => <SectionExport /> },
  { id: 'problems',     index: '09', label: 'Common Problems',   render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '10', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function TreesHelp({ open, onClose, contextLabel, mapContext }) {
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

export function TreesHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

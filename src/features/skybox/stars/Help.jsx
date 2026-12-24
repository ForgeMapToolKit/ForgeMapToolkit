/**
 * Stars help — content + HelpConsole wiring in one file.
 *
 * Usage in Stars.jsx:
 *   import { StarsHelp, StarsHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .stars-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import {
  WorkflowSection,
  TroubleshootSection,
  CodeSection,
} from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview',   label: 'Overview',        hint: 'What the Stars tab writes, and the core terms (cluster, background star, spread, UV row).' },
  { id: 'workflow',   label: 'Workflow',        hint: 'Map name → star parameters → height → UV rows → exclusion zones → export.' },
  { id: 'parameters', label: 'Star Parameters', hint: 'Count, clusters, spread, scale — and how a star is placed.' },
  { id: 'height',     label: 'Y-Distribution',  hint: 'The five height modes, their fields, and the curve editor.' },
  { id: 'uv',         label: 'UV Texture',      hint: 'UV rows, weights, and the texture preview in the aside.' },
  { id: 'exclusion',  label: 'Exclusion Zones', hint: 'Drawing, confirming and managing no-star regions.' },
  { id: 'export',     label: 'Export',          hint: 'Generate Stars vs. planets JSON, what gets written, and the README.' },
  { id: 'problems',   label: 'Common Problems', hint: 'Error messages and surprising results, with their causes.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented',   hint: 'What does this tab do?',                         sectionIds: ['overview', 'workflow'] },
  { id: 'shape',  label: 'Shaping the field',  hint: 'Where stars land, how high, how big.',           sectionIds: ['parameters', 'height', 'exclusion'] },
  { id: 'look',   label: 'Sprites',            hint: 'Which part of the atlas each star shows.',       sectionIds: ['uv'] },
  { id: 'finish', label: 'Writing the output', hint: 'What Generate does to the map, and what failed.', sectionIds: ['export', 'problems'] },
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
      <Block title="What the Stars Tab Does">
        <p>
          The Stars tab scatters star sprites across your map&apos;s sky. Each star
          becomes one entry in the <Tag>skyBox</Tag> → <Tag>planets</Tag> table of
          the map&apos;s <Tag>data.lua</Tag>, which the tool writes straight into
          your <Tag>.scmap</Tag> — no external tools needed.
        </p>
        <p>
          Placement is a cluster model: a set of invisible cluster centres is
          scattered first, then every star either joins one of those clusters or
          lands anywhere as a background star. Height, size, rotation and sprite
          are picked per star.
        </p>
      </Block>

      <Block title="Presets">
        <p>
          <strong>Save Current as Preset</strong> in Configuration saves the star field (counts, clusters, scale, UV and height distribution) under a name; a click on it puts the values
          back. The map name, export options and exclusion zones stay out. Presets are kept by the app, not in the map, so they
          work on every map.
        </p>
      </Block>

      <Block title="Key Concepts">
        <KV rows={[
          ['Map Name',        <>The map folder inside <Tag>/maps</Tag>, e.g. <Tag>Hades_Dust.v0002</Tag>. <Tag>.v0001</Tag> is appended when no <Tag>.vNNNN</Tag> suffix is given.</>],
          ['Cluster',         'A random centre point. Cluster stars are scattered around it on a bell curve.'],
          ['Background star', 'A star placed uniformly anywhere in the field, ignoring the clusters.'],
          ['Spread',          'Half-width of the field in world units — stars and centres are placed within ±Spread on X and Z.'],
          ['UV row',          'One rectangle of the star texture atlas. Each star shows one row, picked by weight.'],
          ['Exclusion zone',  'A rectangle on the X/Z plane where no star may land.'],
        ]} />
      </Block>

      <Block title="Every Run Is New">
        <p>
          There is no seed. Every Generate rolls a fresh field, so two runs with
          identical settings never produce the same stars.
        </p>
      </Block>

      <Block title="Stars in the Sky (aside)">
        <p>
          The aside of Configuration and Export shows the named map in 3D under its
          own sky, with the current settings drawn into it: drag to look up and around,
          the wheel zooms, Expand fills the window. Exclusion zones show as gaps. The
          preview is a draw of its own, so it shows how the stars spread, not the exact
          stars Generate will write.
        </p>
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
          { title: 'Name the map',        body: 'Enter the Map Name in Configuration. If another tab (Skybox Generator, Props, Wreckage) already has one, it is offered here. The Maps Folder comes from Settings.' },
          { title: 'Set the star field',  body: 'Star Count, Clusters, Background Ratio, Spread, Std Dev and the scale range. Reset Defaults restores the stock values.' },
          { title: 'Choose a height mode', body: 'Pick a Y-Distribution mode and fill its fields. Max Height caps every mode.' },
          { title: 'Define the sprites',  body: 'In UV Texture, list the atlas rectangles and their weights. Drop the texture into the aside to check the rectangles line up.' },
          { title: 'Block out regions',   body: 'Optionally drag exclusion zones on the canvas in Exclusion Zones and confirm each one.' },
          { title: 'Generate',            body: 'Export → Generate Stars injects into the .scmap. Or switch on “Export planets JSON (no SCMAP)” to write a JSON file instead.' },
        ]}
      />
    </Section>
  );
}

/* 03 — STAR PARAMETERS */
function SectionParameters() {
  return (
    <Section>
      <Block title="Fields and Defaults">
        <KV rows={[
          ['Star Count',        <>Stars to place. Default <Tag>50</Tag>.</>],
          ['Clusters',          <>Number of cluster centres. Default <Tag>10</Tag>. Fewer clusters make denser groups.</>],
          ['Background Ratio',  <>Chance that a star is a background star instead of a cluster star. Default <Tag>0.45</Tag>.</>],
          ['Cluster Spread',    <>Field half-width on X and Z. Default <Tag>14000</Tag>. Exclusion zones scale with it.</>],
          ['Cluster Std Dev',   <>Width of the bell curve around each centre. Default <Tag>1800</Tag>. Low = tight knots, high = diffuse haze.</>],
          ['Y Cluster Scatter', <>Extra vertical jitter for cluster stars, uniform in ±half the value. Default <Tag>200</Tag>. Stops clusters reading as flat discs.</>],
          ['Scale Min / Max',   <>Size range for each star. Defaults <Tag>10</Tag> / <Tag>30</Tag>.</>],
        ]} />
        <p>
          <strong>Zero means default.</strong> Empty, zero or non-numeric values
          fall back to the default above — a Background Ratio of <Tag>0</Tag> runs
          as <Tag>0.45</Tag>, a scatter of <Tag>0</Tag> as <Tag>200</Tag>. For
          &ldquo;almost none&rdquo;, enter a small value such as <Tag>0.001</Tag>.
        </p>
        <p>
          Reset Defaults restores Star Count, Clusters, Background Ratio, Spread,
          Std Dev, the scale range, the UV rows and the UV overlay opacity. It does
          not touch Y Cluster Scatter or any Y-Distribution field.
        </p>
      </Block>

      <Block title="How One Star Is Placed">
        <KV rows={[
          ['1. Centres',      'Before any star, every cluster centre gets a random X/Z within ±Spread and a height from the active Y mode. Centres ignore exclusion zones.'],
          ['2. Coin flip',    'Each attempt rolls against Background Ratio: background or cluster.'],
          ['3. Position',     'Background: uniform within ±Spread. Cluster: a random centre plus a bell-curve offset on X and Z, and the Y scatter. Cluster stars are not clamped to ±Spread.'],
          ['4. Zones',        'If the position falls inside any active exclusion zone, the attempt is discarded and the loop tries again — with a fresh coin flip.'],
          ['5. Look',         'A UV row is picked by weight, then scale and a random rotation (0 – 2π radians).'],
          ['Attempt ceiling', 'The loop stops after 50 × Star Count attempts. If zones cover too much, you get fewer stars than requested — the success message reports the real count.'],
        ]} />
      </Block>

      <Block title="Scale Shrinks With Distance">
        <p>
          The random scale is multiplied by <Tag>1 − 0.25 × distance</Tag>, where
          distance is the star&apos;s X/Z distance from the origin divided by
          Spread. A star at the centre keeps its full size, one at the field edge
          is 25 % smaller, one in a corner about 35 % smaller. The factor is fixed.
        </p>
      </Block>
    </Section>
  );
}

/* 04 — Y-DISTRIBUTION */
function SectionHeight() {
  return (
    <Section>
      <Block title="Five Modes">
        <p>
          The mode decides how a height is drawn — for background stars and for
          cluster centres alike. Every mode is clamped to <Tag>0</Tag> … Max Height
          (default <Tag>1500</Tag>), and every mode shows a Max Height field.
        </p>
        <KV rows={[
          ['Flat',         'Uniform between 0 and Max Height.'],
          ['Gaussian',     <>Bell curve around Center (default <Tag>750</Tag>) with Std Dev (default <Tag>300</Tag>).</>],
          ['Layered',      <>Several bell-curve bands, one per line as <Tag>center, stddev, weight</Tag>. A band is picked by weight, then a height inside it. Lines starting with <Tag>#</Tag> are ignored.</>],
          ['Disk + Halo',  <>A thin disk plus a wide halo, both around Disk Center (<Tag>100</Tag>). Halo Ratio (<Tag>0.15</Tag>) of stars use Halo Std Dev (<Tag>800</Tag>), the rest Disk Std Dev (<Tag>120</Tag>).</>],
          ['Curve Editor', 'A hand-drawn probability curve — see below.'],
        ]} />
      </Block>

      <Block title="The Curve Editor">
        <p>
          Height runs bottom to top (0 to Max Height), probability left to right.
          The further right the curve sits at a height, the more stars land there.
        </p>
        <KV rows={[
          ['Add',    'Click empty canvas to add a control point.'],
          ['Move',   'Drag a point.'],
          ['Remove', 'Right-click a point. At least two points always remain.'],
          ['Reset',  'Restores the default four-point curve.'],
        ]} />
      </Block>

      <Block title="Cluster Stars">
        <p>
          A cluster star does not draw its own height. It takes its centre&apos;s
          height and adds the uniform Y Cluster Scatter from Star Parameters, then
          is clamped to the same 0 … Max Height range.
        </p>
      </Block>
    </Section>
  );
}

/* 05 — UV TEXTURE */
function SectionUv() {
  return (
    <Section>
      <Block title="UV Rows">
        <p>
          Each row is one rectangle in the star texture atlas, in 0 – 1 texture
          space. The defaults split a 2 × 2 atlas into four quarters.
        </p>
        <KV rows={[
          ['X / Y',  <>Lower-left corner. FA&apos;s UV origin is the <strong>bottom</strong>-left, so <Tag>y = 0</Tag> is the bottom row of the atlas.</>],
          ['Z / W',  'Width and height of the rectangle. Rectangles may be non-square.'],
          ['Weight', <>Relative chance a star uses this row. Only ratios matter: <Tag>1, 1, 2</Tag> equals <Tag>0.25, 0.25, 0.5</Tag>.</>],
          ['Rows',   <><Tag>+ Add Row</Tag> appends a half-size tile at 0, 0. <Tag>×</Tag> deletes (the last row cannot be deleted). Reset returns to the four quarters.</>],
        ]} />
        <p>
          Every row needs four numbers and a numeric weight. A blank or
          non-numeric cell makes Generate fail with a UV error — see Common Problems.
        </p>
      </Block>

      <Block title="Texture Preview (aside)">
        <KV rows={[
          ['Texture',            'Click or drop an image or a .dds. It is only a visual check — it is never written and is not kept when the app restarts.'],
          ['Texture Opacity',    'Appears once a texture is loaded. Values above 1 draw the texture again on top, brightening a dark atlas.'],
          ['UV Overlay Opacity', <>Fill strength of the rectangles. <Tag>0</Tag> shows outlines only. Default <Tag>0.25</Tag>.</>],
          ['Markers',            'Each rectangle is numbered like its row and coloured from an eight-colour cycle.'],
        ]} />
      </Block>
    </Section>
  );
}

/* 06 — EXCLUSION ZONES */
function SectionExclusion() {
  return (
    <Section>
      <Block title="The Canvas">
        <p>
          The canvas in the aside is the whole field seen from above: its centre
          is the origin, its edges are ±Spread (the corner labels show the values
          in thousands). Zones are stored as fractions of the canvas, so they
          stretch with Spread. The top of the canvas is north, as on the minimap.
        </p>
        <p>
          Zones work on X and Z only — a zone blocks the full height above it. A
          star exactly on a zone border counts as inside.
        </p>
        <p>
          Cluster stars scatter a little past ±Spread, so a zone edge drawn on the
          canvas border runs on past it: the zone readout shows that side as ∞.
          A zone up to the right edge therefore keeps the whole east free, not just
          the part the canvas shows. With zones over most of the field the count may
          not fit; the tab then writes fewer stars, never one inside a zone.
        </p>
      </Block>

      <Block title="Drawing and Confirming">
        <KV rows={[
          ['Draw',     'Drag a rectangle on the canvas. The drag may start just outside the canvas edge. Very small drags (under 1 % of either side) are ignored.'],
          ['Draft',    <>A new zone is shown dashed with <Tag>CONFIRM ZONE?</Tag> and blocks nothing yet.</>],
          ['Confirm',  'Adds it to the list and selects it. Discard drops it.'],
          ['Select',   'Click a zone in the list to highlight it and show its world range (X from → to, Z from → to).'],
          ['Delete',   <><Tag>×</Tag> removes one zone; Clear All removes every zone and the draft.</>],
          ['Overlaps', 'Overlapping zones are drawn as one combined outline.'],
        ]} />
      </Block>

      <Block title="Enabled / Disabled">
        <p>
          The switch turns every zone off at once without deleting any. While
          disabled, generation ignores the zones, the list is hidden and the canvas
          does not accept new drags.
        </p>
      </Block>
    </Section>
  );
}

/* 07 — EXPORT */
function SectionExport() {
  return (
    <Section>
      <Block title="Generate Stars">
        <p>
          Requires a Map Name and the Maps Folder from Settings. Generate takes the
          first <Tag>.scmap</Tag> in the map folder and:
        </p>
        <KV rows={[
          ['Unpack',  'Unpacks the .scmap and reads its data.lua.'],
          ['Inject',  <>Appends the new stars to the end of <Tag>skyBox</Tag> → <Tag>planets</Tag>. Existing entries stay.</>],
          ['Version', <>A <Tag>v53</Tag> or <Tag>v56</Tag> map has no skybox, so it becomes a <Tag>v60</Tag> map with the standard FAF skybox first, as the Version Converter does it.</>],
          ['History', 'Records a before/after snapshot, so the History tab can roll the run back.'],
          ['Repack',  'Repacks and copies the result over the original .scmap.'],
          ['README',  <>With &ldquo;Generate README file&rdquo; on (default), writes <Tag>Stars_Generation_README.txt</Tag> to the map folder, listing the count and the first five stars.</>],
          ['Folder',  'With “Auto-open export folder” on in Settings, the map folder opens afterwards.'],
        ]} />
        <p>
          <strong>Runs accumulate.</strong> A second Generate adds a second set of
          stars on top of the first. To replace a field, roll back in History first.
        </p>
      </Block>

      <CodeSection
        label="one star in data.lua"
        lang="lua"
        code={`{
    position = { X.XXX, Y.XXX, Z.XXX, },
    rotation = R.RRRR,
    scale = { S.SS, S.SS, },
    uv = { X, Y, Z, W, },
},`}
      />

      <Block title="Export Planets JSON (no SCMAP)">
        <p>
          With this switched on, the commit button becomes Export Planets JSON and
          the .scmap is not touched. The stars go to <Tag>stars_planets.json</Tag> in
          the map folder; if that exists, to <Tag>stars_planets1.json</Tag>,
          <Tag>stars_planets2.json</Tag> and so on — nothing is overwritten. The
          README option is hidden in this mode.
        </p>
        <p>
          The file holds a <Tag>&quot;Planets&quot;: [ … ]</Tag> fragment rather
          than a standalone JSON document.
        </p>
      </Block>

      <CodeSection
        label="one star in the planets JSON"
        lang="json"
        code={`{
    "Position": { "x": 0.0, "y": 0.0, "z": 0.0 },
    "Rotation": 0.0,
    "Scale": { "x": 0.0, "y": 0.0 },
    "Uv": { "x": 0.0, "y": 0.0, "z": 0.5, "w": 0.5 }
}`}
      />
    </Section>
  );
}

/* 08 — COMMON PROBLEMS */
function SectionProblems() {
  return (
    <Section>
      <Block title="Error Messages">
        <KV rows={[
          ['Map Name Required',                      'Enter a Map Name in Configuration.'],
          ['Maps Folder Not Set',                    'Set the Maps Folder in Settings.'],
          ['No .scmap file found',                   'The map folder exists but holds no .scmap. Check the Map Name and its version suffix.'],
          ['No valid UV options',                    'Every UV row has an empty or non-numeric X/Y/Z/W cell.'],
          ['UV options and weights count mismatch',  'At least one UV row has a bad coordinate or weight cell, so the counts no longer pair up.'],
          ['planets section not found in skyBox',    <>data.lua has no <Tag>skyBox</Tag> → <Tag>planets = {'{ }'}</Tag> table in the expected layout. Check data.lua by hand.</>],
        ]} />
      </Block>

      <Block title="Surprising Results">
        <KV rows={[
          ['Duplicate stars after a re-run', 'Generate appends. Roll the earlier run back in History, then generate again.'],
          ['Different stars every run',      'Expected — there is no seed.'],
          ['Fewer stars than requested',     'The attempt ceiling was hit: zones cover too much of the field. Shrink the zones or increase Spread.'],
          ['Everything bunched together',    'Few clusters, a low Background Ratio or a small Std Dev. Remember 0 means the default, not none.'],
          ['Zones have no effect',           'The Enabled switch is off, or the zone is still a draft — confirm it.'],
          ['Sprites from the wrong cell',    'UV Y counts from the bottom of the atlas. Check the rectangles against the texture preview.'],
        ]} />
      </Block>
    </Section>
  );
}

/* 09 — TROUBLESHOOTING */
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
  { id: 'overview',     index: '01', label: 'Overview',        render: () => <SectionOverview /> },
  { id: 'workflow',     index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'parameters',   index: '03', label: 'Star Parameters', render: () => <SectionParameters /> },
  { id: 'height',       index: '04', label: 'Y-Distribution',  render: () => <SectionHeight /> },
  { id: 'uv',           index: '05', label: 'UV Texture',      render: () => <SectionUv /> },
  { id: 'exclusion',    index: '06', label: 'Exclusion Zones', render: () => <SectionExclusion /> },
  { id: 'export',       index: '07', label: 'Export',          render: () => <SectionExport /> },
  { id: 'problems',     index: '08', label: 'Common Problems', render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '09', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function StarsHelp({ open, onClose, contextLabel, mapContext }) {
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

export function StarsHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

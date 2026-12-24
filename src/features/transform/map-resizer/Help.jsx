/**
 * Map Resizer help — content + HelpConsole wiring in one file.
 *
 * Usage in MapResizer.jsx:
 *   import { MapResizerHelp, MapResizerHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .map-resizer-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',             hint: 'One factor for everything — what scales on its own and what the switches control.' },
  { id: 'workflow', label: 'Workflow',             hint: 'Map → target size → switches → version → resize.' },
  { id: 'size',     label: 'Map & Size',           hint: 'How the current size is read, the six targets, and how rectangular maps scale.' },
  { id: 'scmap',    label: 'Inside The .scmap',    hint: 'Terrain rasters, water, wave generators, props and decals.' },
  { id: 'lua',      label: 'Lua Files',            hint: 'Markers and areas in _save.lua, size and no-rush radius in _scenario.lua.' },
  { id: 'look',     label: 'Textures, Sky & Fog',  hint: 'The data.lua parameters that keep the map looking the same at the new size.' },
  { id: 'versions', label: 'Versions & Safety',    hint: 'New version or in place, the working copy, and the copy-back caveat.' },
  { id: 'problems', label: 'Known Problems',       hint: 'What the error messages mean and how to recover.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',            sectionIds: ['overview', 'workflow'] },
  { id: 'using',  label: 'Using it well',    hint: 'What each switch changes.',         sectionIds: ['size', 'scmap', 'lua', 'look'] },
  { id: 'safety', label: 'Keeping it safe',  hint: 'Versions, overwrites, failures.',   sectionIds: ['versions', 'problems'] },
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
      <Block title="Why This Exists">
        <p>
          Changing a map&apos;s size by hand means resampling every terrain raster,
          multiplying every coordinate in several files and retuning the sky. Map
          Resizer does it in one run: the terrain is resampled to the new grid and
          everything placed on it moves by the same factor, so a 512 map doubled to
          1024 is the same map, twice as large.
        </p>
      </Block>
      <Block title="One Factor For Everything">
        <p>
          The factor is <Tag>target ÷ current</Tag>, shown on the arrow in the size
          preview. Heights scale with it, not only distances: heightmap values, water
          elevations, wave generators and the Y of markers and props are all
          multiplied, so slopes keep their shape instead of flattening on an upscale.
        </p>
      </Block>
      <Block title="Always Applied">
        <KV rows={[
          ['Terrain',    'Heightmap, texture masks, normal map, water rasters and terrain types are resampled to the new grid.'],
          ['Water',      'Water elevations and every wave generator.'],
          ['Scenario',   <><Tag>size</Tag> and every <Tag>norushradius</Tag> in <Tag>_scenario.lua</Tag>.</>],
        ]} />
      </Block>
      <Block title="Switchable">
        <p>
          Seven switches in the aside, all on by default — SCMAP (props, decals,
          terrain texture scales), LUA (markers, areas) and SKYBOX / FOG. Switch one
          off only when you mean to keep that part exactly as it is.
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
          { title: 'Enter the map', body: 'Type the map folder name, e.g. Hades_Dust.v0002. Without a version suffix, .v0001 is assumed. The current size appears under Current as soon as the folder is read.' },
          { title: 'Pick a target size', body: 'Choose one of six sizes. The current size is dimmed and cannot be picked; the arrow shows the factor and its direction.' },
          { title: 'Review the switches', body: 'The aside groups seven switches under SCMAP, LUA and SKYBOX / FOG. Each row says what it changes. The defaults are right for a straight resize.' },
          { title: 'Choose the version behaviour', body: 'In Output, Create new version is on by default: the map is copied to the next free version and the copy is resized. Switched off, the existing folder is overwritten.' },
          { title: 'Resize', body: 'Confirm the dialog. The map is unpacked, scaled, repacked and its Lua patched. A notice confirms the result; with a new version, Map Name switches to it.' },
        ]}
      />
    </Section>
  );
}

function SectionSize() {
  return (
    <Section>
      <Block title="How The Current Size Is Read">
        <KV rows={[
          ['Folder',  <>Your Maps Folder plus the map name. The folder must contain a <Tag>_save.lua</Tag>, or the map is not read at all.</>],
          ['Size',    <>Taken from the <Tag>.scmap</Tag> header, which measures the terrain itself. <Tag>size = {'{…}'}</Tag> in <Tag>_scenario.lua</Tag> is used only when the header cannot be read — the two disagree in some shipped maps, and the header wins.</>],
          ['Re-check',"Before anything is scaled, the unpacked heightmap is measured again. If it disagrees with the size the tab showed, the resize stops and nothing is changed."],
        ]} />
      </Block>
      <Block title="Target Sizes">
        <KV rows={[
          ['128',  '2.5 km — Tiny'],
          ['256',  '5 km — Small'],
          ['512',  '10 km — Standard'],
          ['1024', '20 km — Large'],
          ['2048', '40 km — Huge'],
          ['4096', '80 km — Enormous'],
        ]} />
        <p>
          The arrow is in the tab colour for an upscale, orange for a downscale and
          grey until a map is read. Picking the current size is not possible, and an
          equal target keeps Resize disabled.
        </p>
      </Block>
      <Block title="Non-Square Maps">
        <p>
          A few shipped maps are rectangular — Balmy is 512 × 256. The target is
          their longer side and the other follows by the same factor, so Balmy at
          1024 becomes 1024 × 512. With Scale Areas on, the playable area grows
          with it. A size that would leave a side under 128 cannot be picked.
        </p>
      </Block>
    </Section>
  );
}

function SectionScmap() {
  return (
    <Section>
      <Block title="Terrain Rasters — Always">
        <KV rows={[
          ['heightmap.raw',   <>Bilinear, <Tag>(current+1)²</Tag> → <Tag>(target+1)²</Tag>. Each height is then multiplied by the factor and clamped at the 16-bit maximum.</>],
          ['DDS layers',      <><Tag>textureMaskLow</Tag> and <Tag>textureMaskHigh</Tag> at map size, <Tag>normalMap</Tag> and <Tag>waterMap</Tag> at half size — resampled bilinearly and written back in their own format: uncompressed layers as 32-bit DDS, compressed ones (the normal map is usually DXT5) re-encoded as DXT5, with a new mip chain where the original had one.</>],
          ['Water masks',     <><Tag>waterFoamMask</Tag>, <Tag>waterFlatness</Tag>, <Tag>waterDepthBiasMask</Tag> — bilinear, at half size.</>],
          ['terrainType.raw', 'Nearest-neighbour, so terrain-type ids are copied, never blended into ids that do not exist.'],
        ]} />
      </Block>
      <Block title="Water — Always">
        <KV rows={[
          ['Elevations',      <><Tag>elevation</Tag>, <Tag>elevationAbyss</Tag> and <Tag>elevationDeep</Tag> multiplied by the factor — heightmap values scale too, so the map keeps its proportions.</>],
          ['Wave generators', 'Position X, Y and Z and velocity multiplied by the factor, which keeps every generator on the scaled water surface.'],
        ]} />
      </Block>
      <Block title="Scale Props">
        <KV rows={[
          ['Changes',   <>Position X, Y and Z of every prop in <Tag>props*.lua</Tag>.</>],
          ['Unchanged', 'The three rotation vectors, the per-prop scale and the blueprint path.'],
          ['Off',       'Props keep their old coordinates — bunched into one corner after an upscale.'],
        ]} />
        <p>
          Props whose blueprint is a map-local <Tag>_prop.bp</Tag> often place
          units from a matching <Tag>_script.lua</Tag>. The coordinates in its
          <Tag>CreateUnitHPR</Tag> and <Tag>CreatePropHPR</Tag> calls are scaled as
          well, whenever a Maps Folder is set — independent of this switch.
        </p>
      </Block>
      <Block title="Scale Decals">
        <KV rows={[
          ['Changes',   <>Position X, Y and Z, and the footprint <Tag>scale[1]</Tag> (width) and <Tag>scale[3]</Tag> (depth).</>],
          ['Unchanged', <><Tag>scale[2]</Tag> (projection depth) and rotation.</>],
          ['Off',       'Roads, craters and markings stay at their old position and size.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionLua() {
  return (
    <Section>
      <Block title="Scale Markers — _save.lua">
        <KV rows={[
          ['Markers', <>Every <Tag>[&apos;position&apos;] = VECTOR3( x, y, z )</Tag> — spawns, mass, hydro, waypoints. All three multiplied by the factor; X and Z are then snapped to the centre of the cell they land in.</>],
          ['Units',   <>The <Tag>Position = {'{ x, y, z }'}</Tag> of units pre-placed in the armies, multiplied by the factor.</>],
          ['Off',     'Markers keep their old coordinates — every spawn and mex ends up in one corner of an upscaled map.'],
        ]} />
      </Block>
      <Block title="Scale Areas — _save.lua">
        <KV rows={[
          ['Changes', <>Every <Tag>RECTANGLE( x1, y1, x2, y2 )</Tag>, all four values, written with two decimals. That includes the playable-area rectangle.</>],
          ['Off',     'Areas and the play boundary keep their old size; triggers fire in the wrong place.'],
        ]} />
      </Block>
      <Block title="_scenario.lua — Always">
        <p>
          <Tag>size = {'{ target, target }'}</Tag> is rewritten and every
          {' '}<Tag>norushradius</Tag> is multiplied by the factor. Nothing else in the
          scenario is touched.
        </p>
      </Block>
    </Section>
  );
}

function SectionLook() {
  return (
    <Section>
      <Block title="Scale Terrain Tex / Normals">
        <p>
          Multiplies every non-zero <Tag>scale</Tag> in the <Tag>textures</Tag> and
          {' '}<Tag>normals</Tag> lists of <Tag>data.lua</Tag> by the factor. A scale of
          0 marks an unused layer and stays 0. With it on, each texture repeats the
          same number of times across the map as before; off, it keeps its old
          world size and repeats more often on an upscaled map.
        </p>
      </Block>
      <Block title="Scale Skybox">
        <KV rows={[
          ['Dome',          <>Position recentred to <Tag>(target/2, 0, target/2)</Tag>, scale set to <Tag>target × 2.288245</Tag>.</>],
          ['Heights',       <><Tag>horizonHeight</Tag> and <Tag>zenithHeight</Tag> × factor.</>],
          ['Cirrus layers', 'Frequency ÷ factor, speed × factor — the clouds keep their size and drift on screen.'],
          ['v56 maps',      'Only v60 maps carry a skybox block. On older maps the switch has nothing to change.'],
        ]} />
      </Block>
      <Block title="Scale Fog of War">
        <p>
          Multiplies <Tag>fogStart</Tag> and <Tag>fogEnd</Tag> in <Tag>data.lua</Tag>
          {' '}by the factor — a <Tag>fogEnd</Tag> of 150 on a ×4 resize becomes 600.
          Off, the fog closes in at the old distance, which reads as very short sight
          lines on a larger map.
        </p>
      </Block>
    </Section>
  );
}

function SectionVersions() {
  return (
    <Section>
      <Block title="Create New Version — On By Default">
        <p>
          The map folder is copied to the next free version number (v0002 → v0003,
          skipping any that exist), the old version name inside its Lua files is
          rewritten to the new one, and only the copy is resized. The original folder
          is untouched. After success the Map Name field points at the new version.
        </p>
      </Block>
      <Block title="In Place">
        <p>
          With the option off, the <Tag>.scmap</Tag>, <Tag>_save.lua</Tag> and
          {' '}<Tag>_scenario.lua</Tag> in the folder are overwritten. There is no
          automatic backup — duplicate the folder yourself first.
        </p>
      </Block>
      <Block title="Copy-back Reaches The Newest Version">
        <p>
          The repack goes through the shared SCMAP pack step, which also copies the
          result over the <Tag>.scmap</Tag> in the highest-numbered version of the map
          in your Maps Folder. With Create new version on, that is the copy just made.
          Resizing an older version in place while a newer one exists overwrites the
          newer one&apos;s .scmap as well — use a new version in that case.
        </p>
      </Block>
      <Block title="Do Not Resize Twice">
        <p>
          A resize is not undone or repeated by running it again: a resized folder is
          read at its new size and scaled once more. To try different settings, start
          again from the original version.
        </p>
      </Block>
      <Block title="The Working Copy">
        <p>
          The unpacked .scmap stays in the toolkit&apos;s SCMAP workspace after the run,
          under the version folder&apos;s name, and is rewritten the next time that
          version is unpacked.
        </p>
      </Block>
    </Section>
  );
}

function SectionProblems() {
  return (
    <Section>
      <Block title="Error Messages">
        <KV rows={[
          ['Current shows —',        <>The folder was not found under the Maps Folder, or it holds no <Tag>_save.lua</Tag>. A name without a version suffix is looked up as <Tag>name.v0001</Tag>, so a folder with no suffix is never found.</>],
          ['Source size mismatch',   'The size the tab read disagrees with the unpacked heightmap. Re-enter the map name to read it again. Nothing was changed.'],
          ['… shorter than 128',     'A rectangular map whose shorter side would become too small — see Map & Size. Nothing was changed.'],
          ['Not a map: … placeholder','The folder holds a co-op stand-in .scmap with no terrain in it.'],
        ]} />
      </Block>
      <Block title="Failures After The Repack">
        <p>
          The Lua steps run after the <Tag>.scmap</Tag> has been repacked. If
          {' '}<Tag>_save.lua</Tag> or <Tag>_scenario.lua</Tag> cannot be found or
          written, the terrain is already resized but the markers are not. With a new
          version, delete that version and run again; in place, restore your backup.
        </p>
      </Block>
      <Block title="Other Symptoms">
        <KV rows={[
          ['Resize fails mid-way','A file in the map folder is locked — usually by the map editor. Close it and try again on a fresh version.'],
          ['Markers in one corner','Scale Markers was off. Start again from the original version with it on.'],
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
  { id: 'overview', index: '01', label: 'Overview',            render: () => <SectionOverview /> },
  { id: 'workflow', index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'size',     index: '03', label: 'Map & Size',          render: () => <SectionSize /> },
  { id: 'scmap',    index: '04', label: 'Inside The .scmap',   render: () => <SectionScmap /> },
  { id: 'lua',      index: '05', label: 'Lua Files',           render: () => <SectionLua /> },
  { id: 'look',     index: '06', label: 'Textures, Sky & Fog', render: () => <SectionLook /> },
  { id: 'versions', index: '07', label: 'Versions & Safety',   render: () => <SectionVersions /> },
  { id: 'problems', index: '08', label: 'Known Problems',      render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '09', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function MapResizerHelp({ open, onClose, contextLabel, mapContext }) {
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

export function MapResizerHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

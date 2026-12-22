/**
 * SCMAP Tool help — content + HelpConsole wiring in one file.
 *
 * Usage in Scmap.jsx:
 *   import { ScmapHelp, ScmapHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .scmap-tab — accent inherited automatically.
 */

import React, { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',           hint: 'What a .scmap holds, what it does not, and where the parser comes from.' },
  { id: 'workflow', label: 'Workflow',           hint: 'Drop → edit → pack → load in FA.' },
  { id: 'unpack',   label: 'Unpack',             hint: 'Where the files land, how the folder is named, and what a re-unpack wipes.' },
  { id: 'files',    label: 'Extracted Files',    hint: 'What each file in the unpacked folder holds, and how to edit the heightmap.' },
  { id: 'repack',   label: 'Repack & Copy-back', hint: 'Which folder Pack reads, where it writes, and which map version it overwrites.' },
  { id: 'popout',   label: 'Pop Out',            hint: 'The compact window for unpacking and packing beside the editor.' },
  { id: 'problems', label: 'Known Problems',     hint: 'The errors the parser reports and what each one means.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',            sectionIds: ['overview', 'workflow'] },
  { id: 'using',  label: 'Using it well',    hint: 'Unpack, edit, repack.',             sectionIds: ['unpack', 'files', 'repack', 'popout'] },
  { id: 'fixing', label: 'When it fails',    hint: 'Parser errors and missing maps.',   sectionIds: ['problems'] },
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
      <Block title="What This Tab Does">
        <p>
          A <Tag>.scmap</Tag> is Forged Alliance&apos;s binary terrain file: heightmap,
          texture masks, water, decals, props and lighting packed into one stream.
          Unpack splits it into a folder of plain files — raw rasters, DDS textures and
          Lua tables — that ordinary tools can edit. Pack writes that folder back into
          a <Tag>.scmap</Tag>.
        </p>
      </Block>
      <Block title="Contents">
        <p>
          As soon as a .scmap is chosen, <strong>Contents</strong> lists what it
          holds: format version, size, terrain shader, water levels, lighting,
          strata with their scales, the number of decals, props and wave
          generators, the most placed props and decals, and which masks are
          present. It is read in memory; nothing is unpacked or written for it.
        </p>
      </Block>

      <Block title="What A .scmap Does Not Hold">
        <p>
          Markers, armies and areas (<Tag>_save.lua</Tag>), the lobby name and player
          count (<Tag>_scenario.lua</Tag>) and the map script (<Tag>_script.lua</Tag>)
          are separate files beside the <Tag>.scmap</Tag> in the map folder. This tab
          never reads or writes them — edit those directly.
        </p>
      </Block>
      <Block title="Supported Versions">
        <KV rows={[
          ['53', 'The 2007 GPG campaign format.'],
          ['56', 'Forged Alliance — the bulk of community maps.'],
          ['60', 'The current FAF era. Adds the skybox block.'],
        ]} />
        <p>
          Every other version number is refused with an explanation instead of being
          parsed on a guess.
        </p>
      </Block>
      <Block title="Credits">
        <p>
          The parser and writer are a Node.js translation of BrewMapTool by
          The-Balthazar, and the unpacked folder has the same layout BrewMapTool
          produces. Both are linked at the foot of the Repack column.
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
          { title: 'Drop the .scmap', body: 'Drag a .scmap anywhere onto the tab, or click the drop slot to browse. Unpacking starts at once — there is no separate Unpack button.' },
          { title: 'Open the output', body: 'When the status line reads ✓ Done, Open Output Folder takes you to the unpacked files. With Auto-open export folder on in Settings, Explorer opens by itself.' },
          { title: 'Edit what you need', body: 'Change only the files you mean to change and leave every other file exactly as it was extracted. Do not rename anything — Pack finds files by name.' },
          { title: 'Pack', body: 'Find the map in the Repack list (newest first) and click Pack. The result goes to packed\\ in the workspace and, with a Maps Folder set, is copied over the .scmap in the map\'s highest-numbered version folder.' },
          { title: 'Load it in FA', body: 'Reopen the map in the editor or start a game on it. If nothing changed, check which version folder received the copy — see Repack & Copy-back.' },
        ]}
      />
    </Section>
  );
}

function SectionUnpack() {
  return (
    <Section>
      <Block title="Where The Files Land">
        <KV rows={[
          ['Location',    <>A <Tag>scmap\&lt;folder&gt;</Tag> workspace inside the toolkit&apos;s user-data folder — not inside your map folder.</>],
          ['Folder name', <>The name of the folder the <Tag>.scmap</Tag> sits in. <Tag>Hades_Dust.v0002\Hades_Dust.scmap</Tag> unpacks to <Tag>Hades_Dust.v0002</Tag>. A .scmap lying loose in Downloads unpacks to a folder called Downloads.</>],
          ['Source file', 'Only read, never modified.'],
          ['Status line', <><Tag>✓ Done — &lt;folder&gt;</Tag> on success, <Tag>✗</Tag> plus the parser&apos;s message on failure.</>],
        ]} />
      </Block>
      <Block title="Unpacking Again Wipes The Folder">
        <p>
          If the target folder already exists it is deleted and rewritten from the
          .scmap. Any edits you made in it are gone. Copy edited files somewhere else
          before you unpack the same map version a second time.
        </p>
      </Block>
    </Section>
  );
}

function SectionFiles() {
  return (
    <Section>
      <Block title="Binary Layers">
        <KV rows={[
          ['heightmap.raw',      <>Terrain elevation. 16-bit unsigned, little-endian, no header, <Tag>(size+1) × (size+1)</Tag> samples.</>],
          ['previewImage.dds',   'The lobby preview. The Preview Image tab regenerates it.'],
          ['textureMaskLow.dds', 'Blend mask for the lower strata, at map size.'],
          ['textureMaskHigh.dds','Blend mask for the upper strata. Absent on v53 maps, which carry only the low mask.'],
          ['normalMap.dds',      'Terrain normal map at half map size.'],
          ['waterMap.dds',       'Water data at half map size.'],
          ['water*.raw',         <><Tag>waterFoamMask</Tag>, <Tag>waterFlatness</Tag>, <Tag>waterDepthBiasMask</Tag> — 8-bit masks at <Tag>(size/2)²</Tag>.</>],
          ['terrainType.raw',    "One 8-bit terrain-type id per cell, size × size — the TerrainType tab's territory."],
          ['arbitrary\\, utilityTextures\\', 'Only on maps that store several normal tiles or utility textures; an index.lua names the files.'],
        ]} />
        <p>
          The stratum textures themselves are not inside the .scmap — only their paths
          and tile scales are, in <Tag>data.lua</Tag>.
        </p>
      </Block>
      <Block title="Lua Tables">
        <KV rows={[
          ['data.lua',            'Everything else: size and version, shader and cube-map paths, lighting, water settings, minimap colours, stratum paths and scales, decal groups and, on v60, the skybox.'],
          ['props.lua',           'Prop placements — blueprint path, position, three rotation vectors, scale.'],
          ['decals.lua',          'Decal placements — textures, position, rotation, scale, LOD cutoff.'],
          ['waveGenerators.lua',  'Shoreline wave emitters — position, velocity, timing.'],
          ['Numbered splits',     <>Long lists are split across files: above 870 props, 920 decals or 750 wave generators you get <Tag>props1.lua</Tag>, <Tag>props2.lua</Tag> and so on. Pack merges them back.</>],
        ]} />
      </Block>
      <Block title="Editing The Heightmap">
        <p>
          Open it as raw data: width and height both <Tag>size + 1</Tag>, one channel,
          16 bit, IBM PC (little-endian) byte order, header 0. Save it back the same
          way. The file size must not change by a single byte, or every sample after
          the change is misaligned.
        </p>
        <KV rows={[
          ['256 map',  '257 × 257 samples — 132,098 bytes'],
          ['512 map',  '513 × 513 samples — 526,338 bytes'],
          ['1024 map', '1025 × 1025 samples — 2,101,250 bytes'],
        ]} />
      </Block>
      <Block title="Editing The DDS Files">
        <p>
          Use any DDS-capable editor, and save with the same pixel dimensions and the
          same pixel format the extracted file had. The packer copies the bytes as
          they are; it does not convert or validate them.
        </p>
      </Block>
    </Section>
  );
}

function SectionRepack() {
  return (
    <Section>
      <Block title="The Repack List">
        <KV rows={[
          ['Contents',     'The folders in the scmap workspace. With a Maps Folder set in Settings, only those whose name matches a folder inside it are listed.'],
          ['Order',        'Newest first, by folder modification time. The date sits under each name.'],
          ['Refresh List', 'Re-reads the workspace. Changes made outside the toolkit are not watched.'],
          ['One at a time','Every Pack button is disabled while a pack runs.'],
        ]} />
      </Block>
      <Block title="What Pack Writes">
        <KV rows={[
          ['Reads',     'The unpacked folder for that map. If several versions of the same map are unpacked, Pack uses the highest-numbered one, whichever row you clicked.'],
          ['Writes',    <><Tag>packed\&lt;map&gt;.scmap</Tag> in the workspace, version suffix dropped. Overwritten on every pack.</>],
          ['Copy-back', <>With a Maps Folder set, the result is also copied over <Tag>&lt;map&gt;.scmap</Tag> in the highest-numbered <Tag>&lt;map&gt;.vNNNN</Tag> folder inside it. No matching folder means no copy, without a warning.</>],
          ['Status',    'Shows the packed file and its size. It does not say whether the copy-back happened.'],
        ]} />
      </Block>
      <Block title="Copy-back Overwrites">
        <p>
          The copy goes to the highest version folder, not to the one you unpacked.
          Unpack <Tag>map.v0002</Tag> while <Tag>map.v0003</Tag> exists, and Pack replaces
          the .scmap in v0003. There is no undo — duplicate the version first if you
          want to keep it. Only the .scmap is copied; the Lua files next to it are
          left as they are.
        </p>
      </Block>
    </Section>
  );
}

function SectionPopout() {
  return (
    <Section>
      <Block title="A Separate Window">
        <p>
          Pop Out opens a small standalone window you can park on a second monitor
          next to the map editor. Only one exists at a time — clicking Pop Out again
          brings the open one to the front.
        </p>
        <KV rows={[
          ['Drop a .scmap', 'Unpacks immediately, into the same workspace as the main tab.'],
          ['Drop a folder', <>Packs immediately, to <Tag>packed\&lt;folder&gt;.scmap</Tag> next to the dropped folder. The pop-out never copies back into the maps folder.</>],
          ['Click the zone','Opens a file browser for a .scmap to unpack.'],
          ['Log',           'One line per block the parser writes, then the result.'],
          ['Open folder',   'Appears after a run and opens the output location.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionProblems() {
  return (
    <Section>
      <Block title="Parser Messages">
        <KV rows={[
          ['Not a map: … placeholder', 'FAF ships tiny stand-in .scmap files for co-op missions whose terrain lives in the game archives. There is nothing in them to unpack.'],
          ['Invalid scmap header',     'The file does not start like a .scmap — it is a different file with the wrong extension.'],
          ['Unsupported scmap version','The version is not 53, 56 or 60. No shipped map uses the others.'],
          ['Truncated .scmap',         'The file ends early. Almost always a download or copy that did not finish — get the file again.'],
          ['Could not delete old unpack folder', 'Something still holds a file from the previous unpack open — the editor, an Explorer preview, a sync tool. Close it and drop the map again.'],
        ]} />
      </Block>
      <Block title="Other Symptoms">
        <KV rows={[
          ['Map missing from Repack', 'Click Refresh List. If it is still missing, its folder name does not match a folder in your Maps Folder — usually because the .scmap was unpacked from outside it.'],
          ['Pack fails after an edit','Usually a syntax error in an edited Lua table, or a renamed file. Compare against a fresh unpack of the same map.'],
          ['No change in FA',         'The copy went to a different version folder than the one FA loads, or no copy happened because the Maps Folder is not set. Check the modification date of the .scmap you expect.'],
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
  { id: 'overview', index: '01', label: 'Overview',           render: () => <SectionOverview /> },
  { id: 'workflow', index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'unpack',   index: '03', label: 'Unpack',             render: () => <SectionUnpack /> },
  { id: 'files',    index: '04', label: 'Extracted Files',    render: () => <SectionFiles /> },
  { id: 'repack',   index: '05', label: 'Repack & Copy-back', render: () => <SectionRepack /> },
  { id: 'popout',   index: '06', label: 'Pop Out',            render: () => <SectionPopout /> },
  { id: 'problems', index: '07', label: 'Known Problems',     render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '08', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function ScmapHelp({ open, onClose, contextLabel, mapContext }) {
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

export function ScmapHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

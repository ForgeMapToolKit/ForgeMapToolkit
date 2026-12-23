/**
 * CustomProps help — content + HelpConsole wiring in one file.
 *
 * Usage in CustomProps.jsx:
 *   import { CustomPropsHelp, CustomPropsHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .cpt-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',        hint: 'What a custom prop is, and the three steps of this tab.' },
  { id: 'workflow', label: 'Workflow',        hint: 'Map name → add props → adjust textures → link → generate.' },
  { id: 'list',     label: 'The Prop List',   hint: 'Cards, names, badges and the detail panel.' },
  { id: 'editor',   label: 'Texture Editor',  hint: 'Sliders, tint, region, baked passes and LODs.' },
  { id: 'links',    label: 'Link Groups',     hint: 'Several meshes sharing one adjusted texture.' },
  { id: 'generate', label: 'Generate Output', hint: 'What is checked, what is written, and where.' },
  { id: 'addprop',  label: 'Add Prop',        hint: 'Bringing your own mesh and textures into the library.' },
];

const HELP_CATEGORIES = [
  { id: 'orient',  label: 'Getting oriented', hint: 'What does this tab do?',            sectionIds: ['overview', 'workflow'] },
  { id: 'recolor', label: 'Recolouring props', hint: 'The list, the editor, link groups.', sectionIds: ['list', 'editor', 'links'] },
  { id: 'files',   label: 'Files on disk',    hint: 'Generating, and adding own props.',  sectionIds: ['generate', 'addprop'] },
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
          FA ships one colour of every tree and rock. A map with an autumn palette
          or a scorched biome needs the same meshes in different colours, and FA
          only allows that by giving each recoloured prop its own blueprint, its
          own albedo texture and its own folder inside the map. This tab builds
          those file sets for you: pick a prop, shift its colour, generate.
        </p>
      </Block>
      <Block title="The Three Steps">
        <KV rows={[
          ['Props',    'Name the target map, add props from the library, recolour them and group them.'],
          ['Export',   'Writes every recoloured prop (and every link-group follower) into the map folder.'],
          ['Add Prop', 'Saves a prop of your own — mesh, textures, blueprint — into the toolkit’s custom props library, so it can then be picked like any game prop.'],
        ]} />
      </Block>
      <Block title="Original vs. Custom">
        <p>
          A prop you add but never recolour stays <Tag>original</Tag>: nothing is
          written for it, its game path is used as-is. Only a prop marked
          {' '}<Tag>custom texture</Tag> produces files.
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
          { title: 'Name the map', body: 'Type the map folder name, e.g. Hades_Dust.v0002. Without a .vXXXX suffix the tool appends .v0001. The Maps folder itself comes from Settings.' },
          { title: 'Add props', body: 'Click ADD FROM LIBRARY in the prop grid and pick game props, map props or your own saved props. Each becomes a card.' },
          { title: 'Recolour', body: 'Double-click a card to open the Texture Editor with every prop in the list as a tab. Adjust, then Apply to Selection. Adjusted props get a _custom name and the custom texture badge.' },
          { title: 'Link families', body: 'Optional. Press + Add Link on the prop whose colour others should share, then pick that group in Join group… on the other cards.' },
          { title: 'Generate', body: 'Open Export and hit GENERATE FILES. After a confirmation the file sets are written to <map>/env/props/. Then place the props in your map editor — generating does not place them.' },
        ]}
      />
    </Section>
  );
}

function SectionList() {
  return (
    <Section>
      <Block title="Cards">
        <KV rows={[
          ['Click',        'Selects the card and fills the detail panel on the right. Click again to deselect.'],
          ['Double-click', 'Opens the Texture Editor — always for the whole list, one tab per prop, not just the clicked card.'],
          ['Name field',   'Placeholder is the original prop name. On a recoloured prop the name becomes its output folder and files: /env/props/<name>/<name>_prop.bp. On an original prop it is only a label.'],
          ['File line',    'The blueprint file that will be referenced — the _custom one once a prop is recoloured.'],
          ['×',            'Removes the card. Its adjustments are gone; files already generated stay on disk.'],
        ]} />
      </Block>
      <Block title="Badges">
        <KV rows={[
          [<Tag key="o">original</Tag>,       'No adjustments — the game files are referenced directly, nothing is generated.'],
          [<Tag key="c">custom texture</Tag>, 'Has adjustments — a full file set will be written on Generate. A dot on the thumbnail says the same.'],
        ]} />
      </Block>
      <Block title="Detail Panel">
        <p>
          Shows the selected prop&apos;s identity, its adjustment values, and two file
          lists. <em>Pass 1 — Original</em> lists the game files the prop is read
          from; <em>Pass 2 — Custom</em> (recoloured props only) lists what Generate
          will write, with the albedo marked as adjusted and mesh and normal map as
          copied. These two &ldquo;passes&rdquo; are file listings — not the baked
          passes of the Texture Editor.
        </p>
      </Block>
    </Section>
  );
}

function SectionEditor() {
  return (
    <Section>
      <Block title="Basic Adjustments">
        <KV rows={[
          ['Hue Rotation', '−180° to +180°, default 0°. Rotates every colour around the wheel.'],
          ['Saturation',   '0–200 %, default 100 %. 0 is greyscale.'],
          ['Brightness',   '0–200 %, default 100 %. Multiplies the colour; bright areas clip.'],
          ['Contrast',     '0–200 %, default 100 %.'],
          ['Gamma',        '10–300, default 100. Moves the midtones; black and white stay put.'],
        ]} />
        <p>
          The chips under the sliders list what is currently changed. Reset (top
          right) returns this prop to neutral.
        </p>
      </Block>
      <Block title="Tint And Region">
        <KV rows={[
          ['Tint (Color Overlay)', 'Opacity 0–100 % paints a flat colour over the texture. Above 0 % the R, G, B sliders and nine presets appear.'],
          ['Restrict to Region',   'Limits all adjustments to a rectangle; everything outside stays original. Drag one on the second (adjusted) preview, or start from Select All / Center 50 %. Drag again to redefine it; Reset removes the region.'],
        ]} />
      </Block>
      <Block title="Preview And Baked Passes">
        <p>
          The top preview is split: original left, adjusted right. Below it,
          {' '}<Tag>Apply Changes — bake as new base</Tag> freezes the current result
          into a pass and resets the sliders, so the next adjustment works on top
          of it. Passes are listed under the preview: click one to step back to
          it, × deletes it and every pass after it, ⇢ opens <em>Apply pass to…</em>
          to copy that pass onto other props and LODs.
        </p>
        <p>
          Previews — and therefore baked passes — are drawn at most 512 px per
          side. A prop with baked passes is written from that baked image.
        </p>
      </Block>
      <Block title="On The Map">
        <p>
          {' '}<Tag>On the map</Tag> in the editor&apos;s header opens the tab&apos;s map in
          3D beside the sliders, with the prop standing in the middle of the
          playable area. It wears the adjusted texture as you move a slider,
          drawn with the game&apos;s prop shaders under the map&apos;s sun, shadows and
          fog, so you see how it will look in the game and whether it fits the
          ground around it. Every copy the map already has wears the edit too;
          click the ground to set the prop down somewhere else.
        </p>
        <p>
          The map shows LOD0, the close-up texture; on a LOD tab it keeps LOD0&apos;s
          look. The prop is the original blueprint, so the size and mesh are the
          game&apos;s own.
        </p>
      </Block>
      <Block title="LODs">
        <p>
          When a prop has separate LOD textures, a LOD bar appears above the editor.
          Each LOD has its own adjustments, starting from neutral.
          {' '}<Tag>← Copy from LOD0</Tag> starts a LOD from the main texture&apos;s
          values — use it so distant LODs keep the close-up colour.
        </p>
      </Block>
      <Block title="Closing">
        <p>
          <Tag>Apply to Selection</Tag> writes the adjustments of every tab back to
          the list. Cancel, ← Back and the backdrop close the editor without
          applying.
        </p>
      </Block>
    </Section>
  );
}

function SectionLinks() {
  return (
    <Section>
      <Block title="One Texture, Many Meshes">
        <p>
          Tree families come as size and damage variants — small, large, dead — that
          share one texture. Recolouring each separately means matching the colour
          by hand four times. A link group recolours one prop, the
          {' '}<em>source</em>, and lets the others reference its texture.
        </p>
      </Block>
      <Block title="Managing A Group">
        <KV rows={[
          ['Create',   <>Press <Tag>+ Add Link</Tag> on the prop whose colour should be shared.</>],
          ['Join',     <>On another card, pick the group in <Tag>Join group…</Tag>. Groups are listed by their source&apos;s name.</>],
          ['Source',   'The group member highest in the list. It must have texture adjustments — its albedo is the shared one.'],
          ['Leave',    'The × on a follower takes only that prop out.'],
          ['Dissolve', 'The × on the source ends the group for every member.'],
        ]} />
      </Block>
      <Block title="What A Follower Gets">
        <p>
          A follower is written into the <em>source&apos;s</em> folder under its own
          blueprint name. Its blueprint keeps its own meshes, but its albedo and
          normal map entries point at the source&apos;s files, so no separate main
          albedo or normal map is written for it. Its meshes are copied, and any
          LOD2/LOD3 albedos are still generated per prop.
        </p>
      </Block>
      <Block title="Keep Groups Single-Colour">
        <p>
          Every member shows the source&apos;s colour. Variants that need different
          hues belong in separate groups or none.
        </p>
      </Block>
    </Section>
  );
}

function SectionGenerate() {
  return (
    <Section>
      <Block title="Before Anything Is Written">
        <KV rows={[
          ['Ready state',  'GENERATE FILES is only ready once a map name is set and at least one prop has a custom texture or follows a link group.'],
          ['Maps folder',  'Taken from Settings. Missing → "No Maps folder configured."'],
          ['Unique names', 'Two recoloured props with the same name would overwrite each other — Generate stops with "Duplicate prop names".'],
          ['Confirmation', 'A dialog lists how many sets will be written, with textures vs. linked followers, and the target folder.'],
        ]} />
      </Block>
      <Block title="What Is Written">
        <KV rows={[
          ['Original prop',     'Nothing.'],
          ['Recoloured prop',   <><Tag>_prop.bp</Tag> (the original blueprint, re-pointed at the new files), every <Tag>_lodN.scm</Tag> found (copied), <Tag>_albedo.dds</Tag> (adjusted), <Tag>_normalsTS.dds</Tag> (copied), plus adjusted LOD2/LOD3 albedos where the prop has them.</>],
          ['Link follower',     'Its _prop.bp and meshes, in the source’s folder — see Link Groups.'],
          ['Where',             '<Maps folder>/<map>/env/props/<name>/'],
          ['Source files',      'Blueprint and meshes are read from the game archives (or from the map folder for props that already live in the map). The albedo is rebuilt from the prop’s preview image and encoded to DDS.'],
          ['README',            'With "Generate README file" on, CustomProps_Generation_README.txt is written to the map folder, listing every prop, its adjustments and its link group.'],
        ]} />
      </Block>
      <Block title="Running It Again">
        <p>
          Generating again overwrites blueprints and albedos in place. An existing
          normal map is kept. Folders from names you have since changed are not
          cleaned up.
        </p>
      </Block>
      <Block title="When Something Looks Wrong">
        <KV rows={[
          ['Props missing in-game',   'Generation only writes assets. Place the props in your map editor and save; also check the map name matches the folder exactly.'],
          ['Albedo unchanged',        'Check the card says custom texture and the editor’s chips list a change.'],
          ['Follower shows no texture', 'The source needs adjustments of its own. If a card higher in the list joined the group, that card became the source.'],
          ['Warning after generating', 'A blueprint or mesh could not be found in the game archives. Check the game path in Settings; you can continue or cancel from the dialog.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionAddProp() {
  return (
    <Section>
      <Block title="Where It Goes">
        <p>
          Save Prop writes into the toolkit&apos;s own custom props library — not into
          a map and not into the prop list. Afterwards, ADD FROM LIBRARY offers it
          alongside the game props (Rescan if it does not show up).
        </p>
      </Block>
      <Block title="Manual">
        <KV rows={[
          ['Prop Type', <><Tag>Tree</Tag> or <Tag>Rock</Tag>. The default comes from Settings. Switching type resets the blueprint values to that type&apos;s defaults.</>],
          ['Prop Name', 'Spaces become underscores. The path preview shows /env/props/<name>/<name>_prop.bp.'],
          ['Assets',    'Mesh LOD0 (.scm), Albedo (.dds) and Normal Map (.dds) are all required. + Add LOD levels adds optional LOD1/LOD2 meshes.'],
          ['Blueprint', 'Upload prop.bp, or Create prop.bp from a form with a live preview of the generated file.'],
        ]} />
      </Block>
      <Block title="Created Blueprints">
        <KV rows={[
          ['Fields',      'Reclaim Mass, Energy and Time, Health, Uniform Scale, LOD Cutoff, Size X/Y/Z, Help Text, Block Pathfinding — plus Occupancy Caps for rocks.'],
          ['Tree',        'Uses /lua/proptree.lua with burn and fall sounds. Defaults: mass 6, energy 15, health 50, scale 0.155, LOD cutoff 900, pathing not blocked.'],
          ['Rock',        'No script or sounds, adds a footprint. Defaults: mass 10, energy 0, health 50, scale 0.05, LOD cutoff 100, blocks pathing.'],
          ['LOD cutoffs', 'LOD1 and LOD2 get 55 % and 25 % of the LOD0 cutoff.'],
        ]} />
      </Block>
      <Block title="Drop Folder">
        <KV rows={[
          ['Reading',      'Drop a folder (or click to browse). Subfolders are read too. It looks for *_prop.bp, .scm and .dds/.tga/.png files.'],
          ['One blueprint', 'Values are read from the .bp and can be edited before saving. Tree or rock is detected from proptree.lua.'],
          ['Several',      'One tab per prop, each editable on its own (↺ Reset undoes edits).'],
          ['Pack Together', 'On by default: all props go into one folder named after the dropped folder, shared textures saved once. Off: every prop gets its own folder.'],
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
  { id: 'overview', index: '01', label: 'Overview',        render: () => <SectionOverview /> },
  { id: 'workflow', index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'list',     index: '03', label: 'The Prop List',   render: () => <SectionList /> },
  { id: 'editor',   index: '04', label: 'Texture Editor',  render: () => <SectionEditor /> },
  { id: 'links',    index: '05', label: 'Link Groups',     render: () => <SectionLinks /> },
  { id: 'generate', index: '06', label: 'Generate Output', render: () => <SectionGenerate /> },
  { id: 'addprop',  index: '07', label: 'Add Prop',        render: () => <SectionAddProp /> },
  { id: 'troubleshoot', index: '08', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function CustomPropsHelp({ open, onClose, contextLabel, mapContext }) {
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

export function CustomPropsHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

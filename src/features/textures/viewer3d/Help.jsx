/**
 * Help.jsx — Hilfe für den 3D Viewer, über HelpPanel (TAB_CONTRACT §7).
 *
 * Vorlage: Tabs/Emitter/Wreckage/Help.jsx. --tab-color kommt von .viewer3d-tab,
 * der Akzent wird also vererbt.
 *
 *   import { Viewer3DHelp, Viewer3DHelpButton } from './Help.jsx';
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const KV = ({ rows }) => (
  <div className="hc-kv">
    {rows.map(([k, v]) => (
      <div className="hc-kv__row" key={k}>
        <div className="hc-kv__key">{k}</div>
        <div className="hc-kv__val">{v}</div>
      </div>
    ))}
  </div>
);

const SectionOverview = () => (
  <div className="hc-section">
    <div className="hc-block">
      <p>
        A prop is judged in space, not on a swatch. The <strong>Layout</strong>{' '}
        workspace loads any number of Supreme Commander meshes with their
        albedo and stands them side by side on one shared floor ruled in
        ogrids, like Blender&rsquo;s viewport — so &ldquo;is this rock the
        right size next to that tank&rdquo; is answered by eye before the map
        is packed, not after. The <strong>Shading</strong> workspace picks one
        of those loaded objects and opens the Texture Editor&rsquo;s node
        graph on its albedo, painting the mesh live as you adjust hue,
        brightness or anything else in the graph.
      </p>
    </div>

    <div className="hc-block">
      <KV rows={[
        ['Ogrid', 'The unit a blueprint speaks. A 5 km map is 256 ogrids across, so one ogrid is nominally 19.5 m. Nominal — it is a map-scale convention, not a measurement.'],
        ['UniformScale', 'The blueprint field that shrinks the mesh. Every vanilla prop has one, median 0.05: the .scm is authored roughly twenty times oversized.'],
        ['Footprint', 'SizeX / SizeZ in the blueprint — what blocks pathing. Frequently left at the template 0.5 / 1 regardless of the object, so it is shown for information, not as a check.'],
        ['Pivot', 'Where (0,0,0) sits, marked by the accent cross. The mesh is not recentred: a wrong pivot is a defect worth seeing.'],
        ['Grid', 'Squares of ¼, 1, 4, 16 … ogrids, chosen by how far the camera is — never by what is on the floor. Zooming in fades smaller squares in between; the readout under the object count names the current size.'],
      ]} />
    </div>
  </div>
);

const SectionWorkflow = () => (
  <WorkflowSection
    label="Comparing and shading props"
    steps={[
      {
        title: 'Add objects in Layout',
        body: 'Browse the Props Library (pick several at once) or add a reference unit — tank, ACU, factory — from your own installation. Drop a loose .scm with its _albedo.dds for anything not in the library. Every object you add stands on the same floor, in the order you added it.',
      },
      {
        title: 'Set the scale, if one is loose',
        body: 'A dropped mesh has no blueprint and so no UniformScale. The presets under it cover the range vanilla uses (0.025 to 0.25). Skip this and the mesh stands about twenty times too tall.',
      },
      {
        title: 'Toggle and remove',
        body: 'Each object in the list has a visibility checkbox and a remove button — hide the reference to judge two props against each other instead, without losing either.',
      },
      {
        title: 'Switch to Shading to adjust one',
        body: 'Pick the object from the dropdown; the viewport isolates it while its node graph opens below, seeded from its own albedo. Every edit paints the mesh above live — no export needed to see it, though the output node can still write a DDS. With a node selected, F freezes the mesh on that node, B bypasses it, C marks it for compare, as in the Texture Editor. The result stays on the object when you go back to Layout.',
      },
      {
        title: 'Read the numbers, then orbit',
        body: 'The size line under each object is its measured mesh extent after scaling. Drag to orbit, wheel to zoom, shift-drag or middle-drag to pan, Frame to refit.',
      },
    ]}
  />
);

const SectionLimits = () => (
  <div className="hc-section">
    <div className="hc-block">
      <p>
        By default the lighting here is a neutral studio rig. <strong>Game
        shaders</strong> in the Layout workspace switches the objects to ports of
        the game&rsquo;s own shaders from mesh.fx, chosen by the
        blueprint&rsquo;s <span className="hc-tag">ShaderName</span>: for props
        NormalMappedAlpha, UndulatingNormalMappedAlpha (without the sway),
        NormalMappedGlow, VertexNormal and Clutter; for units FAF&rsquo;s
        high-fidelity PBR shaders Unit, Aeon, Insect and Seraphim, each with its
        faction&rsquo;s own reading of the SpecTeam texture and in the first
        army colour. They read the normal and specular maps, the map&rsquo;s
        environment cube and FAF&rsquo;s BRDF lookup, under the sun of the map
        named in the Map workspace, or of Seton&rsquo;s Clutch without one. Any
        other shader name keeps the studio look, which still puts each
        faction&rsquo;s team colour in.
      </p>
    </div>

    <div className="hc-block">
      <KV rows={[
        ['Not applied', 'Shadows, bloom from the glow channel, water colouring (the floor is not the map), LOD switching by distance, the Czar’s scrolling glow.'],
        ['Approximated', 'Alpha cutout — enabled when the albedo has a meaningful alpha channel, so foliage cards read correctly.'],
        ['Exact', 'Geometry, UVs, UniformScale, the ogrid grid, the reference unit’s size.'],
        ['Rest pose', 'Units are drawn unskinned. Fine for a size reference; not a pose the game would show.'],
      ]} />
    </div>
  </div>
);

const SectionMap = () => (
  <div className="hc-section">
    <div className="hc-block">
      <p>
        The <strong>Map</strong> workspace is the exception: it draws a map&rsquo;s
        terrain and water with Forged Alliance&rsquo;s own shaders, ported line for
        line to WebGL. Name a map in the maps folder and the view reads its
        heightmap, strata, masks, lighting and water from the .scmap and picks
        the terrain technique the map names.
      </p>
    </div>

    <div className="hc-block">
      <KV rows={[
        ['Techniques', 'TTerrain, TTerrainXP, Terrain200–252, the triplanar 200T–252T, Terrain400–402 and 400T–402T, and Terrain301. Any other name is drawn with TTerrainXP, and the panel says so.'],
        ['Shader sources', 'terrain.fx (including the open Terrain4xx pull request), frame.fx for the normal composition, water2.fx for the water. The panel compares each with the file FAF ships: when FAF changes one, it tells you the game may look different.'],
        ['Also drawn', 'The map\u2019s sky, its decals, its props with the game\u2019s prop shaders, their sun shadows (a 1024 map out to about three times the camera distance, softened with terrain.fx\u2019s 5\u00d75 Gaussian) and the map\u2019s distance fog (linear on depth, start and end moved out by 1.01 \u00d7 the camera distance, as WRenViewport::FogOn does).'],
        ['Not drawn', 'Units. The terrain is the heightmap at up to 1024 samples per side.'],
        ['Textures', 'Every stratum is resampled to one size per slot type (at most 1024) because WebGL offers fewer texture slots than the shaders use; the sampling itself is the game’s.'],
        ['Missing textures', 'A stratum the game files and the map folder do not have is listed under the shader states and drawn empty.'],
      ]} />
    </div>
  </div>
);

const SectionProblems = () => (
  <div className="hc-section">
    <div className="hc-block">
      <KV rows={[
        ['The prop dwarfs the tank',
          'A loose .scm carries no UniformScale. Set it under the object’s scale presets in the Objects list — vanilla props sit between 0.025 and 0.25, median 0.05.'],
        ['The mesh loads but is grey',
          'No albedo resolved. A library prop names its texture relative to its blueprint; if that .dds is not in the installation there is nothing to load. For a dropped mesh, drop the .dds alongside it.'],
        ['Foliage renders as solid cards',
          'The alpha cutout only switches on when the albedo actually carries alpha. An albedo whose alpha channel is fully opaque has no cutout to apply — that is the texture, not the viewer.'],
        ['Reference units are unavailable',
          'No Supreme Commander install path is configured. Set it in Settings; the reference meshes are read from your installation and are never shipped with the toolkit.'],
        ['A library prop will not load',
          'Four of the 334 stock prop blueprints (LavaSteam, some editor markers) are effect-only and point at a mesh that is not there. Nothing to fix on this side.'],
        ['Shading says to load an object first',
          'The Shading workspace adjusts an object that is already in Layout — it needs an albedo to seed its graph from. Add one in Layout, then switch workspaces.'],
      ]} />
    </div>
  </div>
);

/* Destinations for the Troubleshoot section's "I don't know how…" path. */
const HELP_LINKS = [
  { id: 'overview', label: 'Overview',       hint: 'What the viewer shows and the terms it uses — ogrid, UniformScale, footprint, pivot.' },
  { id: 'workflow', label: 'Workflow',       hint: 'The full pass: pick a source, set its scale, add a reference, read the numbers.' },
  { id: 'limits',   label: 'What It Shows',  hint: 'Which parts are exact, which are approximated, and which are not applied at all.' },
  { id: 'map',      label: 'Map Workspace',  hint: 'A map’s terrain and water on the game’s own shaders: what is ported and what is left out.' },
  { id: 'problems', label: 'Common Problems', hint: 'Oversized meshes, grey meshes, solid foliage, a disabled reference section.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: "I'm new here — what does this tab do?", sectionIds: ['overview', 'workflow'] },
  { id: 'wrong',  label: 'It looks wrong',   hint: 'Size, colour or shading is not what I expected.', sectionIds: ['problems', 'limits', 'map'] },
];

const SECTIONS = [
  { id: 'overview',     index: '01', label: 'Overview',        render: () => <SectionOverview /> },
  { id: 'workflow',     index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'limits',       index: '03', label: 'What It Shows',   render: () => <SectionLimits /> },
  { id: 'map',          index: '04', label: 'Map Workspace',   render: () => <SectionMap /> },
  { id: 'problems',     index: '05', label: 'Common Problems', render: () => <SectionProblems /> },
  {
    id: 'troubleshoot', index: '06', label: 'Troubleshooting',
    render: (nav) => (
      <TroubleshootSection {...nav} helpLinks={HELP_LINKS} helpCategories={HELP_CATEGORIES} contextLabel="3D Viewer" />
    ),
  },
];

export function Viewer3DHelp({ open, onClose }) {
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
      {active.render({ onNavigate: setActiveSection })}
    </HelpConsole>
  );
}

export function Viewer3DHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

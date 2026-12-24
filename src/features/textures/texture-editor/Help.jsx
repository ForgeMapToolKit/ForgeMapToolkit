/**
 * Texture Editor help — content + HelpConsole wiring in one file.
 *
 * Usage in TextureEditor.jsx:
 *   import { TextureEditorHelp, TextureEditorHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .node-editor-tab — accent inherited automatically.
 * Node names and templates come from src/shared/texture-graph/engine; keep
 * this list in step when a node is added.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview',  label: 'Overview',   hint: 'What a graph is and the four asset templates.' },
  { id: 'workflow',  label: 'Workflow',   hint: 'Template → nodes → wires → Output → Export DDS.' },
  { id: 'nodes',     label: 'Nodes',      hint: 'Every node, by what it does.' },
  { id: 'preview',   label: 'Preview',    hint: 'Freeze, compare A|B, bypass and the channel view.' },
  { id: 'keys',      label: 'Keys',       hint: 'Every keyboard shortcut.' },
  { id: 'projects',  label: 'Projects & Export', hint: 'Tabs, projects, .fmtgraph files and the DDS export.' },
  { id: 'problems',  label: 'Known Problems', hint: 'What the status messages mean.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',      sectionIds: ['overview', 'workflow'] },
  { id: 'using',  label: 'Building graphs',  hint: 'Nodes, preview and keys.',    sectionIds: ['nodes', 'preview', 'keys'] },
  { id: 'files',  label: 'Files & failures', hint: 'Saving, exporting, errors.',  sectionIds: ['projects', 'problems'] },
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
          The Texture Editor builds a texture from a graph of nodes, the way a shader graph does:
          sources make an image, modifiers change it, compositors combine several, and an Output
          node turns the result into a DDS file the game reads. Everything renders on the GPU, so
          a change shows at once.
        </p>
      </Block>
      <Block title="Templates">
        <p>A template starts a graph with the right size and Output node. After that the graph is yours — any node fits any template.</p>
        <KV rows={[
          ['WaterRamp',           <>256 × 16. The water&apos;s depth colour: colour from a Gradient, opacity from an Alpha Ramp, from shore (left) to deep water (right).</>],
          ['EnvCube (Reflection)', '1024 × 1024. The sky reflection on water and shiny surfaces, drawn as an equirectangular sky; the export projects it onto the six faces of a cube map, the form FA reads.'],
            ['EnvCube (edit an existing one)', '3072 × 512. An EnvCube loaded as its six faces side by side (+X −X +Y −Y +Z −Z), through Curves, Levels and Hue / Sat / Val to an EnvCube Output on "faces strip": edit it like a photo, export a cube map. Import Texture → "Canvas to this size" fits other cube sizes.'],
          ['Texture (DDS)',       '1024 × 1024. Any other texture: decals, terrain stratum, props.'],
          ['Asset Shading',       '512 × 512. The template behind the 3D Viewer\u2019s Shading workspace, which shades the selected mesh; here it works as a plain 512 texture.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionWorkflow() {
  return (
    <Section>
      <KV rows={[
        ['1 · Template', 'Pick one in the toolbar. It opens as a new tab with its Output node placed.'],
        ['2 · Add',      <>Press <Tag>Tab</Tag> and type a node&apos;s name, or click one in the Toolbox.</>],
        ['3 · Wire',     'Drag from an output socket to an input. Dragging from an output into empty space opens the search with that link waiting.'],
        ['4 · Tune',     'Select a node: its settings are in the Inspector. The preview follows every change.'],
        ['5 · Export',   'Set File name, Format and mipmaps on the Output node, press Export on it and choose a folder — the picker opens in the current map\u2019s folder.'],
      ]} />
    </Section>
  );
}

function SectionNodes() {
  return (
    <Section>
      <Block title="Sources — make an image">
        <p>Noise (FBM), Voronoi, Cracks, Gradient, Sky Gradient, Solid Colour, Import Texture, Cirrus Fibers (a ready cirrus texture: long combed threads in all four channels, never 0, seamless).</p>
      </Block>
      <Block title="Modifiers — change one image">
        <p>
          Levels, Curves, Auto Level, Brightness / Contrast, Hue / Sat / Val, Tint, Gradient Map,
          Invert, Threshold, Clamp, Blur, Sharpen, Glow / Bloom, Transform, Flip, Tile, Seamless,
          Swirl, Warp / Displace, UV Region, Alpha Ramp, Cirrus.
        </p>
      </Block>
      <Block title="Compositors — combine several">
        <p>Combine, Layers, Mask, Scatter, Channel Combine, Combine RGB + Alpha, Alpha Subtract.</p>
      </Block>
      <Block title="Outputs — become a file">
        <p>WaterRamp Output, EnvCube Output, Texture Output (DDS).</p>
      </Block>
    </Section>
  );
}

function SectionPreview() {
  return (
    <Section>
      <KV rows={[
        ['Freeze',   <>Select a node and press <Tag>F</Tag>: the preview stays on that node while you edit others — useful to watch an early step.</>],
        ['Compare',  <>Press <Tag>C</Tag> on one node, then on another: the preview splits into A | B. Drag the divider. <Tag>C</Tag> on a marked node unmarks it.</>],
        ['Bypass',   <>Press <Tag>B</Tag>: the node passes its first input through unchanged, to see what it adds.</>],
        ['Channels', 'The R, G, B and A buttons on the preview show one channel on its own — alpha is easy to misjudge in colour.'],
      ]} />
    </Section>
  );
}

function SectionKeys() {
  return (
    <Section>
      <KV rows={[
        ['Tab',                    'Add a node (search)'],
        ['Drag from the Toolbox',  'Add that node where it is dropped on the graph'],
        ['Drag a node to the viewport', 'Show it there, as F does; the node stays where it was'],
        ['Delete / Backspace',     'Delete the selected nodes or link'],
        ['Ctrl+Z',                 'Undo'],
        ['Ctrl+Shift+Z / Ctrl+Y',  'Redo'],
        ['Ctrl+C / Ctrl+X',        'Copy / cut the selected nodes, with the links between them'],
        ['Ctrl+V',                 'Paste at the mouse pointer (or beside the original), also into another tab or project; the pasted block is selected and drags as one'],
        ['Ctrl+D',                 'Duplicate the selected nodes'],
        ['Ctrl+Shift+V',           'Paste the copied settings into the selected nodes of the same type'],
        ['Ctrl+A / Esc',           'Select every node / clear the selection'],
        ['Ctrl+S',                 'Save the open tab'],
        ['Home / .',               'Fit the view to every node / to the selection'],
        ['Arrow keys',             'Move the selected nodes (Shift: in larger steps)'],
        ['F',                      'Freeze the preview on the selected node'],
        ['C',                      'Mark the selected node for A | B compare'],
        ['B',                      'Bypass the selected node'],
        ['Enter / Esc',            'In the node search: add the first result / close'],
      ]} />
      <p>The output node is never copied: a graph has exactly one. Undo belongs to the open tab: switching tabs starts a fresh history, so an undo never changes a graph you are not looking at.</p>
    </Section>
  );
}

function SectionProjects() {
  return (
    <Section>
      <Block title="Tabs and Projects">
        <p>
          Every open graph is a tab. Without a project, Save downloads the tab as a
          {' '}<Tag>.fmtgraph</Tag> file. A project is a folder: New creates it, and Save
          and Save All then write each tab into it as <Tag>&lt;tab name&gt;.fmtgraph</Tag>.
        </p>
        <p>Open tabs are kept between sessions, project or not.</p>
      </Block>
      <Block title="DDS Export">
        <KV rows={[
          ['Format',    <><Tag>DXT5</Tag> is compressed, what the game uses for most textures. <Tag>RGBA</Tag> is uncompressed: four times the size, no block artefacts — the WaterRamp default, because its 16-pixel height would show them.</>],
          ['Mipmaps',   'Smaller copies for distance. On for textures seen at many zoom levels, off for lookup ramps.'],
          ['File name', <>Written as <Tag>&lt;name&gt;.dds</Tag> in the folder you pick. A file of that name is replaced.</>],
        ]} />
      </Block>
    </Section>
  );
}

function SectionProblems() {
  return (
    <Section>
      <KV rows={[
        ['no output node',            'The graph needs an Output node to export. Add one from Outputs.'],
        ['output produced no texture', 'Nothing is wired into the Output node, or a node on the way has no input.'],
        ['Preview is plain dark grey', 'The selected node has nothing connected yet.'],
        ['Graph did not reopen',      'A saved graph that uses a node this version does not have is not restored, so it cannot break the editor. Open the .fmtgraph in a newer version.'],
      ]} />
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
  { id: 'workflow',     index: '02', label: 'Workflow',          render: () => <SectionWorkflow /> },
  { id: 'nodes',        index: '03', label: 'Nodes',             render: () => <SectionNodes /> },
  { id: 'preview',      index: '04', label: 'Preview',           render: () => <SectionPreview /> },
  { id: 'keys',         index: '05', label: 'Keys',              render: () => <SectionKeys /> },
  { id: 'projects',     index: '06', label: 'Projects & Export', render: () => <SectionProjects /> },
  { id: 'problems',     index: '07', label: 'Known Problems',    render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '08', label: 'Troubleshooting',   render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function TextureEditorHelp({ open, onClose, contextLabel, mapContext }) {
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

export function TextureEditorHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

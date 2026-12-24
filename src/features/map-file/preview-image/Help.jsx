/**
 * Preview Image help — content + HelpConsole wiring in one file.
 *
 * Usage in PreviewImage.jsx:
 *   import { PreviewImageHelp, PreviewImageHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .pi-theme — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview',   label: 'Overview',        hint: 'Where the lobby preview lives and what this tab needs to render one.' },
  { id: 'workflow',   label: 'Workflow',        hint: 'Map → resolution → generate → check.' },
  { id: 'resolution', label: 'Resolution',      hint: 'The four sizes and what the large ones cost in the lobby.' },
  { id: 'pipeline',   label: 'Pipeline',        hint: 'The four steps, what each one does, and how the step list reads.' },
  { id: 'writes',     label: 'Where It Writes', hint: 'Which files change and the working copy it leaves.' },
  { id: 'problems',   label: 'Known Problems',  hint: 'What each error message means and what to check.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',          sectionIds: ['overview', 'workflow'] },
  { id: 'using',  label: 'Using it well',    hint: 'Resolution and the pipeline.',    sectionIds: ['resolution', 'pipeline'] },
  { id: 'safety', label: 'Files & failures', hint: 'What changes, what goes wrong.',  sectionIds: ['writes', 'problems'] },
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
          The image a lobby shows for a map is stored inside its <Tag>.scmap</Tag> as
          {' '}<Tag>previewImage.dds</Tag>. This tab renders the map from
          straight above and writes the image into the .scmap. No map editor is involved.
        </p>
      </Block>
      <Block title="What It Needs">
        <KV rows={[
          ['Maps Folder', <>Set under <Tag>Settings → Game Paths</Tag>. The map is looked up inside it.</>],
          ['Game data',   <>The FA install and FAF data folders from the same page: the terrain, water and prop textures are read from there.</>],
        ]} />
        <p>
          Generate stays at Not Ready until a map name and the Maps Folder are set.
        </p>
      </Block>
      <Block title="What The Image Shows">
        <p>
          The same picture as the 3D view: the game&apos;s terrain shader for this map, its
          decals, props, shadows and water. Fog, sky, markers and the playable area are
          left out. A map that is not square lies in the middle between black bars.
          The Biome Changer renders the preview again by itself when it applies a biome.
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
          { title: 'Enter the map', body: 'Type the map folder name, e.g. Hades_Dust.v0002. Without a version suffix, .v0001 is assumed.' },
          { title: 'Pick a resolution', body: '1024 × 1024 is selected by default. The two larger sizes show what they add to the file.' },
          { title: 'Generate', body: 'In Output, Generate Preview runs four steps. Each one lights up in the Pipeline list as it runs and turns green when it is done.' },
          { title: 'Check the result', body: 'The rendered image appears in the aside with an Updated badge. The .scmap in the map folder now carries it.' },
        ]}
      />
    </Section>
  );
}

function SectionResolution() {
  return (
    <Section>
      <Block title="The Four Sizes">
        <KV rows={[
          ['512 × 512',   'The smallest file here, 1 MB. More than any lobby shows.'],
          ['1024 × 1024', 'The default, 4 MB.'],
          ['2048 × 2048', '16 MB in the .scmap.'],
          ['4096 × 4096', '64 MB in the .scmap, which every player downloads.'],
        ]} />
        <p>
          The image is stored uncompressed, as the game expects it, so its size counts
          in full. Most maps carry 256 × 256.
        </p>
      </Block>
    </Section>
  );
}

function SectionPipeline() {
  return (
    <Section>
      <Block title="Four Steps">
        <KV rows={[
          ['Unpacking .scmap',                 'The map\'s .scmap is unpacked into the toolkit\'s SCMAP workspace — the same unpack the SCMAP Tool uses.'],
          ['Rendering the map from above',     'The map is drawn out of sight at the chosen size.'],
          ['Replacing previewImage.dds',       <>The image goes into the working folder as an uncompressed A8R8G8B8 <Tag>previewImage.dds</Tag>.</>],
          ['Repacking .scmap',                 'The working folder is packed back over the map\'s .scmap.'],
        ]} />
      </Block>
      <Block title="Reading The Step List">
        <p>
          A number means the step has not started, a spinner that it is running, a
          green tick that it finished. The run stops at the first step that fails, and
          its message appears under the list.
        </p>
      </Block>
    </Section>
  );
}

function SectionWrites() {
  return (
    <Section>
      <Block title="What Changes">
        <KV rows={[
          ['.scmap',      'Overwritten in place in the map folder. No new version is made — duplicate the folder first if you want to keep the old preview.'],
          ['Lua files',   'Not touched.'],
          ['Working copy',<>The unpacked map stays in the SCMAP workspace under the version folder&apos;s name. It is not cleaned up; the next unpack of that version replaces them, including any edits you made there with the SCMAP Tool.</>],
        ]} />
      </Block>
    </Section>
  );
}

function SectionProblems() {
  return (
    <Section>
      <Block title="Error Messages">
        <KV rows={[
          ['Unpack failed',             <>The parser refused the .scmap. The SCMAP Tool help lists the parser&apos;s messages.</>],
          ['Render failed',             'The map or its textures could not be read; the message names what. Nothing was written.'],
          ['Pack failed',               'The .scmap is locked, usually by the map editor. Close it and generate again.'],
        ]} />
      </Block>
      <Block title="Other Symptoms">
        <KV rows={[
          ['Generate stays Not Ready', 'A map name or the Maps Folder is missing.'],
          ['Lobby shows the old image','The client may still hold its cached copy of the preview. Restart it after updating the map.'],
          ['Props or textures missing', 'The game data was not found. Check the FA install and FAF data folders in Settings → Game Paths.'],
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
  { id: 'overview',   index: '01', label: 'Overview',        render: () => <SectionOverview /> },
  { id: 'workflow',   index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'resolution', index: '03', label: 'Resolution',      render: () => <SectionResolution /> },
  { id: 'pipeline',   index: '04', label: 'Pipeline',        render: () => <SectionPipeline /> },
  { id: 'writes',     index: '05', label: 'Where It Writes', render: () => <SectionWrites /> },
  { id: 'problems',   index: '06', label: 'Known Problems',  render: () => <SectionProblems /> },
  { id: 'troubleshoot', index: '07', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function PreviewImageHelp({ open, onClose, contextLabel, mapContext }) {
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

export function PreviewImageHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

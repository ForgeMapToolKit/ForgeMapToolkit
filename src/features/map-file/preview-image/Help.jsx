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
  { id: 'pipeline',   label: 'Pipeline',        hint: 'The five steps, what each one does, and how the step list reads.' },
  { id: 'writes',     label: 'Where It Writes', hint: 'Which files change, the working copy it leaves, and the copy-back caveat.' },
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
          {' '}<Tag>previewImage.dds</Tag>. This tab has the FAF Map Editor render a
          fresh top-down image of the map and writes it into the .scmap — no manual
          unpacking, no DDS conversion by hand.
        </p>
      </Block>
      <Block title="What It Needs">
        <KV rows={[
          ['Map Editor',  <>The FAForever Map Editor executable, set under <Tag>Settings → Game Paths</Tag>.</>],
          ['Maps Folder', <>Also under <Tag>Settings → Game Paths</Tag>. The map is looked up inside it.</>],
          ['Map files',   <><Tag>&lt;name&gt;.scmap</Tag> and <Tag>&lt;name&gt;_scenario.lua</Tag> in the map folder, named like the folder without its version suffix.</>],
        ]} />
        <p>
          Generate stays at Not Ready until a map name and both paths are set; the
          Configuration section names whichever path is missing.
        </p>
      </Block>
      <Block title="Editor Preferences">
        <p>
          The editor finds the game data through its own path settings. If it was
          never set up, the tab fills in the FA install, FAF data and maps paths from
          Settings before the render. Paths you set in the editor are left alone.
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
          { title: 'Pick a resolution', body: '1024 × 1024 is selected by default. The two larger sizes show a notice explaining what they cost.' },
          { title: 'Generate', body: 'In Output, Generate Preview runs five steps. Each one lights up in the Pipeline list as it runs and turns green when it is done.' },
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
          ['512 × 512',   'Fastest to render and convert. Good for quick checks.'],
          ['1024 × 1024', 'The default.'],
          ['2048 × 2048', 'Noticeably longer to render and convert.'],
          ['4096 × 4096', 'The largest and the slowest to render and convert.'],
        ]} />
        <p>
          The editor renders at exactly the chosen size and the DDS keeps those
          dimensions.
        </p>
      </Block>
    </Section>
  );
}

function SectionPipeline() {
  return (
    <Section>
      <Block title="Five Steps">
        <KV rows={[
          ['Unpacking .scmap',                 'The map\'s .scmap is unpacked into the toolkit\'s SCMAP workspace — the same unpack the SCMAP Tool uses.'],
          ['Rendering preview via Map Editor', <>The editor runs hidden with <Tag>-renderPreviewImage</Tag>, the size, the scenario and a target PNG. The tab waits for <Tag>preview_&lt;w&gt;x&lt;h&gt;.png</Tag> to appear in the working folder.</>],
          ['Converting PNG → DDS',             <>sharp turns the PNG into an uncompressed A8R8G8B8 DDS and writes it as <Tag>previewImage.dds</Tag> in the working folder.</>],
          ['Replacing previewImage.dds',       'Ticks off together with the conversion — the DDS was written in place by the step before.'],
          ['Repacking .scmap',                 'The working folder is packed back over the map\'s .scmap.'],
        ]} />
      </Block>
      <Block title="Waiting On The Editor">
        <p>
          The render step gives up if the PNG has not appeared 10 seconds after the
          editor exits, or after 120 seconds if the editor never exits — in that case
          the editor process is killed.
        </p>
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
          ['Working copy',<>The unpacked map and the rendered PNG stay in the SCMAP workspace under the version folder&apos;s name. They are not cleaned up; the next unpack of that version replaces them, including any edits you made there with the SCMAP Tool.</>],
        ]} />
      </Block>
      <Block title="Copy-back Reaches The Newest Version">
        <p>
          The repack goes through the shared SCMAP pack step, which also copies the
          result over the <Tag>.scmap</Tag> in the highest-numbered version of the map
          in your Maps Folder. Generating for an older version while a newer one exists
          overwrites the newer one&apos;s .scmap with the older map. Generate on the
          newest version.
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
          ['Unpack failed',             <>No <Tag>&lt;name&gt;.scmap</Tag> in the folder, or the parser refused it. The SCMAP Tool help lists the parser&apos;s messages.</>],
          ['Editor not found',          'The Map Editor path in Settings points at a file that no longer exists.'],
          ['Scenario file not found',   <>The scenario must be named <Tag>&lt;name&gt;_scenario.lua</Tag>, matching the folder name without its version suffix.</>],
          ['PNG was not written',       'The editor started but did not render. Release v1.2 and older cannot render from the command line: use a newer build. Otherwise it could not load the map, so check the paths in the editor and open the map there once by hand.'],
          ['Does not know this map\'s terrain shader', 'Your editor build lacks the shader the map uses, for example Terrain401, so the ground came out magenta. Nothing was written. Use a build that supports it.'],
          ['DDS conversion failed',     'sharp could not be loaded, so the PNG cannot be converted.'],
          ['Pack failed',               'The .scmap is locked, usually by the map editor. Close it and generate again.'],
        ]} />
      </Block>
      <Block title="Other Symptoms">
        <KV rows={[
          ['Generate stays Not Ready', 'A map name, the Map Editor path or the Maps Folder is missing.'],
          ['Lobby shows the old image','The client may still hold its cached copy of the preview. Restart it after updating the map.'],
          ['Wrong version changed',    'See Where It Writes — the copy-back goes to the newest version.'],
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

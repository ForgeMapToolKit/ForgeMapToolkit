/**
 * Contributions help — content + HelpConsole wiring in one file.
 *
 * Usage in Contributions.jsx:
 *   import { ContributionsHelp, ContributionsHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .ct-tab — accent inherited automatically.
 * Every concrete claim here (paths, required slots, labels, thresholds) is
 * read off Contributions.jsx and electron/modules/community.js — keep them in
 * step when either changes.
 */

import React, { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview',    label: 'Overview',            hint: 'What Upload, Download and Leaderboard do, and where the data comes from.' },
  { id: 'workflow',    label: 'Workflow',            hint: 'Connect → pick a type → fill one side → submit → review.' },
  { id: 'github',      label: 'GitHub & Submitting', hint: 'Device-flow sign-in, what Submit needs, what the PR looks like.' },
  { id: 'types',       label: 'Asset Types',         hint: 'Required files, folder conventions and repo paths per type.' },
  { id: 'download',    label: 'Download',            hint: 'Filtering, the detail view, and where downloaded files land.' },
  { id: 'leaderboard', label: 'Leaderboard & Tiers', hint: 'How contributors are counted, ranked and tiered.' },
];

const HELP_CATEGORIES = [
  { id: 'orient',     label: 'Getting oriented',  hint: 'What does this tab do?',            sectionIds: ['overview', 'workflow'] },
  { id: 'contribute', label: 'Submitting assets', hint: 'Sign-in, files, the pull request.', sectionIds: ['github', 'types'] },
  { id: 'browse',     label: 'Browsing',          hint: 'Downloads and the leaderboard.',    sectionIds: ['download', 'leaderboard'] },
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
          Contributions connects the toolkit to the community asset repository,
          {' '}<Tag>ForgeMapToolKit/ForgeMapToolkit-Assets</Tag> on GitHub. Upload opens a
          pull request there, Download lists what has been merged, and Leaderboard
          ranks the people who contributed it.
        </p>
        <KV rows={[
          ['Upload',      'Submit a prop, skybox, emitter or texture. Each type has a Single side (one asset, one slot per file) and a Merged Folder side (drop a whole folder).'],
          ['Download',    'Every merged asset whose folder still exists in the repo, with a type filter and search.'],
          ['Leaderboard', 'Contributors ranked by approved items, with tier badges and a profile per person.'],
        ]} />
      </Block>
      <Block title="Where The Data Comes From">
        <p>
          Download and Leaderboard are both built from the repo&apos;s merged pull
          requests, read through the GitHub API. Open or unmerged PRs are never shown,
          and an asset whose folder was later removed from the repo drops out of both
          lists.
        </p>
        <p>
          The result is cached for 10 minutes. The <Tag>refresh</Tag> link under the
          leaderboard reloads it immediately.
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
          { title: 'Connect GitHub', body: 'Click Connect in the panel at the top of Upload, open github.com/login/device, enter the code shown and approve. Submitting requires a connected account.' },
          { title: 'Pick the asset type', body: 'Use the type rail: Prop, Skybox, Emitter or Texture. Switching type clears the name field; files you already dropped for another type stay where they were.' },
          { title: 'Fill one side', body: 'Fill the Single side slot by slot, or drop a folder on the Merged Folder side. Whichever side holds data becomes active and the other dims. Once a folder is dropped, the folder side wins.' },
          { title: 'Notes and submit', body: 'Add optional notes for the reviewer, then Submit. The status line above the button says what is still missing. On success the section shows the PR number and a link to it.' },
          { title: 'Review and merge', body: 'A maintainer reviews the PR on GitHub. Once it is merged, the asset appears in Download and counts towards your leaderboard total.' },
        ]}
      />
    </Section>
  );
}

function SectionGitHub() {
  return (
    <Section>
      <Block title="Sign-In">
        <KV rows={[
          ['Flow',       'GitHub device flow. Connect requests a short code; you enter it at github.com/login/device in any browser. The app checks every 5 seconds and backs off when GitHub asks it to.'],
          ['Permission', <>The <Tag>public_repo</Tag> scope — enough to create a branch and open a pull request on the public assets repo.</>],
          ['Storage',    'The token is stored encrypted through the operating system keychain and survives restarts until you disconnect. Where no keychain is available it falls back to a plain file in the app data folder.'],
          ['Cancel',     'Stops a pending sign-in.'],
          ['Disconnect', 'Deletes the stored token locally. Nothing changes on your GitHub account.'],
        ]} />
      </Block>
      <Block title="What Submit Needs">
        <p>
          The button stays disabled until GitHub is connected and the active side of
          the current type has every required file. The line above it tells you which
          of the two is missing.
        </p>
        <p>
          The Display Name field appears while GitHub is disconnected. Submitting still
          requires GitHub, and the PR is then credited to your GitHub username — the
          alias does not currently end up on a PR.
        </p>
      </Block>
      <Block title="What Gets Created">
        <KV rows={[
          ['Branch',   <><Tag>contributions/&lt;user&gt;-&lt;asset&gt;-&lt;timestamp&gt;</Tag>, one per submission.</>],
          ['Commit',   'All files in a single commit, at the repo paths listed under Asset Types.'],
          ['PR title', <><Tag>[TYPE] &lt;asset name&gt; — by &lt;user&gt;</Tag></>],
          ['PR body',  'Contributor, asset type, asset name, and your reviewer notes.'],
        ]} />
      </Block>
      <Block title="Common Problems">
        <KV rows={[
          ['Spinner never resolves', 'The code expired or was denied — the panel falls back to Connect. Start again and enter the code at github.com/login/device, nowhere else.'],
          ['Submit stays disabled',  'Read the status line. Connected but still disabled means a required slot on the active side is empty — see Asset Types.'],
          ['Permission denied',      'GitHub refused the token (403). Disconnect, connect again, and resubmit.'],
          ['Wrong file in a slot',   'A file whose extension the slot does not accept turns the tile red. It does not block Submit, so check before sending.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionTypes() {
  return (
    <Section>
      <Block title="Prop">
        <KV rows={[
          ['Single — required', 'Prop name, Blueprint (_prop.bp), LOD0 mesh (.scm), Albedo, Normal map and Preview PNG. All six are needed.'],
          ['Single — optional', <>LOD1 mesh. <Tag>+ Add LOD1 (optional)</Tag> appears once LOD0 is dropped.</>],
          ['Written as',        <><Tag>props/community/&lt;name&gt;/</Tag> with <Tag>_prop.bp</Tag> <Tag>_lod0.scm</Tag> <Tag>_albedo.dds</Tag> <Tag>_normalsTS.dds</Tag> <Tag>_preview.png</Tag> (and <Tag>_lod1.scm</Tag>). Files are renamed to this convention whatever you dropped.</>],
          ['Merged folder',     'Every file ending in _prop.bp is one prop. Meshes (.scm) and textures (.dds / .tga / .png) are matched by name prefix, so several props can share one texture. The folder needs at least one mesh and one texture before Submit unlocks. Files keep their names under props/community/<folder name>/.'],
        ]} />
      </Block>
      <Block title="Skybox">
        <KV rows={[
          ['Single — required', 'Skybox name, the .scmskybox file and Preview 1.'],
          ['Single — optional', 'Previews 2 and 3; custom Albedo, Glow and Cirrus DDS. Leave the textures empty to use the stock game assets.'],
          ['Written as',        <><Tag>skyboxes/community/&lt;name&gt;/</Tag> with <Tag>&lt;name&gt;.scmskybox</Tag>, <Tag>assets/&lt;name&gt;.dds</Tag>, <Tag>assets/&lt;name&gt;_glow.dds</Tag>, <Tag>assets/&lt;name&gt;_cirrus.dds</Tag>, <Tag>prev/1.png</Tag> … <Tag>prev/3.png</Tag>.</>],
          ['Folder',            'name.scmskybox, name_albedo.dds, name_glow.dds, name_cirrus.dds, and name_prev.png or name_prev1–3.png. Without a _prev file the first image becomes Preview 1. A .scmskybox and one preview are required.'],
        ]} />
        <p>
          The Skybox Generator tab exports <Tag>.scmskybox</Tag> files directly.
        </p>
      </Block>
      <Block title="Emitter">
        <KV rows={[
          ['Category',          'Required on both sides. It is the subfolder that groups the emitter in the Emitter Library.'],
          ['Single — required', 'Emitter name and its .bp.'],
          ['Single — optional', 'Normal texture (the shape and surface of what is emitted) and Ramp texture (a horizontal gradient for colour over lifetime).'],
          ['Written as',        <><Tag>emitter/&lt;category&gt;/</Tag> with <Tag>&lt;name&gt;.bp</Tag> <Tag>&lt;name&gt;_normal.dds</Tag> <Tag>&lt;name&gt;_ramp.dds</Tag>.</>],
          ['Folder',            'One emitter per .bp. name_normal.dds and name_ramp.dds are paired to it by name.'],
          ['Preview',           'Emitters have no preview slot, so their cards show NO PREVIEW in Download.'],
        ]} />
      </Block>
      <Block title="Texture">
        <KV rows={[
          ['Single — required', 'Texture set name, Albedo DDS and Albedo Preview.'],
          ['Single — optional', 'Normals DDS and Normal Preview.'],
          ['Written as',        <><Tag>textures/&lt;name&gt;/</Tag> with <Tag>_albedo.dds</Tag> <Tag>_normalsTS.dds</Tag> <Tag>_preview.png</Tag> <Tag>_normal_preview.png</Tag>.</>],
          ['Folder',            'Pairs by base name: name_albedo.dds + name_normalsTS.dds, previews name_preview.png (or name_albedo_preview.png) and name_normal_preview.png. Written to textures/<folder name>/.'],
          ['Size',              'Power-of-two, at least 512×512; 2048×2048 recommended.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionDownload() {
  return (
    <Section>
      <Block title="Browsing">
        <KV rows={[
          ['Type filter', 'All, Prop, Skybox, Emitter, Texture — each with its count.'],
          ['Search',      'Matches the asset name and the contributor name.'],
          ['Cards',       'Preview, type badge, contributor (coloured by tier), merge date, and an item count for multi-item folders. Skybox cards carry a Gen mark.'],
        ]} />
      </Block>
      <Block title="Detail View">
        <KV rows={[
          ['Previews',  'Arrows and dots appear when an asset has more than one preview.'],
          ['Download',  'One Download button, or one per item plus Download All when the PR held several props, emitters, skyboxes or texture sets.'],
          ['States',    'The button reads … while working, then Downloaded or Failed.'],
          ['PR link',   'PR #number opens the merged pull request on GitHub.'],
          ['Files',     'The files that PR added.'],
        ]} />
      </Block>
      <Block title="Where Files Land">
        <p>
          Downloads are written into the toolkit&apos;s own <Tag>public/</Tag> folder,
          mirroring the repo path (a prop lands in
          {' '}<Tag>public/props/community/&lt;name&gt;/</Tag>). Preview images
          (.png / .jpg) are never downloaded. Downloading again overwrites the files.
        </p>
      </Block>
      <Block title="Skybox Into The Generator">
        <p>
          Skybox assets offer <Tag>Load into Skybox Generator</Tag>. It fetches the
          {' '}.scmskybox and hands it to the Skybox Generator. With
          {' '}<Tag>Auto-switch to Skybox Generator</Tag> on in Settings (the default),
          the app switches there straight away; with it off, a note tells you to open
          the Generator yourself.
        </p>
      </Block>
      <Block title="Common Problems">
        <KV rows={[
          ['Merged asset not showing', 'The list is cached for 10 minutes. Use refresh under the leaderboard to reload now.'],
          ['Card shows NO PREVIEW',    'Emitters never have one. Other types need prev/1.png or a *_preview.png in the PR.'],
          ['Download shows Failed',    'Usually network or the GitHub API rate limit. Requests without a connected account get a much lower limit — connecting GitHub raises it.'],
        ]} />
      </Block>
    </Section>
  );
}

function SectionLeaderboard() {
  return (
    <Section>
      <Block title="Ranking">
        <p>
          Contributors are sorted by approved items. A PR holding several .bp files
          (props, emitters) or several .scmskybox files counts once per item, not once
          per PR. Only merged PRs whose folder is still in the repo count. The top
          three ranks are marked gold, silver and bronze.
        </p>
      </Block>
      <Block title="Tiers">
        <KV rows={[
          ['Member',  '5+ approved'],
          ['Bronze',  '15+ approved'],
          ['Silver',  '35+ approved'],
          ['Gold',    '50+ approved'],
          ['Diamond', '75+ approved'],
          ['Emerald', '100+ approved'],
        ]} />
        <p>
          Below 5 approved no tier is shown. Tiers are computed in the app from the
          approved count — nobody assigns them by hand.
        </p>
      </Block>
      <Block title="Profile">
        <p>
          Click a row to open that contributor: avatar, tier, rank, per-type counts and
          the approved TOTAL, how many more approved items reach the next tier, and the
          list of their approved contributions with type, status and merge date.
          {' '}<Tag>back to leaderboard</Tag> returns to the list.
        </p>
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
  { id: 'overview',     index: '01', label: 'Overview',            render: () => <SectionOverview /> },
  { id: 'workflow',     index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'github',       index: '03', label: 'GitHub & Submitting', render: () => <SectionGitHub /> },
  { id: 'types',        index: '04', label: 'Asset Types',         render: () => <SectionTypes /> },
  { id: 'download',     index: '05', label: 'Download',            render: () => <SectionDownload /> },
  { id: 'leaderboard',  index: '06', label: 'Leaderboard & Tiers', render: () => <SectionLeaderboard /> },
  { id: 'troubleshoot', index: '07', label: 'Troubleshooting',     render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function ContributionsHelp({ open, onClose, contextLabel, mapContext }) {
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

export function ContributionsHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

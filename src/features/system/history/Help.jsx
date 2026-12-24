/**
 * History help — content + HelpConsole wiring in one file.
 *
 * Usage in History.jsx:
 *   import { HistoryHelp, HistoryHelpButton } from './Help.jsx';
 *
 * --tab-color is set by .hist-tab — accent inherited automatically.
 */

import { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

const HELP_LINKS = [
  { id: 'overview', label: 'Overview',          hint: 'What a snapshot is, which tabs record one, and what it holds.' },
  { id: 'workflow', label: 'Workflow',          hint: 'Generate → find the entry → read the diff → edit or restore.' },
  { id: 'register', label: 'The Register',      hint: 'Search, tab filters, the entry list and clearing a tab.' },
  { id: 'reading',  label: 'Reading A Snapshot',hint: 'The detail header, file rows and the side-by-side diff.' },
  { id: 'editor',   label: 'Lua Editor',        hint: 'The split Before | After editor and Save & Repack.' },
  { id: 'restore',  label: 'Restoring',         hint: 'Per-file restore, whole-snapshot restore, and patch conflicts.' },
  { id: 'storage',  label: 'Storage & Limits',  hint: 'Where history lives on disk, how much is kept, what is stored.' },
];

const HELP_CATEGORIES = [
  { id: 'orient', label: 'Getting oriented', hint: 'What does this tab do?',            sectionIds: ['overview', 'workflow'] },
  { id: 'using',  label: 'Using it well',    hint: 'Finding and reading snapshots.',    sectionIds: ['register', 'reading'] },
  { id: 'change', label: 'Changing a map',   hint: 'Editing, restoring, disk limits.',  sectionIds: ['editor', 'restore', 'storage'] },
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
      <Block title="What This Tab Is">
        <p>
          A tool that writes into a map&apos;s .scmap first unpacks it into a working
          folder. History photographs that folder immediately before and immediately
          after the write, and keeps the difference. Every entry here is one such
          write: which files appeared, which disappeared, which changed — and for text
          files, exactly which lines.
        </p>
        <p>
          That makes History two things at once: an audit trail you can read, and an
          undo you can apply. Nothing is recorded by hand — the generating tab commits
          the entry itself.
        </p>
      </Block>
      <Block title="Who Records Snapshots">
        <p>
          Only runs that repack a .scmap record one. Today that is <Tag>Rock Erosion</Tag>
          {' '}<Tag>TreeMap</Tag> <Tag>Skybox</Tag> <Tag>Stars</Tag>, plus this tab&apos;s own
          edits and restores, which appear under <Tag>History</Tag>. A Raw-Lua export
          never touches the .scmap, so it never shows up here. The filter row only
          lists tabs that actually have entries.
        </p>
      </Block>
      <Block title="What A Snapshot Holds">
        <KV rows={[
          ['Map',        'The map name the generating tab recorded, plus the unpacked folder path.'],
          ['Time',       'Timestamp of the commit, shown as DD.MM.YY HH:MM:SS.'],
          ['Before / after', 'Every file in the folder. Text files with their full content, binary files (.dds, .raw, images) by byte size only.'],
          ['Diff',       'Added, removed, modified and unchanged files, computed once at commit time. Text files also carry a line-level diff.'],
          ['Summary',    'The +N / −N / ~N counts shown on each entry.'],
        ]} />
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
          { title: 'Generate somewhere else', body: 'Run a .scmap write in a recording tab — Rock Erosion, TreeMap, Skybox or Stars. The entry is committed automatically once the after-snapshot is read.' },
          { title: 'Find the entry', body: 'Open History. Newest entries sit on top. Narrow the list by typing a map or tab name, or by picking that tab in the filter row.' },
          { title: 'Read what changed', body: 'Click the entry. The aside lists every added, modified and removed file; click a text file to open its side-by-side diff.' },
          { title: 'Edit if needed', body: 'A .lua file opens the full-screen editor instead. Change the After pane and Save & Repack writes it back and repacks the map.' },
          { title: 'Or take it back', body: 'Restore previous state under a file row reverts just that file. Every edit and restore is itself recorded as a new History entry.' },
        ]}
      />
    </Section>
  );
}

function SectionRegister() {
  return (
    <Section>
      <Block title="Search">
        <p>
          The field under <Tag>Snapshots</Tag> filters as you type. It matches the map
          name and the tab name, case-insensitive — <Tag>kaali</Tag> finds Kaali,
          {' '}<Tag>stars</Tag> finds every Stars run. Empty the field to see everything again.
        </p>
      </Block>
      <Block title="Tab Filters">
        <KV rows={[
          ['All',        'Every entry from every tab, newest first. Each row then shows which tab produced it.'],
          ['A tab name', 'Only that tab\'s entries. One appears per tab that has history, in that tab\'s own colour.'],
          ['Switching',  'Picking a specific tab also clears the current selection; switching back to All keeps it.'],
        ]} />
      </Block>
      <Block title="The Entry List">
        <KV rows={[
          ['Row',       'Map name and timestamp, then the source tab and the change counts.'],
          ['Counts',    <><Tag>+N</Tag> added · <Tag>−N</Tag> removed · <Tag>~N</Tag> modified files. A run that changed nothing reads <em>no changes</em>.</>],
          ['Selecting', 'Click a row to open it in the aside; click the selected row again to close it.'],
        ]} />
      </Block>
      <Block title="Clearing A Tab">
        <p>
          With a specific tab selected, <Tag>Clear … History</Tag> appears below the
          filters. It asks once — <em>Yes, clear</em> or <em>Cancel</em> — and then
          removes every entry of that tab from disk. There is no undo and no clear-all:
          under All the button is hidden, so clear tabs one at a time.
        </p>
      </Block>
    </Section>
  );
}

function SectionReading() {
  return (
    <Section>
      <Block title="The Detail Header">
        <p>
          Stays pinned while the file list scrolls: a dot in the source tab&apos;s colour,
          the map name, timestamp, the unpacked folder path, the summary counts and a
          badge naming the tab that wrote it.
        </p>
      </Block>
      <Block title="File Rows">
        <KV rows={[
          ['Grouping',  'Added, Modified, Removed, then Unchanged — each with its count.'],
          ['Category',  'Props Lua, Data Lua, Lua, Heightmap, Normal Map, Water, Texture Mask, Preview, DDS, RAW or Other, read from the file name.'],
          ['Size',      'Added and removed files show their size; modified files show before / after and the delta.'],
          ['Click',     <>A .lua file shows <Tag>click to edit</Tag> and opens the editor. Other text files expand inline. Binary files have nothing to expand.</>],
          ['Unchanged', 'Listed by name only. They were in the snapshot; they simply produced no difference.'],
        ]} />
      </Block>
      <Block title="The Side-By-Side Diff">
        <KV rows={[
          ['Before',       'Left column. Removed lines are tinted red with a − in the gutter.'],
          ['After',        'Right column. Added lines are tinted green with a +.'],
          ['Replaced line','A removed line directly followed by an added one is paired, and the changed characters inside it are highlighted — strike-through on the left, filled on the right. Single-value edits in dense Lua tables become obvious.'],
          ['Hatched cell', 'This side has no line where the other side has one.'],
          ['Context',      <>Two lines around each change; longer equal runs collapse to <em>… N unchanged lines …</em>. <Tag>show all N lines</Tag> expands the whole file.</>],
        ]} />
      </Block>
      <Block title="Binary Files">
        <p>
          A .dds or .raw counts as modified only when its byte size changed. Pixel data
          is never stored, so a texture re-saved at the same size reads as unchanged
          even if it looks different.
        </p>
      </Block>
    </Section>
  );
}

function SectionEditor() {
  return (
    <Section>
      <Block title="Split View">
        <KV rows={[
          ['Before',      'Read-only, rebuilt from the recorded diff. Removed lines carry a red bar in the gutter. Absent for a file the run added.'],
          ['After',       'Editable — the file as the run left it. Added lines carry a green bar. Type straight into it.'],
          ['Scroll sync', 'Scrolling either pane moves both, so corresponding lines stay side by side.'],
          ['Large files', 'Only the lines around the viewport are rendered, so files with thousands of lines open without stalling.'],
          ['Status bar',  'Line counts before and after, character count, added and removed line counts, and the folder path.'],
          ['Closing',     'Esc or a click outside the window. Unsaved edits are discarded without asking.'],
        ]} />
      </Block>
      <Block title="Save & Repack">
        <p>
          The button wakes up as soon as the After pane differs from what it opened
          with. Clicking it writes the After pane to the file in the unpacked current map
          (<em>Saving…</em>), repacks the map (<em>Repacking…</em>), and records the
          change as a new <Tag>History</Tag> entry. The title bar then reads
          {' '}<em>saved &amp; repacked</em>. On failure the reason appears under the title bar.
        </p>
        <p>
          The packed .scmap is written to the toolkit&apos;s working folder and copied back
          into the newest <Tag>Map.vNNNN</Tag> folder under your Maps Folder — only if
          the Maps Folder is set in Settings and that version folder exists.
        </p>
      </Block>
      <Block title="Mind The Starting Point">
        <p>
          The After pane is the file <em>as this snapshot recorded it</em>, not as it is
          on disk now. If a later run changed the same file, saving here overwrites that
          later change. Open the newest entry for a file before editing it.
        </p>
      </Block>
    </Section>
  );
}

function SectionRestore() {
  return (
    <Section>
      <Block title="Restore Previous State">
        <p>
          Shown under a file row when the change can be reverted. It asks once —
          {' '}<em>This will overwrite the current file on disk. Continue?</em> — then acts,
          repacks the map and records the restore as a new History entry.
        </p>
        <KV rows={[
          ['Added file',    'Deleted again, binary files too. If the map was saved again since, added props are part of its other props by then: the restore stops and says so.'],
          ['Modified text', 'Only the lines this run changed are reverted — the current file is read from disk and patched in reverse, so unrelated later edits survive.'],
          ['Modified binary','No restore: only the size was recorded, not the bytes.'],
          ['Removed file',  'No restore button. For a text file, expand the row to read the content it had.'],
        ]} />
      </Block>
      <Block title="Edited In The Meantime">
        <p>
          A restore works on the map as it is in your Maps Folder now, so what the map
          editor saved after the run is kept. A map that is no longer there cannot be
          restored.
        </p>
      </Block>
      <Block title="Patch Conflicts">
        <p>
          The reverse patch anchors on the unchanged lines around each change. If the
          file has since been edited at those spots, the restore stops with
          {' '}<em>Patch conflict at line N</em> rather than guessing, and nothing is
          written.
        </p>
      </Block>
      <Block title="Whole-Snapshot Restore (TreeMap)">
        <p>
          TreeMap props files are too large for a line diff, so TreeMap entries record
          only which files were added, modified or removed. Instead of per-file rows,
          the aside offers <Tag>Restore this snapshot</Tag>: the props and every text
          file the run changed go back to their before-state, and the map is repacked.
          Files the run did not touch and binary files are left alone.
        </p>
      </Block>
    </Section>
  );
}

function SectionStorage() {
  return (
    <Section>
      <Block title="Where It Lives">
        <p>
          One JSON file, <Tag>scmap-history.json</Tag>, in the app&apos;s user-data folder
          (on Windows <Tag>%APPDATA%\ForgeMapToolkit</Tag>). Not browser storage, so it
          survives restarts and has no quota.
        </p>
      </Block>
      <Block title="Limits">
        <KV rows={[
          ['Per tab',      'The newest 10 entries. Committing an eleventh drops the oldest.'],
          ['Text files',   'Full content, before and after. A map with large Lua files can make one entry several hundred KB.'],
          ['Binary files', 'Size only — which is why binaries cannot be restored.'],
          ['Total',        'No cap beyond the per-tab limit.'],
        ]} />
      </Block>
      <Block title="Starting Over">
        <p>
          If the file grows large enough to slow the app down, close the app and delete
          {' '}<Tag>scmap-history.json</Tag>. History starts empty on the next launch.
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
  { id: 'overview', index: '01', label: 'Overview',           render: () => <SectionOverview /> },
  { id: 'workflow', index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'register', index: '03', label: 'The Register',       render: () => <SectionRegister /> },
  { id: 'reading',  index: '04', label: 'Reading A Snapshot', render: () => <SectionReading /> },
  { id: 'editor',   index: '05', label: 'Lua Editor',         render: () => <SectionEditor /> },
  { id: 'restore',  index: '06', label: 'Restoring',          render: () => <SectionRestore /> },
  { id: 'storage',  index: '07', label: 'Storage & Limits',   render: () => <SectionStorage /> },
  { id: 'troubleshoot', index: '08', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

export function HistoryHelp({ open, onClose, contextLabel, mapContext }) {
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

export function HistoryHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

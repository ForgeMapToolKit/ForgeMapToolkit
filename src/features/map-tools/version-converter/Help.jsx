/**
 * Help.jsx — Version Converter help, on HelpPanel (TAB_CONTRACT §7).
 *
 * Usage in VersionConverter.jsx:
 *
 *   import { ConverterHelp, ConverterHelpButton } from './Help.jsx';
 *
 * --tab-color is already set by .version-converter-tab — the accent is inherited.
 */

import React, { useState } from 'react';
import HelpConsole, { HelpButton } from '../../../design-system/components/help-panel/HelpPanel.jsx';
import { WorkflowSection, TroubleshootSection } from '../../../design-system/components/help-panel/sections/index.js';

/* ── Destinations for the Troubleshoot section's "I don't know how…" path ── */
const HELP_LINKS = [
  { id: 'overview',  label: 'Overview',       hint: 'What a .scmap version is, and which three exist.' },
  { id: 'workflow',  label: 'Workflow',       hint: 'The full pass: name a map → read its version → pick a target → convert.' },
  { id: 'versions',  label: 'The Versions',   hint: 'What v53, v56 and v60 each store, and where they differ.' },
  { id: 'losses',    label: 'What Is Lost',   hint: 'Every block a conversion can drop, and which direction drops it.' },
  { id: 'output',    label: 'Output & Safety', hint: 'New version folders, .bak files, and what is not touched.' },
];

const HELP_CATEGORIES = [
  {
    id: 'orient',
    label: 'Getting oriented',
    hint: "What does a map's format version even mean?",
    sectionIds: ['overview', 'versions'],
  },
  {
    id: 'decide',
    label: 'Deciding on a target',
    hint: 'Which version to convert to, and what it costs.',
    sectionIds: ['versions', 'losses'],
  },
  {
    id: 'run',
    label: 'Running a conversion',
    hint: 'The steps, the version options, and what is kept.',
    sectionIds: ['workflow', 'output'],
  },
];

/* ── Content primitives (hc-* classes defined in HelpConsole.css) ── */

function Section({ children }) {
  return <div className="hc-section">{children}</div>;
}

function Block({ title, children }) {
  return (
    <div className="hc-block">
      {title && <h3>{title}</h3>}
      {children}
    </div>
  );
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

function Tag({ children }) {
  return <span className="hc-tag">{children}</span>;
}

/* ════════════════════════════════════════════════════════════════
   SECTIONS
   ════════════════════════════════════════════════════════════════ */

/* 01 — OVERVIEW */
function SectionOverview() {
  return (
    <Section>
      <Block title="What This Tab Does">
        <p>
          A <Tag>.scmap</Tag> file stores a number that says how the rest of the file is
          laid out. The engine reads that number first and then branches: an older map
          keeps its strata in one interleaved list, a newer one splits them; an older
          map has no skybox block at all. This tab rewrites a map from one of those
          layouts into another.
        </p>
        <p>
          Nothing about the map itself changes. The heightmap, terrain types, texture
          masks, props, decals, wave generators and markers are carried across
          untouched — what changes is the shape of the container. The only things that
          move are the blocks one version has and the other does not.
        </p>
      </Block>

      <Block title="Why You Would Want To">
        <KV rows={[
          ['Open a campaign map', <>The 26 GPG campaign maps are <Tag>v53</Tag>. Most modern tooling, this toolkit included, was written against <Tag>v56</Tag> and <Tag>v60</Tag>. Converting up makes such a map editable.</>],
          ['Reach the newer blocks', <>Only <Tag>v60</Tag> stores a skybox and an imager elevation offset. A <Tag>v56</Tag> map converted up gains both, filled with the values every shipped v60 map carries.</>],
          ['Go back down', <>A tool or an engine build that only reads the older layout needs the older layout. Converting down works, but it is the direction that loses things.</>],
        ]} />
      </Block>

      <Block title="What It Is Not">
        <p>
          This is not the Map Resizer and not the Map Rotator: no raster is resampled
          and no coordinate moves. It is also not a repair tool — a truncated or
          corrupt <Tag>.scmap</Tag> fails to parse and is reported rather than patched.
        </p>
      </Block>
    </Section>
  );
}

/* 02 — WORKFLOW */
function SectionWorkflow() {
  return (
    <WorkflowSection
      label="Version Converter"
      steps={[
        {
          title: 'Name the map',
          body: 'Section 01 takes the map folder name. Its .scmap header is read straight away — version, grid and physical size appear on the readout line.',
        },
        {
          title: 'Read the current version',
          body: 'The version the map already is gets a "Current" mark in the picker. Only 53, 56 and 60 exist in shipped content; anything else is reported rather than converted.',
        },
        {
          title: 'Pick a target',
          body: 'Choosing a target parses the whole map and works out what the conversion would do. That plan appears in the CHANGES panel beside the sections.',
        },
        {
          title: 'Read the plan',
          body: 'A + line is something the target version adds or defaults. A − line is something it cannot store, which will be dropped. Everything not listed is carried over unchanged.',
        },
        {
          title: 'Choose how to keep the original',
          body: 'Section 02: convert into a new map version (the original folder is left alone), or convert in place with a .bak of the .scmap beside it.',
        },
        {
          title: 'Convert',
          body: 'The .scmap is rewritten and the map\'s checksum manifest refreshed. No Lua file is touched — none of them carries a format version.',
        },
      ]}
    />
  );
}

/* 03 — THE VERSIONS */
function SectionVersions() {
  return (
    <Section>
      <Block title="The Three That Exist">
        <p>
          The engine branches on eight version gates — 51, 53, 54, 55, 56, 57, 58 and 59
          — but only three numbers occur in real files. The gates in between belong to a
          development history no shipped map exercises, so this tool refuses them rather
          than guessing at a layout it has never seen.
        </p>
        <KV rows={[
          [<Tag>v53</Tag>, 'The 2007 GPG campaign format. Six interleaved {albedo, normal} records, one texture mask sheet, a tileset name instead of a minimap colour ramp, no skybox.'],
          [<Tag>v56</Tag>, 'Forged Alliance and the bulk of community maps. Ten albedo and nine normal records as two separate lists, two mask sheets, a contour interval and five minimap colours.'],
          [<Tag>v60</Tag>, 'The current era. Everything v56 has, plus a per-map imager elevation offset and the full skybox block — dome, planets, cirrus layers.'],
        ]} />
      </Block>

      <Block title="The Stratum Slots">
        <p>
          From v56 a map has ten albedo slots — Lower, Stratum0 through Stratum7, and
          Upper — but only nine normals, because the Upper slot carries a macrotexture or
          an info sheet rather than a tiling detail layer and has no tangent normal to
          pair with.
        </p>
        <p>
          v53's six records map onto that as <strong>Lower, Stratum0–3 and Upper</strong>.
          That is not written down in any format note; it was read off the campaign maps,
          where record 5 is always a macrotexture at a large scale with an empty normal,
          and where the single mask sheet's four channels can address exactly four strata.
        </p>
      </Block>

      <Block title="Blocks That Do Not Move">
        <p>
          Preview image, heightmap and its scale, terrain shader and background paths,
          lighting and fog, all water settings, wave generators, decals and decal groups,
          the normal map, water masks, terrain types and props are identical in all three
          layouts. A conversion writes them back byte for byte.
        </p>
      </Block>
    </Section>
  );
}

/* 04 — WHAT IS LOST */
function SectionLosses() {
  return (
    <Section>
      <Block title="Going Up Adds, Going Down Drops">
        <p>
          Converting to a newer version has nothing to throw away: every block the older
          layout stores exists in the newer one. What it does instead is <em>invent</em> the
          blocks that did not exist before, using the values shipped maps of the target
          version actually carry — the FAF editor's default skybox, its default minimap
          ramp, an imager offset of zero, a blank second mask sheet.
        </p>
        <p>
          Converting down is the direction that costs. The tab lists every loss in the
          CHANGES panel before you commit, and the confirmation repeats them.
        </p>
      </Block>

      <Block title="Every Loss, By Direction">
        <KV rows={[
          ['v60 → v56', <>The skybox block — dome, planets, cirrus layers — and the imager elevation offset. Both are gone; the engine falls back to deriving a sky from the map bounds.</>],
          ['v60 / v56 → v53', <>Everything above, plus: <strong>Stratum4–7</strong> and their normals (v53 has no slot for them), the <strong>high mask sheet</strong> that painted them, the <strong>minimap colour ramp</strong>, and any <strong>cube map past the first</strong>.</>],
          ['v53 → v56 / v60', <>Only the <strong>Upper slot's normal map</strong>, which v56 and later do not have. Every shipped v53 map leaves it empty, so in practice nothing is lost going up.</>],
        ]} />
      </Block>

      <Block title="Converting Back Does Not Undo It">
        <p>
          A v60 map taken down to v53 and back up to v60 is not the map it was: the four
          upper strata, their mask and the authored skybox were written out of the file at
          the first step, and the second step can only put defaults where they used to be.
          Keep the original — that is what section 02's two options are for.
        </p>
      </Block>
    </Section>
  );
}

/* 05 — OUTPUT & SAFETY */
function SectionOutput() {
  return (
    <Section>
      <Block title="Where The Result Goes">
        <KV rows={[
          ['Create new version', <>On by default. The whole map folder is duplicated at the next free <Tag>.vNNNN</Tag>, and the copy is converted. The original folder is not opened for writing at all.</>],
          ['Convert in place', <>The map's own <Tag>.scmap</Tag> is rewritten. With the backup option on, a copy is kept beside it as <Tag>&lt;name&gt;.scmap.vNN.bak</Tag>, numbered if one is already there.</>],
        ]} />
        <p>
          The file is never half-written: the converted bytes go to a temporary file
          beside the original and are renamed over it in one step, so a failure mid-write
          leaves the map exactly as it was.
        </p>
      </Block>

      <Block title="What Else Changes">
        <p>
          The map's <Tag>checksums.md5</Tag> is refreshed if it has one, because the
          <Tag>.scmap</Tag> it describes just changed size. Nothing else in the folder is
          touched — <Tag>_save.lua</Tag>, <Tag>_scenario.lua</Tag> and <Tag>_script.lua</Tag> carry
          no format version, so there is nothing in them to bring in step.
        </p>
        <p>
          The two preview files beside the map — <Tag>&lt;Map&gt;.dds</Tag> and{' '}
          <Tag>&lt;Map&gt;.small.png</Tag>, which are what the FAF client shows in its map
          list — are not affected either. A conversion does not change how the map looks
          from above.
        </p>
      </Block>

      <Block title="After Converting Down">
        <p>
          A map taken to v53 that used strata above Stratum3 will look different: the
          layers are gone, and whatever the mask painted with them falls back to the
          layers below. Open it in the editor and check the ground before shipping it.
        </p>
      </Block>
    </Section>
  );
}

/* 06 — TROUBLESHOOT */
function SectionTroubleshoot({ onNavigate, contextLabel, mapContext }) {
  return (
    <TroubleshootSection
      contextLabel={contextLabel}
      mapContext={mapContext}
      helpLinks={HELP_LINKS}
      helpCategories={HELP_CATEGORIES}
      onNavigate={onNavigate}
    />
  );
}

/* ════════════════════════════════════════════════════════════════
   SECTIONS REGISTRY
   ════════════════════════════════════════════════════════════════ */

const SECTIONS = [
  { id: 'overview',     index: '01', label: 'Overview',        render: () => <SectionOverview /> },
  { id: 'workflow',     index: '02', label: 'Workflow', bare: true, render: () => <SectionWorkflow /> },
  { id: 'versions',     index: '03', label: 'The Versions',    render: () => <SectionVersions /> },
  { id: 'losses',       index: '04', label: 'What Is Lost',    render: () => <SectionLosses /> },
  { id: 'output',       index: '05', label: 'Output & Safety', render: () => <SectionOutput /> },
  { id: 'troubleshoot', index: '06', label: 'Troubleshooting', render: (nav) => <SectionTroubleshoot {...nav} /> },
];

/* ════════════════════════════════════════════════════════════════
   EXPORTS
   ════════════════════════════════════════════════════════════════ */

export function ConverterHelp({ open, onClose, contextLabel, mapContext }) {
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

export function ConverterHelpButton({ open, onClick }) {
  return <HelpButton open={open} onClick={onClick} />;
}

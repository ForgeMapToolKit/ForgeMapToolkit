/**
 * versions.js — the three .scmap format versions, as the tab talks about them.
 *
 * The authoritative list is CONVERTIBLE_VERSIONS in utils/scmapVersion.js; this is
 * the renderer's copy of the labels, kept here rather than fetched over IPC because
 * it is prose for a picker, not data. If a fourth version is ever added there, this
 * list is the second place to touch.
 */

export const VERSIONS = [
  {
    value: 53,
    label: 'GPG Campaign',
    era:   '2007',
    desc:  'The shipped campaign format. Six interleaved strata, one texture mask, no minimap ramp, no skybox.',
  },
  {
    value: 56,
    label: 'Forged Alliance',
    era:   'Community',
    desc:  'Ten albedo and nine normal slots, two mask sheets, a minimap colour ramp. The bulk of community maps.',
  },
  {
    value: 60,
    label: 'Current FAF',
    era:   'Modern',
    desc:  'v56 plus the imager elevation offset and the full skybox block — dome, planets and cirrus layers.',
  },
];

export const versionMeta = (v) => VERSIONS.find(x => x.value === v) ?? null;

/** Whether going from → to can only add blocks, never drop one. */
export const isUpgrade = (from, to) => from !== null && to > from;

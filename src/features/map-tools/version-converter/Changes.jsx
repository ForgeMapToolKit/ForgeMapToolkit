import React from 'react';

/**
 * The aside — what the selected conversion would do, block by block.
 *
 * This is the tab's real subject, so it sits beside every section rather than
 * inside one of them: the decision the user is making is "can I afford these
 * losses", and that question has to be readable from wherever they are standing.
 *
 * Presentational only. `notes` come straight from utils/scmapVersion.js, which
 * produces the same list for the preview and for the conversion itself.
 */

// Written out rather than composed from `n.level` so the class names exist as
// literals — a template-built className is invisible to npm run lint:design and
// would be reported as an orphan rule.
const NOTE_CLASS = {
  info: 'vc-note vc-note--info',
  loss: 'vc-note vc-note--loss',
};

const Changes = ({ sourceVersion, targetVersion, sameVersion, planning, notes }) => (
  <div className="ctrl-block">
    <div className="mp-subtitle">
      {sameVersion       ? 'No Change'
        : sourceVersion  ? `v${sourceVersion} → v${targetVersion}`
        : 'No Map'}
    </div>

    {!sourceVersion && (
      <p className="vc-aside-empty">
        Name a map in section 01. Its .scmap header says which version it is, and
        everything below is read out of the map itself.
      </p>
    )}

    {sourceVersion && sameVersion && (
      <p className="vc-aside-empty">
        The map is already version {targetVersion}. Pick another target to see what
        converting would change.
      </p>
    )}

    {planning && <p className="vc-aside-empty">Reading the map…</p>}

    {!planning && notes.map((n, i) => (
      <div className={NOTE_CLASS[n.level] ?? NOTE_CLASS.info} key={i}>
        <div className="vc-note-title">
          <span className="vc-note-sign">{n.level === 'loss' ? '−' : '+'}</span>
          {n.title}
        </div>
        <div className="vc-note-text">{n.text}</div>
      </div>
    ))}
  </div>
);

export default Changes;

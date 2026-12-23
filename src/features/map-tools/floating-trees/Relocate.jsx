import { shortName } from './severity.js';

/**
 * Floating Trees · Section 04 — Move to Ground.
 *
 * The one step of this tab that writes into the map, and it does so in two
 * moves the mapper can tell apart: Find Spots plans without touching the file,
 * and only the commit button writes. The original .scmap is kept beside the map,
 * so Undo is a file copy, not a reconstruction.
 *
 * The search applies the verdict's own test (floatprops-relocate in
 * electron/modules/floating-props.js), so a moved prop is one the next scan
 * passes at the same tolerance.
 */

const ROW_LIMIT = 20;

const fmtPos = (p) => `${p[0].toFixed(1)}, ${p[2].toFixed(1)}`;

export default function FloatingTreesRelocate({
  hasScan, flagged, buriedOnly, moveBuried, setMoveBuried, tolerance,
  plan, busy, error,
  onPlan, onApply,
  lastFix, onUndo,
}) {
  if (!hasScan) {
    return (
      <div className="ctrl-col">
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Move to Ground</div>
          <div className="ctrl-content">
            <div className="ft-empty">Run a scan on the Configuration step first.</div>
          </div>
        </div>
      </div>
    );
  }

  const moves    = plan?.moves ?? [];
  const unplaced = plan?.unplaced ?? [];
  const dists    = moves.map(m => m.dist).sort((a, b) => a - b);
  const canWrite = moves.length > 0 && !busy;

  return (
    <div className="ctrl-col">

      {/* ── Plan ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Find Spots</div>
        <div className="ctrl-content">
          <div className="ft-hint">
            Every flagged prop is moved to the nearest spot where the same test passes
            {' '}at {tolerance.toFixed(2)} units, then dropped onto the terrain there.
            {' '}Rotation and scale stay. Spots another prop already stands on, spots outside
            {' '}the playable area, under water, or on a mass, hydro or spawn marker are skipped.
            {' '}Nothing is written yet.
          </div>

          {buriedOnly > 0 && (
            <button
              type="button"
              className={`ctrl-toggle-row ft-toggle${moveBuried ? ' on' : ''}`}
              role="switch"
              aria-checked={moveBuried}
              onClick={() => setMoveBuried(!moveBuried)}
            >
              <span className="ctrl-toggle"><span className="ctrl-toggle-pole" /></span>
              <span className="ctrl-toggle-text">
                <span className="ctrl-toggle-label">
                  Also move {buriedOnly.toLocaleString()} buried prop(s)
                </span>
                <span className="ctrl-toggle-sub">
                  Sunk into the ground but not floating, often on purpose, like a rock set into a cliff
                </span>
              </span>
            </button>
          )}

          <div className="ctrl-action-row">
            {flagged > 0 ? (
              <button type="button" className="ctrl-btn-add" onClick={busy ? undefined : onPlan}>
                {busy === 'plan' ? 'Searching…' : `Find Spots for ${flagged.toLocaleString()} Prop(s)`}
              </button>
            ) : (
              <span className="ft-note">
                {buriedOnly > 0 ? 'No prop floats at this tolerance.' : 'No prop is flagged at this tolerance.'}
              </span>
            )}
          </div>
          {error?.at === 'plan' && <div className="ft-error">{error.message}</div>}
        </div>
      </div>

      {/* ── Result ── */}
      {plan && (
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Planned Moves</div>
          <div className="ctrl-content">
            <div className={`ft-verdict ${unplaced.length ? 'ft-verdict--near' : 'ft-verdict--pass'}`}>
              <span className="ft-verdict-word">{moves.length.toLocaleString()} to Move</span>
              <span className="ft-verdict-note">
                {unplaced.length
                  ? `${unplaced.length.toLocaleString()} prop(s) found no spot within ${plan.maxDist} units and stay where they are`
                  : 'every flagged prop has a spot'}
              </span>
            </div>

            {moves.length > 0 && (
              <div className="ft-meta">
                <span>Median distance <b>{dists[dists.length >> 1].toFixed(1)}</b></span>
                <span>Furthest <b>{dists[dists.length - 1].toFixed(1)}</b></span>
                <span>Markers kept clear <b>{plan.markers}</b></span>
              </div>
            )}

            {plan.saveError && <div className="ft-warn">{plan.saveError}</div>}

            {unplaced.length > 0 && (
              <div className="ft-rows">
                {unplaced.slice(0, ROW_LIMIT).map(u => (
                  <div key={`u${u.index}`} className="ft-row ft-row--static ft-row--bad">
                    <span className="ft-row-tick" aria-hidden="true" />
                    <span className="ft-row-label">#{u.index}</span>
                    <span className="ft-row-sub">
                      {u.name || shortName(u.path)} · {fmtPos(u.position)} · {u.reason}
                    </span>
                    <span className="ft-row-val">stays</span>
                  </div>
                ))}
                {unplaced.length > ROW_LIMIT && (
                  <div className="ft-hint">…and {unplaced.length - ROW_LIMIT} more without a spot.</div>
                )}
              </div>
            )}

            {moves.length > 0 && (
              <div className="ft-rows">
                {moves.slice(0, ROW_LIMIT).map(m => (
                  <div key={`m${m.index}`} className="ft-row ft-row--static ft-row--warn">
                    <span className="ft-row-tick" aria-hidden="true" />
                    <span className="ft-row-label">#{m.index}</span>
                    <span className="ft-row-sub">
                      {m.name || shortName(m.path)} · {fmtPos(m.from)} → {fmtPos(m.to)}
                      {Number.isFinite(m.from?.[1]) && Number.isFinite(m.to?.[1]) && ` · height ${m.from[1].toFixed(1)} → ${m.to[1].toFixed(1)}`}
                    </span>
                    <span className="ft-row-val">{m.dist.toFixed(1)}</span>
                  </div>
                ))}
                {moves.length > ROW_LIMIT && (
                  <div className="ft-hint">…and {moves.length - ROW_LIMIT} more, drawn on the map.</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Write ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Write</div>
        <div className="ctrl-content">
          <button
            className="commit-button"
            disabled={!canWrite}
            onClick={canWrite ? onApply : undefined}
            aria-label="Move the planned props in the map's .scmap"
          >
            <span className="commit-button-label">
              {busy === 'apply' ? 'Writing…' : `Move ${moves.length.toLocaleString()} Prop(s) in Map`}
            </span>
            <span className="commit-button-status">{canWrite ? 'Ready' : 'Not Ready'}</span>
            <span className="commit-button-bloom" aria-hidden="true" />
            <span className="commit-button-line" aria-hidden="true" />
          </button>
          <div className="ft-hint">
            Close the FAF Map Editor first: it keeps the map in memory, and its next save would
            {' '}put every prop back. The write is refused while it is running.
          </div>
          {error?.at === 'write' && <div className="ft-error">{error.message}</div>}

          {lastFix && (
            <>
              <div className="ft-note">
                Moved {lastFix.moved.toLocaleString()} prop(s). Original kept as {shortName(lastFix.backupPath)}.
              </div>
              <div className="ctrl-action-row">
                <button type="button" className="ctrl-btn-add" onClick={busy ? undefined : onUndo}>
                  {busy === 'undo' ? 'Restoring…' : 'Undo Move'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

    </div>
  );
}

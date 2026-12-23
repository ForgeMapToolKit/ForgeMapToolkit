
/**
 * TerrainType · Section 03 — Output.
 * Run summary + the primary apply action (unpack → write → pack).
 */
export default function TerrainTypeExport({
  assignedCount, cellCount, written = [], typeById = {}, grid,
  applying, applyMsg, onApply, ready,
}) {
  const rgb = (c) => (Array.isArray(c) ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : 'transparent');
  return (
    <div className="ctrl-col">
      {/* What Apply writes into terrainType.raw: each type's share of the
          grid, the thresholds already applied. The layer count, the grid and
          the threshold were here before; the Layers step shows them already. */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Written</div>
        <div className="ctrl-content">
          {written.length ? (
            <ul className="tt-written">
              {written.map((w) => (
                <li key={w.id} className="tt-written-row">
                  <span className="tt-swatch" style={{ background: rgb(typeById[w.id]?.color) }} />
                  <span className="tt-written-name">{typeById[w.id]?.name || `Type ${w.id}`}</span>
                  <span className="tt-written-desc">{w.id === 1 ? 'unassigned or below the threshold' : (typeById[w.id]?.description || '')}</span>
                  <span className="tt-cov">{(100 * w.share).toFixed(1)} %</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="tt-written-empty">Read the map in Configuration first.</div>
          )}
          {grid && <div className="tt-model">{grid} cells · {cellCount.toLocaleString()} in all · {assignedCount} layer{assignedCount === 1 ? '' : 's'} assigned</div>}
        </div>
      </div>

      <div className="ctrl-block">
        <div className="ctrl-subtitle">Apply</div>
        <div className="ctrl-content">
          <button
            className="commit-button"
            disabled={!ready || applying}
            onClick={ready && !applying ? onApply : undefined}
            aria-label="Apply terrain types to map"
          >
            <span className="commit-button-label">{applying ? (applyMsg || 'Applying…') : 'Apply to Map'}</span>
            <span className="commit-button-status">{ready ? 'Ready' : 'Not Ready'}</span>
            <span className="commit-button-bloom" aria-hidden="true" />
            <span className="commit-button-line" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * EditorBridgeBadge — connect button and state chip for the Editor live bridge.
 * Presentational: state and handlers come from useEditorBridge.
 */


const LABEL = {
  disconnected: 'Show in Editor',
  connecting:   'Connecting…',
  waiting:      'Waiting for Editor',
  mismatch:     'Map Mismatch',
  live:         'Live',
};

const VARIANT = {
  disconnected: '',
  connecting:   'ctrl-badge--warn',
  waiting:      'ctrl-badge--warn',
  mismatch:     'ctrl-badge--warn',
  live:         'ctrl-badge--ok',
};

export default function EditorBridgeBadge({ bridge, mapName }) {
  const { state, loadedMap, connect, disconnect } = bridge;
  const noMapName = !mapName?.trim();

  return (
    <div className="ctrl-action-row">
      {state !== 'disconnected' && (
        <span className={`ctrl-badge ${VARIANT[state] ?? ''}`.trim()}>{LABEL[state]}</span>
      )}
      {state === 'mismatch' && (
        <span className="ctrl-path-hint">
          {loadedMap ? <>Editor has: {loadedMap}</> : 'No map open in the Editor'}
        </span>
      )}
      {state === 'waiting' && (
        <span className="ctrl-path-hint">Start the FAF Map Editor — retrying</span>
      )}

      {/* The bridge follows the Editor on its own (a map loaded there turns
          Mismatch into Live), so Retry is only needed after the map name changed. */}
      {state === 'disconnected' ? (
        <button className="btn-library" onClick={connect} disabled={noMapName}
          title={noMapName ? 'Set a Map Name first' : 'Connect to the running FAF Map Editor'}>
          ⇄ Connect
        </button>
      ) : (
        <>
          {state === 'mismatch' && (
            <button className="btn-library" onClick={connect} disabled={noMapName}
              title="Connect again with the current Map Name">↺ Retry</button>
          )}
          <button className="ctrl-btn-add" onClick={disconnect}>
            {state === 'live' ? 'Disconnect' : 'Cancel'}
          </button>
        </>
      )}
    </div>
  );
}

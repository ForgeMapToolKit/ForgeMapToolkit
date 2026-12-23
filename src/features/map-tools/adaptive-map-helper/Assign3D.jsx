/**
 * Assign3D — the Adaptive Map Helper's 3D view, where markers are assigned
 * as on the 2D canvas (MapCanvas.jsx): a click on a mass or hydrocarbon icon
 * opens the same popup, or assigns at once in quick-assign; mirror mode takes
 * the marker across the map with it; a right click clears. Assigned markers
 * carry the army's ring, as in 2D.
 */
import { useMemo, useRef, useState } from 'react';
import { AssignPopup } from './MapCanvas';
import { assignKey, findMirror, assignmentColor, markerName, parseMarkerName } from './assign.js';

export default function Assign3D({ render3d, toolbar, parsed, mapSize, assignments, armyList, armyColors, onAssign, onRemove, mirrorMode, quickArmy }) {
  const wrapRef = useRef(null);
  const [popup, setPopup] = useState(null);   // { key, kind, sx, sy, mirrorMode }
  const [size, setSize] = useState({ w: 800, h: 600 });

  const rings = useMemo(() => {
    const out = {};
    for (const [key, a] of Object.entries(assignments)) {
      const [kind, id] = key.split(':');
      const col = assignmentColor(a, armyColors);
      if (col && id != null) out[markerName(kind, id)] = col;
    }
    return out;
  }, [assignments, armyColors]);

  const assign = (kind, id, asgn, mirror) => {
    onAssign(assignKey(kind, id), asgn);
    if (mirror) {
      const other = findMirror(parsed, mapSize, id, kind);
      if (other) onAssign(assignKey(kind, other), asgn);
    }
  };

  const onMarker = ({ marker, button, clientX, clientY }) => {
    const m = parseMarkerName(marker.name);
    if (!m || !(m.kind === 'mass' ? parsed.mass : parsed.hydro)[m.id]) return;
    if (button === 2) { setPopup(null); onRemove(assignKey(m.kind, m.id)); return; }
    if (popup) { setPopup(null); return; }
    if (quickArmy) {
      assign(m.kind, m.id, { type: m.kind === 'mass' ? 'spawnMex' : 'spawnHydro', army: quickArmy }, mirrorMode);
      return;
    }
    const rect = wrapRef.current.getBoundingClientRect();
    setSize({ w: rect.width, h: rect.height });
    setPopup({ key: m.id, kind: m.kind, sx: clientX - rect.left, sy: clientY - rect.top, mirrorMode });
  };

  return (
    <div className="amh-3d" ref={wrapRef}>
      {render3d({ pins: [], onPick: popup ? () => setPopup(null) : null, onHover: null, onMarker, markerRings: rings, toolbar })}
      {popup && (
        <AssignPopup
          popup={popup}
          current={assignments[assignKey(popup.kind, popup.key)]}
          armyList={armyList}
          armyColors={armyColors}
          containerSize={size}
          onAssign={(type, army, group) => {
            assign(popup.kind, popup.key, army ? { type, army } : { type, group }, popup.mirrorMode && army);
            setPopup(null);
          }}
          onRemove={() => { onRemove(assignKey(popup.kind, popup.key)); setPopup(null); }}
          onClose={() => setPopup(null)}
        />
      )}
      <div className="amh-controls-hint">Click a marker → assign &nbsp;·&nbsp; Right-click → clear &nbsp;·&nbsp; Drag → orbit &nbsp;·&nbsp; Shift-drag → pan &nbsp;·&nbsp; Scroll → zoom</div>
    </div>
  );
}

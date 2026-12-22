/**
 * MapView3D — a map's terrain in 3D with the points a tab has placed.
 *
 * The 3D Viewer's terrain scene (the game's terrain and water shaders), with
 * the tab's points standing on the ground as pins. A click that does not
 * move the camera reports the map point under it through `onPick`, so the
 * tab places exactly as it does on the flat preview. Drag orbits, the wheel
 * zooms, and right-drag pans (see shared/scene3d/orbit.js).
 *
 * Pins and picks are fractions { u, v } of the tab's flat preview. `frame`
 * says which part of the map that preview shows ({ size, offsetX, offsetY }
 * in map units); without it, the whole map.
 *
 *   const render3d = useMap3dPreview({ mapName, mapsFolderPath, settings, mapSize, mapOffsetX, mapOffsetY });
 *   <MapPreview … render3d={render3d} />
 */
import { useEffect, useRef } from 'react';
import { useMapTerrain } from './useMapTerrain.js';
import './MapView3D.css';

export default function MapView3D({ mapFolder, mapName, frame, pins = [], onPick, extras = null }) {
  const t = useMapTerrain({ active: true, mapFolder, mapName });
  const down = useRef(null);
  const full = t.status?.size?.[0] || 0;
  const size = Number(frame?.size) || full || 1;
  const ox = Number(frame?.offsetX) || 0;
  const oz = Number(frame?.offsetY) || 0;

  useEffect(() => {
    t.sceneRef.current?.setPins(pins.map((p) => ({ x: ox + p.u * size, z: oz + p.v * size, color: p.color, selected: p.selected })));
  }, [pins, t.status, t.sceneRef, size, ox, oz]);

  const onPointerDown = (e) => { down.current = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
  const onPointerUp = (e) => {
    const d = down.current;
    down.current = null;
    if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
    const hit = t.sceneRef.current?.pick(e.clientX, e.clientY);
    if (hit) onPick?.({ u: (hit.x - ox) / size, v: (hit.z - oz) / size, x: hit.x, z: hit.z }, e);
  };

  const st = t.status;
  return (
    <div className="mv3d">
      <div ref={t.mountRef} className="mv3d-mount" onPointerDown={onPointerDown} onPointerUp={onPointerUp} />
      {t.failed && <div className="mv3d-note">3D view unavailable: no WebGL context</div>}
      {!t.failed && !mapFolder && <div className="mv3d-note">Pick a map to see it in 3D</div>}
      {!t.failed && st?.loading && <div className="mv3d-note">Loading the terrain…</div>}
      {!t.failed && st?.error && <div className="mv3d-note" role="alert">{st.error}</div>}
      <div className="mv3d-bar">
        {st?.technique && <span className="mv3d-tech">{st.technique}{st.exact === false ? ' · approximated' : ''}</span>}
        {extras}
        <button type="button" className="mv3d-btn" onClick={() => t.frame()} title="Frame the whole map">Frame</button>
      </div>
    </div>
  );
}


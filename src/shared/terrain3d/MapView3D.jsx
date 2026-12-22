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
 * `props` are props the tab is about to write ([{ x, z, heading, blueprint }]
 * in map units): they stand on the map as the game draws them, loaded only
 * once the 3D view is open (usePropModels.js).
 *
 *   const render3d = useMap3dPreview({ mapName, mapsFolderPath, settings, mapSize, mapOffsetX, mapOffsetY });
 *   <MapPreview … render3d={render3d} />
 */
import { useEffect, useRef } from 'react';
import { useMapTerrain, useTerrainProps } from './useMapTerrain.js';
import './MapView3D.css';

const NO_PROPS = [];

export default function MapView3D({ mapFolder, mapName, frame, pins = [], props = NO_PROPS, onPick, onHover, extras = null }) {
  const t = useMapTerrain({ active: true, mapFolder, mapName });
  const models = useTerrainProps(t, mapName, props);
  const { drawn, placed } = models;
  const down = useRef(null);
  const full = t.status?.size?.[0] || 0;
  const size = Number(frame?.size) || full || 1;
  const ox = Number(frame?.offsetX) || 0;
  const oz = Number(frame?.offsetY) || 0;

  useEffect(() => {
    t.sceneRef.current?.setPins(pins.map((p) => ({ x: ox + p.u * size, z: oz + p.v * size, color: p.color, selected: p.selected, focus: p.focus })));
  }, [pins, t.status, t.sceneRef, size, ox, oz]);

  const onPointerDown = (e) => { down.current = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
  const onPointerUp = (e) => {
    const d = down.current;
    down.current = null;
    if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
    const hit = t.sceneRef.current?.pick(e.clientX, e.clientY);
    if (hit) onPick?.({ u: (hit.x - ox) / size, v: (hit.z - oz) / size, x: hit.x, z: hit.z }, e);
  };

  // Hover: the map point under the cursor, once per frame at most.
  const hoverFrame = useRef(0);
  const onPointerMove = (e) => {
    if (!onHover || hoverFrame.current) return;
    const { clientX, clientY } = e;
    hoverFrame.current = requestAnimationFrame(() => {
      hoverFrame.current = 0;
      const hit = t.sceneRef.current?.pick(clientX, clientY);
      onHover(hit ? { x: hit.x, z: hit.z } : null);
    });
  };
  const onPointerLeave = () => {
    cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = 0;
    onHover?.(null);
  };
  useEffect(() => () => cancelAnimationFrame(hoverFrame.current), []);

  const st = t.status;
  return (
    <div className="mv3d">
      <div ref={t.mountRef} className="mv3d-mount" data-props-drawn={drawn?.drawn ?? ''} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} />
      {t.failed && <div className="mv3d-note">3D view unavailable: no WebGL context</div>}
      {!t.failed && !mapFolder && <div className="mv3d-note">Pick a map to see it in 3D</div>}
      {!t.failed && st?.loading && <div className="mv3d-note">Loading the terrain…</div>}
      {!t.failed && st?.error && <div className="mv3d-note" role="alert">{st.error}</div>}
      <div className="mv3d-bar">
        {st?.technique && <span className="mv3d-tech">{st.technique}{st.exact === false ? ' · approximated' : ''}</span>}
        {st?.sky && <span className="mv3d-tech" title="The map's sky: sky.fx's dome, planets and cirrus clouds" data-sky-decals={st.sky.decals}>Sky · {st.sky.decals} planets{st.sky.cirrus ? ' · clouds' : ''}</span>}
        {(props.length > 0 || (t.showProps && models.onMap > 0)) && (
          <span className="mv3d-props" title={models.missing.length ? `Not found: ${models.missing.join(', ')}` : undefined}>
            {models.loading ? 'Loading props…' : `${placed.toLocaleString()} props${models.missing.length ? ` · ${models.missing.length} blueprint${models.missing.length > 1 ? 's' : ''} not found` : ''}`}
          </span>
        )}
        {extras}
        {models.onMap > 0 && (
          <button type="button" className="mv3d-btn" aria-pressed={t.showProps} onClick={() => t.setShowProps(!t.showProps)}
            title={`The ${models.onMap.toLocaleString()} props already on the map`}>
            {t.showProps ? 'Hide map props' : 'Show map props'}
          </button>
        )}
        <button type="button" className="mv3d-btn" onClick={() => t.frame()} title="Frame the whole map">Frame</button>
      </div>
    </div>
  );
}


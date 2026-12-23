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
 * `overlay` is a canvas the tab also lays over its flat preview (a mask, the
 * cliffs a rule finds, the terrain types it would write): it lies on the
 * terrain over the same part of the map, its alpha as its cover.
 *
 * The bar switches the layers every map view shares: the map's markers, its
 * playable area, its water and its props. `layerDefaults` says which a tab
 * starts with; what the user switches is kept per `layerKey`.
 *
 * `albedoOverride` ({ blueprint, canvas }) draws that blueprint's props with
 * the canvas as their albedo, updated whenever the canvas changes: an editor's
 * texture on the map, lit as the game lights it.
 *
 * `props` are props the tab is about to write ([{ x, z, heading, blueprint }]
 * in map units): they stand on the map as the game draws them, loaded only
 * once the 3D view is open (usePropModels.js).
 *
 *   const render3d = useMap3dPreview({ mapName, mapsFolderPath, settings, mapSize, mapOffsetX, mapOffsetY });
 *   <MapPreview … render3d={render3d} />
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMapTerrain, useTerrainProps } from './useMapTerrain.js';
import Switch from '../../design-system/components/switch/Switch.jsx';
import './MapView3D.css';

const NO_PROPS = [];

// The layers every map view shares; each tab says which it starts with, and
// what the user switches is kept per tab (layerKey) across sessions.
const LAYERS_KEY = 'fmtk_map3d_layers';
const LAYER_DEFAULTS = { markers: true, playable: true, water: true };

function readLayers(key, defaults) {
  try {
    const all = JSON.parse(localStorage.getItem(LAYERS_KEY) || '{}');
    return { ...LAYER_DEFAULTS, ...defaults, ...(all[key] || {}) };
  } catch { return { ...LAYER_DEFAULTS, ...defaults }; }
}

function useLayers(key, defaults) {
  const [layers, setLayers] = useState(() => readLayers(key, defaults));
  const toggle = (name) => setLayers((prev) => {
    const next = { ...prev, [name]: !prev[name] };
    try {
      const all = JSON.parse(localStorage.getItem(LAYERS_KEY) || '{}');
      all[key] = next;
      localStorage.setItem(LAYERS_KEY, JSON.stringify(all));
    } catch { /* storage full or off: the choice lasts this session */ }
    return next;
  });
  return [layers, toggle];
}

export default function MapView3D({ mapFolder, mapName, frame, pins = [], props = NO_PROPS, overlay = null, layerKey = 'map', layerDefaults = null, terrainOverride = null, focusPoint = null, onPick, onHover, extras = null, toolbar = null, caption = null, albedoOverride = null, focusPin = true, focusRadius = null }) {
  const t = useMapTerrain({ active: true, mapFolder, mapName, override: terrainOverride });
  const [layers, toggleLayer] = useLayers(layerKey, layerDefaults || {});
  const models = useTerrainProps(t, mapName, props);
  const overrideBp = albedoOverride?.blueprint || null;
  const overrideCanvas = albedoOverride?.canvas || null;
  useEffect(() => {
    if (!overrideBp) return undefined;
    t.sceneRef.current?.setAlbedoOverride(overrideBp, overrideCanvas);
    return undefined;
  }, [overrideBp, overrideCanvas, t.status, t.sceneRef, models.drawn]);
  useEffect(() => () => { if (overrideBp) t.sceneRef.current?.setAlbedoOverride(overrideBp, null); }, [overrideBp, t.sceneRef]);
  const { drawn, placed } = models;
  const down = useRef(null);
  const full = t.status?.size?.[0] || 0;
  const size = Number(frame?.size) || full || 1;
  const ox = Number(frame?.offsetX) || 0;
  const oz = Number(frame?.offsetY) || 0;

  // the map's own markers (mass, hydrocarbon, start positions), drawn with
  // the icons of the flat previews; the tab's pins stay spheres on the ground
  const markers = t.status?.markers || NO_PROPS;
  useEffect(() => {
    t.sceneRef.current?.setMarkers(layers.markers ? markers : NO_PROPS);
  }, [layers.markers, markers, t.status, t.sceneRef]);
  useEffect(() => {
    const own = pins.map((p) => ({ x: ox + p.u * size, z: oz + p.v * size, color: p.color, selected: p.selected, focus: p.focus }));
    if (focusPoint && focusPin) own.push({ x: focusPoint.x, z: focusPoint.z, color: '#ff4a4a', scale: 1.6 });
    t.sceneRef.current?.setPins(own);
  }, [pins, focusPoint, focusPin, t.status, t.sceneRef, size, ox, oz]);
  // a tab's "show me this spot": the camera flies there, a red pin marks it
  useEffect(() => {
    if (focusPoint && t.status && !t.status.loading && !t.status.error) t.sceneRef.current?.focusAt(focusPoint.x, focusPoint.z, focusRadius);
  }, [focusPoint, focusRadius, t.status, t.sceneRef]);
  useEffect(() => { t.sceneRef.current?.setPlayable(layers.playable ? t.status?.playable : null); }, [layers.playable, t.status, t.sceneRef]);
  const { setWater } = t;
  useEffect(() => { setWater(layers.water); }, [layers.water, setWater]);

  // the tab's layer (a canvas over the part of the map its preview shows)
  useEffect(() => {
    t.sceneRef.current?.setOverlay(overlay || null, { x: ox, z: oz, size });
  }, [overlay, t.status, t.sceneRef, size, ox, oz]);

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
      {(() => {
        // The layer switches join the preview's view tools above its top-right
        // corner when the preview has a place for them (toolbar); the
        // read-outs go under the view (caption) or stay a label inside it.
        const controls = (
          <>
            {models.onMap > 0 && (
              <Switch inline value={t.showProps} onChange={t.setShowProps} label="Map props"
                title={`The ${models.onMap.toLocaleString()} props already on the map`} />
            )}
            {markers.length > 0 && (
              <Switch inline value={layers.markers} onChange={() => toggleLayer('markers')} label="Markers"
                title={`The map's ${markers.length} markers: mass, hydrocarbon and start positions`} />
            )}
            {st?.playable && (
              <Switch inline value={layers.playable} onChange={() => toggleLayer('playable')} label="Playable area"
                title="Darken what lies outside the playable area of _save.lua" />
            )}
            {st?.hasWater && (
              <Switch inline value={layers.water} onChange={() => toggleLayer('water')} label="Water" title="The map's water" />
            )}
            <button type="button" className="ctrl-btn-meta" onClick={() => t.frame()} title="Frame the whole map">Frame</button>
            {extras}
          </>
        );
        const info = (
            <div className="mv3d-info">
              {st?.technique && <span className="mv3d-tech">{st.technique}{st.exact === false ? ' · approximated' : ''}</span>}
              {st?.sky && <span className="mv3d-tech" title="The map's sky: sky.fx's dome, planets and cirrus clouds" data-sky-decals={st.sky.decals}>Sky · {st.sky.decals} planets{st.sky.cirrus ? ' · clouds' : ''}</span>}
              {(props.length > 0 || (t.showProps && models.onMap > 0)) && (
                <span className="mv3d-props" title={models.missing.length ? `Not found: ${models.missing.join(', ')}` : undefined}>
                  {models.loading ? 'Loading props…' : `${placed.toLocaleString()} props${models.missing.length ? ` · ${models.missing.length} blueprint${models.missing.length > 1 ? 's' : ''} not found` : ''}`}
                </span>
              )}
            </div>
        );
        if (!toolbar) return <div className="mv3d-bar">{controls}{info}</div>;
        return (
          <>
            {createPortal(<div className="mv3d-bar mv3d-bar--toolbar">{controls}</div>, toolbar)}
            {caption ? createPortal(info, caption) : <div className="mv3d-caption">{info}</div>}
          </>
        );
      })()}
    </div>
  );
}


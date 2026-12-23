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
 * Every map view draws the map's props, its markers and its playable area;
 * `layerDefaults` turns markers or playable area off for a tab whose own
 * drawing they would cover. Water is the one layer the user switches, kept
 * per `layerKey`.
 *
 * `albedoOverride` ({ blueprint, canvas }) draws that blueprint's props with
 * the canvas as their albedo, updated whenever the canvas changes: an editor's
 * texture on the map, lit as the game lights it.
 *
 * `waves` is a wave set for the map's water ({ slots, movement, repeat,
 * crest }, terrainScene.setWaves), `speed` how fast its time runs;
 * `onStatus` hears what the terrain load reports ({ loading, error, hasWater … }).
 *
 * `props` are props the tab is about to write ([{ x, z, heading, blueprint }]
 * in map units): they stand on the map as the game draws them, loaded only
 * once the 3D view is open (usePropModels.js).
 *
 *   const render3d = useMap3dPreview({ mapName, mapsFolderPath, settings, mapSize, mapOffsetX, mapOffsetY });
 *   <MapPreview … render3d={render3d} />
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMapTerrain, useTerrainProps } from './useMapTerrain.js';
import Switch from '../../design-system/components/switch/Switch.jsx';
import './MapView3D.css';

// How close to a marker icon's centre a click counts as on it, in pixels:
// the 2D canvas's hit radius (adaptive-map-helper/MapCanvas.jsx).
const MARKER_HIT_PX = 10;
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

export default function MapView3D({ mapFolder, mapName, frame, pins = [], props = NO_PROPS, overlay = null, layerKey = 'map', layerDefaults = null, terrainOverride = null, focusPoint = null, onPick, onHover, onMarker = null, markerRings = null, armyColors = false, extras = null, toolbar = null, albedoOverride = null, focusPin = true, focusRadius = null, waves = null, speed = null, onStatus = null }) {
  const t = useMapTerrain({ active: true, mapFolder, mapName, override: terrainOverride });
  const [stored, toggleLayer] = useLayers(layerKey, layerDefaults || {});
  // markers and playable area are the tab's choice, not a switch
  const layers = { ...stored, markers: layerDefaults?.markers ?? true, playable: layerDefaults?.playable ?? true };
  const models = useTerrainProps(t, mapName, props);
  const overrideBp = albedoOverride?.blueprint || null;
  const overrideCanvas = albedoOverride?.canvas || null;
  useEffect(() => {
    if (!overrideBp) return undefined;
    t.sceneRef.current?.setAlbedoOverride(overrideBp, overrideCanvas);
    return undefined;
  }, [overrideBp, overrideCanvas, t.status, t.sceneRef, models.drawn]);
  useEffect(() => () => { if (overrideBp) t.sceneRef.current?.setAlbedoOverride(overrideBp, null); }, [overrideBp, t.sceneRef]);
  const { drawn } = models;
  const down = useRef(null);
  const full = t.status?.size?.[0] || 0;
  const size = Number(frame?.size) || full || 1;
  const ox = Number(frame?.offsetX) || 0;
  const oz = Number(frame?.offsetY) || 0;

  // the map's own markers (mass, hydrocarbon, start positions), drawn with
  // the icons of the flat previews; the tab's pins look like its 2D points
  const markers = t.status?.markers || NO_PROPS;
  const ringed = useMemo(() => (markerRings || armyColors
    ? markers.map((m) => ({ ...m, ...(markerRings?.[m.name] ? { ring: markerRings[m.name] } : null), ...(armyColors ? { tinted: true } : null) }))
    : markers), [markers, markerRings, armyColors]);
  useEffect(() => {
    t.sceneRef.current?.setMarkers(layers.markers ? ringed : NO_PROPS);
  }, [layers.markers, ringed, t.status, t.sceneRef]);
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
  const { setWater, setSpeed } = t;
  useEffect(() => { setWater(layers.water); }, [layers.water, setWater]);
  useEffect(() => { if (waves) t.sceneRef.current?.setWaves(waves); }, [waves, t.status, t.sceneRef]);
  useEffect(() => () => t.sceneRef.current?.setWaves(null), [t.sceneRef]);
  useEffect(() => { if (speed != null) setSpeed(speed); }, [speed, setSpeed]);
  useEffect(() => { onStatus?.(t.status || null); }, [t.status, onStatus]);

  // the tab's layer (a canvas over the part of the map its preview shows)
  useEffect(() => {
    t.sceneRef.current?.setOverlay(overlay || null, { x: ox, z: oz, size });
  }, [overlay, t.status, t.sceneRef, size, ox, oz]);

  // A click that does not move the camera: on a marker it goes to onMarker
  // (left or right button), anywhere else a left click goes to onPick.
  const onPointerDown = (e) => { down.current = e.button === 0 || e.button === 2 ? { x: e.clientX, y: e.clientY, button: e.button } : null; };
  const onPointerUp = (e) => {
    const d = down.current;
    down.current = null;
    if (!d || e.button !== d.button || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
    if (onMarker && layers.markers) {
      const marker = t.sceneRef.current?.markerAt(e.clientX, e.clientY, MARKER_HIT_PX);
      if (marker) { onMarker({ marker, button: e.button, clientX: e.clientX, clientY: e.clientY }); return; }
    }
    if (e.button !== 0) return;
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
      <div ref={t.mountRef} className="mv3d-mount" data-props-drawn={drawn?.drawn ?? ''} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}
        onContextMenu={onMarker ? (e) => e.preventDefault() : undefined} />
      {t.failed && <div className="mv3d-note">3D view unavailable: no WebGL context</div>}
      {!t.failed && !mapFolder && <div className="mv3d-note">Pick a map to see it in 3D</div>}
      {!t.failed && st?.loading && <div className="mv3d-note">Loading the terrain…</div>}
      {!t.failed && st?.error && <div className="mv3d-note" role="alert">{st.error}</div>}
      {(() => {
        // The view's own tools join the preview's view tools above its
        // top-right corner when the preview has a place for them (toolbar).
        const controls = (
          <>
            {st?.hasWater && (
              <Switch inline value={layers.water} onChange={() => toggleLayer('water')} label="Water" title="The map's water" />
            )}
            {extras}
          </>
        );
        if (!toolbar) return <div className="mv3d-bar">{controls}</div>;
        return createPortal(<div className="mv3d-bar mv3d-bar--toolbar">{controls}</div>, toolbar);
      })()}
    </div>
  );
}


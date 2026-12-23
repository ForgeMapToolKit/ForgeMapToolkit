/**
 * Water3D — the bake on Forged Alliance's water shader, animated.
 *
 * The 2D composite judges the normals; this shows what the map will look like.
 * With a map set it is the whole map, its terrain, props and sky, with the
 * four layers on its water moving at their exported speeds (MapView3D, the
 * map scene's setWaves). Without one, a patch of open water under the stock
 * sky, through the same ported Water_HighFidelity technique
 * (src/shared/water3d). Slots left on a stock texture show that stock
 * texture, as the game will.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { createWaterScene } from '../../../shared/water3d/waterScene.js';
import { nearestEngineTexture } from '../../../shared/ocean/faWater.js';
import { electronAPI } from '../../../ipc';
import MapView3D from '../../../shared/terrain3d/MapView3D.jsx';

const SPEEDS = [0, 0.25, 0.5, 1, 2, 4];
const DEPTHS = [0.05, 0.15, 0.3, 0.5, 0.75, 1];

/**
 * Depth and Time, for the preview's own header row: the 3D view's controls
 * sit at the right of the Composite / Layer / 3D chips, not in a bar of
 * their own under them.
 */
export function Water3DControls({ depth, setDepth, speed, setSpeed, onMap = false }) {
  return (
    <>
      {/* on the map the depth is the map's own */}
      {!onMap && <>
        <label className="wn-preview-label">Depth</label>
        <Dropdown
          options={DEPTHS.map(d => ({ value: d, label: d.toFixed(2) }))}
          value={depth}
          onChange={setDepth}
          ariaLabel="Water depth under the camera"
        />
      </>}
      <label className="wn-preview-label">Time</label>
      <Dropdown
        options={SPEEDS.map(s => ({ value: s, label: s === 0 ? 'paused' : `${s}×` }))}
        value={speed}
        onChange={setSpeed}
        ariaLabel="Animation speed"
      />
    </>
  );
}

const STATE_TEXT = {
  differs: 'FAF ships a different version — the game may look different',
  missing: 'not found in the game files',
};

/** The four slots: the bake where it is chosen, the engine texture elsewhere. */
function useWaveSlots(layers, editorRows, writeSlots) {
  const [slots, setSlots] = useState(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const all = await Promise.all(editorRows.map(async (row) => {
        const layer = layers?.find(l => l.index === row.index);
        if (layer && writeSlots[row.index] !== false) {
          return { slot: row.index, rgba: layer.rgba, width: layer.width };
        }
        const res = await electronAPI().invoke('game-texture-rgba', { gamePath: nearestEngineTexture(row.L).path })
          .catch(() => null);
        return res?.success ? { slot: row.index, rgba: res.data, width: res.width, height: res.height } : null;
      }));
      if (live) setSlots(all.filter(Boolean));
    })();
    return () => { live = false; };
  }, [layers, editorRows, writeSlots]);
  return slots;
}

export default function Water3D({ mapFolder, mapName, ...rest }) {
  return mapFolder && mapName
    ? <MapWater3D mapFolder={mapFolder} mapName={mapName} {...rest} />
    : <OpenWater3D {...rest} />;
}

/** The whole map, with the bake on its water. */
function MapWater3D({ layers, editorRows, writeSlots, threshold, mapFolder, mapName, speed = 1 }) {
  const slots = useWaveSlots(layers, editorRows, writeSlots);
  const waves = useMemo(() => (slots ? {
    slots,
    movement: editorRows.map(r => r.movement),
    repeat: editorRows.map(r => r.repeatRate),
    crest: threshold ?? 1,
  } : null), [slots, editorRows, threshold]);
  const [dry, setDry] = useState(false);
  const onStatus = useCallback((st) => setDry(!!st && !st.loading && !st.error && st.hasWater === false), []);
  return (
    <>
      <div className="wn-preview-stage wn-water3d">
        <MapView3D mapFolder={mapFolder} mapName={mapName} waves={waves} speed={speed} onStatus={onStatus}
          layerKey="wave-normals" layerDefaults={{ markers: false, playable: false }} />
      </div>
      {dry && <div className="wn-preview-foot"><span>{mapName} has no water: the waves show once its water is switched on</span></div>}
    </>
  );
}

/** Open water under the stock sky, for a bake with no map set. */
function OpenWater3D({ layers, editorRows, writeSlots, threshold, speed = 1, depth = 0.3 }) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [env, setEnv] = useState(null);

  useEffect(() => {
    const scene = createWaterScene(mountRef.current);
    if (!scene) { setFailed(true); return undefined; }
    sceneRef.current = scene;
    return () => { scene.dispose(); sceneRef.current = null; };
  }, []);

  // The map's water, lighting, sky cube and ramp; the stock ones without a map.
  useEffect(() => {
    let live = true;
    electronAPI().invoke('water-preview-load', { mapFolder: null, mapName: null })
      .then((res) => {
        if (!live) return;
        if (!res?.success) { setEnv({ error: res?.error || 'could not load' }); return; }
        sceneRef.current?.setEnvironment(res);
        setEnv({ scmap: res.scmap, shaders: res.shaders || [], missing: res.missing || [] });
      })
      .catch((e) => live && setEnv({ error: e.message }));
    return () => { live = false; };
  }, []);

  const slots = useWaveSlots(layers, editorRows, writeSlots);
  useEffect(() => { if (slots) sceneRef.current?.setLayers(slots); }, [slots]);

  useEffect(() => {
    sceneRef.current?.setMotion({
      movement: editorRows.map(r => r.movement),
      repeat: editorRows.map(r => r.repeatRate),
    });
  }, [editorRows]);

  useEffect(() => { sceneRef.current?.setCrest(threshold ?? 1); }, [threshold]);
  useEffect(() => { sceneRef.current?.setSpeed(speed); }, [speed]);
  useEffect(() => { sceneRef.current?.setDepth(depth); }, [depth]);

  const water = env?.shaders?.find(s => s.file === 'water2.fx');

  return (
    <>
      <div className="wn-preview-stage wn-water3d" ref={mountRef}>
        {failed && <div className="wn-preview-empty">No WebGL here — the 3D water needs it.</div>}
      </div>

      {/* the view is the picture: a line under it only when something is wrong */}
      {(env?.error || (water && STATE_TEXT[water.state]) || env?.missing?.length) ? (
        <div className="wn-preview-foot">
          {env?.error && <span>Not loaded: {env.error}</span>}
          {water && STATE_TEXT[water.state] && <span>water2.fx {STATE_TEXT[water.state]}</span>}
          {env?.missing?.length ? <span>missing {env.missing.join(', ')}</span> : null}
        </div>
      ) : null}
    </>
  );
}

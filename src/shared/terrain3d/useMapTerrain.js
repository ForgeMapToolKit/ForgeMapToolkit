/**
 * useMapTerrain.js — the Map workspace's scene and what it loaded (MapTerrain.jsx).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { createTerrainScene } from './terrainScene.js';
import { usePropModels } from './usePropModels.js';
import { electronAPI } from '../../ipc';

const NO_PROPS = [];

// The last map loaded, shared by every 3D view: a 2D/3D switch or another
// tab on the same map asks the main process only whether its files changed
// (services/game-shaders.js) and draws this again. Another map replaces it.
let held = null;   // { key, fp, res }

export function useMapTerrain({ active, mapFolder, mapName, override = null }) {
  // textures to lay over the .scmap's own (Biome Changer's after view); by value
  const overrideKey = override ? JSON.stringify(override) : '';
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState(null);   // { loading } | { error } | { scmap, technique, … }
  const [water, setWater] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [mapProps, setMapProps] = useState(NO_PROPS);   // the props already on the map
  const [showProps, setShowProps] = useState(true);
  const [decals, setDecals] = useState(true);
  const [shadows, setShadows] = useState(true);
  const [fog, setFog] = useState(true);

  useEffect(() => { if (active) setStarted(true); }, [active]);

  useEffect(() => {
    if (!started || !mountRef.current) return undefined;
    const scene = createTerrainScene(mountRef.current);
    if (!scene) { setFailed(true); return undefined; }
    sceneRef.current = scene;
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [started]);

  useEffect(() => {
    if (!started || !mapFolder) { setStatus(null); setMapProps(NO_PROPS); return undefined; }
    let live = true;
    setStatus({ loading: true });
    const key = `${mapFolder}|${mapName || ''}`;
    const mine = !overrideKey && held?.key === key ? held : null;
    electronAPI().invoke('terrain-preview-load', { mapFolder, mapName, override: overrideKey ? JSON.parse(overrideKey) : null, known: mine?.fp || null })
      .then((reply) => {
        if (!live) return;
        let res = reply;
        if (reply?.unchanged && mine) res = mine.res;
        else if (reply?.success && !overrideKey && reply.fp) held = { key, fp: reply.fp, res: reply };
        if (!res?.success) { setStatus({ error: res?.error || 'could not load' }); return; }
        const shown = sceneRef.current?.setMap(res);
        setMapProps(Array.isArray(res.props) ? res.props : NO_PROPS);
        setStatus({
          scmap: res.scmap, technique: res.technique, size: res.size,
          family: shown?.family, exact: shown?.exact, hasWater: shown?.hasWater, sky: shown?.sky || null,
          decals: shown?.decals || null,
          markers: Array.isArray(res.markers) ? res.markers : [], playable: res.playable || null,
          shaders: res.shaders || [], missing: res.missing || [],
        });
      })
      .catch((e) => live && setStatus({ error: e.message }));
    return () => { live = false; };
  }, [started, mapFolder, mapName, overrideKey]);

  useEffect(() => { sceneRef.current?.setWaterVisible(water); }, [water, status]);
  useEffect(() => { sceneRef.current?.setSpeed(speed); }, [speed, status]);
  useEffect(() => { sceneRef.current?.setDecalsVisible(decals); }, [decals, status]);
  useEffect(() => { sceneRef.current?.setShadowsVisible(shadows); }, [shadows, status]);
  useEffect(() => { sceneRef.current?.setFogVisible(fog); }, [fog, status]);

  const frame = useCallback(() => sceneRef.current?.frame({ reset: true }), []);

  return { mountRef, sceneRef, started, failed, status, water, setWater, speed, setSpeed, frame, mapProps, showProps, setShowProps, decals, setDecals, shadows, setShadows, fog, setFog };
}

/**
 * The props the scene draws: the map's own (while showProps is on) and the
 * ones a tab is about to write. Their models load only while a 3D view is
 * open, and only the blueprints in use (usePropModels.js).
 */
export function useTerrainProps(t, mapName, tabProps = NO_PROPS) {
  const markers = useMemo(() => {
    if (!t.showProps || !t.mapProps.length) return tabProps;
    return tabProps.length ? [...t.mapProps, ...tabProps] : t.mapProps;
  }, [t.showProps, t.mapProps, tabProps]);
  const models = usePropModels(markers, mapName);
  const [drawn, setDrawn] = useState(null);
  useEffect(() => {
    const stats = t.sceneRef.current?.setProps(models.groups);
    setDrawn(stats ? { ...stats } : null);
  }, [models.groups, t.status, t.sceneRef]);
  const placed = models.groups.reduce((n, g) => n + g.instances.length, 0);
  // Between new markers and the effect that loads them, nothing is loading yet.
  const loading = models.loading || (markers.length > 0 && !models.groups.length && !models.missing.length);
  return { ...models, loading, placed, drawn, onMap: t.mapProps.length };
}

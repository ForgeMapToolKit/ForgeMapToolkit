/**
 * useMapTerrain.js — the Map workspace's scene and what it loaded (MapTerrain.jsx).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createTerrainScene } from './terrainScene.js';
import { electronAPI } from '../../ipc';

export function useMapTerrain({ active, mapFolder, mapName }) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState(null);   // { loading } | { error } | { scmap, technique, … }
  const [water, setWater] = useState(true);
  const [speed, setSpeed] = useState(1);

  useEffect(() => { if (active) setStarted(true); }, [active]);

  useEffect(() => {
    if (!started || !mountRef.current) return undefined;
    const scene = createTerrainScene(mountRef.current);
    if (!scene) { setFailed(true); return undefined; }
    sceneRef.current = scene;
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [started]);

  useEffect(() => {
    if (!started || !mapFolder) { setStatus(null); return undefined; }
    let live = true;
    setStatus({ loading: true });
    electronAPI().invoke('terrain-preview-load', { mapFolder, mapName })
      .then((res) => {
        if (!live) return;
        if (!res?.success) { setStatus({ error: res?.error || 'could not load' }); return; }
        const shown = sceneRef.current?.setMap(res);
        setStatus({
          scmap: res.scmap, technique: res.technique, size: res.size,
          family: shown?.family, exact: shown?.exact, hasWater: shown?.hasWater, sky: shown?.sky || null,
          shaders: res.shaders || [], missing: res.missing || [],
        });
      })
      .catch((e) => live && setStatus({ error: e.message }));
    return () => { live = false; };
  }, [started, mapFolder, mapName]);

  useEffect(() => { sceneRef.current?.setWaterVisible(water); }, [water, status]);
  useEffect(() => { sceneRef.current?.setSpeed(speed); }, [speed, status]);

  const frame = useCallback(() => sceneRef.current?.frame({ reset: true }), []);

  return { mountRef, sceneRef, started, failed, status, water, setWater, speed, setSpeed, frame };
}

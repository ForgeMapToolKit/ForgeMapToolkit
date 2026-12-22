/**
 * useGameShading — the Layout workspace's "Game shaders" switch: loads the
 * lighting, environment cube and water that mesh.fx lights props with (from
 * the map named in the Map workspace, else Seton's Clutch) and hands them to
 * the engine. Off puts the studio matcap back.
 */
import { useEffect, useRef, useState } from 'react';
import { electronAPI } from '../../../ipc';

export function useGameShading({ on, engineRef, mapFolder, mapName }) {
  const envRef = useRef(null);
  const [state, setState] = useState({ status: 'off', source: null, shader: null, error: null });

  useEffect(() => {
    let cancelled = false;
    if (!on) {
      envRef.current = null;
      engineRef.current?.setGameShading(null);
      setState({ status: 'off', source: null, shader: null, error: null });
      return undefined;
    }
    setState(st => ({ ...st, status: 'loading' }));
    electronAPI().invoke('mesh-environment-load', mapFolder ? { mapFolder, mapName } : {})
      .then((res) => {
        if (cancelled) return;
        if (!res?.success) {
          setState({ status: 'failed', source: null, shader: null, error: res?.error || 'load failed' });
          return;
        }
        envRef.current = res;
        engineRef.current?.setGameShading(res);
        setState({ status: 'on', source: res.scmap ? mapName : null, shader: res.shader, error: null });
      })
      .catch((e) => {
        if (!cancelled) setState({ status: 'failed', source: null, shader: null, error: e.message });
      });
    return () => { cancelled = true; };
  }, [on, mapFolder, mapName, engineRef]);

  /** For a freshly mounted engine: put the current lighting back. */
  const apply = (engine) => { if (envRef.current) engine.setGameShading(envRef.current); };

  return { ...state, apply };
}

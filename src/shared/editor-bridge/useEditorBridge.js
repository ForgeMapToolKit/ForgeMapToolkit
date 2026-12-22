/**
 * useEditorBridge — the live link to the FAF Map Editor, for any tab.
 *
 * There is one bridge in the main process (electron/services/editor-bridge.js);
 * every tab that shows something in the Editor reads the same state. A tab that
 * mounts while the bridge is already live asks for the current state once:
 * the main process only announces changes.
 */

import { useCallback, useEffect, useState } from 'react';
import { electronAPI } from '../../ipc';

export default function useEditorBridge(mapName) {
  const [state, setState] = useState('disconnected');
  const [loadedMap, setLoadedMap] = useState('');

  useEffect(() => {
    let live = true;
    electronAPI().invoke('bridge-get-state').then((s) => {
      if (!live || !s) return;
      setState(s.state);
      setLoadedMap(s.loadedMap ?? '');
    }).catch(() => {});
    const unsub = electronAPI().on('bridge-state-changed', ({ state: next, loadedMap: map }) => {
      setState(next);
      setLoadedMap(map ?? '');
    });
    return () => { live = false; unsub?.(); };
  }, []);

  const connect = useCallback(() => {
    if (!mapName?.trim()) return;
    electronAPI().invoke('bridge-connect', { mapName: mapName.trim() }).catch(() => {});
  }, [mapName]);

  const disconnect = useCallback(() => {
    electronAPI().invoke('bridge-disconnect').catch(() => {});
  }, []);

  return { state, loadedMap, live: state === 'live', connect, disconnect };
}

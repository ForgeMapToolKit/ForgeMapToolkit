/**
 * usePresets — named snapshots of a tab's parameters, kept in the app's
 * presets.json (IPC presets-load / presets-save) under one scope per tab.
 *
 * The tab names its parameters once, as `{ key: [value, setValue] }`; a preset
 * stores the values under those keys and applying one calls each setter whose
 * key it holds. Keys a preset lacks (a parameter added in a later version)
 * keep their current value.
 *
 *   const presets = usePresets('treemap', {
 *     density: [densityMultiplier, setDensityMultiplier],
 *     treeline: [treeline, setTreeline],
 *   });
 *   <PresetBar {...presets} />
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { electronAPI } from '../../ipc';

export function usePresets(scope, fields, { builtins = [] } = {}) {
  const [custom, setCustom] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  useEffect(() => {
    let cancelled = false;
    electronAPI().invoke('presets-load', { scope })
      .then((res) => { if (!cancelled && res?.success) setCustom(res.presets); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [scope]);

  const store = useCallback((list) => {
    setCustom(list);
    electronAPI().invoke('presets-save', { scope, presets: list }).catch(() => {});
  }, [scope]);

  const capture = () => Object.fromEntries(
    Object.entries(fieldsRef.current).map(([k, [v]]) => [k, structuredClone(v)]),
  );

  const apply = useCallback((preset) => {
    const f = fieldsRef.current;
    for (const [k, v] of Object.entries(preset.values || {})) {
      if (f[k]) f[k][1](structuredClone(v));
    }
    setActiveId(preset.id);
  }, []);

  const save = useCallback((name) => {
    const label = String(name || '').trim();
    if (!label) return false;
    const preset = { id: `p${Date.now().toString(36)}`, label, values: capture() };
    // Saving under an existing name replaces that preset.
    store([...custom.filter(p => p.label.toLowerCase() !== label.toLowerCase()), preset]);
    setActiveId(preset.id);
    return true;
  }, [custom, store]);

  const remove = useCallback((id) => {
    store(custom.filter(p => p.id !== id));
    if (activeId === id) setActiveId(null);
  }, [custom, store, activeId]);

  return { builtins, custom, activeId, apply, save, remove };
}

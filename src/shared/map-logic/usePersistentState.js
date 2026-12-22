import { useRef, useState } from 'react';

/**
 * useState variant that mirrors every change into the tab's shared store via
 * `onSharedChange(key, nextValue)`. Replaces the hand-written
 * `setXxxState` + wrapper boilerplate in the placement tabs.
 *
 * Supports functional updates exactly like useState.
 *
 * @param {object}   shared         the shared store object passed to the tab
 * @param {string}   key            prefixed shared key, e.g. 'em_mapName'
 * @param {*}        initial        fallback when `shared[key]` is undefined
 * @param {Function} onSharedChange (key, value) => void
 */
export function usePersistentState(shared, key, initial, onSharedChange) {
  const [value, setValue] = useState(shared?.[key] ?? initial);
  const latest = useRef(value);
  latest.current = value;

  // onSharedChange sets the parent's state, so it must not run inside a setValue updater:
  // React runs updaters while rendering this component ("Cannot update a component while
  // rendering a different component"). The ref keeps back-to-back functional updates chained.
  const set = (next) => {
    const resolved = typeof next === 'function' ? next(latest.current) : next;
    latest.current = resolved;
    setValue(resolved);
    onSharedChange(key, resolved);
  };

  return [value, set];
}

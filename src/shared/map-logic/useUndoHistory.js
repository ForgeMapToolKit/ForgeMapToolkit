/**
 * useUndoHistory — Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) over one piece of tab
 * state, such as the Emitter tab's cards with their placed coordinates.
 *
 * It watches the value rather than wrapping every setter, so a placement on
 * the map, a deleted point and an edited field all become steps without the
 * tab having to report them. Changes that follow each other within
 * `coalesceMs` (a slider drag, a number being typed) are one step.
 *
 * The keys are left alone while a text field has focus, where they keep
 * their own text undo. Tabs are mounted only while shown, so the listener
 * belongs to the visible tab.
 *
 *   const history = useUndoHistory(cards, setCards);
 *   history.undo(); history.canUndo;
 */
import { useCallback, useEffect, useRef, useState } from 'react';

// Settings → Editing → Undo Steps; the app sets it when settings load.
let undoLimit = 100;
export const setUndoLimit = (n) => { undoLimit = Math.max(10, Math.min(1000, Math.round(Number(n)) || 100)); };
export const getUndoLimit = () => undoLimit;

export function useUndoHistory(value, setValue, { limit: fixedLimit, coalesceMs = 250 } = {}) {
  const limit = fixedLimit ?? undoLimit;
  const past = useRef([]);
  const future = useRef([]);
  const last = useRef(value);
  const lastAt = useRef(0);
  const applying = useRef(false);
  const [, bump] = useState(0);
  // usePersistentState hands out a new setter each render
  const setRef = useRef(setValue);
  setRef.current = setValue;

  useEffect(() => {
    if (value === last.current) return;
    if (applying.current) {
      applying.current = false;
      last.current = value;
      return;
    }
    const now = Date.now();
    if (now - lastAt.current > coalesceMs) {
      past.current.push(last.current);
      if (past.current.length > limit) past.current.shift();
      future.current = [];
      bump(n => n + 1);
    }
    lastAt.current = now;
    last.current = value;
  }, [value, limit, coalesceMs]);

  const undo = useCallback(() => {
    if (!past.current.length) return false;
    future.current.push(last.current);
    const prev = past.current.pop();
    applying.current = true;
    lastAt.current = 0;
    setRef.current(prev);
    bump(n => n + 1);
    return true;
  }, []);

  const redo = useCallback(() => {
    if (!future.current.length) return false;
    past.current.push(last.current);
    const next = future.current.pop();
    applying.current = true;
    lastAt.current = 0;
    setRef.current(next);
    bump(n => n + 1);
    return true;
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { if (undo()) e.preventDefault(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { if (redo()) e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  return { undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}

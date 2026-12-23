/**
 * Advanced — the one fold-out for the settings most maps never need. Same
 * look in every tab; open or closed is remembered per tab (`scope`), so every
 * Advanced section of a tab opens and closes together and stays that way
 * across restarts. Closed, `summary` shows the values it holds, so nothing
 * set there is out of sight.
 *
 *   <Advanced scope="rockerosion" summary="runout 50 · spacing 1">…fields…</Advanced>
 */
import { useEffect, useState } from 'react';
import './Advanced.css';

const KEY = 'fmtk_advanced';
const EVENT = 'fmtk-advanced';

function readAll() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; }
}

export function useAdvancedOpen(scope) {
  const [open, setOpen] = useState(() => !!readAll()[scope]);
  useEffect(() => {
    const on = () => setOpen(!!readAll()[scope]);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [scope]);
  const set = (v) => {
    const all = readAll();
    all[scope] = !!v;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (_) { /* storage full */ }
    window.dispatchEvent(new Event(EVENT));
  };
  return [open, set];
}

export default function Advanced({ scope, summary, children }) {
  const [open, setOpen] = useAdvancedOpen(scope);
  return (
    <div className={`adv${open ? ' is-open' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="ctrl-btn-meta adv-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '− Advanced' : '+ Advanced'}
        {!open && summary ? <span className="adv-summary">{summary}</span> : null}
      </button>
      {open && <div className="adv-body">{children}</div>}
    </div>
  );
}

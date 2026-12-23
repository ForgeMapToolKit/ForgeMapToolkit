/**
 * ShortcutOverlay — "?" anywhere (outside a text field) lists the keys and
 * mouse moves the suite knows: the current tab's first, then the ones every
 * map view shares. "?" again or Esc closes it.
 *
 * The lists are written by hand from the handlers they describe
 * (useUndoHistory, MapPreview, orbit.js, SkyView3D, TextureEditor); a key
 * added there belongs here too.
 */
import { useEffect, useState } from 'react';
import './ShortcutOverlay.css';

const PLACEMENT = {
  title: 'Placing on the map',
  rows: [
    ['Click', 'place one (Wreckages: one wreck or a field, as the drop-down says)'],
    ['Click a marker', 'delete it'],
    ['Drag a marker', 'move it; a drag on a picked one moves them all'],
    ['Shift + click', 'pick several markers'],
    ['Shift + drag', 'pick every marker inside a box'],
    ['← → ↑ ↓', 'move the picked markers 1 map unit'],
    ['Shift + arrows', 'move them 10 units'],
    ['Delete', 'remove the picked markers'],
    ['Esc', 'let the picked markers go'],
    ['Ctrl + Z', 'undo'],
    ['Ctrl + Y · Ctrl + Shift + Z', 'redo'],
    ['Snap', 'o-grid snap: clicks on cell centres, drags in whole units'],
  ],
};

const TEXTURE_EDITOR = {
  title: 'Texture Editor',
  rows: [
    ['Tab · Shift + A', 'search for a node to add'],
    ['Drag a socket to empty canvas', 'search, and wire the new node to it'],
    ['Ctrl + S', 'save the graph'],
    ['Ctrl + A', 'select every node'],
    ['Ctrl + C · Ctrl + X · Ctrl + V', 'copy, cut, paste nodes'],
    ['Ctrl + Shift + V', 'paste the copied settings into the selected nodes'],
    ['Ctrl + D', 'duplicate the selection'],
    ['Delete', 'remove the selected nodes or cable'],
    ['Ctrl + Z · Ctrl + Y', 'undo, redo'],
    ['Home · .', 'fit the whole graph, fit the selection'],
    ['← → ↑ ↓', 'nudge the selected nodes'],
    ['F', 'freeze the viewport on the selected node'],
    ['C', 'mark the selected node for compare A / B'],
    ['B', 'bypass the selected node'],
    ['Right-click a node', 'Normalize output (Auto Level after it)'],
    ['Rest on a cable', 'its image in the viewport'],
  ],
};

const SKY = {
  title: 'Sky in 3D',
  rows: [
    ['Drag', 'look around'],
    ['Drag a planet', 'move it (terrain hidden)'],
    ['Wheel', 'narrow or widen the view'],
    ['Esc', 'leave the expanded view'],
  ],
};

const MAP_VIEWS = {
  title: 'Map preview, 2D and 3D',
  rows: [
    ['Wheel', 'zoom (2D) · move closer (3D)'],
    ['Middle or right drag', 'pan the zoomed 2D map'],
    ['Left or middle drag', 'turn the 3D view'],
    ['Shift + drag', 'pan the 3D view (in the placement tabs: box pick in 2D)'],
  ],
};

const EVERYWHERE = {
  title: 'Everywhere',
  rows: [
    ['?', 'this overview'],
    ['Esc', 'close a dialog, help or this overview'],
    ['Enter', 'commit a typed number'],
  ],
};

const BY_SECTION = {
  wreckages: [PLACEMENT],
  props: [PLACEMENT],
  emitter: [PLACEMENT],
  'node-editor': [TEXTURE_EDITOR],
  'skybox-generator': [SKY],
};

const inField = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function ShortcutOverlay({ activeSection }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !inField(e.target)) {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (open && e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const own = BY_SECTION[activeSection] || [];
  const groups = [...own, MAP_VIEWS, ...(own.includes(SKY) ? [] : [SKY]), EVERYWHERE]
    .filter((g, i, all) => all.indexOf(g) === i);

  return (
    <div className="sc-backdrop" onClick={() => setOpen(false)} role="presentation">
      <div className="sc-panel" role="dialog" aria-label="Keyboard and mouse shortcuts" onClick={(e) => e.stopPropagation()}>
        <div className="sc-head">
          <span className="sc-title">Shortcuts</span>
          <button type="button" className="ctrl-btn-close" onClick={() => setOpen(false)} aria-label="Close" title="Close (Esc)">×</button>
        </div>
        <div className="sc-groups">
          {groups.map((g) => (
            <section key={g.title} className={`sc-group${own.includes(g) ? ' is-own' : ''}`}>
              <div className="sc-group-title">{g.title}</div>
              <dl className="sc-rows">
                {g.rows.map(([k, what]) => (
                  <div key={k} className="sc-row">
                    <dt className="sc-key">{k}</dt>
                    <dd className="sc-what">{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

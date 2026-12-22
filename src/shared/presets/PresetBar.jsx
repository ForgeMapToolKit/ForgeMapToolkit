/**
 * PresetBar — the row of presets above a tab's parameters: built-in ones,
 * the user's own (★, with ×), and "+ Save Current as Preset". Feed it the
 * object usePresets returns.
 */
import { useState } from 'react';
import './PresetBar.css';

export default function PresetBar({ builtins = [], custom = [], activeId, apply, save, remove, title = 'Presets' }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const commit = () => { if (save(name)) { setName(''); setOpen(false); } };

  return (
    <div className="preset-bar">
      <div className="ctrl-label">{title}</div>
      {builtins.length + custom.length === 0 && (
        <div className="preset-bar-empty">No presets yet: set the values below, then save them here.</div>
      )}
      <div className="preset-bar-grid">
        {builtins.map(p => (
          <button key={p.id} className={`preset-bar-btn${activeId === p.id ? ' active' : ''}`} onClick={() => apply(p)}>
            {p.label}
          </button>
        ))}
        {custom.map(p => (
          <div key={p.id} className="preset-bar-custom">
            <button className={`preset-bar-btn${activeId === p.id ? ' active' : ''}`} onClick={() => apply(p)} title={`Apply "${p.label}"`}>
              ★ {p.label}
            </button>
            <button className="ctrl-btn-delete" onClick={() => remove(p.id)} title={`Delete "${p.label}"`}>×</button>
          </div>
        ))}
      </div>
      <button className="ctrl-btn-add" onClick={() => setOpen(v => !v)}>
        {open ? '▲ Cancel' : '+ Save Current as Preset'}
      </button>
      {open && (
        <div className="preset-bar-save">
          <input
            className="ctrl-input ctrl-input--text"
            value={name}
            autoFocus
            placeholder="Preset name"
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setOpen(false); }}
          />
          <button className="ctrl-btn-add" onClick={commit} disabled={!name.trim()}>Save</button>
        </div>
      )}
    </div>
  );
}

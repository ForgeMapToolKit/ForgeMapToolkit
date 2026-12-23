/**
 * PresetBar — a tab's presets behind one "Presets" button: built-in ones, the
 * user's own (★, with ×), and "+ Save Current as Preset" at the top. Closed,
 * the button names the preset in use and how many there are; open or closed is
 * remembered per bar, like Advanced. Feed it the object usePresets returns.
 */
import { useState } from 'react';
import { useAdvancedOpen } from '../../design-system/components/advanced/Advanced.jsx';
import './PresetBar.css';

export default function PresetBar({ builtins = [], custom = [], activeId, apply, save, remove, title = 'Presets' }) {
  const [open, setOpen] = useAdvancedOpen(`presets:${title}`);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const commit = () => { if (save(name)) { setName(''); setSaving(false); } };
  const count = builtins.length + custom.length;
  const active = [...builtins, ...custom].find(p => p.id === activeId);

  return (
    <div className={`preset-bar${open ? ' is-open' : ''}`}>
      <button type="button" className="ctrl-btn-meta preset-bar-toggle" aria-expanded={open} title={title} onClick={() => setOpen(!open)}>
        {open ? '− Presets' : '+ Presets'}
        {!open && <span className="preset-bar-summary">{active ? active.label : count ? `${count} saved` : 'none yet'}</span>}
      </button>
      {open && (
        <div className="preset-bar-body">
          <button className="ctrl-btn-add" onClick={() => setSaving(v => !v)}>
            {saving ? '▲ Cancel' : '+ Save Current as Preset'}
          </button>
          {saving && (
            <div className="preset-bar-save">
              <input
                className="ctrl-input ctrl-input--text"
                value={name}
                autoFocus
                placeholder="Preset name"
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setSaving(false); }}
              />
              <button className="ctrl-btn-add" onClick={commit} disabled={!name.trim()}>Save</button>
            </div>
          )}
          {count > 0 && (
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
          )}
        </div>
      )}
    </div>
  );
}

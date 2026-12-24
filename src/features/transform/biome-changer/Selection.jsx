import { useState } from 'react';
import { BIOME_CHANNELS } from '../../../shared/map-logic';
import Switch from '../../../design-system/components/switch/Switch.jsx';

/**
 * BiomeChanger · Section 02 — Biome.
 * The preset grid plus the channel switches. Two blocks, both peer weight (§3):
 * "which biome" and "how much of it".
 *
 * Each preset card states its own coverage, so a preset that is only half filled
 * in biomePresets.js says so instead of quietly doing less than it looks like.
 */
export default function BiomeSelection({
  presets, presetId, onSelect, onDeletePreset, onSaveOwn, ownPicks = 0,
  coverage, problems,
  channels, onChannel,
  skyboxUnavailable,
  adoptScales, onAdoptScales,
  fillMissing, onFillMissing,
}) {
  const [ownName, setOwnName] = useState('');
  const selected = presets.find((p) => p.id === presetId);
  return (
    <div className="ctrl-col">
      {/* ── Preset ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Preset</div>
        <div className="ctrl-content">
          <div className="bc-preset-grid">
            {presets.map((p) => {
              const cov = p.cov;
              const empty = cov.isEmpty;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`station bc-preset${p.id === presetId ? ' active' : ''}${empty ? ' bc-preset--empty' : ''}`}
                  onClick={() => onSelect(p.id)}
                  title={p.blurb}
                >
                  <span className="bc-preset-swatch" aria-hidden="true">
                    {(p.swatch || []).slice(0, 3).map((hex, i) => (
                      <i key={i} style={{ background: hex }} />
                    ))}
                  </span>
                  <span className="bc-preset-label">{p.label}{p.own ? ' · own' : ''}</span>
                  <span className="bc-preset-state">
                    {empty ? 'skeleton' : `${cov.filledCount}/${BIOME_CHANNELS.length} channels`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Own presets: what is set up now (this preset and the textures
              picked by hand under Layers) under a name of its own. */}
          {onSaveOwn && selected && (
            <div className="bc-own-row">
              <input className="ctrl-input ctrl-input--text" type="text" placeholder={`${selected.label} (own)`}
                value={ownName} onChange={(e) => setOwnName(e.target.value)} aria-label="Name of the new preset" />
              <button type="button" className="ctrl-btn-meta" onClick={() => { onSaveOwn(ownName); setOwnName(''); }}
                title={ownPicks ? `This preset with the ${ownPicks} texture(s) picked under Layers` : 'A copy of this preset to change'}>
                Save as own preset
              </button>
              {selected.own && (
                <button type="button" className="ctrl-btn-meta" onClick={() => onDeletePreset(presetId)}>Delete</button>
              )}
            </div>
          )}

          {problems.length > 0 && (
            <div className="bc-error">
              <b>This preset has {problems.length} problem(s)</b> — fix them in biomePresets.js:
              <ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </div>
          )}
        </div>
      </div>

      {/* ── Channels ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Channels</div>
        <div className="ctrl-content">
          {BIOME_CHANNELS.map((ch) => {
            const cov = coverage?.channels?.[ch.id];
            const blocked = ch.id === 'skybox' && skyboxUnavailable;
            const unfilled = !cov?.filled;
            return (
              <Switch key={ch.id} value={!!channels[ch.id] && !blocked} onChange={() => onChannel(ch.id, !channels[ch.id])} disabled={blocked} className={`bc-channel${(unfilled || blocked) ? ' bc-channel--void' : ''}`} label={<>{ch.label} <i className="bc-channel-cov"> {blocked ? 'map has no skybox · left out' : (cov?.detail ?? '—')} </i></>} title={ch.hint} />
            );
          })}

          <Switch value={!!adoptScales} onChange={onAdoptScales} className="bc-channel" label="Adopt preset tile scales"
            title="Off keeps this map's own tiling, within half and double of what the new texture is made for. On takes the preset's scales as they are." />
          <Switch value={!!fillMissing} onChange={onFillMissing} className="bc-channel" label="Fill missing roles"
            title="A layer whose role the preset lacks takes the closest role it has; one without a role becomes the preset's base ground." />
        </div>
      </div>
    </div>
  );
}

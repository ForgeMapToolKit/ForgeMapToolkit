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
  presets, presetId, onSelect, onDeletePreset,
  coverage, problems,
  channels, onChannel,
  skyboxUnavailable,
  adoptScales, onAdoptScales,
  fillMissing, onFillMissing,
}) {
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

          {presets.find((p) => p.id === presetId)?.own && (
            <div className="ctrl-action-row">
              <button type="button" className="ctrl-btn-meta" onClick={() => onDeletePreset(presetId)}
                title="Remove this captured preset from your list">Delete own preset</button>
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
              <Switch key={ch.id} value={!!channels[ch.id] && !blocked} onChange={() => onChannel(ch.id, !channels[ch.id])} disabled={blocked} className={`bc-channel${(unfilled || blocked) ? ' bc-channel--void' : ''}`} label={<>{ch.label} <i className="bc-channel-cov"> {blocked ? 'map has no skybox · left out' : (cov?.detail ?? '—')} </i></>} sublabel={ch.hint} />
            );
          })}

          {/* Leise: tiling is authored per map, so adopting the preset's scales
              is opt-in rather than part of the textures channel. */}
          <Switch value={!!adoptScales} onChange={onAdoptScales} className="bc-channel" label="Adopt preset tile scales" sublabel={<>Off keeps this map&apos;s own tiling — safer, because scale is authored for the map&apos;s size. On takes the preset&apos;s scale values with the textures.</>} />

          <Switch value={!!fillMissing} onChange={onFillMissing} className="bc-channel" label="Fill missing roles" sublabel="A layer whose role the preset lacks takes the closest one it has — grass becomes dirt or sand on a desert. Off leaves such layers as they are." />
        </div>
      </div>
    </div>
  );
}

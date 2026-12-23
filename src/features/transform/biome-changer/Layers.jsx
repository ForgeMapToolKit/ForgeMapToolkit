import { useMemo, useState } from 'react';
import { Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import LayerCard, { TextureThumb } from '../../../design-system/components/layer-card/LayerCard.jsx';
import TextureLibrary from '../../../shared/libraries/texture-library/TextureLibrary.jsx';
import { BIOME_ROLES } from '../../../shared/map-logic';

/**
 * BiomeChanger · Section 03 — Layers.
 *
 * One LayerCard per ground layer: what it is now, what it becomes, its role.
 * Roles are guessed from the texture file names on read; this is where a guess
 * is corrected before anything is written. A click on the target picture opens
 * the layer browser (TextureLibrary), where any game ground texture can be
 * given to the layer by hand.
 */

const fileOf = (p) => (p ? String(p).split('/').pop().replace(/_albedo\.dds$/i, '') : '—');

export default function BiomeLayers({
  rows, onSetRole, onResetRoles,
  layerTextures = [], onSetTexture,
  thumbs, toThumbs, mapFolderPath = '',
  hasBiome, presetLabel,
}) {
  const roleOptions = useMemo(() => ([
    { value: '', label: '— unassigned —' },
    ...BIOME_ROLES.map(r => ({ value: r.id, label: r.label })),
  ]), []);
  const [browsing, setBrowsing] = useState(null);   // the row whose texture is being picked

  if (!hasBiome) {
    return (
      <div className="ctrl-col">
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Layers</div>
          <div className="ctrl-content">
            <div className="bc-empty">Read a map in Configuration first.</div>
          </div>
        </div>
      </div>
    );
  }

  const changed = rows.filter(r => r.changed).length;
  const row = browsing != null ? rows.find((r) => r.slot === browsing) : null;

  return (
    <div className="ctrl-col">
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Layer Roles → {presetLabel || 'preset'}</div>
        <div className="ctrl-content">
          <div className="ctrl-action-row bc-layers-head">
            <span className="bc-layers-count">{changed} of {rows.length} change</span>
            <button className="ctrl-btn-meta" onClick={onResetRoles}>Re-guess roles</button>
          </div>

          {rows.map((r) => (
            <LayerCard
              key={r.slot}
              title={r.label}
              meta={r.skip || `${r.changed ? 'will change' : 'identical'}${r.custom ? ' · own texture' : r.fallbackRole ? ` · as ${r.fallbackRole}` : ''}`}
              metaOn={!r.skip && r.changed}
              muted={!!r.skip}
              thumbs={<>
                <TextureThumb data={thumbs?.[r.slot]} label={fileOf(r.fromAlbedo)} title={r.fromAlbedo} />
                <span className="bc-swap-arrow" aria-hidden="true">→</span>
                <TextureThumb data={toThumbs?.[r.slot]} label={fileOf(r.toAlbedo)}
                  title={layerTextures.length ? 'Choose this layer\'s texture' : (r.toAlbedo || '')}
                  active={r.custom}
                  onClick={layerTextures.length ? () => setBrowsing(r.slot) : undefined} />
              </>}
            >
              <Dropdown
                options={roleOptions}
                value={r.role ?? ''}
                onChange={(v) => onSetRole(r.slot, v || null)}
                ariaLabel={`Role for ${r.label}`}
              />
            </LayerCard>
          ))}
        </div>
      </div>

      {row && (
        <TextureLibrary
          textures={layerTextures}
          current={row.toAlbedo || ''}
          title={`${row.label} · ${row.role || 'no role'}`}
          mapFolderPath={mapFolderPath}
          onPick={(t) => onSetTexture(row.slot, t)}
          onClear={row.custom ? () => onSetTexture(row.slot, null) : undefined}
          onClose={() => setBrowsing(null)}
        />
      )}
    </div>
  );
}

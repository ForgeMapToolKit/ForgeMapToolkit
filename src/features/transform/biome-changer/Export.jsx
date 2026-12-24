import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';

/**
 * BiomeChanger · Section 05 — Output.
 *
 * The change list is the contract: every row here is something the patch actually
 * writes, and anything not listed is not touched. If the list is empty the button
 * stays cold — a biome that would change nothing must not report success.
 */
export default function BiomeExport({
  rows, ready, applying, applyMsg,
  newVersion, onNewVersion,
  newPreview, onNewPreview,
  onApply, error, presetLabel, problems, skyboxLeftOut,
}) {
  return (
    <div className="ctrl-col">
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Change List</div>
        <div className="ctrl-content">
          {rows.length === 0 ? (
            <div className="bc-empty">
              Nothing queued. Either the preset is still empty, every channel is off, or the map
              already looks like this preset.
            </div>
          ) : (
            <div className="bc-changes">
              {rows.map(r => (
                <div className="bc-change" key={r.id}>
                  <span className="bc-change-label">{r.label}</span>
                  <span className="bc-change-detail">{r.detail}</span>
                </div>
              ))}
            </div>
          )}

          {problems?.length > 0 && (
            <div className="bc-error">Preset has {problems.length} structural problem(s) — see Biome ▸ Preset.</div>
          )}
          {skyboxLeftOut && (
            <div className="bc-hint">No skybox on this v56 map: the sky is left out.</div>
          )}
          {error && <div className="bc-error">{error}</div>}
        </div>
      </div>

      <OutputChecklist
        ready={ready}
        onCommit={onApply}
        commitLabel={applying ? (applyMsg || 'Applying…') : `Rebuild as ${presetLabel || 'preset'}`}
        commitAriaLabel="Apply the selected biome preset to the map"
        notReadyText={applying ? '●' : 'Not Ready'}
        optionsLabel="Options"
        filesLabel="Apply"
        items={[
          {
            label: 'Create new version',
            sub: newVersion
              ? 'A new versioned folder (e.g. map.v0007) is created — the original is untouched.'
              : 'The existing map folder is overwritten in place. Back up first.',
            checked: newVersion,
            onToggle: () => !applying && onNewVersion(!newVersion),
          },
          {
            label: 'Update map preview',
            sub: newPreview
              ? 'The image the lobby shows is rendered again in the new look.'
              : 'The .scmap keeps the preview it has.',
            checked: newPreview,
            onToggle: () => !applying && onNewPreview(!newPreview),
          },
        ]}
      />
    </div>
  );
}

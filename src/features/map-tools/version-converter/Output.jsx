import React from 'react';
import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';

/**
 * Section 02 — version behaviour and the commit action.
 */
const Output = ({
  canConvert, blocked, running,
  targetVersion, sourceVersion, losses,
  createNewVersion, setCreateNewVersion,
  keepBackup, setKeepBackup,
  onConvert,
}) => (
  <div className="ctrl-col">
    {/* The button can only say so much. When something is in the way, say what it
        is here — the condition that blocks the run is usually set in section 01. */}
    {blocked && (
      <div className="vc-note-inline vc-note-inline--warn">{blocked.text}</div>
    )}

    {!blocked && losses.length > 0 && (
      <div className="vc-note-inline vc-note-inline--warn">
        Converting v{sourceVersion} → v{targetVersion} drops {losses.length === 1 ? 'one block' : `${losses.length} blocks`} the
        older format cannot store. Keep the original — either as a new map version or
        as the .bak beside it — so there is something to go back to.
      </div>
    )}

    <OutputChecklist
      ready={canConvert}
      onCommit={onConvert}
      commitLabel={running ? 'Converting…' : `Convert to v${targetVersion}`}
      commitAriaLabel={`Convert the map to format version ${targetVersion}`}
      notReadyText={running ? '●' : (blocked?.short ?? 'Not Ready')}
      optionsLabel="Version"
      filesLabel="Convert"
      items={[
        {
          label: 'Create new version',
          sub: createNewVersion
            ? 'A new versioned folder (e.g. map.v0007) is created and converted — the original is untouched.'
            : 'The existing map folder is converted in place.',
          checked: createNewVersion,
          onToggle: () => !running && setCreateNewVersion(!createNewVersion),
        },
        // A fresh duplicate already is the copy of the original, so a .bak inside
        // it would be a second one nobody asked for — the option only exists while
        // the conversion is going to overwrite something.
        ...(createNewVersion ? [] : [{
          label: 'Keep a .bak of the original .scmap',
          sub: keepBackup
            ? 'The .scmap is copied to <name>.scmap.vNN.bak before it is rewritten.'
            : 'The .scmap is overwritten with no copy kept. A conversion is not reversible.',
          checked: keepBackup,
          onToggle: () => !running && setKeepBackup(!keepBackup),
        }]),
      ]}
    />
  </div>
);

export default Output;

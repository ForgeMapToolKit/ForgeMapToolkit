import React from 'react';
import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';

/**
 * Section 02 — version behaviour and the commit action.
 */
const Output = ({ canRotate, blocked, running, createNewVersion, setCreateNewVersion, onRotate, angle }) => (
  <div className="ctrl-col">
    {/* The button can only say so much. When something is in the way, say what
        it is here — the condition that blocks the run is set in section 01, and
        without this you would have to go looking for it. */}
    {blocked && (
      <div className="mrot-note mrot-note--warn">{blocked.text}</div>
    )}

    <OutputChecklist
      ready={canRotate}
      onCommit={onRotate}
      commitLabel={running ? 'Rotating…' : `Rotate Map ${angle}°`}
      commitAriaLabel={`Rotate the map ${angle} degrees clockwise`}
      notReadyText={running ? '●' : (blocked?.short ?? 'Not Ready')}
      optionsLabel="Version"
      filesLabel="Rotate"
      items={[
        {
          label: 'Create new version',
          sub: createNewVersion
            ? 'A new versioned folder (e.g. map.v0007) is created — the original is untouched.'
            : 'The existing map folder is overwritten in place. Back up first.',
          checked: createNewVersion,
          onToggle: () => !running && setCreateNewVersion(!createNewVersion),
        },
      ]}
    />
  </div>
);

export default Output;

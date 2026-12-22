import React from 'react';
import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';

export default function WreckageExport({
  isReady, generateFiles,
  generateReadme, setGenerateReadme, exportRawLua, setExportRawLua,
}) {
  return (
    <OutputChecklist
      ready={isReady}
      onCommit={generateFiles}
      commitLabel="Generate Wreckages"
      commitAriaLabel="Generate wreckage files"
      items={[
        { label: 'Generate README file', checked: generateReadme, onToggle: () => setGenerateReadme(!generateReadme) },
        { label: 'Export props.lua (no SCMAP)', checked: exportRawLua, onToggle: () => setExportRawLua(!exportRawLua) },
      ]}
    />
  );
}

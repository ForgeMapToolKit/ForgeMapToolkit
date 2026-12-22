import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';

export default function RockErosionExport({
  isReady, generateFiles, isGenerating, progressText, notes,
  generateReadme, setGenerateReadme, exportRawLua, setExportRawLua,
}) {
  return (
    <OutputChecklist
      ready={isReady}
      onCommit={generateFiles}
      busy={isGenerating}
      busyText={progressText}
      notes={notes}
      commitLabel="Generate Rocks"
      commitAriaLabel="Generate rock erosion files"
      items={[
        { label: 'Generate README file', checked: generateReadme, onToggle: () => setGenerateReadme(!generateReadme) },
        { label: 'Export props.lua (no SCMAP)', checked: exportRawLua, onToggle: () => setExportRawLua(!exportRawLua) },
      ]}
    />
  );
}

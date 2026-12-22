import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';

export default function TreesExport({
  isReady, generateFiles, isGenerating, progressText,
  generateReadme, setGenerateReadme, exportRawLua, setExportRawLua,
}) {
  return (
    <OutputChecklist
      ready={isReady}
      onCommit={generateFiles}
      busy={isGenerating}
      busyText={progressText}
      commitLabel="Generate Props"
      commitAriaLabel="Generate treemap prop files"
      items={[
        { label: 'Generate README file', checked: generateReadme, onToggle: () => setGenerateReadme(!generateReadme) },
        { label: 'Export props.lua (no SCMAP)', checked: exportRawLua, onToggle: () => setExportRawLua(!exportRawLua) },
      ]}
    />
  );
}

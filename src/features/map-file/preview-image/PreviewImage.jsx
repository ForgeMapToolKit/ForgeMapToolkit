import { useState } from 'react';
import '../../../design-system/index.css';
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import TabLayout from '../../../design-system/components/tab-layout/TabLayout';
import './PreviewImage.css';
import { PreviewImageHelp, PreviewImageHelpButton } from './Help.jsx';
import { electronAPI } from '../../../ipc';
import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';
import { previewDataUrl, renderMapPreview, writeMapPreview } from '../../../shared/terrain3d/mapPreview.js';
import { useMapInfo } from '../../../shared/map-logic';
import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';

const RESOLUTIONS = [
  { label: '512 × 512',   w: 512,  h: 512  },
  { label: '1024 × 1024', w: 1024, h: 1024 },
  { label: '2048 × 2048', w: 2048, h: 2048 },
  { label: '4096 × 4096', w: 4096, h: 4096 },
];

const STEPS = [
  { id: 'unpack',  label: 'Unpacking .scmap'                 },
  { id: 'render',  label: 'Rendering the map from above'     },
  { id: 'replace', label: 'Replacing previewImage.dds'       },
  { id: 'pack',    label: 'Repacking .scmap'                 },
];

const PreviewImageTab = ({ settings }) => {
  const [mapName,     setMapName]    = useState(settings?.mapName ?? '');
  const [resolution,  setResolution] = useState(RESOLUTIONS[1]);
  const [status,      setStatus]     = useState('idle');
  const [stepStates,  setStepStates] = useState({});
  const [previewSrc,  setPreviewSrc] = useState(null);
  const [errorMsg,    setErrorMsg]   = useState('');

  const [activeSection, setActiveSection] = useState('configuration');
  const [showHelp,      setShowHelp]      = useState(false);

  const mapsFolder = settings?.mapsFolder ?? '';
  const { mapInfo } = useMapInfo({ mapName, mapsFolderPath: mapsFolder, settings });

  const setStep = (id, state) =>
    setStepStates(prev => ({ ...prev, [id]: state }));

  const handleGenerate = async () => {
    const name = mapName.trim();
    if (!name || !mapsFolder) return;

    const finalName     = finalizeMapName(name);
    const mapFolderPath = `${mapsFolder}\\${finalName}`;

    setStatus('running');
    setStepStates({});
    setPreviewSrc(null);
    setErrorMsg('');

    try {
      setStep('unpack', 'running');
      const found = await electronAPI().invoke('mr-find-scmap', { mapFolder: mapFolderPath });
      if (!found?.success) throw new Error(found?.error || 'No .scmap in the map folder.');
      const { scmapPath } = found;
      const unpackRes = await electronAPI().invoke('scmap-unpack', { scmapPath });
      if (!unpackRes.success) throw new Error(`Unpack failed: ${unpackRes.error}`);
      const unpackFolder = unpackRes.outputFolder;
      setStep('unpack', 'done');

      setStep('render', 'running');
      const image = await renderMapPreview({ mapFolder: mapFolderPath, mapName: finalName, size: resolution.w })
        .catch((e) => { throw new Error(`Render failed: ${e.message}`); });
      setStep('render', 'done');

      setStep('replace', 'running');
      await writeMapPreview(unpackFolder, image);
      setStep('replace', 'done');

      setStep('pack', 'running');
      const packRes = await electronAPI().invoke('scmap-pack', { unpackFolder, scmapPath });
      if (!packRes.success) throw new Error(`Pack failed: ${packRes.error}`);
      setStep('pack', 'done');

      setPreviewSrc(previewDataUrl(image));
      setStatus('done');

    } catch (err) {
      setStepStates(prev => Object.fromEntries(
        Object.entries(prev).map(([id, state]) => [id, state === 'running' ? 'error' : state]),
      ));
      setErrorMsg(err.message);
      setStatus('error');
    }
  };

  const isRunning   = status === 'running';
  const canGenerate = !isRunning && !!mapName.trim() && !!mapsFolder;

  // ── Sections ──────────────────────────────────────────────────────────────────

  const sections = [
    { id: 'configuration', index: '01', label: 'Configuration', desc: 'Set the map name and choose a render resolution.', done: !!mapName.trim() },
    { id: 'output',        index: '02', label: 'Output',        desc: 'Run the render pipeline and generate the preview.', done: status === 'done' },
  ];

  const sectionContent = {
    configuration: (
      <div className="ctrl-col">

        {/* Map Name */}
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Map</div>
          <div className="ctrl-content">
            <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo} disabled={isRunning}
              pathHint={mapName ? `/maps/${finalizeMapName(mapName)}/` : null} />
          </div>
        </div>

        {/* Render resolution */}
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Render Resolution</div>
          <div className="ctrl-content">
            <div className="pi-resolution-grid">
              {RESOLUTIONS.map(r => (
                <button
                  key={r.label}
                  type="button"
                  className={`station pi-res-btn${resolution.w === r.w ? ' active' : ''}`}
                  onClick={() => setResolution(r)}
                  disabled={isRunning}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {resolution.w > 1024 && (
              <div className="pi-warn-box">
                <strong>File size:</strong> the image is stored uncompressed and adds {(resolution.w * resolution.h * 4) / 1048576} MB to the .scmap.
              </div>
            )}

            {!mapsFolder && (
              <div className="ctrl-field" style={{ marginTop: 'var(--space-lg)' }}>
                <p className="field-hint">Maps folder is not configured. Set it under <strong>Settings → Game Paths</strong>.</p>
              </div>
            )}
          </div>
        </div>

      </div>
    ),
    output: (
      <div className="ctrl-col">

        {/* Pipeline */}
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Pipeline</div>
          <div className="ctrl-content">
            <div className="pi-steps">
              {STEPS.map((step, idx) => {
                const state = stepStates[step.id] ?? 'pending';
                return (
                  <div key={step.id} className={`pi-step pi-step--${state}`}>
                    <div className="pi-step-num">
                      {state === 'done'    ? '✓' :
                       state === 'error'   ? '✗' :
                       state === 'running' ? <span className="pi-spinner" /> :
                       idx + 1}
                    </div>
                    <div className="pi-step-label">{step.label}</div>
                  </div>
                );
              })}
            </div>

            {status === 'error' && errorMsg && (
              <div className="pi-error-box">
                <strong>Error:</strong> {errorMsg}
              </div>
            )}
          </div>
        </div>

        {/* Generate */}
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Generate</div>
          <div className="ctrl-content">
            <button
              className="commit-button"
              onClick={handleGenerate}
              disabled={!canGenerate}
            >
              <span className="commit-button-label">{isRunning ? 'Generating…' : 'Generate Preview'}</span>
              <span className="commit-button-status">{canGenerate ? 'Ready' : (isRunning ? '●' : 'Not Ready')}</span>
              <div className="commit-button-bloom" aria-hidden="true" />
              <div className="commit-button-line"  aria-hidden="true" />
            </button>
          </div>
        </div>

      </div>
    ),
  };

  // ── Aside (rendered preview) ─────────────────────────────────────────────────

  const asideSlot = (
    <div className="ctrl-block">
      <div className="mp-subtitle">Preview</div>
      {(status === 'done' || status === 'error') && (
        <div className="mp-view-row">
          {status === 'done'  && <span className="ctrl-badge ctrl-badge--ok">Updated</span>}
          {status === 'error' && <span className="ctrl-badge ctrl-badge--err">Failed</span>}
        </div>
      )}

      <div className="ec-canvas-wrap pi-preview-wrap">
        {previewSrc ? (
          <img src={previewSrc} alt="Generated map preview" className="pi-preview-img" />
        ) : isRunning && <div className="ec-canvas-placeholder">Rendering…</div>}
        {isRunning && (
          <div className="pi-overlay-spinner">
            <div className="pi-big-spinner" />
          </div>
        )}
      </div>

    </div>
  );

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="pi-theme trace-tab">
      <TabLayout
        sections={sections}
        activeSection={activeSection}
        onSelect={setActiveSection}
        navLabel="Preview image navigation"
        asideSlot={asideSlot}
        asideCaption={null}
        asideMirror={null}
      >
        {sectionContent[activeSection]}
      </TabLayout>

      <PreviewImageHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />

      <PreviewImageHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        contextLabel={sections.find(sec => sec.id === activeSection)?.label || ''}
        mapContext={mapName.trim()}
      />
    </div>
  );
};

export default PreviewImageTab;

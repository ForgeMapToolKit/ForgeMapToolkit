import React, { useState, useEffect } from 'react';
import TabLayout         from '../../../design-system/components/tab-layout/TabLayout';
import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import '../../../design-system/index.css';
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import './MapResizer.css';
import { luxuryAlert, luxuryConfirm } from '../../../design-system/components/notifications/notifications';
import { MapResizerHelp, MapResizerHelpButton } from './Help.jsx';
import { usePersistentState, useMapInfo, finalizeMapName } from '../../../shared/map-logic';
import { electronAPI } from '../../../ipc';

// ── Size Options ───────────────────────────────────────────────────────────────

const SIZE_OPTIONS = [
  { value: 128,  label: '128',  km: '2.5 km',  desc: 'Tiny'     },
  { value: 256,  label: '256',  km: '5 km',    desc: 'Small'    },
  { value: 512,  label: '512',  km: '10 km',   desc: 'Standard' },
  { value: 1024, label: '1024', km: '20 km',   desc: 'Large'    },
  { value: 2048, label: '2048', km: '40 km',   desc: 'Huge'     },
  { value: 4096, label: '4096', km: '80 km',   desc: 'Enormous' },
];

// ── SizeButton — uses .station base class for lift/hover/active ────────────────

const SizeButton = ({ option, selected, disabled, isCurrent, onClick }) => (
  <button
    className={[
      'station',
      'mr-size-btn',
      selected  ? 'active'               : '',
      isCurrent ? 'mr-size-btn--current' : '',
    ].filter(Boolean).join(' ')}
    onClick={() => !disabled && onClick(option.value)}
    disabled={disabled}
    title={`${option.label} × ${option.label} — ${option.km}`}
  >
    <span className="mr-size-value">{option.label}</span>
    <span className="mr-size-km">{option.km}</span>
    <span className="mr-size-desc">{isCurrent ? 'current' : option.desc}</span>
  </button>
);

// ── ScaleArrow ─────────────────────────────────────────────────────────────────

const ScaleArrow = ({ fromSize, toSize }) => {
  if (!fromSize || !toSize) return (
    <div className="mr-scale-arrow mr-scale-arrow--neutral">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
    </div>
  );
  const factor = toSize / fromSize;
  const isUp   = factor > 1;
  const isDown = factor < 1;
  const label  = factor === 1 ? '×1' : `×${factor % 1 === 0 ? factor : factor.toFixed(2)}`;
  return (
    <div className={`mr-scale-arrow ${isUp ? 'mr-scale-arrow--up' : isDown ? 'mr-scale-arrow--down' : 'mr-scale-arrow--neutral'}`}>
      <span className="mr-scale-factor">{label}</span>
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
    </div>
  );
};

// ── Component ──────────────────────────────────────────────────────────────────

const MapResizerTab = ({ settings, shared = {}, onSharedChange = () => {} }) => {
  const s = shared;

  // ── Shared State ──────────────────────────────────────────────────────────────

  const [mapName,          setMapName]          = usePersistentState(s, 'mr_mapName', '', onSharedChange);
  const [mapsFolderPath,   setMapsFolderPath]   = usePersistentState(s, 'mr_mapsFolderPath', settings?.mapsFolder ?? '', onSharedChange);
  const [targetSize,       setTargetSize]       = usePersistentState(s, 'mr_targetSize', 512, onSharedChange);
  const [scaleProps,       setScaleProps]       = usePersistentState(s, 'mr_scaleProps', true, onSharedChange);
  const [scaleDecals,      setScaleDecals]      = usePersistentState(s, 'mr_scaleDecals', true, onSharedChange);
  const [scaleMarkers,     setScaleMarkers]     = usePersistentState(s, 'mr_scaleMarkers', true, onSharedChange);
  const [scaleAreas,       setScaleAreas]       = usePersistentState(s, 'mr_scaleAreas', true, onSharedChange);
  const [scaleTextures,    setScaleTextures]    = usePersistentState(s, 'mr_scaleTextures', true, onSharedChange);
  const [scaleSkybox,      setScaleSkybox]      = usePersistentState(s, 'mr_scaleSkybox', true, onSharedChange);
  const [scaleFog,         setScaleFog]         = usePersistentState(s, 'mr_scaleFog', true, onSharedChange);
  const [createNewVersion, setCreateNewVersion] = usePersistentState(s, 'mr_createNewVersion', true, onSharedChange);

  // ── Settings Sync ─────────────────────────────────────────────────────────────

  useEffect(() => {
    if (settings?.mapsFolder) setMapsFolderPath(settings.mapsFolder);
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Local UI State ────────────────────────────────────────────────────────────

  const [running,         setRunning]         = useState(false);
  const [activeSection,   setActiveSection]   = useState('configuration');
  const [showHelp,        setShowHelp]        = useState(false);

  // ── Auto-read map info ────────────────────────────────────────────────────────

  const { mapInfo: fetchedMapInfo } = useMapInfo({ mapName, mapsFolderPath, settings });

  // Optimistic override so the UI reflects the new size right after an
  // in-place resize, without waiting for a mapName/folder change to
  // re-trigger useMapInfo's fetch. Cleared whenever the target map changes.
  const [resizedTo, setResizedTo] = useState(null);
  useEffect(() => { setResizedTo(null); }, [mapName, mapsFolderPath, settings?.mapsFolder]);
  const mapInfo = fetchedMapInfo?.ok && resizedTo != null
    ? { ...fetchedMapInfo, mapSize: resizedTo }
    : fetchedMapInfo;

  // ── Computed ──────────────────────────────────────────────────────────────────

  const factor    = mapInfo?.ok ? targetSize / mapInfo.mapSize : null;
  const sameSize  = factor === 1;
  // A few shipped maps are rectangular (Balmy 512×256, adaptive_islet 2048×1024).
  // Every pass in the resizer scales both axes by one factor and the target sizes
  // are all square, so such a map would be squashed rather than resized. The main
  // process refuses it either way — this just says so before the user commits.
  const nonSquare = mapInfo?.ok && mapInfo.square === false;
  const canResize = mapInfo?.ok && !running && !sameSize && !nonSquare;

  // ── Resize Handler ────────────────────────────────────────────────────────────

  const handleResize = async () => {
    if (!mapInfo?.ok) return;
    const folder    = (mapsFolderPath || settings?.mapsFolder || '').trim();
    const mapFolder = folder + '\\' + finalizeMapName(mapName);
    const fromSize  = mapInfo.mapSize;
    const f = targetSize / fromSize;

    const confirmed = await luxuryConfirm({
      title:        'Resize Map',
      message:      createNewVersion
        ? `Resize "${mapName}" from ${fromSize} → ${targetSize}?\n\nA new map version will be created. The original folder is untouched.`
        : `Resize "${mapName}" from ${fromSize} → ${targetSize}?\n\nThis overwrites .scmap and Lua files in place. Back up first.`,
      type:         'warning',
      confirmLabel: 'Resize',
    });
    if (!confirmed) return;

    setRunning(true);

    try {
      let activeMapFolder = mapFolder;
      let newVersionName  = null;

      if (createNewVersion) {
        const dupRes = await electronAPI().invoke('mr-duplicate-map-version', { mapFolder });
        if (!dupRes.success) throw new Error(dupRes.error);
        activeMapFolder = dupRes.newMapFolder;
        newVersionName  = dupRes.newVersionName;
      }

      const findRes = await electronAPI().invoke('mr-find-scmap', { mapFolder: activeMapFolder });
      if (!findRes.success) throw new Error(findRes.error);

      const unpackRes = await electronAPI().invoke('scmap-unpack', { scmapPath: findRes.scmapPath });
      if (!unpackRes.success) throw new Error(unpackRes.error);

      const scaleRes = await electronAPI().invoke('mr-scale-scmap', {
        unpackFolder: unpackRes.outputFolder,
        fromSize, toSize: targetSize, factor: f,
        scaleProps, scaleDecals, scaleTextures, scaleSkybox, scaleFog,
      });
      if (!scaleRes.success) throw new Error(scaleRes.error);

      const packRes = await electronAPI().invoke('scmap-pack', {
        unpackFolder: unpackRes.outputFolder,
        scmapPath: findRes.scmapPath,
      });
      if (!packRes.success) throw new Error(packRes.error);

      const saveRes = await electronAPI().invoke('mr-scale-save-lua', {
        mapFolder: activeMapFolder, factor: f, toSize: targetSize, scaleMarkers, scaleAreas,
      });
      if (!saveRes.success) throw new Error(saveRes.error);

      const scenRes = await electronAPI().invoke('mr-update-scenario-lua', {
        mapFolder: activeMapFolder, toSize: targetSize, factor: f,
      });
      if (!scenRes.success) throw new Error(scenRes.error);

      setResizedTo(targetSize);

      if (newVersionName) {
        setMapName(newVersionName);
      }

      await luxuryAlert({
        title:   'Resize Complete',
        message: newVersionName
          ? `"${newVersionName}" created and resized to ${targetSize} × ${targetSize} (${SIZE_OPTIONS.find(o => o.value === targetSize)?.km ?? ''}).`
          : `"${mapName}" resized to ${targetSize} × ${targetSize} (${SIZE_OPTIONS.find(o => o.value === targetSize)?.km ?? ''}).`,
        type:    'success',
      });

    } catch (err) {
      await luxuryAlert({ title: 'Resize Failed', message: err.message, type: 'error' });
    } finally {
      setRunning(false);
    }
  };

  // ── Scale option groups ───────────────────────────────────────────────────────

  const SCALE_GROUPS = [
    {
      group: 'SCMAP',
      items: [
        { key: 'props',    val: scaleProps,    set: setScaleProps,    label: 'Scale Props',                 hint: 'Moves all scmap prop X/Z positions by the scale factor.' },
        { key: 'decals',   val: scaleDecals,   set: setScaleDecals,   label: 'Scale Decals',                hint: 'Moves and resizes all decal positions and scale values.' },
        { key: 'textures', val: scaleTextures, set: setScaleTextures, label: 'Scale Terrain Tex / Normals', hint: 'Scales tile sizes of normals[] and textures[] in data.lua. scale=0 preserved; mapinfo/mapnormal forced to toSize+1.' },
      ],
    },
    {
      group: 'LUA',
      items: [
        { key: 'markers',  val: scaleMarkers,  set: setScaleMarkers,  label: 'Scale Markers',               hint: 'Scales VECTOR3 positions (spawn, mex, hydro…) in save.lua.' },
        { key: 'areas',    val: scaleAreas,    set: setScaleAreas,    label: 'Scale Areas',                 hint: 'Scales all RECTANGLE coordinates in save.lua.' },
      ],
    },
    {
      group: 'SKYBOX / FOG',
      items: [
        { key: 'skybox',   val: scaleSkybox,   set: setScaleSkybox,   label: 'Scale Skybox',                hint: 'Dome scale (size × 2.288), position (size/2), horizonHeight / zenithHeight × factor, cirrus freq ÷ factor, cirrus speed × factor.' },
        { key: 'fog',      val: scaleFog,      set: setScaleFog,      label: 'Scale Fog of War',            hint: 'Multiplies fogStart and fogEnd in data.lua by the scale factor. E.g. fogEnd 150 on a ×4 resize → 600.' },
      ],
    },
  ];

  // ── Aside (scale layer toggles, grouped) ─────────────────────────────────────

  const asideSlot = (
    <>
      {SCALE_GROUPS.map(({ group, items }) => (
        <div className="ctrl-block" key={group}>
          <div className="mp-subtitle">{group}</div>
          {items.map(({ key, val, set, label, hint }) => (
            <button
              key={key}
              type="button"
              className={`ctrl-toggle-row${val ? ' on' : ''}`}
              role="switch"
              aria-checked={val}
              onClick={() => !running && set(!val)}
            >
              <span className="ctrl-toggle"><span className="ctrl-toggle-pole" /></span>
              <span className="ctrl-toggle-text">
                <span className="ctrl-toggle-label">{label}</span>
                <span className="ctrl-toggle-sub">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      ))}
    </>
  );

  // ── Sections ──────────────────────────────────────────────────────────────────

  const sections = [
    {
      id:    'configuration',
      index: '01',
      label: 'Configuration',
      desc:  'Select the map and choose a target size.',
      done:  !!mapInfo?.ok,
    },
    {
      id:    'output',
      index: '02',
      label: 'Output',
      desc:  'Set the version behaviour and resize the map.',
      done:  canResize,
    },
  ];

  const sectionContent = {
    configuration: (
      <div className="ctrl-col">

        {/* Map Name */}
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Map</div>
          <div className="ctrl-content">
            <div className="ctrl-field">
              <div className="ctrl-label">Map Name</div>
              <input
                className="ctrl-input"
                value={mapName}
                onChange={e => setMapName(e.target.value)}
                placeholder="Hades_Dust.v0002"
                disabled={running}
              />
            </div>
          </div>
        </div>

        {/* Target size */}
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Target Size</div>
          <div className="ctrl-content">
            <div className="mr-size-grid">
              {SIZE_OPTIONS.map(opt => (
                <SizeButton
                  key={opt.value}
                  option={opt}
                  selected={targetSize === opt.value}
                  isCurrent={mapInfo?.ok && mapInfo.mapSize === opt.value}
                  disabled={running || (mapInfo?.ok && mapInfo.mapSize === opt.value)}
                  onClick={setTargetSize}
                />
              ))}
            </div>

            {nonSquare && (
              <div className="mr-same-size-warning">
                This map is {mapInfo.width}×{mapInfo.height}, not square. The resizer
                scales both axes by one factor, so it would distort the terrain
                rather than resize it.
              </div>
            )}

            {sameSize && mapInfo?.ok && !nonSquare && (
              <div className="mr-same-size-warning">
                Target equals current size — choose a different size.
              </div>
            )}

            {/* Size preview — current → target */}
            <div className="mr-size-preview">
              <div className="mr-size-preview-side">
                <span className="mr-size-preview-label">Current</span>
                <span className="mr-size-preview-value">{mapInfo?.ok ? mapInfo.mapSize : '—'}</span>
                {mapInfo?.ok && <span className="mr-size-preview-km">{mapInfo.km}</span>}
              </div>
              <ScaleArrow fromSize={mapInfo?.ok ? mapInfo.mapSize : null} toSize={targetSize} />
              <div className="mr-size-preview-side">
                <span className="mr-size-preview-label">Target</span>
                <span className="mr-size-preview-value">{targetSize}</span>
                <span className="mr-size-preview-km">{SIZE_OPTIONS.find(o => o.value === targetSize)?.km ?? ''}</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    ),
    output: (
      <div className="ctrl-col">
        <OutputChecklist
          ready={canResize}
          onCommit={handleResize}
          commitLabel={running ? 'Resizing…' : 'Resize Map'}
          commitAriaLabel="Resize the map to the selected target size"
          notReadyText={running ? '●' : 'Not Ready'}
          optionsLabel="Version"
          filesLabel="Resize"
          items={[
            {
              label:    'Create new version',
              sub:      createNewVersion
                ? 'A new versioned folder (e.g. map.v0007) is created — original is untouched.'
                : 'The existing map folder is overwritten in place. Back up first.',
              checked:  createNewVersion,
              onToggle: () => !running && setCreateNewVersion(!createNewVersion),
            },
          ]}
        />
      </div>
    ),
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="map-resizer-tab trace-tab">
      <TabLayout
        sections={sections}
        activeSection={activeSection}
        onSelect={setActiveSection}
        navLabel="Map resizer navigation"
        asideSlot={asideSlot}
        asideCaption={null}
        asideMirror={null}
      >
        {sectionContent[activeSection]}
      </TabLayout>

      {/* ── Help ── */}
      <MapResizerHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />

      <MapResizerHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        contextLabel={sections.find(sec => sec.id === activeSection)?.label || ''}
        mapContext={mapName}
      />
    </div>
  );
};

export default MapResizerTab;

import { useState, useEffect } from 'react';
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
import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
import Switch from '../../../design-system/components/switch/Switch.jsx';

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

// "512", or "512 × 256" for a rectangular map.
const sizeText = (w, h) => (w === h ? String(w) : `${w} × ${h}`);
const kmText = (w, h) => (w === h ? '' : `${+(w / 51.2).toFixed(1)} × ${+(h / 51.2).toFixed(1)} km`);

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
    ? { ...fetchedMapInfo, mapSize: resizedTo.width, ...resizedTo }
    : fetchedMapInfo;

  // ── Computed ──────────────────────────────────────────────────────────────────

  // The size is the longer side. A few shipped maps are rectangular (Balmy
  // 512×256, adaptive_islet 2048×1024): their other side follows by the same
  // factor, and so does the playable area.
  const mapW      = mapInfo?.ok ? (mapInfo.width  ?? mapInfo.mapSize) : null;
  const mapH      = mapInfo?.ok ? (mapInfo.height ?? mapInfo.mapSize) : null;
  const fromSize  = mapInfo?.ok ? Math.max(mapW, mapH) : null;
  const factor    = mapInfo?.ok ? targetSize / fromSize : null;
  const targetW   = mapInfo?.ok ? mapW * factor : targetSize;
  const targetH   = mapInfo?.ok ? mapH * factor : targetSize;
  const targetKm  = kmText(targetW, targetH) || (SIZE_OPTIONS.find(o => o.value === targetSize)?.km ?? '');
  const sameSize  = factor === 1;
  // The main process refuses a side under 128 too; this says so beforehand.
  const tooNarrow = mapInfo?.ok && Math.min(targetW, targetH) < 128;
  const canResize = mapInfo?.ok && !running && !sameSize && !tooNarrow;

  // ── Resize Handler ────────────────────────────────────────────────────────────

  const handleResize = async () => {
    if (!mapInfo?.ok) return;
    const folder    = (mapsFolderPath || settings?.mapsFolder || '').trim();
    const mapFolder = folder + '\\' + finalizeMapName(mapName);
    const f = factor;
    const change = `${sizeText(mapW, mapH)} → ${sizeText(targetW, targetH)}`;

    const confirmed = await luxuryConfirm({
      title:        'Resize Map',
      message:      createNewVersion
        ? `Resize "${mapName}" from ${change}?\n\nA new map version will be created. The original folder is untouched.`
        : `Resize "${mapName}" from ${change}?\n\nThis overwrites .scmap and Lua files in place. Back up first.`,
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
        mapFolder: activeMapFolder, width: scaleRes.width, height: scaleRes.height, factor: f,
      });
      if (!scenRes.success) throw new Error(scenRes.error);

      setResizedTo({ width: targetW, height: targetH });

      if (newVersionName) {
        setMapName(newVersionName);
      }

      await luxuryAlert({
        title:   'Resize Complete',
        message: newVersionName
          ? `"${newVersionName}" created and resized to ${targetW} × ${targetH} (${targetKm}).`
          : `"${mapName}" resized to ${targetW} × ${targetH} (${targetKm}).`,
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
            <Switch key={key} value={val} onChange={set} disabled={running} label={label} sublabel={hint} />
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
            <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo} disabled={running}
              pathHint={mapName ? `/maps/${finalizeMapName(mapName)}/` : null} />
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
                  isCurrent={fromSize === opt.value}
                  disabled={running || fromSize === opt.value}
                  onClick={setTargetSize}
                />
              ))}
            </div>

            {tooNarrow && !sameSize && (
              <div className="mr-same-size-warning">
                This map would be {targetW} × {targetH}. A side cannot be shorter than
                128 — choose a larger size.
              </div>
            )}

            {sameSize && mapInfo?.ok && (
              <div className="mr-same-size-warning">
                Target equals current size — choose a different size.
              </div>
            )}

            {/* Size preview — current → target */}
            <div className="mr-size-preview">
              <div className="mr-size-preview-side">
                <span className="mr-size-preview-label">Current</span>
                <span className="mr-size-preview-value">{mapInfo?.ok ? sizeText(mapW, mapH) : '—'}</span>
                {mapInfo?.ok && <span className="mr-size-preview-km">{kmText(mapW, mapH) || mapInfo.km}</span>}
              </div>
              <ScaleArrow fromSize={fromSize} toSize={targetSize} />
              <div className="mr-size-preview-side">
                <span className="mr-size-preview-label">Target</span>
                <span className="mr-size-preview-value">{sizeText(targetW, targetH)}</span>
                <span className="mr-size-preview-km">{targetKm}</span>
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

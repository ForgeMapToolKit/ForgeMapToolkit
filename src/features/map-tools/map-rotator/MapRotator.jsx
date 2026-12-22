import React, { useState, useEffect } from 'react';
import TabLayout from '../../../design-system/components/tab-layout/TabLayout';
import '../../../design-system/index.css';
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import './MapRotator.css';
import { luxuryAlert, luxuryConfirm } from '../../../design-system/components/notifications/notifications';
import { usePersistentState, useMapInfo, useScmapPreview, finalizeMapName } from '../../../shared/map-logic';
import { RotatorHelp, RotatorHelpButton } from './Help.jsx';
import RotatorConfiguration from './Configuration.jsx';
import RotatorOutput from './Output.jsx';
import { normalizeAngle, isQuarterTurn } from './angles.js';
import { electronAPI } from '../../../ipc';

// ── Layer toggle groups ───────────────────────────────────────────────────────
// Built from the current state inside the component so the aside stays a pure
// projection of it.

const MapRotatorTab = ({ settings, shared = {}, onSharedChange = () => {} }) => {
  const s = shared;

  // ── Shared State ────────────────────────────────────────────────────────────

  const [mapName,          setMapName]          = usePersistentState(s, 'mrot_mapName', '', onSharedChange);
  const [mapsFolderPath,   setMapsFolderPath]   = usePersistentState(s, 'mrot_mapsFolderPath', settings?.mapsFolder ?? '', onSharedChange);
  const [angle,            setAngle]            = usePersistentState(s, 'mrot_angle', 90, onSharedChange);
  const [rotateTerrain,    setRotateTerrain]    = usePersistentState(s, 'mrot_rotateTerrain', true, onSharedChange);
  const [rotateProps,      setRotateProps]      = usePersistentState(s, 'mrot_rotateProps', true, onSharedChange);
  const [rotateDecals,     setRotateDecals]     = usePersistentState(s, 'mrot_rotateDecals', true, onSharedChange);
  const [rotateWater,      setRotateWater]      = usePersistentState(s, 'mrot_rotateWater', true, onSharedChange);
  const [patchScripts,     setPatchScripts]     = usePersistentState(s, 'mrot_patchScripts', true, onSharedChange);
  const [rotateMarkers,    setRotateMarkers]    = usePersistentState(s, 'mrot_rotateMarkers', true, onSharedChange);
  const [rotateUnits,      setRotateUnits]      = usePersistentState(s, 'mrot_rotateUnits', true, onSharedChange);
  const [rotateAreas,      setRotateAreas]      = usePersistentState(s, 'mrot_rotateAreas', true, onSharedChange);
  const [rotateSun,        setRotateSun]        = usePersistentState(s, 'mrot_rotateSun', false, onSharedChange);
  const [createNewVersion, setCreateNewVersion] = usePersistentState(s, 'mrot_createNewVersion', true, onSharedChange);
  const [workspaceTarget,  setWorkspaceTarget]  = usePersistentState(s, 'mrot_workspaceTarget', 'version', onSharedChange);

  // ── Settings Sync ───────────────────────────────────────────────────────────

  useEffect(() => {
    if (settings?.mapsFolder) setMapsFolderPath(settings.mapsFolder);
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Local UI State ──────────────────────────────────────────────────────────

  const [running,       setRunning]       = useState(false);
  const [preparing,     setPreparing]     = useState(false);
  const [activeSection, setActiveSection] = useState('configuration');
  const [showHelp,      setShowHelp]      = useState(false);
  // The angle input is edited as text so a half-typed "-" or "" doesn't
  // collapse to 0 mid-keystroke; it commits on blur/Enter.
  const [angleDraft,    setAngleDraft]    = useState(String(angle));
  useEffect(() => { setAngleDraft(String(angle)); }, [angle]);

  // ── Auto-read map info ──────────────────────────────────────────────────────

  const { mapInfo } = useMapInfo({ mapName, mapsFolderPath, settings });
  // The map's own preview image, turned in the dial before anything is written.
  const { previewImageData } = useScmapPreview({ mapName, mapsFolderPath, settings });

  // ── Source .scmap check ─────────────────────────────────────────────────────
  // useMapInfo only reads save.lua, so a map whose .scmap is one of FAF's co-op
  // placeholders still reports ok. Resolve the .scmap here as well, so the tab
  // can say up front that there is nothing to rotate instead of failing after a
  // new map version has already been copied.

  const [scmapError,   setScmapError]   = useState(null);
  const [canPrepare,   setCanPrepare]   = useState(false);
  const [scenarioSize, setScenarioSize] = useState(null);

  useEffect(() => {
    const name   = (mapName || '').trim();
    const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
    if (!name || !folder) { setScmapError(null); setScenarioSize(null); return; }
    let cancelled = false;
    const mapFolderPath = folder + '\\' + finalizeMapName(name);

    electronAPI()
      .invoke('mr-find-scmap', { mapFolder: mapFolderPath })
      .then(res => {
        if (cancelled) return;
        setScmapError(res?.success ? null : (res?.error || null));
        setCanPrepare(!res?.success && !!res?.notMap);
      })
      .catch(() => { if (!cancelled) { setScmapError(null); setCanPrepare(false); } });

    // read-map-info derives the size from the first RECTANGLE in _save.lua, which
    // holds only on maps whose sole area is the playable one. Campaign and co-op
    // missions carry a dozen named mission areas, so that first rectangle is an
    // arbitrary one and the size comes out wrong — 742 instead of 1024 on Fort
    // Clarke. scenario.lua states the size outright, so it is the source here:
    // rotating about a centre derived from the wrong size ruins the map.
    electronAPI()
      .invoke('read-scenario-size', { mapFolderPath })
      .then(res => { if (!cancelled) setScenarioSize(res?.success ? res.width : null); })
      .catch(() => { if (!cancelled) setScenarioSize(null); });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapName, mapsFolderPath, settings?.mapsFolder]);

  // ── Computed ────────────────────────────────────────────────────────────────

  const normAngle = normalizeAngle(angle);
  const quarter   = isQuarterTurn(normAngle);
  const mapReady  = !!mapInfo?.ok && !scmapError;
  const mapSize   = scenarioSize ?? mapInfo?.mapSize;

  // A mission whose .scmap is a placeholder is still rotatable — not in place,
  // but in a working copy. Rotating is what the tab is for, so that copy is part
  // of the run rather than a chore to complete first.
  const needsWorkspace = !!scmapError && canPrepare;

  // Why the commit is blocked, in words, next to the button that is blocked.
  // A bare "Not Ready" in section 02 whose reason exists only in section 01
  // leaves you with no way to find out what is wrong from where you stand.
  const blocked =
    running || preparing ? null
  : !mapName.trim()  ? { short: 'No Map',
                         text: 'Enter a map name in section 01.' }
  : !mapInfo?.ok     ? { short: 'No Map',
                         text: `No map folder or _save.lua found for "${mapName}". Check the name in section 01.` }
  : scmapError && !needsWorkspace
                     ? { short: 'No Terrain', text: scmapError }
  : normAngle === 0  ? { short: 'No Angle',
                         text: '0° is not a rotation — pick an angle in section 01.' }
  : null;

  const canRotate = (mapReady || needsWorkspace) && !running && !preparing && normAngle !== 0;

  // ── Working Copy ────────────────────────────────────────────────────────────
  // A co-op mission has no terrain of its own: it plays on a campaign map shared
  // with every other mission that names it, so neither that .scmap nor the `map =`
  // line pointing at it may be touched. The work therefore happens in a copy —
  // the whole mission folder with everything in it, and the campaign terrain
  // dropped in where the placeholder was. Original mission folder and campaign
  // map are both left exactly as they were. Inside the copy one line changes —
  // `map =` moves from the campaign file to the copy's own terrain, without which
  // the copy would still play on terrain it does not own and editing it would
  // change nothing.
  //
  // The caller does the confirming; this only builds. Returns
  // { workFolder, workName, swap }, or null having already said why not.

  const workspaceBase = () => finalizeMapName(mapName).split('\\').pop();

  const workspaceNote = () =>
    `"${workspaceBase()}" has no terrain of its own — it plays on campaign terrain shared ` +
    `with every other mission that names it, which must not be edited.\n\n` +
    (workspaceTarget === 'version'
      ? 'A working copy is made at the next free version beside the original'
      : String.raw`A working copy is made under maps\coop\, out of the client's map list`) +
    `: the whole mission folder, with the campaign terrain in place of the placeholder, and ` +
    `its scenario pointed at that copy so edits to it actually take effect.\n\nThe campaign ` +
    `map and the original mission folder are not modified.`;

  const createWorkspace = async () => {
    const folder    = (mapsFolderPath || settings?.mapsFolder || '').trim();
    const mapFolder = folder + '\\' + finalizeMapName(mapName);
    const base      = workspaceBase();

    try {
      let workFolder, workName;

      if (workspaceTarget === 'version') {
        const dup = await electronAPI().invoke('mr-duplicate-map-version', { mapFolder });
        if (!dup.success) throw new Error(dup.error);
        workFolder = dup.newMapFolder;
        workName   = dup.newVersionName;
      } else {
        workName   = 'coop\\' + base;
        workFolder = folder + '\\' + workName;
        const copied = await electronAPI().invoke('mr-copy-map-folder', {
          srcFolder: mapFolder, destFolder: workFolder,
        });
        if (!copied.success) throw new Error(copied.error);
      }

      const swap = await electronAPI().invoke('mr-swap-placeholder-scmap', { mapFolder: workFolder });
      if (!swap.success) throw new Error(swap.error);

      // A mission folder that ships a checksums.md5 describes its own files in it.
      // The copy's terrain and scenario are not the ones listed there any more, so
      // the manifest is rewritten to match. A map without one does not get one.
      await electronAPI().invoke('mr-refresh-checksums', { mapFolder: workFolder });

      return { workFolder, workName, swap };
    } catch (err) {
      await luxuryAlert({ title: 'Could Not Create Working Copy', message: err.message, type: 'error' });
      return null;
    }
  };

  // Building the copy without rotating, for when the next step is another tab.
  const handlePrepare = async () => {
    const confirmed = await luxuryConfirm({
      title:        'Create Working Copy',
      message:      workspaceNote(),
      type:         'warning',
      confirmLabel: 'Create Copy',
    });
    if (!confirmed) return;

    setPreparing(true);
    const ws = await createWorkspace();
    setPreparing(false);
    if (!ws) return;

    setMapName(ws.workName);
    await luxuryAlert({
      title:   'Working Copy Ready',
      message: `"${ws.workName}" now holds the terrain from ${ws.swap.vfsPath} ` +
               `(${(ws.swap.bytes / 1048576).toFixed(1)} MB) and opens like any other map.\n\n` +
               `Its scenario now reads ${ws.swap.mapLine}, so this copy plays on its own terrain ` +
               `and what you edit here is what it loads. The campaign map and the original ` +
               `mission folder are untouched.`,
      type:    'success',
    });
  };

  // ── Rotate Handler ──────────────────────────────────────────────────────────

  const handleRotate = async () => {
    if (!mapInfo?.ok || normAngle === 0) return;
    const folder    = (mapsFolderPath || settings?.mapsFolder || '').trim();
    const mapFolder = folder + '\\' + finalizeMapName(mapName);
    const size      = mapSize;

    // Re-checked rather than trusted from the effect above: the first thing this
    // handler does is copy a folder, and anything that fails after that point
    // leaves an orphan behind. A placeholder is not a failure here — that is the
    // case the working copy exists for.
    const preflight = await electronAPI().invoke('mr-find-scmap', { mapFolder });
    if (!preflight.success && !preflight.notMap) {
      setScmapError(preflight.error);
      await luxuryAlert({ title: 'Cannot Rotate', message: preflight.error, type: 'error' });
      return;
    }

    const lossNote = quarter
      ? 'This is a quarter turn — nothing is resampled and nothing is clipped.'
      : `This is not a quarter turn: every raster is resampled and the map's corners are clipped.`;

    const confirmed = await luxuryConfirm({
      title:   needsWorkspace ? 'Rotate in a Working Copy' : 'Rotate Map',
      message: (needsWorkspace
        ? `${workspaceNote()}\n\nThat copy is then rotated ${normAngle}° clockwise.`
        : createNewVersion
          ? `Rotate "${mapName}" by ${normAngle}° clockwise?\n\nA new map version will be created. The original folder is untouched.`
          : `Rotate "${mapName}" by ${normAngle}° clockwise?\n\nThis overwrites .scmap and Lua files in place. Back up first.`)
        + `\n\n${lossNote}`,
      type:         quarter ? 'warning' : 'error',
      confirmLabel: 'Rotate',
    });
    if (!confirmed) return;

    setRunning(true);

    try {
      let activeMapFolder = mapFolder;
      let newVersionName  = null;

      if (needsWorkspace) {
        // The working copy is already a folder of its own, so the version
        // duplication below would only make a second, redundant one.
        const ws = await createWorkspace();
        if (!ws) return;
        activeMapFolder = ws.workFolder;
        newVersionName  = ws.workName;
      } else if (createNewVersion) {
        const dupRes = await electronAPI().invoke('mr-duplicate-map-version', { mapFolder });
        if (!dupRes.success) throw new Error(dupRes.error);
        activeMapFolder = dupRes.newMapFolder;
        newVersionName  = dupRes.newVersionName;
      }

      const findRes = await electronAPI().invoke('mr-find-scmap', { mapFolder: activeMapFolder });
      if (!findRes.success) throw new Error(findRes.error);

      const unpackRes = await electronAPI().invoke('scmap-unpack', { scmapPath: findRes.scmapPath });
      if (!unpackRes.success) throw new Error(unpackRes.error);

      const rotRes = await electronAPI().invoke('mrot-rotate-scmap', {
        unpackFolder: unpackRes.outputFolder,
        size, angle: normAngle,
        rotateProps, rotateDecals, rotateWater, rotateTerrain, rotateSun, patchScripts,
      });
      if (!rotRes.success) throw new Error(rotRes.error);

      const packRes = await electronAPI().invoke('scmap-pack', {
        unpackFolder: unpackRes.outputFolder,
        scmapPath: findRes.scmapPath,
      });
      if (!packRes.success) throw new Error(packRes.error);

      const saveRes = await electronAPI().invoke('mrot-rotate-save-lua', {
        mapFolder: activeMapFolder, size, angle: normAngle,
        rotateMarkers, rotateUnits, rotateAreas,
      });
      if (!saveRes.success) throw new Error(saveRes.error);

      // The .scmap and the save.lua just changed; bring the manifest back in step.
      await electronAPI().invoke('mr-refresh-checksums', { mapFolder: activeMapFolder });

      if (newVersionName) setMapName(newVersionName);

      const target  = newVersionName || mapName;
      const skipped = rotRes.ddsSkipped?.length
        ? `\n\nLeft unrotated — a compressed texture can only be turned by a quarter ` +
          `turn: ${rotRes.ddsSkipped.join(', ')}.`
        : '';

      // Only report what the map actually has. Listing "0 props, 0 decals,
      // 0 wave generators" first reads as "nothing happened" on a map that has
      // none of those — which is most terrain-only maps.
      const n = (count, noun, plural) =>
        `${count} ${count === 1 ? noun : (plural || noun + 's')}`;

      const moved = [
        [rotRes.props,          'prop'],
        [rotRes.decals,         'decal'],
        [rotRes.waveGenerators, 'wave generator'],
        [saveRes.markers,       'marker'],
        [saveRes.units,         'unit'],
        [saveRes.areas,         'area'],
      ].filter(([c]) => c > 0).map(([c, noun]) => n(c, noun));

      const movedLine = moved.length
        ? `${moved.join(', ')} moved.`
        : 'This map carries no props, decals, markers or areas — only terrain to turn.';

      const layerLine = `${n(rotRes.rasters?.length ?? 0, 'raster layer')} and ` +
                        `${n(rotRes.ddsRotated?.length ?? 0, 'texture')} turned.`;

      await luxuryAlert({
        title:   'Rotation Complete',
        message: `"${target}" rotated ${normAngle}° clockwise.\n\n` +
                 `${layerLine} ${movedLine}` +
                 skipped +
                 `\n\nThe normal map was turned with the terrain, but its encoded ` +
                 `vectors still face the old direction — re-save the map once in the ` +
                 `FA editor to regenerate them.` +
                 `\n\nThe minimap inside the .scmap (previewImage.dds) was turned with the ` +
                 `terrain. The two preview files beside it in the folder — <Map>.dds and ` +
                 `<Map>.small.png, which are what the FAF client shows in its map list — were ` +
                 `not, and nothing in this toolkit writes them. Until they are replaced by ` +
                 `hand, the client goes on showing the map the way it looked before.`,
        type:    'success',
      });

    } catch (err) {
      await luxuryAlert({ title: 'Rotation Failed', message: err.message, type: 'error' });
    } finally {
      setRunning(false);
    }
  };

  // ── Layer toggles ───────────────────────────────────────────────────────────

  const TOGGLE_GROUPS = [
    {
      group: 'SCMAP',
      items: [
        { key: 'terrain', val: rotateTerrain, set: setRotateTerrain, label: 'Rotate Terrain',
          hint: 'Heightmap, terrain types, texture masks, water masks, normal map and the minimap preview.' },
        { key: 'props',   val: rotateProps,   set: setRotateProps,   label: 'Rotate Props',
          hint: 'Moves every prop about the map centre and turns its rotation matrix with it.' },
        { key: 'decals',  val: rotateDecals,  set: setRotateDecals,  label: 'Rotate Decals',
          hint: 'Moves decal positions and adds the turn to their heading. Decal scale is untouched.' },
        { key: 'water',   val: rotateWater,   set: setRotateWater,   label: 'Rotate Water & Waves',
          hint: 'Wave generator positions, headings and velocities, plus the four wave-texture scroll directions.' },
        { key: 'scripts', val: patchScripts,  set: setPatchScripts,  label: 'Patch Prop Scripts',
          hint: 'Rewrites CreateUnitHPR / CreatePropHPR coordinates and headings in each prop\'s _script.lua. Needs Rotate Props.' },
      ],
    },
    {
      group: 'SAVE.LUA',
      items: [
        { key: 'markers', val: rotateMarkers, set: setRotateMarkers, label: 'Rotate Markers',
          hint: 'Spawns, mass, hydro and every other marker — position snapped back onto the half-grid, orientation turned.' },
        { key: 'units',   val: rotateUnits,   set: setRotateUnits,   label: 'Rotate Units',
          hint: 'Pre-placed units and civilians: Position and Orientation.' },
        { key: 'areas',   val: rotateAreas,   set: setRotateAreas,   label: 'Rotate Areas',
          hint: 'Rectangles have no orientation, so a turned one is stored as the bounding box of its rotated corners — exact on a quarter turn, wider on anything else.' },
      ],
    },
    {
      group: 'LIGHTING',
      items: [
        { key: 'sun', val: rotateSun, set: setRotateSun, label: 'Rotate Sun Direction',
          hint: 'Off keeps the sun where it is, so shadows stay consistent with the skybox — which this tool never turns. On preserves the map\'s authored light-and-shadow look instead.' },
      ],
    },
  ];

  const asideSlot = (
    <>
      {TOGGLE_GROUPS.map(({ group, items }) => (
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

  // ── Sections ────────────────────────────────────────────────────────────────

  const sections = [
    {
      id: 'configuration', index: '01', label: 'Configuration',
      desc: 'Select the map and choose how far to turn it.',
      done: (mapReady || needsWorkspace) && normAngle !== 0,
    },
    {
      id: 'output', index: '02', label: 'Output',
      desc: 'Set the version behaviour and rotate the map.',
      done: canRotate,
    },
  ];

  const sectionContent = {
    configuration: (
      <RotatorConfiguration
        mapName={mapName} setMapName={setMapName}
        angle={normAngle} setAngle={setAngle}
        angleDraft={angleDraft} setAngleDraft={setAngleDraft}
        mapInfo={mapInfo} mapSize={mapSize} scmapError={scmapError} running={running}
        canPrepare={canPrepare} preparing={preparing} onPrepare={handlePrepare}
        workspaceTarget={workspaceTarget} setWorkspaceTarget={setWorkspaceTarget}
        previewImage={previewImageData}
      />
    ),
    output: (
      <RotatorOutput
        canRotate={canRotate}
        blocked={blocked}
        running={running}
        createNewVersion={createNewVersion}
        setCreateNewVersion={setCreateNewVersion}
        onRotate={handleRotate}
        angle={normAngle}
      />
    ),
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="map-rotator-tab trace-tab">
      <TabLayout
        sections={sections}
        activeSection={activeSection}
        onSelect={setActiveSection}
        navLabel="Map rotator navigation"
        asideSlot={asideSlot}
        asideCaption="LAYERS"
        asideMirror={null}
      >
        {sectionContent[activeSection]}
      </TabLayout>

      <RotatorHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />
      <RotatorHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        mapContext={mapReady ? `${mapName} · ${mapSize}²` : null}
      />
    </div>
  );
};

export default MapRotatorTab;

// ─── Biome Changer ────────────────────────────────────────────────────────────
// Rebuild a map's whole look in one move: pick a biome preset and every layer
// texture, normal, water colour, light and prop is swapped as a coherent set.
// The point is judgement speed — swapping textures by hand leaves water and
// lighting behind, so you never see what the map would actually look like.
//
// Thin orchestration per docs/TAB_CONTRACT.md: state, hooks and handlers here,
// one presentational component per section. All decisions come from
// Shared/MapLogic/biomeLogic; the write is electron/modules/biome.js.

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import '../../../design-system/index.css';
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import './BiomeChanger.css';
import TabLayout from '../../../design-system/components/tab-layout/TabLayout';
import { MapPreview } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { luxuryAlert, luxuryConfirm } from '../../../design-system/components/notifications/notifications';
import {
  finalizeMapName, findScmapEntry, usePersistentState, useMapInfo, useScmapPreview,
  BIOME_LAYER_SLOTS, DEFAULT_CHANNELS,
  guessRoles, presetCoverage, validatePreset,
  planTextureSwap, planPropSwap, buildBiomePatch, describePatch, patchIsEmpty,
  presetFromState, presetToSource,
} from '../../../shared/map-logic';
import { BIOME_PRESETS, getPreset } from '../../../shared/map-logic/biomePresets.js';
import { BiomeChangerHelp, BiomeChangerHelpButton } from './Help.jsx';
import BiomeConfiguration from './Configuration.jsx';
import BiomeSelection from './Selection.jsx';
import BiomeLayers from './Layers.jsx';
import BiomeProps from './Props.jsx';
import BiomeExport from './Export.jsx';
import { electronAPI } from '../../../ipc';
import useMap3dPreview from '../../../shared/terrain3d/useMap3dPreview.jsx';
import { PREVIEW_SIZE, renderMapPreview, writeMapPreview } from '../../../shared/terrain3d/mapPreview.js';
import Switch from '../../../design-system/components/switch/Switch.jsx';

// Own presets (Capture), kept in localStorage beside the built-in ones.
const USER_PRESETS_KEY = 'fmtk_biome_presets';
function readUserPresets() {
  try {
    const list = JSON.parse(localStorage.getItem(USER_PRESETS_KEY) || '[]');
    return Array.isArray(list) ? list.filter((p) => p && p.id && p.label) : [];
  } catch { return []; }
}

// the 3D view's shared layers this tab starts with: the ground, not the markers
const BIOME_LAYERS = { markers: false };
/** The parts of a patch the 3D view can show before anything is written. */
const SEEN_IN_3D = ['textures', 'normals', 'decals', 'lighting', 'water', 'skybox'];
const api = () => electronAPI();

// Role colours — §7 Role 2 (data colour): each identifies a concrete object (a
// ground role) and reappears wherever that role does, so it is deliberately not
// --tab-color. Same pattern as TerrainType's SLOT_PALETTE.
const ROLE_COLORS = {
  base: '#8a8f98', grass: '#3cb44b', dirt: '#9a6324', sand: '#ffe119',
  gravel: '#a9a9a9', rock: '#808000', cliff: '#911eb4', snow: '#e8f1f7',
  accent: '#f032e6', macro: '#42d4f4',
};

const BiomeChangerTab = ({ settings, shared = {}, onSharedChange = () => {}, onRecordSnapshot = () => {} }) => {
  const s = shared;

  // ── Persistent state ──────────────────────────────────────────────────────
  const [mapName,        setMapName]        = usePersistentState(s, 'bc_mapName', '', onSharedChange);
  const [mapsFolderPath, setMapsFolderPath] = usePersistentState(s, 'bc_mapsFolderPath', settings?.mapsFolder ?? '', onSharedChange);
  const [presetId,       setPresetId]       = usePersistentState(s, 'bc_presetId', BIOME_PRESETS[0]?.id ?? '', onSharedChange);
  const [savedChannels,  setChannels]       = usePersistentState(s, 'bc_channels', DEFAULT_CHANNELS, onSharedChange);
  // a session saved before a channel existed has it at its default
  const channels = useMemo(() => ({ ...DEFAULT_CHANNELS, ...savedChannels }), [savedChannels]);
  const [roleBySlot,     setRoleBySlot]     = usePersistentState(s, 'bc_roleBySlot', {}, onSharedChange);
  const [textureBySlot,  setTextureBySlot]  = usePersistentState(s, 'bc_textureBySlot', {}, onSharedChange);
  const [keepScales,     setKeepScales]     = usePersistentState(s, 'bc_keepScales', false, onSharedChange);
  const adoptScales = !keepScales;
  const [fillMissing,    setFillMissing]    = usePersistentState(s, 'bc_fillMissing', true, onSharedChange);
  const [propPolicy,     setPropPolicy]     = usePersistentState(s, 'bc_propPolicy', 'keep', onSharedChange);
  const [matchReclaim,   setMatchReclaim]   = usePersistentState(s, 'bc_matchReclaim', false, onSharedChange);
  const [newVersion,     setNewVersion]     = usePersistentState(s, 'bc_newVersion', true, onSharedChange);
  const [newPreview,     setNewPreview]     = usePersistentState(s, 'bc_newPreview', true, onSharedChange);
  const [legendCollapsed, setLegendCollapsed] = usePersistentState(s, 'bc_legendCollapsed', false, onSharedChange);

  useEffect(() => { if (settings?.mapsFolder) setMapsFolderPath(settings.mapsFolder); }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Local UI state ────────────────────────────────────────────────────────
  const [biome,     setBiome]     = useState(null);   // read from the map
  const [library,   setLibrary]   = useState([]);     // scanned game props
  const [thumbs,    setThumbs]    = useState({});     // slot → current albedo thumb
  const [toThumbs,  setToThumbs]  = useState({});     // slot → target albedo thumb
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(null);
  const [applying,  setApplying]  = useState(false);
  const [applyMsg,  setApplyMsg]  = useState('');
  const [showHelp,  setShowHelp]  = useState(false);
  const [activeSection, setActiveSection] = useState('config');

  const canvasRef    = useRef(null);
  const containerRef = useRef(null);
  const { mapInfo } = useMapInfo({ mapName, mapsFolderPath, settings, onMapSize: v => onSharedChange('bc_mapSize', v) });
  const { previewImage, previewLoading, reloadPreview } =
    useScmapPreview({ mapName, mapsFolderPath, settings });

  // MapPreview supplies the canvas well but never draws — the host owns the
  // pixels. Here that is just the map's own preview image.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (previewImage) ctx.drawImage(previewImage, 0, 0, cv.width, cv.height);
  }, [previewImage]);

  // ── Derived ───────────────────────────────────────────────────────────────
  // Own presets, captured from a map, kept on this machine next to the built-in ones.
  const [userPresets, setUserPresets] = useState(readUserPresets);
  const saveUserPresets = useCallback((list) => {
    setUserPresets(list);
    try { localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(list)); } catch { /* storage off: kept this session */ }
  }, []);
  const preset   = useMemo(() => getPreset(presetId) ?? userPresets.find((p) => p.id === presetId) ?? null, [presetId, userPresets]);
  const coverage = useMemo(() => presetCoverage(preset), [preset]);
  // Every card states its own coverage, not just the selected one — a skeleton
  // must look like a skeleton before you click it.
  const presetCards = useMemo(
    () => [...BIOME_PRESETS, ...userPresets.map((p) => ({ ...p, own: true }))].map(p => ({ ...p, cov: presetCoverage(p) })), [userPresets],
  );
  const problems = useMemo(() => (preset ? validatePreset(preset) : []), [preset]);

  const textureRows = useMemo(
    () => planTextureSwap({ state: biome, preset, roleBySlot, textureBySlot, adoptScales, fillMissing }),
    [biome, preset, roleBySlot, textureBySlot, adoptScales, fillMissing],
  );
  const propPlan = useMemo(
    () => planPropSwap({ state: biome, library, preset, policy: propPolicy, matchReclaim }),
    [biome, library, preset, propPolicy, matchReclaim],
  );
  // A v56 map has no skybox block at all: the sky is left out of the patch
  // on its own instead of blocking Apply until the user turns the channel off.
  const skyboxUnavailable = !!biome && !biome.skybox;
  const liveChannels = useMemo(
    () => (skyboxUnavailable ? { ...channels, skybox: false } : channels),
    [channels, skyboxUnavailable],
  );
  const patch = useMemo(
    () => buildBiomePatch({ state: biome, preset, roleBySlot, textureBySlot, channels: liveChannels, adoptScales, fillMissing, propPlan }),
    [biome, preset, roleBySlot, textureBySlot, liveChannels, adoptScales, fillMissing, propPlan],
  );
  const patchRows = useMemo(() => describePatch(patch, propPlan, biome), [patch, propPlan, biome]);

  // 3D: the map as it is, or with everything the 3D view draws of the preset
  // laid over it (After): ground, decals, light, fog, water and sky
  const [showAfter, setShowAfter] = useState(false);
  const afterOverride = useMemo(() => {
    if (!showAfter || !patch) return null;
    const seen = Object.fromEntries(SEEN_IN_3D.filter((k) => patch[k]).map((k) => [k, patch[k]]));
    return Object.keys(seen).length ? seen : null;
  }, [showAfter, patch]);
  const canAfter = SEEN_IN_3D.some((k) => patch?.[k]);
  const afterButton = useMemo(() => (canAfter ? (
    <Switch inline value={showAfter} onChange={setShowAfter} label="After"
      title="On: the map as the preset would make it, nothing written. Off: the map as it is." />
  ) : null), [canAfter, showAfter]);
  const render3d = useMap3dPreview({ mapName, mapsFolderPath, settings, layerKey: 'biome', layerDefaults: BIOME_LAYERS, terrainOverride: afterOverride, extras: afterButton });

  const ready = !!biome && !!preset && !patchIsEmpty(patch) && !applying
    && problems.length === 0;

  // ── Map resolution (same shape as TerrainType's) ───────────────────────────
  const resolveMap = useCallback(async () => {
    const name   = (mapName || '').trim();
    const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
    if (!name || !folder) throw new Error('Set a map name and maps folder first.');
    const mapFolderPath = `${folder}\\${finalizeMapName(name)}`;
    const dir = await api().invoke('list-dir', { dirPath: mapFolderPath });
    if (!dir?.success) throw new Error(dir?.error || 'Map folder not found.');
    const entry = findScmapEntry(dir.entries, mapFolderPath);
    if (!entry) throw new Error('No .scmap file in the map folder.');
    return { scmapPath: `${mapFolderPath}\\${entry.name}`, mapFolderPath };
  }, [mapName, mapsFolderPath, settings]);

  const loadThumbs = useCallback((paths, mapFolderPath, setter) => {
    api().invoke('resolve-stratum-albedos', { texturePaths: paths, mapFolderPath })
      .then((r) => {
        if (!r?.success) return;
        const bySlot = {};
        BIOME_LAYER_SLOTS.forEach((sl, i) => { if (r.thumbs[i]) bySlot[sl.slot] = r.thumbs[i]; });
        setter(bySlot);
      })
      .catch(() => {});
  }, []);

  // ── Read the map's biome ───────────────────────────────────────────────────
  const readBiome = useCallback(async () => {
    setLoading(true); setError(null); setBiome(null); setThumbs({}); setToThumbs({});
    try {
      const { scmapPath, mapFolderPath } = await resolveMap();
      const res = await api().invoke('biome-read-state', { scmapPath });
      if (!res?.success) throw new Error(res?.error || 'biome-read-state failed');
      setBiome(res);
      setRoleBySlot(guessRoles(res));
      setTextureBySlot({});
      loadThumbs(BIOME_LAYER_SLOTS.map(sl => res.textures?.[sl.texIndex]?.path || ''), mapFolderPath, setThumbs);

      // Prop swapping needs the scanned game library. Cached, so this is cheap;
      // an unscanned install just leaves the prop plan empty and says so.
      api().invoke('library-load')
        .then(r => setLibrary(r?.props || []))
        .catch(() => setLibrary([]));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [resolveMap, loadThumbs, setRoleBySlot, setTextureBySlot]);

  // Every ground texture the game ships (env/<family>/layers/*_albedo.dds), so a
  // layer can take one by hand. Its normal is the same name with _normal, when
  // the game has one. From the texture library cache.
  const [layerTextures, setLayerTextures] = useState([]);
  useEffect(() => {
    if (!biome || layerTextures.length) return;
    // Never scanned on this machine: scan once (cached afterwards), then read.
    const read = () => api().invoke('texture-library-load');
    read().then(async (res) => (res?.scanned ? res : (await api().invoke('texture-library-scan'))?.success ? read() : res)).then((res) => {
      const all = res?.textures || [];
      const byPath = new Set(all.map((t) => t.gamePath.toLowerCase()));
      const seen = new Set();
      const list = [];
      for (const t of all) {
        const m = /^\/env\/([^/]+)\/layers\/([^/]+)_albedo\.dds$/i.exec(t.gamePath);
        if (!m || seen.has(t.gamePath.toLowerCase())) continue;
        seen.add(t.gamePath.toLowerCase());
        const normal = t.gamePath.replace(/_albedo\.dds$/i, '_normal.dds');
        list.push({ albedo: t.gamePath, normal: byPath.has(normal.toLowerCase()) ? normal : null, family: m[1].toLowerCase(), name: m[2] });
      }
      list.sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name));
      setLayerTextures(list);
    }).catch(() => {});
  }, [biome, layerTextures.length]);

  // Target thumbnails follow the plan, so the Layers rows show before/after.
  useEffect(() => {
    if (!biome) return;
    const paths = BIOME_LAYER_SLOTS.map(sl => textureRows.find(r => r.slot === sl.slot)?.toAlbedo || '');
    if (!paths.some(Boolean)) { setToThumbs({}); return; }
    const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
    loadThumbs(paths, folder ? `${folder}\\${finalizeMapName(mapName)}` : '', setToThumbs);
  }, [biome, textureRows, mapName, mapsFolderPath, settings, loadThumbs]);

  // ── Apply ─────────────────────────────────────────────────────────────────
  const apply = useCallback(async () => {
    if (!ready) return;
    const confirmed = await luxuryConfirm({
      title:   'Apply Biome',
      message: newVersion
        ? `Rebuild "${mapName}" as ${preset.label}?\n\nA new map version is created — the original folder is untouched.`
        : `Rebuild "${mapName}" as ${preset.label}?\n\nThis overwrites the .scmap in place. Back up first.`,
      type: 'warning',
      confirmLabel: 'Apply Biome',
    });
    if (!confirmed) return;

    setApplying(true); setError(null);
    try {
      const { mapFolderPath } = await resolveMap();

      // mr-duplicate-map-version is a generic map-folder utility (it only bumps
      // the .vNNNN suffix and copies), not Map-Resizer-specific — reused rather
      // than reimplemented.
      let activeFolder = mapFolderPath;
      let createdName  = null;
      if (newVersion) {
        setApplyMsg('Versioning…');
        const dup = await api().invoke('mr-duplicate-map-version', { mapFolder: mapFolderPath });
        if (!dup?.success) throw new Error(dup.error);
        activeFolder = dup.newMapFolder;
        createdName  = dup.newVersionName;
      }

      const find = await api().invoke('mr-find-scmap', { mapFolder: activeFolder });
      if (!find?.success) throw new Error(find.error);

      setApplyMsg('Unpacking…');
      const up = await api().invoke('scmap-unpack', { scmapPath: find.scmapPath });
      if (!up?.success) throw new Error(up.error || 'unpack failed');

      setApplyMsg('Patching…');
      const snapBefore = (await api().invoke('scmap-snapshot-folder', { folderPath: up.outputFolder }))?.snapshot;
      const res = await api().invoke('biome-apply', { unpackFolder: up.outputFolder, patch });
      if (!res?.success) throw new Error(res.error || 'biome-apply failed');
      const snapAfter = (await api().invoke('scmap-snapshot-folder', { folderPath: up.outputFolder }))?.snapshot;
      if (snapBefore && snapAfter) onRecordSnapshot('biomechanger', up.outputFolder.split(/[\\/]/).pop(), snapBefore, snapAfter);

      // Drawn from the map with the patch laid over it, so it goes into the
      // same pack. A preview that fails does not take the biome with it.
      let previewError = null;
      if (newPreview) {
        setApplyMsg('Rendering preview…');
        try {
          const size = Math.max(PREVIEW_SIZE, previewImage?.naturalWidth || 0);
          const image = await renderMapPreview({ mapFolder: activeFolder, mapName: activeFolder.split(/[\\/]/).pop(), size, patch });
          await writeMapPreview(up.outputFolder, image);
        } catch (e) { previewError = e.message; }
      }

      setApplyMsg('Packing…');
      const pk = await api().invoke('scmap-pack', { unpackFolder: up.outputFolder, scmapPath: find.scmapPath });
      if (!pk?.success) throw new Error(pk.error || 'pack failed');

      if (createdName) setMapName(createdName);
      else reloadPreview();
      await luxuryAlert({
        title:   'Biome Applied',
        // What the main process did, not the plan: with the Props channel
        // off the plan still counts instances it would remap.
        message: `${createdName || mapName} is now ${preset.label} — ${res.touched} field group(s) rewritten.`
               + (res.report?.props?.remapped ? `\n${res.report.props.remapped} prop instance(s) remapped.` : '')
               + (res.report?.props?.dropped ? `\n${res.report.props.dropped} prop instance(s) removed.` : '')
               + (previewError ? `\nThe map preview was kept as it was: ${previewError}` : ''),
        type: 'success',
      });
      await readBiome();
    } catch (err) {
      setError(err.message);
      await luxuryAlert({ title: 'Apply Failed', message: err.message, type: 'error' });
    } finally {
      setApplying(false); setApplyMsg('');
    }
  }, [ready, newVersion, newPreview, previewImage, reloadPreview, mapName, preset, patch, resolveMap, readBiome, onRecordSnapshot, setMapName]);

  // ── Capture the current map as a preset ───────────────────────────────────
  const capture = useCallback(async () => {
    if (!biome) return;
    const slug = (mapName || 'captured').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const captured = presetFromState({
      state: biome, roleBySlot,
      id: `own-${slug}-${Date.now().toString(36)}`,
      label: mapName || 'Captured',
      blurb: `Captured from ${mapName}.`,
    });
    saveUserPresets([...userPresets, captured]);
    await api().invoke('clipboard-write-text', { text: presetToSource(captured) }).catch(() => {});
    setPresetId(captured.id);
    await luxuryAlert({ title: 'Preset Saved', message: `"${captured.label}" is in the preset list. Its JSON is on the clipboard.`, type: 'success' });
  }, [biome, roleBySlot, mapName, userPresets, saveUserPresets, setPresetId]);
  // ── Save what is set up now as an own preset ─────────────────────────────
  // The selected preset, with every texture picked by hand in the layer browser
  // written under its layer's role (one variant per layer of that role, in slot
  // order, like Capture writes them).
  const saveOwnPreset = useCallback((name) => {
    if (!preset) return;
    const label = String(name || '').trim() || `${preset.label} (own)`;
    const textures = { ...(preset.textures || {}) };
    const roles = new Set(textureRows.filter((r) => r.custom && r.role && r.role !== 'none').map((r) => r.role));
    for (const role of roles) {
      const variants = textureRows
        .filter((r) => r.role === role && r.toAlbedo)
        .map((r) => (r.toNormal ? { albedo: r.toAlbedo, normal: r.toNormal } : { albedo: r.toAlbedo }));
      if (variants.length) textures[role] = variants.length === 1 ? variants[0] : variants;
    }
    const { own: _own, cov: _cov, ...rest } = preset;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset';
    const made = { ...JSON.parse(JSON.stringify(rest)), id: `own-${slug}-${Date.now().toString(36)}`, label, blurb: `Made from ${preset.label}.`, textures };
    saveUserPresets([...userPresets, made]);
    setPresetId(made.id);
    setTextureBySlot({});
  }, [preset, textureRows, userPresets, saveUserPresets, setPresetId, setTextureBySlot]);

  const deleteUserPreset = useCallback(async (id) => {
    const p = userPresets.find((x) => x.id === id);
    if (!p) return;
    const ok = await luxuryConfirm(`Delete your preset "${p.label}"?`, 'Delete Preset', 'Delete', 'Cancel');
    if (!ok) return;
    saveUserPresets(userPresets.filter((x) => x.id !== id));
    if (presetId === id) setPresetId(BIOME_PRESETS[0]?.id ?? '');
  }, [userPresets, saveUserPresets, presetId, setPresetId]);

  const setChannel = (id, on) => setChannels({ ...channels, [id]: on });
  const setRole    = (slot, role) => setRoleBySlot({ ...roleBySlot, [slot]: role });
  const setTexture = (slot, entry) => {
    const next = { ...textureBySlot };
    if (entry) next[slot] = entry; else delete next[slot];
    setTextureBySlot(next);
  };
  const resetRoles = () => setRoleBySlot(guessRoles(biome));

  const mapsRoot = (mapsFolderPath || settings?.mapsFolder || '').trim();
  const mapFolder = mapsRoot && mapName ? `${mapsRoot}\\${finalizeMapName(mapName)}` : '';

  // ── Sections ──────────────────────────────────────────────────────────────
  const changedLayers = textureRows.filter(r => r.changed).length;

  const SECTIONS = [
    { id: 'config',  index: '01', label: 'Configuration', desc: 'Pick the map and read the biome it wears today.',              done: !!biome },
    { id: 'biome',   index: '02', label: 'Biome',         desc: 'Choose the target preset and which channels it may rewrite.', done: !!preset && !coverage.isEmpty },
    { id: 'layers',  index: '03', label: 'Layers',        desc: 'Confirm which role each ground layer plays before swapping.', done: changedLayers > 0 },
    { id: 'props',   index: '04', label: 'Props',         desc: 'Review the blueprint remap and what it does to reclaim.',     done: !channels.props || propPlan.changedInstances > 0 },
    { id: 'output',  index: '05', label: 'Output',        desc: 'Check the change list and rebuild the map.',                  done: false },
  ];

  const sectionContent = {
    config: (
      <BiomeConfiguration
        mapName={mapName} setMapName={setMapName} mapInfo={mapInfo}
        onRead={readBiome} loading={loading} error={error}
        biome={biome} onCapture={capture}
      />
    ),
    biome: (
      <BiomeSelection
        presets={presetCards} presetId={presetId} onSelect={setPresetId} onDeletePreset={deleteUserPreset}
        onSaveOwn={saveOwnPreset} ownPicks={textureRows.filter((r) => r.custom).length}
        coverage={coverage} problems={problems}
        channels={channels} onChannel={setChannel}
        skyboxUnavailable={skyboxUnavailable}
        keepScales={keepScales} onKeepScales={setKeepScales}
        fillMissing={fillMissing} onFillMissing={setFillMissing}
      />
    ),
    layers: (
      <BiomeLayers
        rows={textureRows} onSetRole={setRole} onResetRoles={resetRoles}
        layerTextures={layerTextures} onSetTexture={setTexture}
        thumbs={thumbs} toThumbs={toThumbs}
        mapFolderPath={mapFolder}
        hasBiome={!!biome} presetLabel={preset?.label}
      />
    ),
    props: (
      <BiomeProps
        plan={propPlan} enabled={!!channels.props}
        policy={propPolicy} onPolicy={setPropPolicy}
        matchReclaim={matchReclaim} onMatchReclaim={setMatchReclaim}
        libraryScanned={library.length > 0} hasBiome={!!biome}
      />
    ),
    output: (
      <BiomeExport
        rows={patchRows} ready={ready} applying={applying} applyMsg={applyMsg}
        newVersion={newVersion} onNewVersion={setNewVersion}
        newPreview={newPreview} onNewPreview={setNewPreview}
        onApply={apply} error={error}
        presetLabel={preset?.label} problems={problems}
        skyboxLeftOut={channels.skybox && skyboxUnavailable}
      />
    ),
  };

  // Legend = the queued layer changes, coloured by role (data colour, §7 Role 2).
  const legendRows = textureRows
    .filter(r => r.changed)
    .map(r => ({
      id: r.slot,
      color: ROLE_COLORS[r.role] || ROLE_COLORS.base,
      label: r.label,
      meta: r.toAlbedo ? r.toAlbedo.split('/').pop() : '—',
      pts: r.role,
    }));

  const previewSlot = (
    <MapPreview
      render3d={render3d}
      previewLoading={previewLoading}
      subtitle="Current Map"
      canvasRef={canvasRef}
      containerRef={containerRef}
      legendTitle="Queued Layers"
      legendRows={legendRows}
      legendCollapsible
      legendCollapsed={legendCollapsed}
      onToggleLegend={() => setLegendCollapsed(c => !c)}
    />
  );

  return (
    <div className="biomechanger-tab trace-tab">
      <BiomeChangerHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />

      <TabLayout
        sections={SECTIONS}
        activeSection={activeSection}
        onSelect={setActiveSection}
        asideSlot={previewSlot}
        asideCaption={null}
        ghostLabel="BIOME"
        navLabel="Biome changer navigation"
      >
        {sectionContent[activeSection]}
      </TabLayout>

      <BiomeChangerHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        contextLabel={SECTIONS.find(sec => sec.id === activeSection)?.label || ''}
        mapContext={mapName}
      />
    </div>
  );
};

export default BiomeChangerTab;

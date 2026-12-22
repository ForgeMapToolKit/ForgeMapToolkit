// ─── IMPORTS ────────────────────────────────────────────────────────────────
import { useState, useRef, useEffect, useMemo } from 'react';
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import './RockErosion.css';
import { luxuryAlert, luxuryConfirm } from '../../../design-system/components/notifications/notifications';
import { generateReadme as buildReadme, writeReadme } from '../../../shared/readmeGenerator';
import PropsLibraryOverlay from '../../../shared/libraries/props-library/PropsLibrary';
import { RockErosionHelp, RockErosionHelpButton } from './Help.jsx';
import TabLayout from '../../../design-system/components/tab-layout/TabLayout';
import { MapPreview, MirrorDropdown, Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { buildOverlay, CHANNEL_LABELS } from './overlay.js';
import {
  ensureDir, writeFile, propsStartIndex, kmLabel,
  usePersistentState, useMapInfo, useScmapPreview,
  loadImageChannel, drawPlacementCanvas,
  useTerrainData, createTerrainSampler, finalizeMapName,
} from '../../../shared/map-logic';
import { generateRockMarkers, RULE_DEFAULTS } from './placement.js';
import { KEEP_AWAY_DEFAULTS, useKeepAwayZones } from '../../../shared/map-logic/keepAway.js';
import RockErosionConfiguration from './Configuration.jsx';
import PresetBar from '../../../shared/presets/PresetBar.jsx';
import { usePresets } from '../../../shared/presets/usePresets.js';
import RockErosionChannels from './Channels.jsx';
import RockErosionRules from './Rules.jsx';
import RockErosionExport from './Export.jsx';
import { electronAPI } from '../../../ipc';
import useMap3dPreview from '../../../shared/terrain3d/useMap3dPreview.jsx';

// ─── DEFAULTS ────────────────────────────────────────────────────────────────

// Positions and headings follow Settings → Export → Decimal Places; the
// scale keeps four, a rock's size is not a coordinate.
const SCALE_DECIMALS = 4;

const makeRule = () => ({
  ...RULE_DEFAULTS,
  id: Date.now() + Math.random(),
  name: '',
  color: `hsl(${Math.floor(Math.random() * 360)}, 70%, 60%)`,
  blueprintPaths: [''],
  channelPrefs: {
    slope:      { mode: 'ignore', strength: 100 },
    flow:       { mode: 'ignore', strength: 100 },
    curvature:  { mode: 'ignore', strength: 100 },
    deposition: { mode: 'ignore', strength: 100 },
  },
});

const availableColors = [
  { name: 'Amber',    color: '#FFAF00', glow: 'rgba(255,175,0,0.35)'   },
  { name: 'Orange',   color: '#FF7B00', glow: 'rgba(255,123,0,0.35)'   },
  { name: 'Yellow',   color: '#FFFA00', glow: 'rgba(255,250,0,0.35)'   },
  { name: 'Lime',     color: '#A5E801', glow: 'rgba(165,232,1,0.35)'   },
  { name: 'Moss',     color: '#538A33', glow: 'rgba(83,138,51,0.35)'   },
  { name: 'Violet',   color: '#8A12BD', glow: 'rgba(138,18,189,0.35)'  },
  { name: 'Cyan',     color: '#00DDFF', glow: 'rgba(0,221,255,0.35)'   },
  { name: 'Blue',     color: '#3B76FF', glow: 'rgba(59,118,255,0.35)'  },
  { name: 'Red',      color: '#FE1818', glow: 'rgba(254,24,24,0.35)'   },
  { name: 'Teal',     color: '#3EA387', glow: 'rgba(62,163,135,0.35)'  },
  { name: 'Green',    color: '#18C748', glow: 'rgba(24,199,72,0.35)'   },
  { name: 'White',    color: '#FFFFFF', glow: 'rgba(255,255,255,0.35)' },
];

// ─── COMPONENT ──────────────────────────────────────────────────────────────

const RockErosionTab = ({ settings, shared = {}, onSharedChange = () => {}, onRecordSnapshot = () => {} }) => {
  const s = shared;

  const [mapName,        setMapName]        = usePersistentState(s, 're_mapName', '', onSharedChange);
  const [mapsFolderPath, setMapsFolderPath]  = usePersistentState(s, 're_mapsFolderPath', settings?.mapsFolder ?? '', onSharedChange);
  const [mirrorMode,     setMirrorMode]      = usePersistentState(s, 're_mirrorMode', settings?.defaultMirrorMode ?? 'none', onSharedChange);
  const [gridResolution, setGridResolution]  = usePersistentState(s, 're_gridResolution', '128', onSharedChange);
  const [generateReadme, setGenerateReadme]  = usePersistentState(s, 're_generateReadme', settings?.generateReadme !== false, onSharedChange);
  const [exportRawLua,   setExportRawLua]    = usePersistentState(s, 're_exportRawLua', false, onSharedChange);
  const [rules,          setRules]           = usePersistentState(s, 're_rules', [makeRule()], onSharedChange);
  const [blueprintMassMap,   setBlueprintMassMap]   = usePersistentState(s, 're_blueprintMassMap', {}, onSharedChange);
  const [blueprintEnergyMap, setBlueprintEnergyMap] = usePersistentState(s, 're_blueprintEnergyMap', {}, onSharedChange);
  const [legendCollapsed, setLegendCollapsed] = usePersistentState(s, 're_legendCollapsed', false, onSharedChange);
  // Presets: the rule set, with the grid and the reclaim values it relies on
  const presets = usePresets('rock-erosion', {
    rules: [rules, setRules],
    gridResolution: [gridResolution, setGridResolution],
    blueprintMassMap: [blueprintMassMap, setBlueprintMassMap],
    blueprintEnergyMap: [blueprintEnergyMap, setBlueprintEnergyMap],
  });

  const { mapInfo, mapSize, mapOffsetX, mapOffsetY } = useMapInfo({
    mapName, mapsFolderPath, settings,
    onMapSize: v => onSharedChange('re_mapSize', v),
  });
  const { previewImage, previewImageData, setPreviewImageData, previewLoading } =
    useScmapPreview({ mapName, mapsFolderPath, settings });

  // Real terrain elevation — same source as TreeMap. Markers get placed at
  // their actual in-game height, and the slope channel falls back to the
  // real heightmap gradient when no Gaea slope export has been uploaded.
  const { terrain, terrainError } = useTerrainData({ mapName, mapsFolderPath, settings });
  const terrainSampler = useMemo(() => createTerrainSampler(terrain), [terrain]);
  useEffect(() => {
    if (terrainError) console.warn('[RockErosion] Real terrain elevation unavailable, falling back to y=0:', terrainError);
  }, [terrainError]);

  // ─── SETTINGS SYNC ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!settings) return;
    if (settings.mapsFolder)                setMapsFolderPath(settings.mapsFolder);
    if (settings.generateReadme != null)     setGenerateReadme(settings.generateReadme !== false);
    if (settings.defaultMirrorMode != null)  setMirrorMode(settings.defaultMirrorMode);
  }, [settings]);

  // ─── UI STATE ────────────────────────────────────────────────────────────────
  const [selectedRule, setSelectedRule]     = useState(0);
  const [showColorPicker, setShowColorPicker] = useState(null);
  const [showLibrary, setShowLibrary]       = useState(null);
  const [seed, setSeed]                     = useState(Date.now());
  const [rockMarkers, setRockMarkers]       = useState([]);
  // the rocks themselves stand on the 3D map, at the scale the export writes
  const rocks3d = useMemo(() => rockMarkers.map((m) => ({ ...m, scale: m.rot ? [m.size, m.size, m.size] : m.size })), [rockMarkers]);
  // Reclaim on one side of the map, live as the rules change: the mirrored
  // twins are the other side's, without a mirror it is the whole map.
  const reclaimTitle = useMemo(() => {
    let mass = 0, energy = 0, mirrored = false;
    for (const m of rockMarkers) {
      if (m.isMirrored) { mirrored = true; continue; }
      mass += m.mass || 0; energy += m.energy || 0;
    }
    if (!mass && !energy) return 'Rule Legend';
    const r = (v) => Math.round(v).toLocaleString();
    return `Rule Legend · ${r(mass)} M · ${r(energy)} E ${mirrored ? 'per side' : 'on the map'}`;
  }, [rockMarkers]);
  const [isGenerating, setIsGenerating]     = useState(false);
  const [generationProgress, setGenerationProgress] = useState({ current: 0, total: 0, file: '' });
  const [activeSection, setActiveSection]   = useState('config');
  const [showHelp, setShowHelp]             = useState(false);

  // Erosion channels — Slope / Flow / Curvature / Deposition (gating + size),
  // each { dataURL, imageData, width, height, invert } or null. Heightmap is
  // separate — orientation only, no invert concept.
  const [channels, setChannels] = useState({ slope: null, flow: null, curvature: null, deposition: null });
  const [heightmap, setHeightmap] = useState(null);

  const canvasRef = useRef(null);
  const canvasContainerRef = useRef(null);
  const mirrorModeRef = useRef(null);
  const fileInputRef = useRef(null);

  // Starts, mass points and the map's own props, kept clear of rocks.
  const [keepAway, setKeepAway] = usePersistentState(s, 're_keepAway', KEEP_AWAY_DEFAULTS, onSharedChange);
  const exclusions = useKeepAwayZones({ mapName, mapsFolderPath, settings, options: keepAway });

  const [placementWarnings, setPlacementWarnings] = useState([]);

  // ─── PLACEMENT ───────────────────────────────────────────────────────────────
  // The algorithm lives in placement.js (rockfall below cliffs, mask scatter).

  const generateMarkers = () => {
    const { markers, warnings } = generateRockMarkers({
      rules, channels, terrainSampler, heightmap,
      mapSize, offsetX: mapOffsetX, offsetY: mapOffsetY,
      mirrorMode,
      gridResolution, seed, exclusions,
      massOf:   (bp) => blueprintMassMap[bp]   ?? null,
      energyOf: (bp) => blueprintEnergyMap[bp] ?? null,
    });
    setPlacementWarnings(warnings);
    setRockMarkers(markers);
  };

  useEffect(() => {
    generateMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, channels, heightmap, seed, gridResolution, mapSize, mapOffsetX, mapOffsetY, mirrorMode, terrainSampler, exclusions, blueprintMassMap]);

  const handleRandomize = () => setSeed(Date.now());

  // ─── OVERLAY ─────────────────────────────────────────────────────────────────
  // What the rules read, over the 2D preview: a loaded Gaea channel, or the
  // ground the selected rockfall rule counts as cliff at its angle.
  const [overlay, setOverlay] = useState('none');
  const cliffRule = rules[selectedRule]?.style !== 'scatter' ? rules[selectedRule] : rules.find((r) => r.style !== 'scatter');
  const ruleAngle = parseFloat(cliffRule?.cliffAngle);   // as placement.js reads it
  const cliffAngle = Number.isFinite(ruleAngle) ? ruleAngle : RULE_DEFAULTS.cliffAngle;
  const overlayOptions = [
    { value: 'none', label: 'No overlay' },
    ...(terrainSampler ? [{ value: 'cliffs', label: `Cliffs ≥ ${cliffAngle}°` }] : []),
    ...Object.keys(CHANNEL_LABELS).filter((k) => channels[k]).map((k) => ({ value: k, label: `${CHANNEL_LABELS[k]} mask` })),
  ];
  const overlayColor = overlay === 'cliffs' ? (cliffRule?.color || '#ff5a36') : '#ffffff';
  const overlayCanvas = useMemo(() => buildOverlay(overlay, {
    channels, terrainSampler, size: parseFloat(mapSize) || 1024, offsetX: mapOffsetX, offsetY: mapOffsetY,
    angle: cliffAngle, color: overlayColor,
  }), [overlay, channels, terrainSampler, mapSize, mapOffsetX, mapOffsetY, cliffAngle, overlayColor]);
  // the same layer on the 3D terrain
  const render3d = useMap3dPreview({ mapName, mapsFolderPath, settings, mapSize, mapOffsetX, mapOffsetY, props: rocks3d, overlay: overlayCanvas, layerKey: 'rock-erosion' });

  // ─── CHANNEL UPLOADS ─────────────────────────────────────────────────────────

  const onChannelUpload = async (key, file) => {
    try {
      const loaded = await loadImageChannel(file);
      setChannels(prev => ({ ...prev, [key]: { ...loaded, invert: false } }));
    } catch (err) {
      await luxuryAlert(`Failed to load ${key} channel: ${err.message}`, 'Error', 'error');
    }
  };
  const onChannelClear = (key) => setChannels(prev => ({ ...prev, [key]: null }));
  const onToggleInvert = (key) => setChannels(prev => ({
    ...prev, [key]: prev[key] ? { ...prev[key], invert: !prev[key].invert } : prev[key],
  }));
  const hasChannel = (key) => !!channels[key];

  const onHeightmapUpload = async (file) => {
    try {
      const loaded = await loadImageChannel(file);
      setHeightmap(loaded);
    } catch (err) {
      await luxuryAlert(`Failed to load heightmap: ${err.message}`, 'Error', 'error');
    }
  };
  const onHeightmapClear = () => setHeightmap(null);

  // ─── RULE MANAGEMENT ─────────────────────────────────────────────────────────

  const addRule = () => {
    setRules(prev => [...prev, makeRule()]);
    setSelectedRule(rules.length);
  };

  const deleteAllRules = async () => {
    const confirmed = await luxuryConfirm('Delete all placement rules?', 'Confirm Delete', 'Delete All', 'Cancel');
    if (!confirmed) return;
    setRules([makeRule()]);
    setSelectedRule(0);
  };

  const deleteRule = (index) => {
    setRules(prev => prev.length === 1 ? [makeRule()] : prev.filter((_, i) => i !== index));
    setSelectedRule(prev => Math.max(0, prev >= index ? prev - 1 : prev));
  };

  const updateRule = (index, field, value) => {
    setRules(prev => prev.map((r, i) => i === index ? { ...r, [field]: value } : r));
  };

  const updateChannelPref = (index, channelKey, next) => {
    setRules(prev => prev.map((r, i) => i === index
      ? { ...r, channelPrefs: { ...r.channelPrefs, [channelKey]: next } }
      : r));
  };

  const updateBlueprintPath = (index, pathIndex, value) => {
    setRules(prev => prev.map((r, i) => {
      if (i !== index) return r;
      const paths = [...r.blueprintPaths];
      paths[pathIndex] = value;
      const last = paths[paths.length - 1];
      if (last && last.trim() !== '') paths.push('');
      return { ...r, blueprintPaths: paths };
    }));
  };

  const deleteBlueprintPath = (index, pathIndex) => {
    setRules(prev => prev.map((r, i) => {
      if (i !== index) return r;
      const paths = r.blueprintPaths.length === 1 ? [''] : r.blueprintPaths.filter((_, j) => j !== pathIndex);
      return { ...r, blueprintPaths: paths };
    }));
  };

  // ─── LIBRARY ─────────────────────────────────────────────────────────────────

  const handlePropsLibraryConfirm = (selectedProps) => {
    const index = showLibrary;
    if (index == null) return;
    const newMassMap   = { ...blueprintMassMap };
    const newEnergyMap = { ...blueprintEnergyMap };
    selectedProps.forEach(prop => {
      const gp = prop.gamePath || prop.id;
      if (gp && prop.reclaimMass   != null) newMassMap[gp]   = prop.reclaimMass;
      if (gp && prop.reclaimEnergy != null) newEnergyMap[gp] = prop.reclaimEnergy;
    });
    setBlueprintMassMap(newMassMap);
    setBlueprintEnergyMap(newEnergyMap);

    setRules(prev => prev.map((r, i) => {
      if (i !== index) return r;
      let paths = r.blueprintPaths.filter(p => p.trim());
      selectedProps.forEach(prop => {
        const gamePath = prop.gamePath || prop.id;
        if (gamePath && !paths.includes(gamePath)) paths.push(gamePath);
      });
      if (!paths.some(p => !p)) paths.push('');
      return { ...r, blueprintPaths: paths };
    }));
    setShowLibrary(null);
  };

  // ─── IMAGE UPLOAD (map preview) ──────────────────────────────────────────────

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const imageData = event.target?.result;
      if (typeof imageData === 'string') {
        localStorage.setItem('shared_preview_image', imageData);
        setPreviewImageData(imageData);
      }
    };
    reader.readAsDataURL(file);
  };

  // ─── CANVAS DRAW ─────────────────────────────────────────────────────────────
  // Background/grid/mirror-lines reuse the shared renderer; the rock markers
  // themselves are drawn as a cheap flat-dot pass (there can be thousands of
  // them — the shared per-entity glow style used for hand-placed points would
  // tank performance and turn into a solid blob at this density).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const mapSizeNum = parseFloat(mapSize) || 1024;

    drawPlacementCanvas(ctx, {
      width: canvas.width, height: canvas.height,
      mapSize: mapSizeNum, mapOffsetX, mapOffsetY,
      previewImage, mirrorMode,
      entities: [], selectedIdx: -1,
      getColor: () => '', getCoords: () => [],
    });

    if (overlayCanvas) ctx.drawImage(overlayCanvas, 0, 0, canvas.width, canvas.height);

    rockMarkers.forEach(marker => {
      const x = ((marker.x - mapOffsetX) / mapSizeNum) * canvas.width;
      const z = ((marker.z - mapOffsetY) / mapSizeNum) * canvas.height;
      ctx.beginPath();
      ctx.arc(x, z, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = marker.color;
      ctx.fill();
    });
  }, [rockMarkers, previewImage, mapSize, mirrorMode, mapOffsetX, mapOffsetY, overlayCanvas]);

  // ─── LUA BUILDER ─────────────────────────────────────────────────────────────

  const buildPropLuaChunk = (markers) => {
    const COORD_DECIMALS = settings?.defaultDecimalCoords ?? 2;
    const ROTATION_DECIMALS = settings?.defaultDecimalHeading ?? 2;
    let lua = 'return {\n';
    for (const marker of markers) {
      const h = marker.heading;
      // tilted onto the slope (placement.slopeRotation) or the plain heading
      const R = (marker.rot || [Math.cos(h), 0, -Math.sin(h), 0, 1, 0, Math.sin(h), 0, Math.cos(h)])
        .map((v) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(ROTATION_DECIMALS));
      const x = marker.x.toFixed(COORD_DECIMALS);
      const y = (marker.y || 0).toFixed(COORD_DECIMALS);
      const z = marker.z.toFixed(COORD_DECIMALS);
      const s = (marker.size != null ? marker.size : 1).toFixed(SCALE_DECIMALS);
      lua += `    {\n`;
      lua += `        path = "${marker.blueprint}",\n`;
      lua += `        position = {\n            ${x},\n            ${y},\n            ${z},\n        },\n`;
      lua += `        rotationX = {\n            ${R[0]},\n            ${R[1]},\n            ${R[2]},\n        },\n`;
      lua += `        rotationY = {\n            ${R[3]},\n            ${R[4]},\n            ${R[5]},\n        },\n`;
      lua += `        rotationZ = {\n            ${R[6]},\n            ${R[7]},\n            ${R[8]},\n        },\n`;
      lua += `        scale = {\n            ${s},\n            ${s},\n            ${s},\n        },\n`;
      lua += `    },\n`;
    }
    lua += '}\n';
    return lua;
  };

  const listDir = async (dirPath) => {
    const res = await electronAPI().invoke('list-dir', { dirPath });
    if (!res?.success) throw new Error(res?.error || 'list-dir failed');
    return res.entries;
  };

  // ─── FILE GENERATION ─────────────────────────────────────────────────────────
  // Chunked manually (rather than one injectPropsLua() call per chunk) because
  // a full-map procedural scatter can produce many thousands of markers —
  // unpacking/repacking the .scmap once per chunk would be wasteful.

  const generateFiles = async () => {
    const mapsFolder = (settings?.mapsFolder || mapsFolderPath || '').trim();
    if (!mapsFolder) { await luxuryAlert('Please configure the Maps Folder in Settings first.'); return; }
    if (!mapName) { await luxuryAlert('Please enter a map name.'); return; }
    if (rockMarkers.length === 0) { await luxuryAlert('No rocks generated. Add a Placement Rule with blueprint paths first.'); return; }

    let finalMapName = mapName.trim();
    finalMapName = finalizeMapName(finalMapName);

    setIsGenerating(true);
    try {
      const mapFolderPath = `${mapsFolder}\\${finalMapName}`;
      await ensureDir(mapFolderPath);

      const markersByBlueprint = {};
      rockMarkers.forEach(marker => {
        if (!markersByBlueprint[marker.blueprint]) {
          markersByBlueprint[marker.blueprint] = { markers: [], ruleName: marker.ruleName };
        }
        markersByBlueprint[marker.blueprint].markers.push(marker);
      });

      const CHUNK_SIZE = 5000;
      const total = rockMarkers.length;
      const entries = await listDir(mapFolderPath);
      // Chunks already there: 0 → the first chunk is props.lua, N → props(N+1).lua.
      let startIndex = propsStartIndex(entries);

      let writtenFiles = [];
      const chunks = [];
      for (let i = 0; i < total; i += CHUNK_SIZE) chunks.push(rockMarkers.slice(i, i + CHUNK_SIZE));

      let unpackedFolder = null;
      let scmapPath = null;
      let scmapEntryName = null;
      let snapBefore = null;

      if (!exportRawLua) {
        setGenerationProgress({ current: 1, total: chunks.length + 2, file: 'Locating .scmap...' });
        const scmapEntry = entries.find(e => !e.isDirectory && e.name.toLowerCase().endsWith('.scmap'));
        if (!scmapEntry) throw new Error(`No .scmap file found in ${mapFolderPath}`);
        scmapEntryName = scmapEntry.name;
        scmapPath = `${mapFolderPath}\\${scmapEntry.name}`;

        setGenerationProgress({ current: 1, total: chunks.length + 2, file: `Unpacking ${scmapEntry.name}...` });
        const unpackRes = await electronAPI().invoke('scmap-unpack', { scmapPath });
        if (!unpackRes.success) throw new Error(`Unpack failed: ${unpackRes.error}`);
        unpackedFolder = unpackRes.outputFolder;
        // The chunks go next to the map's own props.lua: number them after it.
        startIndex = propsStartIndex(await listDir(unpackedFolder));

        const snapBeforeRes = await electronAPI().invoke('scmap-snapshot-folder', { folderPath: unpackedFolder });
        snapBefore = snapBeforeRes?.snapshot ?? null;
      }

      for (let i = 0; i < chunks.length; i++) {
        const fileName = startIndex === 0 && i === 0 ? 'props.lua' : `props${startIndex + i + 1}.lua`;
        setGenerationProgress({ current: i + 1, total: chunks.length + (exportRawLua ? 0 : 2), file: `Writing ${fileName}...` });
        const destDir = exportRawLua ? mapFolderPath : unpackedFolder;
        await writeFile(`${destDir}\\${fileName}`, buildPropLuaChunk(chunks[i]));
        writtenFiles.push(fileName);
      }

      if (!exportRawLua) {
        const snapAfterRes = await electronAPI().invoke('scmap-snapshot-folder', { folderPath: unpackedFolder });
        const snapAfter = snapAfterRes?.snapshot ?? null;
        if (snapBefore && snapAfter) onRecordSnapshot('rockerosion', finalMapName, snapBefore, snapAfter);

        setGenerationProgress({ current: chunks.length + 1, total: chunks.length + 2, file: `Repacking ${scmapEntryName}...` });
        const mapNameForPack = unpackedFolder.split(/[\\/]/).pop();
        const packRes = await electronAPI().invoke('scmap-pack', { mapName: mapNameForPack });
        if (!packRes.success) throw new Error(`Pack failed: ${packRes.error}`);
        const copyBackRes = await electronAPI().invoke('copy-file', { src: packRes.outputPath, dest: scmapPath });
        if (!copyBackRes?.success) throw new Error('Failed to copy repacked .scmap back');
      }

      if (generateReadme) {
        const byRuleName = {};
        Object.entries(markersByBlueprint).forEach(([bp, data]) => {
          const name = data.ruleName || 'Unnamed';
          if (!byRuleName[name]) byRuleName[name] = [];
          byRuleName[name].push({ bp, count: data.markers.length });
        });
        const propTable = [];
        Object.keys(byRuleName).sort().forEach(name => {
          const ruleEntries = byRuleName[name];
          const totalCount = ruleEntries.reduce((sum, e) => sum + e.count, 0);
          propTable.push(`  ${name.padEnd(25)} ${String(totalCount).padStart(6)}`);
          ruleEntries.forEach(({ bp, count }) => propTable.push(`    ${String(count).padStart(6)}  ${bp}`));
          propTable.push(`  ${'-'.repeat(80)}`);
        });
        const readmeContent = buildReadme({
          tool: 'Rock Erosion Tab',
          mapName: finalMapName,
          mapSize: `${mapSize} × ${mapSize} (${kmLabel(mapSize)} km)`,
          sections: [
            { title: 'OUTPUT SUMMARY', entries: [
              ['Total Rocks', total],
              ['Mode', exportRawLua ? 'props.lua (written to map folder, no SCMAP)' : 'SCMAP (props injected directly)'],
              ['Files', writtenFiles.join(', ')],
            ]},
            { title: 'RULE BREAKDOWN', lines: [
              `  ${'Rule Name'.padEnd(25)} ${'Count'.padStart(6)}`,
              `  ${'─'.repeat(50)}`,
              ...propTable,
              `  ${'─'.repeat(50)}`,
            ]},
          ],
        });
        await writeReadme(`${mapFolderPath}\\RockErosion_Generation_README.txt`, readmeContent);
      }

      const currentSettings = await electronAPI().invoke('settings-load');
      if (currentSettings?.autoOpenExportFolder) {
        await electronAPI().invoke('open-folder', { folderPath: mapFolderPath });
      }

      await luxuryAlert(
        exportRawLua
          ? `✓ ${total} rocks written to map folder (${writtenFiles.join(', ')}) — SCMAP not modified.`
          : `✓ ${total} rocks injected into ${scmapEntryName} successfully!`,
        'Generation Complete', 'success'
      );
    } catch (error) {
      await luxuryAlert('Error: ' + error.message, 'Error', 'error');
    } finally {
      setIsGenerating(false);
      setGenerationProgress({ current: 0, total: 0, file: '' });
    }
  };

  // ─── SECTION PROPS ───────────────────────────────────────────────────────────

  const configProps = {
    mapName, setMapName, mapInfo,
    gridResolution, setGridResolution,
    onRandomize: handleRandomize,
    keepAway, setKeepAway, keepAwayZones: exclusions,
  };

  const channelsProps = {
    channels, onChannelUpload, onChannelClear, onToggleInvert,
    heightmap, onHeightmapUpload, onHeightmapClear,
  };

  const rulesProps = {
    rules, selectedRule, setSelectedRule,
    availableColors, showColorPicker, setShowColorPicker,
    hasChannel,
    deleteAllRules, addRule, deleteRule, updateRule, updateChannelPref,
    updateBlueprintPath, deleteBlueprintPath,
    onOpenBlueprintLibrary: (index) => setShowLibrary(index),
  };

  const exportProps = {
    isReady: rules.some(r => r.blueprintPaths.some(p => p.trim())),
    generateFiles, isGenerating,
    progressText: generationProgress.total ? `${generationProgress.current}/${generationProgress.total} · ${generationProgress.file}` : 'Generating…',
    notes: placementWarnings,
    generateReadme, setGenerateReadme, exportRawLua, setExportRawLua,
  };

  const sectionContent = {
    config:   <RockErosionConfiguration {...configProps} />,
    channels: <RockErosionChannels {...channelsProps} />,
    rules:    <><PresetBar {...presets} title="Rule-set presets" /><RockErosionRules {...rulesProps} /></>,
    export:   <RockErosionExport {...exportProps} />,
  };

  const previewSlot = (
    <MapPreview
      render3d={render3d}
      previewLoading={previewLoading}
      previewImageData={previewImageData}
      onUploadClick={() => fileInputRef.current?.click()}
      fileInputRef={fileInputRef}
      onImageUpload={handleImageUpload}
      controls={<>
        <Dropdown options={overlayOptions} value={overlay} onChange={setOverlay} ariaLabel="Map overlay" />
        <MirrorDropdown value={mirrorMode} onChange={setMirrorMode} triggerRef={mirrorModeRef} />
      </>}
      subtitle="Map Preview"
      canvasRef={canvasRef}
      containerRef={canvasContainerRef}
      markers={[]}
      onMarkerDelete={() => {}}
      legendTitle={reclaimTitle}
      legendRows={rules.map(rule => {
        const ruleMarkers = rockMarkers.filter(m => m.ruleId === rule.id);
        const totalMass   = ruleMarkers.reduce((sum, m) => sum + (m.mass   || 0), 0);
        const totalEnergy = ruleMarkers.reduce((sum, m) => sum + (m.energy || 0), 0);
        return {
          id: rule.id,
          color: rule.color,
          label: rule.name || 'Unnamed Rule',
          pts: ruleMarkers.length,
          meta: (totalMass || totalEnergy)
            ? `${totalMass.toLocaleString()} M · ${totalEnergy.toLocaleString()} E`
            : undefined,
        };
      })}
      legendCollapsible
      legendCollapsed={legendCollapsed}
      onToggleLegend={() => setLegendCollapsed(c => !c)}
      selectedLegendId={rules[selectedRule]?.id}
      onLegendSelect={(id, idx) => setSelectedRule(idx)}
    />
  );

  const sections = [
    { id: 'config',   index: '01', label: 'Configuration',   desc: 'Set the map name, grid resolution and size variance.', done: !!mapName.trim() },
    { id: 'channels', index: '02', label: 'Erosion Channels', desc: "Upload Gaea's slope, flow, curvature, deposition and heightmap exports.", done: Object.values(channels).some(Boolean) },
    { id: 'rules',    index: '03', label: 'Placement Rules',  desc: 'Define named rules — rockfall below the cliffs or a mask scatter, each with its blueprint pool.', count: rockMarkers.length, done: rules.some(r => r.blueprintPaths.some(p => p.trim())) },
    { id: 'export',   index: '04', label: 'Export',          desc: 'Generate rock props and inject them into the .scmap.' },
  ];

  return (
    <div className="rockerosion-tab trace-tab">
      {showLibrary !== null && (
        <PropsLibraryOverlay
          mapName={mapName}
          mapsFolder={mapsFolderPath}
          onConfirm={handlePropsLibraryConfirm}
          onClose={() => setShowLibrary(null)}
          accentColor="var(--rockerosion-color)"
          accentGlow="var(--rockerosion-glow)"
        />
      )}

      {showLibrary === null && (
        <RockErosionHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />
      )}

      <TabLayout
        sections={sections}
        activeSection={activeSection}
        onSelect={setActiveSection}
        asideSlot={previewSlot}
        asideCaption={null}
        ghostLabel="EROSION"
        navLabel="Rock Erosion console navigation"
      >
        {sectionContent[activeSection]}
      </TabLayout>

      <RockErosionHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        contextLabel={sections.find(sec => sec.id === activeSection)?.label || ''}
        mapContext={mapName}
      />
    </div>
  );
};

export default RockErosionTab;

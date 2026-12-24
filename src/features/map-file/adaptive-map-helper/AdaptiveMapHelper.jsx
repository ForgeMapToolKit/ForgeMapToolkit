import { useState, useEffect, useRef } from "react";
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import './AdaptiveMapHelper.css';
import { AdaptiveMapHelperHelp, AdaptiveMapHelperHelpButton } from './Help.jsx';
import TabLayout from '../../../design-system/components/tab-layout/TabLayout';
import { OutputChecklist } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { usePersistentState, useMapInfo, useScmapPreview, writeFile } from '../../../shared/map-logic';
import { primeMapFolders } from '../../../shared/map-logic/mapFolders.js';
import { luxuryAlert } from '../../../design-system/components/notifications/notifications';
import { generateReadme as buildReadme, writeReadme } from '../../../shared/readmeGenerator';
import MapCanvas from './MapCanvas.jsx';
import Assign3D from './Assign3D.jsx';
import { markerId } from './assign.js';
import useMap3dPreview from '../../../shared/terrain3d/useMap3dPreview.jsx';
import Switch from '../../../design-system/components/switch/Switch.jsx';
import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
import {
  ICON_MASS, ICON_ENERGY, ICON_ACU, getAcuIcon,
  parseSaveLua, generateOptionsLua, generateScriptLua, generateTablesLua,
  ARMY_COLORS,
} from './luaGenerators';
import { electronAPI } from '../../../ipc';
import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

const SECTIONS = [
  { id: 'canvas', index: '01', label: 'Canvas', desc: 'Assign mass and hydrocarbon markers to armies on the map.' },
  { id: 'export', index: '02', label: 'Export',  desc: 'Choose export options and generate the adaptive map files.' },
];

// ── Main Component ───────────────────────────────────────────────────────────
export default function AdaptiveMapHelper({ settings, shared={}, onSharedChange=()=>{} }) {

  const [mapName, setMapName] = usePersistentState(shared, 'amh_mapName', '', onSharedChange);

  const [parsed,        setParsed]        = useState(null);
  const [assignments,   setAssignments]   = useState({});
  // The folder Generate just renamed the map to: the same map, so what was
  // assigned stays. Any other name starts with nothing assigned.
  const renamedTo = useRef(null);
  const [activeSection, setActiveSection] = useState('canvas');
  const [generatedCode, setGeneratedCode] = useState('');

  const { mapInfo, frame } = useMapInfo({ mapName, mapsFolderPath: settings?.mapsFolder, settings });
  const {
    previewImageData: previewDataUrl,
  } = useScmapPreview({ mapName, mapsFolderPath: settings?.mapsFolder, settings });
  const [mirrorMode,    setMirrorMode]    = useState(false);
  // Both views assign: 2D on the flat preview, 3D on the map as the game
  // draws it (Assign3D.jsx), with the same popup, quick-assign and mirror.
  const [view3d, setView3d] = usePersistentState(shared, 'amh_view3d', false, onSharedChange);
  // Where the 3D view's layer switches go: the toolbar's right end.
  const [layersEl, setLayersEl] = useState(null);
  const render3d = useMap3dPreview({ mapName, mapsFolderPath: settings?.mapsFolder, settings, frame, layerKey: 'amh', armyColors: true });
  const [quickArmy,     setQuickArmy]     = useState(null); // army key or null
  const [adaptiveStatus, setAdaptiveStatus] = useState(null); // null | 'running' | 'done' | 'error' | 'already'
  const [adaptiveMsg,    setAdaptiveMsg]    = useState('');
  const [tablesOnly,     setTablesOnly]     = useState(false);
  const [generateReadme, setGenerateReadme] = useState(settings?.generateReadme !== false);
  const [showHelp,       setShowHelp]       = useState(false);

  // Check whether the current mapName already has the adaptive_ prefix
  const isAlreadyAdaptive = (() => {
    const n = (mapName || '').trim().toLowerCase();
    // Extract the base name without .vNNNN
    const base = n.replace(/\.v\d{4}$/, '');
    return base.startsWith('adaptive_');
  })();


  // Parse _save.lua for army/mass/hydrocarbon markers — tab-specific parsing,
  // no shared MapLogic hook covers this.
  useEffect(() => {
    const name   = (mapName||'').trim();
    const folder = (settings?.mapsFolder||'').trim();
    if (!name||!folder) { setParsed(null); return; }
    const finalName     = finalizeMapName(name);
    const mapFolderPath = folder+'\\'+finalName;

    electronAPI().invoke('list-dir',{dirPath:mapFolderPath}).then(async res=>{
      if (!res?.success) { setParsed(null); return; }
      const saveEntry = res.entries.find(e=>!e.isDirectory&&e.name.toLowerCase().endsWith('_save.lua'));
      if (!saveEntry) { setParsed(null); return; }
      const fileRes = await electronAPI().invoke('read-file',{path:mapFolderPath+'\\'+saveEntry.name});
      if (fileRes?.success&&fileRes.content) {
        setParsed(parseSaveLua(fileRes.content));
        if (renamedTo.current !== name) setAssignments({});
      }
      else setParsed(null);
    }).catch(()=>setParsed(null));
  }, [mapName, settings?.mapsFolder]);

  const armyList   = parsed ? Object.keys(parsed.armies).sort((a,b)=>parseInt(a.replace('ARMY_',''))-parseInt(b.replace('ARMY_',''))) : [];
  const maxPlayers = armyList.filter(a=>a!=='ARMY_17').length;
  // Export shows the tables.lua live; "saved" while the file written last
  // still says the same.
  const liveTables  = parsed ? generateTablesLua(armyList, assignments, maxPlayers) : '';
  const tablesSaved = !!generatedCode && generatedCode === liveTables;
  const tablesFile  = `${(finalizeMapName((mapName || '').trim()) || 'map').replace(/\.v\d{4}$/, '')}_tables.lua`;

  const removeAssignment = key => setAssignments(prev=>{ const n={...prev}; delete n[key]; return n; });

  // ── README ──────────────────────────────────────────────────────────────────
  const buildAmhReadme = (finalName, mapsFolder, writtenFiles) => {
    const spwnMex = {}, spwnHydro = {};
    Object.entries(assignments).forEach(([key, a]) => {
      if (!a?.army) return;
      const bucket = a.type === 'spawnHydro' ? spwnHydro : spwnMex;
      (bucket[a.army] ||= []).push(markerId(key));
    });

    const armyLines = [];
    armyList.filter(a => a !== 'ARMY_17').forEach(army => {
      const mex   = spwnMex[army]   || [];
      const hydro = spwnHydro[army] || [];
      if (mex.length === 0 && hydro.length === 0) return;
      armyLines.push(`  ${army}`);
      if (mex.length)   armyLines.push(`    Mass       : ${mex.join(', ')}`);
      if (hydro.length) armyLines.push(`    Hydrocarbon: ${hydro.join(', ')}`);
    });

    return buildReadme({
      tool:    'Adaptive Map Helper',
      mapName: finalName,
      mapSize: mapInfo?.ok ? `${frame.width} × ${frame.height} (${mapInfo.km} km)` : '—',
      sections: [
        { title: 'MAP SETTINGS (extra)', entries: [['Maps Folder', mapsFolder]] },
        { title: 'FILES WRITTEN',        lines: writtenFiles.map(f => `  ${f}`) },
        {
          title:   'ARMY ASSIGNMENTS',
          entries: [['Players', maxPlayers], ['Assigned', `${assigned} / ${totalMarkers} markers`]],
          lines:   ['', ...armyLines],
        },
      ],
      footer: [
        'Creative Commons Attribution-NonCommercial 4.0 International',
        'Copyright (c) 2026 timmasalme',
        '',
        'This file was generated by ForgeMapToolkit for your personal use.',
        'ForgeMapToolkit · https://github.com/ForgeMapToolKit/ForgeMapToolkit',
      ],
    });
  };

  // ── Write tables.lua (+ options/script unless tablesOnly, + README if enabled) ──
  const writeGeneratedFiles = async (mapFolderPath, baseName, finalName, mapsFolder) => {
    const tables = generateTablesLua(armyList, assignments, maxPlayers);
    setGeneratedCode(tables);

    const writtenFiles = [`${baseName}_tables.lua`];
    const writes = [
      writeFile(`${mapFolderPath}\\${baseName}_tables.lua`, tables),
    ];

    if (!tablesOnly) {
      const options = generateOptionsLua();
      // Pass the full versioned name so the import path uses the correct version suffix
      const script = generateScriptLua(finalName);
      writtenFiles.push(`${baseName}_options.lua`, `${baseName}_script.lua`);
      writes.push(
        writeFile(`${mapFolderPath}\\${baseName}_options.lua`, options),
        writeFile(`${mapFolderPath}\\${baseName}_script.lua`, script),
      );
    }

    if (generateReadme) {
      const readme = buildAmhReadme(finalName, mapsFolder, writtenFiles);
      writes.push(
        writeReadme(`${mapFolderPath}\\AdaptiveMapHelper_Generation_README.txt`, readme),
      );
    }

    try {
      await Promise.all(writes);
    } catch (e) {
      console.error('[AMH] write-file failed:', e);
      await luxuryAlert(`Not every file could be written to ${mapFolderPath}:\n${e.message}`, 'Generate Failed', 'error');
    }
  };

  const handleGenerate = async () => {
    if (!parsed) return;

    // ── Auto-rename to adaptive_ BEFORE writing files ─────────────────────────
    // If the map folder doesn't have the adaptive_ prefix yet, rename it first
    // so the generated files land in the correctly-named folder.
    if (!isAlreadyAdaptive) {
      const name   = (mapName||'').trim();
      const folder = (settings?.mapsFolder||'').trim();
      if (name && folder) {
        const finalName     = finalizeMapName(name);
        const mapFolderPath = folder + '\\' + finalName;

        setAdaptiveStatus('running');
        setAdaptiveMsg('');

        try {
          const res = await electronAPI().invoke('make-map-adaptive', { mapFolder: mapFolderPath });

          if (res?.success && !res.alreadyAdaptive) await primeMapFolders(folder); // the renamed folder is a known one now
          if (res?.alreadyAdaptive) {
            setAdaptiveStatus('already');
            setAdaptiveMsg('Map already has the adaptive_ prefix.');
          } else if (res?.success) {
            renamedTo.current = res.newFolderName;
            setMapName(res.newFolderName);
            setAdaptiveStatus('done');
            setAdaptiveMsg(
              `✓ Renamed to ${res.newFolderName}` +
              ` · ${res.renamedFiles?.length ?? 0} files · ${res.patchedFiles?.length ?? 0} Lua files patched`
            );
            // Continue generate with the new (adaptive_) map name
            const adaptiveFinalName = res.newFolderName;
            const adaptiveBaseName  = adaptiveFinalName.replace(/\.v\d{4}$/, '');
            const adaptiveFolder    = folder + '\\' + adaptiveFinalName;
            await writeGeneratedFiles(adaptiveFolder, adaptiveBaseName, adaptiveFinalName, folder);
            return;
          } else {
            throw new Error(res?.error || 'Rename failed');
          }
        } catch (e) {
          setAdaptiveStatus('error');
          setAdaptiveMsg(String(e?.message || e));
          // The original map stays as it is: the files belong in the adaptive_ one.
          await luxuryAlert(`The map could not be renamed to its adaptive_ name, so no files were written:\n${e?.message || e}`, 'Generate Failed', 'error');
          return;
        }
      }
    }

    // ── Write files (map is already adaptive, so no rename was needed) ───
    const name   = (mapName||'').trim();
    const folder = (settings?.mapsFolder||'').trim();
    if (!name||!folder) return;
    const finalName     = finalizeMapName(name);
    const mapFolderPath = folder+'\\'+finalName;
    const baseName = finalName.replace(/\.v\d{4}$/, '');

    await writeGeneratedFiles(mapFolderPath, baseName, finalName, folder);
  };

  const assigned     = Object.keys(assignments).length;
  const totalMarkers = parsed ? Object.keys(parsed.mass).length + Object.keys(parsed.hydro).length : 0;

  // ── Band content — Canvas ────────────────────────────────────────────────
  // Row 1 (topBar): identity only — map name + the mass/hydro/army/assigned
  // legend; the name's + Metadata sits beside it, as under the name in every
  // other tab (MapNameField). Row 2 (toolbar): status feedback, mirror and
  // as in every map preview: on the left the view, the 3D switch and its
  // layers; on the right the tab's own controls, status, mirror and
  // quick-assign.
  const canvasTopBar = (
    <>
      <MapNameField inline value={mapName} onChange={setMapName} mapInfo={mapInfo}
        placeholder="Map name — e.g. Hades_Dust.v0002" />
      <div className="amh-topbar-spacer" />
      {parsed&&(
        <div className="ctrl-mapinfo">
          <img src={ICON_MASS}   alt="" className="amh-stat-icon" />
          <span>{Object.keys(parsed.mass).length}</span>
          <span className="ctrl-mapinfo-sep">·</span>
          <img src={ICON_ENERGY} alt="" className="amh-stat-icon" />
          <span>{Object.keys(parsed.hydro).length}</span>
          <span className="ctrl-mapinfo-sep">·</span>
          <img src={ICON_ACU} alt="" className="amh-stat-icon" />
          <span>{maxPlayers}</span>
          <span className="ctrl-mapinfo-sep">·</span>
          <span className="amh-stat-assigned">{assigned} / {totalMarkers} assigned</span>
        </div>
      )}
    </>
  );

  const canvasToolbar = (
    <>
      <Switch inline value={view3d} onChange={setView3d} label="3D"
        title="The map in 3D, with the game's shaders. Assigning works there too." />
      {view3d && <div className="amh-layers-slot" ref={setLayersEl} />}
      <div className="amh-topbar-spacer" />
      {mapName&&!settings?.mapsFolder&&<span className="ctrl-badge ctrl-badge--err">Maps folder not set</span>}
      {mapInfo&&!mapInfo.ok&&(
        <span className="ctrl-badge ctrl-badge--err">Map not found — check name or Maps Folder in Settings</span>
      )}
      {(adaptiveStatus === 'done' || adaptiveStatus === 'already') && (
        <span className="ctrl-badge ctrl-badge--ok">{adaptiveMsg}</span>
      )}
      {adaptiveStatus === 'error' && (
        <span className="ctrl-badge ctrl-badge--err">{adaptiveMsg}</span>
      )}
      <Switch inline value={mirrorMode} onChange={setMirrorMode} label="Mirror"
        title="Mirror Mode: assign clicked marker + its map-centre mirror" />
      <div className="amh-qa-wrap">
        <span className="amh-qa-label">Quick</span>
        {armyList.filter(a=>a!=='ARMY_17').map(army=>{
          const idx=parseInt(army.replace('ARMY_',''))-1;
          const col=ARMY_COLORS[idx%ARMY_COLORS.length];
          return (
            <button key={army}
              className={`amh-qa-btn${quickArmy===army?' active':''}`}
              style={{'--qcol':col}}
              title={`Quick-assign → ${army}`}
              onClick={()=>setQuickArmy(q=>q===army?null:army)}>
              <img src={getAcuIcon(idx)} alt="" className="amh-qa-icon"/>
              <span>{idx+1}</span>
            </button>
          );
        })}
      </div>
    </>
  );

  // ── Band content — Export ────────────────────────────────────────────────
  // (Live status now lives in the standby-field readout below, next to the
  // form — no need to repeat it in the topBar too.)
  const exportTopBar = (
    <span className="amh-code-label">Export Options</span>
  );

  // Stays on layoutMode="w" (same as Canvas) — switching layoutMode
  // dynamically on one TabLayout instance is a pattern nothing else in the
  // app uses, and it was the one thing that differed about this section
  // when the Export tab was reported buggy.
  const topBar          = activeSection === 'canvas' ? canvasTopBar : exportTopBar;
  const toolbar         = activeSection === 'canvas' ? canvasToolbar : undefined;
  const canvasToolbarOn = activeSection === 'canvas';

  return (
    <div className="amh-tab trace-tab">
      <AdaptiveMapHelperHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />

      <TabLayout
        layoutMode="w"
        sections={SECTIONS}
        activeSection={activeSection}
        onSelect={setActiveSection}
        navLabel="Adaptive Map Helper navigation"
        canvasToolbar={canvasToolbarOn}
        topBar={topBar}
        toolbar={toolbar}
      >
        {activeSection === 'canvas' && (
          !parsed ? (
            <div className="amh-empty-state">
              <div className="amh-empty-icon">⬡</div>
              <div className="amh-empty-title">{mapName?'Loading save.lua…':'Enter a map name above to begin'}</div>
              <div className="amh-empty-sub">{mapName?`Searching in ${settings?.mapsFolder||'(no maps folder set)'}` :'The _save.lua will be read automatically'}</div>
            </div>
          ) : view3d ? (
            <Assign3D
              render3d={render3d}
              toolbar={layersEl}
              parsed={parsed}
              frame={frame}
              assignments={assignments}
              armyList={armyList}
              armyColors={ARMY_COLORS}
              onAssign={(key,asgn)=>setAssignments(prev=>({...prev,[key]:asgn}))}
              onRemove={removeAssignment}
              mirrorMode={mirrorMode}
              quickArmy={quickArmy}
            />
          ) : (
            <MapCanvas
              parsed={parsed}
              frame={frame}
              assignments={assignments}
              armyList={armyList}
              armyColors={ARMY_COLORS}
              onAssign={(key,asgn)=>setAssignments(prev=>({...prev,[key]:asgn}))}
              onRemove={removeAssignment}
              previewDataUrl={previewDataUrl}
              mirrorMode={mirrorMode}
              quickArmy={quickArmy}
            />
          )
        )}

        {activeSection === 'export' && (
          <div className="amh-export-content">
            <div className="workspace-column amh-export-column">
              <div className="ctrl-col">
                <OutputChecklist
                  items={[
                    { label: 'Tables.lua Only', sub: 'Skip options.lua and script.lua', checked: tablesOnly, onToggle: () => setTablesOnly(v => !v) },
                    { label: 'Generate README', checked: generateReadme, onToggle: () => setGenerateReadme(v => !v) },
                  ]}
                  ready={!!parsed}
                  onCommit={handleGenerate}
                  commitLabel="Generate & Save Files"
                  commitAriaLabel="Generate adaptive map files"
                  readyText={`${assigned} / ${totalMarkers} assigned`}
                  notReadyText="Load a map first"
                />
              </div>
            </div>
            {/* The tables.lua the assignments make, live, beside the options
               that write it: what Generate will save, before it does. */}
            <div className="amh-tables-content amh-export-tables">
              <div className="amh-tables-head">
                <span className="amh-code-label">{tablesFile}</span>
                {tablesSaved && <span className="ctrl-badge ctrl-badge--ok">saved</span>}
                <div className="amh-topbar-spacer" />
                {liveTables && (
                  <button className="ctrl-btn-meta" onClick={() => navigator.clipboard.writeText(liveTables)}>Copy</button>
                )}
              </div>
              {liveTables ? (
                <pre className="amh-code-pre">{liveTables}</pre>
              ) : (
                <div className="amh-code-empty">
                  <div className="amh-code-empty-icon">{'{ }'}</div>
                  <span>Load a map first: switch to Canvas and enter a map name.</span>
                </div>
              )}
            </div>
          </div>
        )}

      </TabLayout>

      <AdaptiveMapHelperHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        contextLabel={SECTIONS.find(sec => sec.id === activeSection)?.label || ''}
        mapContext={mapName}
      />
    </div>
  );
}

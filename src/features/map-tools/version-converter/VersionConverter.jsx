import React, { useState, useEffect } from 'react';
import TabLayout from '../../../design-system/components/tab-layout/TabLayout';
import '../../../design-system/index.css';
import '../../../design-system/shared.css';
import '../../../design-system/trace.css';
import './VersionConverter.css';
import { luxuryAlert, luxuryConfirm } from '../../../design-system/components/notifications/notifications';
import { usePersistentState, useMapInfo, finalizeMapName } from '../../../shared/map-logic';
import { ConverterHelp, ConverterHelpButton } from './Help.jsx';
import ConverterConfiguration from './Configuration.jsx';
import ConverterOutput from './Output.jsx';
import ConverterChanges from './Changes.jsx';
import { VERSIONS, versionMeta } from './versions.js';
import { electronAPI } from '../../../ipc';

/**
 * Version Converter — rewrite a map's .scmap into another format version.
 *
 * The map is not unpacked. A version conversion changes the layout of the binary
 * and nothing inside it, so the main process reads the file, reshapes the parsed
 * map and writes it back in one step (electron/modules/scmap-convert.js). What
 * this tab owns is the part that needs a person: reading the plan out loud before
 * anything is written, because every conversion loses whatever the target version
 * has nowhere to store.
 */

const VersionConverterTab = ({ settings, shared = {}, onSharedChange = () => {} }) => {
  const s = shared;

  // ── Shared State ────────────────────────────────────────────────────────────

  const [mapName,          setMapName]          = usePersistentState(s, 'vc_mapName', '', onSharedChange);
  const [mapsFolderPath,   setMapsFolderPath]   = usePersistentState(s, 'vc_mapsFolderPath', settings?.mapsFolder ?? '', onSharedChange);
  const [targetVersion,    setTargetVersion]    = usePersistentState(s, 'vc_targetVersion', 60, onSharedChange);
  const [createNewVersion, setCreateNewVersion] = usePersistentState(s, 'vc_createNewVersion', true, onSharedChange);
  const [keepBackup,       setKeepBackup]       = usePersistentState(s, 'vc_keepBackup', true, onSharedChange);

  // ── Settings Sync ───────────────────────────────────────────────────────────

  useEffect(() => {
    if (settings?.mapsFolder) setMapsFolderPath(settings.mapsFolder);
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Local UI State ──────────────────────────────────────────────────────────

  const [running,       setRunning]       = useState(false);
  const [activeSection, setActiveSection] = useState('configuration');
  const [showHelp,      setShowHelp]      = useState(false);

  const [scmapPath,  setScmapPath]  = useState(null);
  const [scmapError, setScmapError] = useState(null);
  const [inspection, setInspection] = useState(null);   // { version, width, height, convertible }
  const [plan,       setPlan]       = useState(null);   // { from, to, notes }
  const [planning,   setPlanning]   = useState(false);

  const { mapInfo } = useMapInfo({ mapName, mapsFolderPath, settings });

  // ── Locate the .scmap and read its version ──────────────────────────────────
  // Header only. useMapInfo reads _save.lua, which says nothing about the binary
  // format the terrain is stored in — and a co-op placeholder passes that read
  // while having no terrain at all.

  useEffect(() => {
    const name   = (mapName || '').trim();
    const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
    if (!name || !folder) {
      setScmapPath(null); setScmapError(null); setInspection(null);
      return;
    }

    let cancelled = false;
    const mapFolderPath = folder + '\\' + finalizeMapName(name);

    electronAPI()
      .invoke('mr-find-scmap', { mapFolder: mapFolderPath })
      .then(async (res) => {
        if (cancelled) return;
        if (!res?.success) {
          setScmapPath(null);
          setScmapError(res?.error || 'No .scmap found.');
          setInspection(null);
          return;
        }
        setScmapPath(res.scmapPath);
        const info = await electronAPI().invoke('scmapv-inspect', { scmapPath: res.scmapPath });
        if (cancelled) return;
        setScmapError(info?.success ? (info.error ?? null) : (info?.error || 'Cannot read the map header.'));
        setInspection(info?.success ? info : null);
      })
      .catch(() => {
        if (cancelled) return;
        setScmapPath(null); setScmapError(null); setInspection(null);
      });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapName, mapsFolderPath, settings?.mapsFolder]);

  // ── Plan the conversion ─────────────────────────────────────────────────────
  // Which blocks a conversion loses depends on what this map has in them — a v56
  // map with nothing painted above Stratum3 loses nothing going to v53, one with
  // four upper strata loses four layers. So the plan is read from the file rather
  // than derived from the two version numbers, which means parsing it in full.

  useEffect(() => {
    const source = inspection?.version;
    if (!scmapPath || !inspection?.convertible || source === targetVersion) {
      setPlan(null); setPlanning(false);
      return;
    }

    let cancelled = false;
    setPlanning(true);

    electronAPI()
      .invoke('scmapv-plan', { scmapPath, targetVersion })
      .then(res => {
        if (cancelled) return;
        setPlan(res?.success ? res : null);
        if (!res?.success && res?.error) setScmapError(res.error);
        setPlanning(false);
      })
      .catch(() => { if (!cancelled) { setPlan(null); setPlanning(false); } });

    return () => { cancelled = true; };
  }, [scmapPath, inspection, targetVersion]);

  // ── Computed ────────────────────────────────────────────────────────────────

  const sourceVersion = inspection?.version ?? null;
  // Dimensions come from the .scmap header, not from _save.lua: the header is a
  // measurement of the terrain that follows it, and the two do disagree in
  // shipped maps.
  const mapWidth    = inspection?.width  ?? mapInfo?.mapSize ?? null;
  const mapHeight   = inspection?.height ?? mapInfo?.mapSize ?? null;
  const sameVersion = sourceVersion !== null && sourceVersion === targetVersion;
  const losses      = plan?.notes?.filter(n => n.level === 'loss') ?? [];

  // Why the commit is blocked, in words, next to the button that is blocked —
  // the condition is usually set in section 01 and would otherwise have to be
  // hunted for from section 02.
  const blocked =
    running               ? null
  : !mapName.trim()       ? { short: 'No Map',
                              text: 'Enter a map name in section 01.' }
  : !mapInfo?.ok          ? { short: 'No Map',
                              text: `No map folder or _save.lua found for "${mapName}". Check the name in section 01.` }
    // A version outside 53/56/60 is not a missing or damaged file — the terrain is
    // there and readable, it is the layout that is one this toolkit has never been
    // able to parse. Two different problems deserve two different words.
  : scmapError            ? { short: inspection && !inspection.convertible ? 'Unknown Format' : 'No Terrain',
                              text: scmapError }
  : !inspection           ? { short: 'Reading…',
                              text: 'Still reading the map header.' }
  : sameVersion           ? { short: 'Same Version',
                              text: `This map is already version ${targetVersion}. Pick a different target in section 01.` }
  : planning              ? { short: 'Planning…',
                              text: 'Still reading the map to work out what the conversion changes.' }
  : !plan                 ? { short: 'No Plan',
                              text: 'The conversion could not be planned — see the message in section 01.' }
  : null;

  const canConvert = !blocked && !running;

  // ── Convert Handler ─────────────────────────────────────────────────────────

  const handleConvert = async () => {
    if (!canConvert) return;
    const folder    = (mapsFolderPath || settings?.mapsFolder || '').trim();
    const mapFolder = folder + '\\' + finalizeMapName(mapName);

    const lossLines = losses.length
      ? losses.map(n => `• ${n.title}`).join('\n')
      : null;

    const confirmed = await luxuryConfirm({
      title:   `Convert to v${targetVersion}`,
      message:
        `Rewrite "${mapName}" from version ${sourceVersion} to version ${targetVersion}?\n\n` +
        (createNewVersion
          ? 'A new map version will be created. The original folder is untouched.'
          : 'This overwrites the .scmap in place.' +
            (keepBackup ? ' The original is kept beside it as a .bak file.' : ' No backup is kept.')) +
        (lossLines
          ? `\n\nv${targetVersion} cannot store the following, and ${losses.length === 1 ? 'it is' : 'they are'} ` +
            `dropped:\n${lossLines}\n\nThis is not reversible by converting back.`
          : `\n\nNothing is lost in this direction — v${targetVersion} can hold everything this map stores.`),
      type:         losses.length ? 'error' : 'warning',
      confirmLabel: `Convert to v${targetVersion}`,
    });
    if (!confirmed) return;

    setRunning(true);

    try {
      let activeMapFolder = mapFolder;
      let newVersionName  = null;

      if (createNewVersion) {
        const dup = await electronAPI().invoke('mr-duplicate-map-version', { mapFolder });
        if (!dup.success) throw new Error(dup.error);
        activeMapFolder = dup.newMapFolder;
        newVersionName  = dup.newVersionName;
      }

      // The duplicate has its own .scmap, so the path is resolved again rather
      // than reusing the one the inspection found in the original folder.
      const find = await electronAPI().invoke('mr-find-scmap', { mapFolder: activeMapFolder });
      if (!find.success) throw new Error(find.error);

      const res = await electronAPI().invoke('scmapv-convert', {
        scmapPath: find.scmapPath,
        targetVersion,
        // A fresh duplicate already is the backup; a second copy inside it would
        // only be a stale .bak nobody asked for.
        backup: createNewVersion ? false : keepBackup,
      });
      if (!res.success) throw new Error(res.error);

      // The .scmap just changed size; bring the map's own manifest back in step.
      await electronAPI().invoke('mr-refresh-checksums', { mapFolder: activeMapFolder });

      if (newVersionName) setMapName(newVersionName);
      else setInspection(prev => (prev ? { ...prev, version: targetVersion } : prev));

      const kb = (n) => `${(n / 1048576).toFixed(1)} MB`;
      const changed = res.notes?.length
        ? '\n\n' + res.notes.map(n => `${n.level === 'loss' ? '−' : '+'} ${n.title}: ${n.text}`).join('\n\n')
        : '';

      await luxuryAlert({
        title:   'Conversion Complete',
        message:
          `"${newVersionName || mapName}" is now version ${res.to} (was ${res.from}).\n\n` +
          `${kb(res.bytesBefore)} → ${kb(res.bytesAfter)}.` +
          (res.backupPath ? `\n\nThe original was kept as ${res.backupPath.split('\\').pop()}.` : '') +
          changed +
          `\n\nOnly the .scmap was rewritten. The map's Lua files carry no format version, ` +
          `so nothing else in the folder needed to change.`,
        type:    'success',
      });

    } catch (err) {
      await luxuryAlert({ title: 'Conversion Failed', message: err.message, type: 'error' });
    } finally {
      setRunning(false);
    }
  };

  // ── Aside — the plan ────────────────────────────────────────────────────────

  const asideSlot = (
    <ConverterChanges
      sourceVersion={sourceVersion}
      targetVersion={targetVersion}
      sameVersion={sameVersion}
      planning={planning}
      notes={plan?.notes ?? []}
    />
  );

  // ── Sections ────────────────────────────────────────────────────────────────

  const sections = [
    {
      id: 'configuration', index: '01', label: 'Configuration',
      desc: 'Select the map and the format version to write.',
      done: !!inspection?.convertible && !sameVersion,
    },
    {
      id: 'output', index: '02', label: 'Output',
      desc: 'Set the version behaviour and convert.',
      done: canConvert,
    },
  ];

  const sectionContent = {
    configuration: (
      <ConverterConfiguration
        mapName={mapName} setMapName={setMapName}
        mapInfo={mapInfo} mapWidth={mapWidth} mapHeight={mapHeight}
        square={inspection?.square ?? false}
        sourceVersion={sourceVersion}
        targetVersion={targetVersion} setTargetVersion={setTargetVersion}
        scmapError={scmapError} running={running}
        planning={planning} losses={losses}
      />
    ),
    output: (
      <ConverterOutput
        canConvert={canConvert}
        blocked={blocked}
        running={running}
        targetVersion={targetVersion}
        sourceVersion={sourceVersion}
        losses={losses}
        createNewVersion={createNewVersion}
        setCreateNewVersion={setCreateNewVersion}
        keepBackup={keepBackup}
        setKeepBackup={setKeepBackup}
        onConvert={handleConvert}
      />
    ),
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="version-converter-tab trace-tab">
      <TabLayout
        sections={sections}
        activeSection={activeSection}
        onSelect={setActiveSection}
        navLabel="Version converter navigation"
        asideSlot={asideSlot}
        asideCaption="CHANGES"
        asideMirror={null}
      >
        {sectionContent[activeSection]}
      </TabLayout>

      <ConverterHelpButton open={showHelp} onClick={() => setShowHelp(o => !o)} />
      <ConverterHelp
        open={showHelp}
        onClose={() => setShowHelp(false)}
        mapContext={sourceVersion ? `${mapName} · v${sourceVersion} · ${versionMeta(sourceVersion)?.label ?? ''}` : null}
      />
    </div>
  );
};

export { VERSIONS };
export default VersionConverterTab;

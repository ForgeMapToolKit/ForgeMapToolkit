// ─────────────────────────────────────────────────────────────────
// starsInjection.js — file-system / IPC side of Stars generation.
//
// ⚠ VERIFICATION NEEDED (see chat write-up): TAB_CONTRACT.md §6 says
// SCMAP output must go through `scmapIO` (injectPropsLua, ensureDir,
// writeFile, readFile, ...) and that the unpack → patch → pack →
// copy-back flow must never be duplicated per tab. The contract only
// documents `injectPropsLua`, which targets props.lua — Stars patches
// the `skyBox.planets` table inside `data.lua`, a different file/
// section. I don't have the actual scmapIO source, so I can't confirm
// whether an equivalent generic helper (e.g. something Wreckage/Props
// use internally for their own data.lua sections) already exists.
//
// What I *did* do: replaced the direct `read-file` / `write-file`
// IPC calls with the documented shared helpers (`readFile`, `writeFile`,
// `ensureDir`) so at least that part matches §6. The remaining steps
// (`list-dir`, `scmap-unpack`, `scmap-snapshot-folder`, `scmap-pack`,
// `copy-file`, `settings-load`, `open-folder`) are NOT in the
// documented shared/map-logic export list, so they stay as direct
// `electronAPI().invoke` calls here — but now isolated in this
// one module instead of inline in the component. If a generic
// "unpack → patch lua → repack → copy back" helper already exists in
// scmapIO, this whole module should be replaced with a call to it.
// ─────────────────────────────────────────────────────────────────

import { ensureDir, writeFile, readFile, finalizeMapName, findScmapEntry } from '../../../shared/map-logic';
import { buildPlanetLua, buildPlanetsJson } from '../../../shared/map-logic/starsLogic.js';
import { electronAPI } from '../../../ipc';

function mapFolderPathFor(mapName, mapsFolder) {
  const finalName = finalizeMapName(mapName.trim());
  return { finalName, mapFolderPath: `${mapsFolder.trim()}\\${finalName}` };
}

export async function exportPlanetsJson({ mapName, mapsFolder, stars }) {
  const { mapFolderPath } = mapFolderPathFor(mapName, mapsFolder);
  await ensureDir(mapFolderPath);

  const planetsArray = buildPlanetsJson(stars);
  const jsonContent = `"Planets": ${JSON.stringify(planetsArray, null, 4)}`;

  // Listing the folder to avoid clobbering a previous export still goes
  // through the raw IPC channel — `list-dir` isn't part of the documented
  // shared/map-logic surface.
  const dirEntries = await electronAPI().invoke('list-dir', { dirPath: mapFolderPath });
  let maxIdx = 0, hasSingle = false;
  for (const e of (dirEntries?.entries || [])) {
    if (e.name === 'stars_planets.json') hasSingle = true;
    const m = e.name.match(/^stars_planets(\d+)\.json$/);
    if (m) maxIdx = Math.max(maxIdx, parseInt(m[1]));
  }
  const fileName = maxIdx > 0 ? `stars_planets${maxIdx + 1}.json`
                 : hasSingle  ? `stars_planets1.json`
                 : `stars_planets.json`;

  await writeFile(`${mapFolderPath}\\${fileName}`, jsonContent);
  return { fileName, mapFolderPath };
}

export async function injectStarsIntoScmap({ mapName, mapsFolder, stars, onRecordSnapshot }) {
  const { finalName, mapFolderPath } = mapFolderPathFor(mapName, mapsFolder);

  const dirEntries = await electronAPI().invoke('list-dir', { dirPath: mapFolderPath });
  if (!dirEntries?.success) throw new Error('Could not read map folder.');
  const scmapEntry = findScmapEntry(dirEntries.entries, mapFolderPath);
  if (!scmapEntry) throw new Error(`No .scmap file found in ${mapFolderPath} `);
  const scmapPath = `${mapFolderPath}\\${scmapEntry.name}`;

  const unpackRes = await electronAPI().invoke('scmap-unpack', { scmapPath });
  if (!unpackRes.success) throw new Error(`Unpack failed: ${unpackRes.error}`);
  const unpackedFolder = unpackRes.outputFolder;

  const snapBeforeRes = await electronAPI().invoke('scmap-snapshot-folder', { folderPath: unpackedFolder });
  const snapBefore = snapBeforeRes?.snapshot ?? null;

  const dataLuaPath = `${unpackedFolder}\\data.lua`;
  let dataLua = await readFile(dataLuaPath);

  if (!dataLua) throw new Error('The unpacked data.lua could not be read.');

  // Below v60 a map has no skybox block at all (the engine derives the sky
  // from the world bounds), so there is no planets list to add stars to.
  if (!/\bskyBox\s*=\s*\{/.test(dataLua)) {
    const v = dataLua.match(/\bversion\s*=\s*(\d+)/)?.[1];
    throw new Error(
      `${finalName} is a version ${v ?? 'below 60'} map and has no skybox yet, so there is nowhere to put stars. ` +
      'Convert it to v60 in Transform → Version Converter (that adds the standard FAF skybox)' +
      (Number(v) < 56 ? '' : ', or write a skybox with Skybox Generator') + ', then generate the stars again.');
  }

  const newPlanetLua = buildPlanetLua(stars);
  const planetsRegex = /(skyBox\s*=\s*\{[\s\S]*?planets\s*=\s*\{)([\s\S]*?)(\n {8}\},)/;
  if (!planetsRegex.test(dataLua)) throw new Error('planets section not found in skyBox.');
  dataLua = dataLua.replace(planetsRegex, (_, open, existing, close) => `${open}${existing}${newPlanetLua}${close}`);
  dataLua = dataLua.replace(/(\bversion\s*=\s*)(\d+)(\s*,)/, (m, pre, num, post) =>
    parseInt(num, 10) !== 60 ? `${pre}60${post}` : m);

  await writeFile(dataLuaPath, dataLua);

  const snapAfterRes = await electronAPI().invoke('scmap-snapshot-folder', { folderPath: unpackedFolder });
  const snapAfter = snapAfterRes?.snapshot ?? null;
  if (snapBefore && snapAfter) onRecordSnapshot('stars', finalName, snapBefore, snapAfter);

  const mapNameForPack = unpackedFolder.split(/[\\/]/).pop();
  const packRes = await electronAPI().invoke('scmap-pack', { mapName: mapNameForPack });
  if (!packRes.success) throw new Error(`Pack failed: ${packRes.error}`);

  const copyRes = await electronAPI().invoke('copy-file', { src: packRes.outputPath, dest: scmapPath });
  if (!copyRes?.success) throw new Error('Could not copy repacked .scmap back.');

  const currentSettings = await electronAPI().invoke('settings-load');
  if (currentSettings?.autoOpenExportFolder) {
    await electronAPI().invoke('open-folder', { folderPath: mapFolderPath });
  }

  return { finalName, mapFolderPath, scmapName: scmapEntry.name };
}

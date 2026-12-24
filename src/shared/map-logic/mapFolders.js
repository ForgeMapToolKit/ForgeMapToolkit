import { setKnownMapFolders } from './mapGeometry';
import { electronAPI } from '../../ipc';
import { setMapNames, setMapNamesRefresh } from '../../design-system/components/map-name-field/mapNames.js';

let listed = '';
const publish = (names) => { setKnownMapFolders(names); setMapNames(names.filter((n) => !n.startsWith('.'))); };

/**
 * List the folders in the maps folder, so finalizeMapName can tell an existing
 * unversioned map ("10 Seton") from a new name that means ".v0001", and the
 * map name fields can suggest them. A field that is opened lists them again.
 * Resolves when the list is in; never rejects.
 */
export async function primeMapFolders(mapsFolder) {
  const dir = (mapsFolder || '').trim();
  listed = dir;
  if (!dir) { publish([]); return; }
  try {
    const res = await electronAPI().invoke('list-dir', { dirPath: dir });
    if (listed !== dir) return;   // the maps folder changed meanwhile
    publish(res?.success ? res.entries.filter((e) => e.isDirectory).map((e) => e.name) : []);
  } catch {
    if (listed === dir) publish([]);
  }
}
setMapNamesRefresh(() => primeMapFolders(listed));

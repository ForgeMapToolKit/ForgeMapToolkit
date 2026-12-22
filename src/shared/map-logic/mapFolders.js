import { setKnownMapFolders } from './mapGeometry';
import { electronAPI } from '../../ipc';

/**
 * List the folders in the maps folder, so finalizeMapName can tell an existing
 * unversioned map ("10 Seton") from a new name that means ".v0001".
 * Resolves when the list is in; never rejects.
 */
export async function primeMapFolders(mapsFolder) {
  const dir = (mapsFolder || '').trim();
  if (!dir) { setKnownMapFolders([]); return; }
  try {
    const res = await electronAPI().invoke('list-dir', { dirPath: dir });
    setKnownMapFolders(res?.success ? res.entries.filter((e) => e.isDirectory).map((e) => e.name) : []);
  } catch {
    setKnownMapFolders([]);
  }
}

/**
 * The folder names in the maps folder, for the suggestions of the map name
 * field. The app lists them (src/shared/map-logic/mapFolders.js); the design
 * system only holds the list and asks for a fresh one when a field is opened.
 */
import { useSyncExternalStore } from 'react';

let names = [];
let refresh = () => {};
const listeners = new Set();

export function setMapNames(list) {
  names = list || [];
  listeners.forEach((fn) => fn());
}
export function setMapNamesRefresh(fn) { refresh = fn; }
export const refreshMapNames = () => refresh();

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useMapNames = () => useSyncExternalStore(subscribe, () => names);

const words = (s) => s.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
const baseOf = (s) => s.replace(/\.v\d+$/i, '');
const versionOf = (s) => Number(/\.v(\d+)$/i.exec(s)?.[1] ?? 0);

/**
 * The folders whose name holds every typed word, in any order. Names that begin
 * with the text come first, then those with a word that does; the versions of
 * one map stand together, the newest on top.
 */
export function matchMapNames(list, text) {
  const query = words(text || '');
  const parts = query.split(' ').filter(Boolean);
  const rank = (name) => {
    const n = words(name);
    if (!parts.every((p) => n.includes(p))) return -1;
    if (n.startsWith(query)) return 0;
    return ` ${n}`.includes(` ${parts[0]}`) ? 1 : 2;
  };
  return list.map((name) => ({ name, rank: rank(name) })).filter((m) => m.rank >= 0)
    .sort((a, b) => a.rank - b.rank
      || baseOf(a.name).localeCompare(baseOf(b.name), undefined, { numeric: true, sensitivity: 'base' })
      || versionOf(b.name) - versionOf(a.name))
    .map((m) => m.name);
}

/** What a field shows before anything is typed: for a map that exists, its versions. */
export function openingText(list, value) {
  const v = (value || '').trim();
  return list.some((n) => n.toLowerCase() === v.toLowerCase()) ? baseOf(v) : v;
}

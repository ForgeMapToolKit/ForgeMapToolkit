import { useState, useEffect } from 'react';
import { finalizeMapName } from './mapGeometry';
import { makeMapFrame } from './mapFrame';
import { electronAPI } from '../../ipc';

/**
 * Auto-fetches map metadata (size / km / playable area / origin offset) from the
 * map's save.lua whenever the map name or maps folder changes.
 *
 * Mirrors the `read-map-info` effect that was duplicated across the placement tabs.
 *
 * @param {object}   opts
 * @param {string}   opts.mapName
 * @param {string}   opts.mapsFolderPath
 * @param {object}   opts.settings
 * @param {Function} [opts.onMapSize] called with the playable size string on a
 *                                    successful read, for persisting into shared state;
 *                                    the whole read-map-info answer comes second
 * @returns {{ mapInfo:object|null, mapSize:string, mapOffsetX:number, mapOffsetY:number, frame:object }}
 *   mapSize and the offsets describe the playable area; `frame` (mapFrame.js) says
 *   what the preview image covers, and is what clicks and drawn points go through.
 */
export function useMapInfo({ mapName, mapsFolderPath, settings, onMapSize }) {
  const [mapInfo, setMapInfo]       = useState(null);
  const [mapSize, setMapSize]       = useState('1024');
  const [mapOffsetX, setMapOffsetX] = useState(0);
  const [mapOffsetY, setMapOffsetY] = useState(0);
  const [frame, setFrame]           = useState(makeMapFrame);

  useEffect(() => {
    const name   = (mapName || '').trim();
    const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
    if (!name || !folder) {
      setMapInfo(null); setMapSize('1024'); setMapOffsetX(0); setMapOffsetY(0); setFrame(makeMapFrame());
      return;
    }
    const mapFolderPath = folder + '\\' + finalizeMapName(name);
    electronAPI().invoke('read-map-info', { mapFolderPath }).then(res => {
      if (res?.success) {
        // width/height/square come from the .scmap header — a handful of shipped
        // maps are rectangular (Balmy is 512×256), and a tab that assumes square
        // needs to be able to see that rather than find out halfway through.
        setMapInfo({ ok: true, mapSize: res.mapSize, km: res.km,
                     playableSize: res.playableSize, playableKm: res.playableKm,
                     width: res.width, height: res.height, square: res.square,
                     scmapVersion: res.scmapVersion, sizeFrom: res.sizeFrom });
        setMapSize(String(res.playableSize));
        setMapOffsetX(res.x1); setMapOffsetY(res.y1); setFrame(makeMapFrame(res));
        onMapSize?.(String(res.playableSize), res);
      } else {
        setMapInfo({ ok: false, error: 'save.lua not found' });
        setMapSize('1024'); setMapOffsetX(0); setMapOffsetY(0); setFrame(makeMapFrame());
      }
    }).catch(() => { setMapInfo(null); setMapSize('1024'); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapName, mapsFolderPath, settings?.mapsFolder]);

  return { mapInfo, mapSize, mapOffsetX, mapOffsetY, frame };
}

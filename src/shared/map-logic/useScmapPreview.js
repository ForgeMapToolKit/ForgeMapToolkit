import { useState, useEffect, useCallback } from 'react';
import { finalizeMapName } from './mapGeometry';
import { loadScmapPreview } from './scmapIO';

/**
 * Manages the map preview image for a placement tab:
 *  - resets + auto-loads the .scmap preview when map name / folder changes
 *  - decodes the data URL into an HTMLImageElement for canvas drawing
 *
 * Replaces the duplicated `loadPreviewFromScmap` + preview effects in the tabs.
 *
 * @returns {{ previewImage:HTMLImageElement|null, previewImageData:string|null,
 *             setPreviewImageData:Function, previewLoading:boolean,
 *             reloadPreview:Function }}  reloadPreview after the .scmap was rewritten
 */
export function useScmapPreview({ mapName, mapsFolderPath, settings }) {
  const [previewImage, setPreviewImage]         = useState(null);
  const [previewImageData, setPreviewImageData] = useState(null);
  const [previewLoading, setPreviewLoading]     = useState(false);
  const [reads, setReads]                       = useState(0);
  const reloadPreview = useCallback(() => setReads((n) => n + 1), []);

  // Reset + auto-load from the map's .scmap.
  useEffect(() => {
    setPreviewImageData(null);
    const name   = (mapName || '').trim();
    const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
    if (!name || !folder) return;
    const mapFolderPath = folder + '\\' + finalizeMapName(name);
    let cancelled = false;
    setPreviewLoading(true);
    loadScmapPreview(mapFolderPath)
      .then(dataUrl => { if (!cancelled && dataUrl) setPreviewImageData(dataUrl); })
      .finally(() => { if (!cancelled) setPreviewLoading(false); });
    return () => { cancelled = true; };
     
  }, [mapName, mapsFolderPath, settings?.mapsFolder, reads]);

  // Decode data URL → Image for canvas drawing.
  useEffect(() => {
    if (previewImageData) {
      const img = new Image();
      img.onload = () => setPreviewImage(img);
      img.src = previewImageData;
    } else {
      setPreviewImage(null);
    }
  }, [previewImageData]);

  return { previewImage, previewImageData, setPreviewImageData, previewLoading, reloadPreview };
}

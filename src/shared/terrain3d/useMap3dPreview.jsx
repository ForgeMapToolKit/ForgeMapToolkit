/**
 * useMap3dPreview — the render3d prop of a MapPreview (MapView3D.jsx), for a
 * tab that knows its map by name and the part of it the preview shows.
 */
import { useCallback, useMemo } from 'react';
import MapView3D from './MapView3D.jsx';
import { finalizeMapName } from '../map-logic/mapGeometry.js';

export default function useMap3dPreview({ mapName, mapsFolderPath, settings, mapSize, mapOffsetX = 0, mapOffsetY = 0, props, overlay = null, layerKey = 'map', layerDefaults = null, terrainOverride = null, extras = null, focusPoint = null, armyColors = false }) {
  const name = (mapName || '').trim();
  const root = (mapsFolderPath || settings?.mapsFolder || '').trim();
  const folderName = name ? finalizeMapName(name) : '';
  const mapFolder = folderName && root ? `${root}\\${folderName}` : '';
  const frame = useMemo(() => ({ size: mapSize, offsetX: mapOffsetX, offsetY: mapOffsetY }), [mapSize, mapOffsetX, mapOffsetY]);
  return useCallback(({ pins, onPick, onHover, onMarker, markerRings, toolbar }) => (
    <MapView3D mapFolder={mapFolder} mapName={folderName} frame={frame} pins={pins} props={props} overlay={overlay} layerKey={layerKey} layerDefaults={layerDefaults} terrainOverride={terrainOverride} extras={extras} focusPoint={focusPoint} onPick={onPick} onHover={onHover} onMarker={onMarker} markerRings={markerRings} armyColors={armyColors} toolbar={toolbar} />
  ), [mapFolder, folderName, frame, props, overlay, layerKey, layerDefaults, terrainOverride, extras, focusPoint, armyColors]);
}

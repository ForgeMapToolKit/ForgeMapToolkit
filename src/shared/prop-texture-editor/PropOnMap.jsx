/**
 * PropOnMap.jsx — the prop being recoloured, standing on the map's ground in
 * the 3D map view: the edited texture as its albedo, lit, shadowed and fogged
 * by the ported game shaders, so how it sits in the surroundings is judged
 * here rather than after a trip into the game.
 *
 * Every copy of the prop the map already has wears the edit too (the props
 * layer); a click on the ground sets one more down there and frames it.
 */
import { useMemo, useState } from 'react';
import MapView3D from '../terrain3d/MapView3D.jsx';
import { useMapInfo } from '../map-logic/useMapInfo.js';
import { finalizeMapName } from '../map-logic/mapGeometry.js';

const NO_PROPS = [];
const LAYERS = { markers: false, playable: false, water: true };

export default function PropOnMap({ mapName, mapsFolder, blueprint, canvas, lodNote = null }) {
  const name = (mapName || '').trim();
  const root = (mapsFolder || '').trim();
  const folderName = name ? finalizeMapName(name) : '';
  const mapFolder = folderName && root ? `${root}\\${folderName}` : '';
  // First the middle of the playable area, until a click picks a spot.
  const { mapInfo, mapSize, mapOffsetX, mapOffsetY } = useMapInfo({ mapName: name, mapsFolderPath: root });
  const half = Number(mapSize) / 2;
  const ok = !!mapInfo?.ok && half > 0;
  // One object per spot: MapView3D frames the camera whenever focusPoint changes.
  const centre = useMemo(() => (ok ? { x: mapOffsetX + half, z: mapOffsetY + half } : null), [ok, mapOffsetX, mapOffsetY, half]);
  const [spot, setSpot] = useState(null);
  const at = spot || centre;
  const props = useMemo(
    () => (at && blueprint ? [{ x: at.x, z: at.z, heading: 0, blueprint }] : NO_PROPS),
    [at?.x, at?.z, blueprint],   // eslint-disable-line react-hooks/exhaustive-deps
  );
  const override = useMemo(
    () => (blueprint && canvas ? { blueprint, canvas } : null),
    [blueprint, canvas],
  );

  return (
    <aside className="pte-onmap">
      <div className="pte-preview-label">On the map</div>
      <div className="pte-onmap-note">
        {lodNote || 'The adjusted texture on the prop, with the map\u2019s sun, shadows and fog. Click the ground to set it down elsewhere.'}
      </div>
      <div className="pte-onmap-view">
        {mapFolder && blueprint ? (
          <MapView3D
            mapFolder={mapFolder}
            mapName={folderName}
            props={props}
            albedoOverride={override}
            focusPoint={at}
            focusPin={false}
            focusRadius={5}
            layerKey="prop-texture"
            layerDefaults={LAYERS}
            onPick={(p) => setSpot({ x: p.x, z: p.z })}
          />
        ) : (
          <div className="pte-preview-empty pte-frame-fill">
            <p>{blueprint ? 'Pick a map in the tab to see the prop on it.' : 'This prop has no blueprint path.'}</p>
          </div>
        )}
      </div>
    </aside>
  );
}

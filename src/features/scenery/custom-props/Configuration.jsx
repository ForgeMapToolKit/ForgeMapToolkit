import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
export default function CustomPropsConfiguration({ mapName, setMapName, mapInfo }) {

  const finalMapName = mapName?.trim()
    ? finalizeMapName(mapName)
    : '';

  return (
    <>
      {/* ── Block: Map Info ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map Info</div>
        <div className="ctrl-content">
          <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo} pathHint={`/maps/${finalMapName}/env/props/`} />
        </div>
      </div>
    </>
  );
}

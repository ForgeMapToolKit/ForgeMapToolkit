/**
 * MapNameField — the map name every map tab starts from, with the map's
 * metadata folded away behind "+ Metadata" (TAB_UI_CONTRACT §6: the name with
 * its version stays visible, the rest is one Leise line on demand).
 *
 * One component for every tab, so the field, the button's distance to it and
 * the metadata line look the same everywhere, and a change here reaches all
 * of them at once.
 *
 *   <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo}
 *     pathHint={`/maps/${finalizeMapName(mapName)}/`} />
 *   <MapNameField inline … />   // Layout W top bar: the button still under
 *                               // the name, the metadata opens beside it
 *
 * The input suggests the folders in the maps folder (MapNameInput).
 *
 * `children` adds tab-specific read-outs to the metadata line; `inputRef`
 * reaches the input (a tab that scrolls to the field when the name is missing).
 */
import { useState } from 'react';
import MapNameInput from './MapNameInput.jsx';
import './MapNameField.css';

export default function MapNameField({
  value, onChange, mapInfo = null,
  placeholder = 'e.g. Hades_Dust.v0002', disabled = false,
  pathHint = null, children = null, inline = false, inputRef = null,
}) {
  const [open, setOpen] = useState(false);
  const name = value || '';

  const details = (
    <div className="ctrl-mapinfo">
      {pathHint && <div className="ctrl-path-hint">{pathHint}</div>}
      {mapInfo && (mapInfo.ok ? (
        <>
          <span className="ctrl-badge ctrl-badge--ok">Map</span>
          {mapInfo.square === false ? (
            // a rectangular map (Balmy is 512 × 256): its grid, no km, which
            // would square one side
            <span>{mapInfo.width} × {mapInfo.height}</span>
          ) : (
            <>
              <span>{mapInfo.mapSize} × {mapInfo.mapSize}</span>
              <span className="ctrl-mapinfo-sep">·</span>
              <span>{mapInfo.km} km</span>
            </>
          )}
          {mapInfo.playableSize && mapInfo.playableSize !== mapInfo.mapSize && (
            <>
              <span className="ctrl-mapinfo-sep">·</span>
              <span>playable {mapInfo.playableKm} km</span>
            </>
          )}
        </>
      ) : (
        <span className="ctrl-mapinfo-err">{mapInfo.error}</span>
      ))}
      {children}
    </div>
  );

  return (
    <div className={inline ? 'mnf--inline' : 'ctrl-field'}>
      <MapNameInput
        inputRef={inputRef}
        className="ctrl-input ctrl-input--text"
        value={name}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
      />
      {name && (
        <div className="mnf-meta">
          <button type="button" className="ctrl-btn-meta" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? '\u2212 Metadata' : '+ Metadata'}
          </button>
          {open && details}
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { nearestEngineTexture } from '../../../shared/ocean/faWater.js';
import { electronAPI } from '../../../ipc';

/**
 * The map's water settings, under the preview: per layer the texture it gets,
 * its Scale, Speed and Angle, as the FA map editor names them, each one typed
 * here and seen at once in the preview above. Scale is the layer's tile
 * (1 / repeatRate, so it moves the bake too); Speed and Angle are the scroll,
 * and typing one takes the motion off the wind (Export → Motion).
 */

/**
 * A number field that commits on Enter and on leaving it. Not on every key: each commit redraws the row from the new value,
 * which would take the field away in the middle of typing "12".
 */
function NumberCell({ value, digits, step, min, max, label, onCommit }) {
  const shown = value.toFixed(digits);
  const commit = (el) => {
    const n = Number(el.value);
    if (el.value === '' || !Number.isFinite(n) || (min != null && n < min) || (max != null && n > max)) { el.value = shown; return; }
    if (n.toFixed(digits) !== shown) onCommit(n);
  };
  return (
    <input type="number" className="ctrl-input wn-ws-input" step={step} min={min} max={max}
      aria-label={label} defaultValue={shown} key={shown}
      onBlur={(e) => commit(e.target)}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(e.target); }} />
  );
}

export default function WaterSettings({ editorRows, writeSlots, baseName, written, recommended, onScale, onMotion }) {
  const [copied, setCopied] = useState(false);
  const chosen = (i) => writeSlots[i] !== false;
  const textureOf = (r) => (chosen(r.index)
    ? (written?.files.find(f => f.index === r.index)?.gamePath ?? `${baseName}_${r.index}.dds`)
    : nearestEngineTexture(r.L).path);

  const block = () => [
    '-- Wave Normals — water settings for the FA map editor',
    recommended ? `-- waveCrestThreshold: ${recommended.threshold.toFixed(3)}` : '',
    '',
    ...editorRows.map(r => [
      `Layer ${r.index}:`,
      `  Texture  ${textureOf(r)}${chosen(r.index) ? '' : '   (stock)'}`,
      `  Scale    ${r.scale.toFixed(3)}   (repeatRate ${r.repeatRate})`,
      `  Speed    ${r.speed.toFixed(4)}`,
      `  Angle    ${r.angle.toFixed(1)}°`,
    ].join('\n')),
  ].filter(Boolean).join('\n');

  const copy = async () => {
    try {
      await electronAPI().invoke('clipboard-write-text', { text: block() });
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard is a convenience, not a requirement */ }
  };

  return (
    <div className="wn-ws">
      <div className="ctrl-action-row ctrl-action-row--between">
        <span className="ctrl-label">Water settings</span>
        <button type="button" className="ctrl-btn-meta" onClick={copy}
          title="The settings as text, for the FA map editor">{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <div className="wn-ws-grid">
        <span className="ctrl-label">Layer</span>
        <span className="ctrl-label">Texture</span>
        <span className="ctrl-label">Scale</span>
        <span className="ctrl-label">Speed</span>
        <span className="ctrl-label">Angle °</span>
        {editorRows.map(r => (
          <div className="wn-ws-row" key={r.index}>
            <span className="wn-slot-idx">{r.index}</span>
            <span className="wn-ws-texture" title={textureOf(r)}>{textureOf(r).split('/').pop()}</span>
            <NumberCell value={r.scale} digits={2} step="1" min={0.01} label={`Scale of layer ${r.index}`}
              onCommit={(v) => onScale(r.index, 1 / v)} />
            <NumberCell value={r.speed} digits={4} step="0.001" min={0} label={`Speed of layer ${r.index}`}
              onCommit={(v) => onMotion(r.index, 'speed', v)} />
            <NumberCell value={r.angle} digits={1} step="1" min={0} max={360} label={`Angle of layer ${r.index}`}
              onCommit={(v) => onMotion(r.index, 'angle', v)} />
          </div>
        ))}
      </div>
      {recommended && (
        <div className="wn-ws-crest">
          <span className="ctrl-label">Crest threshold</span>
          <span className="wn-ws-value">{recommended.threshold.toFixed(3)}</span>
        </div>
      )}
    </div>
  );
}

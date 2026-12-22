/**
 * KeepAwayBlock — the "Keep Clear" controls of a prop generator.
 *
 * Two switches with a distance each: start positions and mass points, and
 * the props the map already has. `zones` is only read for the counts, so
 * the user sees what the switch actually covers on this map.
 */
const NUM = (label, value, onChange) => (
  <div className="ctrl-field">
    <div className="ctrl-label">{label}</div>
    <input type="number" min="0" step="0.5" className="ctrl-input" value={value}
      onChange={(e) => onChange(e.target.value)} />
  </div>
);

export default function KeepAwayBlock({ options, setOptions, zones = [] }) {
  const set = (k, v) => setOptions({ ...options, [k]: v });
  const count = (kind) => zones.filter((z) => z.kind === kind).length;
  const row = (key, label, sub) => (
    <button type="button" className={`ctrl-toggle-row${options[key] ? ' on' : ''}`} role="switch"
      aria-checked={!!options[key]} onClick={() => set(key, !options[key])}>
      <span className="ctrl-toggle"><span className="ctrl-toggle-pole" /></span>
      <span className="ctrl-toggle-text">
        <span className="ctrl-toggle-label">{label}</span>
        <span className="ctrl-toggle-sub">{sub}</span>
      </span>
    </button>
  );
  return (
    <div className="ctrl-block">
      <div className="ctrl-subtitle">Keep Clear</div>
      <div className="ctrl-content">
        {row('markers', 'Start positions and mass points', options.markers ? `${count('spawn')} starts, ${count('mass')} mass points on this map` : 'Off: trees and rocks may land on them')}
        {options.markers && (
          <>
            {NUM('Distance around a start', options.spawnRadius, (v) => set('spawnRadius', v))}
            {NUM('Distance around a mass point', options.mexRadius, (v) => set('mexRadius', v))}
          </>
        )}
        {row('props', 'Props the map already has', options.props ? `${count('prop')} props in the .scmap` : 'Off: new props may overlap existing ones')}
        {options.props && NUM('Distance around a prop', options.propRadius, (v) => set('propRadius', v))}
      </div>
    </div>
  );
}

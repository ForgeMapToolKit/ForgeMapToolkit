/**
 * KeepAwayBlock — the "Keep Clear" controls of a prop generator.
 *
 * Three checkboxes, each with its own distance: mass points, start
 * positions, and the props the map already has. `zones` is only read for
 * the counts, so the user sees what each box covers on this map.
 */
import './KeepAwayBlock.css';

const NUM = (label, value, onChange) => (
  <div className="ctrl-field ka-distance">
    <div className="ctrl-label">{label}</div>
    <input type="number" min="0" step="0.5" className="ctrl-input" value={value}
      onChange={(e) => onChange(e.target.value)} />
  </div>
);

export default function KeepAwayBlock({ options, setOptions, zones = [] }) {
  const set = (k, v) => setOptions({ ...options, [k]: v });
  const count = (kind) => zones.filter((z) => z.kind === kind).length;
  const box = (key, label, sub) => (
    <label className="ka-check">
      <input type="checkbox" checked={!!options[key]} onChange={(e) => set(key, e.target.checked)} />
      <span className="ka-check-text">
        <span className="ka-check-label">{label}</span>
        <span className="ka-check-sub">{sub}</span>
      </span>
    </label>
  );
  return (
    <div className="ctrl-block">
      <div className="ctrl-subtitle">Keep Clear</div>
      <div className="ctrl-content">
        {box('mex', 'Mass points', options.mex ? `${count('mass')} on this map` : 'Off: may land on a mass point')}
        {options.mex && NUM('Distance around a mass point', options.mexRadius, (v) => set('mexRadius', v))}
        {box('spawns', 'Start positions', options.spawns ? `${count('spawn')} on this map` : 'Off: may land on a start')}
        {options.spawns && NUM('Distance around a start', options.spawnRadius, (v) => set('spawnRadius', v))}
        {box('props', 'Props the map already has', options.props ? `${count('prop')} in the .scmap` : 'Off: may overlap existing props')}
        {options.props && NUM('Distance around a prop', options.propRadius, (v) => set('propRadius', v))}
      </div>
    </div>
  );
}

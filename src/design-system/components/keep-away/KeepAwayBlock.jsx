/**
 * KeepAwayBlock — the "Keep Clear" controls of a prop generator.
 *
 * Three switches, each with its own distance: mass points, start
 * positions, and the props the map already has. `zones` is only read for
 * the counts, so the user sees what each switch covers on this map.
 */
import Switch from '../switch/Switch.jsx';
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
    <Switch value={!!options[key]} onChange={(v) => set(key, v)} label={label} sublabel={sub} />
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

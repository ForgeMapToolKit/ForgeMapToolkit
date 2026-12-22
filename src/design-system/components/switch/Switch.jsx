/**
 * Switch — the one on/off control of the toolkit (primitives.css §5c,
 * .ctrl-toggle-row). Every option that is on or off uses it: no
 * checkboxes, no second switch style.
 *
 *   <Switch value={on} onChange={setOn} label="Keep Clear" sublabel="…" />
 *   <Switch value={on} onChange={setOn} aria-label="Visible" />   // no text, for a list row
 */
export default function Switch({ value, onChange, label, sublabel, className = '', title, 'aria-label': ariaLabel }) {
  return (
    <button
      type="button"
      className={`ctrl-toggle-row${value ? ' on' : ''}${label ? '' : ' ctrl-toggle-row--bare'}${className ? ` ${className}` : ''}`}
      role="switch"
      aria-checked={!!value}
      aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
      title={title}
      onClick={(e) => { e.stopPropagation(); onChange(!value); }}
    >
      <span className="ctrl-toggle"><span className="ctrl-toggle-pole" /></span>
      {label && (
        <span className="ctrl-toggle-text">
          <span className="ctrl-toggle-label">{label}</span>
          {sublabel && <span className="ctrl-toggle-sub">{sublabel}</span>}
        </span>
      )}
    </button>
  );
}

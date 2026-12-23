/**
 * Switch — the one on/off control of the toolkit (primitives.css §5c,
 * .ctrl-toggle-row). Every option that is on or off uses it: no
 * checkboxes, no second switch style, no copy of its markup (design-lint
 * reports role="switch" anywhere else).
 *
 *   <Switch value={on} onChange={setOn} label="Keep Clear" sublabel="…" />
 *   <Switch value={on} onChange={setOn} aria-label="Visible" />   // no text, for a list row
 *   <Switch value={on} onChange={setOn} label="3D" inline />      // in a toolbar row
 *
 * `inline` takes its own width and sits closer to its label than to the next
 * control; without it the switch is a full-width row of the column.
 */
export default function Switch({
  value, onChange, label, sublabel, className = '', title, disabled = false, inline = false,
  'aria-label': ariaLabel,
}) {
  const cls = ['ctrl-toggle-row'];
  if (value) cls.push('on');
  if (!label) cls.push('ctrl-toggle-row--bare');
  else if (inline) cls.push('ctrl-toggle-row--inline');
  if (className) cls.push(className);
  return (
    <button
      type="button"
      className={cls.join(' ')}
      role="switch"
      aria-checked={!!value}
      aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
      title={title}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); if (!disabled) onChange(!value); }}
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

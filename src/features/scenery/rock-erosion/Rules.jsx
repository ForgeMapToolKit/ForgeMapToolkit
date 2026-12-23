import { useState } from 'react';
import Switch from '../../../design-system/components/switch/Switch.jsx';
import Advanced from '../../../design-system/components/advanced/Advanced.jsx';
import { EntityCard, EntityCardGrid, AddTile, Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { STYLE_OPTIONS, withRuleDefaults, RULE_TEMPLATES, templateFields } from './placement.js';

const TEMPLATE_OPTIONS = [{ value: '', label: 'Start from a template…' }, ...RULE_TEMPLATES.map((t) => ({ value: t.key, label: t.label }))];

const PREF_OPTIONS = [
  { value: 'ignore',     label: 'Ignore' },
  { value: 'preferLow',  label: 'Prefer Low' },
  { value: 'preferHigh', label: 'Prefer High' },
];

const CHANNEL_ROWS = [
  { key: 'slope',      label: 'Slope' },
  { key: 'flow',       label: 'Flow Accumulation' },
  { key: 'curvature',  label: 'Curvature' },
  { key: 'deposition', label: 'Deposition / Sediment' },
];

/* ── NumberField — one labelled number input inside a rule card ── */

function NumberField({ label, value, placeholder, min = 0, max, title, onChange }) {
  return (
    <div className="ctrl-field" title={title}>
      <div className="ctrl-label">{label}</div>
      <input
        type="number" min={min} max={max}
        className="ctrl-input"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}

/* ── ChannelPrefRow — one channel's Ignore/Prefer Low/Prefer High + Strength ── */

function ChannelPrefRow({ label, pref, hasChannel, onChange }) {
  const disabled = pref.mode === 'ignore';
  return (
    <div className="re-pref-row" onClick={e => e.stopPropagation()}>
      <span className="re-pref-label">{label}{!hasChannel && <span className="field-hint"> (no mask uploaded)</span>}</span>
      <Dropdown
        options={PREF_OPTIONS}
        value={pref.mode}
        onChange={(mode) => onChange({ ...pref, mode })}
        ariaLabel={`${label} preference`}
      />
      <input
        type="number" min="0" max="100"
        className="ctrl-input re-pref-strength"
        placeholder="100"
        title="0 = no influence · 50 = linear · 100 = hard black/white cut at mid-grey"
        disabled={disabled}
        value={pref.strength}
        onChange={(e) => onChange({ ...pref, strength: e.target.value })}
        onClick={e => e.stopPropagation()}
      />
    </div>
  );
}

/* ── RulePrefsBlock — the 3-channel preference block, open by default ──
   Unlike the collapsed-by-default toggle blocks elsewhere (Emitters,
   Grid Placement), this is a rule's primary configuration surface, so it
   starts open. */

function RulePrefsBlock({ rule, hasChannel, onUpdatePref }) {
  const [open, setOpen] = useState(true);
  // Only the channels in use are listed; "+ Channel" brings in the next one.
  const [added, setAdded] = useState([]);
  const inUse = (key) => rule.channelPrefs[key]?.mode !== 'ignore' || added.includes(key);
  const shown = CHANNEL_ROWS.filter((row) => inUse(row.key));
  const rest = CHANNEL_ROWS.filter((row) => !inUse(row.key));
  return (
    <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
      <div className="trace-subsection" onClick={() => setOpen(o => !o)}>
        {rule.style === 'rockfall' ? 'Landing Filter (Gaea masks)' : 'Channel Preferences'}
      </div>
      {open && (
        <div className="trace-subsection-body">
          {shown.length === 0 && <div className="field-hint">No mask steers this rule yet.</div>}
          {shown.map(row => (
            <ChannelPrefRow
              key={row.key}
              label={row.label}
              pref={rule.channelPrefs[row.key]}
              hasChannel={hasChannel(row.key)}
              onChange={(next) => onUpdatePref(row.key, next)}
            />
          ))}
          {rest.length > 0 && (
            <div className="ctrl-action-row">
              {rest.map((row) => (
                <button key={row.key} type="button" className="ftr-preview-readmore"
                  onClick={() => setAdded((a) => [...a, row.key])}
                  title={`Let the ${row.label} mask steer this rule`}>+ {row.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function RockErosionRules({
  rules, selectedRule, setSelectedRule,
  availableColors, showColorPicker, setShowColorPicker,
  hasChannel,
  deleteAllRules, addRule, deleteRule, updateRule, updateChannelPref,
  updateBlueprintPath, deleteBlueprintPath, onOpenBlueprintLibrary,
}) {
  return (
    <div className="ctrl-col">
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Placement Rules</div>
        <div className="ctrl-content">

          {rules.length >= 1 && (
            <div className="ctrl-action-row ctrl-action-row--end">
              <button className="ctrl-btn-danger" onClick={deleteAllRules}>Delete All</button>
            </div>
          )}

          <EntityCardGrid>
            {rules.map((storedRule, idx) => { const rule = withRuleDefaults(storedRule); return (
              <EntityCard
                key={rule.id}
                index={idx}
                color={rule.color}
                selected={idx === selectedRule}
                onSelect={() => setSelectedRule(idx)}
                onDelete={() => deleteRule(idx)}
                title={rule.name ? rule.name.toUpperCase() : `Rule ${idx + 1}`}
                availableColors={availableColors}
                showColorPicker={showColorPicker === idx}
                onToggleColorPicker={() => setShowColorPicker(showColorPicker === idx ? null : idx)}
                onPickColor={(color) => { updateRule(idx, 'color', color); setShowColorPicker(null); }}
              >
                {idx === selectedRule && (<>

                  {/* Name */}
                  <div className="ctrl-field">
                    <input
                      type="text"
                      className="ctrl-input ctrl-input--text"
                      value={rule.name}
                      onChange={(e) => updateRule(idx, 'name', e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="e.g. Talus, Debris Trail, Boulder Field"
                    />
                  </div>

                  {/* Blueprint Paths */}
                  <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
                    <div className="trace-subsection">Blueprint Paths</div>
                    <div className="ctrl-row-gap trace-subsection-body">
                      {rule.blueprintPaths.map((path, pathIdx) => (
                        <div key={pathIdx} className="ctrl-row">
                          <input
                            type="text"
                            className="ctrl-input"
                            value={path}
                            onChange={(e) => updateBlueprintPath(idx, pathIdx, e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="/env/Rocks/Rock01_prop.bp"
                          />
                          <button className="ctrl-btn-delete" onClick={() => deleteBlueprintPath(idx, pathIdx)}>×</button>
                        </div>
                      ))}
                    </div>
                    <div className="ctrl-action-row trace-subsection-body">
                      <button className="ftr-preview-readmore" onClick={(e) => { e.stopPropagation(); onOpenBlueprintLibrary(idx); }}>Library</button>
                    </div>
                  </div>

                  {/* Template */}
                  <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
                    <div className="trace-subsection">Template</div>
                    <div className="trace-subsection-body">
                      <Dropdown
                        options={TEMPLATE_OPTIONS}
                        value=""
                        onChange={(key) => {
                          const f = templateFields(key);
                          if (f) Object.entries(f).forEach(([k, v]) => updateRule(idx, k, v));
                        }}
                        ariaLabel="Rule template"
                      />
                    </div>
                    <div className="field-hint" style={{ marginTop: 'var(--space-xs)' }}>
                      Sets style, amounts and masks for a typical look; name, blueprints and everything below stay editable.
                      {' '}{RULE_TEMPLATES.map((t) => `${t.label}: ${t.hint}`).join(' ')}
                    </div>
                  </div>

                  {/* Amount and lie */}
                  <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
                    <div className="trace-subsection">Amount — {Math.round(rule.amount ?? 100)}%</div>
                    <div className="trace-subsection-body">
                      <input
                        type="range" min="0" max="100" step="1"
                        className="ctrl-range"
                        value={rule.amount ?? 100}
                        aria-label="Amount of rocks"
                        title="Scales the rule's rocks: the rockfall count or the scatter density below"
                        onChange={(e) => updateRule(idx, 'amount', parseFloat(e.target.value))}
                      />
                      <Switch value={rule.alignToSlope !== false} onChange={(v) => updateRule(idx, 'alignToSlope', v)}
                        label="Lie on the slope" sublabel="Tilt each rock onto the ground under it instead of standing it upright" />
                    </div>
                  </div>

                  {/* Style */}
                  <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
                    <div className="trace-subsection">Placement Style</div>
                    <div className="trace-subsection-body">
                      <Dropdown
                        options={STYLE_OPTIONS}
                        value={rule.style}
                        onChange={(style) => updateRule(idx, 'style', style)}
                        ariaLabel="Placement style"
                      />
                    </div>
                    <div className="field-hint" style={{ marginTop: 'var(--space-xs)' }}>
                      {rule.style === 'rockfall'
                        ? 'Rocks break off the cliffs of the loaded map and roll out below them; big ones farther. Needs the .scmap.'
                        : 'Rocks wherever the masks below allow, one per kept grid cell.'}
                    </div>
                  </div>

                  {rule.style === 'rockfall' && (
                    <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
                      <div className="trace-subsection">Rockfall</div>
                      <div className="re-density-grid trace-subsection-body">
                        <NumberField label="Rocks (per side)" value={rule.count} placeholder="150"
                          title="Rocks on one side of the map; the mirror adds the same number on the other"
                          onChange={(v) => updateRule(idx, 'count', v)} />
                      </div>
                      <Advanced scope="rockerosion"
                        summary={`cliff ${rule.cliffAngle ?? 35}° · runout ${rule.runout ?? 50} · ${rule.clump ?? 6} per event · spacing ${rule.spacing ?? 1}`}>
                      <div className="re-density-grid">
                        <NumberField label="Cliff Angle °" value={rule.cliffAngle} placeholder="35" max={89}
                          title="Ground steeper than this sheds rock"
                          onChange={(v) => updateRule(idx, 'cliffAngle', v)} />
                        <NumberField label="Runout" value={rule.runout} placeholder="50" max={100}
                          title="How far rocks roll out past the cliff foot (0–100); heavier blueprints roll farther"
                          onChange={(v) => updateRule(idx, 'runout', v)} />
                        <NumberField label="Rocks per Event" value={rule.clump} placeholder="6" min={1}
                          title="Rocks dropped by one rockfall: higher = fewer, bigger debris fans with gaps between them"
                          onChange={(v) => updateRule(idx, 'clump', v)} />
                        <NumberField label="Spacing" value={rule.spacing} placeholder="1"
                          title="Minimum gap between rocks in world units, scaled up for heavier blueprints"
                          onChange={(v) => updateRule(idx, 'spacing', v)} />
                      </div>
                      </Advanced>
                    </div>
                  )}

                  {/* Channel Preferences */}
                  <RulePrefsBlock
                    rule={rule}
                    hasChannel={hasChannel}
                    onUpdatePref={(channelKey, next) => updateChannelPref(idx, channelKey, next)}
                  />

                  {/* Density / Diffusion */}
                  {rule.style === 'scatter' && (
                  <div className="trace-subsection-block" onClick={e => e.stopPropagation()}>
                    <div className="trace-subsection">Density &amp; Diffusion</div>
                    <div className="re-density-grid trace-subsection-body">
                      <div className="ctrl-field">
                        <div className="ctrl-label">Density</div>
                        <input
                          type="number" min="0" max="100"
                          className="ctrl-input"
                          placeholder="100"
                          value={rule.density}
                          onChange={(e) => updateRule(idx, 'density', e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                    </div>
                    <Advanced scope="rockerosion" summary={`diffusion ${rule.diffusion || 0} · spacing ${rule.spacing ?? 1}`}>
                    <div className="re-density-grid">
                      <div className="ctrl-field">
                        <div className="ctrl-label">Diffusion</div>
                        <input
                          type="number" min="0" max="100"
                          className="ctrl-input"
                          placeholder="0"
                          value={rule.diffusion}
                          onChange={(e) => updateRule(idx, 'diffusion', e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                      <NumberField label="Spacing" value={rule.spacing} placeholder="1"
                        title="Minimum gap between rocks in world units, scaled up for heavier blueprints"
                        onChange={(v) => updateRule(idx, 'spacing', v)} />
                    </div>
                    </Advanced>
                  </div>
                  )}

                </>)}
              </EntityCard>
            ); })}
            <AddTile label="Add Placement Rule" onClick={addRule} />
          </EntityCardGrid>

        </div>
      </div>
    </div>
  );
}

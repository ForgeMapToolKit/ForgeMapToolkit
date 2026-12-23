/**
 * Summary — what the chosen .scmap holds (IPC scmap-inspect), read without
 * unpacking it.
 */
const file = (p) => (p ? p.split('/').pop() : '—');

export default function ScmapSummary({ summary }) {
  if (!summary) return null;
  const s = summary;
  const masks = Object.entries(s.masks).filter(([, on]) => on).map(([k]) => k);
  const rows = [
    ['Format', `version ${s.version}`],
    ['Size', `${s.size?.[0]} × ${s.size?.[1]} (${Math.round(s.size?.[0] / 51.2) / 10} km)`],
    ['Terrain shader', s.shader],
    ['Height scale', s.heightmapScale],
    ['Water', s.water ? `surface ${s.water.elevation}, deep ${s.water.deep}, abyss ${s.water.abyss}` : 'none'],
    ['Lighting', `multiplier ${s.lighting.multiplier}${s.lighting.fog ? `, fog ${s.lighting.fog[0]}–${s.lighting.fog[1]}` : ''}`],
    ['Sky cube', file(s.skyCube)],
    ['Environment cubes', s.environmentCubes.map(c => `${c.name} ${file(c.path)}`).join(', ') || '—'],
    ['Decals', `${s.decals}${s.decalGroups ? ` in ${s.decalGroups} groups` : ''}`],
    ['Props', String(s.props)],
    ['Wave generators', String(s.waveGenerators)],
    ['Masks', masks.join(', ') || '—'],
  ];
  return (
    <div className="scmap-summary">
      <dl className="scmap-summary-kv">
        {rows.map(([k, v]) => (<div key={k} className="scmap-summary-row"><dt>{k}</dt><dd>{v}</dd></div>))}
      </dl>

      <div className="ctrl-label">Strata</div>
      <dl className="scmap-summary-kv">
        {s.strata.map(t => (
          <div key={t.slot} className="scmap-summary-row">
            <dt>{t.slot}</dt>
            <dd>{file(t.albedo)} ×{t.albedoScale}{t.normal ? ` · ${file(t.normal)} ×${t.normalScale}` : ''}</dd>
          </div>
        ))}
      </dl>

      {s.topProps.length > 0 && (<>
        <div className="ctrl-label">Most placed props</div>
        <dl className="scmap-summary-kv">
          {s.topProps.map(p => (<div key={p.name} className="scmap-summary-row"><dt>{p.count}</dt><dd>{p.name}</dd></div>))}
        </dl>
      </>)}

      {s.topDecals.length > 0 && (<>
        <div className="ctrl-label">Most used decals</div>
        <dl className="scmap-summary-kv">
          {s.topDecals.map(p => (<div key={p.name} className="scmap-summary-row"><dt>{p.count}</dt><dd>{p.name}</dd></div>))}
        </dl>
      </>)}
    </div>
  );
}

/**
 * OutputSummary — the Output section's right side: what the export writes,
 * read off the same sky object the Lua block and the inject are built from
 * (utils.js buildSkyboxObject), and where it goes. No 3D view here: the
 * sections before Output show the sky, this one only checks it.
 */
const hex = (rgb) => `#${rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const file = (p) => (p ? String(p).split('/').pop() : '—');

const OutputSummary = ({ sky, manualPlanets, mapName, mapsFolderPath, exportRaw, readme }) => {
  const stars = Math.max(0, (sky?.planets?.length || 0) - manualPlanets);
  const target = mapName?.trim()
    ? (exportRaw ? `${mapName.trim()}/skybox_export.scmskybox` : `${mapName.trim()}/*.scmap → skyBox`)
    : '—';
  const groups = [
    ['Target', [
      ['Map', mapName?.trim() || '—'],
      ['Maps folder', mapsFolderPath?.trim() ? 'set' : 'not set'],
      ['Writes', target],
      ['README', readme ? 'yes' : 'no'],
    ]],
    ['Dome', [
      ['Horizon', sky ? `${hex(sky.horizonColor)} · height ${sky.horizonHeight}` : '—'],
      ['Zenith', sky ? `${hex(sky.zenithColor)} · height ${sky.zenithHeight}` : '—'],
      ['Mesh', sky ? `${sky.subDivAx} × ${sky.subDivHeight} · subtract ${sky.subHeight}` : '—'],
      ['Scale', sky ? sky.scale.toFixed(1) : '—'],
    ]],
    ['Content', [
      ['Cirrus layers', sky ? `${sky.cirrusLayers.length} · ×${sky.cirrusMultiplier}` : '—'],
      ['Cirrus texture', file(sky?.cirrusTexture)],
      ['Planets', String(manualPlanets)],
      ['Stars', String(stars)],
      ['Albedo', file(sky?.albedo)],
      ['Glow', sky?.decalGlowMultiplier > 0 ? `${file(sky?.glow)} · ×${sky.decalGlowMultiplier}` : 'off'],
    ]],
  ];
  return (
    <>
      {groups.map(([title, rows]) => (
        <div className="ctrl-block" key={title}>
          <div className="mp-subtitle">{title}</div>
          <dl className="sb-summary">
            {rows.map(([k, v]) => (
              <div key={k} className="sb-summary-row"><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        </div>
      ))}
    </>
  );
};

export default OutputSummary;

/**
 * map-editor.js — what FMT has to know about the FAF Map Editor's command line.
 *
 *   -renderPreviewImage[NoProps|NoDecals|NoPropsDecals] <w> <h> <scenario> <png>
 *
 * The render works from FAForeverMapEditor #110 on (merged 2026-06-15). The
 * v1.2 release is older: it exits without writing a PNG.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const { decode } = require('../domain/png');

const REG_KEY = 'HKCU\\Software\\Forged Alliance Forever\\FAF Map Editor';

function renderFlag({ props = true, decals = true } = {}) {
  if (props && decals) return '-renderPreviewImage';
  if (decals) return '-renderPreviewImageNoProps';
  if (props) return '-renderPreviewImageNoDecals';
  return '-renderPreviewImageNoPropsDecals';
}

/** Unity stores a PlayerPref as "<name>_h<djb2-xor of the name>". */
function prefValueName(name) {
  let hash = 5381;
  for (const byte of Buffer.from(name, 'utf8')) hash = (Math.imul(hash, 33) ^ byte) >>> 0;
  return `${name}_h${hash}`;
}

const asFolder = (p) => (p || '').replace(/\\/g, '/').replace(/\/*$/, '/');

/**
 * The editor's own paths, from FMT's settings. The editor appends "gamedata/"
 * to its installation path itself; FMT's setting points at the gamedata folder.
 */
function editorPaths(settings) {
  return [
    ['InstallationPath', asFolder(settings.faInstallPath).replace(/gamedata\/$/i, '')],
    ['FafDataPath', asFolder(settings.fafPath)],
    ['MapsPath', asFolder(settings.mapsFolder)],
  ].filter(([, value]) => value && value !== '/');
}

/**
 * Give an editor that was never set up by hand the paths it needs to load a
 * map. A path the user has set in the editor is left alone.
 * Returns the names written.
 */
function fillEditorPaths(settings, log = () => {}) {
  if (process.platform !== 'win32') return [];
  const written = [];
  for (const [name, value] of editorPaths(settings)) {
    const valueName = prefValueName(name);
    try {
      execFileSync('reg', ['query', REG_KEY, '/v', valueName], { windowsHide: true, stdio: 'ignore' });
      continue;
    } catch (_) { /* not set yet */ }
    try {
      const data = Buffer.from(`${value}\0`, 'utf8').toString('hex');
      execFileSync('reg', ['add', REG_KEY, '/v', valueName, '/t', 'REG_BINARY', '/d', data, '/f'], { windowsHide: true, stdio: 'ignore' });
      written.push(name);
      log(`editor path set: ${name} = ${value}`);
    } catch (err) {
      log(`editor path ${name} could not be set: ${err.message}`);
    }
  }
  return written;
}

const UNKNOWN_SHADER_MESSAGE = 'The map editor does not know this map\'s terrain shader and drew the ground '
  + 'magenta. The map was not changed. Use an editor build that supports the shader.';

/** Unity draws a material without a matching shader in pure magenta. */
function isUnknownShaderRender(pngPath) {
  const { data } = decode(fs.readFileSync(pngPath));
  let magenta = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 255) magenta++;
  }
  return magenta > data.length / 8;   // more than half of the pixels
}

module.exports = { UNKNOWN_SHADER_MESSAGE, isUnknownShaderRender, renderFlag, prefValueName, editorPaths, fillEditorPaths };

'use strict';
/**
 * asset-folders.js — where props, emitters, skyboxes and textures live.
 *
 * Two folders with the same layout (props/, emitter/, skyboxes/, textures/):
 *   <app>/public       what ships with the toolkit; inside app.asar once
 *                      packaged, so nothing can be written there
 *   <userData>/assets  what the user saved or downloaded
 *
 * Exports:
 *   userAssetPath(...parts) — a path in the user's folder
 *   assetRoots(kind)        — the folders of one kind that exist, the user's first
 */

const path = require('path');
const fs   = require('fs');
const { app } = require('electron');

function userAssetPath(...parts) {
  return path.join(app.getPath('userData'), 'assets', ...parts);
}

function assetRoots(kind) {
  return [userAssetPath(kind), path.join(app.getAppPath(), 'public', kind)]
    .filter((dir) => fs.existsSync(dir));
}

module.exports = { userAssetPath, assetRoots };

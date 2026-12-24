'use strict';
/**
 * prop-reclaim.js — what a stock prop is worth in FAF.
 *
 * FAF ships its own version of the stock prop blueprints and changes what nearly
 * half of them are worth. Those are the values in game, so they stand in for the
 * ones read from the retail env.scd.
 *
 * Exports:
 *   reclaimValues(bpContent)              → { reclaimMass, reclaimEnergy }
 *   setReclaimValues(bpContent, values)   → the blueprint text with these values
 *   openFafProps(fafPath)                 → Archive | null
 *   fafReclaimValues(archive, gamePath)   → values | null when FAF has no such prop
 */

const path = require('path');
const fs   = require('fs');
const { openArchive } = require('../infra/archives');
const { log } = require('../infra/logger');

const KEYS = { reclaimMass: 'ReclaimMassMax', reclaimEnergy: 'ReclaimEnergyMax' };

/** What a prop blueprint is worth; null where it names nothing. */
function reclaimValues(bpContent) {
  const read = (key) => {
    const m = bpContent.match(new RegExp(`${key}\\s*=\\s*([\\d.]+)`));
    return m ? parseFloat(m[1]) : null;
  };
  return { reclaimMass: read(KEYS.reclaimMass), reclaimEnergy: read(KEYS.reclaimEnergy) };
}

/** Write both values into a blueprint, adding the line or the Economy block it lacks. */
function setReclaimValues(bpContent, values) {
  let text = bpContent;
  for (const [name, key] of Object.entries(KEYS)) {
    const value = values[name] ?? 0;
    const line = new RegExp(`(\\b${key}\\s*=\\s*)(?:'[^']*'|"[^"]*"|[^,\\s}]+)`);
    if (line.test(text)) text = text.replace(line, (m, pre) => `${pre}${value}`);
    else if (!value) continue;
    else if (/\bEconomy\s*=\s*\{/.test(text)) text = text.replace(/\bEconomy\s*=\s*\{/, (m) => `${m}\n        ${key} = ${value},`);
    else text = text.replace(/PropBlueprint\s*\{/, (m) => `${m}\n    Economy = {\n        ${key} = ${value},\n    },`);
  }
  return text;
}

/** FAF's env.nx2, or null with the reason in the log. */
async function openFafProps(fafPath) {
  if (!fafPath) return null;
  const archive = [path.join(fafPath, 'gamedata'), fafPath]
    .map((dir) => path.join(dir, 'env.nx2')).find((f) => fs.existsSync(f));
  if (!archive) { log.warn(`No env.nx2 under ${fafPath}: reclaim values are the retail game's`); return null; }
  try {
    return await openArchive(archive);
  } catch (e) {
    log.warn(`Could not read FAF's prop values from ${archive}: ${e.message}`);
    return null;
  }
}

async function fafReclaimValues(archive, gamePath) {
  const file = archive?.find(gamePath.replace(/^\//, ''));
  if (!file) return null;
  try {
    return reclaimValues(await archive.readText(file));
  } catch (e) {
    log.warn(`Could not read FAF's ${gamePath}: ${e.message}`);
    return null;
  }
}

module.exports = { reclaimValues, setReclaimValues, openFafProps, fafReclaimValues };

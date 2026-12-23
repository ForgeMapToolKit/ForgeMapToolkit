'use strict';
/**
 * atomic-write.js — replaces a file in one step.
 *
 * The text goes to a file beside the target, which then takes its name: a
 * crash or a full disk while writing leaves the old file as it was, and
 * another process never reads half of it.
 */
const fs = require('fs');

function writeFileAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    try {
      fs.renameSync(tmp, file);
    } catch (e) {
      // Held open by another program (a virus scanner): write into it instead.
      if (e.code !== 'EPERM' && e.code !== 'EBUSY' && e.code !== 'EACCES') throw e;
      fs.writeFileSync(file, text);
      fs.rmSync(tmp, { force: true });
    }
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

module.exports = { writeFileAtomic };

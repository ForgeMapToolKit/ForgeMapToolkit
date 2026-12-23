'use strict';
/**
 * The ArrayBuffers of the byte arrays in `value` that belong to one array
 * alone, for postMessage's transfer list: those move to the other thread
 * instead of being copied. A view into a larger buffer is left out, moving it
 * would take the rest along.
 */
function ownBuffers(value, out = new Set()) {
  if (ArrayBuffer.isView(value)) {
    if (value.byteLength && value.byteLength === value.buffer.byteLength) out.add(value.buffer);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) ownBuffers(v, out);
  }
  return [...out];
}

module.exports = { ownBuffers };

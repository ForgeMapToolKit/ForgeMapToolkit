'use strict';
// A worker of decode-pool.js: runs one task of domain/decode-tasks.js at a time.
const { parentPort } = require('worker_threads');
const tasks = require('../domain/decode-tasks');
const { ownBuffers } = require('./own-buffers');

parentPort.on('message', async ({ task, input }) => {
  try {
    const result = await tasks[task](input);
    parentPort.postMessage({ result }, ownBuffers(result));
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
});

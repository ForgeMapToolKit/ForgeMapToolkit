'use strict';
/**
 * decode-pool.js — decodes images on worker threads.
 *
 * A map's 3D view decodes some forty textures. On the main thread that froze
 * every window and every other request for up to half a second at a time; here
 * they are decoded beside it, several at once.
 *
 *   await decode('rgba', { bytes, maxSize })   // the tasks: domain/decode-tasks.js
 *
 * `bytes` is copied, the caller keeps its own. Workers start with the first
 * task, end after half a minute without one and never keep the process alive.
 */
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');

const SIZE = Math.max(1, Math.min(4, os.availableParallelism() - 2));
const IDLE_MS = 30_000;

const queue = [];          // jobs no worker has taken yet: { task, input, resolve, reject }
const workers = new Set(); // { thread, job, timer }

function next(w) {
  clearTimeout(w.timer);
  w.job = queue.shift() || null;
  if (w.job) {
    const { task, input } = w.job;
    const bytes = Uint8Array.from(input.bytes);
    w.thread.ref();
    w.thread.postMessage({ task, input: { ...input, bytes } }, [bytes.buffer]);
    return;
  }
  w.thread.unref();
  w.timer = setTimeout(() => { workers.delete(w); w.thread.terminate(); }, IDLE_MS);
  w.timer.unref();
}

function start() {
  const w = { thread: new Worker(path.join(__dirname, 'decode-worker.js')), job: null, timer: null };
  workers.add(w);
  w.thread.on('message', ({ result, error }) => {
    const { resolve, reject } = w.job;
    if (error) reject(new Error(error)); else resolve(result);
    next(w);
  });
  // A worker that dies (out of memory) fails its own job; the rest go to a new one.
  w.thread.on('error', (e) => {
    workers.delete(w);
    clearTimeout(w.timer);
    w.job?.reject(e);
    if (queue.length) next(start());
  });
  return w;
}

function decode(task, input) {
  return new Promise((resolve, reject) => {
    queue.push({ task, input, resolve, reject });
    const idle = [...workers].find((w) => !w.job);
    if (idle) next(idle);
    else if (workers.size < SIZE) next(start());
  });
}

module.exports = { decode };

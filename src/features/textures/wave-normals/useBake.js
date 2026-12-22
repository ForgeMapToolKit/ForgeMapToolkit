/**
 * useBake — owns the bake workers and the layer results they produce.
 *
 * The layers of a bake are independent, so a run spreads them over up to
 * Settings → Performance → Max Worker Threads workers, each baking its share.
 * A run that is superseded gets its workers terminated, which is the only
 * reliable way to cancel work inside a synchronous FFT. Every worker holds its
 * own FFT buffers: more workers trade memory for time.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

const PHASE_LABEL = {
  spectrum:  'building spectrum',
  transform: 'inverse transform + scatter',
};

/** Deals `targets` round-robin into at most `n` groups. */
function deal(targets, n) {
  const groups = Array.from({ length: Math.max(1, Math.min(n, targets.length)) }, () => []);
  targets.forEach((t, i) => groups[i % groups.length].push(t));
  return groups;
}

export default function useBake({ maxWorkers = 4 } = {}) {
  const workersRef = useRef([]);
  const runIdRef  = useRef(0);

  const [layers, setLayers] = useState(null);
  const [busy, setBusy]     = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError]   = useState(null);
  const [elapsed, setElapsed] = useState(null);

  const stopAll = useCallback(() => {
    for (const w of workersRef.current) w.terminate();
    workersRef.current = [];
  }, []);

  useEffect(() => stopAll, [stopAll]);

  const run = useCallback((payload) => {
    stopAll();
    const runId = ++runIdRef.current;
    const t0 = performance.now();

    const targets = payload.only == null ? payload.slots.map((_, i) => i) : [payload.only];
    const limit = Math.max(1, Math.min(16, Math.round(Number(maxWorkers)) || 1));
    const groups = deal(targets, limit);
    const total = targets.length;
    let done = 0;

    setBusy(true);
    setError(null);
    setProgress({ slot: 0, total, phase: 'spectrum', label: PHASE_LABEL.spectrum });

    const one = (group) => new Promise((resolve, reject) => {
      const w = new Worker(new URL('./bakeWorker.js', import.meta.url), { type: 'module' });
      workersRef.current.push(w);
      w.onmessage = (e) => {
        if (runId !== runIdRef.current) return;   // a newer run took over
        const msg = e.data;
        if (msg.type === 'progress') {
          setProgress({ slot: Math.min(done, total - 1), total, phase: msg.phase, label: PHASE_LABEL[msg.phase] || msg.phase });
          return;
        }
        if (msg.type === 'error') { reject(new Error(msg.message)); return; }
        done += msg.results.length;
        resolve(msg.results);
      };
      w.onerror = (ev) => reject(new Error(ev.message || 'worker failed to start'));
      w.postMessage({ ...payload, targets: group });
    });

    return Promise.all(groups.map(one)).then((parts) => {
      if (runId !== runIdRef.current) return null;
      // Back into the order one worker would have produced: group g's k-th
      // result belongs to groups[g][k].
      const byTarget = new Map();
      parts.forEach((part, g) => part.forEach((r, k) => byTarget.set(groups[g][k], r)));
      const results = targets.map(t => byTarget.get(t));
      setLayers(prev => {
        if (payload.only == null) return results;
        // Single-layer re-bake: splice the new result into the existing set.
        const next = [...(prev || [])];
        for (const r of results) {
          const at = next.findIndex(l => l.index === r.index);
          if (at >= 0) next[at] = r; else next.push(r);
        }
        return next;
      });
      setElapsed(performance.now() - t0);
      return results;
    }, (err) => {
      if (runId !== runIdRef.current) return null;
      setError(err.message);
      return null;
    }).finally(() => {
      if (runId !== runIdRef.current) return;
      stopAll();
      setBusy(false);
      setProgress(null);
    });
  }, [maxWorkers, stopAll]);

  const cancel = useCallback(() => {
    runIdRef.current++;
    stopAll();
    setBusy(false);
    setProgress(null);
  }, [stopAll]);

  const reset = useCallback(() => {
    setLayers(null);
    setElapsed(null);
    setError(null);
  }, []);

  return { layers, busy, progress, error, elapsed, run, cancel, reset };
}

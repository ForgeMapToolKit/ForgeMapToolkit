/**
 * useDdsPreview — turns a preview URL that may point at a local .dds into
 * something an <img> can show.
 *
 * A .dds never goes into <img> directly: the renderer may not load file:// and
 * cannot decode DDS, so main decodes it into a data URL. Those data URLs are
 * kept in one cache for the whole app, least recently used first out, capped
 * by Settings → Performance → DDS Preview Cache Size.
 *
 * Previews are small, so main is asked for a level of at most PREVIEW_PX
 * (or the caller's maxSize): a 4096 px albedo then decodes its 512 px mip
 * instead of the whole image. Rows that show the same file while it is being
 * decoded share one request.
 *
 * A long list (the Props Library draws every prop of the game) must not
 * decode everything at once: with `lazyRef` a row asks only once its element
 * comes near the screen, and at most MAX_RUNNING decodes run in main at a
 * time, the rest wait their turn.
 */

import { useEffect, useState } from 'react';
import { electronAPI } from '../../ipc';

const DEFAULT_SIZE = 200;
const PREVIEW_PX = 512;
let limit = DEFAULT_SIZE;
const MAX_RUNNING = 3;
const cache = new Map(); // key -> data URL or null (decode failed)
const inFlight = new Map(); // key -> Promise<data URL or null>
const waiting = [];
let running = 0;

function pump() {
  while (running < MAX_RUNNING && waiting.length) {
    const start = waiting.shift();
    running++;
    start().finally(() => { running--; pump(); });
  }
}

function request(previewUrl, size) {
  const key = keyOf(previewUrl, size);
  const pending = inFlight.get(key);
  if (pending) return pending;
  const filePath = previewUrl.replace(/^file:\/+/, '').replace(/\//g, '\\');
  const job = new Promise((resolve) => {
    waiting.push(() => electronAPI().invoke('dds-to-dataurl', { filePath, maxSize: size })
      .then((result) => {
        const src = result?.success ? result.dataUrl : null;
        remember(key, src);
        resolve(src);
      })
      .catch(() => resolve(null)));
    pump();
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

const keyOf = (url, size) => (size === PREVIEW_PX ? url : `${url}@${size}`);

/** Applies the setting; shrinks the cache at once when it got smaller. */
export function setDdsCacheSize(n) {
  const v = Math.round(Number(n));
  limit = Number.isFinite(v) && v >= 0 ? v : DEFAULT_SIZE;
  while (cache.size > limit) cache.delete(cache.keys().next().value);
}

function cached(url) {
  if (!cache.has(url)) return undefined;
  const v = cache.get(url);
  cache.delete(url); // re-insert: Map order is the recency order
  cache.set(url, v);
  return v;
}

function remember(url, src) {
  if (limit === 0) return;
  cache.delete(url);
  cache.set(url, src);
  while (cache.size > limit) cache.delete(cache.keys().next().value);
}

const isDds = (url) => url.toLowerCase().endsWith('.dds');

/** Whether `ref`'s element is on or near the screen (always true without a ref). */
function useNearScreen(ref) {
  const [near, setNear] = useState(!ref);
  useEffect(() => {
    if (!ref) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); }
    }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return near;
}

export default function useDdsPreview(previewUrl, { lazyRef = null, maxSize = PREVIEW_PX } = {}) {
  const size = Math.max(16, Math.round(maxSize) || PREVIEW_PX);
  const near = useNearScreen(lazyRef);
  const [resolvedSrc, setResolvedSrc] = useState(() =>
    !previewUrl ? null : isDds(previewUrl) ? (cached(keyOf(previewUrl, size)) ?? null) : previewUrl);

  useEffect(() => {
    if (!previewUrl) { setResolvedSrc(null); return; }
    if (!isDds(previewUrl)) { setResolvedSrc(previewUrl); return; }
    const hit = cached(keyOf(previewUrl, size));
    if (hit !== undefined) { setResolvedSrc(hit); return; }
    if (!near) return;

    let live = true;
    setResolvedSrc(null);
    request(previewUrl, size)
      .then((src) => { if (live) setResolvedSrc(src); })
      .catch(() => { if (live) setResolvedSrc(null); });
    return () => { live = false; };
  }, [previewUrl, size, near]);

  return resolvedSrc;
}

/**
 * useDdsPreview — turns a preview URL that may point at a local .dds into
 * something an <img> can show.
 *
 * A .dds never goes into <img> directly: the renderer may not load file:// and
 * cannot decode DDS, so main decodes it into a data URL. Those data URLs are
 * kept in one cache for the whole app, least recently used first out, capped
 * by Settings → Performance → DDS Preview Cache Size.
 *
 * Previews are small, so main is asked for a level of at most PREVIEW_PX: a
 * 4096 px albedo then decodes its 512 px mip instead of the whole image. Rows
 * that show the same file while it is being decoded share one request.
 */

import { useEffect, useState } from 'react';
import { electronAPI } from '../../ipc';

const DEFAULT_SIZE = 200;
const PREVIEW_PX = 512;
let limit = DEFAULT_SIZE;
const cache = new Map(); // previewUrl -> data URL or null (decode failed)
const inFlight = new Map(); // previewUrl -> Promise<data URL or null>

function request(previewUrl) {
  const running = inFlight.get(previewUrl);
  if (running) return running;
  const filePath = previewUrl.replace(/^file:\/+/, '').replace(/\//g, '\\');
  const job = electronAPI().invoke('dds-to-dataurl', { filePath, maxSize: PREVIEW_PX })
    .then((result) => {
      const src = result?.success ? result.dataUrl : null;
      remember(previewUrl, src);
      return src;
    })
    .finally(() => inFlight.delete(previewUrl));
  inFlight.set(previewUrl, job);
  return job;
}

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

export default function useDdsPreview(previewUrl) {
  const [resolvedSrc, setResolvedSrc] = useState(() =>
    !previewUrl ? null : isDds(previewUrl) ? (cached(previewUrl) ?? null) : previewUrl);

  useEffect(() => {
    if (!previewUrl) { setResolvedSrc(null); return; }
    if (!isDds(previewUrl)) { setResolvedSrc(previewUrl); return; }
    const hit = cached(previewUrl);
    if (hit !== undefined) { setResolvedSrc(hit); return; }

    let live = true;
    setResolvedSrc(null);
    request(previewUrl)
      .then((src) => { if (live) setResolvedSrc(src); })
      .catch(() => { if (live) setResolvedSrc(null); });
    return () => { live = false; };
  }, [previewUrl]);

  return resolvedSrc;
}

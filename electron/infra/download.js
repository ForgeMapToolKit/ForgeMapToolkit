'use strict';
/**
 * download.js — fetches a file from GitHub into memory.
 *
 * The toolkit downloads assets from GitHub only, so nothing else is asked,
 * redirects included. The whole file is read before the caller writes it: a
 * connection that breaks off leaves no half-written file behind.
 *
 * Exports: fetchFromGitHub(url) → Promise<Buffer>
 */

const https = require('https');

const HOSTS = /^(github\.com|[\w-]+\.githubusercontent\.com)$/i;
const MAX_BYTES = 256 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const IDLE_MS = 30_000;

function fetchFromGitHub(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    if (target.protocol !== 'https:' || !HOSTS.test(target.hostname)) {
      throw new Error(`Not a GitHub address: ${target.protocol}//${target.host}`);
    }
    const req = https.get(target, { headers: { 'User-Agent': 'ForgeMapToolkit' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) { reject(new Error('Too many redirects')); return; }
        resolve(fetchFromGitHub(new URL(res.headers.location, target).href, redirects + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} for ${target.href}`));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BYTES) { req.destroy(new Error('The file is too large')); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('aborted', () => reject(new Error('The connection broke off')));
      res.on('error', reject);
    });
    req.setTimeout(IDLE_MS, () => req.destroy(new Error('GitHub did not answer in time')));
    req.on('error', reject);
  });
}

module.exports = { fetchFromGitHub };

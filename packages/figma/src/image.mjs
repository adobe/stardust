/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
// A picture swapped in Figma, as both hosts take it (worker.mjs, node.mjs). The plugin holds no session, so a picture is kept only for a
// capture that exists (the request names it: cap), under a name made here from the picture's own content (the same picture twice is one,
// and no picture is ever written over), within a size, and so many for one capture. Also: the form of a capture's id, and the limits a
// deployment may set.
export const IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
// a capture's id: c and 20 letters or digits from the browser's random source (addon/figma.js); the ids made before were shorter. A
// request names its capture with that word: anything else it sends there (a list, an object, a number) names no capture
export const CAP_ID = /^c[a-z0-9]{6,32}$/;
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
// What a deployment (or a test) sets, and what holds without it:
//   SL_FIGMA_IMAGE_MAX_BYTES      one picture: 8 MB
//   SL_FIGMA_IMAGES_PER_CAPTURE   the pictures kept for one capture: 40
//   SL_UPLOAD_TTL_S               how long a picture is kept, in seconds: 30 days (as any upload: retention.mjs)
//   SL_FIGMA_CAPTURE_TTL_S        how long a capture is kept after its last write, in seconds: 7 days
//   SL_FIGMA_CAPTURE_MAX_CHARS    a capture's tree and map as sent, and the edits it holds, as JSON: 8 million characters each
export const figmaLimits = (env = {}) => ({ bytes: num(env?.SL_FIGMA_IMAGE_MAX_BYTES, 8 * 1024 * 1024), count: num(env?.SL_FIGMA_IMAGES_PER_CAPTURE, 40), keep: num(env?.SL_UPLOAD_TTL_S, 30 * 86400),
  capture: num(env?.SL_FIGMA_CAPTURE_TTL_S, 7 * 86400), chars: num(env?.SL_FIGMA_CAPTURE_MAX_CHARS, 8e6) });
// A capture is ended when its last write (seen; one kept before that was noted: its making, at) is longer ago than its time, whatever the
// store still holds of it: it then reads as no such capture. (now: the request's clock, in ms)
export const captureEnded = (c, env, now = Date.now()) => { const t = Date.parse(c?.seen || c?.at || ''); return Number.isFinite(t) && now - t > figmaLimits(env).capture * 1000; };
export const captureOf = async (store, env, cap, now = Date.now()) => { const c = typeof cap === 'string' && CAP_ID.test(cap) ? await store.get(`figma:${cap}`) : null; return c && !captureEnded(c, env, now) ? c : null; };
const base64Chars = (bytes) => Math.ceil(bytes / 3) * 4;
// a request's body is not read at all when it says it is longer than a picture of that size can be (the JSON around it: 4,096 more)
export const imageBodyTooLong = (length, env) => Number(length) > base64Chars(figmaLimits(env).bytes) + 4096;
const tooLarge = (lim) => ({ status: 413, error: `the image is too large (at most ${Math.round(lim.bytes / 1024)} KB)` });
export const imageTooLong = (env) => tooLarge(figmaLimits(env));

// what a picture is, by its own first bytes
const kindOf = (b) => { const is = (i, ...xs) => xs.every((x, j) => b[i + j] === x); const says = (i, t) => [...t].every((ch, j) => b[i + j] === ch.charCodeAt(0));
  return is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? 'png' : is(0, 0xff, 0xd8, 0xff) ? 'jpg' : says(0, 'GIF87a') || says(0, 'GIF89a') ? 'gif' : says(0, 'RIFF') && says(8, 'WEBP') ? 'webp' : null; };
// the uploads of one capture take their turn in this process: one reads the capture's list and writes it before the next reads it, so
// the count holds for uploads sent at once. (Across the copies of a Worker it is as exact as their store: a firm count there needs one
// place that takes the turns.)
const turns = new Map();
const inTurn = (cap, job) => { const run = (turns.get(cap) || Promise.resolve()).then(job); const done = run.then(() => {}, () => {}); turns.set(cap, done); done.then(() => { if (turns.get(cap) === done) turns.delete(cap); }); return run; };
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

// store: get(key), put(key, value, { ttl }); body: { cap, data } (data: the picture in base64; a name the caller gives it is not used)
// keep({ name, ext, type, bytes, data, ttl }): the host writes the picture where it serves it from
// → { name, ext } or { status, error }
export async function takeImage(store, env, body, keep) { const lim = figmaLimits(env); const cap = typeof body?.cap === 'string' ? body.cap : '';
  if (!CAP_ID.test(cap)) return { status: 400, error: 'an image is kept for a part sent to Figma: the request names its capture (cap)' };
  if (typeof body.data !== 'string' || !body.data) return { status: 400, error: 'image needs data' };
  if (body.data.length > base64Chars(lim.bytes)) return tooLarge(lim);
  if (!(await captureOf(store, env, cap))) return { status: 404, error: 'no such capture' };
  let bytes; try { const bin = atob(body.data); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i); } catch { return { status: 400, error: 'not an image' }; }
  if (bytes.length > lim.bytes) return tooLarge(lim);
  const ext = kindOf(bytes); if (!ext) return { status: 400, error: 'not an image' };
  const name = hex(await crypto.subtle.digest('SHA-256', bytes));
  // the capture's pictures, by name (figma-img:of:<cap>, beside the pictures): one it has already is answered and not written again; the
  // list lasts as long as a picture does
  return inTurn(cap, async () => { const had = await store.get(`figma-img:of:${cap}`); const names = Array.isArray(had) ? had : [];
    if (!names.includes(name)) { if (names.length >= lim.count) return { status: 429, error: `this part has all the images it can keep (${lim.count})` };
      await keep({ name, ext, type: IMG_TYPES[ext], bytes, data: body.data, ttl: lim.keep }); await store.put(`figma-img:of:${cap}`, [...names, name], { ttl: lim.keep }); }
    return { name, ext }; }); }

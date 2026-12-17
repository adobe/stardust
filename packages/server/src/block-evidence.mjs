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
// A block's evidence across the site (DESIGNER.md decision 21): the site's Optel read on the pages that use the block (the site's block map,
// usage.mjs `where`), the 30 most viewed of them, and its friction summed over them (friction.mjs on all their views at once: a part's clicks
// counted on every page it is on). Its findings stand at block reach: no page of their own, the block and the site. Plain JavaScript: run in
// the extension's background on the bundles it reads with the key it holds, and in Node by the tests.
//   viewsByPath(bundles)                                     → { path: weighted views }
//   blockPagesOf(where, block, views)                        → the block's pages, most viewed first, 30 at most
//   blockFriction(bundles, { block, domain, paths, days })   → { pages, views, sampled, findings }
//   readHours({ url, wanted })                               → the site's hourly files read newest first, within a time that fits a run
//   hourViews(response, wanted)                              → one hourly file read as it comes: only the wanted pages' views are kept
import * as optel from './vendor/optel-client.js';
import { frictionOfPages, frictionFindings } from './friction.mjs';
import { pageIndexOf, placerOf } from './place.mjs';

export const BLOCK_PAGES = 30;
const BLOCK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// a view's path, as the site's map writes its pages (no query, no trailing slash but the root's, no .html)
export const pathOfView = (b) => { let p = '/'; try { p = new URL(b.url).pathname; } catch { p = String(b?.url || '/').split(/[?#]/)[0]; } return p.replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/'; };
export function viewsByPath(bundles) { const out = {}; for (const b of (bundles || []).filter(optel.isHumanView)) { const p = pathOfView(b); out[p] = (out[p] || 0) + (b.weight || 0); } return out; }
// the pages a block is read on: the ones the site's map has it on, the most viewed first (one with no views keeps its place after them)
export function blockPagesOf(where, block, views = {}) { const own = [...new Set((where?.[block] || []).filter((p) => typeof p === 'string' && /^\/[^\s?#]{0,300}$/.test(p)))];
  return own.map((p, i) => ({ p, i, v: views[p] || 0 })).sort((a, b) => b.v - a.v || a.i - b.i).slice(0, BLOCK_PAGES).map((x) => x.p); }
// The live site's name for the block: its own (an Edge Delivery site) or one its name is a part of, by whole words (a site's components are
// named `cmp-teaser`, `home-hero-section`, `cards-list`): a copy's block keeps the name of the component it was made from, more or less
export function sameBlock(live, block) { const a = String(live || '').toLowerCase(), b = String(block || '').toLowerCase(); if (!a || !b) return false; if (a === b) return true;
  const as = a.split(/[-_]+/), bs = b.split(/[-_]+/); for (let i = 0; i + bs.length <= as.length; i += 1) if (bs.every((w, k) => as[i + k] === w || as[i + k] === `${w}s` || `${as[i + k]}s` === w)) return true; return false; }
// the block's friction on those pages, summed: the findings friction.mjs makes, at block reach. Those about the block (by its name on the live
// site, sameBlock) are its own; the rest of those pages' friction comes as nearby (the live site's markup can name its parts otherwise: a
// copy's block is not always found by its name there), said as found on the pages that use it, for the run to weigh
export function blockFriction(bundles, { block, domain = '', paths = [], days = null, at = '', placerFor = null } = {}) {
  if (!BLOCK.test(String(block || ''))) return { pages: [], views: 0, sampled: 0, findings: [], nearby: [] };
  const on = new Set(paths); const views = (bundles || []).filter((b) => on.has(pathOfView(b))); const n = paths.length; const pages = `${n} page${n === 1 ? '' : 's'}`;
  // (placerFor: the page a view was on, with its own blocks as the copy has them, place.mjs: what was clicked there is placed on those
  // blocks. A part placed in this block is the block's own whatever the live site's markup calls it; one placed in another block of the
  // page is not about this block and is left out; a view of a page whose blocks are not known is read by its selector's names, as before)
  const read = frictionOfPages(views, { page: { domain, path: `/(the ${block} block)` }, days, placerFor, limit: 60 });
  const own = read.groups.filter((g) => (g.on ? g.block === block : sameBlock(g.block, block))).slice(0, 12); const other = read.groups.filter((g) => !g.on && !sameBlock(g.block, block));
  const findings = frictionFindings({ ...read, groups: own.map((g) => ({ ...g, live: g.block, block })) }, { at }).map((f) => ({ ...f, where: { ...f.where, page: undefined }, says: `${f.says.replace(/\.$/, '')}, on ${pages} that use it.` }));
  const nearby = frictionFindings({ ...read, page: { domain, path: `/(near the ${block} block)` }, groups: other.slice(0, 6) }, { at }).map((f) => ({ ...f, where: { ...f.where, page: undefined },
    says: `${f.says.replace(/\.$/, '')}, on the ${pages} that use the ${block} block (the live site's markup names it otherwise: the run decides if it is about the ${block} block).` }));
  return { pages: [...on], views: read.views, sampled: read.sampled, placed: read.placed, findings, nearby };
}
// the copy's pages on the live site: as the page's own path is mapped (the same prefix), each copy path by its live path
export function livePaths(copyPage, livePage, paths) { const own = String(copyPage || '/').replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/'; const live = String(livePage || '/');
  const prefix = own !== '/' && live.replace(/\.html$/, '').endsWith(own) ? live.replace(/\.html$/, '').slice(0, -own.length) : own === '/' ? live.replace(/\.html$/, '').replace(/\/(index)?$/, '') : '';
  // (a copy that keeps the production's prefix in its other pages' paths, its home at / for the production's /en-us: those paths as they are)
  const liveOf = (x) => (prefix && (x === prefix || x.startsWith(`${prefix}/`)) ? x : `${prefix}${x}`);
  return new Map((paths || []).filter((x) => typeof x === 'string' && /^\/[^\s?#]{0,300}$/.test(x)).slice(0, 60).map((x) => [liveOf(x).replace(/\/\/+/g, '/').replace(/(.)\/$/, '$1'), x])); }
// a whole read: the views per copy page, its 30 most viewed, the friction over them (its own and nearby).
// indexes: { <copy path>: the page's own blocks, as its browser lists them (place.mjs pageIndexOf) }, for the pages they are known for: what
// was clicked on the live page is placed on the copy's blocks there, so a block gets its own findings where the live site's markup names
// its parts otherwise
export function blockRead(views, { block, domain, copyOf, days, at, indexes = null }) { const byLive = viewsByPath(views); const byCopy = Object.fromEntries(Object.entries(byLive).filter(([p]) => copyOf.has(p)).map(([p, v]) => [copyOf.get(p), Math.round(v)]));
  const pages = blockPagesOf({ [block]: [...copyOf.values()] }, block, byCopy); const liveOf = new Map([...copyOf].map(([l, c]) => [c, l]));
  const placers = new Map(); if (indexes && typeof indexes === 'object') for (const p of pages) { const ix = pageIndexOf(indexes[p]); const live = liveOf.get(p); if (ix && live) placers.set(live, placerOf(ix, { path: live })); }
  const r = blockFriction(views, { block, domain, paths: pages.map((p) => liveOf.get(p)).filter(Boolean), days, at, placerFor: placers.size ? (v) => placers.get(pathOfView(v)) || null : null });
  return { findings: r.findings, nearby: r.nearby, pages, views: byCopy, sampled: r.sampled, days, placed: placers.size }; }

// ---------- the read itself, bounded ----------
// A site's usage data comes as one file an hour. A production site with heavy traffic writes tens of MB an hour: a day of them is near a
// GB, a week more than any read can hold or a run can wait for. So the files are read newest first, a few at a time, each as it comes
// (hourViews: never held whole), in stages (the last day, then the week, then the month), and the read ends at a stage's end with enough
// views, when the month is read, when its time is up, or when it has read as much as one read should take from a person's connection
// (maxBytes, as the files unpack: about a day of such a site), with what it has by then: a block's evidence from the hours read, and how
// many that was, said in plain words (windowSays). A file that fails is counted and said, never silent; a key that is refused ends the read.
export const READ = { budgetMs: 40000, maxBytes: 1e9, lanes: 6, enough: 300, stages: [24, 168, 720] };
const HOUR = 3600e3; const URL_IN = /"url"\s*:\s*"((?:[^"\\]|\\.)*)"/;
const unesc = (x) => { try { return JSON.parse(`"${x}"`); } catch { return x; } };
// One hourly file ({"rumBundles":[{…},{…}]}), read as its bytes arrive: each view's own text is cut out as its braces close (strings and
// escapes minded), its address read from that text, and only a view wanted(url) says yes to is parsed. → { views, total, bytes }
export async function hourViews(res, wanted) { const keep = (b) => { try { return !!wanted(b?.url || ''); } catch { return false; } };
  if (!res?.body?.getReader) { const all = (await res.json())?.rumBundles || []; return { views: all.filter(keep), total: all.length, bytes: 0 }; }
  const reader = res.body.getReader(); const dec = new TextDecoder(); const out = []; let depth = 0, inStr = false, esc = false, total = 0, bytes = 0; let cur = [];
  const close = (text) => { total += 1; const m = URL_IN.exec(text); if (!m || !keep({ url: unesc(m[1]) })) return; try { const b = JSON.parse(text); if (keep(b)) out.push(b); } catch { /* a view cut short: left out */ } };
  for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength; const s = dec.decode(value, { stream: true }); let from = depth >= 2 ? 0 : -1;
    for (let i = 0; i < s.length; i += 1) { const c = s.charCodeAt(i);
      if (inStr) { if (esc) esc = false; else if (c === 92) esc = true; else if (c === 34) inStr = false; continue; }
      if (c === 34) inStr = true;
      else if (c === 123) { depth += 1; if (depth === 2) from = i; }
      else if (c === 125) { if (depth === 2) { cur.push(s.slice(from, i + 1)); close(cur.length === 1 ? cur[0] : cur.join('')); cur = []; from = -1; } depth -= 1; } }
    if (depth >= 2 && from >= 0) cur.push(s.slice(from)); }
  return { views: out, total, bytes }; }
// The hours read: url(date) → an hourly file's address (the key in it), wanted(url) → is this view one of the pages read. Newest first, `lanes`
// files at once, a stage after the other; the clock is asked before each file and an alarm ends the files still coming when the time is up.
// → { views, hours (files read, an hour with no file counts), of (the stage it was in), failed, ended: enough | all | time | size | key, ms, seen, bytes }
export async function readHours({ url, wanted, fetch: fetchImpl = globalThis.fetch, now = Date.now(), clock = Date.now, budgetMs = READ.budgetMs, maxBytes = READ.maxBytes, lanes = READ.lanes, enough = READ.enough, stages = READ.stages, onProgress = null } = {}) {
  const t0 = clock(); const ac = new AbortController(); const views = []; let hours = 0, failed = 0, seen = 0, bytes = 0, ended = null, of = stages[0] || 0; const top = Math.floor(now / HOUR) * HOUR;
  const late = () => clock() - t0 >= budgetMs; const alarm = setTimeout(() => { if (!ended) { ended = 'time'; ac.abort(); } }, Math.max(0, budgetMs));
  const one = async (k) => { let res; try { res = await fetchImpl(url(new Date(top - k * HOUR)), { signal: ac.signal, credentials: 'omit' }); } catch { if (!ac.signal.aborted) { failed += 1; hours += 1; } return; }
    if (res.status === 401 || res.status === 403) { ended = ended || 'key'; ac.abort(); return; }
    if (res.status === 404) { hours += 1; return; } if (!res.ok) { failed += 1; hours += 1; return; } // (404: no file for that hour, nothing visited or not written yet)
    try { const r = await hourViews(res, wanted); for (const v of r.views) views.push(v); seen += r.total; bytes += r.bytes; hours += 1; } catch { if (!ac.signal.aborted) { failed += 1; hours += 1; } } };
  try { let k = 0;
    for (const stage of stages) { of = stage; const queue = []; for (; k < stage; k += 1) queue.push(k);
      const lane = async () => { while (queue.length && !ended) { if (late()) { ended = 'time'; ac.abort(); return; } if (bytes >= maxBytes) { ended = 'size'; return; } await one(queue.shift()); onProgress?.(hours, of); } };
      await Promise.all(Array.from({ length: Math.max(1, lanes) }, lane)); if (ended) break; if (views.length >= enough) { ended = 'enough'; break; } }
    ended = ended || 'all'; } finally { clearTimeout(alarm); }
  return { views, hours, of, failed, ended, ms: clock() - t0, seen, bytes }; }
// what a read covered, for the findings' own words: whole days (a read under a day counts as one)
export const windowDays = (w) => Math.max(1, Math.round((w?.hours || 0) / 24));
// a read's window as kept and said: checked (a browser sends it), its words made here, never taken
export function windowOf(w) { const n = (x, max) => (Number.isInteger(x) && x >= 0 && x <= max ? x : 0); const ended = ['enough', 'all', 'time', 'size', 'key'].includes(w?.ended) ? w.ended : 'all';
  const out = { hours: n(w?.hours, 720), of: n(w?.of, 720) || n(w?.hours, 720), failed: n(w?.failed, 720), ended, ms: n(Math.round(Number(w?.ms) || 0), 3600e3) }; return { ...out, says: windowSays(out) }; }
export function windowSays(w) { const span = (h) => (h < 48 ? `${h} hour${h === 1 ? '' : 's'}` : `${Math.round(h / 24)} days`); const lost = w.failed ? `; ${w.failed} of those hours could not be read` : '';
  if (w.ended === 'key') return 'the usage data key was refused for this site: nothing was read';
  if (w.ended === 'time') return w.hours ? `the usage data was too large to read in time: read ${w.hours} of ${w.of} hours${lost}` : `the usage data could not be read in time: none of ${w.of} hours`;
  if (w.ended === 'size') return `the usage data was too large to read whole: read ${w.hours} of ${w.of} hours${lost}`;
  return `read the last ${span(w.hours)} of usage data${lost}`; }

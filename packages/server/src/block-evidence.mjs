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
import * as optel from './vendor/optel-client.js';
import { frictionOf, frictionFindings } from './friction.mjs';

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
export function blockFriction(bundles, { block, domain = '', paths = [], days = null, at = '' } = {}) {
  if (!BLOCK.test(String(block || ''))) return { pages: [], views: 0, sampled: 0, findings: [], nearby: [] };
  const on = new Set(paths); const views = (bundles || []).filter((b) => on.has(pathOfView(b))); const n = paths.length; const pages = `${n} page${n === 1 ? '' : 's'}`;
  const read = frictionOf(views, { page: { domain, path: `/(the ${block} block)` }, days }); const own = read.groups.filter((g) => sameBlock(g.block, block)); const other = read.groups.filter((g) => !sameBlock(g.block, block));
  const findings = frictionFindings({ ...read, groups: own.map((g) => ({ ...g, live: g.block, block })) }, { at }).map((f) => ({ ...f, where: { ...f.where, page: undefined }, says: `${f.says.replace(/\.$/, '')}, on ${pages} that use it.` }));
  const nearby = frictionFindings({ ...read, page: { domain, path: `/(near the ${block} block)` }, groups: other.slice(0, 6) }, { at }).map((f) => ({ ...f, where: { ...f.where, page: undefined },
    says: `${f.says.replace(/\.$/, '')}, on the ${pages} that use the ${block} block (the live site's markup names it otherwise: the run decides if it is about the ${block} block).` }));
  return { pages: [...on], views: read.views, sampled: read.sampled, findings, nearby };
}
// the copy's pages on the live site: as the page's own path is mapped (the same prefix), each copy path by its live path
export function livePaths(copyPage, livePage, paths) { const own = String(copyPage || '/').replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/'; const live = String(livePage || '/');
  const prefix = own !== '/' && live.replace(/\.html$/, '').endsWith(own) ? live.replace(/\.html$/, '').slice(0, -own.length) : own === '/' ? live.replace(/\.html$/, '').replace(/\/(index)?$/, '') : '';
  // (a copy that keeps the production's prefix in its other pages' paths, its home at / for the production's /en-us: those paths as they are)
  const liveOf = (x) => (prefix && (x === prefix || x.startsWith(`${prefix}/`)) ? x : `${prefix}${x}`);
  return new Map((paths || []).filter((x) => typeof x === 'string' && /^\/[^\s?#]{0,300}$/.test(x)).slice(0, 60).map((x) => [liveOf(x).replace(/\/\/+/g, '/').replace(/(.)\/$/, '$1'), x])); }
// a whole read: the views per copy page, its 30 most viewed, the friction over them (its own and nearby)
export function blockRead(views, { block, domain, copyOf, days, at }) { const byLive = viewsByPath(views); const byCopy = Object.fromEntries(Object.entries(byLive).filter(([p]) => copyOf.has(p)).map(([p, v]) => [copyOf.get(p), Math.round(v)]));
  const pages = blockPagesOf({ [block]: [...copyOf.values()] }, block, byCopy); const liveOf = new Map([...copyOf].map(([l, c]) => [c, l]));
  const r = blockFriction(views, { block, domain, paths: pages.map((p) => liveOf.get(p)).filter(Boolean), days, at }); return { findings: r.findings, nearby: r.nearby, pages, views: byCopy, sampled: r.sampled, days }; }

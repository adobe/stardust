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
// the block's friction on those pages, summed: the findings friction.mjs makes, about this block only, at block reach
export function blockFriction(bundles, { block, domain = '', paths = [], days = null, at = '' } = {}) {
  if (!BLOCK.test(String(block || ''))) return { pages: [], views: 0, sampled: 0, findings: [] };
  const on = new Set(paths); const views = (bundles || []).filter((b) => on.has(pathOfView(b)));
  const read = frictionOf(views, { page: { domain, path: `/(the ${block} block)` }, days }); read.groups = read.groups.filter((g) => g.block === block);
  const findings = frictionFindings(read, { at }).map((f) => ({ ...f, where: { ...f.where, page: undefined }, says: `${f.says.replace(/\.$/, '')}, on ${paths.length} page${paths.length === 1 ? '' : 's'} that use it.` }));
  return { pages: [...on], views: read.views, sampled: read.sampled, findings };
}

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
// What a request to a design system did, kept beside the version it made (docs/REDESIGN.md): the words asked and where, what Stardust answered,
// the values before and after, what was measured on the drawn pages and how far it reaches. One record a version, a "say"; every text plain.
//   say  { n, base, at, by, text, on, say, wrote, said, values, counts, after?, hand?, drawn?, drawnSays?, reach?, named? }
//   onOf(raw)            what the ask was at: { group, name, path?, css? }, { design: true } or null
//   askedAt(on)          the same as a line of the model's message
//   sayOf(x)             a record to keep, clipped
//   reachesOf(raw, site)  what the browser saw change ({ types, blocks, notDrawn }, names), counted here from the site's own page types and blocks:
//                        { types, blocks, notDrawn, of, pages, whole }. whole: pages is the number of the site's pages it reaches; else only the
//                        page types are said
import { plainLine } from './text.mjs';
import { PAGES_MAX } from './pagetypes.mjs';
import { pathKey } from './eds-url.mjs';

export const SAYS = 30; const WHERE_MAX = 30; // (the pages the map keeps for a block, usage.mjs usageRecordOf)
const texts = (xs, n, len) => (Array.isArray(xs) ? xs : []).filter((x) => typeof x === 'string').map((x) => plainLine(x, len)).filter(Boolean).slice(0, n);
export function onOf(raw) { if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null; if (raw.design === true) return { design: true };
  const s = (k, n) => (typeof raw[k] === 'string' ? plainLine(raw[k], n) : ''); const group = s('group', 40), name = s('name', 80); if (!name) return null; return { group, name, ...(s('path', 200) ? { path: s('path', 200) } : {}), ...(s('css', 120) ? { css: s('css', 120) } : {}) }; }
export const askedAt = (on) => (!on || on.design ? '' : `Asked at ${on.group ? `${on.group}: ` : ''}${on.name}${on.path || on.css ? ` (${[on.path ? `token ${on.path}` : '', on.css || ''].filter(Boolean).join(', ')})` : ''}.`);
export function sayOf({ n, base = null, at, by = '', text = '', on = null, say = '', wrote = '', said = [], values = [], counts = null, after = null, hand = false }) {
  return { n, base, at, by: plainLine(by, 80), text: plainLine(text, 300), on, say: plainLine(say, 900), wrote: plainLine(wrote, 400), said: texts(said, 40, 300),
    values: values.slice(0, 40).map((v) => ({ token: plainLine(v.token, 200), name: plainLine(v.name, 80), from: v.from == null ? null : plainLine(v.from, 300), to: plainLine(v.to, 300), ...(v.rename ? { rename: plainLine(v.rename, 200) } : {}) })), counts: counts || null, ...(after ? { after } : {}), ...(hand ? { hand: true } : {}) }; }
export function reachesOf(raw, { types = [], blocks = {}, pages = null } = {}) { const known = new Map(types.map((t) => [plainLine(t.name, 60), t])); const asked = [...new Set(texts(raw?.types, 40, 60))]; const askedB = [...new Set(texts(raw?.blocks, 200, 60))];
  const reached = asked.filter((x) => known.has(x)); const bs = askedB.filter((b) => Object.hasOwn(blocks, b)); const rows = pages?.rows ? new Set(pages.rows.map((r) => pathKey(r.path))) : null;
  // (a page is one of the site's list, however its path is written)
  const keys = (t) => (t.pages || []).map(pathKey).filter((k) => !rows || rows.has(k)); const on = new Set(reached.flatMap((x) => keys(known.get(x)))); const typed = new Set(types.flatMap(keys));
  const notDrawn = Math.min(Math.max(0, Math.floor(Number(raw?.notDrawn)) || 0), types.length - reached.length);
  // (a number of pages is said only when it is one: the site's list and its map whole, every page of the list in a page type, no two types of one
  // name, no type cut at its limit, no name this server does not know, every type drawn, and no block reached whose kept pages may be a part of
  // them, or on a page outside the types reached)
  const whole = pages?.whole === true && rows?.size > 0 && [...rows].every((k) => typed.has(k)) && known.size === types.length && !notDrawn && reached.length === asked.length && bs.length === askedB.length && reached.every((x) => known.get(x).pages.length < PAGES_MAX) && bs.every((b) => (blocks[b] || []).length < WHERE_MAX && (blocks[b] || []).every((p) => on.has(pathKey(p))));
  return { types: reached, blocks: bs, notDrawn, of: types.length, pages: on.size, whole }; }

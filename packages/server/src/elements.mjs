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
// The board (DESIGNER.md, "The board"): design elements as nodes, connected to what each was made from. Two things are kept here.
// Lineage: every made element records the element it was made from (`from`, that element's node id), whichever output made it: a look of a
// block (a block direction, a variant of one), a block made in Stardust, a page variant, a new page. Node ids name an element on a site:
//   block:<name>              a block (the site's, or one made in Stardust)
//   look:<block>:<class>      a look of a block (a new block's direction, a variant of a block or of a look)
//   page:<path>               a page;  variant:<path>  a page variant (a page of its own)
// The board's arrangement, per site and shared by everyone signed in on it (like the drafts): where each node was dragged on a board (per
// root: the same element can be on several boards), the connections the board drew (kept so a board comes back as it was), each node's
// review (approved, needs changes, rejected) and the name a creator gave it.
export const NODE_ID = /^(block|look|page|variant|system|ptype|sblock|mpage):[a-z0-9/][a-z0-9/:._-]{0,158}$/;
export const nodeId = (x) => (typeof x === 'string' && NODE_ID.test(x) && !x.includes('..') ? x : null);
export const REVIEWS = new Set(['approved', 'review', 'rejected']);

// the node a made element came from, when the request does not say (an older overlay, a page): the block for a look, the page for a variant
export function lineage(from, { look = null, page = null } = {}) {
  const f = nodeId(from); if (f) return f;
  if (look?.block) return `block:${look.block}`;
  if (page) { let p = '/'; try { p = new URL(page).pathname.replace(/\.html$/, '') || '/'; } catch { p = String(page); } return nodeId(`page:${p.toLowerCase()}`) || null; }
  return null;
}

const empty = () => ({ at: {}, from: {}, review: {}, names: {} });
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6 ? Math.round(v * 10) / 10 : null);
const MAX = 1500; // nodes kept per map: the oldest go first

export async function load(store, key) { const v = key ? await store.get(key) : null; const b = v && typeof v === 'object' ? v : {}; return { ...empty(), ...b }; }

// a change to the arrangement: { root, at: { id: [x, y] | null }, from: { id: parent | null }, review: { id: state | null }, names: { id: name | null } }
// (null takes it away); only what is sent changes, so two people arranging the same board at once lose nothing but the same node's move
export async function save(store, key, body) {
  if (!key) return { error: 'no site' }; const b = await load(store, key); const root = nodeId(body?.root);
  const each = (o, fn) => { for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 400)) { const id = nodeId(k); if (id) fn(id, v); } };
  if (body?.at && root) { const m = { ...(b.at[root] || {}) };
    each(body.at, (id, v) => { if (v === null) delete m[id]; else if (Array.isArray(v) && num(v[0]) != null && num(v[1]) != null) m[id] = [num(v[0]), num(v[1])]; });
    b.at = { ...b.at, [root]: m }; }
  each(body?.from, (id, v) => { if (v === null) delete b.from[id]; else if (nodeId(v) && v !== id) b.from[id] = v; });
  each(body?.review, (id, v) => { if (v === null) delete b.review[id]; else if (REVIEWS.has(v)) b.review[id] = v; });
  each(body?.names, (id, v) => { const n = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : ''; if (v === null || !n) delete b.names[id]; else b.names[id] = n; });
  const trim = (o) => Object.fromEntries(Object.entries(o).slice(-MAX)); b.from = trim(b.from); b.review = trim(b.review); b.names = trim(b.names);
  b.at = Object.fromEntries(Object.entries(b.at).slice(-60).map(([r, m]) => [r, trim(m)]));
  await store.put(key, b); return { board: b };
}

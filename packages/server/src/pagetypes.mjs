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
// A site's page types (docs/REDESIGN.md, "Page types"): groups of its pages that share a template and their blocks, each with an example page,
// one of each drawn on the redesign's board. From, in this order: the design system's context.json (pageTypes), else the pages' template
// metadata (the site's query index), else the site's map grouped by the blocks each page uses. The creator adjusts them, and what they keep is
// written into the draft's context.json (draft.mjs, a change { pageTypes }).
import { PAGE_PATH as PATH } from './usage.mjs';

// (a page's path is held to the site's own: usage.mjs PAGE_PATH. A design system's context.json is a file: "//other.example/x" is no page)
const MAX = 12;
// the pages a page type lists, at most: a type that holds this many may have more (a count of its pages is then not the whole of it)
export const MAX_TYPE_PAGES = 200;
const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const cap = (w) => line(w, 40).replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
// a page's words: its last path segment's
// (by its path: a crawled page's first heading is often its breadcrumb, not its name)
const titleOf = (p) => (p === '/' ? 'Home' : cap(p.split('/').filter(Boolean).pop() || p));
// a group's words: the section its pages are in (the example's parent segment: "Products pages"), else the example's own
const groupOf = (paths, ex) => { if (paths.length < 2) return titleOf(ex); const seg = ex.split('/').filter(Boolean); const parent = seg.length > 1 ? seg[seg.length - 2] : seg[0]; return parent && !/^[a-z]{2}$/.test(parent) ? `${cap(parent)} pages` : `${titleOf(ex)} and the like`; };
// the example of a group: the home page when it is in it, else the shortest path (the section's own page before its children)
const exampleOf = (paths) => [...paths].sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.split('/').length - b.split('/').length || a.length - b.length || a.localeCompare(b)))[0];

// one page type, checked: { name, example, pages, blocks, from }
export function pageTypeOf(x, from = 'context') {
  if (!x || typeof x !== 'object') return null; const name = line(x.name || x.title, 60); const example = String(x.example || x.page || '').trim(); if (!name || !PATH.test(example)) return null;
  const pages = [...new Set([example, ...(Array.isArray(x.pages) ? x.pages : []).filter((p) => typeof p === 'string' && PATH.test(p))])].slice(0, MAX_TYPE_PAGES);
  return { name, example, pages, blocks: (Array.isArray(x.blocks) ? x.blocks : []).filter((b) => /^[a-z0-9-]{1,60}$/.test(b || '')).slice(0, 40), from };
}
// the blocks each page uses, from the site's map (where: block → its pages)
export function blocksByPage(where = {}) { const out = new Map(); for (const [b, ps] of Object.entries(where || {})) for (const p of ps || []) { if (!out.has(p)) out.set(p, new Set()); out.get(p).add(b); } return out; }

// The page types: { types, from } (from: context | template | blocks | none). context: the design system's context.json (parsed); site: the
// site's map ({ where, content, templates: { path: template } }).
export function pageTypesOf({ context = null, site = null } = {}) {
  const fromContext = Array.isArray(context?.pageTypes) ? context.pageTypes : context?.pageTypes && typeof context.pageTypes === 'object' ? Object.entries(context.pageTypes).map(([name, v]) => (typeof v === 'string' ? { name, example: v } : { name, ...v })) : [];
  const ctx = fromContext.map((x) => pageTypeOf(x, 'context')).filter(Boolean); const byPage = blocksByPage(site?.where);
  const withBlocks = (t) => ({ ...t, blocks: t.blocks.length ? t.blocks : [...(byPage.get(t.example) || [])].sort() });
  if (ctx.length) return { types: ctx.slice(0, MAX).map(withBlocks), from: 'context' };
  const tpl = site?.templates && typeof site.templates === 'object' ? Object.entries(site.templates).filter(([p, t]) => PATH.test(p) && line(t, 60)) : [];
  if (tpl.length) { const g = new Map(); for (const [p, t] of tpl) { const k = line(t, 60).toLowerCase(); if (!g.has(k)) g.set(k, { name: line(t, 60).replace(/^./, (c) => c.toUpperCase()), pages: [] }); g.get(k).pages.push(p); }
    return { types: [...g.values()].sort((a, b) => b.pages.length - a.pages.length).slice(0, MAX).map((x) => withBlocks({ name: x.name, example: exampleOf(x.pages), pages: x.pages.slice(0, MAX_TYPE_PAGES), blocks: [], from: 'template' })), from: 'template' }; }
  // the site's map: pages grouped by the set of blocks they use (the same blocks, the same type), the largest groups first, the home page its own
  const pages = [...new Set([...(site?.content || []).map((c) => c?.path).filter((p) => PATH.test(p || '')), ...byPage.keys()])]; if (!pages.length) return { types: [], from: 'none' };
  const g = new Map(); for (const p of pages) { const bs = [...(byPage.get(p) || [])].sort(); const k = p === '/' ? '\u0000home' : bs.join('+') || '(no blocks)'; if (!g.has(k)) g.set(k, { pages: [], blocks: bs }); g.get(k).pages.push(p); }
  const groups = [...g.values()].sort((a, b) => (a.pages.includes('/') ? -1 : b.pages.includes('/') ? 1 : b.pages.length - a.pages.length));
  const named = new Map(); const types = groups.slice(0, MAX).map((x) => { const ex = exampleOf(x.pages); let name = x.pages.includes('/') ? 'Home' : groupOf(x.pages, ex);
    const n = (named.get(name) || 0) + 1; named.set(name, n); if (n > 1) name = `${name} ${n}`; return { name, example: ex, pages: x.pages.slice(0, MAX_TYPE_PAGES), blocks: x.blocks, from: 'blocks' }; });
  return { types, from: 'blocks' };
}
// the page types as context.json keeps them (what the creator kept), each checked
export const pageTypesForContext = (list) => (Array.isArray(list) ? list : []).map((x) => pageTypeOf(x, 'context')).filter(Boolean).slice(0, MAX).map(({ name, example, pages, blocks }) => ({ name, example, ...(pages.length > 1 ? { pages } : {}), ...(blocks.length ? { blocks } : {}) }));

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
// How a site writes its blocks (GENERATION.md, "thin contracts"): read from its own pages' authored markup (.plain.html; structure and looks,
// a little text), so Stardust writes a block the way the site does: with the looks it uses, rows as its pages have them. Per block: how many
// times each combination of looks is used, and an example or two of each, shortened. Pages are found by the site's index, else its sitemap,
// else by following its links from the page, its navigation and its footer (a site copied without an index). Kept a day per site.

import { edsOf, sitePath, pathKey } from './eds-url.mjs';
import { plainLine } from './text.mjs';

const SKIP = new Set(['section-metadata', 'metadata', 'library-metadata']);
const MAX_PAGES = 100; export const MAX_LISTED = 5000;
const NOT_PAGE = /^\/(nav|footer|fragments)\b/;
const short = (html) => html.replace(/<picture>[\s\S]*?<\/picture>/g, '<picture>…</picture>').replace(/>([^<]{60})[^<]+</g, '>$1…<').replace(/\s+/g, ' ').trim();

// every block in a page's markup: its classes, and its outer markup (the div up to its matching close)
export function blocksIn(html) {
  const out = []; const re = /<div class="([a-z0-9][a-z0-9 -]*)">/g; let m;
  while ((m = re.exec(html))) { const cls = m[1].split(/\s+/).filter(Boolean); if (SKIP.has(cls[0])) continue; let depth = 0, end = -1; const tag = /<(\/?)div\b[^>]*>/g; tag.lastIndex = m.index;
    for (let t; (t = tag.exec(html));) { if (!t[1]) depth += 1; else { depth -= 1; if (!depth) { end = t.index + t[0].length; break; } } }
    if (end > 0) out.push({ name: cls[0], looks: cls.slice(1).sort(), html: html.slice(m.index, end) }); }
  return out;
}

// the usage, from a list of pages' markup: { block: { total, combos: { 'look a' | '': count }, examples: { combo: [markup…] } } }
export function usageOf(pages) {
  const u = {}; for (const html of pages) for (const b of blocksIn(html)) { const x = u[b.name] ||= { total: 0, combos: {}, examples: {} }; const k = b.looks.join(' ');
    x.total += 1; x.combos[k] = (x.combos[k] || 0) + 1; const ex = x.examples[k] ||= []; if (ex.length < 2 && b.html.length < 20000) ex.push(short(b.html).slice(0, 2500)); }
  return u;
}

// the usage with a page's own blocks counted in (a variant is made from its page: its own ways of writing a block are the site's, whether or
// not the site's map read it); a copy, the usage itself unchanged
export function withPage(usage, html) { if (!html) return usage; const u = JSON.parse(JSON.stringify(usage || {})); const own = usageOf([html]);
  for (const [name, x] of Object.entries(own)) { const y = u[name] ||= { total: 0, combos: {}, examples: {} }; y.total += x.total;
    for (const [k, n] of Object.entries(x.combos)) { y.combos[k] = (y.combos[k] || 0) + n; if (!y.examples[k]?.length) y.examples[k] = x.examples[k]; } }
  return u; }

// a block written in a way the site never writes it (it uses the block at least 3 times, never with these looks): what to say, else null.
// fresh: looks made in the same run ({ block, class }): new design, on top of a way the site does write the block
// declared: the looks the block's contract declares (the design system's): one of them is a way to write the block whether or not a page
// read does so yet, alone or on top of a way the site does write it
export function offPattern(usage, name, looks, { fresh = [], declared = [] } = {}) {
  const mine = new Set(fresh.filter((f) => f?.block === name).map((f) => f.class)); looks = looks.filter((l) => !mine.has(l));
  const x = usage?.[name]; if (!x || x.total < 3) return null; const k = [...looks].sort().join(' '); if (x.combos[k]) return null;
  { const dec = new Set(declared || []); const rest = looks.filter((l) => !dec.has(l)); if (rest.length < looks.length && (!rest.length || x.combos[[...rest].sort().join(' ')])) return null; }
  const known = new Set(Object.keys(x.combos).flatMap((c) => c.split(' ')).filter(Boolean)); const odd = looks.filter((l) => !known.has(l));
  const used = Object.entries(x.combos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => `${c || '(no look)'} ${n}`).join(', ');
  return `${name}${looks.length ? ` with ${looks.join(' ')}` : ' without a look'}: this site never writes it so${odd.length ? ` (${odd.join(', ')} is no look of it)` : ''}; it uses ${used}. Write it as read_block_examples("${name}") shows.`;
}

// the paths a sitemap names, and whether it is one read to its end (a list of other sitemaps names no page itself; one cut short is not whole)
const sitemapIn = (xml, origin) => { const paths = []; let whole = /<\/urlset>\s*$/.test(xml || ''); for (const x of (xml || '').matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) { let u; try { u = new URL(x[1].replace(/&amp;/g, '&')); } catch { whole = false; continue; } if (u.origin !== origin || /\.xml(\.gz)?$/i.test(u.pathname)) whole = false; else paths.push(u.pathname); } return { paths, whole }; };
// The site's list of its pages: every row of its query index (read on with `offset` while a full answer comes back), else its sitemap, else none.
// { rows: [{ path, title }], from: 'index' | 'sitemap' | 'links', templates, whole }: whole says the list was read to its end with nothing left out
async function listedPages(text, origin) { const rows = []; const seen = new Set(); let odd = false;
  const add = (raw, title = '') => { const path = sitePath(raw); if (!path) { odd = true; return false; } const k = pathKey(path); if (seen.has(k)) return false; seen.add(k); if (NOT_PAGE.test(path)) return true; if (rows.length >= MAX_LISTED) { odd = true; return false; } rows.push({ path, title: plainLine(title) }); return true; };
  // (the query index's template column, where the site has one: a page type's first source after the design system's own, pagetypes.mjs)
  const templates = {}; const STEP = 500; let index = false;
  for (let from = 0; from < MAX_LISTED + STEP; from += STEP) { let j = null; try { j = JSON.parse(await text(`${origin}/query-index.json?limit=${STEP}${from ? `&offset=${from}` : ''}`)); } catch { /* not a list */ }
    if (!Array.isArray(j?.data)) { if (from) odd = true; break; } index = true; let fresh = 0;
    for (const r of j.data) { if (add(r?.path, r?.title)) fresh += 1; if (!from && typeof r?.template === 'string' && r.template.trim() && sitePath(r.path)) templates[sitePath(r.path)] = r.template.trim().slice(0, 60); }
    const more = Number(j.total) > from + j.data.length; if (j.data.length < STEP || !fresh) { if (more || (from && j.data.length === STEP)) odd = true; break; } }
  if (rows.length) return { rows, from: 'index', templates, whole: !odd };
  odd = index && odd; const sm = sitemapIn(await text(`${origin}/sitemap.xml`), origin); for (const p of sm.paths) add(p);
  return rows.length ? { rows, from: 'sitemap', templates, whole: !odd && sm.whole } : { rows: [], from: 'links', templates, whole: false }; }
// the pages of the site a page's markup links to, each as one key (files, the site's navigation and fragments left out)
const linksIn = (html, origin) => { const site = edsOf(origin); const own = (u) => { const e = site && edsOf(u.href); return u.origin === origin || (!!e && e.org === site.org && e.site === site.site); };
  return [...html.matchAll(/href="([^"#?]+)/g)].map((m) => { try { const u = new URL(m[1], origin); const p = own(u) ? sitePath(u.pathname) : ''; return p && !NOT_PAGE.test(p) && !/\.(?!html$)[a-z0-9]{2,5}$/i.test(p) ? pathKey(p) : null; } catch { return null; } }).filter(Boolean); };

// the site's pages, found and read (100 at most, four at a time): the site's record (usageRecordOf) with, beside it, the list of its pages
// (index). A list is whole when it was read to its end, it holds the home page and the page asked from, and no page read, nor the site's
// navigation and footer, links to a page it lacks: an index often names one part of a site. Where neither the navigation nor the footer is at
// its usual place, only a sitemap that names nothing more says so. progress({ read, of }): told as pages come (of: null while links are followed)
// (the page a person stands on is one of the site's: not its navigation, its footer or a draft)
const isPage = (p) => !!p && !NOT_PAGE.test(p) && !/^\/drafts\//.test(p);
export async function readUsage({ origin, path = '/', fetch: get = globalThis.fetch, progress = null }) {
  const plain = (p) => `${origin}${p === '/' ? '/index' : p.replace(/\/$/, '').replace(/\.html$/, '')}.plain.html`;
  // (an answer from somewhere else, a login page the site redirected to, is no page of the site)
  const read = async (u) => { try { const r = await get(u, { signal: AbortSignal.timeout(8000) }); if (!r.ok || (r.redirected && r.url && new URL(r.url).origin !== origin)) return { text: null, none: r.status === 404 }; return { text: await r.text() }; } catch { return { text: null }; } };
  const text = async (u) => (await read(u)).text;
  const { templates, ...list } = await listedPages(text, origin); const have = new Set(list.rows.map((r) => pathKey(r.path))); if (!have.has('/') || (isPage(path) && !have.has(pathKey(path)))) list.whole = false; const paths = list.rows.map((r) => r.path);
  const pages = []; const seen = new Set(); const told = (of) => progress?.({ read: pages.length, of });
  if (paths.length) { const pick = paths.slice(0, MAX_PAGES);
    for (let i = 0; i < pick.length; i += 4) { const batch = pick.slice(i, i + 4); const got = await Promise.all(batch.map((p) => text(plain(p)))); got.forEach((h, k) => { if (h) pages.push({ path: batch[k], html: h }); }); told(pick.length); }
    // (its navigation and its footer are read for this alone, and only where the list still stands; one that could not be read leaves it unsaid)
    if (list.whole) { const lacks = (h) => linksIn(h, origin).some((k) => !have.has(k));
      if (pages.some((x) => lacks(x.html))) list.whole = false; else { const nav = await Promise.all(['/nav', '/footer'].map((p) => read(plain(p)))); if (nav.some((n) => (n.text == null ? !n.none : lacks(n.text)))) list.whole = false;
        else if (nav.every((n) => n.text == null) && list.from !== 'sitemap') { const sm = sitemapIn(await text(`${origin}/sitemap.xml`), origin); if (!sm.whole || sm.paths.some((p) => { const s = sitePath(p); return !s || (isPage(s) && !have.has(pathKey(s))); })) list.whole = false; } } } }
  else { // follow the links: the page, its navigation and footer, then what they link to, breadth first
    const queue = [path, '/nav', '/footer'];
    while (queue.length && pages.length < MAX_PAGES) { const batch = queue.splice(0, 4).filter((p) => !seen.has(p)); batch.forEach((p) => seen.add(p)); if (!batch.length) continue;
      const got = await Promise.all(batch.map((p) => text(plain(p))));
      for (const [k, h] of got.entries()) { if (!h) continue; pages.push({ path: batch[k], html: h }); for (const m of h.matchAll(/href="([^"#?]+)"/g)) { let p; try { const u = new URL(m[1], origin); if (u.origin !== origin) continue; p = sitePath(u.pathname.replace(/\.html$/, '')); } catch { continue; }
        if (!p || /\.[a-z0-9]{2,5}$/i.test(p) || seen.has(p) || queue.includes(p)) continue; queue.push(p); } } told(null); } }
  return { ...usageRecordOf(pages, templates), index: list };
}
// the site's record from its pages' authored markup ({ path, html }), read by the server or, for a site behind a login, by the creator's browser
// where: the pages each block is on (30 at most, in the order read): for a canvas to draw a block that is not on the page it is opened on, and
// the pages a block's evidence is read on (block-evidence.mjs, the most viewed of them)
export function usageRecordOf(pages, templates = {}) { const own = pages.filter((x) => !NOT_PAGE.test(x.path)); const where = {};
  for (const x of own) for (const b of new Set(blocksIn(x.html).map((y) => y.name))) { const w = where[b] ||= []; if (w.length < 30) w.push(x.path); }
  return { pages: pages.length, usage: usageOf(pages.map((x) => x.html)), content: own.map((x) => contentOf(x.path, x.html)), where, ...(Object.keys(templates).length ? { templates } : {}), at: new Date().toISOString() }; }

// A site's record as a browser sends it (BROWSER.md, "The site's map": crawled in one person's browser, kept a day for everyone on the site):
// checked and trimmed to the shape usageRecordOf makes, every string clipped, every list capped; null when it is no record
const BLOCK = /^[a-z0-9][a-z0-9-]{0,60}$/; const LOOKS = /^[a-z0-9 -]{0,200}$/;
const str = (v, n) => String(v ?? '').slice(0, n); const int = (v, max = 1e6) => (Number.isInteger(+v) && +v >= 0 && +v <= max ? +v : 0);
const imgIn = (x) => (x && typeof x === 'object' && /^\/media_[0-9a-f]+\.[a-z0-9]+$/i.test(x.src || '') ? { src: x.src, w: int(x.w, 1e5), h: int(x.h, 1e5), alt: str(x.alt, 200) } : null);
export function usageRecordCheck(r) {
  if (!r || typeof r !== 'object' || !r.usage || typeof r.usage !== 'object') return null;
  const usage = {}; for (const [name, x] of Object.entries(r.usage).slice(0, 200)) { if (!BLOCK.test(name) || SKIP.has(name) || !x || typeof x !== 'object') continue;
    const combos = {}; const examples = {}; for (const [k, n] of Object.entries(x.combos || {}).slice(0, 40)) { if (!LOOKS.test(k)) continue; combos[k] = int(n);
      const ex = Array.isArray(x.examples?.[k]) ? x.examples[k] : []; examples[k] = ex.filter((e) => typeof e === 'string').slice(0, 2).map((e) => e.slice(0, 2500)); }
    usage[name] = { total: int(x.total), combos, examples }; }
  const content = (Array.isArray(r.content) ? r.content : []).filter((c) => sitePath(c?.path)).slice(0, MAX_PAGES).map((c) => ({ path: sitePath(c.path), title: str(c.title, 200),
    heads: (Array.isArray(c.heads) ? c.heads : []).slice(0, 10).map((h) => str(h, 200)),
    items: (Array.isArray(c.items) ? c.items : []).slice(0, 24).map((it) => ({ block: str(it?.block, 120), title: str(it?.title, 140), label: str(it?.label, 60), text: str(it?.text, 220), href: str(it?.href, 400), img: imgIn(it?.img) })).filter((it) => it.img && it.href),
    pictures: (Array.isArray(c.pictures) ? c.pictures : []).map(imgIn).filter(Boolean).slice(0, 8) }));
  const where = {}; for (const [name, ps] of Object.entries(r.where || {}).slice(0, 200)) if (BLOCK.test(name) && Array.isArray(ps)) where[name] = ps.map(sitePath).filter(Boolean).slice(0, 30);
  const templates = {}; for (const [p, t] of Object.entries(r.templates && typeof r.templates === 'object' ? r.templates : {}).slice(0, MAX_PAGES * 2)) if (sitePath(p) && typeof t === 'string' && t.trim()) templates[p] = str(t.trim(), 60);
  return { pages: int(r.pages, MAX_PAGES * 2), usage, content, where, ...(Object.keys(templates).length ? { templates } : {}), at: new Date().toISOString(), by: 'browser', index: { ...indexCheck(r.index), by: 'browser' } };
}
// the list of the site's pages as a browser sends it: the extension's reading ({ rows, from, whole }), or the rows alone, which never say they are all
export function indexCheck(x) { const raw = Array.isArray(x) ? x : Array.isArray(x?.rows) ? x.rows : []; const seen = new Set(); const rows = [];
  for (const r of raw.slice(0, MAX_LISTED)) { const path = sitePath(r?.path); const k = pathKey(path); if (!path || NOT_PAGE.test(path) || seen.has(k)) continue; seen.add(k); rows.push({ path, title: plainLine(typeof r.title === 'string' ? r.title : '') }); }
  const from = ['index', 'sitemap'].includes(x?.from) && rows.length ? x.from : 'links'; return { rows, from, whole: x?.whole === true && from !== 'links' && rows.length === raw.length }; }
// The map and the list are kept apart, written together: the map as it always was, the list beside it with the map's own time (a list is
// whole for the map it was read with, and for no other)
export const mapKey = (site) => `blockusage2:${site}`; export const listKey = (site) => `siteindex:${site}`;
export async function keepMap(store, site, { index, ...map }, { lists = store } = {}) { await store.put(mapKey(site), map); if (index) await lists.put(listKey(site), { ...index, at: map.at }).catch((e) => console.error('[site index]', e?.message || e)); return map; }
// What is known of the site's pages, from what is kept: { rows: [{ path, title, read, heads? }], read, known, from, complete, whole }. rows: the
// list's, then the pages read that it does not name. complete: the list names every page of the site, as far as the site itself tells (path: the page asked from, one of them). whole:
// and every one of them is in the map, so what is counted in the map is counted on the whole site
export function pagesKnown(map, list, path = '') { const read = new Map((map?.content || []).map((c) => [pathKey(c.path), c])); const rows = (list?.rows || []).map((r) => { const c = read.get(pathKey(r.path)); return { ...r, title: r.title || (c && c.title !== c.path ? c.title : ''), read: !!c, ...(c ? { heads: c.heads || [] } : {}) }; });
  const named = new Set(rows.map((r) => pathKey(r.path))); for (const [k, c] of read) if (!named.has(k)) rows.push({ path: c.path, title: c.title !== c.path ? c.title : '', read: true, heads: c.heads || [] });
  const complete = !!map && list?.whole === true && list.at === map.at && rows.length === list.rows.length && named.has('/') && (!isPage(path) || named.has(pathKey(path)));
  return { rows, read: read.size, known: rows.length, from: list?.rows?.length ? list.from : 'links', complete, whole: complete && rows.length > 0 && rows.every((r) => r.read) }; }
// the pages whose title, path or headings hold every word typed (a part of a word is enough): the best first, a page read before one that is not
const flat = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
export function findPages(rows, q, { max = 30 } = {}) { const ws = flat(q).split(/[\s/]+/).filter(Boolean).slice(0, 8); if (!ws.length) return { rows: [], total: 0 };
  const hit = rows.map((r, i) => { const top = flat(`${r.title} ${r.path} ${r.path.replace(/[/-]/g, ' ')}`); const under = flat((r.heads || []).join(' ')); let s = 0; for (const w of ws) { if (top.includes(w)) s += 3; else if (under.includes(w)) s += 1; else return null; } return { r, i, s }; }).filter(Boolean)
    .sort((a, b) => b.s - a.s || b.r.read - a.r.read || a.i - b.i); return { rows: hit.slice(0, max).map((x) => x.r), total: hit.length }; }

// the usage of a page's site, from the store when read in the last day
export async function siteUsage(ctx, site, origin, path, { fetch: get } = {}) {
  // (a record from before where was kept is read again; one that cannot be read again, a site behind a login, stays as it was)
  const had = await ctx.store.get(mapKey(site)); if (had?.usage && had.where && Date.now() - Date.parse(had.at) < 86400e3) return had;
  const fresh = await readUsage({ origin, path, ...(get ? { fetch: get } : {}) }); if (fresh.pages) return keepMap(ctx.store, site, fresh); const { index, ...map } = fresh; return had?.usage ? had : map;
}

// what the agent reads: how the site uses one block, with its examples
export function examplesText(usage, name) {
  const x = usage?.[name]; if (!x) return `This site's pages do not use ${name} (as far as its pages read).`;
  const combos = Object.entries(x.combos).sort((a, b) => b[1] - a[1]);
  return `On this site ${name} is used ${x.total} times: ${combos.map(([c, n]) => `${c || '(no look)'} ${n}`).join(', ')}.${x.combos[''] ? '' : ` It is never written without a look.`}\nExamples as its pages write it (text shortened):\n${combos.slice(0, 4).flatMap(([c]) => (x.examples[c] || []).slice(0, 1).map((h) => `- ${c || '(no look)'}:\n${h}`)).join('\n')}`;
}
// for the request: every block's looks in one line each
export const usageText = (usage) => Object.entries(usage || {}).sort((a, b) => b[1].total - a[1].total).slice(0, 40).map(([n, x]) => `${n} (${x.total}): ${Object.entries(x.combos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, k]) => `${c || '(no look)'} ${k}`).join(', ')}`).join('\n');

// What a page has to offer another page (the site's own content, for variants): its title, headings, its items with a picture and a link (an
// article, a story, a product: as its blocks list them) and its large pictures. Pictures as the site serves them, at its root (/media_….ext).
const txt = (h) => String(h || '').replace(/\u200b/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x26;|&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const imgOf = (tag) => { const src = /\ssrc="([^"]*)"/.exec(tag)?.[1] || ''; const name = /media_[0-9a-f]+\.[a-z0-9]+/i.exec(src)?.[0]; if (!name) return null;
  return { src: `/${name}`, w: Number(/\swidth="(\d+)"/.exec(tag)?.[1]) || 0, h: Number(/\sheight="(\d+)"/.exec(tag)?.[1]) || 0, alt: /\salt="([^"]*)"/.exec(tag)?.[1] || '' }; };
const rowsOf = (html) => { const out = []; let depth = 0, start = -1; for (const t of html.matchAll(/<(\/?)div\b[^>]*>/gi)) { if (!t[1]) { if (!depth) start = t.index; depth += 1; } else if (depth) { depth -= 1; if (!depth) out.push(html.slice(start, t.index + t[0].length)); } } return out; };
export function contentOf(path, html) {
  const heads = [...html.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => txt(m[2])).filter(Boolean);
  const items = [];
  for (const b of blocksIn(html)) { const inner = b.html.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '');
    for (const row of rowsOf(inner)) { const im = /<img\b[^>]*>/i.exec(row); const a = [...row.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]; if (!im || !a.length) continue;
      const pic = imgOf(im[0]); if (!pic) continue; const parts = [...row.matchAll(/<(h[1-6]|p)[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => ({ tag: m[1], t: txt(m[2]) })).filter((x) => x.t && !/^(learn more|read (the )?(full )?(article|story|more)|see more)$/i.test(x.t));
      const head = parts.find((x) => /^h/i.test(x.tag)) || parts.find((x) => x.t.length > 12) || parts[0]; if (!head) continue; const at = parts.indexOf(head);
      const label = parts.slice(0, at).map((x) => x.t).find((t) => t.length <= 40) || ''; const more = parts.slice(at + 1).map((x) => x.t).find((t) => t.length > 20 && !/^type:/i.test(t)) || '';
      items.push({ block: [b.name, ...b.looks].join(' '), title: head.t.slice(0, 140), label: label.slice(0, 60), text: more.slice(0, 220), href: a.find((x) => !/^#/.test(x[1]))?.[1] || a[0][1], img: pic });
      if (items.length >= 24) break; } }
  const seen = new Set(); const pictures = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => imgOf(m[0])).filter((x) => x && x.w >= 800 && !seen.has(x.src) && seen.add(x.src)).slice(0, 8);
  return { path, title: heads[0] || path, heads: heads.slice(1, 10), items, pictures };
}

// the site's content for words (a subject, an audience): the pages, items and large pictures that match, best first
const STOP = new Set('the and for with from your you our this that are was were have has into about what when how who why can will all any more most their them they its'.split(' '));
const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
const stem = (w) => w.replace(/(ings?|ments?|ions?|ers?|es|s)$/, '');
function scoreOf(q, fields) { let s = 0; for (const [text, weight] of fields) { const ws = new Set(words(text).map(stem)); for (const w of q) if (ws.has(w)) s += weight; } return s; }
export function findContent(content, query, { max = 12 } = {}) {
  const q = [...new Set(words(query).map(stem))]; if (!q.length) return { pages: [], items: [], pictures: [] };
  const pages = (content || []).map((pg) => ({ pg, s: scoreOf(q, [[pg.title, 3], [pg.path.replace(/[/-]/g, ' '), 3], [pg.heads.join(' '), 1]]) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const items = []; const seenItem = new Set();
  for (const pg of content || []) for (const it of pg.items) { const key = it.href; if (seenItem.has(key)) continue; const s = scoreOf(q, [[it.title, 3], [it.label, 2], [it.text, 1], [it.href.replace(/[/-]/g, ' '), 2]]); if (s > 0) { seenItem.add(key); items.push({ ...it, on: pg.path, s }); } }
  items.sort((a, b) => b.s - a.s);
  const top = new Set(pages.slice(0, 6).map((x) => x.pg.path)); const seenPic = new Set();
  const pictures = pages.slice(0, 6).flatMap((x) => x.pg.pictures.map((p) => ({ ...p, on: x.pg.path }))).filter((p) => top.has(p.on) && !seenPic.has(p.src) && seenPic.add(p.src)).slice(0, max);
  return { pages: pages.slice(0, 8).map((x) => x.pg), items: items.slice(0, max), pictures };
}
// what the agent reads
export function contentText(found, query) {
  const pic = (p) => `.${p.src} (${p.w && p.h ? `${p.w}×${p.h}` : 'size unknown'}${p.alt ? `, "${p.alt}"` : ''})`;
  if (!found.pages.length && !found.items.length) return `Nothing on the site's pages read so far matches "${query}". Try other words (a subject, a product, a group).`;
  return [`The site's content for "${query}" (pages, then items with a picture and a link, then large pictures; use them as they are, never invent one):`,
    found.pages.length ? `Pages:\n${found.pages.map((p) => `- ${p.path}: "${p.title}"${p.heads.length ? ` (${p.heads.slice(0, 5).join(' · ')})` : ''}`).join('\n')}` : '',
    found.items.length ? `Items:\n${found.items.map((it) => `- "${it.title}"${it.label ? ` [${it.label}]` : ''} → ${it.href}; picture ${pic(it.img)}${it.text ? `; "${it.text}"` : ''} (on ${it.on}, in ${it.block})`).join('\n')}` : '',
    found.pictures.length ? `Large pictures:\n${found.pictures.map((p) => `- ${pic(p)} on ${p.on}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}
// the looks each block's contract declares, by block (the design system's components): { block: [class…] }
export const declaredLooks = (pack) => Object.fromEntries(Object.entries(pack?.components || {}).map(([name, c]) => [name, (Array.isArray(c?.contract?.looks) ? c.contract.looks : []).map((l) => (typeof l === 'string' ? l : l?.class || l?.name)).filter((x) => typeof x === 'string' && x && x !== 'default')]));

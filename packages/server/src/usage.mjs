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

const SKIP = new Set(['section-metadata', 'metadata', 'library-metadata']);
const MAX_PAGES = 100;
// the site's index kept beside its map (the new interface's "All pages": NEXT.md, step 9): every row of the query index, read on while a full
// 500 come back, else the sitemap's paths; 5,000 at most. A row is { path, title }, the title in plain words ('' where the source gave none)
export const MAX_INDEX = 5000;
const NOT_PAGE = /^\/(nav|footer|fragments)\b/;
// A page's path on its own site: one leading slash, never a second one or a backslash (a browser reads //host/x and /\host/x as another
// host's address), no space, quote or angle bracket, 200 characters. Every path kept or given to be gone to is held to it, wherever it
// was read: an index, a sitemap, a browser's record, a file
export const PAGE_PATH = /^\/(?![/\\])[^\s<>"'\\]{0,200}$/;
// the pages of the site a page's markup links to, as paths (a file, the navigation, the footer, a fragment and another host's page are none)
const pagePath = (p) => p.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1');
function linkedPages(html, origin, path) { const out = new Set();
  for (const m of String(html).matchAll(/href="([^"]+)"/g)) { let u; try { u = new URL(m[1].replace(/&amp;|&#x26;/g, '&'), `${origin}${path}`); } catch { continue; } if (u.origin !== origin) continue;
    const p = pagePath(u.pathname); if (/\.[a-z0-9]{2,5}$/i.test(p) || NOT_PAGE.test(p)) continue; out.add(p); }
  return [...out]; }
// a page of the site as text; null for an answer that is not one (an error, an answer from somewhere else: a login page the site sent to)
const pageText = async (get, origin, u) => { if (!u) return null; try { const r = await get(u, { signal: AbortSignal.timeout(8000) }); if (!r.ok || (r.redirected && r.url && new URL(r.url).origin !== origin)) return null; return r.text(); } catch { return null; } };
// Whether the navigation and the footer link only to pages the index names (rows): two requests. Both must be read and hold something:
// where one cannot be read, a page only it links to may be missing, and the answer is no
export async function navInward({ origin, rows, fetch: get = globalThis.fetch }) { const named = new Set((Array.isArray(rows) ? rows : []).map((r) => pagePath(r.path)));
  const got = await Promise.all(['/nav', '/footer'].map((p) => pageText(get, origin, `${origin}${p}.plain.html`)));
  return got.every((h, i) => typeof h === 'string' && h.trim() !== '' && !linkedPages(h, origin, i ? '/footer' : '/nav').some((p) => !named.has(p))); }
const plainLine = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2028\u2029\u2066-\u2069<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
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

// the site's pages, found and read (100 at most, four at a time). What comes back is the site's record (usageRecordOf) with, beside it, the
// site's index: index ([{ path, title }]), indexFrom ('index': the query index, 'sitemap', or 'links': none was found and links were
// followed, the index is then empty), indexCut (true when it stopped at 5,000) and indexClosed (true when, as far as this read can tell,
// the index names every page of the site: a sitemap that was not cut; a query index that was not cut, whose every row was read, that no
// page read links out of, and that the navigation and the footer do not link out of either, since an index often names a part of a
// site, its posts only). The navigation and the footer are read for that only when the caller asks (nav: true, two requests more, for
// their links alone: they are no pages of the map). Without it the read asks exactly what it always asked, a query index is never
// closed, and indexInward says that only that check is missing (closeIndex makes it later). progress({ read, of }): told after every
// four pages, `of` the pages it will read when an index or a sitemap named them, null when it follows links.
// Only the site's own host and port are asked: a path is put after the origin only when it starts with one slash.
export async function readUsage({ origin, path = '/', fetch: get = globalThis.fetch, progress = null, nav = false }) {
  const plain = (p) => (/^\/(?![/\\])/.test(p) ? `${origin}${p === '/' ? '/index' : p.replace(/\/$/, '').replace(/\.html$/, '')}.plain.html` : null);
  // (an answer from somewhere else, a login page the site redirected to, is no page of the site)
  const text = (u) => pageText(get, origin, u);
  const said = (read, of) => { try { progress?.({ read, of }); } catch { /* the read goes on */ } };
  let paths = []; const templates = {}; let index = []; let indexFrom = 'links'; let indexCut = false;
  // (the query index's template column, where the site has one: a page type's first source after the design system's own, pagetypes.mjs)
  const qi = await text(`${origin}/query-index.json?limit=500`); if (qi) { try { const data = (t) => { const d = JSON.parse(t).data; return Array.isArray(d) ? d : []; }; const first = data(qi); const rows = first.filter((r) => typeof r?.path === 'string' && PATH.test(r.path)); paths = rows.map((r) => r.path); // (a row that is no path of the site, ".other.example/x", ":8080/y", is never read)
    for (const r of rows) if (typeof r.template === 'string' && r.template.trim()) templates[r.path] = r.template.trim().slice(0, 60);
    // (the rest of the index, for its paths and titles only: read on while a full 500 come back and each brings a path not seen yet)
    const all = [...rows]; const seenPath = new Set(paths);
    for (let off = 500, last = first.length; last === 500 && off < MAX_INDEX; off += 500) { let more = []; try { const t = await text(`${origin}/query-index.json?limit=500&offset=${off}`); more = t ? data(t) : []; } catch { more = []; }
      last = more.length; const fresh = more.filter((r) => typeof r?.path === 'string' && PATH.test(r.path) && !seenPath.has(r.path)); if (!fresh.length) break; for (const r of fresh) { seenPath.add(r.path); all.push(r); } if (last === 500 && off + 500 >= MAX_INDEX) indexCut = true; }
    index = indexRows(all.map((r) => ({ path: r.path, title: typeof r.title === 'string' ? r.title : '' }))); if (index.length) indexFrom = 'index'; } catch {} }
  if (!paths.length) { const sm = await text(`${origin}/sitemap.xml`); if (sm) { paths = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => { try { const u = new URL(x[1]); return u.origin === origin && PATH.test(u.pathname) ? u.pathname : null; } catch { return null; } }).filter(Boolean);
    index = indexRows(paths.map((p) => ({ path: p, title: '' }))); if (index.length) { indexFrom = 'sitemap'; indexCut = paths.length > MAX_INDEX; } } }
  const pages = []; const seen = new Set();
  if (paths.length) { const pick = paths.filter((p) => !NOT_PAGE.test(p)).slice(0, MAX_PAGES);
    for (let i = 0; i < pick.length; i += 4) { const batch = pick.slice(i, i + 4); const got = await Promise.all(batch.map((p) => text(plain(p)))); got.forEach((h, k) => { if (h) pages.push({ path: batch[k], html: h }); }); said(pages.length, pick.length); } }
  else { // follow the links: the page, its navigation and footer, then what they link to, breadth first
    const queue = [path, '/nav', '/footer'];
    while (queue.length && pages.length < MAX_PAGES) { const batch = queue.splice(0, 4).filter((p) => !seen.has(p)); batch.forEach((p) => seen.add(p)); if (!batch.length) continue;
      const got = await Promise.all(batch.map((p) => text(plain(p))));
      for (const [k, h] of got.entries()) { if (!h) continue; pages.push({ path: batch[k], html: h }); for (const m of h.matchAll(/href="([^"#?]+)"/g)) { let p; try { const u = new URL(m[1], origin); if (u.origin !== origin) continue; p = u.pathname.replace(/\.html$/, ''); } catch { continue; }
        if (/\.[a-z0-9]{2,5}$/i.test(p) || seen.has(p) || queue.includes(p)) continue; queue.push(p); } }
      said(pages.length, null); } }
  // (whether the index names every page: a sitemap is taken at its word. A query index: every row read, no page read links to a page of
  // the site it does not name (inward), and the navigation and the footer, which are no rows of an index, link to none either. Those two
  // are read only for a caller that asks, nav; without it the index is left as inward, not closed)
  const named = new Set(index.map((r) => pagePath(r.path))); const got = new Set(pages.map((pg) => pg.path));
  const inward = !indexCut && indexFrom === 'index' && index.every((r) => got.has(r.path)) && !pages.some((pg) => linkedPages(pg.html, origin, pg.path).some((p) => !named.has(p)));
  const indexClosed = !indexCut && (indexFrom === 'sitemap' || (inward && nav === true && await navInward({ origin, rows: index, fetch: get })));
  return { ...usageRecordOf(pages, templates), index, indexFrom, ...(indexCut ? { indexCut: true } : {}), ...(indexClosed ? { indexClosed: true } : inward && nav !== true ? { indexInward: true } : {}) };
}
// the site's record from its pages' authored markup ({ path, html }), read by the server or, for a site behind a login, by the creator's browser
// where: the pages each block is on (30 at most, in the order read): for a canvas to draw a block that is not on the page it is opened on, and
// the pages a block's evidence is read on (block-evidence.mjs, the most viewed of them)
export function usageRecordOf(pages, templates = {}) { const own = pages.filter((x) => !/^\/(nav|footer|fragments)\b/.test(x.path)); const where = {};
  for (const x of own) for (const b of new Set(blocksIn(x.html).map((y) => y.name))) { const w = where[b] ||= []; if (w.length < 30) w.push(x.path); }
  return { pages: pages.length, usage: usageOf(pages.map((x) => x.html)), content: own.map((x) => contentOf(x.path, x.html)), where, ...(Object.keys(templates).length ? { templates } : {}), at: new Date().toISOString() }; }

// The index's rows, checked: a path of the site (never its navigation, footer or fragments), once each, the title in plain words; 5,000 at most
export function indexRows(list) { const out = []; const seen = new Set();
  for (const r of Array.isArray(list) ? list : []) { const p = typeof r === 'string' ? r : r?.path; if (typeof p !== 'string' || !PATH.test(p) || NOT_PAGE.test(p) || seen.has(p)) continue; seen.add(p);
    out.push({ path: p, title: plainLine(typeof r === 'string' ? '' : r?.title, 200) }); if (out.length >= MAX_INDEX) break; }
  return out; }
// A read's two parts, as they are kept: the map (the record as it always was: the index is left out of it) and the index beside it
// ({ rows, from, cut, at, closed?, inward? }: siteindex:<org/site>). at is the map's own time: an index is read with its map. closed: the
// read found that the index names every page (readUsage's indexClosed). inward: a query index that only lacks the check of the
// navigation and the footer (readUsage's indexInward: closeIndex makes it). Only the server's own read brings either: a browser's
// record goes through usageRecordCheck, which never takes them, and the pages an overlay sends have none
export function splitIndex(rec) { const { index, indexFrom, indexCut, indexClosed, indexInward, ...map } = rec || {}; const rows = indexRows(index); const from = rows.length && (indexFrom === 'index' || indexFrom === 'sitemap') ? indexFrom : 'links';
  const sure = from !== 'links' && indexCut !== true;
  return { map, index: { rows, from, cut: indexCut === true, at: map.at || new Date().toISOString(), ...(sure && indexClosed === true ? { closed: true } : sure && from === 'index' && indexInward === true ? { inward: true } : {}) } }; }
// The check a read with no nav left out, made for a caller that asks for it (site/read with keep: true), once for a map: the navigation
// and the footer read for their links (two requests), the index kept again as closed, or as it is with inward taken off (not sure: it
// is not asked again until the map is read anew). Nothing is read for a map that could not be whole anyway (a row not read, a
// browser's record, an index of another read). → whether the index is closed now
export async function closeIndex(ctx, site, origin, { fetch: get } = {}) { const [rec, idx] = await Promise.all([ctx.store.get(`blockusage2:${site}`), ctx.store.get(indexKey(site))]);
  if (idx?.closed === true) return true; if (!rec || idx?.inward !== true || idx.from !== 'index' || !sitePages(rec, { ...idx, closed: true }).whole) return false;
  const sure = await navInward({ origin, rows: idx.rows, ...(get ? { fetch: get } : {}) }); const { inward, ...rest } = idx; await ctx.store.put(indexKey(site), { ...rest, ...(sure ? { closed: true } : {}) }); return sure; }
export const indexKey = (site) => `siteindex:${site}`;
// What is known of a site's pages, from its map and its index as kept (either may be null): the rows ([{ path, title, read }]: the index's,
// else the map's own paths when no index or sitemap gave any), and
//   read   the pages in the map (its content: the navigation and the footer are not counted)
//   known  the pages the index names; where there is none, the pages read
//   from   'index' | 'sitemap' | 'map' (the map's own paths) | null (no map kept)
//   cut    true when the index stopped at 5,000
//   whole  true only when the server itself read the whole site: its own read found an index or a sitemap that names every page (closed:
//          a sitemap; a query index that no page read, nor the navigation, nor the footer links out of), it was not cut, the index is
//          that of this map (the same read), and every page it names is in the map. Never on a client's word: a browser's record and
//          an overlay's pages are listed, not whole. With a query index, never before a caller that sends keep had the navigation and
//          the footer read
export function sitePages(rec, idx) { const content = (rec?.content || []).filter((c) => PATH.test(c?.path || '')); const read = new Map(content.map((c) => [c.path, plainLine(c.title === c.path ? '' : c.title, 200)]));
  const listed = Array.isArray(idx?.rows) && idx.rows.length && (idx.from === 'index' || idx.from === 'sitemap') ? indexRows(idx.rows) : null;
  const rows = (listed || content.map((c) => ({ path: c.path, title: '' }))).map((r) => ({ path: r.path, title: r.title || read.get(r.path) || '', read: read.has(r.path) }));
  const from = listed ? idx.from : rec?.content ? 'map' : null; const cut = !!(listed && idx.cut);
  return { rows, read: read.size, known: rows.length, from, cut, whole: !!listed && !cut && idx.closed === true && typeof idx.at === 'string' && idx.at === rec?.at && rows.every((r) => r.read) }; }
// A search of the site's pages for the navigator's field, which narrows as it is typed: a row is found when every word typed is in its
// title, its path or (a page read) its headings, as written or as a whole word in another form ("boot" finds "Boots"). Ordered as
// findContent scores a page (title and path 3, headings 1), a page read before one that is not, then the index's order; `max` at most,
// with how many were found in all
export function findPages(rec, idx, query, { max = 30 } = {}) { const { rows } = sitePages(rec, idx); const heads = new Map((rec?.content || []).map((c) => [c?.path, [c?.title === c?.path ? '' : c?.title, ...(Array.isArray(c?.heads) ? c.heads : [])].filter((x) => typeof x === 'string' && x).join(' ')]));
  const typed = String(query || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8); if (!typed.length) return { pages: [], total: 0 }; const q = [...new Set(words(query).map(stem))];
  const found = rows.map((r, i) => { const h = heads.get(r.path) || ''; const hay = `${r.title} ${r.path} ${h}`.toLowerCase(); const stems = new Set(words(hay).map(stem));
    return typed.every((w) => hay.includes(w) || words(w).map(stem).some((x) => stems.has(x))) ? { r, i, s: scoreOf(q, [[r.title, 3], [r.path.replace(/[/-]/g, ' '), 3], [h, 1]]) } : null; }).filter(Boolean)
    .sort((a, b) => b.s - a.s || Number(b.r.read) - Number(a.r.read) || a.i - b.i);
  return { pages: found.slice(0, max).map((x) => x.r), total: found.length }; }

// A site's record as a browser sends it (BROWSER.md, "The site's map": crawled in one person's browser, kept a day for everyone on the site):
// checked and trimmed to the shape usageRecordOf makes, every string clipped, every list capped; null when it is no record
const BLOCK = /^[a-z0-9][a-z0-9-]{0,60}$/; const PATH = PAGE_PATH; const LOOKS = /^[a-z0-9 -]{0,200}$/;
const str = (v, n) => String(v ?? '').slice(0, n); const int = (v, max = 1e6) => (Number.isInteger(+v) && +v >= 0 && +v <= max ? +v : 0);
const imgIn = (x) => (x && typeof x === 'object' && /^\/media_[0-9a-f]+\.[a-z0-9]+$/i.test(x.src || '') ? { src: x.src, w: int(x.w, 1e5), h: int(x.h, 1e5), alt: str(x.alt, 200) } : null);
export function usageRecordCheck(r) {
  if (!r || typeof r !== 'object' || !r.usage || typeof r.usage !== 'object') return null;
  const usage = {}; for (const [name, x] of Object.entries(r.usage).slice(0, 200)) { if (!BLOCK.test(name) || SKIP.has(name) || !x || typeof x !== 'object') continue;
    const combos = {}; const examples = {}; for (const [k, n] of Object.entries(x.combos || {}).slice(0, 40)) { if (!LOOKS.test(k)) continue; combos[k] = int(n);
      const ex = Array.isArray(x.examples?.[k]) ? x.examples[k] : []; examples[k] = ex.filter((e) => typeof e === 'string').slice(0, 2).map((e) => e.slice(0, 2500)); }
    usage[name] = { total: int(x.total), combos, examples }; }
  const content = (Array.isArray(r.content) ? r.content : []).filter((c) => PATH.test(c?.path || '')).slice(0, MAX_PAGES).map((c) => ({ path: c.path, title: str(c.title, 200),
    heads: (Array.isArray(c.heads) ? c.heads : []).slice(0, 10).map((h) => str(h, 200)),
    items: (Array.isArray(c.items) ? c.items : []).slice(0, 24).map((it) => ({ block: str(it?.block, 120), title: str(it?.title, 140), label: str(it?.label, 60), text: str(it?.text, 220), href: str(it?.href, 400), img: imgIn(it?.img) })).filter((it) => it.img && it.href),
    pictures: (Array.isArray(c.pictures) ? c.pictures : []).map(imgIn).filter(Boolean).slice(0, 8) }));
  const where = {}; for (const [name, ps] of Object.entries(r.where || {}).slice(0, 200)) if (BLOCK.test(name) && Array.isArray(ps)) where[name] = ps.filter((p) => PATH.test(p || '')).slice(0, 30);
  const templates = {}; for (const [p, t] of Object.entries(r.templates && typeof r.templates === 'object' ? r.templates : {}).slice(0, MAX_PAGES * 2)) if (PATH.test(p) && typeof t === 'string' && t.trim()) templates[p] = str(t.trim(), 60);
  // (the site's index as the browser's read found it: kept beside the map, never in it: splitIndex. Its rows and where they came from are
  // taken; that it names every page (indexClosed, indexInward) never is: a map is whole only by the server's own read)
  const index = indexRows(r.index); const indexFrom = r.indexFrom === 'index' || r.indexFrom === 'sitemap' ? r.indexFrom : 'links';
  return { pages: int(r.pages, MAX_PAGES * 2), usage, content, where, ...(Object.keys(templates).length ? { templates } : {}), at: new Date().toISOString(), by: 'browser',
    ...(index.length && indexFrom !== 'links' ? { index, indexFrom, ...(r.indexCut === true ? { indexCut: true } : {}) } : {}) };
}

// the usage of a page's site, from the store when read in the last day
// nav: the caller asks for the navigation and the footer to be read for their links when an index names the pages (readUsage)
export async function siteUsage(ctx, site, origin, path, { fetch: get, nav = false } = {}) {
  // (a record from before where was kept is read again; one that cannot be read again, a site behind a login, stays as it was)
  const key = `blockusage2:${site}`; const had = await ctx.store.get(key); if (had?.usage && had.where && Date.now() - Date.parse(had.at) < 86400e3) return had;
  // (the index is kept beside the map, under a key of its own: the map's shape is as it was)
  const { map: fresh, index } = splitIndex(await readUsage({ origin, path, nav: nav === true, ...(get ? { fetch: get } : {}) })); if (fresh.pages) { await ctx.store.put(key, fresh); await Promise.resolve(ctx.store.put(indexKey(site), index)).catch(() => {}); return fresh; } return had?.usage ? had : fresh;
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

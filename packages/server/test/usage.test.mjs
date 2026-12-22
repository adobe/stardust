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
// How a site writes its blocks (usage.mjs): read from its pages, given to the agent, and checked when a page or variant is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocksIn, usageOf, offPattern, examplesText, readUsage, usageRecordCheck, splitIndex, sitePages, findPages, indexRows, MAX_INDEX } from '../src/usage.mjs';
import { pageDocOf } from '../src/newpage.mjs';
import { makeCtx, post } from './helpers.mjs';

const card = (look) => `<div class="cards${look ? ` ${look}` : ''}"><div><div><picture><img src="./media_1.jpg"></picture></div><div><p><strong>Title</strong></p></div></div></div>`;
const PAGES = [`<div>${card('product')}${card('product')}</div><div><div class="hero landing"><div><div><h1>Hi</h1></div></div></div><div class="section-metadata"><div><div>style</div><div>grey</div></div></div></div>`, `<div>${card('topic')}${card('product')}</div>`];
test('blocks and their looks, from a page\'s markup; the metadata blocks are none', () => {
  assert.deepEqual(blocksIn(PAGES[0]).map((b) => [b.name, b.looks.join(' ')]), [['cards', 'product'], ['cards', 'product'], ['hero', 'landing']]); });
test('usage: per block, how often each set of looks is used, with examples; a way the site never writes a block is said', () => {
  const u = usageOf(PAGES); assert.equal(u.cards.total, 4); assert.deepEqual(u.cards.combos, { product: 3, topic: 1 }); assert.equal(u.cards.examples.product.length, 2);
  assert.match(offPattern(u, 'cards', []), /cards without a look: this site never writes it so; it uses product 3, topic 1/); assert.match(offPattern(u, 'cards', ['wide']), /\(wide is no look of it\)/);
  assert.equal(offPattern(u, 'cards', ['product']), null); assert.equal(offPattern(u, 'hero', []), null, 'used under 3 times: no rule'); assert.equal(offPattern(u, 'new-block', []), null);
  assert.match(examplesText(u, 'cards'), /used 4 times: product 3, topic 1\. It is never written without a look\.[\s\S]*- product:\n<div class="cards product">/); });
test('a page or variant writing a block the way the site never does is refused, with how the site does', () => {
  const u = usageOf(PAGES); const known = new Set(['cards', 'hero']);
  assert.match(pageDocOf({ title: 'x', html: `<div>${card('')}</div>` }, { known, usage: u }).error, /never writes them: cards without a look/);
  assert.equal(pageDocOf({ title: 'x', html: `<div>${card('topic')}</div>` }, { known, usage: u }).error, undefined); });
test('the pages: the index, else following the links from the page, its navigation and footer', async () => {
  const site = { '/index.plain.html': `<div><a href="/a">a</a><a href="/doc.pdf">pdf</a></div>${PAGES[0]}`, '/nav.plain.html': '<div><a href="/b">b</a></div>', '/a.plain.html': PAGES[1], '/b.plain.html': PAGES[1] };
  const fetch = async (u) => { const p = new URL(u).pathname; return site[p] ? { ok: true, text: async () => site[p] } : { ok: false, status: 404 }; };
  const r = await readUsage({ origin: 'https://x.example', path: '/', fetch }); assert.equal(r.pages, 4); assert.equal(r.usage.cards.total, 6); });

// The site's index kept beside its map (the new interface's "All pages"): a made-up site whose query index names more pages than are read
const ORIGIN = 'https://main--shop--acme.aem.page'; const SHOP = `${ORIGIN}/`;
const PAGE = (n) => `<div><h1>Page ${n}</h1><div class="hero"><div><div>x</div></div></div></div>`;
// a site with a query index of `n` rows (its rows past `gone` answer 404 as a page), served 500 rows at a time; its navigation and its
// footer link to the home page (they are asked for only by a read with nav: true)
const indexed = (n, { gone = Infinity, title = (i) => `Product ${i}` } = {}) => { const rows = Array.from({ length: n }, (_, i) => ({ path: i ? `/products/p${i}` : '/', title: i ? title(i) : 'Home' })); const asked = [];
  const fetch = async (u) => { const x = new URL(u); asked.push(x.pathname + x.search);
    if (x.pathname === '/query-index.json') { const off = Number(x.searchParams.get('offset')) || 0; return new Response(JSON.stringify({ total: n, offset: off, limit: 500, data: rows.slice(off, off + 500) })); }
    if (/^\/(nav|footer)\.plain\.html$/.test(x.pathname)) return new Response('<div><a href="/">Home</a></div>');
    const m = /^\/(?:products\/p(\d+)|index)\.plain\.html$/.exec(x.pathname); return m && (Number(m[1]) || 0) < gone ? new Response(PAGE(m[1] || 0)) : new Response('', { status: 404 }); };
  return { fetch, asked, rows }; };
test('the map keeps the index\'s paths: an index of 150 rows keeps 150 paths and reads 100; the index is beside the map, never in it', async () => {
  const site = indexed(150); const said = []; const r = await readUsage({ origin: ORIGIN, fetch: site.fetch, progress: (x) => said.push(x) });
  assert.equal(r.pages, 100); assert.equal(r.content.length, 100); assert.equal(r.index.length, 150); assert.equal(r.indexFrom, 'index'); assert.equal(r.indexCut, undefined);
  assert.deepEqual(r.index[0], { path: '/', title: 'Home' }); assert.deepEqual(r.index[149], { path: '/products/p149', title: 'Product 149' });
  assert.deepEqual(site.asked.filter((a) => a.startsWith('/query-index')), ['/query-index.json?limit=500'], 'under 500 rows: the index is asked for once, as before');
  assert.deepEqual([said.length, said[0], said.at(-1)], [25, { read: 4, of: 100 }, { read: 100, of: 100 }], 'told after every four pages, with how many it will read');
  const { map, index } = splitIndex(r); assert.equal('index' in map || 'indexFrom' in map, false); assert.deepEqual(Object.keys(map).sort(), ['at', 'content', 'pages', 'usage', 'where']);
  assert.deepEqual([index.rows.length, index.from, index.cut], [150, 'index', false]);
  const p = sitePages(map, index); assert.deepEqual([p.read, p.known, p.from, p.whole, p.cut], [100, 150, 'index', false, false]); assert.deepEqual(p.rows[100], { path: '/products/p100', title: 'Product 100', read: false }); assert.equal(p.rows[99].read, true); });
test('a longer index is read on while a full 500 come back, 5,000 rows at most; an index that answers the same rows again is not read for ever', async () => {
  const site = indexed(1200); const r = await readUsage({ origin: ORIGIN, fetch: site.fetch }); assert.equal(r.index.length, 1200); assert.equal(r.pages, 100);
  assert.deepEqual(site.asked.filter((a) => a.startsWith('/query-index')), ['/query-index.json?limit=500', '/query-index.json?limit=500&offset=500', '/query-index.json?limit=500&offset=1000']);
  const big = indexed(6000); const b = await readUsage({ origin: ORIGIN, fetch: big.fetch }); assert.deepEqual([b.index.length, b.indexCut], [MAX_INDEX, true]); assert.equal(big.asked.filter((a) => a.startsWith('/query-index')).length, 10);
  assert.equal(sitePages(splitIndex(b).map, splitIndex(b).index).whole, false, 'an index that was cut is never whole');
  const same = { asked: 0, fetch: async (u) => { const x = new URL(u); if (x.pathname !== '/query-index.json') return new Response(PAGE(1)); same.asked += 1; return new Response(JSON.stringify({ data: Array.from({ length: 500 }, (_, i) => ({ path: `/p${i}` })) })); } };
  const s = await readUsage({ origin: ORIGIN, fetch: same.fetch }); assert.deepEqual([s.index.length, same.asked], [500, 2]); });
test('whole: only when an index or a sitemap named every page and each was read; a sitemap\'s paths; links followed keep no index', async () => {
  // (a query index: with the navigation and the footer read too, nav: true; without them the same read is not whole, only inward)
  const small = indexed(12); const r = splitIndex(await readUsage({ origin: ORIGIN, fetch: small.fetch, nav: true })); assert.deepEqual([sitePages(r.map, r.index).whole, sitePages(r.map, r.index).known], [true, 12]);
  const plain = splitIndex(await readUsage({ origin: ORIGIN, fetch: indexed(12).fetch })); assert.deepEqual([sitePages(plain.map, plain.index).whole, plain.index.inward, plain.index.closed], [false, true, undefined]);
  const holes = indexed(12, { gone: 10 }); const h = splitIndex(await readUsage({ origin: ORIGIN, fetch: holes.fetch })); const hp = sitePages(h.map, h.index); assert.deepEqual([hp.read, hp.known, hp.whole], [10, 12, false], 'a row that could not be read is known and not read');
  const sm = async (u) => { const x = new URL(u); if (x.pathname === '/sitemap.xml') return new Response(`<urlset><url><loc>${ORIGIN}/</loc></url><url><loc>${ORIGIN}/about</loc></url><url><loc>https://elsewhere.example/x</loc></url><url><loc>${ORIGIN}/nav</loc></url></urlset>`); return /plain\.html$/.test(x.pathname) ? new Response(PAGE(1)) : new Response('', { status: 404 }); };
  const s = await readUsage({ origin: ORIGIN, fetch: sm }); assert.deepEqual([s.indexFrom, s.index], ['sitemap', [{ path: '/', title: '' }, { path: '/about', title: '' }]]);
  const sp = sitePages(splitIndex(s).map, splitIndex(s).index); assert.deepEqual([sp.whole, sp.rows[1]], [true, { path: '/about', title: 'Page 1', read: true }], 'a sitemap gives no title: the page\'s own, where it was read');
  const links = async (u) => { const p = new URL(u).pathname; return p === '/index.plain.html' ? new Response(`<div><a href="/a">a</a></div>${PAGE(0)}`) : p === '/a.plain.html' ? new Response(PAGE(1)) : new Response('', { status: 404 }); };
  const said = []; const l = await readUsage({ origin: ORIGIN, fetch: links, progress: (x) => said.push(x) }); assert.deepEqual([l.index, l.indexFrom, l.pages], [[], 'links', 2]); assert.equal(said.every((x) => x.of === null), true, 'no total when links are followed');
  const lp = sitePages(splitIndex(l).map, splitIndex(l).index); assert.deepEqual([lp.from, lp.known, lp.read, lp.whole], ['map', 2, 2, false], 'all pages falls back to the map\'s own paths, and is not called whole');
  assert.deepEqual(sitePages(null, null), { rows: [], read: 0, known: 0, from: null, cut: false, whole: false }); });
test('the index as a browser sends it is checked: paths by the map\'s own pattern, titles plain and cut at 200, never the navigation', () => {
  const rec = usageRecordCheck({ pages: 2, usage: {}, content: [{ path: '/', title: 'Home' }], index: [{ path: '/', title: 'Home' }, { path: '/a', title: `<b>Bold</b>\u202e ${'x'.repeat(300)}` }, { path: 'no-slash', title: 'x' }, { path: '/a b', title: 'x' }, { path: '/nav', title: 'Nav' }, { path: '/a', title: 'again' }, 7, null], indexFrom: 'index', indexCut: true });
  assert.deepEqual(rec.index.map((r) => r.path), ['/', '/a']); assert.equal(rec.index[1].title.length, 200); assert.equal(/[<>\u202e]/.test(rec.index[1].title), false); assert.deepEqual([rec.indexFrom, rec.indexCut], ['index', true]);
  assert.equal('index' in usageRecordCheck({ pages: 1, usage: {} }), false, 'a record from an extension made before this has none');
  assert.equal('index' in usageRecordCheck({ pages: 1, usage: {}, index: [{ path: '/' }], indexFrom: 'elsewhere' }), false, 'an index that does not say where it came from is not taken as one');
  assert.equal(indexRows(Array.from({ length: 6000 }, (_, i) => `/p${i}`)).length, MAX_INDEX); });
test('a search of pages: every word typed, in the title, the path or a read page\'s headings; best first, a page read before one that is not', async () => {
  const site = indexed(150, { title: (i) => (i === 140 ? 'Winter Boots' : i === 7 ? 'Boots for rain' : `Product ${i}`) }); const { map, index } = splitIndex(await readUsage({ origin: ORIGIN, fetch: site.fetch }));
  const f = findPages(map, index, 'boots'); assert.deepEqual(f.pages.map((p) => [p.path, p.read]), [['/products/p7', true], ['/products/p140', false]], 'a page past the first 100 is found, marked as not read; a page read comes first'); assert.equal(f.total, 2);
  assert.deepEqual(findPages(map, index, 'Winter boot').pages.map((p) => p.path), ['/products/p140'], 'every word typed must be there, in any form'); assert.equal(findPages(map, index, 'boots summer').total, 0);
  assert.equal(findPages(map, index, 'p14').total, 11, 'by a part of the path, as it is typed'); assert.deepEqual([findPages(map, index, 'product').pages.length, findPages(map, index, 'product').total], [30, 149]);
  assert.deepEqual([findPages(map, index, 'page').total, findPages(map, index, 'page').pages.every((p) => p.read)], [100, true], 'a page read is found by its own headings too: the 100 read have one, the index does not');
  assert.deepEqual(findPages(map, index, 'nothing-like-it'), { pages: [], total: 0 }); assert.deepEqual(findPages(null, null, 'boots'), { pages: [], total: 0 }); });

// (the review of 9a, must fix 2: any query index was taken as the list of every page, and a client's word made a map whole)
const POST = (i, more = '') => `<div><h1>Post ${i}</h1><div class="hero"><div><div>x</div></div></div><p><a href="/blog/p${(i + 1) % 20}">Next</a> <a href="#top">Top</a> <a href="/media/guide.pdf">A file</a> <a href="/nav">Nav</a> <a href="https://elsewhere.example/x">Elsewhere</a> <a href="mailto:hello@elsewhere.example">Write</a>${more}</p></div>`;
const blog = (more) => async (u) => { const x = new URL(u); if (x.pathname === '/query-index.json') return new Response(JSON.stringify({ data: Array.from({ length: 20 }, (_, i) => ({ path: `/blog/p${i}`, title: `Post ${i}` })) }));
  if (/^\/(nav|footer)\.plain\.html$/.test(x.pathname)) return new Response('<div><a href="/blog/p0">Blog</a></div>');
  const m = /^\/blog\/p(\d+)\.plain\.html$/.exec(x.pathname); return m ? new Response(POST(Number(m[1]), more)) : new Response('', { status: 404 }); };
test('whole is not said of an index that names a part of the site: a page read links to a page the index does not name', async () => {
  const part = splitIndex(await readUsage({ origin: ORIGIN, nav: true, fetch: blog(' <a href="/products/boots">Boots</a> <a href="/about">About</a>') })); const p = sitePages(part.map, part.index);
  assert.deepEqual([p.from, p.known, p.read, p.whole], ['index', 20, 20, false], 'twenty posts, each read, and the site has other pages: not whole');
  for (const out of ['/about#team', '/about/?x=1', `${ORIGIN}/about.html`, 'about']) { const r = splitIndex(await readUsage({ origin: ORIGIN, nav: true, fetch: blog(` <a href="${out}">About</a>`) })); assert.equal(sitePages(r.map, r.index).whole, false, out); }
  // the same index when its pages link to each other, to themselves, to a file, the navigation and other hosts only: every page is named
  const all = splitIndex(await readUsage({ origin: ORIGIN, nav: true, fetch: blog('') })); assert.deepEqual([sitePages(all.map, all.index).whole, all.index.closed], [true, true]);
  for (const own of ['/blog/p3/', '/blog/p3.html', `${ORIGIN}/blog/p3#more`]) { const r = splitIndex(await readUsage({ origin: ORIGIN, nav: true, fetch: blog(` <a href="${own}">Post 3</a>`) })); assert.equal(sitePages(r.map, r.index).whole, true, own); }
  // whole is this read's own word: an index kept beside a map of another read is not whole, nor one that does not say it is closed
  assert.equal(sitePages({ ...all.map, at: new Date(Date.parse(all.map.at) + 1000).toISOString() }, all.index).whole, false, 'the index of another read'); const { closed, ...open } = all.index; assert.equal(sitePages(all.map, open).whole, false);
  assert.equal(sitePages(all.map, { ...all.index, cut: true }).whole, false); });
test('whole is true only when the server itself read the whole map: no client makes it true', async () => {
  const whole = async (ctx) => (await post(ctx, 'design/site', { url: SHOP })).body.pages; const real = globalThis.fetch; const three = ['/', '/a', '/b'].map((path) => ({ path, html: PAGE(1) }));
  try { globalThis.fetch = async () => new Response('', { status: 404 });
    // an overlay with no extension sends the pages it read and an index of the same three paths
    const a = makeCtx({}); await post(a, 'site/read', { url: SHOP, pages: three, index: three.map((x) => ({ path: x.path, title: '' })) }); const pa = await whole(a);
    assert.deepEqual([pa.from, pa.known, pa.read, pa.whole], ['index', 3, 3, false], 'its rows are listed; whole is not the client\'s to say'); assert.equal((await post(a, 'site/pages', { url: SHOP })).body.whole, false);
    // a browser's record that says its three paths are a sitemap's, and that the list is closed
    const rec = await readUsage({ origin: ORIGIN, fetch: async (u) => (new URL(u).pathname === '/sitemap.xml' ? new Response(`<urlset>${three.map((x) => `<url><loc>${ORIGIN}${x.path}</loc></url>`).join('')}</urlset>`) : /plain\.html$/.test(new URL(u).pathname) ? new Response(PAGE(1)) : new Response('', { status: 404 })) });
    assert.deepEqual([rec.indexFrom, rec.indexClosed, sitePages(splitIndex(rec).map, splitIndex(rec).index).whole], ['sitemap', true, true], 'the same read, made by the server, is whole');
    const b = makeCtx({}); await post(b, 'site/read', { url: SHOP, record: { ...rec, indexClosed: true, closed: true, whole: true } }); const pb = await whole(b); assert.deepEqual([pb.from, pb.known, pb.read, pb.whole], ['sitemap', 3, 3, false]);
    assert.equal((await b.store.get('siteindex:acme/shop')).closed, undefined); assert.equal('indexClosed' in (await b.store.get('blockusage2:acme/shop')), false);
    // the server's own read of a small site, every page of its index read and none linking out: whole
    globalThis.fetch = indexed(12).fetch; const c = makeCtx({}); assert.deepEqual((await post(c, 'site/read', { url: SHOP, keep: true })).body, { have: true, pages: 12 }); const pc = await whole(c); assert.deepEqual([pc.from, pc.known, pc.read, pc.whole], ['index', 12, 12, true]);
    assert.equal((await post(c, 'site/pages', { url: SHOP })).body.whole, true);
    // then a client's record of the same site takes its place: not whole any more
    await post(c, 'site/read', { url: SHOP, record: { ...rec, indexClosed: true } }); assert.equal((await whole(c)).whole, false);
  } finally { globalThis.fetch = real; } });
// (the coordinator's decision on what round 3 left: when an index names the pages, the navigation and the footer are not read, so a page
// only they link to is missing and the map was still called whole. They are read for a caller that sends keep: true only, the new view)
const small = ({ nav = '<div><a href="/">Home</a> <a href="/products/p1">One</a></div>', footer = '<div><a href="/products/p2">Two</a></div>' } = {}) => { const site = indexed(12); const asked = [];
  const fetch = async (u) => { const x = new URL(u); asked.push(x.pathname); const m = /^\/(nav|footer)\.plain\.html$/.exec(x.pathname); if (m) { const h = m[1] === 'nav' ? nav : footer; return h == null ? new Response('', { status: 404 }) : new Response(h); } return site.fetch(u); };
  return { fetch, asked, parts: () => asked.filter((a) => /^\/(nav|footer)\.plain\.html$/.test(a)).sort() }; };
const indexedAsked = ['/query-index.json', '/index.plain.html', ...Array.from({ length: 11 }, (_, i) => `/products/p${i + 1}.plain.html`)];
const mapOf = async (ctx) => (await post(ctx, 'design/site', { url: SHOP })).body.pages;
test('with an index, the map is whole only once the navigation and the footer were read and link to no page it does not name: read for a caller that sends keep, never without it', async () => {
  const real = globalThis.fetch;
  try { // a page only the footer names: not whole
    const legal = small({ footer: '<div><a href="/legal/imprint">Imprint</a></div>' }); globalThis.fetch = legal.fetch; const a = makeCtx({}); assert.deepEqual((await post(a, 'site/read', { url: SHOP, keep: true })).body, { have: true, pages: 12 });
    const pa = await mapOf(a); assert.deepEqual([pa.from, pa.known, pa.read, pa.whole], ['index', 12, 12, false], 'a page only the footer links to is missing: the map is not whole'); assert.deepEqual(legal.parts(), ['/footer.plain.html', '/nav.plain.html'], 'each read once');
    // the navigation and the footer name only pages the index names: whole
    const ok = small(); globalThis.fetch = ok.fetch; const b = makeCtx({}); await post(b, 'site/read', { url: SHOP, keep: true }); assert.equal((await mapOf(b)).whole, true); assert.deepEqual(ok.parts(), ['/footer.plain.html', '/nav.plain.html']); assert.equal((await b.store.get('blockusage2:acme/shop')).pages, 12, 'they are read for their links only: the map is as it was');
    // one of them cannot be read, or is empty: not sure, so not whole
    for (const part of [{ nav: null }, { footer: null }, { footer: '  ' }]) { const s = small(part); globalThis.fetch = s.fetch; const c = makeCtx({}); await post(c, 'site/read', { url: SHOP, keep: true }); assert.equal((await mapOf(c)).whole, false, JSON.stringify(part)); }
    // without keep (today's interface): the read asks exactly what it asked before, and the map is not called whole
    const off = small(); globalThis.fetch = off.fetch; const d = makeCtx({}); await post(d, 'site/read', { url: SHOP }); assert.deepEqual(off.parts(), [], 'no request more'); assert.deepEqual(off.asked, indexedAsked, 'the same requests, in the same order'); assert.equal((await mapOf(d)).whole, false);
    for (const keep of ['yes', 1, {}]) { await post(d, 'site/read', { url: SHOP, keep }); assert.deepEqual(off.parts(), [], 'keep must be true itself'); }
    // the new view comes to that map later: the two are read then, once, and the map is whole; asked again, nothing more is read
    const n = off.asked.length; assert.deepEqual((await post(d, 'site/read', { url: SHOP, keep: true })).body, { have: true, pages: 12 }); assert.deepEqual(off.asked.slice(n).sort(), ['/footer.plain.html', '/nav.plain.html'], 'two requests, the pages are not read again'); assert.equal((await mapOf(d)).whole, true);
    await post(d, 'site/read', { url: SHOP, keep: true }); await post(d, 'site/read', { url: SHOP, fresh: true, keep: true }); assert.equal(off.asked.length, n + 2);
    // the same when the footer names another page: read once, not whole, not asked again
    const out = small({ footer: '<div><a href="/legal/imprint">Imprint</a></div>' }); globalThis.fetch = out.fetch; const e = makeCtx({}); await post(e, 'site/read', { url: SHOP }); await post(e, 'site/read', { url: SHOP, fresh: true, keep: true }); await post(e, 'site/read', { url: SHOP, keep: true });
    assert.deepEqual(out.parts(), ['/footer.plain.html', '/nav.plain.html']); assert.equal((await mapOf(e)).whole, false);
    // a browser's record is never completed: nothing is read for it, whatever it says of itself
    const br = small(); globalThis.fetch = br.fetch; const rec = await readUsage({ origin: ORIGIN, fetch: indexed(12).fetch }); const f = makeCtx({}); await post(f, 'site/read', { url: SHOP, record: { ...rec, indexInward: true, inward: true, indexClosed: true } });
    await post(f, 'site/read', { url: SHOP, keep: true }); assert.deepEqual(br.asked, []); assert.equal((await mapOf(f)).whole, false); const kept = await f.store.get('siteindex:acme/shop'); assert.deepEqual(['inward' in kept, 'closed' in kept], [false, false]);
  } finally { globalThis.fetch = real; } });
// (the review of 9a, should fix 3: an index's row was put after the origin as it came, so a row could name another host or port)
test('an index row never makes the read ask another host or port; a path that would leave the site is no row of the index', async () => {
  const asked = []; const rows = [{ path: '/a', title: 'A' }, { path: '.elsewhere.example/x', title: 'B' }, { path: ':8080/y' }, { path: '@elsewhere.example/u' }, { path: '//elsewhere.example/q' }, { path: '/\\elsewhere.example' }, { path: 'b' }];
  const get = async (u) => { asked.push(String(u)); const x = new URL(u); if (x.pathname === '/query-index.json') return new Response(JSON.stringify({ data: rows })); return new Response(PAGE(1)); };
  const r = await readUsage({ origin: ORIGIN, fetch: get }); assert.deepEqual([...new Set(asked.map((u) => new URL(u).origin))], [ORIGIN], 'the site\'s own host and port only');
  assert.deepEqual(asked.filter((u) => !u.includes('query-index')), [`${ORIGIN}/a.plain.html`]); assert.deepEqual(r.content.map((c) => c.path), ['/a']); assert.deepEqual(r.index.map((x) => x.path), ['/a']);
  assert.deepEqual(indexRows(['//elsewhere.example/q', '/\\elsewhere.example', '/a\\b', '/ok', '/ok/deeper//x']).map((x) => x.path), ['/ok', '/ok/deeper//x']);
  // a sitemap and followed links: the same
  const seen = []; const sm = async (u) => { seen.push(String(u)); const x = new URL(u); if (x.pathname === '/sitemap.xml') return new Response(`<urlset><url><loc>${ORIGIN}//elsewhere.example/q</loc></url><url><loc>${ORIGIN}/a</loc></url></urlset>`); return /plain\.html$/.test(x.pathname) ? new Response(PAGE(1)) : new Response('', { status: 404 }); };
  const s = await readUsage({ origin: ORIGIN, fetch: sm }); assert.deepEqual([s.content.map((c) => c.path), s.index.map((x) => x.path)], [['/a'], ['/a']]); assert.deepEqual([...new Set(seen.map((u) => new URL(u).origin))], [ORIGIN]);
  const rec = usageRecordCheck({ pages: 2, usage: {}, content: [{ path: '//elsewhere.example/q', title: 'x' }, { path: '/a', title: 'A' }], where: { hero: ['/\\elsewhere.example', '/a'] }, templates: { '//elsewhere.example/q': 'post', '/a': 'post' } });
  assert.deepEqual([rec.content.map((c) => c.path), rec.where.hero, Object.keys(rec.templates)], [['/a'], ['/a'], ['/a']], 'a browser\'s record too');
  const ctx = makeCtx({}); await post(ctx, 'site/read', { url: SHOP, pages: [{ path: '//elsewhere.example/q', html: PAGE(1) }, { path: '/a', html: PAGE(1) }] }); assert.deepEqual((await ctx.store.get('blockusage2:acme/shop')).where.hero, ['/a'], 'and the pages an overlay sends'); });

// The routes: site/read keeps the index beside the map; site/pages lists and searches; nothing is read from the site for either
test('site/read keeps the index under siteindex:, the map as it was; site/pages gives 50 at a time and a search; another host is refused', async () => {
  const site = indexed(150); const record = await readUsage({ origin: ORIGIN, fetch: site.fetch }); const ctx = makeCtx({}); const real = globalThis.fetch; let asked = 0; globalThis.fetch = async () => { asked += 1; return new Response('', { status: 404 }); };
  try { assert.deepEqual((await post(ctx, 'site/read', { url: SHOP, record })).body, { have: true, pages: 100 });
    const map = await ctx.store.get('blockusage2:acme/shop'); assert.equal('index' in map, false); assert.equal(map.content.length, 100); const kept = await ctx.store.get('siteindex:acme/shop'); assert.deepEqual([kept.rows.length, kept.from, kept.cut], [150, 'index', false]);
    const first = (await post(ctx, 'site/pages', { url: SHOP })).body; assert.deepEqual([first.pages.length, first.total, first.known, first.read, first.from, first.whole], [50, 150, 150, 100, 'index', false]); assert.deepEqual(first.pages[0], { path: '/', title: 'Home', read: true });
    const last = (await post(ctx, 'site/pages', { url: SHOP, from: 100 })).body; assert.deepEqual([last.pages.length, last.pages[0]], [50, { path: '/products/p100', title: 'Product 100', read: false }]); assert.equal((await post(ctx, 'site/pages', { url: SHOP, from: 9999 })).body.pages.length, 0); assert.equal((await post(ctx, 'site/pages', { url: SHOP, from: -3 })).body.pages[0].path, '/');
    const found = (await post(ctx, 'site/pages', { url: SHOP, q: '  Product 149 ' })).body; assert.deepEqual([found.pages[0], found.total, found.known], [{ path: '/products/p149', title: 'Product 149', read: false }, 1, 150]);
    // an overlay with no extension sends the pages it read and, when it read the index, its rows
    assert.equal((await post(ctx, 'site/read', { url: SHOP, pages: [{ path: '/', html: PAGE(0) }], index: [{ path: '/', title: 'Home' }, { path: '/far', title: 'Far away' }] })).body.pages, 1);
    assert.deepEqual((await post(ctx, 'site/pages', { url: SHOP })).body.pages, [{ path: '/', title: 'Home', read: true }, { path: '/far', title: 'Far away', read: false }]);
    // a map with no index (an older extension's record, links followed): its own paths
    await post(ctx, 'site/read', { url: SHOP, pages: [{ path: '/', html: PAGE(0) }, { path: '/b', html: '<div><h1>&lt;script&gt;x</h1></div>' }] }); const own = (await post(ctx, 'site/pages', { url: SHOP })).body;
    assert.deepEqual([own.from, own.known, own.whole, own.pages.map((p) => p.path)], ['map', 2, false, ['/', '/b']]); assert.equal(/[<>]/.test(own.pages[1].title), false);
    assert.deepEqual((await post(makeCtx({}), 'site/pages', { url: SHOP })).body, { pages: [], total: 0, known: 0, read: 0, from: null, whole: false }, 'no map kept: nothing, and nothing is read for it');
    const no = await post(ctx, 'site/pages', { url: 'https://www.example.com/' }); assert.deepEqual([no.status, no.body.error], [400, 'This page is not on a site Stardust knows.']);
    assert.equal(asked, 0, 'no route here read the site'); assert.deepEqual(ctx.store.puts.filter((k) => !/^(blockusage2|siteindex):acme\/shop$|^siteguard:/.test(k)), [], 'and nothing else was stored (but what every request notes of a site: whether it is behind a login)');
  } finally { globalThis.fetch = real; } });

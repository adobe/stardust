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
// The site read with no draft (design/site, site/pages): its page types, its blocks and what is known of its pages, from what is kept; the list
// of a site's pages beside its map and when either is whole; what its stylesheets write, kept a day for the board (design/foundation).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readUsage, usageRecordCheck, indexCheck, keepMap, pagesKnown, findPages, mapKey, listKey } from '../src/usage.mjs';
import { foundationOf } from '../src/foundation.mjs';
import { inventoryOf } from '../src/design-inventory.mjs';
import { pageKnown } from '../src/moves.mjs';
import { designBody } from '../src/push.mjs';
import { sitePath } from '../src/eds-url.mjs';
import { makeCtx, memStore, post, quiet } from './helpers.mjs';

const ORIGIN = 'https://main--web--acme.aem.page'; const URL_ = `${ORIGIN}/`; const SITE = 'acme/web';
const page = (n, links = '') => `<div><div class="hero"><div><div><h1>Page ${n}</h1></div></div></div><p>${links}</p></div>`;
// a site with a query index of these rows (answered in parts, as an index is), a navigation and a page for each path (null: it fails; false: it
// is not there); what was asked is kept
const siteOf = ({ rows, pages = {}, sitemap = null, total = undefined }) => { const asked = []; const get = async (u) => { const x = new URL(u); asked.push(x.pathname + x.search);
  if (x.pathname === '/query-index.json') { if (!rows) return new Response('', { status: 404 }); const o = Number(x.searchParams.get('offset')) || 0, l = Number(x.searchParams.get('limit')); return Response.json({ total: total ?? rows.length, offset: o, limit: l, data: rows.slice(o, o + l) }); }
  if (x.pathname === '/sitemap.xml') return sitemap ? new Response(sitemap) : new Response('', { status: 404 });
  if (!x.pathname.endsWith('.plain.html')) return new Response('', { status: 404 }); const p = x.pathname.replace(/\.plain\.html$/, '').replace(/^\/index$/, '/'); if (p in pages) return typeof pages[p] === 'string' ? new Response(pages[p]) : new Response('', { status: pages[p] === null ? 500 : 404 });
  return p === '/footer' ? new Response('', { status: 404 }) : new Response(p === '/nav' ? '<a href="/">Home</a>' : page(p)); }; return { get, asked }; };
const numbered = (n) => ['/', ...Array.from({ length: n - 1 }, (_, i) => `/news/n${i + 1}`)].map((path) => ({ path, title: `Title of ${path}` }));
// nothing asked of any site: a request fails the test
const offline = async (fn) => { const real = globalThis.fetch; const asked = []; globalThis.fetch = async (u) => { asked.push(String(u)); return new Response('', { status: 404 }); }; try { await quiet(fn); } finally { globalThis.fetch = real; } return asked; };

describe('a path of the site', () => {
  test('is one of its own and nothing else: no other host, no way around it', () => {
    for (const p of ['/', '/a/b', '/a-b_c.html', '/caf%C3%A9']) assert.equal(sitePath(p), p);
    for (const p of ['//host.example/x', '/\\host.example', '.host.example/x', 'x', '', null, 3, '/a?b', '/a#b', '/a b', '/a"b', `/${'x'.repeat(400)}`, 'https://host.example/']) assert.equal(sitePath(p), '', String(p)); });
  test('one of another host in an index or a sitemap is never asked for nor kept, and the list is then not whole', async () => {
    const s = siteOf({ rows: [{ path: '/', title: 'Home' }, { path: '//host.example/x' }, { path: '.host.example/x' }, { path: '/\\host.example' }, { path: '/b' }] });
    const r = await readUsage({ origin: ORIGIN, fetch: async (u) => { assert.equal(new URL(u).origin, ORIGIN); return s.get(u); } }); assert.deepEqual(r.index.rows.map((x) => x.path), ['/', '/b']); assert.equal(r.index.whole, false); });
});

describe('the list of a site\'s pages', () => {
  test('every row of the index is kept, past the hundred pages that are read; read on past its first answer', async () => {
    const s = siteOf({ rows: numbered(150) }); const r = await readUsage({ origin: ORIGIN, fetch: s.get }); assert.equal(r.pages, 100); assert.equal(r.index.rows.length, 150); assert.deepEqual([r.index.from, r.index.whole], ['index', true]);
    const map = await keepMap(memStore(), SITE, r); const k = pagesKnown(map, { ...r.index, at: map.at }); assert.deepEqual([k.read, k.known, k.complete, k.whole], [100, 150, true, false], 'all its pages are known; what is counted is counted on 100 of them');
    const big = await readUsage({ origin: ORIGIN, fetch: siteOf({ rows: numbered(1200) }).get }); assert.deepEqual([big.index.rows.length, big.index.whole], [1200, true]); });
  test('whole only when it was read to its end and no page, nor the navigation, links to one it lacks', async () => {
    const whole = async (o) => (await readUsage({ origin: ORIGIN, fetch: siteOf(o).get })).index.whole; const rows = numbered(3);
    assert.equal(await whole({ rows }), true); assert.equal(await whole({ rows, total: 9 }), false, 'the index says it has more');
    assert.equal(await whole({ rows, pages: { '/news/n1': page(1, '<a href="/about">About</a>') } }), false); assert.equal(await whole({ rows, pages: { '/news/n1': page(1, `<a href="/news/n2/">x</a><a href="${ORIGIN}/news/n1.html#a">x</a><a href="/media/a.pdf">x</a><a href="https://other.example/z">x</a>`) } }), true);
    assert.equal(await whole({ rows, pages: { '/nav': '<a href="/products">Products</a>' } }), false); assert.equal(await whole({ rows, pages: { '/footer': null } }), false, 'a footer that could not be read is not one with no links');
    assert.equal(await whole({ rows: null, pages: { '/': page('/') } }), false, 'links followed are never all the pages');
    const loc = (p) => `<url><loc>${ORIGIN}${p}</loc></url>`; assert.equal(await whole({ rows: null, sitemap: `<urlset>${loc('/')}${loc('/a')}</urlset>` }), true);
    assert.equal(await whole({ rows: null, sitemap: `<urlset>${loc('/')}${loc('/a')}` }), false, 'cut before its end'); assert.equal(await whole({ rows: null, sitemap: `<urlset>${loc('/')}<url><loc>https://other.example/b</loc></url></urlset>` }), false); });
  test('not whole when it lacks the home page or the page asked from; nor with no navigation and no footer to say so, unless a sitemap names nothing more', async () => {
    const read = async (o, path) => readUsage({ origin: ORIGIN, path, fetch: siteOf(o).get }); const whole = async (o, path) => (await read(o, path)).index.whole; const none = { '/nav': false, '/footer': false }; const posts = ['/blog/a', '/blog/b', '/blog/c'].map((path) => ({ path, title: path })); const rows = [{ path: '/', title: 'Home' }, ...posts];
    assert.equal(await whole({ rows: posts }), false, 'an index of the blog alone'); assert.equal(await whole({ rows }), true); assert.equal(await whole({ rows }, '/products'), false); for (const p of ['/blog/a.html', '/blog/b/', '/index', '/drafts/x', '/nav']) assert.equal(await whole({ rows }, p), true, p);
    const map = (paths, more = '') => `<urlset>${paths.map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join('')}</urlset>${more}`; const all = rows.map((r) => r.path);
    assert.equal(await whole({ rows, pages: none }), false); assert.equal(await whole({ rows, pages: none, sitemap: map(all) }), true); assert.equal(await whole({ rows, pages: none, sitemap: map([...all, '/products']) }), false); assert.equal(await whole({ rows, pages: none, sitemap: map(all).slice(0, -3) }), false); assert.equal(await whole({ rows, pages: { '/nav': false, '/footer': '<a href="/blog/a">A</a>' } }), true, 'one of the two is enough');
    assert.equal(await whole({ rows: null, pages: none, sitemap: map(all) }), true, 'the list is the sitemap'); });
  test('the board opened on a page the kept list lacks: neither complete nor whole', async () => { const ctx = makeCtx({ seed: seeded() }); for (const [path, yes] of [['/products', false], ['/news/n1', true], ['/drafts/x', true]]) { const b = (await post(ctx, 'design/site', { url: ORIGIN + path })).body.pages; assert.deepEqual([b.known, b.complete, b.whole], [3, yes, yes], path); assert.equal((await post(ctx, 'site/pages', { url: ORIGIN + path })).body.whole, yes, path); } });
  test('as a browser sends it: checked row by row; rows alone never say they are all; the list of another map says nothing of this one', async () => {
    const ok = { rows: [{ path: '/', title: 'Home\u202e\n  page' }, { path: '/a', title: 3 }], from: 'index', whole: true }; assert.deepEqual(indexCheck(ok), { rows: [{ path: '/', title: 'Home page' }, { path: '/a', title: '' }], from: 'index', whole: true });
    assert.equal(indexCheck({ ...ok, rows: [...ok.rows, { path: '//h.example' }] }).whole, false); assert.equal(indexCheck({ ...ok, from: 'links' }).whole, false); assert.equal(indexCheck(ok.rows).whole, false);
    const rec = usageRecordCheck({ usage: {}, pages: 1, index: ok }); assert.equal(rec.index.by, 'browser');
    const map = { at: 'T1', content: [{ path: '/' }, { path: '/a' }] }; assert.equal(pagesKnown(map, { ...ok, at: 'T1' }).whole, true); assert.equal(pagesKnown(map, { ...ok, at: 'T0' }).complete, false); assert.deepEqual([pagesKnown(map, null).known, pagesKnown(map, null).whole], [2, false]); });
  test('a page past those read is known to a move, when this server read the list', () => {
    const list = { from: 'index', rows: [{ path: '/far' }] }; assert.equal(pageKnown('/far/', list), true); assert.equal(pageKnown('/other', list), false); });
  test('found by words: every word typed, in the title, the path or the headings', () => {
    const rows = [{ path: '/plans/family', title: 'Family plans', read: false }, { path: '/x', title: 'X', read: true, heads: ['Our family plans'] }, { path: '/café', title: 'Café', read: true }];
    assert.deepEqual(findPages(rows, 'plan famil').rows.map((r) => r.path), ['/plans/family', '/x']); assert.equal(findPages(rows, 'cafe').total, 1); assert.equal(findPages(rows, 'family nothing').total, 0); assert.equal(findPages(rows, '  ').total, 0); });
});

describe('site/read keeps the list beside the map', () => {
  test('from a browser: its own reading, for everyone; the pages it read with the rows it found, for that person, never whole', async () => {
    const ctx = makeCtx(); const usage = { hero: { total: 1, combos: {}, examples: {} } }; await post(ctx, 'site/read', { url: URL_, record: { pages: 1, usage, where: { hero: ['/'] }, content: [{ path: '/' }], index: { rows: [{ path: '/', title: 'Home' }], from: 'index', whole: true } } });
    const map = await ctx.store.get(mapKey(SITE)); assert.equal('index' in map, false, 'the map is as it was'); const list = await ctx.store.get(listKey(SITE)); assert.deepEqual([list.whole, list.by, list.at], [true, 'browser', map.at]);
    const own = { ...makeCtx() }; own.ownStore = memStore(); await post(own, 'site/read', { url: URL_, pages: [{ path: '/', html: page(1) }, { path: '//host.example/x', html: page(2) }], index: [{ path: '/', title: 'Home' }, { path: '/far', title: 'Far' }] });
    const kept = await own.store.get(mapKey(SITE)); assert.equal(kept.pages, 1);
    assert.equal(await own.store.get(listKey(SITE)), null, 'not in what everyone reads'); const theirs = await own.ownStore.get(listKey(SITE)); assert.deepEqual([theirs.rows.map((r) => r.path), theirs.whole, theirs.by], [['/', '/far'], false, 'browser']);
    const seen = (await post(own, 'site/pages', { url: URL_ })).body; assert.deepEqual([seen.known, seen.whole], [2, false]); assert.equal((await post({ ...own, ownStore: memStore() }, 'site/pages', { url: URL_ })).body.known, 1, 'another person'); });
  test('a page and a list from another host are left out', async () => {
    const ctx = makeCtx(); assert.equal((await post(ctx, 'site/read', { url: URL_, pages: [{ path: '//host.example/x', html: page(2) }] })).status, 400); });
});

const seeded = (n = 3, extra = {}) => { const rows = numbered(n); const at = new Date().toISOString(); const read = rows.slice(0, 100);
  return { [mapKey(SITE)]: { at, pages: read.length, usage: { hero: { total: read.length, combos: {}, examples: {} } }, where: { hero: read.map((r) => r.path) }, content: read.map((r) => ({ path: r.path, title: r.title, heads: [], text: '' })), templates: { '/': 'home', '/news/n1': 'article', '/news/n2': 'article' }, ...extra }, [listKey(SITE)]: { rows, from: 'index', whole: true, at } }; };
describe('design/site and site/pages', () => {
  test('the site as kept, with no draft: page types, blocks, pages; no request to it, nothing written', async () => {
    const ctx = makeCtx({ seed: seeded() }); let b; const asked = await offline(async () => { b = (await post(ctx, 'design/site', { url: URL_ })).body; }); assert.deepEqual(asked, []); assert.deepEqual(ctx.store.puts, []);
    assert.deepEqual(b.pageTypes.map((t) => [t.name, t.pages.length]), [['Article', 2], ['Home', 1]]); assert.equal(b.pageTypesFrom, 'template'); assert.deepEqual(b.blocks.map((x) => [x.name, x.design, x.where.length]), [['hero', false, 3]]);
    assert.deepEqual([b.mapped, b.pages.read, b.pages.known, b.pages.complete, b.pages.whole, b.pages.typed, b.pages.fresh], [true, 3, 3, true, true, 3, true]); assert.equal('rows' in b.pages, false); assert.deepEqual(b.design, (await post(ctx, 'design/state', { url: URL_ })).body); });
  test('its design system\'s own page types and blocks first', async () => {
    const ctx = makeCtx({ seed: seeded() }); await offline(async () => { await post(ctx, 'design/upload', { url: URL_, files: { 'DESIGN.md': '# Acme\n', 'context.json': JSON.stringify({ pageTypes: [{ name: 'Landing', example: '/' }] }), 'components/cards.json': JSON.stringify({ name: 'cards', title: 'Cards' }) } }); });
    const b = (await post(ctx, 'design/site', { url: URL_ })).body; assert.deepEqual([b.state, b.pageTypesFrom, b.pageTypes[0].name, b.pages.typed], ['read', 'context', 'Landing', 1]); assert.deepEqual(b.blocks.map((x) => [x.name, x.title, x.design]), [['cards', 'Cards', true], ['hero', '', false]]); });
  test('more pages than were read: the list is all of them, a count is not', async () => { const b = (await post(makeCtx({ seed: seeded(150) }), 'design/site', { url: URL_ })).body; assert.deepEqual([b.pages.known, b.pages.read, b.pages.complete, b.pages.whole], [150, 100, true, false]); });
  test('no map: said, not an empty site; a store that fails: said, not "no pages"; another host: refused', async () => {
    const none = (await post(makeCtx(), 'design/site', { url: URL_ })).body; assert.deepEqual([none.mapped, none.pages.whole, none.pages.at, none.pageTypesFrom], [false, false, null, 'none']);
    for (const route of ['design/site', 'site/pages']) { const ctx = makeCtx({ seed: seeded() }); const get = ctx.store.get; ctx.store.get = async (k) => { if (k === listKey(SITE)) throw new Error('down'); return get(k); }; const r = await quiet(() => post(ctx, route, { url: URL_ })); assert.equal(r.status, 503, route); assert.match(r.body.error, /could not be read just now/);
      assert.equal((await post(makeCtx(), route, { url: 'https://www.example.com/' })).status, 400, route); } });
  test('the pages, fifty at a time, and by words: one past those read is found, and said not read', async () => {
    const ctx = makeCtx({ seed: seeded(150) }); let a, q, z; const asked = await offline(async () => { a = (await post(ctx, 'site/pages', { url: URL_, from: 100 })).body; q = (await post(ctx, 'site/pages', { url: URL_, q: 'title n149' })).body; z = (await post(ctx, 'site/pages', { url: URL_, q: 'news' })).body; }); assert.deepEqual([asked, ctx.store.puts], [[], []]);
    assert.deepEqual([a.pages.length, a.total, a.known, a.pages[0].read], [50, 150, 150, false]); assert.deepEqual(q.pages, [{ path: '/news/n149', title: 'Title of /news/n149', read: false }]); assert.deepEqual([z.pages.length, z.total], [30, 149]); });
});

describe('what the stylesheets write', () => {
  const CSS = [{ path: 'styles/styles.css', css: 'body { line-height: 1.5; letter-spacing: normal; } h1 { font-weight: bold; line-height: 1.1; letter-spacing: -0.02em; } h2 { font-weight: 700; } p { font-weight: normal; } .a { gap: 24px; } .b { gap: 24px; column-gap: 8px; } @media (min-width: 900px) { h1 { font-weight: 700; } .c { gap: 0; } } @media (width >= 600px) { h1 { line-height: var(--lh); } }' }];
  test('weights, line heights, letter spacing, gaps, the widths it turns at: most used first; empty when it writes none', () => {
    const f = foundationOf({ inv: inventoryOf(CSS), site: { vars: {}, button: { selector: 'a.button', kinds: ['primary'] } } }); const of = (k) => f[k].map((x) => `${x.value} ${x.uses}`);
    assert.deepEqual([of('weights'), of('lineHeights'), of('letterSpacing'), of('gaps'), of('breakpoints')], [['700 3', '400 1'], ['1.5 1', '1.1 1'], ['-0.02em 1'], ['24px 2', '8px 1'], ['900px 2', '600px 1']]); assert.deepEqual(f.buttons, { selector: 'a.button', kinds: ['primary'] });
    const none = foundationOf({}); assert.deepEqual([none.weights, none.lineHeights, none.letterSpacing, none.gaps, none.breakpoints, none.buttons], [[], [], [], [], [], null]); });
  const served = (site, fail = () => false) => { const asked = []; const files = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': ':root { --ink: #111; } .a { gap: 24px; }' }; return { asked, fetch: async (u) => { const x = new URL(String(u)); asked.push(x.pathname); return x.hostname === `main--${site}--acme.aem.page` && !fail() && files[x.pathname] ? new Response(files[x.pathname]) : new Response('', { status: 404 }); } }; };
  const on = async (s, fn) => { const real = globalThis.fetch; globalThis.fetch = s.fetch; try { return await quiet(fn); } finally { globalThis.fetch = real; } };
  const map = (site) => ({ [mapKey(`acme/${site}`)]: { at: new Date().toISOString(), usage: { hero: {} }, where: { hero: ['/'] }, pages: 1 } });
  test('kept a day only where a view asks for it, and used from there; "Try again" reads it again', async () => {
    const url = 'https://main--styles1--acme.aem.page/'; const key = `sitecss:${new URL(url).origin}`; const s = served('styles1'); const ctx = makeCtx({ seed: map('styles1') });
    await on(s, async () => { const a = (await post(ctx, 'design/foundation', { url })).body; assert.equal(a.css.read, true); assert.equal('at' in a.css, false); assert.equal(await ctx.store.get(key), null);
      const b = (await post(ctx, 'design/foundation', { url, keep: true })).body; assert.ok(b.css.at); assert.ok(ctx.store.ends.get(key) > Date.now()); assert.deepEqual(b.foundation, a.foundation);
      const kept = await ctx.store.get(key); await ctx.store.put(key, { ...kept, site: { ...kept.site, vars: { '--kept': '#222' } } }); assert.equal((await post(ctx, 'design/foundation', { url, keep: true })).body.foundation.colours[0].css, '--kept');
      assert.equal((await post(ctx, 'design/foundation', { url })).body.foundation.colours[0].css, '--ink', 'what a request works on is never the day\'s copy'); assert.equal((await post(ctx, 'design/foundation', { url, keep: true, again: true })).body.foundation.colours[0].css, '--ink'); }); });
  test('a read that failed is not kept', async () => {
    const url = 'https://main--styles2--acme.aem.page/'; const ctx = makeCtx({ seed: map('styles2') }); await on(served('styles2', () => true), async () => { assert.equal((await post(ctx, 'design/foundation', { url, keep: true })).body.css.read, false); }); assert.equal(await ctx.store.get(`sitecss:${new URL(url).origin}`), null); });
  test('one stylesheet of them that could not be read: said, and not kept for the day; one the site has not is no miss', async () => {
    for (const [name, status] of [['styles4', 503], ['styles5', 404]]) { const url = `https://main--${name}--acme.aem.page/`; const s = served(name); const ctx = makeCtx({ seed: map(name) }); const real = s.fetch; s.fetch = async (u) => (new URL(String(u)).pathname.startsWith('/blocks/') ? new Response('', { status }) : real(u));
      await on(s, async () => { const { css } = (await post(ctx, 'design/foundation', { url, keep: true })).body; assert.deepEqual([css.read, css.part], [true, status === 503 ? true : undefined]); assert.equal(!!(await ctx.store.get(`sitecss:${new URL(url).origin}`)), status === 404); }); } });
  test('a repository\'s files are read once over two opens: then GitHub is asked for the folder\'s SHA alone', async () => {
    const url = 'https://main--styles3--acme.aem.page/'; const asked = []; const designFetch = async (u, o) => { const q = JSON.parse(o.body).query; asked.push(q.includes('entries') ? 'files' : 'sha'); return { ok: true, status: 200, json: async () => ({ data: { repository: { object: { oid: 'tree1', ...(q.includes('entries') ? { entries: [{ name: 'DESIGN.md', type: 'blob', object: { text: '---\nname: "Acme"\ninks: "{colors.gone}"\n---\n# Acme\n' } }] } : {}) } } } }) }; };
    const ctx = { ...makeCtx({ seed: map('styles3') }), designFetch }; await on(served('styles3'), async () => { for (let i = 0; i < 2; i += 1) { const r = (await post(ctx, 'design/foundation', { url }, { ghToken: 'test_token_not_a_real_one' })).body; assert.match(r.foundation.broken.join('\n'), /\{colors\.gone\} is referenced in DESIGN\.md/); } }); assert.deepEqual(asked, ['sha', 'files', 'sha']);
    // (a pack kept before its files were: read once more, then kept)
    const old = makeCtx({ seed: map('styles3') }); for (const [k, v] of ctx.store.map) if (!k.startsWith('designtexts:')) old.store.map.set(k, v); asked.length = 0; await on(served('styles3'), async () => { for (let i = 0; i < 2; i += 1) await post({ ...old, designFetch }, 'design/foundation', { url }, { ghToken: 'test_token_not_a_real_one' }); }); assert.equal(asked.filter((x) => x === 'files').length, 1); });
});

test('the pull request of a design says where the prompt is without naming a menu', () => {
  const b = designBody({ draft: { name: 'Rounder', version: 2 }, site: { org: 'acme', site: 'web' } }); assert.match(b, /the prompt for that is in Stardust Live, with this design\./); assert.doesNotMatch(b, /menu/); });

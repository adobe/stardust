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
// The redesign project's board (docs/REDESIGN.md, "The board"): the site's page types (decision 17: the design system's context.json, else the
// pages' template, else the site's map grouped by blocks; adjusted into the draft's context.json), every block of the site, and a request in
// the project routed by act or ask to the draft and written into it as a version.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { pageTypesOf, blocksByPage } from '../src/pagetypes.mjs';
import { readInput, decide } from '../src/intake.mjs';
import { readUsage, usageRecordCheck } from '../src/usage.mjs';
import { applyChange } from '../src/draft.mjs';
import { makeCtx, post, wordsOf } from './helpers.mjs';

const WHERE = { hero: ['/', '/about', '/products/a', '/products/b'], cards: ['/', '/products/a', '/products/b', '/news/x'], columns: ['/about'], quote: ['/news/x', '/news/y'] };
const CONTENT = ['/', '/about', '/products/a', '/products/b', '/news/x', '/news/y'].map((path) => ({ path, title: path === '/about' ? 'About us | Acme' : '' }));

describe('page types', () => {
  test('from the site\'s map: pages grouped by the blocks they use, the home page its own, examples the shortest paths', () => {
    assert.deepEqual([...blocksByPage(WHERE).get('/products/a')].sort(), ['cards', 'hero']);
    const { types, from } = pageTypesOf({ site: { where: WHERE, content: CONTENT } }); assert.equal(from, 'blocks');
    assert.deepEqual(types.map((t) => [t.name, t.example, t.pages.length, t.blocks.join('+')]), [['Home', '/', 1, 'cards+hero'], ['Products pages', '/products/a', 2, 'cards+hero'], ['About', '/about', 1, 'columns+hero'], ['X', '/news/x', 1, 'cards+quote'], ['Y', '/news/y', 1, 'quote']]);
  });
  test('the pages\' template first, when the site\'s index has it; the design system\'s own page types before everything', () => {
    const t = pageTypesOf({ site: { where: WHERE, content: CONTENT, templates: { '/news/x': 'article', '/news/y': 'article', '/products/a': 'product', '/': 'home' } } });
    assert.equal(t.from, 'template'); assert.deepEqual(t.types.map((x) => [x.name, x.example, x.pages.length]), [['Article', '/news/x', 2], ['Product', '/products/a', 1], ['Home', '/', 1]]);
    const c = pageTypesOf({ context: { pageTypes: [{ name: 'Landing', example: '/' }, { name: 'Article', example: '/news/x', pages: ['/news/y'] }, { name: 'bad', example: 'x' }] }, site: { where: WHERE } });
    assert.equal(c.from, 'context'); assert.deepEqual(c.types.map((x) => [x.name, x.example, x.pages, x.blocks]), [['Landing', '/', ['/'], ['cards', 'hero']], ['Article', '/news/x', ['/news/x', '/news/y'], ['cards', 'quote']]]);
    assert.deepEqual(pageTypesOf({ context: { pageTypes: { Home: '/' } } }).types[0].example, '/'); assert.equal(pageTypesOf({}).from, 'none');
  });
  test('a page type\'s pages are paths of the site: a file\'s //host/x or /\\host/x is no page, and a type whose example is one is no type', () => {
    const c = pageTypesOf({ context: { pageTypes: [{ name: 'Elsewhere', example: '//other.example/x' }, { name: 'Back', example: '/\\other.example/x' }, { name: 'Article', example: '/news/x', pages: ['/news/y', '//other.example/y', '/news\\z', '/news//w'] }] } });
    assert.deepEqual(c.types.map((t) => [t.name, t.example, t.pages]), [['Article', '/news/x', ['/news/x', '/news/y', '/news//w']]]);
    const t = pageTypesOf({ site: { where: {}, content: [{ path: '//other.example/a' }, { path: '/a' }], templates: { '//other.example/a': 'post', '/a': 'post' } } }); assert.deepEqual(t.types.flatMap((x) => x.pages), ['/a']); });
  test('the site\'s index\'s template column kept in the site\'s map, from the server\'s read and the browser\'s', async () => {
    const get = async (u) => (u.endsWith('/query-index.json?limit=500') ? new Response(JSON.stringify({ data: [{ path: '/', template: 'home' }, { path: '/a', template: '' }] })) : new Response('<div><div class="hero"><div><div>x</div></div></div></div>'));
    const r = await readUsage({ origin: 'https://main--web--acme.aem.page', fetch: get }); assert.deepEqual(r.templates, { '/': 'home' });
    assert.deepEqual(usageRecordCheck({ usage: {}, templates: { '/': 'home', bad: 'x', '/b': 3 } }).templates, { '/': 'home' });
  });
  test('the creator\'s page types written into the draft\'s context.json', () => {
    const f = { 'context.json': '{"brand":"Acme"}' }; assert.equal(applyChange(f, {}, { pageTypes: [{ name: 'Home', example: '/' }, { name: 'News', example: '/news/x' }] }).said, 'the page types: Home, News');
    assert.deepEqual(JSON.parse(f['context.json']), { brand: 'Acme', pageTypes: [{ name: 'Home', example: '/' }, { name: 'News', example: '/news/x' }] }); assert.match(applyChange(f, {}, { pageTypes: [] }).error, /page types/);
  });
});

describe('a request in the project', () => {
  test('act or ask: on the project\'s board, for the draft; the design system named on a page, for the open project (else this page first)', () => {
    const d = (text, scope) => decide(readInput({ text, refs: [] }), scope, { base: '/' });
    assert.deepEqual([d('warmer palette', { where: 'board-system', project: 'ds_abcdef12' }).act.output, d('warmer palette', { where: 'board-system', project: 'ds_abcdef12' }).act.draft], ['design-system', 'ds_abcdef12']);
    assert.notEqual(d('what could be better on this page', { where: 'board-system' }).act.output, 'define', 'no define stage on the project\'s board');
    const open = d('make the brand red deeper on every page', { where: 'page', project: 'ds_abcdef12' }).act; assert.deepEqual([open.output, open.draft], ['design-system', 'ds_abcdef12']); assert.match(open.assumed[0], /redesign you have open/);
    const none = d('make the brand red deeper on every page', { where: 'page' }).act; assert.equal(none.draft, undefined); assert.match(none.assumed[0], /made on this page first/);
  });
  const FILES = { 'DESIGN.md': '# Acme\n\n## Colors\n\nInk and red.\n', 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', brand: { $value: '#c00000' } } }) };
  const URL = 'https://main--web--acme.aem.page/about';
  test('one model call answers the changes; written as a version, with the draft as its brief; a question changes nothing', async () => {
    const calls = []; let answer = { say: 'A deeper red, and flat cards as a rule.', changes: [{ token: 'color.brand', value: '#a30000' }, { rule: 'Cards are flat' }] };
    const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: JSON.stringify(answer) }] }; } } }; const ctx = makeCtx({ llm });
    await post(ctx, 'design/upload', { url: URL, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id;
    const r = (await post(ctx, 'design/draft/ask', { url: URL, id, text: 'a deeper red; cards are flat' })).body;
    assert.deepEqual([r.changed, r.draft.version], [true, 2]); assert.equal(r.say, "A deeper red, and flat cards as a rule. The site's stylesheets could not be read here, so only the draft's tokens and rules changed: what the site's CSS writes itself stays."); // (a made-up site serves none) assert.match(r.cssText, /--color-brand: #a30000/); assert.match(r.files['DESIGN.md'], /- Cards are flat/);
    assert.match(wordsOf(calls[0].messages[0].content), /color\.brand \(color, --color-brand\): #c00000[\s\S]*The designer asks:\na deeper red; cards are flat/);
    answer = { say: 'Which red: the buttons\' or the headings\'?', changes: [] }; const q = (await post(ctx, 'design/draft/ask', { url: URL, id, text: 'change the red' })).body; assert.deepEqual([q.changed, q.draft.version], [false, 2]);
    answer = { say: 'x', changes: [{ token: 'nope.x', value: '1' }] }; const bad = (await post(ctx, 'design/draft/ask', { url: URL, id, text: 'x' })).body; assert.match(bad.say, /could not be written: there is no token nope\.x/);
    assert.equal((await post(ctx, 'design/draft/ask', { url: URL, id, text: '' })).status, 400); assert.equal((await post(makeCtx({}), 'design/draft/ask', { url: URL, id, text: 'x' })).status, 503);
  });
  test('the board\'s elements: the page types and the site\'s blocks, from its map and the draft\'s contracts', async () => {
    const ctx = makeCtx({ seed: { 'blockusage2:acme/web': { usage: { hero: { total: 4 } }, where: WHERE, content: CONTENT, at: new Date().toISOString() } } });
    await post(ctx, 'design/upload', { url: URL, files: { ...FILES, 'components/teaser.json': '{"name":"teaser"}' } }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id;
    const b = (await post(ctx, 'design/draft/board', { url: URL, id })).body; assert.equal(b.pageTypesFrom, 'blocks'); assert.equal(b.pageTypes[0].name, 'Home');
    assert.deepEqual(b.blocks.map((x) => [x.name, x.design, x.where.length]), [['cards', false, 4], ['columns', false, 1], ['hero', false, 4], ['quote', false, 2], ['teaser', true, 0]]);
    await post(ctx, 'design/draft/change', { url: URL, id, changes: [{ pageTypes: [{ name: 'Landing', example: '/' }] }] });
    assert.deepEqual((await post(ctx, 'design/draft/board', { url: URL, id })).body.pageTypes.map((t) => [t.name, t.from]), [['Landing', 'context']]);
  });
});

// The site as found (the new interface, NEXT.md step 9): the page types and the blocks with no draft, from the map as kept
describe('design/site: the site read with no draft', () => {
  const FILES = { 'DESIGN.md': '---\nname: "Acme <b>web</b>"\n---\n# Acme\n\n## Colors\n\nInk and red.\n', 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', brand: { $value: '#c00000' } } }), 'components/teaser.json': '{"name":"teaser","title":"Teaser <i>card</i>"}' };
  const URL = 'https://main--web--acme.aem.page/about'; const MAP = (more = {}) => ({ usage: { hero: { total: 4 }, cards: { total: 4 }, metadata: { total: 9 } }, where: WHERE, content: CONTENT, pages: 8, at: new Date().toISOString(), ...more });
  const noFetch = async (run) => { const real = globalThis.fetch; let asked = 0; globalThis.fetch = async () => { asked += 1; return new Response('', { status: 404 }); }; try { await run(); } finally { globalThis.fetch = real; } return asked; };
  test('page types from the map grouped by blocks, with no draft; the blocks as design/blocks lists them; what design/state says; nothing read, nothing stored', async () => {
    const ctx = makeCtx({ seed: { 'blockusage2:acme/web': MAP() } }); await post(ctx, 'design/upload', { url: URL, files: FILES }); const first = ctx.store.puts.length;
    let s; const asked = await noFetch(async () => { await post(ctx, 'design/site', { url: URL }); const before = ctx.store.puts.length; s = (await post(ctx, 'design/site', { url: URL })).body; assert.deepEqual(ctx.store.puts.slice(before), [], 'asked again, nothing is stored'); });
    assert.equal(asked, 0, 'no page of the site is read for it'); assert.deepEqual(ctx.store.puts.slice(first).map((k) => k.split(':')[0]).filter((k) => k !== 'siteguard').sort(), ['design', 'designtexts'], 'the first read of a design system keeps it parsed and as written, as every read of it does: nothing else'); assert.deepEqual((await post(ctx, 'design/drafts', { url: URL })).body.drafts, [], 'and no draft was needed, or made');
    assert.deepEqual([s.site, s.state, s.from, s.tokens, s.contracts, s.mapped, s.pageTypesFrom], ['acme/web', 'read', 'upload', 1, 1, true, 'blocks']); assert.equal(s.upload.files, 3); assert.equal(typeof s.sha, 'string');
    assert.deepEqual(s.pageTypes.map((t) => [t.name, t.example, t.pages.length, t.blocks.join('+'), t.from]), [['Home', '/', 1, 'cards+hero', 'blocks'], ['Products pages', '/products/a', 2, 'cards+hero', 'blocks'], ['About', '/about', 1, 'columns+hero', 'blocks'], ['X', '/news/x', 1, 'cards+quote', 'blocks'], ['Y', '/news/y', 1, 'quote', 'blocks']]);
    assert.deepEqual(s.blocks.map((x) => [x.name, x.design, x.where.length]), [['cards', false, 4], ['hero', false, 4], ['teaser', true, 0]], 'the blocks the pages use and the design system\'s, the metadata left out');
    assert.deepEqual((await post(ctx, 'design/blocks', { url: URL })).body.blocks.map((x) => [x.name, x.design, x.where]), s.blocks.map((x) => [x.name, x.design, x.where]));
    const st = (await post(ctx, 'design/state', { url: URL })).body; assert.deepEqual([s.state, s.from, s.sha, s.tokens, s.contracts, s.upload], [st.state, st.from, st.sha, st.tokens, st.contracts, st.upload]);
    assert.deepEqual({ ...s.pages, at: null }, { read: 6, known: 6, from: 'map', whole: false, typed: 6, at: null, fresh: true }, 'no index was kept: the pages are the map\'s own, and the map is not called whole');
    assert.deepEqual([s.name, s.blocks[2].title], ['Acme web', 'Teaser card'], 'what a card draws is plain text'); });
  test('page types from the design system\'s context when it gives example pages, from the pages\' templates when the map has them', async () => {
    const ctx = makeCtx({ seed: { 'blockusage2:acme/web': MAP({ templates: { '/news/x': 'article', '/news/y': 'article', '/products/a': 'product', '/': 'home' } }) } });
    const t = (await post(ctx, 'design/site', { url: URL })).body; assert.deepEqual([t.state, t.pageTypesFrom, t.tokens, t.upload], ['no-source', 'template', 0, null], 'with no design system at all the site is still read');
    assert.deepEqual(t.pageTypes.map((x) => [x.name, x.example, x.pages.length]), [['Article', '/news/x', 2], ['Product', '/products/a', 1], ['Home', '/', 1]]); assert.equal(t.pages.typed, 4, 'four of the six pages read are in a page type');
    // (a context as real design folders write it, names and no example page, is not taken: the next source answers)
    await post(ctx, 'design/upload', { url: URL, files: { ...FILES, 'context.json': JSON.stringify({ pageTypes: [{ name: 'Landing' }, { name: 'Article', description: 'A story' }] }) } }); assert.equal((await post(ctx, 'design/site', { url: URL })).body.pageTypesFrom, 'template');
    await post(ctx, 'design/upload', { url: URL, files: { ...FILES, 'context.json': JSON.stringify({ pageTypes: [{ name: 'Landing', example: '/' }, { name: 'Story <script>x</script>', example: '/news/x', pages: ['/news/y'] }] }) } });
    const c = (await post(ctx, 'design/site', { url: URL })).body; assert.equal(c.pageTypesFrom, 'context'); assert.deepEqual(c.pageTypes.map((x) => [x.name, x.example, x.pages, x.blocks, x.from]), [['Landing', '/', ['/'], ['cards', 'hero'], 'context'], ['Story x', '/news/x', ['/news/x', '/news/y'], ['cards', 'quote'], 'context']]); });
  test('the index kept beside the map says what is known and whether the map is whole; a map older than a day is said', async () => {
    // (the index as the server's own read keeps it: of the same read as the map, their times equal, and closed: it names every page)
    const rows = CONTENT.map((c) => ({ path: c.path, title: '' })); const at = new Date().toISOString(); const ctx = makeCtx({ seed: { 'blockusage2:acme/web': MAP({ at }), 'siteindex:acme/web': { rows, from: 'index', cut: false, at, closed: true } } });
    assert.deepEqual({ ...(await post(ctx, 'design/site', { url: URL })).body.pages, at: 0 }, { read: 6, known: 6, from: 'index', whole: true, typed: 6, at: 0, fresh: true });
    // (an index that does not say it is closed, a browser's or an overlay's, or one of another read than the map's: the same rows, not whole)
    await ctx.store.put('siteindex:acme/web', { rows, from: 'index', cut: false, at }); assert.deepEqual({ ...(await post(ctx, 'design/site', { url: URL })).body.pages, at: 0 }, { read: 6, known: 6, from: 'index', whole: false, typed: 6, at: 0, fresh: true });
    await ctx.store.put('siteindex:acme/web', { rows, from: 'index', cut: false, at: new Date(Date.now() - 5000).toISOString(), closed: true }); assert.equal((await post(ctx, 'design/site', { url: URL })).body.pages.whole, false);
    await ctx.store.put('siteindex:acme/web', { rows: [...rows, { path: '/far', title: 'Far' }], from: 'index', cut: false }); const more = (await post(ctx, 'design/site', { url: URL })).body.pages; assert.deepEqual([more.read, more.known, more.whole], [6, 7, false]);
    await ctx.store.put('siteindex:acme/web', { rows, from: 'sitemap', cut: true }); const cut = (await post(ctx, 'design/site', { url: URL })).body.pages; assert.deepEqual([cut.whole, cut.cut, cut.from], [false, true, 'sitemap']);
    await ctx.store.put('blockusage2:acme/web', MAP({ at: new Date(Date.now() - 2 * 86400e3).toISOString() })); const old = (await post(ctx, 'design/site', { url: URL })).body; assert.deepEqual([old.mapped, old.pages.fresh, old.pageTypes.length], [true, false, 5], 'what is kept is still given'); });
  test('no map kept: no page types, the design system\'s blocks on no page, and the site is not read; another host is refused as design/foundation refuses it', async () => {
    const ctx = makeCtx({}); await post(ctx, 'design/upload', { url: URL, files: FILES }); let s; const asked = await noFetch(async () => { s = (await post(ctx, 'design/site', { url: URL })).body; }); assert.equal(asked, 0);
    assert.deepEqual([s.mapped, s.pageTypes, s.pageTypesFrom, s.blocks.map((b) => [b.name, b.where])], [false, [], 'none', [['teaser', []]]]); assert.deepEqual(s.pages, { read: 0, known: 0, from: null, whole: false, typed: 0, at: null, fresh: false });
    const no = await post(ctx, 'design/site', { url: 'https://www.example.com/' }); assert.deepEqual([no.status, no.body.error], [400, 'A design system is read for an Edge Delivery site: this page is not on one.']);
    assert.equal((await post(ctx, 'design/site', { url: URL, id: 'site' })).body.site, 'acme/web', 'an id is not read: this is the site as found'); });
});


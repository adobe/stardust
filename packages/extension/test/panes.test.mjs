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
// What passes between the panes of a split view (panes.js): a message only as the few things it can be, its fields read as numbers, short
// texts and names of the server's own files; between two sites only what the pair the background made needs, each way; and a redesign's
// draft only when the server names it for the page.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as panes from '../panes.js';

const { shape, pass, wallType, createDrafts, TYPES } = panes;

const A = 'eds:acme/web'; const B = 'eds:other/shop';
const BUILD = { type: 'build', info: { ask: 'Bolder', ms: 1200.5, blocks: 9, keepChrome: true, quick: { name: 'The Tailfin Cut', skel: 2000, hold: 1000, scroll: 0, base: '/cases/home/', player: 'designs/ui.js', img: 'designs/tailfin.jpg', gen: 'designs/tailfin.gen.json' } } };
const DESIGNS = { type: 'designs', st: { kind: 'designs', title: 'More', base: '/cases/home/', skel: 2000, hold: 1000, scroll: 0, done: 'x',
  designs: [{ id: 'tailfin', name: 'The Tailfin Cut', line: 'A 14° edge', img: 'designs/tailfin.jpg', gen: 'designs/tailfin.gen.json', h: 4773, built: true }, { id: 'slip', name: 'The Slipstream', line: 'Veils', img: 'designs/slip.jpg', proto: 'designs/proto/slip/index.html' }],
  thumbs: [{ id: 'board', name: 'The Board', line: 'Rows', img: 'designs/board.jpg', thumb: true }] } };

describe('a message between panes, as the only thing it can be', () => {
  test('the run\'s own messages pass with their own fields, and nothing else of what was sent', () => {
    assert.deepEqual(shape(BUILD), { type: 'build', info: { ask: 'Bolder', ms: 1200.5, blocks: 9, keepChrome: true, quick: { name: 'The Tailfin Cut', skel: 2000, hold: 1000, scroll: 0, base: '/cases/home/', img: 'designs/tailfin.jpg', gen: 'designs/tailfin.gen.json' } } });
    assert.deepEqual(shape(DESIGNS), { type: 'designs', st: { base: '/cases/home/', skel: 2000, hold: 1000, scroll: 0,
      designs: [{ id: 'tailfin', img: 'designs/tailfin.jpg', gen: 'designs/tailfin.gen.json', name: 'The Tailfin Cut', line: 'A 14° edge', built: true }, { id: 'slip', img: 'designs/slip.jpg', gen: null, name: 'The Slipstream', line: 'Veils', proto: 'designs/proto/slip/index.html' }],
      thumbs: [{ id: 'board', img: 'designs/board.jpg', gen: null, name: 'The Board', line: 'Rows' }] } });
    assert.deepEqual(shape({ type: 'hello', keys: [], extra: '<b>' }), { type: 'hello', keys: [] });
    assert.deepEqual(shape({ type: 'scroll', a: '^', b: 'Pricing', t: 0.4, to: 'https://x' }), { type: 'scroll', a: '^', b: 'Pricing', t: 0.4 });
    assert.deepEqual(shape({ type: 'unit', k: 2, n: 8, s: 'now' }), { type: 'unit', k: 2, n: 8, s: 'now' });
    assert.deepEqual(shape({ type: 'dsat', i: 1, s: 'gen' }), { type: 'dsat', i: 1, s: 'gen' });
    assert.deepEqual(shape({ type: 'fin', total: 61234.5 }), { type: 'fin', total: 61234.5 });
    assert.deepEqual(shape({ type: 'ref-alias', from: 'rf_a1', to: 'rf_b2' }), { type: 'ref-alias', from: 'rf_a1', to: 'rf_b2' });
    for (const t of ['done', 'dschoose', 'picked']) assert.deepEqual(shape({ type: t, html: '<img>' }), { type: t }); });
  test('anything that is not one of them is nothing', () => {
    for (const m of [null, 'build', 42, [], {}, { type: 7 }, { type: 'wall-apply', patch: { ops: [] } }, { type: 'wall-remove', id: 'p1' }, { type: 'wall-sync' }, { type: 'gone' }, { type: 'toString' }, { type: '__proto__' }, { type: 'navigate', to: 'https://x' }]) assert.equal(shape(m), null, JSON.stringify(m));
    assert.ok(!TYPES.some((t) => /^wall-/.test(t))); });
  test('a file is one of the server\'s own, under its base: never another host, a scheme, or a way up', () => {
    for (const base of ['//evil.example/', '@evil.example/', '.evil.example/', 'https://evil.example/', '/cases/../', '/cases//x/', '/cases/home', 'cases/home/', '/a b/', '/x/?y=/', '/x/#/', 42, null]) {
      assert.equal(shape({ ...BUILD, info: { ...BUILD.info, quick: { ...BUILD.info.quick, base } } }).info.quick, null, `build ${base}`);
      assert.equal(shape({ ...DESIGNS, st: { ...DESIGNS.st, base } }), null, `designs ${base}`); }
    for (const img of ['https://evil.example/x.png', '//evil.example/x.png', '../x.png', 'a/../x.png', '/x.png', 'x.png?y', 'x png', '.hidden', '', 7]) {
      assert.equal(shape({ ...BUILD, info: { ...BUILD.info, quick: { ...BUILD.info.quick, img } } }).info.quick, null, `img ${img}`);
      assert.equal(shape({ ...DESIGNS, st: { ...DESIGNS.st, designs: [{ id: 'a', img }] } }), null, `a design's img ${img}`); }
    const s = shape({ ...DESIGNS, st: { ...DESIGNS.st, designs: [{ id: 'a', img: 'a.jpg', gen: 'https://evil.example/g.json', proto: 'javascript:alert(1)', name: 7, line: ['x'] }, { id: '<b>', img: 'b.jpg' }, 'x', null] } });
    assert.deepEqual(s.st.designs, [{ id: 'a', img: 'a.jpg', gen: null, name: '', line: '' }], 'a file it cannot be is left out; a design without an id is no design'); });
  test('texts are cut, numbers kept in their range, lists bounded', () => {
    const b = shape({ type: 'build', info: { ask: 'x'.repeat(5000), ms: 1e12, blocks: -4, keepChrome: 'yes', quick: { base: '/c/', img: 'a.jpg', name: 'n'.repeat(500), skel: 1e9, hold: 'long', scroll: -1 } } });
    assert.equal(b.info.ask.length, 600); assert.equal(b.info.ms, 3600e3); assert.equal(b.info.blocks, 0); assert.equal(b.info.keepChrome, false); assert.deepEqual({ ...b.info.quick, name: b.info.quick.name.length }, { name: 80, skel: 60000, hold: 0, scroll: 0, base: '/c/', img: 'a.jpg', gen: null });
    assert.deepEqual(shape({ type: 'build' }).info, { ask: '', ms: 0, blocks: 0, keepChrome: false, quick: null });
    const k = shape({ type: 'keys', keys: [...Array(900).fill('h'.repeat(100)), 7, { toString: () => 'x' }] }); assert.equal(k.keys.length, 400); assert.ok(k.keys.every((x) => x.length === 48));
    assert.deepEqual(shape({ type: 'keys', keys: 'not a list' }), { type: 'keys', keys: [] });
    assert.equal(shape({ type: 'fin', total: '<script>' }).total, 0); assert.equal(shape({ type: 'scroll', a: 'x', b: 'y', t: 7 }).t, 1); assert.equal(shape({ type: 'scroll', a: 1, b: 'y', t: 0 }), null);
    assert.equal(shape({ type: 'unit', k: 1, n: 2, s: 'ok" onmouseover="x' }), null); assert.equal(shape({ type: 'dsat', i: 0, s: 'on' }), null);
    assert.equal(shape({ type: 'ref-alias', from: 'rf_a1', to: { id: 1 } }), null); assert.equal(shape({ type: 'ref-alias', from: 'a b', to: 'c' }), null);
    assert.equal(shape({ ...DESIGNS, st: { ...DESIGNS.st, designs: Array(100).fill(DESIGNS.st.designs[0]) } }).st.designs.length, 24); });
});

describe('which pane may send the other what', () => {
  const draft = (role) => ({ with: 2, kind: 'draft', role, site: role === 'origin' ? A : B, other: role === 'origin' ? B : A });
  const model = (role) => ({ with: 2, kind: 'model', role, site: role === 'page' ? A : B, other: role === 'page' ? B : A });
  test('two panes of one site: any of the run\'s messages', () => { for (const t of TYPES) { const m = t === 'build' ? BUILD : t === 'designs' ? DESIGNS : t === 'scroll' ? { type: t, a: 'x', b: 'y', t: 0 } : t === 'unit' ? { type: t, k: 0, n: 1, s: 'ok' } : t === 'dsat' ? { type: t, i: 0, s: 'ok' } : t === 'ref-alias' ? { type: t, from: 'a', to: 'b' } : { type: t };
    assert.equal(pass(m, { from: A, to: A })?.type, t, t); } });
  test('two sites the background did not pair: nothing, either way', () => { for (const m of [BUILD, DESIGNS, { type: 'hello', keys: [] }, { type: 'keys', keys: ['Pricing'] }, { type: 'scroll', a: 'x', b: 'y', t: 0 }, { type: 'ref-alias', from: 'a', to: 'b' }, { type: 'fin', total: 1 }])
    { assert.equal(pass(m, { from: A, to: B }), null, m.type); assert.equal(pass(m, { from: B, to: A, pair: null }), null); } });
  test('a page and its draft: the page sends the build, the designs, the end, its headings and its scroll; the draft its steps', () => {
    const toDraft = ['build', 'fin', 'designs', 'keys', 'scroll']; const toPage = ['hello', 'keys', 'unit', 'done', 'dsat', 'dschoose', 'picked', 'scroll'];
    const msg = (t) => (t === 'build' ? BUILD : t === 'designs' ? DESIGNS : t === 'scroll' ? { type: t, a: 'x', b: 'y', t: 0 } : t === 'unit' ? { type: t, k: 0, n: 1, s: 'ok' } : t === 'dsat' ? { type: t, i: 0, s: 'ok' } : t === 'ref-alias' ? { type: t, from: 'a', to: 'b' } : { type: t });
    for (const t of TYPES) { assert.equal(!!pass(msg(t), { from: A, to: B, pair: draft('origin') }), toDraft.includes(t), `the page → the draft: ${t}`); assert.equal(!!pass(msg(t), { from: B, to: A, pair: draft('draft') }), toPage.includes(t), `the draft → the page: ${t}`); } });
  test('a page and a reference: only the reference\'s word that a saved part was on the board already', () => {
    assert.deepEqual(pass({ type: 'ref-alias', from: 'a', to: 'b' }, { from: B, to: A, pair: model('model') }), { type: 'ref-alias', from: 'a', to: 'b' });
    for (const m of [BUILD, DESIGNS, { type: 'hello', keys: [] }, { type: 'keys', keys: ['x'] }, { type: 'scroll', a: 'x', b: 'y', t: 0 }]) assert.equal(pass(m, { from: B, to: A, pair: model('model') }), null, `the reference → the page: ${m.type}`);
    for (const m of [BUILD, { type: 'keys', keys: ['x'] }, { type: 'ref-alias', from: 'a', to: 'b' }]) assert.equal(pass(m, { from: A, to: B, pair: model('page') }), null, `the page → the reference: ${m.type}`); });
  test('a pair is good only for the two sites it was made for', () => {
    assert.equal(pass(BUILD, { from: A, to: 'https://evil.example', pair: draft('origin') }), null, 'the draft\'s pane went elsewhere');
    assert.equal(pass({ type: 'hello', keys: [] }, { from: 'https://evil.example', to: A, pair: draft('draft') }), null, 'the draft\'s pane shows another site');
    assert.equal(pass(BUILD, { from: null, to: B, pair: draft('origin') }), null); assert.equal(pass(BUILD, { from: A, to: null }), null); });
  test('a change to the page passes only between the frames of one tab\'s wall', () => {
    assert.equal(wallType({ type: 'wall-apply', patch: {} }), 'wall-apply'); assert.equal(wallType({ type: 'wall-remove', id: 'p' }), 'wall-remove');
    for (const m of [BUILD, { type: 'wall-sync' }, { type: 'designs' }, null, 'wall-apply']) assert.equal(wallType(m), null); });
});

describe('a wall\'s message, and the frames it goes to', () => {
  // the page under the wall (0) and the frames the wall made, as the background holds them: the page each shows, and that page's site
  const SHOP = 'https://www.example.com'; const fr = (id, url, site = A) => ({ id, url, site });
  const WALL = [fr(0, 'https://main--web--acme.aem.page/products/'), fr(3, 'https://main--web--acme.aem.page/products/'), fr(4, 'https://main--web--acme.aem.page/about'), fr(5, 'https://sl-new--web--acme.aem.live/products/index')];
  const APPLY = (level, from) => ({ type: 'wall-apply', level, patch: { id: 'p1', ops: [] }, ...(from ? { from } : {}) });
  const to = (m, o) => panes.wallTo(m, o);
  test('a change for the site or for a block goes to every other frame of the wall; one for an element to those on the sender\'s page', () => {
    assert.deepEqual(to(APPLY('site'), { from: 0, frames: WALL }), [3, 4, 5]); assert.deepEqual(to(APPLY('block', '/about'), { from: 4, frames: WALL }), [0, 3, 5]);
    assert.deepEqual(to(APPLY('element'), { from: 0, frames: WALL }), [3, 5]); assert.deepEqual(to(APPLY(undefined, '/products/'), { from: 3, frames: WALL }), [0, 5]); assert.deepEqual(to(APPLY('element', '/about'), { from: 4, frames: WALL }), []);
    assert.deepEqual(to({ type: 'wall-remove', id: 'p1', level: 'site' }, { from: 5, frames: WALL }), [0, 3, 4]); });
  test('it goes only to the frames that show the sender\'s site', () => {
    const mixed = [...WALL, fr(6, `${SHOP}/products/`, SHOP), fr(7, `${SHOP}/about`, SHOP)];
    assert.deepEqual(to(APPLY('site'), { from: 0, frames: mixed }), [3, 4, 5]); assert.deepEqual(to(APPLY('element'), { from: 0, frames: mixed }), [3, 5]);
    assert.deepEqual(to(APPLY('site', '/products/'), { from: 6, frames: mixed }), [7]); assert.deepEqual(to(APPLY('element', '/products/'), { from: 6, frames: mixed }), []);
    // the page under the wall on another site than a frame's: nothing either way
    const moved = [fr(0, `${SHOP}/`, SHOP), ...WALL.slice(1)];
    assert.deepEqual(to(APPLY('site'), { from: 0, frames: moved }), []); assert.deepEqual(to(APPLY('site', '/about'), { from: 4, frames: moved }), [3, 5]); });
  test('a frame the wall did not make sends nothing, and a frame held without its site gets nothing', () => {
    assert.deepEqual(to(APPLY('site'), { from: 9, frames: WALL }), []); assert.deepEqual(to(APPLY('site'), { from: 0, frames: [] }), []);
    assert.deepEqual(to(APPLY('site'), { from: 0, frames: [...WALL, fr(8, '', null)] }), [3, 4, 5]); assert.deepEqual(to(APPLY('site'), { from: 8, frames: [...WALL, fr(8, '', null)] }), []); });
  test('only a change applied or taken off is a wall\'s message', () => {
    for (const m of [BUILD, { type: 'wall-sync' }, { type: 'hello', keys: [] }, null]) assert.deepEqual(to(m, { from: 0, frames: WALL }), []); });
});

describe('a redesign\'s draft is the one the server names for the page', () => {
  const PAGE = 'https://www.example.com/pricing.html'; const DRAFT = 'https://main--web--acme.aem.page/pricing'; const API = 'https://api.stardust.example';
  function server({ redesign = null, run = null } = {}) { const calls = [];
    const fetch = async (url, init = {}) => { const u = new URL(url); calls.push({ path: u.pathname, url: u.searchParams.get('url') || JSON.parse(init.body || '{}').url, session: init.headers?.['x-sl-session'] });
      if (u.pathname === '/api/identify') return new Response(JSON.stringify({ page: { id: 'p1', redesign: redesign ? { draftUrl: redesign } : null, run: !!run } }));
      if (u.pathname === '/api/direct/run') return run ? new Response(JSON.stringify({ run: { draftUrl: run, steps: [] } })) : new Response('{}', { status: 404 });
      return new Response('{}', { status: 404 }); };
    // (the session is asked for the server the request goes to, and is that server's)
    return { calls, drafts: createDrafts({ apiBase: async () => API, session: async (api) => (api === API ? { session: 'as_1' } : null), fetch }) }; }
  test('the draft of the page\'s prepared redesign, or of its run, at any of its addresses', async () => {
    let s = server({ redesign: DRAFT }); assert.equal(await s.drafts.isDraftOf(PAGE, `${DRAFT}#sl-reveal=x&sl-run=%5B%5D`), true); assert.equal(await s.drafts.isDraftOf(`${PAGE}#top`, `${DRAFT}.html?x=1#sl-split=%7B%7D`), true);
    assert.deepEqual(s.calls, [{ path: '/api/identify', url: PAGE, session: 'as_1' }], 'asked once for the page, with the session, and kept');
    s = server({ run: `${DRAFT}/` }); assert.equal(await s.drafts.isDraftOf(PAGE, `${DRAFT}#sl-split=%7B%7D`), true); assert.deepEqual(s.calls.map((c) => c.path), ['/api/identify', '/api/direct/run']); });
  test('no other address, whatever it carries', async () => {
    const s = server({ redesign: DRAFT });
    for (const u of ['https://evil.example/pricing#sl-reveal=x', 'https://main--web--acme.aem.page/other#sl-split=%7B%7D', 'https://main--shop--other.aem.page/pricing#sl-reveal=x', 'javascript:alert(1)#sl-reveal=x', 'nonsense']) assert.equal(await s.drafts.isDraftOf(PAGE, u), false, u);
    assert.equal(await server().drafts.isDraftOf(PAGE, `${DRAFT}#sl-reveal=x`), false, 'a page with no redesign prepared'); });
  test('a server that does not answer names no draft', async () => {
    const d = createDrafts({ apiBase: async () => API, session: async () => null, fetch: async () => { throw new Error('down'); } }); assert.equal(await d.isDraftOf(PAGE, `${DRAFT}#sl-reveal=x`), false);
    const none = createDrafts({ apiBase: async () => '', session: async () => null, fetch: async () => { throw new Error('never asked'); } }); assert.equal(await none.isDraftOf(PAGE, DRAFT), false); });
});

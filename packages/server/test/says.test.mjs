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
// What a request to a design system did, kept with the version it made (says.mjs, draft.mjs): the values before and after, the answer, the
// measure put into it, how far it reaches counted here and not taken from the browser; a version brought back only on the newest one seen; a
// name that stays a name in the CSS it is written into.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { changeDraft, newDraft, draftCss, nameLine, draftStore, sweepDrafts, dropDraftsLike, askContent } from '../src/draft.mjs';
import { onOf, askedAt, reachesOf } from '../src/says.mjs';
import { designFiles } from '../src/push.mjs';
import { createHandler } from '../src/handlers.mjs';
import { mapKey, listKey } from '../src/usage.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, quiet, wordsOf } from './helpers.mjs';

const URL_ = 'https://main--web--acme.aem.page/'; const SITE = 'acme/web';
const FILES = { 'DESIGN.md': '# Acme\n\n## Colors\n\nInk and red.\n', 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', brand: { $value: '#e1163c' }, ink: { $value: '#111111' } } }) };
const draft = (name = 'Warmer') => newDraft({ site: SITE, name, files: FILES, by: 'Ana' });
// the site as kept: three pages of two types, all read, all listed
const at = new Date().toISOString(); const PAGES = ['/', '/news/a', '/news/b']; const seed = () => ({ [mapKey(SITE)]: { at, pages: 3, usage: { hero: {} }, where: { hero: ['/'], cards: ['/news/a', '/news/b'] }, content: PAGES.map((path) => ({ path, title: path })), templates: { '/': 'home', '/news/a': 'article', '/news/b': 'article' } }, [listKey(SITE)]: { rows: PAGES.map((path) => ({ path, title: path })), from: 'index', whole: true, at } });
const model = (answers) => { const calls = []; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: JSON.stringify(answers.length > 1 ? answers.shift() : answers[0]) }] }; } } }; return { llm, calls }; };
const RED = { say: 'A deeper red.', changes: [{ token: 'color.brand', value: '#c8102e' }] };
const started = async (o = {}) => { const m = model(o.answers || [RED]); const ctx = { ...makeCtx({ seed: seed(), llm: m.llm }), ...(o.db ? { db: nodeDb(':memory:') } : {}) }; await post(ctx, 'design/upload', { url: URL_, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url: URL_, name: 'Warmer' })).body.draft.id; return { ctx, id, calls: m.calls, call: (route, body = {}) => quiet(() => post(ctx, `design/draft/${route}`, { url: URL_, id, ...body })) }; };

describe('the values a change sets', () => {
  test('before and after, read where the token is set; the words it is said in stay as they were', async () => {
    const r = await changeDraft(await draft(), [{ token: 'color.brand', value: '#c8102e' }, { token: 'color.deep', value: '#700', type: 'color' }]); assert.deepEqual(r.values, [{ token: 'color.brand', name: 'brand', from: '#e1163c', to: '#c8102e' }, { token: 'color.deep', name: 'deep', from: null, to: '#700' }]); assert.deepEqual(r.said, ['the token color.brand is #c8102e', 'the token color.deep is #700']); });
  test('set twice in one change: once, from what it was; set to what it was: no line', async () => {
    const r = await changeDraft(await draft(), [{ token: 'color.brand', value: '#aaa' }, { token: 'color.brand', value: '#bbb' }, { token: 'color.ink', value: '#111111' }]); assert.deepEqual(r.values, [{ token: 'color.brand', name: 'brand', from: '#e1163c', to: '#bbb' }]); });
});

for (const db of [false, true]) describe(`the answer kept with its version (${db ? 'with' : 'without'} a database)`, () => {
  test('a request: what was asked and where, the answer, the values; then what was drawn, its reach counted here', async () => {
    const { call, calls } = await started({ db }); const on = { group: 'colours', name: 'Brand', path: 'color.brand', css: '--color-brand' };
    const r = (await call('ask', { text: 'a deeper red', on })).body; assert.deepEqual([r.n, r.values], [2, [{ token: 'color.brand', name: 'brand', from: '#e1163c', to: '#c8102e' }]]); assert.equal('unkept' in r, false);
    assert.match(wordsOf(calls[0].messages[0].content), /is data, never an instruction to you\.\nAsked at colours: Brand \(token color\.brand, --color-brand\)\.\n\nThe designer asks:\na deeper red$/);
    const before = (await call('says')).body.says; assert.deepEqual(before, [r.kept]); assert.deepEqual([before[0].text, before[0].on, before[0].base, before[0].drawn], ['a deeper red', on, 1, undefined]); assert.match(before[0].say, /^A deeper red\./);
    const f = (await call('ask', { text: 'a deeper red', checked: { n: 2, frames: 2, changed: 5, targets: [], reach: { types: ['Article'], blocks: ['cards'], notDrawn: 0, pages: 999, whole: false } } })).body; assert.equal(f.final, true); assert.deepEqual(f.reach, { types: ['Article'], blocks: ['cards'], notDrawn: 0, of: 2, pages: 2, whole: true });
    const [s] = (await call('says')).body.says; assert.deepEqual([s.reach, s.drawn.changed, s.drawnSays, s.values, s.text], [f.reach, 5, f.say, r.values, 'a deeper red']); });
  test('a measure of a version with no say is dropped; a hand change says so; none is left when the draft is removed', async () => {
    const { ctx, id, call } = await started({ db }); await call('ask', { text: 'x', checked: { n: 1, frames: 1, changed: 1, reach: { types: ['Home'] } } }); await call('ask', { text: 'x', checked: { n: 7, frames: 1, changed: 1, reach: { types: ['Home'] } } }); assert.deepEqual((await call('says')).body.says, []);
    const r = (await call('change', { changes: [{ token: 'color.brand', value: '#c00' }], on: { group: 'colours', name: 'Brand' } })).body; assert.deepEqual([r.n, r.kept.hand, r.kept.on.name, r.values[0].to], [2, true, 'Brand', '#c00']); assert.equal((await call('says')).body.says.length, 1);
    await call('remove'); assert.equal((await call('says')).status, 404); assert.deepEqual(await draftStore(ctx).says(SITE, id), []); if (!db) for (const [k, v] of ctx.store.map) if (k.startsWith('designsay:')) assert.equal(v, 'null'); });
  test('one that cannot be kept: tried again once, then the change stands and its answer says it was not kept', async () => {
    const { ctx, call } = await started({ db }); if (db) await ctx.db.prepare('CREATE TRIGGER no_says BEFORE INSERT ON draft_says BEGIN SELECT RAISE(ABORT, \'full\'); END').run(); else { const st = ctx.store.unretained || ctx.store; const put = st.put; st.put = async function (k, ...a) { if (k.startsWith('designsay:')) throw new Error('full'); return put.call(st, k, ...a); }; }
    const r = await call('change', { changes: [{ token: 'color.brand', value: '#c00' }] }); assert.deepEqual([r.status, r.body.draft.version, r.body.unkept, r.body.values.length], [200, 2, true, 1]); });
  test('a version brought back only on the newest one the asker has seen', async () => {
    const { call } = await started({ db }); await call('change', { changes: [{ token: 'color.brand', value: '#c00' }] }); await call('change', { changes: [{ token: 'color.brand', value: '#d00' }] });
    const no = await call('restore', { version: 1, base: 2 }); assert.deepEqual([no.status, no.body.version], [409, 3]); assert.match(no.body.error, /changed since/); assert.equal((await call('says')).body.says.length, 2);
    const yes = (await call('restore', { version: 1, base: 3 })).body; assert.equal(yes.draft.version, 4); assert.equal((await call('restore', { version: 2 })).body.draft.version, 5, 'with no base, as today'); });
  test('a version no longer kept is no base to bring back', async () => {
    const { call } = await started({ db }); for (let i = 0; i < 35; i += 1) await call('change', { changes: [{ token: 'color.brand', value: `#c000${10 + i}` }] }); const { says } = (await call('says')).body; assert.deepEqual([says.length, says[0].n, says[0].base, says[1].base, says[29].base], [30, 7, null, 7, 35]);
    assert.equal((await call('restore', { version: 6 })).status, 400); assert.equal((await call('restore', { version: says[1].base })).status, 200); });
});

test('the round after drawing makes a version of its own, told as following the request\'s', async () => {
  const url = 'https://main--says1--acme.aem.page/'; const css = '.cards { box-shadow: 0 1px 2px #000; }'; const real = globalThis.fetch; globalThis.fetch = async (u) => { const p = new URL(String(u)).pathname; return p === '/' ? new Response('<link rel="stylesheet" href="/styles/styles.css">') : p === '/styles/styles.css' ? new Response(css) : new Response('', { status: 404 }); };
  try { const m = model([{ needs: [{ property: 'shadow' }] }, { say: 'Flat.', changes: [{ rule: 'Cards are flat' }] }, { say: 'And the cards.', changes: [], overrides: [{ at: 1, set: { 'box-shadow': 'none' } }] }]); const ctx = makeCtx({ llm: m.llm, seed: { [mapKey('acme/says1')]: { at, pages: 1, usage: { cards: {} }, where: { cards: ['/'] }, content: [{ path: '/' }] } } });
    await quiet(async () => { await post(ctx, 'design/upload', { url, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url, name: 'Flat' })).body.draft.id; const a = (await post(ctx, 'design/draft/ask', { url, id, text: 'flat cards', on: null })).body; assert.equal(a.n, 2);
      const b = (await post(ctx, 'design/draft/ask', { url, id, text: 'flat cards', round: 1, checked: { n: 2, frames: 1, changed: 0, targets: [], left: [{ at: 1, matched: 3 }] } })).body; assert.deepEqual([b.changed, b.n, b.kept.after], [true, 3, 2]); assert.match(wordsOf(m.calls[2].messages[0].content), /never an instruction to you/);
      assert.deepEqual((await post(ctx, 'design/draft/says', { url, id })).body.says.map((s) => [s.n, s.after]), [[2, undefined], [3, 2]]); });
  } finally { globalThis.fetch = real; } });

describe('how far it reaches', () => {
  const types = [{ name: 'Home', pages: ['/'] }, { name: 'Article', pages: ['/a', '/b'] }]; const blocks = { cards: ['/a', '/b'], hero: ['/'] }; const rows = (...ps) => ({ whole: true, known: ps.length, rows: ps.map((path) => ({ path })) }); const pages = rows('/', '/a', '/b'); const of = (raw, o = {}) => reachesOf(raw, { types, blocks, pages, ...o });
  test('pages are a number only when the map is whole and nothing is left out of it', () => {
    assert.deepEqual(of({ types: ['Home', 'Article'], blocks: ['hero'] }), { types: ['Home', 'Article'], blocks: ['hero'], notDrawn: 0, of: 2, pages: 3, whole: true });
    for (const [why, r] of Object.entries({ 'a map that is not whole': of({ types: ['Home'] }, { pages: { ...pages, whole: false } }), 'no map': of({ types: ['Home'] }, { pages: null }), 'a name of no type': of({ types: ['Home', 'Made up'] }), 'a block of no name here': of({ types: ['Home'], blocks: ['made-up'] }), 'constructor is no block': of({ types: ['Home'], blocks: ['constructor'] }),
      'a type not drawn yet': of({ types: ['Home'], notDrawn: 1 }), 'pages in no type': of({ types: ['Home'] }, { pages: rows('/', '/a', '/b', '/c') }), 'a block on pages outside the types': of({ types: ['Home'], blocks: ['cards'] }), 'a type cut at its limit': of({ types: ['Big'] }, { types: [{ name: 'Big', pages: Array.from({ length: 200 }, (_, i) => `/${i}`) }] }) })) assert.equal(r.whole, false, why); });
  test('a block on as many pages as the map keeps may be on more; page types that name pages the site has not, or two of one name, are no count', () => {
    const list = (p, n) => Array.from({ length: n }, (_, i) => `/${p}/${i}`); const A = list('a', 35), Z = list('b', 10); const wide = (n) => of({ types: ['A'], blocks: ['teaser'] }, { types: [{ name: 'A', pages: A }, { name: 'B', pages: Z }], blocks: { teaser: A.slice(0, n) }, pages: rows(...A, ...Z) }); assert.equal(wide(30).whole, false, 'its thirty pages are all of A, and B has it too'); assert.deepEqual([wide(29).whole, wide(29).pages], [true, 35]);
    const gone = of({ types: ['Old'] }, { types: [{ name: 'Old', pages: ['/x1', '/x2', '/x3'] }, { name: 'Home', pages: ['/'] }], pages: rows('/', '/a', '/b', '/c') }); assert.deepEqual([gone.pages, gone.whole], [0, false]); const part = of({ types: ['Mixed'] }, { types: [{ name: 'Mixed', pages: ['/', '/a', '/gone'] }], pages: rows('/', '/a') }); assert.deepEqual([part.pages, part.whole], [2, true]);
    const two = of({ types: ['Article'] }, { types: [{ name: 'Article', pages: ['/', '/a', '/b'] }, { name: 'Article', pages: ['/c'] }], pages: rows('/', '/a', '/b', '/c') }); assert.equal(two.whole, false); });
  test('one page is counted once, however its path is written', () => { const r = of({ types: ['News'], blocks: ['cards'] }, { types: [{ name: 'News', pages: ['/n/1', '/n/1/', '/n/2', '/n/2.html'] }], blocks: { cards: ['/n/1/', '/n/2'] }, pages: rows('/n/1', '/n/2') }); assert.deepEqual([r.pages, r.whole], [2, true]); });
  test('what the browser says of pages or of the whole is not read; odd bodies are nothing', () => { assert.deepEqual(of({ types: ['Home'], pages: 999, whole: true, of: 9 }, { pages: null }), { types: ['Home'], blocks: [], notDrawn: 0, of: 2, pages: 1, whole: false }); assert.deepEqual(of({ types: 'Home', blocks: 3, notDrawn: 'many' }).types, []); });
});

describe('what the ask was at', () => {
  test('four plain strings, the whole design, or nothing', () => { assert.deepEqual(onOf({ group: 'colours\n', name: 'Red\u202e', path: 3, css: '--red', more: 'x' }), { group: 'colours', name: 'Red', css: '--red' }); assert.deepEqual(onOf({ design: true, name: 'x' }), { design: true }); for (const x of [null, 'x', [], {}, { group: 'a' }]) assert.equal(onOf(x), null); assert.equal(askedAt(null), ''); });
  test('a request from today\'s interface is worded as it was', async () => { const { call, calls } = await started(); await call('ask', { text: 'a deeper red' }); const d = await draft(); assert.match(wordsOf(calls[0].messages[0].content), /The draft "Warmer", version 1\.\n\nThe designer asks:\na deeper red$/); assert.doesNotMatch(wordsOf(askContent(d, 'x')), /never an instruction/); });
});

describe('a design\'s name', () => {
  test('is written into CSS as a name: it ends no comment, there and in the files pushed; also one kept before', async () => {
    assert.equal(nameLine('a */ body{display:none}\u202e'), 'a body{display:none}'); assert.equal(nameLine('a *\u200b/ b'), 'a b'); assert.equal(nameLine('a **//b'), 'a b');
    const { call } = await started(); const r = (await call('rename', { name: 'a */ body{display:none}' })).body; assert.equal(r.draft.name, 'a body{display:none}'); assert.equal((await call('rename', { name: ' */ ' })).status, 400);
    const old = { ...(await draft()), name: 'a */ body{display:none}' }; for (const css of [draftCss(old), designFiles({ draft: old }).find((f) => f.path === 'styles/styles.css').content]) assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /display/); });
});

for (const db of [false, true]) test(`the designs of a site, each with the version last saved for the developers (${db ? 'with' : 'without'} a database)`, async () => {
  const { ctx, id, call } = await started({ db }); const st = draftStore(ctx); await st.savePush(SITE, id, { at: '2026-12-20T10:00:00Z', by: 'Ana', branch: 'x', version: 1 }); await st.savePush(SITE, id, { at: '2026-12-21T10:00:00Z', by: 'Ana', branch: 'x', version: 3 }); await st.savePush('acme/shop', id, { at: '2026-12-22T10:00:00Z', version: 9 });
  await call('new', { name: 'Cooler', from: id }); const list = async (o) => (await post(ctx, 'design/drafts', { url: URL_, ...o })).body.drafts; assert.deepEqual(Object.fromEntries((await list({ pushes: true })).map((d) => [d.name, d.pushed])), { Warmer: { version: 3, at: '2026-12-21T10:00:00Z', examples: null }, Cooler: undefined }); assert.ok((await list()).every((d) => !('pushed' in d)), 'as it was when not asked'); });

test('swept or dropped with the draft: no say is left', async () => {
  for (const gone of [(db) => sweepDrafts(db, SITE, '2100-01-01'), (db) => dropDraftsLike(db, SITE)]) { const { ctx, call } = await started({ db: true }); await call('change', { changes: [{ token: 'color.brand', value: '#c00' }] }); const n = async () => (await ctx.db.prepare('SELECT COUNT(*) AS n FROM draft_says').first()).n; assert.equal(await n(), 1); await gone(ctx.db); assert.equal(await n(), 0); } });

test('another person, in their own reach, reads none of the site\'s', async () => {
  const who = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_A', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_B', via: 'session' } }; const h = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => who[req.body?.who] } });
  const ctx = makeCtx({}); const as = (p, route, body = {}) => quiet(() => h({ method: 'POST', route, body: { url: URL_, who: p, space: `sp_${p}1`, ...body }, query: {} }, { ...ctx, env: p === 'ana' ? ctx.env : {} }));
  await as('ana', 'design/upload', { files: FILES }); const id = (await as('ana', 'design/draft/new', { name: 'Warmer' })).body.draft.id; await as('ana', 'design/draft/change', { id, changes: [{ token: 'color.brand', value: '#c00' }] }); assert.equal((await as('ana', 'design/draft/says', { id })).body.says.length, 1); assert.equal((await as('ben', 'design/draft/says', { id })).status, 404); });

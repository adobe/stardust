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
// What is not saved yet, for a site (site/progress; progress.mjs, handlers.mjs siteProgress): read from what is kept, kept nowhere. The rules:
// a change is saved when a version holds it with these ops; a run still going is in neither list; each page is read in the space it was
// made in, and only this person's; without a memory database the answer is the open page's and says so; a read that fails is an error.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { going, progressOf } from '../src/progress.mjs';
import { memoryWith } from '../src/memorydb.mjs';
import { draftStore, newDraft } from '../src/draft.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, quiet, URL_ATTEND, PID } from './helpers.mjs';

const ANA = { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }; const BEN = { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' };
const SP1 = 'sp_ana1', SP2 = 'sp_ana2', SITE = 'main--demo--example.aem.page'; const URL2 = `https://${SITE}/news`; const PID2 = 'u_main_demo_example_aem_page_news'; const PID3 = 'u_main_demo_example_aem_page_shop';
const call = (ctx, route, body = {}, user = ANA) => quiet(() => createHandler({ auth: { config: { required: true, signIn: null }, user: async () => user } })({ method: 'POST', route, body: { url: URL_ATTEND, space: SP1, ...body }, query: {} }, ctx));
const css = (px) => [{ op: 'style', css: `.hero h1 { font-size: ${px}px; }` }]; const T = (m) => `2026-12-20T10:${String(m).padStart(2, '0')}:00.000Z`;
const change = (id, px, over = {}, entry = {}) => ({ id: `e_${id}`, author: 'stardust', text: 'Made it bigger.', at: T(5), ...entry, proposal: { id, ops: css(px), note: 'Made it bigger.', ...over } });
const thread = (id, entries, over = {}) => ({ id, kind: 'designer', selector: 'h1', label: 'Title', createdAt: T(1), entries: [{ id: `d_${id}`, author: 'designer', text: 'Bigger', at: T(2) }, ...entries], ...over });
const version = (id, patches, over = {}) => ({ id, kind: 'version', name: `V ${id}`, at: T(10), patches, ...over });
const page = (over = {}) => ({ page: { id: PID, path: '/attend', name: 'Attend' }, threads: [], views: [], sets: [], ...over });
const ids = (r) => r.unsaved.map((x) => x.change || x.on);

describe('a change on a page', () => {
  const at = (entry, views = []) => progressOf({ pages: [page({ threads: [thread('t1', [entry])], views })] });
  test('is not saved while it is on and in no version; the row says what, where and which', () => {
    const r = at(change('p1', 52, {}, { did: 'Made the title bigger' })); assert.deepEqual(r.unsaved, [{ kind: 'change', on: 'page:/attend', page: { path: '/attend', name: 'Attend' }, title: 'Made the title bigger', at: T(5), thread: 't1', change: 'p1' }]); assert.deepEqual(r.saved, []); });
  test('is saved when a version holds it with these ops, whatever its reach and the order of the ops\' keys', () => {
    const reach = { level: 'block', block: 'hero' }; const r = at(change('p1', 52, { reach }), [version('v1', [{ id: 'p1', ops: [{ css: css(52)[0].css, op: 'style' }] }])]); assert.deepEqual(r.unsaved, []); assert.deepEqual(r.saved, [{ kind: 'change', on: 'page:/attend', page: { path: '/attend', name: 'Attend' }, title: 'V v1', at: T(10), where: 'a version', view: 'v1', changes: ['p1'] }]);
    assert.deepEqual(ids(at(change('p1', 52, { reach }))), ['p1']); });
  test('is saved when the version was saved from another page: a change for every page of a block is drawn there too', () => {
    const b = { id: 'u_b', path: '/b', name: 'B' }; const two = (px, more = []) => progressOf({ pages: [page({ threads: [thread('t1', [change('p1', 52, { reach: { level: 'block', block: 'hero' } })])], views: more }), page({ page: b, views: [version('vb', [{ id: 'p1', ops: css(px) }])] })] });
    const r = two(52); assert.deepEqual(r.unsaved, []); assert.deepEqual(r.saved.map((x) => [x.page.path, x.changes]), [['/b', ['p1']]]); assert.deepEqual(ids(two(40)), ['p1'], 'that version holds it otherwise');
    assert.deepEqual(ids(two(40, [version('va', [{ id: 'p1', ops: css(52) }], { at: T(20) })])), [], 'the newest of all pages says'); assert.deepEqual(ids(two(52, [version('va', [{ id: 'p1', ops: css(40) }], { at: T(20) })])), ['p1']); });
  test('is not saved when it was tuned after the save: the newest version that has it says, not its id', () => {
    assert.deepEqual(ids(at(change('p1', 60), [version('v1', [{ id: 'p1', ops: css(52) }])])), ['p1']);
    assert.deepEqual(ids(at(change('p1', 52), [version('v2', [{ id: 'p1', ops: css(60) }], { at: T(20) }), version('v1', [{ id: 'p1', ops: css(52) }])])), ['p1'], 'an older version holds it so, the newest does not');
    assert.deepEqual(ids(at(change('p1', 60), [version('v2', [], { at: T(20) }), version('v1', [{ id: 'p1', ops: css(60) }])])), [], 'the newest that has it'); });
  test('off it counts only while the Unsaved entry holds it; Unsaved and a redesign are no saved versions', () => {
    assert.deepEqual(ids(at(change('p1', 52, { shown: false }))), []); assert.deepEqual(ids(at(change('p1', 52, { shown: false }), [{ id: 'u', kind: 'unsaved', at: T(9), patches: [{ id: 'p1', ops: css(52) }] }])), ['p1']);
    assert.deepEqual(ids(at(change('p1', 52), [{ id: 'u', kind: 'unsaved', at: T(9), patches: [{ id: 'p1', ops: css(52) }] }])), ['p1']); assert.deepEqual(ids(at(change('p1', 52), [version('r', [{ id: 'p1', ops: css(52) }], { kind: 'redesign' })])), ['p1']);
    assert.deepEqual(ids(at(change('p1', 52), [version('c', [{ id: 'p1', ops: css(52) }], { kind: 'changed' })])), []); });
});

describe('a run still going is in neither list', () => {
  const now = Date.parse(T(30)); const p = (t) => progressOf({ pages: [page({ threads: [t] })], now });
  const two = (over) => thread('t1', [change('p1', 52), { id: 'd2', author: 'designer', text: 'And blue', at: T(28) }, change('p2', 40, {}, { at: T(29) })], over);
  test('what it makes is left out, what was there before it stays; over ten minutes it is not going', () => {
    assert.deepEqual(ids(p(two({ busy: { at: T(28) } }))), ['p1']); assert.deepEqual(ids(p(two({ engine: { conv: 1, sub: 1, at: T(28) } }))), ['p1']);
    // (an impact being worked out marks the comment busy and adds no request: what was made before it is still not saved)
    assert.deepEqual(ids(p(thread('t1', [change('p1', 52)], { busy: { at: T(28), agent: 'optel' } }))), ['p1']);
    for (const over of [{}, { busy: { at: T(19) } }, { engine: { conv: 1, sub: 1, at: T(28), done: true } }]) assert.deepEqual(ids(p(two(over))).sort(), ['p1', 'p2'], JSON.stringify(over)); assert.equal(going(null), false); });
  test('a set\'s variants and a new page too', () => {
    const v = { id: 'x', author: 'stardust', at: T(29), variant: { slug: 'bold', path: '/a/bold' } }; const sets = [{ id: 'vs', at: T(7), threadId: 't1', variants: [{ slug: 'bold', path: '/a/bold', title: 'Bold', draft: true }] }];
    const at = (over) => ids(progressOf({ pages: [page({ sets, threads: [thread('t1', [v], { variants: { setId: 'vs' }, ...over })] })], now })); assert.deepEqual(at({}), ['variant:/a/bold']); assert.deepEqual(at({ busy: { at: T(29) } }), []);
    const np = (over) => ids(p(thread('t2', [{ id: 'n', author: 'stardust', at: T(29), newPage: { path: '/new', html: '<p></p>' } }], { newPage: { path: '/new' }, ...over }))); assert.deepEqual(np({}), ['page:/new']); assert.deepEqual(np({ engine: { at: T(29) } }), []); });
});

describe('site/progress', () => {
  const look = { proposalId: 'p_lk', threadId: 't_b', page: PID, pageUrl: URL_ATTEND, level: 'variant', block: 'cards', classes: ['night'], look: { class: 'night' }, node: 'look:cards:night', ops: css(1), note: 'A dark look', shown: true, at: T(3) };
  const seed = () => ({
    [`threads:${PID}:${SP1}`]: [thread('t1', [change('p1', 52)]), thread('t_go', [change('p_go', 9, {}, { at: new Date().toISOString() })], { busy: { at: new Date(Date.now() - 1000).toISOString() } }), thread('t_b', [{ ...change('p_lk', 1, { reach: { level: 'variant', block: 'cards', look: { class: 'night' } } }), node: 'look:cards:night' }]),
      thread('t_np', [{ id: 'n', author: 'stardust', at: T(6), newPage: { path: '/spring', title: 'Spring', html: '<main></main>' } }], { newPage: { path: '/spring' } })],
    [`views:${PID}:${SP1}`]: [version('v1', [{ id: 'gone', ops: css(1) }])],
    [`variants:${PID}:${SP1}`]: [{ id: 'vs', at: T(7), threadId: 'nope', variants: [{ slug: 'bold', path: '/attend/bold', title: 'Bold', draft: true }, { slug: 'calm', path: '/attend/calm', title: 'Calm', url: 'https://x', savedAt: T(12) }] }],
    [`threads:${PID2}:${SP2}`]: [thread('t2', [change('p2', 30)])], [`threads:${PID2}:${SP1}`]: [thread('t2w', [change('p_wrong_space', 30)])],
    [`threads:${PID3}:sp_ben1`]: [thread('t3', [change('p_ben', 30)])], [`sitechanges:example/demo:${SP1}`]: [look] });
  const world = async () => { const ctx = { ...makeCtx({ seed: seed() }), db: nodeDb(':memory:') }; const mem = (person, space) => memoryWith({ db: ctx.db, store: ctx.store, person, space });
    await mem('U_ANA', SP1).notePage(SITE, { pid: PID, url: URL_ATTEND, name: 'Attend' }); await mem('U_ANA', SP2).notePage(SITE, { pid: PID2, url: URL2, name: 'News' }); await mem('U_BEN', 'sp_ben1').notePage(SITE, { pid: PID3, url: `https://${SITE}/shop`, name: 'Shop' });
    await mem('U_ANA', SP1).saveRecord(PID, { id: 'r_look0001', at: T(4), action: 'block', step: 'run', scope: { site: SITE, page: PID }, ref: { thread: 't_b' }, changes: [{ what: 'the night look of cards', on: 'look:cards:night', block: 'cards', status: 'made' }] });
    return ctx; };
  test('every page this person worked on, each in the space it was made in; what is saved, newest first; it keeps nothing', async () => {
    const ctx = await world(); await call(ctx, 'views'); const puts = ctx.store.puts.length; const r = await call(ctx, 'site/progress'); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(ctx.store.puts.length, puts); assert.equal(r.body.partial, undefined);
    assert.deepEqual(ids(r.body).sort(), ['p1', 'p2', 'p_lk', 'page:/spring', 'variant:/attend/bold']); assert.deepEqual(r.body.unsaved.find((x) => x.change === 'p2').page, { path: '/news', name: 'News' });
    const lk = r.body.unsaved.find((x) => x.kind === 'look'); assert.deepEqual([lk.on, lk.title, lk.page.path, lk.thread], ['look:cards:night', 'the night look of cards', '/attend', 't_b']);
    assert.deepEqual(r.body.saved.map((x) => [x.kind, x.on, x.where]), [['variant', 'variant:/attend/calm', 'the site'], ['change', 'page:/attend', 'a version']]); });
  test('of more than forty pages, the ones worked on last are the ones read', async () => {
    const ctx = await world(); const mem = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: SP1 }); const known = await mem.sitePages(SITE); assert.ok(known.length);
    for (let i = 0; i < 40; i += 1) { await mem.notePage(SITE, { pid: `q${i}`, url: `https://${SITE}/q${i}`, name: `Q${i}` }); await ctx.db.prepare('UPDATE pages SET at = ? WHERE page = ?').bind(`2027-01-01T00:00:${String(i).padStart(2, '0')}.000Z`, `q${i}`).run(); await ctx.store.put(`threads:q${i}:${SP1}`, [thread(`tq${i}`, [change(`pq${i}`, 30)])]); }
    const seen = ids((await call(ctx, 'site/progress', { url: `https://${SITE}/never-seen` })).body); assert.ok(seen.includes('pq39'), 'the page worked on last'); assert.ok(!seen.includes('pq0'), 'the oldest gives way'); });
  test('saving a thing takes it from the first list to the top of the second: a version, a new page, a block\'s code', async () => {
    const ctx = await world(); const v = await call(ctx, 'views/save', { name: 'Bigger', patches: [{ id: 'p1', ops: css(52) }] }); assert.equal(v.status, 200); let r = (await call(ctx, 'site/progress')).body; assert.ok(!ids(r).includes('p1')); assert.deepEqual([r.saved[0].title, r.saved[0].changes], ['Bigger', ['p1']]);
    assert.equal((await call(ctx, 'page/written', { threadId: 't_np', href: `https://${SITE}/spring` })).status, 200); r = (await call(ctx, 'site/progress')).body; assert.ok(!ids(r).includes('page:/spring')); assert.deepEqual([r.saved[0].on, r.saved[0].where], ['page:/spring', 'the site']);
    assert.equal((await call(ctx, 'block/written', { block: 'cards', branch: 'sl-cards', looks: ['night'] })).status, 200); r = (await call(ctx, 'site/progress')).body; assert.ok(!ids(r).includes('p_lk')); assert.deepEqual([r.saved[0].on, r.saved[0].where, r.saved[0].page.path], ['look:cards:night', 'a branch', '/attend']); });
  test('a direction or a new block is saved when its own code is said to be; what it was made from is not, and a name of another block is not taken', async () => {
    const ctx = await world(); const mem = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: SP1 }); await mem.saveRecord(PID, { id: 'r_dir00001', at: T(4), action: 'block', step: 'run', scope: { site: SITE, page: PID }, ref: { thread: 't_b' }, changes: [{ what: 'the editorial direction of cards', on: 'block:cards-editorial', block: 'cards-editorial', status: 'made' }] });
    const saved = async () => (await call(ctx, 'site/progress')).body.saved.filter((x) => /^(block|look):/.test(x.on)).map((x) => [x.on, x.title, x.where]);
    for (const made of [undefined, 'hero-wide', '../x', { a: 1 }]) await call(ctx, 'block/written', { block: 'cards', branch: 'sl-block-cards-editorial', made }); assert.deepEqual(await saved(), []);
    assert.equal((await call(ctx, 'block/written', { block: 'cards', branch: 'sl-block-cards-editorial', made: 'cards-editorial' })).status, 200); assert.deepEqual(await saved(), [['block:cards-editorial', 'the editorial direction of cards', 'a branch']]); });
  // (ago: how long ago the code that was sent was read; only the new interface says it)
  test('a save says when its code was read: what changed since is not saved, a second save is on record, and the answer counts what was kept', async () => {
    const ctx = await world(); const k = `threads:${PID}:${SP1}`; const save = (more) => call(ctx, 'block/written', { block: 'cards', branch: 'sl-cards', looks: ['night'], ...more });
    const tuned = async (ms) => { const l = await ctx.store.get(k); l.find((t) => t.id === 't_b').entries[1].updatedAt = new Date(Date.now() + ms).toISOString(); await ctx.store.put(k, l); };
    const left = async () => ids((await call(ctx, 'site/progress')).body).includes('p_lk');
    await tuned(-3000); assert.equal((await save({ ago: 5000 })).body.saved, 1); assert.ok(await left(), 'changed while it was being saved: not in what was sent');
    assert.equal((await save({ ago: 1000 })).body.saved, 1); assert.ok(!(await left()), 'saved again, with the change');
    assert.equal((await save({ ago: -60000 })).body.saved, 1); await tuned(1000); assert.ok(await left(), 'never dated later than now');
    assert.equal((await save({ ago: 0, looks: ['nobody-made-this'] })).body.saved, 1, 'a look by its name is known'); assert.equal((await save({ ago: 0, looks: [], made: 'cards-unknown' })).body.saved, 0, 'nothing of it could be kept');
    ctx.db = { prepare: () => { throw new Error('away'); }, batch: async () => { throw new Error('away'); } }; ctx.memory = null; assert.equal((await save({ ago: 0 })).body.saved, 0, 'the memory did not take it'); });
  test('a save whose developers were not asked is written, and not saved; a caller that says nothing new is answered as before', async () => {
    const ctx = await world(); const save = (more) => call(ctx, 'block/written', { block: 'cards', branch: 'sl-cards', looks: ['night'], ...more });
    assert.equal((await save({ ago: 0, asked: false })).body.saved, 0); let r = (await call(ctx, 'site/progress')).body; assert.ok(ids(r).includes('p_lk') && !r.saved.some((x) => x.on === 'look:cards:night'));
    const mem = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: SP1 }); assert.ok((await mem.records({ site: SITE, pages: [PID] })).some((x) => x.ref?.branch === 'sl-cards'), 'its branch is known');
    assert.deepEqual((await save({})).body, { saved: 1, branch: 'sl-cards' }); r = (await call(ctx, 'site/progress')).body; assert.ok(!ids(r).includes('p_lk')); const n = (await mem.records({ site: SITE, pages: [PID] })).length;
    assert.deepEqual((await save({})).body, { saved: 1, branch: 'sl-cards' }); assert.equal((await mem.records({ site: SITE, pages: [PID] })).length, n, 'recorded once'); });
  test('a page that is written and whose preview did not come: its record says so, and only then', async () => {
    const ctx = await world(); const w = async (more) => (await call(ctx, 'page/written', { threadId: 't_np', href: `https://${SITE}/spring`, ...more })).body.written;
    assert.ok(!('preview' in await w({}))); assert.equal((await w({ preview: false })).preview, false); assert.ok(!('preview' in await w({ preview: 'no' }))); });
  test('a look tuned after its code was saved is not saved', async () => {
    const ctx = await world(); await call(ctx, 'block/written', { block: 'cards', branch: 'sl-cards', looks: ['night'] }); const k = `threads:${PID}:${SP1}`; const l = await ctx.store.get(k); l.find((t) => t.id === 't_b').entries[1].updatedAt = new Date(Date.now() + 1000).toISOString(); await ctx.store.put(k, l);
    assert.ok(ids((await call(ctx, 'site/progress')).body).includes('p_lk')); });
  test('a design system\'s draft until its version is pushed; a page migrated to it until it is approved; not another person\'s', async () => {
    const ctx = await world(); const drafts = draftStore(ctx); const mk = async (name, by, id) => { const d = { ...(await newDraft({ site: 'example/demo', name, by, at: T(1) })), id }; await drafts.create(d); return d; };
    await mk('Calmer', 'Ana', 'ds_anaone'); await mk('His', 'Ben', 'ds_benone'); await drafts.savePage('example/demo', 'ds_anaone', { path: '/faq', version: 1, status: 'draft', at: T(2), by: 'Ana', html: '<main></main>' });
    const of = async () => { const r = (await call(ctx, 'site/progress')).body; const f = (l) => l.filter((x) => ['system', 'migrated'].includes(x.kind)).map((x) => `${x.on}${x.where ? ` ${x.where}` : ''}`); return [f(r.unsaved), f(r.saved)]; };
    assert.deepEqual(await of(), [['page:/faq', 'system:ds_anaone'], []]);
    await drafts.savePage('example/demo', 'ds_anaone', { path: '/faq', version: 1, status: 'approved', at: T(3), by: 'Ana', html: '' }); await drafts.savePush('example/demo', 'ds_anaone', { at: T(4), by: 'Ana', branch: 'sl-x', version: 1, examples: ['/faq'] }); assert.deepEqual(await of(), [[], ['system:ds_anaone a branch', 'page:/faq a branch']]); });
  test('another person sees their own; without a memory database the answer is the open page\'s, and says so', async () => {
    const ctx = await world(); assert.deepEqual(ids((await call(ctx, 'site/progress', { space: 'sp_ben1', url: `https://${SITE}/shop` }, BEN)).body), ['p_ben']);
    const plain = makeCtx({ seed: { ...seed(), [`sitepages:${SITE}:${SP1}`]: [{ pid: PID2, url: URL2, name: 'News' }] } }); const r = (await call(plain, 'site/progress')).body; assert.equal(r.partial, 'no memory'); assert.ok(ids(r).includes('p1')); assert.ok(!ids(r).includes('p2')); });
  test('a read that fails is an error, never an empty answer; 12 saved at most', async () => {
    const ctx = await world(); const get = ctx.store.get; ctx.store.get = async (k) => { if (k === `views:${PID}:${SP1}`) throw new Error('the store is away'); return get.call(ctx.store, k); }; const r = await call(ctx, 'site/progress'); assert.equal(r.status, 503); assert.match(r.body.error, /could not be read/);
    const many = progressOf({ pages: [page({ views: Array.from({ length: 20 }, (_, i) => version(`v${i}`, [], { at: T(i) })) })] }); assert.equal(many.saved.length, 12); assert.equal(many.saved[0].title, 'V v19'); });
});

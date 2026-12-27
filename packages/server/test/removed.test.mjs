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
// What was taken away, put back within a week (removed.mjs), through the routes: a draft of a page, a new page's draft, a draft of the design system.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, stored, quiet, THREADS_KEY, SITE_KEY } from './helpers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { keepRemoved, removedOf, dropRemoved, removedSaid, WEEK } from '../src/removed.mjs';

const EDS = 'https://main--web--acme.aem.page/';
const varKeyOf = async (ctx) => { const seen = []; const { get } = ctx.store; ctx.store.get = async (k) => { seen.push(k); return get.call(ctx.store, k); }; await post(ctx, 'variants', {}); ctx.store.get = get; return seen.find((k) => k.startsWith('variants:')); };
const V = (slug, title) => ({ slug, title, path: `/drafts/x/${slug}`, intent: `${title} first.`, draft: true });

describe('kept a week', () => {
  test('seven days from the removal, thirty at most; what they hold is not told', async () => {
    const data = {}; const store = { get: async (k) => data[k], put: async (k, v, o) => { data[k] = v; data.ttl = o.ttl; } }; const t0 = Date.parse('2026-12-01T00:00:00Z');
    await keepRemoved(store, 'k', { id: 'a', kind: 'variant', title: 'A', variant: { html: 'x' } }, t0); await keepRemoved(store, 'k', { id: 'b', kind: 'variant', title: 'B' }, t0 + 864e5);
    assert.deepEqual((await removedOf(store, 'k', t0 + WEEK - 1)).map((x) => x.id), ['a', 'b']); assert.deepEqual((await removedOf(store, 'k', t0 + WEEK)).map((x) => x.id), ['b']); assert.equal(data.ttl, 7 * 86400);
    assert.deepEqual(removedSaid(await removedOf(store, 'k', t0)), [{ id: 'a', kind: 'variant', title: 'A', at: '2026-12-01T00:00:00.000Z' }, { id: 'b', kind: 'variant', title: 'B', at: '2026-12-02T00:00:00.000Z' }]);
    for (let i = 0; i < 40; i += 1) await keepRemoved(store, 'k', { id: `n${i}` }, t0 + i); assert.equal((await removedOf(store, 'k', t0)).length, 30);
    assert.equal((await dropRemoved(store, 'k', 'n39', t0)).length, 29); }); });

describe('put back', () => {
  test('a draft of the page: at its place, as it was, once', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const key = await varKeyOf(ctx); await ctx.store.put(key, [{ id: 'vs_1', folder: '/drafts/x', threadId: 't_1', variants: [V('one', 'One'), V('two', 'Two'), V('three', 'Three')] }]);
    const r = (await quiet(() => post(ctx, 'variants/remove', { setId: 'vs_1', slug: 'two' }))).body; assert.equal(r.back, 'variant:vs_1:two'); assert.deepEqual(r.sets[0].variants.map((v) => v.slug), ['one', 'three']);
    const l = (await post(ctx, 'removed', {})).body.removed; assert.deepEqual(l.map((x) => [x.id, x.kind, x.title, Object.keys(x).length]), [['variant:vs_1:two', 'variant', 'Two', 4]]);
    const b = (await quiet(() => post(ctx, 'removed/back', { id: r.back }))).body; assert.deepEqual(b.sets[0].variants.map((v) => v.slug), ['one', 'two', 'three']); assert.equal(b.id, 'variant:/drafts/x/two'); assert.deepEqual(b.removed, []);
    const again = await post(ctx, 'removed/back', { id: r.back }); assert.equal(again.status, 404); assert.match(again.body.error, /for a week/); });
  test('a draft whose name was taken meanwhile: nothing is lost, and it says what to do', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const key = await varKeyOf(ctx); await ctx.store.put(key, [{ id: 'vs_1', folder: '/drafts/x', threadId: 't_1', variants: [V('one', 'One'), V('two', 'Two')] }]);
    const r = (await quiet(() => post(ctx, 'variants/remove', { setId: 'vs_1', slug: 'two' }))).body; const sets = await ctx.store.get(key); sets[0].variants.push(V('two', 'Another two')); await ctx.store.put(key, sets);
    const no = await quiet(() => post(ctx, 'removed/back', { id: r.back })); assert.equal(no.status, 409); assert.match(no.body.error, /newer draft has its name/); assert.equal((await post(ctx, 'removed', {})).body.removed.length, 1, 'still kept');
    const r2 = (await quiet(() => post(ctx, 'variants/remove', { setId: 'vs_1', slug: 'two' }))).body; assert.notEqual(r2.back, r.back); const b = (await quiet(() => post(ctx, 'removed/back', { id: r.back }))).body; assert.deepEqual(b.sets[0].variants.map((v) => v.title), ['One', 'Two']); assert.equal(b.removed.length, 1, 'the newer one is kept too'); });
  test('a new page\'s draft: its thread again, with its page; a plain comment deleted is not kept', async () => {
    const page = { id: 't_np', kind: 'designer', selector: 'main', label: 'New page', newPage: { path: '/about/team' }, entries: [{ id: 'e_0', author: 'designer', text: 'a page for our team', at: 'x' }, { id: 'e_1', author: 'stardust', text: 'Made.', at: 'x', newPage: { path: '/about/team', title: 'Our team', html: '<div><h1>Team</h1></div>' } }] };
    const plain = { id: 't_c', kind: 'designer', selector: 'h1', label: 'Heading', entries: [{ id: 'e_2', author: 'designer', text: 'bigger', at: 'x' }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [page, plain] } }); const r = (await quiet(() => post(ctx, 'thread/delete', { threadId: 't_np' }))).body; assert.equal(r.back, 'page:t_np');
    assert.ok(!('back' in (await quiet(() => post(ctx, 'thread/delete', { threadId: 't_c' }))).body)); assert.equal((await stored(ctx)).length, 0);
    const b = (await quiet(() => post(ctx, 'removed/back', { id: 'page:t_np' }))).body; assert.equal(b.thread.entries.length, 2); assert.equal((await stored(ctx))[0].entries[1].newPage.title, 'Our team'); });
  test('a new page with a block of its own: the block is in the site\'s list again; the page from scratch keeps the new page for the week', async () => {
    const page = { id: 't_np', kind: 'designer', selector: 'main', label: 'New page', newPage: { path: '/about/team' }, entries: [{ id: 'e_1', author: 'stardust', text: 'Made.', at: 'x', proposal: { id: 'p_1', block: { name: 'team-list' }, ops: [] } }, { id: 'e_2', author: 'stardust', text: 'Made.', at: 'x', newPage: { path: '/about/team', title: 'Our team', html: '<div><h1>Team</h1></div>', blocks: ['team-list'] } }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [page], [SITE_KEY]: [{ id: 'c_1', proposalId: 'p_1', page: 'elsewhere', block: { name: 'team-list' }, ops: [], at: '2026-12-01' }, { id: 'c_2', proposalId: 'p_9', page: 'elsewhere', ops: [], at: '2026-12-02' }] } }); const site = async () => (await ctx.store.get(SITE_KEY)).map((c) => c.id);
    await quiet(() => post(ctx, 'thread/delete', { threadId: 't_np' })); assert.deepEqual(await site(), ['c_2']); await quiet(() => post(ctx, 'removed/back', { id: 'page:t_np' })); assert.deepEqual((await site()).sort(), ['c_1', 'c_2']);
    const r = (await quiet(() => post(ctx, 'reset', {}))).body; assert.deepEqual(r.threads, []); const l = (await post(ctx, 'removed', {})).body.removed; assert.deepEqual(l.map((x) => [x.id, x.title]), [['page:t_np', 'Our team']]);
    const b = (await quiet(() => post(ctx, 'removed/back', { id: 'page:t_np' }))).body; assert.equal(b.thread.id, 't_np'); });
  for (const [name, more] of [['a value per draft', {}], ['the memory database', { db: true }]]) test(`a draft of the design system, for everyone on the site (${name})`, async () => {
    const ctx = { ...makeCtx({}), ...(more.db ? { db: nodeDb(':memory:') } : {}) }; const ask = (route, body = {}) => quiet(() => post(ctx, route, { url: EDS, ...body }));
    await ask('design/upload', { files: { 'tokens/tokens.json': '{"color":{"brand":{"$type":"color","$value":"#c00000"}}}', 'DESIGN.md': '# Acme' } }); const a = (await ask('design/draft/new', { name: 'Warmer', empty: true })).body.draft;
    await ask('design/draft/change', { id: a.id, changes: [{ token: 'color.brand', value: '#a30000' }], note: 'warmer red' });
    const r = (await ask('design/draft/remove', { id: a.id })).body; assert.equal(r.back, a.id); assert.equal((await ask('design/draft', { id: a.id })).status, 404);
    assert.deepEqual((await ask('design/draft/removed')).body.removed.map((x) => [x.kind, x.title]), [['design', 'Warmer']]);
    const b = (await ask('design/draft/back', { id: a.id })).body; assert.deepEqual(b.drafts.map((x) => x.name), ['Warmer']); const d = (await ask('design/draft', { id: a.id })).body; assert.equal(d.draft.version, 2); assert.match(d.files['tokens/tokens.json'], /a30000/);
    assert.equal((await ask('design/draft/back', { id: a.id })).status, 404); });
});

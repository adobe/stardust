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
// A run's title is the person's words: the first entry of a run's thread (variants of a page, a changed page) is what they asked, only.
// What they gave with it (the usage data's box, their notes) is kept beside it, as given, and still reaches the run and its record. Found in
// a review: a run's title read "try a bolder hero From this page's usage dat…", the box's text added to the request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineHost, runGroup } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY } from './helpers.mjs';

const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us.</p>\n</div>\n</div>\n</div>\n</div>';
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '' }];
const USAGE = { 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } };
const GIVEN = 'From this page\'s usage data:\n- Phone visitors from ads: 79% of visits; 98% leave without a click.';
async function run(body) {
  const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const calls = [];
  const engine = { async start(o) { calls.push(o);
      await host.made(o.doc, 'plans', { variants: JSON.stringify([{ slug: 'bolder', title: 'A bolder hero', intent: 'The hero speaks louder.', changes: [{ kind: 'content', what: 'A stronger heading', section: 0, choice: true }] }]) }, 'c0');
      await host.made(o.doc, 'variant', { slug: 'bolder', title: 'Attend', intent: 'The hero speaks louder.', sections: JSON.stringify([{ from: 0 }]) }, 'c1');
      host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
    tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One draft.', progress: (k, s) => host.progress(k, s) };
  host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
  const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { blocks: ['hero'], rendered: DRAWN, plain: PLAIN, ...body }); const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; });
  return { calls, set: ev.at(-1).set, thread: (await stored(ctx)).at(-1), first: ev.find((x) => x.type === 'thread').thread.entries[0] };
}

test('a run\'s first entry is the request, in the person\'s words only; what they gave with it is kept beside it and still reaches the run', async () => {
  for (const output of ['changed-page', undefined]) { const r = await run({ followUp: 'try a bolder hero', context: GIVEN, ...(output ? { output } : { n: 1 }) }); const e = r.thread.entries[0];
    assert.equal(e.author, 'designer'); assert.equal(e.text, 'try a bolder hero', 'the title: their words'); assert.equal(e.given, GIVEN); assert.equal(r.first.text, 'try a bolder hero', 'as the board is told at once');
    assert.equal(r.set.followUp, 'try a bolder hero'); assert.equal(r.set.context, GIVEN); assert.match(r.calls[0].input, /Content and context the creator gave[\s\S]*Phone visitors from ads: 79% of visits/, 'the run still has what was given'); } });
test('nothing given: no such field', async () => { const r = await run({ followUp: 'try a bolder hero', output: 'changed-page' }); assert.equal(r.thread.entries[0].text, 'try a bolder hero'); assert.equal('given' in r.thread.entries[0], false); });

// several runs started by one press are told as one card (the new interface): each run's thread keeps the group it was sent with
test('a run keeps the group it was sent with on its thread, beside its set; a run sent with none has none', async () => {
  const group = { id: 'g_k3x9a2', n: 2, says: 'These 2 go into the page itself, together, as one changed page.' };
  for (const output of ['changed-page', undefined]) { const r = await run({ followUp: 'try a bolder hero', group, ...(output ? { output } : { n: 1 }) });
    assert.deepEqual(r.thread.variants, { setId: r.set.id, ...(output ? { output } : {}), group }); assert.deepEqual(r.first.text, 'try a bolder hero'); assert.ok(!('group' in r.set), 'the set is as it was'); }
  const none = await run({ followUp: 'try a bolder hero', output: 'changed-page' }); assert.deepEqual(none.thread.variants, { setId: none.set.id, output: 'changed-page' });
  const bad = await run({ followUp: 'try a bolder hero', group: { id: 'not an id', n: 2 } }); assert.ok(!('group' in bad.thread.variants)); });
test('a group as kept: its id (40 characters at most), its count, its sentence (300 characters)', () => {
  assert.deepEqual(runGroup({ id: 'g_k3x9a2', n: 3, says: '  One  of\nthree. ', extra: 'x' }), { id: 'g_k3x9a2', n: 3, says: 'One of three.' });
  assert.deepEqual(runGroup({ id: 'g_k3x9a2' }), { id: 'g_k3x9a2' }); assert.equal(runGroup({ id: 'a'.repeat(40) }).id.length, 40); assert.equal(runGroup({ id: 'g_1', says: 'x'.repeat(400) }).says.length, 300);
  for (const n of [0, -1, 1.5, '2', null, NaN]) assert.ok(!('n' in runGroup({ id: 'g_1', n })), JSON.stringify(n)); assert.equal(runGroup({ id: 'g_1', n: 99 }).n, 24);
  for (const says of [5, null, '', '   ', ['x']]) assert.ok(!('says' in runGroup({ id: 'g_1', says })), JSON.stringify(says));
  for (const g of [undefined, null, 'g_1', 5, [], {}, { id: '' }, { id: 'a'.repeat(41) }, { id: 'g 1' }, { id: 'g<1>' }, { id: 7 }, { n: 2, says: 'x' }]) assert.equal(runGroup(g), null, JSON.stringify(g)); });

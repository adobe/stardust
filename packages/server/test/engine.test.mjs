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
// The engine's host (handlers.mjs engineHost: what the agent's make tools do in a thread) and a canvas reply on the engine (engineReply,
// engineSettle), with a fake engine in place of Pi Durable: its "run" calls the real host as the tools would.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { engineHost, engineSettle } from '../src/handlers.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND, SITE_KEY } from './helpers.mjs';

const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-0 .cards', label: 'Cards', createdAt: '2026-12-12T10:00:00.000Z', entries: [{ id: 'e_d1', author: 'designer', text: '3 new variants', at: '2026-12-12T10:00:00.000Z' }] });
const DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: 'cards', own: ['four'], looks: ['four', 'three'], reach: { level: 'block', block: 'cards' }, packKey: null };

describe('the host: what the make tools do in a thread', () => {
  test('a look is a proposal of its own, kept to its class, in the thread and the site\'s list', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const r = await host.made(DOC, 'look', { class: 'quiet', note: 'Calmer cards.', css: '.cards h3 { font-weight: 400; } .cards picture { display: none; }' }, 'call_1');
    assert.match(r.text, /Look "quiet" made, scoped to \.cards\.quiet/);
    const e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.author, 'stardust'); assert.equal(e.text, 'quiet: Calmer cards.');
    assert.deepEqual(e.proposal.reach, { level: 'variant', block: 'cards', classes: ['quiet'], look: { class: 'quiet', note: 'Calmer cards.', from: ['four'] } });
    assert.match(e.proposal.ops[0].css, /^\.cards\.quiet h3/); assert.equal(e.proposal.callId, 'call_1');
    assert.equal((await ctx.store.get(SITE_KEY))[0].look.class, 'quiet'); });
  test('a call replayed after a restart finds its entry instead of making a second one', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const a = { class: 'quiet', note: 'x', css: '.cards { gap: 0; }' };
    await host.made(DOC, 'look', a, 'call_1'); const r = await host.made(DOC, 'look', a, 'call_1'); assert.match(r.text, /^Already made/);
    assert.equal((await stored(ctx))[0].entries.filter((e) => e.proposal).length, 1); });
  test('parallel calls in one thread are written one after the other: none is lost', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await Promise.all(['a', 'b', 'c', 'd'].map((k, i) => host.made(DOC, 'look', { class: `look-${k}`, note: k, css: '.cards { gap: 0; }' }, `call_${i}`)));
    assert.deepEqual((await stored(ctx))[0].entries.filter((e) => e.proposal).map((e) => e.proposal.reach.look.class).sort(), ['look-a', 'look-b', 'look-c', 'look-d']); });
  test('the same class again revises the look: the new proposal takes the old one\'s place; a look the block has is renamed', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'look', { class: 'quiet', note: 'one', css: '.cards { gap: 0; }' }, 'c1'); const r = await host.made(DOC, 'look', { class: 'quiet', note: 'two', css: '.cards { gap: 4px; }' }, 'c2'); assert.match(r.text, /revised/);
    const ps = (await stored(ctx))[0].entries.filter((e) => e.proposal).map((e) => e.proposal); assert.equal(ps[0].replacedBy, ps[1].id); assert.equal(ps[0].shown, false); assert.deepEqual(ps[1].replaces, [ps[0].id]); assert.equal(ps[1].reach.look.class, 'quiet');
    await host.made(DOC, 'look', { class: 'four', note: 'x', css: '.cards { gap: 0; }' }, 'c3'); assert.equal((await stored(ctx))[0].entries.at(-1).proposal.reach.look.class, 'four-2'); });
  test('a change to what exists goes at the card\'s reach; CSS with a script in it is refused', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'change', { note: 'More air.', css: '.cards ul { gap: 32px; }' }, 'c1'); const e = (await stored(ctx))[0].entries.at(-1); assert.deepEqual(e.proposal.reach, { level: 'block', block: 'cards' }); assert.match(e.proposal.ops[0].css, /^\.cards ul/);
    assert.match((await host.made(DOC, 'change', { note: 'x', css: '.cards { background: url(javascript:alert(1)); }' }, 'c2')).text, /cannot be kept/); });
});

// a fake engine: start() runs the "tools" through the real host, then settles with an answer
function fakeEngine(host, plan) { const subs = new Map(); let n = 0;
  return { calls: [], async start(o) { this.calls.push(o); const id = ++n; 
      const done = (async () => { for (const [i, a] of plan.entries()) await host.made(o.doc, a.kind, a.args, `${id}_${i}`); return { status: 'done', answer: 99 }; })(); subs.set(id, done);
      host.started(o.doc, { conv: 7, sub: id }); // as createEngine does once it submitted
      return { convId: 7, subId: id }; },
    tools: async () => [{ callId: 'c1', name: 'read_block' }],
    wait: async (id) => subs.get(id) ?? null, answer: async () => 'Two looks, one axis each.' }; }

describe('a canvas reply on the engine', () => {
  test('streams each look as its tool writes it, then the closing answer; the thread\'s run is kept and settled', async () => {
    const ctx0 = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), entries: [] }] } }); const host0 = engineHost(ctx0.store); const engine = fakeEngine(host0, [{ kind: 'look', args: { class: 'rows', note: 'Rows.', css: '.cards ul { display: block; }' } }, { kind: 'look', args: { class: 'night', note: 'Dark.', css: '.cards { background: #000; }' } }]);
    host0.attach(engine); ctx0.engine = engine; ctx0.waitUntil = () => {};
    const { events, t } = await quiet(async () => { const r = await post(ctx0, 'reply', { threadId: 't_1', text: '2 new variants', target: { html: '<div class="cards four"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: ['four'], looks: ['four'], blockCss: '.cards { gap: 8px; }' } });
      const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return { events: ev, t: (await stored(ctx0)).find((x) => x.id === 't_1') }; });
    assert.equal(engine.calls.length, 1); const doc = engine.calls[0].doc; assert.equal(doc.block, 'cards'); assert.deepEqual(doc.own, ['four']); assert.equal(doc.css, '.cards { gap: 8px; }'); assert.equal(engine.calls[0].requestId, t.entries[0].id);
    const results = events.filter((e) => e.type === 'result').map((e) => e.entry.text); assert.deepEqual(results, ['rows: Rows.', 'night: Dark.', 'Two looks, one axis each.']);
    assert.equal(events[0].type, 'design'); assert.equal(t.engine.sub, 1); assert.equal(t.engine.done, true); assert.deepEqual(await ctx0.store.get('engine:runs'), []); });
  test('a request off the canvas, or with no engine, takes the one-call path', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); ctx.engine = { start: () => { throw new Error('the engine was used'); } };
    const r = await quiet(() => post(ctx, 'reply', { threadId: 't_1', text: 'x', target: { html: '<div></div>' } })); assert.equal(r.status, 503, 'no model: the one-call path answers'); });
  test('settling waits for the run outside the thread\'s lock: tools that write after it started are not blocked', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    let finish; const ran = new Promise((ok) => { finish = ok; });
    const engine = { wait: () => ran, answer: async () => 'All made.' };
    const settling = engineSettle(ctx, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1 }); await new Promise((r) => setTimeout(r, 20));
    const made = await Promise.race([host.made(DOC, 'look', { class: 'late', note: 'x', css: '.cards { gap: 0; }' }, 'c9'), new Promise((r) => setTimeout(() => r('blocked'), 1000))]);
    assert.notEqual(made, 'blocked'); finish({ status: 'done', answer: 1 }); const r = await settling; assert.equal(r.entry.text, 'All made.');
    assert.deepEqual((await stored(ctx))[0].entries.slice(-2).map((e) => e.text), ['late: x', 'All made.']); });
  test('a run left open by a restart settles once, with its answer', async () => {
    const t = { ...thread(), engine: { conv: 7, sub: 1, at: 'x' } }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], 'engine:runs': [{ pageId: PID, threadId: 't_1', space: '', conv: 7, sub: 1 }] } });
    const engine = { wait: async () => ({ status: 'done', answer: 5 }), answer: async () => 'Done after the restart.' };
    const a = await engineSettle(ctx, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1 }); const b = await engineSettle(ctx, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1 });
    assert.equal(a.entry.text, 'Done after the restart.'); assert.equal(b, null); const st = (await stored(ctx))[0]; assert.equal(st.entries.filter((e) => e.text === 'Done after the restart.').length, 1); assert.equal(st.engine.done, true); });
});

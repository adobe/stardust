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
// The tuner step (handlers.mjs tunerStep), reached the way the server reaches it: the `reply` route's stream, with a stub model.
// The stub answers the reply (messages.stream), the tuner call and the memory record (messages.create, told apart by their system prompt).
import { systemText } from '../src/cache.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, seedThread, stored, quiet, MODEL_OPS, TUNERS, THREADS_KEY } from './helpers.mjs';

const PATCH = { ops: [{ op: 'style', css: '.ev-hero h1 { font-size: 72px; }' }] };
const ANSWER = `<note>Made the title bigger.</note>\n<patch>${JSON.stringify(PATCH)}</patch>`;
const NO_CHANGE = '<note>Tune the size and the line height below.</note>';
const FAILED = 'The tuners could not be worked out this time: ask again (“let me tune …”).';
const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const tunersJson = (tuners, more = {}) => JSON.stringify({ tuners, ...more });
const SIZE = { label: 'Title size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 10, max: 160, step: 1, why: 'the request was about the size' };
const LINE = { label: 'Line height', selector: '.ev-hero h1', property: 'line-height', unit: '', min: 0.8, max: 2.4, step: 0.05, why: 'goes with the size' };

// tuners: what the tuner call does (a function of the request params, may be async, may never settle)
function stubLlm({ answer = ANSWER, tuners }) { const calls = { stream: 0, tuners: 0, memory: 0, other: 0 };
  return { calls, providers: { claude: { via: 'stub' } }, messages: {
    stream() { calls.stream += 1; return { async* [Symbol.asyncIterator]() { for (const part of [answer.slice(0, 20), answer.slice(20)]) yield { type: 'content_block_delta', delta: { type: 'text_delta', text: part } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
    async create(p) { const sys = systemText(p.system);
      if (/^You pick the hand controls \(tuners\)/.test(sys)) { calls.tuners += 1; calls.tunerRequest = p; return tuners(p); }
      if (/"changes"|ruledOut/.test(sys)) { calls.memory += 1; return text('{"target":"the title","changes":[],"ruledOut":[],"prefs":[],"open":""}'); }
      calls.other += 1; throw new Error('a model call the test did not expect'); } } }; }

// one reply, to its end (the stream, then the memory job): the events and the thread as stored
async function reply(ctx, body = {}) { return quiet(async () => {
  const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'Make the title bigger', target: { html: '<h1>Attend in person</h1>', css: '.ev-hero h1 { font-size: 64px; }' }, ...body });
  assert.ok(r.stream, `no stream: ${JSON.stringify(r.body)}`); const events = []; for await (const ev of r.stream) events.push(ev); await r.job;
  const threads = await stored(ctx); const t = threads.find((x) => x.id === 't_seed1'); return { events, threads, t, last: t?.entries[t.entries.length - 1], tn: events.find((e) => e.type === 'tuners') }; }); }
const fresh = (llm, env = {}) => makeCtx({ seed: { [THREADS_KEY]: [{ ...seedThread(), entries: [] }] }, env, llm });

describe('the tuner step: what the model answers', () => {
  test('tuner JSON: the set is on Stardust\'s entry, sent as a late event', async () => {
    const llm = stubLlm({ tuners: () => text(tunersJson([SIZE, LINE])) }); const { events, last, tn, t } = await reply(fresh(llm));
    assert.deepEqual(events.map((e) => e.type), ['design', 'text', 'text', 'result', 'tuners'], 'how the design system was read comes first (design.mjs)'); assert.equal(llm.calls.tuners, 1); assert.equal(llm.calls.other, 0);
    assert.equal(last.author, 'stardust'); assert.deepEqual(last.proposal.ops, PATCH.ops); assert.deepEqual(last.tuners.map((x) => x.property), ['font-size', 'line-height']); assert.equal(last.tuners[0].value, null, 'the page fills the values'); assert.ok(!('tunote' in last));
    assert.deepEqual(tn.entry, last); assert.equal(tn.thread.id, 't_seed1'); assert.ok(!t.busy, 'the thread is no longer marked busy'); assert.equal(t.entries.length, 2); });
  test('the tuner call gets the request, the note and the change', async () => {
    const llm = stubLlm({ tuners: () => text(tunersJson([SIZE])) }); await reply(fresh(llm)); const user = llm.calls.tunerRequest.messages[0].content;
    assert.match(user, /Designer's request: Make the title bigger/); assert.match(user, /Stardust's note: Made the title bigger\./); assert.match(user, /font-size: 72px/); assert.match(user, /<h1>Attend in person<\/h1>/); });
  test('JSON inside prose or a code fence is read', async () => {
    for (const out of [`Here you go:\n${tunersJson([SIZE])}\nEnjoy.`, `\`\`\`json\n${tunersJson([SIZE])}\n\`\`\``]) { const { last } = await reply(fresh(stubLlm({ tuners: () => text(out) }))); assert.equal(last.tuners.length, 1); assert.ok(!('tunote' in last)); } });
  test('the model\'s list goes through tunerList: six at most, bad ones named in the note', async () => {
    const props = ['font-size', 'line-height', 'letter-spacing', 'margin-top', 'margin-bottom', 'max-width', 'opacity', 'font-weight'].map((property) => ({ ...SIZE, property }));
    const { last } = await reply(fresh(stubLlm({ tuners: () => text(tunersJson([{ ...SIZE, label: 'Shadow', property: 'box-shadow' }, ...props])) }))); assert.equal(last.tuners.length, 6); assert.equal(last.tunote, 'No tuner for Shadow: not a number or a colour.'); });
  test('nothing to tune, with the model\'s reason: said in the entry, no set', async () => {
    const { last, tn } = await reply(fresh(stubLlm({ tuners: () => text(tunersJson([], { none: 'The change lives in a script.' })) }))); assert.equal(last.tunote, 'The change lives in a script.'); assert.ok(!('tuners' in last)); assert.equal(tn.entry.tunote, last.tunote); });
  test('an empty list without a reason, and a list of properties that have no tuner', async () => {
    assert.equal((await reply(fresh(stubLlm({ tuners: () => text(tunersJson([])) })))).last.tunote, 'No tuner for this: nothing in it is a number or a colour.');
    const { last } = await reply(fresh(stubLlm({ tuners: () => text(tunersJson([{ ...SIZE, label: 'Easing', property: 'transition-timing-function' }, { ...SIZE, label: 'Font', property: 'font-family' }])) }))); assert.equal(last.tunote, 'No tuner for Easing, Font: not a number or a colour.'); assert.ok(!('tuners' in last)); });
});

describe('the tuner step: a failure is said in the entry (tunote), never silent', () => {
  const failing = { 'unreadable text': () => text('I would tune the font size and maybe the line height.'), 'broken JSON': () => text('{"tuners":[{"label":"Title size",'), 'JSON of another shape': () => text('{"controls":[]}'), 'a JSON list': () => text('[]'), 'no text at all': () => ({ content: [], model: 'stub' }),
    'the call fails': async () => { throw new Error('529 overloaded'); }, 'the call fails at once': () => { throw new Error('no deployment'); } };
  for (const [name, tuners] of Object.entries(failing)) test(name, async () => {
    const llm = stubLlm({ tuners }); const { events, last, tn } = await reply(fresh(llm)); assert.equal(llm.calls.tuners, 1);
    assert.equal(last.tunote, FAILED); assert.ok(!('tuners' in last)); assert.deepEqual(last.proposal.ops, PATCH.ops, 'the answer and its change stay'); assert.equal(tn.entry.tunote, FAILED); assert.ok(!events.some((e) => e.type === 'error'), 'not an error of the reply'); });
  test('a call that never answers is given up after SL_TUNERS_MS', async () => {
    const llm = stubLlm({ tuners: () => new Promise(() => {}) }); const t0 = Date.now(); const { last, tn, t } = await reply(fresh(llm, { SL_TUNERS_MS: '40' })); const ms = Date.now() - t0;
    assert.equal(last.tunote, FAILED); assert.equal(tn.entry.tunote, FAILED); assert.ok(ms >= 35 && ms < 5000, `took ${ms} ms`); assert.ok(!t.busy); });
  test('a slow call inside the time still counts', async () => {
    const { last } = await reply(fresh(stubLlm({ tuners: () => new Promise((res) => { setTimeout(() => res(text(tunersJson([SIZE]))), 30); }) }), { SL_TUNERS_MS: '2000' })); assert.equal(last.tuners.length, 1); assert.ok(!('tunote' in last)); });
  test('a next answer that works clears nothing of the earlier one: each entry has its own note', async () => {
    let n = 0; const ctx = fresh(stubLlm({ tuners: () => { n += 1; return n === 1 ? text('nope') : text(tunersJson([SIZE])); } })); await reply(ctx); const { t } = await reply(ctx, { text: 'Bigger still' });
    const answers = t.entries.filter((e) => e.author === 'stardust'); assert.equal(answers.length, 2); assert.equal(answers[0].tunote, FAILED); assert.ok(!('tunote' in answers[1])); assert.equal(answers[1].tuners.length, 1); });
});

describe('the tuner step saves into the thread list as it is now', () => {
  // what happens on the server while the tuner call runs: another comment is made, this thread is resolved, a change is hidden
  const meanwhile = (ctx) => async () => { const list = await ctx.store.get(THREADS_KEY); const t = list.find((x) => x.id === 't_seed1'); t.resolved = true; t.label = 'Renamed meanwhile'; const e = t.entries.find((x) => x.proposal); e.proposal.shown = false;
    list.push({ ...seedThread({ id: 't_other' }), label: 'Made meanwhile' }); await ctx.store.put(THREADS_KEY, list); };
  test('with tuners: the comment made meanwhile and the switches flipped are kept', async () => {
    const ctx = fresh(null); const change = meanwhile(ctx); ctx.llm = stubLlm({ tuners: async () => { await change(); return text(tunersJson([SIZE])); } });
    const { threads, t, last, tn } = await reply(ctx); assert.deepEqual(threads.map((x) => x.id), ['t_seed1', 't_other']); assert.equal(threads[1].label, 'Made meanwhile'); assert.equal(threads[1].entries.length, 2);
    assert.equal(t.resolved, true); assert.equal(t.label, 'Renamed meanwhile'); assert.equal(last.proposal.shown, false); assert.equal(last.tuners.length, 1); assert.equal(tn.thread.resolved, true, 'the event carries the current thread'); });
  test('with a failure: the tunote is written into the current list too', async () => {
    const ctx = fresh(null); const change = meanwhile(ctx); ctx.llm = stubLlm({ tuners: async () => { await change(); return text('unreadable'); } });
    const { threads, t, last } = await reply(ctx); assert.deepEqual(threads.map((x) => x.id), ['t_seed1', 't_other']); assert.equal(t.resolved, true); assert.equal(last.proposal.shown, false); assert.equal(last.tunote, FAILED); });
  test('with nothing to tune: the same', async () => {
    const ctx = fresh(null); const change = meanwhile(ctx); ctx.llm = stubLlm({ tuners: async () => { await change(); return text(tunersJson([], { none: 'Only words changed.' })); } });
    const { threads, t, last } = await reply(ctx); assert.equal(threads.length, 2); assert.equal(t.resolved, true); assert.equal(last.tunote, 'Only words changed.'); });
  test('the comment deleted meanwhile: no event, and it stays deleted', async () => {
    const ctx = fresh(null); ctx.llm = stubLlm({ tuners: async () => { await ctx.store.put(THREADS_KEY, [seedThread({ id: 't_other' })]); return text(tunersJson([SIZE])); } });
    const { events, threads } = await reply(ctx); assert.ok(!events.some((e) => e.type === 'tuners')); assert.deepEqual(threads.map((x) => x.id), ['t_other']); assert.equal(threads[0].entries.length, 2); });
  test('the answer\'s entry removed meanwhile: no event, the rest untouched', async () => {
    const ctx = fresh(null); ctx.llm = stubLlm({ tuners: async () => { const list = await ctx.store.get(THREADS_KEY); list[0].entries = list[0].entries.filter((e) => e.author !== 'stardust'); await ctx.store.put(THREADS_KEY, list); return text(tunersJson([SIZE])); } });
    const { events, t } = await reply(ctx); assert.ok(!events.some((e) => e.type === 'tuners')); assert.deepEqual(t.entries.map((e) => e.author), ['designer']); });
});

describe('the tuner step: an answer without a change', () => {
  const withSet = (llm) => makeCtx({ seed: { [THREADS_KEY]: [seedThread()] }, llm });
  test('adds to the thread\'s latest set, which moves to this answer and keeps tuning the earlier change', async () => {
    const { t, last } = await reply(withSet(stubLlm({ answer: NO_CHANGE, tuners: () => text(tunersJson([SIZE, LINE])) })), { text: 'Let me tune the line height' });
    assert.ok(!last.proposal); assert.deepEqual(last.tuners.map((x) => x.property), ['font-size', 'line-height'], 'the earlier tuner first, no duplicate'); assert.equal(last.tuners[0].value, 64, 'with the value it had'); assert.equal(last.tunes, 'p_seed1');
    const first = t.entries.find((e) => e.id === 'e_star1'); assert.ok(!('tuners' in first)); assert.deepEqual(first.proposal.ops, MODEL_OPS()); });
  test('the tuned lines move with the set', async () => {
    const th = seedThread(); th.entries[1].tuned = ['Title size 64 → 80 px']; const ctx = makeCtx({ seed: { [THREADS_KEY]: [th] }, llm: stubLlm({ answer: NO_CHANGE, tuners: () => text(tunersJson([LINE])) }) });
    const { t, last } = await reply(ctx, { text: 'Let me tune the line height' }); assert.deepEqual(last.tuned, ['Title size 64 → 80 px']); assert.ok(!('tuned' in t.entries.find((e) => e.id === 'e_star1'))); });
  test('a set that moves holds 24 at most: the earlier ones first, then the new ones that fit', async () => {
    const th = seedThread(); th.entries[1].tuners = Array.from({ length: 21 }, (_, i) => ({ ...TUNERS()[0], selector: `.ev-hero .p${i}`, by: 'card' }));
    const more = ['line-height', 'letter-spacing', 'gap', 'opacity', 'font-weight'].map((property) => ({ ...LINE, property }));
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [th] }, llm: stubLlm({ answer: NO_CHANGE, tuners: () => text(tunersJson(more)) }) }); const { last } = await reply(ctx, { text: 'Let me tune the rest' });
    assert.equal(last.tuners.length, 24); assert.deepEqual(last.tuners.slice(0, 21).map((x) => x.selector), th.entries[1].tuners.map((x) => x.selector)); assert.equal(last.tuners[0].by, 'card', 'as it was kept');
    assert.deepEqual(last.tuners.slice(21).map((x) => x.property), ['line-height', 'letter-spacing', 'gap']); });
  test('the call is told no change was made', async () => { const llm = stubLlm({ answer: NO_CHANGE, tuners: () => text(tunersJson([LINE])) }); await reply(withSet(llm), { text: 'Let me tune the line height' }); assert.match(llm.calls.tunerRequest.messages[0].content, /No change was made/); });
  test('no earlier set: the answer starts one', async () => { const { last } = await reply(fresh(stubLlm({ answer: NO_CHANGE, tuners: () => text(tunersJson([LINE])) })), { text: 'Let me tune the line height' }); assert.deepEqual(last.tuners.map((x) => x.property), ['line-height']); assert.ok(!('tunes' in last)); });
  test('a failure leaves the earlier set where it was', async () => { const { t, last } = await reply(withSet(stubLlm({ answer: NO_CHANGE, tuners: () => text('?') })), { text: 'Let me tune the line height' }); assert.equal(last.tunote, FAILED); assert.ok(!('tuners' in last)); assert.deepEqual(t.entries.find((e) => e.id === 'e_star1').tuners, TUNERS()); });
  test('an answer with a change starts its own set and leaves the earlier one', async () => { const { t, last } = await reply(withSet(stubLlm({ tuners: () => text(tunersJson([LINE])) })), { text: 'And looser lines' }); assert.deepEqual(last.tuners.map((x) => x.property), ['line-height']); assert.ok(!('tunes' in last)); assert.deepEqual(t.entries.find((e) => e.id === 'e_star1').tuners, TUNERS()); });
});

describe('the tuner step: when it does not run', () => {
  test('no model on the server: the reply is refused, nothing is asked', async () => { const ctx = fresh(null); const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'Make the title bigger' }); assert.equal(r.status, 503); });
  test('with env.SL_CODE and no code: 401 before any model call', async () => { const llm = stubLlm({ tuners: () => text(tunersJson([SIZE])) }); const ctx = fresh(llm, { SL_CODE: 'max-2026' }); const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'Make the title bigger' }); assert.equal(r.status, 401); assert.deepEqual(llm.calls, { stream: 0, tuners: 0, memory: 0, other: 0 }); assert.deepEqual(ctx.store.puts, []); });
});

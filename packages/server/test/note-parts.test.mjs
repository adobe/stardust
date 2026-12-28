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
// The reply in parts (handlers.mjs noteOf, didOf, finish; the engine's page change): what was done in a few words, the note at 20 words.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { noteOf, didOf, engineHost } from '../src/handlers.mjs';
import { parseParts } from '../src/llm.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const w = (n, end = '') => Array.from({ length: n }, (_, i) => `w${i}`).join(' ') + end;
const count = (t) => t.trim().split(/\s+/).length;

describe('noteOf', () => {
  for (const n of [12, 20]) test(`${n} words stay as they are, uncounted`, () => assert.deepEqual(noteOf(w(n)), { text: w(n) }));
  for (const n of [21, 34]) test(`a sentence of ${n} words is a little long: it is kept whole, and counted`, () => assert.deepEqual(noteOf(w(n)), { text: w(n), over: n }));
  test('a longer one ends at the end of a clause', () => assert.deepEqual(noteOf(`${w(12, ';')} ${w(9, ',')} ${w(30, '.')}`), { text: `${w(12, ';')} ${w(9, '.')}`, over: 51 }));
  for (const n of [35, 60]) test(`${n} words are cut at 20, and the count is kept`, () => assert.deepEqual(noteOf(w(n)), { text: `${w(20)}…`, over: n }));
  test('two sentences that fit are kept whole, the third left out', () => { const t = `${w(8, '.')} ${w(7, '.')} ${w(9, '.')}`; assert.deepEqual(noteOf(t), { text: `${w(8, '.')} ${w(7, '.')}`, over: 24 }); });
  test('sentences that hold too little are not the note: "Done." and "Set to approx." before a long one', () => {
    const done = noteOf(`Done. ${w(41, '.')}`); assert.equal(count(done.text), 20); assert.match(done.text, /^Done\. w0 .*…$/); assert.equal(done.over, 42);
    assert.match(noteOf(`Set to approx. 12 px ${w(20)}`).text, /^Set to approx\. 12 px w0/); });
});
describe('didOf', () => {
  test('plain words: no full stop, no markup, no control or direction marks', () => { assert.equal(didOf(' Made the heading bolder. '), 'Made the heading bolder'); assert.equal(didOf('Made <b>the</b> heading\u202e\u0007 bolder…'), 'Made the heading bolder'); assert.equal(didOf('<img src=x'), 'img src=x'); assert.equal(didOf(null), ''); });
  test('60 characters at most, cut at a word', () => { const t = didOf('Moved the picture to the left of the words and made it smaller than it was'); assert.ok(t.length <= 60); assert.equal(t, 'Moved the picture to the left of the words and made it'); assert.equal(didOf('x'.repeat(80)).length, 60); });
  test('parseParts reads the part; none when the model wrote none', () => { assert.equal(parseParts('<did>Made it bolder</did><note>x</note>').did, 'Made it bolder'); assert.equal(parseParts('<note>x</note>').did, null); });
});

const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const llmOf = (answers) => { const calls = []; return { calls, providers: { claude: { via: 'stub' } }, messages: {
  stream(p) { calls.push(p); const a = answers[Math.min(calls.length, answers.length) - 1]; return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: a } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
  async create() { return text('{"tuners":[],"none":"nothing to tune"}'); } } }; };
const PATCH = '<patch>{"ops":[{"op":"style","css":".hero h1 { font-weight: 700; }"}]}</patch>';
const thread = () => ({ id: 't_1', kind: 'designer', selector: '.hero h1', label: 'Heading', entries: [] });
const replied = (ctx, body = {}) => quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'make it bolder', target: { html: '<h1></h1>', css: '' }, ...body }); assert.ok(r.stream, JSON.stringify(r.body)); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev.find((e) => e.type === 'result')?.entry; });

describe('a reply\'s entry', () => {
  test('a change says what it did, and its note when far too long is held to 20 words with the model\'s count', async () => {
    const llm = llmOf([`<did>Made the heading bolder.</did><note>${w(41)}</note>${PATCH}`]); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm }); const e = await replied(ctx);
    assert.equal(e.did, 'Made the heading bolder'); assert.equal(count(e.text), 20); assert.equal(e.over, 41); assert.deepEqual((await stored(ctx))[0].entries.at(-1).did, e.did);
    assert.match(JSON.stringify(llm.calls[0].system), /<did>what you did, 2 to 6 words, a verb first/); });
  test('no <did>, a short note: neither field', async () => { const e = await replied(makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llmOf([`<note>Bolder.</note>${PATCH}`]) })); assert.ok(!('did' in e) && !('over' in e)); });
  test('an answer with no change did nothing, and keeps its 30 words', async () => { const e = await replied(makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llmOf([`<did>Explained it</did><note>${w(28)}</note>`]) })); assert.ok(!('did' in e) && !('over' in e)); assert.equal(count(e.text), 28); });
  test('a repair starts from nothing: the first change\'s words, count and values are gone', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llmOf([`<did>Made it bolder</did><note>${w(31)}</note>${PATCH}`, `<note>Bolder, one line.</note>${PATCH}`]) }); const e = await replied(ctx);
    const kept = await post(ctx, 'proposal/values', { threadId: 't_1', entryId: e.id, proposalId: e.proposal.id, values: [{ sel: 'h1', prop: 'font-size', label: 'font-size', from: '40', to: '58 px' }] }); assert.equal(kept.body.entry.values.length, 1);
    await replied(ctx, { text: undefined, repair: { entryId: e.id, findings: ['it overflows'] } }); const now = (await stored(ctx))[0].entries.find((x) => x.id === e.id);
    assert.equal(now.text, 'Bolder, one line.'); assert.ok(now.repaired); for (const k of ['did', 'over', 'values']) assert.ok(!(k in now), k); });
  test('on the engine the same: with did, without, and a placed block with its own length', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const doc = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: null, reach: null, packKey: null, mine: [] }; const patch = '{"ops":[{"op":"style","css":".hero h1 { color: red; }"}]}';
    await host.made(doc, 'page', { note: w(41), did: 'Made it warmer.', patch }, 'k1'); await host.made(doc, 'page', { note: 'Warmer.', patch }, 'k2'); const [a, b] = (await stored(ctx))[0].entries;
    assert.equal(a.did, 'Made it warmer'); assert.equal(a.over, 41); assert.equal(count(a.text), 20); assert.ok(!('did' in b) && !('over' in b)); });
});

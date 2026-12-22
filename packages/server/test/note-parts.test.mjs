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
// The reply in parts, on the server: the note of a page's change held to 20 words in whole sentences (noteOf, with the count it ran to),
// and what was done in a few words (`did`: the <did> part of the one call, the `did` of the engine's change), as both writers keep them on
// the entry (handlers.mjs finish and the engine host's made).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { noteOf, didOf, engineHost } from '../src/handlers.mjs';
import { parseParts } from '../src/llm.mjs';
import { makeCtx, post, seedThread, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

// n words in one sentence; sentences of given lengths
const one = (n) => `${Array.from({ length: n }, (_, i) => `w${i + 1}`).join(' ')}.`;
const count = (t) => t.trim().split(/\s+/).length;
const said = (...lengths) => lengths.map((n, i) => `${Array.from({ length: n }, (_, j) => `s${i + 1}w${j + 1}`).join(' ')}.`).join(' ');

describe('didOf: plain words only', () => {
  test('markup gives none; control and direction characters become a space; a cut falls between two words', () => {
    assert.equal(didOf('<img src=x onerror=alert(1)>'), ''); assert.equal(didOf('<b>Made</b> it bolder'), '');
    assert.equal(didOf('Made\u0000 the\u202e heading bolder.'), 'Made the heading bolder');
    const long = didOf('Made the heading bolder and the paragraph under it a little smaller than before'); assert.ok(long.length <= 60); assert.match(long, /^Made the heading bolder and the paragraph under it a little$/); });
});
describe('noteOf: the note of a page\'s change', () => {
  test('whole sentences that say too little give way to 20 words', () => {
    const r = noteOf(`Done. ${one(20)}`); assert.equal(count(r.text), 20); assert.match(r.text, /^Done\. w1 .*…$/); assert.equal(r.over, 21);
    const a = noteOf('Raised the size by approx. 12 px and the weight to 600 so that the heading stands over the paragraph under it and the button beside it reads second'); assert.equal(count(a.text), 20); assert.match(a.text, /^Raised the size by approx\. 12 px/); });
  test('12 words and 20 words are kept as they are, with no count', () => {
    for (const n of [12, 20]) { const r = noteOf(one(n)); assert.equal(r.text, one(n)); assert.equal(count(r.text), n); assert.ok(!('over' in r), `${n} words: no count`); } });
  test('21 words and 40 words in one sentence are cut at 20 words, and the count is what the model wrote', () => {
    for (const n of [21, 40]) { const r = noteOf(one(n)); assert.equal(count(r.text), 20); assert.match(r.text, /^w1 .* w20…$/); assert.equal(r.over, n); } });
  test('two sentences that fit are kept whole; a third that does not fit is left out', () => {
    const r = noteOf(said(8, 9, 7)); assert.equal(r.text, said(8, 9)); assert.match(r.text, /\.$/); assert.equal(count(r.text), 17); assert.equal(r.over, 24);
    assert.deepEqual(noteOf(said(8, 12)), { text: said(8, 12) }, '20 words in two sentences: nothing is cut'); });
  test('a first sentence that is too long by itself is cut by words', () => { const r = noteOf(said(26, 3)); assert.equal(count(r.text), 20); assert.match(r.text, /…$/); assert.equal(r.over, 29); });
  test('the spaces and line breaks of the model are one space each; no note is no text', () => {
    assert.deepEqual(noteOf('  Made   the title\nbigger. '), { text: 'Made the title bigger.' }); assert.deepEqual(noteOf(''), { text: '' }); assert.deepEqual(noteOf(null), { text: '' }); });
  test('with references the note keeps its 45 words, and no count', () => {
    assert.deepEqual(noteOf(one(40), { refs: 2 }), { text: one(40) }); const r = noteOf(one(50), { refs: 1 }); assert.equal(count(r.text), 45); assert.match(r.text, /…$/); assert.ok(!('over' in r)); });
  test('what the engine makes besides keeps 45 words, the one call\'s other notes 30', () => {
    assert.deepEqual(noteOf(one(45), { kind: 'made' }), { text: one(45) }); assert.equal(count(noteOf(one(60), { kind: 'made' }).text), 45);
    assert.deepEqual(noteOf(one(30), { kind: 'answer' }), { text: one(30) }); const r = noteOf(one(31), { kind: 'answer' }); assert.equal(count(r.text), 30); assert.ok(!('over' in r)); });
});

describe('did: what was done, in a few words', () => {
  test('it is read from its tag; none written is null', () => {
    assert.equal(parseParts('<title>Hero heading weight</title>\n<did>Made the heading bolder</did>\n<note>Semibold now.</note>').did, 'Made the heading bolder');
    assert.equal(parseParts('<title>Hero heading weight</title><note>Semibold now.</note>').did, null); });
  test('the closing full stop goes, it is one line, and it is cut at 60 characters at most, between two words', () => {
    assert.equal(didOf('Made the heading bolder.'), 'Made the heading bolder'); assert.equal(didOf(' Made the\n heading   bolder… '), 'Made the heading bolder');
    const long = didOf(`Made ${'the heading much bolder and '.repeat(6)}larger.`); assert.ok(long.length <= 60 && long.length > 50, 'cut at 60 characters at most, between two words'); assert.match(long, /^Made the heading much bolder and the heading much bolder and$/);
    for (const none of [undefined, null, '', '  ', '.', 7, {}, ['Made it']]) assert.equal(didOf(none), ''); });
});

// the one call, with a stub model that answers the tagged text given
const model = (answer) => ({ providers: { claude: { via: 'stub' } }, messages: {
  stream() { return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: {} }) }; },
  async create() { return { content: [{ type: 'text', text: '{"tuners":[],"none":"nothing to tune","target":"","changes":[],"ruledOut":[],"prefs":[],"open":""}' }], stop_reason: 'end_turn', usage: {} }; } } });
const PATCH = '<patch>{"ops":[{"op":"style","css":"h1{font-weight:700}"}]}</patch>';
async function reply(answer) { const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedThread({ proposal: false, tuners: false })] }, llm: model(answer) });
  return quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'Make the heading bolder', target: { html: '<h1>Hi</h1>' } }); assert.ok(r.stream, `no stream: ${JSON.stringify(r.body)}`);
    const events = []; for await (const ev of r.stream) events.push(ev); await r.job; const result = events.find((e) => e.type === 'result'); const kept = (await stored(ctx))[0].entries.find((e) => e.id === result.entry.id); return { result, kept }; }); }

describe('the one call keeps the parts on the entry', () => {
  test('a change with <did>: the entry carries it, in the result and as stored', async () => {
    const { result, kept } = await reply(`<title>Hero heading weight</title>\n<did>Made the heading bolder.</did>\n<note>The heading is bold now.</note>\n${PATCH}`);
    assert.equal(result.entry.did, 'Made the heading bolder'); assert.equal(kept.did, 'Made the heading bolder'); assert.equal(kept.text, 'The heading is bold now.'); assert.ok(!('over' in kept)); assert.ok(!('values' in kept)); });
  test('a change with no <did>: the entry has none', async () => { const { kept } = await reply(`<note>The heading is bold now.</note>\n${PATCH}`); assert.ok(kept.proposal); assert.ok(!('did' in kept)); });
  test('<did> with no change is not kept: nothing was done', async () => { const { kept } = await reply('<did>Made the heading bolder</did>\n<note>Which heading do you mean?</note>'); assert.equal(kept.proposal, undefined); assert.ok(!('did' in kept)); });
  test('a note of 31 words on a change comes back as whole sentences within 20 words, with the count', async () => {
    const note = said(9, 22); const { result, kept } = await reply(`<did>Made the heading bolder</did>\n<note>${note}</note>\n${PATCH}`);
    assert.equal(kept.text, said(9)); assert.equal(kept.over, 31); assert.equal(result.entry.over, 31); assert.equal(kept.proposal.note, `${note.split(' ').slice(0, 30).join(' ')}…`, 'the change\'s own note is kept as before'); });
  test('a long answer with no change keeps the 30 words it had, and no count', async () => { const { kept } = await reply(`<note>${one(26)}</note>`); assert.equal(kept.text, one(26)); assert.ok(!('over' in kept)); });
});

describe('the engine\'s change', () => {
  const thread = () => ({ id: 't_1', kind: 'designer', selector: '.hero h1', label: 'Heading', createdAt: '2026-12-12T10:00:00.000Z', entries: [{ id: 'e_d1', author: 'designer', text: 'make it bolder', at: '2026-12-12T10:00:00.000Z' }] });
  const DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: null, reach: null, packKey: null, mine: [] };
  const patch = JSON.stringify({ ops: [{ op: 'style', css: '.hero h1 { font-weight: 700; }' }] });
  const made = async (args, kind = 'page', doc = DOC) => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const r = await host.made(doc, kind, args, 'k1'); return { r, e: (await stored(ctx))[0].entries.at(-1) }; };
  test('with did: the entry carries it, its full stop gone', async () => { const { r, e } = await made({ note: 'The heading is bold now.', did: 'Made the heading bolder.', patch }); assert.match(r.text, /^Change made/);
    assert.equal(e.did, 'Made the heading bolder'); assert.equal(e.text, 'The heading is bold now.'); assert.ok(!('over' in e)); });
  test('without did: the entry has none', async () => { const { e } = await made({ note: 'The heading is bold now.', patch }); assert.ok(e.proposal); assert.ok(!('did' in e)); });
  test('a note of 31 words is held to whole sentences within 20 words, with the count', async () => { const { e } = await made({ note: said(9, 22), patch }); assert.equal(e.text, said(9)); assert.equal(e.over, 31); });
  test('a look keeps its 45 words and takes no did', async () => {
    const { e } = await made({ class: 'quiet', note: one(26), did: 'Made a quiet look', css: '.cards h3 { font-weight: 400; }' }, 'look', { ...DOC, block: 'cards', own: [], looks: [], reach: { level: 'block', block: 'cards' } });
    assert.equal(e.text, `quiet: ${one(26)}`); assert.ok(!('over' in e)); assert.ok(!('did' in e)); });
});

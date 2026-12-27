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
// The moves (moves.mjs, docs/AGENT.md "The moves"): the closed list and its check; the agent's tool on the engine and the tag of the one
// call, offered and taken only for a request that says it runs them; three a request at most, one of them undo; a page known only from
// what the server itself read.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MOVES, VIEWS, WIDTHS, MOVES_MAX, moveOf, movesIn, moveSays, pageKnown } from '../src/moves.mjs';
import { engineHost } from '../src/handlers.mjs';
import { createEngine } from '../src/engine.mjs';
import { nodeStore } from '../src/engine-node.mjs';
import { parseParts, system } from '../src/llm.mjs';
import { systemText } from '../src/cache.mjs';
import { makeCtx, post, stored, quiet, PID, URL_ATTEND, THREADS_KEY } from './helpers.mjs';

const T = '2026-12-22T10:00:00.000Z';
const thread = (entries = [{ id: 'e_1', author: 'designer', text: 'where are the cards?', at: T }]) => ({ id: 't_1', sourceId: null, kind: 'designer', selector: '.cards', label: 'Cards', quiet: false, createdAt: T, resolved: false, entries });
const SITE = { 'blockusage2:example/demo': { usage: { cards: 2 }, where: { cards: ['/attend', '/pricing'] }, content: [{ path: '/attend', title: 'Attend' }, { path: '/pricing', title: 'Pricing' }], pages: 2, at: new Date().toISOString() }, 'siteindex:example/demo': { from: 'index', whole: true, rows: [{ path: '/attend', title: 'Attend' }, { path: '/pricing', title: 'Pricing' }] } };
const DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, path: '/attend', space: '', block: 'cards', kind: 'page', moves: true };

describe('the list', () => {
  test('eight moves, and none that reaches other people', () => { assert.deepEqual(MOVES, ['point', 'view', 'width', 'card', 'page', 'versions', 'undo', 'block']); assert.deepEqual(VIEWS, ['site', 'board', 'full', 'used']); assert.deepEqual(WIDTHS, ['desktop', 'tablet', 'phone']); });
  test('each well formed, trimmed to what its kind takes', () => {
    for (const [raw, out] of [[{ move: ' point ', selector: ' main > .hero h1 ', path: '/x' }, { move: 'point', selector: 'main > .hero h1' }], [{ move: 'view', view: 'used' }, { move: 'view', view: 'used' }], [{ move: 'width', width: 'phone', note: 'x' }, { move: 'width', width: 'phone' }],
      [{ move: 'card', thread: 't_abc1' }, { move: 'card', thread: 't_abc1' }], [{ move: 'page', path: '/products/list.html' }, { move: 'page', path: '/products/list.html' }], [{ move: 'page', path: '/' }, { move: 'page', path: '/' }], [{ move: 'versions', selector: 'a' }, { move: 'versions' }], [{ move: 'undo', times: 3 }, { move: 'undo' }], [{ move: 'block', block: ' Route-finder ', path: '/x' }, { move: 'block', block: 'route-finder' }]]) assert.deepEqual(moveOf(raw), out); });
  test('anything else is no move', () => {
    for (const m of ['save', 'write', 'approve', 'remove', 'do', 'send', 'signin', 'constructor', '__proto__', '']) assert.equal(moveOf({ move: m, selector: 'h1', path: '/a', thread: 't_1' }), null, m);
    for (const raw of [null, undefined, 'point', 7, {}, { move: ['point'], selector: 'h1' }]) assert.equal(moveOf(raw), null);
    for (const s of ['', 'a<img src=x>', 'h1 { color: red }', 'h1; x', 'x'.repeat(301), 'h1\n', ['h1'], 'a`b`']) { if (s === 'h1\n') continue; assert.equal(moveOf({ move: 'point', selector: s }), null, String(s)); } assert.equal(moveOf({ move: 'point', selector: 'a\nb' }), null);
    assert.equal(moveOf({ move: 'view', view: 'code' }), null); assert.equal(moveOf({ move: 'width', width: '390' }), null); assert.equal(moveOf({ move: 'card', thread: 't_1"]' }), null); });
  test('a page is a path of this site: no host, no second /, no \\, no query, no fragment', () => {
    for (const p of ['https://other.example/a', '/a?sl-variants', '/a?sl-ask=x', '/a#b', '//host/x', '/\\host', '\\\\host', '/.//host', '/a//b', '/a/..//host', 'a', 'javascript:alert(1)', '/a b', '/a\tb', '/\u0000', '/<b>', `/${'a'.repeat(300)}`, null, 3]) assert.equal(moveOf({ move: 'page', path: p }), null, String(p)); });
  test('a `known` that comes in is dropped', () => assert.deepEqual(moveOf({ move: 'page', path: '/pricing', known: true }), { move: 'page', path: '/pricing' }));
  test('known: only a page on the site\'s own list as this server read it; never a browser\'s, never one only linked from a page', () => { const list = { from: 'index', rows: [{ path: '/pricing' }] };
    assert.equal(pageKnown('/pricing', list), true); assert.equal(pageKnown('/pricing/', { ...list, from: 'sitemap' }), true); assert.equal(pageKnown('/nowhere', list), false); assert.equal(pageKnown('/pricing', { ...list, by: 'browser' }), false); assert.equal(pageKnown('/pricing', { ...list, from: 'links' }), false); assert.equal(pageKnown('/pricing', null), false); });
  test('three since the last request, one of them undo', () => { const m = (move) => ({ author: 'stardust', move: { move } }); const ask = { author: 'designer', text: 'x' }; assert.equal(MOVES_MAX, 3);
    assert.equal(movesIn([ask, m('point'), m('width')], { move: 'card' }), null); assert.match(movesIn([ask, m('point'), m('width'), m('card')], { move: 'view' }), /Three moves/); assert.match(movesIn([ask, m('undo')], { move: 'undo' }), /one of them undo/);
    assert.equal(movesIn([ask, m('undo'), m('point'), m('width'), ask], { move: 'undo' }), null, 'a new request starts again'); });
  test('each has its words', () => { for (const m of [{ move: 'point' }, ...VIEWS.map((view) => ({ move: 'view', view })), { move: 'width', width: 'phone' }, { move: 'card' }, { move: 'page', path: '/a' }, { move: 'versions' }, { move: 'undo' }, { move: 'block', block: 'cards' }]) assert.match(moveSays(m) || '', /^(Point|Show|Open|Take)\b/, 'as asked for: nothing says it was done'); });
});

describe('the agent\'s tool, where its call becomes an entry (engineHost)', () => {
  const world = (doc = {}) => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], ...SITE } }); const host = engineHost(ctx.store); return { ctx, made: (args, id) => host.made({ ...DOC, ...doc }, 'move', args, id), entries: async () => (await stored(ctx))[0].entries.slice(1) }; };
  test('a move on the list is an entry with what it showed; the same call again finds it', async () => { const w = world();
    assert.deepEqual(await w.made({ move: 'point', selector: '.cards', note: 'The <b>three</b> cards' }, 'c1'), { text: 'Asked for. Go on.' }); assert.match((await w.made({ move: 'point', selector: '.cards' }, 'c1')).text, /^Already asked for/);
    const [e, ...more] = await w.entries(); assert.equal(more.length, 0); assert.equal(e.author, 'stardust'); assert.equal(e.text, 'The three cards'); assert.match(e.id, /^e_/); assert.equal(e.callId, 'c1', 'the same entry whenever the run is followed again: known by its id'); assert.deepEqual(e.move, { move: 'point', selector: '.cards' }); });
  test('one that is not on it writes nothing; the fourth and a second undo are refused', async () => { const w = world();
    assert.match((await w.made({ move: 'save' }, 'c0')).text, /not one of the moves/); assert.deepEqual(await w.entries(), []);
    await w.made({ move: 'undo' }, 'c1'); assert.match((await w.made({ move: 'undo' }, 'c2')).text, /one of them undo/); await w.made({ move: 'versions' }, 'c3'); await w.made({ move: 'width', width: 'phone' }, 'c4');
    assert.match((await w.made({ move: 'view', view: 'full' }, 'c5')).text, /Three moves/); assert.deepEqual((await w.entries()).map((e) => e.move.move), ['undo', 'versions', 'width']); });
  test('a page the server knows goes by itself; any other is a button', async () => { const w = world();
    assert.equal((await w.made({ move: 'page', path: '/pricing' }, 'c1')).text, 'Asked for. Go on.'); assert.match((await w.made({ move: 'page', path: '/nowhere', known: true }, 'c2')).text, /^Offered as a button/);
    assert.deepEqual((await w.entries()).map((e) => e.move), [{ move: 'page', path: '/pricing', known: true }, { move: 'page', path: '/nowhere' }]); });
  test('not for a request that did not say it runs them', async () => { const w = world({ moves: undefined }); assert.match((await w.made({ move: 'versions' }, 'c1')).text, /not available/); assert.deepEqual(await w.entries(), []); });
});

// the engine itself, its provider's address answered here: no model, no network. Each answer is one stream of the provider's events
const sse = (blocks, stop) => new Response([['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
  ...blocks.flatMap((b, index) => [['content_block_start', { index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } }], ['content_block_delta', { index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }], ['content_block_stop', { index }]]),
  ['message_delta', { delta: { stop_reason: stop }, usage: { output_tokens: 1 } }], ['message_stop', {}]].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
// the tools a request leaves the model with: the ones it lists, then what its messages add and take away since
const toolsOf = (body) => { const names = new Set(body.tools.map((t) => t.name)); for (const b of body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []))) { if (b.type === 'tool_addition') names.add(b.tool.definition?.name || b.tool.name); if (b.type === 'tool_removal') names.delete(b.tool.name); } return [...names].filter((n) => !n.startsWith('__')).sort(); };
describe('the tool on the engine', () => {
  const was = globalThis.fetch; after(() => { globalThis.fetch = was; });
  test('offered per request: with moves: true the run has it and its call is an entry; the next request without it has the tools it always had', async () => {
    const asked = []; globalThis.fetch = async (u, init) => { const url = String(u?.url || u); assert.match(url, /^https:\/\/api\.anthropic\.com\//, url); const body = JSON.parse(init?.body ?? await u.text()); asked.push(toolsOf(body));
      return asked.length === 1 ? sse([{ type: 'tool_use', id: 'toolu_1', name: 'move', input: { move: 'point', selector: '.cards', note: 'the cards' } }], 'tool_use') : sse([{ type: 'text', text: 'There they are.' }], 'end_turn'); };
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-moves-')); const { storage, database } = await nodeStore(path.join(dir, 'engine.sqlite')); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], ...SITE } }); const host = engineHost(ctx.store); const { made } = host;
    const engine = await quiet(() => createEngine({ storage, database, env: { ANTHROPIC_API_KEY: 'sk-test-not-used' }, host: { made } }));
    try { const run = async (doc, convId, input) => { const r = await engine.start({ kind: 'page', convId, model: 'claude-opus-5-5', doc: { system: 'S', target: {}, ...doc }, input }); assert.equal((await engine.wait(r.subId)).status, 'done'); return r.convId; };
      const id = await quiet(() => run(DOC, null, 'where are the cards?')); assert.equal(asked.length, 2); assert.ok(asked[0].includes('move'));
      assert.deepEqual((await stored(ctx))[0].entries.at(-1).move, { move: 'point', selector: '.cards' });
      const { moves, ...plain } = DOC; await quiet(() => run(plain, id, 'thanks')); assert.deepEqual(asked[2], asked[0].filter((n) => n !== 'move'), 'the same conversation, asked by an overlay without them');
      await quiet(() => run(DOC, id, 'and where now?')); assert.deepEqual(asked[3], asked[0]);
      const other = await quiet(() => run(plain, null, 'x')); assert.notEqual(other, id); assert.ok(!asked[4].includes('move')); }
    finally { await engine.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); globalThis.fetch = was; } });
});

describe('the tag in the one call', () => {
  const ANSWER = '<note>They are under the hero.</note>\n<move>{"move":"point","selector":".cards","note":"the cards"}</move><move>{"move":"save"}</move>\n<move>{"move":"page","path":"/pricing"}</move>';
  const llm = () => ({ asked: [], providers: { claude: { via: 'stub' } }, messages: { stream(p) { llm.last = p; const text = ANSWER; return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text } }; }, finalMessage: async () => ({ content: [{ type: 'text', text }], usage: {}, stop_reason: 'end_turn' }) }; }, async create() { return { content: [{ type: 'text', text: '{}' }], usage: {} }; } } });
  const ask = async (body) => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread([])], ...SITE }, llm: llm() }); const events = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'where are the cards?', target: { html: '<ul class="cards"></ul>' }, ...body }); const out = []; for await (const ev of r.stream) out.push(ev); await r.job; return out; }); return { ctx, events, system: systemText(llm.last.system) }; };
  test('read from the answer as written', () => { assert.deepEqual(parseParts(ANSWER).moves.map((m) => m.move), ['point', 'save', 'page']); assert.deepEqual(parseParts('<note>x</note>').moves, []); assert.deepEqual(parseParts('<move>not json</move>').moves, []); });
  test('with moves: true each is an entry before the answer; one that is not a move is left out, and no tag is left in the words', async () => { const { ctx, events, system: s } = await ask({ moves: true });
    assert.match(s, /Showing instead of telling/); assert.match(s, /in a tag of its own: <move>/); const list = (await stored(ctx))[0].entries; assert.deepEqual(list.map((e) => e.move?.move || e.author), ['designer', 'point', 'page', 'stardust']); assert.equal(list[2].move.known, true);
    assert.equal(list.at(-1).text, 'They are under the hero.'); assert.deepEqual(events.filter((e) => e.type === 'result').map((e) => e.entry.move?.move || 'answer'), ['point', 'page', 'answer']); });
  test('without it the prompt says nothing of them and none is taken', async () => { const { ctx, system: s } = await ask({}); assert.doesNotMatch(s, /Showing instead of telling|<move>/); assert.ok((await stored(ctx))[0].entries.every((e) => !e.move)); });
  test('the engine\'s wording names the tool, the one call\'s the tag', () => { assert.match(systemText(system({ pageName: 'Home', tools: true, moves: true })), /call move/); assert.doesNotMatch(systemText(system({ pageName: 'Home', tools: true, moves: true })), /<move>/); });
});

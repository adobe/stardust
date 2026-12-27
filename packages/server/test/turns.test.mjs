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
// Two writes at once on one page: each keeps its own comment and nothing of the others is lost (handlers.mjs pageTurn, caughtUp). The store
// here answers slowly, as a host's does, so writes that do not take turns do overlap.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, engineHost, turnLimit } from '../src/handlers.mjs';
import { makeCtx, post, seedThread, stored, quiet, TUNERS, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
// a model whose answer waits until it is let go
function heldLlm(answer = '<title>Bigger</title><note>Bigger.</note><patch>{"ops":[{"op":"style","css":".ev-hero h1 { font-size: 80px; }"}]}</patch>') { let go; const open = new Promise((r) => { go = r; }); let began; const begun = new Promise((r) => { began = r; });
  return { go, begun, llm: { providers: { claude: { via: 'stub' } }, messages: {
    stream() { return { async* [Symbol.asyncIterator]() { began(); await open; yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
    async create() { return text('{"tuners":[],"none":"nothing to tune"}'); } } } }; }
// three comments on one page, each with a change; every request its own ctx on the one slow store
function page(llm = null) { const base = makeCtx({ seed: { [THREADS_KEY]: ['a', 'b', 'c'].map((k) => { const t = seedThread({ id: `t_${k}` }); t.entries.forEach((e) => { e.id += k; }); t.entries[1].proposal.id += k; return t; }) }, llm });
  const raw = base.store; const store = { ...raw, puts: raw.puts, get: async (k) => { await wait(4); return raw.get(k); }, put: async (k, v, o) => { await wait(4); return raw.put(k, v, o); } };
  return { base, ask: (route, body, more = {}) => post({ ...base, store, ...more }, route, body), store }; }
const tune = (k, value) => ({ threadId: `t_${k}`, entryId: `e_star1${k}`, tuners: [{ ...TUNERS()[0], value }], tuned: [`Title size 64 → ${value} px`] });
const valueOf = (list, k) => list.find((t) => t.id === `t_${k}`).entries[1].tuners[0].value;
const drain = async (r) => { assert.ok(r.stream, JSON.stringify(r.body)); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev; };

describe('the routes that change a comment take turns', () => {
  test('three sliders on three comments, kept together: all three hold', async () => { const { base, ask } = page(); await Promise.all([ask('proposal/tune', tune('a', 70)), ask('proposal/tune', tune('b', 71)), ask('proposal/tune', tune('c', 72))]);
    const list = await stored(base); assert.deepEqual(['a', 'b', 'c'].map((k) => valueOf(list, k)), [70, 71, 72]); });
  test('a new comment, words added to another, a switch and a measured value at the same moment', async () => { const { base, ask } = page();
    await Promise.all([ask('threads', { selector: 'h2', label: 'New' }), ask('thread/add', { threadId: 't_a', entries: [{ author: 'stardust', text: 'Left as it is.', kind: 'left' }] }), ask('show', { shown: { p_seed1b: false } }), ask('proposal/values', { threadId: 't_c', entryId: 'e_star1c', proposalId: 'p_seed1c', values: [{ sel: 'h1', prop: 'font-size', from: '1', to: '2' }] })]);
    const list = await stored(base); assert.equal(list.length, 4); assert.equal(list[0].entries.at(-1).kind, 'left'); assert.equal(list[1].entries[1].proposal.shown, false); assert.equal(list[2].entries[1].values.length, 1); });
  test('a request that is refused gives its turn back', async () => { const { base, ask } = page(); await ask('proposal/tune', { threadId: 't_no' }); const r = await Promise.race([ask('proposal/tune', tune('a', 70)), wait(500).then(() => null)]); assert.equal(r?.status, 200); assert.equal(valueOf(await stored(base), 'a'), 70); });
  test('the engine\'s tools and a slider on another comment', async () => { const { base, ask, store } = page(); const host = engineHost(store); const doc = { threadId: 't_a', pageId: PID, url: URL_ATTEND, space: '', block: null, reach: null, packKey: null, mine: [] };
    await Promise.all([host.made(doc, 'page', { note: 'Red.', patch: '{"ops":[{"op":"style","css":"h1 { color: red; }"}]}' }, 'k1'), ask('proposal/tune', tune('b', 71))]); const list = await stored(base);
    assert.equal(list[0].entries.at(-1).text, 'Red.'); assert.equal(valueOf(list, 'b'), 71); });
});

describe('a reply writes on the list as it is when its answer is in', () => {
  const during = async (act, body = {}) => { const h = heldLlm(); const p = page(h.llm); const done = quiet(async () => drain(await p.ask('reply', { threadId: 't_a', text: 'bigger', target: { html: '<h1></h1>', css: '' }, ...body }))); await h.begun; await act(p); h.go(); return { events: await done, list: await stored(p.base) }; };
  test('a slider and a new comment made while the model worked are both kept, and so is the answer', async () => {
    const { list, events } = await during(async (p) => { await p.ask('proposal/tune', tune('b', 71)); await p.ask('threads', { selector: 'h2', label: 'New' }); });
    assert.equal(valueOf(list, 'b'), 71); assert.equal(list.length, 4); const a = list[0]; assert.equal(a.entries.at(-1).text, 'Bigger.'); assert.equal(a.title, 'Bigger'); assert.ok(!a.busy); assert.ok(!events.find((e) => e.type === 'result').thread.busy); });
  test('a slider of the same comment moved meanwhile keeps its place', async () => { const { list } = await during((p) => p.ask('proposal/tune', tune('a', 70))); assert.equal(valueOf(list, 'a'), 70); assert.equal(list[0].entries.length, 4); });
  test('a repair: the entry it takes the place of is the stored one, and another comment\'s slider is kept', async () => { const { list } = await during((p) => p.ask('proposal/tune', tune('b', 71)), { text: undefined, repair: { entryId: 'e_star1a', findings: ['it overflows'] } });
    assert.equal(valueOf(list, 'b'), 71); assert.equal(list[0].entries.length, 2); assert.ok(list[0].entries[1].repaired); });
  test('a comment deleted meanwhile stays deleted, and the answer says so', async () => { const { list, events } = await during((p) => p.ask('thread/delete', { threadId: 't_a' })); assert.deepEqual(list.map((t) => t.id), ['t_b', 't_c']); assert.match(events.find((e) => e.type === 'error').message, /deleted while Stardust answered/); assert.ok(!events.some((e) => e.type === 'result')); });
  test('a store that reads the list as it was before the comment was made: the answer is kept with its request', async () => { const h = heldLlm(); const p = page(h.llm); const made = (await p.ask('threads', { selector: 'h2', label: 'New' })).body.thread; const before = JSON.parse(p.base.store.raw(THREADS_KEY)).filter((t) => t.id !== made.id);
    const done = quiet(async () => drain(await p.ask('reply', { threadId: made.id, text: 'bigger', target: { html: '', css: '' } }))); await h.begun; await p.base.store.put(THREADS_KEY, before); h.go(); await done; const t = (await stored(p.base)).find((x) => x.id === made.id); assert.deepEqual(t.entries.map((e) => e.text), ['bigger', 'Bigger.']); });
});

describe('nothing slow happens inside a page\'s turn', () => {
  // a site that answers nothing until it is let go: each call's reads are waited for outside the turn
  const slow = () => { let go; const open = new Promise((r) => { go = r; }); const asked = []; return { go, asked, fetch: async (u) => { asked.push(String(u)); await open; return new Response('<div><p>Read.</p></div>', { status: 200, headers: { 'content-type': 'text/html' } }); } }; };
  const doc = (more = {}) => ({ threadId: 't_a', pageId: PID, url: 'https://main--slow--example.aem.page/attend', path: '/attend', space: '', block: null, reach: null, packKey: null, mine: [], blocks: ['hero'], ...more });
  const CASES = [['variant', { kind: 'variants', variantsBase: '/drafts/v', setId: 's' }, { slug: 'a', title: 'A', sections: '[{"from":0},{"page":"/other","section":0}]' }], ['newpage', { kind: 'newpage', path: '/new' }, { title: 'N', html: '<div><p>x</p></div>' }],
    ['place', { target: { selector: 'h1' } }, { block: 'hero', html: '<div class="hero"><div><div>x</div></div></div>' }], ['look', { kind: 'variants', rendered: [{ block: 'hero' }] }, { block: 'hero', class: 'big', note: 'n', css: '.hero.big { padding: 1rem; }' }],
    ['block', { newBlock: true, block: null }, { name: 'steps', title: 'Steps', note: 'n', css: '.steps { padding: 1rem; }' }], ['move', { moves: true }, { move: 'page', path: '/other' }]];
  for (const [n, [kind, more, args]] of CASES.entries()) test(`${kind}: a slider on another comment does not wait for the site`, async () => { const { base, ask, store } = page(); const s = slow(); const host = engineHost(store, {}, { fetch: s.fetch }); const at = doc({ ...more, url: `https://main--slow${n}--example.aem.page/attend` });
    const tool = host.made(at, kind, args, 'k1'); await wait(40); assert.ok(s.asked.length, 'the tool is reading the site');
    const r = await Promise.race([ask('proposal/tune', tune('b', 71)), wait(500).then(() => null)]); s.go(); const said = await tool; assert.equal(r?.status, 200, 'the slider was kept meanwhile'); assert.equal(typeof said.text, 'string'); assert.equal(valueOf(await stored(base), 'b'), 71); });
  test('a page that could not be read before the turn is not read again inside it', async () => { const { store } = page(); const asked = []; const fetch = async (u) => { asked.push(new URL(u).pathname); return new Response(/attend/.test(u) ? '<div><h1>Attend</h1></div>' : '', { status: /attend/.test(u) ? 200 : 404 }); };
    const host = engineHost(store, {}, { fetch }); const r = await host.made(doc({ kind: 'variants', variantsBase: '/drafts/v', setId: 's', url: 'https://main--gone--example.aem.page/attend' }), 'variant', { slug: 'a', title: 'A', sections: '[{"from":0},{"page":"/gone","section":0}]' }, 'k1');
    assert.match(r.text, /nothing could be read at \/gone/); assert.equal(asked.filter((p) => p === '/gone.plain.html').length, 1); });
});

describe('a turn that is never given back', () => {
  // a request cancelled in the middle of its turn: its read of the store never answers, and nothing after it runs
  const stuck = (p) => ({ ...p.store, get: () => new Promise(() => {}) }); const logged = async (fn) => { const { error } = console; const said = []; console.error = (...a) => said.push(a.join(' ')); try { return [await fn(), said]; } finally { console.error = error; turnLimit(); } };
  test('the next write on the page goes on after the limit, with a line in the log; the ones behind it still take turns', async () => { const p = page(); turnLimit(300);
    const [[t0, ...rs], said] = await logged(async () => { const t0 = Date.now(); p.ask('proposal/tune', tune('a', 60), { store: stuck(p) }); await wait(10); return [t0, ...await Promise.all([p.ask('proposal/tune', tune('a', 70)), p.ask('proposal/tune', tune('b', 71)), p.ask('proposal/tune', tune('c', 72))])]; });
    assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]); assert.ok(Date.now() - t0 >= 290, 'it did wait'); assert.equal(said.filter((l) => l.startsWith('[turn]')).length, 1, 'one went on, the others waited for it'); const list = await stored(p.base); assert.deepEqual(['a', 'b', 'c'].map((k) => valueOf(list, k)), [70, 71, 72]); });
  test('a long line of short turns is not cut: the limit counts from when the line last moved', async () => { const p = page(); turnLimit(250); const n = 30; const t0 = Date.now();
    const [, said] = await logged(() => Promise.all(Array.from({ length: n }, (_, i) => p.ask('proposal/tune', tune('abc'[i % 3], 60 + i))))); assert.ok(Date.now() - t0 > 250, 'the whole line takes longer than the limit'); assert.deepEqual(said.filter((l) => l.startsWith('[turn]')), []); const list = await stored(p.base); assert.deepEqual(['a', 'b', 'c'].map((k) => valueOf(list, k)), [87, 88, 89]); });
});

describe('the last of the writes that took no turn', () => {
  test('a prepared page\'s comments being made: a slider kept meanwhile holds', async () => { const p = page(); const profiles = { sites: [], sources: [], pages: [{ id: PID, name: 'Prepared', match: (u) => u.href.startsWith(URL_ATTEND), optel: { prepared: true, audience: 'all', device: 'mobile' } }] }; const handle = createHandler({ profiles });
    const late = { ...p.store, put: async (k, v, o) => { await wait(80); return p.base.store.put(k, v, o); } }; // (its write lands after the slider's)
    const ask = (route, body, store = p.store) => handle({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {} }, { ...p.base, store }); const [a, b] = await Promise.all([ask('analyse', {}, late), ask('proposal/tune', tune('b', 71))]);
    assert.ok(a.body.threads, JSON.stringify(a.body)); assert.equal(b.status, 200, JSON.stringify(b.body)); assert.equal(valueOf(await stored(p.base), 'b'), 71); });
  for (const id of ['fsabcd12', 'edabcd12']) test(`taken away while a reply is under way, it does not come back: ${id}`, async () => { const h = heldLlm(); const p = page(h.llm); const list = await stored(p.base); list[0].entries.push({ id, author: 'designer', text: 'In Figma', at: '2026-11-10T10:00:02.000Z' }); await p.base.store.put(THREADS_KEY, list);
    const done = quiet(async () => drain(await p.ask('reply', { threadId: 't_a', text: 'bigger', target: { html: '', css: '' } }))); await h.begun; const now = await stored(p.base); now[0].entries = now[0].entries.filter((e) => e.id !== id); await p.base.store.put(THREADS_KEY, now); h.go(); await done;
    const e = (await stored(p.base))[0].entries; assert.equal(e.at(-1).text, 'Bigger.'); assert.ok(!e.some((x) => x.id === id)); });
});

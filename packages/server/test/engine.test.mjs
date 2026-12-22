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
import { pageExtension, canvasExtension, newPageExtension, variantsExtension } from '../src/engine.mjs';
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
    wait: async (id) => subs.get(id) ?? null, answer: async () => 'Two looks, one axis each.', progress: (k, since) => host.progress(k, since) }; }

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

test('the request follows the run from the engine\'s feed even when the thread in KV is behind (a Worker reading another location)', async () => {
  const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), entries: [] }] } }); const host = engineHost(ctx.store);
  const engine = fakeEngine(host, [{ kind: 'look', args: { class: 'rows', note: 'Rows.', css: '.cards ul { display: block; }' } }]); host.attach(engine);
  // the request's own view of the store is stuck before the run: it reads threads from a copy that never sees the engine's writes
  const stale = JSON.parse(JSON.stringify(await ctx.store.get(THREADS_KEY))); const reqCtx = { ...ctx, store: { get: async (k) => (k === THREADS_KEY ? stale : ctx.store.get(k)), put: ctx.store.put.bind(ctx.store) }, engine, waitUntil: () => {} };
  const events = await quiet(async () => { const r = await post(reqCtx, 'reply', { threadId: 't_1', text: 'a new variant', target: { html: '<div class="cards"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: [], looks: [] } }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev; });
  assert.deepEqual(events.filter((e) => e.type === 'result').map((e) => e.entry.text), ['rows: Rows.', 'Two looks, one axis each.']); });

describe('page replies on the engine (phase 2b)', () => {
  const PAGE_DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: null, reach: null, packKey: null, mine: [] };
  test('a change is the patch through the server: scoped, checked, titled; c-labels it replaces are switched off', async () => {
    const t = { ...thread(), entries: [...thread().entries, { id: 'e_s1', author: 'stardust', text: 'Warmer.', at: 'x', proposal: { id: 'p_old', ops: [{ op: 'style', css: '.hero { color: red; }' }], shown: true } }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } }); const host = engineHost(ctx.store);
    const r = await host.made({ ...PAGE_DOC, mine: [{ label: 'c1', id: 'p_old' }] }, 'page', { note: 'A softer warm.', patch: JSON.stringify({ ops: [{ op: 'style', css: '.hero { color: orange; }' }] }), replaces: 'c1', title: 'Warmer hero.' }, 'k1');
    assert.match(r.text, /taking the place of 1 earlier change/);
    const st = (await stored(ctx))[0]; const [old, neu] = st.entries.filter((e) => e.proposal).map((e) => e.proposal);
    assert.equal(old.replacedBy, neu.id); assert.equal(old.shown, false); assert.deepEqual(neu.replaces, ['p_old']); assert.equal(st.title, 'Warmer hero'); assert.equal(st.entries.at(-1).text, 'A softer warm.'); });
  test('a patch that is not JSON, or has no ops, changes nothing and says why', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    assert.match((await host.made(PAGE_DOC, 'page', { note: 'x', patch: '{ops:' }, 'k1')).text, /not valid JSON/);
    assert.match((await host.made(PAGE_DOC, 'page', { note: 'x', patch: '{"ops":[]}' }, 'k2')).text, /no ops/);
    assert.equal((await stored(ctx))[0].entries.filter((e) => e.proposal).length, 0); });
  test('a reply off the canvas goes to the engine with the one-call rules (answer as a tool) and the page\'s context; references keep the one call', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), selector: '.hero h1', entries: [] }] }, llm: { providers: { claude: { via: 'stub' } }, messages: { stream() { throw new Error('the one call was used'); }, async create() { return { content: [{ type: 'text', text: '{"tuners":[],"none":"x"}' }], usage: {}, stop_reason: 'end_turn' }; } } } });
    const host = engineHost(ctx.store); const engine = fakeEngine(host, [{ kind: 'page', args: { note: 'Bigger title.', patch: '{"ops":[{"op":"style","css":".hero h1 { font-size: 64px; }"}]}' } }]); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const events = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'make the title bigger', agent: 'stardust', target: { selector: '.hero h1', html: '<h1>Hi</h1>', css: 'h1 { font-size: 40px; }' } }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev; });
    const call = engine.calls[0]; assert.equal(call.kind, 'page'); assert.match(call.doc.system, /call change once/); assert.doesNotMatch(call.doc.system, /<patch>…JSON…<\/patch>/);
    assert.match(typeof call.input === 'string' ? call.input : JSON.stringify(call.input), /Designer now says: make the title bigger/);
    assert.deepEqual(events.filter((e) => e.type === 'result').map((e) => e.entry.text), ['Bigger title.'], 'on a page the change says what was done: no closing words repeating it'); });
  // the reply in parts: what was done in a few words (`did`), a parameter of the page's change and of add_block
  test('did: the two tools take it, as an optional parameter', () => { const tools = Object.fromEntries(pageExtension({}).tools.map((x) => [x.name, x.parameters]));
    for (const name of ['change', 'add_block']) { assert.match(tools[name].properties.did.description, /^what you did, 2 to 6 words, a verb first/); assert.ok(!tools[name].required.includes('did'), `${name}: did is optional`); assert.ok(tools[name].required.includes('note')); }
    for (const name of ['new_block', 'read_site', 'read_design']) assert.equal(tools[name].properties.did, undefined); });
  test('did: a change says what was done in a few words; the entry carries it, and a note over 20 words is held to whole sentences', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const patch = JSON.stringify({ ops: [{ op: 'style', css: '.hero { color: orange; }' }] });
    await host.made(PAGE_DOC, 'page', { note: 'A softer warm.', did: 'Warmed the hero.', patch }, 'k1'); let e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.did, 'Warmed the hero'); assert.equal(e.text, 'A softer warm.'); assert.ok(!('over' in e));
    await host.made(PAGE_DOC, 'page', { note: 'A softer warm.', patch }, 'k2'); e = (await stored(ctx))[0].entries.at(-1); assert.ok(!('did' in e), 'none said: none kept');
    const long = `A softer warm on the hero. ${Array.from({ length: 25 }, (_, i) => `w${i + 1}`).join(' ')}.`; await host.made(PAGE_DOC, 'page', { note: long, did: 'x'.repeat(80), patch }, 'k3'); e = (await stored(ctx))[0].entries.at(-1);
    assert.equal(e.text, 'A softer warm on the hero.'); assert.equal(e.over, 31); assert.equal(e.did.length, 60); });
  test('did: a block placed on the page carries it too; its note keeps its 45 words', async () => {
    const t = { id: 't_1', kind: 'designer', selector: 'main > div:nth-of-type(2) h2', label: 'Heading', createdAt: 'x', entries: [{ id: 'e_p1', author: 'designer', text: 'add a quote here', at: 'x' }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } }); const host = engineHost(ctx.store); const note = `${Array.from({ length: 26 }, (_, i) => `w${i + 1}`).join(' ')}.`;
    const r = await host.made({ ...PAGE_DOC, kind: 'page', target: { selector: t.selector }, blocks: ['quote'] }, 'place', { block: 'quote', html: '<div class="quote"><div><div>[The quote]</div></div></div>', note, did: 'Added a quote block' }, 'c1'); assert.match(r.text, /^Change made/);
    const e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.did, 'Added a quote block'); assert.equal(e.text, note); assert.ok(!('over' in e)); });
  test('did: the engine is asked for it with the change, and the request\'s stream gives the entry with it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), selector: '.hero h1', entries: [] }] }, llm: { providers: { claude: { via: 'stub' } }, messages: { stream() { throw new Error('the one call was used'); }, async create() { return { content: [{ type: 'text', text: '{"tuners":[],"none":"x"}' }], usage: {}, stop_reason: 'end_turn' }; } } } });
    const host = engineHost(ctx.store); const engine = fakeEngine(host, [{ kind: 'page', args: { note: 'Bigger title.', did: 'Made the title bigger', patch: '{"ops":[{"op":"style","css":".hero h1 { font-size: 64px; }"}]}' } }]); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const events = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'make the title bigger', agent: 'stardust', target: { selector: '.hero h1', html: '<h1>Hi</h1>', css: 'h1 { font-size: 40px; }' } }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev; });
    assert.match(engine.calls[0].doc.system, /note \(what you did, one sentence, at most 20 words, plain words\), did \(what you did, 2 to 6 words, a verb first\), patch \(/); assert.doesNotMatch(engine.calls[0].doc.system, /<did>/);
    assert.deepEqual(events.filter((e) => e.type === 'result').map((e) => [e.entry.text, e.entry.did]), [['Bigger title.', 'Made the title bigger']]); });
  // the moves (moves.mjs): one more tool of a page's run, whose call becomes an entry the overlay runs
  test('move: a tool of a page\'s run only; its kind\'s one argument and a note', () => { const tools = Object.fromEntries(pageExtension({}).tools.map((x) => [x.name, x.parameters]));
    assert.deepEqual(Object.keys(tools.move.properties), ['move', 'selector', 'view', 'width', 'thread', 'path', 'note']); assert.deepEqual(tools.move.required, ['move', 'note']); assert.match(tools.move.properties.note.description, /12 words at most/);
    for (const ext of [canvasExtension({}), newPageExtension({}), variantsExtension({})]) assert.ok(!ext.tools.some((x) => x.name === 'move'), 'no move on a board, a new page or a variants run'); });
  test('move: one on the list writes an entry and nothing else; one not on it, or where the overlay runs none, writes nothing; the fourth is refused', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const ON = { ...PAGE_DOC, kind: 'page', moves: true };
    assert.equal((await host.made(PAGE_DOC, 'move', { move: 'versions', note: 'Opened Versions' }, 'm0')).text, 'Moves are not available here.'); assert.equal((await host.made({ ...PAGE_DOC, moves: 'yes' }, 'move', { move: 'versions', note: 'x' }, 'm0')).text, 'Moves are not available here.');
    assert.equal((await host.made(ON, 'move', { move: 'save', note: 'Saved it' }, 'm1')).text, 'That is not one of the moves: nothing was shown.'); assert.equal((await host.made(ON, 'move', { move: 'page', path: 'https://elsewhere.example/', note: 'x' }, 'm2')).text, 'That is not one of the moves: nothing was shown.');
    assert.equal((await stored(ctx))[0].entries.length, 1, 'a refusal writes nothing'); assert.deepEqual(ctx.store.puts, []);
    assert.equal((await host.made(ON, 'move', { move: 'point', selector: ' .hero h1 ', note: 'Pointed at the hero title.' }, 'm3')).text, 'Shown. Go on.');
    const e = (await stored(ctx))[0].entries.at(-1); assert.deepEqual({ ...e, id: 0, at: 0 }, { id: 0, author: 'stardust', text: 'Pointed at the hero title', at: 0, move: { move: 'point', selector: '.hero h1' }, callId: 'm3' }); assert.equal(await ctx.store.get(SITE_KEY), null, 'a move is no change: nothing in the site\'s list');
    assert.equal((await host.made(ON, 'move', { move: 'point', selector: '.hero h1', note: 'again' }, 'm3')).text, 'Already shown. Go on.', 'a call replayed is not a second move');
    await host.made(ON, 'move', { move: 'width', width: 'phone', note: '<b>x</b>' }, 'm4'); await host.made(ON, 'move', { move: 'versions', note: '' }, 'm5');
    assert.equal((await host.made(ON, 'move', { move: 'undo', note: 'x' }, 'm6')).text, 'Three moves a request at most: go on without it.');
    assert.deepEqual((await stored(ctx))[0].entries.filter((x) => x.move).map((x) => [x.move.move, x.text]), [['point', 'Pointed at the hero title'], ['width', 'Showed the page at phone width'], ['versions', 'Opened Versions']]);
    assert.deepEqual(host.progress({ space: '', pageId: PID, threadId: 't_1' }, 0).items.map((i) => i.entry.move.move), ['point', 'width', 'versions'], 'each reaches the request that follows the run'); });
  test('move: the engine is told of the moves only when the overlay says it runs them; a move reaches the stream as a result, and the answer still closes the run', async () => {
    const mk = () => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), selector: 'main', entries: [] }] }, llm: { providers: { claude: { via: 'stub' } }, messages: { stream() { throw new Error('the one call was used'); }, async create() { return { content: [{ type: 'text', text: '{"tuners":[],"none":"x"}' }], usage: {}, stop_reason: 'end_turn' }; } } } });
      const host = engineHost(ctx.store); const engine = fakeEngine(host, [{ kind: 'move', args: { move: 'versions', note: 'Opened Versions' } }]); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {}; return { ctx, engine }; };
    const run = async (ctx, body) => quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'where do I save this?', agent: 'stardust', target: { selector: 'main', html: '<main></main>' }, ...body }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev; });
    const on = mk(); const events = await run(on.ctx, { moves: true }); assert.equal(on.engine.calls[0].doc.moves, true); assert.match(on.engine.calls[0].doc.system, /Showing instead of telling: [^\n]*call move, three times in a request at most/);
    assert.deepEqual(events.filter((e) => e.type === 'result').map((e) => [e.entry.text, e.entry.move || null]), [['Opened Versions', { move: 'versions' }], ['Two looks, one axis each.', null]]);
    const off = mk(); const plain = await run(off.ctx, {}); assert.ok(!('moves' in off.engine.calls[0].doc)); assert.doesNotMatch(off.engine.calls[0].doc.system, /Showing instead of telling/);
    assert.deepEqual(plain.filter((e) => e.type === 'result').map((e) => e.entry.text), ['Two looks, one axis each.'], 'a move the model called anyway was refused: only its closing words'); assert.ok(!(await stored(off.ctx))[0].entries.some((e) => e.move)); });
  test('an engine that cannot start a run: a page reply falls back to the one call', async () => {
    const llm = { providers: { claude: { via: 'stub' } }, messages: { stream() { return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '<note>One call.</note>' } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: {} }) }; }, async create() { return { content: [{ type: 'text', text: '{"tuners":[],"none":"x"}' }], usage: {}, stop_reason: 'end_turn' }; } } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), entries: [] }] }, llm }); ctx.engine = { start: async () => { throw new Error('the object is away'); } };
    const events = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'x', agent: 'stardust', target: { html: '<h1></h1>' } }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev; });
    assert.equal(events.find((e) => e.type === 'result')?.entry.text, 'One call.'); assert.ok(!events.some((e) => e.type === 'error')); });
});

describe('looks with behaviour (phase 3)', () => {
  const JS = "(() => { document.querySelectorAll('.cards.latest').forEach(async (b) => { const r = await fetch('/query-index.json'); b.dataset.n = (await r.json()).total; }); })()";
  test('a look\'s script runs with it: a script op after its CSS', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'look', { class: 'latest', note: 'The latest articles.', css: '.cards { gap: 0; }', js: JS }, 'c1');
    const ops = (await stored(ctx))[0].entries.at(-1).proposal.ops; assert.deepEqual(ops.map((o) => o.op), ['style', 'script']); assert.equal(ops[1].js, JS); });
  test('a script that breaks the rules, or does not find its blocks by the look\'s class, makes nothing', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    assert.match((await host.made(DOC, 'look', { class: 'latest', note: 'x', css: '.cards { gap: 0; }', js: "fetch('https://elsewhere.example/feed')" }, 'c1')).text, /reaches beyond the site's own origin/);
    assert.match((await host.made(DOC, 'look', { class: 'latest', note: 'x', css: '.cards { gap: 0; }', js: "document.querySelectorAll('.cards').forEach(() => {})" }, 'c2')).text, /must find its blocks by \.cards\.latest/);
    assert.equal((await stored(ctx))[0].entries.filter((e) => e.proposal).length, 0); });
  test('a look renamed on a clash is renamed in its script too', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'look', { class: 'four', note: 'x', css: '.cards { gap: 0; }', js: "document.querySelectorAll('.cards.four').forEach((b) => b.classList.toggle('open'))" }, 'c1');
    const p = (await stored(ctx))[0].entries.at(-1).proposal; assert.equal(p.reach.look.class, 'four-2'); assert.match(p.ops[1].js, /\.cards\.four-2'/); });
  test('a page patch with a script that breaks the rules changes nothing', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const r = await host.made({ threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', reach: null, mine: [] }, 'page', { note: 'x', patch: JSON.stringify({ ops: [{ op: 'script', js: 'localStorage.clear()' }] }) }, 'k1');
    assert.match(r.text, /storage or cookies/); });
});

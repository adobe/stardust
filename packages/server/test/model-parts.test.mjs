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
// What the model wrote as a change is checked part by part on every path it comes by (modelOps): the engine's change refuses the whole and
// says why, so the model writes it again; a single call's answer has no second turn: with a part that may not be kept it keeps none of the
// change and its note says why; nothing of such a change reaches the site's list.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { modelOps } from '../src/change-checks.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, SITE_KEY, PID, URL_ATTEND } from './helpers.mjs';

const GOOD = [{ op: 'style', css: '.hero h1 { font-size: 64px; background: url(/media/a.png); }' }, { op: 'insert', parent: '.hero', position: 'beforeend', html: '<div class="badge" data-marker="1"><a href="/tickets" class="button">Tickets</a><img src="./media_1.png?width=750&format=webply" alt=""></div>' },
  { op: 'attr', target: '.hero h1', set: { class: 'wide', 'aria-label': 'Title' }, remove: ['hidden'] }, { op: 'wrap', target: '.hero p', html: '<div class="track"><div class="inner"></div></div>', into: '.inner' }, { op: 'move', target: '.hero p', parent: '.hero', position: 'afterbegin' },
  { op: 'content', target: '.hero h1', html: 'New <em>words</em>' }, { op: 'click', target: '.tabs button:nth-child(2)' }, { op: 'script', js: '(() => { document.querySelector(".hero").dataset.marker = "1"; })()' }];
const LEFT = [{ op: 'style', css: '@import url(https://www.example.com/a.css?MARKER); .hero h1 { font-size: 64px; }' }, { op: 'insert', parent: '.hero', position: 'beforeend', html: '<img src="/media/p.gif" onerror="window.MARKER = 1"><a href="javascript:void(window.MARKER = 2)">x</a>' },
  { op: 'attr', target: '.hero h1', set: { onclick: 'window.MARKER = 3' } }, { op: 'script', js: "(function(){ localStorage.setItem('MARKER', '1'); })()" }, { op: 'block', target: '.hero', block: 'cards', html: '<div class="cards"><div><div><iframe src="/x"></iframe></div></div></div>' },
  { op: 'wrap', target: '.hero p', html: '<form action="/x"></form>' }, { op: 'content', target: '.hero h1', html: '<svg/onload=MARKER()></svg>' }, { op: 'frame', src: '/x' }];
const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const llmOf = (answer) => ({ providers: { claude: { via: 'stub' } }, messages: { stream() { return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; }, async create() { return text('{"tuners":[],"none":"nothing to tune"}'); } } });
const thread = () => ({ id: 't_1', kind: 'designer', selector: '.hero h1', label: 'Heading', entries: [] });
const replied = (ctx, body = {}) => quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'make it bolder', target: { html: '<h1></h1>', css: '' }, ...body }); assert.ok(r.stream, JSON.stringify(r.body)); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return ev.find((e) => e.type === 'result')?.entry; });
const answer = (ops) => `<note>Made the heading bolder.</note><patch>${JSON.stringify({ ops })}</patch>`;

describe('what the model wrote as a change, part by part', () => {
  test('every kind of part a change is made of may be kept as written', () => { assert.deepEqual(modelOps(GOOD), { ops: GOOD, left: [] }); });
  test('a part that runs or loads by itself is left out, with why', () => { const r = modelOps([GOOD[0], ...LEFT]); assert.deepEqual(r.ops, [GOOD[0]]); assert.equal(r.left.length, LEFT.length, r.left.join(' | '));
    for (const re of [/^a style that runs or loads something/, /^an insert with the attribute onerror on <img>$/, /^an attr with the attribute onclick$/, /^a script \(it reaches the page's storage or cookies\)$/, /^a block with a <iframe> tag$/, /^a wrap with a <form> tag$/, /^a content with markup that is not well formed/, /^a frame \(not a kind of change\)$/]) assert.ok(r.left.some((w) => re.test(w)), `${re} in ${r.left.join(' | ')}`); });
  test("a single call's answer with a part that may not be kept keeps none of the change, and its note says why", async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llmOf(answer([GOOD[0], ...LEFT.slice(0, 4)])) }); const e = await replied(ctx);
    assert.ok(!e.proposal, JSON.stringify(e.proposal)); assert.match(e.text, /^Nothing changed: the change could not be kept as written \(/); assert.match(e.text, /the attribute onerror on <img>/); assert.ok(!('did' in e));
    assert.doesNotMatch(JSON.stringify(await stored(ctx)), /MARKER|font-size: 64px/, 'no part of it is kept in the thread, the ones that passed neither'); });
  test("a single call's answer whose every part may be kept is kept whole, with the model's own note", async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llmOf(answer(GOOD)) }); const e = await replied(ctx); assert.equal(e.proposal.ops.length, GOOD.length); assert.equal(e.text, 'Made the heading bolder.'); });
  test("a single call's answer for every block of the name with such a part puts nothing in the site's list", async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), selector: '.hero' }] }, llm: llmOf(answer([{ op: 'style', css: '.hero h1 { font-weight: 700; }' }, LEFT[1], LEFT[3]])) }); const e = await replied(ctx, { reach: { level: 'block', block: 'hero' } });
    assert.ok(!e.proposal); assert.match(e.text, /^Nothing changed: /); assert.ok(!(await ctx.store.get(SITE_KEY))?.length, "nothing in the site's list");
    const whole = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), selector: '.hero' }] }, llm: llmOf(answer([{ op: 'style', css: '.hero h1 { font-weight: 700; }' }])) }); await replied(whole, { reach: { level: 'block', block: 'hero' } }); assert.equal((await whole.store.get(SITE_KEY)).length, 1); });
  test("the engine's change with such a part is refused whole and told why, and one without is kept", async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: null, reach: null, packKey: null, mine: [] };
    for (const part of [LEFT[1], LEFT[2], LEFT[4], LEFT[5], LEFT[6]]) { const r = await host.made(DOC, 'page', { note: 'x', patch: JSON.stringify({ ops: [GOOD[0], part] }) }, `k${LEFT.indexOf(part)}`); assert.match(r.text, /cannot be kept: .*Nothing changed\./, JSON.stringify(part)); }
    assert.equal((await stored(ctx))[0].entries.filter((x) => x.proposal).length, 0);
    const ok = await host.made(DOC, 'page', { note: 'A badge.', patch: JSON.stringify({ ops: GOOD }) }, 'k9'); assert.doesNotMatch(ok.text, /cannot/); assert.equal((await stored(ctx))[0].entries.at(-1).proposal.ops.length, GOOD.length); });
});

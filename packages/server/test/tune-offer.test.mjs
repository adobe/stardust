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
// The quick edit (handlers.mjs `tune/offer`, llm.mjs quickTuners, quickDefaults; TUNERS.md, "The quick edit"): tuners for a part with no
// request, from one short call or, where there is no model, it fails or it takes too long, from code. With a stub model.
import { createHash } from 'node:crypto';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { systemText } from '../src/cache.mjs';
import { QUICK_SYSTEM, QUICK_NONE, quickDefaults, tunersFor } from '../src/llm.mjs';
import { makeCtx, post, quiet, THREADS_KEY } from './helpers.mjs';

const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const llm = (answer, seen = []) => ({ seen, messages: { create: async (p) => { seen.push(p); if (answer instanceof Promise) return answer; if (answer instanceof Error) throw answer; return text(typeof answer === 'function' ? answer(p) : answer); } } });
const PART = { part: 'Hero · heading', selector: '.ev-hero h1', html: '<h1>Attend in person</h1>', css: '.ev-hero h1 { font-size: 64px; font-weight: 400; }' };
const offer = (ctx, body = {}) => quiet(() => post(ctx, 'tune/offer', { ...PART, ...body }));
const SIZE = { label: 'Heading size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 24, max: 96, step: 1, why: 'a heading is tuned by its size first' };
const props = (r) => r.body.tuners.map((t) => t.property);

describe('the quick edit\'s instructions', () => {
  test('its own first paragraph and last word, around the tuners\' rule paragraphs word for word; the tuners\' own instructions are byte for byte as they were', async () => {
    const seen = []; await tunersFor(makeCtx({ llm: llm('{"tuners":[]}', seen) }), { text: 'x', note: '', ops: [], target: { selector: 'h1', html: '<h1>x</h1>' } }); const tuners = systemText(seen[0].system);
    assert.equal(createHash('sha256').update(tuners).digest('hex'), '55bb2e2abc9f6a8d714ae3e6560d650051937b8733fc045e27b14de3d09cd8e9', 'TUNERS_SYSTEM changed: the quick edit must not move it (its cached form)');
    const t = tuners.split('\n\n'); const q = QUICK_SYSTEM.split('\n\n'); assert.deepEqual([t.length, q.length], [6, 5]);
    assert.deepEqual([q[1], q[2], q[4]], [t[1], t[2], t[5]], 'selectors; colour, framing, units and ranges; the JSON answer');
    assert.match(q[0], /^You pick the hand controls \(tuners\) a designer gets on one part of a web page they have just selected\. They have asked for nothing yet/); assert.match(q[0], /At most 6, the most likely first; three good ones are better than six\./);
    assert.equal(q[3], 'When nothing on this part can be tuned by hand, answer {"tuners":[],"none":"one short sentence saying why, for the designer"}.');
    // (the review of 4e: the reused rules speak of a request and a change; the quick edit's own paragraph says how to read them with neither)
    assert.match(q[0], /Here there is no request and no change\. Where the rules below say "when the request is about" colour, a photo's framing or motion, read "when the part is" one:/);
    assert.match(q[0], /Where they say to use the selectors of the change's own rules, use the selectors of the CSS given/); assert.match(q[0], /Where they say the change sets the frame's clipping, nothing sets it here:/); assert.match(q[0], /A why says what the part is \("a heading is tuned by its size first"\), never what a request was about\.$/);
    assert.match(q[2], /when the request is about colour/, 'the rules themselves are as they were: the first paragraph says how to read them');
    assert.doesNotMatch(QUICK_SYSTEM, /Choose from the request|When the designer asked only for tuners/, 'nothing of the request\'s own paragraphs'); });
});

describe('tune/offer', () => {
  test('a part: one call with the quick edit\'s instructions and no request; the list goes through tunerList; nothing is stored', async () => {
    const seen = []; const ctx = makeCtx({ llm: llm(JSON.stringify({ tuners: [SIZE, { label: 'Font', selector: '.ev-hero h1', property: 'font-family' }, { label: 'Weight', selector: '.ev-hero h1', property: 'font-weight' }, { label: 'Bad', selector: 'h1 { x }', property: 'font-size' }] }), seen) });
    const r = await offer(ctx, { reach: { level: 'block', block: 'ev-hero' } }); assert.equal(r.status, 200); assert.deepEqual([r.body.from, r.body.tunote, props(r)], ['model', '', ['font-size', 'font-weight']]);
    assert.deepEqual(r.body.tuners[0], { label: 'Heading size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 24, max: 96, step: 1, why: 'a heading is tuned by its size first', value: null, from: null }); assert.deepEqual([r.body.tuners[1].min, r.body.tuners[1].max, r.body.tuners[1].step], [100, 900, 100], 'the ranges are tunerList\'s');
    assert.equal(seen.length, 1); assert.equal(systemText(seen[0].system), QUICK_SYSTEM); const said = seen[0].messages[0].content;
    assert.match(said, /^The page: /); assert.match(said, /The part the designer selected: Hero · heading/); assert.match(said, /Reach: every ev-hero block on the site/); assert.match(said, /The part \(\.ev-hero h1\):\n```html\n<h1>Attend in person<\/h1>/); assert.match(said, /CSS that applies to it now:\n```css\n\.ev-hero h1 \{ font-size: 64px/);
    assert.doesNotMatch(said, /Designer's request|Stardust's note|patch ops/, 'no request, no note, no ops');
    assert.equal(await ctx.store.get(THREADS_KEY), null, 'no thread, no entry'); assert.deepEqual(ctx.store.puts.filter((k) => !/^(siteguard|usage|modeluse)/.test(k)), [], 'nothing is stored'); });
  // (the review of 4f, should fix 2: with the switch off this was the one way today's interface could meet a choice)
  test('a model\'s answer never carries a choice: the quick edit\'s and the tuner step\'s drop the kind, and the tuner step names it', async () => {
    const CASE = { kind: 'choice', label: 'Case', selector: '.ev-hero h1', property: 'text-transform', value: 'uppercase' }; const answer = JSON.stringify({ tuners: [CASE, SIZE, { kind: 'choice', label: 'Display', selector: '.ev-hero', property: 'display' }] });
    const q = await offer(makeCtx({ llm: llm(answer) })); assert.deepEqual([q.body.from, props(q), q.body.tuners.some((t) => t.kind === 'choice')], ['model', ['font-size'], false]);
    const only = await offer(makeCtx({ llm: llm(JSON.stringify({ tuners: [CASE] })) })); assert.deepEqual([only.body.tuners, only.body.tunote], [[], QUICK_NONE]);
    const t = await tunersFor(makeCtx({ llm: llm(answer) }), { text: 'make the title shout', note: '', ops: [], target: { selector: '.ev-hero h1', html: '<h1>x</h1>' } }); assert.deepEqual(t.tuners.map((x) => [x.property, x.kind]), [['font-size', undefined]]); assert.equal(t.tunote, 'No tuner for Case, Display: not a number or a colour.');
    const none = await tunersFor(makeCtx({ llm: llm(JSON.stringify({ tuners: [CASE] })) }), { text: 'x', note: '', ops: [], target: { selector: 'h1', html: '<h1>x</h1>' } }); assert.deepEqual([none.tuners, none.tunote], [[], 'No tuner for Case: not a number or a colour.']); });
  test('what is sent is cut as the tuner step cuts it; a part with no selector, or one that is no selector, is refused before any call', async () => {
    const seen = []; const ctx = makeCtx({ llm: llm(JSON.stringify({ tuners: [SIZE] }), seen) }); await offer(ctx, { part: 'p'.repeat(400), html: `<h1>${'x'.repeat(20000)}</h1>`, css: `h1 { color: red; }${' '.repeat(9000)}` });
    const said = seen[0].messages[0].content; assert.equal(/selected: (p+)/.exec(said)[1].length, 200); assert.ok(said.length < 200 + 8000 + 4000 + 400);
    for (const selector of ['', 'h1 { color: red }', 's'.repeat(601)]) { const no = await offer(ctx, { selector }); assert.deepEqual([no.status, no.body.error], [400, 'The quick edit needs the part: its selector.']); } assert.equal(seen.length, 1); });
  test('nothing to tune: the model\'s own sentence, plain; an empty list with no sentence says so in the server\'s words', async () => {
    const a = await offer(makeCtx({ llm: llm('{"tuners":[],"none":"This is a <b>script</b>: nothing in it is drawn."}') })); assert.deepEqual([a.body.tuners, a.body.tunote, a.body.from], [[], 'This is a script : nothing in it is drawn.', 'model']);
    const b = await offer(makeCtx({ llm: llm('{"tuners":[{"label":"Font","selector":"h1","property":"font-family"}]}') })); assert.deepEqual([b.body.tuners, b.body.tunote], [[], QUICK_NONE]); });
  test('code answers, and says so: no model; a model that fails; one that never answers; an answer that cannot be read; SL_QUICK=code', async () => {
    const WORDS = ['font-size', 'font-weight', 'line-height', 'color'];
    const none = await offer(makeCtx({})); assert.deepEqual([none.status, none.body.from, props(none), none.body.tunote], [200, 'code', WORDS, '']);
    const failed = await offer(makeCtx({ llm: llm(new Error('overloaded')) })); assert.deepEqual([failed.body.from, props(failed)], ['code', WORDS]);
    const t0 = Date.now(); const slow = await offer(makeCtx({ env: { SL_QUICK_MS: '40' }, llm: llm(new Promise(() => {})) })); assert.deepEqual([slow.body.from, props(slow)], ['code', WORDS]); assert.ok(Date.now() - t0 < 1500);
    const odd = await offer(makeCtx({ llm: llm('no json at all') })); assert.deepEqual([odd.body.from, props(odd)], ['code', WORDS]);
    const seen = []; const off = await offer(makeCtx({ env: { SL_QUICK: 'code' }, llm: llm(JSON.stringify({ tuners: [SIZE] }), seen) })); assert.deepEqual([off.body.from, props(off), seen.length], ['code', WORDS, 0], 'no call is made'); });
  test('the passcode is asked like for a reply, before any call; a page is needed', async () => {
    const seen = []; const ctx = makeCtx({ env: { SL_CODE: 'max26' }, llm: llm(JSON.stringify({ tuners: [SIZE] }), seen) }); const no = await offer(ctx); assert.deepEqual([no.status, no.body.error, seen.length], [401, 'passcode', 0]);
    assert.equal((await offer(ctx, { code: 'max26' })).body.from, 'model'); assert.equal((await offer(makeCtx({}), { url: '' })).status, 404); });
});

describe('the quick edit from code', () => {
  const of = (target) => quickDefaults(target).map((t) => `${t.selector} ${t.property}`);
  test('words: size, weight, line height, colour; a picture: zoom and its two positions, on the img; anything else: padding, the gap of a row, corners, ground', () => {
    assert.deepEqual(of({ selector: '.hero h1', html: '<h1>Hi</h1>' }), ['.hero h1 font-size', '.hero h1 font-weight', '.hero h1 line-height', '.hero h1 color']);
    assert.deepEqual(of({ selector: '.cta', html: '<a class="button" href="/x">Go</a>' }).length, 4);
    assert.deepEqual(of({ selector: '.hero picture', html: '<picture><source><img src="/media_1.jpg"></picture>' }), ['.hero picture img scale', '.hero picture img translate-x', '.hero picture img translate-y']);
    assert.deepEqual(of({ selector: '.hero img', html: '<img src="/media_1.jpg">', css: '.hero img { object-fit: cover; }' }), ['.hero img scale', '.hero img object-position-x', '.hero img object-position-y']);
    assert.deepEqual(of({ selector: '.cards', html: '<div class="cards"><div>…</div></div>', css: '.cards { display: grid; gap: 24px; padding: 16px; }' }), ['.cards padding-top', '.cards padding-left', '.cards gap', '.cards border-radius', '.cards background-color']);
    assert.deepEqual(of({ selector: '.note', html: '<div class="note">x</div>', css: '.note { padding: 16px; }' }), ['.note padding-top', '.note padding-right', '.note padding-bottom', '.note padding-left', '.note border-radius', '.note background-color']);
    assert.deepEqual(of({ selector: '.bare', html: '<section></section>', css: '' }), ['.bare border-radius', '.bare background-color'], 'no padding and no row: neither is offered'); });
  test('each through tunerList: its ranges, a colour as a colour, six at most; no selector, no list', () => {
    const t = quickDefaults({ selector: 'h2', html: '<h2>x</h2>' }); assert.deepEqual(t.map((x) => [x.label, x.unit, x.min, x.max, x.kind || '']), [['Size', 'px', 10, 160, ''], ['Weight', '', 100, 900, ''], ['Line height', '', 0.8, 2.4, ''], ['Colour', '', 0, 0, 'color']]);
    assert.ok(quickDefaults({ selector: '.x', html: '<div>', css: '.x{display:flex;padding:1px}' }).length <= 6); assert.deepEqual([quickDefaults({ html: '<h1>x</h1>' }), quickDefaults({ selector: 'h1 { }', html: '<h1>' }), quickDefaults(null)], [[], [], []]); });
});

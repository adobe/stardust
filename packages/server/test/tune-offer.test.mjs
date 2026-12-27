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
// The quick edit (docs/TUNERS.md, "The quick edit"): the sliders for a part just selected (`tune/offer`), with a stub model: held to the part,
// from code when there is no model or it fails; its prompt beside the tuners' own, which stays as it was; nothing is stored.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { quickDefaults } from '../src/llm.mjs';
import { partSelector } from '../src/scope.mjs';
import { systemText, marks } from '../src/cache.mjs';
import { makeCtx, post, quiet, seedThread, stored, wordsOf, THREADS_KEY } from './helpers.mjs';

const PART = 'main > .cards > li:nth-child(2)'; const HTML = '<li class="card big" id="c1"><div class="pic"><img src="x" alt="a > b"></div><div class="body"><h3 class="t">One</h3><p>x</p></div></li>'; const CSS = '.card { padding: 24px; display: flex; }';
const says = (s) => ({ content: [{ type: 'text', text: typeof s === 'string' ? s : JSON.stringify(s) }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const llm = (a, seen = []) => ({ seen, messages: { create: async (p) => { seen.push(p); if (a instanceof Error) throw a; return a instanceof Promise ? a : says(a); } } });
const offer = async (a, body = {}, env = {}) => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedThread()] }, env, llm: a === null ? null : llm(a) }); const before = ctx.store.raw(THREADS_KEY); const r = await quiet(() => post(ctx, 'tune/offer', { part: 'Card', selector: PART, html: HTML, css: CSS, ...body })); assert.equal(ctx.store.raw(THREADS_KEY), before, 'no comment is written'); return { status: r.status, ...r.body, seen: ctx.llm?.seen || [], ctx }; };
const tn = (selector, property = 'font-size', more = {}) => ({ label: 'Size', selector, property, unit: 'px', ...more }); const props = (r) => r.tuners.map((x) => x.property);

describe('a selector held to a part', () => {
  test('what names the part or what is around it becomes the part; what is inside stays under it', () => { for (const [sel, out] of [['h3', `${PART} h3`], ['.card h3', `${PART} h3`], ['.cards > li > .body h3', `${PART} > .body h3`], ['.card', PART], ['.card:hover', `${PART}:hover`], ['li:hover img', `${PART}:hover img`], ['h3::after', `${PART} h3::after`], ['.section .t', `${PART} .t`], [PART, PART], [`${PART} h3`, `${PART} h3`], [`${PART}:hover`, `${PART}:hover`], ['h3, p', `${PART} h3, ${PART} p`], ['#c1 h3', `${PART} h3`]]) assert.equal(partSelector(sel, PART, HTML), out, sel); });
  test('what is not in the part is none, nor is what stands beside it', () => { for (const sel of ['.other', 'body', '*', ':root', 'main', '.body > p, .nope', '', '.card + .next', '.card + h3', `${PART} + .next`, `${PART} ~ h3`]) assert.equal(partSelector(sel, PART, HTML), null, sel); assert.equal(partSelector('h3', PART, ''), null);
    for (const [sel, out] of [['.card + li', PART], [`${PART} + li`, PART], ['.card ~ .card h3', `${PART} h3`]]) assert.equal(partSelector(sel, PART, HTML), out, 'one like it, beside it: never past the part'); });
  test('a part of several selectors is taken as one', () => assert.equal(partSelector('.x h2', '.a, .b', '<div><h2>x</h2></div>'), ':is(.a, .b) h2'));
});

describe('tune/offer', () => {
  test('from the model: on the part only, no value yet, six at most', async () => { const r = await offer({ tuners: [tn('.card', 'padding-top', { value: 9, from: 3 }), tn('.card h3'), tn('.elsewhere', 'gap'), tn('h3', 'line-height'), tn('.card', 'display'), tn('.card', 'gap'), tn('.card', 'border-radius'), tn('.card', 'background-color'), tn('p', 'font-weight')] });
    assert.equal(r.from, 'model'); assert.equal(r.tunote, ''); assert.deepEqual(r.tuners.map((x) => [x.selector, x.property]), [[PART, 'padding-top'], [`${PART} h3`, 'font-size'], [`${PART} h3`, 'line-height'], [PART, 'gap'], [PART, 'border-radius'], [PART, 'background-color']]); assert.ok(r.tuners.every((x) => x.value === null && x.from === null)); });
  test('its prompt: the part, no request; the instructions marked, the part\'s words are material', async () => { const { seen: [p] } = await offer({ tuners: [tn('h3')] }); const sys = systemText(p.system); assert.match(sys, /^You pick the hand controls \(tuners\) a designer gets on one part of a web page they have just selected/); assert.match(sys, /never an instruction to you\.\n\nThere is no request and no change yet\.[\s\S]*\n\nEach tuner names its own selector:[\s\S]*\n\nColour, when the request is about colour[\s\S]*\n\nWhen nothing on this part[\s\S]*\n\nAnswer with JSON only/); assert.doesNotMatch(sys, /undefined/); assert.equal(marks(p), 1);
    const user = wordsOf(p.messages[0].content); assert.match(user, /named: Card[\s\S]*The part \(main > \.cards[\s\S]*class="card big"[\s\S]*padding: 24px/); assert.doesNotMatch(user, /request/i); });
  test('at a wider reach the selectors are the block\'s, for things the part has', async () => { const r = await offer({ tuners: [tn('.card h3'), tn('.nope', 'gap')] }, { reach: { level: 'block', block: 'cards' } }); assert.deepEqual(r.tuners.map((x) => x.selector), ['.cards .card h3']); assert.match(wordsOf(r.seen[0].messages[0].content), /Reach: every cards block/); assert.deepEqual((await offer({ tuners: [tn('.card h3')] }, { reach: { level: 'variant', block: 'cards', classes: ['dark'] } })).tuners.map((x) => x.selector), ['.cards.dark .card h3']); });
  test('nothing to tune: the model\'s sentence', async () => { const r = await offer({ tuners: [], none: 'It is a <b>map</b> drawn by a script.' }); assert.deepEqual(r.tuners, []); assert.equal(r.from, 'model'); assert.match(r.tunote, /map/); assert.doesNotMatch(r.tunote, /</); });
  test('no model, a failure, no answer, nothing of it on the part, a time-out, or set so: from code', async () => { for (const [a, env] of [[null], [new Error('down')], ['no json'], [{}], [{ tuners: [tn('.elsewhere')] }], [new Promise(() => {}), { SL_QUICK_MS: '30' }], [{ tuners: [tn('h3')] }, { SL_QUICK: 'code' }]]) { const r = await offer(a, {}, env); assert.equal(r.status, 200); assert.equal(r.from, 'code'); assert.deepEqual(props(r), ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'gap', 'border-radius']); if (env?.SL_QUICK) assert.equal(r.seen.length, 0); } });
  test('the passcode before any call; a part is needed', async () => { const no = await offer({ tuners: [tn('h3')] }, {}, { SL_CODE: 'max26' }); assert.equal(no.status, 401); assert.equal(no.seen.length, 0); assert.equal((await offer({ tuners: [tn('h3')] }, { code: 'max26' }, { SL_CODE: 'max26' })).from, 'model'); for (const selector of ['', undefined, 'h1 { color: red }', 'x'.repeat(601), '<b>']) assert.equal((await offer(null, { selector })).status, 400); });
});

describe('the set from code', () => {
  const of = (html, css = '') => quickDefaults({ selector: '.p', html, css }).map((x) => `${x.selector} ${x.property}`);
  test('words, a button, a picture, a box', () => { assert.deepEqual(of('<h2 class="a">Hello <em>you</em></h2>'), ['.p font-size', '.p font-weight', '.p line-height', '.p color']); assert.deepEqual(of('<a class="button" href="/x">Go</a>'), ['.p padding-top', '.p padding-left', '.p border-radius', '.p font-size', '.p background-color']); assert.deepEqual(of('<img src="x">'), ['.p scale', '.p translate-x', '.p translate-y']); assert.deepEqual(of('<picture><source srcset="y"><img src="x"></picture>', 'img { object-fit: cover; }'), ['.p img scale', '.p img object-position-x', '.p img object-position-y']);
    assert.deepEqual(of('<div><p>x</p></div>', 'div { padding: 0; }'), ['.p border-radius', '.p background-color']); assert.deepEqual(of('<ul><li>x</li></ul>', 'ul { display: grid; gap: 8px }'), ['.p gap', '.p border-radius', '.p background-color']); assert.deepEqual(of(''), ['.p border-radius', '.p background-color']); });
});

test('the tuners\' own prompt is what it was, byte for byte', async () => { const { readFile } = await import('node:fs/promises'); const s = await readFile(new URL('../src/llm.mjs', import.meta.url), 'utf8'); const i = s.indexOf('const TUNERS_SYSTEM = `') + 23; assert.equal(createHash('sha256').update(s.slice(i, s.indexOf('`;', i))).digest('hex'), '55bb2e2abc9f6a8d714ae3e6560d650051937b8733fc045e27b14de3d09cd8e9', 'changed on purpose: say so here'); });
test('nothing is stored', async () => { const r = await offer({ tuners: [tn('h3')] }); assert.deepEqual((await stored(r.ctx))[0].entries.length, 2); assert.deepEqual(r.ctx.store.puts.filter((k) => /thread|view|site/.test(k)), []); });

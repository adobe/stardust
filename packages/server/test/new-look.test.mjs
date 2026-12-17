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
// A new look of a block (handlers.mjs newLook, llm.mjs REACH.new): the request comes at the "new" reach, the answer names the look
// (<look class>), and the change becomes that look's variant: its rules kept to the one class, CSS only, the thread going on in it.
import { systemText } from '../src/cache.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, stored, quiet, THREADS_KEY, SITE_KEY } from './helpers.mjs';

const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
function stubLlm(answer) { const calls = { requests: [] };
  return { calls, providers: { claude: { via: 'stub' } }, messages: {
    stream(p) { calls.requests.push(p); return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
    async create(p) { const sys = systemText(p.system); if (/^You pick the hand controls \(tuners\)/.test(sys)) return text('{"tuners":[],"none":"nothing to tune"}'); return text('{"target":"the cards","changes":[],"ruledOut":[],"prefs":[],"open":""}'); } } }; }
const thread = () => ({ id: 't_1', sourceId: null, kind: 'designer', selector: '#sl-cv-0 > div > div.cards.four', label: 'Cards', quiet: false, createdAt: '2026-12-11T10:00:00.000Z', resolved: false, entries: [] });
const NEW = { level: 'new', block: 'cards', classes: ['four'], looks: ['four', 'three', 'picks'], css: '.cards picture { border-radius: 10px; }' };
const CSS = '.cards h3 { font-size: 28px; } .cards picture { display: none; } .cards > ul > li { border-radius: 0; }';
const answer = ({ look = '<look class="text-only">Cards with words only: no pictures, square corners.</look>', ops = [{ op: 'style', css: CSS }, { op: 'attr', target: '.cards img', set: { alt: 'x' } }] } = {}) =>
  `<title>Text-only cards</title>\n<note>A text-only look: no pictures, square corners.</note>\n${look}\n<patch>${JSON.stringify({ ops })}</patch>`;
async function ask(llm, reach = NEW, words = 'build a new variant with just text, no images and no rounded corners') { const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm });
  return quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: words, target: { html: '<div class="cards four"></div>', css: '' }, reach });
    assert.ok(r.stream, `no stream: ${JSON.stringify(r.body)}`); const events = []; for await (const ev of r.stream) events.push(ev); await r.job;
    const t = (await stored(ctx)).find((x) => x.id === 't_1'); return { ctx, events, t, last: t.entries[t.entries.length - 1] }; }); }

test('the request at the "new" reach: the model is told it makes a new look, with the looks it must not take', async () => {
  const llm = stubLlm(answer()); await ask(llm); const sys = JSON.stringify(llm.calls.requests[0].system);
  assert.match(sys, /a new variant of the cards block/); assert.match(sys, /nor a look the block has \(four, three, picks\)/); assert.match(sys, /<look class=/);
  assert.match(JSON.stringify(llm.calls.requests[0].messages), /The whole CSS of the cards block/);
});
test('the answer becomes the look\'s variant: CSS only, kept to the one class, the look on the reach and in the site\'s list', async () => {
  const { t, last, ctx } = await ask(stubLlm(answer())); const pr = last.proposal;
  assert.deepEqual(pr.reach, { level: 'variant', block: 'cards', classes: ['text-only'], look: { class: 'text-only', note: 'Cards with words only: no pictures, square corners.', from: ['four'] } });
  assert.equal(pr.ops.length, 1, 'the attr op is not part of a look'); assert.match(pr.ops[0].css, /\.cards\.text-only h3/); assert.match(pr.ops[0].css, /\.cards\.text-only picture/); assert.doesNotMatch(pr.ops[0].css, /\.cards\.four/);
  assert.deepEqual(t.reach, pr.reach, 'the thread goes on in the new look');
  const site = await ctx.store.get(SITE_KEY); assert.equal(site.length, 1); assert.equal(site[0].level, 'variant'); assert.equal(site[0].look.class, 'text-only');
});
test('a name the block already has takes -2, in the CSS too', async () => {
  const { last } = await ask(stubLlm(answer({ look: '<look class="four">Words only.</look>', ops: [{ op: 'style', css: '.cards.four h3 { font-size: 28px; }' }] })));
  assert.equal(last.proposal.reach.look.class, 'four-2'); assert.match(last.proposal.ops[0].css, /^\.cards\.four-2 h3/);
});
test('no <look>: the request\'s title names it', async () => {
  const { last } = await ask(stubLlm(answer({ look: '' }))); assert.equal(last.proposal.reach.look.class, 'text-only-cards'); assert.match(last.proposal.ops[0].css, /\.cards\.text-only-cards h3/);
});
test('a look with no CSS is no change, and says why', async () => {
  const { last, events, t } = await ask(stubLlm(answer({ ops: [{ op: 'attr', target: '.cards img', set: { alt: 'x' } }] })));
  assert.equal(last.proposal, undefined); assert.ok(events.some((e) => e.type === 'error' && /A new look is CSS/.test(e.message))); assert.equal(t.reach.level, 'new');
});
test('an answer that is not a look (a question) keeps the "new" reach for the next request', async () => {
  const { last, t } = await ask(stubLlm('<note>Which corners: the cards or the pictures?</note>')); assert.equal(last.proposal, undefined); assert.equal(t.reach.level, 'new');
});
test('the next request in the thread works on the look: the variant reach with its look comes back as sent', async () => {
  const look = { class: 'text-only', note: 'Words only.', from: ['four'] }; const llm = stubLlm('<note>Bigger titles.</note>\n<patch>{"ops":[{"op":"style","css":".cards h3 { font-size: 32px; }"}]}</patch>');
  const { last } = await ask(llm, { level: 'variant', block: 'cards', classes: ['text-only'], look, css: '' }, 'make the titles bigger');
  assert.deepEqual(last.proposal.reach, { level: 'variant', block: 'cards', classes: ['text-only'], look }); assert.match(last.proposal.ops[0].css, /^\.cards\.text-only h3/);
  assert.match(JSON.stringify(llm.calls.requests[0].system), /the cards blocks that carry \.text-only \(this variant\)/);
});
test('"new" is a request\'s reach only: a tuned change sent at it stays on this page', async () => {
  const t = thread(); t.entries.push({ id: 'e_1', author: 'stardust', text: 'x', at: '2026-12-11T10:00:01.000Z', tuners: [{ label: 'Gap', selector: '.cards ul', property: 'gap', unit: 'px', min: 0, max: 80, step: 1, value: 20, from: 20 }] });
  const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } });
  const r = await post(ctx, 'proposal/tune', { threadId: 't_1', entryId: 'e_1', proposalId: 'ptabcd1', tuners: t.entries[0].tuners, ops: [{ op: 'style', css: '.cards ul { gap: 24px; }' }], reach: { level: 'new', block: 'cards' } });
  assert.equal(r.status, 200); const e = (await stored(ctx)).find((x) => x.id === 't_1').entries[0]; assert.equal(e.proposal.reach, undefined);
});

// On a block's canvas, at any reach: new looks when the designer asks for them in their own words (the model answers with <look>s)
const CANVAS = { level: 'block', block: 'cards', css: '.cards { gap: 20px; }', canvas: 'cards', own: [], looks: ['four', 'three'], blockCss: '.cards { gap: 20px; }' };
const two = '<title>Two cards variants</title>\n<note>Two new looks: split panels and stacked rows.</note>\n<look class="split">The doors as separate panels.</look>\n<patch>{"ops":[{"op":"style","css":".cards { gap: 32px; }"}]}</patch>\n<look class="rows">One row per door.</look>\n<patch>{"ops":[{"op":"style","css":".cards > ul { display: block; }"}]}</patch>';
test('on a canvas at "All blocks", asked for variants: each <look> is a new look of its own, and no block that exists changes', async () => {
  const llm = stubLlm(two); const { t, ctx } = await ask(llm, CANVAS, 'build 2 new variants changing some axis each');
  const made = t.entries.filter((e) => e.proposal); assert.equal(made.length, 2);
  assert.deepEqual(made.map((e) => e.proposal.reach.level), ['variant', 'variant']); assert.deepEqual(made.map((e) => e.proposal.reach.look.class), ['split', 'rows']);
  assert.match(made[0].proposal.ops[0].css, /^\.cards\.split \{/); assert.match(made[1].proposal.ops[0].css, /^\.cards\.rows > ul/);
  assert.equal(made[0].text, 'Two new looks: split panels and stacked rows.'); assert.equal(made[1].text, 'rows: One row per door.');
  assert.equal(t.reach.look.class, 'rows', 'the thread goes on in the last');
  const site = await ctx.store.get(SITE_KEY); assert.deepEqual(site.map((c) => `${c.level}:${c.look?.class}`), ['variant:split', 'variant:rows']);
  const sys = JSON.stringify(llm.calls.requests[0].system); assert.match(sys, /This is the cards block's canvas/); assert.match(sys, /up to 6/);
  assert.equal(JSON.stringify(llm.calls.requests[0].messages).split('The whole CSS of the cards block').length, 2, 'the block\'s CSS once (the reach has it already)');
});
test('on a canvas at "This page", the block\'s CSS comes with the request for a new look', async () => {
  const llm = stubLlm(two); await ask(llm, { level: 'element', canvas: 'cards', own: ['four'], looks: ['four'], blockCss: '.cards { gap: 20px; }' }, 'a new variant');
  assert.match(JSON.stringify(llm.calls.requests[0].messages), /a new look adds to it/);
});
test('on a canvas, a request about what is there (no <look>) changes it at the chosen reach', async () => {
  const { last } = await ask(stubLlm('<note>Wider gap.</note>\n<patch>{"ops":[{"op":"style","css":".cards { gap: 40px; }"}]}</patch>'), CANVAS, 'more space between the doors');
  assert.deepEqual(last.proposal.reach, { level: 'block', block: 'cards' });
});
test('six looks at most in one answer', async () => {
  const many = Array.from({ length: 8 }, (_, i) => `<look class="v${i + 1}">Look ${i + 1}.</look>\n<patch>{"ops":[{"op":"style","css":".cards { gap: ${i}px; }"}]}</patch>`).join('\n');
  const { t } = await ask(stubLlm(`<note>Six of eight.</note>\n${many}`), CANVAS, 'build 8 variants'); assert.equal(t.entries.filter((e) => e.proposal).length, 6);
});
test('a <look> off a canvas, not at the "new" reach, is not a look', async () => {
  const { last } = await ask(stubLlm(two), { level: 'block', block: 'cards', css: '' }, 'make it split'); assert.equal(last.proposal.reach.level, 'block'); assert.equal(last.proposal.reach.look, undefined);
});

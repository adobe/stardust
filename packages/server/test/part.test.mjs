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
// A part found from words (docs/AGENT.md, "Finding a part from words"): the page's pieces checked (partsOf), the part read in code from
// the request's words (partOf: one, several, none), the one small call where code found none (locatePart), and what act or ask answers
// with the page sent: an act on the part with the move that points at it, a question with lettered candidates, or "point at the part".
// With no page sent, act or ask answers as it did.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { pageIndexOf, partsOf, partOf, partList, placerOf, MAX_PARTS } from '../src/place.mjs';
import { locatePart, locateList, LOCATE_SYSTEM } from '../src/part.mjs';
import { readInput, decide } from '../src/intake.mjs';
import { chosenOf } from '../src/handlers.mjs';
import { TASKS } from '../src/models.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY } from './helpers.mjs';

// a made-up page of six blocks with their pieces, as a browser lists it (one more thing in the list is no block: left out, and the
// places of the blocks after it move)
const RAW = () => ({ blocks: [
  { block: 'hero', text: 'Banking that fits your day', selector: 'main > div:nth-of-type(1) .hero', links: [{ to: '/start', text: 'Get started' }], media: [{ file: 'family.jpg', alt: 'A family at a kitchen table' }], heads: ['Banking that fits your day', 'Get started'], ids: [] },
  { block: 'Not A Block', text: 'x', selector: '.x', links: [], media: [], heads: [], ids: [] },
  { block: 'quick-links', text: 'Open an account', selector: 'main .quick-links', links: [{ to: '/open', text: 'Open an account' }, { to: '/branches', text: 'Find a branch' }, { to: '/rates', text: 'Today’s rates' }, { to: '/help', text: 'Get help' }], media: [], heads: [], ids: [] },
  { block: 'default-content', text: 'Explore our range', selector: 'main > div:nth-of-type(3) > .default-content-wrapper', links: [], media: [], heads: ['Explore our range'], ids: [] },
  { block: 'cards', text: 'Our products', selector: 'main .cards', links: [{ to: '/products', text: 'Read more' }, { to: '/service', text: 'Read more' }, { to: '/schedule', text: 'Read more' }], media: [], heads: ['Our products', 'Service levels', 'Our schedule'], ids: [] },
  { block: 'columns', text: 'Rates that stay put for the first two years, whatever…', selector: 'main .columns', links: [], media: [], heads: [], ids: [] },
  { block: 'form', text: 'Ask us anything', selector: 'main .form', links: [], media: [], heads: ['Send'], ids: [] }],
parts: [
  { kind: 'heading', text: 'Banking that fits your day', selector: 'main .hero h1', block: 0 }, { kind: 'button', text: 'Get started', selector: 'main .hero a.button', block: 0 }, { kind: 'picture', text: 'A family at a kitchen table', selector: 'main .hero picture img', block: 0 },
  { kind: 'heading', text: 'in no block', selector: '.x h2', block: 1 },
  { kind: 'link', text: 'Open an account', selector: 'main .quick-links li:nth-child(1) a', block: 2 }, { kind: 'link', text: 'Find a branch', selector: 'main .quick-links li:nth-child(2) a', block: 2 }, { kind: 'link', text: 'Today’s rates', selector: 'main .quick-links li:nth-child(3) a', block: 2 }, { kind: 'link', text: 'Get help', selector: 'main .quick-links li:nth-child(4) a', block: 2 },
  { kind: 'heading', text: 'Explore our range', selector: 'main > div:nth-of-type(3) h2', block: 3 },
  { kind: 'heading', text: 'Our products', selector: 'main .cards li:nth-child(1) h3', block: 4 }, { kind: 'heading', text: 'Service levels', selector: 'main .cards li:nth-child(2) h3', block: 4 }, { kind: 'heading', text: 'Our schedule', selector: 'main .cards li:nth-child(3) h3', block: 4 },
  { kind: 'link', text: 'Read more', selector: 'main .cards li:nth-child(1) a', block: 4 }, { kind: 'link', text: 'Read more', selector: 'main .cards li:nth-child(2) a', block: 4 }, { kind: 'link', text: 'Read more', selector: 'main .cards li:nth-child(3) a', block: 4 },
  { kind: 'button', text: 'Send', selector: 'main .form button', block: 6 }] });
const INDEX = () => ({ ...pageIndexOf(RAW()), parts: partsOf(RAW()) });
const part = (text, index = INDEX()) => partOf(readInput({ text }), index);

describe('the page\'s pieces, checked', () => {
  test('each keeps its kind, its words, its selector and its block\'s place in the list as kept', () => {
    const ix = INDEX(); assert.deepEqual(ix.blocks.map((b) => b.block), ['hero', 'quick-links', 'default-content', 'cards', 'columns', 'form']); assert.equal(ix.parts.length, 15, 'the piece of what is no block is left out');
    assert.deepEqual(ix.parts[0], { kind: 'heading', text: 'Banking that fits your day', selector: 'main .hero h1', block: 0 }); assert.deepEqual(ix.parts.filter((p) => p.kind === 'link').map((p) => p.block), [1, 1, 1, 1, 3, 3, 3]); assert.equal(ix.parts.at(-1).block, 5); });
  test('what is not a piece is left out: another kind, no words, no selector, a selector cut or with markup, a block that is not there', () => {
    const blocks = [{ block: 'hero', text: 'x', selector: '.hero' }]; const ok = { kind: 'heading', text: 'A title', selector: '.hero h1', block: 0 };
    for (const bad of [{ ...ok, kind: 'paragraph' }, { ...ok, kind: undefined }, { ...ok, text: '' }, { ...ok, text: '  ' }, { ...ok, selector: '' }, { ...ok, selector: `.${'a'.repeat(300)}` }, { ...ok, selector: '<img src=x onerror=alert(1)>' }, { ...ok, selector: '.a { color: red }' }, { ...ok, selector: 7 }, { ...ok, block: 1 }, { ...ok, block: '0' }, { ...ok, block: -1 }, null, 'x', 5])
      assert.deepEqual(partsOf({ blocks, parts: [bad] }), [], JSON.stringify(bad));
    assert.deepEqual(partsOf({ blocks, parts: [ok] }), [ok]); assert.deepEqual(partsOf({ blocks }), []); assert.deepEqual(partsOf({ parts: [ok] }), []); assert.deepEqual(partsOf(null), []);
    assert.equal(partsOf({ blocks, parts: [{ ...ok, text: `  A <b>bold</b>\n title\u202E ${'x'.repeat(200)}` }] })[0].text.length, 120); assert.doesNotMatch(partsOf({ blocks, parts: [{ ...ok, text: 'A <b>bold</b>\ntitle\u202E' }] })[0].text, /[<>\n\u202E]/);
    assert.equal(partsOf({ blocks, parts: Array.from({ length: 500 }, (_, i) => ({ ...ok, selector: `.hero h1:nth-of-type(${i + 1})` })) }).length, MAX_PARTS); assert.equal(MAX_PARTS, 200); });
  test('a block is named by a string: a name that is a list, a number or an object is no block, and its pieces are left out', () => {
    const hero = { block: 'hero', text: 'x', selector: '.hero' }; const piece = (block) => ({ kind: 'heading', text: 'A title', selector: '.hero h1', block });
    for (const block of [['hero'], ['hero', 'cards'], 7, { name: 'hero' }, true, null, undefined]) { const raw = { blocks: [{ ...hero, block }, hero], parts: [piece(0), piece(1)] };
      assert.deepEqual(pageIndexOf(raw).blocks.map((b) => b.block), ['hero'], JSON.stringify(block)); assert.deepEqual(partsOf(raw), [{ ...piece(0), block: 0 }], JSON.stringify(block));
      assert.equal(pageIndexOf({ blocks: [{ ...hero, block }] }), null); assert.deepEqual(partsOf({ blocks: [{ ...hero, block }], parts: [piece(0)] }), []);
      assert.deepEqual(partOf('make the hero calmer', { ...pageIndexOf(raw), parts: partsOf(raw) }).one.label, 'Hero'); } });
  test('placing usage data is as it was: the pieces are beside the blocks, not in them', () => {
    const ix = INDEX(); assert.deepEqual(Object.keys(pageIndexOf(RAW())), ['blocks']); const p = placerOf(ix, { path: '/' });
    assert.deepEqual(p.click('.cards a', '/service'), { i: 3, text: 'Read more' }); assert.deepEqual(p.click('"Find a"', ''), { i: 1, text: 'Find a branch' }); assert.equal(p.view('.cards-card'), 3); });
});

describe('a part read from the words, in code', () => {
  test('one part: where it is said to be, and like pieces that are all a block holds are that block', () => {
    const r = part('make the links under the hero easier to read');
    assert.deepEqual(r, { one: { label: 'Quick links', title: 'The quick links', sub: '“Open an account”', selector: 'main .quick-links', words: 'the links under the hero', others: [] } }); });
  test('one part: quoted words that start a piece\'s words, with its kind', () => {
    const r = part('make the “Explore our range” title bigger');
    assert.deepEqual(r, { one: { label: 'Explore our range', title: 'The section’s title', sub: '“Explore our range”', selector: 'main > div:nth-of-type(3) h2', words: 'the “Explore our range” title', others: [] } });
    assert.equal(part('the "Explore our" title').one.selector, 'main > div:nth-of-type(3) h2'); assert.equal(part('make "Find a branch" stand out').one.selector, 'main .quick-links li:nth-child(2) a'); });
  test('several: the titles are in three places, lettered in the page\'s order, and one option holds them all', () => {
    const r = part('make the titles bigger'); assert.equal(r.many.length, 3); assert.equal(r.says, 'titles'); assert.equal(r.words, 'the titles');
    assert.deepEqual(r.many.map((c) => [c.title, c.sub, c.label]), [['The hero title', '“Banking that fits your day”', 'Banking that fits your day'], ['The section’s title', '“Explore our range”', 'Explore our range'], ['The three card titles', 'Our products, Service levels, Our schedule', 'Three card titles']]);
    assert.deepEqual(r.many[2].selectors, ['main .cards li:nth-child(1) h3', 'main .cards li:nth-child(2) h3', 'main .cards li:nth-child(3) h3']); assert.equal(r.many[2].selector, r.many[2].selectors[0]); assert.ok(!('selectors' in r.many[0])); assert.ok(!('at' in r.many[0]));
    assert.deepEqual({ ...r.all, selectors: r.all.selectors.length }, { label: 'Every title on the page', title: 'Every title on the page', sub: '5 titles, kept in step with each other', selector: 'main .hero h1', selectors: 5, holds: true }); });
  test('none, and the words are about the page: nothing to look for', () => {
    for (const text of ['make this page calmer', 'make the page calmer', 'make it warmer', 'make the whole thing lighter', 'more contrast everywhere', 'make the colours warmer', 'make all the titles bigger', 'make every button rounder', 'make titles bigger', 'bigger buttons please'])
      assert.deepEqual(part(text), { none: true, names: false }, text); });
  test('none, and the words name a thing that code did not find: a model may look', () => {
    for (const text of ['make the price table easier to scan', 'the price table', 'shorten the intro', 'make the video smaller', 'make the third button red', 'the picture under the cards'])
      assert.deepEqual(part(text), { none: true, names: true }, text); });
  test('a block by its name, in the singular or the plural; a piece of a kind inside a named block', () => {
    assert.equal(part('make the hero calmer').one.selector, 'main > div:nth-of-type(1) .hero'); assert.equal(part('make the hero calmer').one.label, 'Hero'); assert.equal(part('make the hero calmer').one.words, 'the hero');
    assert.equal(part('more room in the cards').one.selector, 'main .cards'); assert.equal(part('tighten the quick links').one.label, 'Quick links'); assert.equal(part('give the form more air').one.selector, 'main .form');
    assert.deepEqual(part('make the hero title bolder').one, { label: 'Banking that fits your day', title: 'The hero title', sub: '“Banking that fits your day”', selector: 'main .hero h1', words: 'the hero title', others: [] });
    const cards = part('make the card titles smaller').one; assert.equal(cards.label, 'Three card titles'); assert.equal(cards.selectors.length, 3); assert.equal(cards.words, 'the card titles');
    assert.equal(part('make all the titles in the cards smaller').one.selectors.length, 3, 'every one of a named block\'s is that block\'s part');
    assert.equal(part('make the hero photo larger').one.selector, 'main .hero picture img'); });
  test('the order: first and last among those that fit, under and above, at the top and at the bottom', () => {
    const two = part('make the button rounder'); assert.deepEqual(two.many.map((c) => c.title), ['The hero button', 'The form button']); assert.ok(!two.all, 'one button asked for: no option for them all'); assert.equal(two.says, 'buttons');
    const last = part('make the last button rounder'); assert.equal(last.one.selector, 'main .form button'); assert.deepEqual(last.one.others, [{ label: 'Get started', selectors: ['main .hero a.button'] }]); assert.equal(part('make the first button rounder').one.selector, 'main .hero a.button');
    assert.equal(part('the title above the cards').one.selector, 'main > div:nth-of-type(3) h2'); assert.equal(part('the section under the cards needs more room').one.selector, 'main .columns'); assert.equal(part('the button at the bottom').one.selector, 'main .form button');
    assert.equal(part('make the block under “Explore our range” wider').one.selector, 'main .cards'); assert.equal(part('the links below the hero').one.label, 'Quick links'); });
  test('one of several like pieces, by its place or by its own words', () => {
    const second = part('make the second card title red').one; assert.equal(second.selector, 'main .cards li:nth-child(2) h3'); assert.equal(second.label, 'Service levels'); assert.equal(second.words, 'the second card title'); assert.deepEqual(second.others.map((o) => o.label), ['Our products', 'Our schedule']);
    assert.equal(part('the last link under the hero').one.selector, 'main .quick-links li:nth-child(4) a'); assert.equal(part('the third card title').one.label, 'Our schedule'); assert.deepEqual(part('the fourth card title'), { none: true, names: true }, 'there are three'); assert.deepEqual(part('make the third button red'), { none: true, names: true });
    assert.equal(part('make the Send button bigger').one.selector, 'main .form button'); assert.equal(part('make the send button bigger').one.words, 'the send button'); assert.equal(part('make the “Find a branch” link bolder').one.selector, 'main .quick-links li:nth-child(2) a'); });
  test('not one part of this page: two blocks named, something moved somewhere, the site\'s header or footer', () => {
    for (const text of ['swap the hero and the cards', 'reduce the space between the hero and the quick links', 'I want the form to look like the hero', 'make the footer links smaller', 'make the header title smaller', 'make the menu bolder']) assert.deepEqual(part(text), { none: true, names: false }, text);
    assert.equal(part('move the cards above the quick links').one.selector, 'main .cards', 'where it goes is not where it is'); assert.equal(part('put the form first').one.label, 'Form'); });
  test('a heading\'s own words without quotes; quoted words that are on no part are content, not a name', () => {
    assert.equal(part('make explore our range stand out more').one.selector, 'main > div:nth-of-type(3) h2');
    const r = part('change the hero title to “Welcome home”'); assert.equal(r.one.selector, 'main .hero h1'); assert.equal(r.one.words, 'the hero title');
    assert.deepEqual(part('say “Our new titles” somewhere'), { none: true, names: false }, 'a kind named inside quoted content names nothing'); });
  test('what must stay is not what changes; more than four that fit are not asked about; a page with no blocks has no part', () => {
    assert.equal(part('Make the hero bolder. Keep the cards as they are.').one.label, 'Hero');
    const many = INDEX(); many.parts = [...many.parts, ...[1, 2, 4].map((b) => ({ kind: 'heading', text: `More ${b}`, selector: `.more-${b} h2`, block: b }))]; assert.deepEqual(part('make the titles bigger', many), { none: true, names: true });
    assert.deepEqual(partOf(readInput({ text: 'make the hero calmer' }), null), { none: true, names: false }); assert.deepEqual(partOf('', INDEX()), { none: true, names: false }); assert.equal(partOf('make the hero calmer', INDEX()).one.label, 'Hero', 'the words alone will do'); });
  test('the page\'s own words cannot bring markup into what a card draws', () => {
    const raw = RAW(); raw.blocks[0].text = 'Banking <img src=x onerror=alert(1)> today'; raw.parts[0].text = 'Banking <img src=x onerror=alert(1)> today'; const ix = { ...pageIndexOf(raw), parts: partsOf(raw) };
    const drawn = (r) => [r.one, ...(r.many || []), r.all].filter(Boolean).flatMap((c) => [c.label, c.title, c.sub, c.words, ...(c.others || []).map((o) => o.label)]).join(' | ');
    for (const text of ['make the hero calmer', 'make the hero title bolder', 'make the titles bigger', 'the title above the quick links']) { const r = partOf(readInput({ text }), ix); assert.ok(r.one || r.many, text); assert.doesNotMatch(drawn(r), /[<>]/, text); } });
});

// ---------- the small call ----------
const message = (text) => ({ content: [{ type: 'text', text }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const stub = (answer, { wait = 0 } = {}) => { const requests = []; return { requests, providers: { claude: { via: 'stub' } }, messages: { stream() { throw new Error('no stream here'); },
  async create(p) { requests.push(p); if (wait) await new Promise((ok) => { setTimeout(ok, wait); }); return message(typeof answer === 'function' ? answer(p) : answer); } } }; };

describe('the small call, where code found none', () => {
  test('the list: every block, then its pieces, numbered top to bottom', () => {
    const list = partList(INDEX()); assert.equal(list.length, 21); assert.deepEqual(list[0], { kind: 'block', block: 'hero', text: 'Banking that fits your day', label: 'Hero', selector: 'main > div:nth-of-type(1) .hero' });
    assert.deepEqual(list[1], { kind: 'heading', block: 'hero', text: 'Banking that fits your day', label: 'Banking that fits your day', selector: 'main .hero h1' }); assert.equal(list[9].label, 'Explore our range', 'default content is named by its words');
    const said = locateList(list).split('\n'); assert.equal(said[0], '1. block hero: "Banking that fits your day"'); assert.equal(said[1], '2.    heading in hero: "Banking that fits your day"'); assert.equal(said.length, 21); });
  test('the task: a short answer, no thinking, not the person\'s to pick; the prompt asks for a number of the list', () => {
    assert.deepEqual({ ...TASKS['stardust.locate'], does: 0 }, { model: 'claude-opus-5-5', effort: 'low', maxTokens: 1000, thinking: false, does: 0 }); assert.ok(!TASKS['stardust.locate'].pick);
    assert.match(LOCATE_SYSTEM, /^A person typed a request about one part of a web page without pointing at it\./); assert.match(LOCATE_SYSTEM, /Answer JSON only: \{"index": <a number or null>, "others": \[numbers, 4 at most\]/); });
  test('a number on the list is the part, with the others that could be meant', async () => { const llm = stub('{"index": 19, "others": [12, 19, 99, 1], "why": "the rates paragraph"}');
    const r = await quiet(() => locatePart({ llm }, { text: 'make the price table easier to scan', index: INDEX(), outline: '1. `main > div` y 0' }));
    assert.deepEqual(r.one, { label: 'Columns', selector: 'main .columns' }); assert.deepEqual(r.others, [{ label: 'Cards', selector: 'main .cards' }, { label: 'Hero', selector: 'main > div:nth-of-type(1) .hero' }]); assert.equal(r.done.model, 'stub');
    const p = llm.requests[0]; assert.equal(p.system, LOCATE_SYSTEM); assert.equal(p.max_tokens, 1000); assert.match(p.messages[0].content, /^The request: make the price table easier to scan\n\nThe page's parts, top to bottom:\n1\. block hero/); assert.match(p.messages[0].content, /The page's outline, for where things are:\n1\. `main > div` y 0$/); });
  test('a number off the list, a null, an answer that is not JSON, a failure and a time-out are none', async () => {
    for (const answer of ['{"index": 22, "others": [], "why": "x"}', '{"index": 0}', '{"index": "3"}', '{"index": null, "others": [], "why": "no part fits"}', 'I think it is the third one.', '']) { const r = await quiet(() => locatePart({ llm: stub(answer) }, { text: 'the price table', index: INDEX() })); assert.equal(r.none, true, answer); assert.ok(!r.one); assert.deepEqual(r.others, []); }
    const about = await quiet(() => locatePart({ llm: stub('{"index": null, "others": [1, 10, 12, 13, 14, 15], "page": true, "why": "the whole page"}') }, { text: 'x', index: INDEX() })); assert.equal(about.page, true); assert.equal(about.others.length, 4, 'four at most');
    const boom = await quiet(() => locatePart({ llm: { messages: { create: async () => { throw new Error('the model is away'); } } } }, { text: 'x', index: INDEX() })); assert.deepEqual(boom, { none: true, others: [], failed: true });
    const t0 = Date.now(); const late = await quiet(() => locatePart({ llm: stub('{"index": 1}', { wait: 400 }), env: { SL_LOCATE_MS: '30' } }, { text: 'x', index: INDEX() })); assert.deepEqual(late, { none: true, others: [], failed: true }); assert.ok(Date.now() - t0 < 350, 'it does not wait for the answer');
    assert.deepEqual(await locatePart({ llm: null }, { text: 'x', index: INDEX() }), { none: true, others: [], failed: true }); assert.deepEqual(await locatePart({ llm: stub('{"index": 1}') }, { text: 'x', index: null }), { none: true, others: [], failed: true }); });
});

// ---------- act or ask ----------
describe('act or ask, with the page sent', () => {
  const PAGE = () => ({ outline: '1. `main > div:nth-of-type(1)` y 0, h 600\n   blocks: hero `main .hero`', index: RAW() });
  const ask = (ctx, body) => quiet(() => post(ctx, 'ask/route', body));
  test('no page sent (today\'s interface, an older extension): a changed page, as before, and no model call', async () => { const llm = stub('{"index": 1}'); const ctx = makeCtx({ llm });
    for (const text of ['make the links under the hero easier to read', 'make the titles bigger', 'make the price table easier to scan', 'make the hero calmer']) { const r = await ask(ctx, { text, where: 'page' });
      assert.deepEqual(r.body, { act: { output: 'changed-page', text, parts: readInput({ text }).parts, assumed: [] }, rule: 'page' }, text); }
    assert.equal(llm.requests.length, 0); assert.deepEqual((await ask(ctx, { text: 'make the hero calmer', where: 'page', page: {} })).body.rule, 'page', 'a page with no index is no page'); assert.deepEqual((await ask(ctx, { text: 'make the hero calmer', where: 'page', page: 'x' })).body.rule, 'page'); });
  test('a body made by hand whose block is named by a list: the route answers, with that block left out', async () => { const ctx = makeCtx({ llm: stub('{"index": 1}') }); const bad = { block: ['hero'], text: 'x', selector: 'main .hero', links: [], media: [], heads: [], ids: [] };
    const only = await ask(ctx, { text: 'make the hero calmer', where: 'page', page: { outline: '', index: { blocks: [bad], parts: [] } } }); assert.equal(only.status, 200, JSON.stringify(only.body)); assert.equal(only.body.rule, 'page', 'no block is left: no page index');
    const beside = await ask(ctx, { text: 'make the hero calmer', where: 'page', page: { outline: '', index: { blocks: [bad, ...RAW().blocks], parts: RAW().parts.map((p) => ({ ...p, block: p.block + 1 })) } } });
    assert.equal(beside.status, 200, JSON.stringify(beside.body)); assert.equal(beside.body.rule, 'part'); assert.equal(beside.body.act.selector, 'main > div:nth-of-type(1) .hero'); });
  test('one part found in code: an act on it, with the words that named it and the move that points at it; no model call', async () => { const llm = stub('{"index": 1}'); const ctx = makeCtx({ llm }); const text = 'make the links under the hero easier to read';
    const r = await ask(ctx, { text, where: 'page', page: PAGE() });
    assert.deepEqual(r.body, { act: { output: 'element', text, parts: readInput({ text }).parts, selector: 'main .quick-links', part: { label: 'Quick links', by: 'words', words: 'the links under the hero', others: [] }, moves: [{ move: 'point', selector: 'main .quick-links' }], assumed: [] }, rule: 'part' });
    const pieces = (await ask(ctx, { text: 'make the card titles smaller', page: PAGE() })).body.act; assert.equal(pieces.selectors.length, 3); assert.equal(pieces.selector, pieces.selectors[0]); assert.deepEqual(pieces.moves, [{ move: 'point', selector: pieces.selector }]);
    assert.equal(llm.requests.length, 0); assert.deepEqual(ctx.store.puts, [], 'nothing is stored'); });
  test('two to four found: one question, the candidates lettered, each option with its act; nothing recorded', async () => { const ctx = makeCtx({ llm: stub('{"index": 1}') });
    const r = await ask(ctx, { text: 'make the titles bigger', where: 'page', page: PAGE() }); const q = r.body.ask; assert.equal(r.body.rule, 'part'); assert.equal(q.key, 'which-part'); assert.equal(q.says, 'Which titles?');
    assert.deepEqual(q.options.map((o) => [o.id, o.letter, o.title, o.likely, !!o.holds]), [['o1', 'A', 'The hero title', true, false], ['o2', 'B', 'The section’s title', false, false], ['o3', 'C', 'The three card titles', false, false], ['o4', 'D', 'Every title on the page', false, true]]);
    assert.deepEqual(q.options[2].act, { output: 'element', selector: 'main .cards li:nth-child(1) h3', selectors: ['main .cards li:nth-child(1) h3', 'main .cards li:nth-child(2) h3', 'main .cards li:nth-child(3) h3'],
      part: { label: 'Three card titles', by: 'words', words: 'the titles', others: [{ label: 'Banking that fits your day', selectors: ['main .hero h1'] }, { label: 'Explore our range', selectors: ['main > div:nth-of-type(3) h2'] }] }, moves: [{ move: 'point', selector: 'main .cards li:nth-child(1) h3' }] });
    assert.equal(q.options[3].act.selectors.length, 5); assert.equal(q.options[3].act.part.others.length, 3);
    // (the overlay runs the answer itself; sent back all the same, it is acted on and not kept as a record)
    const back = await ask(ctx, { text: 'make the titles bigger', where: 'page', page: PAGE(), answer: { key: 'which-part', id: 'o2' } }); assert.equal(back.body.act.output, 'element'); assert.equal(back.body.act.selector, 'main > div:nth-of-type(3) h2'); assert.equal(back.body.act.part.by, 'words'); assert.deepEqual(back.body.act.moves, [{ move: 'point', selector: 'main > div:nth-of-type(3) h2' }]);
    assert.deepEqual(ctx.store.puts, [], 'no record of the answer'); });
  test('none in code and the words name a thing: the small call; a part found is the act, with the others it named', async () => { const llm = stub('{"index": 19, "others": [12], "why": "the rates paragraph"}'); const ctx = makeCtx({ llm }); const text = 'make the price table easier to scan';
    const r = await ask(ctx, { text, where: 'page', page: PAGE() });
    assert.deepEqual(r.body, { act: { output: 'element', text, parts: readInput({ text }).parts, selector: 'main .columns', part: { label: 'Columns', by: 'words', words: text, others: [{ label: 'Cards', selectors: ['main .cards'] }] }, moves: [{ move: 'point', selector: 'main .columns' }], assumed: [] }, rule: 'part' });
    assert.equal(llm.requests.length, 1); assert.match(llm.requests[0].messages[0].content, /The page's outline, for where things are:\n1\. `main > div:nth-of-type\(1\)`/); assert.ok(!ctx.store.puts.some((k) => /^(threads|views|records|variants)/.test(k)), 'nothing of the page is stored'); });
  test('the person\'s own words, kept with the part the small call found, are plain text', async () => { const text = 'make the price table easier\u202E to scan <img src=x onerror=alert(1)> and <b>bold</b>';
    const act = (await ask(makeCtx({ llm: stub('{"index": 19, "others": [12], "why": "x"}') }), { text, where: 'page', page: PAGE() })).body.act; assert.equal(act.selector, 'main .columns'); assert.doesNotMatch(act.part.words, /[<>\u202E]/); assert.match(act.part.words, /^make the price table easier to scan img src=x onerror=alert\(1\) and b bold \/b$/);
    const q = (await ask(makeCtx({ llm: stub('{"index": null, "others": [19, 12], "why": "x"}') }), { text, where: 'page', page: PAGE() })).body.ask; for (const o of q.options) assert.doesNotMatch(`${o.title} ${o.sub} ${o.act.part.words} ${o.act.part.label}`, /[<>\u202E]/); });
  test('the call finds none: asked to point; it names several: asked which; it says the whole page: a changed page; it fails or is late: asked to point', async () => { const text = 'make the price table easier to scan'; const body = { text, where: 'page', page: PAGE() };
    assert.deepEqual((await ask(makeCtx({ llm: stub('{"index": null, "others": [], "why": "no table"}') }), body)).body, { point: { says: 'Point at the part, or say where it is.' }, rule: 'part' });
    const which = (await ask(makeCtx({ llm: stub('{"index": null, "others": [19, 12], "why": "two could be meant"}') }), body)).body; assert.equal(which.rule, 'part'); assert.equal(which.ask.key, 'which-part'); assert.equal(which.ask.says, 'Which part?');
    assert.deepEqual(which.ask.options.map((o) => [o.letter, o.title, o.act.selector, o.act.part.words]), [['A', 'Columns', 'main .columns', text], ['B', 'Cards', 'main .cards', text]]);
    assert.deepEqual((await ask(makeCtx({ llm: stub('{"index": null, "others": [19], "why": "maybe"}') }), body)).body.point, { says: 'Point at the part, or say where it is.' }, 'one that could be meant is not a question');
    const whole = (await ask(makeCtx({ llm: stub('{"index": null, "others": [], "page": true, "why": "the whole page"}') }), body)).body; assert.equal(whole.rule, 'page'); assert.equal(whole.act.output, 'changed-page');
    assert.deepEqual((await ask(makeCtx({ llm: { providers: {}, messages: { create: async () => { throw new Error('away'); } } } }), body)).body.point, { says: 'Point at the part, or say where it is.' });
    assert.deepEqual((await ask(makeCtx({ llm: stub('{"index": 1}', { wait: 300 }), env: { SL_LOCATE_MS: '20' } }), body)).body.point, { says: 'Point at the part, or say where it is.' }); });
  test('no call where code said the words are about the page, where another rule decides, where something is selected, on a board, with no model, behind a passcode', async () => { const llm = stub('{"index": 1}'); const ctx = makeCtx({ llm }); const page = PAGE();
    assert.equal((await ask(ctx, { text: 'make this page calmer', where: 'page', page })).body.act.output, 'changed-page');
    assert.equal((await ask(ctx, { text: 'Why is the hero so tall?', where: 'page', page })).body.act.output, 'answer', 'a question goes to an answer first');
    assert.equal((await ask(ctx, { text: 'Make 3 variants of the hero', where: 'page', page })).body.act.output, 'variants'); assert.equal((await ask(ctx, { text: 'A landing page at /spring-sale with the hero', where: 'page', page })).body.act.output, 'new-page');
    assert.equal((await ask(ctx, { text: 'Try a bolder hero title', where: 'page', page })).body.ask.key, 'explore');
    const sel = (await ask(ctx, { text: 'make the price table easier to scan', where: 'page', page, selected: { kind: 'element', selector: '.cards' } })).body; assert.equal(sel.rule, 'element'); assert.equal(sel.act.selector, '.cards'); assert.ok(!sel.act.part);
    assert.equal((await ask(ctx, { text: 'make the hero calmer', where: 'board-page', page })).body.act.output, 'changed-page'); assert.equal((await ask(ctx, { text: 'make the price table easier to scan', where: 'board-page', page })).body.act.output, 'changed-page');
    assert.equal(llm.requests.length, 0);
    assert.equal((await ask(makeCtx(), { text: 'make the price table easier to scan', where: 'page', page })).body.act.output, 'changed-page', 'no model: as before');
    const gated = makeCtx({ llm, env: { SL_CODE: 'open-sesame' } }); assert.equal((await ask(gated, { text: 'make the price table easier to scan', where: 'page', page })).body.act.output, 'changed-page'); assert.equal(llm.requests.length, 0);
    assert.equal((await ask(gated, { text: 'make the hero calmer', where: 'page', page })).body.rule, 'part', 'what code finds needs no model'); });
  test('a tool asked for with nothing selected opens on the part its words name', async () => { const ctx = makeCtx({ llm: stub('{"index": 1}') }); const tools = [{ id: 'figma', name: 'Figma' }];
    const r = (await ask(ctx, { text: 'adjust the hero title in Figma', where: 'page', tools, page: PAGE() })).body; assert.equal(r.rule, 'tool'); assert.equal(r.act.output, 'tool'); assert.equal(r.act.tool, 'figma'); assert.equal(r.act.selector, 'main .hero h1');
    assert.deepEqual(r.act.part, { label: 'Banking that fits your day', by: 'words', words: 'the hero title', others: [] }); assert.deepEqual(r.act.moves, [{ move: 'point', selector: 'main .hero h1' }]);
    const none = (await ask(ctx, { text: 'open this in Figma', where: 'page', tools, page: PAGE() })).body; assert.deepEqual(Object.keys(none.act), ['output', 'text', 'parts', 'tool', 'name', 'assumed'], 'no part named: the act as before');
    const old = (await ask(ctx, { text: 'adjust the hero title in Figma', where: 'page', tools })).body; assert.deepEqual(Object.keys(old.act), ['output', 'text', 'parts', 'tool', 'name', 'assumed'], 'no page sent: the act as before'); assert.equal(ctx.llm.requests.length, 0); });
});

// ---------- the thread keeps that its part was chosen ----------
describe('a thread whose part Stardust chose', () => {
  const CHOSEN = () => ({ by: 'words', words: 'the links under the hero', others: [{ label: 'Cards', selectors: ['main .cards'] }] });
  test('chosenOf: the words and the others, plain; anything else is no choice', () => {
    assert.deepEqual(chosenOf(CHOSEN()), CHOSEN()); assert.deepEqual(chosenOf({ by: 'words' }), { by: 'words', words: '', others: [] });
    for (const raw of [null, undefined, 'words', [], {}, { by: 'hand', words: 'x' }, { words: 'x' }]) assert.equal(chosenOf(raw), null);
    assert.equal(chosenOf({ by: 'words', words: 'x'.repeat(300) }).words.length, 120); assert.equal(chosenOf({ by: 'words', words: 'the <b>links</b>' }).words, '', 'words with markup are not kept'); assert.equal(chosenOf({ by: 'words', words: 'the\nlinks\u202E here' }).words, 'the links here');
    const many = chosenOf({ by: 'words', words: 'x', others: [{ label: '<i>A</i>', selectors: ['.a'] }, { label: 'B', selectors: [] }, { label: 'C', selectors: ['<img>', '.c { }', 7] }, { label: 'D', selectors: Array.from({ length: 20 }, (_, i) => `.d${i}`) }, { label: 'E', selectors: ['.e'] }, { label: 'F', selectors: ['.f'] }, { label: 'G', selectors: ['.g'] }, 'x', null] });
    assert.deepEqual(many.others.map((o) => [o.label, o.selectors.length]), [['D', 12], ['E', 1], ['F', 1]], 'three at most, twelve selectors each, none with markup'); });
  test('a thread is made with it, thread/selectors keeps it, changes it, and takes it away with null', async () => { const ctx = makeCtx();
    const made = (await post(ctx, 'threads', { selector: 'main .quick-links', label: 'Quick links', chosen: CHOSEN() })).body.thread; assert.deepEqual(made.chosen, CHOSEN()); assert.deepEqual((await stored(ctx))[0].chosen, CHOSEN());
    const plain = (await post(ctx, 'threads', { selector: 'main .cards', label: 'Cards' })).body.thread; assert.ok(!('chosen' in plain), 'a thread made as today has none'); assert.ok(!('chosen' in (await post(ctx, 'threads', { selector: '.x', chosen: { by: 'hand' } })).body.thread));
    let t = (await post(ctx, 'thread/selectors', { threadId: made.id, selectors: ['main .cards'], label: 'Cards' })).body.thread; assert.deepEqual(t.chosen, CHOSEN(), 'left out, it stays'); assert.equal(t.selector, 'main .cards');
    t = (await post(ctx, 'thread/selectors', { threadId: made.id, selectors: ['main .cards'], chosen: { by: 'words', words: 'the cards', others: [] } })).body.thread; assert.deepEqual(t.chosen, { by: 'words', words: 'the cards', others: [] });
    t = (await post(ctx, 'thread/selectors', { threadId: made.id, selectors: ['main .hero'], label: 'Hero', chosen: null })).body.thread; assert.ok(!('chosen' in t)); assert.ok(!('chosen' in (await stored(ctx))[0]));
    t = (await post(ctx, 'thread/selectors', { threadId: plain.id, selectors: ['main .hero'], chosen: CHOSEN() })).body.thread; assert.deepEqual(t.chosen, CHOSEN()); });
});

// (the rule's own table is in intake.test.mjs)
test('decide stays plain code: the rule reads what was found, and is silent when nothing was', () => {
  const one = { label: 'Hero', selector: '.hero', words: 'the hero', others: [] }; const input = readInput({ text: 'make the hero calmer' });
  assert.equal(decide(input, { where: 'page' }, { part: { one } }).rule, 'part'); assert.equal(decide(input, { where: 'page' }, {}).rule, 'page'); assert.equal(decide(input, { where: 'page' }, { part: { none: true, names: true } }).rule, 'page');
  assert.equal(decide(input, { where: 'page' }, { part: { one: { ...one, selector: '<b>' } } }).rule, 'page', 'a part that cannot be pointed at is no part'); });

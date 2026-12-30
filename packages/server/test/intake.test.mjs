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
// Act or ask (intake.mjs): the written rules as a table of inputs → act or ask, and the output; the input split into intent, findings,
// content and constraints; a question answered once and not asked again; never a question about the reach; ask/route and its records.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readInput, decide, RULES, slugOf, aboutText, aboutFrom } from '../src/intake.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post } from './helpers.mjs';

const run = (text, scope = { where: 'page' }, ctx = {}) => decide(readInput({ text }), scope, { base: '/cargo', blocks: ['cards', 'discover-more', 'hero'], tools: [{ id: 'figma', name: 'Figma' }], ...ctx });
// [input, where it came from (and what is selected), act or ask, the output (or the question's key), more]
const TABLE = [
  ['Why do people leave this page?', { where: 'page' }, 'act', 'answer'],
  ['What does the tracking box do?', { where: 'board-page' }, 'act', 'answer'],
  ['Can you make the hero calmer?', { where: 'page' }, 'act', 'changed-page'],
  ['Make 3 variants of this page for first-time visitors', { where: 'page' }, 'act', 'variants', { n: 3 }],
  ['Two versions of the hero: one for members, one for newcomers', { where: 'board-page' }, 'act', 'variants', { n: 2 }],
  ['Make variants for each audience', { where: 'board-page' }, 'act', 'variants', { n: null, assumed: /one variant for each intent/ }],
  ['Make the hero calmer', { where: 'board-page' }, 'act', 'changed-page'],
  ['Make the hero calmer', { where: 'page' }, 'act', 'changed-page'],
  ['Make the hero calmer', { where: 'board-page', selected: { kind: 'variant', id: 'variant:/v/a' } }, 'act', 'variants', { n: 1, from: 'variant:/v/a' }],
  ['Shorten the intro. Keep the tracking box. 54% of visitors leave without a click.', { where: 'board-page' }, 'act', 'changed-page'],
  ['Try a bolder hero', { where: 'board-page' }, 'ask', 'explore'],
  ['What if the cards were a timeline', { where: 'page' }, 'ask', 'explore'],
  ['Make it calmer or more playful', { where: 'page' }, 'ask', 'competing'],
  ['Create a new page for the spring campaign', { where: 'page' }, 'ask', 'new-page-path'],
  ['A landing page at /spring-sale for the sale', { where: 'page' }, 'act', 'new-page', { path: '/spring-sale' }],
  ['Make a new block comparing our plans', { where: 'page' }, 'act', 'block'],
  ['3 directions, bolder each time', { where: 'board-block', selected: { kind: 'block', name: 'cards' } }, 'act', 'block'],
  // an existing block named, for every page that uses it: that block's board (a new block stays new; without the reach words, the page)
  ["Make the cards block's whole card clickable everywhere", { where: 'page' }, 'act', 'block', { block: 'cards', named: true, fresh: null }],
  ['The discover-more block on every page: visitors tap its pictures and nothing happens', { where: 'board-page' }, 'act', 'block', { block: 'discover-more' }],
  ['Make the discover more block calmer wherever it is used', { where: 'page' }, 'act', 'block', { block: 'discover-more' }],
  ['Make a new block like the cards block, for every page', { where: 'page' }, 'act', 'block', { fresh: true, block: null }],
  ['Make the cards block bigger', { where: 'page' }, 'act', 'changed-page'],
  ['Make the gallery block lighter everywhere', { where: 'page' }, 'act', 'changed-page'], // (a block the site's map does not have: not routed to a board)
  ['Remove the border', { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, 'act', 'element'],
  ['Make 3 variants of this card', { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, 'act', 'variants', { n: 3 }],
  ['Use the site blue on every page', { where: 'page' }, 'act', 'design-system', { assumed: /made on this page first/ }],
  ['Make the buttons rounder across the site', { where: 'comment', selected: { kind: 'element' } }, 'act', 'design-system', { assumed: /made on this page first/ }],
  // one of Stardust's own tools asked for by name: that tool (never left to the model, which has none and says it cannot); wherever it was asked
  ['adjust in figma', { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, 'act', 'tool', { tool: 'figma', name: 'Figma' }],
  ['Open this in Figma', { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, 'act', 'tool', { tool: 'figma' }],
  ['figma', { where: 'comment', selected: { kind: 'element' } }, 'act', 'tool', { tool: 'figma' }],
  ['Can I edit it in Figma?', { where: 'comment', selected: { kind: 'element' } }, 'act', 'tool', { tool: 'figma' }],
  ['How do I open this in Figma?', { where: 'page' }, 'act', 'tool', { tool: 'figma' }],
  ['I want to tweak the spacing in Figma instead', { where: 'board-block', selected: { kind: 'block', name: 'cards' } }, 'act', 'tool', { tool: 'figma' }],
  ['take it to Figma, please', { where: 'board-page' }, 'act', 'tool', { tool: 'figma' }],
  ['open this in Figma so I can fix the spacing', { where: 'comment', selected: { kind: 'element' } }, 'act', 'tool', { tool: 'figma' }],
  // the tool only spoken of (a design from it to follow, something to match or copy from it, its name as content): a change as any other
  ['Make it look like the Figma file', { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, 'act', 'element'],
  ['Use the colours from Figma', { where: 'page' }, 'act', 'changed-page'],
  ['Match the Figma design: bigger heading, less space', { where: 'page' }, 'act', 'changed-page'],
  ['Change the heading to "Design in Figma"', { where: 'comment', selected: { kind: 'element' } }, 'act', 'element'],
  ['Change the button label to Figma', { where: 'comment', selected: { kind: 'element' } }, 'act', 'element'],
  ['Add a Figma logo to the footer', { where: 'page' }, 'act', 'changed-page'],
];

describe('act or ask: the written rules', () => {
  for (const [text, scope, kind, out, more = {}] of TABLE) test(`${scope.where}${scope.selected ? ` (${scope.selected.kind})` : ''}: "${text}" → ${kind} ${out}${kind === 'act' ? (more.assumed ? ', said as assumed' : ', nothing assumed') : ''}`, () => {
    const d = run(text, scope); assert.ok(d[kind], `${kind}: ${JSON.stringify(d)}`);
    if (kind === 'act') { assert.equal(d.act.output, out); for (const [k, v] of Object.entries(more)) if (k !== 'assumed') assert.deepEqual(d.act[k] ?? null, v, k);
      if (more.assumed) assert.match(d.act.assumed.join(' '), more.assumed); else assert.deepEqual(d.act.assumed, [], 'a clear request: nothing assumed'); }
    else { assert.equal(d.ask.key, out); assert.ok(d.ask.options.length >= 2 && d.ask.options.length <= 4); assert.equal(d.ask.options[0].likely, true); assert.equal(d.ask.says.split(/[.?]\s/).length, 1, 'one sentence'); }
  });
  test('every rule is written down (its words), and the last one always applies', () => {
    assert.ok(RULES.every((r) => r.id && r.says && r.when && r.then)); assert.equal(RULES.at(-1).when(), true); });
  test('a question is never about the reach: its options lead to different outputs or intents, never the same thing wider', () => {
    for (const [text, scope, kind] of TABLE) { if (kind !== 'ask') continue; const { options } = run(text, scope).ask;
      assert.ok(options.every((o) => !/\b(every page|all (the )?pages|everywhere|site-?wide|the block everywhere|all blocks)\b/i.test(`${o.title} ${o.sub}`)), text);
      const outs = options.map((o) => JSON.stringify([o.act?.output, o.act?.intent, o.act?.path, o.act?.n])); assert.equal(new Set(outs).size, outs.length, text); } });
  test('what it acts on says what it assumed only where a rule chose for the creator', () => {
    assert.deepEqual(run('Make the hero calmer', { where: 'board-page' }).act.assumed, [], 'a clear change: made as asked, nothing assumed');
    assert.match(run('Use the site blue on every page').act.assumed[0], /made on this page first/); });
  test('a new page\'s path: suggested under this page first, at the top second', () => {
    const q = run('Create a new page for the spring campaign').ask; assert.deepEqual(q.options.map((o) => o.act.path), ['/cargo/spring-campaign', '/spring-campaign']); assert.equal(slugOf('a page for our new team'), 'team'); });
  test('a page it cannot read is asked about, the closest pages offered; picked, the rules go on with it', () => {
    const d = run('Copy the layout of /pricing into the hero', { where: 'page' }, { unread: ['/pricing'], near: ['/prices'] }); assert.equal(d.ask.key, 'unread'); assert.deepEqual(d.ask.options.map((o) => o.title), ['/prices', 'Go on without it']);
    const a = run('Copy the layout of /pricing into the hero', { where: 'page' }, { unread: ['/pricing'], near: ['/prices'], answer: { key: 'unread', id: d.ask.options[0].id } }); assert.equal(a.act.output, 'changed-page'); assert.match(a.act.text, /\/prices/); });
});

// what the words name on the page, given with it (place.mjs partOf; ctx.part)
describe('act or ask: a part found from the words', () => {
  const g = (label, sel, more = {}) => ({ label, title: `The ${label.toLowerCase()}`, sub: '', kind: 'heading', selectors: [sel], ...more }); const one = { one: g('Hero title', 'h1'), words: 'the title' }; const three = { many: [g('Hero title', 'h1'), g('Card titles', '.cards h2'), g('Titles', 'h2', { all: true })], words: 'the titles', plural: true };
  test('one: the element, pointed at; several: which; none: a changed page', () => {
    const a = run('make the title bigger', { where: 'page' }, { part: one }); assert.equal(a.rule, 'part'); assert.equal(a.act.output, 'element'); assert.deepEqual(a.act.moves, [{ move: 'point', selector: 'h1' }]); assert.deepEqual(a.act.assumed, []);
    const b = run('make the titles bigger', { where: 'page' }, { part: three }); assert.equal(b.ask.key, 'which-part'); assert.equal(b.ask.says, 'Which titles?'); assert.equal(b.ask.options.length, 3); assert.equal(run('x', { where: 'page' }, { part: { many: [g('A', 'a'), g('B', 'b', { kind: 'block' })] } }).ask.says, 'Which part?'); assert.equal(run('x', { where: 'page' }, { part: { many: [g('A', 'a'), g('B', 'b')] } }).ask.says, 'Which title?');
    assert.equal(run('make the title bigger').rule, 'page'); });
  test('the rules that need a board, a count, a new page or a block, and a question, keep their meaning', () => {
    for (const [text, scope, rule] of [['Why is the title so big?', { where: 'page' }, 'question'], ['Three variants of the title', { where: 'page' }, 'variants'], ['Create a new page for the title', { where: 'page' }, 'new-page'], ['Make the cards block calmer on every page', { where: 'page' }, 'named-block'], ['Make the title bigger', { where: 'board-block' }, 'board-block'], ['Make the title bigger', { where: 'board-page' }, 'page'], ['Make the title bigger', { where: 'comment', selected: { kind: 'element', selector: '.x' } }, 'element'], ['Make the title calmer or more playful', { where: 'page' }, 'competing'], ['Try a bigger title', { where: 'page' }, 'explore'], ['Make the title bigger', { where: 'page', selected: { kind: 'variant', id: 'v' } }, 'variant']]) assert.equal(run(text, scope, { part: one }).rule, rule, text); });
  test('a tool asked for by name opens on the part; not on several, not over a selection', () => { assert.equal(run('open the title in Figma', { where: 'page' }, { part: one }).act.selector, 'h1'); assert.equal(run('open the titles in Figma', { where: 'page' }, { part: three }).act.selector, undefined); assert.equal(run('open the title in Figma', { where: 'page', selected: { kind: 'element', selector: '.x' } }, { part: one }).act.selector, undefined); });
});

describe('act or ask: the input read in parts', () => {
  test('intent, findings (figures, evidence), content (quoted words, a pasted table), constraints (keep, never, without)', () => {
    const i = readInput({ text: 'Shorten the intro. Keep the tracking box as it is. 54% of visitors leave without a click. Use "Ship with us" as the heading.\nroute,days,price\nLHR-JFK,1,100\nLHR-SIN,2,200' });
    assert.equal(i.parts.intent, 'Shorten the intro. Use "Ship with us" as the heading.'); assert.deepEqual(i.parts.findings, ['54% of visitors leave without a click.']);
    assert.equal(i.parts.constraints, 'Keep the tracking box as it is.'); assert.match(i.parts.content, /^"Ship with us"\n\nroute,days,price\nLHR-JFK,1,100/); assert.equal(i.signals.table, true);
    assert.deepEqual(readInput({ text: 'Like https://example.com/a but for /cargo/rates' }).signals.links, ['https://example.com/a']); assert.deepEqual(readInput({ text: 'Like https://example.com/a but for /cargo/rates' }).signals.paths, ['/cargo/rates']); });
});

describe('act or ask: memory makes it ask less', () => {
  test('a question answered is recorded with its answer, and not asked again: its answer assumed and said', async () => {
    const ctx = { ...makeCtx({}), db: nodeDb(':memory:') };
    const q = (await post(ctx, 'ask/route', { text: 'Try a bolder hero', where: 'board-page' })).body; assert.equal(q.ask.key, 'explore');
    const a = (await post(ctx, 'ask/route', { text: 'Try a bolder hero', where: 'board-page', answer: { key: 'explore', id: q.ask.options[0].id } })).body;
    assert.equal(a.act.output, 'variants'); assert.equal(a.act.n, 3); assert.equal(a.answered.remembered, false);
    const rec = (await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: ['u_main_demo_example_aem_page_attend'] })).find((r) => r.action === 'question');
    assert.deepEqual([rec.key, rec.says, rec.answer.title, rec.answer.output], ['explore', q.ask.says, 'Three variants', 'variants']);
    const again = (await post(ctx, 'ask/route', { text: 'Try a warmer footer', where: 'board-page' })).body; assert.equal(again.ask, undefined); assert.equal(again.act.output, 'variants');
    assert.match(again.act.assumed.join(' '), /as you chose before \("Three variants"\)/);
    // the brief says it, so a run knows what is settled
    assert.match((await post(ctx, 'memory/brief', { action: 'variants' })).body.brief, /Questions they answered \(not asked again\):\n- Variants of this page to compare, or one change to the page itself\? They chose: Three variants\./); });
  test('a question about a path, or two competing intents, is asked each time', async () => {
    const ctx = { ...makeCtx({}), db: nodeDb(':memory:') };
    const q = (await post(ctx, 'ask/route', { text: 'Make it calmer or more playful' })).body; await post(ctx, 'ask/route', { text: 'Make it calmer or more playful', answer: { key: 'competing', id: q.ask.options[0].id } });
    assert.equal((await post(ctx, 'ask/route', { text: 'Make it calmer or more playful' })).body.ask.key, 'competing'); });
  test('a competing intent picked goes with the words it chose', () => {
    const q = run('Make it calmer or more playful').ask; const a = run('Make it calmer or more playful', { where: 'page' }, { answer: { key: 'competing', id: q.options[1].id } });
    assert.equal(a.act.output, 'changed-page'); assert.match(a.act.text, /\(The creator chose: calmer\.\)$/); });
});

describe('what was assumed, in the comment it was sent to', () => {
  test('a reply sent with what act or ask assumed keeps it in the thread, after the request and before the answer', async () => {
    const ctx = makeCtx({ seed: { 'threads:u_main_demo_example_aem_page_attend': [{ id: 't_a', kind: 'designer', selector: 'main', label: 'Page', createdAt: 'x', entries: [] }] } });
    await post(ctx, 'reply', { threadId: 't_a', text: 'Make the hero calmer', assumed: 'one draft of this page, not variants' });
    const t = (await ctx.store.get('threads:u_main_demo_example_aem_page_attend'))[0]; assert.deepEqual(t.entries.map((e) => [e.author, e.text, e.assumed || false]), [['designer', 'Make the hero calmer', false], ['stardust', 'Assumed: one draft of this page, not variants.', true]]); });
});

describe('ask/route', () => {
  test('a path the site does not have (404) is asked about; one that cannot be fetched (a login) is not', async () => {
    const was = globalThis.fetch; globalThis.fetch = async (u) => new Response('', { status: /pricing/.test(u) ? 404 : 401 });
    try { const ctx = makeCtx({});
      assert.equal((await post(ctx, 'ask/route', { text: 'Copy the layout of /pricing into the hero' })).body.ask.key, 'unread');
      assert.equal((await post(ctx, 'ask/route', { text: 'Copy the layout of /members into the hero' })).body.act.output, 'changed-page');
      assert.equal((await post(ctx, 'ask/route', { text: '' })).status, 400); } finally { globalThis.fetch = was; } });
});

describe('act or ask: a tool asked for by name', () => {
  test('words in quotes are content, not a request (outsideQuotes); without it, the answers of before', () => {
    const say = (text, outsideQuotes) => { const r = decide(readInput({ text, outsideQuotes }), { where: 'page', selected: { kind: 'part', id: 'a', name: 'Heading' } }, { base: '/cargo', blocks: ['cards', 'hero'], tools: [] }); return r.act?.output || r.ask?.key; };
    const part = say('Make it calmer', true); assert.ok(part);
    for (const t of ['Change this to "Three versions of calm"', 'Replace the text with "Build a block at a time"', 'Make it say "A new page for every customer"', 'Change this to “One look on every page”', 'Set this to "What should I improve?"', 'Change it to "All cards on every page"']) assert.equal(say(t, true), part, t);
    assert.notEqual(say('Change this to "Three versions of calm"', false), part); assert.equal(say('Three versions of "calm"', true), 'variants');
    for (const t of ["Change this to 'Three versions of calm'", 'Change this to ‘Three versions of calm’.', 'Change this to «Three versions of calm»', 'Change this to „Three versions of calm“', "Change this to 'We don't need three versions'"]) assert.equal(say(t, true), part, t);
    // (inches and apostrophes are not quotes)
    const inches = 'Make the hero 12" tall and 3 variants 10" wide'; assert.equal(say(inches, true), 'variants'); assert.equal(say(inches, false), 'variants'); assert.equal(say("Make 3 variants of the visitors' page, don't change its words", true), 'variants');
    const i = readInput({ text: 'Make a new page at /spring from "See /autumn"', outsideQuotes: true }); assert.equal(i.signals.path, '/spring'); assert.deepEqual(i.signals.paths, ['/autumn']); assert.match(i.parts.content, /See \/autumn/); });
  test('only the tools this Stardust has are heard: with none, the same words are a request as any other', async () => {
    const { toolAsked, toolsOf } = await import('../src/intake.mjs');
    assert.equal(run('adjust in figma', { where: 'comment', selected: { kind: 'element' } }, { tools: [] }).act.output, 'element');
    assert.equal(run('adjust in figma', { where: 'page' }, { tools: undefined }).act.output, 'changed-page');
    assert.deepEqual(toolAsked('send this to Sketchpad', [{ id: 'figma', name: 'Figma' }, { id: 'pad', name: 'Sketchpad' }]), { id: 'pad', name: 'Sketchpad' });
    assert.equal(toolAsked('adjust in figma', [{ id: 'pad', name: 'Sketchpad' }]), null);
    // what the caller names is checked: an id and a plain name, nothing that could be read as a pattern
    assert.deepEqual(toolsOf([{ id: 'figma', name: 'Figma' }, { id: 'Bad Id', name: 'x' }, { id: 'x', name: '(a|b)+' }, null, { id: 'e', name: 'Adobe Express' }]), [{ id: 'figma', name: 'Figma' }, { id: 'e', name: 'Adobe Express' }]);
    assert.deepEqual(toolAsked('open it in Adobe Express', toolsOf([{ id: 'e', name: 'Adobe Express' }])), { id: 'e', name: 'Adobe Express' });
  });
  test('the rule is the first: a question about the tool, a request with a count, or one on a block\'s board still go to the tool', () => {
    for (const [text, scope] of [['Could you open this in Figma?', { where: 'page' }], ['Edit it in Figma', { where: 'board-system' }], ['open in figma', { where: 'board-block', selected: { kind: 'block', name: 'hero' } }]]) {
      const d = run(text, scope); assert.equal(d.rule, 'tool', text); assert.deepEqual(d.act.assumed, []); assert.equal(d.act.text, text); }
  });
});

// The next interface's reading (outsideQuotes): what was typed in the two tests by hand, and sentences close to them that ask for something else
describe('the next interface: where to go, what only speaks of a thing, and what is missing', () => {
  const BLOCKS = ['accordion', 'cards', 'discover-more', 'route-finder']; const nx = (text, scope = { where: 'page' }, ctx = {}) => decide(readInput({ text, outsideQuotes: true }), scope, { base: '/', blocks: BLOCKS, tools: [{ id: 'figma', name: 'Figma' }], ...ctx });
  const el = { kind: 'element', selector: '.discover-more' }; const look = { kind: 'look', id: 'plum-panels', name: 'discover-more' }; const variant = { kind: 'variant', id: 'v1', name: 'Calm' }; const block = (b) => ({ move: 'block', block: b }); const view = (v) => ({ move: 'view', view: v });
  for (const [w, s, t, want] of [
    ['comment', el, 'open this block in the canvas', { selector: '.discover-more' }], ['comment', el, 'open this clock in the canvas', { selector: '.discover-more' }], ['page', el, 'Open this in the canvas.', { selector: '.discover-more' }],
    ['page', null, 'open this block in the canvas', { pick: true }], ['page', null, 'open this page in the canvas', { move: view('board') }], ['page', null, 'open the accordion block', { move: block('accordion') }], ['page', null, 'Can you show me the route finder block?', { move: block('route-finder') }],
    ['page', null, 'go to the route finder', { move: block('route-finder') }], ['page', null, 'open the discover more on the board', { move: block('discover-more') }], ['board-page', null, 'open the route finder', { move: block('route-finder') }], ['board-block', look, 'open this block', { move: block('discover-more') }],
    ['page', null, 'show me the board', { move: view('board') }], ['board-page', null, 'go to the design system', { move: view('site') }], ['page', null, 'please open the versions', { move: { move: 'versions' } }], ['board-page', null, 'back to the page', { move: view('full') }],
    ['page', null, 'open /pricing', { move: { move: 'page', path: '/pricing' } }], ['page', null, 'open the weather block', { block: 'weather' }]])
    test(`${w}${s ? ` (${s.kind})` : ''}: "${t}" goes there`, () => { const d = nx(t, { where: w, ...(s ? { selected: s } : {}) }); assert.equal(d.rule, 'go', JSON.stringify(d)); assert.equal(d.act.output, 'go'); for (const [k, v] of Object.entries(want)) assert.deepEqual(d.act[k], v); });
  for (const [w, s, t] of [['page', null, 'open the menu by default'], ['page', el, 'show the prices on the cards'], ['page', el, 'open the links in a new tab'], ['page', null, 'open the accordion'], ['page', null, 'show the cards in two columns'], ['page', el, 'open the first item of this block by default'], ['page', null, 'show a new block'],
    ['board-page', null, 'show the design system colours in the hero'], ['page', null, 'open the page with a big picture'], ['page', el, 'see through header'], ['board-page', null, 'open this page in the canvas and make the hero calmer'], ['page', null, 'Open this in Figma']])
    test(`${w}: "${t}" is not a place to go`, () => assert.notEqual(nx(t, { where: w, ...(s ? { selected: s } : {}) }).rule, 'go'));
  test('today\'s interface reads as it did', () => { assert.equal(run('open the accordion block', { where: 'page' }).act.output, 'changed-page'); assert.equal(run('Follow the design system', { where: 'page' }).act.output, 'design-system'); assert.equal(run('a new variation', { where: 'board-page' }).act.output, 'changed-page'); });
  test('the part of the sentence that asks decides: the design system only spoken of', () => {
    const d = nx('now that I have added a github token and you can see the design system, build a new variation for this page with no cards and looking great', { where: 'board-page' }); assert.equal(d.act.output, 'variants'); assert.equal(d.act.n, 1);
    for (const t of ['Make the hero calmer, in line with our design system', 'Follow the design system and tidy the spacing here', 'Make the title bigger because the design system says so', 'Use the design system for the new hero']) assert.equal(nx(t).act.output, 'changed-page', t);
    for (const t of ['change plum with green in the design system', 'Remove plum from the design system', 'Update the design system: rounder corners', 'Make the links green on every page', 'Add a token for the plum']) assert.equal(nx(t).act.output, 'design-system', t); });
  test('on a new block\'s empty board words describe the block, whatever they begin with; a question mark asks', () => {
    const at = (t, more) => decide(readInput({ text: t, outsideQuotes: true }), { where: 'board-block', ...more }, {});
    for (const t of ['How to begin with a home loan: four numbered steps, each with a short title', 'What we do, in three cards', 'Who we are']) { assert.equal(at(t, { empty: true }).act.output, 'block', t); assert.equal(at(t, {}).act.output, 'answer', `${t}: a board with a block on it`); }
    for (const t of ['How do I begin?', 'What can go here? ', 'Is this “the end?”']) assert.equal(at(t, { empty: true }).act.output, 'answer', t); });
  test('a question is a question in every view, about the design system too', () => { for (const w of ['page', 'board-page', 'board-block', 'board-system']) for (const t of ['which blocks use plum the most?', 'do you see different audiences from the usage data I provided?']) assert.equal(nx(t, { where: w, project: w === 'board-system' ? 'dr_abc' : undefined }, { noData: true }).act.output, 'answer', `${w}: ${t}`); });
  test('usage data named, and none known: asked before the run; guessed, it says so; brought first, nothing is made', () => {
    const t = 'build 3 variants of thiese page to optimise it for the 3 most important audiences from the usage data'; const d = nx(t, { where: 'board-page' }, { noData: true }); assert.equal(d.ask.key, 'no-data'); assert.equal(d.ask.says, 'This page has no usage data. Guess three audiences, or bring the data first?');
    const g = nx(t, { where: 'board-page' }, { noData: true, answer: { key: 'no-data', id: 'guess' } }); assert.equal(g.act.output, 'variants'); assert.equal(g.act.n, 3); assert.match(g.act.assumed.join(' '), /the audiences are guesses/); assert.equal(nx(t, { where: 'board-page' }, { noData: true, answer: { key: 'no-data', id: 'bring' } }).act.output, 'bring-data');
    assert.equal(nx(t, { where: 'board-page' }).act.output, 'variants', 'data known: no question'); assert.equal(nx('build 3 variants of this page', { where: 'board-page' }, { noData: true }).act.output, 'variants'); assert.equal(nx('3 variants, bolder each time', { where: 'board-page' }, { noData: true }).act.output, 'variants');
    assert.equal(decide(readInput({ text: t, outsideQuotes: true, refs: [{ id: 'f1', as: 'evidence' }] }), { where: 'board-page' }, { noData: true }).act.output, 'variants', 'a file of it is given'); });
});

describe('"take" as what something does, and the ones a part has already', () => {
  const run = (text, scope) => { const i = readInput({ text, outsideQuotes: true }); return RULES.find((r) => r.when(i, scope, {}))?.id; }; const part = { where: 'comment', selected: { kind: 'element', selector: '#a' } }; const page = { where: 'page' };
  test('a change of the part pointed at is that, never drafts of the page', () => { for (const t of ['These three cards take too much room. Put each icon to the left of its words', 'The title takes two lines', 'These three options are too close together', 'The options need more room', 'Two of the cards take up the whole first screen']) assert.equal(run(t, part), 'element', t);
    assert.notEqual(run('These three cards take too much room', page), 'variants'); });
  test('new ones asked for are still variants, at a part and on the page', () => { for (const t of ['three takes on this title', 'make 3 versions of these cards', 'another take', 'two calmer takes', 'three variations of this part']) assert.equal(run(t, part), 'variants', t);
    for (const t of ['Three takes on the opening', 'a fresh take on the hero', 'the two versions darker', '3 variants for members']) assert.equal(run(t, page), 'variants', t); });
});

describe('a block pointed at goes with the request', () => {
  const sel = { kind: 'element', selector: '#how .accordion', block: 'accordion', label: 'How to apply', whole: true }; const inside = { ...sel, selector: '#how .accordion h3', whole: undefined };
  const at = (text, selected = sel, where = 'comment') => decide(readInput({ text, outsideQuotes: true }), { where, selected }, { base: '/', blocks: ['accordion', 'cards'] });
  test('variants of this block are made on its own board', () => { for (const t of ['make 2 variants of this block', 'Make two variants of this block in its canvas', '3 new looks, three variants of the accordion', 'two versions of this accordion', 'make 2 new variants in its own canvas', 'three variants of this', 'another variant of this component']) {
    const d = at(t); assert.deepEqual([d.rule, d.act.output, d.act.block, d.act.named, d.act.looks], ['variants', 'block', 'accordion', true, true], t); assert.deepEqual(d.act.assumed, [], t); assert.equal(d.act.text, t); }
    assert.equal(at('make 2 variants of this block').act.n, 2); assert.equal(at('make 2 variants of this block', inside).act.output, 'block', 'a part inside it pointed at'); });
  test('variants of the page stay the page\'s, with the block told; both at once: the page\'s, and it says so', () => {
    const p = at('make 3 variants of this page'); assert.equal(p.act.output, 'variants'); assert.deepEqual(p.act.about, { selector: '#how .accordion', block: 'accordion', label: 'How to apply' }); assert.deepEqual(p.act.assumed, []);
    const both = at('make 2 variants of this block in its canvas and then build 2 new variants of this page each using each of the variants of this block'); assert.equal(both.act.output, 'variants'); assert.equal(both.act.n, 2); assert.equal(both.act.about.block, 'accordion'); assert.match(both.act.assumed.join(' '), /Accordion block and variants of the page: made as variants of the page/);
  });
  test('what is selected is what is meant, whatever the words, unless they speak of the page', () => {
    for (const t of ['3 variants', 'make 3 variants', '3 variants for members', 'two calmer versions', 'three takes, bolder each time']) { const d = at(t); assert.deepEqual([d.act.output, d.act.block, d.act.looks, d.act.about], ['block', 'accordion', true, undefined], t); assert.deepEqual(d.act.assumed, [], t); }
    for (const t of ['three takes on this title', 'three variants of this', '3 variants']) { const d = at(t, inside); assert.equal(d.act.output, 'block', t); assert.equal(d.act.about.selector, '#how .accordion h3', 'the part of it goes too'); }
    for (const t of ['3 variants of the page', '3 page variants', 'two versions of this whole page', '3 variants of the home page', 'three variants for these pages', 'make this page calmer, in 3 variants', '2 page versions']) assert.equal(at(t).act.output, 'variants', t);
    const both = decide(readInput({ text: 'Make it calmer or bolder', outsideQuotes: true }), { where: 'comment', selected: sel }, { base: '/', answer: { key: 'competing', id: 'o1' } }); assert.deepEqual([both.act.output, both.act.block, both.act.n], ['block', 'accordion', 2]);
    assert.equal(decide(readInput({ text: '3 variants', outsideQuotes: true }), { where: 'page' }, {}).act.output, 'variants', 'nothing selected: the page'); });
  test('a new block asked for beside it knows it; with no block known nothing is new', () => { assert.equal(at('Make a new block that says the same in one row').act.about?.block, 'accordion');
    const old = at('make 2 variants of this block', { kind: 'element', selector: '#a' }); assert.equal(old.act.output, 'variants'); assert.deepEqual(old.act.about, { selector: '#a', only: true }); assert.match(old.act.assumed.join(' '), /not in a block.*change only that part/); assert.match(aboutText(aboutFrom(old.act.about)), /of that part alone/);
    assert.deepEqual(at('3 variants of this page', { kind: 'element', selector: '#a' }).act.about, { selector: '#a' }); });
  test('told to who makes it, and only as it should be', () => { assert.match(aboutText({ selector: '#how .accordion', block: 'accordion', label: 'How to apply' }), /the accordion block \(“How to apply”\), at `#how \.accordion`/); assert.equal(aboutText(null), '');
    assert.deepEqual(aboutFrom({ selector: '#a', block: 'Not A Name', label: ' x  y ' }), { selector: '#a', label: 'x y' }); assert.equal(aboutFrom({ block: 'cards' }), null); assert.equal(aboutFrom('x'), null); });
});

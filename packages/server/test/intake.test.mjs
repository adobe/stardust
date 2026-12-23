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
import { readInput, decide, RULES, REMEMBERED, slugOf } from '../src/intake.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, THREADS_KEY } from './helpers.mjs';
import * as BEFORE from './fixtures/intake-before.mjs';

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

// A part found from the request's words (place.mjs partOf, given to the rules as ctx.part: the route reads it when the page comes with
// the request). The rule `part` sits after every rule that needs a board, a count, a new page or a block, and before the last
describe('act or ask: a part found from words', () => {
  const ONE = { one: { label: 'Quick links', selector: 'main .quick-links', words: 'the links under the hero', others: [] } };
  const cand = (n) => ({ label: `Title ${n}`, title: `The title ${n}`, sub: `“Words ${n}”`, selector: `main h2:nth-of-type(${n})` });
  const THREE = { many: [cand(1), cand(2), { ...cand(3), selectors: ['main h3:nth-of-type(1)', 'main h3:nth-of-type(2)'] }], all: { label: 'Every title on the page', title: 'Every title on the page', sub: '4 titles, kept in step with each other', selector: 'main h2:nth-of-type(1)', selectors: ['main h2:nth-of-type(1)', 'main h2:nth-of-type(2)'], holds: true }, says: 'titles', words: 'the titles' };
  const NONE = { none: true, names: true };
  test('the rules, with the new one before the last', () => { const ids = RULES.map((r) => r.id); assert.deepEqual(ids.slice(-3), ['variant', 'part', 'page']); assert.equal(ids.length, 17); assert.ok(RULES.find((r) => r.id === 'part').says.length > 20); });
  test('one part: an act on it, where it is, what it is called, the words that named it, the move that points at it; nothing assumed', () => {
    const d = run('Make the links under the hero easier to read', { where: 'page' }, { part: ONE }); assert.equal(d.rule, 'part');
    assert.deepEqual(d.act, { output: 'element', text: 'Make the links under the hero easier to read', parts: d.act.parts, selector: 'main .quick-links', part: { label: 'Quick links', by: 'words', words: 'the links under the hero', others: [] }, moves: [{ move: 'point', selector: 'main .quick-links' }], assumed: [] });
    const like = run('Make the card titles smaller', { where: 'page' }, { part: { one: { ...ONE.one, selectors: ['a', 'b', 'c'], others: [{ label: 'Other', selectors: ['.o'] }, { label: 'By one', selector: '.p' }] } } }).act;
    assert.deepEqual(like.selectors, ['a', 'b', 'c']); assert.deepEqual(like.part.others, [{ label: 'Other', selectors: ['.o'] }, { label: 'By one', selectors: ['.p'] }]); });
  test('three parts: one question, one sentence, lettered options with their acts, the one that holds the others last; never remembered', async () => {
    const d = run('Make the titles bigger', { where: 'page' }, { part: THREE }); assert.equal(d.rule, 'part'); assert.equal(d.ask.key, 'which-part'); assert.equal(d.ask.says, 'Which titles?'); assert.ok(!REMEMBERED.has('which-part'));
    assert.deepEqual(d.ask.options.map((o) => [o.id, o.letter, o.title, o.sub, o.likely, o.holds || false]), [['o1', 'A', 'The title 1', '“Words 1”', true, false], ['o2', 'B', 'The title 2', '“Words 2”', false, false], ['o3', 'C', 'The title 3', '“Words 3”', false, false], ['o4', 'D', 'Every title on the page', '4 titles, kept in step with each other', false, true]]);
    for (const o of d.ask.options) { assert.equal(o.act.output, 'element'); assert.equal(o.act.part.by, 'words'); assert.equal(o.act.part.words, 'the titles'); assert.deepEqual(o.act.moves, [{ move: 'point', selector: o.act.selector }]); }
    assert.deepEqual(d.ask.options[0].act.part.others.map((o) => o.label), ['Title 2', 'Title 3']); assert.deepEqual(d.ask.options[2].act.selectors, ['main h3:nth-of-type(1)', 'main h3:nth-of-type(2)']);
    assert.equal(run('Make the titles bigger', { where: 'page' }, { part: { ...THREE, says: '' } }).ask.says, 'Which part?');
    // an answer before does not answer it: asked each time
    assert.ok(run('Make the titles bigger', { where: 'page' }, { part: THREE, answers: { 'which-part': { id: 'o2', title: 'The title 2' } } }).ask);
    // answered now (the overlay runs it itself; sent back, the act is the option's)
    const now = run('Make the titles bigger', { where: 'page' }, { part: THREE, answer: { key: 'which-part', id: 'o3' } }); assert.equal(now.act.output, 'element'); assert.equal(now.act.selector, 'main h3:nth-of-type(1)'); assert.equal(now.act.selectors.length, 2); assert.equal(now.act.part.label, 'Title 3'); assert.deepEqual(now.act.assumed, []); });
  test('none: the last rule, as before', () => { for (const part of [NONE, { none: true, names: false }, undefined, null, {}, { many: [cand(1)] }]) { const d = run('Make the price table easier to scan', { where: 'page' }, { part }); assert.equal(d.rule, 'page'); assert.deepEqual(Object.keys(d.act), ['output', 'text', 'parts', 'assumed']); } });
  // every rule before it keeps its meaning, whatever part was found
  const KEEP = [['Why are the links under the hero so small?', { where: 'page' }, 'act', 'answer', 'question'], ['Make 3 variants of the links under the hero', { where: 'page' }, 'act', 'variants', 'variants'], ['A landing page at /spring-sale with the links under the hero', { where: 'page' }, 'act', 'new-page', 'new-page'],
    ["Make the cards block's whole card clickable everywhere", { where: 'page' }, 'act', 'block', 'named-block'], ['Make a new block for the links under the hero', { where: 'page' }, 'act', 'block', 'new-block'], ['Use the site blue on every page, the links under the hero too', { where: 'page' }, 'act', 'design-system', 'system'],
    ['Try bolder links under the hero', { where: 'page' }, 'ask', 'explore', 'explore'], ['Make the links calmer or more playful', { where: 'page' }, 'ask', 'competing', 'competing'], ['What should I improve?', { where: 'page' }, 'act', 'define', 'define'],
    ['Make the links under the hero easier to read', { where: 'board-page' }, 'act', 'changed-page', 'page'], ['Make the links under the hero easier to read', { where: 'board-page', selected: { kind: 'variant', id: 'variant:/v/a' } }, 'act', 'variants', 'variant'],
    ['Make the links under the hero easier to read', { where: 'board-block', selected: { kind: 'block', name: 'cards' } }, 'act', 'block', 'board-block'], ['Make the links under the hero easier to read', { where: 'board-system' }, 'act', 'design-system', 'project'],
    ['Make the links under the hero easier to read', { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, 'act', 'element', 'element'], ['Make the links under the hero easier to read', { where: 'page', selected: { kind: 'element', selector: '.cards' } }, 'act', 'element', 'element']];
  for (const [text, scope, kind, out, rule] of KEEP) test(`${scope.where}${scope.selected ? ` (${scope.selected.kind})` : ''}: "${text}" is still ${rule}'s, with a part found or several`, () => {
    for (const part of [ONE, THREE]) { const d = run(text, scope, { part }); const bare = run(text, scope); assert.equal(d.rule, rule); assert.deepEqual(d, bare, 'as with no part given'); assert.equal(kind === 'act' ? d.act.output : d.ask.key, out); } });
  test('the tool rule with a part: with nothing selected the act gains where the tool opens; with a selection, or no part, it is as before', () => {
    const d = run('adjust the links under the hero in Figma', { where: 'page' }, { part: ONE }); assert.equal(d.rule, 'tool'); assert.equal(d.act.output, 'tool'); assert.equal(d.act.tool, 'figma'); assert.equal(d.act.selector, 'main .quick-links'); assert.deepEqual(d.act.part, { label: 'Quick links', by: 'words', words: 'the links under the hero', others: [] }); assert.deepEqual(d.act.moves, [{ move: 'point', selector: 'main .quick-links' }]);
    for (const [scope, part] of [[{ where: 'page' }, undefined], [{ where: 'page' }, THREE], [{ where: 'page' }, NONE], [{ where: 'comment', selected: { kind: 'element', selector: '.cards' } }, ONE]]) assert.deepEqual(Object.keys(run('adjust in figma', scope, { part }).act), ['output', 'text', 'parts', 'tool', 'name', 'assumed']); });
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

// Words inside quotes (straight or curly, single or double, guillemets) are what the person points at: a heading's own words, a label,
// content for the page. What is asked is read from the words outside them (intake.mjs outside), for a request of the new interface
// only: one that comes with the page (ask/route), or says outsideQuotes (the suggested actions). A request of today's interface is
// read whole, and answered as the code before answered it: compared here with that code itself (fixtures/intake-before.mjs), never
// with a list. Each row: a request whose quoted words hold a word a rule reads, the answer of the new interface, and the rule that
// answers today's (was).
describe('act or ask: what is asked is read outside the quoted words, for the new interface only', () => {
  const CTX = { base: '/cargo', blocks: ['cards', 'discover-more', 'hero'], tools: [{ id: 'figma', name: 'Figma' }] }; const PAGE = { where: 'page' };
  // the new interface's request; today's request, through today's code (run, above) and through the code of before
  const next = (text, scope = PAGE, ctx = {}) => decide(readInput({ text, outsideQuotes: true }), scope, { ...CTX, ...ctx });
  const before = (text, scope = PAGE, ctx = {}) => BEFORE.decide(BEFORE.readInput({ text }), scope, { ...CTX, ...ctx });
  const today = (text) => { assert.deepEqual(readInput({ text }), BEFORE.readInput({ text }), 'read as before: its parts and every signal'); assert.deepEqual(run(text), before(text), 'answered as before, whole');
    for (const scope of [{ where: 'board-page' }, { where: 'comment', selected: { kind: 'element', selector: '.cards' } }, { where: 'board-block', selected: { kind: 'block', name: 'cards' } }, { where: 'board-system' }]) assert.deepEqual(run(text, scope), before(text, scope), scope.where); };
  // [the request, act or ask, the output (or the question's key), the rule of the new interface, the rule of today's]
  const NOW = [
    // "explore" (try, ideas, what if) inside the quotes: no longer asked "variants or one change?"
    ['Make “Explore our product range” bolder', 'act', 'changed-page', 'page', 'explore'],
    ['Make "Explore our product range" bolder', 'act', 'changed-page', 'page', 'explore'],
    ["Make 'Explore our product range' bolder", 'act', 'changed-page', 'page', 'explore'],
    ['Make ‘Explore our product range’ bolder', 'act', 'changed-page', 'page', 'explore'],
    ['Make «Explore our product range» bolder', 'act', 'changed-page', 'page', 'explore'],
    ['Make ‹Explore our product range› bolder', 'act', 'changed-page', 'page', 'explore'],
    // (an apostrophe inside single quotes does not end them)
    ['Make ‘Explore our team’s ideas’ bolder', 'act', 'changed-page', 'page', 'explore'],
    ["Make 'Try our team's ideas' bolder", 'act', 'changed-page', 'page', 'explore'],
    // (in what must stay, too)
    ['Keep “Explore” as it is. Make the hero calmer.', 'act', 'changed-page', 'page', 'explore'],
    // "options", "versions" inside the quotes: no longer variants
    ['Change the heading to “Our options”', 'act', 'changed-page', 'page', 'variants'],
    // a count inside the quotes: no longer that many variants; a question or an exploring it hid is read again
    ['Make “Two options for every budget” bigger', 'act', 'changed-page', 'page', 'variants'],
    ['What is “two options” doing here?', 'act', 'answer', 'question', 'variants'],
    ['Try “Two options” as the heading', 'ask', 'explore', 'explore', 'variants'],
    // "a new page", "another block" inside the quotes: no longer a new page or a new block
    ['Rename the button to “Create a new page”', 'act', 'changed-page', 'page', 'new-page'],
    ['Change the label to “Add another block”', 'act', 'changed-page', 'page', 'new-block'],
    // the design system's words inside the quotes: no longer a change for every page
    ['Change the footer line to “Free delivery across the site”', 'act', 'changed-page', 'page', 'system'],
    // "what can we improve" inside the quotes: no longer the opportunities
    ['Change the heading to “What can we improve?”', 'act', 'changed-page', 'page', 'define'],
    // figures or evidence words inside the quotes of a request: no longer data brought with no intent
    ['Title it “We found 3 ways to save”', 'act', 'changed-page', 'page', 'define'],
    // a block named with "everywhere" only inside the quotes: no longer that block on every page
    ["Make the cards block's heading “Everywhere you go” bigger", 'act', 'changed-page', 'page', 'named-block'],
    // quoted words had stopped a rule: it applies again
    ['Should “Make it yours” be the title?', 'act', 'answer', 'question', 'page'],
    ['Make “Our options” calmer or more playful', 'ask', 'competing', 'competing', 'variants'],
    ['Create a new page titled “Variants of this page”', 'ask', 'new-page-path', 'new-page', 'variants'],
    ['Improve the page “Shop by brand”', 'act', 'define', 'define', 'page'],
    // evidence that quotes people, with keep, never or don't in their words: a finding again (was read as something to keep)
    ['Visitors say "I never find the price"', 'act', 'define', 'define', 'page'],
    ['Feedback: "we don\'t like the hero"', 'act', 'define', 'define', 'page'],
  ];
  for (const [text, kind, out, rule, was] of NOW) test(`"${text}" → the new interface: ${kind} ${out} (the rule ${rule}); today's: as before (the rule ${was})`, () => {
    const d = next(text); assert.equal(d.rule, rule); assert.equal(kind === 'act' ? d.act.output : d.ask.key, out); assert.notEqual(rule, was);
    // the words stay whole in what goes on: the quoted ones are content, as before
    if (d.act) { assert.equal(d.act.text, text); assert.equal(d.act.n ?? null, null); }
    today(text); assert.equal(before(text).rule, was, 'the rule of before, by the code of before'); assert.equal(run(text).rule, was); });
  test('the request\'s parts: for the new interface a sentence is a constraint or a finding by its words outside the quotes; for today\'s, as before', () => {
    const read = (text) => readInput({ text, outsideQuotes: true }); const T = ['Use “Never miss a flight” as the heading', 'Title it “We found 3 ways to save”. Keep the “Try it” button.', 'Visitors say "I never find the price"'];
    const a = read(T[0]); assert.deepEqual([a.parts.intent, a.parts.constraints, a.parts.findings], ['Use “Never miss a flight” as the heading', '', []]); assert.equal(a.parts.content, '"Never miss a flight"');
    const b = read(T[1]); assert.deepEqual([b.parts.intent, b.parts.constraints, b.parts.findings, b.signals.explore, b.signals.dataOnly], ['Title it “We found 3 ways to save”.', 'Keep the “Try it” button.', [], false, false]);
    const c = read(T[2]); assert.deepEqual([c.parts.intent, c.parts.constraints, c.parts.findings, c.signals.dataOnly], ['', '', ['Visitors say "I never find the price"'], true]);
    for (const text of T) { today(text); assert.notDeepEqual(read(text).parts, BEFORE.readInput({ text }).parts); }
    // the input says how it was read only when it was read outside the quotes: today's input has the fields of before, no other
    assert.equal(a.outsideQuotes, true); assert.deepEqual(Object.keys(readInput({ text: T[0] })), ['text', 'parts', 'signals']); for (const no of [false, undefined, null, 'true', 1, {}]) assert.deepEqual(readInput({ text: T[0], outsideQuotes: no }), BEFORE.readInput({ text: T[0] })); });
  // every request below is answered as it was, in both interfaces
  const SAME = [
    // what is asked stands outside the quotes
    ['Try “Explore our range” in bold', 'ask', 'explore', 'explore'], ['Make 3 variants of “Explore our range”', 'act', 'variants', 'variants'], ['Is “Explore” the right word?', 'act', 'answer', 'question'],
    ['Make “Explore” calmer or more playful', 'ask', 'competing', 'competing'], ['Make the heading “Calm or playful”', 'act', 'changed-page', 'page'], ['A landing page at /spring-sale titled “Try it”', 'act', 'new-page', 'new-page'],
    // nothing but quoted words: there is nothing outside to read, so the whole is read
    ['“Try a bolder hero”', 'ask', 'explore', 'explore'], ['"54% of visitors leave without a click"', 'act', 'define', 'define'], ["'Make 3 variants of this page'", 'act', 'variants', 'variants'],
    // an apostrophe opens nothing
    ["Try the visitors' favourite as the members' area heading", 'ask', 'explore', 'explore'], ["Make the cards block's whole card clickable everywhere", 'act', 'block', 'named-block'], ["Don't change the hero, but try ideas for the footer's links", 'ask', 'explore', 'explore'],
    ["Make it feel like the '90s, try ideas", 'ask', 'explore', 'explore'], ['What if the visitors’ page had the members’ colours', 'ask', 'explore', 'explore'],
    // a quote that is not closed takes nothing out
    ['Make “Explore our range bolder and try ideas', 'ask', 'explore', 'explore'], ['Make the image 5" wide and try ideas', 'ask', 'explore', 'explore'],
  ];
  for (const [text, kind, out, rule] of SAME) test(`as before in both: "${text}" → ${kind} ${out}`, () => { const d = next(text); assert.equal(d.rule, rule); assert.equal(kind === 'act' ? d.act.output : d.ask.key, out);
    assert.deepEqual(d, before(text), 'the new interface\'s answer is the one of before, whole'); today(text); });
  test('every request of the table above this one, as today\'s interface sends it: answered as before, whatever was selected and wherever', () => {
    for (const [text, scope] of TABLE) { assert.deepEqual(readInput({ text }), BEFORE.readInput({ text }), text); assert.deepEqual(run(text, scope), before(text, scope), text); } });
  test('the words outside the quotes: the pair stays where it stood, so no two words that were apart come together', async () => {
    const { outside, namedBlock } = await import('../src/intake.mjs');
    assert.equal(outside('Make “Explore our range” bolder'), 'Make “” bolder'); assert.equal(outside('Make a “Summer” version, «Try it» and ‹Ideas›'), 'Make a “” version, «» and ‹›');
    assert.equal(outside("Rename 'Try our team's ideas' to 'Options'"), "Rename '' to ''"); assert.equal(outside('Rename ‘Try our team’s ideas’ to "Options"'), 'Rename ‘’ to ""');
    assert.equal(outside("the visitors' page, the block's title, don't"), "the visitors' page, the block's title, don't"); assert.equal(outside('“Try a bolder hero”'), '“Try a bolder hero”'); assert.equal(outside(null), '');
    // (a count next to quoted words is not made by taking them out)
    assert.equal(next('Make a “Summer” version of the hero').act.n ?? null, null);
    // a named block's reach: outside the quotes only when asked so
    const t = "Make the cards block's heading “Everywhere you go” bigger"; assert.deepEqual([namedBlock(t, ['cards']), namedBlock(t, ['cards'], true), namedBlock(t, ['cards'], 'yes'), BEFORE.namedBlock(t, ['cards'])], ['cards', null, 'cards', 'cards']); });
  // ask/route: the request that comes with the page is the new interface's (page: { outline, index }, which only it sends); with no
  // page and no outsideQuotes: true it is today's. The page here has one block and no piece, so no part is found and the rules alone answer
  const SENT = { outline: '', index: { blocks: [{ block: 'table', text: 'Opening hours', selector: 'main .table', links: [], media: [], heads: [], ids: [] }], parts: [] } };
  const routed = async (text, more = {}) => JSON.parse(JSON.stringify((await post(makeCtx({}), 'ask/route', { text, where: 'page', ...more })).body));
  // (makeCtx has no database: an answer is not kept between two calls, and each call has a store of its own)
  const beforeRouted = (text) => JSON.parse(JSON.stringify(before(text, PAGE, { base: '/attend', blocks: [], tools: [], unread: [], near: [], answers: {}, answer: null })));
  // (the route's own context: this page's path, a site with no map, no tool, nothing answered)
  test('ask/route, every row both ways: with the page the answer of the new interface, with no page the answer of the code before', async () => {
    const ROUTE = { base: '/attend', blocks: [], tools: [], unread: [], near: [], answers: {}, answer: null };
    for (const [text, kind, out, rule] of [...NOW, ...SAME]) { const on = await routed(text, { page: SENT }); assert.deepEqual(on, JSON.parse(JSON.stringify(next(text, PAGE, ROUTE))), text);
      // (the site here has no map, so no block of it can be named: that one request is a change to the page)
      if (rule === 'named-block') assert.deepEqual([on.rule, on.act.output], ['page', 'changed-page'], text); else { assert.equal(on.rule, rule, text); assert.equal(kind === 'act' ? on.act.output : on.ask.key, out, text); }
      assert.deepEqual(await routed(text), beforeRouted(text), text);
      // (a page that is no object is no page: read as today's)
      for (const page of ['yes', 1, true, null]) assert.deepEqual(await routed(text, { page }), beforeRouted(text), `${text} ${JSON.stringify(page)}`); } });
  // the same mark as the suggested actions': outsideQuotes: true in the body, wherever the request was asked and whatever is selected
  // (a request from a board or with a selection carries no page). Either mark is enough; with neither the request is today's
  test('ask/route with outsideQuotes: true: every row from a board and with a selection, the answer of the new interface; without it, the answer of the code before', async () => {
    const ROUTE = { base: '/attend', blocks: [], tools: [], unread: [], near: [], answers: {}, answer: null }; const json = (x) => JSON.parse(JSON.stringify(x));
    // (the scope as the route makes it from the body: what is selected, with its four fields)
    const PLACES = [[{ where: 'board-page' }, { where: 'board-page' }], [{ where: 'comment', selected: { kind: 'element', selector: '.cards' } }, { where: 'comment', selected: { kind: 'element', id: '', name: '', selector: '.cards' } }],
      [{ where: 'board-page', selected: { kind: 'variant', id: 'variant:/v/a' } }, { where: 'board-page', selected: { kind: 'variant', id: 'variant:/v/a', name: '', selector: '' } }], [{ where: 'page' }, { where: 'page' }]];
    let differ = 0;
    for (const [text] of [...NOW, ...SAME]) for (const [sent, scope] of PLACES) { const on = await routed(text, { ...sent, outsideQuotes: true }); const off = await routed(text, sent); const was = json(before(text, scope, ROUTE));
      assert.deepEqual(on, json(next(text, scope, ROUTE)), `${text} ${scope.where}`); assert.deepEqual(off, was, `${text} ${scope.where}`); if (JSON.stringify(on) !== JSON.stringify(was)) differ += 1;
      // (the mark is true itself; and either mark is enough: the page alone, both together)
      for (const no of ['true', 1, {}, null, false]) assert.deepEqual(await routed(text, { ...sent, outsideQuotes: no }), was, `${text} ${JSON.stringify(no)}`);
      if (sent.where === 'page') { assert.deepEqual(await routed(text, { ...sent, outsideQuotes: true, page: SENT }), on, text); assert.deepEqual(await routed(text, { ...sent, page: SENT }), on, text); } }
    assert.ok(differ >= 50, `the two answers differ at ${differ} places`);
    // one request with a selection, and one from a page's board, in full
    const sel = { where: 'comment', selected: { kind: 'element', selector: '.cards' } }; const t1 = 'Change the heading to “Our options”';
    assert.deepEqual([(await routed(t1, { ...sel, outsideQuotes: true })).rule, (await routed(t1, { ...sel, outsideQuotes: true })).act.output, (await routed(t1, { ...sel, outsideQuotes: true })).act.selector], ['element', 'element', '.cards']);
    assert.deepEqual([(await routed(t1, sel)).rule, (await routed(t1, sel)).act.output], ['variants', 'variants']);
    const t2 = 'Make “Explore our product range” bolder'; assert.deepEqual([(await routed(t2, { where: 'board-page', outsideQuotes: true })).rule, (await routed(t2, { where: 'board-page', outsideQuotes: true })).act.output], ['page', 'changed-page']);
    assert.equal((await routed(t2, { where: 'board-page' })).ask.key, 'explore'); });
  test('ask/route with the page: the quoted heading is the part, and nothing is asked; with no page, asked as before', async () => {
    const page = { outline: '', index: { blocks: [{ block: 'hero', text: 'A made-up shop', selector: 'main .hero', links: [], media: [], heads: ['A made-up shop'], ids: [] }, { block: 'default-content', text: 'Explore our product range', selector: 'main > div:nth-of-type(2) > .default-content-wrapper', links: [], media: [], heads: ['Explore our product range'], ids: [] }],
      parts: [{ kind: 'heading', text: 'A made-up shop', selector: 'main .hero h1', block: 0 }, { kind: 'heading', text: 'Explore our product range', selector: 'main > div:nth-of-type(2) h2', block: 1 }] } };
    const text = 'Make “Explore our product range” bolder'; const d = await routed(text, { page });
    assert.equal(d.ask, undefined); assert.equal(d.rule, 'part'); assert.equal(d.act.output, 'element'); assert.equal(d.act.selector, 'main > div:nth-of-type(2) h2'); assert.equal(d.act.part.label, 'Explore our product range');
    const old = await routed(text); assert.deepEqual(old, beforeRouted(text)); assert.equal(old.ask.key, 'explore'); assert.equal(old.ask.says, 'Variants of this page to compare, or one change to the page itself?'); });
  // the suggested actions route an action's words in advance (define/actions, define/split, define/do). Their bodies hold nothing that
  // tells the interfaces apart, so the words are routed as before unless the body says outsideQuotes: true (no overlay sends it yet)
  test('define/actions: an action\'s words are routed as before; outside their quoted words only when the body says so', async () => {
    const issue = { id: 't_1', sourceId: 'issue:t_1', kind: 'issue', device: 'desktop', status: 'red', selector: 'main > div:nth-child(1)', fix: true, title: 'The heading is cut', fixText: "Change the heading 'Our options' to one line", createdAt: '2026-12-01T10:00:00.000Z', resolved: false, entries: [{ id: 'e_1', author: 'optel', text: 'It wraps on phones.', at: '2026-12-01T10:00:00.000Z' }] };
    const acts = async (more) => (await post(makeCtx({ seed: { [THREADS_KEY]: [issue] } }), 'define/actions', more)).body.actions; const does = "Change the heading 'Our options' to one line.";
    const was = await acts({}); assert.deepEqual(was.map((a) => [a.does, a.output]), [[does, BEFORE.decide(BEFORE.readInput({ text: does }), PAGE, { base: '/attend', blocks: [], answers: {} }).act.output]]); assert.equal(was[0].output, 'variants');
    const now = await acts({ outsideQuotes: true }); assert.equal(now[0].output, 'changed-page'); assert.deepEqual([was[0].side, now[0].side], ['variant', 'page'], 'the side follows the output');
    assert.deepEqual(now.map((a) => ({ ...a, output: '', side: '' })), was.map((a) => ({ ...a, output: '', side: '' })), 'nothing else of the action differs');
    for (const no of ['true', 1, {}, null, false]) assert.deepEqual(await acts({ outsideQuotes: no }), was, JSON.stringify(no)); });
  // a request with the mark and for a block (the signals on a block's board: { block }), or for the site ({ site: true }): answered for
  // the block, or the site, as without the mark. Their actions are not routed through act or ask (each fixes the block, or goes where
  // its finding is about), so there the mark has no words to read: it is taken, never refused, and changes nothing
  test('define/actions, define/split and define/do with outsideQuotes: true and a block: the block\'s own answer; and the page\'s when there is no block', async () => {
    const { blockFriction } = await import('../src/block-evidence.mjs'); const NOW_AT = new Date().toISOString(); const DOMAIN = 'www.example.com';
    const view = (path, clicks) => ({ id: Math.random().toString(36).slice(2), url: `https://${DOMAIN}${path}`, time: NOW_AT, timeSlot: NOW_AT, userAgent: 'mobile:ios', weight: 100, events: [{ checkpoint: 'enter' }, ...clicks.map(([source, target]) => ({ checkpoint: 'click', source, ...(target ? { target } : {}) }))] });
    const ev = blockFriction(['/a', '/b', '/c'].flatMap((p, k) => Array.from({ length: 4 + k * 2 }, () => view(p, [['.cards .cards-card-image img'], ['.cards .cards-card-body a', `https://${DOMAIN}/x`]]))), { block: 'cards', domain: DOMAIN, paths: ['/a', '/b', '/c'], days: 30 });
    const issue = { id: 't_1', sourceId: 'issue:t_1', kind: 'issue', device: 'desktop', status: 'red', selector: 'main > div:nth-child(1)', fix: true, title: 'The heading is cut', fixText: "Change the heading 'Our options' to one line", createdAt: '2026-12-01T10:00:00.000Z', resolved: false, entries: [{ id: 'e_1', author: 'optel', text: 'It wraps on phones.', at: '2026-12-01T10:00:00.000Z' }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [issue] } }); assert.equal((await post(ctx, 'block/evidence/keep', { block: 'cards', findings: ev.findings, nearby: ev.nearby, pages: ['/a', '/b', '/c'], views: { '/a': 10, '/b': 20, '/c': 30 }, window: { hours: 720, of: 720, failed: 0, ended: 'all', ms: 900 } })).status, 200);
    const both = (await post(ctx, 'define/actions', { block: 'cards', outsideQuotes: true })).body; const block = (await post(ctx, 'define/actions', { block: 'cards' })).body;
    assert.equal(both.block, 'cards'); assert.ok(both.actions.length >= 1 && both.actions.every((a) => a.output === 'block' && a.where.block === 'cards')); assert.equal(both.evidence.pages, 3); assert.deepEqual(both, block, 'for the block, as without the mark');
    // (the page's own list, with the same mark: the issue's words routed outside their quotes; the block's request never reads the page's)
    const page = (await post(ctx, 'define/actions', { outsideQuotes: true })).body; assert.equal(page.block, undefined); assert.deepEqual(page.actions.map((a) => [a.issue, a.output]), [[true, 'changed-page']]);
    const ticked = [{ id: both.actions[0].id }]; for (const r of ['define/split', 'define/do']) { const x = await post(ctx, r, { block: 'cards', outsideQuotes: true, ticked }); assert.equal(x.status, 200, r); }
    assert.deepEqual((await post(ctx, 'define/split', { block: 'cards', outsideQuotes: true, ticked })).body, (await post(ctx, 'define/split', { block: 'cards', ticked })).body);
    // the site's: the same
    assert.deepEqual((await post(ctx, 'define/actions', { site: true, outsideQuotes: true })).body, (await post(ctx, 'define/actions', { site: true })).body); });
});

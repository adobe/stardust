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
import { readInput, decide, RULES, slugOf } from '../src/intake.mjs';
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

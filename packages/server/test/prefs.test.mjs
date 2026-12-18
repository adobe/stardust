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
// How far a person's stated words hold (prefs.mjs): at the scope of the request they were said in, the whole site only when their own
// words say so, and the same thing said again is one item. The case it was found on: requests on one new block (a plan comparison table),
// in two comments, whose words were then listed as the person's for the whole site and given to every later run there.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { GENERAL, prefScope, prefApplies, scopeWords, sameSaying, statedOf, statedFor } from '../src/prefs.mjs';
import { briefText } from '../src/records.mjs';
import { ownPrefs } from '../src/sitememory.mjs';
import { ledger, siteLedger } from '../src/memory.mjs';

const HOME = 'u_main_demo_example_aem_page_'; const PRICING = 'u_main_demo_example_aem_page_pricing';
// the two comments on the new block, as their records were kept (the site's own token prefix made up)
export const TABLE = [
  { id: 'r_t_first', at: '2026-12-17T20:59:54.730Z', action: 'comment', scope: { page: HOME, block: 'plan-comparison' }, target: 'the plan comparison table', changes: [],
    prefs: ["Use the site's --acme-* design tokens, not generic variables", 'No pills; buttons get 4px corners', "Use the site's .button for calls to action", 'Use --acme-medium/--acme-bold fonts instead of font-weight'],
    ruledOut: ['Pill-shaped buttons; use 4px corners instead', 'Rounded table frame; keep it square', 'Generic variables like --text-color and --link-color; use --acme-* tokens', 'Font-weight for emphasis; use --acme-medium/--acme-bold faces'] },
  { id: 'r_t_second', at: '2026-12-17T21:12:17.159Z', action: 'comment', scope: { page: HOME, block: 'plan-comparison' }, target: 'the plan comparison table', changes: [],
    prefs: ["Use only the site's --acme-* design system tokens", "Buttons use the site's .button with 4px corners"],
    ruledOut: ['Not a look layered on the current table; a separate from-scratch alternative', 'No generic variables like --text-color, --link-color, --heading-font-family', 'No literal colours; use --acme-* tokens only', 'No font-weight; use --acme-medium and --acme-bold fonts'] },
];
const OTHERS = [
  { id: 'r_variants1', at: '2026-12-16T10:00:00.000Z', action: 'variants', step: 'run', scope: { site: 'example.com', page: PRICING, path: '/pricing' }, changes: [{ what: 'a variant', status: 'made', on: 'variant:/pricing/variants/set-1/a' }], prefs: ["Keep the page's content and voice in variants"], ruledOut: [] },
  { id: 'r_t_hero', at: '2026-12-15T10:00:00.000Z', action: 'comment', scope: { page: PRICING, block: 'hero' }, target: 'the hero', changes: [], prefs: ['No sticky bars on phones, on every page'], ruledOut: ['Carousels: too slow on phones'] },
];

describe('how far stated words hold', () => {
  test('the scope is the request\'s: the block it was about, else the page; the whole site only in the person\'s own words', () => {
    assert.deepEqual(prefScope(TABLE[0], TABLE[0].prefs[0]), { level: 'block', block: 'plan-comparison', page: HOME });
    assert.deepEqual(prefScope(OTHERS[0], OTHERS[0].prefs[0]), { level: 'page', page: PRICING, path: '/pricing' });
    assert.deepEqual(prefScope(OTHERS[1], OTHERS[1].prefs[0]), { level: 'site' });
    assert.deepEqual(prefScope({ scope: {} }, 'Rounder buttons'), { level: 'request' });
    for (const yes of ['on every page', 'Across the site, no shadows', 'everywhere', 'site-wide', 'on all pages', 'for the whole site', 'from now on', 'in general', 'on any block', 'I never want stock photos of people on our pages', 'No carousels on my pages', 'on the site\'s pages']) assert.ok(GENERAL.test(yes), yes);
    // an emphasis is not a reach: "always", "never", "no … at all" said about one block stay that block's
    for (const no of ['Always use the site tokens', 'Never use pills', 'No literal colours; use tokens only', 'Buttons get 4px corners', 'on phones', 'in every row of the table', 'on the page', 'on this page', 'on our page about loans', 'on the pages of the table']) assert.ok(!GENERAL.test(no), no);
    assert.equal(scopeWords({ level: 'block', block: 'plan-comparison' }), 'for the plan-comparison block'); assert.equal(scopeWords({ level: 'page', path: '/pricing' }), 'for the page /pricing'); assert.equal(scopeWords({ level: 'site' }, { you: true }), 'for the whole site, as you said');
  });
  test('where each holds: a block\'s wherever that block is worked on; a page\'s on that page, not on a block\'s board nor a new page', () => {
    const block = { level: 'block', block: 'plan-comparison', page: HOME }; const page = { level: 'page', page: PRICING, path: '/pricing' };
    assert.equal(prefApplies(block, { reach: 'block', page: HOME, blocks: ['plan-comparison'] }), true, 'on its own board');
    assert.equal(prefApplies(block, { reach: 'page', page: PRICING, blocks: ['hero', 'plan-comparison'] }), true, 'on a page that has the block');
    assert.equal(prefApplies(block, { reach: 'page', page: HOME, blocks: ['hero', 'cards'] }), false, 'not on the page it was said on, which does not have the block');
    assert.equal(prefApplies(block, { reach: 'block', page: HOME, blocks: ['cards'] }), false, 'not on another block\'s board');
    assert.equal(prefApplies(page, { reach: 'page', page: PRICING, blocks: ['hero'] }), true); assert.equal(prefApplies(page, { reach: 'page', page: HOME, blocks: ['hero'] }), false);
    assert.equal(prefApplies(page, { reach: 'block', page: PRICING, blocks: ['hero'] }), false); assert.equal(prefApplies(page, { reach: 'page', page: PRICING, newPage: true, path: '/new' }), false);
    assert.equal(prefApplies({ level: 'site' }, { reach: 'block', page: HOME, blocks: ['cards'] }), true); assert.equal(prefApplies({ level: 'request' }, { reach: 'page', page: HOME }), false);
  });
  test('the same thing said again is told from another thing', () => {
    assert.ok(sameSaying("Use only the site's --acme-* design system tokens", "Use the site's --acme-* design tokens, not generic variables"));
    assert.ok(sameSaying('No pills; buttons get 4px corners', "Buttons use the site's .button with 4px corners"));
    assert.ok(sameSaying('No font-weight; use --acme-medium and --acme-bold fonts', 'Font-weight for emphasis; use --acme-medium/--acme-bold faces'));
    assert.ok(sameSaying('Rounder buttons.', 'rounder buttons'));
    assert.ok(!sameSaying("Use the site's .button for calls to action", "Use only the site's --acme-* design system tokens"));
    assert.ok(!sameSaying('Rounded table frame; keep it square', 'No literal colours; use --acme-* tokens only'));
    assert.ok(!sameSaying('No carousels', 'No sticky bars'));
  });
  test('the reproduced case: fourteen stated things in two comments on one block are eight items, all for that block, none for the site', () => {
    const got = statedOf([...TABLE, ...OTHERS]); const table = got.filter((x) => x.scope.level === 'block' && x.scope.block === 'plan-comparison');
    assert.equal(table.length, 8); assert.equal(table.reduce((n, x) => n + x.count, 0), 14, 'every wording is in an item');
    const tokens = table.find((x) => x.says === "Use only the site's --acme-* design system tokens"); assert.equal(tokens.count, 2); assert.deepEqual(tokens.same.map((s) => s.says), ["Use the site's --acme-* design tokens, not generic variables"]); assert.equal(tokens.record, 'r_t_second', 'the newest words stand');
    const corners = table.find((x) => /4px corners/.test(x.says)); assert.equal(corners.count, 3); assert.deepEqual(corners.same.map((s) => s.kind), ['preference', 'ruled-out'], 'said as a preference and as a thing ruled out: one item');
    assert.ok(table.every((x) => x.scope.level !== 'site')); assert.deepEqual(got.filter((x) => x.scope.level === 'site').map((x) => x.says), ['No sticky bars on phones, on every page']);
  });
});

describe('what a run is told', () => {
  const brief = (scope) => briefText({ scope, records: [...TABLE, ...OTHERS], rules: false });
  test('a changed page on another page gets none of the block\'s words; only what holds there', () => {
    const b = brief({ reach: 'page', page: PRICING, path: '/pricing', blocks: ['hero', 'cards'] });
    assert.doesNotMatch(b, /acme|pills|4px|font-weight|\.button/); assert.match(b, /- Keep the page's content and voice in variants \(said for the page \/pricing\)/); assert.match(b, /- No sticky bars on phones, on every page\n|- No sticky bars on phones, on every page$/m);
  });
  test('a changed page on the page the block was made on, which does not have it, gets none of them either', () => {
    const b = brief({ reach: 'page', page: HOME, path: '/', blocks: ['hero', 'cards'] }); assert.doesNotMatch(b, /acme|pills|4px|font-weight|\.button|voice in variants/); assert.match(b, /No sticky bars on phones, on every page/);
  });
  test('the block\'s own board gets them, each once, with how often it was said', () => {
    const b = brief({ reach: 'block', page: HOME, path: '/', blocks: ['plan-comparison'] });
    assert.match(b, /- Use only the site's --acme-\* design system tokens \(said for the plan-comparison block, 2 times\)/); assert.equal(b.split('design tokens, not generic variables').length, 1, 'the older wording is not repeated');
    assert.match(b, /What they ruled out[^\n]*:\n(- [^\n]+\n?)+/); assert.equal((b.match(/font-weight/gi) || []).length, 1, 'said three ways, told once');
    assert.doesNotMatch(b, /voice in variants/);
  });
});

describe('what the person sees as theirs', () => {
  test('each item says where it holds and how often it was said; the wordings merged into it go with it', () => {
    const mine = ownPrefs([...TABLE, ...OTHERS]); assert.equal(mine.length, 11);
    const t = mine.find((x) => x.says === "Use only the site's --acme-* design system tokens"); assert.deepEqual([t.kind, t.where, t.count, t.scope.level, t.scope.block], ['preference', 'for the plan-comparison block', 2, 'block', 'plan-comparison']);
    assert.deepEqual(t.same, [{ record: 'r_t_first', kind: 'preference', says: "Use the site's --acme-* design tokens, not generic variables", at: '2026-12-17T20:59:54.730Z' }]);
    assert.equal(mine.find((x) => /sticky bars/.test(x.says)).where, 'for the whole site, as you said'); assert.equal(mine.find((x) => /voice in variants/.test(x.says)).where, 'for the page /pricing');
  });
});

describe('what a comment is told of the other comments', () => {
  const thread = (id, block) => ({ id, block, selector: `.${block}`, label: block, entries: [{ author: 'designer', text: 'x', at: '2026-12-17T10:00:00Z' }] });
  const decisions = { t1: { threadId: 't1', block: 'plan-comparison', prefs: ['Use only the site\'s --acme-* design system tokens'], ruledOut: [] }, t2: { threadId: 't2', block: 'hero', prefs: ['No sticky bars on phones, on every page', 'Bigger heading here'], ruledOut: [] } };
  test('on the same page: a comment on another block is told only what was said for every page', () => {
    const l = ledger({ threads: [thread('t1', 'plan-comparison'), thread('t2', 'hero'), thread('t3', 'cards')], decisions, views: [], current: 't3' });
    assert.match(l, /No sticky bars on phones, on every page/); assert.doesNotMatch(l.split('Preferences')[1] || '', /acme|Bigger heading/);
    const same = ledger({ threads: [thread('t1', 'plan-comparison'), thread('t4', 'plan-comparison')], decisions, views: [], current: 't4' }); assert.match(same.split('Preferences')[1] || '', /acme/);
  });
  test('on other pages: only the same block\'s, and what was said for every page', () => {
    const pages = [{ name: 'Home', threads: [thread('t1', 'plan-comparison'), thread('t2', 'hero')], decisions, views: [] }];
    const forHero = siteLedger({ pages, block: 'hero', site: 'example.com' }); assert.match(forHero, /No sticky bars on phones, on every page/); assert.match(forHero, /Bigger heading here/); assert.doesNotMatch(forHero, /acme/);
    const forCards = siteLedger({ pages, block: 'cards', site: 'example.com' }); assert.match(forCards, /No sticky bars/); assert.doesNotMatch(forCards, /acme|Bigger heading/);
  });
});

// ---------- through the server: the reproduced case, as it was kept (two comments on a new block made on the home page) ----------
describe('through the server, with a database', async () => {
  const { nodeDb } = await import('../src/db-node.mjs'); const { createHandler } = await import('../src/handlers.mjs'); const { memoryWith } = await import('../src/memorydb.mjs'); const { makeCtx, URL_ATTEND, PID } = await import('./helpers.mjs');
  const ANA = { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' };
  const h = createHandler({ auth: { config: { required: true, signIn: null }, user: async () => ANA } });
  const as = (ctx, route, body = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, space: 'sp_ana01', ...body }, query: {} }, ctx);
  const setup = async () => { const ctx = { ...makeCtx({}), db: nodeDb(':memory:') }; const mem = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: 'sp_ana01' });
    for (const r of TABLE) await mem.saveDecision(PID, { site: 'main--demo--example.aem.page', rec: { threadId: r.id.replace(/^r_/, ''), at: r.at, entries: 9, target: r.target, block: 'plan-comparison', changes: [], ruledOut: r.ruledOut, prefs: r.prefs, open: '' } });
    await mem.notePage('main--demo--example.aem.page', { pid: PID, url: URL_ATTEND, name: 'Attend' }); return ctx; };
  test('"What Stardust remembers": the block\'s words are the block\'s, each once; a run on the page is not told them; the block\'s board is', async () => {
    const ctx = await setup(); const mine = (await as(ctx, 'memory/site')).body.mine;
    assert.equal(mine.length, 8); assert.ok(mine.every((x) => x.where === 'for the plan-comparison block' && x.scope.level === 'block'), JSON.stringify(mine.map((x) => x.where)));
    assert.equal(mine.reduce((n, x) => n + x.count, 0), 14); assert.equal(mine.find((x) => /design system tokens/.test(x.says)).count, 2);
    const page = (await as(ctx, 'memory/brief', { action: 'changed-page', blocks: ['hero', 'cards'] })).body.brief; assert.doesNotMatch(page, /acme|4px|font-weight|pills/);
    const board = (await as(ctx, 'memory/brief', { action: 'block', block: 'plan-comparison' })).body.brief;
    assert.match(board, /- Use only the site's --acme-\* design system tokens \(said for the plan-comparison block, 2 times\)/); assert.match(board, /What they ruled out \(each where it was said\):/);
    const other = (await as(ctx, 'memory/brief', { action: 'block', block: 'cards' })).body.brief; assert.doesNotMatch(other, /acme|4px|font-weight|pills/);
  });
  test('deleting an item takes its other wordings with it (the view forgets each); editing its words to say every page makes it the site\'s own scope', async () => {
    const ctx = await setup(); let mine = (await as(ctx, 'memory/site')).body.mine; const t = mine.find((x) => /design system tokens/.test(x.says));
    for (const o of [t, ...t.same]) assert.equal((await as(ctx, 'memory/prefs/forget', { record: o.record, kind: o.kind, says: o.says })).status, 200);
    mine = (await as(ctx, 'memory/site')).body.mine; assert.equal(mine.length, 7); assert.ok(!mine.some((x) => /design (system )?tokens/.test(x.says)));
    const c = mine.find((x) => /Rounded table frame/.test(x.says)); assert.equal((await as(ctx, 'memory/prefs/edit', { record: c.record, kind: c.kind, says: c.says, to: 'No rounded frames, on every page' })).status, 200);
    const e = (await as(ctx, 'memory/site')).body.mine.find((x) => /rounded frames/.test(x.says)); assert.deepEqual([e.scope.level, e.where], ['site', 'for the whole site, as you said']);
    assert.match((await as(ctx, 'memory/brief', { action: 'changed-page', blocks: ['hero'] })).body.brief, /- No rounded frames, on every page/);
  });
});

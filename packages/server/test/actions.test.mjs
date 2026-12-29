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
// Suggested actions (define.mjs): a page's findings as what to do in plain words, each with the output its words are routed to in advance
// (act or ask's own rules), and the split, before anything is made, between what goes into the page itself and what becomes a variant
// tested against it; then the runs "Do these" starts, each named by the action's own words.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { actionsOf, splitOf, runsOf, blockSaid, sourcesOf } from '../src/define.mjs';
import { readInput, decide } from '../src/intake.mjs';
import { requestName } from '../src/designer.mjs';
import { packOf } from '../src/optel-pack.mjs';
import { makeCtx, post, PID, THREADS_KEY } from './helpers.mjs';

const src = { kind: 'optel', id: 'www.example.com/loans' };
const F = { traffic: { id: 'f_traffic01', source: src, kind: 'traffic', says: '10000 views (100 sampled)', where: { page: '/loans' }, strength: 'measured', numbers: [{ name: 'views', value: 10000, of: 'the page', sampled: 100 }] },
  stop: { id: 'f_stop0001', source: src, kind: 'reach', says: 'Few visitors go on past hero ("Home loans"): 91% of views saw it, between 7% and 14% saw anything below it', where: { page: '/loans', block: 'hero', text: 'Home loans', selector: 'main .hero' }, strength: 'estimated',
    numbers: [{ name: 'saw', value: 0.91, of: 'views', sampled: 100 }, { name: 'went on below', value: 0.07, of: 'views', sampled: 100 }, { name: 'went on below at most', value: 0.14, of: 'views', sampled: 100 }], measure: { kind: 'reach', locate: { block: 'cards' }, now: 0.07, sampled: 100 } },
  group: { id: 'f_group001', source: src, kind: 'audience', says: 'Phone visitors from Facebook ads: 80% of visits, 98% leave without a click', where: { page: '/loans' }, who: { id: 'mobile|Facebook ads', label: 'Phone visitors from Facebook ads', share: 0.8, device: 'mobile' }, strength: 'measured',
    numbers: [{ name: 'visits', value: 0.8, of: 'visits', sampled: 100 }, { name: 'leave without a click', value: 0.98, of: 'its visits' }] },
  dead: { id: 'f_dead0001', source: { kind: 'optel', id: 'optel-friction' }, kind: 'friction', says: 'Visitors click "Our rates" (the heading in the cards block) and nothing happens: 60% of the cards block\'s clicks go nowhere there.', where: { page: '/loans', block: 'cards', text: 'Rates', part: 'heading', selector: 'main .cards' }, strength: 'measured',
    numbers: [{ name: 'clicks that go nowhere', value: 0.6, of: 'the cards block\'s clicks', sampled: 30 }], measure: { kind: 'nowhere', locate: { block: 'cards', part: 'heading' }, target: '"Our rates" (the heading in the cards block)', now: 0.6, sampled: 30 } },
  phones: { id: 'f_phone001', source: { kind: 'optel', id: 'optel-friction' }, kind: 'friction', says: 'On phones the link in the faq block is clicked by 2% of views, on desktops by 12%.', where: { page: '/loans', block: 'faq', part: 'link', selector: 'main .faq' }, who: { label: 'Visitors on phones', device: 'mobile' }, strength: 'measured',
    numbers: [{ name: 'clicked on phones', value: 0.02, of: 'views on phones', sampled: 40 }], measure: { kind: 'clicks-to', locate: { block: 'faq', part: 'link' }, target: 'the link in the faq block', device: 'mobile', now: 0.1, sampled: 40 } } };
const ALL = Object.values(F);
// act or ask's own routing, run in advance on an action's words (as the server does)
const route = (blocks = ['hero', 'cards', 'faq']) => (text) => decide(readInput({ text }), { where: 'page' }, { base: '/loans', blocks, answers: {} })?.act?.output || null;
const by = (list) => Object.fromEntries(list.map((a) => [a.where.block || a.who?.label || 'page', a]));

describe('findings as suggested actions', () => {
  const acts = actionsOf(ALL, { pid: 'p1', page: '/loans', route: route() }); const A = by(acts);
  test('each says what to do in plain words, a request a person could make: no figure, no quoted words; its figures are the why', () => {
    assert.equal(A.hero.does, 'Give visitors a reason to go on past the hero block (Home loans), or bring up what matters below it.'); assert.equal(A.hero.because, '91% of views see it, between 7% and 14% see anything below it.');
    assert.equal(A['Phone visitors from Facebook ads'].does, 'Shape the page around what phone visitors from Facebook ads come for.'); assert.equal(A['Phone visitors from Facebook ads'].because, 'They are 80% of visits; 98% of them leave without a click.');
    assert.equal(A.cards.does, 'Make Our rates (the heading in the cards block) lead where visitors expect when they click it.'); assert.equal(A.faq.does, 'Make the link in the faq block easier to reach and to tap on phones.');
    for (const a of acts) { assert.doesNotMatch(a.does, /%|["“”]/, a.does); assert.ok(a.findings.length >= 1 && a.findings.every((f) => f.says)); }
    assert.equal(blockSaid({ block: 'default-content', text: 'Our "story"' }), 'the text (Our story)'); assert.equal(blockSaid({}), 'the page'); });
  test('its output is the one act or ask routes its words to, run in advance; its side follows who it is for', () => {
    assert.deepEqual(acts.map((a) => [a.where.block || 'page', a.output, a.side]).sort(), [['cards', 'changed-page', 'page'], ['faq', 'changed-page', 'variant'], ['hero', 'changed-page', 'page'], ['page', 'changed-page', 'variant']]);
    assert.equal(route()(`${A.cards.does} For the cards block on every page that uses it.`), 'block', 'said for every page that uses a block of the site: the block output');
    assert.equal(actionsOf(ALL, { pid: 'p1', route: () => 'variants' })[0].output, 'variants'); assert.equal(actionsOf(ALL, { pid: 'p1', route: () => 'answer' })[0].output, 'changed-page', 'an output an action cannot be: a change to the page');
    assert.deepEqual(A.cards.sides, ['page', 'variant', 'block']); assert.deepEqual(A['Phone visitors from Facebook ads'].sides, ['page', 'variant'], 'an audience\'s action is no block fix'); });
  test('where it applies comes with it: the page\'s own block, its words and where it is', () => {
    assert.deepEqual(A.hero.where, { page: '/loans', block: 'hero', text: 'Home loans', selector: 'main .hero' }); assert.equal(A.cards.part, 'heading'); });
  test('the page\'s open issues are actions too, each with the move it suggests; one kept as a finding is not said twice', () => {
    const issues = [{ id: 'issue:i1', title: 'Form out of reach', fix: 'Move the form up beside the hero', text: '12% reach the form.', selector: 'main > .form' }, { id: 'x', title: 'No move' }];
    const fixed = { id: 'f_fix00001', source: { kind: 'optel', id: 'fix-the-page', label: 'Real Usage Data' }, kind: 'friction', says: 'Form out of reach: 12% reach the form.', where: { page: '/loans', part: 'section 3' }, strength: 'estimated' };
    const out = actionsOf([...ALL, fixed], { pid: 'p1', page: '/loans', issues, route: route() }); const mine = out.filter((a) => a.issue);
    assert.equal(mine.length, 1); assert.equal(mine[0].does, 'Move the form up beside the hero.'); assert.equal(mine[0].because, 'Form out of reach: 12% reach the form.'); assert.deepEqual(mine[0].where, { page: '/loans', selector: 'main > .form' }); assert.equal(mine[0].side, 'page');
    assert.deepEqual(actionsOf(ALL, { pid: 'p1', page: '/loans', issues: [{ ...issues[0], block: 'cards' }], route: route() }).find((x) => x.issue).where, { page: '/loans', block: 'cards', selector: 'main > .form' }, 'with the block its section holds, when the read says');
    assert.ok(!out.some((a) => !a.issue && a.findings.some((f) => f.id === 'f_fix00001'))); assert.ok(actionsOf([...ALL, fixed], { pid: 'p1' }).some((a) => a.findings.some((f) => f.id === 'f_fix00001')), 'with no open issue it is an opportunity as any finding'); });
});

describe('what goes into the page itself, and what becomes a variant', () => {
  const a = (id, o = {}) => ({ id, does: `Change ${id}.`, output: 'changed-page', where: { page: '/loans', block: 'hero', selector: 'main .hero' }, ...o });
  const cards = { page: '/loans', block: 'cards', selector: 'main .cards' }; const who = { label: 'Phone visitors from Facebook ads', share: 0.8 };
  // [the case, the ticked actions, each one's side and why]
  const CASES = [
    ['one change for everyone: into the page', [a('a')], { a: ['page', 'everyone'] }],
    ['changes for everyone on different blocks: together into the page', [a('a'), a('b', { where: cards })], { a: ['page', 'everyone'], b: ['page', 'everyone'] }],
    ['aimed at an audience: a variant', [a('a'), a('b', { who })], { a: ['page', 'everyone'], b: ['variant', 'audience'] }],
    ['two changes of the same block: they compete, both variants', [a('a'), a('b')], { a: ['variant', 'competes'], b: ['variant', 'competes'] }],
    ['the same block, different parts of it: together into the page', [a('a', { part: 'heading' }), a('b', { part: 'picture' })], { a: ['page', 'everyone'], b: ['page', 'everyone'] }],
    ['a change of the whole block and one of a part of it: they compete', [a('a'), a('b', { part: 'picture' })], { a: ['variant', 'competes'], b: ['variant', 'competes'] }],
    ['two instances of one block (another place on the page): together', [a('a'), a('b', { where: { ...cards, block: 'hero', selector: 'main .hero:nth-child(4)' } })], { a: ['page', 'everyone'], b: ['page', 'everyone'] }],
    ['the same part, a third elsewhere: the two compete, the third goes into the page', [a('a'), a('b'), a('c', { where: cards })], { a: ['variant', 'competes'], b: ['variant', 'competes'], c: ['page', 'everyone'] }],
    ['routed to a block for every page: a block fix', [a('a', { output: 'block', where: cards })], { a: ['block', 'every page'] }],
    ['asked as a variant: a variant', [a('a', { output: 'variants' })], { a: ['variant', 'asked'] }],
    ['the person moved an audience\'s action into the page: it stays there', [a('a', { where: cards }), a('b', { who, forced: 'page' })], { a: ['page', 'everyone'], b: ['page', 'chosen'] }],
    ['the person made a change for everyone a variant: the other goes into the page alone', [a('a', { forced: 'variant' }), a('b')], { a: ['variant', 'chosen'], b: ['page', 'everyone'] }],
    ['a change the person put into the page, and another of the same block: the other is a variant', [a('a', { forced: 'page' }), a('b')], { a: ['page', 'chosen'], b: ['variant', 'competes'] }],
    ['two whole-page changes of one kind compete; an issue elsewhere does not', [a('a', { where: { page: '/loans' }, aim: 'other' }), a('b', { where: { page: '/loans' }, aim: 'other' }), a('c', { where: { page: '/loans', selector: 'main > .form' }, aim: 'issue' })], { a: ['variant', 'competes'], b: ['variant', 'competes'], c: ['page', 'everyone'] }],
    ['an issue of the page pinned to the section that holds a block, and a change of that block: they compete', [a('a'), a('b', { issue: true, aim: 'issue', where: { page: '/loans', block: 'hero', selector: 'main > div:nth-child(1)' } })], { a: ['variant', 'competes'], b: ['variant', 'competes'] }],
    ['the same, one of them moved into the page by the person: it stays there, the other is a variant', [a('a'), a('b', { issue: true, aim: 'issue', forced: 'page', where: { page: '/loans', block: 'hero', selector: 'main > div:nth-child(1)' } })], { a: ['variant', 'competes'], b: ['page', 'chosen'] }],
    ['nothing ticked: nothing', [], {}]];
  for (const [name, ticked, want] of CASES) test(name, () => { const s = splitOf(ticked); assert.deepEqual(Object.fromEntries(Object.entries(s.sides).map(([id, x]) => [id, [x.side, x.why]])), want);
    assert.deepEqual([...s.page, ...s.variants, ...s.blocks].sort(), ticked.map((x) => x.id).sort(), 'every ticked action is on one side'); });
  test('the split is said before anything is made', () => {
    assert.equal(splitOf([a('a'), a('b', { where: cards }), a('c', { who })]).says, 'These 2 go into the page itself, together, as one changed page; this is a variant for phone visitors from Facebook ads, to compare with the page.');
    assert.equal(splitOf([a('a')]).says, 'This goes into the page itself, as a changed page.'); assert.equal(splitOf([a('a', { output: 'block', where: cards })]).says, 'This is for the cards block on every page that uses it, made on its own board.'); assert.equal(splitOf([]).says, ''); });
  test('"Do these": one changed page for the page\'s side, the variants in one run, a block fix apart; each named by the action\'s own words', () => {
    const ticked = [a('a', { says: 'Say plainly what the loan costs.', findings: [{ id: 'f_1' }] }), a('b', { where: cards, findings: [{ id: 'f_2' }] }), a('c', { who, says: 'Lead with the calculator.' }), a('d', { who: { label: 'Desktop visitors from Google ads' } }), a('e', { output: 'block', where: { page: '/loans', block: 'faq' } })];
    const runs = runsOf(ticked); assert.deepEqual(runs.map((r) => r.output), ['changed-page', 'variants', 'block']);
    assert.equal(runs[0].name, 'Say plainly what the loan costs; Change b'); assert.equal(runs[0].text, 'Say plainly what the loan costs; Change b.\n\nAll of these together, in one changed page:\n1. Say plainly what the loan costs.\n2. Change b.');
    assert.equal(requestName(runs[0].text), runs[0].name, 'what it makes is called by the actions\' own words (the request\'s first line)'); assert.equal(requestName(runsOf([a('a', { says: 'Say plainly what the loan costs.' })])[0].text), 'Say plainly what the loan costs'); assert.deepEqual(runs[0].findings, ['f_1', 'f_2']);
    assert.equal(runs[1].n, 2); assert.equal(runs[1].audience, undefined, 'several variants: each keeps its own group'); assert.equal(runsOf([a('c', { who })])[0].audience, 'Phone visitors from Facebook ads', 'one variant for an audience: the run is told who it is for'); assert.deepEqual(runs[1].names, ['Lead with the calculator.', 'Change d.']); assert.match(runs[1].text, /^Make 2 variants of this page, one for each of these, each to compare with the page:\n1\. For phone visitors from Facebook ads: Lead with the calculator\.\n2\. For desktop visitors from Google ads: Change d\.$/);
    assert.equal(runs[2].block, 'faq'); assert.equal(runs[2].text, 'Change e. For the faq block on every page that uses it.');
    assert.equal(runsOf([a('a')])[0].text, 'Change a.'); assert.equal(runsOf([a('c', { who })])[0].text, 'Make a variant of this page, to compare with it. For phone visitors from Facebook ads: Change c.');
    // (the words a run is given route to its output: act or ask reads them as the server routed them)
    assert.equal(route()(runs[1].text), 'variants'); assert.equal(route()(runs[2].text), 'block'); assert.equal(route()(runs[0].text), 'changed-page'); });
});

describe('the routes', () => {
  const NOW = new Date().toISOString(); let n = 0; const host = 'main--demo--example.aem.page';
  const view = (clicks, { ua = 'desktop:mac', media = [], enter = 'https://www.google.com/' } = {}) => ({ id: `b${n += 1}`, url: `https://${host}/attend`, time: NOW, timeSlot: NOW, userAgent: ua, weight: 100,
    events: [{ checkpoint: 'enter', source: enter }, ...media.map((target) => ({ checkpoint: 'viewmedia', target: `https://${host}/${target}` })), ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
  const times = (k, f) => [...Array(k)].map(f);
  const PAGE = { blocks: [{ block: 'hero', text: 'Come along', selector: 'main .hero', links: [], media: [{ file: 'm1.jpg', alt: 'A crowd at the door' }], heads: ['Come along'] }, { block: 'cards', text: 'What is on', selector: 'main .cards', links: [{ to: '/attend/talks', text: 'Talks' }], media: [{ file: 'm2.jpg', alt: 'Talks on stage' }], heads: ['What is on'] }] };
  const views = [...times(30, () => view([], { media: ['a-crowd-at-the-door.jpeg'] })), ...times(8, () => view([['a.card', '/attend/talks']], { media: ['a-crowd-at-the-door.jpeg', 'talks-on-stage.jpeg'] })), ...times(62, () => view([], { ua: 'mobile:ios', media: ['a-crowd-at-the-door.jpeg'], enter: 'https://www.facebook.com/' }))];
  const seeded = async () => { const ctx = { ...makeCtx({ seed: { [`optelkey:${host}`]: { key: 'k'.repeat(30), at: NOW }, [`optelpack3:${host}/attend`]: { ...packOf(views, { domain: host, path: '/attend', days: 30 }), at: NOW } } }), sharedKeyOk: async () => true };
    const r = await post(ctx, 'variants/data', { page: PAGE }); for await (const _ of r.stream); return ctx; };
  test('define/actions lists them; define/split says the split for the ones ticked; define/do keeps them as chosen intents and gives the runs', async () => {
    const ctx = await seeded(); const { actions } = (await post(ctx, 'define/actions', {})).body; const stop = actions.find((x) => x.where.block === 'hero'); const group = actions.find((x) => x.who);
    assert.ok(stop && group, JSON.stringify(actions.map((x) => x.does))); assert.equal(stop.does, 'Give visitors a reason to go on past the hero block (Come along), or bring up what matters below it.'); assert.equal(stop.side, 'page'); assert.equal(group.side, 'variant');
    const ticked = [{ id: stop.id }, { id: group.id, says: 'Open with the programme for people coming from the ad.' }, { id: 'i_notthere1' }];
    const split = (await post(ctx, 'define/split', { ticked })).body.split; assert.deepEqual([split.page, split.variants], [[stop.id], [group.id]]); assert.match(split.says, /^This goes into the page itself, as a changed page; this is a variant for phone visitors from Facebook, to compare with the page\.$/);
    const moved = (await post(ctx, 'define/split', { ticked: [{ id: stop.id }, { id: group.id, forced: 'page' }] })).body.split; assert.deepEqual(moved.page, [stop.id, group.id]); assert.equal((await post(ctx, 'define/split', { ticked: [{ id: group.id, forced: 'block' }] })).body.split.sides[group.id].side, 'variant', 'a side an action cannot take is not taken');
    const done = (await post(ctx, 'define/do', { ticked })).body; assert.deepEqual(done.runs.map((r) => [r.output, r.intents.length]), [['changed-page', 1], ['variants', 1]]);
    assert.equal(done.runs[1].names[0], 'Open with the programme for people coming from the ad.', 'named by the person\'s own words'); assert.match(done.runs[1].text, /For phone visitors from Facebook: Open with the programme/);
    const kept = await memoryIntents(ctx); assert.deepEqual(kept.filter((i) => i.status === 'chosen').map((i) => i.says).sort(), [stop.does, 'Open with the programme for people coming from the ad.'].sort());
    assert.ok((await post(ctx, 'define/actions', {})).body.actions.filter((x) => x.chosen).length === 2, 'asked for: marked so, still there');
    assert.equal((await post(ctx, 'define/do', { ticked: [] })).status, 400); assert.equal(PID.length > 0, true); });
});
describe('where the actions come from, and a block\'s own', () => {
  const site = 'main--demo--example.aem.page'; const f = (id, block, o = {}) => ({ ...F.dead, id, where: { ...F.dead.where, block }, measure: undefined, ...o }); const put = async (ctx, pid, list) => { const { memoryFor } = await import('../src/memorydb.mjs'); await memoryFor(ctx).saveFindings(pid, { site, replace: ['optel', 'skill', 'attachment'], list }); };
  test('the sources are named with how many findings each gave', async () => {
    const list = [{ ...F.traffic, source: { ...src, at: '2026-12-19' } }, { ...F.dead, source: { ...F.dead.source, at: '2026-12-20' } }, { ...F.group, source: { kind: 'skill', id: 'audiences@abc', label: 'audiences', at: '2026-12-18' } }, { ...F.phones, id: 'f_file0001', source: { kind: 'attachment', id: 'brief.docx', at: '2026-12-17' } }, { ...F.phones, id: 'f_file0002', source: { kind: 'attachment', id: 'brief.docx', at: '2026-12-17' } }];
    const want = [{ kind: 'optel', label: 'Usage data', at: '2026-12-20', n: 2 }, { kind: 'skill', label: 'Audiences, a skill', at: '2026-12-18', n: 1 }, { kind: 'attachment', label: 'brief.docx', at: '2026-12-17', n: 2 }]; assert.deepEqual(sourcesOf(list), want);
    const ctx = makeCtx(); assert.deepEqual((await post(ctx, 'define/actions', {})).body.sources, []); await put(ctx, PID, list); assert.deepEqual((await post(ctx, 'define/actions', {})).body.sources.sort((a, b) => b.at.localeCompare(a.at)), want); });
  test('a block\'s findings as actions, each a fix on every page; one run for the ticked ones', async () => {
    const ctx = makeCtx(); await put(ctx, `block:${site}:cards`, [{ ...F.dead }, f('f_dead0002', 'cards', { where: { ...F.dead.where, part: 'picture' } }), f('f_near0001', 'other')]); await put(ctx, PID, [F.stop]);
    const r = (await post(ctx, 'define/actions', { block: 'cards' })).body; assert.equal(r.actions.length, 2, 'its own, one a finding; not the page\'s, not another block\'s'); assert.deepEqual(r.sources.map((x) => [x.label, x.n]), [['Usage data', 2]]);
    for (const x of r.actions) assert.deepEqual([x.output, x.sides, x.side, x.where.block, x.findings.length], ['block', ['block'], 'block', 'cards', 1]); assert.notEqual(r.actions[0].id, r.actions[1].id); assert.equal(new Set(r.actions.map((x) => x.does)).size, 2);
    const [a, b] = r.actions; const one = (await post(ctx, 'define/do', { block: 'cards', ticked: [{ id: a.id }, { id: 'i_nothere1' }] })).body; assert.deepEqual(Object.keys(one), ['runs']); assert.deepEqual(one.runs, [{ output: 'block', block: 'cards', ids: [a.id], name: a.does, findings: [a.findings[0].id], text: `${a.does} For the cards block on every page that uses it.` }]);
    const two = (await post(ctx, 'define/do', { block: 'cards', ticked: [{ id: a.id, says: 'Link the rates.' }, { id: b.id }, { id: b.id }] })).body.runs; assert.equal(two.length, 1); assert.deepEqual([two[0].ids, two[0].findings], [[a.id, b.id], [a.findings[0].id, b.findings[0].id]]); assert.match(two[0].text, /^Link the rates; .* For the cards block on every page that uses it\.\n\nAll of these together, in the one block:\n1\. Link the rates\.\n2\. /);
    assert.equal(route()(two[0].text), 'block', 'the words route to a block'); assert.equal((await post(ctx, 'define/do', { block: 'cards', ticked: [] })).status, 400); assert.equal((await post(ctx, 'define/actions', { block: '../x' })).status, 400); assert.deepEqual((await post(ctx, 'define/actions', { block: 'hero' })).body, { actions: [], traffic: '', declined: 0, sources: [] }); });
  test('a page whose findings cannot be read says so beside its list; one that has none does not', async () => {
    assert.equal('failed' in (await post(makeCtx(), 'define/actions', {})).body, false); const ctx = makeCtx(); const get = ctx.store.get; ctx.store.get = async (k) => { if (k.startsWith('findings:')) throw new Error('away'); return get.call(ctx.store, k); }; const { error } = console; console.error = () => {}; try { const r = await post(ctx, 'define/actions', {}); assert.equal(r.status, 200); assert.equal(r.body.failed, true); assert.deepEqual(r.body.sources, []); } finally { console.error = error; } });
  test('a block whose findings cannot be read is an error, never "nothing stands out"', async () => {
    const ctx = makeCtx(); const get = ctx.store.get; ctx.store.get = async (k) => { if (k.startsWith('findings:block:')) throw new Error('away'); return get.call(ctx.store, k); }; const { error } = console; console.error = () => {}; try { assert.equal((await post(ctx, 'define/actions', { block: 'cards' })).status, 503); } finally { console.error = error; } });
});
describe('a page\'s open issues among its suggested actions', () => {
  test('define/actions lists an open issue with the move it suggests and the block its section holds; a resolved one, or one that is working, is not listed', async () => {
    const issue = (id, o = {}) => ({ id, sourceId: `issue:${id}`, kind: 'issue', device: 'desktop', status: 'red', selector: 'main > div:nth-child(1)', fix: true, title: 'Nobody taps the hero', fixText: 'Bring the rates up into the hero', createdAt: '2026-12-01T10:00:00.000Z', resolved: false, entries: [{ id: `e_${id}`, author: 'optel', text: '0% of views click in the hero.', at: '2026-12-01T10:00:00.000Z' }], ...o });
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [issue('t_1'), issue('t_2', { resolved: true, title: 'Done' }), issue('t_3', { status: 'green', fix: false, title: 'Works' })], [`optelread:${PID}:desktop`]: { sections: [{ n: 1, sel: 'main > div:nth-child(1)', block: 'hero' }] } } });
    const { actions } = (await post(ctx, 'define/actions', {})).body; assert.equal(actions.length, 1);
    assert.equal(actions[0].does, 'Bring the rates up into the hero.'); assert.equal(actions[0].because, 'Nobody taps the hero: 0% of views click in the hero.'); assert.deepEqual(actions[0].where, { page: '/attend', block: 'hero', selector: 'main > div:nth-child(1)' }); assert.equal(actions[0].side, 'page');
    const done = (await post(ctx, 'define/do', { ticked: [{ id: actions[0].id }] })).body; assert.deepEqual(done.runs.map((r) => [r.output, r.text, r.intents.length]), [['changed-page', 'Bring the rates up into the hero.', 1]]); });
});
async function memoryIntents(ctx) { const { memoryFor } = await import('../src/memorydb.mjs'); return memoryFor(ctx).intents(PID); }

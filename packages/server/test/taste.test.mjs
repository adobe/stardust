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
// Taste (taste.mjs) and "What Stardust remembers" for the person: tendencies with their context and counts, proposed only after repetition
// on different pages, a preference only once confirmed, weakened by a counterexample and faded by two, retired unused, "not me" for good;
// a tendency and its opposite asked about once; confirmed taste in the brief as a default; everything of the person's to see, edit, delete
// and export; private to them, across sites. And a rule already merged into the site's DESIGN.md said once.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { memoryWith } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { recordOf } from '../src/records.mjs';
import { traitsOfChange, traitsOfLines, traitsOfCss, tendencies, contradictions, tasteLines, answerOf, signalsOf, PROPOSE, UNUSED } from '../src/taste.mjs';
import { makeCtx, URL_ATTEND, PID, seedThread } from './helpers.mjs';

// (one clock for the whole file: signals made a moment apart would otherwise differ by a millisecond now and then, and tendencies are
// listed by their latest signal, so two meant to be of the same instant came out in either order)
const DAY = 86400e3; const NOW = Date.now(); const at = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();
const sig = (trait, page, { block = 'cards', polarity = 1, site = 'a.example', daysAgo = 1, n = page } = {}) => signalsOf({ traits: [trait], source: 'edit', ref: `e_${n}_${Math.random().toString(36).slice(2, 6)}`, block, site, page, polarity, at: at(daysAgo) })[0];

describe('taste: traits read from what the person did', () => {
  test('an edit\'s before and after, by property', () => {
    assert.deepEqual(traitsOfChange('border-radius', '4px', '12px'), ['corners:rounder']); assert.deepEqual(traitsOfChange('radius', '1rem', '4px'), ['corners:squarer']);
    assert.deepEqual(traitsOfChange('border', '1px solid #ccc', 'none'), ['borders:off']); assert.deepEqual(traitsOfChange('border width', '0px', '2px'), ['borders:on']);
    assert.deepEqual(traitsOfChange('box-shadow', '0 2px 4px #000', 'none'), ['shadows:off']); assert.deepEqual(traitsOfChange('font weight', 'normal', '700'), ['weight:bolder']);
    assert.deepEqual(traitsOfChange('font size', '16px', '1.5rem'), ['type:larger']); assert.deepEqual(traitsOfChange('gap', '24px', '8px'), ['space:less']);
    assert.deepEqual(traitsOfChange('text transform', 'uppercase', 'none'), ['case:plain']); assert.deepEqual(traitsOfChange('color', 'red', 'blue'), []); assert.deepEqual(traitsOfChange('border color', 'red', 'blue'), []);
  });
  test('the overlay\'s edit lines, sides and corners alike', () => {
    assert.deepEqual(traitsOfLines(['Card: border width 1px → 0px, padding top, bottom 8px → 16px', 'Title: words → “Hello”, font size 16px → 24px']), ['borders:off', 'space:more', 'type:larger']);
  });
  test('a look\'s CSS on its own: what it takes off or puts on', () => {
    assert.deepEqual(traitsOfCss('.cards.flat .card { border: 0; border-radius: 24px; box-shadow: none }'), ['borders:off', 'corners:rounder', 'shadows:off']);
    assert.deepEqual(traitsOfCss('.x { border: none } .y { border: 1px solid }'), []);
  });
});

describe('taste: tendencies, proposed, confirmed, faded', () => {
  test('proposed only after repetition on different pages; counts with their context', () => {
    assert.equal(tendencies([sig('borders:off', '/a'), sig('borders:off', '/a', { n: 2 })])[0].status, 'forming');
    assert.equal(tendencies([1, 2, 3].map((n) => sig('borders:off', '/a', { n })))[0].status, 'forming', 'three times on one page is not a tendency');
    const [t] = tendencies([sig('borders:off', '/a'), sig('borders:off', '/b'), sig('borders:off', '/c', { site: 'b.example' })]);
    assert.deepEqual([t.status, t.count, t.pages, t.sites, t.says, t.key], ['proposed', 3, 3, 2, 'On cards blocks: removes borders', 'borders:off@cards']);
    assert.equal(PROPOSE.count, 3); assert.equal(tendencies([sig('borders:off', '/a', { daysAgo: 200 }), sig('borders:off', '/b', { daysAgo: 200 }), sig('borders:off', '/c', { daysAgo: 200 })])[0].status, 'forming', 'old signals propose nothing');
    // another context is another tendency: the same trait on the hero
    assert.equal(tendencies([sig('borders:off', '/a', { block: 'hero' })]).find((x) => x.key === 'borders:off@hero').count, 1);
  });
  test('a preference only once confirmed; one counterexample weakens it, a second fades it; unused it retires; "not me" for good', () => {
    const s = [sig('borders:off', '/a', { daysAgo: 10 }), sig('borders:off', '/b', { daysAgo: 9 }), sig('borders:off', '/c', { daysAgo: 8 })]; const conf = [{ key: 'borders:off@cards', status: 'confirmed', at: at(5) }];
    assert.equal(tendencies(s, conf)[0].status, 'confirmed');
    const one = [...s, sig('borders:off', '/d', { polarity: -1, daysAgo: 2 })]; assert.equal(tendencies(one, conf)[0].status, 'weakened');
    // the opposite done is a counterexample too
    assert.equal(tendencies([...one, sig('borders:on', '/e', { daysAgo: 1 })], conf).find((x) => x.key === 'borders:off@cards').status, 'faded');
    // a counterexample from before the confirmation does not count against it
    assert.equal(tendencies([...s, sig('borders:off', '/d', { polarity: -1, daysAgo: 6 })], conf)[0].status, 'confirmed');
    assert.equal(tendencies(s.map((x) => ({ ...x, at: at(UNUSED / DAY + 20) })), [{ ...conf[0], at: at(UNUSED / DAY + 10) }])[0].status, 'retired');
    assert.equal(tendencies(s, [{ key: 'borders:off@cards', status: 'declined', at: at(1) }])[0].status, 'declined');
  });
  test('a tendency and its opposite: one question, asked once; the answer keeps one', () => {
    const s = [...['/a', '/b', '/c'].map((p) => sig('borders:off', p, { daysAgo: 30 })), ...['/d', '/e', '/f'].map((p) => sig('borders:on', p, { daysAgo: 2 }))];
    const list = tendencies(s, [{ key: 'borders:off@cards', status: 'confirmed', at: at(20) }]); const [q] = contradictions(list);
    assert.equal(q.key, 'taste:borders@cards'); assert.match(q.says, /On cards blocks, you have added borders \(3 times, lately\) and removed borders \(3 times\)\. Which holds now\?/);
    assert.deepEqual(q.options.map((o) => o.id), ['borders:on@cards', 'borders:off@cards', 'neither']);
    assert.deepEqual(contradictions(list, new Set(['taste:borders@cards'])), [], 'asked once');
    assert.deepEqual(answerOf(q, 'borders:on@cards', 't').map((d) => [d.key, d.status]), [['borders:on@cards', 'confirmed'], ['borders:off@cards', 'retired']]);
    assert.deepEqual(answerOf(q, 'neither', 't').map((d) => d.status), ['retired', 'retired']); assert.equal(answerOf(q, 'x'), null);
    // while it waits, neither side is in the brief
    assert.deepEqual(tasteLines(s, [{ key: 'borders:off@cards', status: 'confirmed', at: at(20) }], new Set()), []);
  });
  test('the brief\'s lines: confirmed and weakened only, for the blocks the action touches (anywhere always)', () => {
    const s = [...['/a', '/b', '/c'].map((p) => sig('borders:off', p)), ...['/a', '/b', '/c'].map((p) => sig('space:more', p, { block: null }))];
    const d = [{ key: 'borders:off@cards', status: 'confirmed', at: at(0.5) }, { key: 'space:more@*', status: 'confirmed', at: at(0.5) }];
    assert.deepEqual(tasteLines(s, d, new Set(), { blocks: ['cards'] }), ['- On cards blocks: removes borders (3 times on 3 pages)', '- Anywhere: more space (3 times on 3 pages)']);
    assert.deepEqual(tasteLines(s, d, new Set(), { blocks: ['hero'] }), ['- Anywhere: more space (3 times on 3 pages)']);
    assert.deepEqual(tasteLines(s, d.slice(1), new Set(), { blocks: ['cards'] }), ['- Anywhere: more space (3 times on 3 pages)'], 'proposed is not taste yet');
  });
});

// ---------- through the API: two people, their own taste ----------
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { via: 'anonymous' } } });
const pageUrl = (p) => `https://main--demo--example.aem.page${p}`; const pidOf = (p) => `u_main_demo_example_aem_page_${p.replace(/\//g, '')}`;
const as = (ctx, who, route, body = {}) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {} }, ctx);
let n = 0;
// an edit on a page, as the overlay keeps it (a thread with the edited part's block, its lines and ops)
async function edit(ctx, who, p, lines, block = 'cards') { const t = seedThread({ id: `t_${p.replace(/\//g, '')}${++n}`, proposal: false, tuners: false }); t.block = block;
  const key = `threads:${pidOf(p)}:sp_${who}1`; await ctx.store.put(key, [...((await ctx.store.get(key)) || []), t]);
  const r = await as(ctx, who, 'edit/keep', { url: pageUrl(p), threadId: t.id, entryId: `ed${n}aaaa`, proposalId: `pe${n}aaaa`, lines, ops: [{ op: 'style', css: '.cards .card { border: 0 }' }] }); assert.equal(r.status, 200, JSON.stringify(r.body)); return t; }
const withDb = () => ({ ...makeCtx({}), db: nodeDb(':memory:') });

describe('taste and what Stardust remembers, through the API', () => {
  test('Ana\'s edits on three pages: proposed, confirmed, in her brief as a default; never in Ben\'s', async () => {
    const ctx = withDb(); for (const p of ['/attend', '/sponsors']) await edit(ctx, 'ana', p, ['Card: border width 1px → 0px']);
    assert.deepEqual((await as(ctx, 'ana', 'memory/taste')).body.tendencies, [], 'twice is not yet a tendency');
    await edit(ctx, 'ana', '/agenda', ['Card: border width 1px → 0px, font size 16px → 18px']);
    let v = (await as(ctx, 'ana', 'memory/taste')).body; assert.deepEqual(v.tendencies.map((t) => [t.key, t.status, t.count, t.pages]), [['borders:off@cards', 'proposed', 3, 3]]);
    assert.doesNotMatch((await as(ctx, 'ana', 'memory/brief', { action: 'variants', blocks: ['cards'] })).body.brief, /Their confirmed taste, on every site/, 'proposed is not in the brief');
    v = (await as(ctx, 'ana', 'memory/taste/decide', { key: 'borders:off@cards', decision: 'confirm' })).body; assert.equal(v.tendencies[0].status, 'confirmed');
    const b = (await as(ctx, 'ana', 'memory/brief', { action: 'variants', blocks: ['cards'] })).body.brief;
    assert.match(b, /Their confirmed taste, on every site \(defaults, never rules\):\n- On cards blocks: removes borders \(3 times on 3 pages\)/); assert.match(b, /a default, never a rule/);
    // in her words
    await as(ctx, 'ana', 'memory/taste/decide', { key: 'borders:off@cards', decision: 'edit', says: 'Cards without borders, over photos' });
    assert.match((await as(ctx, 'ana', 'memory/brief', { action: 'variants', blocks: ['cards'] })).body.brief, /- Cards without borders, over photos \(3 times/);
    // private: Ben has none of it
    assert.deepEqual((await as(ctx, 'ben', 'memory/taste')).body.tendencies, []); assert.doesNotMatch((await as(ctx, 'ben', 'memory/brief', { action: 'variants', blocks: ['cards'] })).body.brief, /borders/);
    // one counterexample weakens it, said so in the brief; an edit undone takes its signal back
    const t = await edit(ctx, 'ana', '/news', ['Card: border width 0px → 2px']); assert.equal((await as(ctx, 'ana', 'memory/taste')).body.tendencies.find((x) => x.key === 'borders:off@cards').status, 'weakened');
    assert.match((await as(ctx, 'ana', 'memory/brief', { action: 'variants', blocks: ['cards'] })).body.brief, /weakened by a counterexample since/);
    await as(ctx, 'ana', 'edit/keep', { url: pageUrl('/news'), threadId: t.id, entryId: `ed${n}aaaa`, proposalId: `pe${n}aaaa`, lines: [], ops: [] });
    assert.equal((await as(ctx, 'ana', 'memory/taste')).body.tendencies.find((x) => x.key === 'borders:off@cards').status, 'confirmed');
    // not me: never proposed again; delete: it and its signals gone
    for (const p of ['/a1', '/a2', '/a3']) await edit(ctx, 'ana', p, ['Title: font weight 400 → 700'], 'hero');
    assert.equal((await as(ctx, 'ana', 'memory/taste')).body.tendencies.find((x) => x.key === 'weight:bolder@hero').status, 'proposed');
    assert.ok(!(await as(ctx, 'ana', 'memory/taste/decide', { key: 'weight:bolder@hero', decision: 'decline' })).body.tendencies.some((x) => x.key === 'weight:bolder@hero'));
    await as(ctx, 'ana', 'memory/taste/decide', { key: 'borders:off@cards', decision: 'delete' }); assert.deepEqual((await as(ctx, 'ana', 'memory/taste')).body.tendencies, []);
    assert.equal((await as(ctx, 'ana', 'memory/taste/decide', { key: 'nope', decision: 'confirm' })).status, 404);
  });

  test('a choice between variants, and a discard said "not my taste", tell taste; a discard alone says nothing', async () => {
    const ctx = withDb(); const look = { block: 'cards', class: 'flat', css: '.cards.flat .card { border: none; border-radius: 20px }', note: 'flat cards' };
    const doc = (cls) => `<body><header></header><main><div class="cards ${cls}"></div></main><footer></footer></body>`;
    const seed = async (p, sid) => { const t = { id: `tv_${sid}`, kind: 'designer', selector: 'main', label: 'Variants', createdAt: at(1), variants: { setId: sid },
      entries: ['bold', 'calm'].map((s, i) => ({ id: `e_${sid}${i}`, author: 'stardust', text: s, at: at(1), variant: { slug: s, path: `${p}/variants/set-1/${s}`, title: s, html: doc(s === 'bold' ? 'flat' : 'plain') } })) };
      await ctx.store.put(`threads:${pidOf(p)}:sp_ana1`, [t]);
      await ctx.store.put(`variants:${pidOf(p)}:sp_ana1`, [{ id: sid, threadId: t.id, at: at(1), variants: t.entries.map((e) => ({ ...e.variant, draft: true })), made: { looks: [look], blocks: [] } }]); };
    for (const [p, sid] of [['/attend', 'vs_a1'], ['/sponsors', 'vs_b1'], ['/agenda', 'vs_c1']]) { await seed(p, sid);
      const r = await as(ctx, 'ana', 'variants/written', { url: pageUrl(p), setId: sid, urls: { [`${p}/variants/set-1/bold`]: `https://main--demo--example.aem.page${p}/variants/set-1/bold` }, via: 'browser' }); assert.equal(r.status, 200); }
    const v = (await as(ctx, 'ana', 'memory/taste')).body.tendencies; assert.deepEqual(v.map((t) => [t.key, t.status, t.count]).sort(), [['borders:off@cards', 'proposed', 3], ['corners:rounder@cards', 'proposed', 3]]);
    // a discard alone: nothing; with "not my taste": a counterexample of its looks
    await seed('/news', 'vs_d1'); await as(ctx, 'ana', 'memory/taste/decide', { key: 'borders:off@cards', decision: 'confirm' });
    assert.equal((await as(ctx, 'ana', 'variants/remove', { url: pageUrl('/news'), setId: 'vs_d1', slug: 'bold' })).status, 200);
    assert.equal((await as(ctx, 'ana', 'memory/taste')).body.tendencies.find((t) => t.key === 'borders:off@cards').status, 'confirmed');
    assert.equal((await as(ctx, 'ana', 'variants/why', { url: pageUrl('/news'), setId: 'vs_d1', slug: 'calm', why: 'not-my-taste' })).status, 409, 'only a draft taken off the board');
    assert.equal((await as(ctx, 'ana', 'variants/why', { url: pageUrl('/news'), setId: 'vs_d1', slug: 'bold', why: 'not-my-taste' })).body.looks, 1);
    assert.equal((await as(ctx, 'ana', 'memory/taste')).body.tendencies.find((t) => t.key === 'borders:off@cards').status, 'weakened');
    assert.match((await as(ctx, 'ana', 'memory/recall', { url: pageUrl('/news'), about: 'bold' })).body.text, /discarded \(not my taste\)/);
  });

  test('a contradiction asked once, through the API; the answer keeps one and is not asked again', async () => {
    const ctx = withDb(); for (const p of ['/a1', '/a2', '/a3']) await edit(ctx, 'ana', p, ['Card: border width 1px → 0px']);
    await as(ctx, 'ana', 'memory/taste/decide', { key: 'borders:off@cards', decision: 'confirm' });
    for (const p of ['/b1', '/b2', '/b3']) await edit(ctx, 'ana', p, ['Card: border width 0px → 1px']);
    let v = (await as(ctx, 'ana', 'memory/taste')).body; assert.equal(v.questions.length, 1); assert.ok(!v.tendencies.some((t) => t.key === 'borders:on@cards'), 'the opposite waits for the answer');
    assert.equal((await as(ctx, 'ana', 'memory/taste/answer', { key: v.questions[0].key, pick: 'bogus' })).status, 400);
    v = (await as(ctx, 'ana', 'memory/taste/answer', { key: v.questions[0].key, pick: 'borders:on@cards' })).body; assert.deepEqual(v.questions, []);
    assert.deepEqual(v.tendencies.filter((t) => t.status === 'confirmed').map((t) => t.key), ['borders:on@cards']);
    assert.equal((await as(ctx, 'ana', 'memory/taste/answer', { key: 'taste:borders@cards', pick: 'neither' })).status, 404, 'asked once');
  });

  test('everything of hers: her preferences reworded and deleted, her taste exported, everything deleted', async () => {
    const ctx = withDb(); const mem = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: 'sp_ana1' });
    const r = recordOf({ action: 'variants', step: 'run', scope: { site: 'main--demo--example.aem.page', page: PID }, changes: [{ what: 'a', status: 'made' }], prefs: ['short headings', 'no sticky bars'] }); await mem.saveRecord(PID, r);
    await edit(ctx, 'ana', '/attend', ['Card: radius 2px → 12px']);
    assert.equal((await as(ctx, 'ana', 'memory/prefs/edit', { record: r.id, says: 'short headings', to: 'Short headings, five words at most' })).status, 200);
    assert.equal((await as(ctx, 'ana', 'memory/prefs/forget', { record: r.id, says: 'no sticky bars' })).status, 200);
    assert.equal((await as(ctx, 'ben', 'memory/prefs/forget', { record: r.id, says: 'Short headings, five words at most' })).status, 404, 'only her own');
    assert.deepEqual((await as(ctx, 'ana', 'memory/site')).body.mine.map((x) => x.says), ['Short headings, five words at most']);
    const all = (await as(ctx, 'ana', 'memory/mine')).body; assert.equal(all.taste.signals[0].trait, 'corners:rounder'); assert.ok(all.records.length >= 1);
    await as(ctx, 'ana', 'memory/forget', { all: true }); const after = (await as(ctx, 'ana', 'memory/mine')).body; assert.deepEqual([after.taste.signals, after.records], [[], []]);
  });

  test('a rule its pull request merged into DESIGN.md is said once: the design system says it, the brief leaves it out, the view marks it', async () => {
    const ctx = withDb(); const asked = []; ctx.ghFetch = async () => { asked.push(1); return Response.json({ permissions: { push: true } }); };
    await signedIn({ method: 'POST', route: 'memory/site/access', body: { url: URL_ATTEND, who: 'ana', space: 'sp_ana1' }, query: {}, ghToken: 'ghp_anaTOKEN000000000000000000000' }, ctx);
    const mem = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: 'sp_ana1' }); const rec = recordOf({ action: 'variants', step: 'run', scope: { site: 'main--demo--example.aem.page', page: PID }, changes: [{ what: 'a', status: 'made' }], prefs: ['no sticky bars on phones', 'short headings'] }); await mem.saveRecord(PID, rec);
    for (const says of ['no sticky bars on phones', 'short headings']) { const id = (await as(ctx, 'ana', 'memory/site/promote', { record: rec.id, says })).body.item.id;
      await as(ctx, 'ana', 'memory/site/rules', { ids: [id], branch: 'sl-design-rules', pr: 'https://github.com/example/demo/pull/9' }); }
    const md = "# Demo\n\n## Do's and Don'ts\n\n### Agreed in Stardust Live\n\n- no sticky bars on phones (2026-12-17)\n";
    assert.equal((await as(ctx, 'ana', 'design/upload', { files: { 'DESIGN.md': md } })).status, 200);
    const items = (await as(ctx, 'ben', 'memory/site')).body.items; assert.deepEqual(items.map((i) => [i.says, !!i.merged]).sort(), [['no sticky bars on phones', true], ['short headings', false]]);
    const b = (await as(ctx, 'ben', 'memory/brief', { action: 'variants' })).body.brief; assert.doesNotMatch(b, /no sticky bars on phones/); assert.match(b, /- short headings \(a rule of the design system: in DESIGN\.md once/);
  });
});

// ---------- a tuning by hand (proposal/tune sent with learn), as the new interface keeps it ----------
// a thread with Stardust's answer and its change on a page, in the person's space; the set is posted with the values the hand left
const tn = (property, from, value, more = {}) => ({ label: property, selector: '.hero h1', property, from, value, ...more });
async function answer(ctx, who, p, block = 'hero') { const t = seedThread({ id: `t_${p.replace(/\//g, '')}${++n}`, tuners: false }); t.block = block;
  const key = `threads:${pidOf(p)}:sp_${who}1`; await ctx.store.put(key, [...((await ctx.store.get(key)) || []), t]); return t; }
const STYLE = [{ op: 'style', css: '.hero h1 { font-size: 64px; }' }];
async function tune(ctx, who, p, t, tuners, more = {}) { const r = await as(ctx, who, 'proposal/tune', { url: pageUrl(p), threadId: t.id, entryId: 'e_star1', tuners, tuned: ['x'], ops: STYLE, learn: true, ...more }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r; }
const signalsOfPerson = async (ctx, who) => (await as(ctx, who, 'memory/mine')).body.taste.signals;
const traitsNow = async (ctx, who) => (await signalsOfPerson(ctx, who)).map((x) => x.trait).sort();

describe('a tuning kept with learn feeds taste, as an edit does', () => {
  test('the same traits as the same edit kept by edit/keep, in the same block, page and site', async () => {
    const a = withDb(), b = withDb(); await edit(a, 'ana', '/attend', ['Title: font weight 400 → 700, font size 16px → 24px, radius 4px → 12px, padding top 8px → 24px'], 'hero');
    const t = await answer(b, 'ana', '/attend'); await tune(b, 'ana', '/attend', t, [tn('font-weight', 400, 700), tn('font-size', 16, 24), tn('border-radius', 4, 12), tn('padding-top', 8, 24)]);
    const [ea, tb] = [await signalsOfPerson(a, 'ana'), await signalsOfPerson(b, 'ana')]; const see = (l) => l.map((x) => [x.trait, x.block, x.site, x.page, x.polarity, x.weight, x.source]).sort();
    assert.deepEqual(see(tb), see(ea)); assert.deepEqual(tb.map((x) => x.trait).sort(), ['corners:rounder', 'space:more', 'type:larger', 'weight:bolder']);
    assert.deepEqual(tb.map((x) => x.id).sort(), ['corners:rounder', 'space:more', 'type:larger', 'weight:bolder'].map((tr) => `edit:e_star1:${tr}`), 'the entry\'s id is the reference'); assert.equal(tb[0].block, 'hero'); assert.equal(tb[0].page, pidOf('/attend')); });
  test('each direction of each family the tuners can move', async () => {
    const cases = [[tn('font-weight', 700, 300), 'weight:lighter'], [tn('font-size', 24, 16), 'type:smaller'], [tn('border-top-left-radius', 12, 0), 'corners:squarer'], [tn('gap', 24, 8), 'space:less'], [tn('margin-bottom', 0, 16), 'space:more'], [tn('border-width', 1, 0), 'borders:off'], [tn('border-top-width', 0, 2), 'borders:on']];
    for (const [tuner, trait] of cases) { const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tuner]); assert.deepEqual(await traitsNow(ctx, 'ana'), [trait], tuner.property); } });
  test('without learn, none; learn must be true itself', async () => {
    for (const learn of [undefined, false, 'true', 1]) { const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700)], { learn }); assert.deepEqual(await signalsOfPerson(ctx, 'ana'), [], JSON.stringify(learn)); } });
  test('a value put back takes its signal back; the others stay', async () => {
    const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700), tn('font-size', 16, 24)]); assert.deepEqual(await traitsNow(ctx, 'ana'), ['type:larger', 'weight:bolder']);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 400), tn('font-size', 16, 24)]); assert.deepEqual(await traitsNow(ctx, 'ana'), ['type:larger']);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 400), tn('font-size', 16, 16)], { tuned: [] }); assert.deepEqual(await traitsNow(ctx, 'ana'), [], 'an empty list of traits still drops the old signals');
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 300)]); assert.deepEqual(await traitsNow(ctx, 'ana'), ['weight:lighter'], 'moved the other way: the other trait, alone'); });
  test('kept again with the same values: one signal for each trait, never two', async () => {
    const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); for (let i = 0; i < 3; i += 1) await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700), tn('font-weight', 400, 600, { selector: '.hero p' })]); assert.deepEqual(await traitsNow(ctx, 'ana'), ['weight:bolder']); });
  test('what says nothing: a tuner the page does not take, one with no start value, words, a picture, a colour, a property with no trait', async () => {
    const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend');
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700, { off: true }), tn('font-size', null, 24), tn('border-width', null, 0, { selector: '.hero a' }), tn('gap', 8, null), { kind: 'text', selector: '.hero h2', from: 'font size 16px', value: 'font size 24px' }, { kind: 'image', selector: '.hero img', from: './a.jpg', value: './b.jpg' }, tn('color', '#000', '#fff'), tn('opacity', 1, 0.5), tn('width', 200, 400)]);
    assert.deepEqual(await signalsOfPerson(ctx, 'ana'), []); });
  test('how far an outline stands off its part is no border: 4 to 0 does not say borders off, 0 to 4 not borders on', async () => {
    for (const [from, value] of [[4, 0], [0, 4]]) { const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tn('outline-offset', from, value)]); assert.deepEqual(await signalsOfPerson(ctx, 'ana'), [], `${from} to ${value}`); }
    // (an outline's width still says it, as a border's does)
    const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tn('outline-offset', 4, 0), tn('outline-width', 2, 0)]); assert.deepEqual(await traitsNow(ctx, 'ana'), ['borders:off']); });
  test('three pages make a tendency, as three edits do; another person has none', async () => {
    // (each answer has an id of its own, as the server gives them: the signal's id is built on it)
    const ctx = withDb(); for (const p of ['/b1', '/b2', '/b3']) { const t = seedThread({ id: `t_${p.slice(1)}`, tuners: false }); t.block = 'hero'; t.entries[1].id = `e_${p.slice(1)}`; await ctx.store.put(`threads:${pidOf(p)}:sp_ana1`, [t]);
      await tune(ctx, 'ana', p, t, [tn('font-weight', 400, 700)], { entryId: `e_${p.slice(1)}` }); }
    const v = (await as(ctx, 'ana', 'memory/taste')).body.tendencies; assert.deepEqual(v.map((x) => [x.key, x.status, x.count, x.pages]), [['weight:bolder@hero', 'proposed', 3, 3]]); assert.deepEqual(await signalsOfPerson(ctx, 'ben'), []); });
  test('the block is the thread\'s, else the change\'s reach, else none', async () => {
    const ctx = withDb(); const t = seedThread({ id: 't_reach1', tuners: false, reach: { level: 'block', block: 'cards' } }); await ctx.store.put(`threads:${pidOf('/attend')}:sp_ana1`, [t]);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700)]); assert.equal((await signalsOfPerson(ctx, 'ana'))[0].block, 'cards');
    const c2 = withDb(); const t2 = seedThread({ id: 't_none1', tuners: false }); await c2.store.put(`threads:${pidOf('/attend')}:sp_ana1`, [t2]); await tune(c2, 'ana', '/attend', t2, [tn('font-weight', 400, 700)]); assert.equal((await signalsOfPerson(c2, 'ana'))[0].block, null); });
  test('a set retired (an empty list) leaves what the hand taught', async () => {
    const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700)]); await tune(ctx, 'ana', '/attend', t, []); assert.deepEqual(await traitsNow(ctx, 'ana'), ['weight:bolder']); });
  test('a set that moved to a later answer keeps its signals under that answer only', async () => {
    const ctx = withDb(); const t = await answer(ctx, 'ana', '/attend'); await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700)]);
    // the tuner step moved the set to a tuners-only answer (tunes: the first answer's change), with the values it had
    const key = `threads:${pidOf('/attend')}:sp_ana1`; const list = await ctx.store.get(key); const first = list[0].entries.find((e) => e.id === 'e_star1');
    list[0].entries.push({ id: 'e_star2', author: 'stardust', text: 'Tune it below.', at: '2026-11-10T10:02:00.000Z', tuners: first.tuners, tunes: 'p_seed1' }); delete first.tuners; delete first.tuned; await ctx.store.put(key, list);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700), tn('font-size', 16, 24)], { entryId: 'e_star2' });
    assert.deepEqual((await signalsOfPerson(ctx, 'ana')).map((x) => x.id).sort(), ['edit:e_star2:type:larger', 'edit:e_star2:weight:bolder']);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 400), tn('font-size', 16, 16)], { entryId: 'e_star2', tuned: [] }); assert.deepEqual(await signalsOfPerson(ctx, 'ana'), [], 'put back: nothing left under either answer'); });
  test('an edit kept by edit/keep in the same thread keeps its own signals', async () => {
    const ctx = withDb(); const t = await edit(ctx, 'ana', '/attend', ['Card: border width 1px → 0px'], 'hero'); const key = `threads:${pidOf('/attend')}:sp_ana1`; const list = await ctx.store.get(key);
    list.find((x) => x.id === t.id).entries.find((e) => e.id === 'e_star1').proposal = { id: 'p_seed1', ops: STYLE, note: 'Done.' }; await ctx.store.put(key, list);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 700)]); assert.deepEqual(await traitsNow(ctx, 'ana'), ['borders:off', 'weight:bolder']);
    await tune(ctx, 'ana', '/attend', t, [tn('font-weight', 400, 400)], { tuned: [] }); assert.deepEqual(await traitsNow(ctx, 'ana'), ['borders:off']); });
});

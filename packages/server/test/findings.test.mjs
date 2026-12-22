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
// Findings and intents (findings.mjs): their shapes and checks, today's page data (an audiences skill's, the data view) converted one to
// one and written for the agent as before, kept in the memory's store (memorydb.mjs), and read by a variants run's brief and its card.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { findingOf, checkFindings, intentOf, checkIntent, cutFindings, findingId, intentId, findingsOfData, findingsText, findingsCard, audienceFindings } from '../src/findings.mjs';
import { dataView, signalsText } from '../src/signals.mjs';
import { audiencesOf } from '../src/skills.mjs';
import { engineHost } from '../src/handlers.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, quiet, THREADS_KEY, PID } from './helpers.mjs';

const F = (extra = {}) => ({ id: 'f_abc123', source: { kind: 'optel', id: 'www.example.com/', at: '2026-12-16' }, kind: 'friction', says: 'Visitors on phones tap the card\'s picture, not its link.',
  where: { page: '/', block: 'cards', part: 'picture' }, who: { label: 'First visit on a phone', share: 0.31 },
  numbers: [{ name: 'clicks that go nowhere', value: 0.41, of: 'the card\'s clicks', sampled: 812 }], strength: 'measured', measure: { kind: 'clicks-to', locate: { block: 'cards' }, target: 'the card\'s link', now: 0.59 }, ...extra });
const I = (extra = {}) => ({ id: 'i_abc123', says: 'Phone visitors reach the product from the cards.', reach: 'block', where: { page: '/', block: 'cards' }, rests: ['f_abc123'], source: 'proposed', status: 'proposed',
  goal: { measure: { kind: 'clicks-to', locate: { block: 'cards' }, target: 'the card\'s link' }, now: 0.59, aim: 'up' }, ...extra });

// the same fixtures as the data view's and the skills' tests
const dev = (views) => { const dict = []; const id = (s) => { let i = dict.indexOf(s); if (i < 0) { dict.push(s); i = dict.length - 1; } return i; };
  return { estViews: views.reduce((a, v) => a + v.w, 0), deviceShare: 0.5, dict, views: views.map((v) => ({ w: v.w, v: 1, a: id(v.from), b: v.saw.map(id), c: v.clicks.map(([s, t]) => [id(s), id(t), 0]) })) }; };
const PACK = { days: 30, byDevice: {
  mobile: dev([...Array(6)].map(() => ({ w: 100, from: 'earned:search:google', saw: ['.hero', '.cards'], clicks: [] })).concat([{ w: 100, from: 'earned:search:google', saw: ['.hero'], clicks: [['.hero .button', '/signup']] }])),
  desktop: dev([...Array(5)].map(() => ({ w: 100, from: 'earned:direct', saw: ['.hero', '.cards', '.footer'], clicks: [['.cards .card a', '/blog/x']] })).concat([{ w: 100, from: 'earned:direct', saw: ['.hero'], clicks: [] }])) } };
const VIEW = { ...dataView(PACK, { blocks: ['hero', 'cards'] }), source: { domain: 'www.example.com', path: '/attend', mapped: true } };
const SIZED = { skill: { id: 'homepage-cohorts', repo: 'owner/optel-skills', ref: 'ca9c36c' }, source: { domain: 'www.example.com', path: '/loans.html', start: '2026-11-15T00:00:00Z', end: '2026-12-15T00:00:00Z' },
  facts: { views: 163000, sampled: 1630, didNothing: 0.72, days: 30 },
  audiences: [{ id: 'campaign', label: 'Clicked an ad or campaign link', share: 0.78, views: 127100, sampled: 1271, didNothing: 0.84, goalRate: 0.02, goal: 'ask for a quote', experience: 'Prospect: answer & act', topClicks: [{ label: '/loans/refinance.html', share: 0.01 }] },
    { id: 'signed-in-before', label: 'Has signed in before', share: 0.012, sampled: 19, lowSample: true, modelled: true, firstVisitAssumed: true, didNothing: 0, topClicks: [{ label: 'online.example.com/', share: 0.89 }] }],
  flow: { nodes: ['from Mobile', 'Clicked an ad or campaign link'], links: [{ source: 'from Mobile', target: 'Clicked an ad or campaign link', value: 0.5 }] } };

describe('findings: one shape for every source', () => {
  test('a finding is checked and trimmed to its shape; its kind is open', () => {
    const f = findingOf({ ...F(), extra: 'dropped', kind: 'a-kind-of-its-own' }); assert.equal(f.kind, 'a-kind-of-its-own'); assert.equal(f.extra, undefined);
    assert.deepEqual(f.numbers, F().numbers); assert.deepEqual(f.measure, F().measure); assert.equal(f.who.share, 0.31);
    assert.match(findingOf({ ...F(), id: 'x1' }).error, /needs an id/); assert.match(findingOf({ ...F(), source: { kind: 'rumour' } }).error, /comes from one of: optel, skill/);
    assert.match(findingOf({ ...F(), says: '  ' }).error, /says what is observed/); assert.match(findingOf({ ...F(), strength: 'certain' }).error, /measured, estimated, reported, assumed/);
    assert.equal(findingOf({ ...F(), who: { share: 2, label: 'All' } }).who.share, null, 'a share is between 0 and 1');
    assert.equal(findingOf({ ...F(), measure: { kind: 'vibes' } }).measure, undefined, 'a measure Stardust does not know is left out');
  });
  test('the checks: every figure says what it counts and its sample; an assumed figure is the creator\'s own words', () => {
    assert.deepEqual(checkFindings([F()]), []);
    assert.match(checkFindings([F({ numbers: [{ name: 'clicks', value: 0.4 }] })]).join(), /"clicks" does not say what it counts/);
    assert.match(checkFindings([F({ numbers: [{ name: 'clicks', value: 0.4, of: 'clicks' }] })]).join(), /measured finding gives the sample/);
    assert.match(checkFindings([F({ strength: 'assumed' })]).join(), /only in the creator's own words/); assert.deepEqual(checkFindings([F({ strength: 'assumed', quote: '"about 40% of clicks miss"' })]), []);
    assert.match(checkFindings([F({ kind: 'audience', who: null })]).join(), /an audience says who it is/); assert.match(checkFindings([F(), F()]).join(), /the same id twice/);
    assert.match(checkFindings([{ id: 'f_zzzz1' }]).join(), /f_zzzz1: A finding comes from/);
  });
  test('ids come from what a finding is: the same data read again gives the same ids', () => {
    assert.equal(findingId('optel', 'a', 'b'), findingId('optel', 'a', 'b')); assert.notEqual(findingId('optel', 'a', 'b'), findingId('optel', 'a', 'c')); assert.match(findingId('x'), /^f_[a-z0-9]{4,}$/);
    assert.deepEqual(findingsOfData(VIEW).map((f) => f.id), findingsOfData(structuredClone(VIEW)).map((f) => f.id)); assert.match(intentId('x'), /^i_/);
  });
  test('the brief\'s cut: measured and large first, about a dozen ticked, the rest left out', () => {
    const list = [F({ id: 'f_aaaa1', strength: 'assumed', who: { label: 'a', share: 0.9 } }), F({ id: 'f_aaaa2', who: { label: 'b', share: 0.1 } }), F({ id: 'f_aaaa3', who: { label: 'c', share: 0.5 } }), F({ id: 'f_aaaa4', strength: 'reported' })];
    const { ticked, left } = cutFindings(list, { max: 2 }); assert.deepEqual(ticked.map((f) => f.id), ['f_aaaa3', 'f_aaaa2']); assert.deepEqual(left.map((f) => f.id), ['f_aaaa4', 'f_aaaa1']);
  });
});

describe('intents', () => {
  test('an intent is checked and trimmed to its shape', () => {
    const i = intentOf(I()); assert.equal(i.reach, 'block'); assert.deepEqual(i.goal.measure.locate, { block: 'cards' }); assert.equal(i.goal.aim, 'up');
    assert.match(intentOf({ ...I(), reach: 'universe' }).error, /reaches one of: element, page, block, design system/); assert.match(intentOf({ ...I(), status: 'maybe' }).error, /proposed, chosen, declined, done/);
    assert.match(intentOf({ ...I(), source: 'guess' }).error, /stated, proposed, memory/); assert.deepEqual(intentOf({ ...I(), rests: ['f_abc123', 'nope'] }).rests, ['f_abc123']);
  });
  test('the checks: it rests on findings that are there; a proposed one on at least one; its reach names where', () => {
    assert.deepEqual(checkIntent(I(), [F()]), []); assert.match(checkIntent(I(), []).join(), /rests on f_abc123, which is not among the findings/);
    assert.match(checkIntent(I({ rests: [] }), []).join(), /a proposed intent rests on at least one finding/); assert.deepEqual(checkIntent(I({ rests: [], source: 'stated', status: 'chosen' }), []), []);
    assert.match(checkIntent(I({ where: { page: '/' } }), [F()]).join(), /names the block/); assert.match(checkIntent(I({ reach: 'element' }), [F()]).join(), /names it/);
  });
});

describe('today\'s page data as findings', () => {
  test('the data view: the page\'s traffic, a finding per block, one per group worth a variant, the flow; written as before', () => {
    const fs = findingsOfData(VIEW); assert.deepEqual(fs.map((f) => f.kind), ['traffic', 'reach', 'reach', 'audience', 'audience', 'flow']); assert.deepEqual(checkFindings(fs), []);
    const g = fs.find((f) => f.kind === 'audience'); assert.deepEqual(g.who, { id: 'mobile|Google search', label: 'Phone visitors from Google search', share: 0.538, device: 'mobile', channel: 'Google search' });
    assert.equal(g.where.block, 'hero'); assert.equal(g.source.kind, 'optel'); assert.equal(g.strength, 'measured');
    assert.equal(findingsText(fs), signalsText(VIEW));
    const empty = { ...dataView({ days: 7, byDevice: {} }), source: { domain: 'www.example.com', path: '/' } }; assert.equal(findingsText(findingsOfData(empty)), signalsText(empty));
  });
  test('an audiences skill\'s result: the traffic, one finding per audience (an estimate when modelled), the flow; written as before', () => {
    const d = audiencesOf(SIZED); const fs = findingsOfData(d); assert.deepEqual(fs.map((f) => f.kind), ['traffic', 'audience', 'audience', 'flow']); assert.deepEqual(checkFindings(fs), []);
    assert.equal(fs[1].source.id, 'homepage-cohorts@ca9c36c'); assert.equal(fs[1].who.label, 'Clicked an ad or campaign link'); assert.equal(fs[2].strength, 'estimated');
    assert.deepEqual(fs[1].numbers.find((n) => n.name === 'reach its goal'), { name: 'reach its goal', value: 0.02, of: 'its views', target: 'ask for a quote' });
    assert.equal(findingsText(fs), signalsText(d));
    const bare = audiencesOf({ ...SIZED, skill: {}, facts: {}, source: {} }); assert.equal(findingsText(findingsOfData(bare)), signalsText(bare));
    assert.deepEqual(audienceFindings(null), []);
  });
  test('findings of other sources are written as what each says, how strongly, its quote', () => {
    const fs = [findingOf(F({ source: { kind: 'attachment', id: 'survey.csv' }, strength: 'reported', quote: '"I kept tapping the picture" (3 of 40 answers)' }))];
    assert.equal(findingsText(fs), 'From a file the creator attached (survey.csv):\n- Visitors on phones tap the card\'s picture, not its link. (reported) "I kept tapping the picture" (3 of 40 answers)');
    assert.deepEqual(findingsCard(fs), [{ id: 'f_abc123', kind: 'friction', says: 'Visitors on phones tap the card\'s picture, not its link.', strength: 'reported', who: 'First visit on a phone' }]);
  });
});

describe('findings in the memory\'s store, read by a run', () => {
  test('the audiences a browser sized are kept as findings, in place of the page\'s usage findings of before', async () => {
    const ctx = makeCtx({}); const r = await post(ctx, 'variants/audiences', { data: SIZED, space: 'sp_one' }); assert.equal(r.body.findings, 4);
    assert.equal((await ctx.store.get(`findings:${PID}:sp_one`)).length, 4);
    await post(ctx, 'variants/audiences', { data: { ...SIZED, audiences: SIZED.audiences.slice(0, 1) }, space: 'sp_one' }); assert.equal((await ctx.store.get(`findings:${PID}:sp_one`)).length, 3);
    // in the database: rows of the person's, a source's replacing its own
    const db = { ...makeCtx({}), db: nodeDb(':memory:') }; await post(db, 'variants/audiences', { data: SIZED, space: 'sp_one' }); await post(db, 'variants/audiences', { data: SIZED, space: 'sp_one' });
    assert.equal((await db.db.prepare('SELECT COUNT(*) AS n FROM findings WHERE owner = ? AND page = ?').bind('s:sp_one', PID).first()).n, 4);
    db.space = 'sp_one'; db.user = { via: 'anonymous' }; db.memory = null; assert.deepEqual((await memoryFor(db).findings(PID)).map((f) => f.kind), ['traffic', 'audience', 'audience', 'flow']);
  });

  const run = async (ctx) => { const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {}; let set = null;
    await quiet(async () => { const res = await post(ctx, 'variants/make', { followUp: 'One variant per audience.', n: 2, space: 'sp_one', plain: '<div>\n<h1>Come along</h1>\n<p>Join us for the day, with friends.</p>\n</div>' }); for await (const ev of res.stream) if (ev.type === 'set') set = ev.set; });
    return { call: calls[0], set }; };
  test('a run\'s brief reads the page\'s findings; its set keeps them for the card, with the creator\'s request as its intent', async () => {
    const ctx = { ...makeCtx({ seed: { [`${THREADS_KEY}:sp_one`]: [] } }), db: nodeDb(':memory:') }; await post(ctx, 'variants/audiences', { data: SIZED, space: 'sp_one' });
    const { call, set } = await run(ctx); const fs = findingsOfData(audiencesOf(SIZED));
    assert.deepEqual(call.doc.findings, fs.map((f) => f.id)); for (const f of fs) assert.ok(call.input.includes(`- ${f.id} (${f.kind}, ${f.strength}`), `${f.id} with its id to cite`); assert.doesNotMatch(call.input, /The findings it rests on: none/);
    assert.deepEqual(set.findings, findingsCard(fs)); assert.equal(set.intent.says, 'One variant per audience.'); assert.match(set.intent.id, /^i_/);
    const row = await ctx.db.prepare('SELECT owner, page, status, source, data FROM intents').first(); assert.deepEqual({ ...row, data: undefined }, { owner: 's:sp_one', page: PID, status: 'chosen', source: 'stated', data: undefined });
    assert.deepEqual(JSON.parse(row.data).rests, fs.map((f) => f.id));
  });
  test('a page whose data was read before findings were kept: converted when the run starts; none: the run says so', async () => {
    const ctx = makeCtx({ seed: { [`${THREADS_KEY}:sp_one`]: [], [`variantsdata:${PID}:sp_one`]: VIEW } }); const { call, set } = await run(ctx);
    assert.equal(call.doc.findings.length, 6); assert.match(call.input, /hero: 100% of views saw it, 8% clicked in it/); assert.equal(set.findings.length, 6); assert.equal(set.data.facts.views, VIEW.facts.views);
    const none = await run(makeCtx({ seed: { [`${THREADS_KEY}:sp_one`]: [] } })); assert.deepEqual(none.call.doc.findings, []); assert.match(none.call.input, /The findings it rests on: none \(there is no usage data or evidence for this page\)/); assert.deepEqual(none.set.findings, []);
  });
});

// what a reading suggests to do about a finding (a file read at the site's reach may give it: define.mjs siteActionsOf)
test('a finding may say what to do about it (fix), 200 characters; one without is exactly what it was', () => {
  const base = { id: 'f_fix00001', source: { kind: 'audit', id: 'audit.pdf', at: '2026-12-22' }, kind: 'accessibility', says: 'Links read at 3.2:1 on the background', where: { site: 'example/demo', part: 'link colour' }, strength: 'reported' };
  assert.equal(findingOf({ ...base, fix: `Make the link colour readable ${'x'.repeat(300)}` }).fix.length, 200); assert.equal(findingOf({ ...base, fix: 'Make the link colour readable' }).fix, 'Make the link colour readable');
  assert.equal('fix' in findingOf(base), false); assert.equal('fix' in findingOf({ ...base, fix: '   ' }), false); assert.deepEqual(findingOf(base).where, { site: 'example/demo', part: 'link colour' }, 'a site with no page is a place'); });


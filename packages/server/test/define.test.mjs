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
// The define stage (define.mjs): opportunities from a page's findings, grouped by where and for whom, ranked by size times strength and
// by earlier outcomes; shown when asked for or when data comes with no intent (act or ask); chosen ones become intents and go to the output
// act or ask would pick, dropped ones declined intents with why, never proposed again; the findings a run rests on, ticked by the creator.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { opportunitiesOf, decideOf, opportunityId } from '../src/define.mjs';
import { readInput, decide } from '../src/intake.mjs';
import { cutForBrief } from '../src/designer.mjs';
import { engineHost } from '../src/handlers.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, quiet, THREADS_KEY, PID } from './helpers.mjs';

const src = { kind: 'optel', id: 'optel-friction' };
const F = {
  traffic: { id: 'f_traffic01', source: { kind: 'optel', id: 'p' }, kind: 'traffic', says: '1300 views', strength: 'measured', numbers: [{ name: 'views', value: 1300, of: 'the page', sampled: 400 }] },
  dead: { id: 'f_deadclik1', source: src, kind: 'friction', where: { block: 'cards', part: 'image' }, says: 'Visitors click the cards\' pictures and nothing happens: 60% of the cards block\'s clicks go nowhere there.', strength: 'measured',
    measure: { kind: 'nowhere', locate: { block: 'cards', part: 'image' }, target: 'the cards\' pictures', now: 0.6, sampled: 120 } },
  phones: { id: 'f_phonetap1', source: src, kind: 'friction', where: { block: 'hero' }, who: { label: 'Visitors on phones', device: 'mobile' }, says: 'On phones the hero\'s button is clicked by 2% of views, on desktops by 9%.', strength: 'measured',
    measure: { kind: 'clicks-to', locate: { block: 'hero' }, target: 'the hero\'s button', device: 'mobile', now: 0.02, sampled: 40 } },
  members: { id: 'f_audience1', source: { kind: 'skill', id: 's' }, kind: 'audience', says: 'Members: 30% of views; 2% reach its goal (sign in)', strength: 'estimated', who: { label: 'Members', share: 0.3 } },
  survey: { id: 'f_survey001', source: { kind: 'attachment', id: 'survey.csv' }, kind: 'sentiment', where: { block: 'cards' }, says: 'Members cannot find the rates.', strength: 'reported' },
  better: { id: 'f_outcome01', source: { kind: 'outcome', id: 'pr_x' }, kind: 'outcome', where: { block: 'hero' }, says: 'The hero change: better', strength: 'measured', measure: { kind: 'clicks-to', locate: { block: 'hero' } }, about: { verdict: 'better' } },
};

describe('the define stage: opportunities from findings', () => {
  test('grouped by where (a block, else the page) and for whom; each with its findings, strength, baseline, size and reach; traffic is context', () => {
    const ops = opportunitiesOf(Object.values(F).filter((f) => f.kind !== 'outcome'), { pid: PID, page: '/attend' });
    assert.deepEqual(ops.map((o) => [o.where.block || 'page', o.who?.label || 'everyone']).sort(), [['cards', 'everyone'], ['hero', 'Visitors on phones'], ['page', 'Members']].sort());
    const cards = ops.find((o) => o.where.block === 'cards'); assert.deepEqual(cards.findings.map((f) => f.id), ['f_deadclik1', 'f_survey001'], 'its findings, the strongest first'); assert.equal(cards.strength, 'measured');
    assert.match(cards.says, /^Clicks in the cards block reach where visitors meant to go, instead of going nowhere/); assert.equal(cards.baseline.now, 0.6); assert.match(cards.baseline.label, /the cards block's clicks that go nowhere/);
    assert.equal(cards.size.visits, 0.3, 'its sample over the page\'s'); assert.equal(cards.size.views, 390); assert.equal(cards.size.pages, 1); assert.equal(cards.reach, 'page');
    assert.equal(ops.find((o) => o.who?.label === 'Members').size.visits, 0.3); assert.ok(ops.every((o) => o.id === opportunityId(PID, o.where.block, o.who?.label))); });
  test('ranked by size times strength (decision 14), weighted by what earlier changes did (outcomes)', () => {
    const fs = [F.traffic, F.dead, F.phones, F.members];
    const plain = opportunitiesOf(fs, { pid: PID }); assert.deepEqual(plain.map((o) => o.where.block || o.who.label), ['cards', 'Members', 'hero']);
    assert.ok(plain[0].score >= plain[1].score); assert.deepEqual(plain.map((o) => o.rank), [1, 2, 3]);
    // an earlier change on the hero's clicks came out better: the hero weighs more
    const weighed = opportunitiesOf(fs, { pid: PID, outcomes: [F.better] }); assert.ok(weighed.findIndex((o) => o.where.block === 'hero') <= plain.findIndex((o) => o.where.block === 'hero')); });
  test('one declined before is not proposed again; one chosen is marked', () => {
    const intents = [{ id: opportunityId(PID, 'cards', ''), status: 'declined' }, { id: opportunityId(PID, 'hero', 'Visitors on phones'), status: 'chosen' }];
    const ops = opportunitiesOf([F.dead, F.phones], { pid: PID, intents }); assert.deepEqual(ops.map((o) => [o.where.block, !!o.chosen]), [['hero', true]]); });
  test('what follows a choice: one intent a changed page; several, variants (one for each); none, nothing', () => {
    assert.deepEqual(decideOf([{ id: 'i_aaaa1111', says: 'Calmer hero.', rests: ['f_x0000001'] }]), { output: 'changed-page', text: 'Calmer hero.', intents: ['i_aaaa1111'], findings: ['f_x0000001'] });
    const v = decideOf([{ id: 'i_aaaa1111', says: 'A', rests: ['f_1aaaaaaa'] }, { id: 'i_bbbb2222', says: 'B', rests: ['f_2bbbbbbb'] }]); assert.equal(v.output, 'variants'); assert.equal(v.n, 2); assert.match(v.text, /1\. A\n2\. B$/);
    assert.equal(decideOf([]), null); });
});

describe('the define stage: when it shows (act or ask)', () => {
  const TABLE = [['What should I improve here?', 'define'], ['what could be better on this page?', 'define'], ['Where are we losing visitors?', 'define'], ['Suggest some improvements', 'define'],
    ['54% of visitors leave without a click. Members say they cannot find the rates.', 'define'], ['Make the hero calmer', 'changed-page'], ['Why do people leave?', 'answer'], ['Make 3 variants for members', 'variants']];
  for (const [text, out] of TABLE) test(`"${text}" → ${out}`, () => assert.equal(decide(readInput({ text }), { where: 'page' }).act.output, out));
  test('never in front of a clear request; never on a block\'s board or in a comment', () => {
    assert.equal(decide(readInput({ text: 'What should I improve here?' }), { where: 'comment', selected: { kind: 'element' } }).act.output, 'answer');
    assert.equal(decide(readInput({ text: 'What should I improve here?' }), { where: 'board-block' }).act.output, 'answer'); });
  test('a file of evidence with no words is data with no intent: the define stage', () => assert.equal(decide(readInput({ text: '', refs: [{ id: 'r1', as: 'evidence' }] }), { where: 'board-page' }).act.output, 'define'));
});

describe('the define stage: the findings a run rests on, ticked', () => {
  test('about a dozen ticked by default; the creator\'s ticks are exactly what a run rests on', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `f_t${String(i).padStart(7, '0')}`, strength: 'measured', who: { share: i / 100 } }));
    assert.equal(cutForBrief(many).ticked.length, 12); const only = cutForBrief(many, { only: ['f_t0000000', 'f_t0000001'] }); assert.deepEqual(only.ticked.map((f) => f.id), ['f_t0000000', 'f_t0000001']); assert.equal(only.left.length, 13); });
});

describe('the define stage, through the server', () => {
  const seeded = async () => { const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [] } }), db: nodeDb(':memory:') }; await post(ctx, 'findings/keep', { from: 'friction', findings: [F.dead, F.phones] }); return ctx; };
  test('define/opportunities: ranked, with the findings ticked and left; define/decide: chosen intents kept and recorded, the dropped declined with why, then never proposed again', async () => {
    const ctx = await seeded(); const r = (await post(ctx, 'define/opportunities', {})).body;
    assert.equal(r.opportunities.length, 2); assert.deepEqual(r.findings.ticked.map((f) => f.id).sort(), ['f_deadclik1', 'f_phonetap1']);
    const [first, second] = r.opportunities;
    const d = (await post(ctx, 'define/decide', { chosen: [{ id: first.id, says: 'The cards\' pictures take visitors to the product, in my words.', findings: first.findings.map((f) => f.id) }], dropped: [{ id: second.id, says: second.says, findings: second.findings.map((f) => f.id), why: 'the hero is being redone' }] })).body;
    assert.deepEqual(d.act, { output: 'changed-page', text: 'The cards\' pictures take visitors to the product, in my words.', intents: [first.id], findings: first.findings.map((f) => f.id) });
    const intents = await memoryFor({ ...ctx, memory: null }).intents(PID); const chosen = intents.find((i) => i.id === first.id); const declined = intents.find((i) => i.id === second.id);
    assert.equal(chosen.status, 'chosen'); assert.equal(chosen.source, 'proposed'); assert.equal(chosen.goal.measure.kind, 'nowhere', 'its goal: the measure of its findings (a probe follows)'); assert.equal(declined.status, 'declined');
    const recs = (await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: [PID] })).filter((x) => x.action === 'intent');
    assert.deepEqual(recs.map((x) => [x.step, x.why || null]).sort(), [['chosen', null], ['declined', 'the hero is being redone']]);
    const again = (await post(ctx, 'define/opportunities', {})).body; assert.deepEqual(again.opportunities.map((o) => [o.id, !!o.chosen]), [[first.id, true]]); assert.equal(again.declined, 1);
    assert.match((await post(ctx, 'memory/brief', { action: 'variants' })).body.brief, /Intents they declined \(not to be proposed again\):\n- .*\(why: the hero is being redone\)/); });
  test('merged opportunities are one intent of their own; several chosen go to variants', async () => {
    const ctx = await seeded(); const [a, b] = (await post(ctx, 'define/opportunities', {})).body.opportunities;
    const m = (await post(ctx, 'define/decide', { chosen: [{ id: a.id, from: [a.id, b.id], says: 'Both: pictures that link, a reachable button.', findings: [...a.findings, ...b.findings].map((f) => f.id) }] })).body;
    assert.equal(m.act.output, 'changed-page'); assert.notEqual(m.act.intents[0], a.id); assert.equal(m.act.findings.length, 2);
    const v = (await post(ctx, 'define/decide', { chosen: [{ id: a.id, says: 'A', findings: [a.findings[0].id] }, { id: b.id, says: 'B', findings: [b.findings[0].id] }] })).body; assert.equal(v.act.output, 'variants'); assert.equal(v.act.n, 2); });
  test('a run from a chosen intent: it is the run\'s intent, and its findings are the creator\'s ticks', async () => {
    const ctx = await seeded(); const [a] = (await post(ctx, 'define/opportunities', {})).body.opportunities;
    const d = (await post(ctx, 'define/decide', { chosen: [{ id: a.id, says: 'Pictures that link.', findings: a.findings.map((f) => f.id) }] })).body;
    const host = engineHost(ctx.store, {}, { db: ctx.db }); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'x', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: d.act.text, output: 'changed-page', intents: d.act.intents, only: d.act.findings, n: 1, plain: '<div>\n<h1>Come along</h1>\n<p>Join us for the day, with friends.</p>\n</div>' }); for await (const _ of r.stream); await r.job; });
    const input = calls[0].input[0]?.text || calls[0].input; assert.match(input, new RegExp(`^The intent \\(${a.id}, chosen by the creator from what the findings show\\):\\nPictures that link\\.`));
    assert.match(input, /The findings it rests on, each with its id to cite \(1 of 2/); assert.doesNotMatch(input.split('Left out')[0], /f_phonetap1/); });
});

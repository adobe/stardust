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
// Measures (measures.mjs, outcomes.mjs): a probe per intent with a goal, its baseline from the findings; each kind read on fixed Optel
// bundles (the same number a finding gave, read again the same way); a block's probe summed over the pages that use it; the outcome as a
// finding and as a record in the memory; the routes, and the probes a variants run leaves on its variants.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { probeOf, probesFor, goalOf, countProbe, readProbe, sumCounts, valueOf, outcomeOf, outcomeFinding, probeLabel, probeChecked, changedBlocks, rankByOutcomes, countChecked, probeCard } from '../src/measures.mjs';
import { frictionOf, frictionFindings } from '../src/friction.mjs';
import { checkFindings, findingOf, findingsText, dataViewFindings } from '../src/findings.mjs';
import { dataView } from '../src/signals.mjs';
import { packOf } from '../src/optel-pack.mjs';
import { rememberOutcome, outcomeRecords, loadProbes, probesKey } from '../src/outcomes.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { fold, recallText } from '../src/records.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, post, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const T = '2026-12-01T10:00:00.000Z'; const T2 = '2026-12-12T10:00:00.000Z';
let n = 0;
const view = (clicks, { ua = 'desktop:mac', w = 100, saw = [], time = T, url = 'https://www.example.com/' } = {}) => ({ id: `b${n += 1}`, url, time, timeSlot: time, userAgent: ua, weight: w,
  events: [{ checkpoint: 'enter' }, ...saw.map((s) => ({ checkpoint: 'viewblock', source: s })), ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
const times = (k, f) => [...Array(k)].map(f);
const PAGE = { domain: 'www.example.com', path: '/' };
// a page: the cards' pictures go nowhere (20 views), their links work; phones tap the cards' body; the hero's link is a desktop thing;
// 30 phone views do nothing; consent and the header are clicked a lot; bots are no views
const BUNDLES = [
  ...times(20, () => view([['.cards .cards-card-image img'], ['.cards a', 'https://www.example.com/a'], ['dialog button#onetrust-accept-btn-handler'], ['header a.nav-link', 'https://www.example.com/b']], { saw: ['.hero', '.cards'] })),
  ...times(20, () => view([['.hero a', 'https://www.example.com/start']], { ua: 'desktop:windows', saw: ['.hero'] })),
  ...times(20, () => view([['.cards .cards-card-body'], ['.cards a', 'https://www.example.com/a']], { ua: 'mobile:ios', saw: ['.hero', '.cards'] })),
  ...times(30, () => view([], { ua: 'mobile:android', saw: ['.hero'] })),
  ...times(5, () => view([['.cards .cards-card-image img']], { ua: 'bot:crawler' })),
];
const findings = () => frictionFindings(frictionOf(BUNDLES, { page: PAGE, days: 30 }), { at: '2026-12-01' });
const INTENT = { id: 'i_cards001', says: 'Visitors find what they came for without hunting for the link.', reach: 'page', where: { page: '/' }, source: 'stated', status: 'chosen' };

describe('probes: one per intent with a goal, its baseline from the findings', () => {
  test('an intent\'s own goal makes the probe; the finding with the same measure gives its number today and its sample', () => {
    const fs = findings(); const pic = fs.find((f) => f.measure?.kind === 'nowhere' && /image/.test(f.where.selector));
    const p = probeOf({ measure: { kind: 'nowhere', locate: pic.measure.locate, target: pic.measure.target } }, { intent: INTENT, version: { kind: 'variant', id: '/variants/set-1/a' }, findings: fs, at: T });
    assert.match(p.id, /^pr_/); assert.equal(p.now, pic.measure.now); assert.equal(p.sampled, pic.measure.sampled); assert.equal(p.aim, 'down', 'fewer clicks that go nowhere'); assert.equal(p.finding, pic.id); assert.equal(p.intent, INTENT.id);
    assert.equal(p.label, 'the cards block\'s clicks that go nowhere (its picture)'); assert.deepEqual(p.version, { kind: 'variant', id: '/variants/set-1/a' });
    assert.equal(probeOf({ measure: { kind: 'nowhere', locate: pic.measure.locate } }, { intent: INTENT, version: { kind: 'variant', id: '/variants/set-1/a' }, findings: fs }).id, p.id, 'the same probe, the same id');
    assert.equal(probeOf({ measure: { kind: 'none' } }, {}), null); assert.equal(probeOf({ measure: { kind: 'reach', locate: { block: 'Not A Block' } } }, {}), null);
    assert.deepEqual(probeChecked(JSON.parse(JSON.stringify(p))), p, 'kept and read back as it was'); assert.equal(probeChecked({ id: 'nope', kind: 'reach' }), null); });
  test('without a goal of its own: the measure of a finding about a block the version changed or the request names, friction first; else none', () => {
    const fs = findings(); const g = goalOf(INTENT, fs, { blocks: ['cards'] }); assert.equal(g.measure.kind, 'nowhere'); assert.equal(g.measure.locate.block, 'cards'); assert.ok(g.from);
    assert.equal(goalOf({ ...INTENT, says: 'Make the cards easier to use.' }, fs, {}).measure.locate.block, 'cards', 'named in the request');
    assert.equal(goalOf(INTENT, fs, { blocks: ['footer'] }), null, 'nothing it touched'); assert.equal(goalOf({ ...INTENT, rests: ['f_other00'] }, fs, { blocks: ['cards'] }), null, 'only the findings it rests on');
    const own = { measure: { kind: 'reach', locate: { block: 'hero' } }, now: 0.5, aim: 'up' }; assert.equal(goalOf({ ...INTENT, goal: own }, fs, { blocks: ['cards'] }), own);
    const ps = probesFor({ intents: [INTENT, { ...INTENT, id: 'i_other001' }], findings: fs, version: { kind: 'variant', id: '/v' }, blocks: ['cards'] }); assert.equal(ps.length, 2); assert.notEqual(ps[0].id, ps[1].id); });
  test('the blocks a variant changed: in its changed sections, its looks and its new blocks', () => {
    const html = '<html><body><main><div><div class="hero"><div><div>A</div></div></div></div><div><div class="cards hub"><div><div>B</div></div></div><div class="section-metadata"><div>x</div></div></div></main></body></html>';
    assert.deepEqual(changedBlocks({ html, changed: [false, true] }), ['cards']); assert.deepEqual(changedBlocks({ html, changed: [true, false], looks: [{ block: 'teaser', class: 'x' }], blocks: ['made-one'] }).sort(), ['hero', 'made-one', 'teaser']); });
});

describe('each kind read on fixed bundles', () => {
  const p = (m) => probeOf({ measure: m }, { intent: INTENT, version: { kind: 'page', id: '/' } });
  test('nowhere and clicks-to read again give the numbers friction gave: one definition for the baseline and the outcome', () => {
    const fs = findings(); for (const f of fs.filter((x) => x.measure?.now != null)) { const r = readProbe(BUNDLES, p(f.measure)); assert.equal(+r.value.toFixed(3), f.measure.now, f.says); assert.equal(r.sampled, f.measure.sampled, `${f.says}: its sample`); } });
  test('nowhere: the share of the block\'s clicks that go nowhere; at a part, that part\'s', () => {
    const all = readProbe(BUNDLES, p({ kind: 'nowhere', locate: { block: 'cards' } })); assert.equal(all.value, +(40 / 80).toFixed(4)); assert.equal(all.sampled, 40, 'views that click in the block');
    const pic = readProbe(BUNDLES, p({ kind: 'nowhere', locate: { block: 'cards', selector: '.cards .cards-card-image img' } })); assert.equal(pic.value, 0.25); });
  test('clicks-to: the share that reaches a link or button, a destination, a part, on one device', () => {
    assert.equal(readProbe(BUNDLES, p({ kind: 'clicks-to', locate: { block: 'cards' } })).value, 0.5);
    assert.equal(readProbe(BUNDLES, p({ kind: 'clicks-to', locate: { block: 'cards' }, to: '/a' })).value, 0.5); assert.equal(readProbe(BUNDLES, p({ kind: 'clicks-to', locate: { block: 'cards' }, to: '/elsewhere' })).value, 0);
    const phones = readProbe(BUNDLES, p({ kind: 'clicks-to', locate: { block: 'cards' }, device: 'mobile' })); assert.equal(phones.value, 0.5); assert.equal(phones.sampled, 20);
    assert.equal(readProbe(BUNDLES, p({ kind: 'clicks-to', locate: { block: 'hero' }, device: 'mobile' })).value, null, 'no click there on phones: nothing to say'); });
  test('reach (and fold, keep): the share of views that see the block, as the data view counts it; after: the block it clears the way to', () => {
    const r = readProbe(BUNDLES, p({ kind: 'reach', locate: { block: 'cards' } })); assert.equal(r.value, +(4000 / 9000).toFixed(4)); assert.equal(r.sampled, 90, 'bots are no views');
    const view = dataView(packOf(BUNDLES.filter((b) => !/^bot/.test(b.userAgent)), { domain: PAGE.domain, path: '/', days: 30 })); assert.equal(view.sections.find((x) => x.block === 'cards').saw, Math.round(r.value * 100) / 100, 'the data view\'s figure');
    const reachF = dataViewFindings({ ...view, source: { domain: PAGE.domain, path: '/' } }).find((f) => f.kind === 'reach' && f.where.block === 'cards'); assert.equal(reachF.measure.kind, 'reach'); assert.equal(reachF.measure.now, view.sections.find((x) => x.block === 'cards').saw);
    assert.equal(readProbe(BUNDLES, p({ kind: 'fold', locate: { block: 'cards' } })).value, r.value); assert.equal(readProbe(BUNDLES, p({ kind: 'keep', locate: { block: 'hero' } })).value, 1);
    assert.equal(readProbe(BUNDLES, p({ kind: 'after', locate: { block: 'hero' }, below: { block: 'cards' } })).value, r.value);
    assert.match(readProbe(BUNDLES, p({ kind: 'reach', locate: { text: 'Spring offers' } })).why, /checked on the drawn page/, 'words: not in the visits'); });
  test('a time window: only the views since the version went live', () => {
    const later = [...BUNDLES, ...times(10, () => view([['.cards .cards-card-image a', 'https://www.example.com/a']], { time: T2, saw: ['.cards'] }))];
    const since = readProbe(later, p({ kind: 'nowhere', locate: { block: 'cards' } }), { since: '2026-12-10' }); assert.equal(since.value, 0); assert.equal(since.sampled, 10); });
  test('a block\'s probe summed over the pages that use it: counts added, then one share (not an average of shares)', () => {
    const other = times(10, () => view([['.cards .cards-card-image img'], ['.cards .cards-card-image img'], ['.cards .cards-card-image img'], ['.cards a', 'https://www.example.com/x']], { url: 'https://www.example.com/news' }));
    const probe = p({ kind: 'nowhere', locate: { block: 'cards' } }); const r = readProbe([...BUNDLES, ...other, view([['.cards .x']], { url: 'https://www.example.com/elsewhere' })], probe, { paths: ['/', '/news'] });
    const a = countProbe(BUNDLES, probe); const b = countProbe(other, probe); assert.deepEqual({ hits: r.hits, of: r.of }, { hits: a.hits + b.hits, of: a.of + b.of });
    assert.equal(r.value, valueOf(sumCounts([a, b]))); assert.notEqual(r.value, +((valueOf(a) + valueOf(b)) / 2).toFixed(4)); assert.deepEqual(r.pages.map((x) => x.path), ['/', '/news'], 'a page off the list is not counted'); });
});

describe('the outcome', () => {
  const probe = () => probeOf({ measure: { kind: 'nowhere', locate: { block: 'cards' } }, now: 0.5 }, { intent: INTENT, version: { kind: 'variant', id: '/variants/set-1/a', url: 'https://main--demo--example.aem.page/variants/set-1/a', change: 'the whole card links to its page' }, findings: [] });
  test('better, worse, the same, too few views, or the first number', () => {
    const p = { ...probe(), sampled: 400 };
    assert.equal(outcomeOf(p, { hits: 100, of: 1000, sampled: 400 }).verdict, 'better', 'fewer go nowhere'); assert.equal(outcomeOf(p, { hits: 100, of: 1000, sampled: 400 }).sure, true);
    assert.equal(outcomeOf(p, { hits: 700, of: 1000, sampled: 400 }).verdict, 'worse'); assert.equal(outcomeOf(p, { hits: 505, of: 1000, sampled: 400 }).verdict, 'same');
    assert.equal(outcomeOf(p, { hits: 1, of: 10, sampled: 3 }).verdict, 'too-few'); assert.equal(outcomeOf({ ...p, now: null }, { hits: 30, of: 100, sampled: 40 }).verdict, 'baseline');
    assert.equal(outcomeOf(p, { hits: 0, of: 0, sampled: 0, why: 'words' }).verdict, 'unread'); });
  test('as a finding: kind outcome, from an outcome, about the intent, the version and the change; every figure with its sample', () => {
    const p = { ...probe(), sampled: 400 }; const o = outcomeOf(p, { hits: 120, of: 1000, sampled: 300 }); const f = outcomeFinding(p, o, { at: T2, since: '2026-12-05', days: 7, site: 'www.example.com', page: '/' });
    assert.equal(f.kind, 'outcome'); assert.equal(f.source.kind, 'outcome'); assert.equal(f.source.id, p.id); assert.equal(f.source.start, '2026-12-05'); assert.equal(f.strength, 'measured');
    assert.deepEqual(f.about, { intent: INTENT.id, version: 'https://main--demo--example.aem.page/variants/set-1/a', change: 'the whole card links to its page', probe: p.id, verdict: 'better' });
    assert.equal(f.says, 'Since 2026-12-05, 12% of the cards block\'s clicks that go nowhere, from 50% before (300 sampled views): better, a difference that holds.');
    assert.equal(f.where.block, 'cards'); assert.equal(f.measure.now, 0.12); assert.deepEqual(checkFindings([f]), []); assert.deepEqual(findingOf(f), f, 'it holds its shape');
    assert.equal(findingsText([f]), `From what a saved change did (7 days):\n- ${f.says}`, 'the brief reads it under its own heading');
    assert.equal(outcomeFinding(p, { verdict: 'too-few' }), null); });
  test('outcomes rank what comes next: an opportunity on a measure that worked before goes up, one that did not goes down', () => {
    const p = probe(); const worked = outcomeFinding(p, { verdict: 'better', before: 0.5, after: 0.2, sampled: 100 }, {}); const failed = outcomeFinding({ ...p, id: 'pr_other0001', locate: { block: 'hero' }, label: 'the hero block\'s clicks that go nowhere' }, { verdict: 'worse', before: 0.2, after: 0.4, sampled: 100 }, {});
    const hero = { id: 'f_hero0001', kind: 'friction', strength: 'measured', measure: { kind: 'nowhere', locate: { block: 'hero' }, now: 0.3 } }; const cards = { id: 'f_cards001', kind: 'friction', strength: 'measured', measure: { kind: 'nowhere', locate: { block: 'cards' }, now: 0.25 } };
    assert.deepEqual(rankByOutcomes([hero, cards]).map((x) => x.id), ['f_hero0001', 'f_cards001'], 'by size alone'); assert.deepEqual(rankByOutcomes([hero, cards], [worked, failed]).map((x) => x.id), ['f_cards001', 'f_hero0001']); });
  test('in the memory: the finding (replacing the probe\'s earlier one) and the record of the change it measures, with a database and without', async () => {
    const p = { ...probe(), sampled: 400 }; const url = URL_ATTEND;
    for (const ctx of [{ ...makeCtx(), space: 'sp_one' }, { ...makeCtx(), space: 'sp_one', db: nodeDb(':memory:') }]) {
      await rememberOutcome(ctx, { pid: PID, url, probe: p, outcome: outcomeOf(p, { hits: 300, of: 1000, sampled: 300 }), since: '2026-12-05', at: '2026-12-11T10:00:00.000Z' });
      await rememberOutcome(ctx, { pid: PID, url, probe: p, outcome: outcomeOf(p, { hits: 100, of: 1000, sampled: 300 }), since: '2026-12-05', at: T2 });
      const fs = (await memoryFor(ctx).findings(PID)).filter((f) => f.kind === 'outcome'); assert.equal(fs.length, 1, 'one per probe'); assert.equal(fs[0].measure.now, 0.1);
      // the records of every action (records.mjs): history, one per read, the newest first
      const recs = await outcomeRecords(ctx, PID, url); assert.equal(recs.length, 2); const r = recs[0]; assert.equal(r.action, 'outcome'); assert.equal(r.intent, INTENT.id); assert.deepEqual(r.findings, [fs[0].id]);
      assert.deepEqual(r.changes[0].outcome, { probe: p.id, measure: p.label, before: 0.5, after: 0.1, sampled: 300, verdict: 'better', sure: true }); assert.equal(r.changes[0].what, 'the whole card links to its page');
      assert.equal(r.changes[0].status, 'saved'); assert.equal(r.changes[0].on, 'variant:/variants/set-1/a', 'the board\'s node it measures'); assert.equal(r.changes[0].why, fs[0].says); assert.equal(r.scope.page, PID);
      assert.equal(fold(recs).length, 0, 'an outcome changes no status');
      const rc = recallText(recs, { about: 'cards nowhere' }); assert.equal(rc.records.length, 2); assert.match(rc.text, /an outcome measured on its visits/); assert.match(rc.text, /12%|10%/, 'recall says what it did');
      if (ctx.db) { const row = await ctx.db.prepare('SELECT owner, page, action, block FROM records').first(); assert.deepEqual({ ...row }, { owner: 's:sp_one', page: PID, action: 'outcome', block: 'cards' });
        assert.equal((await memoryFor(ctx).mine()).records.length, 2, 'the person sees them among their records'); } } });
});

describe('the routes', () => {
  const withProbe = async (ctx) => { await post(ctx, 'findings/keep', { from: 'friction', findings: findings() });
    return post(ctx, 'measures/attach', { version: { kind: 'page', url: 'https://www.example.com/', since: '2026-12-10', change: 'the cards link as a whole' }, intent: { ...INTENT, goal: { measure: { kind: 'nowhere', locate: { block: 'cards', part: 'picture', selector: '.cards .cards-card-image img' } } } } }); };
  test('measures/attach: the probe a version leaves, its number today from the page\'s findings; the intent kept', async () => {
    const ctx = makeCtx(); const r = await withProbe(ctx); assert.equal(r.status, 200); assert.equal(r.body.probe.now, 0.25); assert.equal(r.body.probe.label, 'the cards block\'s clicks that go nowhere (its picture)');
    assert.equal((await loadProbes(ctx, PID)).length, 1); assert.equal((await memoryFor(ctx).intents(PID))[0].id, INTENT.id);
    assert.equal((await post(ctx, 'measures/attach', { version: { kind: 'page' }, intent: { ...INTENT, id: 'i_nogoal01', says: 'A calmer page.' } })).status, 400, 'no goal, none from findings');
    assert.equal((await post(ctx, 'measures/attach', { version: {}, intent: INTENT })).status, 400); });
  test('measures/keep: the browser\'s counts, checked; the outcome kept and on the card', async () => {
    const ctx = makeCtx(); const { body: { probe } } = await withProbe(ctx);
    assert.equal((await post(ctx, 'measures/keep', { probe: probe.id, count: { hits: 9, of: 5, sampled: 3 } })).status, 400, 'hits beyond what they count');
    assert.equal((await post(ctx, 'measures/keep', { probe: 'pr_nothere1', count: { hits: 1, of: 5, sampled: 30 } })).status, 404);
    const r = await post(ctx, 'measures/keep', { probe: probe.id, count: { hits: 50, of: 1000, sampled: 200, views: 300 }, days: 7 }); assert.equal(r.body.outcome.verdict, 'better'); assert.equal(r.body.finding.kind, 'outcome');
    const list = (await post(ctx, 'measures', {})).body; assert.equal(list.probes[0].outcome.verdict, 'better'); assert.equal(list.probes[0].outcome.after, 0.05); assert.equal(list.probes[0].outcome.since, '2026-12-10'); assert.equal(list.outcomes.length, 1);
    assert.equal((await post(ctx, 'measures/keep', { probe: probe.id, count: { hits: 1, of: 2, sampled: 2 } })).body.outcome.verdict, 'too-few', 'too few: nothing kept');
    assert.equal((await post(ctx, 'findings', {})).body.findings.filter((f) => f.kind === 'outcome').length, 1); });
  test('measures/read: the server\'s own read (no extension), with the key it keeps; the first read of a version not yet visited is its number today', async () => {
    const ctx = makeCtx({ seed: { 'optelkey:main--demo--example.aem.page': { key: 'k'.repeat(30) } } }); const files = [];
    ctx.optelFetch = async (u) => { files.push(u); return new Response(JSON.stringify({ rumBundles: BUNDLES.map((b) => ({ ...b, url: URL_ATTEND, time: new Date(Date.now() - 2 * 86400e3).toISOString() })) }), { status: 200 }); };
    await post(ctx, 'findings/keep', { from: 'friction', findings: findings() });
    const a = await post(ctx, 'measures/attach', { version: { kind: 'page', url: URL_ATTEND, since: new Date(Date.now() - 4 * 86400e3).toISOString() }, intent: { ...INTENT, goal: { measure: { kind: 'clicks-to', locate: { block: 'cards' } }, now: 0.4 } } });
    const r = await post(ctx, 'measures/read', { probe: a.body.probe.id }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.outcome.after, 0.5); assert.equal(r.body.outcome.verdict, 'better'); assert.ok(files.length > 0, 'the bundles read here');
    const none = await post(makeCtx(), 'measures/read', { probe: a.body.probe.id }); assert.equal(none.status, 404);
    // a version with no number from before: its first read gives it
    const b = await post(ctx, 'measures/attach', { version: { kind: 'variant', id: '/attend/variants/set-x/a' }, intent: { ...INTENT, id: 'i_reach001', goal: { measure: { kind: 'reach', locate: { block: 'hero' } } } } });
    assert.equal(b.body.probe.now ?? null, null); const base = await post(ctx, 'measures/read', { probe: b.body.probe.id, baseline: true }); assert.equal(base.body.outcome.verdict, 'baseline'); assert.equal(base.body.probe.now, 1);
    // a block's version: read on the pages that use the block (the site's block map), summed
    await ctx.store.put('blockusage2:example/demo', { where: { cards: ['/attend', '/news'] } }); const seen = [];
    ctx.optelFetch = async (u) => { seen.push(u); const at = (pth) => BUNDLES.map((x) => ({ ...x, url: `https://main--demo--example.aem.page${pth}`, time: new Date(Date.now() - 2 * 86400e3).toISOString() }));
      return new Response(JSON.stringify({ rumBundles: [...at('/attend'), ...at('/news'), ...at('/elsewhere')] }), { status: 200 }); };
    const bk = await post(ctx, 'measures/attach', { version: { kind: 'block', id: 'cards' }, intent: { ...INTENT, id: 'i_block001', goal: { measure: { kind: 'nowhere', locate: { block: 'cards' } }, now: 0.6 } } });
    assert.deepEqual(bk.body.probe.version.pages, ['/attend', '/news']); const br = await post(ctx, 'measures/read', { probe: bk.body.probe.id });
    assert.equal(br.body.outcome.after, 0.5); assert.equal(br.body.outcome.sampled, 80 * seen.length, 'both pages\' views in every file read, not the third page\'s');
    const nokey = makeCtx(); await post(nokey, 'findings/keep', { from: 'friction', findings: findings() }); const c = await withProbe(nokey); assert.equal((await post(nokey, 'measures/read', { probe: c.body.probe.id })).body.nokey, true); });
});

describe('a variants run leaves its probes', () => {
  const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us for the day.</p>\n</div>\n</div>\n</div>\n</div>\n<div>\n<div class="cards">\n<div>\n<div>\n<p>A talk</p>\n<p><a href="/a">Read</a></p>\n</div>\n</div>\n</div>\n</div>';
  const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>A</h1></div></div></div>', css: '' }, { block: 'cards', classes: [], html: '<div class="cards block"><div><div><p>A talk</p></div></div></div>', css: '' }];
  const run = async (ctx, { sections, followUp = 'Make the cards easier to use' }) => { const host = engineHost(ctx.store, {}, { fetch: async (u) => (new URL(u).pathname === '/attend.plain.html' ? new Response(PLAIN) : new Response('', { status: 404 })) });
    const engine = { async start(o) { await host.made(o.doc, 'variant', { slug: 'easier', title: 'Easier', intent: 'The card as one link.', signals: 's', sections }, 'c1'); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
      tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One variant.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    return quiet(async () => { const r = await post(ctx, 'variants/make', { followUp, n: 1, blocks: ['hero', 'cards'], rendered: DRAWN, plain: PLAIN }); const out = []; for await (const x of r.stream) out.push(x); return out.at(-1).set; }); };
  test('a variant that changes the cards gets the cards\' probe, with today\'s number; it shows on the set and in the page\'s probes', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); await post(ctx, 'findings/keep', { from: 'friction', findings: findings() });
    const set = await run(ctx, { sections: '[{"from": 0}, {"from": 1, "edits": [{"find": "A talk", "replace": "Talk A"}]}]', followUp: 'One variant, calmer.' });
    const path = set.variants[0].path; assert.ok(set.probes?.[path]?.length, JSON.stringify(set)); const card = set.probes[path][0]; assert.equal(card.kind, 'nowhere'); assert.equal(card.now, 0.25); assert.match(card.label, /cards block/);
    const kept = await loadProbes(ctx, PID); assert.equal(kept[0].version.id, path); assert.equal(kept[0].intent, set.intent.id);
    assert.deepEqual((await post(ctx, 'variants', {}, { method: 'GET' })).body.sets.at(-1).probes, set.probes, 'the board reads them with the set'); });
  test('a variant that changes nothing the findings measure, and a request that names nothing they measure: no probe; nothing else changes', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); await post(ctx, 'findings/keep', { from: 'friction', findings: findings() });
    const set = await run(ctx, { sections: '[{"from": 1}, {"from": 0}]', followUp: 'One variant, calmer.' }); assert.equal(set.probes, undefined); assert.equal(set.variants.length, 1);
    const named = await run(makeCtx({ seed: { [THREADS_KEY]: [] } }), { sections: '[{"from": 1}]' }); assert.equal(named.probes, undefined, 'no findings: no probe'); });
  test('the outcomes of earlier changes come with the next run\'s brief', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); await post(ctx, 'findings/keep', { from: 'friction', findings: findings() }); const { body: { probe } } = await post(ctx, 'measures/attach', { version: { kind: 'page', url: 'https://www.example.com/', since: '2026-12-10', change: 'the cards link as a whole' }, intent: { ...INTENT, goal: { measure: { kind: 'nowhere', locate: { block: 'cards' } }, now: 0.5 } } });
    await post(ctx, 'measures/keep', { probe: probe.id, count: { hits: 50, of: 1000, sampled: 200 } }); let doc = null; const host = engineHost(ctx.store, {}, { fetch: async () => new Response(PLAIN) });
    let input = null; ctx.engine = { async start(o) { doc = o.doc; input = JSON.stringify(o.input); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'x', progress: (k, s) => host.progress(k, s) }; host.attach(ctx.engine); ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', n: 1, blocks: ['hero', 'cards'], rendered: DRAWN, plain: PLAIN }); for await (const _ of r.stream); });
    // one path: the memory brief's outcomes (records.mjs briefText), with the change it measured; not again among the run's findings
    assert.match(input, /Outcomes measured:\\n- Since 2026-12-10, 5% of the cards block's clicks that go nowhere, from 50% before.*The change: the cards link as a whole\./); assert.doesNotMatch(input, /- f_[a-z0-9]+ \(outcome,/, 'not among the findings to cite'); assert.ok(Array.isArray(doc.findings)); });
  test('probe cards and counts from the browser hold their shape', () => { assert.equal(countChecked({ hits: -1, of: 2, sampled: 1 }), null); assert.deepEqual(countChecked({ hits: '2', of: 4, sampled: 3 }), { hits: 2, of: 4, sampled: 3, views: 0 });
    const p = probeOf({ measure: { kind: 'clicks-to', locate: { block: 'cards' }, device: 'mobile', target: 'the card\'s link' }, now: 0.59 }, { version: { kind: 'variant', id: '/v' } }); assert.equal(probeLabel(p), 'the cards block\'s clicks on phones that reach the card\'s link');
    assert.deepEqual(Object.keys(probeCard(p)), ['id', 'label', 'kind', 'now', 'aim']); assert.ok(probesKey({ space: 'sp' }, PID).endsWith(':sp')); });
});

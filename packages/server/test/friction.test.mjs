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
// Friction (friction.mjs): one page's Optel bundles read for what visitors try and fail to do: clicks that go nowhere in a block, the same
// part clicked again and again, a target far less clicked on phones; consent and the site's chrome left out, parts named for people; as
// findings that hold (findings.mjs), kept for the page (findings/keep), written for the agent, and never wiped by the data view.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { frictionOf, frictionFindings, partOf, blockOf, partLabel, SOURCE_ID } from '../src/friction.mjs';
import { checkFindings, findingsText } from '../src/findings.mjs';
import { makeCtx, post } from './helpers.mjs';

const T = '2026-12-15T10:00:00.000Z';
let n = 0;
const view = (clicks, { ua = 'desktop:mac', w = 100 } = {}) => ({ id: `b${n += 1}`, url: 'https://www.example.com/', time: T, timeSlot: T, userAgent: ua, weight: w,
  events: [{ checkpoint: 'enter' }, ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
const times = (k, f) => [...Array(k)].map(f);
const PAGE = { domain: 'www.example.com', path: '/' };
// a page where the cards' pictures are clicked and go nowhere, one teaser button is clicked again and again, the hero's link is a desktop
// thing, and the consent banner and the header are clicked a lot
const BUNDLES = [
  ...times(20, () => view([['.cards .cards-card-image img'], ['.cards a', 'https://www.example.com/a'], ['dialog button#onetrust-accept-btn-handler'], ['header a.nav-link', 'https://www.example.com/b']])),
  ...times(10, () => view([['.teaser button.teaser-more'], ['.teaser button.teaser-more'], ['.teaser button.teaser-more'], ['.teaser a', 'https://www.example.com/t']])),
  ...times(20, () => view([['.hero a', 'https://www.example.com/start']], { ua: 'desktop:windows' })),
  ...times(20, () => view([['.cards .cards-card-body']], { ua: 'mobile:ios' })),
  ...times(30, () => view([], { ua: 'mobile:android' })),
  ...times(5, () => view([['.cards .cards-card-image img']], { ua: 'bot:crawler' })),
];

describe('friction from Optel', () => {
  test('a click is placed in its block and part; the chrome and consent are no block', () => {
    assert.equal(blockOf('.cards .cards-card-image img'), 'cards'); assert.equal(blockOf('header a.nav-link'), null); assert.equal(blockOf('dialog button.x'), null); assert.equal(blockOf('#onetrust-banner .x'), null);
    assert.equal(blockOf('.header-wrapper a'), null, 'a block named as the chrome');
    assert.equal(blockOf('#home-hero-section .arrow'), 'home-hero-section', 'a region named by a readable id'); assert.equal(blockOf('#container-1dcd066dbd .search-input'), 'search-input', 'not by a generated one');
    assert.equal(blockOf('#site-header .x'), null); assert.equal(blockOf('#hero-home-page-0'), null, 'an id alone names no part');
    assert.equal(partOf('.cards .cards-card-image img', 'cards'), 'picture'); assert.equal(partOf('.cards .cards-card-body', 'cards'), 'card body'); assert.equal(partOf('.cards .sc-1a2b3c4d', 'cards'), 'the block itself', 'no generated class');
    assert.equal(partOf('.teaser button.teaser-more', 'teaser'), 'button'); });
  test('clicks that go nowhere, repeated clicks and a target phones miss, each with its sample; bots, consent and chrome left out', () => {
    const r = frictionOf(BUNDLES, { page: PAGE, days: 7 }); assert.equal(r.sampled, 100, 'bots are not views'); assert.equal(r.views, 10000);
    const by = (k, sel) => r.groups.find((g) => g.kind === k && g.selector === sel);
    const pic = by('nowhere', '.cards .cards-card-image img'); assert.ok(pic); assert.equal(pic.sampled, 20); assert.equal(pic.share, +(20 / 60).toFixed(3));
    assert.ok(by('nowhere', '.cards .cards-card-body'), 'the card body, tapped on phones');
    const rep = by('repeated', '.teaser button.teaser-more'); assert.ok(rep); assert.equal(rep.share, 1);
    const ph = by('phones', '.hero a'); assert.ok(ph); assert.equal(ph.mobile, 0); assert.ok(ph.desktop > 0.3);
    assert.ok(!r.groups.some((g) => /onetrust|header|dialog/.test(g.selector)), 'consent and chrome are no finding');
    assert.ok(!r.groups.some((g) => g.kind === 'nowhere' && g.selector === '.cards a'), 'a link that works is no friction'); });
  test('too few views say nothing', () => { assert.deepEqual(frictionOf(BUNDLES.slice(0, 3), { page: PAGE }).groups, []); assert.deepEqual(frictionFindings(frictionOf([], { page: PAGE })), []); });
  test('as findings: measured, every figure with its sample, named for people (the page\'s words when the browser gives them), with a probe', () => {
    const r = frictionOf(BUNDLES, { page: PAGE, days: 7 }); const fs = frictionFindings(r, { names: { '.cards .cards-card-image img': 'Spring offers', '.cards .cards-card-body': 'undefined' }, at: '2026-12-16T09:00:00Z' });
    assert.ok(fs.length >= 4); assert.deepEqual(checkFindings(fs), []);
    for (const f of fs) { assert.equal(f.kind, 'friction'); assert.equal(f.source.kind, 'optel'); assert.equal(f.source.id, SOURCE_ID); assert.equal(f.source.at, '2026-12-16'); assert.equal(f.strength, 'measured'); assert.equal(f.where.page, '/'); assert.ok(f.where.selector); }
    const pic = fs.find((f) => f.where.selector === '.cards .cards-card-image img'); assert.match(pic.says, /"Spring offers" \(the picture in the cards block\)/); assert.equal(pic.measure.kind, 'nowhere');
    const body = fs.find((f) => f.where.selector === '.cards .cards-card-body'); assert.doesNotMatch(body.says, /undefined/); assert.match(body.says, /the card body in the cards block/);
    assert.ok(fs.some((f) => f.who?.device === 'mobile' && f.measure?.kind === 'clicks-to'));
    assert.deepEqual(frictionFindings(r).map((f) => f.id), fs.map((f) => f.id), 'the same read gives the same ids'); });
  test('a label never carries a generated class or consent words from the page', () => {
    assert.equal(partLabel({ block: 'cards', part: 'picture', selector: 's' }, { s: 'Accept all cookies' }), 'the picture in the cards block'); });
});

describe('friction kept for the page', () => {
  const fs = () => frictionFindings(frictionOf(BUNDLES, { page: PAGE, days: 7 }));
  test('findings/keep keeps friction that holds, refuses what does not, and a usage read never wipes it', async () => {
    const ctx = makeCtx(); const r = await post(ctx, 'findings/keep', { from: 'friction', findings: fs() }); assert.equal(r.status, 200); assert.equal(r.body.kept, fs().length);
    const bad = fs().map((f) => ({ ...f, numbers: f.numbers.map(({ sampled, ...x }) => x) })); assert.equal((await post(ctx, 'findings/keep', { from: 'friction', findings: bad })).status, 400);
    const other = fs().map((f) => ({ ...f, source: { ...f.source, id: 'something-else' } })); assert.equal((await post(ctx, 'findings/keep', { from: 'friction', findings: other })).status, 400, 'only friction\'s own source');
    // the data view kept after it: friction stays
    const sized = { skill: { id: 'cohorts', repo: 'owner/skills', ref: 'ca9c36c' }, source: { domain: 'www.example.com', path: '/' }, facts: { views: 900, sampled: 90, days: 30 },
      audiences: [{ id: 'all', label: 'Everyone', share: 1, sampled: 90 }], flow: { nodes: [], links: [] } };
    assert.equal((await post(ctx, 'variants/audiences', { data: sized })).status, 200);
    const list = (await post(ctx, 'findings', {})).body.findings; assert.ok(list.some((f) => f.kind === 'friction')); assert.ok(list.some((f) => f.kind === 'traffic'));
    await post(ctx, 'findings/keep', { from: 'friction', findings: fs().slice(0, 1) }); const after = (await post(ctx, 'findings', {})).body.findings;
    assert.equal(after.filter((f) => f.kind === 'friction').length, 1, 'friction replaces friction'); assert.ok(after.some((f) => f.kind === 'traffic'), 'and nothing else'); });
  test('written for the agent under its own heading, with the selector it is about', () => {
    const t = findingsText(fs()); assert.match(t, /^From the page's real visits \(Optel\) \(7 days\):/); assert.match(t, /\[\.cards \.cards-card-image img\]/); });
});

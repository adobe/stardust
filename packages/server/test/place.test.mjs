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
// A page's usage data said in the page's own blocks (place.mjs). A copy of a page reads the visits of its production page, recorded on
// another markup: what they saw and clicked is placed on the copy's blocks by what both pages share (a link, the words clicked, a picture's
// description, a block's own name), and what cannot be placed is left out, never proposed. All the page's visits are read together,
// whichever device: a device is said inside a finding, where its visitors behave differently.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { packOf } from '../src/optel-pack.mjs';
import { dataView, dataViewOf } from '../src/signals.mjs';
import { pageIndexOf, placerOf, linkKey, namedBy, isChrome, CHROME } from '../src/place.mjs';
import { findingsOfData, checkFindings } from '../src/findings.mjs';
import { frictionOfPack, frictionFindings } from '../src/friction.mjs';
import { opportunitiesOf } from '../src/define.mjs';
import { makeCtx, post, PID } from './helpers.mjs';

const NOW = new Date().toISOString(); let n = 0;
// a view as the production page records it: its own classes and ids, pictures by their file names
const view = (clicks, { ua = 'desktop:mac', w = 100, media = [], seen = [], enter = 'https://www.google.com/' } = {}) => ({ id: `b${n += 1}`, url: 'https://www.example.com/loans', time: NOW, timeSlot: NOW, userAgent: ua, weight: w,
  events: [{ checkpoint: 'enter', source: enter }, ...seen.map((source) => ({ checkpoint: 'viewblock', source })), ...media.map((target) => ({ checkpoint: 'viewmedia', target: `https://www.example.com/assets/${target}` })),
    ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
const times = (k, f) => [...Array(k)].map(f);
const packFor = (views) => packOf(views, { domain: 'www.example.com', path: '/loans', days: 30 });
// the copy of that page, as its browser lists its blocks: other names, the same links, words and pictures (described, not named)
const PAGE = () => ({ blocks: [
  { block: 'hero-loans', text: 'Home loans', selector: 'main > div:nth-child(1) > .hero-loans-wrapper > .hero-loans', links: [{ to: 'https://main--demo--example.aem.page/loans/apply', text: 'Apply now' }], media: [{ file: 'media_1a2b3c.jpg', alt: 'Couple outside their new house' }], heads: ['Home loans'] },
  { block: 'rate-cards', text: 'Rates that reward you', selector: 'main > div:nth-child(2) > .rate-cards-wrapper > .rate-cards', links: [{ to: 'https://www.example.com/loans/rates.html', text: 'See all rates' }, { to: '/loans/apply', text: 'Apply for this rate' }], media: [{ file: 'media_4d5e6f.jpg', alt: 'Woman reading on a sofa' }], heads: ['Rates that reward you', 'Fixed', 'Variable'] },
  { block: 'faq', text: 'Questions', selector: 'main > div:nth-child(3) > .faq-wrapper > .faq', links: [], media: [], heads: ['Questions', 'How long does it take?'] },
  { block: 'legal', text: 'Important information', selector: 'main > div:nth-child(4) > .legal-wrapper > .legal', links: [], media: [], heads: [] }] });
const said = (x) => JSON.stringify(x);

describe('placing what the visits saw and clicked on the page\'s own blocks', () => {
  test('the page\'s blocks as the browser lists them are checked and trimmed; a link is the same on both pages whatever its host or ending', () => {
    assert.equal(pageIndexOf(null), null); assert.equal(pageIndexOf({ blocks: [{ block: '<img onerror>' }] }), null);
    const ix = pageIndexOf({ blocks: [{ block: 'hero', text: `  A  title ${'x'.repeat(300)}`, selector: 'main .hero', links: [{ to: 'javascript:alert(1)' }, { to: 'https://www.example.com/a/b.html?x=1#top', text: 'Go' }], media: [{ file: '', alt: '' }, { alt: 'A dog' }], heads: ['', 'One'] }, { block: 'Bad Name' }] });
    assert.equal(ix.blocks.length, 1); assert.equal(ix.blocks[0].text.length, 120); assert.deepEqual(ix.blocks[0].links, [{ to: '/a/b#top', text: 'Go' }]); assert.deepEqual(ix.blocks[0].media, [{ file: '', alt: 'A dog' }]); assert.deepEqual(ix.blocks[0].heads, ['One']);
    for (const [a, b] of [['https://www.example.com/loans/rates.html', '/loans/rates'], ['/loans/', '/loans'], ['/Loans/index', '/loans'], ['//cdn.example.com/x.html?y=1', '/x']]) assert.equal(linkKey(a), b);
    assert.equal(linkKey('mailto:a@example.com'), ''); });
  test('a click is placed by the link it went to, the words clicked, or the block\'s own name in its selector; the site\'s header and menus are no block', () => {
    const P = placerOf(pageIndexOf(PAGE()), { path: '/loans' });
    assert.deepEqual(P.click('a.card__link', '/loans/rates.html'), { i: 1, text: 'See all rates' }, 'the only block that carries the link');
    assert.deepEqual(P.click('"Apply for"', '/loans/apply.html'), { i: 1, text: 'Apply for this rate' }, 'two blocks carry the link: the words clicked say which');
    assert.deepEqual(P.click('#hero-loans-banner-1 a.btn', '/loans/apply.html'), { i: 0, text: 'Apply now' }, 'or the block\'s own name in the selector');
    assert.equal(P.click('a.btn', '/loans/apply.html'), null, 'nothing says which of the two: not placed, never guessed');
    assert.deepEqual(P.click('"How long d"', ''), { i: 2, text: 'How long does it take?' }, 'words clicked that are no link: the block that shows them');
    assert.deepEqual(P.click('#hero-loans-banner-1 .h3', ''), { i: 0, text: '' });
    for (const s of ['.h4', '.container-outer', '.industry-card', '"Ok"']) assert.equal(P.click(s, ''), null, `${s} names nothing on this page`);
    assert.equal(P.click('.h4', '/loans'), null, 'a click whose target is the page itself is no link');
    for (const s of ['header a.login__link', 'nav a.primary-nav__link', '#js-nav-search input', '.global-navigation .item', 'footer a']) assert.equal(P.click(s, '/loans/rates'), CHROME);
    assert.equal(isChrome('.hero a'), false); });
  test('a block\'s name in a selector: its own class as a site writes it, every word of a longer name, never one word alone', () => {
    assert.equal(namedBy('.cards .cards-card-image img', 'cards'), 3); assert.equal(namedBy('#hero-loans-banner-1 .tab', 'hero-loans'), 3); assert.equal(namedBy('.banner-hero__loans a', 'hero-loans'), 2);
    assert.equal(namedBy('a.card__link', 'rate-cards'), 1); assert.equal(namedBy('a.card__link', 'cards'), 1); assert.equal(namedBy('.section-wrapper', 'section'), 0);
    const P = placerOf(pageIndexOf({ blocks: [{ block: 'cards', links: [] }, { block: 'cards', links: [] }, { block: 'columns', links: [] }] }));
    assert.equal(P.view('.cards .cards-card-body'), 0, 'several instances of one block: the first'); assert.equal(P.view('.columns-wrapper .columns'), 2); assert.equal(P.view('a.card__link'), null); assert.equal(P.view('header .cards'), null); });
  test('a picture is placed by its file on the page itself, else by its name against what describes the page\'s pictures', () => {
    const P = placerOf(pageIndexOf(PAGE()));
    assert.equal(P.media('couple-outside-their-new-house-16-9.jpeg'), 0); assert.equal(P.media('woman-reading-on-a-sofa-4-3.jpeg'), 1); assert.equal(P.media('MEDIA_4d5e6f.jpg'), 1);
    assert.equal(P.media('man-with-a-dog.jpeg'), null); assert.equal(P.media('logo.svg'), null); });
  test('an id the copy kept from production places a part before any name does', () => {
    const P = placerOf(pageIndexOf({ blocks: [{ block: 'carousel', links: [{ to: '/save', text: 'Discover more' }], ids: ['slides-panel-0', 'slides-panel-1'] }, { block: 'slides', links: [{ to: '/save', text: 'Save more' }], ids: ['x y'] }] }));
    assert.deepEqual(P.click('#slides-panel-1 .tab-number', ''), { i: 0, text: '' }); assert.deepEqual(P.click('#slides-panel-1 a.btn', '/save.html'), { i: 0, text: 'Discover more' }); assert.equal(P.view('#Slides-Panel-0'), 0); assert.equal(P.view('#other .tab'), null); });
});

// the production page's visits: most see the hero's picture, few get to the rates (far fewer on phones), the header takes most clicks
const VISITS = () => [
  ...times(30, () => view([['header a.login__link', '/login']], { media: ['couple-outside-their-new-house-16-9.jpeg'] })),
  ...times(10, () => view([['a.card__link', 'https://www.example.com/loans/rates.html']], { media: ['couple-outside-their-new-house-16-9.jpeg', 'woman-reading-on-a-sofa-4-3.jpeg'] })),
  ...times(4, () => view([['.h4', ''], ['.industry-card', '']], { media: ['couple-outside-their-new-house-16-9.jpeg'] })),
  ...times(54, () => view([], { ua: 'mobile:ios', media: ['couple-outside-their-new-house-3-4.jpeg'], enter: 'https://www.facebook.com/' })),
  ...times(2, () => view([['"Apply for"', '/loans/apply.html']], { ua: 'mobile:ios', media: ['woman-reading-on-a-sofa-4-3.jpeg'] }))];

describe('the data view of a copy, said in its own blocks', () => {
  const pack = packFor(VISITS()); const index = pageIndexOf(PAGE()); const d = dataView(pack, { page: index });
  test('all the visits are read together; each block with a reading is the page\'s own, with its words and where it is', () => {
    assert.equal(d.facts.sampled, 100, 'both devices, one read'); assert.deepEqual(d.sections.map((x) => x.block), ['hero-loans', 'rate-cards']);
    assert.deepEqual(d.sections.map((x) => x.text), ['Home loans', 'Rates that reward you']); assert.ok(d.sections.every((x) => x.selector.startsWith('main > div')));
    assert.doesNotMatch(said(d), /industry-card|container-outer|"h4"|card__link|login__link/, 'never production\'s classes');
    assert.equal(d.sections[0].saw, 1, 'a view that got to the rates saw the hero above them'); assert.equal(d.sections[1].saw, 0.12); assert.equal(d.sections[1].clicked, 0.12);
    assert.deepEqual(d.sections[1].devices, { mobile: { saw: 0.04, clicked: 0.04, sampled: 56 }, desktop: { saw: 0.23, most: 0.32, clicked: 0.23, sampled: 44 } }, 'each device read underneath'); });
  test('a block nothing is recorded for is left out, and one that is only clicked says no share of views that saw it', () => {
    assert.ok(!d.sections.some((x) => ['faq', 'legal'].includes(x.block)), 'no reading: not said');
    const clicksOnly = dataView(packFor([...times(20, () => view([['"How long d"', '']])), ...times(20, () => view([]))]), { page: index });
    assert.deepEqual(clicksOnly.sections.map((x) => [x.block, x.saw, x.clicked]), [['faq', null, 0.5]], 'what was seen is not recorded: null, never 0');
    const legacy = dataView(packFor(times(10, () => view([['.offers a', '/x']])))); assert.deepEqual(legacy.sections.map((x) => [x.block, x.saw]), [['offers', null]], 'without the page\'s blocks too'); });
  test('what could not be placed is counted, not spread over the blocks; the header\'s clicks are the header\'s', () => {
    assert.equal(d.facts.unplaced, 0.4, '8 of the 20 clicks on the page itself'); assert.equal(d.facts.unseen, 0);
    assert.ok(d.flow.links.some((l) => l.target === 'clicked in the header or menus')); assert.ok(d.flow.links.some((l) => l.source === 'clicked in rate-cards'));
    assert.equal(d.groups.find((g) => g.device === 'desktop').topBlock, 'rate-cards'); });
  test('its findings name the block and its words; the devices are said where they differ; nothing says "0% of views saw it"', () => {
    const fs = findingsOfData({ ...d, source: { domain: 'www.example.com', path: '/loans' } }); assert.deepEqual(checkFindings(fs), []); const reach = fs.filter((f) => f.kind === 'reach');
    assert.equal(reach[0].says, 'hero-loans ("Home loans"): 100% of views saw it, 0% clicked in it');
    // (4 views clicked something that could not be placed: it may lie in the rates, so 12% is a floor, 16% the most, and it is estimated)
    assert.equal(reach[1].says, 'rate-cards ("Rates that reward you"): between 12% and 16% of views saw it, 12% clicked in it; on phones 4% saw it, 4% clicked in it, on desktops between 23% and 32% saw it, 23% clicked in it');
    assert.deepEqual([reach[0].strength, reach[1].strength], ['measured', 'estimated']); assert.ok(reach[1].numbers.some((x) => x.name === 'saw at most' && x.value === 0.16));
    assert.deepEqual(reach[1].where, { site: 'www.example.com', page: '/loans', block: 'rate-cards', text: 'Rates that reward you', selector: 'main > div:nth-child(2) > .rate-cards-wrapper > .rate-cards' });
    assert.ok(reach[1].numbers.some((x) => x.name === 'saw' && x.label === 'phones' && x.value === 0.04 && x.sampled === 56));
    // where visitors stop is said of the block they see, at its surest: the fewest that saw it against the most that may have gone on
    const stop = reach.find((f) => f.says.startsWith('Few visitors')); assert.equal(stop.says, 'Few visitors go on past hero-loans ("Home loans"): 100% of views saw it, between 12% and 16% saw anything below it');
    assert.equal(stop.where.block, 'hero-loans'); assert.equal(stop.strength, 'estimated'); assert.deepEqual(stop.measure.locate, { block: 'rate-cards' });
    assert.doesNotMatch(said(fs), /[^0-9]0% of views saw it/); assert.ok(fs.some((f) => f.kind === 'audience' && f.who.device === 'mobile'), 'a device is a dimension of a finding'); });
  test('where the visits saw pictures this page does not have, a block\'s reach is the least it can be, and said so', () => {
    const some = dataView(packFor([...times(8, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg'] })), ...times(2, () => view([], { media: ['a-picture-the-copy-lost.jpeg', 'logo.svg'] }))]), { page: index });
    assert.equal(some.facts.unseen, 0.2); assert.deepEqual([some.sections[0].saw, some.sections[0].most], [0.8, 1]); const f = findingsOfData({ ...some, source: { domain: 'www.example.com', path: '/loans' } }).find((x) => x.kind === 'reach');
    assert.equal(f.strength, 'estimated'); assert.match(f.says, /^hero-loans \("Home loans"\): at least 80% of views saw it/); });
  test('a block with no reading of its own is not listed: its number would be another block\'s', () => {
    // (the questions are seen by nobody on record and clicked by nobody; the legal block below them is clicked: the questions are passed, not read)
    const page = pageIndexOf({ blocks: [...PAGE().blocks.slice(0, 3), { block: 'legal', text: 'Important information', selector: 'main .legal', links: [{ to: '/terms', text: 'Terms' }], media: [], heads: [] }] });
    const v = dataView(packFor([...times(20, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg'] })), ...times(5, () => view([['a.terms', '/terms.html']], { media: ['couple-outside-their-new-house-16-9.jpeg', 'woman-reading-on-a-sofa-4-3.jpeg'] }))]), { page });
    assert.deepEqual(v.sections.map((x) => [x.block, x.saw, x.most]), [['hero-loans', 1, undefined], ['rate-cards', 0.2, undefined], ['legal', null, undefined]], 'the questions between them have no row; nothing is recorded as seen as far down as the legal block, only clicked'); });
  test('a part that could not be placed widens only the blocks it may lie in: one seen by every view that saw an earlier block\'s part comes before it', () => {
    // (a second hero picture the copy does not describe, seen by every view that saw the rates' picture and by more: it lies above the rates)
    const views = [...times(60, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg'] })), ...times(30, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg', 'second-slide-of-the-hero.jpeg'] })),
      ...times(10, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg', 'second-slide-of-the-hero.jpeg', 'woman-reading-on-a-sofa-4-3.jpeg'] }))];
    const page = pageIndexOf({ blocks: [PAGE().blocks[0], { ...PAGE().blocks[1], media: [{ file: 'm1.jpg', alt: 'Woman reading on a sofa' }, { file: 'm2.jpg', alt: 'A chart of rates over time' }] }] });
    // without anything that says where it is, the lost picture may be in the rates: 10% is a floor, 40% the most
    assert.deepEqual(dataView(packFor(views), { page }).sections.map((x) => [x.saw, x.most]), [[1, undefined], [0.1, 0.4]]);
    // a part of the hero that only its viewers saw (a link clicked there by views that had all seen the lost picture): the lost picture comes before it
    const more = [...views, ...times(6, () => view([['"Apply now"', '/loans/apply.html']], { media: ['couple-outside-their-new-house-16-9.jpeg', 'second-slide-of-the-hero.jpeg'] }))];
    assert.deepEqual(dataView(packFor(more), { page }).sections.map((x) => [x.saw, x.most]), [[1, undefined], [0.09, undefined]], 'the rates\' number is certain'); });
  test('a view the browser made passes the server\'s check as it is; what does not hold in it is trimmed', () => {
    const kept = dataViewOf(JSON.parse(said(d)), { domain: 'www.example.com', path: '/loans', mapped: true }); assert.deepEqual(kept.sections, d.sections); assert.equal(kept.facts.unplaced, 0.4);
    const bad = dataViewOf({ facts: { views: 10, sampled: 10, unplaced: 7 }, sections: [{ block: 'hero', at: -4, text: 'x'.repeat(500), selector: 5, saw: null, clicked: 0.2, devices: { mobile: { saw: 3, clicked: 0.1, sampled: 5.4 }, tv: { saw: 1 } } }] });
    assert.deepEqual(bad.sections, [{ block: 'hero', text: 'x'.repeat(120), selector: '5', saw: null, clicked: 0.2, devices: { mobile: { saw: null, clicked: 0.1, sampled: 5 } } }]); assert.equal(bad.facts.unplaced, undefined); });
});

describe('friction and what could be better, on the page\'s own blocks', () => {
  const index = pageIndexOf(PAGE());
  test('friction is read from the page\'s one read: a part is in the block of the page that carries it, named by its words there', () => {
    const pack = packFor([...times(12, () => view([['#hero-loans-banner-1 .h3', '']], {})), ...times(4, () => view([['#hero-loans-banner-1 a.btn', '/loans/apply.html']])), ...times(9, () => view([['.industry-card', '']])), ...times(5, () => view([['header .logo', '']]))]);
    const read = frictionOfPack(pack, { index }); const fs = frictionFindings(read, { at: NOW }); assert.equal(read.placed, true); assert.equal(fs.length, 1); assert.deepEqual(checkFindings(fs), []);
    assert.equal(fs[0].says, 'Visitors click the heading in the hero-loans block and nothing happens: 75% of the hero-loans block\'s clicks go nowhere there, while 25% reach a link or button.');
    assert.deepEqual(fs[0].where, { site: 'www.example.com', page: '/loans', block: 'hero-loans', text: 'Home loans', part: 'heading', selector: 'main > div:nth-child(1) > .hero-loans-wrapper > .hero-loans' });
    assert.deepEqual(fs[0].measure.locate, { block: 'hero-loans', part: 'heading' }, 'its probe finds it by the page\'s block: the recorded selector is another page\'s');
    assert.doesNotMatch(said(fs), /industry-card|hero-loans-banner/);
    // without the page's blocks: as before, by the first class of the selector
    assert.deepEqual(frictionFindings(frictionOfPack(pack, {}), { at: NOW }).map((f) => f.where.block).sort(), ['hero-loans-banner-1', 'industry-card']); });
  test('a block is proposed for its reach only where most visitors stop; its words name it; a reading with nothing in it is no opportunity', () => {
    const d = { ...dataView(packFor(VISITS()), { page: index }), source: { domain: 'www.example.com', path: '/loans' } }; const fs = findingsOfData(d);
    const ops = opportunitiesOf(fs, { pid: 'p1', page: '/loans' }); const blocks = ops.filter((o) => o.where.block && !o.who);
    assert.deepEqual(blocks.map((o) => o.where.block), ['hero-loans'], 'said of the block visitors see, not of the one they do not reach');
    assert.equal(blocks[0].says, 'More visitors go on past the hero-loans block ("Home loans"): 100% see it, between 12% and 16% see anything below it.');
    assert.equal(blocks[0].size.visits, 0.84, 'its size at its surest'); assert.equal(blocks[0].where.text, 'Home loans'); assert.match(blocks[0].where.selector, /hero-loans$/); assert.equal(blocks[0].strength, 'estimated');
    assert.match(blocks[0].baseline.label, /rate-cards/); assert.equal(blocks[0].baseline.now, 0.12);
    // a floor proposes nothing: many views saw a picture that could not be placed, which may lie in the rates (10% saw them for sure, up to 90%)
    const floor = { ...dataView(packFor([...times(10, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg', 'woman-reading-on-a-sofa-4-3.jpeg'] })), ...times(80, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg', 'a-picture-the-copy-lost.jpeg'] })), ...times(10, () => view([], { media: ['couple-outside-their-new-house-16-9.jpeg'] }))]), { page: index }), source: { domain: 'www.example.com', path: '/loans' } };
    assert.deepEqual(floor.sections.map((x) => [x.block, x.saw, x.most]), [['hero-loans', 1, undefined], ['rate-cards', 0.1, 0.9]]); const ff = findingsOfData(floor);
    assert.ok(ff.some((f) => f.says.startsWith('rate-cards ("Rates that reward you"): between 10% and 90% of views saw it')) && !ff.some((f) => f.says.startsWith('Few visitors')), 'shown as it is, no stop said');
    assert.deepEqual(opportunitiesOf(ff, { pid: 'p1', page: '/loans' }).filter((o) => o.where.block && !o.who), [], 'and nothing proposed from it');
    assert.ok(ops.some((o) => o.who?.label === 'Phone visitors from Facebook'), 'a group that behaves unlike the page stays an opportunity');
    const none = opportunitiesOf([{ id: 'f_zero0001', source: { kind: 'optel', id: 'x' }, kind: 'reach', says: 'old: 0% of views saw it, 0% clicked in it', where: { block: 'old' }, strength: 'measured', numbers: [{ name: 'saw', value: 0, of: 'views', sampled: 10 }, { name: 'clicked', value: 0, of: 'views', sampled: 10 }] }], { pid: 'p1' });
    assert.deepEqual(none, []); });
});

describe('the server\'s own read places the visits too', () => {
  test('variants/data with the page\'s blocks: the view and the friction are kept in the page\'s blocks; without them, as before', async () => {
    const host = 'main--demo--example.aem.page'; const views = [...times(12, () => view([['#hero-loans-banner-1 .h3', '']], { media: ['couple-outside-their-new-house-16-9.jpeg'] })), ...times(4, () => view([['a.card__link', '/loans/rates.html']], { media: ['woman-reading-on-a-sofa-4-3.jpeg'] }))];
    const pack = { ...packOf(views, { domain: host, path: '/attend', days: 30 }), at: NOW };
    const ctx = { ...makeCtx({ seed: { [`optelkey:${host}`]: { key: 'k'.repeat(30), at: NOW }, [`optelpack3:${host}/attend`]: pack } }), sharedKeyOk: async () => true };
    const events = async (r) => { const out = []; for await (const ev of r.stream) out.push(ev); return out; };
    const data = (await events(await post(ctx, 'variants/data', { page: PAGE() }))).at(-1).data; assert.deepEqual(data.sections.map((x) => x.block), ['hero-loans', 'rate-cards']);
    const kept = (await post(ctx, 'findings', {})).body.findings; assert.ok(kept.some((f) => f.kind === 'reach' && f.says.startsWith('rate-cards ("Rates that reward you"): ')));
    const fr = kept.filter((f) => f.kind === 'friction'); assert.equal(fr.length, 1); assert.match(fr[0].says, /^Visitors click the heading in the hero-loans block and nothing happens/);
    const ops = (await post(ctx, 'define/opportunities', {})).body.opportunities; assert.ok(ops.length && ops.every((o) => !o.where.block || ['hero-loans', 'rate-cards'].includes(o.where.block)));
    assert.doesNotMatch(said(ops), /card__link|hero-loans-banner|[^0-9]0% of views saw it/);
    // (a browser that lists no blocks, an older overlay: the view as it was, by the selectors' classes; the friction kept before stays)
    const before = (await events(await post(ctx, 'variants/data', {}))).at(-1).data; assert.ok(before.sections.length && before.sections.every((x) => !['hero-loans', 'rate-cards'].includes(x.block)));
    assert.equal((await ctx.store.get(`variantsdata:${PID}`)).sections.length, before.sections.length); });
});

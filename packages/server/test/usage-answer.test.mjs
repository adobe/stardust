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
// An answer of the usage data (agents.mjs optelAgent, handlers.mjs optelReply) with its pictures: one number asked, one number given
// (figure), or how a whole divides (shares). Each is kept only when its numbers are ones a tool returned. And what "this page" is where no
// read section by section is kept: the page's data view, all its visits read together. A stub model; made-up pages and figures.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { optelAgent, figureOf, sharesOf, hereOfData } from '../src/agents.mjs';
import { packOf } from '../src/optel-pack.mjs';
import { makeCtx, post, quiet, PID, THREADS_KEY } from './helpers.mjs';

// a stub model: the first turn calls this_page, the second answers with the text given; it keeps what it was sent
const message = (content, stop) => ({ content, model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: stop });
function stub(answer) { const requests = [];
  return { requests, providers: { claude: { via: 'stub' } }, messages: {
    stream(p) { requests.push(structuredClone(p)); const final = requests.length === 1 ? message([{ type: 'tool_use', id: 'tu_1', name: 'this_page', input: {} }], 'tool_use') : message([{ type: 'text', text: answer }], 'end_turn');
      return { async* [Symbol.asyncIterator]() {}, finalMessage: async () => final }; },
    async create() { return message([{ type: 'text', text: 'optel' }], 'end_turn'); } } }; }
const HERE = { device: 'mobile', facts: { views: 8200, deviceShare: 0.71, sampled: 164, days: 30, bounce: 0.62 }, sections: [{ n: 1, block: 'hero', reach: 1, clicks: 0.12 }, { n: 2, block: 'cards', reach: 0.38, clicks: 0.05 }] };
async function ask(answer, { here = HERE, thread = { entries: [] } } = {}) { const llm = stub(answer); const events = [];
  for await (const ev of optelAgent(makeCtx({ llm }), { url: 'https://main--demo--example.aem.page/', domain: 'example.com', path: '/', text: 'how many views?', thread, here })) events.push(ev); return { llm, events, answer: events.at(-1) }; }
const FIGURE = '<figure>{"value":8200,"unit":"views","label":"views of this page","of":"","days":30,"sampled":164}</figure>';

describe('an answer to one number carries that number', () => {
  test('the figure a tool returned, with what it counts, its days and its sample; the note is the note alone', async () => {
    const { answer } = await ask(`<note>About 8,200 views in 30 days.</note>\n${FIGURE}`); assert.equal(answer.type, 'answer'); assert.equal(answer.note, 'About 8,200 views in 30 days.');
    assert.deepEqual(answer.figure, { value: 8200, unit: 'views', label: 'views of this page', days: 30, sampled: 164 }); assert.ok(!('shares' in answer)); assert.deepEqual(answer.unchecked, []); });
  test('with "%" the value is the percentage, always: a share copied as the tool wrote it is written as its percentage', async () => {
    const fig = async (j, here) => (await ask(`<note>x</note><figure>${JSON.stringify({ label: 'visits that leave without a click', unit: '%', ...j })}</figure>`, here ? { here } : {})).answer.figure;
    assert.deepEqual(await fig({ value: 62, of: 'visits' }), { value: 62, unit: '%', label: 'visits that leave without a click', of: 'visits' });
    assert.equal((await fig({ value: 0.62 })).value, 62, 'the tool\'s 0.62, copied'); assert.equal((await fig({ value: 0.71 })).value, 71);
    // a rate under 1%: the tool's 0.008 written as its percentage stays 0.8 (never 80); copied as 0.008 it is 0.8 too
    const rare = { facts: { views: 8200, clickRate: 0.008, searchShare: 0.012, bounce: 0.62 }, sections: [{ n: 1, block: 'hero', reach: 1, clicks: 0.1234 }] };
    assert.equal((await fig({ value: 0.8 }, rare)).value, 0.8); assert.equal((await fig({ value: 0.008 }, rare)).value, 0.8); assert.equal((await fig({ value: 0.1234 }, rare)).value, 12.34);
    // 1 is the percentage of the tool's 0.012, though the tools also wrote a 1 (a section's place): it stays 1
    assert.equal((await fig({ value: 1 }, rare)).value, 1);
    // where no share of the tools rounds to 1%, a 1 is the tool's whole (a reach of 1): 100
    assert.equal((await fig({ value: 1 })).value, 100);
    // other units are never touched
    assert.equal((await ask('<note>x</note><figure>{"value":0.62,"unit":"","label":"leave"}</figure>')).answer.figure.value, 0.62); });
  test('with no note tag the tags never show in the words', async () => { const { answer } = await ask(`About 8,200 views. ${FIGURE} <suggest>How to fix?</suggest>`); assert.equal(answer.note, 'About 8,200 views.'); assert.equal(answer.figure.value, 8200); assert.deepEqual(answer.suggest, ['How to fix?']); });
  test('an answer without a figure is as it was', async () => { const { answer } = await ask('<note>About 8,200 views.</note>'); assert.deepEqual(answer, { type: 'answer', note: 'About 8,200 views.', suggest: [], unchecked: [] }); });
});

describe('a figure no tool returned is not kept', () => {
  test('another number; a number only the thread said; a number that is no number; no label; not JSON', async () => {
    const none = async (fig, opts) => { const { answer } = await ask(`<note>About 8,200 views.</note><figure>${fig}</figure>`, opts); assert.ok(!('figure' in answer), fig); assert.equal(answer.note, 'About 8,200 views.'); };
    await none('{"value":9100,"unit":"views","label":"views"}'); await none('{"value":"8200","unit":"views","label":"views"}'); await none('{"value":8200,"unit":"views"}'); await none('{"value":8200,"label":"   "}'); await none('8200 views'); await none('[8200]');
    await none('{"value":4500,"unit":"views","label":"views"}', { thread: { entries: [{ author: 'designer', text: 'I heard 4500 views' }] } }); });
  test('its days and its sample are kept only as a tool gave them; a unit that is not one is none', async () => {
    assert.deepEqual((await ask('<note>x</note><figure>{"value":8200,"unit":"clicks","label":"views","days":90,"sampled":999,"of":"  the   page "}</figure>')).answer.figure, { value: 8200, unit: '', label: 'views', of: 'the page' }); });
  test('the pure checks: figureOf', () => { const ok = new Set(['8200', '30', '0.62', '62']);
    assert.equal(figureOf(null, ok), null); assert.equal(figureOf({ value: NaN, label: 'x' }, ok), null); assert.equal(figureOf({ value: 8201, label: 'x' }, ok), null);
    assert.deepEqual(figureOf({ value: 62, unit: '%', label: 'x'.repeat(200) }, ok), { value: 62, unit: '%', label: 'x'.repeat(80) });
    // (the third argument: the tools' numbers as they wrote them, apart from the roundings and percentages the check also lets through)
    const own = new Set(['8200', '30', '0.62']); assert.equal(figureOf({ value: 0.62, unit: '%', label: 'x' }, ok, own).value, 62); assert.equal(figureOf({ value: 62, unit: '%', label: 'x' }, ok, own).value, 62);
    assert.equal(figureOf({ value: 0.62, unit: 's', label: 'x' }, ok, own).value, 0.62); assert.equal(figureOf({ value: 0.62, unit: '%', label: 'x' }, ok).value, 0.62, 'not told what the tools wrote: as given'); });
});

describe('an open question carries how the whole divides', () => {
  const shares = (j) => `<note>Most visits are on phones.</note><shares>${JSON.stringify(j)}</shares>`;
  test('a bar whose parts a tool returned and that add to 1', async () => {
    const here = { facts: { devices: [{ device: 'mobile', share: 0.71 }, { device: 'desktop', share: 0.29 }] } };
    const { answer } = await ask(shares({ kind: 'bar', of: 'visits', parts: [{ label: 'Phones', share: 0.71 }, { label: 'Desktop', share: 0.29 }] }), { here });
    assert.deepEqual(answer.shares, { kind: 'bar', of: 'visits', parts: [{ label: 'Phones', share: 0.71 }, { label: 'Desktop', share: 0.29 }] }); assert.ok(!('figure' in answer)); assert.equal(answer.note, 'Most visits are on phones.'); });
  test('parts that fall short of the whole get the rest as Other; parts that run over, or a share no tool returned, are not kept', async () => {
    const here = { channels: [{ name: 'Search', share: 0.5 }, { name: 'Ads', share: 0.3 }, { name: 'Email', share: 0.4 }] };
    assert.deepEqual((await ask(shares({ kind: 'pie', parts: [{ label: 'Search', share: 0.5 }, { label: 'Ads', share: 0.3 }] }), { here })).answer.shares.parts, [{ label: 'Search', share: 0.5 }, { label: 'Ads', share: 0.3 }, { label: 'Other', share: 0.2 }]);
    assert.ok(!('shares' in (await ask(shares({ kind: 'pie', parts: [{ label: 'Search', share: 0.5 }, { label: 'Ads', share: 0.3 }, { label: 'Email', share: 0.4 }] }), { here })).answer), 'over the whole');
    assert.ok(!('shares' in (await ask(shares({ kind: 'bar', parts: [{ label: 'Search', share: 0.5 }, { label: 'Made up', share: 0.45 }] }), { here })).answer), 'a share no tool returned');
    assert.ok(!('shares' in (await ask(shares({ kind: 'donut', parts: [{ label: 'Search', share: 0.5 }] }), { here })).answer), 'a kind that is not one'); });
  test('a ruler: how far down visitors get, a range where the tool gives one; its parts are not a whole', async () => {
    const here = { sections: [{ block: 'hero', reach: 1 }, { block: 'cards', reach: 0.38, reachAtMost: 0.46 }, { block: 'faq', reach: 0.12 }] };
    const j = { kind: 'ruler', of: 'views', parts: [{ label: 'Hero', share: 1 }, { label: 'Cards', share: 0.38, most: 0.46 }, { label: 'Questions', share: 0.12 }] }; assert.deepEqual((await ask(shares(j), { here })).answer.shares, j);
    assert.ok(!('shares' in (await ask(shares({ ...j, parts: [{ label: 'Cards', share: 0.38, most: 0.3 }] }), { here })).answer), 'at most under at least'); });
  test('the pure checks: sharesOf', () => { const ok = new Set(['0.5', '0.25', '0.1', '1']);
    assert.equal(sharesOf({ kind: 'bar', parts: [] }, ok), null); assert.equal(sharesOf({ kind: 'bar', parts: 'x' }, ok), null); assert.equal(sharesOf({ kind: 'bar', parts: [{ label: '', share: 0.5 }] }, ok), null);
    assert.equal(sharesOf({ kind: 'bar', parts: Array.from({ length: 13 }, () => ({ label: 'x', share: 0.1 })) }, ok), null, 'more parts than a bar holds');
    assert.deepEqual(sharesOf({ kind: 'bar', parts: [{ label: 'A', share: 0.5, most: 1 }, { label: 'B', share: 0.5 }] }, ok), { kind: 'bar', parts: [{ label: 'A', share: 0.5 }, { label: 'B', share: 0.5 }] }, 'a range is a ruler\'s only');
    const sum = sharesOf({ kind: 'pie', parts: [{ label: 'A', share: 0.5 }, { label: 'B', share: 0.25 }, { label: 'C', share: 0.1 }] }, ok).parts.reduce((a, x) => a + x.share, 0); assert.ok(Math.abs(sum - 1) < 1e-9); });
});

// ---------- through the reply route: the entry keeps them; "this page" from the data view ----------
describe('through the reply', () => {
  const NOW = new Date().toISOString(); let n = 0; const host = 'main--demo--example.aem.page';
  const view = (clicks, { ua = 'desktop:mac', media = [], enter = 'https://www.google.com/' } = {}) => ({ id: `b${n += 1}`, url: `https://${host}/attend`, time: NOW, timeSlot: NOW, userAgent: ua, weight: 100,
    events: [{ checkpoint: 'enter', source: enter }, ...media.map((target) => ({ checkpoint: 'viewmedia', target: `https://${host}/${target}` })), ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
  const times = (k, f) => [...Array(k)].map(f);
  const PAGE = { blocks: [{ block: 'hero', text: 'Come along', selector: 'main .hero', links: [], media: [{ file: 'm1.jpg', alt: 'A crowd at the door' }], heads: ['Come along'] }, { block: 'cards', text: 'What is on', selector: 'main .cards', links: [{ to: '/attend/talks', text: 'Talks' }], media: [{ file: 'm2.jpg', alt: 'Talks on stage' }], heads: ['What is on'] }] };
  const views = [...times(30, () => view([], { media: ['a-crowd-at-the-door.jpeg'] })), ...times(8, () => view([['a.card', '/attend/talks']], { media: ['a-crowd-at-the-door.jpeg', 'talks-on-stage.jpeg'] })), ...times(62, () => view([], { ua: 'mobile:ios', media: ['a-crowd-at-the-door.jpeg'], enter: 'https://www.facebook.com/' }))];
  const thread = () => ({ id: 't_q1', sourceId: null, kind: 'designer', selector: 'main', label: 'Page', createdAt: NOW, resolved: false, entries: [] });
  // a page with a usage data key, its visits kept, and (read: true) its data view made as the signals make it
  const seeded = async (llm, { read = true } = {}) => { const ctx = { ...makeCtx({ llm, seed: { [THREADS_KEY]: [thread()], [`optelkey:${host}`]: { key: 'k'.repeat(30), at: NOW }, [`optelpack3:${host}/attend`]: { ...packOf(views, { domain: host, path: '/attend', days: 30 }), at: NOW } } }), sharedKeyOk: async () => true };
    if (read) { const r = await post(ctx, 'variants/data', { page: PAGE }); for await (const _ of r.stream); } return ctx; };
  const reply = (ctx, text) => quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_q1', text, agent: 'optel' }); assert.ok(r.stream, JSON.stringify(r.body)); const events = []; for await (const ev of r.stream) events.push(ev); await r.job; return events; });
  const toolResult = (llm) => JSON.parse(llm.requests[1].messages.at(-1).content.find((b) => b.type === 'tool_result').content);

  test('this page is answered from all its visits when no read section by section is kept', async () => {
    const llm = stub('<note>About 10,000 views, 62% on phones.</note><figure>{"value":10000,"unit":"views","label":"views of this page","days":30,"sampled":100}</figure>'); const ctx = await seeded(llm);
    const events = await reply(ctx, 'How many views does this page get?'); const here = toolResult(llm);
    assert.match(here.read, /^all its visits, read together/); assert.equal(here.facts.views, 10000); assert.equal(here.facts.sampled, 100); assert.equal(here.facts.days, 30); assert.deepEqual(here.facts.devices, [{ device: 'mobile', share: 0.62 }, { device: 'desktop', share: 0.38 }]);
    assert.equal(here.facts.does.reduce((a, x) => a + x.share, 0).toFixed(4), '1.0000'); assert.deepEqual(here.sections.map((x) => [x.n, x.block, x.heading, x.reach]), [[1, 'hero', 'Come along', 1], [2, 'cards', 'What is on', 0.08]]); assert.deepEqual(here.sections[1].clicked, [{ to: '/attend/talks', text: 'Talks', share: 0.08 }]);
    const res = events.find((e) => e.type === 'result'); assert.equal(res.entry.author, 'optel'); assert.equal(res.entry.text, 'About 10,000 views, 62% on phones.');
    assert.deepEqual(res.entry.figure, { value: 10000, unit: 'views', label: 'views of this page', days: 30, sampled: 100 }, 'the entry keeps the figure');
    const kept = (await ctx.store.get(THREADS_KEY))[0].entries.at(-1); assert.deepEqual(kept.figure, res.entry.figure); assert.ok(!('shares' in kept)); });
  test('the shares are kept on the entry too', async () => {
    const llm = stub('<note>Most visits are on phones.</note><shares>{"kind":"bar","of":"visits","parts":[{"label":"Phones","share":0.62},{"label":"Desktop","share":0.38}]}</shares>'); const ctx = await seeded(llm);
    const res = (await reply(ctx, 'What devices?')).find((e) => e.type === 'result'); assert.deepEqual(res.entry.shares, { kind: 'bar', of: 'visits', parts: [{ label: 'Phones', share: 0.62 }, { label: 'Desktop', share: 0.38 }] }); assert.ok(!('figure' in res.entry)); });
  test('a read section by section, where one is kept, is still what "this page" is', async () => {
    const llm = stub('<note>About 6,200 views on phones.</note>'); const ctx = await seeded(llm);
    await ctx.store.put(`optelread:${PID}:mobile`, { summary: 'A made-up read.', facts: { estViews: 6200, deviceShare: 0.62, bundles: 62, days: 30, channels: [], bounce: 1, consentShown: 0 }, sections: [{ n: 1, heading: 'Come along', block: 'hero', reach: 1, clicks: 0 }] });
    await reply(ctx, 'How many views?'); const here = toolResult(llm); assert.equal(here.device, 'mobile'); assert.equal(here.summary, 'A made-up read.'); assert.ok(!('read' in here)); });
  test('neither kept: the tool says the page has not been read, as before', async () => {
    const llm = stub('<note>This page has not been read yet.</note>'); const ctx = await seeded(llm, { read: false }); await reply(ctx, 'How many views?'); assert.deepEqual(toolResult(llm), { note: 'This page has not been read on this device yet.' }); });
});

describe('this page from the data view (hereOfData)', () => {
  test('a data view: its facts and each block with its reach, top to bottom; a range where it has one; never a guess where it has none', () => {
    const d = { facts: { views: 900, days: 30, sampled: 40, bounce: 0.5, devices: [{ device: 'mobile', share: 0.6 }, { device: 'desktop', share: 0.4 }] }, sections: [{ block: 'hero', saw: 1, clicked: 0.2 }, { block: 'cards', text: 'Three ways', saw: 0.3, most: 0.4, clicked: 0.1, dead: [{ part: 'picture', selector: '.a img', share: 0.45, views: 0.1 }] }, { block: 'faq', saw: null, clicked: 0.05 }] };
    const h = hereOfData(d, [{ status: 'red', title: 'x' }]); assert.deepEqual(h.facts, d.facts); assert.deepEqual(h.issues, [{ status: 'red', title: 'x' }]);
    assert.deepEqual(h.sections, [{ n: 1, block: 'hero', reach: 1, clicks: 0.2 }, { n: 2, block: 'cards', heading: 'Three ways', reach: 0.3, reachAtMost: 0.4, clicks: 0.1, clicksThatGoNowhere: [{ part: 'picture', share: 0.45 }] }, { n: 3, block: 'faq', reach: null, clicks: 0.05 }]); });
  test('it stays small: every block keeps its reach and clicks; the 12 blocks clicked most say the 2 things clicked most and their clicks that go nowhere; no numbers per device a block', () => {
    const dev = (saw, clicked) => ({ mobile: { saw, clicked, sampled: 48 }, desktop: { saw, clicked, sampled: 72 } });
    const d = { facts: { views: 12000, days: 30, sampled: 120, bounce: 0.4, devices: [{ device: 'mobile', share: 0.4 }, { device: 'desktop', share: 0.6 }], does: [{ key: 'left', share: 0.4 }, { key: 'went', share: 0.6 }], channels: [{ name: 'Google search', share: 1 }] },
      sections: Array.from({ length: 24 }, (_, i) => ({ block: `block-${i}`, at: i, text: `Heading number ${i} of the page`, selector: `main .block-${i}`, saw: +(1 - i / 30).toFixed(2), most: 1, clicked: +((i % 6) / 20).toFixed(2), devices: dev(0.5, 0.1),
        targets: Array.from({ length: 4 }, (_, k) => ({ to: `/section-${i}/a-rather-long-path-${k}`, text: `Link ${k} of block ${i}`, share: 0.03 })), dead: Array.from({ length: 3 }, (_, k) => ({ part: 'picture', selector: `.block-${i} img:nth-child(${k})`, share: 0.2, views: 0.01 })) })) };
    const h = hereOfData(d, []); const size = JSON.stringify(h).length; assert.ok(size < 6500, `${size} characters`); // (about the most it can be: 24 blocks, each with a range, 12 with both details: 6,167 characters, where it was 16,615)
    assert.deepEqual(h.sections.map((x) => [x.n, x.block, x.reach, x.clicks]), d.sections.map((x, i) => [i + 1, x.block, x.saw, x.clicked]), 'every block, top to bottom, with its reach and clicks');
    assert.ok(h.sections.every((x) => !('devices' in x))); assert.deepEqual(h.facts.devices, d.facts.devices, 'the page\'s devices are in its facts');
    const named = h.sections.filter((x) => x.clicked); assert.equal(named.length, 12); assert.ok(named.every((x) => x.clicked.length === 2)); assert.deepEqual(named[0].clicked[0], { to: '/section-3/a-rather-long-path-0', text: 'Link 0 of block 3', share: 0.03 });
    assert.ok(Math.min(...named.map((x) => x.clicks)) >= Math.max(...h.sections.filter((x) => !x.clicked).map((x) => x.clicks)), 'the blocks clicked most'); assert.ok(named.every((x) => x.clicksThatGoNowhere.length === 2)); assert.ok(h.sections.every((x) => !!x.clicked === !!x.clicksThatGoNowhere));
    assert.ok(!('clicked' in hereOfData({ facts: { views: 9, sampled: 9 }, sections: [{ block: 'hero', saw: 1, clicked: 0, targets: [{ to: '/a', share: 0.01 }] }] }).sections[0]), 'a block nobody clicked names nothing');
    // a long heading and a long address are cut
    const long = hereOfData({ facts: { views: 9, sampled: 9 }, sections: [{ block: 'hero', text: 'x'.repeat(200), saw: 1, clicked: 0.5, targets: [{ to: `/${'a'.repeat(300)}`, text: 'y'.repeat(80), share: 0.5 }] }] });
    assert.equal(long.sections[0].heading.length, 60); assert.equal(long.sections[0].clicked[0].to.length, 80); assert.equal(long.sections[0].clicked[0].text.length, 40); });
  test('what an audiences skill sized; nothing kept, or something that is no view: null', () => {
    const a = hereOfData({ audiences: [{ label: 'Regulars', share: 0.4, sampled: 30, didNothing: 0.2, topClicks: [] }], facts: { views: 500, sampled: 60 } }); assert.deepEqual(a.audiences, [{ label: 'Regulars', share: 0.4, sampled: 30, didNothing: 0.2 }]); assert.equal(a.facts.views, 500);
    for (const bad of [null, undefined, 'x', {}, { facts: {} }, { facts: { views: 3 } }]) assert.equal(hereOfData(bad), null); });
});

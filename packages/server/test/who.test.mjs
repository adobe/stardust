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
// Who a request is for, and what its output is called (docs/AGENT.md, "Who a request is for"): read from the request in code. Found in a
// review: a plain change asked for everyone ("make the hero's heading say plainly what … offers") on a page whose usage data named a large
// group came back planned "for" that group, with a look for phones only, and its record called it a "page version for phone visitors from
// … ads". The group came from the page's findings, through the agent; the server wrote it into the record. Reproduced here with an engine
// that answers as the model did: the server now keeps the request for everyone, names the draft by the request's words, and refuses the
// look for one device.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { engineHost } from '../src/handlers.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { whoOf, requestName, titleOf } from '../src/designer.mjs';
import { BRIEF_RULES } from '../src/records.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID } from './helpers.mjs';

const GROUPS = ['Phone visitors from Facebook ads', 'Phone visitors from Google ads', 'Desktop visitors from direct visits'];
const ASK = 'Make the hero\'s heading say plainly what the event offers';

describe('who a request is for, read from its words', () => {
  test('no group named: the request is for every visitor, whatever groups the data knows', () => {
    for (const t of [ASK, 'try a bolder hero', 'Try a calmer savings section', 'More visitors see the login block.', 'Make it for everyone', 'Show the offer for 30 days']) assert.deepEqual(whoOf(t, { groups: GROUPS }), {}, t); });
  test('a group the data knows is named when every word that tells it apart is in the request', () => {
    assert.deepEqual(whoOf('Make a version for phone visitors from Facebook ads with a bigger button', { groups: GROUPS }), { group: 'Phone visitors from Facebook ads', device: true });
    assert.deepEqual(whoOf('Make the hero work harder for visitors coming from Google ads on their phones', { groups: GROUPS }), { group: 'Phone visitors from Google ads', device: true });
    assert.deepEqual(whoOf('A better hero on phones', { groups: GROUPS }), { device: true }, 'a device alone names no group of the data');
    assert.deepEqual(whoOf('A better hero for people on phones', { groups: GROUPS }), { group: 'people on phones', device: true }, 'written as a group, it is the request\'s own'); });
  test('a group written as one ("for … customers who …") is the request\'s, as written; the routing\'s audience comes first', () => {
    assert.deepEqual(whoOf('A calmer page for existing customers who log in every day.'), { group: 'existing customers who log in every day' });
    assert.deepEqual(whoOf(ASK, { groups: GROUPS, audience: '  Members   renewing ' }), { group: 'Members renewing' });
    assert.deepEqual(whoOf('Make the button bigger on phones'), { device: true }); });
  test('the name of what one request makes: its own words, the first line without its last full stop, cut at a word when long', () => {
    assert.equal(requestName(`${ASK}.`), ASK); assert.equal(requestName('  try a   bolder hero!\n\nFrom the data: …'), 'try a bolder hero'); assert.equal(requestName(''), '');
    const long = requestName('A very long request that goes on and on about the hero and its heading and its button and everything else on the page.'); assert.ok(long.length <= 80 && long.endsWith('…') && !/\s…$/.test(long), long); assert.match(long, /^A very long request that goes on and on about the hero and its heading and its/); });
  test('in the new interface it is shown by the title Stardust gave it, never one that names a group or a device nobody asked for', () => {
    assert.equal(titleOf('The event, said plainly.', ASK, { groups: GROUPS }), 'The event, said plainly');
    for (const t of ['For phone visitors from Facebook ads', 'A calmer page for members', 'The hero on phones', '']) assert.equal(titleOf(t, ASK, { groups: GROUPS }), '', t);
    assert.equal(titleOf('Plainer for phone visitors from Facebook ads', 'Make the heading plainer for phone visitors from Facebook ads', { groups: GROUPS }), 'Plainer for phone visitors from Facebook ads'); });
  test('memory\'s rules say it: nothing remembered decides who a request is for', () => { assert.match(BRIEF_RULES, /Who a request is for is the request's to say\. Nothing in memory narrows a change to a group of visitors or to one device/); });
});

// the page as on the day of the review: its usage data names a group that is most of its visits; an earlier run made variants for groups
const DATA = { facts: { views: 17500, days: 3, sampled: 175, bounce: 0.914, devices: [{ device: 'mobile', share: 0.874 }, { device: 'desktop', share: 0.126 }] }, flow: null, sections: [],
  groups: [{ key: 'mobile|Facebook ads', device: 'mobile', channel: 'Facebook ads', share: 0.795, bounce: 0.975, topBlock: 'hero', label: 'Phone visitors from Facebook ads' }, { key: 'mobile|Google ads', device: 'mobile', channel: 'Google ads', share: 0.119, bounce: 0.667, topBlock: 'hero', label: 'Phone visitors from Google ads' }], source: { domain: 'www.example.com', path: '/attend' } };
// (what the usage data's box held, sent with the request by an overlay from before)
const GIVEN = 'From this page\'s usage data:\n- Phone visitors from Facebook ads: 79% of visits; 98% leave without a click; most clicks in hero.\n- Phone visitors from Google ads: 12% of visits; 67% leave without a click; most clicks in hero.';
const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us.</p>\n</div>\n</div>\n</div>\n</div>';
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '' }];
const USAGE = { 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } };
// the engine, answering as the model did that day: a plan "for" the data's largest group, a look for phones, the draft for that group
async function run(body, { llm = null } = {}) {
  const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], [`variantsdata:${PID}`]: DATA, ...USAGE }, llm }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const calls = []; const said = {};
  const engine = { async start(o) { calls.push(o);
      await host.made(o.doc, 'plans', { variants: JSON.stringify([{ slug: 'plain-offer', title: 'The event, said plainly', for: 'Phone visitors from Facebook ads', intent: 'The hero says plainly what the event offers, so phone visitors arriving from ads know at once.', changes: [{ kind: 'content', what: 'The heading states the offer.', section: 0, choice: true }, { kind: 'design', block: 'hero', name: 'plain-offer', what: 'A heavier headline', section: 0, choice: true }] }]) }, 'c0');
      said.phone = (await host.made(o.doc, 'look', { block: 'hero', class: 'plain-offer', note: 'A heavier headline on phones.', device: 'phone', css: '.hero.plain-offer h1 { font-weight: 700; }' }, 'c1')).text;
      said.all = (await host.made(o.doc, 'look', { block: 'hero', class: 'plain-offer', note: 'A heavier headline.', css: '.hero.plain-offer h1 { font-weight: 700; }' }, 'c2')).text;
      await host.made(o.doc, 'variant', { slug: 'plain-offer', title: 'Attend', intent: 'The hero now says plainly what the event offers.', audience: 'Phone visitors from Facebook ads', signals: 'Phone visitors from Facebook ads are 80% of visits.', sections: JSON.stringify([{ from: 0, look: { block: 'hero', class: 'plain-offer' } }]) }, 'c3');
      host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
    tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One draft.', progress: (k, s) => host.progress(k, s) };
  host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
  const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { blocks: ['hero'], rendered: DRAWN, plain: PLAIN, ...body }); const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; });
  const t = (await stored(ctx)).at(-1); const recs = await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: [PID] });
  return { ctx, calls, said, set: ev.at(-1).set, thread: t, plan: t.entries.find((e) => e.plans)?.plans.items[0], variant: t.entries.find((e) => e.variant)?.variant, look: t.entries.find((e) => e.proposal?.reach?.look)?.proposal, record: recs.find((r) => r.step === 'run') };
}
// the words call of a record, renaming the draft as it did that day
const RENAMING = { messages: { create: async () => ({ content: [{ type: 'text', text: JSON.stringify({ changes: [{ n: 1, what: 'Event page version for phone visitors from Facebook ads, heading rewritten.', why: 'Heading should say plainly what the event offers.' }, { n: 2, what: 'Heading states the offer.', why: '' }], ruledOut: [], prefs: [], open: '' }) }] }) } };

describe('a plain change asked for everyone, on a page whose data names a group (the review\'s request)', () => {
  test('the draft is for no group, whatever the agent says: its plan, the draft, its record', async () => {
    const r = await run({ followUp: ASK, context: GIVEN, output: 'changed-page' }, { llm: RENAMING });
    assert.equal(r.calls[0].doc.forAll, true); assert.equal(r.calls[0].doc.for, undefined); assert.match(r.calls[0].input, /It is for every visitor of the page, on any device: the request names no group/);
    assert.match(r.calls[0].input, /Phone visitors from Facebook ads: 80% of visits/, 'the group is still in the findings, as evidence');
    assert.equal(r.plan.for, '', 'the plan names no group'); assert.equal(r.variant.audience, '', 'nor the draft'); assert.equal(r.set.variants[0].audience, '');
    const page = r.record.changes.find((c) => c.kind === 'page'); assert.equal(page.what, ASK, 'the record calls it by the request\'s words'); assert.doesNotMatch(JSON.stringify(r.record.changes.map((c) => c.what)), /Facebook|phone visitors/i);
    assert.equal(page.why, 'Heading should say plainly what the event offers.', 'its why is still written by the words call'); assert.equal(page.named, undefined); });
  test('its name is the request\'s words: on the draft, in the set; the agent\'s title stays the page\'s title', async () => {
    const r = await run({ followUp: `${ASK}.`, context: GIVEN, output: 'changed-page' });
    assert.equal(r.variant.name, ASK); assert.equal(r.set.variants[0].name, ASK); assert.equal(r.variant.title, 'Attend'); assert.equal(r.calls[0].doc.name, ASK); assert.equal(r.record.changes[0].what, ASK, 'without a words call too'); });
  test('asked from the new interface, its name is the plan\'s title', async () => { const r = await run({ followUp: `${ASK}.`, context: GIVEN, output: 'changed-page', titled: true });
    assert.equal(r.variant.name, 'The event, said plainly'); assert.equal(r.set.variants[0].name, 'The event, said plainly'); assert.match(r.calls[0].input, /The plan's title is what the creator will see it called/); });
  test('a look for one device is refused, and said why; the same look for every device is made', async () => {
    const r = await run({ followUp: ASK, context: GIVEN, output: 'changed-page' });
    assert.match(r.said.phone, /This request is for every visitor of the page, on any device[\s\S]*Make the look for every device \(leave device out\)[\s\S]*Nothing was made\./);
    assert.doesNotMatch(r.said.all, /Nothing was made/); assert.equal(r.look.reach.look.class, 'plain-offer'); assert.equal(r.look.reach.look.device, undefined); });
  test('the request names the group: the draft is for it, as the request says, and may be for its device', async () => {
    const r = await run({ followUp: 'Make the heading plainer for phone visitors from Facebook ads', output: 'changed-page' });
    assert.equal(r.calls[0].doc.for, 'Phone visitors from Facebook ads'); assert.equal(r.calls[0].doc.forAll, undefined); assert.match(r.calls[0].input, /It is for Phone visitors from Facebook ads, as the request says/);
    assert.equal(r.plan.for, 'Phone visitors from Facebook ads'); assert.equal(r.variant.audience, 'Phone visitors from Facebook ads'); assert.doesNotMatch(r.said.phone, /Nothing was made/, 'a look for phones is the request\'s own');
    assert.equal(r.record.changes[0].what, 'Make the heading plainer for phone visitors from Facebook ads, for Phone visitors from Facebook ads'); });
  test('the request names a device and no group: for everyone on that device, a look for it is made', async () => {
    const r = await run({ followUp: 'Make the heading heavier on phones', output: 'changed-page' });
    assert.equal(r.calls[0].doc.forAll, true); assert.equal(r.calls[0].doc.oneDevice, true); assert.doesNotMatch(r.said.phone, /Nothing was made/); assert.equal(r.variant.audience, ''); });
  test('the audience act or ask\'s routing gives is the run\'s, for a changed page and for variants; else variants keep the groups they are made for', async () => {
    const routed = await run({ followUp: ASK, output: 'changed-page', audience: 'Members renewing' }); assert.equal(routed.plan.for, 'Members renewing'); assert.equal(routed.variant.audience, 'Members renewing');
    const one = await run({ followUp: 'A variant with a plainer heading', n: 1, audience: 'Members renewing' }); assert.equal(one.plan.for, 'Members renewing'); assert.equal(one.variant.audience, 'Members renewing'); assert.equal(one.variant.name, 'The event, said plainly', 'a variant\'s name is its plan\'s');
    const free = await run({ followUp: 'Make variants for the groups in the data', n: 1 }); assert.equal(free.plan.for, 'Phone visitors from Facebook ads'); assert.equal(free.variant.audience, 'Phone visitors from Facebook ads', 'variants are made for groups: the agent names the one each answers'); });
});

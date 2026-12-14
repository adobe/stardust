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
// Page variants (GENERATION.md use case 5): the data view from an Optel pack (signals.mjs), a variant written by the host, the routes.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dataView, blockOfSource, signalsText } from '../src/signals.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

// a pack as optel.mjs makes it: per device, a dictionary and one record per view (w weight, v visit, a source, b blocks seen, c clicks)
const dev = (views) => { const dict = []; const id = (s) => { let i = dict.indexOf(s); if (i < 0) { dict.push(s); i = dict.length - 1; } return i; };
  return { estViews: views.reduce((a, v) => a + v.w, 0), deviceShare: 0.5, dict, views: views.map((v) => ({ w: v.w, v: 1, a: id(v.from), b: v.saw.map(id), c: v.clicks.map(([s, t]) => [id(s), id(t), 0]) })) }; };
const PACK = { days: 30, byDevice: {
  mobile: dev([...Array(6)].map(() => ({ w: 100, from: 'earned:search:google', saw: ['.hero', '.cards'], clicks: [] })).concat([{ w: 100, from: 'earned:search:google', saw: ['.hero'], clicks: [['.hero .button', '/signup']] }])),
  desktop: dev([...Array(5)].map(() => ({ w: 100, from: 'earned:direct', saw: ['.hero', '.cards', '.footer'], clicks: [['.cards .card a', '/blog/x']] })).concat([{ w: 100, from: 'earned:direct', saw: ['.hero'], clicks: [] }])) } };
describe('signals.mjs: the data view', () => {
  test('blocks by their first class; the site\'s chrome is none', () => { assert.equal(blockOfSource('#main .cards .card-body'), 'cards'); assert.equal(blockOfSource('.hero-wrapper'), 'hero'); assert.equal(blockOfSource('.footer a'), null); assert.equal(blockOfSource('div'), null); });
  test('the flow, the blocks seen and clicked, the groups worth a variant and the follow-up they suggest', () => {
    const d = dataView(PACK, { blocks: ['hero', 'cards'] }); assert.equal(d.facts.sampled, 13); assert.equal(d.facts.views, 1300);
    assert.deepEqual(d.sections.map((x) => x.block), ['hero', 'cards']); assert.equal(d.sections[0].saw, 1); assert.equal(d.sections[1].clicked, 0.38);
    const l = (s, t) => d.flow.links.find((x) => x.source === s && x.target === t)?.value; assert.equal(l('from Google search', 'left without a click'), +(600 / 1300).toFixed(4)); assert.equal(l('clicked in cards', 'to /blog'), +(500 / 1300).toFixed(4));
    assert.deepEqual(d.groups.map((g) => [g.label, g.share, g.bounce, g.topBlock]), [['Phone visitors from Google search', 0.538, 0.857, 'hero'], ['Desktop visitors from direct visits', 0.462, 0.167, 'cards']]);
    assert.match(d.followUp, /^Make 2 variants of this page, one for each group: Phone visitors from Google search \(54% of visits, 86% leave without a click, most clicks in hero\)/);
    assert.match(signalsText(d), /Groups worth a variant: Phone visitors from Google search: 54% of visits/); });
});

const thread = () => ({ id: 't_v', kind: 'designer', selector: 'main', label: 'Variants', createdAt: 'x', entries: [{ id: 'e_v1', author: 'designer', text: 'variants', at: 'x' }] });
const DOC = { kind: 'variants', threadId: 't_v', pageId: PID, url: URL_ATTEND, space: '', path: '/attend', pageMeta: { template: 'www-home' }, variantsBase: '/attend/variants', n: 2, setId: 'vs_1', blocks: ['hero', 'cards'], made: [], packKey: null };
describe('the host: a variant', () => {
  test('a whole page under the page\'s variants, never indexed, pointing at the page, the site\'s own images kept; the same slug replaces it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const origin = new URL(URL_ATTEND).origin;
    const r = await host.made(DOC, 'variant', { slug: 'For Search!', title: 'Attend', intent: 'Leads with the offer.', audience: 'Phone visitors from Google search', signals: '86% leave without a click', html: `<div><div class="hero"><div><div><img src="./media_1a2b3c.jpg?width=750" alt="x"><img src="https://elsewhere.example/a.png"></div></div></div></div>` }, 'c1');
    assert.match(r.text, /Variant "for-search" written for \/attend\/variants\/for-search/); const v = (await stored(ctx))[0].entries.at(-1).variant;
    assert.match(v.html, new RegExp(`<img src="${origin}/media_1a2b3c\\.jpg\\?width=750" alt="x">`)); assert.doesNotMatch(v.html, /elsewhere/); assert.match(v.html, /<div>template<\/div><div>www-home<\/div><\/div><div><div>Robots<\/div><div>noindex, nofollow<\/div>/); assert.match(v.html, /<div>Canonical<\/div><div>https:/);
    assert.equal(v.audience, 'Phone visitors from Google search'); assert.equal(v.setId, 'vs_1');
    await host.made(DOC, 'variant', { slug: 'for-search', title: 'Attend 2', intent: 'x', signals: 'y', html: '<div><p>a</p></div>' }, 'c2'); assert.equal((await stored(ctx))[0].entries.filter((e) => e.variant && !e.variant.replacedBy).length, 1);
    assert.match((await host.made(DOC, 'variant', { slug: 'x', title: 't', intent: 'i', signals: 's', html: '<div><div class="carousel"></div></div>' }, 'c3')).text, /does not have: carousel/); });
});

describe('the routes', () => {
  test('variants are made in a thread of the page; the set is kept with each variant\'s last version; written, each is known by its own page', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store);
    const engine = { async start(o) { await host.made(o.doc, 'variant', { slug: 'for-search', title: 'A', intent: 'Leads with the offer.', signals: 's', html: '<div><p>a</p></div>' }, 'c1'); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One variant.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one for search visitors', n: 1 }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    const set = ev.at(-1).set; assert.equal(ev.at(-1).type, 'set'); assert.match(set.variants[0].path, /^\/attend\/variants\/set-[a-z0-9]{6}\/for-search$/); assert.equal(set.folder, set.variants[0].path.replace(/\/for-search$/, '')); assert.equal(set.variants[0].html, undefined);
    assert.equal((await quiet(() => post(ctx, 'variants', {}))).body.sets.length, 1);
    const w = await quiet(() => post(ctx, 'variants/written', { setId: set.id, urls: { [set.variants[0].path]: 'https://main--site--org.aem.page/attend/variants/for-search' }, branch: 'sl-attend-variants' })); assert.equal(w.body.sets[0].variants[0].url, 'https://main--site--org.aem.page/attend/variants/for-search');
    assert.equal((await quiet(() => post(ctx, 'variants/make', { followUp: '' }))).status, 400); });
});

describe('variants made from what the creator knows', () => {
  test('the plan of every variant, at once; the request says when there is no usage data', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const r = await host.made(DOC, 'plans', { variants: JSON.stringify([{ slug: 'Young Families', title: 'Young families', for: 'parents of young children', what: 'Leads with life insurance basics.' }, { slug: '', title: 'nameless' }]) }, 'p1');
    assert.match(r.text, /^Shown/); const e = (await stored(ctx))[0].entries.at(-1); assert.deepEqual(e.plans.items, [{ slug: 'young-families', title: 'Young families', for: 'parents of young children', what: 'Leads with life insurance basics.' }]);
    assert.match((await host.made(DOC, 'plans', { variants: 'not json' }, 'p2')).text, /not a JSON array/);
    const ctx2 = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host2 = engineHost(ctx2.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host2.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, s) => host2.progress(k, s) };
    host2.attach(engine); ctx2.engine = engine; ctx2.waitUntil = () => {};
    await quiet(async () => { const res = await post(ctx2, 'variants/make', { followUp: 'one per group', context: 'Group A: 40% of members', n: 2 }); for await (const _ of res.stream); });
    assert.match(calls[0].input, /given from elsewhere[\s\S]*Group A: 40% of members/); assert.match(calls[0].input, /There is no usage data for this page/); });
});

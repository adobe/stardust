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
import { sectionsOf, composeVariant, revertVariant, siteLinks, drawnOf, sectionName } from '../src/variant.mjs';
import { contentOf, findContent, contentText, offPattern, usageRecordOf, usageRecordCheck } from '../src/usage.mjs';
import { pageDocOf } from '../src/newpage.mjs';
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
    const d = dataView(PACK, { blocks: ['hero', 'cards'], rendered: DRAWN }); assert.equal(d.facts.sampled, 13); assert.equal(d.facts.views, 1300);
    assert.deepEqual(d.sections.map((x) => x.block), ['hero', 'cards']); assert.equal(d.sections[0].saw, 1); assert.equal(d.sections[1].clicked, 0.38);
    const l = (s, t) => d.flow.links.find((x) => x.source === s && x.target === t)?.value; assert.equal(l('from Google search', 'left without a click'), +(600 / 1300).toFixed(4)); assert.equal(l('clicked in cards', 'to /blog'), +(500 / 1300).toFixed(4));
    assert.deepEqual(d.groups.map((g) => [g.label, g.share, g.bounce, g.topBlock]), [['Phone visitors from Google search', 0.538, 0.857, 'hero'], ['Desktop visitors from direct visits', 0.462, 0.167, 'cards']]);
    assert.match(d.followUp, /^Make 2 variants of this page, one for each group: Phone visitors from Google search \(54% of visits, 86% leave without a click, most clicks in hero\)/);
    assert.match(signalsText(d), /Groups worth a variant: Phone visitors from Google search: 54% of visits/); });
});

const thread = () => ({ id: 't_v', kind: 'designer', selector: 'main', label: 'Variants', createdAt: 'x', entries: [{ id: 'e_v1', author: 'designer', text: 'variants', at: 'x' }] });
const DOC = { kind: 'variants', threadId: 't_v', pageId: PID, url: URL_ATTEND, space: '', path: '/attend', pageMeta: { template: 'www-home' }, variantsBase: '/attend/variants', n: 2, setId: 'vs_1', blocks: ['hero', 'cards'], made: [], packKey: null };
// the page as authored (.plain.html): a hero with a picture and a button, then cards; another page with a section of its own
const PLAIN = { '/attend': `<div>\n<div class="hero">\n<div>\n<div>\n<picture>\n<source srcset="./media_1a2b3c.jpg?width=2000">\n<img loading="lazy" alt="x" src="./media_1a2b3c.jpg?width=750&#x26;format=jpg" width="1600" height="900">\n</picture>\n</div>\n</div>\n<div>\n<div>\n<h1 id="come">Come along</h1>\n<p>Join us for the day.</p>\n<p><strong><a href="/tickets">Get tickets</a></strong></p>\n</div>\n</div>\n</div>\n</div>\n<div class="dark" data-anchor="talks">\n<div class="cards">\n<div><div><p>Talks</p></div></div>\n<div><div><img src="./media_aa.jpg" alt="" width="550" height="300"></div><div><p>A talk</p><p><a href="/a">Read</a></p></div></div>\n<div><div><img src="./media_bb.jpg" alt="" width="550" height="300"></div><div><p>B talk</p><p><a href="/b">Read</a></p></div></div>\n</div>\n</div>`,
  '/other': '<div>\n<h2>Our partners</h2>\n<p>They make it happen.</p>\n</div>' };
// the page's blocks as the canvas sends them, drawn (a run stops without them)
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '.hero { padding: 1rem; }' }, { block: 'cards', classes: [], html: '<div class="cards block"><ul><li><div class="cards-card-body"><p>A</p></div></li></ul></div>', css: '' }];
const plainFetch = async (u) => { const p = new URL(u).pathname.replace(/\.plain\.html$/, ''); return PLAIN[p] ? new Response(PLAIN[p]) : new Response('', { status: 404 }); };
const PLAN = JSON.stringify([{ from: 1, rows: [{ block: 'cards', first: 1, last: 2, html: '<div><div><img src="./media_cc.jpg" alt=""></div><div><p>C talk</p><p><a href="/a">Read</a></p></div></div>' }] },
  { from: 0, edits: [{ find: "Join us for the day.", replace: 'Your day starts here.' }, { find: 'Get tickets', replace: 'Book a seat' }] }, { page: '/other', section: 0 }]);
describe('the host: a variant', () => {
  test('made from the page: its sections reordered, words and items replaced, another page\'s section copied; never indexed, pointing at the page; the same slug replaces it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const origin = new URL(URL_ATTEND).origin;
    const r = await host.made(DOC, 'variant', { slug: 'For Search!', title: 'Attend', intent: 'Leads with the offer.', audience: 'Phone visitors from Google search', signals: '86% leave without a click', sections: PLAN }, 'c1');
    assert.match(r.text, /Variant "for-search" written for \/attend\/variants\/for-search: 3 sections \(the page's 1, 0; copied: \/other 0\)/); const v = (await stored(ctx))[0].entries.at(-1).variant;
    assert.ok(v.html.indexOf('C talk') < v.html.indexOf('Your day starts here.') && v.html.indexOf('Your day starts here.') < v.html.indexOf('Our partners')); assert.doesNotMatch(v.html, /A talk|B talk|Join us/);
    assert.match(v.html, new RegExp(`<img src="${origin}/media_1a2b3c\\.jpg" alt="x">`)); assert.match(v.html, /<div class="section-metadata"><div><div>Style<\/div><div>dark<\/div><\/div><div><div>anchor<\/div><div>talks<\/div>/);
    assert.match(v.html, /<div>template<\/div><div>www-home<\/div><\/div><div><div>Robots<\/div><div>noindex, nofollow<\/div>/); assert.match(v.html, /<div>Canonical<\/div><div>https:/);
    assert.equal(v.audience, 'Phone visitors from Google search'); assert.equal(v.setId, 'vs_1');
    await host.made(DOC, 'variant', { slug: 'for-search', title: 'Attend 2', intent: 'x', signals: 'y', sections: '[{"from": 0}]' }, 'c2'); assert.equal((await stored(ctx))[0].entries.filter((e) => e.variant && !e.variant.replacedBy).length, 1);
    assert.match((await host.made(DOC, 'variant', { slug: 'x', title: 't', intent: 'i', signals: 's', sections: '[{"from": 5}]' }, 'c3')).text, /has no section 5 \(0 to 1\)\. Nothing was written/);
    assert.match((await host.made(DOC, 'variant', { slug: 'x', title: 't', intent: 'i', signals: 's', sections: '[{"html": "<div class=\\"carousel\\"></div>"}]' }, 'c4')).text, /a block made in this run/); });
});

describe('variant.mjs: a variant made from the page', () => {
  const original = sectionsOf(PLAIN['/attend']); const read = async (p) => (PLAIN[p] ? sectionsOf(PLAIN[p]) : null);
  test('the sections as authored: pictures as plain images with their size, the section\'s style written back as its metadata', () => {
    assert.equal(original.length, 2); assert.match(original[0], /<img src="\.\/media_1a2b3c\.jpg" alt="x" width="1600" height="900">/); assert.doesNotMatch(original[0], /<picture>|<source|id="come"/);
    assert.match(original[1], /<div class="section-metadata"><div><div>Style<\/div><div>dark<\/div><\/div><div><div>id<\/div>|<div class="section-metadata"><div><div>Style<\/div><div>dark<\/div><\/div><div><div>anchor/); });
  test('every step checked: words found once, as written (a curly apostrophe for a straight one); structure never changed by an edit; items of the same shape', async () => {
    const ok = await composeVariant([{ from: 0, edits: [{ find: 'Join us for the day.', replace: "It's on." }] }], { original, read }); assert.equal(ok.sections, 1); assert.deepEqual(ok.cut, [1]);
    assert.deepEqual((await composeVariant([{ from: 1 }, { from: 0, edits: [{ find: 'Join us for the day.', replace: 'Come.' }] }, { page: '/other', section: 0 }], { original, read })).changed, [false, true, true], 'a section changed: no source, or words of its own');
    assert.deepEqual((await composeVariant([{ from: 1 }, { from: 0 }, { page: '/other', section: 0 }], { original, read })).from, [1, 0, null], 'each section\'s source on the page, null for one copied or made new');
    const curly = sectionsOf('<div><p>We’re here.</p></div>'); assert.ok((await composeVariant([{ from: 0, edits: [{ find: "We're here.", replace: 'Here.' }] }], { original: curly })).html);
    assert.match((await composeVariant([{ from: 0, edits: [{ find: 'nowhere', replace: 'x' }] }], { original, read })).error, /is not in it, written exactly so/);
    assert.match((await composeVariant([{ from: 1, edits: [{ find: 'Read', replace: 'x' }] }], { original, read })).error, /is in it 2 times/);
    assert.match((await composeVariant([{ from: 0, edits: [{ find: 'Come along', replace: 'x</h1></div></div><div><div class="cards">' }] }], { original, read })).error, /never a section's or a block's structure/);
    assert.match((await composeVariant([{ from: 0 }, { from: 0 }], { original, read })).error, /section 0 is in the plan twice/);
    assert.match((await composeVariant([{ from: 1, rows: [{ block: 'cards', first: 1, last: 2, html: '<div><div><p>no picture</p></div><div><p>x</p></div></div>' }] }], { original, read })).error, /has no picture; every row it replaces has one/);
    assert.match((await composeVariant([{ from: 1, rows: [{ block: 'cards', first: 1, last: 2, html: '<div><div><img src="./media_cc.jpg"></div></div>' }] }], { original, read })).error, /has 1 cell\(s\); the rows it replaces have 2/);
    assert.match((await composeVariant([{ from: 1, rows: [{ block: 'columns', first: 0 }] }], { original, read })).error, /no block "columns" in it \(it has cards, section-metadata\)/);
    assert.match((await composeVariant([{ page: '/nope', section: 0 }], { original, read })).error, /nothing could be read at \/nope/);
    assert.match((await composeVariant('nope', { original, read })).error, /JSON/); });
});

describe('usage.mjs: the site\'s content, for a variant', () => {
  const html = `<div><h1>Retirement Planning</h1><h2>Plan for a comfortable retirement</h2><div class="cards topic"><div><div><picture><img src="./media_11aa.jpg?width=750" width="550" height="300" alt=""></picture></div><div><p>Retirement planning</p><h3><a href="/fp/rp/no-excuses">No Excuses</a></h3><p>It is never too late (or early) to save for retirement.</p><p><a href="/fp/rp/no-excuses">Learn more</a></p></div></div></div><div class="hero landing"><div><div><img src="./media_22bb.jpg" width="1500" height="400" alt="A couple on a dock"></div></div></div></div>`;
  const content = [contentOf('/fp/retirement-planning', html), contentOf('/my-membership', '<div><h1>My Membership</h1></div>')];
  test('a page\'s title, headings, items (picture, label, title, link) and large pictures', () => {
    const c = content[0]; assert.equal(c.title, 'Retirement Planning'); assert.deepEqual(c.items, [{ block: 'cards topic', title: 'No Excuses', label: 'Retirement planning', text: 'It is never too late (or early) to save for retirement.', href: '/fp/rp/no-excuses', img: { src: '/media_11aa.jpg', w: 550, h: 300, alt: '' } }]);
    assert.deepEqual(c.pictures, [{ src: '/media_22bb.jpg', w: 1500, h: 400, alt: 'A couple on a dock' }]); });
  test('found by its words, best first; what the agent reads names each picture with its size', () => {
    const f = findContent(content, 'retirement savings'); assert.equal(f.pages[0].path, '/fp/retirement-planning'); assert.equal(f.items[0].title, 'No Excuses'); assert.equal(f.pictures[0].src, '/media_22bb.jpg');
    const t = contentText(f, 'retirement savings'); assert.match(t, /"No Excuses" \[Retirement planning\] → \/fp\/rp\/no-excuses; picture \.\/media_11aa\.jpg \(550×300\)/); assert.match(t, /\.\/media_22bb\.jpg \(1500×400, "A couple on a dock"\) on \/fp\/retirement-planning/);
    assert.match(contentText(findContent(content, 'zebra'), 'zebra'), /Nothing on the site's pages/); });
});

describe('a store that reads stale right after a run', () => {
  test('the set keeps every variant the run streamed, even when the thread read after it is the thread as it was before', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch });
    const real = ctx.store.get.bind(ctx.store); let before = null; let stale = false; ctx.store.get = async (k) => (stale && k === THREADS_KEY ? JSON.parse(JSON.stringify(before)) : real(k));
    const engine = { async start(o) { before = await real(THREADS_KEY); await host.made(o.doc, 'variant', { slug: 'for-search', title: 'A', intent: 'Leads with the offer.', signals: 's', sections: '[{"from": 1}, {"from": 0}]' }, 'c1'); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
      tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => { stale = true; return 'One variant.'; }, progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one for search visitors', n: 1, blocks: ['hero', 'cards'], rendered: DRAWN }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    assert.ok(ev.some((x) => x.type === 'result' && x.entry.variant), 'the run streamed its variant'); assert.deepEqual(ev.at(-1).set.variants.map((v) => v.slug), ['for-search']); });
});

describe('variants made from what the creator knows', () => {
  test('the plan of every variant, at once (designer.mjs planOf); the request says when there is no usage data', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const r = await host.made(DOC, 'plans', { variants: JSON.stringify([{ slug: 'Young Families', title: 'Young families', for: 'parents of young children', intent: 'Parents find life insurance basics first.', changes: [{ kind: 'structure', what: 'The basics section moves up.', section: 2 }] }, { slug: '', title: 'nameless' }]) }, 'p1');
    assert.match(r.text, /^Shown/); const e = (await stored(ctx))[0].entries.at(-1);
    assert.deepEqual(e.plans.items, [{ slug: 'young-families', title: 'Young families', for: 'parents of young children', intent: 'Parents find life insurance basics first.', what: 'Parents find life insurance basics first.', cites: [], changes: [{ kind: 'structure', what: 'The basics section moves up.', section: 2, cites: [], choice: true }], moments: [] }], 'no findings: a design choice');
    const g = await host.made(DOC, 'plans', { variants: JSON.stringify([{ slug: 'calm', title: 'Calm', intent: 'It reads calmly.', changes: [{ kind: 'design', what: 'more air', choice: true }] }]), assumed: ' the hero is  the block meant ' }, 'p1g'); assert.match(g.text, /^Shown/); assert.equal((await stored(ctx))[0].entries.at(-1).plans.assumed, 'the hero is the block meant');
    assert.match((await host.made(DOC, 'plans', { variants: 'not json' }, 'p2')).text, /not a JSON array/);
    // (two that would read as one page: sent back once and nothing is shown; asked for as they are, they are taken)
    const twins = { variants: JSON.stringify(['a', 'b'].map((slug) => ({ slug, intent: 'x', changes: [{ kind: 'content', what: 'x' }], parts: [{ from: 0 }, { from: 1 }] }))) }; const n = (await stored(ctx))[0].entries.length;
    assert.match((await host.made(DOC, 'plans', twins, 'p3')).text, /^Not shown yet: a and b have the same parts in the same order\./); assert.equal((await stored(ctx))[0].entries.length, n); assert.match((await host.made(DOC, 'plans', twins, 'p4')).text, /^Shown/);
    const ctx2 = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host2 = engineHost(ctx2.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host2.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, s) => host2.progress(k, s) };
    host2.attach(engine); ctx2.engine = engine; ctx2.waitUntil = () => {};
    await quiet(async () => { const res = await post(ctx2, 'variants/make', { followUp: 'one per group', context: 'Group A: 40% of members', n: 2 }); for await (const _ of res.stream); });
    assert.match(calls[0].input, /Content and context the creator gave[^\n]*:\nGroup A: 40% of members/); assert.match(calls[0].input, /The findings it rests on: none/); assert.equal(calls[0].doc.n, 2);
    // no count given: Stardust makes one for each audience it finds in what the creator gave
    // what was pointed at, and what was guessed of the request: told to the run, and kept with it
    await quiet(async () => { const res = await post(ctx2, 'variants/make', { followUp: 'two of this page', n: 2, about: { selector: '#how .accordion', block: 'accordion', label: 'How to apply' }, assumed: ['of the page, not of the block', 7, ' '] }); for await (const _ of res.stream); });
    assert.match(String(calls.at(-1).input?.[0]?.text || calls.at(-1).input), /pointed at a part of the page when they asked: the accordion block \(“How to apply”\)/); assert.deepEqual((await ctx2.store.get('threads:u_main_demo_example_aem_page_attend') || []).at(-1)?.variants.assumed, ['of the page, not of the block']); calls.length = 1;
    await quiet(async () => { const res = await post(ctx2, 'variants/make', { followUp: 'one per audience', context: 'Group A; Group B' }); for await (const _ of res.stream); }); assert.equal(calls[1].doc.n, null); });
});

describe('variants of the page from looks made on a block\'s board', () => {
  const look = (cls, css, more = {}) => ({ id: `e_${cls}`, author: 'stardust', text: `${cls}: a look`, at: '2026-12-28T00:00:00.000Z', node: `look:cards:${cls}`, from: 'block:cards', proposal: { id: `p_${cls}`, callId: 'c0', note: `The ${cls} look`, shown: true, ops: [{ op: 'style', css }], reach: { level: 'variant', block: 'cards', classes: [cls], look: { class: cls, note: `The ${cls} look` } }, ...more } });
  const seedT = () => ({ ...thread(), id: 't_board', entries: [look('night', '.cards.night { color: white; }'), look('dawn', '.cards.dawn { color: black; }')] });
  const run = async (ctx, calls, body) => { const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const said = [];
    const engine = { async start(o) { calls.push(o); said.push(await host.made(o.doc, 'plans', { variants: JSON.stringify(['night', 'dawn'].map((slug) => ({ slug, title: slug, intent: 'x', changes: [{ kind: 'design', what: 'the look', block: 'cards', name: slug }], parts: [{ from: 0 }, { from: 1 }] }))) }, 'pl'));
      for (const c of ['night', 'dawn']) said.push(await host.made(o.doc, 'variant', { slug: c, title: c, intent: 'x', signals: 's', sections: JSON.stringify([{ from: 0 }, { from: 1, look: { block: 'cards', class: c } }]) }, `v_${c}`)); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
      tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Two variants.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    return quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one with each', n: 2, blocks: ['hero', 'cards'], rendered: DRAWN, ...body }); if (!r.stream) return { r, said }; const ev = []; for await (const x of r.stream) ev.push(x); await r.job; return { ev, said }; }); };
  test('the looks are given to the run as they are: their code told and drawn, none made again; the board\'s own stay', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedT()] } }); const calls = []; const { ev, said } = await run(ctx, calls, { looks: ['look:cards:night', 'look:cards:dawn'] });
    const input = String(calls[0].input?.[0]?.text || calls[0].input); assert.match(input, /1\. the look "night" of the cards block: The night look\nIts CSS:\n\.cards\.night \{ color: white; \}\n2\. the look "dawn"/); assert.match(input, /do not make, rename or change it/);
    assert.match(said[0].text, /^Shown/, 'two pages with the same parts: what was asked'); assert.doesNotMatch(said[1].text, /Nothing was written/);
    const { set } = ev.at(-1); assert.deepEqual(set.variants.map((v) => v.looks.map((l) => l.class)), [['night'], ['dawn']]); assert.deepEqual(set.made.looks.map((l) => [l.class, l.css]), [['night', '.cards.night { color: white; }'], ['dawn', '.cards.dawn { color: black; }']]);
    const [board, mine] = await stored(ctx); assert.deepEqual(board.entries.map((e) => e.proposal.id), ['p_night', 'p_dawn'], 'the board\'s own'); assert.ok(board.entries.every((e) => !e.proposal.replacedBy));
    const given = mine.entries.filter((e) => e.given); assert.equal(given.length, 2); assert.ok(given.every((e) => !e.proposal.callId && !/^p_(night|dawn)$/.test(e.proposal.id)), 'copies, with ids of their own'); });
  test('one that is not there any more: nothing is made', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedT()] } }); const calls = [];
    for (const looks of [['look:cards:gone'], ['look:cards:night', 'nonsense'], []]) { const { r } = await run(ctx, calls, { looks }); assert.equal(r.status, 409); } assert.equal(calls.length, 0); assert.equal((await stored(ctx)).length, 1); });
});

// Creative variants: each shows its intent through new design at one or two signature moments (a new look of a site's block, or a new block),
// made in the run and checked as the canvas checks them; the rest of the page stays the page's own.
describe('variant.mjs: a signature moment, a look made in the run', () => {
  const original = sectionsOf(PLAIN['/attend']); const looks = [{ block: 'hero', class: 'member-welcome' }];
  test('a plan step puts the look on that block of the section: its class added, nothing else changed', async () => {
    const v = await composeVariant([{ from: 0, look: { block: 'hero', class: 'member-welcome' }, edits: [{ find: 'Join us for the day.', replace: 'Welcome back.' }] }, { from: 1 }], { original, looks });
    assert.ok(v.html, v.error); assert.match(v.html, /<div class="hero member-welcome">/); assert.match(v.html, /Welcome back\./); assert.deepEqual(v.looked, [{ block: 'hero', class: 'member-welcome', section: 0 }]);
    assert.equal((v.html.match(/class="hero/g) || []).length, 1); });
  test('only a look made in this run, only on a block the section has', async () => {
    assert.match((await composeVariant([{ from: 0, look: { block: 'hero', class: 'bold' } }], { original, looks })).error, /"bold" is no look of hero made in this run \(hero member-welcome\): make it first with make_look/);
    assert.match((await composeVariant([{ from: 1, look: { block: 'hero', class: 'member-welcome' } }], { original, looks })).error, /no block "hero" in it for the look member-welcome \(it has cards/);
    assert.match((await composeVariant([{ from: 0, look: { block: 'hero', class: 'member-welcome' } }], { original })).error, /none yet/); });
  test('a block made in the run, as a section of its own; the variant says which', async () => {
    const v = await composeVariant([{ html: '<div class="member-strip"><div><div><p>Your benefits</p></div></div></div>' }, { from: 0 }], { original, made: ['member-strip'] });
    assert.deepEqual(v.newBlocks, ['member-strip']); assert.deepEqual(v.cut, [1]); });
});

describe('the usage check: a look made in the run is new design, not a way the site never writes the block', () => {
  const usage = { hero: { total: 5, combos: { '': 3, dark: 2 }, examples: {} } };
  test('offPattern lets a fresh look through on top of a way the site writes the block, and only for its block', () => {
    assert.match(offPattern(usage, 'hero', ['member-welcome']), /never writes it so/);
    assert.equal(offPattern(usage, 'hero', ['member-welcome'], { fresh: [{ block: 'hero', class: 'member-welcome' }] }), null);
    assert.equal(offPattern(usage, 'hero', ['dark', 'member-welcome'], { fresh: [{ block: 'hero', class: 'member-welcome' }] }), null);
    assert.match(offPattern(usage, 'hero', ['member-welcome'], { fresh: [{ block: 'cards', class: 'member-welcome' }] }), /never writes it so/);
    assert.match(offPattern(usage, 'hero', ['wide', 'member-welcome'], { fresh: [{ block: 'hero', class: 'member-welcome' }] }), /wide is no look of it/); });
  test('pageDocOf passes it to the check', () => {
    const page = { title: 'T', html: '<div><div class="hero member-welcome"><div><div><h1>Hi</h1></div></div></div></div>' };
    assert.match(pageDocOf(page, { known: new Set(['hero']), usage }).error, /never writes them/);
    assert.ok(pageDocOf(page, { known: new Set(['hero']), usage, fresh: [{ block: 'hero', class: 'member-welcome' }] }).html); });
});

describe('the host: a variants run makes its looks and blocks', () => {
  const setup = () => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} }, cards: { total: 3, combos: { '': 3 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } } });
    return { ctx, host: engineHost(ctx.store, {}, { fetch: plainFetch }) }; };
  test('the plan keeps each variant\'s design changes as the board\'s moments (a look of a block, a new block), shown in the plan\'s words', async () => {
    const { ctx, host } = setup();
    const r = await host.made({ ...DOC, n: 1 }, 'plans', { variants: JSON.stringify([{ slug: 'members', title: 'Members', for: 'existing members', intent: 'Members find their benefits first.', changes: [{ section: 0, kind: 'design', block: 'hero', name: 'Member Welcome', what: 'A welcome-back hero with a member card', choice: true }, { kind: 'block', name: 'member-strip', what: 'Shortcuts to benefits', why: 'no block lists shortcuts' }, { kind: 'content', what: 'The hero line speaks to members', choice: true }] }]) }, 'p1');
    assert.match(r.text, /^Shown/); assert.doesNotMatch(r.text, /Check:/); const e = (await stored(ctx))[0].entries.at(-1);
    assert.deepEqual(e.plans.items[0].changes.map((c) => c.kind), ['content', 'design', 'block'], 'in a designer\'s order');
    assert.deepEqual(e.plans.items[0].moments[0], { section: 0, kind: 'look', block: 'hero', name: 'member-welcome', what: 'A welcome-back hero with a member card', why: '' }); assert.equal(e.plans.items[0].moments.length, 2);
    assert.match(e.text, /Members \(Members find their benefits first\.\)/); });
  test('make_look in a variants run: a look of the block named, scoped to it and checked; then a variant puts it on that block and passes the usage check', async () => {
    const { ctx, host } = setup();
    const r = await host.made(DOC, 'look', { block: 'hero', class: 'member-welcome', note: 'A welcome for members.', css: '.member-welcome h1 { color: red; } .hero.member-welcome { padding: 2rem; }' }, 'l1');
    assert.match(r.text, /Look "member-welcome" made, scoped to \.hero\.member-welcome: put it on the hero of a variant's section with "look": \{"block": "hero", "class": "member-welcome"\}/);
    const pr = (await stored(ctx))[0].entries.at(-1).proposal; assert.equal(pr.reach.block, 'hero'); assert.equal(pr.reach.look.class, 'member-welcome');
    assert.ok(pr.ops.every((o) => o.op !== 'style' || o.css.split('}').filter((x) => x.includes('{')).every((rule) => /\.hero\.member-welcome/.test(rule))), 'every rule scoped to the look');
    const v = await host.made(DOC, 'variant', { slug: 'members', title: 'Attend', intent: 'For members.', signals: 'Given: members', sections: JSON.stringify([{ from: 0, look: { block: 'hero', class: 'member-welcome' } }, { from: 1 }]) }, 'v1');
    assert.match(v.text, /Variant "members" written/); assert.match(v.text, /Made in this run and shown in it: the look member-welcome on hero \(section 0\)/);
    const ve = (await stored(ctx))[0].entries.at(-1).variant; assert.match(ve.html, /class="hero member-welcome"/); assert.deepEqual(ve.looks, [{ block: 'hero', class: 'member-welcome', section: 0 }]);
    // a variant that is not in the plan is written, and told so
    assert.match((await host.made(DOC, 'variant', { slug: 'plain', title: 'Attend', intent: 'x', signals: 'y', sections: '[{"from": 1}, {"from": 0}]' }, 'v2')).text, /It is not in the plan/); });
  test('a look is of one of the site\'s blocks, never of one made in the run, never a look the block has; its script finds it by its class', async () => {
    const { ctx, host } = setup();
    assert.match((await host.made(DOC, 'look', { block: 'carousel', class: 'x', note: 'n', css: '.carousel.x{}' }, 'l1')).text, /"carousel" is not one of the site's blocks/);
    const ctx2 = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), entries: [...thread().entries, { id: 'e_b', author: 'stardust', text: 'b', at: 'x', proposal: { id: 'p_b', ops: [], block: { name: 'member-strip' } } }] }] } });
    assert.match((await engineHost(ctx2.store, {}, { fetch: plainFetch }).made(DOC, 'look', { block: 'member-strip', class: 'x', note: 'n', css: '.member-strip.x{}' }, 'l2')).text, /was made in this run/);
    assert.match((await host.made(DOC, 'look', { block: 'hero', class: 'glow', note: 'n', css: '.hero.glow{color:red}', js: 'fetch("https://evil.example/x")' }, 'l3')).text, /script cannot run|must find its blocks/);
    // a class the block already has on the site takes another name
    const ctx3 = makeCtx({ seed: { [THREADS_KEY]: [thread()], 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { dark: 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } } });
    const r = await engineHost(ctx3.store, {}, { fetch: plainFetch }).made(DOC, 'look', { block: 'hero', class: 'dark', note: 'n', css: '.hero.dark{color:red}' }, 'l4'); assert.match(r.text, /Look "dark-2" made/); void ctx; });
  test('the set keeps the looks and blocks its variants use, for the canvas to draw them', async () => {
    const entries = [{ proposal: { reach: { level: 'variant', block: 'hero', classes: ['member-welcome'], look: { class: 'member-welcome', note: 'n' } }, ops: [{ op: 'style', css: '.hero.member-welcome{padding:1rem}' }] } },
      { proposal: { reach: { level: 'variant', block: 'cards', classes: ['unused'], look: { class: 'unused' } }, ops: [{ op: 'style', css: '.cards.unused{}' }] } },
      { proposal: { block: { name: 'member-strip', js: 'export default function decorate(){}' }, ops: [{ op: 'style', css: '.member-strip{display:grid}' }] } }];
    const { variantsMade } = await import('../src/handlers.mjs'); const m = variantsMade(entries);
    assert.deepEqual(m.looks.map((x) => [x.block, x.class, x.css]), [['hero', 'member-welcome', '.hero.member-welcome{padding:1rem}'], ['cards', 'unused', '.cards.unused{}']]);
    assert.deepEqual(m.blocks.map((b) => [b.name, b.css]), [['member-strip', '.member-strip{display:grid}']]); });
});

describe('a written variant\'s own page draws what was made for it', () => {
  test('variants/written keeps, per variant, the looks and blocks it uses; variants/explain gives them to its page', async () => {
    const look = { block: 'hero', class: 'member-welcome', note: 'n', css: '.hero.member-welcome{padding:1rem}', js: '' }; const other = { block: 'cards', class: 'retirement-path', note: 'n', css: '.cards.retirement-path{}', js: '' };
    const set = { id: 'vs_1', folder: '/attend/variants/set-1', at: 'x', variants: [{ path: '/attend/variants/set-1/members', slug: 'members', looks: [{ block: 'hero', class: 'member-welcome', section: 0 }], blocks: [] }, { path: '/attend/variants/set-1/planners', slug: 'planners', looks: [{ block: 'cards', class: 'retirement-path', section: 2 }], blocks: [] }], made: { looks: [look, other], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], [`variants:${PID}`]: [set] } });
    const origin = new URL(URL_ATTEND).origin; const w = await post(ctx, 'variants/written', { setId: 'vs_1', urls: { '/attend/variants/set-1/members': `${origin}/attend/variants/set-1/members` } }); assert.equal(w.status, 200);
    const ex = await post(ctx, 'variants/explain', { url: `${origin}/attend/variants/set-1/members` }); assert.deepEqual(ex.body.variant.made, { looks: [look], blocks: [] });
    const ex2 = await post(ctx, 'variants/explain', { url: `${origin}/attend/variants/set-1/planners` }); assert.deepEqual(ex2.body.variant.made.looks.map((x) => x.class), ['retirement-path']); });
});

describe('a look for a variant is written on the block as the site draws it', () => {
  const rendered = [{ block: 'hero', classes: ['dark'], html: '<div class="hero dark block" data-block-name="hero"><div class="hero-inner"><h1>Hi</h1><p class="button-container"><a class="button">Go</a></p></div></div>', css: '.hero .hero-inner { display: grid; }' }];
  test('unmatched names the classes of a look that are nowhere in the drawn markup, never its own, its state classes or values', async () => {
    const { unmatched } = await import('../src/handlers.mjs');
    assert.equal(unmatched('.hero.member-welcome .hero-inner { padding: .5rem } .hero.member-welcome .button:hover { color: red } .hero.member-welcome.is-open {}', rendered, 'hero', 'member-welcome'), '');
    assert.match(unmatched('.hero.member-welcome .hero-content h1 { margin: 0 } .hero.member-welcome .cta-list a {}', rendered, 'hero', 'member-welcome'), /nowhere in the hero block as the site draws it: \.hero-content, \.cta-list \(read_block/);
    assert.equal(unmatched('.cards.x .nope {}', rendered, 'cards', 'x'), '', 'no drawn markup for it: nothing to say'); });
  test('make_look in a variants run says so in its check; the request keeps the page\'s blocks as drawn', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch });
    const r = await host.made({ ...DOC, rendered }, 'look', { block: 'hero', class: 'member-welcome', note: 'n', css: '.hero.member-welcome .hero-copy { color: red; }' }, 'l1');
    assert.match(r.text, /Look "member-welcome" made[\s\S]*Check: [\s\S]*\.hero-copy/); });
});

describe('a review that fixes a look', () => {
  test('a look revised after looking (no page changed) comes back with the set\'s pieces, and the stored set keeps the revision', async () => {
    const lookEntry = (css, id, callId) => ({ id, author: 'stardust', text: 'l', at: `2026-01-01T10:0${id.slice(-1)}:00Z`, proposal: { id: `p${id}`, callId, ops: [{ op: 'style', css }], reach: { level: 'variant', block: 'hero', classes: ['member-welcome'], look: { class: 'member-welcome', note: 'n' } } } });
    const variant = { id: 'e_v', author: 'stardust', text: 'v', at: '2026-01-01T10:02:00Z', variant: { setId: 'vs_1', path: '/attend/variants/set-1/members', slug: 'members', title: 'A', html: '<body></body>', looks: [{ block: 'hero', class: 'member-welcome', section: 0 }], blocks: [] } };
    const t = { ...thread(), engine: { conv: 7, sub: 1, done: true }, entries: [...thread().entries, lookEntry('.hero.member-welcome{display:grid}', 'e_1', 'c1'), variant] };
    const set = { id: 'vs_1', threadId: 't_v', doc: { ...DOC, rendered: DRAWN }, at: 'x', variants: [{ path: variant.variant.path, slug: 'members', looks: variant.variant.looks, blocks: [] }], made: { looks: [{ block: 'hero', class: 'member-welcome', css: '.hero.member-welcome{display:grid}' }], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch });
    const asked = []; const engine = { async start(o) { asked.push(o.input); await host.made(o.doc, 'look', { block: 'hero', class: 'member-welcome', note: 'fixed', css: '.hero.member-welcome .x{color:red}' }, 'c9'); host.started(o.doc, { conv: 7, sub: 2 }); return { convId: 7, subId: 2 }; },
      tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Fixed the look.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/review', { setId: 'vs_1', review: { findings: ['members: the hero spills'] } }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    const said = JSON.stringify(asked); assert.doesNotMatch(said, /25 words in all/, 'only where the interface asks for it');
    await quiet(async () => { const r = await post(ctx, 'variants/review', { setId: 'vs_1', review: { findings: ['members: the hero spills'], brief: true } }); for await (const _ of r.stream); }); assert.match(JSON.stringify(asked.at(-1)), /25 words in all/);
    const rv = ev.find((x) => x.type === 'revised'); assert.deepEqual(rv.pages, [], 'no page changed'); assert.match(rv.made.looks[0].css, /\.hero\.member-welcome \.x/);
    assert.match((await ctx.store.get(`variants:${PID}`))[0].made.looks[0].css, /\.hero\.member-welcome \.x/);
    // the sizes beside the page's go with the review; what is still not so is kept on the draft, and goes when it is put right
    await quiet(async () => { const r = await post(ctx, 'variants/review', { setId: 'vs_1', review: { findings: ['members: x'], sizes: ['members, on a phone: section 0 (hero): heading 60px → 56px'] } }); for await (const _ of r.stream); }); assert.match(asked.at(-1)[0].text, /sizes beside the page's[\s\S]*heading 60px → 56px/); assert.doesNotMatch(asked[0][0].text, /sizes beside/);
    const told = async (x) => { const r = await post(ctx, 'variants/told', { setId: 'vs_1', told: { members: x, other: { near: 'phone' } } }); assert.equal(r.status, 200); return (await ctx.store.get(`variants:${PID}`))[0].variants.map((v) => v.told); };
    assert.deepEqual(await told({ not: [{ says: 'larger heading', now: 'the heading is 56px, on the page 60px', dev: 'phone' }, { says: '' }], near: 'phone' }), [{ not: [{ says: 'larger heading', now: 'the heading is 56px, on the page 60px', dev: 'phone' }], near: 'phone' }]);
    assert.deepEqual(await told(null), [undefined]); assert.equal((await post(ctx, 'variants/told', { setId: 'none', told: {} })).status, 404); });
});

describe('Stardust sees the page before it designs its variants', () => {
  test('the request carries the page as it is drawn: its measured outline, and pictures of it when the extension took them', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const pic = { data: 'iVBORw0KGgo'.padEnd(400, 'A'), label: 'The page as it is drawn today (desktop): the top' };
    await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'two', context: 'Group A', n: 2, outline: ['At 1440px wide (a desktop), 4000px tall in all:', 'Section 0 (hero): 900px tall; ground a video filling it; heading "Pioneers" 64px rgb(255, 255, 255)'], pictures: [pic, { data: '<svg>', label: 'bad' }] }); for await (const _ of r.stream); });
    const input = calls[0].input; assert.ok(Array.isArray(input)); assert.match(input[0].text, /The page as it is drawn, measured \(its sections numbered as above\):\nAt 1440px wide[\s\S]*Section 0 \(hero\): 900px tall; ground a video filling it/);
    assert.match(input[0].text, /1 picture of the page as it is drawn comes with this request/); assert.deepEqual(input.slice(1).map((x) => x.type), ['text', 'image']); assert.equal(input[1].text, pic.label); });
  test('the review asks for the new looks and blocks first', async () => {
    const t = { ...thread(), engine: { conv: 7, sub: 1, done: true } }; const set = { id: 'vs_1', threadId: 't_v', doc: { ...DOC }, at: 'x', variants: [], made: { looks: [], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 7, sub: 2 }); return { convId: 7, subId: 2 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Right.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'variants/review', { setId: 'vs_1', review: { findings: ['members, the new look member-welcome of hero (phone): 3 pictures draw as one flat colour'] } }); for await (const _ of r.stream); });
    assert.match(calls[0].input[0].text, /its new looks and blocks first \(on a desktop and on a phone\)[\s\S]*make_look \(the same block and class/); assert.match(calls[0].input[0].text, /draw as one flat colour/); });
});

describe('sharing a set of variants before its code is on GitHub', () => {
  const origin = new URL(URL_ATTEND).origin; const vpath = '/attend/variants/set-1/members';
  const set = () => ({ id: 'vs_1', folder: '/attend/variants/set-1', at: '2026-01-01', variants: [{ path: vpath, slug: 'members', url: `${origin}${vpath}`, looks: [{ block: 'hero', class: 'member-welcome', section: 0 }], blocks: [] }], made: { looks: [{ block: 'hero', class: 'member-welcome', css: '.hero.member-welcome{}' }], blocks: [] } });
  test('a set is its space\'s until shared; shared, every space sees it on the canvas and its variant pages draw its pieces; unshared, it is its space\'s again', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], [`variants:${PID}:sp_mine`]: [set()] } });
    await post(ctx, 'variants/written', { space: 'sp_mine', setId: 'vs_1', urls: {} });
    const seeOthers = async () => (await post(ctx, 'variants', { space: 'sp_other' })).body.sets; const explainOther = async () => (await post(ctx, 'variants/explain', { space: 'sp_other', url: `${origin}${vpath}` })).body.variant;
    assert.deepEqual(await seeOthers(), []); assert.equal(await explainOther(), null);
    assert.ok((await post(ctx, 'variants/explain', { space: 'sp_mine', url: `${origin}${vpath}` })).body.variant.made.looks.length, 'its own space sees it');
    const r = await post(ctx, 'variants/share', { space: 'sp_mine', setId: 'vs_1', shared: true }); assert.equal(r.body.sets[0].shared, true);
    const others = await seeOthers(); assert.deepEqual(others.map((x) => [x.id, x.fromOthers, x.shared]), [['vs_1', true, true]]); assert.equal(others[0].made.looks[0].class, 'member-welcome'); assert.equal(others[0].space, undefined);
    assert.equal((await explainOther()).made.looks[0].class, 'member-welcome');
    assert.equal((await post(ctx, 'variants', { space: 'sp_mine' })).body.sets.filter((x) => x.id === 'vs_1').length, 1, 'its own space lists it once');
    // a revision after sharing reaches the others too
    const sets = await ctx.store.get(`variants:${PID}:sp_mine`); sets[0].made.looks[0].css = '.hero.member-welcome{color:red}'; await ctx.store.put(`variants:${PID}:sp_mine`, sets);
    await post(ctx, 'variants/written', { space: 'sp_mine', setId: 'vs_1', urls: {} }); assert.match((await explainOther()).made.looks[0].css, /color:red/); assert.match((await seeOthers())[0].made.looks[0].css, /color:red/);
    await post(ctx, 'variants/share', { space: 'sp_mine', setId: 'vs_1', shared: false }); assert.deepEqual(await seeOthers(), []); assert.equal(await explainOther(), null);
    assert.equal((await post(ctx, 'variants/share', { space: 'sp_other', setId: 'vs_1', shared: true })).status, 404, 'only its own space shares it'); });
});

describe('a look written on the block\'s classes, not on positions', () => {
  test('positional names a look that finds the markup by position; one such selector, or classes alone, says nothing', async () => {
    const { positional } = await import('../src/handlers.mjs');
    assert.match(positional('.hero.x.x > :has(h1) > div { padding: 0 } .hero.x.x p:last-child a { color: red } .hero.x.x .button { color: red }'), /^2 of its selectors find the markup by position \(:has\(, > div, :last-child\)/);
    assert.equal(positional('.hero.x.x .button { color: red } .hero.x.x li:nth-child(2) { margin: 0 }'), '');
    assert.equal(positional('.cards.x.x .cards-card-body h3 { font-size: 2rem } @media (width > 600px) { .cards.x.x .cards-card-image { width: 40% } }'), ''); });
  test('make_look in a variants run says so in its check', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch });
    const r = await host.made(DOC, 'look', { block: 'hero', class: 'plan', note: 'n', css: '.hero.plan p:last-child a { color: red; } .hero.plan > div > div { padding: 0; }' }, 'l1');
    assert.match(r.text, /Check: [\s\S]*find the markup by position/); });
});

describe('a variants run keeps its pieces to its set', () => {
  test('its looks and blocks never go in the site\'s list of changes (they would show on every page and fight a later run\'s look of the same name)', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch });
    await host.made(DOC, 'look', { block: 'hero', class: 'member-welcome', note: 'n', css: '.hero.member-welcome { padding: 1rem; }' }, 'l1');
    const changes = await post(ctx, 'site/changes', {}); assert.deepEqual(changes.body.changes, []); });
});

describe('a site behind a login: read by the creator\'s browser', () => {
  test('a login proxy\'s address is the site; its pictures are written with the site\'s preview address', async () => {
    const { edsOf, previewOrigin } = await import('../src/eds-url.mjs');
    assert.deepEqual(edsOf('https://main--web--acme.preview.aem.new/about'), { ref: 'main', site: 'web', org: 'acme', doc: '/about', proxy: 'https://main--web--acme.preview.aem.new' });
    assert.equal(edsOf('https://main--x--acme.aem.page/').proxy, undefined); assert.equal(previewOrigin('https://main--x--acme.preview.aem.new/a'), 'https://main--x--acme.aem.page');
    const d = pageDocOf({ title: 'T', html: '<div><p><img src="./media_1a2b.jpg?width=750" alt="a"></p></div>' }, { site: 'https://main--x--acme.preview.aem.new/attend' });
    assert.match(d.html, /<img src="https:\/\/main--x--acme\.aem\.page\/media_1a2b\.jpg\?width=750" alt="a">/); });
  test('a read the server cannot make (a 401, or a redirect to a login) is asked of the browser through the run, and its answer is the page', async () => {
    const login = async (u) => { const r = new Response('<html>login</html>', { status: 200 }); Object.defineProperty(r, 'redirected', { value: true }); Object.defineProperty(r, 'url', { value: 'https://login.example/x' }); return String(u).includes('/other') ? r : new Response('', { status: 401 }); };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store, {}, { fetch: login, relayMs: 2000 });
    const doc = { ...DOC, url: 'https://main--demo--example.preview.aem.new/attend' };
    const asked = host.sections(doc, '/other'); for (let i = 0; i < 40 && !host.progress(doc); i += 1) await new Promise((r) => setTimeout(r, 25));
    const p = host.progress(doc); assert.deepEqual(p.relays.map((x) => x.path), ['/other.plain.html']);
    assert.equal(host.relayAnswer(p.relays[0].id, { status: 200, body: PLAIN['/other'], type: 'text/html' }), true);
    assert.match(await asked, /The sections of \/other[\s\S]*Our partners/); assert.deepEqual(host.progress(doc)?.relays || [], [], 'answered: no longer asked');
    // no answer in time: the run goes on without the page
    const host2 = engineHost(ctx.store, {}, { fetch: login, relayMs: 50 }); assert.match(await host2.sections(doc, '/third'), /Nothing could be read at \/third/);
    // another origin is never asked of the browser
    assert.equal(host.relayAnswer('nope', { body: 'x' }), false); });
  test('the page\'s own content as the browser sent it is what the run builds from; the site\'s map read in the browser is kept', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const calls = []; const host = engineHost(ctx.store, {}, { fetch: async () => new Response('', { status: 401 }) });
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, s) => host.progress(k, s), relay: (id, a) => host.relayAnswer(id, a) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', context: 'A', n: 1, blocks: ['hero', 'cards'], rendered: DRAWN, plain: PLAIN['/attend'] }); for await (const _ of r.stream); });
    assert.match(calls[0].input, /Section 0: hero[\s\S]*Join us for the day/); assert.equal(calls[0].doc.ownPlain, PLAIN['/attend']);
    const v = await host.made({ ...calls[0].doc }, 'variant', { slug: 'a', title: 'A', intent: 'i', signals: 's', sections: '[{"from": 1}, {"from": 0}]' }, 'v1'); assert.match(v.text, /Variant "a" written/);
    const pages = [{ path: '/attend', html: PLAIN['/attend'] }, { path: '/other', html: PLAIN['/other'] }];
    const r = await post(ctx, 'site/read', { pages }); assert.deepEqual(r.body, { have: true, pages: 2 }); assert.equal((await post(ctx, 'site/read', {})).body.have, true);
    assert.equal((await post(ctx, 'engine/relay', { id: 'nope', status: 200, body: 'x' })).body.ok, false); });
  test('Stop making: the thread\'s run aborted where the engine runs it; a run already done, an unknown thread, an engine that cannot stop', async () => {
    const t = { ...thread(), engine: { conv: 7, sub: 2 } }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [t, { ...thread(), id: 't_done', engine: { conv: 8, sub: 3, done: true } }] } }); const stopped = [];
    ctx.engine = { stop: async (c) => { stopped.push(c); return true; } };
    assert.deepEqual((await post(ctx, 'engine/stop', { threadId: 't_v' })).body, { stopped: true }); assert.deepEqual(stopped, [7]);
    assert.deepEqual((await post(ctx, 'engine/stop', { threadId: 't_done' })).body, { stopped: false, done: true }); assert.deepEqual(stopped, [7]);
    assert.equal((await post(ctx, 'engine/stop', { threadId: 'nope' })).status, 404);
    ctx.engine = { stop: async () => null }; assert.equal((await post(ctx, 'engine/stop', { threadId: 't_v' })).status, 409);
    ctx.engine = {}; assert.equal((await post(ctx, 'engine/stop', { threadId: 't_v' })).status, 409); });
  test('Stop on an answer made by one call: the comment is no longer working, and what the call brings after that is not kept', async () => {
    let go; const held = new Promise((r) => { go = r; }); const ANSWER = '<did>Made it bolder</did><note>Bolder.</note><patch>{"ops":[{"op":"style","css":".hero h1{font-weight:800}"}]}</patch>';
    const llm = { messages: { stream: () => ({ async* [Symbol.asyncIterator]() { await held; yield { type: 'content_block_delta', delta: { type: 'text_delta', text: ANSWER } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, model: 'm' }) }) } };
    const t = { ...thread(), variants: undefined, entries: [] }; const ctx = makeCtx({ llm, seed: { [THREADS_KEY]: [t] } });
    await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_v', text: 'Bolder', target: { selector: '.hero h1', html: '<h1>x</h1>' } }); const seen = []; const all = (async () => { for await (const e of r.stream) seen.push(e); })();
      await new Promise((x) => setTimeout(x, 30)); assert.equal((await post(ctx, 'engine/stop', { threadId: 't_v', answer: true })).body.stopped, true, 'also with no engine'); go(); await all;
      assert.ok(seen.some((e) => e.type === 'text') && seen.some((e) => e.type === 'stopped') && !seen.some((e) => /^(result|error)$/.test(e.type)), JSON.stringify(seen.map((e) => e.type))); });
    const kept = (await stored(ctx)).find((x) => x.id === 't_v'); assert.ok(!kept.busy); assert.deepEqual(kept.entries.map((e) => [e.author, e.text]), [['designer', 'Bolder'], ['stardust', 'Stopped. Nothing was changed.']], 'what was asked, and that it was stopped');
    // (the next request in the same comment is answered as any)
    const late = [];
    await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_v', text: 'Bolder', target: { selector: '.hero h1', html: '<h1>x</h1>' } }); for await (const e of r.stream) late.push(e); }); const next = (await stored(ctx)).find((x) => x.id === 't_v').entries; assert.ok(next.at(-1).proposal, JSON.stringify(late).slice(0, 600)); });
});

describe('variants are drafts until saved', () => {
  test('a run\'s set holds drafts; a draft\'s document is read from its thread (shared too); saving it makes it a written variant', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch });
    const engine = { async start(o) { await host.made(o.doc, 'variant', { slug: 'for-search', title: 'A', intent: 'i', signals: 's', sections: '[{"from": 1}, {"from": 0}]' }, 'c1'); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
      tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', context: 'A', n: 1, blocks: ['hero', 'cards'], rendered: DRAWN }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    const set = ev.at(-1).set; assert.deepEqual(set.variants.map((v) => [v.slug, v.draft, v.url]), [['for-search', true, undefined]]);
    const d = await post(ctx, 'variants/doc', { setId: set.id, slug: 'for-search' }); assert.match(d.body.html, /Our partners|C talk|Join us/); assert.equal(d.body.variant.slug, 'for-search');
    assert.equal((await post(ctx, 'variants/doc', { setId: set.id, slug: 'nope' })).status, 404);
    const origin = new URL(URL_ATTEND).origin; const path = set.variants[0].path;
    const w = await post(ctx, 'variants/written', { setId: set.id, urls: { [path]: `${origin}${path}` } }); const v = w.body.sets.at(-1).variants[0]; assert.equal(v.draft, undefined); assert.equal(v.url, `${origin}${path}`);
    // another space, once the set is shared, reads the draft's document from the creator's thread
    await post(ctx, 'variants/written', { setId: set.id, urls: {} }); await post(ctx, 'variants/share', { setId: set.id, shared: true });
    assert.match((await post(ctx, 'variants/doc', { space: 'sp_other', setId: set.id, slug: 'for-search' })).body.html, /<main>/); });
});

// A look keeps each part's role in the design system: its corners and lifts as DESIGN.md gives them, the block's parts as its contract names them
describe('the design system by role: shapes, parts, the role check, a look for one device', async () => {
  const { shapesOf, partRolesOf, roleFindings, blockSystemText, parsePack } = await import('../src/design.mjs');
  const { deviceCss } = await import('../src/handlers.mjs');
  const DESIGN = `---
name: "Demo"
rounded:
  primary: "4px"
  secondary: "8px"
components:
  button-primary:
    rounded: "{rounded.primary}"
  button-arrow-link:
    rounded: "0px"
  card:
    rounded: "{rounded.secondary}"
---
## Overview
A calm site.
## Elevation & Depth
The site is flat, with one quiet card lift: Card rest shadow.
## Shapes
Buttons have gently rounded 4px corners. Cards use 8px. Borders are 1px hairlines. Two rare shapes exist: 200px pill toggles.
## Components
### Buttons
- **Shape:** gently rounded (4px), at least 48px tall and 192px wide.
- **Arrow link:** borderless black text link with an arrow.
### Cards
- **Corner Style:** 8px.
## Do's and Don'ts
Do keep corners at 4px for buttons and 8px for cards.`;
  const CONTRACT = { name: 'tiles', looks: [{ name: 'default' }], anatomy: [{ part: 'heading', selector: '.tiles-head', description: 'Section heading container' }, { part: 'card', selector: '.tile', description: 'Card; light or dark ground' },
    { part: 'links', selector: '.tile-list', description: 'Arrow link list (quick links)' }, { part: 'cta', selector: '.tile-btn', description: 'Outline CTA' }] };
  const pack = parsePack(new Map([['DESIGN.md', DESIGN], ['components/tiles.json', JSON.stringify(CONTRACT)]]), 'abc1234');
  test('shapesOf reads the corners by role from the front matter and the text, never a size or a border, a pill only as allowed', () => {
    const sh = shapesOf(pack);
    assert.deepEqual(sh.roles, { button: [4], link: [0], card: [8] }); assert.deepEqual(sh.allowed, [0, 4, 8, 200]); assert.equal(sh.pill, true); assert.equal(sh.lifts, 'card'); });
  test('partRolesOf names a part by its contract, never a heading or copy as a card', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(partRolesOf(pack, 'tiles')).map(([k, v]) => [k, v.role])), { tile: 'card', 'tile-list': 'link', 'tile-btn': 'button' }); });
  test('roleFindings: a link turned into a lifted tile, corners the system has not, a button with a card\'s corners; a look within the system passes', () => {
    const opts = { shapes: shapesOf(pack), parts: partRolesOf(pack, 'tiles') };
    const f = roleFindings('.tiles.tap .tile-list li a { background: var(--white); border-radius: 4px; box-shadow: var(--shadow-card) } .tiles.tap .tile { border-radius: 12px } .tiles.tap .tile-btn { border-radius: 8px }', opts);
    assert.ok(f.some((x) => /tile-list li a is the block's "Arrow link list", yet has 4px corners: the design system gives arrow links 0px/.test(x)));
    assert.ok(f.some((x) => /yet lifts \(box-shadow\): in the design system only cards lift/.test(x)));
    assert.ok(f.some((x) => /a card's skin/.test(x)));
    assert.ok(f.some((x) => /\.tile has 12px corners, which the design system does not use/.test(x)));
    assert.ok(f.some((x) => /tile-btn is the block's "Outline CTA", yet has 8px corners: the design system gives buttons 4px/.test(x)));
    assert.deepEqual(roleFindings('@media (max-width: 767px) { .tiles.tap .tile-list a { font-size: 1.25rem; font-weight: 700; padding: 12px 0 } .tiles.tap .tile { border-radius: 8px; box-shadow: var(--shadow-card) } .tiles.tap .tile-btn { border-radius: var(--r) } }', opts), []);
    assert.deepEqual(roleFindings('.x { border-radius: 3px }', { shapes: null }), [], 'no design system: nothing to say'); });
  test('blockSystemText gives a look its contract, the shapes, depth, components and rules, and the corners by role', () => {
    const t = blockSystemText(pack, 'tiles');
    assert.match(t, /The tiles block's contract/); assert.match(t, /### Shapes/); assert.match(t, /### Elevation & Depth/); assert.match(t, /### Components/); assert.match(t, /### Do's and Don'ts/); assert.doesNotMatch(t, /### Overview/);
    assert.match(t, /Corners by role: 4px for buttons, 0px for arrow links, 8px for cards\. Only cards lift\./); assert.equal(blockSystemText(null, 'tiles'), ''); });
  test('deviceCss scopes a look to the block\'s own breakpoint, else 768px; for every device it is as written', () => {
    assert.equal(deviceCss('.a.b{color:red}', 'phone', '.a{} @media (width >= 900px) { .a{} }'), '@media (max-width: 899px) {\n.a.b{color:red}\n}');
    assert.equal(deviceCss('.a.b{color:red}', 'desktop', ''), '@media (min-width: 768px) {\n.a.b{color:red}\n}');
    assert.equal(deviceCss('.a.b{color:red}', null, ''), '.a.b{color:red}'); });
  test('make_look: device scopes its CSS; its answer checks it against the design system; read_block carries the system', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], 'pack:demo': pack, 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} }, tiles: { total: 3, combos: { '': 3 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } } });
    const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const doc = { ...DOC, blocks: ['hero', 'tiles'], packKey: 'pack:demo', rendered: [{ block: 'tiles', classes: [], html: '<div class="tiles"><ul class="tile-list"><li><a href="/x">X</a></li></ul></div>', css: '@media (min-width: 900px) { .tiles {} }' }] };
    const r = await host.made(doc, 'look', { block: 'tiles', class: 'tap', note: 'Big taps.', device: 'phone', css: '.tiles.tap .tile-list li a { background: var(--white); border-radius: 4px; box-shadow: var(--shadow-card) }' }, 'l1');
    assert.match(r.text, /Look "tap" made/); assert.match(r.text, /Check: .*Arrow link list", yet has 4px corners/);
    const pr = (await stored(ctx))[0].entries.at(-1).proposal; assert.equal(pr.reach.look.device, 'phone'); assert.match(pr.ops.find((o) => o.op === 'style').css, /^@media \(max-width: 899px\)/);
    assert.match(await host.blockSystem(doc, 'tiles'), /Corners by role/); });
  test('the review gets each look\'s role findings with what was measured', async () => {
    const t = { ...thread(), engine: { conv: 7, sub: 1, done: true } };
    const set = { id: 'vs_1', threadId: 't_v', doc: { ...DOC, packKey: 'pack:demo' }, at: 'x', variants: [], made: { looks: [{ block: 'tiles', class: 'tap', css: '.tiles.tap .tile-list a { border-radius: 4px; box-shadow: 0 2px 4px #0002 }' }], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set], 'pack:demo': pack } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 7, sub: 2 }); return { convId: 7, subId: 2 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Right.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'variants/review', { setId: 'vs_1', review: { findings: ['members, the tap look (phone): 1 lifted box inside a lifted box'] } }); for await (const _ of r.stream); });
    assert.match(calls[0].input[0].text, /lifted box inside a lifted box/); assert.match(calls[0].input[0].text, /the tap look of tiles \(its CSS, against the design system\): .*yet has 4px corners/); });
});

// Not broken by default: a run stops when it lacks what it needs; a look is never written blind; the page's own sections always pass the
// usage check; what the canvas finds still broken is taken back
describe('not broken by default', async () => {
  const { preflight } = await import('../src/handlers.mjs'); const { withPage, offPattern: off } = await import('../src/usage.mjs'); const { revertVariant } = await import('../src/variant.mjs');
  test('preflight names what is missing: the page\'s content, its drawn blocks, a design system that could not be read; a site with none is no stop', () => {
    assert.deepEqual(preflight({ own: ['<p>a</p>'], rendered: DRAWN, blocks: ['hero', 'cards', 'header'], design: { state: 'read' } }), []);
    assert.deepEqual(preflight({ own: ['<p>a</p>'], rendered: [], blocks: ['header', 'footer'], design: { state: 'none' } }), [], 'no blocks of its own to draw');
    assert.deepEqual(preflight({ own: ['<p>a</p>'], rendered: DRAWN, blocks: ['hero'], design: { state: 'no-source' } }), [], 'a design system unread for want of a token: said, no stop');
    assert.match(preflight({ own: ['<p>a</p>'], rendered: DRAWN, blocks: ['hero'], design: { state: 'no-source' }, requireDesign: true })[0], /without a GitHub token/, 'a stop when the creator asked for it');
    // a design system that could not be read is no stop of its own (the run goes on and says so); it is one when the creator asked for it
    const lack = preflight({ own: [], rendered: [], blocks: ['hero', 'cards'], design: { state: 'error', error: 'HTTP 500' } });
    assert.equal(lack.length, 2); assert.match(lack[0], /own content could not be read/); assert.match(lack[1], /did not reach Stardust \(none of hero, cards\)/);
    assert.deepEqual(preflight({ own: ['<p>a</p>'], rendered: DRAWN, blocks: ['hero'], design: { state: 'error', code: 'token', error: 'GitHub does not accept this token' } }), [], 'a token GitHub refuses: no stop');
    assert.match(preflight({ own: ['<p>a</p>'], rendered: DRAWN, blocks: ['hero'], design: { state: 'error', code: 'token', error: 'GitHub does not accept this token' }, requireDesign: true })[0], /you asked for it \(GitHub does not accept the GitHub token the extension has/); });
  test('a run with none of the page\'s blocks drawn stops before starting, and says why in its thread', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); let started = 0; ctx.engine = { async start() { started += 1; return { convId: 1, subId: 1 }; } }; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', context: 'A', n: 1, blocks: ['hero', 'cards'], rendered: [], plain: PLAIN['/attend'] }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    assert.equal(started, 0); const e = ev.find((x) => x.type === 'error'); assert.match(e.message, /stopped before making the variants: the page's blocks as it draws them did not reach Stardust/);
    assert.match((await stored(ctx)).at(-1).entries.at(-1).text, /stopped before making the variants/); });
  test('make_look refuses a block it has no drawn markup of', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} }, cards: { total: 3, combos: { '': 3 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } } });
    const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const doc = { ...DOC, rendered: [DRAWN[0]] };
    assert.match((await host.made(doc, 'look', { block: 'cards', class: 'tiles', note: 'n', css: '.cards.tiles{gap:1rem}' }, 'l1')).text, /no drawn markup of the cards block[\s\S]*\(hero\)[\s\S]*Nothing was made/);
    assert.match((await host.made(doc, 'look', { block: 'hero', class: 'big', note: 'n', css: '.hero.big{padding:2rem}' }, 'l2')).text, /Look "big" made/); });
  test('withPage counts the page\'s own blocks in: its own ways of writing a block pass the check, the usage itself unchanged', () => {
    const usage = { cards: { total: 5, combos: { partner: 3, awards: 2 }, examples: {} } }; const page = '<div><div class="cards"><div><div>A</div></div></div><div class="spotlight"><div><div>B</div></div></div></div>';
    assert.match(off(usage, 'cards', []), /never writes it so/); const u = withPage(usage, page);
    assert.equal(off(u, 'cards', []), null); assert.equal(u.cards.total, 6); assert.equal(u.spotlight.total, 1); assert.equal(usage.cards.total, 5, 'a copy'); assert.equal(withPage(usage, ''), usage); });
  const DOCV = '<body><header></header><main><div><div class="hero member-welcome"><div><div>Hi</div></div></div></div><div><div class="cards"><div><div>X</div></div></div></div><div><div class="strip"><div><div>new</div></div></div></div><div><p>end</p><div class="metadata"><div><div>Title</div><div>T</div></div></div></div></main><footer></footer></body>';
  test('revertVariant takes a look off its block, a new block out, a section back as the page has it, a copied one out; the metadata stays', () => {
    const plan = JSON.stringify([{ from: 0, look: { block: 'hero', class: 'member-welcome' } }, { from: 1, edits: [{ find: 'A', replace: 'X' }] }, { html: '<div class="strip"></div>' }, { page: '/other', section: 2 }]);
    const r = revertVariant(DOCV, { looks: [{ block: 'hero', class: 'member-welcome' }], sections: [1, 3], blocks: ['strip'], plan, original: ['<div class="hero"><div><div>Hi</div></div></div>', '<div class="cards"><div><div>A</div></div></div>'] });
    assert.match(r.html, /<div class="hero"><div>/); assert.doesNotMatch(r.html, /member-welcome/); assert.match(r.html, /<div class="cards"><div><div>A<\/div>/); assert.doesNotMatch(r.html, /class="strip"/);
    assert.doesNotMatch(r.html, /<p>end<\/p>/, 'the copied section is out'); assert.match(r.html, /<div class="metadata">[\s\S]*<\/main>/, 'the metadata kept, in the last section');
    assert.deepEqual(r.done, ['section 2 given back as the page has it', 'section 4 (copied from /other) removed', 'the new block strip removed', 'the member-welcome look of hero removed']); });
  test('a variant links only where the site does: the page\'s links, the site\'s pages and items; a production path the copy lacks is refused', async () => {
    const site = 'https://main--copy--org.aem.page/';
    const original = ['<div><h1>Hi</h1><p><a href="/apply">Apply</a></p></div>', '<div><p><a href="https://main--copy--org.aem.live/rates.html">Rates</a> and <a href="https://partner.example/x">x</a></p></div>'];
    const ok = siteLinks(site, { original, content: [{ path: '/savings', items: [{ href: '/savings/cd' }] }] });
    assert.ok(ok('/apply') && ok('/rates') && ok('https://main--copy--org.aem.page/savings/') && ok('/savings/cd') && ok('https://partner.example/x') && ok('#top'));
    assert.ok(!ok('/login/login.xhtml') && !ok('https://elsewhere.example/'));
    const refused = await composeVariant([{ from: 0, edits: [{ find: '<a href="/apply">Apply</a>', replace: '<a href="/login/login.xhtml">Log in</a>' }] }, { from: 1 }], { original, linkOk: ok });
    assert.match(refused.error, /a link the site does not have: \/login\/login\.xhtml/);
    assert.ok((await composeVariant([{ from: 0, edits: [{ find: '<a href="/apply">Apply</a>', replace: '<a href="/savings">Save</a>' }] }, { from: 1 }], { original, linkOk: ok })).html, 'a page the site has passes');
    assert.ok((await composeVariant([{ from: 0, edits: [{ find: 'Apply', replace: 'Apply now' }] }], { original, linkOk: () => false })).html, 'a link already there stays'); });
  test('the sections a saved page draws: an empty section is dropped, so each drawn section maps to its place in the plan', () => {
    assert.deepEqual(drawnOf('<body><main><div></div><div><div class="hero"><div><div>Hi</div></div></div></div><div><p></p></div><div><p>Words</p><div class="metadata"><div><div>Title</div><div>T</div></div></div></div></main></body>'), [1, 3]);
    assert.equal(drawnOf('no main'), null); });
  test('revertVariant follows the variant\'s from: a section given back from its own source, the sources left in step with the sections', () => {
    const original = ['<div class="hero"><div><div>Hi</div></div></div>', '<div class="cards"><div><div>A</div></div></div>'];
    const r = revertVariant(DOCV, { sections: [1], blocks: ['strip'], from: [0, 1, null, null], original });
    assert.match(r.html, /<div class="cards"><div><div>A<\/div>/); assert.doesNotMatch(r.html, /class="strip"/); assert.deepEqual(r.from, [0, 1, null], 'the strip\'s section out, its source with it');
    assert.equal(revertVariant(DOCV, { sections: [1], original }).from, null, 'an older variant without from: none made up'); });
  test('variants/revert takes a draft back, says why in the thread, and keeps the set\'s pieces to what its variants still use', async () => {
    const v = { setId: 'vs_1', path: '/attend/variants/set-1/members', slug: 'members', title: 'A', html: DOCV, plan: JSON.stringify([{ from: 0, look: { block: 'hero', class: 'member-welcome' } }, { from: 1 }]), looks: [{ block: 'hero', class: 'member-welcome', section: 0 }], blocks: [] };
    const look = { id: 'e_l', author: 'stardust', text: 'l', at: 'x', proposal: { id: 'p1', callId: 'c1', ops: [{ op: 'style', css: '.hero.member-welcome{display:grid}' }], reach: { level: 'variant', block: 'hero', classes: ['member-welcome'], look: { class: 'member-welcome', note: 'n' } } } };
    const t = { ...thread(), entries: [...thread().entries, look, { id: 'e_v', author: 'stardust', text: 'v', at: 'x', variant: v }] };
    const set = { id: 'vs_1', threadId: 't_v', doc: { ...DOC }, at: 'x', variants: [{ path: v.path, slug: 'members', looks: v.looks, blocks: [], draft: true }], made: { looks: [{ block: 'hero', class: 'member-welcome', css: '.hero.member-welcome{display:grid}' }], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set] } });
    const r = await post(ctx, 'variants/revert', { setId: 'vs_1', reverts: [{ slug: 'members', looks: [{ block: 'hero', class: 'member-welcome' }], why: ['text drawn over other text'] }] });
    assert.deepEqual(r.body.done, ['members: the member-welcome look of hero removed']); assert.equal(r.body.sets[0].doc, undefined);
    const st = (await ctx.store.get(`variants:${PID}`))[0]; assert.deepEqual(st.variants[0].looks, []); assert.deepEqual(st.made.looks, []); assert.match(st.variants[0].reverted[0], /member-welcome look of hero removed: text drawn over other text/);
    const th = (await stored(ctx))[0]; assert.doesNotMatch(th.entries.find((e) => e.variant).variant.html, /member-welcome/); assert.match(th.entries.at(-1).text, /Taken back, as still broken after looking/);
    // a saved variant (not a draft) is the creator's: never taken back
    set.variants[0].draft = false; const ctx2 = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set] } });
    assert.deepEqual((await post(ctx2, 'variants/revert', { setId: 'vs_1', reverts: [{ slug: 'members', looks: [{ block: 'hero', class: 'member-welcome' }] }] })).body.done, []); });
});

describe('a look for phones reaches every phone', async () => {
  const { narrowMedia } = await import('../src/handlers.mjs');
  test('narrowMedia finds a media query of a look\'s own that only the narrowest phones meet', () => {
    assert.equal(narrowMedia('@media (max-width: 390px) { .a.b { color: red } }'), 390); assert.equal(narrowMedia('@media (width <= 480px) { .a.b {} }'), 480);
    assert.equal(narrowMedia('@media (max-width: 767px) { .a.b {} } @media (min-width: 900px) { .a.b {} }'), null); assert.equal(narrowMedia('.a.b { width: 300px }'), null); });
  test('make_look refuses it and says to give device "phone"', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } } });
    const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const doc = { ...DOC, rendered: [DRAWN[0]] };
    assert.match((await host.made(doc, 'look', { block: 'hero', class: 'phone-first', note: 'n', css: '@media (max-width: 390px) { .hero.phone-first { padding: 0 } }' }, 'l1')).text, /leaves out most phones[\s\S]*device "phone"[\s\S]*Nothing was made/);
    assert.match((await host.made(doc, 'look', { block: 'hero', class: 'phone-first', note: 'n', device: 'phone', css: '.hero.phone-first { padding: 0 }' }, 'l2')).text, /Look "phone-first" made/); });
});

// Reading in the browser by default (BROWSER.md, step 2): a run with the extension behind it reads the page's site through the browser first,
// the server's own read the fallback; the site's map crawled in one person's browser and kept a day for everyone on the site
describe('reading in the browser first', () => {
  test('a run with the browser behind it asks the browser first: its answer is the read; no answer, or a refusal, and the server reads', async () => {
    // (each case its own path: a page's sections are cached a while)
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const served = []; const fetch = async (u) => { served.push(new URL(u).pathname); return new Response(PLAIN['/other']); };
    const ask = async (host, doc, path, answer) => { const got = host.sections(doc, path); if (!answer) return got; for (let i = 0; i < 40 && !host.progress(doc)?.relays?.length; i += 1) await new Promise((r) => setTimeout(r, 25));
      const p = host.progress(doc); assert.deepEqual(p.relays.map((x) => x.path), [`${path}.plain.html`]); host.relayAnswer(p.relays[0].id, answer); return got; };
    const doc = { ...DOC, relay: true };
    assert.match(await ask(engineHost(ctx.store, {}, { fetch, relayMs: 2000 }), doc, '/rf-one', { status: 200, body: PLAIN['/other'], type: 'text/html' }), /Our partners/); assert.deepEqual(served, [], 'the server never read it');
    assert.match(await ask(engineHost(ctx.store, {}, { fetch, relayMs: 40 }), doc, '/rf-two'), /Our partners/); assert.deepEqual(served, ['/rf-two.plain.html'], 'no answer in time: the server read it');
    assert.match(await ask(engineHost(ctx.store, {}, { fetch, relayMs: 2000 }), doc, '/rf-three', { status: 403, body: '', type: 'text/html' }), /Our partners/); assert.deepEqual(served.at(-1), '/rf-three.plain.html', 'refused in the browser: the server read it');
    // without the browser behind it, the server reads first (as before)
    const host4 = engineHost(ctx.store, {}, { fetch, relayMs: 2000 }); assert.match(await host4.sections(DOC, '/rf-four'), /Our partners/); assert.equal(host4.progress(DOC)?.relays?.length || 0, 0); });
  test('a run started with the extension is marked so (relay), one without it is not', async () => {
    const { relayOf } = await import('../src/handlers.mjs'); assert.deepEqual(relayOf({ relay: true }), { relay: true }); assert.deepEqual(relayOf({ relay: 'yes' }), {}); assert.deepEqual(relayOf(null), {}); });
  test('the site\'s map as the browser sends it: checked and trimmed, kept a day for everyone; asked first whether it is needed', async () => {
    const rec = usageRecordOf([{ path: '/attend', html: PLAIN['/attend'] }, { path: '/other', html: PLAIN['/other'] }]);
    const bad = { ...JSON.parse(JSON.stringify(rec)), usage: { ...rec.usage, 'Bad Name': { total: 1 }, metadata: { total: 9 } }, where: { hero: ['/attend', 'javascript:x'] }, content: [...rec.content, { path: 'nope' }] };
    const c = usageRecordCheck(bad); assert.deepEqual(Object.keys(c.usage).sort(), Object.keys(rec.usage).sort()); assert.deepEqual(c.where.hero, ['/attend']); assert.equal(c.content.length, rec.content.length); assert.equal(c.by, 'browser');
    assert.equal(usageRecordCheck(null), null); assert.equal(usageRecordCheck({ pages: 3 }), null);
    const ctx = makeCtx(); assert.deepEqual((await post(ctx, 'site/read', { fresh: true })).body, { need: true });
    assert.deepEqual((await post(ctx, 'site/read', { record: bad })).body, { have: true, pages: 2 }); assert.deepEqual((await post(ctx, 'site/read', { fresh: true })).body, { have: true, pages: 2 });
    assert.equal((await post(ctx, 'site/read', { record: { pages: 0, usage: {} } })).status, 400);
    assert.equal((await ctx.store.get('blockusage2:example/demo')).content[0].path, '/attend'); });
});
describe('variants on the board', () => {
  test('variants of a variant start from its document; their lineage and the set name it; a draft duplicated beside it, or taken off', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const calls = [];
    const engine = { async start(o) { calls.push(o); const first = calls.length === 1; await host.made(o.doc, 'variant', first ? { slug: 'for-search', title: 'A', intent: 'i', signals: 's', sections: '[{"from": 1}, {"from": 0, "edits": [{"find": "Join us for the day.", "replace": "Come along."}]}]' } : { slug: 'bolder', title: 'B', intent: 'j', signals: 's', sections: '[{"from": 0}, {"from": 1, "edits": [{"find": "Come along.", "replace": "Come."}]}]' }, `c${calls.length}`);
      host.started(o.doc, { conv: calls.length, sub: calls.length }); return { convId: calls.length, subId: calls.length }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Done.', progress: (k, s2) => host.progress(k, s2) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const run = async (body) => quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', context: 'A', n: 1, blocks: ['hero', 'cards'], rendered: DRAWN, ...body }); if (r.status) return r; const out = []; for await (const x of r.stream) out.push(x); return out.at(-1).set; });
    const a = await run({}); const va = a.variants[0]; assert.deepEqual(va.changed, [false, true]); assert.equal(a.from, undefined);
    const b = await run({ from: `variant:${va.path}` }); const vb = b.variants[0]; assert.equal(b.from, `variant:${va.path}`); assert.deepEqual(vb.from, [0, 1]); assert.deepEqual(vb.changed, [false, true]);
    assert.match(calls[1].doc.ownPlain, /Come along\./, 'the run reads the variant as its page'); assert.match(calls[1].input, /made from a variant of the page, "A"/);
    const e = (await stored(ctx)).flatMap((t) => t.entries).find((x) => x.variant?.slug === 'bolder'); assert.equal(e.from, `variant:${va.path}`); assert.equal(e.node, `variant:${vb.path}`);
    assert.equal((await run({ from: 'variant:/attend/variants/none' })).status, 404);
    const d = await post(ctx, 'variants/duplicate', { setId: a.id, slug: 'for-search' }); assert.equal(d.status, 200); assert.equal(d.body.slug, 'for-search-copy');
    const copy = d.body.sets.find((x) => x.id === a.id).variants.find((x) => x.slug === 'for-search-copy'); assert.equal(copy.draft, true); assert.equal(copy.title, 'A (copy)'); assert.equal(copy.path, va.path.replace(/for-search$/, 'for-search-copy'));
    const doc = await post(ctx, 'variants/doc', { setId: a.id, slug: 'for-search-copy' }); assert.match(doc.body.html, /Come along\./, 'the copy\'s document is the one it copies');
    const r = await post(ctx, 'variants/remove', { setId: a.id, slug: 'for-search-copy' }); assert.deepEqual(r.body.sets.find((x) => x.id === a.id).variants.map((x) => x.slug), ['for-search']);
    assert.equal((await post(ctx, 'variants/remove', { setId: a.id, slug: 'nope' })).status, 404);
  });
  test('variants of a variant another space shared (or of one made before lineage was kept) start from its document too', async () => {
    const shared = { id: 'vs_sh', space: 'sp_other', threadId: 't_o', at: 'x', variants: [{ path: '/attend/variants/set-sh/sh', slug: 'sh', url: 'https://main--demo--example.aem.page/attend/variants/set-sh/sh' }] };
    const other = [{ id: 't_o', kind: 'designer', selector: 'main', label: 'V', createdAt: 'x', entries: [{ id: 'e_o', author: 'stardust', text: 'x', at: 'x', variant: { path: '/attend/variants/set-sh/sh', slug: 'sh', html: '<body><header></header><main><div><p>Shared words.</p></div></main><footer></footer></body>' } }] }];
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], [`variants-shared:${PID}`]: [shared], [`threads:${PID}:sp_other`]: other } }); const host = engineHost(ctx.store, {}, { fetch: plainFetch }); const calls = [];
    ctx.engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 1, sub: 1 }); return { convId: 1, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, s2) => host.progress(k, s2) }; host.attach(ctx.engine); ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', n: 1, blocks: ['hero'], rendered: DRAWN, from: 'variant:/attend/variants/set-sh/sh' }); for await (const _ of r.stream); });
    assert.match(calls[0].doc.ownPlain, /Shared words\./); assert.equal(calls[0].doc.from, 'variant:/attend/variants/set-sh/sh');
  });
});

describe('what a variant leaves out, named for a person', () => {
  test('a part by its first heading, else its first words, else its block', () => {
    assert.equal(sectionName('<div class="cards"><div><div><h3>Where <em>we</em> fly</h3><p>x</p></div></div></div>'), 'Where we fly'); assert.equal(sectionName('<p>Track your shipment here.</p><div class="section-metadata"><div><div>Style</div><div>dark</div></div></div>'), 'Track your shipment here.');
    assert.equal(sectionName('<div class="route-finder wide"><div><div><img src="/media_1.png"></div></div></div>'), 'route finder'); assert.equal(sectionName('', 3), 'part 4'); });
});

describe('the page\'s own menu goes with its parts', () => {
  const page = sectionsOf('<div><h1>Rooms</h1><p><a href="#prices">See prices</a></p></div><div><div class="menu"><div><div><ul><li><a href="#prices">Prices</a></li><li><p><a href="#rooms">Rooms</a></p></li><li><a href="#dialog-help">Help</a></li></ul></div></div></div></div><div class="wide" id="prices"><p>From here.</p></div><div><h2>Rooms</h2></div>');
  test('a part cut takes its item out of the menu, and the section counts as changed; the others, and what never was on the page, stay', async () => {
    const v = await composeVariant([{ from: 1 }, { from: 3 }], { original: page }); assert.equal(v.error, undefined); assert.deepEqual(v.unlinked, ['Prices']); assert.ok(!v.html.includes('#prices')); assert.ok(v.html.includes('#rooms') && v.html.includes('#dialog-help')); assert.deepEqual(v.changed, [true, false]);
    const all = await composeVariant([0, 1, 2, 3].map((n) => ({ from: n })), { original: page }); assert.deepEqual(all.unlinked, []); assert.deepEqual(all.changed, [false, false, false, false]); });
  test('a link in a sentence or a button to a part that is cut is refused, with its words; so is a menu that would be left empty', async () => {
    assert.match((await composeVariant([{ from: 0 }, { from: 1 }], { original: page })).error, /links to parts of the page it leaves out: "See prices" \(#prices\)/);
    assert.match((await composeVariant([{ from: 1 }], { original: sectionsOf('<div><p>x</p></div><div><ul><li><a href="#a">A</a></li></ul></div><div id="a"><p>y</p></div>') })).error, /"A" \(#a\)/); });
  test('a new block\'s section taken back takes its menu item with it', () => {
    const r = revertVariant('<body><main><div><ul><li><a href="#new">New</a></li><li><a href="/x">X</a></li></ul></div><div><div class="fresh"><div><div><h2>New</h2></div></div></div></div></main></body>', { blocks: ['fresh'] });
    assert.ok(!r.html.includes('#new')); assert.ok(r.done.some((d) => d === 'its menu without "New"')); });
});

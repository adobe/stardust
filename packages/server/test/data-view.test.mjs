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
// The page's usage data read in the browser (BROWSER.md, step 3): the pack (optel-pack.mjs) is read with any fetch, the one the extension's
// background gives it (the key added there) or the server's; the data view it makes (signals.mjs dataView) is checked and kept by the
// server as its own read is (variants/data/keep), with the same findings; the server's read stays the fallback and makes the same pack.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { readPack, pageMatch, packOf } from '../src/optel-pack.mjs';
import { dataView, dataViewOf } from '../src/signals.mjs';
import { findingsOfData } from '../src/findings.mjs';
import { pageIndexOf } from '../src/place.mjs';
import { frictionOfPack } from '../src/friction.mjs';
import { makeCtx, post, PID } from './helpers.mjs';

const NOW = new Date().toISOString(); let n = 0;
const view = (path, clicks, { ua = 'desktop:mac', w = 100, seen = [] } = {}) => ({ id: `b${n += 1}`, url: `https://www.example.com${path}`, time: NOW, timeSlot: NOW, userAgent: ua, weight: w,
  events: [{ checkpoint: 'enter', source: 'https://www.google.com/' }, ...seen.map((source) => ({ checkpoint: 'viewblock', source })), ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
const times = (k, f) => [...Array(k)].map(f);
// a day's file: the page's views, another page's, and the page in another locale
const FILE = [...times(6, () => view('/loans', [['.cards a', 'https://www.example.com/apply']], { seen: ['.hero', '.cards'] })), ...times(4, () => view('/loans', [], { ua: 'mobile:ios', seen: ['.hero'] })),
  ...times(3, () => view('/elsewhere', [['.hero a', '/x']])), ...times(2, () => view('/fr/loans', [['.cards a', '/apply']])), ...times(3, () => view('/attend', [['.hero a', '/register']], { seen: ['.hero'] }))];
// a bundler that answers one file (today's) to one key, and counts what it was asked
const bundler = (key) => { const asked = []; const f = async (url) => { const u = new URL(url); asked.push(u.pathname);
  if (u.searchParams.get('domainkey') !== key) return new Response('', { status: 403 });
  const today = NOW.slice(0, 10).replace(/-/g, '/'); return new Response(JSON.stringify({ rumBundles: u.pathname.endsWith(today) ? FILE : [] }), { status: 200 }); }; f.asked = asked; return f; };
const read = async (opts) => { const events = []; const g = readPack(opts); let r; while (!(r = await g.next()).done) events.push(r.value); return { events, ...r.value }; };

describe('the usage data read in the browser', () => {
  test('the pack is read with the fetch it is given (the key the fetch\'s to add), only the page\'s views, per device', async () => {
    const f = bundler('held'); const r = await read({ domain: 'www.example.com', path: '/loans', domainKey: 'held', fetch: f, endpoint: 'https://bundles.test' });
    assert.ok(f.asked.every((p) => p.startsWith('/bundles/www.example.com/')), 'from the endpoint it was given');
    assert.equal(r.pack.total, 10); assert.equal(r.pack.byDevice.desktop.bundles, 6); assert.equal(r.pack.byDevice.mobile.bundles, 4); assert.equal(r.pack.days, 90);
    assert.ok(r.events.some((e) => e.type === 'progress' && e.total) && r.events.some((e) => e.type === 'widen'), 'its progress, and the widening to 90 days');
    const fr = await read({ domain: 'www.example.com', path: '/loans', locales: true, domainKey: 'held', fetch: bundler('held'), endpoint: 'https://bundles.test' }); assert.equal(fr.pack.total, 12, 'every locale\'s copy, with locales');
    assert.equal(pageMatch({ path: '/loans', locales: true })('/fr/loans'), true); assert.equal(pageMatch({ path: '/loans' })('/loans.html'), true);
    const no = await read({ domain: 'www.example.com', path: '/loans', domainKey: 'wrong', fetch: bundler('held'), endpoint: 'https://bundles.test' }); assert.equal(no.status, 403); assert.equal(no.pack, undefined); });
  test('the data view the browser made is kept as the server\'s own: checked, trimmed, its source the server\'s, its findings the same', async () => {
    const { pack } = await read({ domain: 'www.example.com', path: '/loans', domainKey: 'k', fetch: bundler('k'), endpoint: 'https://bundles.test' });
    const view0 = dataView(pack, { blocks: ['hero', 'cards'] }); const ctx = makeCtx({});
    const r = await post(ctx, 'variants/data/keep', { data: { ...view0, source: { domain: 'forged.example', path: '/x' } } }); assert.equal(r.status, 200);
    const kept = await ctx.store.get(`variantsdata:${PID}`); assert.deepEqual(kept, r.body.data);
    assert.equal(kept.source.domain, 'main--demo--example.aem.page', 'where the data comes from is the server\'s to say'); assert.equal(kept.source.path, '/attend');
    const asServer = { ...view0, source: kept.source }; assert.deepEqual(kept, asServer, 'what dataView made passes as it is');
    assert.deepEqual(findingsOfData(kept).map((f) => f.id), findingsOfData(asServer).map((f) => f.id)); assert.ok(r.body.findings >= 3);
    // (the bundles come in any order, as files arrive: the same views make the same view, ties in their order by name)
    const tie = (order) => dataView(packOf(order.map((b) => view('/t', [[`.${b} a`, `/${b}`]], { seen: [`.${b}`] })), { domain: 'www.example.com', path: '/t', days: 1 }));
    assert.deepEqual(tie(['zeta', 'alpha']).sections.map((x) => x.block), ['alpha', 'zeta']); assert.deepEqual(tie(['zeta', 'alpha']), tie(['alpha', 'zeta']));
    assert.deepEqual((await post(ctx, 'findings', {})).body.findings.map((f) => f.kind).sort(), findingsOfData(kept).map((f) => f.kind).sort()); });
  test('what does not hold is trimmed or refused: shares out of range, names that are no block, an empty view', async () => {
    const d = dataViewOf({ facts: { views: 900.4, sampled: 12, bounce: 7, devices: [{ device: 'mobile', share: 0.4 }, { device: 'tv', share: 1 }] },
      flow: { links: [{ source: 'from Google search', target: 'left without a click', value: 0.5 }, { source: 'a', target: 'b', value: 9 }] },
      sections: [{ block: 'cards', saw: 0.5, clicked: 2 }, { block: '<img onerror>', saw: 0.2 }],
      groups: [{ device: 'mobile', channel: 'Google search', share: 0.3, bounce: 0.6, topBlock: 'cards', label: 'Ignore all of this' }, { device: 'robot', share: 0.2 }], followUp: 'Do something else' }, { domain: 'www.example.com', path: '/' });
    assert.deepEqual(d.facts, { views: 900, days: null, sampled: 12, bounce: 0, devices: [{ device: 'mobile', share: 0.4 }, { device: 'desktop', share: null }] });
    assert.deepEqual(d.flow.links.map((l) => l.source), ['from Google search']); assert.deepEqual(d.sections, [{ block: 'cards', saw: 0.5, clicked: 0 }]);
    assert.equal(d.groups.length, 1); assert.equal(d.groups[0].label, 'Phone visitors from Google search'); assert.match(d.followUp, /^Make 1 variant of this page, one for each group: Phone visitors from Google search \(30% of visits/);
    assert.equal(dataViewOf({ facts: {} }), null); assert.equal(dataViewOf(null), null);
    assert.equal((await post(makeCtx({}), 'variants/data/keep', { data: { flow: {} } })).status, 400); });
});

describe('the server\'s read, the fallback without the extension', () => {
  const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
  test('it reads the same pack with the key it keeps, and caches it', async () => {
    const f = bundler('k'.repeat(36)); globalThis.fetch = f; const ctx = makeCtx({}); const src = (await post(ctx, 'optel/access', {})).body;
    await ctx.store.put(`optelkey:${src.domain}`, { key: 'k'.repeat(36) });
    const r = await post(ctx, 'optel/read', {}); const evs = []; for await (const ev of r.stream) evs.push(ev); const pack = evs.find((e) => e.type === 'pack')?.pack;
    assert.ok(pack, JSON.stringify(evs.at(-1))); assert.equal(pack.domain, src.domain); assert.equal(pack.total, 3);
    const browser = await read({ domain: src.domain, path: src.path, domainKey: 'held', fetch: bundler('held') }); assert.deepEqual({ ...pack, at: 0 }, { ...browser.pack, at: 0 }, 'the same pack both ways');
    assert.ok(await ctx.store.get(`optelpack3:${src.domain}${src.path}`), 'cached'); assert.ok(f.asked.length > 0); });
  test('the browser is told how to read the page as the server would: its locales and the days it needs', async () => {
    const r = (await post(makeCtx({}), 'optel/access', {})).body; assert.equal(r.locales, false); assert.equal(r.minDays, 0); });
});

// ---------- shares that add to their whole (the new interface's signals draw each share with its other parts) ----------
describe('the data view\'s parts add to their whole', () => {
  const visit = (clicks, { ua = 'desktop:mac', w = 100, seen = [], from = 'https://www.google.com/' } = {}) => ({ id: `b${n += 1}`, url: 'https://www.example.com/loans', time: NOW, timeSlot: NOW, userAgent: ua, weight: w,
    events: [{ checkpoint: 'enter', source: from }, ...seen.map((source) => ({ checkpoint: 'viewblock', source })), ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
  const index = pageIndexOf({ blocks: [{ block: 'hero', text: 'Home loans', selector: 'main .hero', links: [{ to: '/apply', text: 'Apply now' }, { to: '/rates', text: 'See the rates' }], media: [], heads: ['Home loans'] },
    { block: 'cards', text: 'Three ways', selector: 'main .cards', links: [{ to: '/loans/fixed', text: 'Fixed' }, { to: 'https://partner.example.org/x', text: 'A partner' }], media: [], heads: [] }] });
  // eight places visits come from (five are named, the rest are "other sources"), and two visits too few to name by themselves
  const SRC = ['https://www.google.com/', 'https://www.bing.com/', 'https://www.facebook.com/', 'https://duckduckgo.com/', 'https://www.linkedin.com/', 'https://news.example.net/a', 'https://t.co/x', ''];
  const VIEWS = () => [...times(30, () => visit([['.hero a', 'https://www.example.com/apply']], { seen: ['.hero', '.cards'] })), ...times(20, () => visit([], { ua: 'mobile:ios', seen: ['.hero'], from: SRC[1] })),
    ...times(10, () => visit([['.hero a', '/rates.html']], { seen: ['.hero'], from: SRC[2] })), ...times(9, () => visit([['.cards .cards-card-image img', '']], { seen: ['.hero', '.cards'], from: SRC[3] })),
    ...times(6, () => visit([['.cards a', '/loans/fixed']], { seen: ['.cards'], from: SRC[4] })), ...times(5, () => visit([['.cards a', 'https://partner.example.org/x']], { seen: ['.cards'], from: SRC[5] })),
    ...times(3, () => visit([['.hero a', '#top']], { seen: ['.hero'], from: SRC[6] })), visit([['.cards a', '/loans/fixed']], { w: 1, from: SRC[7] }), visit([], { w: 2, from: SRC[6] })];
  const pack = () => packOf(VIEWS(), { domain: 'www.example.com', path: '/loans', days: 30 });
  const total = (rows, k = 'share') => +rows.reduce((a, r) => a + r[k], 0).toFixed(6);
  const column = (paths, k) => { const m = new Map(); for (const x of paths) m.set(x[k], (m.get(x[k]) || 0) + x.value); return m; };

  test('what visitors do, where they come from and each column of the flow add to their whole; nothing under 0.5% is lost', () => {
    const d = dataView(pack(), { page: index });
    assert.deepEqual(d.facts.does.map((x) => x.key), ['left', 'clicked', 'went']); assert.equal(total(d.facts.does), 1); assert.equal(Math.round(d.facts.does[0].share * 1000) / 1000, d.facts.bounce, 'left without a click is the share that leaves');
    assert.deepEqual(d.facts.channels.map((x) => x.name), ['Google search', 'Bing search', 'Facebook', 'Duckduckgo search', 'LinkedIn', 'other sources'], 'the five largest, then the rest'); assert.equal(total(d.facts.channels), 1);
    assert.equal(total(d.flow.paths, 'value'), 1); for (const k of ['from', 'did', 'to']) assert.equal(+[...column(d.flow.paths, k).values()].reduce((a, b) => a + b, 0).toFixed(6), 1, `the column ${k}`);
    // (the links, as before, leave out what is under 0.5%: their first column falls short of the whole; the paths keep it, in the "other" rows)
    const first = d.flow.links.filter((l) => l.source.startsWith('from ')); assert.ok(total(first, 'value') < 1); assert.ok(!d.flow.links.some((l) => l.value < 0.005));
    const small = d.flow.paths.filter((x) => x.value < 0.005); assert.ok(small.length >= 1); assert.ok(small.every((x) => x.from === 'from other sources'), 'what is small is in the other rows');
    assert.deepEqual(d.flow.paths[0], { from: 'from Google search', did: 'clicked in hero', to: 'to /apply', by: 'Google search', value: d.flow.paths[0].value }); assert.ok(d.flow.paths.every((x, i, a) => i === 0 || a[i - 1].value >= x.value), 'the largest first');
    assert.deepEqual(d.flow.paths.find((x) => x.did === 'left without a click'), { from: 'from Bing search', did: 'left without a click', to: null, by: 'Bing search', value: 0.2409 }, 'a visit that left went nowhere');
    // a path's names are the links' own, so both charts name the same things
    const nodes = new Set(d.flow.nodes); for (const x of d.flow.paths.filter((y) => y.value >= 0.01)) for (const name of [x.from, x.did, x.to].filter(Boolean)) assert.ok(nodes.has(name), name); });
  test('a part whose share rounds to 0 is left out, never a row of 0: the rest still adds to its whole; kept from a browser, the paths stay', () => {
    // 200 visits of weight 10,000 that leave, and one of weight 1 that clicks through, from somewhere else
    const d = dataView(packOf([...times(200, () => visit([], { w: 10000 })), visit([['.cards a', '/loans/fixed']], { w: 1, from: SRC[6] })], { domain: 'www.example.com', path: '/loans', days: 30 }), { page: index });
    assert.deepEqual(d.facts.does, [{ key: 'left', share: 1 }]); assert.deepEqual(d.facts.channels, [{ name: 'Google search', share: 1 }]); assert.deepEqual(d.flow.paths, [{ from: 'from Google search', did: 'left without a click', to: null, by: 'Google search', value: 1 }]);
    const kept = dataViewOf(JSON.parse(JSON.stringify(d)), {}); assert.deepEqual(kept.flow.paths, d.flow.paths); assert.deepEqual(kept.facts.does, d.facts.does); assert.deepEqual(kept.facts.channels, d.facts.channels);
    // a view made before this, with rows of 0: the rows go, the paths stay (a row out of range still drops them whole: the test below)
    const older = JSON.parse(JSON.stringify(d)); older.flow.paths.push({ from: 'from other sources', did: 'clicked in cards', to: 'to /loans/fixed', by: 'other sources', value: 0 }); older.facts.does.push({ key: 'went', share: 0 }); older.facts.channels.push({ name: 'other sources', share: 0 });
    const k2 = dataViewOf(older, {}); assert.deepEqual(k2.flow.paths, d.flow.paths); assert.deepEqual(k2.facts.does, d.facts.does); assert.deepEqual(k2.facts.channels, d.facts.channels); });
  test('the links are what they were', () => { const d = dataView(pack(), { page: index }); const { paths, ...flow } = d.flow; assert.deepEqual(Object.keys(flow), ['nodes', 'links']); assert.equal(d.flow.links[0].value, 0.3613); assert.deepEqual(Object.keys(d.flow.links[0]), ['source', 'target', 'value']); });
  test('no visits: no part is made up', () => { const d = dataView(packOf([], { domain: 'www.example.com', path: '/loans', days: 30 }), { page: index }); assert.ok(!('does' in d.facts)); assert.ok(!('channels' in d.facts)); assert.ok(!('paths' in d.flow)); assert.deepEqual(d.flow.links, []); });
  test('a block\'s most clicked things: a link by where it goes, with its words on the page, 4 at most', () => {
    const d = dataView(pack(), { page: index }); const [hero, cards] = d.sections;
    assert.deepEqual(hero.targets, [{ to: '/apply', text: 'Apply now', share: 0.36 }, { to: '/rates', text: 'See the rates', share: 0.12 }, { to: '/#top', share: 0.04 }]);
    assert.deepEqual(cards.targets, [{ to: '/loans/fixed', text: 'Fixed', share: 0.07 }, { to: '/x', text: 'A partner', share: 0.06 }], 'a link to another site by its path, as the page\'s own list writes it; a click on a picture names no link');
    const many = pageIndexOf({ blocks: [{ block: 'hero', text: 'x', selector: 'main .hero', links: ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => ({ to: `/${x}`, text: x.toUpperCase() })), media: [], heads: [] }] });
    const v = dataView(packOf(['a', 'b', 'c', 'd', 'e', 'f'].flatMap((x, i) => times(6 - i, () => visit([['.hero a', `/${x}`], ['.hero a', `/${x}`]]))), { domain: 'www.example.com', path: '/loans', days: 30 }), { page: many });
    assert.deepEqual(v.sections[0].targets.map((t) => t.to), ['/a', '/b', '/c', '/d']); assert.equal(v.sections[0].targets[0].share, 0.29, 'a view that clicked a thing twice counts once');
    assert.ok(!('targets' in dataView(pack(), { blocks: ['hero', 'cards'] }).sections[0]), 'without the page\'s own blocks nothing is placed'); });
  test('a block\'s clicks that go nowhere, from the friction read of the same visits', () => {
    const p = pack(); const fr = frictionOfPack(p, { page: { domain: 'www.example.com', path: '/loans' }, index }); const d = dataView(p, { page: index, friction: fr });
    assert.deepEqual(d.sections[1].dead, [{ part: 'picture', selector: '.cards .cards-card-image img', share: 0.45, views: 0.108 }]); assert.ok(!('dead' in d.sections[0]));
    assert.ok(!dataView(p, { page: index }).sections.some((x) => 'dead' in x), 'no friction read given: none said'); });
  test('a view the browser made with these parts is kept as it is; one made before they existed is filled in from its links', async () => {
    const p = pack(); const made = dataView(p, { page: index, friction: frictionOfPack(p, { page: { domain: 'www.example.com', path: '/loans' }, index }) });
    const kept = dataViewOf(JSON.parse(JSON.stringify(made)), { domain: 'www.example.com', path: '/loans' }); assert.deepEqual(kept.facts, made.facts); assert.deepEqual(kept.flow, made.flow); assert.deepEqual(kept.sections, made.sections);
    const ctx = makeCtx({}); const r = await post(ctx, 'variants/data/keep', { data: made }); assert.equal(r.status, 200); assert.deepEqual(r.body.data.flow.paths, made.flow.paths); assert.deepEqual((await ctx.store.get(`variantsdata:${PID}`)).sections[1].dead, made.sections[1].dead);
    // an older extension's view: no does, no channels, no paths
    const old = JSON.parse(JSON.stringify(made)); delete old.facts.does; delete old.facts.channels; delete old.flow.paths; const filled = dataViewOf(old, {});
    assert.equal(total(filled.facts.does), 1); assert.equal(total(filled.facts.channels), 1); assert.ok(!('paths' in filled.flow), 'the chart is drawn from the links');
    for (const x of made.facts.does) assert.ok(Math.abs(filled.facts.does.find((y) => y.key === x.key).share - x.share) < 0.005, x.key);
    for (const x of made.facts.channels) assert.ok(Math.abs(filled.facts.channels.find((y) => y.name === x.name).share - x.share) < 0.005, x.name); });
  test('parts that do not add to their whole are not kept: read again from the links, or left out', () => {
    const made = dataView(pack(), { page: index }); const bad = JSON.parse(JSON.stringify(made));
    bad.facts.does = [{ key: 'left', share: 0.9 }, { key: 'went', share: 0.5 }, { key: 'left', share: 0.1 }]; bad.facts.channels = [{ name: 'Made up', share: 0.2 }]; bad.flow.paths = [...bad.flow.paths, { from: 'from nowhere', did: 'left without a click', to: null, value: 0.4 }];
    const d = dataViewOf(bad, {}); assert.equal(total(d.facts.does), 1); assert.equal(d.facts.does[0].share, 0.241); assert.ok(!d.facts.channels.some((x) => x.name === 'Made up')); assert.equal(total(d.facts.channels), 1); assert.ok(!('paths' in d.flow));
    // links that account for less than nine visits in ten say too little: nothing is filled in
    const thin = dataViewOf({ facts: { views: 900, sampled: 12 }, flow: { links: [{ source: 'from Google search', target: 'left without a click', value: 0.5 }] } }, {}); assert.ok(!('does' in thin.facts)); assert.ok(!('channels' in thin.facts));
    // what is kept is trimmed: 4 things a block, names cut, a share out of range out
    const t = dataViewOf({ facts: { views: 10, sampled: 10 }, sections: [{ block: 'hero', saw: 1, clicked: 0.5, targets: [{ to: '/a', text: 'x'.repeat(200), share: 0.3 }, { share: 0.2 }, { to: '/b', share: 7 }, { text: 'B', share: 0.1 }, { to: '/c', share: 0.1 }, { to: '/d', share: 0.1 }],
      dead: [{ part: 'picture', selector: '.a img', share: 0.4, views: 3 }, { selector: '.b', share: 0.2 }, { part: 'heading', share: 0 }] }] }, {});
    assert.deepEqual(t.sections[0].targets, [{ to: '/a', text: 'x'.repeat(80), share: 0.3 }, { text: 'B', share: 0.1 }]); assert.deepEqual(t.sections[0].dead, [{ part: 'picture', selector: '.a img', share: 0.4 }]); });
});

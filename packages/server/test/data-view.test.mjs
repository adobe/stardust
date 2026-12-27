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
import { pageIndexOf } from '../src/place.mjs';
import { findingsOfData } from '../src/findings.mjs';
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
  test('files that did not come are counted: with no view in the others, the read does not say there are none', async () => {
    const down = (every) => { const f = bundler('k'); let i = 0; return async (url) => { i += 1; return i % every ? f(url) : new Response('down', { status: 400 }); }; };
    const opts = { domain: 'www.example.com', path: '/loans', domainKey: 'k', endpoint: 'https://bundles.test' };
    const none = await read({ ...opts, fetch: down(1) }); assert.equal(none.pack.total, 0); assert.ok(none.pack.unread.files === none.pack.unread.of && none.pack.unread.of >= 30, JSON.stringify(none.pack.unread));
    const some = await read({ ...opts, fetch: down(7) }); assert.ok(some.pack.unread.files > 0 && some.pack.unread.files < some.pack.unread.of); assert.equal((await read({ ...opts, fetch: bundler('k') })).pack.unread, undefined, 'all of them read: nothing of it');
    const d = dataView(none.pack); assert.deepEqual([d.facts.views, d.facts.unread], [0, none.pack.unread]); assert.deepEqual(dataViewOf(d).facts.unread, none.pack.unread, 'kept with the view'); assert.equal(dataViewOf({ ...d, facts: { ...d.facts, unread: { files: 'x' } } }).facts.unread, undefined); });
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
    const { does, channels, ...facts } = d.facts; assert.deepEqual(facts, { views: 900, days: null, sampled: 12, bounce: 0, devices: [{ device: 'mobile', share: 0.4 }, { device: 'desktop', share: null }] });
    assert.deepEqual([does.map((x) => x.share), channels], [[1, 0, 0], [{ name: 'Google search', share: 1 }]], 'read from its links');
    assert.deepEqual(d.flow.links.map((l) => l.source), ['from Google search']); assert.deepEqual(d.sections, [{ block: 'cards', saw: 0.5, clicked: 0 }]);
    assert.equal(d.groups.length, 1); assert.equal(d.groups[0].label, 'Phone visitors from Google search'); assert.match(d.followUp, /^Make 1 variant of this page, one for each group: Phone visitors from Google search \(30% of visits/);
    assert.equal(dataViewOf({ facts: {} }), null); assert.equal(dataViewOf(null), null);
    assert.equal((await post(makeCtx({}), 'variants/data/keep', { data: { flow: {} } })).status, 400); });
});

// (made-up visits of a made-up page: a referrer, the block clicked, where it went)
const visit = (from, clicks, { w = 100, ua = 'desktop:mac' } = {}) => ({ ...view('/loans', clicks, { ua, w, seen: ['.hero'] }), events: [{ checkpoint: 'enter', source: from }, { checkpoint: 'viewblock', source: '.hero' }, ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
const packed = (views) => packOf(views, { domain: 'www.example.com', path: '/loans', days: 7 }); const G = 'https://www.google.com/'; const add = (l, k = 'share') => +l.reduce((a, x) => a + x[k], 0).toFixed(6);
const by = (l, k) => { const m = {}; for (const x of l) m[x[k]] = +((m[x[k]] || 0) + x.value).toFixed(4); return m; };
describe('shares that add to their whole', () => {
  const many = () => [...times(120, () => visit(G, [])), ...times(60, () => visit(G, [['.cards a', '/apply?x=1']])), ...times(20, () => visit('https://www.bing.com/', [['.hero a', '#more']])), ...times(20, () => visit('https://www.bing.com/', [['.hero a', '#more'], ['.cards a', '/apply']])),
    ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((x) => visit(`https://${x}.example.org/`, [[`.block-${x} a`, `/to-${x}`]])), visit('https://z.example.org/', [])];
  test('what visitors do, where they come from and each column of the flow add to their whole; nothing under half a percent is lost', () => {
    const d = dataView(packed(many())); const { does, channels } = d.facts; assert.equal(add(does), 1); assert.equal(add(channels), 1); assert.equal(add(d.flow.paths, 'value'), 1);
    assert.deepEqual(does.map((x) => x.key), ['left', 'clicked', 'went']); assert.ok(Math.abs(does[0].share - 121 / 229) < 0.002); assert.ok(Math.abs(does[1].share - 20 / 229) < 0.002, 'a click on this page'); assert.ok(Math.abs(does[2].share - 88 / 229) < 0.002, 'a later click that led away counts as going');
    assert.ok(channels.length <= 6); assert.equal(channels.at(-1).name, 'other sources'); assert.ok(channels.at(-1).share > 0);
    for (const k of ['from', 'did', 'to']) assert.equal(+Object.values(by(d.flow.paths, k)).reduce((a, b) => a + b, 0).toFixed(4), 1, k); assert.ok(Math.abs(by(d.flow.paths, 'to')['left without a click'] - does[0].share) < 0.001, 'the flow says what the bar says');
    const small = d.flow.links.reduce((a, l) => a + (l.source.startsWith('from ') ? l.value : 0), 0); assert.ok(small < 0.99, 'the links of before drop what is small'); assert.ok(by(d.flow.paths, 'did')['other blocks'] > 0); assert.ok(d.flow.paths.every((x) => x.by === x.from));
    assert.deepEqual(dataViewOf(d, { path: '/loans' }).flow.paths, d.flow.paths, 'kept as they are'); });
  test('with no visits there are no parts, never a zero', () => { const d = dataView(packed([])); assert.equal('does' in d.facts, false); assert.equal('channels' in d.facts, false); assert.equal('paths' in d.flow, false); });
  test('a view made by an older extension is filled in from its links; parts that add to no whole are not believed', () => {
    const d = dataView(packed(many())); const { does, channels, ...facts } = d.facts; const { paths, ...flow } = d.flow; const old = dataViewOf({ ...d, facts, flow }, { path: '/loans' });
    assert.equal(add(old.facts.does), 1); assert.equal(add(old.facts.channels), 1); assert.ok(old.facts.does[0].share > 0.5); assert.ok(old.facts.does[2].share > 0.2); assert.equal(old.facts.channels[0].name, 'Google search'); assert.equal('paths' in old.flow, false);
    const bad = dataViewOf({ ...d, facts: { ...d.facts, does: [{ key: 'left', share: 0.9 }, { key: 'clicked', share: 0.9 }, { key: 'went', share: 0.9 }], channels: [{ name: 'x', share: 0.1 }] }, flow: { ...d.flow, paths: d.flow.paths.slice(1) } }, { path: '/loans' });
    assert.deepEqual(bad.facts, old.facts); assert.equal('paths' in bad.flow, false); });
  test('what is clicked in a block, by where it goes, and its parts that go nowhere, of the block\'s clicks', () => {
    const views = [...times(12, () => visit(G, [['.cards .cards-card-image img', '']])), ...times(6, () => visit(G, [['.cards a', '/apply?x=1']])), ...times(4, () => visit(G, [['.cards a', '/apply/']])), ...['p', 'q', 'r', 's'].map((x) => visit(G, [['.cards a', `/${x}`]]))];
    const s = dataView(packed(views)).sections.find((x) => x.block === 'cards'); assert.equal(s.targets.length, 4); assert.deepEqual(s.targets[0], { to: '/apply', text: '', share: +(10 / 26).toFixed(3) }); assert.deepEqual(s.dead, [{ part: 'picture', selector: '.cards .cards-card-image img', share: +(12 / 26).toFixed(3) }]);
    const page = pageIndexOf({ blocks: [{ block: 'tiles', text: 'Our loans', selector: 'main .tiles', links: [{ to: '/apply', text: 'Apply for a loan' }] }] }); const placed = dataView(packed(views), { page }).sections.find((x) => x.block === 'tiles'); assert.deepEqual(placed.targets, [{ to: '/apply', text: 'Apply for a loan', share: 1 }], 'in the page\'s own words');
    const kept = dataViewOf({ facts: { views: 1, sampled: 1 }, sections: [{ block: 'cards', saw: 0.5, clicked: 0.2, targets: [{ to: '/a', text: 'x'.repeat(200), share: 0.4 }, { to: '/b', share: 7 }, 'no', { to: '/d', share: 0.1 }, { to: '/e', share: 0.1 }], dead: [{ part: 'picture', selector: '.a', share: 0.2 }, { share: 0.3 }] }] }).sections[0];
    assert.deepEqual(kept.targets, [{ to: '/a', text: 'x'.repeat(80), share: 0.4 }, { to: '/d', text: '', share: 0.1 }]); assert.deepEqual(kept.dead, [{ part: 'picture', selector: '.a', share: 0.2 }]); });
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

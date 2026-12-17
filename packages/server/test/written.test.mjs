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
// What is recorded as written to a site (variants/written, page/written, block/written) is only what the server itself knows to be the
// place: the request's own site, the path the set, the thread or the version names, a branch named as Stardust's, a pull request of the
// site's repository. Anything else is refused and not recorded; and what a record from before holds that is anywhere else is not listed
// (memory/written), so it is never offered for removal.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, writtenAt, docPathOf } from '../src/handlers.mjs';
import { versionOf, versionOfBefore } from '../src/site-write.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, quiet, URL_ATTEND, PID } from './helpers.mjs';

const ANA = { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' };
const handle = createHandler({ auth: { config: { required: true, signIn: null }, user: async () => ANA } });
const SP = 'sp_ana1'; const HOST = 'https://main--demo--example.aem.page'; const V = '/attend/variants/set-a1/bold';
const call = (ctx, route, body = {}, url = URL_ATTEND) => quiet(() => handle({ method: 'POST', route, body: { url, space: SP, ...body }, query: {} }, ctx));
const sets = (extra = {}) => [{ id: 'vs_1', at: '2026-12-16T10:00:00.000Z', threadId: 't_v', variants: [{ slug: 'bold', path: V, title: 'Bold', draft: true }, { slug: 'calm', path: '/attend/variants/set-a1/calm', title: 'Calm', draft: true }], ...extra }];
const NEW = '/offers-spring'; const threads = () => [{ id: 't_np', kind: 'designer', newPage: { path: NEW }, entries: [{ id: 'e1', author: 'stardust', text: 'A new page', newPage: { path: NEW, title: 'Spring offers', html: '<body><header></header><main><div><h1>Spring</h1></div></main><footer></footer></body>', blocks: [], images: [] } }] }];
const seeded = (seed = {}) => ({ ...makeCtx({ seed: { [`variants:${PID}:${SP}`]: sets(), [`threads:${PID}:${SP}`]: threads(), ...seed } }), db: nodeDb(':memory:') });
const setNow = async (ctx) => (await ctx.store.get(`variants:${PID}:${SP}`))[0];

describe('an address counts only on the request\'s own site, at the document the server knows', () => {
  test('the same organisation and site on any branch, host or login proxy, and the same document', () => {
    for (const ok of [`${HOST}${V}`, `https://sl-attend-set-a1--demo--example.aem.page${V}`, `https://main--demo--example.aem.live${V}`, `https://main--demo--example.preview.aem.new${V}`, `${HOST}${V}.html`]) assert.equal(writtenAt(URL_ATTEND, ok, V), true, ok);
    for (const no of [`https://main--other--example.aem.page${V}`, `https://main--demo--elsewhere.aem.page${V}`, `${HOST}/attend`, `${HOST}${V}/more`, `http://main--demo--example.aem.page${V}`, `https://www.example.com${V}`, '', null, 42]) assert.equal(writtenAt(URL_ATTEND, no, V), false, String(no));
    assert.equal(writtenAt('https://www.example.com/attend', `${HOST}${V}`, V), false, 'a request off an Edge Delivery site has no site to be on'); assert.equal(docPathOf('/a/'), '/a/index'); assert.equal(docPathOf('/a.html'), '/a'); assert.equal(writtenAt(URL_ATTEND, `${HOST}/a/`, '/a/index'), true); });
});

describe('variants/written', () => {
  test('a variant\'s address on this site at its own path is recorded, with its branch and pull request', async () => {
    const ctx = seeded(); const r = await call(ctx, 'variants/written', { setId: 'vs_1', urls: { [V]: `${HOST}${V}` }, branch: 'sl-attend-set-a1', pr: 'https://github.com/example/demo/pull/7', via: 'browser' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    const s = await setNow(ctx); assert.deepEqual([s.variants[0].url, s.variants[0].draft, s.variants[1].draft, s.branch, s.pr, s.site], [`${HOST}${V}`, undefined, true, 'sl-attend-set-a1', 'https://github.com/example/demo/pull/7', 'example/demo']); });
  for (const [what, body, says] of [
    ['an address on another site', { urls: { [V]: `https://main--other--example.aem.page${V}` } }, /not where .*bold is on this page's site/],
    ['an address at another path of this site', { urls: { [V]: `${HOST}/products` } }, /not where/],
    ['an address that is not one', { urls: { [V]: 42 } }, /not where/],
    ['a pull request of another repository', { urls: { [V]: `${HOST}${V}` }, pr: 'https://github.com/example/other/pull/7' }, /not a pull request of this page's site/],
    ['a branch that is not one of Stardust\'s', { urls: { [V]: `${HOST}${V}` }, branch: 'main' }, /not a branch Stardust makes/]])
    test(`${what} is refused, and nothing of the call is recorded`, async () => { const ctx = seeded(); const before = JSON.stringify(await setNow(ctx)); const r = await call(ctx, 'variants/written', { setId: 'vs_1', via: 'browser', ...body });
      assert.equal(r.status, 400); assert.match(r.body.error, says); assert.match(r.body.error, /nothing was recorded/); assert.equal(JSON.stringify(await setNow(ctx)), before); assert.deepEqual((await call(ctx, 'memory/written')).body.sites, []); });
  test('a request from a page off an Edge Delivery site records no address', async () => {
    const url = 'https://www.example.com/attend'; const pid = 'u_www_example_com_attend'; const ctx = seeded({ [`variants:${pid}:${SP}`]: sets() });
    assert.equal((await call(ctx, 'variants/written', { setId: 'vs_1', urls: { [V]: `${HOST}${V}` } }, url)).status, 400); assert.equal((await call(ctx, 'variants/written', { setId: 'vs_1', urls: {} }, url)).status, 200); });
});

describe('a changed page saved as a version', () => {
  const changed = () => sets({ output: 'changed-page', variants: [{ slug: 'warmer-hero', path: '/attend/variants/set-a1/warmer-hero', title: 'Warmer hero', draft: true }] }); const site = { org: 'example', site: 'demo', ref: 'main' };
  test('its place is the one the server derives from its name and the page; then the set and the page\'s versions keep it', async () => {
    const ctx = seeded({ [`variants:${PID}:${SP}`]: changed() }); const ver = versionOf(site, 'Warmer hero', '/attend'); assert.equal(ver.path, '/drafts/stardust/attend/versions/warmer-hero');
    const r = await call(ctx, 'variants/written', { setId: 'vs_1', urls: {}, version: { slug: ver.slug, branch: ver.branch, path: ver.path, url: ver.url, name: 'Warmer hero' }, branch: ver.branch, via: 'browser' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    const s = await setNow(ctx); assert.equal(s.version.url, ver.url); assert.equal(s.version.site, undefined); assert.equal(s.site, 'example/demo'); assert.equal((await ctx.store.get(`views:${PID}:${SP}`))[0].eds.url, ver.url);
    const listed = (await call(ctx, 'memory/written')).body.sites[0]; assert.deepEqual(listed.documents.map((d) => [d.path, d.kind]), [['/drafts/stardust/attend/versions/warmer-hero', 'version']]); assert.deepEqual(listed.branches.map((b) => b.branch), ['sl-warmer-hero']); });
  // FEEDBACK.md F30: an extension from before writes a version in its own folder /<slug>/: that place is still taken, kept and listed
  test('a version where one was kept before (/<slug>/<the page\'s path>) is still recorded and listed', async () => {
    const ctx = seeded({ [`variants:${PID}:${SP}`]: changed() }); const ver = versionOfBefore(site, 'Warmer hero', '/attend'); assert.equal(ver.path, '/warmer-hero/attend');
    const r = await call(ctx, 'variants/written', { setId: 'vs_1', urls: {}, version: { slug: ver.slug, branch: ver.branch, path: ver.path, url: ver.url, name: 'Warmer hero' }, branch: ver.branch, via: 'browser' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    const listed = (await call(ctx, 'memory/written')).body.sites[0]; assert.deepEqual(listed.documents.map((d) => [d.path, d.kind]), [['/warmer-hero/attend', 'version']]); assert.deepEqual(listed.branches.map((b) => b.branch), ['sl-warmer-hero']); });
  for (const [what, v] of [['a folder the name does not give (a page of the site\'s own)', { slug: 'products', branch: 'sl-products', path: '/products/attend', url: 'https://sl-products--demo--example.aem.page/products/attend', name: 'Warmer hero' }],
    ['another page\'s path in its folder', { slug: 'warmer-hero', branch: 'sl-warmer-hero', path: '/warmer-hero/pricing', url: 'https://sl-warmer-hero--demo--example.aem.page/warmer-hero/pricing', name: 'Warmer hero' }],
    ['another page\'s versions', { slug: 'warmer-hero', branch: 'sl-warmer-hero', path: '/drafts/stardust/pricing/versions/warmer-hero', url: 'https://sl-warmer-hero--demo--example.aem.page/drafts/stardust/pricing/versions/warmer-hero', name: 'Warmer hero' }],
    ['another name among this page\'s versions', { slug: 'products', branch: 'sl-products', path: '/drafts/stardust/attend/versions/products', url: 'https://sl-products--demo--example.aem.page/drafts/stardust/attend/versions/products', name: 'Warmer hero' }],
    ['a variant\'s place', { slug: 'warmer-hero', branch: 'sl-warmer-hero', path: '/drafts/stardust/attend/variants/set-a1/warmer-hero', url: 'https://sl-warmer-hero--demo--example.aem.page/drafts/stardust/attend/variants/set-a1/warmer-hero', name: 'Warmer hero' }],
    ['an address on another site', { slug: 'warmer-hero', branch: 'sl-warmer-hero', path: '/drafts/stardust/attend/versions/warmer-hero', url: 'https://sl-warmer-hero--other--example.aem.page/drafts/stardust/attend/versions/warmer-hero', name: 'Warmer hero' }],
    ['an address at another document than its path', { slug: 'warmer-hero', branch: 'sl-warmer-hero', path: '/drafts/stardust/attend/versions/warmer-hero', url: `${HOST}/attend`, name: 'Warmer hero' }]])
    test(`${what} is refused`, async () => { const ctx = seeded({ [`variants:${PID}:${SP}`]: changed() }); const r = await call(ctx, 'variants/written', { setId: 'vs_1', urls: {}, version: v, via: 'browser' });
      assert.equal(r.status, 400); assert.match(r.body.error, /not where a version of this page is kept/); assert.equal((await setNow(ctx)).version, undefined); assert.equal(await ctx.store.get(`views:${PID}:${SP}`), null); });
});

describe('page/written', () => {
  test('the new page at the path this server planned, on this site: recorded with its branch', async () => {
    const ctx = seeded(); const r = await call(ctx, 'page/written', { threadId: 't_np', href: `https://sl-offers-spring--demo--example.aem.page${NEW}`, branch: 'sl-offers-spring', via: 'browser' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.written.site, r.body.written.branch], ['example/demo', 'sl-offers-spring']); const listed = (await call(ctx, 'memory/written')).body.sites[0]; assert.deepEqual(listed.documents.map((d) => d.path), [NEW]); });
  for (const [what, body, says] of [['another site', { href: `https://main--other--example.aem.page${NEW}` }, /not where the new page/], ['another path of this site (a page of its own)', { href: `${HOST}/products` }, /not where the new page/],
    ['a branch that is not Stardust\'s', { href: `${HOST}${NEW}`, branch: 'main' }, /not a branch Stardust makes/]])
    test(`${what} is refused, and nothing is recorded`, async () => { const ctx = seeded(); const r = await call(ctx, 'page/written', { threadId: 't_np', via: 'browser', ...body }); assert.equal(r.status, 400); assert.match(r.body.error, says);
      assert.equal((await ctx.store.get(`threads:${PID}:${SP}`))[0].entries[0].newPage.written, undefined); assert.deepEqual((await call(ctx, 'memory/written')).body.sites, []); });
});

describe('block/written', () => {
  test('a pull request of another repository is refused; the site\'s own is recorded with its branch', async () => {
    const ctx = seeded(); const no = await call(ctx, 'block/written', { block: 'cards', branch: 'sl-block-cards', pr: 'https://github.com/example/other/pull/9', revisions: [{ css: '.cards { gap: 0 }' }] }); assert.equal(no.status, 400); assert.match(no.body.error, /not a pull request of this page's site/);
    assert.equal(await ctx.store.get('blockcode:main--demo--example.aem.page:cards'), null); assert.deepEqual((await call(ctx, 'memory/written')).body.sites, []);
    const ok = await call(ctx, 'block/written', { block: 'cards', branch: 'sl-block-cards', pr: 'https://github.com/example/demo/pull/9', revisions: [{ css: '.cards { gap: 0 }' }] }); assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual((await call(ctx, 'memory/written')).body.sites.map((s) => [s.site, s.branches.map((b) => [b.branch, b.pr])]), [['example/demo', [['sl-block-cards', 'https://github.com/example/demo/pull/9']]]]); });
});

describe('memory/written leaves out what a record holds that is not where the record says', () => {
  test('records as they could be kept before: an address on another site, at another path, a version outside its folder, a new page elsewhere, a pull request of another repository', async () => {
    const at = '2026-12-10T10:00:00.000Z'; const ctx = seeded({
      [`variants:${PID}:${SP}`]: [
        { id: 'vs_other_site', at, variants: [{ path: V, url: `https://main--victim--example.aem.page${V}`, via: 'browser' }], branch: 'sl-x1', pr: 'https://github.com/example/victim/pull/1' },
        { id: 'vs_other_path', at, variants: [{ path: V, url: `${HOST}/products`, via: 'browser' }] },
        { id: 'vs_version', at, output: 'changed-page', variants: [{ path: '/attend/variants/s/w', url: `${HOST}/products/index` }], version: { slug: 'warmer', branch: 'sl-warmer', path: '/products/index', url: `${HOST}/products/` } },
        { id: 'vs_good', at, variants: [{ path: V, url: `${HOST}${V}`, via: 'browser' }], branch: 'sl-attend-set-a1', pr: 'https://github.com/example/other/pull/3' }],
      [`threads:${PID}:${SP}`]: [{ id: 't_np', kind: 'designer', entries: [{ id: 'e1', author: 'stardust', newPage: { path: NEW, html: '<body></body>', written: { url: `${HOST}/products`, branch: 'sl-offers-spring', at } } }] }],
      [`views:${PID}:${SP}`]: [{ id: 'v_1', kind: 'saved', eds: { status: 'done', url: `${HOST}/products/`, slug: 'warmer', branch: 'sl-warmer', at } }],
      // a set kept under a page of another site, naming this site's document
      [`variants:u_main_other_example_aem_page_attend:${SP}`]: [{ id: 'vs_wrong_key', at, variants: [{ path: '/attend/variants/set-b1/a', url: `${HOST}/attend/variants/set-b1/a` }], branch: 'sl-y1' }] });
    await call(ctx, 'memory/mine'); const r = (await call(ctx, 'memory/written')).body; assert.deepEqual(r.sites.map((s) => s.site), ['example/demo']);
    assert.deepEqual(r.sites[0].documents.map((d) => d.path), [V], 'only the document that is where its set says'); assert.deepEqual(r.sites[0].branches, [{ branch: 'sl-attend-set-a1', kind: 'variants', at }], 'its branch, without a pull request of another repository');
    assert.ok(!JSON.stringify(r).includes('victim') && !JSON.stringify(r).includes('/products')); });
});

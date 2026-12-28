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
// The gate (gate.js): where the overlay comes without a click (a tab marked for the page's site, a site the person turned on, a pass the
// background gave), and what a page may ask of the server through the bridge (its own site only, never the person's own across sites).
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createGate, PERSONAL, NOT_FOR_PAGES, OTHER_SITE, siteLabel } from '../gate.js';
import { siteKey } from '../../server/src/eds-url.mjs';

const area = (data = {}) => ({ data, async get(k) { if (k == null) return { ...data }; if (typeof k === 'string') return { [k]: data[k] }; return Object.fromEntries(k.map((x) => [x, data[x]])); },
  async set(v) { Object.assign(data, structuredClone(v)); }, async remove(k) { for (const x of [].concat(k)) delete data[x]; } });
const API = 'https://api.stardust.example';
const SITE = 'https://main--web--acme.aem.page/products/'; const BRANCH = 'https://sl-new-hero--web--acme.aem.live/products/'; const OTHER = 'https://main--shop--other.aem.page/';

describe('a site, as the gate counts it', () => {
  test('an Edge Delivery site is its repository: every branch, .aem.page, .aem.live and the login proxy', () => {
    assert.equal(siteKey(SITE), 'eds:acme/web'); assert.equal(siteKey(BRANCH), 'eds:acme/web'); assert.equal(siteKey('https://main--web--acme.preview.aem.new/x'), 'eds:acme/web');
    assert.notEqual(siteKey(OTHER), siteKey(SITE)); });
  test('any other page is its origin; an address that is not a web page has no site', () => {
    assert.equal(siteKey('https://www.example.com/a/b?c#d'), 'https://www.example.com'); assert.notEqual(siteKey('https://example.com/'), siteKey('https://www.example.com/'));
    assert.equal(siteKey('http://localhost:3000/x'), 'http://localhost:3000');
    for (const u of ['chrome://extensions', 'about:blank', 'javascript:1', 'not an address', '']) assert.equal(siteKey(u), null); });
  test('its name for a person', () => { assert.equal(siteLabel('eds:acme/web'), 'acme/web'); assert.equal(siteLabel('https://www.example.com'), 'www.example.com'); });
});

describe('where the overlay comes without a click', () => {
  let local; let session; let gate; let clock;
  beforeEach(() => { local = area(); session = area(); clock = 1e12; gate = createGate({ storage: { local, session }, siteKey, now: () => clock }); });

  test('a tab nobody marked, on a site nobody turned on: no', async () => { assert.equal(await gate.wants(1, SITE), null); assert.equal(await gate.wants(1, `${SITE}#sl-wall`), null); assert.equal(await gate.wants(1, `${SITE}#sl-reveal=x`), null); });
  test('a tab marked for a site gets it on that site, on any branch of it, and loses the mark on another site', async () => {
    await gate.mark(1, siteKey(SITE)); assert.deepEqual(await gate.wants(1, SITE), { opts: {} }); assert.deepEqual(await gate.wants(1, BRANCH), { opts: {} });
    assert.equal(await gate.wants(1, OTHER), null); assert.equal(await gate.markOf(1), null);
    // back on the first site: the mark is gone, a click is needed again
    assert.equal(await gate.wants(1, SITE), null); });
  test('a site turned on gets it on every tab, and marks the tab', async () => {
    await gate.setAlways(siteKey(SITE), true); assert.equal(await gate.isAlways('eds:acme/web'), true); assert.deepEqual(await gate.wants(7, BRANCH), { opts: {} }); assert.deepEqual(await gate.markOf(7), { site: 'eds:acme/web' });
    assert.equal(await gate.wants(7, OTHER), null);
    await gate.setAlways(siteKey(SITE), false); assert.equal(await gate.isAlways('eds:acme/web'), false); assert.equal(await gate.wants(8, SITE), null); assert.deepEqual(local.data.always, {}); });
  test('a pass is for one site, once, for a minute', async () => {
    await gate.pass(3, siteKey(OTHER)); assert.equal(await gate.wants(3, SITE), null, 'not for another site');
    assert.deepEqual(await gate.wants(3, OTHER), { opts: {} }); assert.deepEqual(await gate.markOf(3), { site: 'eds:other/shop' }); assert.equal(session.data['go:3'], undefined, 'used once');
    await gate.unmark(3); await gate.pass(3, siteKey(OTHER)); clock += 61e3; assert.equal(await gate.wants(3, OTHER), null, 'too late'); });
  test('a mark without a site takes the site of the first page it meets', async () => {
    await session.set({ 'on:4': true }); assert.deepEqual(await gate.wants(4, SITE), { opts: {} }); assert.deepEqual(await gate.markOf(4), { site: 'eds:acme/web' }); assert.equal(await gate.wants(4, OTHER), null); });
  test('a page that is no web page never gets it', async () => { await gate.mark(1, siteKey(SITE)); await session.set({ 'on:2': true }); for (const u of ['chrome://extensions', 'about:blank', '']) { assert.equal(await gate.wants(2, u), null); } });
  test('a frame gets it only where it shows the tab\'s own site', async () => {
    await gate.mark(1, siteKey(SITE)); assert.equal(await gate.frameOk(1, SITE, BRANCH), true); assert.equal(await gate.frameOk(1, SITE, OTHER), false); assert.equal(await gate.frameOk(1, SITE, 'about:blank'), false);
    // a site the person turned on gets the overlay in its own tabs: a frame of it in a tab of another site does not
    await gate.setAlways(siteKey(OTHER), true); assert.equal(await gate.frameOk(1, SITE, OTHER), false, 'a frame of a site turned on, in another site\'s tab');
    assert.deepEqual(await gate.wants(2, OTHER), { opts: {} }); assert.equal(await gate.frameOk(2, OTHER, OTHER), true); assert.equal(await gate.frameOk(2, OTHER, SITE), false);
    // the tab's own site is its mark's, whatever address the tab is said to show
    assert.equal(await gate.frameOk(1, OTHER, OTHER), false); assert.equal(await gate.frameOk(1, '', BRANCH), true);
    // a tab without a mark: its own address decides
    assert.equal(await gate.frameOk(9, SITE, SITE), true); assert.equal(await gate.frameOk(9, SITE, 'https://www.example.com/'), false); });
});

describe('the bridge\'s question: may the document that asks have the overlay', () => {
  let local; let session; let gate; let clock; const PAGE = 'https://www.example.com/a'; const ELSE = 'https://www.example.org/';
  beforeEach(() => { local = area(); session = area(); clock = 1e12; gate = createGate({ storage: { local, session }, siteKey, now: () => clock }); });
  const top = (url, tabId = 7) => gate.hello({ tabId, tabUrl: url, url, frameId: 0 });
  test('a tab\'s top document: on a tab marked for its site, on a site the person turned on, nowhere else', async () => {
    assert.equal(await top(SITE), false);
    await gate.mark(7, siteKey(SITE)); assert.equal(await top(SITE), true); assert.equal(await top(BRANCH), true); assert.equal(await top(OTHER), false);
    await gate.setAlways(siteKey(OTHER), true); assert.equal(await top(OTHER), true); assert.equal(await top(OTHER, 8), true); assert.equal(await top(ELSE, 8), false);
    // (a mark without a site, as a test or an older build leaves it, is for the page it first meets)
    session.data['on:9'] = true; assert.equal(await top(ELSE, 9), true); });
  test('the answer keeps and drops nothing: the tab\'s mark and its pass are as they were', async () => {
    await gate.mark(7, siteKey(SITE)); await gate.pass(7, siteKey(OTHER)); const before = JSON.stringify(session.data);
    assert.equal(await top(OTHER), false); assert.equal(await top(SITE), true); assert.equal(JSON.stringify(session.data), before); });
  test('a tab\'s top document the background starts the overlay in now: for the site it started it for, for a moment', async () => {
    gate.starting(7, PAGE); assert.equal(await top(PAGE), true); assert.equal(await top('https://www.example.com/b'), true);
    assert.equal(await top(ELSE), false); assert.equal(await top(PAGE, 8), false);
    clock += 31e3; assert.equal(await top(PAGE), false);
    gate.starting(7, 'about:blank'); assert.equal(await top('about:blank'), false); });
  test('a frame of the tab\'s own site gets a yes', async () => {
    await gate.mark(7, siteKey(SITE)); assert.equal(await gate.hello({ tabId: 7, tabUrl: SITE, url: BRANCH, frameId: 12 }), true);
    assert.equal(await gate.hello({ tabId: 8, tabUrl: PAGE, url: 'https://www.example.com/framed', frameId: 3 }), true); });
  test('a frame of another site gets a no, also a site the person turned on, and one the overlay is being started for in the tab', async () => {
    await gate.mark(7, siteKey(SITE)); await gate.setAlways(siteKey(OTHER), true); gate.starting(7, OTHER);
    assert.equal(await gate.hello({ tabId: 7, tabUrl: SITE, url: OTHER, frameId: 12 }), false);
    assert.equal(await gate.hello({ tabId: 8, tabUrl: PAGE, url: ELSE, frameId: 3 }), false); });
  test('the answer is for the address the asking document has: a frame that showed the tab\'s site and shows another one now gets a no', async () => {
    await gate.mark(7, siteKey(SITE)); const frame = { tabId: 7, tabUrl: SITE, frameId: 12 };
    assert.equal(await gate.frameOk(7, SITE, SITE), true);
    assert.equal(await gate.hello({ ...frame, url: OTHER }), false); assert.equal(await gate.hello({ ...frame, url: SITE }), true); });
  test('a document without a tab or without a site gets a no', async () => {
    await gate.mark(7, siteKey(SITE));
    assert.equal(await gate.hello({ tabId: null, tabUrl: SITE, url: SITE, frameId: 0 }), false);
    for (const url of ['about:blank', 'about:srcdoc', 'data:text/html,x', 'chrome-extension://abc/options.html', '', undefined]) { assert.equal(await gate.hello({ tabId: 7, tabUrl: SITE, url, frameId: 0 }), false, String(url)); assert.equal(await gate.hello({ tabId: 7, tabUrl: SITE, url, frameId: 4 }), false, String(url)); } });
});

describe('what a page may ask of the server', () => {
  const gate = createGate({ storage: { local: area(), session: area() }, siteKey });
  const ask = (route, { body, query = '', from = SITE } = {}) => gate.apiScope({ route, url: new URL(`${API}${route}${query}`), body: body === undefined ? '' : JSON.stringify(body), senderUrl: from, api: API });

  test('its own site, by any address of it', () => {
    assert.equal(ask('/api/threads', { query: `?url=${encodeURIComponent(SITE)}&space=sp_1` }), null); assert.equal(ask('/api/reply', { body: { url: `${SITE}?x=1`, text: 'hi' } }), null);
    assert.equal(ask('/api/reply', { body: { url: BRANCH } }), null, 'a branch of the same repository'); assert.equal(ask('/api/models'), null, 'nothing named'); assert.equal(ask('/api/board', { body: { board: 'bd_1' } }), null); });
  test('another site\'s address is refused, in the body or the query', () => {
    assert.equal(ask('/api/threads', { query: `?url=${encodeURIComponent(OTHER)}` }), OTHER_SITE); assert.equal(ask('/api/memory/site', { body: { url: OTHER } }), OTHER_SITE);
    assert.equal(ask('/api/reply', { body: { url: 'https://www.example.com/' } }), OTHER_SITE); assert.equal(ask('/api/reply', { body: { url: 42 } }), OTHER_SITE); assert.equal(ask('/api/reply', { body: { url: 'nonsense' } }), OTHER_SITE);
    // both named: both must be the page's own
    assert.equal(ask('/api/reply', { query: `?url=${encodeURIComponent(SITE)}`, body: { url: OTHER } }), OTHER_SITE); });
  test('a page on any other origin is held to that origin', () => {
    assert.equal(ask('/api/reply', { body: { url: 'https://www.example.com/pricing' }, from: 'https://www.example.com/' }), null);
    assert.equal(ask('/api/reply', { body: { url: 'https://example.com/pricing' }, from: 'https://www.example.com/' }), OTHER_SITE);
    assert.equal(ask('/api/reply', { body: { url: SITE }, from: 'about:blank' }), OTHER_SITE); });
  test('what is the person\'s own across sites is never asked for a page', () => {
    for (const r of PERSONAL) { assert.equal(ask(r, { body: { url: SITE } }), NOT_FOR_PAGES); assert.equal(ask(`${r}/`, { body: {} }), NOT_FOR_PAGES); }
    // an encoded spelling of such a route is the same route (a host may decode the path); one still encoded after that is refused
    for (const r of ['/api/memory%2Fmine', '/api/%6Demory/mine', '/api/memory/forge%74', '/api/memory%252Fmine', '/api/memory/%zz']) assert.equal(ask(r, { body: {} }), NOT_FOR_PAGES, r);
    // a body this cannot read as the server would (a byte-order mark before the JSON, something that is not a string) is refused
    const raw = (body) => gate.apiScope({ route: '/api/reply', url: new URL(`${API}/api/reply`), body, senderUrl: SITE, api: API });
    assert.equal(raw(`\uFEFF${JSON.stringify({ url: 'https://elsewhere.example/' })}`), OTHER_SITE); assert.equal(raw({ url: SITE }), OTHER_SITE); assert.equal(raw('not json'), OTHER_SITE);
    assert.equal(raw(JSON.stringify({ url: SITE })), null); assert.equal(raw(undefined), null); assert.equal(raw(''), null);
    assert.ok(PERSONAL.has('/api/memory/mine') && PERSONAL.has('/api/memory/forget')); assert.equal(ask('/api/memory/site', { body: { url: SITE } }), null); });
  test('a hosted copy on the server\'s own origin stands for the host it copies, and for no other', () => {
    const from = `${API}/s/www.example.com/pricing`; assert.equal(ask('/api/reply', { body: { url: 'https://www.example.com/pricing' }, from }), null);
    assert.equal(ask('/api/reply', { body: { url: SITE }, from }), OTHER_SITE); assert.equal(gate.senderSite(from, API), 'https://www.example.com'); assert.equal(gate.senderSite(`${API}/elsewhere`, API), API); });
  test('a page on this computer may name the page it stands for', () => { assert.equal(ask('/api/reply', { body: { url: SITE }, from: 'http://localhost:3000/products/' }), null); assert.equal(ask('/api/memory/mine', { body: {}, from: 'http://localhost:3000/' }), NOT_FOR_PAGES); });
  test('a body that is not JSON is refused: nothing named in it goes unseen', () => { assert.equal(gate.apiScope({ route: '/api/t', url: new URL(`${API}/api/t`), body: 'not json', senderUrl: SITE, api: API }), OTHER_SITE); });
  test('an address names the page once: one that names it twice is refused, whatever the order', () => {
    const two = (a, b) => `?url=${encodeURIComponent(a)}&url=${encodeURIComponent(b)}`;
    assert.equal(ask('/api/threads', { query: two(SITE, OTHER) }), OTHER_SITE); assert.equal(ask('/api/threads', { query: two(OTHER, SITE) }), OTHER_SITE); assert.equal(ask('/api/threads', { query: two(SITE, SITE) }), OTHER_SITE, 'the same page twice');
    assert.equal(ask('/api/threads', { query: `${two(SITE, OTHER)}&space=sp_1`, body: { text: 'hi' } }), OTHER_SITE, 'with a body that names no page');
    assert.equal(ask('/api/threads', { query: `?url=${encodeURIComponent(SITE)}&space=sp_1&url=${encodeURIComponent(OTHER)}` }), OTHER_SITE, 'with another name between');
    assert.equal(ask('/api/threads', { query: two(SITE, OTHER), from: 'http://localhost:3000/' }), OTHER_SITE, 'from a page on this computer too: the server takes no such address');
    assert.equal(ask('/api/threads', { query: `?url=${encodeURIComponent(SITE)}&space=sp_1&sess=s_1&board=bd_1` }), null, 'named once, as the overlay sends it'); });
  test('a page named in a body is text: a list or an object is refused, and of a name written twice the last counts, as the server reads it', () => {
    for (const url of [[SITE], [OTHER], { href: SITE }, 42, true, '']) assert.equal(ask('/api/reply', { body: { url } }), OTHER_SITE, JSON.stringify(url));
    const raw = (body) => gate.apiScope({ route: '/api/reply', url: new URL(`${API}/api/reply`), body, senderUrl: SITE, api: API });
    assert.equal(raw(`{"url":${JSON.stringify(SITE)},"url":${JSON.stringify(OTHER)}}`), OTHER_SITE); assert.equal(raw(`{"url":${JSON.stringify(OTHER)},"url":${JSON.stringify(SITE)}}`), null);
    assert.equal(ask('/api/reply', { body: { url: SITE, title: 'Products', space: 'sp_1', sess: 's_1', board: 'bd_1', text: 'hi' } }), null, 'as the overlay sends it'); });
  test('a route kept for the extension is refused to a page by any spelling of it a host reads as that route', () => {
    const own = new Set(['/api/optel/access']); const to = (route) => gate.apiScope({ route, url: new URL(`${API}${route}`), body: '', senderUrl: SITE, api: API, own });
    for (const r of ['/api/optel/access', '/api/optel%2Faccess', '/api/%6Fptel/access', '/api/optel/access/', '/api/optel%252Faccess']) assert.equal(to(r), NOT_FOR_PAGES, r);
    assert.equal(to('/api/threads'), null); });
});

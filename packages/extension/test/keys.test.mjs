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
// Usage data keys in the browser first (keys.js, ops.js): a key is kept in the extension by production domain and read with there; the
// server is asked where a page's data comes from and whether it holds a shared copy, never for a key; with no key here and a copy there,
// the read is left to the server; where a site's pages read their data is kept per site and sent with what is asked.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { createKeys, liveOf, notLive } from '../keys.js';
import { siteKey } from '../../server/src/eds-url.mjs';
import { normalizePath } from '../../server/src/vendor/optel-client.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const API = 'https://api.stardust.example';
const KEY = `K${'e'.repeat(35)}`; const PAGE = 'https://main--web--acme.aem.page/'; const PRICING = 'https://main--web--acme.aem.page/pricing.html';
const area = (data = {}) => ({ data, async get(k) { if (k == null) return { ...data }; if (typeof k === 'string') return { [k]: data[k] }; return Object.fromEntries(k.map((x) => [x, data[x]])); },
  async set(v) { Object.assign(data, structuredClone(v)); }, async remove(k) { for (const x of [].concat(k)) delete data[x]; } });

describe('the keys and the data sources this browser keeps', () => {
  let local; let keys; beforeEach(() => { local = area(); keys = createKeys({ storage: { local }, siteKey, normalizePath, now: () => Date.parse('2026-12-17T10:00:00Z') }); });
  test('an address nobody visits is told from a live site; the live site is taken from a domain or from a whole address', () => {
    for (const h of ['main--web--acme.aem.page', 'main--web--acme.aem.live', 'main--web--acme.preview.aem.new', 'main--web--acme.hlx.live', 'localhost', '127.0.0.1']) assert.equal(notLive(h), true, h);
    for (const h of ['www.acme.example', 'acme.example', 'aem.page.example', 'notlocalhost', '']) assert.equal(notLive(h), false, h);
    assert.deepEqual(liveOf(' WWW.Acme.example '), { domain: 'www.acme.example', path: null });
    assert.deepEqual(liveOf('https://www.acme.example/global/en?x=1#top'), { domain: 'www.acme.example', path: '/global/en' });
    assert.deepEqual(liveOf('www.acme.example/pricing'), { domain: 'www.acme.example', path: '/pricing' });
    assert.deepEqual(liveOf('www.acme.example/'), { domain: 'www.acme.example', path: null });
    assert.deepEqual(liveOf('https://www.acme.example/'), { domain: 'www.acme.example', path: null });
    assert.equal(liveOf('').domain, '');
  });
  test('a key is kept by its production domain, and only what looks like one', async () => {
    await keys.setKey('WWW.Acme.com', KEY); assert.equal(await keys.keyOf('www.acme.com'), KEY); assert.deepEqual(local.data.optelKeys, { 'www.acme.com': { key: KEY, at: '2026-12-17T10:00:00.000Z' } });
    assert.equal(await keys.keyOf('www.other.com'), null); await assert.rejects(keys.setKey('www.acme.com', 'short')); await assert.rejects(keys.setKey('not a domain', KEY));
    await keys.dropKey('www.acme.com'); assert.equal(await keys.keyOf('www.acme.com'), null); assert.deepEqual(local.data.optelKeys, {}); });
  test('where a site\'s pages read their data: the domain for the site, a page\'s own production path when it named one', async () => {
    assert.equal(await keys.fromOf(PAGE), null, 'nothing kept: the page\'s own host and path');
    assert.deepEqual(await keys.setFrom(PAGE, { domain: 'www.acme.com', path: '/home-loans' }), { domain: 'www.acme.com', path: '/home-loans' });
    assert.deepEqual(local.data.optelFrom, { 'eds:acme/web': { domain: 'www.acme.com', paths: { '/': '/home-loans' } } });
    assert.deepEqual(await keys.fromOf(PAGE), { domain: 'www.acme.com', path: '/home-loans' }); assert.deepEqual(await keys.fromOf('https://sl-x--web--acme.aem.live/#top'), { domain: 'www.acme.com', path: '/home-loans' }, 'any branch and host of the site');
    assert.deepEqual(await keys.fromOf(PRICING), { domain: 'www.acme.com', path: '/pricing' }, 'another page of the site reads its own path there');
    await keys.setFrom(PRICING, { domain: 'www.acme.com', path: '/pricing' }); assert.deepEqual(local.data.optelFrom['eds:acme/web'].paths, { '/': '/home-loans' }, 'a page at its own path keeps nothing');
    assert.equal(await keys.fromOf('https://main--shop--other.aem.page/'), null, 'another site has none');
    await assert.rejects(keys.setFrom(PAGE, { domain: 'nonsense', path: '/' })); await assert.rejects(keys.setFrom(PAGE, { domain: 'www.acme.com', path: 'no-slash' }));
    assert.equal(await keys.setFrom(PAGE, null), null); assert.deepEqual(local.data.optelFrom, {}); });
  test('a site that reads its own host at its own paths keeps nothing', async () => {
    assert.equal(await keys.setFrom('https://www.acme.com/pricing', { domain: 'www.acme.com', path: '/pricing' }), null); assert.deepEqual(local.data.optelFrom, {}); });
});

describe('the background\'s reads take this browser\'s key first', () => {
  let out; let tmp; let createOps; let SERVER_READS; const realFetch = globalThis.fetch;
  before(async () => { tmp = await mkdtemp(path.join(os.tmpdir(), 'sl-ext-keys-')); out = path.join(tmp, 'ext');
    await promisify(execFile)(process.execPath, [path.resolve(HERE, '../build.mjs'), '--out', out]);
    globalThis.chrome = { storage: { local: area(), session: area(), onChanged: { addListener() {} } }, runtime: { onConnect: { addListener() {} }, getURL: (p) => `chrome-extension://test/${p}` } };
    ({ createOps, SERVER_READS } = await import(pathToFileURL(path.join(out, 'ops.js')).href)); });
  after(async () => { globalThis.fetch = realFetch; await rm(tmp, { recursive: true, force: true }); });
  // the server as the background asks it: what it was sent, and its answer to optel/access (never a key: it has none to give)
  // (own: whether the server is the person's own, the one their sign-in was for, asked about the address the request goes to)
  function ops({ local = {}, own = true, access = { domain: 'www.acme.com', path: '/home-loans', mapped: true, hourly: false, locales: false, minDays: 0, shared: false } } = {}) { const sent = [];
    globalThis.chrome.storage.local = area(local); globalThis.chrome.storage.session = area();
    globalThis.fetch = async (url, init = {}) => { const u = new URL(url); sent.push({ host: u.host, path: u.pathname, body: init.body ? JSON.parse(init.body) : null, key: u.searchParams.get('domainkey') });
      if (u.href === `${API}/api/optel/access`) return new Response(JSON.stringify(access)); if (u.href === `${API}/api/skills`) return new Response(JSON.stringify({ skills: [] })); return new Response(JSON.stringify({ rumBundles: [] })); };
    return { sent, o: createOps({ apiBase: async () => API, session: async () => ({ session: 'as_1' }), own: async (api) => own && api === API, config: async () => ({}) }) }; }

  test('a key kept here is what the read uses; the server is asked where the data comes from, sent what this browser keeps, and gives no key', async () => {
    const { o, sent } = ops({ local: { optelKeys: { 'www.acme.com': { key: KEY } }, optelFrom: { 'eds:acme/web': { domain: 'www.acme.com', paths: { '/': '/home-loans' } } } } });
    const acc = await o.access(PAGE); assert.deepEqual(acc, { domain: 'www.acme.com', path: '/home-loans', key: KEY, locales: false, hourly: false, minDays: 0 });
    assert.deepEqual(sent, [{ host: 'api.stardust.example', path: '/api/optel/access', body: { url: PAGE, from: { domain: 'www.acme.com', path: '/home-loans' } }, key: null }]);
    const st = await o.keyState({ url: PAGE }); assert.deepEqual(st, { domain: 'www.acme.com', path: '/home-loans', local: true, shared: false }); assert.doesNotMatch(JSON.stringify(st), new RegExp(KEY), 'what the overlay is told holds no key'); });
  test('a key kept here is read with only for the person\'s own server: for another, the read is as with no key, and nothing is asked of the usage data service', async () => {
    const { o, sent } = ops({ own: false, local: { optelKeys: { 'www.acme.com': { key: KEY } } } });
    assert.deepEqual(await o.access(PAGE), { nokey: true, domain: 'www.acme.com', path: '/home-loans', error: '' }); assert.deepEqual(await o.pack({ url: PAGE }), { nokey: true, domain: 'www.acme.com' });
    assert.deepEqual(await o.keyState({ url: PAGE }), { domain: 'www.acme.com', path: '/home-loans', local: false, shared: false }); assert.ok(sent.every((x) => x.host === 'api.stardust.example' && !x.key)); });
  test('a key the server would send is not taken: the browser reads only with its own', async () => {
    const { o } = ops({ access: { domain: 'www.acme.com', path: '/', shared: false, key: 'S'.repeat(36) } }); const acc = await o.access(PAGE); assert.equal(acc.key, undefined); assert.equal(acc.nokey, true); });
  test('no key here, a copy shared on the server: every read that the server can make is left to it; friction and a block\'s evidence say no key', async () => {
    const { o, sent } = ops({ access: { domain: 'www.acme.com', path: '/', shared: true } });
    assert.deepEqual(await o.access(PAGE), { server: true, domain: 'www.acme.com', path: '/' });
    for (const [name, args] of [['pack', {}], ['data', { blocks: [] }]]) assert.deepEqual(await o[name]({ url: PAGE, ...args }), { error: SERVER_READS }, name);
    assert.equal(SERVER_READS, 'the server reads'); assert.deepEqual(await o.friction({ url: PAGE }), { nokey: true, domain: 'www.acme.com' }); assert.deepEqual(await o.blockEvidence({ url: PAGE, block: 'hero', paths: ['/'] }), { nokey: true, domain: 'www.acme.com' });
    assert.deepEqual(await o.keyState({ url: PAGE }), { domain: 'www.acme.com', path: '/', local: false, shared: true });
    assert.ok(sent.every((x) => x.host === 'api.stardust.example'), 'nothing was asked of the usage data service from here'); });
  test('no key anywhere: said so, with the domain to give one for', async () => {
    const { o } = ops({ access: { domain: 'www.acme.com', path: '/', shared: false } }); assert.deepEqual(await o.pack({ url: PAGE }), { nokey: true, domain: 'www.acme.com' }); assert.deepEqual(await o.keyState({ url: PAGE }), { domain: 'www.acme.com', path: '/', local: false, shared: false }); });
  test('the key is added to a usage data file here, for the page\'s own domain only, and the page gets its views, not the key', async () => {
    const { o, sent } = ops({ local: { optelKeys: { 'www.acme.com': { key: KEY } } } }); const acc = await o.access(PAGE); const f = o.bundleFetch(acc, 'https://bundles.example');
    const ok = await f(`https://bundles.example/bundles/www.acme.com/2026/12/16?domainkey=${o.HELD}`); assert.equal(ok.status, 200); assert.doesNotMatch(ok.text, new RegExp(KEY)); assert.equal(sent.at(-1).key, KEY);
    assert.equal((await f(`https://bundles.example/bundles/www.other.com/2026/12/16?domainkey=${o.HELD}`)).status, 403); assert.equal((await f(`https://evil.example/bundles/www.acme.com/2026/12/16?domainkey=${o.HELD}`)).status, 403); });
});

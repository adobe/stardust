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
// Which sites the extension may reach (access.js, FEEDBACK F32): the grant a page's site needs, what is granted and refused, what an
// update from a version that held every site gives back, and the manifest people get.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAccess, grantOf, isEdge, patternName, EDGE, EVERY } from '../access.js';

const FIXED = ['https://bundles.aem.page/*', 'https://admin.da.live/*', 'https://admin.hlx.page/*', 'https://api.github.com/*', 'https://stardust.example/*'];
// Chrome's permissions and storage, as far as access.js uses them: a pattern holds an origin when it is that origin, or a wildcard over it
function fake(granted = []) { const origins = new Set([...FIXED, ...granted]); const data = {}; const log = [];
  const holds = (p, o) => { if (p === '<all_urls>' || p === '*://*/*') return true; const [, scheme, host] = /^(\*|https?):\/\/([^/]+)\//.exec(p) || []; const u = new URL(o.replace('*.', 'x.').replace(/\/\*$/, '/')); if (scheme !== '*' && `${scheme}:` !== u.protocol) return false;
    if (host === '*') return true; if (host.startsWith('*.')) return o.includes('*.') ? o.includes(host) : (u.host === host.slice(2) || u.host.endsWith(host.slice(1))); return o.includes('*.') ? false : u.host === host; };
  return { log, data, origins, permissions: { contains: async ({ origins: os }) => os.every((o) => [...origins].some((p) => holds(p, o))), getAll: async () => ({ origins: [...origins] }), remove: async ({ origins: os }) => { for (const o of os) origins.delete(o); log.push(`removed ${os.join(' ')}`); return true; } },
    storage: { local: { get: async (k) => ({ [k]: data[k] }), set: async (v) => Object.assign(data, v) } } }; }

describe('the grant a page\'s site needs', () => {
  test('every Edge Delivery address is one grant: a site\'s main branch, another branch, its live address, the login proxy', () => {
    for (const u of ['https://main--web--acme.aem.page/products/', 'https://sl-new-hero--web--acme.aem.live/', 'https://main--shop--other.preview.aem.new/x']) { assert.ok(isEdge(u)); assert.deepEqual(grantOf(u), { key: 'edge', origins: EDGE, name: 'Edge Delivery sites', says: 'every aem.page, aem.live and preview.aem.new address' }); }
    assert.deepEqual(EDGE, ['https://*.aem.page/*', 'https://*.aem.live/*', 'https://*.preview.aem.new/*']); });
  test('any other site is its own origin, and nothing wider; an address that is not a page has none', () => {
    assert.deepEqual(grantOf('https://www.example.com/a/b?c#d'), { key: 'https://www.example.com', origins: ['https://www.example.com/*'], name: 'www.example.com', says: 'www.example.com' });
    assert.equal(grantOf('http://localhost:3000/x').origins[0], 'http://localhost:3000/*');
    for (const u of ['https://aem.page.example.com/', 'https://notaem.page/', 'http://main--web--acme.aem.page/']) assert.ok(!isEdge(u), u);
    for (const u of ['chrome://extensions', 'about:blank', 'javascript:alert(1)', 'not an address', '', null]) assert.equal(grantOf(u), null); });
});

describe('what is granted, refused and said', () => {
  test('a site not given: its grant is needed; given, nothing; a no is kept with the grant and forgotten on a yes', async () => {
    const api = fake(); const a = createAccess({ api, fixed: FIXED }); const page = 'https://main--web--acme.aem.page/';
    assert.equal(await a.has(page), false); assert.deepEqual(await a.need(page), { ...grantOf(page), refused: false });
    await a.refuse('edge'); assert.equal((await a.need('https://x--y--z.aem.live/')).refused, true, 'one answer for every Edge Delivery site'); assert.equal((await a.need('https://www.example.com/')).refused, false);
    await a.forget('edge'); assert.equal((await a.need(page)).refused, false);
    for (const p of EDGE) api.origins.add(p); assert.equal(await a.need(page), null); assert.equal(await a.has('https://sl-x--web--acme.aem.live/y'), true); assert.equal(await a.has('https://www.example.com/'), false);
    // the hosts the extension holds from the start need nothing, and an address that is not a page never has access
    assert.equal(await a.need('https://stardust.example/api'), null); assert.equal(await a.has('chrome://extensions'), false); assert.equal(await a.need('about:blank'), null); });
  test('the options page\'s list: Edge Delivery as one line, each other site its own, never the hosts held from the start', async () => {
    const api = fake([...EDGE, 'https://www.example.com/*']); const a = createAccess({ api, fixed: FIXED });
    assert.deepEqual((await a.list()).map((g) => [g.key, g.name, g.origins.length]), [['edge', 'Edge Delivery sites', 3], ['https://www.example.com/*', 'www.example.com', 1]]);
    await a.remove(EDGE); assert.deepEqual((await a.list()).map((g) => g.name), ['www.example.com']);
    // only part of Edge Delivery given (in Chrome's own settings): said as what it is
    const part = createAccess({ api: fake(['https://*.aem.page/*']), fixed: FIXED }); assert.deepEqual((await part.list()).map((g) => g.name), ['every aem.page']);
    assert.equal(patternName('https://*/*'), 'Every site'); assert.equal(patternName('http://localhost:3000/*'), 'localhost:3000'); });
  test('an update from a version that held every site: every site is given back, once; what was given since stays', async () => {
    const api = fake(['https://*/*', 'http://*/*', 'https://www.example.com/*']); const a = createAccess({ api, fixed: FIXED });
    assert.deepEqual((await a.list()).filter((g) => g.every).map((g) => [g.name, g.says]), [['Every site', 'kept from an earlier version of the extension'], ['Every site', 'kept from an earlier version of the extension']]);
    assert.deepEqual(await a.narrow(), ['https://*/*', 'http://*/*']); assert.deepEqual((await a.list()).map((g) => g.name), ['www.example.com']); assert.equal(await a.has('https://main--web--acme.aem.page/'), false);
    // every site given again later, in Chrome's own settings: the person's choice, left alone
    api.origins.add('https://*/*'); assert.deepEqual(await a.narrow(), []); assert.equal(await a.has('https://anything.example/'), true);
    // a test build holds every site from the start: never given back
    const t = fake(['<all_urls>']); const ta = createAccess({ api: t, fixed: [...FIXED, '<all_urls>'] }); assert.deepEqual(await ta.narrow(), []); assert.equal(await ta.has('https://www.example.com/'), true); assert.deepEqual(await ta.list(), []); assert.equal(t.data.accessNarrowed, undefined, 'and it is not the once'); });
});

describe('the manifest people get', () => {
  test('at install only the hosts the background reads itself; every site is optional; nothing runs on a page from the start', async () => {
    const m = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
    assert.deepEqual(m.host_permissions, ['https://bundles.aem.page/*', 'https://admin.da.live/*', 'https://admin.hlx.page/*', 'https://api.github.com/*']);
    assert.deepEqual(m.optional_host_permissions, ['https://*/*', 'http://*/*']); assert.equal(m.content_scripts, undefined); assert.equal(m.web_accessible_resources, undefined);
    assert.ok(m.permissions.includes('activeTab') && !m.permissions.includes('tabs') && !JSON.stringify(m).includes('<all_urls>')); for (const p of EVERY) assert.ok(!m.host_permissions.includes(p)); });
});

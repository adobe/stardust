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
// What a person wrote to sites, removed by the background (writes.js removeWritten), from the built extension with a stand-in chrome and
// network. Two people: only what the server lists for the one who asks is removed, with their own tokens; a published document is left, a
// branch Stardust did not make is left; a missing token is said and nothing is tried twice; a page cannot ask for it.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://api.stardust.example'; const ADOBE = 'adobe-token-of-ana'; const GH = 'gh-token-of-ana';
const area = (data = {}) => ({ data, async get(k) { if (k == null) return { ...data }; if (typeof k === 'string') return { [k]: data[k] }; return Object.fromEntries(k.map((x) => [x, data[x]])); },
  async set(v) { Object.assign(data, structuredClone(v)); }, async remove(k) { for (const x of [].concat(k)) delete data[x]; } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const MADE = 'Page variants /products\n\nSaved from Stardust Live (https://main--web--acme.aem.page/products)';
// what each person wrote, as the server lists it for their session
const WRITTEN = { as_ana: { sites: [{ site: 'acme/web', documents: [{ url: 'https://main--web--acme.aem.page/products/variants/set-a1/bold', path: '/products/variants/set-a1/bold', kind: 'variant' },
    { url: 'https://main--web--acme.aem.page/offers', path: '/offers', kind: 'new-page' }, { url: 'https://sl-warmer--web--acme.aem.page/warmer/', path: '/warmer/', kind: 'version' }],
  branches: [{ branch: 'sl-products-set-a1', pr: 'https://github.com/acme/web/pull/3', kind: 'variants' }, { branch: 'sl-warmer', kind: 'version' }, { branch: 'sl-handmade', kind: 'block' }, { branch: 'main', kind: 'variants' }] }] },
as_ben: { sites: [{ site: 'acme/web', documents: [{ url: 'https://main--web--acme.aem.page/ben/variants/set-b1/calm', path: '/ben/variants/set-b1/calm', kind: 'variant' }], branches: [{ branch: 'sl-ben-set-b1', kind: 'variants' }] }] } };
// the sites as they are: documents in DA (some previewed, one published), branches with the message of their last commit, open pull requests
function world() { return { docs: new Set(['/products/variants/set-a1/bold', '/offers', '/warmer/index', '/ben/variants/set-b1/calm']), previews: new Set(['/products/variants/set-a1/bold', '/offers', '/ben/variants/set-b1/calm']), live: new Set(['/offers']),
  branches: { main: 'A site commit', 'sl-products-set-a1': MADE, 'sl-warmer': MADE, 'sl-handmade': 'fixed by hand', 'sl-ben-set-b1': MADE }, pulls: { 3: { ref: 'sl-products-set-a1', state: 'open' }, 4: { ref: 'sl-ben-set-b1', state: 'open' } } }; }
function network(w, { daStatus = null, ghStatus = null } = {}) { const calls = [];
  const f = async (url, init = {}) => { const u = new URL(url); const m = init.method || 'GET'; const auth = init.headers?.authorization || null; calls.push({ url: u.href, host: u.hostname, m, auth, session: init.headers?.['x-sl-session'] || null });
    if (u.href === `${API}/api/memory/written`) return json(WRITTEN[init.headers['x-sl-session']] || { sites: [] });
    if (u.hostname === 'admin.hlx.page') { const st = /^\/status\/acme\/web\/main(\/.*)$/.exec(u.pathname); const pv = /^\/preview\/acme\/web\/main(\/.*)$/.exec(u.pathname); if (daStatus) return json({}, daStatus);
      if (st) return json({ preview: { status: w.previews.has(st[1]) ? 200 : 404 }, live: { status: w.live.has(st[1]) ? 200 : 404 } }); if (pv && m === 'DELETE') { w.previews.delete(pv[1]); return new Response(null, { status: 204 }); } }
    if (u.hostname === 'admin.da.live' && m === 'DELETE') { const d = /^\/source\/acme\/web(\/.*)\.html$/.exec(u.pathname); if (daStatus) return json({}, daStatus); if (d && w.docs.delete(d[1])) return new Response(null, { status: 204 }); return json({}, 404); }
    if (u.hostname === 'api.github.com') { const p = u.pathname; if (ghStatus) return json({ message: 'no' }, ghStatus); if (p === '/repos/acme/web') return json({ default_branch: 'main' });
      const ref = /^\/repos\/acme\/web\/git\/refs?\/heads\/(.+)$/.exec(p); if (ref && m === 'GET') return w.branches[ref[1]] ? json({ object: { sha: `head-${ref[1]}` } }) : json({ message: 'Not Found' }, 404);
      if (ref && m === 'DELETE') { if (!w.branches[ref[1]]) return json({ message: 'gone' }, 422); delete w.branches[ref[1]]; return new Response(null, { status: 204 }); }
      const c = /^\/repos\/acme\/web\/git\/commits\/head-(.+)$/.exec(p); if (c) return json({ message: w.branches[c[1]] });
      if (p === '/repos/acme/web/pulls' && m === 'GET') { const head = u.searchParams.get('head').split(':')[1]; return json(Object.entries(w.pulls).filter(([, x]) => x.ref === head && x.state === 'open').map(([n, x]) => ({ number: Number(n), head: { ref: x.ref } }))); }
      const pr = /^\/repos\/acme\/web\/pulls\/(\d+)$/.exec(p); if (pr && m === 'PATCH') { w.pulls[pr[1]].state = JSON.parse(init.body).state; return json({}); } }
    return json({ message: 'no' }, 404); };
  return { calls, f }; }

describe('what a person wrote to sites, removed by the background', () => {
  let tmp; let createWrites; let createOps;
  before(async () => { tmp = await mkdtemp(path.join(os.tmpdir(), 'sl-ext-removed-')); const out = path.join(tmp, 'ext');
    await promisify(execFile)(process.execPath, [path.resolve(HERE, '../build.mjs'), '--out', out]); ({ createWrites } = await import(pathToFileURL(path.join(out, 'writes.js')).href)); ({ createOps } = await import(pathToFileURL(path.join(out, 'ops.js')).href)); });
  after(() => rm(tmp, { recursive: true, force: true }));
  let session; let local; let w; let net;
  beforeEach(() => { session = area({ adobe: { token: ADOBE, api: API, exp: Date.now() + 3600e3 } }); local = area({ gh: { token: GH, login: 'ana' } }); globalThis.chrome = { storage: { session, local }, runtime: { onConnect: { addListener() {} }, getURL: (x) => x } }; w = world(); net = network(w); });
  const writes = (sid = 'as_ana', o = {}) => createWrites({ apiBase: async () => API, session: async () => ({ session: sid, email: 'ana@example.com', api: API, exp: Date.now() + 3600e3 }), fetch: net.f, ...o });

  test('her drafts and their previews, her branches and their pull requests are removed; what is published, not Stardust\'s, or the site\'s own is left with why; nothing of the other person\'s is touched', async () => {
    const r = await writes().removeWritten(); assert.deepEqual(r.removed, { documents: 2, previews: 1, branches: 2, pulls: 1 }); assert.equal(r.left, 3); assert.deepEqual(r.needs, []);
    const s = r.sites[0]; assert.deepEqual(s.documents.map((d) => [d.path, d.removed || d.left]), [['/products/variants/set-a1/bold', true], ['/offers', 'it is published: Stardust removes drafts only'], ['/warmer/', true]]);
    assert.deepEqual(s.branches.map((b) => [b.branch, b.removed ? b.pulls : b.left]), [['sl-products-set-a1', 1], ['sl-warmer', 0], ['sl-handmade', 'its last commit was not made by Stardust'], ['main', 'not a branch named as Stardust names its own']]);
    assert.deepEqual([...w.docs].sort(), ['/ben/variants/set-b1/calm', '/offers'], 'the published page and the other person\'s draft are in DA still'); assert.deepEqual([...w.previews].sort(), ['/ben/variants/set-b1/calm', '/offers']);
    assert.deepEqual(Object.keys(w.branches).sort(), ['main', 'sl-ben-set-b1', 'sl-handmade']); assert.deepEqual([w.pulls[3].state, w.pulls[4].state], ['closed', 'open']);
    // each token only where it belongs; the list asked of the server with the session, never a token
    for (const c of net.calls) { if (c.host === 'admin.da.live' || c.host === 'admin.hlx.page') assert.equal(c.auth, `Bearer ${ADOBE}`, c.url); else if (c.host === 'api.github.com') assert.equal(c.auth, `Bearer ${GH}`, c.url); else { assert.equal(c.auth, null, c.url); assert.equal(c.session, 'as_ana'); } }
    assert.ok(!net.calls.some((c) => /\/live\//.test(c.url)), 'nothing is unpublished'); assert.ok(!net.calls.some((c) => c.m === 'DELETE' && /heads\/main$/.test(c.url)), 'the site\'s own branch is never deleted');
    assert.equal(net.calls.filter((c) => c.m === 'DELETE' && c.host === 'admin.da.live').length, 2, 'each document deleted once: nothing is tried twice'); });
  test('the other person asking removes only theirs', async () => {
    const r = await writes('as_ben').removeWritten(); assert.deepEqual(r.removed, { documents: 1, previews: 1, branches: 1, pulls: 1 }); assert.equal(r.left, 0);
    assert.ok(w.docs.has('/products/variants/set-a1/bold') && w.branches['sl-products-set-a1'] && w.pulls[3].state === 'open'); assert.equal(w.pulls[4].state, 'closed'); });
  test('only what the page showed the person is removed, and only when the server lists it too', async () => {
    const shown = { sites: [{ site: 'acme/web', documents: [{ path: '/warmer/' }, { path: '/ben/variants/set-b1/calm' }], branches: [{ branch: 'sl-warmer' }, { branch: 'sl-ben-set-b1' }] }, { site: 'acme/other', documents: [{ path: '/x' }], branches: [] }] };
    const r = await writes().removeWritten({ shown }); assert.deepEqual(r.removed, { documents: 1, previews: 0, branches: 1, pulls: 0 }); assert.deepEqual(r.sites.map((s) => s.site), ['acme/web']);
    assert.ok(w.docs.has('/products/variants/set-a1/bold') && w.docs.has('/ben/variants/set-b1/calm') && w.branches['sl-products-set-a1'] && w.branches['sl-ben-set-b1']); });
  test('no Adobe sign-in in this browser session: the documents are left and it says so; the branches still go. No GitHub token: the other way round', async () => {
    delete session.data.adobe; let r = await writes().removeWritten(); assert.deepEqual(r.needs, ['adobe']); assert.deepEqual(r.removed, { documents: 0, previews: 0, branches: 2, pulls: 1 });
    assert.ok(r.sites[0].documents.every((d) => /no Adobe sign-in is kept/.test(d.left))); assert.equal(net.calls.filter((c) => c.host.startsWith('admin.')).length, 0, 'no call to DA or the admin service without the token');
    w = world(); net = network(w); session.data.adobe = { token: ADOBE, api: API, exp: Date.now() + 3600e3 }; delete local.data.gh; r = await writes().removeWritten(); assert.deepEqual(r.needs, ['github']); assert.deepEqual(r.removed, { documents: 2, previews: 1, branches: 0, pulls: 0 });
    assert.ok(r.sites[0].branches.filter((b) => b.branch.startsWith('sl-')).every((b) => /no GitHub token/.test(b.left))); assert.equal(net.calls.filter((c) => c.host === 'api.github.com').length, 0); });
  test('a sign-in that has ended, an account or a token without the right: said for each thing, nothing removed', async () => {
    net = network(w, { daStatus: 401 }); let r = await writes().removeWritten({ shown: { sites: [{ site: 'acme/web', documents: [{ path: '/warmer/' }], branches: [] }] } }); assert.match(r.sites[0].documents[0].left, /sign-in has expired/); assert.deepEqual(r.needs, ['adobe']);
    net = network(w, { daStatus: 403 }); r = await writes().removeWritten({ shown: { sites: [{ site: 'acme/web', documents: [{ path: '/warmer/' }], branches: [] }] } }); assert.match(r.sites[0].documents[0].left, /cannot see its state on acme\/web/); assert.deepEqual(r.needs, []);
    net = network(w, { ghStatus: 403 }); r = await writes().removeWritten({ shown: { sites: [{ site: 'acme/web', documents: [], branches: [{ branch: 'sl-warmer' }] }] } }); assert.match(r.sites[0].branches[0].left, /cannot change acme\/web/);
    net = network(w, { ghStatus: 401 }); r = await writes().removeWritten({ shown: { sites: [{ site: 'acme/web', documents: [], branches: [{ branch: 'sl-warmer' }] }] } }); assert.match(r.sites[0].branches[0].left, /no longer works/); assert.deepEqual(r.needs, ['github']);
    assert.equal(w.docs.size, 4); assert.equal(Object.keys(w.branches).length, 5); });
  test('a branch already gone counts as removed; a document already gone too; a list the server does not give is an error, not a guess', async () => {
    delete w.branches['sl-warmer']; w.docs.delete('/warmer/index'); const r = await writes().removeWritten({ shown: { sites: [{ site: 'acme/web', documents: [{ path: '/warmer/' }], branches: [{ branch: 'sl-warmer' }] }] } });
    assert.deepEqual([r.sites[0].documents[0].gone, r.sites[0].branches[0].gone, r.left], [true, true, 0]);
    const none = await createWrites({ apiBase: async () => API, session: async () => null, fetch: net.f }).removeWritten(); assert.equal(none.code, 'list'); assert.match(none.error, /Sign in first/); });
  test('an entry whose address and path are not the same document, or whose address is on another site than it is listed under, is left with why; nothing is asked of DA for it', async () => {
    const odd = { sites: [{ site: 'acme/web', documents: [{ url: 'https://main--web--acme.aem.page/offers', path: '/products/variants/set-a1/bold', kind: 'variant' }, { url: 'https://main--other--acme.aem.page/warmer/', path: '/warmer/', kind: 'version' }, { url: 'https://main--web--acme.aem.page/warmer/', path: '/warmer/', kind: 'version' }], branches: [] }] };
    const f = async (url, init = {}) => (String(url) === `${API}/api/memory/written` ? json(odd) : net.f(url, init)); const r = await createWrites({ apiBase: async () => API, session: async () => ({ session: 'as_ana', api: API, exp: Date.now() + 3600e3 }), fetch: f }).removeWritten();
    assert.deepEqual(r.sites[0].documents.map((d) => d.removed || d.left), ['its address and its path in the list are not the same document', 'not a page Stardust writes on this site', true]); assert.deepEqual(r.removed, { documents: 1, previews: 0, branches: 0, pulls: 0 });
    assert.ok(w.docs.has('/offers') && w.docs.has('/products/variants/set-a1/bold')); assert.ok(!net.calls.some((c) => /offers|set-a1|other/.test(c.url)), 'the mismatched ones were never asked about'); });
  test('a page cannot ask for it: it is no operation of the bridge', async () => {
    const ops = createOps({ apiBase: async () => API, session: async () => ({ session: 'as_ana', api: API, exp: Date.now() + 3600e3 }), config: async () => ({}) }); const posted = [];
    await ops.handle({ postMessage: (m) => posted.push(m), sender: {} }, { id: 1, op: { name: 'removeWritten', url: 'https://main--web--acme.aem.page/' } }, { id: 5, url: 'https://main--web--acme.aem.page/' });
    assert.match(posted[0].error, /No such operation/); assert.equal(typeof ops.writes.removeWritten, 'function'); });
});

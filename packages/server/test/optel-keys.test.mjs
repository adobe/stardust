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
// Usage data keys (optel.mjs): the key is the browser's first, and this server never hands one out. A person may share a key with everyone
// on a site: the server then keeps a copy and reads with it itself, only for people who may (sharedKeyOk, one function for every read) and
// only for the sites it was shared for. Where a page's data comes from: the server's profiles, else what the request names, else what was
// shared for the site.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, URL_ATTEND } from './helpers.mjs';
import { createHandler } from '../src/handlers.mjs';
const handle = createHandler();
import { sharedKeyOk, keyFor, hasKey, sourceOf, givenSource, shareKey, unshareKey } from '../src/optel.mjs';

const KEY = `K${'e'.repeat(35)}`; const HOST = 'main--demo--example.aem.page'; const PROD = { domain: 'www.example.com', path: '/attend-live' };
const OTHER = 'https://main--shop--other.aem.page/attend'; const EXT = { from: 'chrome-extension://abcdefghijklmnop' };
// Optel as a stand-in: the key's check (one hourly file) answers 200 for the right key, 403 for any other; its files are empty
const optel = (good = KEY) => { const asked = []; const f = async (u) => { asked.push(String(u)); return new Response(JSON.stringify({ rumBundles: [] }), { status: new URL(u).searchParams.get('domainkey') === good ? 200 : 403 }); }; f.asked = asked; return f; };
const ctxWith = (more = {}) => { const ctx = makeCtx(more); ctx.optelFetch = optel(); return ctx; };
const everything = (r) => JSON.stringify(r.body ?? r);
const events = async (r) => { const out = []; for await (const ev of r.stream) out.push(ev); return out; };

describe('a key never leaves the server', () => {
  test('optel/access answers where the page\'s data comes from and whether a shared copy is there, with no key in it, for anyone', async () => {
    const ctx = ctxWith({ seed: { [`optelkey:${HOST}`]: { key: KEY } } });
    for (const extra of [{}, EXT]) { const r = await post(ctx, 'optel/access', {}, extra); assert.equal(r.status, 200); assert.deepEqual(Object.keys(r.body).sort(), ['domain', 'hourly', 'locales', 'mapped', 'minDays', 'path', 'shared']); assert.equal(r.body.shared, true); assert.doesNotMatch(everything(r), new RegExp(KEY)); } });
  test('nor does any other answer about the page\'s usage data', async () => {
    const ctx = ctxWith({ seed: { [`optelkey:${HOST}`]: { key: KEY } } });
    for (const route of ['optel/source', 'optel/access', 'optel/last', 'skills', 'measures']) { const r = await post(ctx, route, {}); assert.doesNotMatch(everything(r), new RegExp(KEY), route); }
    const shared = await post(ctx, 'optel/key', { domain: 'www.example.com', key: KEY }, EXT); assert.equal(shared.status, 200, everything(shared)); assert.doesNotMatch(everything(shared), new RegExp(KEY), 'sharing answers no key either'); });
});

describe('a key shared with everyone on a site', () => {
  test('it is the extension\'s to send, never a page\'s: a request from a page\'s origin is refused, whatever it holds', async () => {
    const ctx = ctxWith(); const r = await post(ctx, 'optel/key', { domain: HOST, key: KEY }, { from: `https://${HOST}` }); assert.equal(r.status, 403); assert.match(r.body.error, /in the Stardust extension, never in a page/);
    assert.equal(await ctx.store.get(`optelkey:${HOST}`), null); assert.equal(ctx.optelFetch.asked.length, 0, 'not even checked');
    assert.equal((await handle({ method: 'GET', route: 'optel/key', body: {}, query: { url: URL_ATTEND, domain: HOST, key: KEY } }, ctx)).status, 405);
    assert.equal((await handle({ method: 'POST', route: 'optel/key', body: { domain: HOST, key: KEY }, query: {} }, ctx)).status, 400, 'a key is shared for a page\'s site'); });
  test('checked with Optel, kept with the site it is shared for; a wrong key or a wrong shape is not kept', async () => {
    const ctx = ctxWith(); assert.equal((await post(ctx, 'optel/key', { domain: HOST, key: 'short' }, EXT)).status, 400); assert.equal((await post(ctx, 'optel/key', { domain: 'not a domain', key: KEY }, EXT)).status, 400);
    const wrong = await post(ctx, 'optel/key', { domain: HOST, key: `W${'r'.repeat(35)}` }, EXT); assert.equal(wrong.status, 400); assert.match(wrong.body.error, /not valid for main--demo--example\.aem\.page/); assert.equal(await ctx.store.get(`optelkey:${HOST}`), null);
    const ok = await post(ctx, 'optel/key', { domain: HOST, key: KEY }, EXT); assert.equal(ok.status, 200); assert.deepEqual(ok.body.sites, ['eds:example/demo']);
    const rec = await ctx.store.get(`optelkey:${HOST}`); assert.equal(rec.key, KEY); assert.deepEqual(rec.sites, ['eds:example/demo']);
    // a process on the server's own computer (no browser: no origin) may share too, as it may ask anything with its session
    assert.equal((await post(ctx, 'optel/key', { domain: HOST, key: KEY })).status, 200); });
  test('no longer shared: the site leaves the copy, and a copy shared for no site is gone; one kept from before sharing had sites stays', async () => {
    const ctx = ctxWith(); await shareKey(ctx, { url: URL_ATTEND, domain: 'www.example.com', key: KEY, from: PROD }); await shareKey(ctx, { url: OTHER, domain: 'www.example.com', key: KEY, from: { domain: 'www.example.com', path: '/attend' } });
    assert.deepEqual((await ctx.store.get('optelkey:www.example.com')).sites, ['eds:example/demo', 'eds:other/shop']);
    let r = await post(ctx, 'optel/key', { domain: 'www.example.com', off: true }, EXT); assert.equal(r.body.shared, true); assert.deepEqual((await ctx.store.get('optelkey:www.example.com')).sites, ['eds:other/shop']); assert.equal(await ctx.store.get('optelfrom:eds:example/demo'), null);
    r = await unshareKey(ctx, { url: OTHER, domain: 'www.example.com' }); assert.equal(r.shared, false); assert.equal(await ctx.store.get('optelkey:www.example.com'), null);
    await ctx.store.put(`optelkey:${HOST}`, { key: KEY, at: '2026-12-01T00:00:00.000Z' }); r = await unshareKey(ctx, { url: URL_ATTEND, domain: HOST }); assert.equal(r.shared, true); assert.equal((await ctx.store.get(`optelkey:${HOST}`)).key, KEY, 'untouched'); });
});

describe('who the server reads with a shared copy for (sharedKeyOk, one answer for every read)', () => {
  test('today: anyone signed in; nobody when no person is behind the request', async () => {
    assert.equal(await sharedKeyOk({ user: { email: 'a@example.com' } }, URL_ATTEND), true); assert.equal(await sharedKeyOk({ user: null }, URL_ATTEND), false); assert.equal(await sharedKeyOk({}, URL_ATTEND), false);
    assert.equal(await sharedKeyOk({ user: { email: 'a@example.com' }, sharedKeyOk: async () => false }, URL_ATTEND), false, 'a context\'s own answer stands in (a test\'s)'); });
  test('two people on one site: for the one who may, the server reads; for the one who may not, there is no key', async () => {
    const seed = { [`optelkey:${HOST}`]: { key: KEY, sites: ['eds:example/demo'] } };
    const may = ctxWith({ seed }); may.sharedKeyOk = async (url) => url.startsWith('https://main--demo--example.aem.page/'); const not = ctxWith({ seed }); not.sharedKeyOk = async () => false;
    // what the extension is told, and what the overlay asks
    assert.equal((await post(may, 'optel/access', {}, EXT)).body.shared, true); assert.equal((await post(not, 'optel/access', {}, EXT)).body.shared, false);
    assert.equal((await post(may, 'optel/source', {})).body.hasKey, true); assert.equal((await post(not, 'optel/source', {})).body.hasKey, false);
    // the server's own read (the fallback without a key in the browser): a pack for one, "nokey" for the other, who learns nothing else
    const was = globalThis.fetch; globalThis.fetch = may.optelFetch; try {
      const read = await events(await post(may, 'optel/read', {})); assert.ok(read.some((e) => e.type === 'pack'), JSON.stringify(read.at(-1))); assert.ok(may.optelFetch.asked.some((u) => u.includes(`domainkey=${KEY}`)), 'read with the copy');
      const none = await events(await post(not, 'optel/read', {})); assert.deepEqual(none, [{ type: 'error', message: 'nokey' }]); assert.equal(not.optelFetch.asked.length, 0, 'nothing asked of Optel');
      const data = await events(await post(not, 'variants/data', {})); assert.equal(data.at(-1).code, 'nokey'); } finally { globalThis.fetch = was; }
    assert.equal(await keyFor(may, URL_ATTEND, { domain: HOST }), KEY); assert.equal(await keyFor(not, URL_ATTEND, { domain: HOST }), null); assert.equal(await hasKey(may, OTHER, { domain: HOST }), false, 'asked about another site, the same person may not');
    // sharing itself needs the same access
    const refused = await post(not, 'optel/key', { domain: HOST, key: KEY }, EXT); assert.equal(refused.status, 403); assert.match(refused.body.error, /needs access to the site/); });
});

describe('where a page\'s data comes from', () => {
  const profiles = { pages: [], sites: [], sources: [{ match: (u) => u.hostname === 'main--copy--example.aem.page', domain: 'www.example.com', path: '/live' }] };
  test('what a request names is read as the only thing it can be', () => {
    assert.deepEqual(givenSource({ domain: 'WWW.Example.com', path: '/attend-live.html', key: 'x' }), { domain: 'www.example.com', path: '/attend-live' }); assert.deepEqual(givenSource({ domain: 'www.example.com', path: '/' }), { domain: 'www.example.com', path: '/' });
    for (const v of [null, 'www.example.com', {}, { domain: 'localhost', path: '/' }, { domain: 'www.example.com' }, { domain: 'www.example.com', path: 'attend' }, { domain: 'https://www.example.com', path: '/' }, { domain: 'www.example.com/x', path: '/' }, { domain: 'www.example.com', path: '/a b' }, { domain: 'www.example.com', path: '/a?b=1' }, { domain: 7, path: '/' }]) assert.equal(givenSource(v), null, JSON.stringify(v)); });
  test('the server\'s profiles first; else what the request names; else what was shared for the site; else the page itself', async () => {
    const ctx = ctxWith(); ctx.profiles = profiles; ctx.user = { email: 'a@example.com' };
    const own = await sourceOf(ctx, URL_ATTEND); assert.deepEqual([own.domain, own.path, own.mapped, own.given], [HOST, '/attend', false, undefined]);
    const named = await sourceOf(ctx, URL_ATTEND, PROD); assert.deepEqual([named.domain, named.path, named.mapped, named.given], ['www.example.com', '/attend-live', true, true]);
    const prof = await sourceOf(ctx, 'https://main--copy--example.aem.page/x', { domain: 'www.evil.example', path: '/' }); assert.deepEqual([prof.domain, prof.path, prof.given], ['www.example.com', '/live', undefined], 'a profile is not overridden');
    assert.equal((await sourceOf(ctx, URL_ATTEND, { domain: 'nonsense', path: '/' })).domain, HOST, 'what is not a source names none');
    // shared with its key: a request that names nothing (no extension) reads the same place; another page of the site reads its own path there
    await shareKey(ctx, { url: URL_ATTEND, domain: 'www.example.com', key: KEY, from: PROD });
    const shared = await sourceOf(ctx, URL_ATTEND); assert.deepEqual([shared.domain, shared.path, shared.given], ['www.example.com', '/attend-live', true]);
    const sibling = await sourceOf(ctx, 'https://main--demo--example.aem.page/pricing'); assert.deepEqual([sibling.domain, sibling.path, sibling.given], ['www.example.com', '/pricing', true]);
    assert.equal((await sourceOf(ctx, OTHER)).domain, 'main--shop--other.aem.page', 'another site has its own'); });
  test('where a page\'s data comes from travels as dataFrom; a request\'s `from` means other things and never names a source', async () => {
    const ctx = ctxWith(); ctx.user = { email: 'a@example.com' };
    const named = await post(ctx, 'optel/access', { url: URL_ATTEND, from: PROD }, EXT); assert.equal(named.body.domain, 'www.example.com', 'the extension\'s own ask names it as before');
    const src = async (body) => (await sourceOf({ ...ctx, profiles: { sources: [] } }, URL_ATTEND, body.dataFrom));
    assert.equal((await src({ dataFrom: PROD })).domain, 'www.example.com'); assert.equal((await src({ from: PROD })).domain, new URL(URL_ATTEND).hostname);
    // through a page's route: a draft's id, a variant's node or a word in `from` is not a source, and an object there is not read as one
    for (const from of ['ds_abc123', 'friction', PROD]) { const r = await post(ctx, 'optel/source', { url: URL_ATTEND, from }); assert.equal(r.body.domain, new URL(URL_ATTEND).hostname, JSON.stringify(from)); }
    assert.equal((await post(ctx, 'optel/source', { url: URL_ATTEND, dataFrom: PROD, from: 'ds_abc123' })).body.domain, 'www.example.com'); });
  test('naming a domain reads only with a key shared for the page\'s own site: nobody reads another company\'s data by naming it', async () => {
    const ctx = ctxWith(); ctx.user = { email: 'a@example.com' }; ctx.profiles = profiles; await shareKey(ctx, { url: URL_ATTEND, domain: 'www.example.com', key: KEY, from: PROD });
    assert.equal(await keyFor(ctx, URL_ATTEND, await sourceOf(ctx, URL_ATTEND, PROD)), KEY, 'the site it was shared for');
    assert.equal(await keyFor(ctx, OTHER, await sourceOf(ctx, OTHER, PROD)), null, 'another site naming the same domain');
    assert.equal((await post(ctx, 'optel/access', { url: OTHER, from: PROD }, EXT)).body.shared, false); assert.equal((await post(ctx, 'optel/access', { from: PROD }, EXT)).body.shared, true);
    // a page the server's own profiles map to that domain reads with it (the mapping is the server's word), as before
    ctx.profiles = profiles; // (the handler above set its own)
    assert.equal(await keyFor(ctx, 'https://main--copy--example.aem.page/x', await sourceOf(ctx, 'https://main--copy--example.aem.page/x')), KEY);
    // a copy kept from before sharing had sites: for the domain's own pages and the profiles' pages, never for a page that names it
    await ctx.store.put('optelkey:www.legacy.example', { key: KEY }); assert.equal(await keyFor(ctx, URL_ATTEND, await sourceOf(ctx, URL_ATTEND, { domain: 'www.legacy.example', path: '/' })), null);
    assert.equal(await keyFor(ctx, 'https://www.legacy.example/x', await sourceOf(ctx, 'https://www.legacy.example/x')), KEY); });
});

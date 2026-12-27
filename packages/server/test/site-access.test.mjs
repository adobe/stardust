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
// Who sees a site's data (site-access.mjs, docs/security.md): what a site shares is for the people who can read the site's content, as
// this server asked the content store with each person's own token. Three people on one site: Ana and Cy can read it, Ben cannot. Ana
// and Cy share what the site shares; Ben never reads or changes it, and has his own. Where the read cannot be checked (a page off Edge
// Delivery, a prepared page, a forwarding service's person, the developer's own token), everyone has their own.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, engineHost } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { memoryWith } from '../src/memorydb.mjs';
import { recordOf } from '../src/records.mjs';
import { contentRead, readNow, personalId, personalStore, siteKey, checkable, reachOf, reachWords, GLOBAL, READ_FRESH, READ_RECHECK } from '../src/site-access.mjs';
import { dropSiteContent, forgetEverything } from '../src/retention.mjs';
import { sharedKeyOk, keyFor } from '../src/optel.mjs';
import { makeCtx, memStore, seedThread, quiet, URL_ATTEND, PID } from './helpers.mjs';

const REPO = 'example/demo'; const HOST = 'main--demo--example.aem.page';
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, cy: { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' },
  fwd: { email: 'fay@example.com', name: 'Fay', userId: 'U_FAY', via: 'forwarded' }, dev: { email: 'dev@example.com', name: 'Dev', userId: 'U_DEV', via: 'dev' } };
// each person's own Adobe token, as a request brings it (the hosts hand it on; here the stand-in auth puts it on the person)
const ADOBE = { ana: 'adobe-token-of-ana', cy: 'adobe-token-of-cy', ben: 'adobe-token-of-ben' };
const GH = { ana: 'ghp_anaTOKEN000000000000000000000' };
const PROFILES = { pages: [{ id: 'prepared-home', name: 'A prepared page', match: (u) => u.hostname === 'main--prepared--example.aem.page' }], sources: [], sites: [] };
const signedIn = createHandler({ profiles: PROFILES, auth: { config: { required: true, signIn: null }, user: async (ctx, req) => { const p = PEOPLE[req.body?.who]; return p ? { ...p, ...(req.body?.tok ? { token: ADOBE[req.body.who] } : {}) } : { email: '', name: '', first: '', via: 'anonymous' }; } } });
// the content store as the server sees it: Ana's and Cy's tokens list the site's folder, Ben's is forbidden; another folder is not there
const content = (asked = [], state = {}) => async (url, init) => { asked.push(url); if (state.down) return new Response('', { status: 503 }); const tok = String(init?.headers?.authorization || '').replace(/^Bearer /, '');
  if (!Object.values(ADOBE).includes(tok)) return new Response('', { status: 401 }); if (!url.endsWith(`/list/${REPO}`)) return Response.json([]);
  if (state.revoked?.includes(tok)) return new Response('', { status: 403 });
  return tok === ADOBE.ben ? new Response('', { status: 403 }) : Response.json([{ path: `/${REPO}/index.html`, name: 'index', ext: 'html' }]); };
const github = async (url, init) => (String(init?.headers?.authorization || '') === `Bearer ${GH.ana}` && /\/repos\/example\/demo$/.test(url) ? Response.json({ permissions: { push: true } }) : new Response('{}', { status: 404 }));
// (no test switch here: the answers are the content store's)
const world = ({ db = false, seed = {}, state = {} } = {}) => { const asked = []; return { ...makeCtx({ seed, env: { SL_TEST_ACCESS: '' } }), ...(db ? { db: nodeDb(':memory:') } : {}), contentFetch: content(asked, state), ghFetch: github, asked, state }; };
const as = (ctx, who, route, body = {}, extra = {}) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}001`, ...body }, query: {}, ...extra }, ctx);
// what the store itself holds under a key, whoever's view of it the last request left on the ctx
const raw = (ctx, k) => { const v = ctx.store.map.get(k); return v == null || v === 'null' ? null : JSON.parse(v); }; const rawPut = async (ctx, k, v) => { ctx.store.map.set(k, JSON.stringify(v)); };
// everyone opens the page: the extension's background asks first whether they can read the site (their token on that one call)
const arrive = async (ctx, who = ['ana', 'cy', 'ben']) => { for (const w of who) await as(ctx, w, 'site/access', { tok: true }); };

describe('the content store\'s answer', () => {
  test('a listing that lists something is a yes; forbidden is a no; an empty listing says nothing of access; a failure keeps nothing', async () => {
    const f = content();
    assert.deepEqual(await contentRead({ token: ADOBE.ana, repo: REPO, fetch: f }), { read: true, why: 'read' });
    assert.deepEqual(await contentRead({ token: ADOBE.ben, repo: REPO, fetch: f }), { read: false, why: 'forbidden' });
    assert.deepEqual(await contentRead({ token: ADOBE.ana, repo: 'example/not-in-the-store', fetch: f }), { read: false, why: 'empty' }, 'a folder the store does not have lists nothing, to anyone');
    assert.deepEqual(await contentRead({ token: 'someone-elses', repo: REPO, fetch: f }), { read: false, why: 'token-refused', error: true });
    assert.equal((await contentRead({ token: ADOBE.ana, repo: REPO, fetch: content([], { down: true }) })).error, true);
    assert.equal((await contentRead({ token: ADOBE.ana, repo: REPO, fetch: async () => { throw new Error('no network'); } })).error, true);
    assert.equal((await contentRead({ token: ADOBE.ana, repo: REPO, fetch: async () => new Response('not json') })).error, true);
    assert.equal((await contentRead({ token: '', repo: REPO, fetch: f })).why, 'no-token'); assert.equal((await contentRead({ token: ADOBE.ana, repo: 'not a repo', fetch: f })).why, 'no-repo');
    assert.deepEqual(readNow({ push: true, at: new Date(Date.now() - READ_FRESH - 1000).toISOString() }), { has: false, why: 'expired' });
    assert.deepEqual(readNow({ push: true, at: new Date().toISOString() }), { has: true, why: 'read' }); assert.deepEqual(readNow({ push: false, at: new Date().toISOString() }), { has: false, why: 'no-read' }); assert.equal(readNow(null).why, 'not-checked');
  });
});

for (const db of [false, true]) describe(`site/access (${db ? 'with a database' : 'without one'}): asked with the token the call brings, kept as the answer only`, () => {
  test('a yes is kept and holds; asked again soon, the store is not asked; without a token, the answer kept', async () => {
    const ctx = world({ db });
    assert.deepEqual((await as(ctx, 'ana', 'site/access')).body, { shared: false, why: 'not-checked', repo: REPO, at: null, says: 'Only you see what is kept here: your read of this site in DA has not been checked: no Adobe sign-in came with the request to check it with (sign in with the extension).', checked: false });
    const a = (await as(ctx, 'ana', 'site/access', { tok: true })).body; assert.equal(a.shared, true); assert.equal(a.checked, true); assert.equal(a.says, `Shared with the people who can read ${REPO}.`); assert.equal(ctx.asked.length, 1);
    assert.equal((await as(ctx, 'ana', 'site/access', { tok: true })).body.shared, true); assert.equal(ctx.asked.length, 1, 'a fresh yes is not asked about again');
    assert.equal((await as(ctx, 'ana', 'site/access')).body.shared, true); assert.equal((await as(ctx, 'ana', 'identify')).body.reach.shared, true, 'and every call of hers is in the shared reach');
    const kept = db ? JSON.stringify((await ctx.db.prepare('SELECT * FROM access').all()).results) : [...ctx.store.map.entries()].filter(([k]) => k.startsWith('access:')).join(' ');
    assert.ok(kept.includes(`da:${REPO}`) && !kept.includes(ADOBE.ana), 'the answer is kept under its own kind, never the token');
  });
  test('a no is kept, and asked again whenever a token comes; with the store down nothing is kept and a yes still holds', async () => {
    const ctx = world({ db });
    const b = (await as(ctx, 'ben', 'site/access', { tok: true })).body; assert.equal(b.shared, false); assert.equal(b.why, 'no-read'); assert.equal(b.asked, 'forbidden'); assert.match(b.says, /DA refused your Adobe sign-in for example\/demo \(403\)/); assert.doesNotMatch(b.says, /account/);
    await as(ctx, 'ben', 'site/access', { tok: true }); assert.equal(ctx.asked.length, 2, 'a no is asked again each time');
    assert.equal((await as(ctx, 'ben', 'identify')).body.reach.shared, false);
    await as(ctx, 'cy', 'site/access', { tok: true }); ctx.state.down = true; const before = ctx.asked.length;
    // (a yes older than ten minutes is asked about again: here the store is down, so the yes stays as it was)
    const mem = memoryWith({ db: ctx.db || null, store: ctx.store, person: 'U_CY', space: 'sp_cy001' }); await mem.saveAccess(`da:${REPO}`, true);
    if (db) await ctx.db.prepare('UPDATE access SET at = ? WHERE owner = ? AND repo = ?').bind(new Date(Date.now() - READ_RECHECK - 60e3).toISOString(), 'p:U_CY', `da:${REPO}`).run();
    else await rawPut(ctx, `access:p:U_CY:da:${REPO}`, { push: true, at: new Date(Date.now() - READ_RECHECK - 60e3).toISOString() });
    const c = (await as(ctx, 'cy', 'site/access', { tok: true })).body; assert.equal(ctx.asked.length, before + 1); assert.equal(c.checked, false); assert.equal(c.shared, true, 'the store could not be asked: the yes kept stands');
  });
  test('a yes taken away: the next check with a token says no, at once', async () => {
    const ctx = world({ db }); await arrive(ctx, ['cy']); assert.equal((await as(ctx, 'cy', 'identify')).body.reach.shared, true);
    ctx.state.revoked = [ADOBE.cy];
    if (db) await ctx.db.prepare('UPDATE access SET at = ? WHERE owner = ?').bind(new Date(Date.now() - READ_RECHECK - 60e3).toISOString(), 'p:U_CY').run();
    else await rawPut(ctx, `access:p:U_CY:da:${REPO}`, { push: true, at: new Date(Date.now() - READ_RECHECK - 60e3).toISOString() });
    const c = (await as(ctx, 'cy', 'site/access', { tok: true })).body; assert.equal(c.shared, false); assert.equal(c.checked, true); assert.equal((await as(ctx, 'cy', 'identify')).body.reach.shared, false);
  });
});

describe('a read that ends', () => {
  const lose = async (ctx) => { ctx.state.revoked = [ADOBE.cy]; await ctx.db.prepare('UPDATE access SET at = ? WHERE owner = ?').bind(new Date(Date.now() - READ_RECHECK - 60e3).toISOString(), 'p:U_CY').run(); return (await as(ctx, 'cy', 'site/access', { tok: true })).body; };
  const mine = { [`threads:${PID}:sp_cy001`]: [seedThread({ id: 't_cy1' })], [`views:${PID}:sp_cy001`]: [{ id: 'v_cy1', name: 'Cy\'s', patches: [] }], [`threads:${PID}:sp_ana001`]: [seedThread({ id: 't_ana1' })] };
  test('of a site behind a login: what is kept of its content in the person\'s browsers goes at once; other people\'s stays', async () => {
    const ctx = world({ db: true, seed: { ...mine, [`siteguard:${HOST}`]: { protected: true, at: new Date().toISOString(), why: 'its page answered 401 to a read without a login' } } }); await arrive(ctx, ['ana', 'cy']);
    assert.equal((await as(ctx, 'cy', 'identify')).body.threads.length, 1); const c = await lose(ctx); assert.equal(c.shared, false);
    assert.equal(raw(ctx, `threads:${PID}:sp_cy001`), null); assert.equal(raw(ctx, `views:${PID}:sp_cy001`), null); assert.equal(raw(ctx, `threads:${PID}:sp_ana001`).length, 1);
  });
  test('of an open site: their own comments and versions stay theirs', async () => {
    const ctx = world({ db: true, seed: mine }); await arrive(ctx, ['cy']); const c = await lose(ctx); assert.equal(c.shared, false);
    assert.equal(raw(ctx, `threads:${PID}:sp_cy001`).length, 1); assert.equal((await as(ctx, 'cy', 'identify')).body.threads.length, 1);
  });
});

describe('the reach of a request', () => {
  test('shared only for a session\'s person on an Edge Delivery page that is not a prepared one, with a yes; everything else is the person\'s own', async () => {
    const ctx = world(); await arrive(ctx);
    const reach = async (who, body = {}) => (await as(ctx, who, 'identify', body)).body.reach;
    assert.equal((await reach('ana')).shared, true); assert.deepEqual([(await reach('ben')).shared, (await reach('ben')).why], [false, 'no-read']);
    assert.deepEqual([(await reach('fwd')).shared, (await reach('fwd')).why], [false, 'forwarded'], 'a forwarding service\'s person');
    assert.deepEqual([(await reach('dev')).shared, (await reach('dev')).why], [false, 'not-a-session'], 'the developer\'s own token');
    assert.deepEqual([(await reach('ana', { url: 'https://www.example.com/pricing' })).shared, (await reach('ana', { url: 'https://www.example.com/pricing' })).why], [false, 'not-edge-delivery']);
    assert.deepEqual([(await reach('ana', { url: 'https://main--prepared--example.aem.page/' })).shared, (await reach('ana', { url: 'https://main--prepared--example.aem.page/' })).why], [false, 'prepared-page']);
    assert.equal((await reach('ana', { url: 'https://main--other--example.aem.page/' })).why, 'not-checked', 'another site of the same organisation is another answer');
    assert.equal(checkable(PEOPLE.ana, '', null).why, 'no-page'); assert.equal(checkable({ via: 'anonymous' }, URL_ATTEND, null).why, 'no-person');
    for (const r of [await reach('ben'), await reach('fwd'), await reach('dev')]) assert.match(r.says, /^Only you see what is kept here: /);
  });
  test('with no people (this computer only) nothing changes: one store, no line about a reach', async () => {
    const ctx = world({ seed: { [`threads:${PID}`]: [seedThread()] } }); const r = await as(ctx, 'nobody', 'identify', { space: '' }); assert.equal(r.body.reach, undefined); assert.equal(r.body.threads.length, 1);
    assert.deepEqual(await reachOf(ctx, { user: { via: 'anonymous' }, url: URL_ATTEND, page: { generic: true }, person: '', access: async () => null }), { shared: true, why: 'no-people', repo: null, me: '' });
    assert.equal(reachWords({ shared: true, me: '' }), '');
  });
  test('a test\'s own answer is a developer\'s computer\'s only: never where a deployment is hosted', async () => {
    const yes = (env) => reachOf({ env }, { user: PEOPLE.ben, url: URL_ATTEND, page: { generic: true }, person: 'U_BEN', access: async () => null }).then((r) => r.shared);
    assert.equal(await yes({ SL_TEST_ACCESS: 'yes' }), true); assert.equal(await yes({ SL_TEST_ACCESS: 'no' }), false); assert.equal(await yes({ SL_TEST_ACCESS: 'maybe' }), false);
    assert.equal(await yes({ SL_TEST_ACCESS: 'yes', SL_HOSTED: '1' }), false); assert.equal(await yes({ SL_TEST_ACCESS: 'yes', SL_CHANNEL: 'dev' }), false);
    // (a session's person only, on a page that could be shared at all)
    assert.equal((await reachOf({ env: { SL_TEST_ACCESS: 'yes' } }, { user: PEOPLE.dev, url: URL_ATTEND, page: { generic: true }, person: 'U_DEV', access: async () => null })).shared, false);
    assert.equal((await reachOf({ env: { SL_TEST_ACCESS: 'yes' } }, { user: PEOPLE.ben, url: 'https://www.example.com/', page: { generic: true }, person: 'U_BEN', access: async () => null })).shared, false);
  });
});

describe('a shared usage data key is for the request\'s reach (optel.mjs sharedKeyOk)', () => {
  test('two people: the one in the shared reach may read with it and share one; the one in a personal reach may not', async () => {
    assert.equal(await sharedKeyOk({ user: PEOPLE.ana, reach: { shared: true, me: 'me~a' } }, URL_ATTEND), true); assert.equal(await sharedKeyOk({ user: PEOPLE.ben, reach: { shared: false, me: 'me~b' } }, URL_ATTEND), false);
    assert.equal(await sharedKeyOk({ user: { via: 'anonymous' }, reach: { shared: true, why: 'no-people', me: '' } }, URL_ATTEND), true, 'with no people, as before');
    assert.equal(await sharedKeyOk({ user: PEOPLE.ana }, URL_ATTEND), true, 'a host outside a request: someone is signed in'); assert.equal(await sharedKeyOk({}, URL_ATTEND), false);
    assert.equal(await sharedKeyOk({ user: PEOPLE.ben, reach: { shared: false }, sharedKeyOk: async () => true }, URL_ATTEND), true, 'a context\'s own answer (a test\'s) stands');
  });
});

describe('a person\'s own store', () => {
  test('every key of a site\'s data is kept as the person\'s; what is not a site\'s data, and their own browser space\'s keys, stay as they are', async () => {
    const me = await personalId('U_BEN'); assert.match(me, /^me~[0-9a-f]{32}$/); assert.notEqual(me, await personalId('U_ANA')); assert.equal(await personalId(''), '');
    const base = memStore(); const mine = personalStore(base, { me, space: 'sp_ben001' });
    for (const k of [`variants-shared:${PID}`, `views:${PID}`, `threads:${PID}`, 'sitechanges:example/demo', 'skills:example/demo', 'optelkey:www.example.com', `optelread:${PID}:mobile`, 'blockusage2:example/demo', 'designup:example/demo', 'designdrafts:example/demo',
      'siteitems:repo:example/demo', 'siterecords:repo:example/demo', 'elements:example/demo', `redesign:${PID}:rd_1`, 'creator-site:example/demo', 'a-family-nobody-listed:x', `threads:${PID}:sp_someoneelse`]) assert.equal(mine.keyOf(k), `${k}:${me}`, k);
    for (const k of ['authsess:as_1', 'img:abc123', 'board:bd_1', 'ref:bd_1:r_1', 'figma:c123456', 'figma-page:x', 'figma-img:abc', 'figma-file:sp_1', 'figma-selftest', 'usage:req:p:U_BEN', 'access:p:U_BEN:da:example/demo', 'taste:p:U_BEN', 'engine:runs', 'siteguard:example.com']) { assert.equal(mine.keyOf(k), k, k); assert.ok(GLOBAL.test(k)); }
    for (const k of [`threads:${PID}:sp_ben001`, `views:${PID}:sp_ben001`, `variants:${PID}:sp_ben001`, `decisions:${PID}:sp_ben001`, `variants-shared:${PID}:${me}`]) assert.equal(mine.keyOf(k), k, k);
    await mine.put(`views:${PID}`, [1]); assert.deepEqual(await base.get(`views:${PID}:${me}`), [1]); assert.equal(await base.get(`views:${PID}`), null); assert.deepEqual(await mine.get(`views:${PID}`), [1]);
    await mine.delete(`views:${PID}`); assert.equal(await base.get(`views:${PID}:${me}`), null);
    assert.equal(personalStore(base, { me: '' }), base); assert.equal(personalStore(mine, { me }), mine, 'not wrapped twice');
    // their other browsers' spaces (the memory's claims) are theirs too; a claimed name that is not a space's shape gives nothing
    const two = personalStore(memStore(), { me, space: 'sp_ben001', spaces: ['sp_ben002', PID] }); assert.equal(two.keyOf(`views:${PID}:sp_ben002`), `views:${PID}:sp_ben002`); assert.equal(two.keyOf(`views:${PID}`), `views:${PID}:${me}`); assert.equal(two.keyOf(`views:${PID}:sp_ana001`), `views:${PID}:sp_ana001:${me}`);
    // a host that names its keys otherwise (files, with _ for :): a name it listed is read and deleted by that name, as retention does
    const files = new Map([[`threads_${PID}_sp_ben001`, '[1]'], ['authsess_as_1', '{}']]); const lossy = { lossy: true, get: async (n) => (files.has(n) ? JSON.parse(files.get(n)) : null), put: async (n, v) => { files.set(n, JSON.stringify(v)); }, delete: async (n) => { files.delete(n); }, list: async () => [...files.keys()] };
    const view = personalStore(lossy, { me, space: 'sp_ben001' }); assert.equal(await view.get(`threads_${PID}_sp_ben001`), null, 'not before the store listed it'); const names = await view.list('');
    assert.deepEqual(await view.get(names[0]), [1]); await view.delete(names[0]); await view.delete(names[1]); assert.equal(files.size, 0);
  });
  test('a space named to look like a page, a block or a device gives no way into a shared key', async () => {
    const me = await personalId('U_BEN');
    for (const [space, key] of [[PID, `variants-shared:${PID}`], [PID, `views:${PID}`], ['cards', 'blockpages:www.example.com:cards'], ['mobile', `optelread:${PID}:mobile`], ['rd_run1', `redesign:${PID}:rd_run1`], ['shared', 'variantof:example/demo/attend::shared']])
      assert.equal(personalStore(memStore(), { me, space }).keyOf(key), `${key}:${me}`, `${space} → ${key}`);
    // (and no space can be a person's own id: it has a character a space cannot have)
    assert.equal(/^[a-z0-9_-]{4,40}$/i.test(me), false);
  });
  test('what a database keeps per site is keyed as the site\'s when shared, as the person\'s own otherwise', async () => {
    const me = await personalId('U_BEN'); assert.equal(siteKey({ shared: true, me }, 'repo:example/demo'), 'repo:example/demo'); assert.equal(siteKey({ shared: false, me }, 'repo:example/demo'), `repo:example/demo~${me}`);
    assert.equal(siteKey({ shared: false, me: '' }, 'x'), 'x'); assert.equal(siteKey({ shared: false, me }, null), null);
  });
});

// ---------- three people on one site: what the site shares is Ana's and Cy's; Ben, who cannot read the site, has his own ----------
const FILES = { 'DESIGN.md': "---\nname: \"Acme\"\n---\n# Acme\n\n## Colors\n\nInk and red.\n\n## Do's and Don'ts\n\n- Do keep red for actions.\n", 'tokens/tokens.json': '{}', 'components/cards.json': JSON.stringify({ name: 'cards', title: 'Cards' }) };
const SET = (who) => ({ id: `vs_${who}1`, at: '2026-12-17T10:00:00.000Z', threadId: `t_${who}set`, variants: [{ slug: 'bold', path: `/attend/variants/${who}/bold`, title: `${who}'s bold`, draft: true }], made: { looks: [], blocks: [] } });
const SET_THREAD = (who) => ({ id: `t_${who}set`, kind: 'designer', selector: 'main', entries: [{ id: 'e1', author: 'stardust', text: 'A variant', variant: { slug: 'bold', html: `<body><header></header><main><div><h1>${who}'s bold</h1></div></main><footer></footer></body>` } }] });
const seeded = () => ({
  // what was kept for the site before anyone's access was asked about: the shared keys, as they are today
  [`threads:${PID}`]: [seedThread({ id: 't_shared1' })], [`views:${PID}`]: [{ id: 'v_shared1', name: 'A shared version', at: '2026-12-17T09:00:00.000Z', patches: [] }],
  'skills:example/demo': [{ id: 'survey', label: 'Survey reader', slot: 'evidence', kind: 'browser-module', repo: 'example/skills', ref: 'abc1234', files: { module: 'run.js' } }],
  [`optelkey:${HOST}`]: { key: 'k'.repeat(36), at: '2026-12-17T09:00:00.000Z' },
  'blockusage2:example/demo': { usage: {}, where: { cards: ['/attend'] }, content: [{ path: '/attend', title: 'Attend' }], at: new Date().toISOString() },
  // each person's own, in their browser's space
  [`variants:${PID}:sp_ana001`]: [SET('ana')], [`threads:${PID}:sp_ana001`]: [SET_THREAD('ana')], [`variants:${PID}:sp_ben001`]: [SET('ben')], [`threads:${PID}:sp_ben001`]: [SET_THREAD('ben')],
});

for (const db of [false, true]) describe(`who sees a site's data (${db ? 'with a database' : 'without one'}): Ana and Cy can read the site, Ben cannot`, () => {
  const start = async () => { const ctx = world({ db, seed: seeded() }); await arrive(ctx); return ctx; };
  const body = async (ctx, who, route, b = {}, extra = {}) => (await as(ctx, who, route, b, extra)).body;

  test('threads and versions kept for everyone on the page: Ana and Cy see them; Ben does not, and what he keeps is his alone', async () => {
    const ctx = await start(); const page = (who, space = '') => body(ctx, who, 'identify', { space });
    for (const who of ['ana', 'cy']) { const p = await page(who); assert.deepEqual(p.threads.map((t) => t.id), ['t_shared1'], who); assert.deepEqual(p.views.map((v) => v.id), ['v_shared1']); }
    const b = await page('ben'); assert.deepEqual(b.threads, []); assert.deepEqual(b.views, []);
    // Ben's own, with no browser space named: kept under his own id, never in the page's shared list
    const made = await as(ctx, 'ben', 'threads', { space: '', selector: 'main h1', text: 'Ben was here' }); assert.equal(made.status, 200);
    assert.equal((await page('ben')).threads.length, 1); assert.deepEqual((await page('ana')).threads.map((t) => t.id), ['t_shared1'], 'Ana does not get Ben\'s');
    assert.equal(raw(ctx, `threads:${PID}`).length, 1, 'the shared list is as it was');
    // each person's own browser space is theirs whatever their reach: Ben's set and its thread are still there
    assert.deepEqual((await body(ctx, 'ben', 'variants')).sets.map((s) => s.id), ['vs_ben1']);
  });
  test('a set shared with the site: seen by those who can read it, with its document; Ben sees neither, nor by naming a space like the page', async () => {
    const ctx = await start(); assert.equal((await as(ctx, 'ana', 'variants/share', { setId: 'vs_ana1', shared: true })).status, 200);
    const cy = (await body(ctx, 'cy', 'variants')).sets; assert.deepEqual(cy.map((s) => [s.id, s.fromOthers]), [['vs_ana1', true]]);
    assert.match((await body(ctx, 'cy', 'variants/doc', { setId: 'vs_ana1', slug: 'bold' })).html, /ana's bold/);
    assert.deepEqual((await body(ctx, 'ben', 'variants')).sets.map((s) => s.id), ['vs_ben1']); assert.equal((await as(ctx, 'ben', 'variants/doc', { setId: 'vs_ana1', slug: 'bold' })).status, 404);
    for (const space of [PID, 'sp_ana001', 'shared', '']) { const got = await as(ctx, 'ben', 'variants', { space }); assert.ok(!(got.body.sets || []).some((s) => s.id === 'vs_ana1' && space !== 'sp_ana001'), `space ${space}`); assert.equal((await as(ctx, 'ben', 'variants/doc', { space: space === 'sp_ana001' ? PID : space, setId: 'vs_ana1', slug: 'bold' })).status, 404); }
    // Ben shares his own: it is "shared" with nobody but him
    assert.equal((await as(ctx, 'ben', 'variants/share', { setId: 'vs_ben1', shared: true })).status, 200);
    assert.ok(!(await body(ctx, 'ana', 'variants')).sets.some((s) => s.id === 'vs_ben1')); assert.ok(!(await body(ctx, 'cy', 'variants')).sets.some((s) => s.id === 'vs_ben1'));
    assert.deepEqual((raw(ctx, `variants-shared:${PID}`) || []).map((s) => s.id), ['vs_ana1'], 'the page\'s shared list holds Ana\'s only');
  });
  test('the site\'s board, its design system as uploaded, its map, its skills and its usage data key', async () => {
    const ctx = await start();
    // (the board's arrangement is kept per browser space when one is named; with none it is the site's one)
    const none = { space: '' }; await as(ctx, 'ana', 'elements/save', { ...none, root: 'block:teaser', at: { 'look:teaser:dark': [300, 0] } });
    assert.deepEqual((await body(ctx, 'cy', 'elements', none)).board.at['block:teaser'], { 'look:teaser:dark': [300, 0] }); assert.equal((await body(ctx, 'ben', 'elements', none)).board.at?.['block:teaser'], undefined);
    await as(ctx, 'ben', 'elements/save', { ...none, root: 'block:teaser', at: { 'look:teaser:ben': [1, 1] } }); assert.deepEqual((await body(ctx, 'cy', 'elements', none)).board.at['block:teaser'], { 'look:teaser:dark': [300, 0] }, 'Ben\'s arrangement is his own');
    assert.deepEqual((await body(ctx, 'ben', 'elements', none)).board.at['block:teaser'], { 'look:teaser:ben': [1, 1] });
    assert.equal((await as(ctx, 'ana', 'design/upload', { files: FILES })).status, 200);
    assert.equal((await body(ctx, 'cy', 'design/state')).from, 'upload'); assert.notEqual((await body(ctx, 'ben', 'design/state')).from, 'upload');
    assert.equal((await body(ctx, 'cy', 'site/read')).record?.content?.length ?? (await body(ctx, 'cy', 'site/read')).content?.length ?? 1, 1);
    assert.deepEqual((await body(ctx, 'cy', 'skills')).skills.map((s) => s.id), ['survey']); assert.deepEqual((await body(ctx, 'ben', 'skills')).skills, []);
    // the usage data key shared with the site: there for those who can read the site (sharedKeyOk is the request's reach), not for Ben
    assert.equal((await body(ctx, 'ana', 'optel/source')).hasKey, true); assert.equal((await body(ctx, 'cy', 'optel/source')).hasKey, true); assert.equal((await body(ctx, 'ben', 'optel/source')).hasKey, false);
    assert.equal(await keyFor({ store: ctx.store.shared || ctx.store, reach: { shared: true, me: 'x' }, user: PEOPLE.ana }, URL_ATTEND, { domain: HOST }), 'k'.repeat(36));
    assert.equal(await keyFor({ store: ctx.store.shared || ctx.store, reach: { shared: false, me: 'x' }, user: PEOPLE.ben }, URL_ATTEND, { domain: HOST }), null, 'even over the shared store, a personal reach reads with no shared copy');
    assert.equal((await as(ctx, 'ben', 'optel/key', { domain: HOST, key: 'k'.repeat(36) }, { from: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' })).status, 403, 'and Ben cannot share one with the site');
  });
  test('a redesign\'s drafts: the site\'s for those who can read it; Ben\'s list is empty, he cannot open theirs by its id, and his own stays his', async () => {
    const ctx = await start(); await as(ctx, 'ana', 'design/upload', { files: FILES });
    const made = await body(ctx, 'ana', 'design/draft/new', { name: 'Warmer' }); const id = made.draft.id; assert.equal(made.drafts.length, 1);
    const cy = await body(ctx, 'cy', 'design/drafts'); assert.deepEqual(cy.drafts.map((d) => d.id), [id]); assert.equal(cy.site, REPO); assert.equal((await as(ctx, 'cy', 'design/draft', { id })).status, 200);
    const ben = await body(ctx, 'ben', 'design/drafts'); assert.deepEqual(ben.drafts, []); assert.equal(ben.site, REPO, 'named as the site, never by his own key');
    assert.equal((await as(ctx, 'ben', 'design/draft', { id })).status, 404); assert.equal((await as(ctx, 'ben', 'design/draft/rename', { id, name: 'Mine now' })).status, 404); assert.equal((await as(ctx, 'ben', 'design/draft/remove', { id })).status, 404);
    const own = await body(ctx, 'ben', 'design/draft/new', { name: 'Ben\'s own', empty: true }); assert.ok(own.draft?.id, JSON.stringify(own).slice(0, 200));
    assert.deepEqual((await body(ctx, 'ben', 'design/drafts')).drafts.map((d) => d.name), ['Ben\'s own']); assert.deepEqual((await body(ctx, 'ana', 'design/drafts')).drafts.map((d) => d.id), [id]); assert.equal((await as(ctx, 'cy', 'design/draft', { id: own.draft.id })).status, 404);
    assert.equal((await body(ctx, 'ana', 'design/draft', { id })).draft.name, 'Warmer', 'untouched by Ben');
  });
  test('what is agreed for the site, and what people with access did there: read by Ana and Cy; Ben has neither, and cannot install a skill', async () => {
    const ctx = await start(); await as(ctx, 'ana', 'memory/site/access', {}, { ghToken: GH.ana });
    const mem = memoryWith({ db: ctx.db || null, store: ctx.store, person: 'U_ANA', space: 'sp_ana001' });
    const rec = recordOf({ action: 'variants', step: 'save', by: 'p:U_ANA', scope: { site: HOST, page: PID, path: '/attend' }, changes: [{ what: 'Ana\'s variant', status: 'saved', on: 'variant:/attend/variants/set-1/a' }], prefs: ['No sticky bars on phones'] });
    await mem.saveRecord(PID, rec); await mem.notePage(HOST, { pid: PID, url: URL_ATTEND, name: 'Attend' }); await mem.shareRecord('repo:example/demo', rec);
    const p = await as(ctx, 'ana', 'memory/site/promote', { record: rec.id, kind: 'preference', says: 'No sticky bars on phones' }); assert.equal(p.status, 200, JSON.stringify(p.body));
    const cy = await body(ctx, 'cy', 'memory/site'); assert.deepEqual(cy.items.map((i) => i.says), ['No sticky bars on phones (on /attend)']); assert.equal(cy.reach.shared, true); assert.equal(cy.site, 'repo:example/demo');
    if (db) assert.equal(cy.shared.length, 1, 'what Ana saved while she had access is the site\'s');
    const ben = await body(ctx, 'ben', 'memory/site'); assert.deepEqual(ben.items, []); assert.deepEqual(ben.shared, []); assert.equal(ben.reach.shared, false); assert.equal(ben.site, 'repo:example/demo', 'named as the site');
    // installing a skill takes the right to push to the site's repository (a skill's code runs for everyone on the site): Ana has it, Cy and Ben not
    const skill = { slot: 'evidence', kind: 'browser-module', repo: 'example/skills', ref: 'def5678', label: 'Reports', files: { module: 'reports/run.js' } };
    const list = await body(ctx, 'cy', 'skills'); assert.equal(list.can, false); assert.match(list.why, /needs push access to example\/demo: no GitHub token given/); assert.equal((await body(ctx, 'ana', 'skills')).can, true);
    for (const who of ['cy', 'ben']) { const r = await as(ctx, who, 'skills/install', { skill }); assert.equal(r.status, 403, who); assert.match(r.body.error, /needs push access to example\/demo: no GitHub token given/); assert.equal((await as(ctx, who, 'skills/remove', { id: 'survey' })).status, 403); }
    const ok = await as(ctx, 'ana', 'skills/install', { skill }); assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal((await body(ctx, 'cy', 'skills')).skills.length, 2); assert.deepEqual((await body(ctx, 'ben', 'skills')).skills, []);
  });
  test('Ben, once he can read the site, sees what it shares, and what he kept as his own stays out of it; taken away again, he is back to his own', async () => {
    const ctx = await start(); await as(ctx, 'ben', 'threads', { space: '', selector: 'main h1', text: 'Ben alone' }); await as(ctx, 'ben', 'elements/save', { space: '', root: 'block:teaser', at: { 'look:teaser:ben': [1, 1] } });
    const mem = memoryWith({ db: ctx.db || null, store: ctx.store, person: 'U_BEN', space: 'sp_ben001' }); await mem.saveAccess(`da:${REPO}`, true); // (the content store now says yes to him)
    const p = await body(ctx, 'ben', 'identify', { space: '' }); assert.equal(p.reach.shared, true); assert.deepEqual(p.threads.map((t) => t.id), ['t_shared1']); assert.equal((await body(ctx, 'ben', 'elements', { space: '' })).board.at?.['block:teaser'], undefined);
    assert.deepEqual((await body(ctx, 'ben', 'variants')).sets.map((s) => s.id), ['vs_ben1'], 'his browser space\'s work is his throughout');
    await mem.saveAccess(`da:${REPO}`, false); const q = await body(ctx, 'ben', 'identify', { space: '' }); assert.equal(q.reach.shared, false); assert.equal(q.threads.length, 1); assert.notEqual(q.threads[0].id, 't_shared1');
    assert.deepEqual((await body(ctx, 'ben', 'elements', { space: '' })).board.at['block:teaser'], { 'look:teaser:ben': [1, 1] });
  });
  test('where the read cannot be checked, everyone has their own: a forwarding service\'s person, the developer, a page off Edge Delivery, a prepared page', async () => {
    const ctx = await start();
    for (const who of ['fwd', 'dev']) { const p = await body(ctx, who, 'identify', { space: '' }); assert.deepEqual(p.threads, [], who); assert.deepEqual((await body(ctx, who, 'skills')).skills, []); assert.deepEqual((await body(ctx, who, 'variants')).sets, []); }
    for (const url of ['https://www.example.com/pricing', 'https://main--prepared--example.aem.page/']) {
      await as(ctx, 'ana', 'threads', { url, space: '', selector: 'main h1', text: 'Ana on a page nobody can vouch for' });
      assert.equal((await body(ctx, 'ana', 'identify', { url, space: '' })).threads.length, 1); assert.deepEqual((await body(ctx, 'cy', 'identify', { url, space: '' })).threads, [], url); }
    // one board for one person, never one for everybody: with neither a board nor a space named
    await as(ctx, 'ana', 'board/save', { space: '', ref: { kind: 'note', text: 'Ana\'s reference', title: 'A note' } }).catch(() => null);
    assert.ok(![...ctx.store.map.keys()].includes('board:shared'), 'no board everybody shares');
  });
});

describe('a run started in a person\'s own reach works in their own store', () => {
  test('the run\'s reads (the pack it follows, the site\'s map) come from the person\'s own keys, never the site\'s', async () => {
    const me = await personalId('U_BEN'); const store = memStore({ 'pack:shared': { tokens: ['the site\'s'] }, [`pack:shared:${me}`]: { tokens: ['Ben\'s own'] } }); const host = engineHost(store, {});
    assert.deepEqual(await host.pack({ url: URL_ATTEND, space: 'sp_ben001', packKey: 'pack:shared', memory: { me } }), { tokens: ['Ben\'s own'] });
    assert.deepEqual(await host.pack({ url: URL_ATTEND, space: 'sp_ana001', packKey: 'pack:shared', memory: {} }), { tokens: ['the site\'s'] });
    assert.deepEqual(await host.pack({ url: URL_ATTEND, space: 'sp_ben001', packKey: 'pack:shared', memory: { me: 'not-an-id' } }), { tokens: ['the site\'s'] }, 'only a person\'s own id makes a store theirs');
  });
});

describe('retention knows a person\'s own keys', () => {
  test('everything of a person deleted takes what they kept as their own; a site behind a login dropped takes their own of it too', async () => {
    const ctx = world({ db: true, seed: seeded() }); await arrive(ctx); const me = await personalId('U_BEN');
    await as(ctx, 'ben', 'threads', { space: '', selector: 'main h1', text: 'Ben alone' }); await as(ctx, 'ben', 'elements/save', { space: '', root: 'block:teaser', at: { 'look:teaser:ben': [1, 1] } });
    await as(ctx, 'ben', 'design/draft/new', { name: 'Ben\'s own', empty: true });
    const gone = (await as(ctx, 'ben', 'design/draft/new', { name: 'Ben\'s other', empty: true })).body.draft; assert.equal((await as(ctx, 'ben', 'design/draft/remove', { id: gone.id })).body.back, gone.id);
    const kept = () => [...ctx.store.map.keys()].filter((k) => k.startsWith('removed:')); assert.equal(kept().length, 1, kept().join(' ').replaceAll(me, '<me>')); assert.ok(kept()[0].endsWith(`:${me}`), `what he took away is named as his own: ${kept()[0].replace(me, '<me>')}`);
    assert.ok([...ctx.store.map.keys()].some((k) => k.endsWith(`:${me}`))); assert.equal((await ctx.db.prepare('SELECT COUNT(*) n FROM drafts WHERE removed = 0 AND site LIKE ?').bind(`%~${me}`).first()).n, 1);
    const dropped = await dropSiteContent({ ...ctx, user: PEOPLE.ben, space: 'sp_ben001' }, { url: URL_ATTEND }); assert.ok(dropped.keys >= 2, JSON.stringify(dropped));
    assert.ok(![...ctx.store.map.keys()].some((k) => k.startsWith('threads:') && k.endsWith(`:${me}`)), 'his own threads of the site are gone'); assert.deepEqual(kept(), [], 'and what he took away'); assert.equal(raw(ctx, `threads:${PID}`).length, 1, 'the site\'s are not his to drop');
    await as(ctx, 'ben', 'elements/save', { space: '', root: 'block:teaser', at: { 'look:teaser:ben': [1, 1] } });
    const r = await forgetEverything({ ...ctx, user: PEOPLE.ben, space: 'sp_ben001', memory: null }, {}); assert.ok(!r.error, JSON.stringify(r));
    assert.ok(![...ctx.store.map.keys()].some((k) => k.endsWith(`:${me}`)), 'nothing named with his own id is left'); assert.equal((await ctx.db.prepare('SELECT COUNT(*) n FROM drafts WHERE site LIKE ?').bind(`%~${me}`).first()).n, 0);
    assert.equal(raw(ctx, 'skills:example/demo').length, 1, 'the site\'s own stays');
  });
});

// A design system a person uploads before Stardust has seen that they can read the site is kept for them alone. Their own requests read it,
// also once their access is proven and they are in the site's shared reach, as long as the site has none shared; nobody else's do, and
// nothing becomes shared by reading it.
describe('a person\'s own upload of a design system', () => {
  const FILES = { 'DESIGN.md': '---\nname: "Ana\'s"\n---\n', 'components/quote.json': JSON.stringify({ name: 'quote', title: 'Quote' }) }; const SHARED = { 'DESIGN.md': '---\nname: "The site\'s"\n---\n' };
  test('read by that person\'s own requests and runs, before and after their access is proven; never by another person; the site\'s shared one comes first', async () => {
    const ctx = world(); const up = (await as(ctx, 'ana', 'design/upload', { files: FILES })).body;
    assert.equal(up.kept, 'you'); assert.match(up.says, /^Kept for you only: Stardust has not yet seen that you can read example\/demo/);
    let st = (await as(ctx, 'ana', 'design/state')).body; assert.deepEqual([st.state, st.from, st.mine, st.name, st.contracts], ['read', 'upload', true, 'Ana\'s', 1]);
    await arrive(ctx, ['ana', 'cy']); // both are now seen to read the site: their requests are in its shared reach
    st = (await as(ctx, 'ana', 'design/state')).body; assert.deepEqual([st.state, st.from, st.mine, st.name, !!st.upload], ['read', 'upload', true, 'Ana\'s', true], 'hers, read by her own request in the shared reach');
    const cy = (await as(ctx, 'cy', 'design/state')).body; assert.deepEqual([cy.state, cy.mine, cy.upload], ['no-source', undefined, null], 'not by another person');
    assert.equal(raw(ctx, 'designup:example/demo'), null, 'nothing of hers is in the site\'s shared store'); { const keys = [...ctx.store.map.keys()].filter((k) => /design/.test(k)); assert.ok(keys.length >= 2 && keys.every((k) => /me~/.test(k)), `nor its parsed copy: every key of it is hers (${keys.join(', ')})`); }
    // her run reads it: the run's document names her store; another person's run has no design system
    const host = engineHost(ctx.store); const calls = []; const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: calls.length, sub: calls.length }); return { convId: calls.length, subId: calls.length }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'A page.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    for (const who of ['ana', 'cy']) await quiet(async () => { const r = await as(ctx, who, 'page/new', { intent: 'a page', path: `/about/${who}` }); for await (const x of r.stream) void x; });
    const [a, c] = calls.map((x) => x.doc); assert.ok(a.packKey && a.packMe, 'her run is given her design system'); assert.equal((await host.pack(a)).components.quote.contract.title, 'Quote'); assert.deepEqual(a.blockList.map((b) => b.name), ['quote']);
    assert.deepEqual([c.packKey, c.packMe, await host.pack(c)], [null, undefined, null]);
    // the site's shared one, once someone seen to read the site uploads it, comes first for everyone
    const shared = (await as(ctx, 'cy', 'design/upload', { files: SHARED })).body; assert.equal(shared.kept, 'site'); assert.equal(shared.says, 'Kept for everyone who can read example/demo.');
    st = (await as(ctx, 'ana', 'design/state')).body; assert.deepEqual([st.name, st.mine], ['The site\'s', undefined]); assert.equal((await as(ctx, 'cy', 'design/state')).body.name, 'The site\'s'); });
});

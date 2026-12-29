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
// How long things are kept and how a person's are deleted (retention.mjs, docs/RETENTION.md): uploads 30 days; the content of a site behind a
// login 7 days from its last write, an open site's kept; one site's content of one person dropped at once; everything of a person deleted,
// with two people: nothing of the one who deletes is left anywhere the test can look, the other's is untouched; what a person wrote to sites.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { createHandler } from '../src/handlers.mjs';
import { fileStore } from '../../node/server.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { memoryWith, memoryFor, personOf, ownerOf } from '../src/memorydb.mjs';
import { personalId, unscoped } from '../src/site-access.mjs';
import { recordOf } from '../src/records.mjs';
import { endSessionsOf } from '../src/auth-ims.mjs';
import { forwardedAuth } from '../src/auth-forwarded.mjs';
import { draftStore, newDraft } from '../src/draft.mjs';
import { usageStore, hashOwner, dayOf } from '../src/model-usage.mjs';
import { protectionOf, markProtected, refusalOf, isContentKey, keepFor, sweepRetention, dropSiteContent, forgetEverything, forgetQueued, writtenBy, FORGET_KEY } from '../src/retention.mjs'; import * as retention from '../src/retention.mjs';
import { createEngine } from '../src/engine.mjs';
import { nodeStore } from '../src/engine-node.mjs';
import { engineProxy, kvStore } from '../../worker/src/engine-proxy.mjs';
import { makeCtx, quiet, PID } from './helpers.mjs';

const DAY = 86400e3; const T0 = Date.UTC(2026, 11, 17, 10, 0, 0);
const OPEN = 'https://main--demo--example.aem.page/attend'; const WALLED = 'https://main--vault--example.aem.page/attend'; const WALLED_PID = 'u_main_vault_example_aem_page_attend';
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const auth = { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' }, forget: (ctx, user) => endSessionsOf(ctx, user) };
const signedIn = createHandler({ auth });
const as = (ctx, who, route, body = {}, method = 'POST') => quiet(() => signedIn({ method, route, body: { url: OPEN, who, space: `sp_${who}1`, ...body }, query: {} }, ctx));
// a server whose own read of the vault site is refused, and of any other site answered
const siteFetch = (asked = []) => async (u) => { asked.push(String(u)); return /--vault--/.test(String(u)) ? new Response('', { status: 401 }) : new Response('<html></html>', { status: 200 }); };
function ctxOf({ env = {}, db = true, seed = {}, llm = null } = {}) { const c = { at: T0, asked: [] }; const clock = () => c.at; Object.assign(c, makeCtx({ seed, env, llm, clock }), db ? { db: nodeDb(':memory:') } : {}); c.siteFetch = siteFetch(c.asked); return c; }
const tables = async (db) => ((await db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\'').all()).results || []).map((r) => r.name);
const png = (bytes, fill = 7) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(Math.max(0, bytes - 8), fill)]).toString('base64');

describe('a host\'s store keeps a value for a time, deletes and lists', () => {
  test('the Node host\'s files: a value kept for a time reads as absent past it and its file goes; kept again without one, it stays; list and delete', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-store-')); let now = T0; const s = fileStore(dir, { clock: () => now });
    try { await s.put('img:abc', { data: 'x' }, { ttl: 60 }); await s.put('threads:u_page:sp_one', [1]); await s.put('threads:u_page:sp_two', [2], { ttl: 3600 }); await s.put('views:u_page:sp_one', [3]);
      assert.deepEqual(await s.get('img:abc'), { data: 'x' }); assert.deepEqual((await s.list('threads:')).sort(), ['threads_u_page_sp_one', 'threads_u_page_sp_two']); assert.equal((await s.list('')).length, 4);
      assert.deepEqual(await s.get('threads_u_page_sp_one'), [1], 'a listed name reads the same file');
      now += 61e3; assert.equal(await s.get('img:abc'), null); assert.ok(!(await readdir(dir)).includes('img_abc.json'), 'its file is deleted');
      await s.put('threads:u_page:sp_two', [2]); now += 2 * 3600e3; assert.deepEqual(await s.get('threads:u_page:sp_two'), [2], 'written again without a time: kept');
      await s.put('a:1', 1, { ttl: 10 }); await s.put('a:2', 2, { ttl: 1000 }); now += 11e3; assert.equal(await s.sweep(), 1); assert.deepEqual(await s.list('a:'), ['a_2']);
      await s.delete('views:u_page:sp_one'); assert.equal(await s.get('views:u_page:sp_one'), null); assert.ok(!(await s.list('')).includes('views_u_page_sp_one'));
      const again = fileStore(dir, { clock: () => now + 2000e3 }); assert.equal(await again.get('a:2'), null, 'the ends are kept on disk, for the next start'); }
    finally { await rm(dir, { recursive: true, force: true }); } });
});

describe('is a site behind a login?', () => {
  test('this server\'s own read of the page says: refused or sent to a sign-in, it is; answered, it is not; asked once a day', async () => {
    const ctx = ctxOf({}); const a = await protectionOf(ctx, WALLED); assert.equal(a.protected, true); assert.match(a.why, /answered 401/); assert.deepEqual(ctx.asked, ['https://main--vault--example.aem.page/attend']);
    assert.equal((await protectionOf(ctx, OPEN)).protected, false); assert.equal((await protectionOf(ctx, WALLED)).protected, true); assert.equal(ctx.asked.length, 2, 'the answer of the day is kept');
    assert.deepEqual((await ctx.db.prepare('SELECT host, site FROM protected_sites').all()).results.map((r) => ({ ...r })), [{ host: 'main--vault--example.aem.page', site: 'example/vault' }]);
    ctx.at += DAY + 1000; ctx.siteFetch = async () => new Response('', { status: 200 }); assert.equal((await protectionOf(ctx, WALLED)).protected, false, 'open now: asked again after a day');
    assert.deepEqual((await ctx.db.prepare('SELECT host FROM protected_sites').all()).results, []); });
  test('a redirect to a sign-in on another host counts, one to the same site\'s other host does not; a read that fails says nothing', async () => {
    const res = (status, url, redirected = true) => ({ status, url, redirected });
    assert.match(refusalOf(res(200, 'https://login.example.net/sso/start'), 'https://intra.example.com'), /sign-in \(login\.example\.net\)/); assert.equal(refusalOf(res(200, 'https://example.com/en/'), 'https://www.example.com'), null);
    assert.equal(refusalOf(res(200, 'https://intra.example.com/', false), 'https://intra.example.com'), null); assert.match(refusalOf(res(401, 'https://x.example/', false), 'https://x.example'), /401/); assert.equal(refusalOf(res(403, 'https://x.example/', false), 'https://x.example'), null, 'a 403 alone is not a login: a site that keeps automated readers out answers it too'); assert.equal(refusalOf(null, 'https://x.example'), null);
    const ctx = ctxOf({}); ctx.siteFetch = async () => { throw new Error('no route'); }; const u = await protectionOf(ctx, 'https://flaky.example/a'); assert.equal(u.protected, false); assert.equal(u.unknown, true); assert.equal(await ctx.store.get('siteguard:flaky.example'), null);
    ctx.siteFetch = async () => new Response('', { status: 503 }); assert.equal((await protectionOf(ctx, 'https://flaky.example/a')).unknown, true);
    await markProtected(ctx, 'https://flaky.example/a'); ctx.at += DAY + 1; ctx.siteFetch = async () => { throw new Error('no route'); }; assert.equal((await protectionOf(ctx, 'https://flaky.example/a')).protected, true, 'what was known stands when the read fails'); });
  test('a login proxy\'s host is one by its name; this computer\'s pages are never asked about', async () => {
    const ctx = ctxOf({}); const p = await protectionOf(ctx, 'https://main--vault--example.preview.aem.new/x'); assert.equal(p.protected, true); assert.match(p.why, /login proxy/);
    assert.equal((await protectionOf(ctx, 'http://localhost:3000/x')).protected, false); assert.equal((await protectionOf(ctx, 'not a url')).protected, false); assert.equal(ctx.asked.length, 0); });
  test('what is content and what is not', () => {
    for (const k of ['threads:p:s', 'views:p:s', 'variants:p:s', 'blockusage2:o/s', 'design:o/s@main', 'designdraft:o/s:ds_1', 'figma:cap', 'sitechanges:o/s:s', 'fixes:p']) assert.equal(isContentKey(k), true, k);
    for (const k of ['authsess:as_1', 'usage:day:2026-12-17', 'access:p:U:o/s', 'optelkey:x', 'skills:o/s', 'siteitems:repo:o/s', 'taste:p:U', 'decisions:p:s', 'records:site:s', 'img:abc', 'ref:s:r_1', 'board:s', 'engine:runs', 'siteguard:h']) assert.equal(isContentKey(k), false, k);
    assert.deepEqual(keepFor({}), { upload: 30 * 86400, content: 7 * 86400 }); assert.deepEqual(keepFor({ SL_UPLOAD_TTL_S: '90', SL_PROTECTED_TTL_S: '120' }), { upload: 90, content: 120 }); });
});

describe('the content of a site behind a login is kept 7 days from its last write; an open site\'s is kept', () => {
  test('threads written through the API: the walled site\'s end 7 days on, moved by each write; the open site\'s have none; memory keeps none either', async () => {
    const ctx = ctxOf({}); const mk = async (url, text) => (await as(ctx, 'ana', 'threads', { url, selector: 'main h1', label: 'Heading', text })).body.thread.id;
    await mk(WALLED, 'first'); await mk(OPEN, 'first'); const wk = `threads:${WALLED_PID}:sp_ana1`; const ok = `threads:${PID}:sp_ana1`;
    assert.equal(ctx.store.ends.get(wk), T0 + 7 * DAY); assert.equal(ctx.store.ends.has(ok), false);
    ctx.at += 5 * DAY; await mk(WALLED, 'second'); assert.equal(ctx.store.ends.get(wk), T0 + 12 * DAY, 'seven days from the last write');
    await ctx.store.put(`decisions:${WALLED_PID}:sp_ana1`, { t: 1 }); await signedIn({ method: 'POST', route: 'identify', body: { url: WALLED, who: 'ana', space: 'sp_ana1' }, query: {} }, ctx); await ctx.store.put(`decisions:${WALLED_PID}:sp_ana1`, { t: 2 }); assert.equal(ctx.store.ends.has(`decisions:${WALLED_PID}:sp_ana1`), false);
    ctx.at += 6 * DAY; assert.equal((await as(ctx, 'ana', 'threads', { url: WALLED }, 'GET')).body.threads.length, 2); ctx.at += DAY + 1000;
    assert.deepEqual((await as(ctx, 'ana', 'threads', { url: WALLED }, 'GET')).body.threads, [], 'gone after seven days without a write'); assert.equal((await as(ctx, 'ana', 'threads', { url: OPEN }, 'GET')).body.threads.length, 1, 'the open site\'s are kept');
    ctx.at += 400 * DAY; assert.equal((await as(ctx, 'ana', 'threads', { url: OPEN }, 'GET')).body.threads.length, 1); });
  test('a run\'s writes too: the engine\'s host keeps a walled site\'s thread for its time', async () => {
    const { engineHost } = await import('../src/handlers.mjs'); const ctx = ctxOf({ seed: { [`threads:${WALLED_PID}`]: [{ id: 't_1', kind: 'designer', selector: '.cards', entries: [{ id: 'e1', author: 'designer', text: 'x', at: '2026-12-17T10:00:00.000Z' }] }] } });
    const realFetch = globalThis.fetch; globalThis.fetch = siteFetch(); // (the host has no request: it asks with the process's own fetch)
    try { const host = engineHost(ctx.store, {}, { db: ctx.db }); await quiet(() => host.made({ threadId: 't_1', pageId: WALLED_PID, url: WALLED, space: '', block: 'cards', own: [], looks: [], reach: { level: 'block', block: 'cards' }, packKey: null }, 'look', { class: 'quiet', note: 'x', css: '.cards { gap: 0; }' }, 'c1'));
      assert.ok(ctx.store.ends.get(`threads:${WALLED_PID}`) > ctx.at + 6 * DAY, 'the thread the run wrote has its end'); } finally { globalThis.fetch = realFetch; } });
  test('in a database: a walled site\'s design drafts not written for 7 days go, with the files no draft names any more; an open site\'s stay', async () => {
    const ctx = ctxOf({}); await protectionOf(ctx, WALLED); await protectionOf(ctx, OPEN); const drafts = draftStore(ctx);
    const mk = async (site, name, files, at) => drafts.create(await newDraft({ site, name, files, by: 'Ana', at: new Date(at).toISOString() }));
    const old = await mk('example/vault', 'Old', { 'DESIGN.md': '# vault only', 'tokens/tokens.json': '{"shared":1}' }, T0); const fresh = await mk('example/vault', 'Fresh', { 'DESIGN.md': '# fresh', 'tokens/tokens.json': '{"shared":1}' }, T0 + 6 * DAY); const open = await mk('example/demo', 'Open', { 'DESIGN.md': '# open' }, T0);
    await drafts.savePage('example/vault', old.id, { path: '/a', version: 1, status: 'draft', at: new Date(T0).toISOString(), html: '<main>private</main>' });
    ctx.at = T0 + 8 * DAY; const n = await sweepRetention(ctx); assert.ok(n.drafts >= 3, `rows deleted: ${n.drafts}`);
    assert.equal(await drafts.get('example/vault', old.id), null); assert.deepEqual(await drafts.pages('example/vault', old.id), []); assert.equal((await drafts.get('example/vault', fresh.id)).files['tokens/tokens.json'], '{"shared":1}', 'a file another draft still names is kept');
    assert.equal((await drafts.get('example/demo', open.id)).name, 'Open'); const texts = (await ctx.db.prepare('SELECT text FROM draft_blobs').all()).results.map((r) => r.text); assert.ok(!texts.includes('# vault only') && texts.includes('# fresh') && texts.includes('# open')); });
});

describe('uploads are kept 30 days', () => {
  test('an image and a file attached to a message have their end; past it they are gone and leave the person\'s account; given again, kept from then', async () => {
    const ctx = ctxOf({}); const hash = 'a'.repeat(32); assert.equal((await as(ctx, 'ana', 'image', { hash, data: png(2000) })).status, 200); assert.equal(ctx.store.ends.get(`img:${hash}`), T0 + 30 * DAY);
    const att = await as(ctx, 'ana', 'board/save', { board: 'bd_a00000000001', ref: { attach: true, label: 'notes.txt', mime: 'text/plain', text: 'x'.repeat(1500) } }); assert.equal(att.status, 200); const rk = `ref:bd_a00000000001:${att.body.entry.id}`; assert.equal(ctx.store.ends.get(rk), T0 + 30 * DAY);
    assert.equal((await as(ctx, 'ana', 'usage/mine')).body.uploads.bytes, 3500);
    ctx.at += 20 * DAY; assert.equal((await as(ctx, 'ana', 'image', { hash, data: png(2000) })).status, 200); assert.equal(ctx.store.ends.get(`img:${hash}`), T0 + 50 * DAY, 'given again: kept from now');
    ctx.at += 11 * DAY; assert.equal(await ctx.store.get(rk), null, 'the attachment is past its time'); assert.equal((await as(ctx, 'ana', 'usage/mine')).body.uploads.bytes, 2000, 'and no longer counts');
    assert.equal((await signedIn({ method: 'GET', route: `img/${hash}.png`, body: {}, query: {} }, ctx)).status, 200);
    ctx.at += 20 * DAY; assert.equal((await signedIn({ method: 'GET', route: `img/${hash}.png`, body: {}, query: {} }, ctx)).status, 404); assert.equal((await as(ctx, 'ana', 'usage/mine')).body.uploads.bytes, 0);
    assert.equal((await sweepRetention(ctx)).uploads, 2, 'their rows leave the database'); assert.deepEqual((await ctx.db.prepare('SELECT * FROM usage_uploads').all()).results, []); });
});

// ---------- two people, and what each has ----------
const SETS = (who, url) => [{ id: `vs_${who}1`, at: '2026-12-16T10:00:00.000Z', branch: `sl-${who}-set`, pr: 'https://github.com/example/demo/pull/7', variants: [{ path: `/attend/variants/${who}/a`, url: `${new URL(url).origin}/attend/variants/${who}/a`, via: 'browser', savedAt: '2026-12-16T11:00:00.000Z' }, { path: `/attend/variants/${who}/b`, draft: true }] }];
const THREADS = (who, conv) => [{ id: `t_${who}1`, kind: 'designer', selector: 'main h1', entries: [{ id: 'e1', author: 'designer', text: `${who}'s words`, at: '2026-12-16T10:00:00.000Z' }], engine: { conv, sub: 1, done: true } },
  { id: `t_${who}np`, kind: 'designer', entries: [{ id: 'e2', author: 'stardust', text: 'A new page', newPage: { path: `/new-${who}`, written: { url: `https://main--demo--example.aem.page/new-${who}`, branch: `sl-new-${who}`, via: 'browser', at: '2026-12-16T12:00:00.000Z' } } }] }];
const VIEWS = (who) => [{ id: `v_${who}1`, kind: 'saved', name: 'Warmer hero', patches: [], eds: { status: 'done', url: `https://sl-warmer-${who}--demo--example.aem.page/warmer-${who}/attend`, slug: `warmer-${who}`, branch: `sl-warmer-${who}`, at: '2026-12-16T13:00:00.000Z' } }];
const stubLlm = () => ({ providers: { claude: { via: 'test' } }, messages: { create: async () => ({ content: [{ type: 'text', text: '{"suggest":["Make the title bolder","Give the photo more room","Tune the gaps"]}' }], usage: { input_tokens: 1000, output_tokens: 100 }, stop_reason: 'end_turn' }) } });
async function world({ db = true, env = {} } = {}) { const ctx = ctxOf({ db, env, llm: stubLlm() }); const forgot = []; ctx.engine = { forget: async (ids) => { forgot.push(...ids); return { removed: ids.length, waiting: [] }; } }; ctx.forgot = forgot;
  const put = (k, v) => ctx.store.put(k, v);
  for (const [who, conv] of [['ana', 11], ['ben', 22]]) { const sp = `sp_${who}1`;
    await put(`threads:${PID}:${sp}`, THREADS(who, conv)); await put(`views:${PID}:${sp}`, VIEWS(who)); await put(`variants:${PID}:${sp}`, SETS(who, OPEN)); await put(`sitechanges:example/demo:${sp}`, [{ id: 'c1' }]);
    await put(`board:bd_${who[0]}00000000001`, [{ id: 'r_aaaaaaaa1' }]); await put(`ref:bd_${who[0]}00000000001:r_aaaaaaaa1`, { id: 'r_aaaaaaaa1', kind: 'element', html: '<p>saved</p>' }); await put(`figma:cap_${who}`, { cap: `cap_${who}`, space: sp, url: OPEN });
    await put(`authsess:as_${who}${'0'.repeat(45)}`, { email: PEOPLE[who].email, userId: PEOPLE[who].userId, exp: T0 + DAY });
    if (db) { await as(ctx, who, 'memory/mine'); const mem = memoryWith({ db: ctx.db, store: ctx.store, person: PEOPLE[who].userId, space: sp });
      await mem.saveRecord(PID, recordOf({ action: 'variants', step: 'run', by: `p:${PEOPLE[who].userId}`, scope: { site: 'main--demo--example.aem.page', page: PID, path: '/attend' }, prefs: [`${who}: no sticky things on phones`], changes: [{ what: `${who}'s variant`, status: 'made', on: `variant:/attend/variants/${who}/a` }] }));
      await mem.saveRecord(PID, recordOf({ action: 'block', step: 'save', by: `p:${PEOPLE[who].userId}`, scope: { site: 'main--demo--example.aem.page', page: PID, block: 'cards' }, ref: { branch: `sl-block-cards-${who}`, pr: 'https://github.com/example/demo/pull/9', repo: 'example/demo' }, changes: [{ what: 'the cards block, revised', status: 'saved', on: 'block:cards', block: 'cards' }] }));
      await mem.notePage('main--demo--example.aem.page', { pid: PID, url: OPEN, name: 'Attend' }); await mem.saveSignals([{ id: `sg_${who}`, trait: 'border:less', block: 'cards', site: 'x', page: PID, polarity: 1, at: new Date(T0).toISOString() }]); }
    assert.equal((await as(ctx, who, 'suggest', { part: 'Hero', html: '<h1>Fly</h1>' })).body.suggest.length, 3); await ctx.usage.settled(); assert.notEqual((await as(ctx, who, 'reply', { threadId: 't_none', text: 'x' })).status, 429);
    assert.equal((await as(ctx, who, 'image', { hash: (who === 'ana' ? 'a' : 'b').repeat(32), data: png(1000, who === 'ana' ? 1 : 2) })).status, 200); assert.equal((await as(ctx, who, 'image', { hash: 'c'.repeat(32), data: png(1200, 3) })).status, 200); }
  // Ana's second browser, and one more session of hers
  await put(`threads:${PID}:sp_ana2`, [{ id: 't_ana2', kind: 'designer', entries: [], engine: { conv: 12, sub: 1, done: true } }]); await put(`authsess:as_ana2${'0'.repeat(44)}`, { email: 'ana@example.com', userId: 'U_ANA', exp: T0 + DAY });
  if (db) await as(ctx, 'ana', 'memory/mine', { space: 'sp_ana2' });
  return ctx; }
// everything the test can look at: every key of the store with its value, every row of every table
async function everything(ctx) { const keys = {}; for (const k of await ctx.store.list('')) keys[k] = JSON.stringify(await ctx.store.get(k)); const rows = {};
  if (ctx.db) for (const t of await tables(ctx.db)) rows[t] = ((await ctx.db.prepare(`SELECT * FROM ${t}`).all()).results || []).map((r) => JSON.stringify(r)); return { keys, rows }; }
const mentions = (all, words) => [...Object.entries(all.keys).filter(([k, v]) => words.some((w) => k.includes(w) || v.includes(w))).map(([k]) => `key ${k}`), ...Object.entries(all.rows).flatMap(([t, list]) => list.filter((r) => words.some((w) => r.includes(w))).map((r) => `${t}: ${r.slice(0, 120)}`))];
const ANA = ['U_ANA', 'sp_ana', 'ana@example.com', "ana's", 'bd_a0', 'cap_ana', '-ana', 'ana:']; const BEN = ['U_BEN', 'sp_ben', 'ben@example.com', 'bd_b0', 'cap_ben'];

// (a browser's space whose person deleted everything: the row that says its name is taken, with nobody and no time on it)
const NAME_TAKEN = /^spaces: \{"space":"sp_ana\d","owner":"-","at":null\}$/;
describe('everything of a person deleted', () => {
  test('nothing of theirs is left anywhere the test can look; the other person\'s is untouched; the answer says what was removed', async () => {
    const ctx = await world(); const before = await everything(ctx); assert.ok(mentions(before, ANA).length > 20 && mentions(before, BEN).length > 15, `${mentions(before, ANA).length} ${mentions(before, BEN).length}`); const benBefore = mentions(before, BEN);
    const cap0 = await usageStore({ db: ctx.db, store: ctx.store }).daySum(dayOf(T0));
    const r = await as(ctx, 'ana', 'memory/forget', { all: true, board: 'bd_a00000000001' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    const after = await everything(ctx); const who = await hashOwner('p:U_ANA', {});
    const left = mentions(after, ANA).filter((m) => !/^key img:c{32}$/.test(m) && !NAME_TAKEN.test(m)); assert.deepEqual(left, [], 'nothing of Ana is left');
    assert.equal(mentions(after, ANA).filter((m) => NAME_TAKEN.test(m)).length, 2, 'but that the names of her two browsers are taken, by nobody');
    assert.deepEqual(mentions(after, BEN), benBefore.filter((m) => true), 'everything of Ben is as it was'); for (const [k, v] of Object.entries(before.keys)) if (BEN.some((w) => k.includes(w))) assert.equal(after.keys[k], v, k);
    assert.ok(after.keys[`img:${'b'.repeat(32)}`] && after.keys[`img:${'c'.repeat(32)}`], 'an image Ben gave too stays'); assert.equal(after.keys[`img:${'a'.repeat(32)}`], undefined);
    const rm = r.body.removed; assert.deepEqual({ threads: rm.threads, versions: rm.versions, sets: rm.sets, board: rm.board, uploads: rm.uploads, captures: rm.captures, sessions: rm.sessions, conversations: rm.conversations, browsers: rm.browsers }, { threads: 2, versions: 1, sets: 1, board: 2, uploads: 1, captures: 1, sessions: 2, conversations: 2, browsers: 2 }); assert.match(r.body.kept.uploads, /^1 upload stays/, 'the image Ben gave too is not counted as removed: it is said to stay');
    assert.ok(rm.memory >= 5 && rm.usage >= 1 && rm.keys >= 7, JSON.stringify(rm)); assert.deepEqual(ctx.forgot.sort(), [11, 12]); assert.match(r.body.kept.site, /stays the site's/); assert.equal(r.body.more, undefined);
    // the totals the limits read are kept under a hash, so nothing is freed: the day's cap, the hour's requests, the week
    assert.equal(await usageStore({ db: ctx.db, store: ctx.store }).daySum(dayOf(T0)), cap0); assert.deepEqual((await ctx.db.prepare('SELECT who, calls FROM usage_kept').all()).results.map((x) => ({ ...x })), [{ who, calls: 1 }]);
    const mine = (await as(ctx, 'ana', 'usage/mine')).body; assert.equal(mine.week.calls, 1); assert.deepEqual(mine.week.byKind.map((k) => k.kind), ['before-delete']); assert.equal(mine.uploads.bytes, 0);
    ctx.at += 8 * DAY; await sweepRetention(ctx); assert.deepEqual((await ctx.db.prepare('SELECT * FROM usage_kept').all()).results, [], 'gone once the week is over'); });
  test('a delete does not free the hour\'s limit', async () => {
    const ctx = await world({ env: { SL_RATE_HOUR: '2' } }); assert.notEqual((await as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' })).status, 429);
    assert.equal((await as(ctx, 'ana', 'memory/forget', { all: true })).status, 200); const again = await as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' }); assert.equal(again.status, 429, 'her two requests of the hour still count'); assert.notEqual((await as(ctx, 'ben', 'reply', { threadId: 't_none', text: 'x' })).status, 429); });
  test('what they made the site\'s stays the site\'s', async () => {
    const ctx = await world(); await ctx.db.prepare('INSERT INTO site_items (site, id, kind, status, by, at, data) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('repo:example/demo', 'si_1', 'preference', null, 'p:U_ANA', new Date(T0).toISOString(), JSON.stringify({ id: 'si_1', kind: 'preference', says: 'no sticky things', by: { owner: 'p:U_ANA', name: 'Ana' } })).run();
    await as(ctx, 'ana', 'memory/forget', { all: true }); assert.equal((await ctx.db.prepare('SELECT COUNT(*) n FROM site_items').first()).n, 1); });
  test('many keys: a call deletes as many as its budget, says more, and the next goes on', async () => {
    const ctx = await world(); ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; const a = await forgetEverything(ctx, { board: 'bd_a00000000001', auth, budget: 3 }); assert.equal(a.more, true); assert.equal(a.removed.keys, 3); assert.equal(a.removed.sessions, 0, 'not signed out until all is gone');
    let last = a; for (let i = 0; i < 10 && last.more; i += 1) last = await forgetEverything(ctx, { board: 'bd_a00000000001', auth, budget: 3 }); assert.equal(last.more, undefined); assert.equal(last.removed.sessions, 2);
    assert.deepEqual(mentions(await everything(ctx), ANA).filter((m) => !/^key img:c{32}$/.test(m) && !NAME_TAKEN.test(m)), []); });
  test('without a database: the keys of their browser\'s space, their sessions and their use go; the other person\'s stay', async () => {
    const ctx = await world({ db: false }); const before = await everything(ctx); const r = await as(ctx, 'ana', 'memory/forget', { all: true, board: 'bd_a00000000001' }); assert.equal(r.status, 200); const after = await everything(ctx);
    assert.deepEqual(Object.keys(after.keys).filter((k) => /sp_ana1|bd_a0|U_ANA|as_ana/.test(k) && k !== 'space:sp_ana1'), []); assert.ok(after.keys['space:sp_ana1'] && !/me~|U_ANA|ana@/.test(JSON.stringify(after.keys['space:sp_ana1'])), 'the name of her browser stays taken, with nothing of who had it'); for (const [k, v] of Object.entries(before.keys)) if (BEN.some((w) => k.includes(w))) assert.equal(after.keys[k], v, k);
    assert.ok(after.keys[`threads:${PID}:sp_ana2`], 'a browser nobody can tie to her without a database stays'); assert.equal((await as(ctx, 'ana', 'usage/mine')).body.week.calls, 1, 'this week\'s total is kept under a hash'); });
  test('naming someone else\'s browser deletes nothing of theirs: a space is the person\'s who signed in on it first', async () => {
    const ctx = await world(); const before = await everything(ctx); const r = await as(ctx, 'ben', 'memory/forget', { all: true, space: 'sp_ana1' }); assert.equal(r.status, 200); const after = await everything(ctx);
    for (const [k, v] of Object.entries(before.keys)) if (/sp_ana|bd_a0|cap_ana|as_ana/.test(k)) assert.equal(after.keys[k], v, k); assert.equal(after.rows.records.filter((x) => x.includes('U_ANA')).length, before.rows.records.filter((x) => x.includes('U_ANA')).length);
    assert.deepEqual(Object.keys(after.keys).filter((k) => /sp_ben1/.test(k)), [], 'his own are gone'); assert.deepEqual((await as(ctx, 'ben', 'memory/written', { space: 'sp_ana1' })).body.sites, [], 'nor is what she wrote listed for him'); });
  test('nobody signed in has nothing to delete', async () => { const r = await quiet(() => signedIn({ method: 'POST', route: 'memory/forget', body: { url: OPEN, all: true, space: 'sp_x1234' }, query: {} }, ctxOf({}))); assert.equal(r.status, 401); });
  test('every session of a person ends, the others stay; a forwarding auth hands it on', async () => {
    const ctx = await world(); assert.equal(await endSessionsOf(ctx, PEOPLE.ben), 1); assert.deepEqual((await ctx.store.list('authsess:')).map((k) => k.slice(12, 15)).sort(), ['ana', 'ana']); assert.equal(await endSessionsOf(ctx, null), 0);
    assert.equal(await forwardedAuth({ otherwise: auth }).forget(ctx, PEOPLE.ana), 2); assert.equal(await forwardedAuth().forget(ctx, PEOPLE.ana), 0); });
  test('a person of a named IMS environment (realm) has no session of this sign-in: none ends, and the store is not read; a realm that is there but empty, 0 or false is no "none"', async () => {
    const session = () => ({ [`authsess:as_${'a'.repeat(48)}`]: { email: 'ana@example.com', userId: 'U_ANA', exp: T0 + DAY } }); const ctx = ctxOf({ seed: session() }); const read = [];
    for (const f of ['list', 'get']) { const was = ctx.store[f]; ctx.store[f] = async (k) => { read.push(`${f} ${k}`); return was(k); }; }
    for (const realm of ['stage', 'production', '', 0, false]) assert.equal(await endSessionsOf(ctx, { ...PEOPLE.ana, via: 'forwarded', realm }), 0, JSON.stringify(realm)); assert.deepEqual(read, []);
    for (const realm of [undefined, null]) assert.equal(await endSessionsOf(ctxOf({ seed: session() }), { ...PEOPLE.ana, via: 'forwarded', realm }), 1, `${realm}: without a realm, the same id is the same person, as before`); });
  test('one email address and IMS user id at two IMS environments, one named by its realm: a delete of everything of one leaves the other\'s records, use and sessions as they were, both ways', async () => {
    const cy = { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded' }; const twins = { cy, stage: { ...cy, realm: 'stage' } }; const sid = `authsess:as_${'c'.repeat(48)}`;
    const h = createHandler({ auth: { ...auth, user: async (ctx, req) => twins[req.body?.who] || null } });
    for (const db of [true, false]) for (const [gone, kept] of [['stage', 'cy'], ['cy', 'stage']]) { const at = `db: ${db}, ${gone} deletes`; const dir = db ? null : await mkdtemp(path.join(os.tmpdir(), 'sl-realm-'));
      try { const ctx = ctxOf({ db, llm: stubLlm() }); if (dir) ctx.store = fileStore(dir, { clock: ctx.clock }); // (without a database, the Node host's files: a key's ':' is '_' in their names)
        const ask = (who, route, body = {}) => quiet(() => h({ method: 'POST', route, body: { url: OPEN, who, space: `sp_${who}1`, ...body }, query: {} }, ctx));
        const memOf = (who) => { ctx.user = twins[who]; ctx.space = `sp_${who}1`; ctx.memory = null; return memoryFor(ctx); };
        await ctx.store.put(sid, { email: cy.email, name: 'Cy', first: 'Cy', userId: cy.userId, exp: T0 + DAY }); // (a session of the sign-in's own, whose people have no realm)
        for (const who of ['cy', 'stage']) { assert.equal((await ask(who, 'suggest', { part: 'Hero', html: '<h1>Fly</h1>' })).body.suggest.length, 3, at); await ctx.usage.settled();
          const mem = memOf(who); await mem.ready; await mem.saveAccess('example/demo', true); await mem.saveSignals([{ id: `sg_${who}`, trait: 'border:less', block: 'cards', site: 'x', page: PID, polarity: 1, at: new Date(T0).toISOString() }]);
          if (db) await mem.saveRecord(PID, recordOf({ action: 'variants', step: 'run', by: mem.owner, scope: { site: 'example.com', page: PID, path: '/attend' }, changes: [{ what: `${who}'s variant`, status: 'made', on: `variant:/attend/variants/${who}/a` }] })); }
        const own = async (who) => { const mem = memOf(who); const got = { access: await mem.access('example/demo'), taste: await mem.tasteSignals() };
          return { ...got, use: (await ask(who, 'usage/mine')).body, ...(db ? { mine: (await ask(who, 'memory/mine')).body } : {}) }; };
        const before = await own(kept); const sessions = await ctx.store.list('authsess:'); assert.equal(sessions.length, 1, at); if (db) assert.equal(before.mine.records.length, 1, at);
        const r = await ask(gone, 'memory/forget', { all: true }); assert.equal(r.status, 200, at);
        assert.deepEqual(await own(kept), before, `${at}: the other's are as they were`);
        assert.deepEqual([r.body.removed.sessions, await ctx.store.list('authsess:')], gone === 'cy' ? [1, []] : [0, sessions], `${at}: only the person without a realm has the sign-in's session`);
        const left = await own(gone); assert.deepEqual([left.access, left.taste, left.use.week.byKind.map((k) => k.kind)], [null, [], ['before-delete']], `${at}: theirs are gone`); if (db) assert.deepEqual(left.mine.records, [], at); }
      finally { if (dir) await rm(dir, { recursive: true, force: true }); } } });
  test('the Node host\'s files, without a database: a person with a realm and one without whose id is that person\'s name with a _ for its colons share what is kept under a person\'s name (access, taste, model use, the uploads\' account), never a personal reach\'s site data, which is under each one\'s own id', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-realm-files-'));
    try { const twins = { stage: { email: 'cy@example.com', name: 'Cy', userId: 'u1', via: 'forwarded', realm: 'stage' }, plain: { email: 'cy@example.com', name: 'Cy', userId: 'realm_stage_u1', via: 'forwarded' } };
      const ctx = ctxOf({ db: false, llm: stubLlm() }); const files = fileStore(dir, { clock: ctx.clock }); ctx.store = files; const memOf = (who) => memoryWith({ store: files, person: personOf(twins[who]) });
      const h = createHandler({ auth: { ...auth, user: async (c, req) => twins[req.body?.who] || null } });
      const ask = (who, route, body = {}, method = 'POST') => quiet(() => h({ method, route, body: { url: OPEN, who, ...body }, query: {} }, ctx));
      // the person with the realm: a model call, an upload, their access as checked and taste, a comment in no browser space and one in a space the overlay did not make
      assert.equal((await ask('stage', 'suggest', { part: 'Hero', html: '<h1>Fly</h1>' })).body.suggest.length, 3); await ctx.usage.settled();
      assert.equal((await ask('stage', 'image', { hash: 'a'.repeat(32), data: png(1000) })).status, 200);
      await memOf('stage').saveAccess('example/demo', true); await memOf('stage').saveSignals([{ id: 'sg_stage', trait: 'border:less', block: 'cards', site: 'x', page: PID, polarity: 1, at: new Date(T0).toISOString() }]);
      for (const space of ['', 'team-review']) assert.equal((await ask('stage', 'threads', { space, selector: 'h1', text: 'stage' })).status, 200);
      // the one without: what is kept under a person's name is the same files, and so is theirs too
      const use = (await ask('plain', 'usage/mine')).body; assert.deepEqual([use.week.calls, use.uploads.bytes], [1, 1000], 'model use and the uploads\' account');
      assert.equal((await memOf('plain').access('example/demo'))?.push, true); assert.deepEqual((await memOf('plain').tasteSignals()).map((s) => s.id), ['sg_stage']);
      // a personal reach's site data is under each one's own id (me~…): never the other's file
      for (const space of ['', 'team-review']) { assert.deepEqual((await ask('plain', 'threads', { space }, 'GET')).body.threads, [], space || 'no space');
        assert.equal((await ask('plain', 'threads', { space, selector: 'h1', text: 'plain' })).status, 200); assert.deepEqual((await ask('stage', 'threads', { space }, 'GET')).body.threads.map((t) => t.entries[0].text), ['stage'], space || 'no space'); }
      const theirs = async (who, space) => `threads_${PID}${space ? `_${space}` : ''}_${await personalId(personOf(twins[who]))}`;
      assert.deepEqual((await files.list('threads:')).sort(), (await Promise.all(['stage', 'plain'].flatMap((who) => ['', 'team-review'].map((space) => theirs(who, space))))).sort()); }
    finally { await rm(dir, { recursive: true, force: true }); } });
});

// ---------- a key is a person's by the browser's space it was written in (sp_…), or by their own id ----------
// Names a request's space can be given that are also the last part of other keys: the page's id, the word a shared record ends in, a
// block's name, a day, a hash, a name from an address
const DAY0 = dayOf(T0); const HEX = '0123456789abcdef01234567'; const WORDS = [PID, 'shared', 'cards', DAY0, HEX, 'team-room'];
// what is not one person's: the page's shared threads, versions and sets, a shared variant's record, a block's code and pages, the day's
// totals, the count of wrong passcodes, another person's browser, what a named space keeps, its Figma file and a capture made in it
const NOT_OWN = (word) => ({ [`threads:${PID}`]: [{ id: 't_all1', kind: 'designer', entries: [{ id: 'e1', author: 'stardust', text: 'A new page', newPage: { path: '/new-ana', written: { site: 'example/demo', url: 'https://main--demo--example.aem.page/new-ana', branch: 'sl-new-ana', via: 'browser', at: '2026-12-16T12:00:00.000Z' } } }] }],
  [`views:${PID}`]: VIEWS('ana'), [`variants-shared:${PID}`]: SETS('ana', OPEN), 'variantof:example/demo/attend/variants/ana/a::shared': { page: OPEN }, 'blockcode:example/demo:cards': { js: 'x' }, 'blockpages:example/demo:cards': ['/attend'],
  [`usage:day:${DAY0}`]: { calls: 9, cost: 4.5 }, [`usage:own:p:U_ANA:${DAY0}`]: { calls: 4, cost: 2 }, [`attempts:passcode:${HEX}`]: [T0], [`threads:${PID}:sp_ana1`]: THREADS('ana', 31), [`threads:${PID}:team-room`]: THREADS('ana', 32),
  [`figma-file:${word}`]: { key: 'k1', name: 'A file' }, 'figma:cap_room1': { cap: 'cap_room1', space: word, url: OPEN } });
const lossyName = (k) => k.replace(/[:/]/g, '_');

describe('everything of a person deleted is only what was written in their browsers\' spaces or under their own id', () => {
  for (const db of [true, false]) test(`a request's space named as the last part of other keys is no browser's space: every key that is not theirs stays, and none is listed as written by them (${db ? 'with' : 'without'} a database)`, async () => {
    for (const word of WORDS) { const ctx = ctxOf({ db }); for (const [k, v] of Object.entries(NOT_OWN(word))) await ctx.store.put(k, v); const before = await everything(ctx);
      await as(ctx, 'ben', 'memory/mine', { space: word }); // (with a database, the name is his from here on)
      assert.deepEqual((await as(ctx, 'ben', 'memory/written', { space: word })).body.sites, [], `${word}: written`);
      const r = await as(ctx, 'ben', 'memory/forget', { all: true, space: word }); assert.equal(r.status, 200, JSON.stringify(r.body)); const after = await everything(ctx);
      for (const [k, v] of Object.entries(before.keys)) assert.equal(after.keys[k], v, `${word}: ${k}`);
      const rm = r.body.removed; assert.deepEqual({ threads: rm.threads, versions: rm.versions, sets: rm.sets, captures: rm.captures }, { threads: 0, versions: 0, sets: 0, captures: 0 }, word); } });
  for (const db of [true, false]) test(`what their browser's space keeps goes, and every key that ends in their own id; a key of a family never written in a browser's space stays, though it ends in their space (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = ctxOf({ db }); const me = await personalId('U_BEN'); const sp = 'sp_ben1';
    const own = [`threads:${PID}:${sp}`, `views:${PID}:${sp}`, `variants:${PID}:${sp}`, `variantsdata:${PID}:${sp}`, `variantof:example/demo/attend/variants/ben/a:${sp}`, `fixes:${PID}:${sp}`, `probes:${PID}:${sp}`, `removed:${PID}:${sp}`, `sitechanges:example/demo:${sp}`,
      `decisions:${PID}:${sp}`, `findings:${PID}:${sp}`, `intents:${PID}:${sp}`, `records:main--demo--example.aem.page:${sp}`, `sitepages:main--demo--example.aem.page:${sp}`, `figma-file:${sp}`, 'figma:cap_ben1',
      `threads:${PID}:${me}`, `threads:${PID}:team-room:${me}`, `views:${PID}:${me}`, `blockcode:example/demo:cards:${me}`, `variants-shared:${PID}:${me}`];
    const stay = [`blockcode:example/demo:${sp}`, `blockpages:example/demo:${sp}`, `variants-shared:${sp}`, `attempts:passcode:${sp}`, `usage:own:p:U_ANA:${sp}`, `threads:${PID}`, `threads:${PID}:sp_ana1`, `threads:${PID}:${await personalId('U_ANA')}`, 'figma:cap_ana1'];
    for (const k of [...own, ...stay]) await ctx.store.put(k, k.startsWith('figma:') ? { cap: k.slice(6), space: k.endsWith('ben1') ? sp : 'sp_ana1', url: OPEN } : [{ id: 'x' }]);
    const r = await as(ctx, 'ben', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); const left = await ctx.store.list('');
    for (const k of stay) assert.ok(left.includes(k), `stays: ${k}`); for (const k of own) assert.ok(!left.includes(k), `goes: ${k}`);
    const rm = r.body.removed; assert.deepEqual({ threads: rm.threads, versions: rm.versions, sets: rm.sets, captures: rm.captures }, { threads: 3, versions: 2, sets: 1, captures: 1 }); });
  test('on a host whose files name keys without their separators: by how a name starts and ends', async () => {
    const me = await personalId('U_BEN'); const always = ['blockcode:example/demo:cards', `usage:day:${DAY0}`, `usage:own:p:U_ANA:${DAY0}`, 'figma-file:cards', 'blockcode:example/demo:sp_ben1', 'variants-shared:sp_ben1', `threads:${PID}`, `threads:${PID}:sp_ana1`, `threads:${PID}:team-room`];
    const spaced = [`threads:${PID}:sp_ben1`, 'variantof:example/demo/attend/variants/ben/a:sp_ben1', 'figma-file:sp_ben1']; const mine = [`views:${PID}:${me}`, `blockcode:example/demo:cards:${me}`];
    for (const space of ['cards', DAY0, 'team-room', 'sp_ben1']) { const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-own-')); const ctx = { ...ctxOf({ db: false }), store: { ...fileStore(dir) } }; ctx.user = PEOPLE.ben; ctx.space = space;
      try { for (const k of [...always, ...spaced, ...mine]) await ctx.store.put(k, [1]); await quiet(() => forgetEverything(ctx, {}));
        assert.deepEqual((await ctx.store.list('')).sort(), [...always, ...(space === 'sp_ben1' ? [] : spaced)].map(lossyName).sort(), space); }
      finally { await rm(dir, { recursive: true, force: true }); } } });
  for (const db of [true, false]) test(`one site's content dropped at once keeps to the same keys (${db ? 'with' : 'without'} a database)`, async () => {
    const me = await personalId('U_BEN'); const stay = ['blockcode:example/vault:cards', 'variantof:example/vault/attend/v/a::shared', `threads:${WALLED_PID}:team-room`, 'blockcode:example/vault:sp_ben1', `threads:${WALLED_PID}`, `threads:${WALLED_PID}:sp_ana1`];
    for (const word of ['cards', 'shared', 'team-room', 'sp_ben1']) { const ctx = ctxOf({ db }); for (const k of [...stay, `threads:${WALLED_PID}:sp_ben1`, `views:${WALLED_PID}:${me}`]) await ctx.store.put(k, [{ id: 'x' }]);
      if (db) await as(ctx, 'ben', 'memory/mine', { space: word }); ctx.user = PEOPLE.ben; ctx.space = word; const r = await quiet(() => dropSiteContent(ctx, { url: WALLED })); const left = await ctx.store.list('');
      for (const k of stay) assert.ok(left.includes(k), `${word}: ${k}`); assert.equal(left.includes(`threads:${WALLED_PID}:sp_ben1`), word !== 'sp_ben1', word); assert.ok(!left.includes(`views:${WALLED_PID}:${me}`), word); assert.equal(r.keys, word === 'sp_ben1' ? 2 : 1, word); } });
  // a board's id is one a client makes at random (the extension's: bd_ and 12 hex; a browser's space of the overlay's) or the person's own id
  for (const db of [true, false]) test(`a board named by a plain word is nobody's own: it stays, whether the word is the request's space or its board; a board with an id a client makes goes (${db ? 'with' : 'without'} a database)`, async () => {
    const me = await personalId('U_BEN'); const hers = await personalId('U_ANA'); const BD = 'bd_0123456789ab'; const plain = ['board:shared', 'ref:shared:r_aaaaaaaa1', 'board:team-room', 'ref:team-room:r_aaaaaaaa1', `board:${hers}`];
    for (const [space, board] of [['shared', null], ['team-room', null], ['sp_ben1', 'shared'], ['sp_ben1', 'team-room'], ['sp_ben1', hers], ['sp_ben1', BD]]) { const ctx = ctxOf({ db });
      for (const k of [...plain, `board:${BD}`, `ref:${BD}:r_aaaaaaaa1`, 'board:sp_ben1', 'ref:sp_ben1:r_aaaaaaaa1', `board:${me}`]) await ctx.store.put(k, [{ id: 'r_aaaaaaaa1' }]);
      const r = await as(ctx, 'ben', 'memory/forget', { all: true, space, ...(board ? { board } : {}) }); assert.equal(r.status, 200, JSON.stringify(r.body)); const left = await ctx.store.list('');
      for (const k of plain) assert.ok(left.includes(k), `${space} ${board}: ${k}`); assert.ok(!left.includes(`board:${me}`), 'the board under their own id goes');
      assert.equal(left.includes('board:sp_ben1') || left.includes('ref:sp_ben1:r_aaaaaaaa1'), space !== 'sp_ben1', `${space}: their browser's board`);
      assert.equal(left.includes(`board:${BD}`) || left.includes(`ref:${BD}:r_aaaaaaaa1`), board !== BD, `${board}: the board the request names`); }
    if (db) return; const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-board-')); const ctx = { ...ctxOf({ db: false }), store: { ...fileStore(dir) } }; ctx.user = PEOPLE.ben; ctx.space = 'shared'; // (and by the names of a host's files)
    try { for (const k of ['board:shared', 'ref:shared:r_aaaaaaaa1', `board:${BD}`]) await ctx.store.put(k, [1]); await quiet(() => forgetEverything(ctx, { board: 'team-room' })); assert.deepEqual((await ctx.store.list('')).sort(), [`board_${BD}`, 'board_shared', 'ref_shared_r_aaaaaaaa1']);
      await quiet(() => forgetEverything(ctx, { board: BD })); assert.deepEqual((await ctx.store.list('')).sort(), ['board_shared', 'ref_shared_r_aaaaaaaa1']); }
    finally { await rm(dir, { recursive: true, force: true }); } });
  for (const db of [true, false]) test(`the answer says that what is kept under a space named in an address stays, when the request's space or one of theirs is so named (${db ? 'with' : 'without'} a database)`, async () => {
    const named = await as(ctxOf({ db }), 'ben', 'memory/forget', { all: true, space: 'team-room' }); assert.match(named.body.kept.named, /named in an address stays/); assert.match(named.body.kept.site, /stays the site's/);
    const own = await as(ctxOf({ db }), 'ben', 'memory/forget', { all: true }); assert.equal(own.body.kept.named, undefined, 'not said from a browser\'s own space'); assert.match(own.body.kept.site, /stays the site's/);
    if (db) { const ctx = ctxOf({ db }); await as(ctx, 'ben', 'memory/mine', { space: 'team-room' }); assert.match((await as(ctx, 'ben', 'memory/forget', { all: true })).body.kept.named, /named in an address stays/, 'a named space of theirs, asked from another browser'); } });
  for (const db of [true, false]) test(`a usage read kept in their browser's space goes (the space is the part before its device); the page's own, another browser's and a named space's stay (${db ? 'with' : 'without'} a database)`, async () => {
    const mine = [`optelread:${PID}:sp_ben1:mobile`, `optelread:${PID}:sp_ben1:desktop`]; const stay = [`optelread:${PID}:mobile`, `optelread:${PID}:sp_ana1:mobile`, `optelread:${PID}:team-room:desktop`];
    for (const space of ['sp_ben1', 'team-room', 'mobile']) { const ctx = ctxOf({ db }); for (const k of [...mine, ...stay]) await ctx.store.put(k, { at: 1 }); const r = await as(ctx, 'ben', 'memory/forget', { all: true, space }); assert.equal(r.status, 200, JSON.stringify(r.body)); const left = await ctx.store.list('');
      for (const k of stay) assert.ok(left.includes(k), `${space}: ${k}`); for (const k of mine) assert.equal(left.includes(k), space !== 'sp_ben1', `${space}: ${k}`); }
    // one site's content dropped at once: the same
    const ctx = ctxOf({ db }); for (const k of [`optelread:${WALLED_PID}:sp_ben1:mobile`, `optelread:${PID}:sp_ben1:mobile`, `optelread:${WALLED_PID}:sp_ana1:mobile`, `optelread:${WALLED_PID}:desktop`]) await ctx.store.put(k, { at: 1 });
    if (db) await as(ctx, 'ben', 'memory/mine'); ctx.user = PEOPLE.ben; ctx.space = 'sp_ben1'; assert.equal((await quiet(() => dropSiteContent(ctx, { url: WALLED }))).keys, 1);
    assert.deepEqual((await ctx.store.list('')).filter((k) => k.startsWith('optelread:')).sort(), [`optelread:${PID}:sp_ben1:mobile`, `optelread:${WALLED_PID}:desktop`, `optelread:${WALLED_PID}:sp_ana1:mobile`].sort());
    if (db) return; const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-read-')); const files = { ...ctxOf({ db: false }), store: { ...fileStore(dir) } }; files.user = PEOPLE.ben; files.space = 'sp_ben1'; // (and by the names of a host's files)
    try { for (const k of [...mine, ...stay]) await files.store.put(k, [1]); await quiet(() => forgetEverything(files, {})); assert.deepEqual((await files.store.list('')).sort(), stay.map(lossyName).sort()); }
    finally { await rm(dir, { recursive: true, force: true }); } });
});

// Where there are people a browser's space is the person's who first used it; anyone else who names it is given a space of their own
// behind the name, which ends in their own id (site-access.mjs spaceFor). What a person deletes follows that: Ana is the first in her
// browser, Ben comes second in it.
describe('everything of a person deleted, where a browser\'s space is someone else\'s or has a name from an address', () => {
  const idOf = (who) => personalId(personOf(PEOPLE[who])); const whole = (ctx) => unscoped(ctx.store); // (the store itself, not the last request's view of it)
  const both = async (ctx, space) => { for (const who of ['ana', 'ben']) { const r = await as(ctx, who, 'threads', { selector: 'main h1', text: `${who} wrote this`, space }); assert.equal(r.status, 200, JSON.stringify(r.body)); } };
  // what each keeps beside their threads: a usage read, captures (one made from another browser of hers), a browser's Figma file
  const kept = async (reach) => { const ana = await idOf('ana'); const ben = await idOf('ben'); const tail = (me) => (reach === 'no' ? `:${me}` : '');
    return { ben, hers: { [`optelread:${PID}:sp_ana1:mobile${tail(ana)}`]: { at: 1 }, 'figma:cana00001': { cap: 'cana00001', space: 'sp_ana1' }, 'figma-file:sp_ana1': { file: 'F1' } },
      his: { [`optelread:${PID}:sp_ana1:${ben}:mobile${tail(ben)}`]: { at: 1 }, 'figma:cben00001': { cap: 'cben00001', space: `sp_ana1:${ben}` }, 'figma:cben00002': { cap: 'cben00002', space: `sp_ana2:${ben}` }, [`figma-file:sp_ana1:${ben}`]: { file: 'F2' } } }; };
  for (const db of [true, false]) for (const reach of ['yes', 'no']) { const name = `${reach === 'yes' ? 'in a shared reach' : 'in a personal reach'}, ${db ? 'with' : 'without'} a database`;
    test(`what a second person kept behind its name goes with them, a usage read and their captures too; what the space's own person kept stays, and the answer names nothing left (${name})`, async () => {
      const ctx = ctxOf({ db, env: { SL_TEST_ACCESS: reach } }); await both(ctx, 'sp_ana1'); const { ben, hers, his } = await kept(reach); for (const [k, v] of Object.entries({ ...hers, ...his })) await whole(ctx).put(k, v);
      const r = await as(ctx, 'ben', 'memory/forget', { all: true, space: 'sp_ana1' }); assert.equal(r.status, 200, JSON.stringify(r.body)); const left = await whole(ctx).list('');
      for (const k of Object.keys(his)) assert.ok(!left.includes(k), `his goes: ${k}`); for (const k of Object.keys(hers)) assert.ok(left.includes(k), `hers stays: ${k}`);
      assert.equal(r.body.removed.captures, 2); assert.ok(!left.some((k) => k.startsWith(`threads:${PID}:sp_ana1:${ben}`)), 'his thread behind her name goes');
      assert.ok(JSON.stringify(await whole(ctx).get(`threads:${PID}:sp_ana1`)).includes('ana wrote this'), 'her thread stays'); assert.equal(r.body.kept.named, undefined);
    });
    test(`the space's own person's delete takes what they kept there and nothing a second person kept behind its name (${name})`, async () => {
      const ctx = ctxOf({ db, env: { SL_TEST_ACCESS: reach } }); await both(ctx, 'sp_ana1'); const { ben, hers, his } = await kept(reach); for (const [k, v] of Object.entries({ ...hers, ...his })) await whole(ctx).put(k, v);
      const r = await as(ctx, 'ana', 'memory/forget', { all: true, space: 'sp_ana1' }); assert.equal(r.status, 200, JSON.stringify(r.body)); const left = await whole(ctx).list('');
      for (const k of Object.keys(hers)) assert.ok(!left.includes(k), `hers goes: ${k}`); for (const k of Object.keys(his)) assert.ok(left.includes(k), `his stays: ${k}`);
      assert.ok(!left.includes(`threads:${PID}:sp_ana1`), 'her thread goes'); assert.ok(left.some((k) => k.startsWith(`threads:${PID}:sp_ana1:${ben}`)), 'his thread behind her name stays'); assert.equal(r.body.kept.named, undefined);
    }); }
  for (const db of [true, false]) test(`a space with a name from an address, in a shared reach: a second person's own behind the name goes with them; what its first person kept under the name stays, the answer says so, and the name stays taken: nobody who names it afterwards reads it (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = ctxOf({ db, env: { SL_TEST_ACCESS: 'yes' } }); await both(ctx, 'team-desk'); const ben = await idOf('ben');
    const b = await as(ctx, 'ben', 'memory/forget', { all: true, space: 'team-desk' }); assert.equal(b.status, 200, JSON.stringify(b.body)); assert.equal(b.body.kept.named, undefined, 'nothing of his is left under the name');
    let left = await whole(ctx).list(''); assert.ok(!left.some((k) => k.startsWith(`threads:${PID}:team-desk:${ben}`)), 'his own behind the name goes'); assert.ok(left.includes(`threads:${PID}:team-desk`));
    const a = await as(ctx, 'ana', 'memory/forget', { all: true, space: 'team-desk' }); assert.equal(a.status, 200, JSON.stringify(a.body)); assert.match(a.body.kept.named, /named in an address stays/); assert.doesNotMatch(a.body.kept.named, /shares/);
    left = await whole(ctx).list(''); assert.ok(left.includes(`threads:${PID}:team-desk`), 'what the name keeps stays');
    for (const who of ['ben', 'ana']) { const p = await as(ctx, who, 'threads', { space: 'team-desk' }, 'GET'); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.deepEqual(p.body.threads, [], `${who} reads nothing of it`); }
  });
  test('by the names of a host\'s files: what a person kept behind someone else\'s space goes with them, a usage read too; the space\'s own person\'s stays', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-behind-')); const files = { ...ctxOf({ db: false }), store: { ...fileStore(dir) } }; const ben = await idOf('ben'); files.user = PEOPLE.ben; files.space = `sp_ana1:${ben}`;
    const mine = [`optelread:${PID}:sp_ana1:${ben}:mobile`, `threads:${PID}:sp_ana1:${ben}`, `figma-file:sp_ana1:${ben}`]; const stay = [`optelread:${PID}:sp_ana1:mobile`, `threads:${PID}:sp_ana1`, 'figma-file:sp_ana1'];
    try { for (const k of [...mine, ...stay]) await files.store.put(k, [1]); await quiet(() => forgetEverything(files, {})); assert.deepEqual((await files.store.list('')).sort(), stay.map(lossyName).sort()); }
    finally { await rm(dir, { recursive: true, force: true }); } });
});

describe('one site\'s content of one person, dropped at once', () => {
  test('their threads, versions and sets of that site go, in every browser of theirs and on every host of the site; their other sites, their memory and other people stay', async () => {
    const ctx = ctxOf({}); const put = (k) => ctx.store.put(k, [{ id: 'x' }]); await as(ctx, 'ana', 'memory/mine'); await as(ctx, 'ana', 'memory/mine', { space: 'sp_ana2' }); await as(ctx, 'ben', 'memory/mine');
    const vault = ['threads:u_main_vault_example_aem_page_attend:sp_ana1', 'views:u_main_vault_example_aem_page_attend:sp_ana1', 'variants:u_sl_x_vault_example_aem_live_pricing:sp_ana2', 'variantsdata:u_main_vault_example_preview_aem_new_:sp_ana1', 'sitechanges:example/vault:sp_ana1', 'variantof:example/vault/attend/v/a:sp_ana2'];
    const kept = [`threads:${PID}:sp_ana1`, 'threads:u_main_vault2_example_aem_page_attend:sp_ana1', 'decisions:u_main_vault_example_aem_page_attend:sp_ana1', 'records:main--vault--example.aem.page:sp_ana1', 'threads:u_main_vault_example_aem_page_attend:sp_ben1', 'blockusage2:example/vault', 'board:sp_ana1'];
    for (const k of [...vault, ...kept]) await put(k);
    const r = await dropSiteContent(ctx, { url: WALLED, person: 'U_ANA' }); assert.equal(r.keys, vault.length); const left = await ctx.store.list(''); for (const k of vault) assert.ok(!left.includes(k), k); for (const k of kept) assert.ok(left.includes(k), k);
    assert.deepEqual(await dropSiteContent(ctx, { url: WALLED, person: 'U_NOBODY' }), { keys: 0 }); assert.equal((await dropSiteContent({ store: { get: async () => null, put: async () => {} } }, { url: WALLED, person: 'U_ANA' })).unsupported, true); });
  test('on a host whose files name keys without their separators', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-drop-')); const ctx = { ...ctxOf({}), store: { ...fileStore(dir) } }; ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1';
    try { for (const k of ['threads:u_main_vault_example_aem_page_attend:sp_ana1', 'sitechanges:example/vault:sp_ana1', `threads:${PID}:sp_ana1`, 'threads:u_main_vault_example_aem_page_attend:sp_ben1', 'decisions:u_main_vault_example_aem_page_attend:sp_ana1']) await ctx.store.put(k, [1]);
      assert.equal((await dropSiteContent(ctx, { url: WALLED })).keys, 2); assert.deepEqual((await ctx.store.list('')).sort(), ['decisions_u_main_vault_example_aem_page_attend_sp_ana1', 'threads_u_main_demo_example_aem_page_attend_sp_ana1', 'threads_u_main_vault_example_aem_page_attend_sp_ben1']); }
    finally { await rm(dir, { recursive: true, force: true }); } });
});

describe('what a person wrote to sites through Stardust', () => {
  test('per site: the drafts and pages saved to its content, the branches and pull requests in its code; nothing of anyone else', async () => {
    const ctx = await world(); const r = (await as(ctx, 'ana', 'memory/written')).body; assert.deepEqual(r.sites.map((s) => s.site), ['example/demo']); const s = r.sites[0];
    assert.deepEqual(s.documents.map((d) => [d.path, d.kind, d.via || '']).sort(), [['/attend/variants/ana/a', 'variant', 'browser'], ['/new-ana', 'new-page', 'browser'], ['/warmer-ana/attend', 'version', '']]);
    assert.equal(s.documents.find((d) => d.kind === 'version').url, 'https://sl-warmer-ana--demo--example.aem.page/warmer-ana/attend');
    assert.deepEqual(s.branches.map((b) => [b.branch, b.kind, b.pr || '']).sort(), [['sl-ana-set', 'variants', 'https://github.com/example/demo/pull/7'], ['sl-block-cards-ana', 'block', 'https://github.com/example/demo/pull/9'], ['sl-new-ana', 'new-page', ''], ['sl-warmer-ana', 'version', '']]);
    assert.ok(!JSON.stringify(r).includes('ben')); ctx.user = PEOPLE.ben; ctx.space = 'sp_ben1'; assert.equal((await writtenBy(ctx)).sites[0].branches.length, 4);
    assert.deepEqual((await as(ctx, 'ana', 'memory/written', { space: 'sp_nothing1' })).body.sites[0].documents.length, 3, 'from every browser of theirs'); await as(ctx, 'ana', 'memory/forget', { all: true }); assert.deepEqual((await as(ctx, 'ana', 'memory/written')).body.sites, []); });
});

describe('the engine\'s conversations of a person, deleted', () => {
  test('a conversation\'s rows go from the engine\'s own tables, another\'s stay; one still running is left to be asked for again', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-engine-')); const { storage, database } = await nodeStore(path.join(dir, 'engine.sqlite'));
    const engine = await quiet(() => createEngine({ storage, database, env: { ANTHROPIC_API_KEY: 'sk-test-not-used' }, host: {} }));
    try { const row = async (table, cols, vals) => database.run(`INSERT INTO ${table} (${cols}) VALUES (${vals.map(() => '?').join(', ')})`, ...vals);
      const conv = async (id, status = 'terminal') => { for (const [rid, type] of [[id, 'conversation'], [id + 1, 'entry'], [id + 2, 'task'], [id + 3, 'submission'], [id + 4, 'document'], [id + 5, 'document']]) await row('record_ids', 'id, record_type', [rid, type]);
        await row('conversations', 'id, record', [id, '{}']); await row('entries', 'id, conversation_id, commit_seq, record', [id + 1, id, 1, '{"kind":"pi.user"}']); await row('tasks', 'id, conversation_id, kind, status, abort_requested, background, record', [id + 2, id, 'turn', status, 0, 0, '{}']);
        await row('submissions', 'id, conversation_id, status, record', [id + 3, id, 'done', '{}']); await row('documents', 'id, kind, family, key_value, scope_kind, owner_id, created_at, record', [id + 4, 'stardust.page', 0, 'k', 'conversation', id, 1, '{}']);
        await row('documents', 'id, kind, family, key_value, scope_kind, owner_id, created_at, record', [id + 5, 'pi.task', 0, 'k', 'task', id + 2, 1, '{}']); await row('document_revisions', 'document_id, seq, kind, version, content', [id + 4, 1, 'base', 1, '{"url":"https://private.example/"}']); };
      await conv(9000); await conv(9100); await conv(9200, 'running'); const count = async (t, where = '1 = 1') => (await database.get(`SELECT COUNT(*) n FROM ${t} WHERE ${where}`)).n;
      const r = await quiet(() => engine.forget([9000, 9200, 4242])); assert.deepEqual(r, { removed: 1, waiting: [9200] });
      for (const [t, where] of [['conversations', 'id = 9000'], ['entries', 'conversation_id = 9000'], ['tasks', 'conversation_id = 9000'], ['submissions', 'conversation_id = 9000'], ['documents', 'owner_id IN (9000, 9002)'], ['document_revisions', 'document_id = 9004'], ['record_ids', 'id BETWEEN 9000 AND 9005']]) assert.equal(await count(t, where), 0, t);
      assert.equal(await count('conversations'), 2); assert.equal(await count('entries', 'conversation_id = 9100'), 1); assert.equal(await count('documents', 'owner_id IN (9100, 9102)'), 2); assert.equal(await count('record_ids', 'id BETWEEN 9100 AND 9105'), 6);
      assert.deepEqual(await engine.tools(9000), [], 'the engine no longer knows it'); assert.deepEqual(await engine.forget([]), { removed: 0, waiting: [] }); }
    finally { await engine.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); } });
  test('an engine that cannot delete yet (a Durable Object on the code from before): the conversations wait in the store and go when the engine next starts', async () => {
    const older = { forget: async () => { throw new TypeError('The RPC receiver does not implement the method "forget".'); } }; const proxy = engineProxy({ SL_ENGINE_DO: { getByName: () => older } }); assert.deepEqual(await proxy.forget([5]), { removed: 0, queued: true });
    const ctx = await world(); ctx.engine = proxy; const r = await as(ctx, 'ana', 'memory/forget', { all: true }); assert.equal(r.body.removed.conversations, 0); assert.deepEqual((await ctx.store.get(FORGET_KEY)).sort(), [11, 12]);
    const done = []; assert.equal(await forgetQueued(ctx.store, { forget: async (ids) => { done.push(...ids); return { removed: 1, waiting: [12] }; } }), 1); assert.deepEqual(await ctx.store.get(FORGET_KEY), [12]);
    assert.equal(await forgetQueued(ctx.store, { forget: async (ids) => ({ removed: ids.length, waiting: [] }) }), 1); assert.equal(await ctx.store.get(FORGET_KEY), null); });
});

// What a person gave (an image, a file attached to a message) counts as removed only when it has gone from the store. Their account of
// uploads names an attached file with the board it was kept on (ref:<board>:<id>), so it is found whether the request names that board or
// not; where there is no database the store keeps who gave an image (usage:gave:img:<hash>), so one only they gave goes. What stays is
// said (kept.uploads), and so is what the store's listing did not reach (unseen, note).
describe('everything of a person deleted: what they gave is gone from the store, and the answer says what stays and what was not looked at', () => {
  const BOTH = `img:${'c'.repeat(32)}`;
  // each of the two gives an image of their own and one the other gives too, attaches a file on their board and one with no board named
  const gave = async (ctx) => { const out = {};
    for (const who of ['ana', 'ben']) { const own = (who === 'ana' ? 'a' : 'b').repeat(32);
      assert.equal((await as(ctx, who, 'image', { hash: own, data: png(1000, who === 'ana' ? 1 : 2) })).status, 200); assert.equal((await as(ctx, who, 'image', { hash: 'c'.repeat(32), data: png(1200, 3) })).status, 200);
      const named = await as(ctx, who, 'board/save', { board: `bd_${who[0]}00000000001`, ref: { attach: true, label: 'notes.txt', mime: 'text/plain', text: `${who}'s notes` } }); assert.equal(named.status, 200, JSON.stringify(named.body));
      const bare = await as(ctx, who, 'board/save', { ref: { attach: true, label: 'more.txt', mime: 'text/plain', text: `${who}'s other notes` } }); assert.equal(bare.status, 200, JSON.stringify(bare.body));
      out[who] = { img: `img:${own}`, refs: [`ref:bd_${who[0]}00000000001:${named.body.entry.id}`, `ref:sp_${who}1:${bare.body.entry.id}`] }; }
    return out; };
  for (const db of [true, false]) test(`an image only they gave and the files they attached go, whether the request names their board or not; an image someone else gave too stays and the answer says so; the other person's stay (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = ctxOf({ db }); const g = await gave(ctx); for (const k of [g.ana.img, ...g.ana.refs, g.ben.img, ...g.ben.refs, BOTH]) assert.ok(await ctx.store.get(k), `kept: ${k}`);
    const r = await as(ctx, 'ana', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body));
    for (const k of [g.ana.img, ...g.ana.refs]) assert.equal(await ctx.store.get(k), null, `gone: ${k}`);
    for (const k of [g.ben.img, ...g.ben.refs, BOTH]) assert.ok(await ctx.store.get(k), `stays: ${k}`);
    assert.equal(r.body.removed.uploads, 3, 'counted: what went'); assert.match(r.body.kept.uploads || '', /^1 upload stays/);
    // then the other, the last to have given that image, naming his board: all of his goes, and nothing is said to stay
    const r2 = await as(ctx, 'ben', 'memory/forget', { all: true, board: 'bd_b00000000001' }); assert.equal(r2.status, 200, JSON.stringify(r2.body));
    for (const k of [g.ben.img, ...g.ben.refs, BOTH]) assert.equal(await ctx.store.get(k), null, `gone: ${k}`); assert.equal(r2.body.removed.uploads, 4); assert.equal(r2.body.kept.uploads, undefined);
    assert.deepEqual((await ctx.store.list('')).filter((k) => /^(img|ref|usage:up|usage:gave):/.test(k)), [], 'no upload and no account of one is left'); });
  for (const db of [true, false]) test(`a file attached on a board that is not theirs alone stays and the answer says so: one counted before its board was kept with it, one on a board named by a plain word, one on a board that is another person's browser (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = ctxOf({ db }); assert.equal((await as(ctx, 'ana', 'usage/mine')).status, 200); // (her browser's space is hers from here on)
    const kept = { 'ref:bd_a00000000001:r_before0001': 'ref:r_before0001', 'ref:team-room:r_shared00001': 'ref:team-room:r_shared00001', 'ref:sp_ana1:r_anas000001': 'ref:sp_ana1:r_anas000001' };
    for (const k of Object.keys(kept)) await ctx.store.put(k, { id: k.split(':').pop(), kind: 'file', text: 'attached by someone' });
    // his account names all three: the first as it was counted before (no board), the others on a board that is not his
    const usage = usageStore({ db: ctx.db, store: ctx.store }); for (const id of Object.values(kept)) await usage.noteUpload(ownerOf(personOf(PEOPLE.ben), ''), id, 10, 'attachment', T0);
    const r = await as(ctx, 'ben', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body));
    for (const k of Object.keys(kept)) assert.ok(await ctx.store.get(k), `stays: ${k}`);
    assert.equal(r.body.removed.uploads, 0, 'none counted as removed'); assert.match(r.body.kept.uploads || '', /^3 uploads stay/); });
  test('without a database, an image that was in the store before anyone was counted as having given it is not taken as one person\'s alone: it stays when they delete everything, and the answer says so', async () => {
    const ctx = ctxOf({ db: false }); const hash = 'd'.repeat(32); await ctx.store.put(`img:${hash}`, { type: 'image/png', data: png(900, 4) }, { ttl: 20 * 86400 });
    assert.equal((await as(ctx, 'ana', 'image', { hash, data: png(900, 4) })).status, 200); const r = await as(ctx, 'ana', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(await ctx.store.get(`img:${hash}`), 'the image stays'); assert.equal(r.body.removed.uploads, 0); assert.match(r.body.kept.uploads || '', /^1 upload stays/);
    assert.ok(!JSON.stringify(await ctx.store.get(`usage:gave:img:${hash}`)).includes('U_ANA'), 'and she is no longer among those who gave it'); });
  // a Worker's store lists so many names and no more, in the order of the alphabet: a made-up namespace under the Worker's own store, with
  // a small limit
  const kvOf = (data = new Map()) => ({ data, get: async (k) => (data.has(k) ? JSON.parse(data.get(k)) : null), put: async (k, v) => { data.set(k, v); }, delete: async (k) => { data.delete(k); },
    list: async ({ prefix = '', limit = 1000, cursor } = {}) => { const names = [...data.keys()].filter((k) => k.startsWith(prefix)).sort(); const from = cursor ? Number(cursor) : 0;
      return { keys: names.slice(from, from + limit).map((name) => ({ name })), list_complete: from + limit >= names.length, cursor: String(from + limit) }; } });
  test('a store that lists only so many names: the answer says that not everything was looked at and from which names on, and so does the list of what they wrote; a store with fewer names says nothing', async () => {
    for (const others of [30, 60]) { const kv = kvOf(); const ctx = ctxOf({ db: false }); ctx.store = kvStore(kv, { listMax: 50 }); const cut = others > 50;
      for (let i = 0; i < others; i += 1) await ctx.store.put(`designfiles:example/site-${String(i).padStart(3, '0')}`, { n: i });
      await ctx.store.put(`threads:${PID}:sp_ana1`, THREADS('ana', 11)); await ctx.store.put(`views:${PID}:sp_ana1`, VIEWS('ana')); await ctx.store.put('board:sp_ana1', [{ id: 'r_aaaaaaaa1' }]);
      const w = await as(ctx, 'ana', 'memory/written'); assert.equal(w.status, 200); const r = await as(ctx, 'ana', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(kv.data.has('board:sp_ana1'), false, 'what the listing reached is gone');
      if (!cut) { assert.equal(r.body.removed.threads, 1); assert.equal(r.body.unseen, undefined); assert.equal(r.body.note, undefined); assert.equal(w.body.unseen, undefined); assert.equal(kv.data.has(`threads:${PID}:sp_ana1`), false); continue; }
      assert.equal(r.body.removed.threads, 0); assert.ok(kv.data.has(`threads:${PID}:sp_ana1`), 'what it did not reach is still there');
      assert.deepEqual({ listed: r.body.unseen?.listed, from: r.body.unseen?.from }, { listed: 50, from: 'designfiles' }); assert.ok(['threads', 'views'].every((f) => r.body.unseen.families.includes(f)) && !r.body.unseen.families.includes('board'), JSON.stringify(r.body.unseen));
      assert.match(r.body.note || '', /listed its first 50 names only/); assert.match(r.body.note, /not looked at/); assert.match(r.body.note, /threads/);
      assert.deepEqual({ listed: w.body.unseen?.listed, from: w.body.unseen?.from }, { listed: 50, from: 'designfiles' }); } });
});

// A server may get its database after uploads were counted: those are in the store's accounts (usage:up:<owner>, and who gave an image,
// usage:gave:img:<hash>, where that was kept), not in the database's. With a database the store's accounts are read too.
describe('a server given its database after uploads were counted reads the store\'s accounts of them too', () => {
  // the same store and clock, without the database (before) and with it (now)
  const twice = () => { const now = ctxOf({ db: true }); const before = { ...now }; delete before.db; return { now, before }; };
  const X = 'e'.repeat(32); const storeNames = async (ctx, re) => (await ctx.store.list('')).filter((k) => re.test(k));
  test('an image someone gave before the database stays when a later giver deletes everything of theirs, and goes when the last who has it does', async () => {
    const { now, before } = twice(); assert.equal((await as(before, 'ana', 'image', { hash: X, data: png(900, 5) })).status, 200); assert.deepEqual((await now.db.prepare('SELECT COUNT(*) n FROM sqlite_master WHERE name = \'usage_uploads\'').first()).n, 0, 'the database has no account yet');
    now.at += DAY; assert.equal((await as(now, 'ben', 'image', { hash: X, data: png(900, 5) })).status, 200);
    const r = await as(now, 'ben', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(await now.store.get(`img:${X}`), 'she still has it'); assert.equal(r.body.removed.uploads, 0); assert.match(r.body.kept.uploads || '', /^1 upload stays/);
    const r2 = await as(now, 'ana', 'memory/forget', { all: true }); assert.equal(r2.status, 200, JSON.stringify(r2.body)); assert.equal(await now.store.get(`img:${X}`), null, 'gone with the last who had it'); assert.equal(r2.body.removed.uploads, 1); assert.equal(r2.body.kept.uploads, undefined);
    assert.deepEqual(await storeNames(now, /^(img|usage:up|usage:gave):/), [], 'no upload and no account of one is left in the store'); });
  test('where the store kept no account of who gave an image, one that was there before its first giver in the database is not taken as theirs alone: it stays for its time', async () => {
    const { now, before } = twice(); assert.equal((await as(before, 'ana', 'image', { hash: X, data: png(900, 5) })).status, 200); await now.store.delete(`usage:gave:img:${X}`); // (as a server kept it before who gave an image was kept)
    now.at += DAY; assert.equal((await as(now, 'ben', 'image', { hash: X, data: png(900, 5) })).status, 200);
    const r = await as(now, 'ben', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(await now.store.get(`img:${X}`), 'it stays'); assert.equal(r.body.removed.uploads, 0); assert.match(r.body.kept.uploads || '', /^1 upload stays/);
    // her own delete: her account of it in the store goes; the image, given since by someone the accounts cannot name, is left to its time
    const r2 = await as(now, 'ana', 'memory/forget', { all: true }); assert.equal(r2.status, 200, JSON.stringify(r2.body)); assert.match(r2.body.kept.uploads || '', /^1 upload stays/); assert.deepEqual(await storeNames(now, /^usage:up:/), []);
    assert.ok(!JSON.stringify(await now.store.get(`usage:gave:img:${X}`)).includes('U_'), 'the store names nobody as having given it'); now.at += 30 * DAY; assert.equal(await now.store.get(`img:${X}`), null, 'past its time'); assert.deepEqual(await storeNames(now, /^usage:gave:/), []); });
  test('where the store kept each person\'s account of uploads only: an image two people gave before the database stays when one of them deletes everything of theirs, and goes with the other\'s delete', async () => {
    const { now, before } = twice(); for (const who of ['ana', 'ben']) assert.equal((await as(before, who, 'image', { hash: X, data: png(900, 5) })).status, 200); await now.store.delete(`usage:gave:img:${X}`); now.at += DAY;
    const r = await as(now, 'ana', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(await now.store.get(`img:${X}`), 'he still has it'); assert.equal(r.body.removed.uploads, 0); assert.match(r.body.kept.uploads || '', /^1 upload stays/);
    assert.equal((await storeNames(now, /^usage:up:/)).length, 1, 'her account in the store is gone, his is there');
    const r2 = await as(now, 'ben', 'memory/forget', { all: true }); assert.equal(r2.status, 200, JSON.stringify(r2.body)); assert.equal(await now.store.get(`img:${X}`), null); assert.equal(r2.body.removed.uploads, 1); assert.deepEqual(await storeNames(now, /^(img|usage:up|usage:gave):/), []); });
  for (const gave of [true, false]) test(`their own delete finds what they gave before the database: the file they attached and the image only they gave go, and their account in the store with them (the store ${gave ? 'kept' : 'did not keep'} who gave an image)`, async () => {
    const { now, before } = twice(); assert.equal((await as(before, 'ana', 'image', { hash: X, data: png(900, 5) })).status, 200); if (!gave) await now.store.delete(`usage:gave:img:${X}`);
    assert.equal((await as(before, 'ben', 'image', { hash: 'b'.repeat(32), data: png(700, 2) })).status, 200); // (someone else's account in the store, of another image)
    const att = await as(before, 'ana', 'board/save', { board: 'bd_a00000000001', ref: { attach: true, label: 'notes.txt', mime: 'text/plain', text: 'ana\'s notes' } }); assert.equal(att.status, 200, JSON.stringify(att.body)); const file = `ref:bd_a00000000001:${att.body.entry.id}`;
    assert.equal((await storeNames(now, /^usage:up:/)).length, 2); now.at += DAY; assert.equal((await as(now, 'ana', 'usage/mine')).status, 200);
    const exported = await as(now, 'ana', 'memory/export', {}); assert.deepEqual(exported.body.uploads.map((u) => u.id).sort(), [`img:${X}`, file].sort(), 'her export names them'); assert.equal(exported.body.keys[file]?.text, 'ana\'s notes');
    const r = await as(now, 'ana', 'memory/forget', { all: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.removed.uploads, 2); assert.equal(r.body.kept.uploads, undefined);
    assert.equal(await now.store.get(`img:${X}`), null); assert.equal(await now.store.get(file), null); assert.ok(await now.store.get(`img:${'b'.repeat(32)}`), 'the other person\'s image stays');
    assert.deepEqual((await storeNames(now, /^(img|ref|usage:up|usage:gave):/)).filter((k) => !/bbbb|U_BEN/.test(k)), [], 'no upload of hers and no account of one is left in the store'); });
  test('the store\'s account of a person\'s uploads ends with them: at the hourly look an upload past its time leaves it, the last one takes the account with it; one counted with no time is taken as given then', async () => {
    const { now, before } = twice(); assert.equal((await as(before, 'ana', 'image', { hash: X, data: png(900, 5) })).status, 200); now.at += 10 * DAY; assert.equal((await as(before, 'ana', 'image', { hash: 'f'.repeat(32), data: png(800, 6) })).status, 200); // (the clock is the one of both)
    const [name] = await storeNames(now, /^usage:up:/); assert.ok(name); await now.store.put('usage:up:p:U_OLD', { 'img:0000000000000000': 512 }); // (an account from before an upload's time was kept: its size only)
    now.at = T0 + 20 * DAY; await sweepRetention(now); assert.deepEqual(Object.keys(await now.store.get(name)).sort(), [`img:${X}`, `img:${'f'.repeat(32)}`].sort(), 'both within their time');
    now.at = T0 + 31 * DAY; await sweepRetention(now); assert.deepEqual(Object.keys(await now.store.get(name)), [`img:${'f'.repeat(32)}`], 'the first is past its time');
    now.at = T0 + 41 * DAY; await sweepRetention(now); assert.equal(await now.store.get(name), null, 'the account went with its last upload'); assert.ok(await now.store.get('usage:up:p:U_OLD'), 'the one with no time: 30 days from when it was first looked at');
    now.at = T0 + 51 * DAY; await sweepRetention(now); assert.deepEqual(await storeNames(now, /^usage:up:/), []); });
});

// The export reads what a delete of everything would remove: the same walk over the store's names (memory/export, everythingOf).
describe('everything of a person, exported', () => {
  for (const db of [true, false]) test(`the export holds each key that a delete of everything then removes from the store, with its value, and their account of uploads; nothing of the other person; in parts when it is large (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = await world({ db }); const before = await everything(ctx); const parts = []; let after = '';
    for (let i = 0; i < 50; i += 1) { const r = await as(ctx, 'ana', 'memory/export', { board: 'bd_a00000000001', ...(after ? { after } : {}) }); assert.equal(r.status, 200, JSON.stringify(r.body)); parts.push(r.body); if (!r.body.more) break; after = r.body.after; }
    const keys = Object.assign({}, ...parts.map((p) => p.keys)); assert.deepEqual(parts[0].uploads.map((u) => u.id).sort(), [`img:${'a'.repeat(32)}`, `img:${'c'.repeat(32)}`]);
    // in parts of a few bytes each: the same keys, each once
    ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; const small = []; let from = ''; for (let i = 0; i < 200; i += 1) { const r = await retention.everythingOf(ctx, { board: 'bd_a00000000001', after: from, budget: 50 }); small.push(...Object.keys(r.keys)); if (!r.more) break; from = r.after; }
    assert.deepEqual(small, Object.keys(keys).sort()); assert.ok(small.length > 6, `${small.length} keys`);
    const del = await as(ctx, 'ana', 'memory/forget', { all: true, board: 'bd_a00000000001' }); assert.equal(del.status, 200, JSON.stringify(del.body)); const left = await everything(ctx);
    // (what the delete takes from the store beside those: her sessions, her model use and the image only she gave, which the export names in her uploads)
    const gone = Object.keys(before.keys).filter((k) => !(k in left.keys) && !/^(authsess|usage|img):/.test(k)); assert.deepEqual(Object.keys(keys).sort(), gone.sort());
    for (const [k, v] of Object.entries(keys)) assert.equal(JSON.stringify(v), before.keys[k], k);
    assert.deepEqual(mentions({ keys: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, JSON.stringify(v)])), rows: {} }, BEN), [], 'nothing of Ben'); });
  // The files a person attached are taken from their own account of uploads (ref:<board>:<id>), by the test a delete uses: on any board of
  // theirs, named by the request or not. On the board the request names, what is not in that account is exported only when the board's
  // own list has it.
  const attach = async (ctx, who, board, text) => { const r = await as(ctx, who, 'board/save', { board, ref: { attach: true, label: 'notes.txt', mime: 'text/plain', text } }); assert.equal(r.status, 200, JSON.stringify(r.body)); return `ref:${board}:${r.body.entry.id}`; };
  for (const db of [true, false]) test(`a file they attached on a board the request does not name is in the export, as a delete of everything then removes it (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = ctxOf({ db }); const here = await attach(ctx, 'ana', 'bd_a00000000001', 'ana\'s notes, this browser'); const there = await attach(ctx, 'ana', 'bd_a00000000002', 'ana\'s notes, her other browser');
    const r = await as(ctx, 'ana', 'memory/export', { board: 'bd_a00000000001' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.keys[here]?.text, 'ana\'s notes, this browser'); assert.equal(r.body.keys[there]?.text, 'ana\'s notes, her other browser', 'the one on the board that was not named');
    const bare = await as(ctx, 'ana', 'memory/export', {}); assert.deepEqual(Object.keys(bare.body.keys).filter((k) => k.startsWith('ref:')).sort(), [here, there].sort(), 'with no board named too');
    const del = await as(ctx, 'ana', 'memory/forget', { all: true, board: 'bd_a00000000001' }); assert.equal(del.status, 200, JSON.stringify(del.body)); assert.equal(del.body.removed.uploads, 2);
    for (const k of [here, there]) assert.equal(await ctx.store.get(k), null, `gone: ${k}`); });
  for (const db of [true, false]) test(`a file somebody else attached on the board the request names is not in the export; what the board's own list has, and a file of theirs there, is (${db ? 'with' : 'without'} a database)`, async () => {
    const ctx = ctxOf({ db }); const his = await attach(ctx, 'ben', 'bd_b00000000001', 'ben\'s notes'); await ctx.store.put('board:bd_b00000000001', [{ id: 'r_bbbbbbbb1' }]); await ctx.store.put('ref:bd_b00000000001:r_bbbbbbbb1', { id: 'r_bbbbbbbb1', kind: 'element', html: '<p>on the board</p>' });
    const hers = await attach(ctx, 'ana', 'bd_b00000000001', 'ana\'s notes, on that board');
    const r = await as(ctx, 'ana', 'memory/export', { board: 'bd_b00000000001' }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.keys[his], undefined, 'not his file'); assert.ok(!JSON.stringify(r.body.keys).includes('ben\'s notes'));
    assert.deepEqual(Object.keys(r.body.keys).filter((k) => k.startsWith('ref:')).sort(), ['ref:bd_b00000000001:r_bbbbbbbb1', hers].sort()); assert.ok(r.body.keys['board:bd_b00000000001']);
    assert.deepEqual(r.body.uploads.map((u) => u.id), [hers], 'her account of uploads names her file only'); assert.equal((await ctx.store.get(his))?.text, 'ben\'s notes', 'his file is where it was');
    // by the names of a host's files too; a file her account counted before its board was kept with it is found there by its id
    if (db) return; const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-export-')); const files = { ...ctxOf({ db: false }), store: { ...fileStore(dir) } }; files.user = PEOPLE.ana; files.space = 'sp_ana1';
    try { const B = 'bd_b00000000001'; const usage = usageStore({ db: null, store: files.store }); const owner = ownerOf(personOf(PEOPLE.ana), '');
      await files.store.put(`board:${B}`, [{ id: 'r_bbbbbbbb1' }]); for (const id of ['r_bbbbbbbb1', 'r_his0000001', 'r_hers000001', 'r_hers000002']) await files.store.put(`ref:${B}:${id}`, { id, kind: 'file', text: id }); await files.store.put('ref:bd_a00000000002:r_hers000003', { id: 'r_hers000003', kind: 'file', text: 'r_hers000003' });
      for (const id of [`ref:${B}:r_hers000001`, 'ref:r_hers000002', 'ref:bd_a00000000002:r_hers000003']) await usage.noteUpload(owner, id, 10, 'attachment', T0);
      const f = await quiet(() => retention.everythingOf(files, { board: B })); assert.deepEqual(Object.keys(f.keys).filter((k) => k.startsWith('ref_')).sort(), ['ref:bd_a00000000002:r_hers000003', `ref:${B}:r_bbbbbbbb1`, `ref:${B}:r_hers000001`, `ref:${B}:r_hers000002`].map(lossyName).sort()); }
    finally { await rm(dir, { recursive: true, force: true }); } });
  test('nobody signed in has nothing to export', async () => { const r = await quiet(() => signedIn({ method: 'POST', route: 'memory/export', body: { url: OPEN, space: 'sp_x1234' }, query: {} }, ctxOf({}))); assert.equal(r.status, 401); });
});

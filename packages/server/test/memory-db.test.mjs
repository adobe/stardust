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
// The memory's store (memorydb.mjs): records and pages per signed-in person in a database (node:sqlite here, D1 on a Worker), the keys of
// before read once and copied in, a browser's space claimed by the first person who signs in on it, and everything of a person's to see,
// export and delete. Without a database, the keys of before, as always.
import { systemText } from '../src/cache.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { createHandler } from '../src/handlers.mjs';
import { memoryFor, kvMemory, personOf, ownerOf } from '../src/memorydb.mjs';
import { recordOf } from '../src/records.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { personalId } from '../src/site-access.mjs';
import { startServer } from '../../node/server.mjs';
import { makeCtx, post, quiet, URL_ATTEND, PID, seedThread } from './helpers.mjs';

const OTHER = 'https://main--demo--example.aem.page/other'; const OTHER_PID = 'u_main_demo_example_aem_page_other'; const SITE = 'main--demo--example.aem.page';
const REC = (threadId, extra = {}) => ({ threadId, at: '2026-12-01T10:00:00.000Z', entries: 2, target: 'the title', block: 'hero', changes: [{ proposal: 'p_seed1', what: 'the title bigger, 48 to 64px', intent: 'more presence' }], ruledOut: [], prefs: ['no sticky bars on phones'], open: '', ...extra });
// a host with a sign-in: the test names who is asking (body.who), nobody when it does not
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
const as = (ctx, who, route, body = {}) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, ...body }, query: {} }, ctx);
const withDb = (seed = {}) => ({ ...makeCtx({ seed }), db: nodeDb(':memory:') });
const count = async (db, table, where = '1 = 1', ...a) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).bind(...a).first()).n;
const tables = async (db) => ((await db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\'').all()).results || []).map((r) => r.name);
// realms an auth of someone's own could give that are none: each would name one person as another, or as nobody's realm
const NOT_REALMS = ['Stage', 'a:b', 'a'.repeat(33), {}, '', 0, false];

describe('memory store: who owns the memory', () => {
  test('the signed-in person by their IMS id, else their email; signed out, the browser\'s space', () => {
    assert.equal(personOf({ userId: 'U1', email: 'a@example.com', via: 'session' }), 'U1');
    assert.equal(personOf({ email: 'a@example.com', via: 'forwarded' }), 'a@example.com');
    assert.equal(personOf({ email: '', via: 'anonymous' }), ''); assert.equal(personOf(null), '');
    assert.equal(ownerOf('U1', 'space1'), 'p:U1'); assert.equal(ownerOf('', 'space1'), 's:space1');
  });
  test('a person of a named IMS environment (realm) is named with it: the same id or email in another realm, or in none, is someone else; without one, as before', () => {
    const id = { userId: 'U1', email: 'a@example.com', via: 'forwarded' }, email = { email: 'a@example.com', via: 'forwarded' };
    const names = [personOf(id), personOf({ ...id, realm: 'stage' }), personOf({ ...id, realm: 'production' }), personOf(email), personOf({ ...email, realm: 'stage' })];
    assert.deepEqual(names, ['U1', 'realm:stage:U1', 'realm:production:U1', 'a@example.com', 'realm:stage:a@example.com']); assert.equal(new Set(names).size, names.length);
    assert.equal(personOf({ email: `${'x'.repeat(200)}@example.com`, via: 'forwarded', realm: 'stage' }), `realm:stage:${'x'.repeat(120)}`, 'the id cut to 120 as before, nothing else counted');
    assert.equal(personOf({ email: `${'x'.repeat(200)}@example.com`, via: 'forwarded' }), 'x'.repeat(120));
    const near = [`${'x'.repeat(116)}@a.b`, `${'x'.repeat(116)}@a.c`]; // (two ids of 120 that differ only at the end: two people with a realm, as without one)
    for (const realm of [undefined, 'stage']) assert.notEqual(personOf({ email: near[0], via: 'forwarded', realm }), personOf({ email: near[1], via: 'forwarded', realm }), String(realm));
    assert.equal(personOf({ email: '', via: 'forwarded', realm: 'stage' }), '', 'no id and no email: nobody, as before'); assert.equal(personOf({ email: '', via: 'anonymous', realm: 'stage' }), '');
  });
  test('the names of people with a realm and without one never meet, whatever an id holds: a person with one is realm:<realm>:<id>; an id without one keeps its name unless, after any leading colons, it begins realm:<realm>:, which gets a colon in front', () => {
    const ids = [{ userId: 'u1' }, { userId: 'team:42' }, { userId: 'stage:u1' }, { userId: 'realm:stage:u1' }, { userId: ':realm:stage:u1' }, { userId: '::realm:stage:u1' }, { email: 'a@example.com' }];
    const table = ids.map((id) => [undefined, 'stage', 'prod'].map((realm) => personOf({ ...id, via: 'forwarded', ...(realm ? { realm } : {}) })));
    assert.deepEqual(table, [
      ['u1', 'realm:stage:u1', 'realm:prod:u1'],
      ['team:42', 'realm:stage:team:42', 'realm:prod:team:42'],
      ['stage:u1', 'realm:stage:stage:u1', 'realm:prod:stage:u1'],
      [':realm:stage:u1', 'realm:stage:realm:stage:u1', 'realm:prod:realm:stage:u1'],
      ['::realm:stage:u1', 'realm:stage::realm:stage:u1', 'realm:prod::realm:stage:u1'],
      [':::realm:stage:u1', 'realm:stage:::realm:stage:u1', 'realm:prod:::realm:stage:u1'],
      ['a@example.com', 'realm:stage:a@example.com', 'realm:prod:a@example.com']]);
    const names = table.flat(); assert.equal(new Set(names).size, names.length, 'one name per person');
    assert.deepEqual([0, 1, 2, 6].map((i) => table[i][0]), ['u1', 'team:42', 'stage:u1', 'a@example.com'], 'without a realm, the names they had');
    assert.equal(personOf({ userId: `realm:stage:${'x'.repeat(200)}`, via: 'forwarded' }), `:realm:stage:${'x'.repeat(108)}`, 'the name it had (the id cut to 120), with the colon in front');
  });
  test('a realm that is there and is not 1 to 32 of a-z 0-9 - is a TypeError that says what a realm is, never another person\'s name nor none; undefined and null are none', () => {
    const cy = { userId: 'u1', email: 'a@example.com', via: 'forwarded' };
    for (const realm of [...NOT_REALMS, true, 7, ['stage'], 'st age', 'stage\n']) {
      assert.throws(() => personOf({ ...cy, realm }), { name: 'TypeError', message: /realm .*1 to 32 of a-z 0-9 -/ }, JSON.stringify(realm)); assert.throws(() => personOf({ realm }), TypeError, `${JSON.stringify(realm)}, with no id`); }
    assert.deepEqual([personOf({ ...cy, realm: undefined }), personOf({ ...cy, realm: null }), personOf(cy)], ['u1', 'u1', 'u1']);
    // (the people those realms would have been taken for: each is someone else, and is named as such)
    assert.deepEqual([personOf({ userId: 'Stage:u1' }), personOf({ realm: 'a', userId: 'b:c' }), personOf({ realm: 'a'.repeat(32), userId: 'u1' })], ['Stage:u1', 'realm:a:b:c', `realm:${'a'.repeat(32)}:u1`]);
  });
  test('a realm is read once: what it answers first is checked and names the person, whatever it answers afterwards', () => {
    const answering = (first, then) => { let reads = 0; return { user: { userId: 'u1', via: 'forwarded', get realm() { reads += 1; return reads === 1 ? first : then; } }, reads: () => reads }; };
    const none = answering(null, 'Stage'); assert.equal(personOf(none.user), 'u1', 'none first: named without a realm'); assert.equal(none.reads(), 1);
    const odd = answering('Stage', 'stage'); assert.throws(() => personOf(odd.user), { name: 'TypeError', message: /realm .*1 to 32 of a-z 0-9 -/ }, '\'Stage\' first: not a realm'); assert.equal(odd.reads(), 1);
    const one = answering('stage', 'Stage'); assert.equal(personOf(one.user), 'realm:stage:u1'); assert.equal(one.reads(), 1);
  });
  test('a request whose person has a realm that is not one fails where the person is named, before anything is kept, with a database or without', async () => {
    let realm; const h = createHandler({ auth: { config: { required: true, signIn: null }, user: async () => ({ email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded', realm }) } });
    const ask = (ctx, route, body = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, space: 'sp_cy1', ...body }, query: {} }, ctx);
    for (const db of [true, false]) {
      for (realm of NOT_REALMS) { const ctx = db ? withDb() : makeCtx({}); const at = `db: ${db}, realm ${JSON.stringify(realm)}`;
        for (const [route, body] of [['threads', { selector: 'h1', text: 'x' }], ['memory', {}], ['memory/forget', { all: true }]]) await assert.rejects(ask(ctx, route, body), { name: 'TypeError', message: /realm/ }, `${at}, ${route}`);
        assert.deepEqual(ctx.store.puts, [], at); if (db) assert.deepEqual(await tables(ctx.db), [], `${at}: not a table made`); }
      realm = 'stage'; const ctx = db ? withDb() : makeCtx({}); assert.equal((await ask(ctx, 'threads', { selector: 'h1', text: 'x' })).status, 200, 'a realm that is one: served'); assert.notDeepEqual(ctx.store.puts, []); }
  });
  test('through the Node host, such a request is answered 500 with what a realm is, and nothing lands in its state folder', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-realm-host-')); let server;
    try { server = await startServer({ auth: { config: { required: true, signIn: null }, user: async () => ({ email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded', realm: 'Stage' }) }, env: { PORT: '0', SL_STATE: dir, SL_MEMORY: 'off' }, llm: null, log: false });
      const r = await quiet(() => fetch(`http://127.0.0.1:${server.address().port}/api/threads`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: URL_ATTEND, space: 'sp_cy1', selector: 'h1', text: 'x' }) }));
      assert.equal(r.status, 500); assert.match((await r.json()).error, /realm .*1 to 32 of a-z 0-9 -/); assert.deepEqual(await readdir(dir), []); }
    finally { server?.close(); await rm(dir, { recursive: true, force: true }); }
  });
  test('one email address and IMS user id at two IMS environments, one named by its realm: two people, each with their own records', async () => {
    const ctx = withDb(); const cy = { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded' }, stage = { ...cy, realm: 'stage' };
    const mem = (user, space) => { ctx.user = user; ctx.space = space; ctx.memory = null; return memoryFor(ctx); };
    await mem(cy, 'sp_cy1').saveDecision(PID, { site: SITE, rec: REC('t_cy') }); await mem(stage, 'sp_stage1').saveDecision(PID, { site: SITE, rec: REC('t_stage') });
    assert.deepEqual(Object.keys(await mem(cy, 'sp_cy1').decisions(PID)), ['t_cy']); assert.deepEqual(Object.keys(await mem(stage, 'sp_stage1').decisions(PID)), ['t_stage']);
    const [a, b] = [await mem(cy, 'sp_cy1').mine(), await mem(stage, 'sp_stage1').mine()];
    assert.deepEqual([a.owner, b.owner], ['p:U_CY', 'p:realm:stage:U_CY']); assert.deepEqual([a.records.map((r) => r.thread), b.records.map((r) => r.thread)], [['t_cy'], ['t_stage']]);
    assert.deepEqual([a.spaces.map((s) => s.space), b.spaces.map((s) => s.space)], [['sp_cy1'], ['sp_stage1']]);
  });
  test('one browser used by a person with a realm and by the same id and email without one: with a database each has only their own; without one they share what is kept per browser, and only their access and taste are their own', async () => {
    const cy = { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded' }; const twins = { cy, stage: { ...cy, realm: 'stage' } }; const pageOf = { stage: PID, cy: OTHER_PID };
    for (const db of [true, false]) { const ctx = db ? withDb() : makeCtx({}); const at = `db: ${db}`;
      const mem = (who) => { ctx.user = twins[who]; ctx.space = 'sp_shared'; ctx.memory = null; return memoryFor(ctx); };
      for (const who of ['stage', 'cy']) { const m = mem(who); await m.ready;
        await m.saveDecision(PID, { site: SITE, rec: REC(`t_${who}`) }); await m.notePage(SITE, { pid: pageOf[who], url: URL_ATTEND, name: who });
        await m.saveRecord(PID, recordOf({ action: 'variants', step: 'run', scope: { site: SITE, page: PID, path: '/attend' }, changes: [{ on: `variant:/attend/variants/${who}/a`, what: `${who}'s variant`, kind: 'page', status: 'made' }] }));
        await m.saveFindings(PID, { site: SITE, list: [{ id: `f_${who}`, kind: 'friction', source: { kind: 'test' } }] }); await m.saveIntent(PID, { id: `i_${who}`, status: 'stated', source: 'creator', says: who }, { site: SITE });
        await m.saveAccess('example/demo', who === 'stage'); await m.saveSignals([{ id: `sg_${who}`, trait: 'border:less', block: 'cards', site: 'x', page: PID, polarity: 1, at: '2026-12-01T10:00:00.000Z' }]); }
      const seen = async (who) => { const m = mem(who); const ids = (list) => list.map((x) => x.id).sort();
        return { comments: Object.keys(await m.decisions(PID)).sort(), records: (await m.records({ site: SITE })).filter((r) => r.action === 'variants').map((r) => r.changes[0].what).sort(),
          pages: (await m.sitePages(SITE)).map((p) => p.pid).sort(), findings: ids(await m.findings(PID)), intents: ids(await m.intents(PID)), access: (await m.access('example/demo'))?.push, taste: ids(await m.tasteSignals()) }; };
      const own = (who) => ({ comments: [`t_${who}`], records: [`${who}'s variant`], pages: [pageOf[who]], findings: [`f_${who}`], intents: [`i_${who}`] });
      const shared = { comments: ['t_cy', 't_stage'], records: ["cy's variant", "stage's variant"], pages: [PID, OTHER_PID].sort(), findings: ['f_cy', 'f_stage'], intents: ['i_cy', 'i_stage'] };
      for (const who of ['stage', 'cy']) assert.deepEqual(await seen(who), { ...(db ? own(who) : shared), access: who === 'stage', taste: [`sg_${who}`] }, `${at}, ${who}`); }
  });
  test('one browser, through the handler (each forwarded person\'s reach is personal), used by a person with a realm and by the same id and email without one: what is kept by the browser\'s space is kept as written, and so shared, only in a space the overlay made (sp_…); in another space or none each has their own; with a database the memory is each one\'s own; access and taste always are', async () => {
    const cy = { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded' }; const twins = { cy, stage: { ...cy, realm: 'stage' } }; const pageOf = { stage: PID, cy: OTHER_PID };
    // (a module's route runs once the handler has made the request's store, the person's own view of it, and its memory: it keeps and reads as the core's routes do)
    const probe = { route: async ({ route, body, ctx }) => { if (route !== 'probe/keep' && route !== 'probe/seen') return null; const m = memoryFor(ctx); await m.ready; const who = body.who; const ids = (list) => list.map((x) => x.id).sort();
      if (route === 'probe/keep') { await m.saveDecision(PID, { site: SITE, rec: REC(`t_${who}`) }); await m.notePage(SITE, { pid: pageOf[who], url: URL_ATTEND, name: who });
        await m.saveRecord(PID, recordOf({ action: 'variants', step: 'run', scope: { site: SITE, page: PID, path: '/attend' }, changes: [{ on: `variant:/attend/variants/${who}/a`, what: `${who}'s variant`, kind: 'page', status: 'made' }] }));
        await m.saveFindings(PID, { site: SITE, list: [{ id: `f_${who}`, kind: 'friction', source: { kind: 'test' } }] }); await m.saveIntent(PID, { id: `i_${who}`, status: 'stated', source: 'creator', says: who }, { site: SITE });
        await m.saveAccess('example/demo', who === 'stage'); await m.saveSignals([{ id: `sg_${who}`, trait: 'border:less', block: 'cards', site: 'x', page: PID, polarity: 1, at: '2026-12-01T10:00:00.000Z' }]); return { status: 200, body: {} }; }
      return { status: 200, body: { comments: Object.keys(await m.decisions(PID)).sort(), records: (await m.records({ site: SITE })).filter((r) => r.action === 'variants').map((r) => r.changes[0].what).sort(),
        pages: (await m.sitePages(SITE)).map((p) => p.pid).sort(), findings: ids(await m.findings(PID)), intents: ids(await m.intents(PID)), access: (await m.access('example/demo'))?.push, taste: ids(await m.tasteSignals()) } }; } };
    const h = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => twins[req.body?.who] || null }, modules: [probe] });
    const own = (who) => ({ comments: [`t_${who}`], records: [`${who}'s variant`], pages: [pageOf[who]], findings: [`f_${who}`], intents: [`i_${who}`] });
    const shared = { comments: ['t_cy', 't_stage'], records: ["cy's variant", "stage's variant"], pages: [PID, OTHER_PID].sort(), findings: ['f_cy', 'f_stage'], intents: ['i_cy', 'i_stage'] };
    for (const db of [true, false]) for (const space of ['sp_shared', 'team-review', '']) { const ctx = db ? withDb() : makeCtx({}); const base = ctx.store; const at = `db: ${db}, space: ${space || 'none'}`;
      const ask = async (who, route, body = {}, method = 'POST') => { const r = await h({ method, route, body: { url: URL_ATTEND, who, space, ...body }, query: {} }, ctx); assert.equal(r.status, 200, `${at}, ${who}, ${route}`); return r.body; };
      for (const who of ['stage', 'cy']) { await ask(who, 'threads', { selector: 'h1', text: who }); await ask(who, 'probe/keep'); }
      const seen = async (who) => ({ threads: (await ask(who, 'threads', {}, 'GET')).threads.map((t) => t.entries[0].text).sort(), ...(await ask(who, 'probe/seen')) });
      const asWritten = space.startsWith('sp_');
      for (const who of ['stage', 'cy']) assert.deepEqual(await seen(who), { threads: asWritten ? ['cy', 'stage'] : [who], ...(asWritten && !db ? shared : own(who)), access: who === 'stage', taste: [`sg_${who}`] }, `${at}, ${who}`);
      const theirs = async (who) => `threads:${PID}${space ? `:${space}` : ''}:${await personalId(personOf(twins[who]))}`; // (a key written as the person's own: their id at its end)
      assert.deepEqual([...base.map.keys()].filter((k) => k.startsWith('threads:')).sort(), asWritten ? [`threads:${PID}:${space}`] : [await theirs('cy'), await theirs('stage')].sort(), at); }
  });
});

describe('memory store: without a database, the keys of before', () => {
  test('a record goes under decisions:<page>:<space>, the site\'s pages under sitepages:<site>:<space>', async () => {
    const ctx = makeCtx({}); const mem = kvMemory(ctx.store, { space: 'sp_one' });
    await mem.saveDecision(PID, { site: SITE, rec: REC('t_a') }); await mem.saveDecision(PID, { site: SITE, rec: REC('t_b') });
    assert.deepEqual(Object.keys(await ctx.store.get(`decisions:${PID}:sp_one`)), ['t_a', 't_b']);
    await mem.notePage(SITE, { pid: PID, url: URL_ATTEND, name: 'Attend' }); await mem.notePage(SITE, { pid: PID, url: URL_ATTEND, name: 'Attend' });
    assert.equal((await ctx.store.get(`sitepages:${SITE}:sp_one`)).length, 1);
    assert.deepEqual(await mem.sitePages(SITE), [{ pid: PID, url: URL_ATTEND, name: 'Attend', space: 'sp_one' }]);
    await mem.dropDecision(PID, 't_a'); assert.deepEqual(Object.keys(await mem.decisions(PID)), ['t_b']);
    assert.equal(await mem.mine(), null);
  });
  test('the routes work as before, and a person\'s memory routes say there is no database', async () => {
    const ctx = makeCtx({ seed: { [`decisions:${PID}`]: { t_seed1: REC('t_seed1') }, [`threads:${PID}`]: [seedThread()] } });
    assert.deepEqual(Object.keys((await post(ctx, 'memory', {})).body.decisions), ['t_seed1']);
    assert.equal((await post(ctx, 'memory/mine', {})).status, 409);
    await post(ctx, 'thread/delete', { threadId: 't_seed1' }); assert.deepEqual(await ctx.store.get(`decisions:${PID}`), {});
  });
});

describe('memory store: in the database', () => {
  test('records are rows per person: two written at once are both kept', async () => {
    const ctx = withDb(); ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; const mem = memoryFor(ctx);
    await Promise.all([mem.saveDecision(PID, { site: SITE, rec: REC('t_a') }), mem.saveDecision(PID, { site: SITE, rec: REC('t_b') })]);
    assert.deepEqual(Object.keys(await mem.decisions(PID)).sort(), ['t_a', 't_b']);
    assert.equal(await count(ctx.db, 'records', 'owner = ?', 'p:U_ANA'), 2);
    await mem.saveDecision(PID, { site: SITE, rec: REC('t_a', { open: 'a bigger subtitle too' }) });
    assert.equal((await mem.decisions(PID)).t_a.open, 'a bigger subtitle too'); assert.equal(await count(ctx.db, 'records'), 2);
    // nothing written under the keys of before
    assert.equal(ctx.store.puts.filter((k) => k.startsWith('decisions:')).length, 0);
  });

  test('a key of before is read once, copied in, and left as it was; reads fall back to it until then', async () => {
    const seed = { [`decisions:${PID}:sp_ana1`]: { t_seed1: REC('t_seed1') }, [`threads:${PID}:sp_ana1`]: [seedThread()] };
    const ctx = withDb(seed);
    const r = await as(ctx, 'ana', 'memory', { space: 'sp_ana1' }); assert.deepEqual(Object.keys(r.body.decisions), ['t_seed1']);
    assert.equal(await count(ctx.db, 'records', 'owner = ?', 'p:U_ANA'), 1); assert.equal(await count(ctx.db, 'imported', 'key = ?', `decisions:${PID}:sp_ana1`), 1);
    assert.deepEqual(await ctx.store.get(`decisions:${PID}:sp_ana1`), { t_seed1: REC('t_seed1') });
    // a later change to the old key is never read again: the database is the memory now
    await ctx.store.put(`decisions:${PID}:sp_ana1`, { t_other: REC('t_other') });
    assert.deepEqual(Object.keys((await as(ctx, 'ana', 'memory', { space: 'sp_ana1' })).body.decisions), ['t_seed1']);
  });

  test('a browser\'s records go to the first person who signs in on it, never to the next', async () => {
    const ctx = withDb({ [`decisions:${PID}:sp_shared`]: { t_old: REC('t_old') } });
    // signed out on that browser: a record written in the database for the space
    ctx.user = { via: 'anonymous' }; ctx.space = 'sp_shared'; ctx.memory = null; await memoryFor(ctx).saveDecision(PID, { site: SITE, rec: REC('t_anon') });
    assert.equal(await count(ctx.db, 'records', 'owner = ?', 's:sp_shared'), 2); // the old key's, copied, and the new one
    const ana = await as(ctx, 'ana', 'memory', { space: 'sp_shared' }); assert.deepEqual(Object.keys(ana.body.decisions).sort(), ['t_anon', 't_old']);
    assert.equal(await count(ctx.db, 'records', 'owner = ?', 's:sp_shared'), 0); assert.equal(await count(ctx.db, 'records', 'owner = ?', 'p:U_ANA'), 2);
    assert.equal((await ctx.db.prepare('SELECT owner FROM spaces WHERE space = ?').bind('sp_shared').first()).owner, 'p:U_ANA');
    const ben = await as(ctx, 'ben', 'memory', { space: 'sp_shared' }); assert.deepEqual(ben.body.decisions, {});
  });

  test('the memory follows the person across browsers: another page\'s records and threads, from the browser they were made in', async () => {
    const t = seedThread({ id: 't_other1' }); t.block = 'hero';
    const ctx = withDb({ [`threads:${OTHER_PID}:sp_ana1`]: [t] });
    ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; const mem = memoryFor(ctx);
    await mem.saveDecision(OTHER_PID, { site: SITE, rec: REC('t_other1') }); await mem.notePage(SITE, { pid: OTHER_PID, url: OTHER, name: 'Other' });
    // Ana on another browser, on another page of the site
    const r = await as(ctx, 'ana', 'memory', { space: 'sp_ana2', block: 'hero' });
    assert.match(r.body.site, /Other, the title \(block hero\): on the page: the title bigger, 48 to 64px/); assert.match(r.body.site, /no sticky bars on phones/);
    // Ben sees none of it
    assert.equal((await as(ctx, 'ben', 'memory', { space: 'sp_ben1', block: 'hero' })).body.site, '');
  });

  test('the site\'s pages of before are copied in, in the order they were seen', async () => {
    const ctx = withDb({ [`sitepages:${SITE}:sp_ana1`]: [{ pid: OTHER_PID, url: OTHER, name: 'Other' }, { pid: 'u_x', url: 'https://main--demo--example.aem.page/x', name: 'X' }] });
    ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; const mem = memoryFor(ctx);
    await mem.notePage(SITE, { pid: 'u_y', url: 'https://main--demo--example.aem.page/y', name: 'Y' });
    assert.deepEqual((await mem.sitePages(SITE)).map((p) => p.pid), [OTHER_PID, 'u_x', 'u_y']);
  });

  test('a deleted comment takes its record with it; a reset, the page\'s', async () => {
    const ctx = withDb({ [`threads:${PID}:sp_ana1`]: [seedThread(), seedThread({ id: 't_seed2' })] }); ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1';
    const mem = memoryFor(ctx); await mem.saveDecision(PID, { site: SITE, rec: REC('t_seed1') }); await mem.saveDecision(PID, { site: SITE, rec: REC('t_seed2') });
    await as(ctx, 'ana', 'thread/delete', { space: 'sp_ana1', threadId: 't_seed1' }); assert.deepEqual(Object.keys((await as(ctx, 'ana', 'memory', { space: 'sp_ana1' })).body.decisions), ['t_seed2']);
    await as(ctx, 'ana', 'reset', { space: 'sp_ana1' }); assert.deepEqual((await as(ctx, 'ana', 'memory', { space: 'sp_ana1' })).body.decisions, {});
  });
});

describe('memory store: everything of a person\'s, to see, export and delete', () => {
  const setup = async () => { const ctx = withDb({ [`decisions:${PID}:sp_ana1`]: { t_old: REC('t_old') } });
    await as(ctx, 'ana', 'memory', { space: 'sp_ana1' }); // copies the old key in
    ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; ctx.memory = null; const mem = memoryFor(ctx);
    await mem.saveDecision(OTHER_PID, { site: SITE, rec: REC('t_x') }); await mem.notePage(SITE, { pid: OTHER_PID, url: OTHER, name: 'Other' });
    ctx.user = PEOPLE.ben; ctx.space = 'sp_ben1'; ctx.memory = null; await memoryFor(ctx).saveDecision(PID, { site: SITE, rec: REC('t_ben') }); return ctx; };

  test('memory/mine: the person, their browsers, pages and records, and nobody else\'s', async () => {
    const ctx = await setup(); const r = await as(ctx, 'ana', 'memory/mine', { space: 'sp_ana1' });
    assert.equal(r.status, 200); assert.equal(r.body.owner, 'p:U_ANA'); assert.equal(r.body.person.email, 'ana@example.com');
    assert.deepEqual(r.body.spaces.map((x) => x.space), ['sp_ana1']); assert.deepEqual(r.body.records.map((x) => x.thread).sort(), ['t_old', 't_x']);
    assert.equal(r.body.records.find((x) => x.thread === 't_x').data.prefs[0], 'no sticky bars on phones'); assert.equal(r.body.pages.length, 1);
    assert.ok(!JSON.stringify(r.body).includes('t_ben'));
  });

  test('memory/forget: one record, one page, or everything; the keys of before emptied, so nothing comes back', async () => {
    const ctx = await setup();
    assert.equal((await as(ctx, 'ana', 'memory/forget', { space: 'sp_ana1' })).status, 400);
    assert.equal((await as(ctx, 'ana', 'memory/forget', { space: 'sp_ana1', kind: 'record', id: 'r_t_x' })).body.deleted, 1);
    assert.equal((await as(ctx, 'ana', 'memory/forget', { space: 'sp_ana1', page: PID })).body.keys, 1);
    assert.equal(await ctx.store.get(`decisions:${PID}:sp_ana1`), null);
    assert.deepEqual((await as(ctx, 'ana', 'memory', { space: 'sp_ana1' })).body.decisions, {});
    const all = await as(ctx, 'ana', 'memory/forget', { space: 'sp_ana1', all: true }); assert.equal(all.status, 200);
    const mine = (await as(ctx, 'ana', 'memory/mine', { space: 'sp_ana1' })).body; assert.equal(mine.records.length + mine.pages.length + mine.findings.length + mine.intents.length, 0);
    // Ben's are still there
    assert.equal((await as(ctx, 'ben', 'memory/mine', { space: 'sp_ben1' })).body.records.length, 1);
  });
});

describe('memory store: a reply remembers in the database', () => {
  const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
  const ANSWER = `<note>Made the title bigger.</note>\n<patch>${JSON.stringify({ ops: [{ op: 'style', css: '.ev-hero h1 { font-size: 72px; }' }] })}</patch>`;
  const llm = { providers: { claude: { via: 'stub' } }, messages: {
    stream() { return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: ANSWER } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
    async create(p) { const sys = systemText(p.system); if (/"changes"|ruledOut/.test(sys)) return text('{"target":"the title","changes":[],"ruledOut":[],"prefs":["no sticky bars on phones"],"open":""}'); return text('{"tuners":[]}'); } } };
  test('the thread\'s record and the page land as the signed-in person\'s rows', async () => {
    const ctx = { ...withDb({ [`threads:${PID}:sp_ana1`]: [{ ...seedThread(), entries: [] }] }), llm }; const { log, error } = console; console.log = () => {}; console.error = () => {};
    try { const r = await as(ctx, 'ana', 'reply', { space: 'sp_ana1', threadId: 't_seed1', text: 'Make the title bigger', target: { html: '<h1>Attend</h1>', css: '' } });
      assert.ok(r.stream, JSON.stringify(r.body)); for await (const ev of r.stream) void ev; await r.job; } finally { console.log = log; console.error = error; }
    const row = await ctx.db.prepare('SELECT owner, space, site, page, thread, action, data FROM records').first();
    assert.deepEqual({ ...row, data: JSON.parse(row.data).prefs }, { owner: 'p:U_ANA', space: 'sp_ana1', site: SITE, page: PID, thread: 't_seed1', action: 'comment', data: ['no sticky bars on phones'] });
    assert.equal(await count(ctx.db, 'pages', 'owner = ? AND page = ?', 'p:U_ANA', PID), 1);
    assert.equal(ctx.store.puts.filter((k) => /^(decisions|sitepages):/.test(k)).length, 0);
  });
});

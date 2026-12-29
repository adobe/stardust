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
// Whose a browser's space is (site-access.mjs, docs/security.md): where there are people, a space is the person's who first used it,
// whatever its name. Anyone else who names it keeps their own there, under a name of their own, and nothing is refused. Ana and Ben
// work on one page; each case runs in the site's shared reach and in a personal one, with a memory database and without.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHandler } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { PERSONAL_ID, GLOBAL } from '../src/site-access.mjs';
import { save as boardSave } from '../src/board.mjs';
import { isContentKey } from '../src/retention.mjs';
import { makeCtx, post, URL_ATTEND, PID } from './helpers.mjs';

const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who || req.query?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
// reach: what the content store would answer for everyone here (yes: the site's shared reach; no: a personal one)
const world = ({ db = false, reach = 'yes' } = {}) => ({ ...makeCtx({ env: { SL_TEST_ACCESS: reach } }), ...(db ? { db: nodeDb(':memory:') } : {}) });
const as = (ctx, who, route, body = {}, space = `sp_${who}001`) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space, ...body }, query: {} }, ctx);
const raw = (ctx, k) => { const v = ctx.store.map.get(k); return v == null || v === 'null' ? null : JSON.parse(v); };
const say = async (ctx, who, text, space) => { const r = await as(ctx, who, 'threads', { selector: 'main h1', text }, space); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const page = async (ctx, who, space) => { const r = await as(ctx, who, 'identify', {}, space); assert.equal(r.status, 200); return r.body; };
const has = (v, words) => JSON.stringify(v ?? null).includes(words);
const CASES = [true, false].flatMap((db) => ['yes', 'no'].map((reach) => ({ db, reach, name: `${reach === 'yes' ? 'in a shared reach' : 'in a personal reach'}, ${db ? 'with a database' : 'without a database'}` })));
const SPACE = 'sp_ana001'; // Ana's browser: she is the first to use it

describe('a browser\'s space is the person\'s who first used it', () => {
  for (const { db, reach, name } of CASES) {
    test(`a second person who names it reads none of its threads, versions and sets, and what they keep there is theirs alone (${name})`, async () => {
      const ctx = world({ db, reach }); await say(ctx, 'ana', 'Ana wrote this', SPACE);
      ctx.store.map.set(`views:${PID}:${SPACE}`, JSON.stringify([{ id: 'v_ana1', name: 'Ana kept this version', threads: [] }]));
      ctx.store.map.set(`variants:${PID}:${SPACE}`, JSON.stringify([{ id: 'vs_ana1', name: 'Ana made this set', variants: [] }]));
      const hers = await page(ctx, 'ana', SPACE); assert.ok(has(hers.threads, 'Ana wrote this') && has(hers.views, 'v_ana1'), 'she has what she kept');
      assert.ok(has((await as(ctx, 'ana', 'variants', {}, SPACE)).body, 'vs_ana1'));
      // Ben names her space: on the page, by the thread list, by the sets
      const his = await page(ctx, 'ben', SPACE); assert.deepEqual(his.threads, []); assert.deepEqual(his.views, []);
      const listed = await signedIn({ method: 'GET', route: 'threads', body: {}, query: { url: URL_ATTEND, who: 'ben', space: SPACE } }, ctx); assert.deepEqual(listed.body.threads, []);
      assert.ok(!has((await as(ctx, 'ben', 'variants', {}, SPACE)).body, 'vs_ana1'));
      // what he does there touches nothing of hers: a comment of his own, her thread asked away by its id, the page reset
      await say(ctx, 'ben', 'Ben wrote this', SPACE); const id = hers.threads[0].id;
      await as(ctx, 'ben', 'thread/delete', { threadId: id }, SPACE); await as(ctx, 'ben', 'thread/resolve', { threadId: id }, SPACE);
      const after = await page(ctx, 'ana', SPACE); assert.equal(after.threads.length, 1); assert.ok(has(after.threads, 'Ana wrote this') && !has(after.threads, 'Ben wrote this')); assert.ok(!after.threads[0].resolved);
      const own = await page(ctx, 'ben', SPACE); assert.ok(has(own.threads, 'Ben wrote this') && !has(own.threads, 'Ana wrote this'), 'he finds his own there');
      assert.equal((await as(ctx, 'ben', 'reset', {}, SPACE)).status, 200); assert.deepEqual((await page(ctx, 'ben', SPACE)).threads, []);
      const kept = await page(ctx, 'ana', SPACE); assert.ok(has(kept.threads, 'Ana wrote this') && has(kept.views, 'v_ana1'), 'his reset left hers');
      // (the keys: hers as written, his under a name no request can send)
      assert.ok(has(raw(ctx, `threads:${PID}:${SPACE}`), 'Ana wrote this')); assert.ok([...ctx.store.map.keys()].some((k) => k.startsWith(`threads:${PID}:${SPACE}:me~`)));
    });

    test(`the first person is served as before, in each of their browsers (${name})`, async () => {
      const ctx = world({ db, reach }); await say(ctx, 'ana', 'From her laptop', SPACE); await say(ctx, 'ana', 'From her desktop', 'sp_ana002');
      assert.ok(has(raw(ctx, `threads:${PID}:${SPACE}`), 'From her laptop')); assert.ok(has(raw(ctx, `threads:${PID}:sp_ana002`), 'From her desktop'));
      const a = await page(ctx, 'ana', SPACE); const b = await page(ctx, 'ana', 'sp_ana002');
      assert.ok(has(a.threads, 'From her laptop') && !has(a.threads, 'From her desktop')); assert.ok(has(b.threads, 'From her desktop') && !has(b.threads, 'From her laptop'));
      await say(ctx, 'ben', 'Ben, in between', 'sp_ana002'); assert.equal((await page(ctx, 'ana', 'sp_ana002')).threads.length, 1);
    });

    test(`everything deleted by a person who names someone else's space deletes nothing of theirs (${name})`, async () => {
      const ctx = world({ db, reach }); await say(ctx, 'ana', 'Ana wrote this', SPACE); await say(ctx, 'ben', 'Ben, at home', 'sp_ben001'); await say(ctx, 'ben', 'Ben, in her space', SPACE);
      ctx.store.map.set(`board:${SPACE}`, JSON.stringify([{ id: 'r_ana1', kind: 'note', title: 'Ana pinned this', at: '2026-01-01T00:00:00.000Z' }]));
      const r = await as(ctx, 'ben', 'memory/forget', { all: true, board: SPACE }, SPACE); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(has(raw(ctx, `board:${SPACE}`), 'Ana pinned this'), 'her board, named by her space, stays');
      assert.ok(has((await page(ctx, 'ana', SPACE)).threads, 'Ana wrote this'), 'hers is still there');
      assert.ok(![...ctx.store.map.entries()].some(([k, v]) => /^threads:/.test(k) && v.includes('Ben')), 'and all of his is gone, wherever he kept it');
    });

    test(`after a person deletes everything of theirs, the name of their space stays taken, by nobody: whoever names it then, they too, has a space of their own behind it, and what a second person kept there is still theirs (${name})`, async () => {
      const ctx = world({ db, reach }); await say(ctx, 'ana', 'Ana wrote this', SPACE); await say(ctx, 'ben', 'Ben, behind her name', SPACE);
      assert.equal((await as(ctx, 'ana', 'memory/forget', { all: true }, SPACE)).status, 200); assert.equal(raw(ctx, `threads:${PID}:${SPACE}`), null);
      assert.ok(has((await page(ctx, 'ben', SPACE)).threads, 'Ben, behind her name'), 'his is where he left it');
      await say(ctx, 'ben', 'Ben, once more', SPACE); assert.equal(raw(ctx, `threads:${PID}:${SPACE}`), null, 'nobody has the name itself again');
      assert.deepEqual((await page(ctx, 'ana', SPACE)).threads, [], 'back in that browser she starts empty'); await say(ctx, 'ana', 'Ana, again', SPACE);
      assert.ok(has((await page(ctx, 'ana', SPACE)).threads, 'Ana, again')); assert.ok(!has((await page(ctx, 'ben', SPACE)).threads, 'Ana, again')); assert.equal(raw(ctx, `threads:${PID}:${SPACE}`), null);
      // (what says the name is taken keeps nothing of who had it)
      const left = db ? await ctx.db.prepare('SELECT owner FROM spaces WHERE space = ?').bind(SPACE).first() : raw(ctx, `space:${SPACE}`);
      assert.ok(left, 'the name is still taken'); assert.ok(!/U_ANA|me~/.test(JSON.stringify(left)), JSON.stringify(left));
    });

    test(`with no board of their own named, a person in someone else's space has their own board (${name})`, async () => {
      const ctx = world({ db, reach }); await say(ctx, 'ana', 'Ana wrote this', SPACE);
      ctx.store.map.set(`board:${SPACE}`, JSON.stringify([{ id: 'r_ana1', kind: 'note', title: 'Ana pinned this', at: '2026-01-01T00:00:00.000Z' }]));
      assert.ok(has((await as(ctx, 'ana', 'board', {}, SPACE)).body, 'Ana pinned this')); assert.ok(!has((await as(ctx, 'ben', 'board', {}, SPACE)).body, 'Ana pinned this'));
      // (without the extension the overlay names the board by the space's own name: it follows the space)
      assert.ok(has((await as(ctx, 'ana', 'board', { board: SPACE }, SPACE)).body, 'Ana pinned this')); assert.ok(!has((await as(ctx, 'ben', 'board', { board: SPACE }, SPACE)).body, 'Ana pinned this'));
      // (a board named by a space that someone else has, sent with another space or with none, is not theirs either; from her other browser it is hers)
      for (const space of ['sp_ben001', '']) assert.ok(!has((await as(ctx, 'ben', 'board', { board: SPACE }, space)).body, 'Ana pinned this'), `space: ${space || 'none'}`);
      assert.ok(has((await as(ctx, 'ana', 'board', { board: SPACE }, 'sp_ana002')).body, 'Ana pinned this'));
    });
  }

  test('without a database the store keeps who has a space, by their own id only; with one the database does', async () => {
    const ctx = world(); await say(ctx, 'ana', 'Ana wrote this', SPACE); const claim = raw(ctx, `space:${SPACE}`);
    assert.match(claim.me, PERSONAL_ID); assert.ok(!/ana@example\.com|U_ANA|Ana/.test(JSON.stringify(claim)));
    assert.ok(GLOBAL.test(`space:${SPACE}`), 'it is not a site\'s data'); assert.equal(isContentKey(`space:${SPACE}`), false, 'and keeps no end');
    await say(ctx, 'ben', 'Ben wrote this', SPACE); assert.deepEqual(raw(ctx, `space:${SPACE}`), claim, 'the second to come changes nothing of it');
    const withDb = world({ db: true }); await say(withDb, 'ana', 'Ana wrote this', SPACE); assert.equal(raw(withDb, `space:${SPACE}`), null);
    assert.equal((await withDb.db.prepare('SELECT owner FROM spaces WHERE space = ?').bind(SPACE).first()).owner, 'p:U_ANA');
  });

  test('the files a person attached are looked for on the board the request has, never on one it names that is someone else\'s space', async () => {
    for (const db of [true, false]) { const ctx = world({ db }); const base = ctx.store; let asked = 0; ctx.llm = { complete: async () => { asked += 1; throw new Error('no model here'); }, stream: async function* () { asked += 1; throw new Error('no model here'); } };
      await say(ctx, 'ana', 'Ana wrote this', SPACE); const file = await boardSave({ ...ctx, store: base }, SPACE, { attach: true, label: 'notes.md', text: 'Ana attached this' });
      const r = await as(ctx, 'ben', 'findings/attachments', { board: SPACE, refs: [file.id], refsAs: { [file.id]: 'evidence' } }, SPACE);
      assert.equal(r.status, 404, `${db ? 'with' : 'without'} a database: ${JSON.stringify(r.body)}`); assert.equal(asked, 0, 'nothing of her file went to the model'); }
  });

  test('everything deleted without a database reads each claim the store keeps once', async () => {
    const ctx = world(); const base = ctx.store; await say(ctx, 'ana', 'Ana wrote this', SPACE); await say(ctx, 'ben', 'Ben, at home', 'sp_ben001');
    const reads = new Map(); const get = base.get; base.get = async (k) => { if (String(k).startsWith('space:')) reads.set(k, (reads.get(k) || 0) + 1); return get(k); };
    try { assert.equal((await as(ctx, 'ana', 'memory/forget', { all: true }, SPACE)).status, 200); } finally { base.get = get; }
    assert.deepEqual([...reads.entries()].sort(), [[`space:${SPACE}`, 1], ['space:sp_ben001', 1]]);
  });

  test('with no people, a space is shared by whoever names it, as before, and nobody has it', async () => {
    for (const db of [true, false]) { const ctx = { ...makeCtx(), ...(db ? { db: nodeDb(':memory:') } : {}) };
      assert.equal((await post(ctx, 'threads', { space: 'sp_desk0001', selector: 'main h1', text: 'From one window' })).status, 200);
      assert.equal((await post(ctx, 'threads', { space: 'sp_desk0001', selector: 'main h1', text: 'From another' })).status, 200);
      const p = (await post(ctx, 'identify', { space: 'sp_desk0001' })).body; assert.ok(has(p.threads, 'From one window') && has(p.threads, 'From another'));
      assert.equal(raw(ctx, `threads:${PID}:sp_desk0001`).length, 2); assert.ok(![...ctx.store.map.keys()].some((k) => k.startsWith('space:') || k.includes('me~'))); }
  });
});

describe('what changes a page is asked with a POST', () => {
  test('a reset, or an uploaded design system\'s removal, asked with a GET changes nothing', async () => {
    const ctx = world(); await say(ctx, 'ana', 'Ana wrote this', SPACE); const get = (route) => signedIn({ method: 'GET', route, body: {}, query: { url: URL_ATTEND, who: 'ana', space: SPACE } }, ctx);
    ctx.store.map.set('design-upload:example/demo', JSON.stringify({ files: {}, sha: 'abc', by: 'Ana' })); const uploads = () => [...ctx.store.map.entries()].filter(([k, v]) => /upload/.test(k) && v !== 'null').length;
    assert.equal((await get('reset')).status, 405); assert.ok(has((await page(ctx, 'ana', SPACE)).threads, 'Ana wrote this'));
    const before = uploads(); assert.equal((await get('design/remove')).status, 405); assert.equal(uploads(), before);
    assert.equal((await as(ctx, 'ana', 'reset', {}, SPACE)).status, 200); assert.deepEqual((await page(ctx, 'ana', SPACE)).threads, []);
    assert.equal((await as(ctx, 'ana', 'design/remove', {}, SPACE)).status, 200);
  });
});

// The overlay's own piece (overlay.js: spaceOf), run here with a made-up browser: which space a page's overlay takes
describe('the space the overlay takes', () => {
  const src = fs.readFileSync(new URL('../../overlay/src/overlay.js', import.meta.url), 'utf8'); const line = /^\s*const spaceOf = .*$/m.exec(src)?.[0] || '';
  // eslint-disable-next-line no-new-func
  const spaceOf = line ? new Function(`${line}; return spaceOf;`)() : null;
  const random = (a) => crypto.getRandomValues(a);
  test('a new one is sp_ and 20 letters and digits from the browser\'s random source, never the same twice', () => {
    assert.ok(spaceOf, 'overlay.js has the piece'); const made = new Set(); let asked = 0; const counted = (a) => { asked += a.length; return random(a); };
    for (let i = 0; i < 200; i += 1) { const v = spaceOf({ kept: null, address: '', random: counted }); assert.match(v, /^sp_[a-z0-9]{20}$/); made.add(v); }
    assert.equal(made.size, 200); assert.ok(asked >= 200 * 20, 'every character comes from it');
    assert.ok(!/Math\.random/.test(line));
  });
  test('a space in the address never replaces the one the browser keeps', () => {
    assert.ok(spaceOf); for (const address of ['#space=sp_fromalink1', '&?space=sp_fromalink1', '#x=1&space=sp_fromalink1']) assert.equal(spaceOf({ kept: 'sp_kept00001', address, random }), 'sp_kept00001');
  });
  test('put there by the extension, it takes none from the address; a page that mounts it itself still names one when none is kept', () => {
    assert.ok(spaceOf); assert.match(spaceOf({ kept: null, address: '#space=sp_fromalink1', extension: true, random }), /^sp_[a-z0-9]{20}$/);
    assert.equal(spaceOf({ kept: null, address: '#space=sp_fromalink1', extension: false, random }), 'sp_fromalink1');
    assert.equal(spaceOf({ kept: null, address: '&?space=team-desk', extension: false, random }), 'team-desk');
  });
});

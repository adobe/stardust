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
// The limits on model use when requests come at the same moment (model-usage.mjs): the hour's count and its check are one step, so a
// limit of three admits three of twelve sent at once, with a database that answers after a few milliseconds (as one over the network
// does) and with none inside one process. The day's cap holds for what is going on too: a request holds an estimate of its cost from
// its admission until it ends (or the run it started settles), and what is held counts with what was spent. A person's own week (and day,
// when set): refused before the model is called, with when it starts again; their share in usage/mine; kept through a delete.
// An engine run is looked at while it goes on: over what a run may cost or last, or once the day has reached its cap, it is stopped;
// what it holds is raised to what it has cost so far, and a run that needs more than it held is stopped when there is no room for it.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, engineSettle } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { usageFor, usageStore, limitsOf } from '../src/model-usage.mjs';
import * as proxy from '../../worker/src/engine-proxy.mjs';
import { makeCtx, quiet, URL_ATTEND, THREADS_KEY, PID } from './helpers.mjs';

const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' }, cy: { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
const as = (ctx, who, route, body = {}) => quiet(() => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {} }, ctx));
// Thursday 17 December 2026, 10:00 UTC; a test turns the clock
const T0 = Date.UTC(2026, 11, 17, 10, 0, 0);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// a database whose every statement and batch answers after a few milliseconds, as one reached over the network does
const INNER = Symbol('inner');
const slowDb = (db, ms = 3) => { const wrap = (st) => ({ [INNER]: st, bind: (...a) => wrap(st.bind(...a)), first: async () => { await sleep(ms); return st.first(); }, all: async () => { await sleep(ms); return st.all(); }, run: async () => { await sleep(ms); return st.run(); } });
  return { prepare: (sql) => wrap(db.prepare(sql)), batch: async (list) => { await sleep(ms); return db.batch(list.map((s) => s[INNER])); } }; };
// a store whose every read and write answers after a few milliseconds
const slowStore = (store, ms = 3) => ({ ...store, get: async (k) => { await sleep(ms); return store.get(k); }, put: async (...a) => { await sleep(ms); return store.put(...a); } });
const ctxOf = ({ env = {}, llm = null, db = true, slow = true, seed = {} } = {}) => { const c = { ...makeCtx({ seed, env, llm }), at: T0 }; if (db) c.db = slow ? slowDb(nodeDb(':memory:')) : nodeDb(':memory:'); else if (slow) c.store = slowStore(c.store); c.clock = () => c.at; return c; };
// a person's request as the module sees it: admitted (null) or refused
const ask = (ctx, who, route = 'fix', body = {}, weight = 'main') => { const u = usageFor({ ...ctx, user: PEOPLE[who], space: `sp_${who}1` }, { route, body, site: 'example.com' }); return u.admit(weight).then((no) => ({ u, no })); };
const burst = async (n, one) => { const out = await Promise.all(Array.from({ length: n }, () => one())); return { passed: out.filter((x) => !x.no).length, refused: out.filter((x) => x.no) }; };

describe('requests an hour, sent at the same moment', () => {
  for (const db of [true, false]) {
    test(`${db ? 'a database that answers after a few milliseconds' : 'no database, inside one process'}: with a limit of three an hour, three of twelve sent at once are admitted, and none of the next twelve`, async () => {
      const ctx = ctxOf({ db, env: { SL_RATE_HOUR: '3' } }); const first = await burst(12, () => ask(ctx, 'ana'));
      assert.equal(first.passed, 3); assert.deepEqual([...new Set(first.refused.map((x) => `${x.no.status} ${x.no.code}`))], ['429 rate']); assert.equal(first.refused[0].no.retryAt, new Date(T0 + 3600e3).toISOString());
      assert.equal((await burst(12, () => ask(ctx, 'ana'))).passed, 0, 'every request of the first burst was counted');
      assert.equal((await burst(12, () => ask(ctx, 'ben'))).passed, 3, 'another person has their own hour');
      ctx.at = T0 + 3600e3 + 1000; assert.equal((await burst(12, () => ask(ctx, 'ana'))).passed, 3, 'the hour has passed'); });
    test(`${db ? 'a database that answers after a few milliseconds' : 'no database, inside one process'}: the overlay's own helpers the same way, five times as many`, async () => {
      const ctx = ctxOf({ db, env: { SL_RATE_HOUR: '1' } }); assert.equal((await burst(12, () => ask(ctx, 'ana', 'suggest', {}, 'light'))).passed, 5); assert.equal((await burst(4, () => ask(ctx, 'ana'))).passed, 1, 'helpers do not use up the person\'s own requests'); });
  }
  test('through the routes: twelve replies at once with a limit of three, nine answered 429', async () => {
    const ctx = ctxOf({ env: { SL_RATE_HOUR: '3' }, seed: { [THREADS_KEY]: [] } }); const out = await Promise.all(Array.from({ length: 12 }, () => as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' })));
    assert.equal(out.filter((r) => r.status === 429).length, 9); assert.equal(out.filter((r) => r.status === 429 && r.body.code === 'rate' && r.body.retryAt).length, 9); });
});

// a model that answers at once and says what it used: so many dollars on the default model (4 dollars a million input tokens)
const costly = (dollars) => ({ input_tokens: dollars * 250000, output_tokens: 0 });
const model = (usage = costly(1), seen = []) => ({ seen, providers: { claude: { via: 'test' } }, messages: { create: async (p) => { seen.push(p); return { content: [{ type: 'text', text: '{}' }], model: 'as-served', usage, stop_reason: 'end_turn' }; } } });
const spend = async (u, dollars) => { await u.metered(model(costly(dollars))).messages.create({ model: 'claude-opus-5-5', messages: [] }); await u.settled(); };
const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-0 .cards', label: 'Cards', createdAt: '2026-12-12T10:00:00.000Z', entries: [{ id: 'e_d1', author: 'designer', text: '2 new variants', at: '2026-12-12T10:00:00.000Z' }] });

describe('the day\'s cap, with what is going on', () => {
  for (const db of [true, false]) { const where = db ? 'a database that answers after a few milliseconds' : 'no database, inside one process';
    test(`${where}: with a cap of 10 dollars and requests estimated at 4, two of five started together are admitted; one that ends for less gives its room back`, async () => {
      const ctx = ctxOf({ db, env: { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"fix":4}' } }); const out = await Promise.all(['ana', 'ben', 'cy', 'ana', 'ben'].map((who) => ask(ctx, who)));
      const went = out.filter((x) => !x.no); assert.equal(went.length, 2); const { no } = out.find((x) => x.no); assert.deepEqual([no.status, no.code], [503, 'day-cap']); assert.ok(no.retryAt && no.error, JSON.stringify(no));
      // the first ends, having cost 1 dollar: its 4 come back. 1 spent and 4 held: one more of 4 fits, and then none
      await spend(went[0].u, 1); await went[0].u.release(); await went[0].u.settled();
      assert.equal((await ask(ctx, 'cy')).no, null); const full = (await ask(ctx, 'cy')).no; assert.equal(full?.code, 'day-cap'); assert.match(full.error, /work going on now holds the rest/); assert.equal(full.retryAt, new Date(T0 + 5 * 60e3).toISOString()); });
    test(`${where}: what a request holds and never gives back ends by itself after its time`, async () => {
      const ctx = ctxOf({ db, env: { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"fix":4}', SL_RESERVE_TTL_S: '600', SL_RUN_MAX_S: 'off' } }); assert.equal((await ask(ctx, 'ana')).no, null); assert.equal((await ask(ctx, 'ben')).no, null);
      assert.equal((await ask(ctx, 'cy')).no?.code, 'day-cap'); ctx.at += 599e3; assert.equal((await ask(ctx, 'cy')).no?.code, 'day-cap'); ctx.at += 2e3; assert.equal((await ask(ctx, 'cy')).no, null); });
    test(`${where}: calls that end at the same moment are each counted in the day's sum`, async () => {
      const ctx = ctxOf({ db, env: { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"fix":0.5}' } }); const us = []; for (const who of ['ana', 'ben', 'cy', 'ana']) us.push((await ask(ctx, who)).u);
      await Promise.all(us.map((u) => spend(u, 3))); const next = await ask(ctx, 'ben'); assert.deepEqual([next.no?.status, next.no?.code], [503, 'day-cap']); assert.match(next.no.error, /midnight UTC/); assert.equal(next.no.retryAt, '2026-12-18T00:00:00.000Z'); });
  }
  test('through the routes: a request that fails before the model is called gives back what it held', async () => {
    const llm = model(); const ctx = ctxOf({ env: { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"comment":4,"fix":4}' }, llm, seed: { [THREADS_KEY]: [] } }); const reply = () => as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' });
    const ben = await ask(ctx, 'ben'); const cy = await ask(ctx, 'cy'); assert.equal(cy.no, null); const full = await reply(); assert.equal(full.status, 503); assert.equal(full.body.code, 'day-cap'); assert.ok(full.body.retryAt);
    await ben.u.release(); await ben.u.settled();
    for (let i = 0; i < 3; i += 1) { const r = await reply(); assert.notEqual(r.status, 503, `reply ${i + 1} to a thread that is not there`); await ctx.usage.settled(); } assert.equal(llm.seen.length, 0); assert.equal((await ask(ctx, 'ben')).no, null); });
  test('a request that starts a run leaves what it holds with the run: it is given back when the run settles, with the run\'s real cost in its place', async () => {
    const ctx = ctxOf({ slow: false, env: { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"fix":4}' }, seed: { [THREADS_KEY]: [thread()] } }); const a = await ask(ctx, 'ana'); const tag = a.u.tag(); assert.equal(tag.reserved, a.u.run);
    a.u.withRun(); await a.u.release(); await a.u.settled(); assert.equal((await ask(ctx, 'ben')).no, null); assert.equal((await ask(ctx, 'cy')).no?.code, 'day-cap', 'the run still holds its 4 after the request has ended');
    const engine = { wait: async () => ({ status: 'done', answer: 9 }), answer: async () => 'Made.', usage: async () => [{ id: 1, at: T0 + 1000, model: 'claude-opus-5-5', usage: { input: 250000, output: 0, cacheRead: 0, cacheWrite: 0 } }] };
    await quiet(() => engineSettle({ store: ctx.store, env: ctx.env, space: '', db: ctx.db }, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1, usage: tag }));
    assert.equal((await ask(ctx, 'cy')).no, null, '1 spent and 4 held by the other: 4 more fit'); });
});

describe('a person\'s own week', () => {
  for (const db of [true, false]) { const where = db ? 'a database that answers after a few milliseconds' : 'no database, inside one process';
    test(`${where}: a person at their week's limit is refused before the model is called, with the Monday it starts again; another is not, nor one with a limit of their own; their share is in usage/mine, said from 80%; a delete frees nothing`, async () => {
      const llm = model(); const ctx = ctxOf({ db, llm, seed: { [THREADS_KEY]: [] }, env: { SL_WEEK_CAP_USD: '5', SL_WEEK_CAPS_USD: '{"cy@example.com":50}', SL_ESTIMATES_USD: '{"main":0.1,"light":0.01}' } });
      const reply = (who) => as(ctx, who, 'reply', { threadId: 't_none', text: 'x' }); const mine = async (who) => (await as(ctx, who, 'usage/mine')).body.week;
      const fresh = await mine('ben'); assert.deepEqual([fresh.share, fresh.left, fresh.warn, fresh.resets, fresh.note], [0, 1, false, '2026-12-21T00:00:00.000Z', undefined]);
      for (const [who, dollars] of [['ana', 5], ['ben', 4.1], ['cy', 6]]) { const { u, no } = await ask(ctx, who); assert.equal(no, null); await spend(u, dollars); await u.release(); await u.settled(); }
      const no = await reply('ana'); assert.equal(no.status, 429); assert.equal(no.body.code, 'week-cap'); assert.equal(no.body.retryAt, '2026-12-21T00:00:00.000Z'); assert.match(no.body.error, /used your share .* this week: it starts again on Monday 21 December/); assert.equal(llm.seen.length, 0);
      assert.equal((await ask(ctx, 'ana', 'suggest', {}, 'light')).no?.code, 'week-cap', 'the helpers too');
      assert.notEqual((await reply('ben')).status, 429, 'the week is each person\'s own'); assert.notEqual((await reply('cy')).status, 429, 'a person with a limit of their own');
      const hers = await mine('ana'); assert.deepEqual([hers.share, hers.left, hers.warn, hers.resets], [1, 0, true, '2026-12-21T00:00:00.000Z']); assert.match(hers.note, /all of your share .* this week.*Monday 21 December/);
      const his = await mine('ben'); assert.deepEqual([his.share, his.warn], [0.82, true]); assert.match(his.note, /82% of your share/); assert.equal((await mine('cy')).share, 0.12); assert.equal((await mine('cy')).warn, false);
      assert.equal((await as(ctx, 'ana', 'memory/forget', { all: true })).status, 200); const again = await reply('ana'); assert.equal(again.status, 429, 'what she used this week still counts'); assert.equal(again.body.code, 'week-cap'); assert.equal((await mine('ana')).share, 1);
      ctx.at = Date.UTC(2026, 11, 21, 0, 0, 1); assert.notEqual((await reply('ana')).status, 429, 'Monday, 00:00 UTC'); assert.equal((await mine('ana')).share, 0); });
    test(`${where}: requests of one person started together hold their estimates against the week: no more are admitted than it has room for`, async () => {
      const ctx = ctxOf({ db, env: { SL_WEEK_CAP_USD: '5', SL_ESTIMATES_USD: '{"fix":1}' } }); const first = await burst(12, () => ask(ctx, 'ana')); assert.equal(first.passed, 5);
      assert.match(first.refused[0].no.error, /left of your share .* this week is less than this request may need/); assert.equal((await burst(3, () => ask(ctx, 'ben'))).passed, 3); });
    test(`${where}: a person's own day, when one is set: refused until midnight UTC, the others are not`, async () => {
      const ctx = ctxOf({ db, env: { SL_PERSON_DAY_CAP_USD: '2', SL_ESTIMATES_USD: '{"fix":0.5}' } }); assert.equal((await burst(12, () => ask(ctx, 'ana'))).passed, 4); const { u } = await ask(ctx, 'ben'); await spend(u, 2); await u.release(); await u.settled();
      const { no } = await ask(ctx, 'ben'); assert.deepEqual([no.status, no.code, no.retryAt], [429, 'person-day', '2026-12-18T00:00:00.000Z']); assert.match(no.error, /used your share .* today: it is free again at midnight UTC, in 14 hours/); assert.equal((await ask(ctx, 'cy')).no, null);
      ctx.at = Date.UTC(2026, 11, 18, 0, 0, 1); assert.equal((await ask(ctx, 'ben')).no, null); });
  }
  test('no week\'s limit and no day of one\'s own unless set: usage/mine says no share', async () => {
    const ctx = ctxOf({ slow: false, env: {} }); const { u } = await ask(ctx, 'ana'); await spend(u, 900); assert.equal((await ask(ctx, 'ana')).no, null); const week = (await as(ctx, 'ana', 'usage/mine')).body.week; assert.equal(week.share, undefined); assert.equal(week.warn, undefined); });
});

// a run that goes on until it is stopped (or ended by the test), with the model calls it has made so far
const running = () => { let finish; const done = new Promise((ok) => { finish = ok; }); return { calls: [], stopped: 0, finish, wait: () => done, answer: async () => 'Made.', usage: async function usage() { return this.calls; }, async stop() { this.stopped += 1; finish({ status: 'aborted', reason: 'aborted' }); return true; } }; };
const call = (dollars, id = 1) => ({ id, at: T0, model: 'claude-opus-5-5', usage: { input: dollars * 250000, output: 0, cacheRead: 0, cacheWrite: 0 } });
// (a run the engine never ends is given up after a second, so a test of it fails instead of waiting)
const settle = (ctx, engine, env) => { const gaveUp = setTimeout(() => engine.finish({ status: 'error', reason: 'never stopped' }), 1000); return quiet(() => engineSettle({ store: ctx.store, env, space: '', db: ctx.db }, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1 })).finally(() => clearTimeout(gaveUp)); };

describe('an engine run, while it goes on', () => {
  const ctxRun = (env = {}) => ctxOf({ slow: false, env, seed: { [THREADS_KEY]: [thread()] } });
  test('a run that has cost more than one run may is stopped, and its closing entry says why', async () => {
    const env = { SL_RUN_MAX_USD: '2', SL_RUN_CHECK_S: '0.02' }; const ctx = ctxRun(env); const engine = running(); engine.calls.push(call(1.5, 1)); const settled = settle(ctx, engine, env);
    await sleep(70); assert.equal(engine.stopped, 0, '1.5 dollars so far: it goes on'); engine.calls.push(call(1, 2)); const out = await settled;
    assert.equal(engine.stopped, 1); assert.match(out.entry.text, /Stopped here: this run has used as much of the model as one run may\. What it made so far is kept\./); assert.equal(out.thread.engine.done, true); });
  test('a run that goes on longer than one run may is stopped', async () => {
    const env = { SL_RUN_MAX_S: '0.05', SL_RUN_CHECK_S: '0.02' }; const engine = running(); const out = await settle(ctxRun(env), engine, env); assert.equal(engine.stopped, 1); assert.match(out.entry.text, /Stopped here: this run went on .* the longest one run may/); });
  test('a run that goes on after the day has reached its cap is stopped', async () => {
    const env = { SL_DAILY_CAP_USD: '3', SL_ESTIMATES_USD: '{"fix":0.5}', SL_RUN_CHECK_S: '0.02' }; const ctx = ctxRun(env); const engine = running(); const settled = settle(ctx, engine, env);
    await sleep(70); assert.equal(engine.stopped, 0); const { u } = await ask(ctx, 'ben'); ctx.at = Date.now(); await spend(u, 3.2); const out = await settled; assert.equal(engine.stopped, 1); assert.match(out.entry.text, /Stopped here: Stardust has used its model budget for today, for everyone/); });
  test('a run within what a run may cost and last is left to end by itself', async () => {
    const env = { SL_RUN_MAX_USD: '2', SL_RUN_MAX_S: '30', SL_DAILY_CAP_USD: '3', SL_RUN_CHECK_S: '0.02' }; const engine = running(); engine.calls.push(call(1)); const settled = settle(ctxRun(env), engine, env);
    await sleep(70); engine.finish({ status: 'done', answer: 9 }); const out = await settled; assert.equal(engine.stopped, 0); assert.equal(out.entry.text, 'Made.'); });
});

// a run of its own conversation, settled where the engine lives with what its request left on it (tag)
const settleRun = (ctx, engine, env, sub, usage) => { const gaveUp = setTimeout(() => engine.finish({ status: 'error', reason: 'never stopped' }), 1000); return quiet(() => engineSettle({ store: ctx.store, env, space: '', db: ctx.db }, engine, { pageId: PID, threadId: 't_1', conv: sub, sub, usage })).finally(() => clearTimeout(gaveUp)); };
const heldNow = async (ctx) => Math.round((await usageStore({ db: ctx.db, store: ctx.store }).sums('', '', ctx.at)).held * 100) / 100;

describe('what a run holds follows what it has cost', () => {
  for (const db of [true, false]) { const where = db ? 'a database' : 'no database';
    test(`${where}: at each look a run's hold is raised to its cost so far, so the day's cap counts it before it settles; a run that needs more than it held is stopped when the day has no room for the rest, one within what it held goes on`, async () => {
      const env = { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"fix":4}', SL_RUN_CHECK_S: '0.02' }; const ctx = ctxOf({ db, slow: false, env, seed: { [THREADS_KEY]: [thread()] } }); ctx.at = Date.now();
      const a = await ask(ctx, 'ana'); const b = await ask(ctx, 'ben'); assert.equal(a.no || b.no, null); for (const x of [a, b]) { x.u.withRun(); await x.u.release(); } const runA = running(); const runB = running(); runA.calls.push(call(3)); runB.calls.push(call(1));
      const settledA = settleRun(ctx, runA, env, 1, a.u.tag()); const settledB = settleRun(ctx, runB, env, 2, b.u.tag()); await sleep(80); assert.equal(await heldNow(ctx), 8, 'both within the 4 they hold'); assert.equal(runA.stopped + runB.stopped, 0);
      runA.calls.push(call(2.5, 2)); await sleep(80); assert.equal(runA.stopped, 0, '5.5 and 4 held: the day has room'); assert.equal(await heldNow(ctx), 9.5, 'the hold is what the run has cost so far');
      runA.calls.push(call(2, 3)); const outA = await settledA; assert.equal(runA.stopped, 1); assert.match(outA.entry.text, /Stopped here: this run needed more of the model than was set aside for it, and Stardust's model budget for today has no room left\. What it made so far is kept\./);
      assert.equal(runB.stopped, 0, 'the run within what it held goes on'); runB.finish({ status: 'done', answer: 9 }); assert.equal((await settledB).entry.text, 'Made.'); assert.equal(await heldNow(ctx), 0, 'both gave back what they held'); });
    test(`${where}: a run that has started is never stopped for its person's week: what it has cost so far counts toward it, so their next request is refused before it starts`, async () => {
      const env = { SL_WEEK_CAP_USD: '5', SL_ESTIMATES_USD: '{"fix":1}', SL_RUN_CHECK_S: '0.02' }; const ctx = ctxOf({ db, slow: false, env, seed: { [THREADS_KEY]: [thread()] } }); ctx.at = Date.now();
      const a = await ask(ctx, 'ana'); a.u.withRun(); const run = running(); run.calls.push(call(3)); const settled = settleRun(ctx, run, env, 1, a.u.tag()); await sleep(80); assert.equal(run.stopped, 0); assert.equal(await heldNow(ctx), 3);
      assert.equal((await ask(ctx, 'ana')).no, null, '3 held and 1 more: within her 5'); assert.equal((await ask(ctx, 'ana')).no, null); assert.equal((await ask(ctx, 'ana')).no?.code, 'week-cap', 'the run\'s cost so far counts toward her week');
      run.calls.push(call(1.5, 2)); await sleep(80); assert.equal(run.stopped, 0, '4.5 and 2 held, over her 5: the run goes on'); assert.equal(await heldNow(ctx), 6.5, 'its hold is what it has cost so far'); assert.equal((await ask(ctx, 'ana')).no?.code, 'week-cap');
      assert.equal((await ask(ctx, 'ben')).no, null, 'another person is not refused'); run.finish({ status: 'done', answer: 9 }); assert.equal((await settled).entry.text, 'Made.'); });
    test(`${where}: a run that has started is never stopped for its person's day`, async () => {
      const env = { SL_PERSON_DAY_CAP_USD: '2', SL_ESTIMATES_USD: '{"fix":1}', SL_RUN_CHECK_S: '0.02' }; const ctx = ctxOf({ db, slow: false, env, seed: { [THREADS_KEY]: [thread()] } }); ctx.at = Date.now();
      const a = await ask(ctx, 'ana'); a.u.withRun(); const run = running(); run.calls.push(call(3)); const settled = settleRun(ctx, run, env, 1, a.u.tag()); await sleep(80); assert.equal(run.stopped, 0); assert.equal(await heldNow(ctx), 3);
      assert.equal((await ask(ctx, 'ana')).no?.code, 'person-day', 'her next request is refused before it starts'); run.finish({ status: 'done', answer: 9 }); assert.equal((await settled).entry.text, 'Made.'); });
  }
  test('a hold lasts at least as long as a run may, and ten minutes more, whatever the setting says', () => {
    assert.equal(limitsOf({}).holdFor, 2400e3); assert.equal(limitsOf({ SL_RESERVE_TTL_S: '60' }).holdFor, 2400e3); assert.equal(limitsOf({ SL_RESERVE_TTL_S: '60', SL_RUN_MAX_S: '3600' }).holdFor, 4200e3);
    assert.equal(limitsOf({ SL_RESERVE_TTL_S: '7200' }).holdFor, 7200e3); assert.equal(limitsOf({ SL_RESERVE_TTL_S: '60', SL_RUN_MAX_S: 'off' }).holdFor, 60e3, 'no longest time for a run: the setting as given'); });
});

describe('what a request is taken for', () => {
  test('a variants request holds for the variants it will make, whatever output it names: each variant asked for, six when it does not say, one page when it changes the page', async () => {
    const ctx = ctxOf({ slow: false, env: { SL_DAILY_CAP_USD: '10' } }); const make = (body) => ask(ctx, 'ana', 'variants/make', body);
    assert.equal((await make({ output: 'block', n: 2 })).no, null); assert.equal(await heldNow(ctx), 1.2); assert.equal((await make({ output: 'changed-page', n: 6 })).no, null); assert.equal(await heldNow(ctx), 2.2);
    assert.equal((await make({ output: 'block' })).no, null); assert.equal(await heldNow(ctx), 5.8); assert.equal((await make({ output: 'anything' })).no, null); assert.equal(await heldNow(ctx), 9.4); assert.equal((await make({ output: 'block', n: 2 })).no?.code, 'day-cap'); });
  test('a route that starts model work is counted whatever the method it is asked by', async () => {
    const ctx = ctxOf({ slow: false, env: { SL_RATE_HOUR: '1' }, seed: { [THREADS_KEY]: [] } }); const by = (method) => quiet(() => signedIn({ method, route: 'fix', body: { url: URL_ATTEND, who: 'ana', space: 'sp_ana1' }, query: {} }, ctx));
    assert.notEqual((await by('GET')).status, 429); assert.equal((await by('GET')).status, 429); assert.equal((await by('PUT')).status, 429); assert.equal((await by('POST')).status, 429); });
  test('a named person\'s week: a value that is not a number leaves them the common limit; a name that is also a word of the language is not found by accident; a named person is not held to the common day', async () => {
    const env = { SL_WEEK_CAP_USD: '5', SL_PERSON_DAY_CAP_USD: '2', SL_WEEK_CAPS_USD: '{"ana@example.com":"lots","ben@example.com":-3,"cy@example.com":50}', SL_ESTIMATES_USD: '{"fix":0.1}' }; const ctx = ctxOf({ slow: false, env });
    assert.deepEqual({ ...limitsOf(env).weekCaps }, { 'cy@example.com': 50 }); const odd = (email) => { const u = usageFor({ ...ctx, user: { email, userId: `U_${email}`, via: 'session' }, space: 'sp_odd1' }, { route: 'fix' }); return u.admit('main').then((no) => ({ u, no })); };
    for (const who of ['ana', 'ben', 'cy']) { const { u, no } = await ask(ctx, who); assert.equal(no, null); await spend(u, 6); await u.release(); await u.settled(); }
    assert.equal((await ask(ctx, 'ana')).no?.code, 'week-cap'); assert.equal((await ask(ctx, 'ben')).no?.code, 'week-cap'); assert.equal((await ask(ctx, 'cy')).no, null, 'her own week of 50, and no common day');
    for (const email of ['constructor', '__proto__', 'toString']) { const { u, no } = await odd(email); assert.equal(no, null, email); await spend(u, 6); await u.release(); await u.settled(); assert.equal((await odd(email)).no?.code, 'week-cap', email); } });
  test('the engine\'s object on a Worker joins what the host adds with the deployment\'s own bindings: given as it is, or made from the deployment\'s environment; the deployment\'s own win', () => {
    assert.deepEqual(proxy.envWith({ A: '1', B: '2' }, { B: '3' }), { A: '1', B: '3' }); assert.deepEqual(proxy.envWith((env) => ({ A: env.CHANNEL === 'x' ? 'for x' : 'other', B: '2' }), { CHANNEL: 'x', B: '3' }), { A: 'for x', B: '3', CHANNEL: 'x' }); assert.deepEqual(proxy.envWith(undefined, { B: '3' }), { B: '3' }); });
});

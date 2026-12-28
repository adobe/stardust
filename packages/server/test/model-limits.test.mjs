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
// its admission until it ends (or the run it started settles), and what is held counts with what was spent.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, engineSettle } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { usageFor } from '../src/model-usage.mjs';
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
      const ctx = ctxOf({ db, env: { SL_DAILY_CAP_USD: '10', SL_ESTIMATES_USD: '{"fix":4}', SL_RESERVE_TTL_S: '600' } }); assert.equal((await ask(ctx, 'ana')).no, null); assert.equal((await ask(ctx, 'ben')).no, null);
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

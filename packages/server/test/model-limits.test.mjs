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
// does) and with none inside one process.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { usageFor } from '../src/model-usage.mjs';
import { makeCtx, quiet, URL_ATTEND, THREADS_KEY } from './helpers.mjs';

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

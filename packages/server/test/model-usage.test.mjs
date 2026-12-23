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
// Model use, recorded and bounded (model-usage.mjs): every model call leaves a row with its tokens and estimated cost, a single call's
// through the one client and an engine run's where the engine settles it; two people, one over a limit and one not (requests an hour,
// uploads); the day's cap for everyone, tripping and clearing at the day's turn; the same without a database (the store's sums).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, engineHost, engineSettle } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { tokensOf, costOf, weekOf, dayOf, limitsOf, usageFor, usageStore, noteEngineCalls, kindOf, b64Bytes } from '../src/model-usage.mjs';
import { PRICES, pricesFor, params, TASK } from '../src/models.mjs';
import { makeCtx, post, quiet, URL_ATTEND, PID, THREADS_KEY } from './helpers.mjs';

const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
const as = (ctx, who, route, body = {}) => quiet(() => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {} }, ctx));
// Thursday 17 December 2026, 10:00 UTC; a test turns the clock
const T0 = Date.UTC(2026, 11, 17, 10, 0, 0); const HOUR = 3600e3;
const ctxOf = ({ env = {}, llm = null, db = true, seed = {} } = {}) => { const c = { ...makeCtx({ seed, env, llm }), ...(db ? { db: nodeDb(':memory:') } : {}), at: T0 }; c.clock = () => c.at; return c; };
const calls = async (ctx, where = '1 = 1') => (await ctx.db.prepare(`SELECT * FROM usage_calls WHERE ${where} ORDER BY at, id`).all()).results;
// a model that answers at once, with the usage it says it had
const USAGE = { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 20000, cache_creation_input_tokens: 4000 };
const stub = (answer = '{"suggest":["Make the title bolder","Give the photo more room","Tune the gaps"]}', usage = USAGE, seen = []) => ({ seen, providers: { claude: { via: 'test' } },
  messages: { create: async (p) => { seen.push(p); return { content: [{ type: 'text', text: answer }], model: 'as-served', usage, stop_reason: 'end_turn' }; } } });
const suggest = (ctx, who) => as(ctx, who, 'suggest', { part: 'Hero', html: '<h1>Fly cargo</h1>' });
const png = (bytes) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(Math.max(0, bytes - 8), 7)]).toString('base64');
const image = (ctx, who, hash, bytes) => as(ctx, who, 'image', { hash, data: png(bytes) });

describe('tokens and their estimated cost', () => {
  test('each kind of token at its model\'s price; fast mode at its own; an hour\'s cache write at its own', () => {
    const t = { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6, cacheWrite1h: 0 };
    assert.deepEqual(costOf('claude-opus-5-5', t), { cost: 4 + 20 + 0.2 + 5, priced: true }); assert.deepEqual(costOf('claude-opus-5-5-fast', t), { cost: 8 + 40 + 0.4 + 10, priced: true });
    assert.equal(costOf('claude-opus-5-5', { input: 0, output: 0, cacheRead: 0, cacheWrite: 1e6, cacheWrite1h: 1e6 }).cost, 8);
    assert.equal(costOf('claude-opus-5-5', tokensOf(USAGE)).cost, (1200 * 4 + 300 * 20 + 20000 * 0.2 + 4000 * 5) / 1e6); });
  test('a model with no price counts its tokens and costs 0, and says so; a deployment sets its own prices', () => {
    assert.deepEqual(costOf('some-other-model', tokensOf(USAGE)), { cost: 0, priced: false });
    const p = pricesFor({ SL_PRICES: '{"some-other-model":{"input":1,"output":2},"claude-opus-5-5":{"output":25}}' }); assert.equal(costOf('some-other-model', { input: 2e6, output: 1e6, cacheRead: 0, cacheWrite: 0 }, p).cost, 4);
    assert.equal(p['claude-opus-5-5'].output, 25); assert.equal(p['claude-opus-5-5'].input, PRICES['claude-opus-5-5'].input); assert.equal(pricesFor({ SL_PRICES: 'not json' }), PRICES); });
  test('tokens read from the Messages API\'s usage and from what the engine keeps of a call', () => {
    assert.deepEqual(tokensOf({ ...USAGE, cache_creation: { ephemeral_1h_input_tokens: 1000 } }), { input: 1200, output: 300, cacheRead: 20000, cacheWrite: 4000, cacheWrite1h: 1000 });
    assert.deepEqual(tokensOf({ input: 2, output: 179, cacheRead: 24164, cacheWrite: 2478, cacheWrite1h: 0, totalTokens: 26823 }), { input: 2, output: 179, cacheRead: 24164, cacheWrite: 2478, cacheWrite1h: 0 });
    assert.deepEqual(tokensOf(null), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0 }); });
  test('a week is a calendar week from Monday 00:00 UTC', () => {
    assert.equal(weekOf(T0), '2026-12-14'); assert.equal(weekOf(Date.UTC(2026, 11, 14, 0, 0, 0)), '2026-12-14'); assert.equal(weekOf(Date.UTC(2026, 11, 13, 23, 59, 59)), '2026-12-07'); assert.equal(dayOf(T0), '2026-12-17'); });
  test('the kind of output, from the route and what the request asks', () => {
    assert.equal(kindOf('reply', {}), 'comment'); assert.equal(kindOf('reply', { reach: { canvas: 'cards' } }), 'block'); assert.equal(kindOf('variants/make', {}), 'variants'); assert.equal(kindOf('variants/make', { output: 'changed-page' }), 'changed-page');
    assert.equal(kindOf('page/new'), 'new-page'); assert.equal(kindOf('design/draft/migrate'), 'migration'); assert.equal(kindOf('design/draft/ask'), 'redesign'); assert.equal(kindOf('board/save'), 'board'); });
});

describe('a single model call leaves a row', () => {
  test('whose it is, the site, the route and task, the kind of output, the model asked for, its tokens and cost; the person reads their own sums', async () => {
    const llm = stub(); const ctx = ctxOf({ llm }); const r = await suggest(ctx, 'ana'); assert.equal(r.body.suggest.length, 3); await ctx.usage.settled();
    const [row, ...more] = await calls(ctx); assert.equal(more.length, 0);
    assert.deepEqual({ owner: row.owner, site: row.site, route: row.route, task: row.task, kind: row.kind, model: row.model, source: row.source, day: row.day, week: row.week },
      { owner: 'p:U_ANA', site: 'main--demo--example.aem.page', route: 'suggest', task: 'stardust.suggest', kind: 'suggest', model: 'claude-opus-5-5', source: 'call', day: '2026-12-17', week: '2026-12-14' });
    assert.deepEqual([row.input, row.output, row.cache_read, row.cache_write, row.priced], [1200, 300, 20000, 4000, 1]); assert.equal(row.cost, costOf('claude-opus-5-5', tokensOf(USAGE)).cost); assert.match(row.run, /^rq_/);
    assert.equal(Object.getOwnPropertySymbols(llm.seen[0]).length, 0, 'the task marker never reaches the model client'); assert.equal(params({}, 'stardust.suggest')[TASK], 'stardust.suggest');
    const mine = (await as(ctx, 'ana', 'usage/mine')).body; assert.equal(mine.week.since, '2026-12-14'); assert.equal(mine.week.calls, 1); assert.equal(mine.week.cost, row.cost); assert.deepEqual(mine.week.byKind.map((k) => [k.kind, k.calls, k.input]), [['suggest', 1, 1200]]);
    assert.equal(mine.today.calls, 1); assert.deepEqual(mine.limits, { requestsAnHour: 60, uploadBytes: 10 * 1024 * 1024, uploadsBytes: 200 * 1024 * 1024 });
    assert.equal((await as(ctx, 'ben', 'usage/mine')).body.week.calls, 0, 'another person sees none of it'); });
  test('a streamed call: its input when it starts, its output as it ends; a stream opened again is a call of its own; finalMessage() alone counts too', async () => {
    const ctx = ctxOf({}); ctx.user = PEOPLE.ana; ctx.space = 'sp_ana1'; const u = usageFor(ctx, { route: 'reply', body: { threadId: 't_9' }, site: 'example.com' });
    const events = [{ type: 'message_start', message: { usage: { input_tokens: 10, cache_read_input_tokens: 500, cache_creation_input_tokens: 0, output_tokens: 1 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'a' } }, { type: 'restart' },
      { type: 'message_start', message: { usage: { input_tokens: 10, cache_read_input_tokens: 500, cache_creation_input_tokens: 0, output_tokens: 1 } } }, { type: 'message_delta', usage: { output_tokens: 42, input_tokens: null } }, { type: 'message_stop' }];
    const inner = { messages: { create: async () => ({}), stream: () => ({ async* [Symbol.asyncIterator]() { yield* events; }, finalMessage: async () => ({ stop_reason: 'end_turn' }) }) } };
    const llm = u.metered(inner); const got = []; for await (const e of llm.messages.stream({ ...params(ctx, 'stardust.reply') })) got.push(e.type); assert.equal(got.length, events.length);
    assert.equal((await llm.messages.stream({ ...params(ctx, 'stardust.fix') }).finalMessage()).stop_reason, 'end_turn'); await u.settled();
    const rows = await calls(ctx); assert.deepEqual(rows.map((r) => [r.task, r.input, r.output, r.cache_read, r.kind, r.thread].join(' ')).sort(), ['stardust.fix 10 1 500 comment t_9', 'stardust.fix 10 42 500 comment t_9', 'stardust.reply 10 1 500 comment t_9', 'stardust.reply 10 42 500 comment t_9']);
    assert.equal(new Set(rows.map((r) => r.run)).size, 1, 'the calls of one request are one run'); });
});

describe('requests an hour, per person', () => {
  test('one person over the limit is refused before the model is called, with when it frees up; another is not; the hour passes', async () => {
    const llm = stub(); const ctx = ctxOf({ env: { SL_RATE_HOUR: '2' }, llm, seed: { [THREADS_KEY]: [] } }); const reply = (who) => as(ctx, who, 'reply', { threadId: 't_none', text: 'x' });
    assert.notEqual((await reply('ana')).status, 429); ctx.at += 10 * 60e3; assert.notEqual((await reply('ana')).status, 429); ctx.at += 10 * 60e3;
    const no = await reply('ana'); assert.equal(no.status, 429); assert.equal(no.body.code, 'rate'); assert.match(no.body.error, /2 requests to the model in an hour.*in 40 minutes/); assert.equal(no.body.retryAt, new Date(T0 + HOUR).toISOString());
    assert.equal(llm.seen.length, 0); assert.notEqual((await reply('ben')).status, 429, 'the limit is each person\'s own');
    ctx.at = T0 + HOUR + 1000; assert.notEqual((await reply('ana')).status, 429, 'the first request is an hour old'); assert.equal((await reply('ana')).status, 429); });
  test('the overlay\'s own helpers count apart, five times as many; over that, the model is not called', async () => {
    const llm = stub(); const ctx = ctxOf({ env: { SL_RATE_HOUR: '1' }, llm }); assert.deepEqual([limitsOf(ctx.env).hour, limitsOf(ctx.env).light], [1, 5]);
    for (let i = 0; i < 5; i += 1) assert.equal((await suggest(ctx, 'ana')).body.suggest.length, 3); assert.equal(llm.seen.length, 5);
    assert.deepEqual((await suggest(ctx, 'ana')).body.suggest, []); assert.equal(llm.seen.length, 5); assert.equal((await suggest(ctx, 'ben')).body.suggest.length, 3);
    assert.notEqual((await as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' })).status, 429, 'helpers do not use up the person\'s own requests'); });
  // the quick edit's call (tune/offer: tuners for a part with no request) is a helper's call too, kept under the kind of the tuners; over
  // the helpers' limit the model is not called and code answers, so the quick edit never ends empty-handed
  test('the quick edit is counted as a helper call of the kind tuners, never as a request of the person\'s hour', async () => {
    const llm = stub('{"tuners":[{"label":"Size","selector":".hero h1","property":"font-size"}]}'); const ctx = ctxOf({ env: { SL_RATE_HOUR: '1' }, llm });
    const quick = (who) => as(ctx, who, 'tune/offer', { part: 'Hero · heading', selector: '.hero h1', html: '<h1>Fly cargo</h1>' });
    for (let i = 0; i < 5; i += 1) assert.equal((await quick('ana')).body.from, 'model'); assert.equal(llm.seen.length, 5); await ctx.usage.settled();
    const rows = await calls(ctx); assert.equal(rows.length, 5); assert.deepEqual([...new Set(rows.map((r) => [r.route, r.task, r.kind].join(' · ')))], ['tune/offer · stardust.tuners · tuners']);
    const over = (await quick('ana')).body; assert.deepEqual([over.from, over.tuners.map((t) => t.property)], ['code', ['font-size', 'font-weight', 'line-height', 'color']], 'over the helpers\' limit: code answers, no call'); assert.equal(llm.seen.length, 5);
    assert.notEqual((await as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' })).status, 429, 'it does not use up the person\'s own requests'); });
  // act or ask's small call (part.mjs: a part found from words, where code found none) is a helper's call of the person's: counted with the
  // helpers, kept under its own kind; over the helpers' limit the model is not called and the person is asked to point
  test('finding a part from words is counted as a helper call, never as a request of the person\'s hour', async () => {
    const llm = stub('{"index": 1, "others": [], "why": "the hero"}'); const ctx = ctxOf({ env: { SL_RATE_HOUR: '1' }, llm });
    const page = { outline: '', index: { blocks: [{ block: 'hero', text: 'An opening', selector: 'main .hero', links: [], media: [], heads: [], ids: [] }], parts: [] } };
    const locate = (who, text = 'make the price table easier to scan') => as(ctx, who, 'ask/route', { text, where: 'page', page });
    for (let i = 0; i < 5; i += 1) assert.equal((await locate('ana')).body.act.selector, 'main .hero'); assert.equal(llm.seen.length, 5);
    const rows = await calls(ctx); assert.equal(rows.length, 5); assert.deepEqual([...new Set(rows.map((r) => [r.route, r.task, r.kind].join(' · ')))], ['ask/route · stardust.locate · locate']);
    assert.deepEqual((await locate('ana')).body, { point: { says: 'Point at the part, or say where it is.' }, rule: 'part' }, 'over the helpers\' limit: asked to point, no call'); assert.equal(llm.seen.length, 5);
    assert.equal((await locate('ana', 'make the hero calmer')).body.rule, 'part', 'what code finds is never refused'); assert.equal((await locate('ben')).body.act.selector, 'main .hero');
    assert.notEqual((await as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' })).status, 429, 'it did not use up the person\'s own requests'); });
  test('an answer to a question is counted as a helper call, under its own kind', async () => {
    const llm = stub('{"about":"docs","first":"In Versions.","text":"","sources":["g:saving"],"show":null}'); const ctx = ctxOf({ env: { SL_RATE_HOUR: '1' }, llm }); ctx.fetch = async () => new Response('', { status: 404 });
    const answer = async (who) => { const r = await as(ctx, who, 'answer', { text: 'how do I save this?' }); const events = []; if (r.stream) await quiet(async () => { for await (const ev of r.stream) events.push(ev); }); await ctx.usage?.settled?.(); return { r, events }; };
    for (let i = 0; i < 5; i += 1) assert.equal((await answer('ana')).events.at(-1).type, 'result'); assert.equal(llm.seen.length, 5);
    const rows = await calls(ctx); assert.deepEqual([...new Set(rows.map((r) => [r.route, r.task, r.kind].join(' · ')))], ['answer · stardust.answer · answer']);
    const over = await answer('ana'); assert.deepEqual(over.events.map((e) => e.type), ['thread', 'tool', 'tool', 'error']); assert.match(over.events.at(-1).message, /in an hour/); assert.equal(llm.seen.length, 5, 'over the helpers\' limit the model is not called');
    assert.notEqual((await as(ctx, 'ana', 'reply', { threadId: 't_none', text: 'x' })).status, 429, 'it did not use up the person\'s own requests'); });
  test('nobody signed in (a server for its own computer) is not limited; the limit can be turned off', async () => {
    const ctx = ctxOf({ env: { SL_RATE_HOUR: '1' }, llm: stub() }); for (let i = 0; i < 3; i += 1) assert.notEqual((await quiet(() => post(ctx, 'reply', { threadId: 't_none', text: 'x' }))).status, 429);
    const off = ctxOf({ env: { SL_RATE_HOUR: 'off' }, llm: stub() }); for (let i = 0; i < 70; i += 1) assert.notEqual((await as(off, 'ana', 'reply', { threadId: 't_none', text: 'x' })).status, 429); });
  test('one email address and IMS user id at two IMS environments, one named by its realm: two people, each with their own use and their own hour', async () => {
    const cy = { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded' }; const twins = { cy, stage: { ...cy, realm: 'stage' } };
    const h = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => twins[req.body?.who] || null } });
    for (const db of [true, false]) { const ctx = ctxOf({ db, env: { SL_RATE_HOUR: '2' }, llm: stub(), seed: { [THREADS_KEY]: [] } });
      const ask = (who, route, body = {}) => quiet(() => h({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {} }, ctx));
      for (const who of ['cy', 'stage', 'stage']) { assert.equal((await ask(who, 'suggest', { part: 'Hero', html: '<h1>Fly cargo</h1>' })).body.suggest.length, 3); await ctx.usage.settled(); }
      assert.deepEqual([(await ask('cy', 'usage/mine')).body.week.calls, (await ask('stage', 'usage/mine')).body.week.calls], [1, 2], `db: ${db}`);
      const reply = (who) => ask(who, 'reply', { threadId: 't_none', text: 'x' });
      for (let i = 0; i < 2; i += 1) assert.notEqual((await reply('cy')).status, 429, `db: ${db}`); assert.equal((await reply('cy')).status, 429, `db: ${db}`);
      for (let i = 0; i < 2; i += 1) assert.notEqual((await reply('stage')).status, 429, `db: ${db}: the other's requests are not his`); assert.equal((await reply('stage')).status, 429, `db: ${db}`); }
  });
});

describe('uploads, per person', () => {
  test('a file over the size for one upload is refused; a person over their total is refused, another is not; the same file again is not counted twice', async () => {
    const ctx = ctxOf({ env: { SL_UPLOAD_MAX_MB: '0.002', SL_UPLOAD_TOTAL_MB: '0.003' } }); // 2097 bytes an upload, 3145 a person
    const big = await image(ctx, 'ana', 'a'.repeat(32), 2400); assert.equal(big.status, 413); assert.equal(big.body.code, 'upload-size'); assert.match(big.body.error, /larger than/); assert.equal(await ctx.store.get(`img:${'a'.repeat(32)}`), null);
    assert.equal((await image(ctx, 'ana', 'b'.repeat(32), 1800)).status, 200); assert.equal((await image(ctx, 'ana', 'b'.repeat(32), 1800)).status, 200, 'the same image again');
    const full = await image(ctx, 'ana', 'c'.repeat(32), 1800); assert.equal(full.status, 413); assert.equal(full.body.code, 'upload-total'); assert.equal(await ctx.store.get(`img:${'c'.repeat(32)}`), null);
    assert.equal((await image(ctx, 'ben', 'c'.repeat(32), 1800)).status, 200, 'another person has their own room'); assert.equal((await as(ctx, 'ana', 'usage/mine')).body.uploads.bytes, 1800);
    const file = await as(ctx, 'ana', 'board/save', { board: 'bd_ana00001', ref: { attach: true, label: 'notes.txt', mime: 'text/plain', text: 'x'.repeat(1500) } }); assert.equal(file.status, 413, 'a file attached to a message counts too'); });
  test('an upload\'s size is the bytes it holds, whatever its padding', () => { for (const n of [0, 1, 2, 3, 1800, 20480, 20481, 20482]) assert.equal(b64Bytes(Buffer.alloc(n, 5).toString('base64')), n); assert.equal(b64Bytes(null), 0); });
  test('by default: 10 MB an upload, 200 MB a person', () => { const l = limitsOf({}); assert.deepEqual([l.hour, l.light, l.uploadMax, l.uploadTotal, l.dayCap], [60, 300, 10 * 1024 * 1024, 200 * 1024 * 1024, 0]); });
});

describe('the day\'s cap, for everyone', () => {
  test('once the day\'s estimated cost passes the cap, model work is refused for everyone until midnight UTC; the next day it is free again', async () => {
    const costly = { input_tokens: 300000, output_tokens: 0 }; // 1.20 dollars on the default model
    const llm = stub(undefined, costly); const ctx = ctxOf({ env: { SL_DAILY_CAP_USD: '1' }, llm, seed: { [THREADS_KEY]: [] } }); const reply = (who) => as(ctx, who, 'reply', { threadId: 't_none', text: 'x' });
    assert.notEqual((await reply('ana')).status, 503); assert.equal((await suggest(ctx, 'ana')).body.suggest.length, 3); await ctx.usage.settled();
    const no = await reply('ben'); assert.equal(no.status, 503); assert.equal(no.body.code, 'day-cap'); assert.match(no.body.error, /model budget for today.*midnight UTC, in 14 hours/); assert.equal(no.body.retryAt, '2026-12-18T00:00:00.000Z');
    assert.equal((await quiet(() => post(ctx, 'reply', { threadId: 't_none', text: 'x' }))).status, 503, 'also for nobody signed in'); assert.deepEqual((await suggest(ctx, 'ben')).body.suggest, []); assert.equal(llm.seen.length, 1);
    ctx.at = Date.UTC(2026, 11, 18, 0, 0, 1); assert.notEqual((await reply('ben')).status, 503); assert.equal((await suggest(ctx, 'ben')).body.suggest.length, 3); });
  test('no cap unless one is set', async () => { const ctx = ctxOf({ llm: stub(undefined, { input_tokens: 5e8, output_tokens: 0 }) }); await suggest(ctx, 'ana'); await ctx.usage.settled(); assert.equal((await suggest(ctx, 'ana')).body.suggest.length, 3); });
});

// a run as the engine keeps it: its model calls, read when it settles
const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-0 .cards', label: 'Cards', createdAt: '2026-12-12T10:00:00.000Z', entries: [{ id: 'e_d1', author: 'designer', text: '2 new variants', at: '2026-12-12T10:00:00.000Z' }] });
const RUN_CALLS = [{ id: 1341, at: T0 + 1000, model: 'claude-opus-5-5', usage: { input: 2, output: 179, cacheRead: 24164, cacheWrite: 2478, cacheWrite1h: 0 } }, { id: 1343, at: T0 + 5000, model: 'claude-opus-5-5', usage: { input: 2, output: 800, cacheRead: 26642, cacheWrite: 900 } }];
function fakeEngine(host, calls = RUN_CALLS) { const subs = new Map(); let n = 0;
  return { started: [], async start(o) { this.started.push(o); const id = ++n; subs.set(id, Promise.resolve({ status: 'done', answer: 99 })); this.settling = host.started(o.doc, { conv: 7, sub: id }); return { convId: 7, subId: id }; },
    tools: async () => [], wait: async (id) => subs.get(id) ?? null, answer: async () => 'Made.', progress: (k, since) => host.progress(k, since), usage: async () => calls }; }

describe('an engine run leaves its calls', () => {
  test('where the engine settles it, as the use of the person who asked: each call a row with its tokens and cost, kept once however often it settles', async () => {
    const ctx = ctxOf({ seed: { [`${THREADS_KEY}:sp_ana1`]: [{ ...thread(), entries: [] }] } }); const host = engineHost(ctx.store, {}, { db: ctx.db }); const engine = fakeEngine(host); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await signedIn({ method: 'POST', route: 'reply', query: {}, body: { url: URL_ATTEND, who: 'ana', space: 'sp_ana1', threadId: 't_1', text: '2 new variants', target: { html: '<div class="cards four"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: ['four'], looks: ['four'], blockCss: '.cards { gap: 8px; }' } } }, ctx);
      if (!r.stream) throw new Error(JSON.stringify(r)); for await (const _ of r.stream); await r.job; await engine.settling; });
    assert.deepEqual(engine.started[0].doc.usage, { owner: 'p:U_ANA', site: 'main--demo--example.aem.page', route: 'reply', kind: 'block', thread: 't_1' });
    const rows = await calls(ctx, 'source = \'engine\''); assert.deepEqual(rows.map((r) => [r.id, r.owner, r.kind, r.route, r.run, r.thread, r.model, r.input, r.output, r.cache_read, r.cache_write]),
      [['e_7_1341', 'p:U_ANA', 'block', 'reply', 'engine:7:1', 't_1', 'claude-opus-5-5', 2, 179, 24164, 2478], ['e_7_1343', 'p:U_ANA', 'block', 'reply', 'engine:7:1', 't_1', 'claude-opus-5-5', 2, 800, 26642, 900]]);
    assert.equal(rows[0].cost, costOf('claude-opus-5-5', tokensOf(RUN_CALLS[0].usage)).cost); assert.equal(rows[0].at, new Date(T0 + 1000).toISOString());
    await quiet(() => engineSettle({ store: ctx.store, env: {}, space: 'sp_ana1', db: ctx.db }, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1, usage: engine.started[0].doc.usage })); // (as after a restart)
    assert.equal((await calls(ctx, 'source = \'engine\'')).length, 2);
    const mine = (await as(ctx, 'ana', 'usage/mine')).body; assert.deepEqual(mine.week.byKind.map((k) => [k.kind, k.calls]), [['block', 2]]); assert.equal(mine.week.output, 979); });
  test('a run with no tag (started before this was kept) is still counted, as the engine\'s', async () => {
    const ctx = ctxOf({}); assert.equal(await noteEngineCalls({ db: ctx.db, store: ctx.store }, { kind: 'engine-page' }, RUN_CALLS, { conv: 3, sub: 2 }), 2); assert.deepEqual((await calls(ctx)).map((r) => [r.owner, r.kind, r.run]), [['', 'engine-page', 'engine:3:2'], ['', 'engine-page', 'engine:3:2']]); });
});

describe('without a database', () => {
  test('a call adds to the day\'s sums and the person\'s; the person reads their week; the hour\'s limit and the day\'s cap hold', async () => {
    const llm = stub(); const ctx = ctxOf({ db: false, env: { SL_RATE_HOUR: '2', SL_DAILY_CAP_USD: '0.15' }, llm, seed: { [THREADS_KEY]: [] } }); const cost = costOf('claude-opus-5-5', tokensOf(USAGE)).cost;
    await suggest(ctx, 'ana'); await ctx.usage.settled(); await suggest(ctx, 'ana'); await ctx.usage.settled(); await suggest(ctx, 'ben'); await ctx.usage.settled();
    const day = await ctx.store.get('usage:day:2026-12-17'); assert.equal(day.calls, 3); assert.equal(day.input, 3600); assert.equal(day.cost, Math.round(cost * 3 * 1e8) / 1e8); assert.equal(day.byKind.suggest.calls, 3);
    assert.equal((await ctx.store.get('usage:own:p:U_ANA:2026-12-17')).calls, 2);
    const mine = (await as(ctx, 'ana', 'usage/mine')).body; assert.equal(mine.week.calls, 2); assert.equal(mine.week.cost, Math.round(cost * 2 * 1e6) / 1e6); assert.deepEqual(mine.week.byKind.map((k) => [k.kind, k.calls]), [['suggest', 2]]);
    const reply = (who) => as(ctx, who, 'reply', { threadId: 't_none', text: 'x' }); assert.notEqual((await reply('ana')).status, 429); assert.notEqual((await reply('ana')).status, 429); assert.equal((await reply('ana')).status, 429); assert.notEqual((await reply('ben')).status, 429);
    for (let i = 0; i < 2; i += 1) { await suggest(ctx, 'ben'); await ctx.usage.settled(); } assert.ok((await ctx.store.get('usage:day:2026-12-17')).cost >= 0.15); assert.equal((await reply('ben')).status, 503);
    ctx.at = Date.UTC(2026, 11, 18, 0, 0, 1); assert.notEqual((await reply('ben')).status, 503); });
  test('an engine run is counted once: while it is in the list of open runs', async () => {
    const ctx = ctxOf({ db: false, seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store, { SL_MEMORY: 'off' }); const engine = fakeEngine(host); host.attach(engine);
    const tag = { owner: 'p:U_ANA', site: 'example.com', route: 'reply', kind: 'comment', thread: 't_1' };
    await quiet(async () => { await engine.start({ doc: { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', usage: tag } }); await engine.settling;
      await engineSettle({ store: ctx.store, env: {}, space: '' }, engine, { pageId: PID, threadId: 't_1', conv: 7, sub: 1, usage: tag }); });
    const own = await ctx.store.get(`usage:own:p:U_ANA:${dayOf(T0)}`); assert.equal(own.calls, 2); assert.equal(own.byKind.comment.output, 979); assert.equal((await usageStore({ store: ctx.store }).mine('p:U_ANA', T0)).week.calls, 2); });
});

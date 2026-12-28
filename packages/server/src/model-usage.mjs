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
// Model use, recorded and bounded (docs/MODEL-USAGE.md).
//   Recorded: every model call leaves a row: when, whose (the memory's owner id), the site, the route and task, the kind of output it was
//   for, the run it belongs to, the model, its tokens (input, output, cache read, cache write) and their estimated cost (models.mjs PRICES).
//   The single calls go through the one client, wrapped per request (metered); an engine run's calls are read from its conversation where
//   the engine lives, when the run settles (noteEngineCalls), so they are kept whether or not the tab that asked is still there.
//   Bounded: a person starts at most so many model-using requests an hour (admit), uploads at most so much (upload), and the whole server
//   stops calling the model for the day once the day's estimated cost reaches its cap (off unless SL_DAILY_CAP_USD is set). The cap is a
//   ceiling: a request holds an estimate of its cost from its admission (hold), counted with what was spent, until it ends or the run it
//   started settles (release); what is never given back ends by itself after a time. A person has a week of their own (a calendar week
//   from Monday 00:00 UTC, in estimated cost, what they hold included; off unless SL_WEEK_CAP_USD is set, SL_WEEK_CAPS_USD for named
//   people) and, when SL_PERSON_DAY_CAP_USD is set, a day of their own: over either, only that person is refused, before the model is called.
// Kept in the memory's database (ctx.db: usage_calls, usage_requests, usage_reserved, usage_uploads); without one, in the store: sums per day and per
// person and day, a person's request times and upload sizes, each one value read and written again: inside a process whoever changes one
// takes turns (inTurn); across processes two writes at once can still lose one.
// The clock is the host's (ctx.clock: () => ms) so a test can turn the hour and the day.
import { PRICES, pricesFor, TASK } from './models.mjs';
import { personOf, ownerOf } from './memorydb.mjs';

const HOUR = 3600e3; const DAY = 86400e3; const MB = 1024 * 1024;
const clip = (s, n = 200) => (s == null ? null : String(s).slice(0, n));
const int = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n)) : 0);
const iso = (ms) => new Date(ms).toISOString();
export const dayOf = (ms) => iso(ms).slice(0, 10);
// the bytes a base64 string holds
export const b64Bytes = (s) => (typeof s === 'string' && s ? Math.floor(s.length * 3 / 4) - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0) : 0);
// the calendar week a moment is in, named by its Monday (UTC)
export const weekOf = (ms) => { const d = new Date(ms); const back = (d.getUTCDay() + 6) % 7; return dayOf(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - back * DAY); };
const mkId = (p) => `${p}_${Date.now().toString(36)}${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

// ---------- tokens and their cost ----------
// a call's tokens, from what the Messages API reports (usage) or what the engine keeps of each call (its own names)
export function tokensOf(u) { if (!u || typeof u !== 'object') return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0 };
  if ('input_tokens' in u || 'output_tokens' in u || 'cache_read_input_tokens' in u) return { input: int(u.input_tokens), output: int(u.output_tokens), cacheRead: int(u.cache_read_input_tokens), cacheWrite: int(u.cache_creation_input_tokens), cacheWrite1h: int(u.cache_creation?.ephemeral_1h_input_tokens) };
  return { input: int(u.input), output: int(u.output), cacheRead: int(u.cacheRead), cacheWrite: int(u.cacheWrite), cacheWrite1h: int(u.cacheWrite1h) }; }
// the estimate: each kind of token at its model's price; a model with no price costs 0 and says so (priced: false)
export function costOf(model, t, prices = PRICES) { const p = prices[model]; if (!p) return { cost: 0, priced: false };
  const hour = Math.min(t.cacheWrite1h || 0, t.cacheWrite || 0);
  const cost = (t.input * (p.input || 0) + t.output * (p.output || 0) + t.cacheRead * (p.cacheRead || 0) + ((t.cacheWrite || 0) - hour) * (p.cacheWrite || 0) + hour * (p.cacheWrite1h ?? p.cacheWrite ?? 0)) / 1e6;
  return { cost: Math.round(cost * 1e8) / 1e8, priced: true }; }

// ---------- the limits ----------
const num = (v, d) => { if (v == null || v === '') return d; if (v === 'off' || v === '0' || v === 0) return 0; const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
// what bounds this server: requests an hour per person (main: the ones a person starts; light: the helpers the overlay asks for by itself,
// five times as many), megabytes an upload and a person's uploads together, kilobytes an SVG picture (it is read and cleaned before it is
// kept), dollars a day for everyone (none unless set)
// What a request is taken to cost before it runs, in dollars, by its kind of output (kindOf): held against the caps from its admission until
// it ends. main: any other request a person starts; light: one of the overlay's own helpers; variant: each variant a variants run is asked
// for (six when it does not say). A deployment sets its own with SL_ESTIMATES_USD (JSON, by kind)
export const ESTIMATES = { block: 0.5, 'new-page': 1, 'changed-page': 1, variant: 0.6, issues: 0.25, evidence: 0.25, main: 0.5, light: 0.05 };
export function estimatesFor(env = {}) { if (!env?.SL_ESTIMATES_USD) return ESTIMATES;
  try { const own = typeof env.SL_ESTIMATES_USD === 'string' ? JSON.parse(env.SL_ESTIMATES_USD) : env.SL_ESTIMATES_USD; return { ...ESTIMATES, ...Object.fromEntries(Object.entries(own || {}).filter(([, v]) => Number.isFinite(Number(v)) && Number(v) >= 0).map(([k, v]) => [k, Number(v)])) }; }
  catch { return ESTIMATES; } }
// (a variants request is taken for what it will make, whatever output it names: one changed page, else each variant asked for)
export function estimateOf(kind, body = {}, weight = 'main', est = ESTIMATES, route = '') { if (weight === 'light') return est.light; const n = Number.parseInt(body?.n, 10);
  if (route === 'variants/make' && body?.output === 'changed-page') return est['changed-page'] ?? est.main;
  return kind === 'variants' || route === 'variants/make' ? est.variants ?? est.variant * (n > 0 ? Math.min(6, n) : 6) : est[kind] ?? est.main; }
function weekCapsFor(env = {}) { if (!env?.SL_WEEK_CAPS_USD) return {};
  try { const own = typeof env.SL_WEEK_CAPS_USD === 'string' ? JSON.parse(env.SL_WEEK_CAPS_USD) : env.SL_WEEK_CAPS_USD; return Object.fromEntries(Object.entries(own || {}).map(([k, v]) => [k.includes('@') ? k.toLowerCase() : k, typeof v === 'number' || typeof v === 'string' ? num(v, null) : null]).filter(([, v]) => v != null)); } catch { return {}; } } // (a value that is no number names nobody: the common limit holds for them)
export function limitsOf(env = {}) { const hour = num(env.SL_RATE_HOUR, 60); const runFor = num(env.SL_RUN_MAX_S, 1800) * 1000;
  // (holdFor: what a request holds is given back when it ends; one that never says so, after 40 minutes. Never sooner than the longest a
  // run may go on and ten minutes more, whatever SL_RESERVE_TTL_S says: a run's hold does not end before the run may)
  // (weekCap: dollars a person may use in a calendar week, weekCaps: the same for named people, by their email address or owner id (0 or
  // "off": no week's limit for them); ownDayCap: dollars a person may use in a day. None unless set. runMax, runFor: the dollars and the
  // time one engine run may take, runCheck: how often a run is looked at while it goes on)
  return { hour, estimates: estimatesFor(env), holdFor: Math.max(num(env.SL_RESERVE_TTL_S, 2400) * 1000, runFor ? runFor + 600e3 : 0), weekCap: num(env.SL_WEEK_CAP_USD, 0), weekCaps: weekCapsFor(env), ownDayCap: num(env.SL_PERSON_DAY_CAP_USD, 0),
    runMax: num(env.SL_RUN_MAX_USD, 10), runFor, runCheck: num(env.SL_RUN_CHECK_S, 15) * 1000, light: num(env.SL_RATE_HOUR_LIGHT, hour * 5), uploadMax: num(env.SL_UPLOAD_MAX_MB, 10) * MB, svgMax: num(env.SL_SVG_MAX_KB, 200) * 1024, uploadTotal: num(env.SL_UPLOAD_TOTAL_MB, 200) * MB, dayCap: num(env.SL_DAILY_CAP_USD, 0),
    uploadKeep: num(env.SL_UPLOAD_TTL_S, 30 * 86400) * 1000 }; } // (an upload is kept 30 days from when it was last given: retention.mjs; it counts toward the person's total as long)
// a refusal a route answers as it is: { status, error }; thrown (LimitError) where the model is reached with no route to answer it
export class LimitError extends Error { constructor({ status, error }) { super(error); this.status = status; this.limit = true; } }
const inWords = (ms) => { const m = Math.max(1, Math.ceil(ms / 60e3)); const h = Math.floor(m / 60); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : m % 60 ? `${h} h ${m % 60} min` : `${h} hour${h === 1 ? '' : 's'}`; };
const overHour = (limit, freeAt, now) => ({ status: 429, code: 'rate', retryAt: iso(freeAt), error: `That is ${limit} requests to the model in an hour, the most one person can make: the next one can go in ${inWords(freeAt - now)}.` });
const overDay = (now) => { const next = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()) + DAY;
  return { status: 503, code: 'day-cap', retryAt: iso(next), error: `Stardust has used its model budget for today, for everyone: it is free again at midnight UTC, in ${inWords(next - now)}.` }; };
// the day is not used up, but this request does not fit in what is left of it: because it may need more than that, or because work going on holds it
const overRoom = (now, waits) => (waits ? { status: 503, code: 'day-cap', retryAt: iso(now + 5 * 60e3), error: 'Stardust is close to its model budget for today, and the work going on now holds the rest: try again in a few minutes.' }
  : { ...overDay(now), error: `What is left of Stardust's model budget for today is less than this request may need: a smaller one may still go. It is free again at midnight UTC, in ${inWords(Date.parse(overDay(now).retryAt) - now)}.` });
// a person's own share, for the week or the day: used up, or not room enough left in it for this request
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const weekEnd = (now) => Date.parse(`${weekOf(now)}T00:00:00.000Z`) + 7 * DAY; const mondayOf = (ms) => `Monday ${new Date(ms).getUTCDate()} ${MONTHS[new Date(ms).getUTCMonth()]}, 00:00 UTC`;
const overShare = (week, used, now) => { const next = week ? weekEnd(now) : Date.parse(overDay(now).retryAt); const span = week ? 'this week' : 'today'; const again = week ? `it starts again on ${mondayOf(next)}` : `it is free again at midnight UTC, in ${inWords(next - now)}`;
  return { status: 429, code: week ? 'week-cap' : 'person-day', retryAt: iso(next), error: used ? `You have used your share of Stardust's model work for ${span}: ${again}.`
    : `What is left of your share of Stardust's model work for ${span} is less than this request may need: a smaller one may still go, and ${again}.` }; };
const EPS = 1e-9; // (sums of dollars as floating point: a cap of 10 holds 4 + 4, and 6 + 4)
const overUpload = (max) => ({ status: 413, code: 'upload-size', error: `That file is larger than ${Math.round(max / MB)} MB, the most one upload can be.` });
const overUploads = (total) => ({ status: 413, code: 'upload-total', error: `Your uploads here have reached ${Math.round(total / MB)} MB, the most one person can keep: this one was not kept.` });

// ---------- where it is kept ----------
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS usage_calls (id TEXT PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, week TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '', site TEXT, route TEXT, task TEXT, kind TEXT, run TEXT, thread TEXT,
    model TEXT, source TEXT, input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, cache_read INTEGER NOT NULL DEFAULT 0, cache_write INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, priced INTEGER NOT NULL DEFAULT 1)`,
  'CREATE INDEX IF NOT EXISTS usage_calls_day ON usage_calls(day, cost)',
  'CREATE INDEX IF NOT EXISTS usage_calls_owner ON usage_calls(owner, week, kind)',
  'CREATE INDEX IF NOT EXISTS usage_calls_run ON usage_calls(run)',
  `CREATE TABLE IF NOT EXISTS usage_requests (owner TEXT NOT NULL, at INTEGER NOT NULL, weight TEXT NOT NULL DEFAULT 'main', route TEXT)`,
  'CREATE INDEX IF NOT EXISTS usage_requests_owner ON usage_requests(owner, weight, at)',
  // what the requests now going on hold of the caps: a request's estimated cost, from its admission until it is given back or its time ends (until)
  'CREATE TABLE IF NOT EXISTS usage_reserved (id TEXT PRIMARY KEY, owner TEXT NOT NULL DEFAULT \'\', at INTEGER NOT NULL, until INTEGER NOT NULL, cost REAL NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS usage_reserved_until ON usage_reserved(until)',
  'CREATE TABLE IF NOT EXISTS usage_uploads (owner TEXT NOT NULL, id TEXT NOT NULL, bytes INTEGER NOT NULL, kind TEXT, at TEXT, PRIMARY KEY (owner, id))',
  // what stays of the use of a person who deleted everything of theirs: a day's totals under a one-way hash of who they are (hashOwner), no
  // rows, until the week is over: the limits read them, so a delete never frees one
  'CREATE TABLE IF NOT EXISTS usage_kept (who TEXT NOT NULL, day TEXT NOT NULL, week TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, cache_read INTEGER NOT NULL DEFAULT 0, cache_write INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, PRIMARY KEY (who, day))',
];
// who a person is to the totals kept after a delete: a hash of their owner id (with the deployment's SL_HASH_SALT when it sets one), which
// says nothing of them and is the same when they come back
export async function hashOwner(owner, env = {}) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stardust-usage:${env?.SL_HASH_SALT || ''}:${owner}`));
  return `h:${[...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('')}`; }
const schemas = new WeakMap();
const ensure = (db) => { if (!schemas.has(db)) schemas.set(db, db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { schemas.delete(db); throw e; })); return schemas.get(db); };
const rows = async (q) => ((await q.all())?.results || []);
const sumsOf = (t = '') => `COUNT(*) calls, COALESCE(SUM(${t}input), 0) input, COALESCE(SUM(${t}output), 0) output, COALESCE(SUM(${t}cache_read), 0) cacheRead, COALESCE(SUM(${t}cache_write), 0) cacheWrite, COALESCE(SUM(${t}cost), 0) cost`;
const sums = sumsOf();
const total = (from) => `(SELECT COALESCE(SUM(cost), 0) FROM ${from})`;
const SPENT_DAY = `${total('usage_calls WHERE day = ?')} + ${total('usage_kept WHERE day = ?')}`; const HELD = total('usage_reserved WHERE until > ?');
// (a person's: their rows, with the totals kept under their hash after a delete; what they hold now, under either)
const SPENT_WEEK = `${total('usage_calls WHERE owner = ? AND week = ?')} + ${total('usage_kept WHERE who = ? AND week = ?')}`; const SPENT_OWN = `${total('usage_calls WHERE owner = ? AND day = ?')} + ${total('usage_kept WHERE who = ? AND day = ?')}`;
const HELD_OWN = total('usage_reserved WHERE owner IN (?, ?) AND until > ?');
const keptSums = 'COALESCE(SUM(calls), 0) calls, COALESCE(SUM(input), 0) input, COALESCE(SUM(output), 0) output, COALESCE(SUM(cache_read), 0) cacheRead, COALESCE(SUM(cache_write), 0) cacheWrite, COALESCE(SUM(cost), 0) cost';
const round = (r) => (r ? { ...r, cost: Math.round(Number(r.cost || 0) * 1e6) / 1e6 } : r);
const FIELDS = ['calls', 'input', 'output', 'cacheRead', 'cacheWrite', 'cost'];
const plus = (a, b) => { const out = { ...a }; for (const f of FIELDS) out[f] = Number(a?.[f] || 0) + Number(b?.[f] || 0); return out; };
const some = (r) => FIELDS.some((f) => Number(r?.[f] || 0) > 0);

// a call as it is kept (note): { id?, at (ms), owner, site, route, task, kind, run, thread, model, source: 'call' | 'engine', tokens, cost, priced }
// who: the hash a person's totals are kept under after a delete (hashOwner): read with theirs wherever a limit or their own sums are read
function sqlUsage(db) {
  const q = (sql, ...a) => db.prepare(sql).bind(...a);
  return { db: true,
    // one row per call; a call noted twice (an engine run settled again after a restart) is kept once
    async note(c) { await ensure(db); const t = c.tokens;
      const r = await q('INSERT INTO usage_calls (id, at, day, week, owner, site, route, task, kind, run, thread, model, source, input, output, cache_read, cache_write, cost, priced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
        c.id || mkId('uc'), iso(c.at), dayOf(c.at), weekOf(c.at), c.owner || '', clip(c.site), clip(c.route, 80), clip(c.task, 80), clip(c.kind, 40), clip(c.run, 120), clip(c.thread, 80), clip(c.model, 80), c.source || 'call',
        t.input, t.output, t.cacheRead, t.cacheWrite, c.cost || 0, c.priced === false ? 0 : 1).run(); return Number(r?.meta?.changes || 0) > 0; },
    async daySum(day) { await ensure(db); const [a, b] = await Promise.all([q('SELECT COALESCE(SUM(cost), 0) cost FROM usage_calls WHERE day = ?', day).first(), q('SELECT COALESCE(SUM(cost), 0) cost FROM usage_kept WHERE day = ?', day).first()]); return Number(a?.cost || 0) + Number(b?.cost || 0); },
    // this owner's requests in the last hour, of one weight: how many, and when the oldest was
    async recent(owner, weight, since, who = '') { await ensure(db); const r = await q('SELECT COUNT(*) n, MIN(at) first FROM usage_requests WHERE owner IN (?, ?) AND weight = ? AND at > ?', owner, who || owner, weight, since).first(); return { n: Number(r?.n || 0), first: Number(r?.first || 0) }; },
    // a request counted and checked in one statement: its row is written only when the owner's requests of the last hour (with what was kept
    // of them after a delete, who) are under the limit, so requests that come at the same moment cannot all read the same count. → written
    async request(owner, weight, route, at, { limit = 0, who = '' } = {}) { await ensure(db);
      const row = limit ? q('INSERT INTO usage_requests (owner, at, weight, route) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM usage_requests WHERE owner IN (?, ?) AND weight = ? AND at > ?) < ?', owner, at, weight, clip(route, 80), owner, who || owner, weight, at - HOUR, limit)
        : q('INSERT INTO usage_requests (owner, at, weight, route) VALUES (?, ?, ?, ?)', owner, at, weight, clip(route, 80));
      const out = await db.batch([q('DELETE FROM usage_requests WHERE owner = ? AND at <= ?', owner, at - 2 * HOUR), row]); return Number(out[1]?.meta?.changes || 0) > 0; },
    // a request's estimate held against the caps, in the one statement that checks them: the row is written only when what was spent today,
    // what is held now and this estimate together are not over the day's cap, nor the person's own (with what they hold) over their week
    // and their day. → held
    async hold(id, { owner = '', who = '', at, until, cost, caps = {} }) { await ensure(db); const conds = []; const args = [];
      if (caps.day) { conds.push(`${SPENT_DAY} + ${HELD} + ? <= ?`); args.push(dayOf(at), dayOf(at), at, cost, caps.day + EPS); }
      if (caps.week) { conds.push(`${SPENT_WEEK} + ${HELD_OWN} + ? <= ?`); args.push(owner, weekOf(at), who, weekOf(at), owner, who || owner, at, cost, caps.week + EPS); }
      if (caps.own) { conds.push(`${SPENT_OWN} + ${HELD_OWN} + ? <= ?`); args.push(owner, dayOf(at), who, dayOf(at), owner, who || owner, at, cost, caps.own + EPS); }
      const r = await q(`INSERT INTO usage_reserved (id, owner, at, until, cost) SELECT ?, ?, ?, ?, ?${conds.length ? ` WHERE ${conds.join(' AND ')}` : ''}`, id, owner, at, until, cost, ...args).run(); return Number(r?.meta?.changes || 0) > 0; },
    async release(id) { await ensure(db); await q('DELETE FROM usage_reserved WHERE id = ?', id).run(); },
    // a run's hold raised to what the run has cost so far (made when it has none), and kept alive while the run is looked at. → it grew
    async raise(id, { owner = '', at, until, cost }) { await ensure(db); const had = await q('SELECT cost FROM usage_reserved WHERE id = ?', id).first();
      await q('INSERT INTO usage_reserved (id, owner, at, until, cost) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET cost = MAX(cost, excluded.cost), until = MAX(until, excluded.until)', id, owner, at, until, cost).run(); return cost > Number(had?.cost || 0); },
    // what the caps read: spent today by everyone (day), held now by everyone (held); spent by this person this week (week) and today (own), held by them now (mine)
    async sums(owner, who, now) { await ensure(db); const day = dayOf(now), week = weekOf(now);
      const r = await q(`SELECT ${SPENT_DAY} day, ${HELD} held, ${SPENT_WEEK} week, ${SPENT_OWN} own, ${HELD_OWN} mine`, day, day, now, owner, week, who, week, owner, day, who, day, owner, who || owner, now).first();
      return { day: Number(r?.day || 0), held: Number(r?.held || 0), week: Number(r?.week || 0), own: Number(r?.own || 0), mine: Number(r?.mine || 0) }; },
    // a person's uploads still kept (given since: older ones have gone from the store)
    async uploaded(owner, since = 0) { await ensure(db); return Number((await q('SELECT COALESCE(SUM(bytes), 0) b FROM usage_uploads WHERE owner = ? AND at >= ?', owner, iso(since)).first())?.b || 0); },
    async hasUpload(owner, id, since = 0) { await ensure(db); return !!(await q('SELECT 1 x FROM usage_uploads WHERE owner = ? AND id = ? AND at >= ?', owner, id, iso(since)).first()); },
    async noteUpload(owner, id, bytes, kind, at) { await ensure(db); await q('INSERT INTO usage_uploads (owner, id, bytes, kind, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO UPDATE SET bytes = excluded.bytes, at = excluded.at', owner, clip(id, 120), int(bytes), clip(kind, 40), iso(at)).run(); },
    async dropUpload(owner, id) { await ensure(db); await q('DELETE FROM usage_uploads WHERE owner = ? AND id = ?', owner, clip(id, 120)).run(); },
    async uploadsOf(owner) { await ensure(db); return rows(q('SELECT id, bytes, kind, at FROM usage_uploads WHERE owner = ? ORDER BY at', owner)); },
    // anyone gave this upload, since
    async givenSince(id, since = 0) { await ensure(db); return !!(await q('SELECT 1 x FROM usage_uploads WHERE id = ? AND at >= ? LIMIT 1', clip(id, 120), iso(since)).first()); },
    // somebody else gave the same upload, since (an image is kept once, by its content)
    async sharedUpload(owner, id, since = 0) { await ensure(db); return !!(await q('SELECT 1 x FROM usage_uploads WHERE id = ? AND owner != ? AND at >= ? LIMIT 1', id, owner, iso(since)).first()); },
    // a person's own: this week (by kind of output), today, and their uploads
    async mine(owner, now, { who = '', uploadsSince = 0 } = {}) { await ensure(db); const week = weekOf(now), day = dayOf(now);
      const [w, d, kinds, up, kw, kd] = await Promise.all([q(`SELECT ${sums} FROM usage_calls WHERE owner = ? AND week = ?`, owner, week).first(), q(`SELECT ${sums} FROM usage_calls WHERE owner = ? AND day = ?`, owner, day).first(),
        rows(q(`SELECT COALESCE(kind, '') kind, ${sums} FROM usage_calls WHERE owner = ? AND week = ? GROUP BY 1 ORDER BY cost DESC`, owner, week)), this.uploaded(owner, uploadsSince),
        who ? q(`SELECT ${keptSums} FROM usage_kept WHERE who = ? AND week = ?`, who, week).first() : null, who ? q(`SELECT ${keptSums} FROM usage_kept WHERE who = ? AND day = ?`, who, day).first() : null]);
      return { week: { since: week, ...round(plus(w, kw)), byKind: [...kinds, ...(some(kw) ? [{ kind: 'before-delete', ...kw }] : [])].map(round) }, today: { day, ...round(plus(d, kd)) }, uploads: { bytes: up } }; },
    // everything of a person deleted: their calls (this week's totals kept per day under who), their uploads' account; their requests of the
    // last hours pass to who, so the hour's limit holds. The number of rows deleted
    async forget(owner, { who, now }) { await ensure(db); const week = weekOf(now);
      const out = await db.batch([q(`INSERT INTO usage_kept (who, day, week, calls, input, output, cache_read, cache_write, cost) SELECT ?, day, week, COUNT(*), SUM(input), SUM(output), SUM(cache_read), SUM(cache_write), SUM(cost) FROM usage_calls WHERE owner = ? AND week = ? GROUP BY day
          ON CONFLICT(who, day) DO UPDATE SET calls = calls + excluded.calls, input = input + excluded.input, output = output + excluded.output, cache_read = cache_read + excluded.cache_read, cache_write = cache_write + excluded.cache_write, cost = cost + excluded.cost`, who, owner, week),
        q('DELETE FROM usage_calls WHERE owner = ?', owner), q('UPDATE usage_requests SET owner = ? WHERE owner = ?', who, owner), q('DELETE FROM usage_uploads WHERE owner = ?', owner), q('UPDATE usage_reserved SET owner = ? WHERE owner = ?', who, owner)]);
      return Number(out[1]?.meta?.changes || 0) + Number(out[3]?.meta?.changes || 0); },
    // what is past its time: uploads given before uploadsBefore leave their person's account; totals kept after a delete, once their week is over
    async sweep({ now, uploadsBefore }) { await ensure(db); const out = await db.batch([q('DELETE FROM usage_uploads WHERE at < ?', iso(uploadsBefore)), q('DELETE FROM usage_kept WHERE week < ?', weekOf(now)), q('DELETE FROM usage_requests WHERE at <= ?', now - 2 * HOUR), q('DELETE FROM usage_reserved WHERE until <= ?', now)]); return Number(out[0]?.meta?.changes || 0); },
    // for whoever runs the server (the observe step): per person and week, per kind of output, per day, and the calls with no price
    async report({ since = '2000-01-01' } = {}) { await ensure(db);
      const people = await rows(q('SELECT 1 x FROM sqlite_master WHERE type = \'table\' AND name = \'people\'')).then((r) => r.length > 0).catch(() => false);
      const [perPerson, perKind, perDay, unpriced, kept] = await Promise.all([
        rows(q(`SELECT u.owner owner, u.week week, ${people ? 'p.email email, p.name name,' : ''} ${sumsOf('u.')}, COUNT(DISTINCT u.run) runs FROM usage_calls u ${people ? 'LEFT JOIN people p ON u.owner = \'p:\' || p.person' : ''} WHERE u.day >= ? GROUP BY u.owner, u.week ORDER BY u.week DESC, cost DESC`, since)),
        rows(q(`SELECT COALESCE(kind, '') kind, source, ${sums}, COUNT(DISTINCT run) runs FROM usage_calls WHERE day >= ? GROUP BY 1, 2 ORDER BY cost DESC`, since)),
        rows(q(`SELECT day, ${sums}, COUNT(DISTINCT owner) people FROM usage_calls WHERE day >= ? GROUP BY day ORDER BY day DESC`, since)),
        rows(q('SELECT model, COUNT(*) calls FROM usage_calls WHERE day >= ? AND priced = 0 GROUP BY model', since)),
        rows(q(`SELECT day, ${keptSums}, COUNT(*) people FROM usage_kept WHERE day >= ? GROUP BY day ORDER BY day DESC`, since))]);
      return { since, perPerson: perPerson.map(round), perKind: perKind.map(round), perDay: perDay.map(round), unpriced, ...(kept.length ? { keptAfterDelete: kept.map(round) } : {}) }; } };
}
// without a database: sums only (per day, and per person and day), kept 60 days; a person's request times; a person's uploads by id
const KEEP = 60 * 86400; const add = (a = {}, c) => ({ calls: (a.calls || 0) + 1, input: (a.input || 0) + c.tokens.input, output: (a.output || 0) + c.tokens.output, cacheRead: (a.cacheRead || 0) + c.tokens.cacheRead, cacheWrite: (a.cacheWrite || 0) + c.tokens.cacheWrite, cost: Math.round(((a.cost || 0) + (c.cost || 0)) * 1e8) / 1e8 });
const HELD_KEY = 'usage:held'; const dayKey = (day) => `usage:day:${day}`; const ownKey = (owner, day) => `usage:own:${owner}:${day}`; const reqKey = (owner) => `usage:req:${owner}`; const upKey = (owner) => `usage:up:${owner}`;
// who gave an image (it is kept once, by its content, under img:<hash>): usage:gave:img:<hash> → { owner: when }, kept as long as the image
// is from when it was last given. An image that was already there when its account begins was given by someone the account cannot name
// ('?'), so it is never taken as one person's alone
const gaveKey = (id) => `usage:gave:${id}`; const IMAGE = /^img:[a-f0-9]{16,64}$/; const UPLOAD_KEEP = 30 * DAY;
// one at a time by name, inside this process: what reads a value of the store and writes it again waits for whoever came before
const turns = new Map();
const inTurn = (name, job) => { const run = (turns.get(name) || Promise.resolve()).then(job); const tail = run.then(() => {}, () => {}); turns.set(name, tail); tail.then(() => { if (turns.get(name) === tail) turns.delete(name); }); return run; };
const upOf = (v) => (v && typeof v === 'object' ? { bytes: int(v.bytes), at: Number(v.at) || 0, kind: v.kind || null } : { bytes: int(v), at: Infinity, kind: null }); // (an upload counted before its time was kept: never past it)
function kvUsage(store) {
  const get = async (k, empty) => (await store.get(k)) || empty;
  const days = (now, n) => Array.from({ length: n }, (_, i) => dayOf(now - i * DAY));
  const gone = (k) => (typeof store.delete === 'function' ? store.delete(k) : store.put(k, null, { ttl: 60 }));
  const daySum = async (day) => Number((await get(dayKey(day), {})).cost || 0);
  // a person no longer among those who gave an image: the others' account keeps the end it had (from the last of them), an empty one goes
  const ungave = (owner, id, { now = Date.now(), keep = UPLOAD_KEEP } = {}) => (IMAGE.test(id) ? inTurn(gaveKey(id), async () => { const by = await store.get(gaveKey(id)); if (!by || typeof by !== 'object' || !(owner in by)) return; delete by[owner];
    const ttl = Math.round((Math.max(0, ...Object.values(by).map(Number).filter(Number.isFinite)) + keep - now) / 1000); if (Object.keys(by).length && ttl > 0) await store.put(gaveKey(id), by, { ttl: Math.max(60, ttl) }); else await gone(gaveKey(id)); }) : null);
  // what the requests now going on hold: one value, { id: { o: whose, c: dollars, u: until } }, without what has ended
  const heldNow = async (now) => Object.fromEntries(Object.entries(await get(HELD_KEY, {})).filter(([, h]) => h.u > now)); const heldSum = (all, owners = null) => Object.values(all).reduce((a, h) => a + (!owners || owners.includes(h.o) ? Number(h.c || 0) : 0), 0);
  const both = (owner, who) => [owner, ...(who ? [who] : [])]; const weekDays = (now) => days(now, 7).filter((d) => d >= weekOf(now));
  const ownSum = async (owners, ds) => { let n = 0; for (const o of owners) for (const d of ds) n += Number((await get(ownKey(o, d), {})).cost || 0); return n; };
  // a person's account of uploads goes whole, and they are no longer among those who gave its images. → how many it named
  const dropUploads = async (owner, { now = Date.now() } = {}) => { const ups = await store.get(upKey(owner)); if (!ups) return 0; for (const id of Object.keys(ups)) await ungave(owner, id, { now }); await gone(upKey(owner)); return Object.keys(ups).length; };
  // every person's account of uploads the store keeps, looked over (a store that lists its names): an upload past its time leaves the
  // account, an account with none left goes; one counted before its time was kept is taken as given now. → the uploads that left
  const sweepUploads = async ({ now = Date.now(), uploadsBefore = now - UPLOAD_KEEP } = {}) => { if (typeof store.list !== 'function') return 0; let n = 0;
    for (const name of await store.list(upKey(''))) { const all = await store.get(name); if (!all || typeof all !== 'object') continue; let changed = false;
      for (const [id, v] of Object.entries(all)) { const u = upOf(v); if (!Number.isFinite(u.at)) { all[id] = { bytes: u.bytes, at: now, kind: u.kind }; changed = true; } else if (u.at < uploadsBefore) { delete all[id]; changed = true; n += 1; } }
      if (!Object.keys(all).length) await gone(name); else if (changed) await store.put(name, all); }
    return n; };
  return { db: false, dropUploads, sweepUploads,
    // (the day's sums and the person's are each read and written again: one call after the other inside a process)
    note: (c) => inTurn('usage:note', async () => { const day = dayOf(c.at); const all = await get(dayKey(day), {}); await store.put(dayKey(day), { ...add(all, c), byKind: { ...(all.byKind || {}), [c.kind || '']: add(all.byKind?.[c.kind || ''], c) } }, { ttl: KEEP });
      if (c.owner) { const k = ownKey(c.owner, day); const o = await get(k, {}); await store.put(k, { ...add(o, c), byKind: { ...(o.byKind || {}), [c.kind || '']: add(o.byKind?.[c.kind || ''], c) } }, { ttl: KEEP }); } return true; }),
    daySum,
    // a request's estimate held against the caps: checked and written one after the other inside a process (across processes: approximate). → held
    hold: (id, { owner = '', who = '', at, until, cost, caps = {} }) => inTurn(HELD_KEY, async () => { const all = await heldNow(at); const os = both(owner, who);
      if (caps.day && (await daySum(dayOf(at))) + heldSum(all) + cost > caps.day + EPS) return false;
      if (caps.week && (await ownSum(os, weekDays(at))) + heldSum(all, os) + cost > caps.week + EPS) return false;
      if (caps.own && (await ownSum(os, [dayOf(at)])) + heldSum(all, os) + cost > caps.own + EPS) return false;
      all[id] = { o: owner, c: cost, u: until }; await store.put(HELD_KEY, all, { ttl: 86400 }); return true; }),
    raise: (id, { owner = '', until, cost }) => inTurn(HELD_KEY, async () => { const all = await get(HELD_KEY, {}); const had = all[id];
      all[id] = { o: had?.o ?? owner, c: Math.max(Number(had?.c || 0), cost), u: Math.max(Number(had?.u || 0), until) }; await store.put(HELD_KEY, all, { ttl: 86400 }); return cost > Number(had?.c || 0); }),
    release: (id) => inTurn(HELD_KEY, async () => { const all = await get(HELD_KEY, {}); if (id in all) { delete all[id]; await store.put(HELD_KEY, all, { ttl: 86400 }); } }),
    sums: async (owner, who, now) => { const all = await heldNow(now); const os = both(owner, who); return { day: await daySum(dayOf(now)), held: heldSum(all), week: await ownSum(os, weekDays(now)), own: await ownSum(os, [dayOf(now)]), mine: heldSum(all, os) }; },
    async recent(owner, weight, since, who = '') { const list = [...(await get(reqKey(owner), [])), ...(who ? await get(reqKey(who), []) : [])].filter((x) => x.w === weight && x.at > since); return { n: list.length, first: list.length ? Math.min(...list.map((x) => x.at)) : 0 }; },
    // a person's requests are counted and checked one after the other inside a process (across processes: approximate). → written
    request: (owner, weight, route, at, { limit = 0, who = '' } = {}) => inTurn(reqKey(owner), async () => { const list = (await get(reqKey(owner), [])).filter((x) => x.at > at - 2 * HOUR);
      if (limit && [...list, ...(who ? await get(reqKey(who), []) : [])].filter((x) => x.w === weight && x.at > at - HOUR).length >= limit) return false;
      list.push({ at, w: weight }); await store.put(reqKey(owner), list.slice(-2000), { ttl: 3 * 3600 }); return true; }),
    uploaded: async (owner, since = 0) => Object.values(await get(upKey(owner), {})).map(upOf).filter((u) => u.at >= since).reduce((a, u) => a + u.bytes, 0),
    hasUpload: async (owner, id, since = 0) => { const all = await get(upKey(owner), {}); return id in all && upOf(all[id]).at >= since; },
    async noteUpload(owner, id, bytes, kind, at, keep = UPLOAD_KEEP) { const all = await get(upKey(owner), {}); all[id] = { bytes: int(bytes), at, kind: kind || null }; await store.put(upKey(owner), all);
      if (IMAGE.test(id)) await inTurn(gaveKey(id), async () => { const by = (await store.get(gaveKey(id))) || ((await store.get(id)) ? { '?': at } : {}); by[owner] = at; await store.put(gaveKey(id), by, { ttl: Math.max(60, Math.round(keep / 1000)) }); }); },
    async dropUpload(owner, id, o) { const all = await get(upKey(owner), {}); if (id in all) { delete all[id]; await store.put(upKey(owner), all); } await ungave(owner, id, o); },
    uploadsOf: async (owner) => Object.entries(await get(upKey(owner), {})).map(([id, v]) => ({ id, ...upOf(v) })),
    // somebody else gave the same image, since; one with no account of who gave it (from before one was kept) is left to its own time
    sharedUpload: async (owner, id, since = 0) => { const by = await store.get(gaveKey(id)); return !by || typeof by !== 'object' || Object.entries(by).some(([o, at]) => o !== owner && Number(at) >= since); },
    async mine(owner, now, { who = '', uploadsSince = 0 } = {}) { const week = weekOf(now); const ds = days(now, 7).filter((d) => d >= week); const tot = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 }; const kinds = {}; let today = {};
      const into = (a, b) => { for (const f of FIELDS) a[f] = (a[f] || 0) + Number(b[f] || 0); };
      for (const o of [owner, ...(who ? [who] : [])]) { const list = await Promise.all(ds.map((d) => get(ownKey(o, d), null))); if (list[0]) today = plus(today, list[0]);
        for (const d of list.filter(Boolean)) { into(tot, d); for (const [k, v] of Object.entries(d.byKind || {})) into((kinds[o === owner ? k : 'before-delete'] ||= {}), v); } }
      return { week: { since: week, ...round(tot), byKind: Object.entries(kinds).map(([kind, v]) => round({ kind, ...v })).sort((a, b) => b.cost - a.cost) },
        today: { day: dayOf(now), ...round(plus({}, today)) }, uploads: { bytes: await this.uploaded(owner, uploadsSince) } }; },
    // their days of this week pass to who (the totals, their kinds as one); the days before go; their requests pass to who; their uploads' account goes
    async forget(owner, { who, now }) { const week = weekOf(now); let n = 0;
      for (const d of days(now, 60)) { const k = ownKey(owner, d); const v = await store.get(k); if (!v) continue; n += Number(v.calls || 0);
        if (d >= week) { const had = await get(ownKey(who, d), {}); const sum = plus(had, v); await store.put(ownKey(who, d), { ...sum, byKind: { 'before-delete': plus(had.byKind?.['before-delete'], v) } }, { ttl: 8 * 86400 }); } await gone(k); }
      const reqs = await store.get(reqKey(owner)); if (reqs) { if (reqs.length) await store.put(reqKey(who), [...(await get(reqKey(who), [])), ...reqs].slice(-2000), { ttl: 3 * 3600 }); await gone(reqKey(owner)); }
      await inTurn(HELD_KEY, async () => { const all = await get(HELD_KEY, {}); if (Object.values(all).some((h) => h.o === owner)) await store.put(HELD_KEY, Object.fromEntries(Object.entries(all).map(([id, h]) => [id, h.o === owner ? { ...h, o: who } : h])), { ttl: 86400 }); });
      return n + await dropUploads(owner, { now }); },
    async sweep() { return 0; }, // (each person's uploads are looked over when they upload: a store cannot be asked for everyone's)
    // (no rows to group without a database: the last 30 days' sums, as kept)
    async report({ now = Date.now() } = {}) { const list = await Promise.all(days(now, 30).map(async (day) => ({ day, ...(await get(dayKey(day), null) || { none: true }) })));
      return { since: dayOf(now - 29 * DAY), perPerson: [], perKind: [], perDay: list.filter((d) => !d.none).map(({ byKind, ...d }) => round(d)), unpriced: [], note: 'No database on this server: only each day\'s sums are kept.' }; } };
}
// A server may get its database after uploads were counted. Those are then in the store's accounts (a person's: usage:up:<owner>; who
// gave an image: usage:gave:img:<hash>, where that was kept), and the database's account begins without them. So with a database the
// store's accounts are read too, wherever an upload is looked for as a person's own or as somebody else's too; no new upload is counted
// there, and the sizes a person may give are read from the database alone.
//   uploadsOf     the database's rows, and what the store's account of the person names beside them
//   sharedUpload  somebody else gave it by the database, or by the store's account of who gave the image; where the store keeps none
//                 for it, by the other people's accounts of uploads there (a store that lists its names: read once). When those
//                 cannot be read, an image the person's own account in the store names is left to its own time
//   noteUpload    an image already in the store that nobody is counted as having given, here or there, was given by someone neither
//                 account can name ('?' in the store's, for the image's time): it is never taken as one person's alone
//   dropUpload, forget   from both; the store's account of a person goes with them
//   sweep         the store's accounts are looked over with the database's rows: an upload past its time leaves, the last takes its
//                 account with it
function withEarlier(sql, store) { if (typeof store?.get !== 'function' || typeof store?.put !== 'function') return sql; const kv = kvUsage(store);
  const had = new Map(); const earlier = async (owner) => { if (!had.has(owner)) had.set(owner, (await store.get(upKey(owner))) || null); return had.get(owner); }; // (a person's account in the store, read once here; null: none)
  const nameOf = (k) => (store.lossy ? k.replace(/[:/]/g, '_') : k); let all = null; // (every account of uploads the store keeps, by its name there)
  const accounts = async () => { if (all) return all; const m = new Map(); for (const name of await store.list(upKey(''))) { const v = await store.get(name); if (v && typeof v === 'object') m.set(name, v); } all = m; return m; };
  return { ...sql,
    async uploadsOf(owner) { const rows = await sql.uploadsOf(owner); const mine = await earlier(owner); if (!mine) return rows; const ids = new Set(rows.map((r) => r.id));
      return [...Object.entries(mine).filter(([id]) => !ids.has(id)).map(([id, v]) => { const u = upOf(v); return { id, bytes: u.bytes, kind: u.kind, at: Number.isFinite(u.at) ? iso(u.at) : null }; }), ...rows]; },
    async sharedUpload(owner, id, since = 0) { if (await sql.sharedUpload(owner, id, since)) return true; if (!IMAGE.test(id)) return false;
      const by = await store.get(gaveKey(id)); if (by && typeof by === 'object') return Object.entries(by).some(([o, at]) => o !== owner && Number(at) >= since);
      if (typeof store.list === 'function') { try { const own = nameOf(upKey(owner)); for (const [name, acc] of await accounts()) if (name !== own && id in acc && upOf(acc[id]).at >= since) return true; return false; } catch (e) { console.error('[usage] accounts', e?.message || e); return true; } }
      const mine = await earlier(owner); return !!mine && id in mine; },
    async noteUpload(owner, id, bytes, kind, at, keep = UPLOAD_KEEP) {
      if (IMAGE.test(id)) await inTurn(gaveKey(id), async () => { if ((await sql.givenSince(id, at - keep)) || (await store.get(gaveKey(id))) || !(await store.get(id))) return; await store.put(gaveKey(id), { '?': at }, { ttl: Math.max(60, Math.round(keep / 1000)) }); });
      return sql.noteUpload(owner, id, bytes, kind, at); },
    async dropUpload(owner, id, o) { await sql.dropUpload(owner, id); const mine = await earlier(owner); if (mine && id in mine) { had.delete(owner); await kv.dropUpload(owner, id, o); } },
    async forget(owner, o) { const n = await sql.forget(owner, o); had.delete(owner); return n + await kv.dropUploads(owner, o); },
    async sweep(o) { return (await sql.sweep(o)) + await kv.sweepUploads(o); } };
}
export const usageStore = ({ db = null, store }) => (db ? withEarlier(sqlUsage(db), store) : kvUsage(store));

// ---------- a request's use ----------
// The routes a person starts model work with: each counts as one request of theirs, whatever it calls inside. Any other route that reaches
// the model (the overlay's own helpers: suggestions, routing, names, reads of a saved reference) counts as a light one.
export const MAIN_ROUTES = new Set(['reply', 'variants/make', 'variants/review', 'page/new', 'page/change', 'page/review', 'fix', 'optel/issues', 'findings/attachments', 'design/draft/migrate', 'design/draft/ask']);
// the kind of output a call was for: from the route and what the request asks, a task's own where it says more
const KIND_BY_ROUTE = { 'variants/make': 'variants', 'variants/review': 'variants-review', 'page/new': 'new-page', 'page/change': 'new-page', 'page/review': 'new-page-review', fix: 'fix', 'fix/list': 'fix', 'optel/issues': 'issues', impact: 'impact',
  'findings/attachments': 'evidence', 'design/draft/migrate': 'migration', 'design/draft/ask': 'redesign', suggest: 'suggest', route: 'router', 'proposal/tune': 'tuners' };
const KIND_BY_TASK = { 'stardust.memory': 'memory', 'stardust.tuners': 'tuners', 'stardust.suggest': 'suggest', 'stardust.locate': 'locate', 'stardust.answer': 'answer', router: 'router', 'stardust.board.read': 'board', 'stardust.board.locate': 'board', 'optel.answer': 'data-answer' };
export function kindOf(route, body = {}) { if (route === 'reply') return body.reach?.newBlock || body.reach?.canvas || body.output === 'block' ? 'block' : 'comment'; if (route === 'variants/make' && body.output === 'changed-page') return 'changed-page';
  if (route === 'variants/make' && body.output === 'block') return 'block'; return KIND_BY_ROUTE[route] || (String(route || '').startsWith('board/') ? 'board' : clip(route, 40) || 'other'); }

// usageFor(ctx, { route, body, site }) → the request's use of the model:
//   admit(weight)        null, or the refusal ({ status, error, code, retryAt }) when the day's cap, the person's hour, week or day is used up; counts the
//                        request and holds its estimated cost against the cap
//   release()            what the request holds is given back: when it ends. withRun(): it stays with the engine run the request started,
//                        and is given back where the run settles (tag().reserved names it)
//   metered(llm)         the client, every call noted (and admitted as a light request when the route did not admit itself)
//   tag(extra)           what an engine run's document carries, so its calls are noted as this request's where the engine lives
//   upload(id, bytes, kind)  null, or the refusal when the file or the person's uploads are over their size; counts it
//   mine(), settled()    the person's own sums; every note written (a host without waitUntil, a test)
export function usageFor(ctx, { route = '', body = {}, site = null } = {}) {
  const clock = typeof ctx.clock === 'function' ? ctx.clock : Date.now; const limits = limitsOf(ctx.env); const prices = pricesFor(ctx.env); const st = usageStore({ db: ctx.db, store: ctx.store });
  const person = personOf(ctx.user); const owner = ownerOf(person, ctx.space || ''); const kind = kindOf(route, body); const run = mkId('rq'); const pending = new Set(); let admitted = null;
  let hashed = null; const who = () => (person ? (hashed ||= hashOwner(owner, ctx.env)) : Promise.resolve('')); // (what a deleted person's totals are kept under: read with theirs)
  // the person's week: the limit named for them (by their owner id or email address), else everyone's; nobody signed in has none
  // (a person named with a week of their own is not held to the common day: their own week bounds them)
  const nameOf = (k) => (Object.hasOwn(limits.weekCaps, k) ? limits.weekCaps[k] : null); const named = person ? nameOf(owner) ?? nameOf(String(ctx.user?.email || '').toLowerCase()) : null;
  const weekCap = person ? named ?? limits.weekCap : 0; const ownCap = person && named == null ? limits.ownDayCap : 0;
  // the person's own sums, and where a week's limit holds for them their share of it (what they hold now included): how much is used and
  // left, when it starts again, and from 80% a sentence that says so
  const mine = async () => { const now = clock(); const w = await who(); const m = await st.mine(owner, now, { who: w, uploadsSince: now - limits.uploadKeep }); if (!weekCap) return m;
    const s = await st.sums(owner, w, now); const share = Math.min(1, Math.round((s.week + s.mine) / weekCap * 100) / 100); const next = weekEnd(now);
    return { ...m, week: { ...m.week, share, left: Math.round((1 - share) * 100) / 100, warn: share >= 0.8, resets: iso(next),
      ...(share >= 0.8 ? { note: `You have used ${share >= 1 ? 'all' : `${Math.round(share * 100)}%`} of your share of Stardust's model work for this week: it starts again on ${mondayOf(next)}.` } : {}) } }; };
  const later = (job) => { const p = Promise.resolve(job).catch((e) => console.error('[usage]', e?.message || e)).finally(() => pending.delete(p)); pending.add(p); if (typeof ctx.waitUntil === 'function') { try { ctx.waitUntil(p); } catch {} } return p; };
  let asking = null; const admit = (weight = 'main') => (asking ||= admitNow(weight)); // (asked once for a request, however many of its calls ask at the same moment)
  async function admitNow(weight) { const now = clock(); let no = null;
    try { const caps = { day: limits.dayCap, week: weekCap, own: ownCap }; const capped = !!(caps.day || caps.week || caps.own); const cost = capped ? estimateOf(kind, body, weight, limits.estimates, route) : 0;
      // what is in the way of this request, from the sums the caps read: the day used up for everyone; the person's own week, then their own
      // day, used up or without room for its estimate; or not room enough left in the day for it
      const over = (s) => (caps.day && s.day >= caps.day ? overDay(now) : caps.week && s.week + s.mine + cost > caps.week + EPS ? overShare(true, s.week >= caps.week, now)
        : caps.own && s.own + s.mine + cost > caps.own + EPS ? overShare(false, s.own >= caps.own, now) : caps.day && s.day + s.held + cost > caps.day + EPS ? overRoom(now, s.day + cost <= caps.day + EPS) : null);
      if (capped) no = over(await st.sums(owner, await who(), now));
      const limit = weight === 'light' ? limits.light : limits.hour;
      // (the request is counted and its count checked in one step: of many sent at the same moment only as many as the limit are written)
      if (!no && person && limit && !(await st.request(owner, weight, route, now, { limit, who: await who() }))) { const r = await st.recent(owner, weight, now - HOUR, await who()); no = overHour(limit, (r.first || now) + HOUR, now); }
      // (the estimate is held in the one step that checks the caps: of requests admitted at the same moment, only as many as there is room for)
      if (!no && capped) { if (await st.hold(run, { owner, who: await who(), at: now, until: now + limits.holdFor, cost, caps })) held = cost; else no = over(await st.sums(owner, await who(), now)) || overRoom(now, true); } }
    catch (e) { console.error('[usage] admit', e?.message || e); } // the limits never stop a request because their own store failed
    admitted = { no }; return no; }
  const note = (c) => { const tokens = tokensOf(c.usage); const { cost, priced } = costOf(c.model, tokens, prices);
    return later(st.note({ at: clock(), owner, site, route, task: c.task || null, kind: KIND_BY_TASK[c.task] || kind, run, thread: typeof body.threadId === 'string' ? body.threadId : null, model: c.model, source: 'call', tokens, cost, priced })); };
  const gate = async () => { const no = await admit('light'); if (no) throw new LimitError(no); };
  function metered(given) { const llm = given?.unmetered || given; if (!llm?.messages) return llm; const inner = llm.messages; // (a client metered for an earlier request is metered again, for this one)
    const bare = (req) => { const { [TASK]: task, ...rest } = req || {}; return { task, rest }; };
    const messages = { ...inner,
      create: async (req) => { await gate(); const { task, rest } = bare(req); const m = await inner.create(rest); await note({ model: rest.model, task, usage: m?.usage }); return m; } };
    if (typeof inner.stream === 'function') messages.stream = (req, opts) => { const { task, rest } = bare(req); let s = null; const open = () => (s ||= inner.stream(rest, opts));
      // each attempt of a stream is a call of its own (a dropped stream opened again): its input is counted when it starts, its output as it ends
      const it = (async function* () { await gate(); let u = null; const flush = async () => { const had = u; u = null; if (had) await note({ model: rest.model, task, usage: had }); };
        try { for await (const e of open()) { if (e?.type === 'message_start') { await flush(); u = { ...(e.message?.usage || {}) }; } else if (e?.type === 'message_delta' && e.usage) u = { ...(u || {}), ...Object.fromEntries(Object.entries(e.usage).filter(([, v]) => v != null)) }; yield e; } u ||= {}; }
        finally { await flush(); } })();
      return { [Symbol.asyncIterator]: () => it, finalMessage: async () => { for await (const _ of it); return typeof open().finalMessage === 'function' ? open().finalMessage() : undefined; } }; };
    return { ...llm, messages, unmetered: llm }; }
  const tag = (extra = {}) => ({ owner, site, route, kind, thread: typeof body.threadId === 'string' ? body.threadId : null, ...(held ? { reserved: run, caps: { week: weekCap, own: ownCap } } : {}), ...extra });
  let held = 0; let kept = false; // what this request holds of the caps (dollars), and whether a run it started keeps it
  const release = () => { if (!held || kept) return Promise.resolve(); held = 0; return later(st.release(run)); }; const withRun = () => { if (held) kept = true; };
  async function upload(id, bytes, what = 'file') { if (limits.uploadMax && bytes > limits.uploadMax) return overUpload(limits.uploadMax); if (!person) return null;
    try { const since = clock() - limits.uploadKeep; // (given again, an upload is kept from now; one past its time no longer counts)
      if (!(await st.hasUpload(owner, id, since)) && limits.uploadTotal && (await st.uploaded(owner, since)) + bytes > limits.uploadTotal) return overUploads(limits.uploadTotal); await st.noteUpload(owner, id, bytes, what, clock(), limits.uploadKeep); }
    catch (e) { console.error('[usage] upload', e?.message || e); } return null; }
  return { owner, kind, run, limits, admit, release, withRun, metered, tag, upload, note, mine, report: (o) => st.report({ now: clock(), ...o }), settled: async () => { while (pending.size) await Promise.all([...pending]); },
    get admitted() { return !!admitted && !admitted.no; } };
}

// ---------- an engine run's calls ----------
// An engine run looked at while it goes on (handlers.mjs runWatch), with what it has cost so far: what its request holds (id; tag.caps: its
// person's week and day) is raised to that cost, so the caps count the run before it settles. → why it cannot go on, or null: the day has
// reached its cap for everyone, or the run has cost more than it held and the day has no room for the rest. Never for its person's week
// or day: a person is refused before a run starts, never halfway; what the run has cost counts toward them, so their next request is refused
export async function runOver({ db = null, store, env = {} }, tag, cost, { id, now = Date.now() } = {}) { const l = limitsOf(env); const caps = { day: l.dayCap, week: Number(tag?.caps?.week) || 0, own: Number(tag?.caps?.own) || 0 };
  if (!caps.day && !caps.week && !caps.own) return null; const st = usageStore({ db, store });
  const grew = await st.raise(id, { owner: tag?.owner || '', at: now, until: now + l.holdFor, cost }); if (!caps.day) return null; const s = await st.sums('', '', now);
  if (s.day >= caps.day) return 'Stardust has used its model budget for today, for everyone (it is free again at midnight UTC)';
  return grew && s.day + s.held > caps.day + EPS ? 'this run needed more of the model than was set aside for it, and Stardust\'s model budget for today has no room left' : null; }
// what a run's model calls have cost so far (engine.mjs usage())
export const runCostOf = (env, calls) => { const prices = pricesFor(env); return (Array.isArray(calls) ? calls : []).reduce((a, c) => a + costOf(c.model, tokensOf(c.usage), prices).cost, 0); };
// What the engine kept of a run's model calls (engine.mjs usage(): [{ id, at, model, usage }]) as rows of the person who asked (tag: what
// the request left on the run's document). Each call is named by its conversation and entry, so a run settled twice is counted once.
export async function noteEngineCalls({ db = null, store, env = {} }, tag, calls, { conv, sub } = {}) { if (!Array.isArray(calls) || !calls.length) return 0;
  const st = usageStore({ db, store }); const prices = pricesFor(env); let n = 0;
  for (const c of calls) { const tokens = tokensOf(c.usage); const { cost, priced } = costOf(c.model, tokens, prices);
    if (await st.note({ id: `e_${conv}_${c.id}`, at: Number(c.at) || Date.now(), owner: tag?.owner || '', site: tag?.site || null, route: tag?.route || null, task: 'engine', kind: tag?.kind || 'engine', run: `engine:${conv}:${sub}`, thread: tag?.thread || null, model: c.model, source: 'engine', tokens, cost, priced })) n += 1; }
  return n; }

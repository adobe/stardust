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
//   stops calling the model for the day once the day's estimated cost passes its cap (a circuit breaker; off unless SL_DAILY_CAP_USD is set).
// Kept in the memory's database (ctx.db: usage_calls, usage_requests, usage_uploads); without one, in the store: sums per day and per
// person and day, a person's request times and upload sizes, each one value read and written again (two writes at once can lose one).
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
// five times as many), megabytes an upload and a person's uploads together, dollars a day for everyone (none unless set)
export function limitsOf(env = {}) { const hour = num(env.SL_RATE_HOUR, 60);
  return { hour, light: num(env.SL_RATE_HOUR_LIGHT, hour * 5), uploadMax: num(env.SL_UPLOAD_MAX_MB, 10) * MB, uploadTotal: num(env.SL_UPLOAD_TOTAL_MB, 200) * MB, dayCap: num(env.SL_DAILY_CAP_USD, 0) }; }
// a refusal a route answers as it is: { status, error }; thrown (LimitError) where the model is reached with no route to answer it
export class LimitError extends Error { constructor({ status, error }) { super(error); this.status = status; this.limit = true; } }
const inWords = (ms) => { const m = Math.max(1, Math.ceil(ms / 60e3)); const h = Math.floor(m / 60); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : m % 60 ? `${h} h ${m % 60} min` : `${h} hour${h === 1 ? '' : 's'}`; };
const overHour = (limit, freeAt, now) => ({ status: 429, code: 'rate', retryAt: iso(freeAt), error: `That is ${limit} requests to the model in an hour, the most one person can make: the next one can go in ${inWords(freeAt - now)}.` });
const overDay = (now) => { const next = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()) + DAY;
  return { status: 503, code: 'day-cap', retryAt: iso(next), error: `Stardust has used its model budget for today, for everyone: it is free again at midnight UTC, in ${inWords(next - now)}.` }; };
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
  'CREATE TABLE IF NOT EXISTS usage_uploads (owner TEXT NOT NULL, id TEXT NOT NULL, bytes INTEGER NOT NULL, kind TEXT, at TEXT, PRIMARY KEY (owner, id))',
];
const schemas = new WeakMap();
const ensure = (db) => { if (!schemas.has(db)) schemas.set(db, db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { schemas.delete(db); throw e; })); return schemas.get(db); };
const rows = async (q) => ((await q.all())?.results || []);
const sumsOf = (t = '') => `COUNT(*) calls, COALESCE(SUM(${t}input), 0) input, COALESCE(SUM(${t}output), 0) output, COALESCE(SUM(${t}cache_read), 0) cacheRead, COALESCE(SUM(${t}cache_write), 0) cacheWrite, COALESCE(SUM(${t}cost), 0) cost`;
const sums = sumsOf();
const round = (r) => (r ? { ...r, cost: Math.round(Number(r.cost || 0) * 1e6) / 1e6 } : r);

// a call as it is kept (note): { id?, at (ms), owner, site, route, task, kind, run, thread, model, source: 'call' | 'engine', tokens, cost, priced }
function sqlUsage(db) {
  const q = (sql, ...a) => db.prepare(sql).bind(...a);
  return { db: true,
    // one row per call; a call noted twice (an engine run settled again after a restart) is kept once
    async note(c) { await ensure(db); const t = c.tokens;
      const r = await q('INSERT INTO usage_calls (id, at, day, week, owner, site, route, task, kind, run, thread, model, source, input, output, cache_read, cache_write, cost, priced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
        c.id || mkId('uc'), iso(c.at), dayOf(c.at), weekOf(c.at), c.owner || '', clip(c.site), clip(c.route, 80), clip(c.task, 80), clip(c.kind, 40), clip(c.run, 120), clip(c.thread, 80), clip(c.model, 80), c.source || 'call',
        t.input, t.output, t.cacheRead, t.cacheWrite, c.cost || 0, c.priced === false ? 0 : 1).run(); return Number(r?.meta?.changes || 0) > 0; },
    async daySum(day) { await ensure(db); return Number((await q('SELECT COALESCE(SUM(cost), 0) cost FROM usage_calls WHERE day = ?', day).first())?.cost || 0); },
    // this owner's requests in the last hour, of one weight: how many, and when the oldest was
    async recent(owner, weight, since) { await ensure(db); const r = await q('SELECT COUNT(*) n, MIN(at) first FROM usage_requests WHERE owner = ? AND weight = ? AND at > ?', owner, weight, since).first(); return { n: Number(r?.n || 0), first: Number(r?.first || 0) }; },
    async request(owner, weight, route, at) { await ensure(db); await db.batch([q('DELETE FROM usage_requests WHERE owner = ? AND at <= ?', owner, at - 2 * HOUR), q('INSERT INTO usage_requests (owner, at, weight, route) VALUES (?, ?, ?, ?)', owner, at, weight, clip(route, 80))]); },
    async uploaded(owner) { await ensure(db); return Number((await q('SELECT COALESCE(SUM(bytes), 0) b FROM usage_uploads WHERE owner = ?', owner).first())?.b || 0); },
    async hasUpload(owner, id) { await ensure(db); return !!(await q('SELECT 1 x FROM usage_uploads WHERE owner = ? AND id = ?', owner, id).first()); },
    async noteUpload(owner, id, bytes, kind, at) { await ensure(db); await q('INSERT INTO usage_uploads (owner, id, bytes, kind, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner, id) DO UPDATE SET bytes = excluded.bytes, at = excluded.at', owner, clip(id, 120), int(bytes), clip(kind, 40), iso(at)).run(); },
    async dropUpload(owner, id) { await ensure(db); await q('DELETE FROM usage_uploads WHERE owner = ? AND id = ?', owner, clip(id, 120)).run(); },
    // a person's own: this week (by kind of output), today, and their uploads
    async mine(owner, now) { await ensure(db); const week = weekOf(now), day = dayOf(now);
      const [w, d, kinds, up] = await Promise.all([q(`SELECT ${sums} FROM usage_calls WHERE owner = ? AND week = ?`, owner, week).first(), q(`SELECT ${sums} FROM usage_calls WHERE owner = ? AND day = ?`, owner, day).first(),
        rows(q(`SELECT COALESCE(kind, '') kind, ${sums} FROM usage_calls WHERE owner = ? AND week = ? GROUP BY 1 ORDER BY cost DESC`, owner, week)), this.uploaded(owner)]);
      return { week: { since: week, ...round(w), byKind: kinds.map(round) }, today: { day, ...round(d) }, uploads: { bytes: up } }; },
    // for whoever runs the server (the observe step): per person and week, per kind of output, per day, and the calls with no price
    async report({ since = '2000-01-01' } = {}) { await ensure(db);
      const people = await rows(q('SELECT 1 x FROM sqlite_master WHERE type = \'table\' AND name = \'people\'')).then((r) => r.length > 0).catch(() => false);
      const [perPerson, perKind, perDay, unpriced] = await Promise.all([
        rows(q(`SELECT u.owner owner, u.week week, ${people ? 'p.email email, p.name name,' : ''} ${sumsOf('u.')}, COUNT(DISTINCT u.run) runs FROM usage_calls u ${people ? 'LEFT JOIN people p ON u.owner = \'p:\' || p.person' : ''} WHERE u.day >= ? GROUP BY u.owner, u.week ORDER BY u.week DESC, cost DESC`, since)),
        rows(q(`SELECT COALESCE(kind, '') kind, source, ${sums}, COUNT(DISTINCT run) runs FROM usage_calls WHERE day >= ? GROUP BY 1, 2 ORDER BY cost DESC`, since)),
        rows(q(`SELECT day, ${sums}, COUNT(DISTINCT owner) people FROM usage_calls WHERE day >= ? GROUP BY day ORDER BY day DESC`, since)),
        rows(q('SELECT model, COUNT(*) calls FROM usage_calls WHERE day >= ? AND priced = 0 GROUP BY model', since))]);
      return { since, perPerson: perPerson.map(round), perKind: perKind.map(round), perDay: perDay.map(round), unpriced }; } };
}
// without a database: sums only (per day, and per person and day), kept 60 days; a person's request times; a person's uploads by id
const KEEP = 60 * 86400; const add = (a = {}, c) => ({ calls: (a.calls || 0) + 1, input: (a.input || 0) + c.tokens.input, output: (a.output || 0) + c.tokens.output, cacheRead: (a.cacheRead || 0) + c.tokens.cacheRead, cacheWrite: (a.cacheWrite || 0) + c.tokens.cacheWrite, cost: Math.round(((a.cost || 0) + (c.cost || 0)) * 1e8) / 1e8 });
const dayKey = (day) => `usage:day:${day}`; const ownKey = (owner, day) => `usage:own:${owner}:${day}`; const reqKey = (owner) => `usage:req:${owner}`; const upKey = (owner) => `usage:up:${owner}`;
function kvUsage(store) {
  const get = async (k, empty) => (await store.get(k)) || empty;
  const days = (now, n) => Array.from({ length: n }, (_, i) => dayOf(now - i * DAY));
  return { db: false,
    async note(c) { const day = dayOf(c.at); const all = await get(dayKey(day), {}); await store.put(dayKey(day), { ...add(all, c), byKind: { ...(all.byKind || {}), [c.kind || '']: add(all.byKind?.[c.kind || ''], c) } }, { ttl: KEEP });
      if (c.owner) { const k = ownKey(c.owner, day); const o = await get(k, {}); await store.put(k, { ...add(o, c), byKind: { ...(o.byKind || {}), [c.kind || '']: add(o.byKind?.[c.kind || ''], c) } }, { ttl: KEEP }); } return true; },
    daySum: async (day) => Number((await get(dayKey(day), {})).cost || 0),
    async recent(owner, weight, since) { const list = (await get(reqKey(owner), [])).filter((x) => x.w === weight && x.at > since); return { n: list.length, first: list.length ? Math.min(...list.map((x) => x.at)) : 0 }; },
    async request(owner, weight, route, at) { const list = (await get(reqKey(owner), [])).filter((x) => x.at > at - 2 * HOUR); list.push({ at, w: weight }); await store.put(reqKey(owner), list.slice(-2000), { ttl: 3 * 3600 }); },
    uploaded: async (owner) => Object.values(await get(upKey(owner), {})).reduce((a, b) => a + Number(b || 0), 0),
    hasUpload: async (owner, id) => id in (await get(upKey(owner), {})),
    async noteUpload(owner, id, bytes) { const all = await get(upKey(owner), {}); all[id] = int(bytes); await store.put(upKey(owner), all); },
    async dropUpload(owner, id) { const all = await get(upKey(owner), {}); if (id in all) { delete all[id]; await store.put(upKey(owner), all); } },
    async mine(owner, now) { const week = weekOf(now); const list = await Promise.all(days(now, 7).filter((d) => d >= week).map((d) => get(ownKey(owner, d), null))); const tot = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 }; const kinds = {};
      const plus = (a, b) => { for (const f of Object.keys(tot)) a[f] = (a[f] || 0) + Number(b[f] || 0); };
      for (const d of list.filter(Boolean)) { plus(tot, d); for (const [k, v] of Object.entries(d.byKind || {})) plus((kinds[k] ||= {}), v); }
      const t = list[0] || {}; return { week: { since: week, ...round(tot), byKind: Object.entries(kinds).map(([kind, v]) => round({ kind, ...v })).sort((a, b) => b.cost - a.cost) },
        today: { day: dayOf(now), calls: t.calls || 0, input: t.input || 0, output: t.output || 0, cacheRead: t.cacheRead || 0, cacheWrite: t.cacheWrite || 0, cost: round({ cost: t.cost || 0 }).cost }, uploads: { bytes: await this.uploaded(owner) } }; },
    // (no rows to group without a database: the last 30 days' sums, as kept)
    async report({ now = Date.now() } = {}) { const list = await Promise.all(days(now, 30).map(async (day) => ({ day, ...(await get(dayKey(day), null) || { none: true }) })));
      return { since: dayOf(now - 29 * DAY), perPerson: [], perKind: [], perDay: list.filter((d) => !d.none).map(({ byKind, ...d }) => round(d)), unpriced: [], note: 'No database on this server: only each day\'s sums are kept.' }; } };
}
export const usageStore = ({ db = null, store }) => (db ? sqlUsage(db) : kvUsage(store));

// ---------- a request's use ----------
// The routes a person starts model work with: each counts as one request of theirs, whatever it calls inside. Any other route that reaches
// the model (the overlay's own helpers: suggestions, routing, names, reads of a saved reference) counts as a light one.
export const MAIN_ROUTES = new Set(['reply', 'variants/make', 'variants/review', 'page/new', 'fix', 'optel/issues', 'findings/attachments', 'design/draft/migrate', 'design/draft/ask']);
// the kind of output a call was for: from the route and what the request asks, a task's own where it says more
const KIND_BY_ROUTE = { 'variants/make': 'variants', 'variants/review': 'variants-review', 'page/new': 'new-page', fix: 'fix', 'fix/list': 'fix', 'optel/issues': 'issues', impact: 'impact',
  'findings/attachments': 'evidence', 'design/draft/migrate': 'migration', 'design/draft/ask': 'redesign', suggest: 'suggest', route: 'router', 'proposal/tune': 'tuners' };
const KIND_BY_TASK = { 'stardust.memory': 'memory', 'stardust.tuners': 'tuners', 'stardust.suggest': 'suggest', router: 'router', 'stardust.board.read': 'board', 'stardust.board.locate': 'board', 'optel.answer': 'data-answer' };
export function kindOf(route, body = {}) { if (route === 'reply') return body.reach?.newBlock || body.reach?.canvas || body.output === 'block' ? 'block' : 'comment'; if (route === 'variants/make' && body.output === 'changed-page') return 'changed-page';
  if (route === 'variants/make' && body.output === 'block') return 'block'; return KIND_BY_ROUTE[route] || (String(route || '').startsWith('board/') ? 'board' : clip(route, 40) || 'other'); }

// usageFor(ctx, { route, body, site }) → the request's use of the model:
//   admit(weight)        null, or the refusal ({ status, error, retryAt }) when the day's cap or the person's hour is used up; counts the request
//   metered(llm)         the client, every call noted (and admitted as a light request when the route did not admit itself)
//   tag(extra)           what an engine run's document carries, so its calls are noted as this request's where the engine lives
//   upload(id, bytes, kind)  null, or the refusal when the file or the person's uploads are over their size; counts it
//   mine(), settled()    the person's own sums; every note written (a host without waitUntil, a test)
export function usageFor(ctx, { route = '', body = {}, site = null } = {}) {
  const clock = typeof ctx.clock === 'function' ? ctx.clock : Date.now; const limits = limitsOf(ctx.env); const prices = pricesFor(ctx.env); const st = usageStore({ db: ctx.db, store: ctx.store });
  const person = personOf(ctx.user); const owner = ownerOf(person, ctx.space || ''); const kind = kindOf(route, body); const run = mkId('rq'); const pending = new Set(); let admitted = null;
  const later = (job) => { const p = Promise.resolve(job).catch((e) => console.error('[usage]', e?.message || e)).finally(() => pending.delete(p)); pending.add(p); if (typeof ctx.waitUntil === 'function') { try { ctx.waitUntil(p); } catch {} } return p; };
  async function admit(weight = 'main') { if (admitted) return admitted.no; const now = clock(); let no = null;
    try { if (limits.dayCap && (await st.daySum(dayOf(now))) >= limits.dayCap) no = overDay(now);
      const limit = weight === 'light' ? limits.light : limits.hour;
      if (!no && person && limit) { const r = await st.recent(owner, weight, now - HOUR); if (r.n >= limit) no = overHour(limit, r.first + HOUR, now); else await st.request(owner, weight, route, now); } }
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
  const tag = (extra = {}) => ({ owner, site, route, kind, thread: typeof body.threadId === 'string' ? body.threadId : null, ...extra });
  async function upload(id, bytes, what = 'file') { if (limits.uploadMax && bytes > limits.uploadMax) return overUpload(limits.uploadMax); if (!person) return null;
    try { if (await st.hasUpload(owner, id)) return null; if (limits.uploadTotal && (await st.uploaded(owner)) + bytes > limits.uploadTotal) return overUploads(limits.uploadTotal); await st.noteUpload(owner, id, bytes, what, clock()); }
    catch (e) { console.error('[usage] upload', e?.message || e); } return null; }
  return { owner, kind, run, limits, admit, metered, tag, upload, note, mine: () => st.mine(owner, clock()), report: (o) => st.report({ now: clock(), ...o }), settled: async () => { while (pending.size) await Promise.all([...pending]); },
    get admitted() { return !!admitted && !admitted.no; } };
}

// ---------- an engine run's calls ----------
// What the engine kept of a run's model calls (engine.mjs usage(): [{ id, at, model, usage }]) as rows of the person who asked (tag: what
// the request left on the run's document). Each call is named by its conversation and entry, so a run settled twice is counted once.
export async function noteEngineCalls({ db = null, store, env = {} }, tag, calls, { conv, sub } = {}) { if (!Array.isArray(calls) || !calls.length) return 0;
  const st = usageStore({ db, store }); const prices = pricesFor(env); let n = 0;
  for (const c of calls) { const tokens = tokensOf(c.usage); const { cost, priced } = costOf(c.model, tokens, prices);
    if (await st.note({ id: `e_${conv}_${c.id}`, at: Number(c.at) || Date.now(), owner: tag?.owner || '', site: tag?.site || null, route: tag?.route || null, task: 'engine', kind: tag?.kind || 'engine', run: `engine:${conv}:${sub}`, thread: tag?.thread || null, model: c.model, source: 'engine', tokens, cost, priced })) n += 1; }
  return n; }

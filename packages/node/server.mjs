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
// Stardust — the local server: the API (threads, versions, the design agent's replies) and the overlay's scripts, on your machine.
//   node packages/node/server.mjs              → http://127.0.0.1:4330
// Env:
//   ANTHROPIC_API_KEY (or the Foundry / OpenAI keys: packages/server/src/client.mjs)   the model; without one the overlay works, nobody answers
//   SL_MODELS     which model does which task (packages/server/src/models.mjs)
//   SL_STATE      where threads and versions are kept (default packages/node/state)
//   SL_MEMORY     the memory's database (packages/server/src/memorydb.mjs): a SQLite file, default memory.sqlite in the state folder; off: none
//                 (the memory then stays under each browser's space in the state, as before)
//   SL_CODE       a passcode the overlay must send for every model call
//   SL_PROXY=on   serve any page at /s/<host>/<path> with the overlay added (its CSP dropped): for your own use, never on a public host
//   SL_FORWARD_SECRET       the forwarding service's secret (32 to 256 characters in the documented grammar; read only with forwarded: true)
//   SL_FORWARD_SECRET_NEXT  its next secret while it is replaced (read only with forwarded: true)
//   HOST, PORT    where it listens (default 127.0.0.1:4330: this machine only)
//   SL_OPEN=1     with no sign-in (the default auth), answer requests from anywhere, not only this computer's pages, extension and processes
// As a module, startServer() takes what a host adds: an auth, modules, a model client of its own (llm: a test's fake one), a wrapper
// around the handler, extra fields per request, routes of its own, profiles of the pages it knows (packages/server/src/registry.mjs), folders their JSON is read from, extra request headers to allow,
// and forwarded: true when a trusted service sends its secret and the signed-in person's token.
import http from 'node:http'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { readFile, writeFile, rename, stat, mkdir, unlink, readdir } from 'node:fs/promises'; import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createHandler } from '../server/src/handlers.mjs';
import { bearerOf, FORWARDED_DENIED, FORWARDED_HEADER, forwardingDigests, forwardingMatches, forwardingOf, withoutForwarding } from '../server/src/auth-forwarded.mjs';
import { ADOBE_TOKEN_HEADER, pageHeaders } from '../server/src/auth-ims.mjs';
import { client, describe } from '../server/src/client.mjs';
import { queryOf } from '../server/src/query.mjs';
import { rawHeaders } from '../server/src/raw-answer.mjs';
import { parsePath, proxyRequest, fromCopy, injectFor } from '../server/src/proxy.mjs';
import { servedOverlay } from '../overlay/served.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OVERLAY = path.resolve(HERE, '../overlay/src');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.zip': 'application/zip' };

// state on disk, one JSON file per key; a write lands whole (a temp file renamed over the key's file), so two writes never interleave.
// A value kept for a time (put's { ttl }, in seconds) has its end in one index beside the files (_expires.json): past it, the key reads as
// absent and its file is deleted (when read, and by sweep()). list(prefix) names the keys kept, as their files name them (a key's ':' and
// '/' are '_' there: such a name reads, writes and deletes the same file); delete(k) removes one.
export function fileStore(dir, { clock = Date.now } = {}) {
  const name = (k) => k.replace(/[:/]/g, '_'); const file = (k) => path.join(dir, `${name(k)}.json`); const index = path.join(dir, '_expires.json');
  let ends = null; const loaded = async () => { if (!ends) { try { ends = JSON.parse(await readFile(index, 'utf8')) || {}; } catch { ends = {}; } } return ends; };
  const land = async (f, text) => { const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`; await writeFile(tmp, text); await rename(tmp, f); };
  const keepEnds = () => land(index, JSON.stringify(ends));
  const drop = async (k) => { await unlink(file(k)).catch(() => {}); const e = await loaded(); if (name(k) in e) { delete e[name(k)]; await keepEnds(); } };
  const gone = async (k) => { const end = (await loaded())[name(k)]; if (!end || end > clock()) return false; await drop(k); return true; };
  return { file, lossy: true,
    get: async (k) => { if (await gone(k)) return null; try { return JSON.parse(await readFile(file(k), 'utf8')); } catch { return null; } },
    put: async (k, v, o) => { await land(file(k), JSON.stringify(v, null, 1)); const e = await loaded(); const n = name(k);
      if (o?.ttl > 0) { e[n] = clock() + Math.round(o.ttl * 1000); await keepEnds(); } else if (n in e) { delete e[n]; await keepEnds(); } },
    delete: drop,
    list: async (prefix = '') => { const e = await loaded(); const p = name(prefix); const now = clock();
      return (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f.startsWith(p)).map((f) => f.slice(0, -5)).filter((n) => !(e[n] && e[n] <= now)); },
    // every key past its end, deleted: the number
    sweep: async () => { const e = await loaded(); const now = clock(); const over = Object.keys(e).filter((n) => e[n] <= now); for (const n of over) { await unlink(path.join(dir, `${n}.json`)).catch(() => {}); delete e[n]; } if (over.length) await keepEnds(); return over.length; } };
}

// A request from this computer (the default auth answers no other: packages/server/src/auth.mjs): from this machine, and from a page on
// localhost, an extension, or a process here (no Origin, no Sec-Fetch-Site, or this server's own pages). A website open in the same browser
// sends its own Origin, so it cannot use the server, its model key or its threads.
const LOOP = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/; const LOCAL_PAGE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/; const EXTENSION = /^(chrome|moz|safari-web)-extension:\/\/[\w.-]+$/;
export function isLocal(req) { if (!LOOP.test(req.socket?.remoteAddress || '')) return false; const o = req.headers.origin; const sfs = req.headers['sec-fetch-site'];
  return o ? LOCAL_PAGE.test(o) || EXTENSION.test(o) : !sfs || sfs === 'same-origin' || sfs === 'none'; }
const forwardedClaim = (req) => { const authorizations = [], values = [];
  for (let i = 0; i < req.rawHeaders.length; i += 2) { const name = req.rawHeaders[i].toLowerCase();
    if (name === 'authorization') authorizations.push(req.rawHeaders[i + 1]); else if (name === FORWARDED_HEADER) values.push(req.rawHeaders[i + 1]); }
  return { authorization: authorizations.length === 1 ? authorizations[0] : '', hasAuthorization: authorizations.length > 0, hasForwarding: values.length > 0, value: values.join(', ') }; };
const removeForwardedHeader = (req) => { const distinct = req.headersDistinct; delete req.headers[FORWARDED_HEADER]; delete distinct[FORWARDED_HEADER];
  for (let i = req.rawHeaders.length - 2; i >= 0; i -= 2) if (req.rawHeaders[i].toLowerCase() === FORWARDED_HEADER) req.rawHeaders.splice(i, 2); };

export async function sweepSessions(dir) { let n = 0;
  for (const f of await readdir(dir).catch(() => [])) { if (!/^authsess_as_[a-f0-9]{48}\.json$/.test(f)) continue; const file = path.join(dir, f);
    let s = null; try { s = JSON.parse(await readFile(file, 'utf8')); } catch {} if (!s || Object.hasOwn(s, 'token') || !(s.exp > Date.now())) { await unlink(file).catch(() => {}); n += 1; } }
  return n; }
// The memory's database and the engine keep their data with Node's own SQLite (node:sqlite, there without a flag since 22.13). Without it the
// server used to start and then fail every reply: it says so instead, before it listens. Null: this Node will do.
export function tooOld(env = process.env, builtin = process.getBuiltinModule) {
  if ((env.SL_MEMORY === 'off' && env.SL_ENGINE === 'off') || (typeof builtin === 'function' && builtin('node:sqlite'))) return null;
  return `Stardust needs Node 22.13 or later (this is ${process.version}). Install a newer one from https://nodejs.org, then start again.`; }
export async function startServer({ auth, modules = [], profiles, llm: given, wrap = (h) => h, requestExtras = async () => ({}), routes = null, assets: assetDirs = [], headers: allow = [], forwarded = false, env = process.env, log = true, skillFetch = null } = {}) {
  const forwarding = forwardingOf(forwarded, env); if (forwarding.on && !forwarding.valid) throw new Error(forwarding.error);
  if (forwarding.on && auth?.forwarded !== true) throw new Error('forwarded needs an auth marked forwarded: true');
  const forwardingHashes = forwarding.on ? await forwardingDigests(forwarding.secrets) : []; const shownEnv = withoutForwarding(env, forwarding.names);
  const PORT = Number(shownEnv.PORT || 4330); const HOST = shownEnv.HOST || '127.0.0.1';
  const STATE = path.resolve(shownEnv.SL_STATE || path.join(HERE, 'state')); await mkdir(STATE, { recursive: true });
  const disk = fileStore(STATE); const store = { get: disk.get, put: disk.put, delete: disk.delete, list: disk.list, lossy: true };
  // what was kept for a time and is past it goes from the disk: now, and every hour while the server runs
  { const sweep = () => disk.sweep().then((n) => { if (n) console.log(`[store] ${n} expired key${n === 1 ? '' : 's'} deleted`); }, (e) => console.error('[store] sweep', e?.message || e)); sweep(); setInterval(sweep, 3600e3).unref?.(); }
  // sessions written before the store kept a value's end have none on disk: those that ended or were signed out, and any record from before
  // sessions stopped holding a token, are removed when the server starts, so no ended session and no token stay in the state folder
  sweepSessions(STATE).catch(() => {});
  // the memory's database: records, pages, findings and intents per person (SQLite here; D1 on a Worker)
  const db = shownEnv.SL_MEMORY === 'off' || typeof process.getBuiltinModule !== 'function' ? null : (await import('../server/src/db-node.mjs')).nodeDb(shownEnv.SL_MEMORY || path.join(STATE, 'memory.sqlite'));
  // JSON the registry names (site profiles), from the host's asset folders
  const assets = { json: async (p) => { const rel = p.replace(/^\//, ''); for (const base of assetDirs) { try { return JSON.parse(await readFile(path.join(base, rel), 'utf8')); } catch {} } throw new Error(`asset ${p} not found`); } };
  const llm = given !== undefined ? given : await client(shownEnv);
  const handle = wrap(createHandler({ auth, modules, profiles }), { state: STATE });
  // the engine (Pi Durable, packages/server/src/engine.mjs): its runs in SQLite beside the state, gone on with after a restart; off with
  // SL_ENGINE=off, or when no Claude key is set (the replies then work as before)
  let engine = null; if (shownEnv.SL_ENGINE !== 'off' && given === undefined) { try { const [{ createEngine }, { nodeStore, piVersion }, { engineHost, engineResume }] = await Promise.all([import('../server/src/engine.mjs'), import('../server/src/engine-node.mjs'), import('../server/src/handlers.mjs')]);
    const minor = (await piVersion()).split('.').slice(0, 2).join('.'); // one stored file per Pi minor version
    engine = await createEngine({ ...(await nodeStore(path.join(STATE, `engine-pi${minor}.sqlite`))), env: shownEnv, host: engineHost(store, shownEnv, { db }) }); if (engine) { engineResume(store, shownEnv, engine, { db }); console.log(`[engine] on (Pi ${minor})`); } } catch (e) { console.error('[engine] off:', e?.message || e); } }
  const jobs = new Set(), registered = new WeakSet(); const keep = (job) => { if (!job?.then || (typeof job !== 'object' && typeof job !== 'function') || registered.has(job)) return; registered.add(job);
    let watched; watched = Promise.resolve(job).catch((e) => console.error('[api job]', e?.message || e)).finally(() => jobs.delete(watched)); jobs.add(watched); };
  const jobsDone = async () => { while (jobs.size) await Promise.all([...jobs]); };

  // With forwarding, the service's headers cannot be allowed for another origin, even when the host's headers option names them.
  const allowed = forwarding.on ? allow.flatMap((h) => String(h).split(',')).map((h) => h.trim()).filter((h) => h && !['*', 'authorization', FORWARDED_HEADER].includes(h.toLowerCase())) : allow;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': ['content-type', 'x-sl-session', ...allowed].join(', '), 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-private-network': 'true' };
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors }); res.end(JSON.stringify(body)); };
  const readBody = (req) => new Promise((resolve) => { let s = ''; req.on('data', (c) => { s += c; }); req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { resolve({}); } }); });
  // (more: headers a route adds for what it serves)
  const sendFile = async (req, res, file, more = {}) => { let st; try { st = await stat(file); if (!st.isFile()) throw new Error('dir'); } catch { res.writeHead(404, cors); return res.end('not found'); }
    if (res.destroyed) return;
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': st.size, ...cors, ...more });
    const stream = createReadStream(file); let responseClosedFirst = false;
    // Run before pipeline's close listener can destroy a source that was still open.
    const closed = () => { responseClosedFirst = !stream.destroyed || stream.readableEnded; }; res.once('close', closed);
    try { await pipeline(stream, res); } catch (e) { if (e?.code === 'ERR_STREAM_PREMATURE_CLOSE' && responseClosedFirst) return; throw e; } finally { res.off('close', closed); } };
  const toResponse = async (res, r) => { res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); };
  const asRequest = (req) => { const hs = {}; for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') hs[k] = v; return new Request(`http://${HOST}:${PORT}${req.url}`, { method: req.method, headers: hs }); };
  const tools = { json, readBody, sendFile, toResponse, asRequest, cors, store: () => store, state: STATE, port: PORT, host: HOST, isLocal };

  const listen = async (req, res) => {
    const claim = forwarding.on ? forwardedClaim(req) : null; if (claim?.hasForwarding) removeForwardedHeader(req);
    let trusted = false; if (claim && (claim.hasAuthorization || claim.hasForwarding)) {
      trusted = claim.hasForwarding && await forwardingMatches(claim.value, forwardingHashes);
      if (!trusted) { req.resume(); return json(res, 403, { error: FORWARDED_DENIED }); } }
    let url, p; try { url = new URL(req.url, `http://${req.headers.host}`); p = decodeURIComponent(url.pathname); } catch { return json(res, 400, { error: 'Bad request.' }); }
    const api = p.startsWith('/api/');
    // Without forwarding, a preflight gets back the headers it asks for. With forwarding, it gets only the configured allowed headers,
    // never the service's authorization or forwarding header.
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, ...(!forwarding.on && req.headers['access-control-request-headers'] ? { 'access-control-allow-headers': pageHeaders(req.headers['access-control-request-headers']) } : {}) }); return res.end(); }
    if (routes && await routes(req, res, url, tools)) return;
    if (api) {
      const body = req.method === 'POST' ? await readBody(req) : {};
      // (an address that names the page, the space or the board more than once is refused here: query.mjs)
      const asked = queryOf(url.searchParams); if (asked.error) return json(res, 400, { error: asked.error });
      const query = asked.query; if (trusted) delete query.sls;
      const bearer = trusted ? bearerOf(claim.authorization) : undefined;
      let r; try { const handed = { method: req.method, route: p.slice(5), body, query, ...(trusted ? { bearer } : { sessionId: req.headers['x-sl-session'] }), local: isLocal(req), from: req.headers.origin || '', ip: req.socket?.remoteAddress || '', checked: req.headers['x-sl-checked'] === '1', ...(await requestExtras(req)), ...(trusted ? {} : { adobeToken: req.headers[ADOBE_TOKEN_HEADER] }) };
        if (trusted) { handed.bearer = bearer; delete handed.sessionId; handed.query = query; } else if (forwarding.on) delete handed.bearer;
        r = await handle(handed,
        { store, db, assets, llm, env: shownEnv, origin: `http://${req.headers.host || `${HOST}:${PORT}`}`, waitUntil: keep, engine, ...(skillFetch ? { skillFetch } : {}) }); }
      catch (e) { console.error('[api]', p, e); return json(res, 500, { error: String(e?.message || e).slice(0, 300) }); }
      if (r.job) keep(r.job);
      // a page gone (reloaded) does not stop the answer: it is written to the end and kept
      if (r.stream) { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', ...cors }); for await (const ev of r.stream) { if (!res.destroyed) res.write(`data: ${JSON.stringify(ev)}\n\n`); } return res.end(); }
      if (r.raw) { res.writeHead(r.status, rawHeaders(r.raw, cors)); return res.end(Buffer.from(r.raw.data, 'base64')); }
      if (r.status === 204) { res.writeHead(204, cors); return res.end(); } return json(res, r.status, r.body);
    }
    // the overlay as pages get it (with its starter, served.mjs), and the scripts it loads
    if (p === '/overlay.js') { const body = await servedOverlay(OVERLAY); if (res.destroyed) return; res.writeHead(200, { 'content-type': MIME['.js'] || 'text/javascript', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body), ...cors }); return res.end(body); }
    if (/^\/[a-z-]+\.js$/.test(p)) return sendFile(req, res, path.join(OVERLAY, p.slice(1)));
    // the demo page: a fictional product page to try the overlay on (with the extension, or ?overlay to have it added here)
    if (p === '/demo' || p === '/demo/') { if (!url.searchParams.has('overlay')) return sendFile(req, res, path.join(HERE, 'demo/index.html'));
      const html = (await readFile(path.join(HERE, 'demo/index.html'), 'utf8')).replace('</body>', `<script src="/overlay.js" data-api="" data-mode="viewer"></script></body>`); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html); }
    if (shownEnv.SL_PROXY === 'on') { const copy = parsePath(p); if (copy) return toResponse(res, await proxyRequest(asRequest(req), { ...copy, search: url.search, inject: injectFor(copy) }));
      const back = await fromCopy(asRequest(req), url); if (back) return toResponse(res, back); }
    if (p === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><meta charset="utf-8"><title>Stardust</title><body style="font:15px/1.5 system-ui,sans-serif;padding:40px;max-width:44em"><h1>Stardust</h1><p>The API is at <code>/api</code>, the overlay at <code>/overlay.js</code>. Model replies: ${llm ? `on (${describe(llm)})` : 'off (no model key)'}.</p><p>Set the extension's API to <code>http://${HOST}:${PORT}</code>, or add the overlay to a page: <code>&lt;script src="http://${HOST}:${PORT}/overlay.js" data-api="http://${HOST}:${PORT}" data-mode="viewer"&gt;&lt;/script&gt;</code></p>`); }
    res.writeHead(404, cors); res.end('not found');
  };
  // Node does not consume a request listener's returned promise, so this boundary must consume every rejection itself.
  const server = http.createServer((req, res) => { listen(req, res).catch((e) => { try { console.error('[request]', e);
      if (!res.headersSent && !res.destroyed) json(res, 500, { error: 'Internal server error.' }); else if (!res.writableEnded && !res.destroyed) res.destroy();
    } catch { if (!res.destroyed) res.destroy(); } }); });
  server.jobsDone = jobsDone;
  await new Promise((ok) => server.listen(PORT, HOST, ok));
  if (log) console.log(`Stardust → http://${HOST}:${PORT}  (model replies ${llm ? `on: ${describe(llm)}` : 'off: no model key'}; state ${STATE})`);
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { const old = tooOld(); if (old) { console.error(old); process.exitCode = 1; } else await startServer(); }

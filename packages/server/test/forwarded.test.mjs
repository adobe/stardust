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
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { PassThrough } from 'node:stream';
import { inspect } from 'node:util';
import { createHandler } from '../src/handlers.mjs';
import { bearerOf, forwardedAuth } from '../src/auth-forwarded.mjs';
import { imsAuth, tokenIssuer } from '../src/auth-ims.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { PROVIDERS } from '../src/client.mjs';
import { startServer } from '../../node/server.mjs';
import { makeWorker } from '../../worker/src/index.mjs';
import { makeCtx, memStore, URL_ATTEND } from './helpers.mjs';

const call = (h, route, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, selector: 'h1' }, query: {}, ...extra }, makeCtx());
const close = (server) => new Promise((ok, no) => server.close((e) => (e ? no(e) : ok())));
const nodeRequest = (port, { method = 'GET', route = 'probe?sls=address', path: requestPath = `/api/${route}`, headers = {}, body } = {}) => new Promise((ok, no) => {
  const q = http.request({ host: '127.0.0.1', port, method, path: requestPath, headers }, (res) => { let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => {
    const json = String(res.headers['content-type'] || '').startsWith('application/json'); ok({ status: res.statusCode, headers: res.headers, body: text ? (json ? JSON.parse(text) : text) : null }); }); });
  q.on('error', no); q.end(body);
});
const rawNodeRequest = (port, lines) => new Promise((ok, no) => {
  let text = ''; const socket = net.createConnection({ host: '127.0.0.1', port }, () => socket.write(`${lines.join('\r\n')}\r\n\r\n`));
  socket.setTimeout(1000, () => { socket.destroy(); no(new Error('raw request timed out')); });
  socket.on('data', (c) => { text += c; }); socket.on('error', no); socket.on('end', () => {
    const [head, sent = ''] = text.split('\r\n\r\n'); const status = Number(/^HTTP\/1\.[01] (\d+)/.exec(head)?.[1]); let body = sent;
    if (/\r\ntransfer-encoding:\s*chunked/i.test(`\r\n${head}`)) { let at = 0, plain = ''; while (at < body.length) {
      const end = body.indexOf('\r\n', at), size = Number.parseInt(body.slice(at, end), 16); if (!size) break;
      at = end + 2; plain += body.slice(at, at + size); at += size + 2;
    } body = plain; }
    ok({ status, body: body ? JSON.parse(body) : null });
  });
});
const limitedNodeRequests = async (server, lines, calls, check) => {
  const limit = server.maxHeadersCount, [request, ...fieldLines] = lines, [method, url] = request.split(' '), fields = fieldLines.map((line) => {
    const at = line.indexOf(':'); return [line.slice(0, at), line.slice(at + 1).trimStart()];
  }), headers = {}, headersDistinct = {};
  for (const [rawName, value] of fields.slice(0, limit)) { const name = rawName.toLowerCase(); headers[name] = headers[name] === undefined ? value : `${headers[name]}, ${value}`; (headersDistinct[name] ||= []).push(value); }
  const socket = new PassThrough(); socket.remoteAddress = '127.0.0.1'; const req = new http.IncomingMessage(socket);
  req.method = method; req.url = url; req.httpVersion = '1.1'; req.httpVersionMajor = 1; req.httpVersionMinor = 1;
  req.headers = headers; req.headersDistinct = headersDistinct; req.rawHeaders = fields.flat(); req.complete = true; req.push(null);
  assert.equal(req.method, method); assert.equal(req.url, url); assert.equal(req.headers.host, fields[0][1]); assert.equal(req.socket, socket);
  assert.deepEqual(Object.keys(req.headers), [...new Set(fields.slice(0, limit).map(([name]) => name.toLowerCase()))]); assert.deepEqual(req.rawHeaders, fields.flat());
  const forwardingAt = fields.findIndex(([name]) => name.toLowerCase() === 'x-sl-forwarded'), hadForwarding = forwardingAt >= 0 && forwardingAt < limit;
  assert.equal(Object.hasOwn(req.headers, 'x-sl-forwarded'), hadForwarding); assert.equal(Object.hasOwn(req.headersDistinct, 'x-sl-forwarded'), hadForwarding);
  const res = new http.ServerResponse(req); res.shouldKeepAlive = false;
  const made = await new Promise((ok, no) => {
    let text = ''; const timer = setTimeout(() => { socket.destroy(); no(new Error('made request timed out')); }, 1000);
    const done = (f, value) => { clearTimeout(timer); socket.destroy(); f(value); };
    socket.on('data', (c) => { text += c; }); socket.on('error', (e) => done(no, e)); res.on('error', (e) => done(no, e)); res.on('finish', () => {
      const [head, sent = ''] = text.split('\r\n\r\n'); let body = sent;
      if (/\r\ntransfer-encoding:\s*chunked/i.test(`\r\n${head}`)) { let at = 0, plain = ''; while (at < body.length) {
        const end = body.indexOf('\r\n', at), size = Number.parseInt(body.slice(at, end), 16); if (!size) break;
        at = end + 2; plain += body.slice(at, at + size); at += size + 2;
      } body = plain; }
      done(ok, { status: res.statusCode, body: body ? JSON.parse(body) : null });
    });
    res.assignSocket(socket); server.emit('request', req, res);
  });
  if (hadForwarding) { assert.equal(req.headers['x-sl-forwarded'], undefined); assert.equal(req.headersDistinct['x-sl-forwarded'], undefined);
    assert.equal(req.rawHeaders.some((value, i) => i % 2 === 0 && value.toLowerCase() === 'x-sl-forwarded'), false); }
  check(made); const before = { ...calls }, real = await rawNodeRequest(server.address().port, lines);
  if (real.status === 431) assert.deepEqual(calls, before); else check(real);
};
const seen = (req, ctx) => ({ status: 200, body: { bearer: req.bearer, hasBearer: Object.hasOwn(req, 'bearer'), sessionId: req.sessionId, hasSessionId: Object.hasOwn(req, 'sessionId'),
  sls: req.query?.sls, hasSls: Object.hasOwn(req.query || {}, 'sls'), queryExtra: req.query?.extra, method: req.method, extra: req.extra, waitUntil: typeof ctx.waitUntil } });
const kv = () => { const s = memStore(); return { get: async (k) => s.get(k), put: async (k, v) => s.put(k, JSON.parse(v)) }; };
const workerEnv = (state = kv()) => ({ SL_STATE: state, ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } });
const FORWARD = 'SL_FORWARD_SECRET', NEXT_FORWARD = 'SL_FORWARD_SECRET_NEXT';
const SECRET = 'forwarding-secret-new-0123456789abcdef', OLD_SECRET = 'forwarding-secret-old-0123456789abcdef';
const EXACT_SECRET = 'test-forward-secret-000000000000';
const forwardedEnv = (state = kv(), extra = {}) => ({ ...workerEnv(state), [FORWARD]: SECRET, ...extra });
const denied = { error: 'This request was not forwarded by the trusted service.' };
const unconfigured = { error: 'Forwarded sign-in is not configured.' };
const dirs = [];
const tempDir = async (prefix) => { const dir = await mkdtemp(path.join(os.tmpdir(), prefix)); dirs.push(dir); return dir; };
after(async () => { await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))); });

describe('an auth may refuse with its own answer', () => {
  const module = { name: 'refusal', features: [], open: (route) => route === 'refusal/open',
    route: ({ route, ctx, ok }) => (route === 'refusal/open' ? ok({ user: ctx.user }) : null) };
  test('a protected route uses the auth refusal status and error', async () => {
    const h = createHandler({ auth: { config: {}, user: async () => ({ error: 'Could not check your sign-in: try again.', status: 503 }) } });
    const r = await call(h, 'threads');
    assert.equal(r.status, 503); assert.deepEqual(r.body, { error: 'Could not check your sign-in: try again.' });
  });
  for (const [what, answer, status, error] of [
    ['a string status', { error: 'expired', status: '401' }, 401, 'expired'],
    ['no status', { error: 'x' }, 401, 'x'],
    ['status zero', { error: 'x', status: 0 }, 401, 'x'],
    ['a successful status', { error: 'x', status: 200 }, 401, 'x'],
    ['an out-of-range status', { error: 'x', status: 1000 }, 401, 'x'],
    ['a non-string error', { error: true, status: 503 }, 503, 'Please sign in.'],
  ]) {
    test(`${what} is a refusal on protected and open routes`, async () => {
      const h = createHandler({ auth: { config: {}, message: 'Please sign in.', user: async () => answer }, modules: [module] });
      const protectedAnswer = await call(h, 'threads');
      assert.equal(protectedAnswer.status, status); assert.deepEqual(protectedAnswer.body, { error });
      const openAnswer = await call(h, 'refusal/open');
      assert.equal(openAnswer.status, 200); assert.deepEqual(openAnswer.body, { user: null });
    });
  }
  const callable = () => {}; callable.error = 'Function refusal.'; callable.status = 503;
  for (const [what, answer, status, error] of [
    ['an undefined error with a status', { error: undefined, status: 503 }, 503, 'Please sign in.'],
    ['an empty error', { error: '' }, 401, 'Please sign in.'],
    ['a false error', { error: false }, 401, 'Please sign in.'],
    ['a null error with a status', { error: null, status: 401 }, 401, 'Please sign in.'],
    ['a returned Error', new Error('x'), 401, 'Please sign in.'],
    ['a function with an error property', callable, 503, 'Function refusal.'],
  ]) {
    test(`${what} refuses protected routes and leaves open routes without a person`, async () => {
      const h = createHandler({ auth: { config: {}, message: 'Please sign in.', user: async () => answer }, modules: [module] });
      const protectedAnswer = await call(h, 'threads');
      assert.equal(protectedAnswer.status, status); assert.deepEqual(protectedAnswer.body, { error });
      const openAnswer = await call(h, 'refusal/open');
      assert.equal(openAnswer.status, 200); assert.deepEqual(openAnswer.body, { user: null });
    });
  }
  test('refusal status accepts only the 400 through 599 boundaries', async () => {
    for (const [given, status] of [[399, 401], [400, 400], [599, 599], [600, 401]]) {
      const h = createHandler({ auth: { config: {}, user: async () => ({ error: 'Boundary refusal.', status: given }) } });
      const r = await call(h, 'threads');
      assert.equal(r.status, status, String(given)); assert.deepEqual(r.body, { error: 'Boundary refusal.' });
    }
  });
  test('a refusal uses the default text when the auth has no message', async () => {
    const h = createHandler({ auth: { config: {}, user: async () => ({ error: undefined }) } });
    const r = await call(h, 'threads');
    assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'Sign in to use Stardust.' });
  });
  test('null remains a 401 with the auth message', async () => {
    const h = createHandler({ auth: { config: {}, message: 'Please sign in.', user: async () => null } });
    const r = await call(h, 'threads');
    assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'Please sign in.' });
  });
});

describe('forwarded host configuration', () => {
  test('forwardedAuth marks the auth it returns', () => {
    assert.equal(forwardedAuth().forwarded, true);
  });
  test('Node requires a forwarded-marked auth and accepts a wrapper that marks itself', async () => {
    for (const auth of [undefined, { config: {}, user: async () => null }]) {
      const dir = await tempDir('sd-forwarded-auth-'); const result = await startServer({ auth, forwarded: true,
        env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false }).then((server) => ({ server }), (error) => ({ error }));
      try { assert.ok(result.error); assert.match(result.error.message, /forwarded.*auth/i); } finally { if (result.server) await close(result.server); }
    }
    const base = forwardedAuth(); const { forwarded: _forwarded, ...rest } = base; const auth = { ...rest, forwarded: true, user: (...args) => base.user(...args) };
    const dir = await tempDir('sd-forwarded-auth-'); const server = await startServer({ auth, forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false, wrap: () => seen });
    try { assert.equal((await nodeRequest(server.address().port, { headers: { 'x-sl-forwarded': SECRET } })).status, 200); } finally { await close(server); }
  });
  test('Worker requires a forwarded-marked auth and accepts a wrapper that marks itself', async () => {
    for (const auth of [undefined, { config: {}, user: async () => null }]) assert.throws(() => makeWorker({ auth, forwarded: true }), /forwarded.*auth/i);
    const base = forwardedAuth(); const { forwarded: _forwarded, ...rest } = base; const auth = { ...rest, forwarded: true, user: (...args) => base.user(...args) };
    const worker = makeWorker({ auth, forwarded: true, wrap: () => seen }); const r = await worker.fetch(new Request('https://worker.example/api/probe', {
      headers: { 'x-sl-forwarded': SECRET } }), forwardedEnv(), { waitUntil: () => {} });
    assert.equal(r.status, 200);
  });
  test('Node accepts forwarded true with a 32-character primary secret', async () => {
    const dir = await tempDir('sd-forwarded-config-'); const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: EXACT_SECRET }, llm: null, log: false, wrap: () => seen });
    try { assert.equal((await nodeRequest(server.address().port, { headers: { authorization: 'Bearer token', 'x-sl-forwarded': EXACT_SECRET } })).status, 200); }
    finally { await close(server); }
  });
  test('Worker accepts forwarded true with a 32-character primary secret', async () => {
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const r = await worker.fetch(new Request('https://worker.example/api/probe', {
      headers: { authorization: 'Bearer token', 'x-sl-forwarded': EXACT_SECRET } }), forwardedEnv(kv(), { [FORWARD]: EXACT_SECRET }), { waitUntil: () => {} });
    assert.equal(r.status, 200); assert.equal((await r.json()).bearer, 'token');
  });
  test('Node accepts a 256-character secret and refuses a 257-character secret', async () => {
    const longest = 'x'.repeat(256), tooLong = `${longest}x`; const dir = await tempDir('sd-forwarded-longest-');
    const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: longest }, llm: null, log: false, wrap: () => seen });
    try { assert.equal((await nodeRequest(server.address().port, { headers: { 'x-sl-forwarded': longest } })).status, 200); } finally { await close(server); }
    const badDir = await tempDir('sd-forwarded-too-long-'); const result = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: badDir, [FORWARD]: tooLong }, llm: null, log: false }).then((started) => ({ server: started }), (error) => ({ error }));
    try { assert.ok(result.error); assert.match(result.error.message, /SL_FORWARD_SECRET.*longer than 256/i);
      assert.equal(result.error.message.includes(tooLong), false); assert.equal(result.error.message.includes('257'), false); }
    finally { if (result.server) await close(result.server); }
  });
  test('Worker accepts a 256-character secret and refuses a 257-character secret', async () => {
    const longest = 'x'.repeat(256), tooLong = `${longest}x`; const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const accepted = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { 'x-sl-forwarded': longest } }),
      forwardedEnv(kv(), { [FORWARD]: longest }), { waitUntil: () => {} });
    assert.equal(accepted.status, 200);
    const refused = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { authorization: 'Bearer token' } }),
      forwardedEnv(kv(), { [FORWARD]: tooLong }), { waitUntil: () => {} });
    assert.equal(refused.status, 503); assert.deepEqual(await refused.json(), unconfigured);
  });
  test('Node refuses every forwarded option value other than true', async () => {
    for (const forwarded of [FORWARD, [], '', 1]) {
      const dir = await tempDir('sd-forwarded-option-'); const result = await startServer({ auth: forwardedAuth(), forwarded,
        env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false }).then((server) => ({ server }), (error) => ({ error }));
      try { assert.ok(result.error); assert.match(result.error.message, /forwarded.*true/i); } finally { if (result.server) await close(result.server); }
    }
  });
  test('Worker refuses every forwarded option value other than true when it is made', () => {
    for (const forwarded of [FORWARD, [], '', 1]) assert.throws(() => makeWorker({ auth: forwardedAuth(), forwarded }), /forwarded.*true/i);
  });
  test('the next secret without the primary cannot be used on either host', async () => {
    const dir = await tempDir('sd-forwarded-next-only-'); const result = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [NEXT_FORWARD]: OLD_SECRET }, llm: null, log: false }).then((server) => ({ server }), (error) => ({ error }));
    try { assert.ok(result.error); assert.match(result.error.message, /SL_FORWARD_SECRET.*missing/i); } finally { if (result.server) await close(result.server); }
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { authorization: 'Bearer token' } }),
      { ...workerEnv(), [NEXT_FORWARD]: OLD_SECRET }, { waitUntil: () => {} });
    assert.equal(r.status, 503); assert.deepEqual(await r.json(), unconfigured);
  });
  test('Node names an unusable secret entry and its reason without showing its value or length', async () => {
    const cases = [
      [FORWARD, undefined, /missing/i],
      [FORWARD, '', /shorter than 32/i],
      [FORWARD, 'x'.repeat(31), /shorter than 32/i],
      [FORWARD, `${'x'.repeat(16)},${'y'.repeat(16)}`, /character/i],
      [FORWARD, `${'x'.repeat(16)} ${'y'.repeat(16)}`, /character/i],
      [FORWARD, `${'x'.repeat(31)}é`, /character/i],
      [FORWARD, `${'x'.repeat(16)}\n${'y'.repeat(16)}`, /character/i],
      [FORWARD, `${'x'.repeat(31)}!`, /character/i],
      [NEXT_FORWARD, `${'x'.repeat(16)},${'y'.repeat(16)}`, /character/i],
    ];
    for (const [entry, value, reason] of cases) {
      const dir = await tempDir('sd-forwarded-grammar-'); const env = { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET };
      if (entry === FORWARD && value === undefined) delete env[FORWARD]; else env[entry] = value;
      const result = await startServer({ auth: forwardedAuth(), forwarded: true, env, llm: null, log: false }).then((server) => ({ server }), (error) => ({ error }));
      try { assert.ok(result.error); assert.match(result.error.message, new RegExp(entry)); assert.match(result.error.message, reason);
        if (value) { assert.equal(result.error.message.includes(value), false); assert.equal(result.error.message.includes(String(value.length)), false); } }
      finally { if (result.server) await close(result.server); }
    }
  });
  test('Worker refuses every unusable secret before routes, request extras, or the handler', async () => {
    const invalid = [undefined, '', 'x'.repeat(31), `${'x'.repeat(16)},${'y'.repeat(16)}`, `${'x'.repeat(16)} ${'y'.repeat(16)}`,
      `${'x'.repeat(31)}é`, `${'x'.repeat(16)}\n${'y'.repeat(16)}`, `${'x'.repeat(31)}!`];
    for (const value of invalid) {
      const calls = { route: 0, extra: 0, handler: 0 }; const worker = makeWorker({ auth: forwardedAuth(), forwarded: true,
        routes: async () => { calls.route += 1; return null; }, requestExtras: async () => { calls.extra += 1; return {}; },
        wrap: (handle) => async (...args) => { calls.handler += 1; return handle(...args); } });
      const env = workerEnv(); if (value !== undefined) env[FORWARD] = value;
      const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { authorization: 'Bearer token' } }), env, { waitUntil: () => {} });
      assert.equal(r.status, 503); assert.deepEqual(await r.json(), unconfigured); assert.deepEqual(calls, { route: 0, extra: 0, handler: 0 });
    }
    const calls = { route: 0, extra: 0, handler: 0 }; const worker = makeWorker({ auth: forwardedAuth(), forwarded: true,
      routes: async () => { calls.route += 1; return null; }, requestExtras: async () => { calls.extra += 1; return {}; },
      wrap: (handle) => async (...args) => { calls.handler += 1; return handle(...args); } });
    const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { 'x-sl-forwarded': SECRET } }),
      forwardedEnv(kv(), { [NEXT_FORWARD]: `${'x'.repeat(16)},${'y'.repeat(16)}` }), { waitUntil: () => {} });
    assert.equal(r.status, 503); assert.deepEqual(await r.json(), unconfigured); assert.deepEqual(calls, { route: 0, extra: 0, handler: 0 });
  });
  test('both hosts make the model client with an environment without either secret entry', async () => {
    const found = []; const name = 'forwardedTest'; PROVIDERS[name] = async (env) => { found.push(env); return null; };
    let server; try {
      const dir = await tempDir('sd-forwarded-client-env-'); server = await startServer({ auth: forwardedAuth(), forwarded: true,
        env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET, [NEXT_FORWARD]: OLD_SECRET }, log: false });
      const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
      const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { 'x-sl-forwarded': SECRET } }),
        forwardedEnv(kv(), { [NEXT_FORWARD]: OLD_SECRET }), { waitUntil: () => {} });
      assert.equal(r.status, 200); assert.equal(found.length, 2);
      for (const env of found) { assert.equal(env[FORWARD], undefined); assert.equal(env[NEXT_FORWARD], undefined); }
    } finally { delete PROVIDERS[name]; if (server) await close(server); }
  });
});

describe('the Node host forwards identity only when asked', async () => {
  const state = await Promise.all(Array.from({ length: 6 }, () => tempDir('sd-forwarded-')));
  const extras = async (req) => (req.headers['x-test-extras'] === 'yes'
    ? { bearer: 'extra-token', sessionId: 'extra-session', query: { sls: 'extra-sls', extra: 'extra-query' }, method: 'EXTRA', extra: 'last' } : { extra: 'last' });
  const forwarded = await startServer({ auth: forwardedAuth(), forwarded: true, headers: ['x-host, Authorization, X-SL-Forwarded, *', ' AUTHORIZATION '],
    env: { PORT: '0', SL_STATE: state[0], [FORWARD]: SECRET }, llm: null, log: false,
    requestExtras: extras, wrap: () => seen });
  const plainAuth = { config: {}, user: async (_ctx, req) => ({ email: 'plain@example.com', name: 'Plain', first: 'Plain', bearer: req.bearer }) };
  const plainModule = { name: 'probe', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ bearer: user.bearer }) : null) };
  const plain = await startServer({ auth: plainAuth, modules: [plainModule], headers: ['x-host'], env: { PORT: '0', SL_STATE: state[1] }, llm: null, log: false, requestExtras: extras });
  const otherwise = { config: {}, message: 'Other sign-in required.', route: async (req) => (req.route === 'auth/me' ? { status: 200, body: { name: 'Other route' } } : null),
    user: async () => ({ email: 'other@example.com', name: 'Other', first: 'Other', via: 'other' }) };
  const otherModule = { name: 'other', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ email: user.email }) : null) };
  const forwardedFallback = await startServer({ auth: forwardedAuth({ otherwise }), modules: [otherModule], forwarded: true,
    env: { PORT: '0', SL_STATE: state[2], [FORWARD]: SECRET }, llm: null, log: false,
    requestExtras: async () => ({ bearer: undefined }) });
  const forwardedNobody = await startServer({ auth: forwardedAuth(), modules: [otherModule], forwarded: true,
    env: { PORT: '0', SL_STATE: state[3], [FORWARD]: SECRET }, llm: null, log: false,
    requestExtras: async () => ({ bearer: undefined }) });
  const fallback = await startServer({ auth: forwardedAuth({ otherwise }), modules: [otherModule], env: { PORT: '0', SL_STATE: state[4] }, llm: null, log: false,
    requestExtras: async () => ({ bearer: undefined }) });
  const nobody = await startServer({ auth: forwardedAuth(), modules: [otherModule], env: { PORT: '0', SL_STATE: state[5] }, llm: null, log: false,
    requestExtras: async () => ({ bearer: undefined }) });
  after(async () => { await Promise.all([forwarded, plain, forwardedFallback, forwardedNobody, fallback, nobody].map(close)); });
  test('the forwarded fields win over colliding request extras, while another extra stays last', async () => {
    const r = await nodeRequest(forwarded.address().port, { headers: { authorization: 'Bearer t', 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session', 'x-test-extras': 'yes' } });
    assert.deepEqual(r.body, { bearer: 't', hasBearer: true, hasSessionId: false, hasSls: false, method: 'EXTRA', extra: 'last', waitUntil: 'function' });
  });
  test('the header accepts the specified scheme, spaces and token characters', async () => {
    for (const [authorization, bearer] of [['bearer token', 'token'], ['BEARER  token', 'token'], ['Bearer token ', 'token'], ['Bearer A-z0-9._~+/==', 'A-z0-9._~+/==']]) {
      const r = await nodeRequest(forwarded.address().port, { headers: { authorization, 'x-sl-forwarded': SECRET } });
      assert.equal(r.body.bearer, bearer, authorization);
    }
  });
  test('other authorization values supply an empty forwarded token', async () => {
    for (const authorization of ['', 'Basic x', 'Bearer', 'Bearer ', 'Bearer bad:token']) {
      const r = await nodeRequest(forwarded.address().port, { headers: { authorization, 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' } });
      assert.equal(r.body.bearer, ''); assert.equal(r.body.hasSessionId, false); assert.equal(r.body.hasSls, false);
    }
  });
  test('two authorization headers are a forwarded call without a usable token', async () => {
    const r = await nodeRequest(forwarded.address().port, { headers: { authorization: ['Bearer page-token', 'Bearer service-token'], 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' } });
    assert.equal(r.body.bearer, ''); assert.equal(r.body.hasSessionId, false); assert.equal(r.body.hasSls, false);
  });
  test('the right forwarding secret without authorization is forwarded without a usable token', async () => {
    const r = await nodeRequest(forwarded.address().port, { headers: { 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' } });
    assert.equal(r.body.bearer, ''); assert.equal(r.body.hasBearer, true); assert.equal(r.body.hasSessionId, false); assert.equal(r.body.hasSls, false);
    const refused = await nodeRequest(forwardedNobody.address().port, { headers: { 'x-sl-forwarded': SECRET } });
    assert.equal(refused.status, 401); assert.deepEqual(refused.body, { error: 'Sign in to use Stardust.' });
  });
  test('authorization without the secret, a wrong secret, and a guessed secret are refused', async () => {
    for (const headers of [
      { authorization: 'Bearer token' },
      { authorization: 'Bearer token', 'x-sl-forwarded': 'x'.repeat(32) },
      { 'x-sl-forwarded': 'x'.repeat(32) },
      { authorization: 'Bearer token', 'x-sl-forwarded': `${SECRET.slice(0, 16)} ${SECRET.slice(17)}` },
    ]) {
      const r = await nodeRequest(forwarded.address().port, { headers });
      assert.equal(r.status, 403); assert.deepEqual(r.body, denied);
    }
  });
  test('two forwarding headers are refused for every configured pair', async () => {
    const dir = await tempDir('sd-forwarded-repeated-'); const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET, [NEXT_FORWARD]: OLD_SECRET }, llm: null, log: false, wrap: () => seen });
    try { for (const values of [[SECRET, SECRET], [SECRET, ''], [SECRET, OLD_SECRET]]) {
      const r = await nodeRequest(server.address().port, { headers: { authorization: 'Bearer token', 'x-sl-forwarded': values } });
      assert.equal(r.status, 403); assert.deepEqual(r.body, denied);
    } } finally { await close(server); }
  });
  test('without authorization request extras stay last but cannot add a bearer', async () => {
    const r = await nodeRequest(forwarded.address().port, { headers: { 'x-sl-session': 'page-session', 'x-test-extras': 'yes' } });
    assert.deepEqual(r.body, { hasBearer: false, sessionId: 'extra-session', hasSessionId: true, sls: 'extra-sls', hasSls: true, queryExtra: 'extra-query', method: 'EXTRA', extra: 'last', waitUntil: 'function' });
  });
  test('forwarded preflight removes both service headers and * from the configured server list', async () => {
    const r = await nodeRequest(forwarded.address().port, { method: 'OPTIONS', headers: { 'access-control-request-headers': 'authorization, x-sl-forwarded, x-page' } });
    assert.equal(r.status, 204); assert.equal(r.headers['access-control-allow-headers'], 'content-type, x-sl-session, x-host');
  });
  test('without forwarded the preflight echoes and requestExtras bearer reaches auth.user', async () => {
    const pre = await nodeRequest(plain.address().port, { method: 'OPTIONS', headers: { 'access-control-request-headers': 'authorization, x-sl-forwarded, x-page' } });
    assert.equal(pre.headers['access-control-allow-headers'], 'authorization, x-sl-forwarded, x-page');
    const r = await nodeRequest(plain.address().port, { headers: { authorization: 'Bearer t', 'x-sl-session': 'page-session', 'x-test-extras': 'yes' } });
    assert.deepEqual(r.body, { bearer: 'extra-token' });
  });
  test('without forwarded an undefined extras bearer goes to otherwise in user and route', async () => {
    assert.deepEqual((await nodeRequest(fallback.address().port)).body, { email: 'other@example.com' });
    assert.deepEqual((await nodeRequest(fallback.address().port, { route: 'auth/me' })).body, { name: 'Other route' });
  });
  test('without forwarded an undefined extras bearer goes to nobody without otherwise', async () => {
    const r = await nodeRequest(nobody.address().port);
    assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'Sign in to use Stardust.' });
  });
  test('neither service header goes to otherwise in user and route with forwarded on', async () => {
    assert.deepEqual((await nodeRequest(forwardedFallback.address().port)).body, { email: 'other@example.com' });
    assert.deepEqual((await nodeRequest(forwardedFallback.address().port, { route: 'auth/me' })).body, { name: 'Other route' });
  });
  test('a page call on a forwarded-only deployment is refused without anonymous auth', async () => {
    const r = await nodeRequest(forwardedNobody.address().port);
    assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'Sign in to use Stardust.' });
  });
  test('either configured secret is accepted during replacement', async () => {
    const dir = await tempDir('sd-forwarded-rotation-'); const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET, [NEXT_FORWARD]: OLD_SECRET }, llm: null, log: false, wrap: () => seen });
    try { for (const secret of [SECRET, OLD_SECRET]) { const r = await nodeRequest(server.address().port, { headers: { authorization: 'Bearer token', 'x-sl-forwarded': secret } });
      assert.equal(r.status, 200); assert.equal(r.body.bearer, 'token'); }
      const third = await nodeRequest(server.address().port, { headers: { authorization: 'Bearer token', 'x-sl-forwarded': 'third-made-up-forward-secret-00000' } });
      assert.equal(third.status, 403); assert.deepEqual(third.body, denied);
    } finally { await close(server); }
  });
  test('the same value in both secret entries is harmless', async () => {
    const dir = await tempDir('sd-forwarded-same-'); const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET, [NEXT_FORWARD]: SECRET }, llm: null, log: false, wrap: () => seen });
    try { assert.equal((await nodeRequest(server.address().port, { headers: { 'x-sl-forwarded': SECRET } })).status, 200); } finally { await close(server); }
  });
  test('authorization on a path that does not decode is refused before routes', async () => {
    const dir = await tempDir('sd-forwarded-malformed-'); let routes = 0; const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false, routes: async () => { routes += 1; return false; } });
    try {
      const r = await rawNodeRequest(server.address().port, ['GET /%ZZ HTTP/1.1', `host: 127.0.0.1:${server.address().port}`, 'authorization: Bearer token', 'connection: close']);
      assert.equal(r.status, 403); assert.deepEqual(r.body, denied); assert.equal(routes, 0);
    } finally { await close(server); }
  });
  test('authorization after the headers Node indexes is refused before routes', async () => {
    const dir = await tempDir('sd-forwarded-raw-'), calls = { routes: 0, handler: 0 }; const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false,
      routes: async (req, res, _url, tools) => { calls.routes += 1; tools.json(res, 200, { rawAuthorization: req.rawHeaders.includes('Bearer token') }); return true; },
      wrap: () => async (...args) => { calls.handler += 1; return seen(...args); } });
    server.maxHeadersCount = 2;
    try {
      const lines = ['GET /outside HTTP/1.1', `host: 127.0.0.1:${server.address().port}`, ...Array.from({ length: 3 }, () => 'x-f: 1'),
        'authorization: Bearer token', 'connection: close'];
      await limitedNodeRequests(server, lines, calls, (r) => {
        assert.equal(r.status, 403); assert.deepEqual(r.body, denied); assert.deepEqual(calls, { routes: 0, handler: 0 });
      });
    } finally { await close(server); }
  });
  test('a trusted authorization after the headers Node indexes supplies its bearer', async () => {
    const dir = await tempDir('sd-forwarded-raw-bearer-'), calls = { routes: 0, handler: 0 }; const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false, routes: async () => { calls.routes += 1; return false; },
      wrap: () => async (...args) => { calls.handler += 1; return seen(...args); } });
    server.maxHeadersCount = 2;
    try {
      const lines = ['GET /api/probe HTTP/1.1', `host: 127.0.0.1:${server.address().port}`, `x-sl-forwarded: ${SECRET}`,
        ...Array.from({ length: 3 }, () => 'x-f: 1'), 'authorization: Bearer token', 'connection: close'];
      await limitedNodeRequests(server, lines, calls, (r) => { assert.equal(r.status, 200); assert.equal(r.body.bearer, 'token'); });
    } finally { await close(server); }
  });
  test('repeated trusted authorization across Node indexed headers supplies no bearer', async () => {
    const dir = await tempDir('sd-forwarded-raw-repeated-'), calls = { routes: 0, handler: 0 }; const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false, routes: async () => { calls.routes += 1; return false; },
      wrap: () => async (...args) => { calls.handler += 1; return seen(...args); } });
    server.maxHeadersCount = 3;
    try {
      const lines = ['GET /api/probe HTTP/1.1', `host: 127.0.0.1:${server.address().port}`, `x-sl-forwarded: ${SECRET}`, 'authorization: Bearer first',
        ...Array.from({ length: 3 }, () => 'x-f: 1'), 'authorization: Bearer second', 'connection: close'];
      await limitedNodeRequests(server, lines, calls, (r) => { assert.equal(r.status, 200); assert.equal(r.body.bearer, ''); });
    } finally { await close(server); }
  });
  test('a second Node request listener sees the forwarding header removed before the first listener awaits', async () => {
    const dir = await tempDir('sd-forwarded-listener-'); const observed = []; const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false, wrap: () => seen });
    server.on('request', (req) => observed.push({ headers: req.headers['x-sl-forwarded'], distinct: req.headersDistinct['x-sl-forwarded'],
      raw: req.rawHeaders.some((value, i) => i % 2 === 0 && value.toLowerCase() === 'x-sl-forwarded'), authorization: req.headers.authorization }));
    try {
      const r = await nodeRequest(server.address().port, { headers: { authorization: 'Bearer token', 'X-SL-Forwarded': SECRET } });
      assert.equal(r.status, 200); assert.deepEqual(observed, [{ headers: undefined, distinct: undefined, raw: false, authorization: 'Bearer token' }]);
    } finally { await close(server); }
  });
  test('service headers are checked before routes and files on every path', async () => {
    const dir = await tempDir('sd-forwarded-paths-'), calls = []; const server = await startServer({ auth: forwardedAuth(), forwarded: true,
      env: { PORT: '0', SL_STATE: dir, SL_PROXY: 'on', [FORWARD]: SECRET }, llm: null, log: false,
      routes: async (req, res, url, tools) => { calls.push({ path: url.pathname, authorization: req.headers.authorization, forwarded: req.headers['x-sl-forwarded'] });
        if (url.pathname === '/outside') { tools.json(res, 200, { authorization: req.headers.authorization, forwarded: req.headers['x-sl-forwarded'] }); return true; } return false; } });
    try {
      for (const [method, headers] of [['GET', { authorization: 'Bearer token' }], ['POST', { authorization: 'Bearer token', 'x-sl-forwarded': 'wrong-made-up-forward-secret-0000' }],
        ['OPTIONS', { authorization: 'Bearer token' }], ['HEAD', { authorization: 'Bearer token' }], ['GET', { 'x-sl-forwarded': 'wrong-made-up-forward-secret-0000' }]]) {
        const before = calls.length, r = await nodeRequest(server.address().port, { method, path: '/outside', headers });
        assert.equal(r.status, 403); if (method !== 'HEAD') assert.deepEqual(r.body, denied); assert.equal(calls.length, before);
      }
      const beforeProxy = calls.length, proxy = await nodeRequest(server.address().port, { path: '/s/example.invalid/page', headers: { authorization: 'Bearer token' } });
      assert.equal(proxy.status, 403); assert.deepEqual(proxy.body, denied); assert.equal(calls.length, beforeProxy);
      const trusted = await nodeRequest(server.address().port, { path: '/outside', headers: { authorization: 'Bearer token', 'x-sl-forwarded': SECRET } });
      assert.equal(trusted.status, 200); assert.deepEqual(trusted.body, { authorization: 'Bearer token' });
      const beforeFile = calls.length, refusedFile = await nodeRequest(server.address().port, { path: '/overlay.js', headers: { authorization: 'Bearer token' } });
      assert.equal(refusedFile.status, 403); assert.equal(calls.length, beforeFile);
      const file = await nodeRequest(server.address().port, { path: '/overlay.js', headers: { authorization: 'Bearer token', 'x-sl-forwarded': SECRET } });
      assert.equal(file.status, 200); assert.deepEqual(calls.at(-1), { path: '/overlay.js', authorization: 'Bearer token', forwarded: undefined });
      const ordinary = await nodeRequest(server.address().port, { path: '/outside' });
      assert.equal(ordinary.status, 200); assert.deepEqual(ordinary.body, {});
    } finally { await close(server); }
  });
  test('the forwarding secret reaches no extra, handler, auth, module, environment view, answer, or log', async () => {
    const dir = await tempDir('sd-forwarded-private-'); const observed = {}; const auth = { forwarded: true, config: {}, user: async (ctx, req) => {
      observed.auth = { ctx, req }; return { email: 'person@example.com', name: 'Person', first: 'Person' }; } };
    const module = { name: 'private', features: [], route: ({ route, ctx, ok }) => { if (route !== 'private') return null; observed.module = ctx; return ok({ secret: ctx.env?.[FORWARD] }); } };
    const server = await startServer({ auth, modules: [module], forwarded: true, env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET, [NEXT_FORWARD]: OLD_SECRET }, llm: null, log: false,
      routes: async (req, res, _url, tools) => { observed.route = { req, resReq: res.req, own: Object.getOwnPropertyDescriptor(req, 'rawHeaders'),
        inspected: inspect(req, { depth: 8 }), tools: inspect(tools, { depth: 4 }) }; return false; },
      requestExtras: async (req) => { observed.extra = req; return { extraSecret: req.headers['x-sl-forwarded'] }; },
      wrap: (handle, host) => { observed.wrap = host; return async (req, ctx) => { observed.handler = { req, ctx }; return handle(req, ctx); }; } });
    const errors = [], real = console.error; console.error = (...a) => errors.push(a);
    try { const r = await nodeRequest(server.address().port, { route: 'private', headers: { authorization: 'Bearer token', 'x-sl-forwarded': SECRET } });
      assert.equal(r.status, 200); assert.equal(JSON.stringify(r).includes(SECRET), false); assert.equal(errors.some((a) => JSON.stringify(a).includes(SECRET)), false);
      for (const req of [observed.route.req, observed.route.resReq, observed.extra]) {
        assert.equal(req.headers['x-sl-forwarded'], undefined); assert.equal(req.headersDistinct['x-sl-forwarded'], undefined); assert.equal(req.rawHeaders.includes(SECRET), false);
      }
      assert.equal(JSON.stringify(observed.route.own).includes(SECRET), false); assert.equal(observed.route.inspected.includes(SECRET), false);
      assert.equal(inspect(observed.wrap, { depth: 4 }).includes(SECRET), false); assert.equal(observed.route.tools.includes(SECRET), false);
      for (const found of [observed.handler, observed.auth]) { assert.equal(found.req.extraSecret, undefined);
        for (const entry of [FORWARD, NEXT_FORWARD]) assert.equal(found.ctx.env[entry], undefined); assert.equal(JSON.stringify(found.req).includes(SECRET), false); }
      for (const entry of [FORWARD, NEXT_FORWARD]) assert.equal(observed.module.env[entry], undefined);
    } finally { console.error = real; await close(server); }
  });
  test('a refused forwarding claim reaches no route, extra, auth, or module and is not logged', async () => {
    const dir = await tempDir('sd-forwarded-refused-'); const calls = { route: 0, extra: 0, auth: 0, module: 0 };
    const observed = [];
    const auth = { forwarded: true, config: {}, user: async () => { calls.auth += 1; return { email: 'person@example.com' }; } };
    const module = { name: 'probe', features: [], route: () => { calls.module += 1; return { status: 200, body: {} }; } };
    const server = await startServer({ auth, modules: [module], forwarded: true, env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false,
      routes: async () => { calls.route += 1; return false; }, requestExtras: async () => { calls.extra += 1; return {}; } });
    server.on('request', (req) => observed.push({ headers: req.headers['x-sl-forwarded'], distinct: req.headersDistinct['x-sl-forwarded'],
      raw: req.rawHeaders.some((value, i) => i % 2 === 0 && value.toLowerCase() === 'x-sl-forwarded') }));
    const errors = [], real = console.error; console.error = (...a) => errors.push(a);
    try { const r = await nodeRequest(server.address().port, { headers: { authorization: 'Bearer token', 'x-sl-forwarded': 'w'.repeat(32) } });
      assert.equal(r.status, 403); assert.deepEqual(r.body, denied); assert.deepEqual(calls, { route: 0, extra: 0, auth: 0, module: 0 }); assert.deepEqual(errors, []);
      assert.equal(JSON.stringify(r).includes('w'.repeat(32)), false); assert.deepEqual(observed, [{ headers: undefined, distinct: undefined, raw: false }]);
    } finally { console.error = real; await close(server); }
  });
});

describe('the Worker host forwards identity only when asked', () => {
  const extras = async (request) => (request.headers.get('x-test-extras') === 'yes'
    ? { bearer: 'extra-token', sessionId: 'extra-session', query: { sls: 'extra-sls', extra: 'extra-query' }, method: 'EXTRA', extra: 'last' } : { extra: 'last' });
  const run = async (forwarded, { method = 'GET', headers = {}, waitUntil = () => {}, env = forwardedEnv() } = {}) => makeWorker({ auth: forwardedAuth(), forwarded,
    headers: ['x-host, Authorization, X-SL-Forwarded, *', ' AUTHORIZATION '], requestExtras: extras,
    wrap: () => seen }).fetch(new Request('https://worker.example/api/probe?sls=address', { method, headers }), env, { waitUntil });
  test('the forwarded fields win over colliding request extras, while another extra stays last', async () => {
    const r = await run(true, { headers: { authorization: 'Bearer t', 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session', 'x-test-extras': 'yes' } });
    assert.deepEqual(await r.json(), { bearer: 't', hasBearer: true, hasSessionId: false, hasSls: false, method: 'EXTRA', extra: 'last', waitUntil: 'function' });
  });
  test('the header accepts the specified scheme, spaces and token characters', async () => {
    for (const [authorization, bearer] of [['bearer token', 'token'], ['BEARER  token', 'token'], ['Bearer token ', 'token'], ['Bearer A-z0-9._~+/==', 'A-z0-9._~+/==']]) {
      const r = await run(true, { headers: { authorization, 'x-sl-forwarded': SECRET } }); assert.equal((await r.json()).bearer, bearer, authorization);
    }
  });
  test('other authorization values supply an empty forwarded token', async () => {
    for (const authorization of ['', 'Basic x', 'Bearer', 'Bearer ', 'Bearer bad:token']) {
      const r = await run(true, { headers: { authorization, 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' } }); const body = await r.json();
      assert.equal(body.bearer, ''); assert.equal(body.hasSessionId, false); assert.equal(body.hasSls, false);
    }
  });
  test('two authorization headers are a forwarded call without a usable token', async () => {
    const headers = new Headers({ 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' });
    headers.append('authorization', 'Bearer page-token'); headers.append('authorization', 'Bearer service-token');
    const r = await run(true, { headers }); const body = await r.json();
    assert.equal(body.bearer, ''); assert.equal(body.hasSessionId, false); assert.equal(body.hasSls, false);
  });
  test('the right forwarding secret without authorization is forwarded without a usable token', async () => {
    const r = await run(true, { headers: { 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' } }); const body = await r.json();
    assert.equal(body.bearer, ''); assert.equal(body.hasBearer, true); assert.equal(body.hasSessionId, false); assert.equal(body.hasSls, false);
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true }); const refused = await worker.fetch(new Request('https://worker.example/api/probe', {
      headers: { 'x-sl-forwarded': SECRET } }), forwardedEnv(), { waitUntil: () => {} });
    assert.equal(refused.status, 401); assert.deepEqual(await refused.json(), { error: 'Sign in to use Stardust.' });
  });
  test('authorization without the secret, a wrong secret, and a guessed secret are refused', async () => {
    for (const headers of [
      { authorization: 'Bearer token' },
      { authorization: 'Bearer token', 'x-sl-forwarded': 'x'.repeat(32) },
      { 'x-sl-forwarded': 'x'.repeat(32) },
      { authorization: 'Bearer token', 'x-sl-forwarded': `${SECRET.slice(0, 16)} ${SECRET.slice(17)}` },
    ]) {
      const r = await run(true, { headers }); assert.equal(r.status, 403); assert.deepEqual(await r.json(), denied);
    }
  });
  test('two forwarding headers are refused for every configured pair', async () => {
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const env = forwardedEnv(kv(), { [NEXT_FORWARD]: OLD_SECRET });
    for (const values of [[SECRET, SECRET], [SECRET, ''], [SECRET, OLD_SECRET]]) {
      const headers = new Headers({ authorization: 'Bearer token' }); for (const value of values) headers.append('x-sl-forwarded', value);
      const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers }), env, { waitUntil: () => {} });
      assert.equal(r.status, 403); assert.deepEqual(await r.json(), denied);
    }
  });
  test('without authorization request extras stay last but cannot add a bearer', async () => {
    const r = await run(true, { headers: { 'x-sl-session': 'page-session', 'x-test-extras': 'yes' } });
    assert.deepEqual(await r.json(), { hasBearer: false, sessionId: 'extra-session', hasSessionId: true, sls: 'extra-sls', hasSls: true, queryExtra: 'extra-query', method: 'EXTRA', extra: 'last', waitUntil: 'function' });
  });
  test('forwarded preflight removes both service headers and * from the configured server list', async () => {
    const r = await run(true, { method: 'OPTIONS', headers: { 'access-control-request-headers': 'authorization, x-sl-forwarded, x-page' } });
    assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-headers'), 'content-type, x-sl-session, x-host');
  });
  test('without forwarded the preflight echoes and requestExtras bearer reaches auth.user', async () => {
    const plainAuth = { config: {}, user: async (_ctx, req) => ({ email: 'plain@example.com', name: 'Plain', first: 'Plain', bearer: req.bearer }) };
    const plainModule = { name: 'probe', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ bearer: user.bearer }) : null) };
    const worker = makeWorker({ auth: plainAuth, modules: [plainModule], headers: ['x-host'], requestExtras: extras });
    const fetch = ({ method = 'GET', headers = {} } = {}) => worker.fetch(new Request('https://worker.example/api/probe?sls=address', { method, headers }), workerEnv(), { waitUntil: () => {} });
    const pre = await fetch({ method: 'OPTIONS', headers: { 'access-control-request-headers': 'authorization, x-sl-forwarded, x-page' } });
    assert.equal(pre.headers.get('access-control-allow-headers'), 'authorization, x-sl-forwarded, x-page');
    const r = await fetch({ headers: { authorization: 'Bearer t', 'x-sl-session': 'page-session', 'x-test-extras': 'yes' } });
    assert.deepEqual(await r.json(), { bearer: 'extra-token' });
  });
  test('without forwarded an undefined extras bearer goes to otherwise in user and route', async () => {
    const otherwise = { config: {}, message: 'Other sign-in required.', route: async (req) => (req.route === 'auth/me' ? { status: 200, body: { name: 'Other route' } } : null),
      user: async () => ({ email: 'other@example.com', name: 'Other', first: 'Other', via: 'other' }) };
    const otherModule = { name: 'other', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ email: user.email }) : null) };
    const worker = makeWorker({ auth: forwardedAuth({ otherwise }), modules: [otherModule], requestExtras: async () => ({ bearer: undefined }) });
    const fetch = (route = 'probe') => worker.fetch(new Request(`https://worker.example/api/${route}`), workerEnv(), { waitUntil: () => {} });
    assert.deepEqual(await (await fetch()).json(), { email: 'other@example.com' });
    assert.deepEqual(await (await fetch('auth/me')).json(), { name: 'Other route' });
  });
  test('without forwarded an undefined extras bearer goes to nobody without otherwise', async () => {
    const otherModule = { name: 'other', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ email: user.email }) : null) };
    const worker = makeWorker({ auth: forwardedAuth(), modules: [otherModule], requestExtras: async () => ({ bearer: undefined }) });
    const r = await worker.fetch(new Request('https://worker.example/api/probe'), workerEnv(), { waitUntil: () => {} });
    assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Sign in to use Stardust.' });
  });
  test('neither service header goes to otherwise in user and route with forwarded on', async () => {
    const otherwise = { config: {}, message: 'Other sign-in required.', route: async (req) => (req.route === 'auth/me' ? { status: 200, body: { name: 'Other route' } } : null),
      user: async () => ({ email: 'other@example.com', name: 'Other', first: 'Other', via: 'other' }) };
    const otherModule = { name: 'other', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ email: user.email }) : null) };
    const worker = makeWorker({ auth: forwardedAuth({ otherwise }), modules: [otherModule], forwarded: true, requestExtras: async () => ({ bearer: undefined }) });
    const fetch = (route = 'probe') => worker.fetch(new Request(`https://worker.example/api/${route}`), forwardedEnv(), { waitUntil: () => {} });
    assert.deepEqual(await (await fetch()).json(), { email: 'other@example.com' });
    assert.deepEqual(await (await fetch('auth/me')).json(), { name: 'Other route' });
  });
  test('a page call on a forwarded-only deployment is refused without anonymous auth', async () => {
    const otherModule = { name: 'other', features: [], route: ({ route, user, ok }) => (route === 'probe' ? ok({ email: user.email }) : null) };
    const worker = makeWorker({ auth: forwardedAuth(), modules: [otherModule], forwarded: true, requestExtras: async () => ({ bearer: undefined }) });
    const r = await worker.fetch(new Request('https://worker.example/api/probe'), forwardedEnv(), { waitUntil: () => {} });
    assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Sign in to use Stardust.' });
  });
  test('either configured secret is accepted during replacement', async () => {
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const env = forwardedEnv(kv(), { [NEXT_FORWARD]: OLD_SECRET });
    for (const secret of [SECRET, OLD_SECRET]) { const r = await worker.fetch(new Request('https://worker.example/api/probe', {
      headers: { authorization: 'Bearer token', 'x-sl-forwarded': secret } }), env, { waitUntil: () => {} });
      assert.equal(r.status, 200); assert.equal((await r.json()).bearer, 'token'); }
    const third = await worker.fetch(new Request('https://worker.example/api/probe', {
      headers: { authorization: 'Bearer token', 'x-sl-forwarded': 'third-made-up-forward-secret-00000' } }), env, { waitUntil: () => {} });
    assert.equal(third.status, 403); assert.deepEqual(await third.json(), denied);
  });
  test('the same value in both secret entries is harmless', async () => {
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { 'x-sl-forwarded': SECRET } }),
      forwardedEnv(kv(), { [NEXT_FORWARD]: SECRET }), { waitUntil: () => {} });
    assert.equal(r.status, 200);
  });
  test('service headers are checked before routes and assets on every path', async () => {
    const calls = { routes: [], assets: [] }; const worker = makeWorker({ auth: forwardedAuth(), forwarded: true,
      routes: async (request, _env, _ctx, tools) => { calls.routes.push({ path: new URL(request.url).pathname,
        authorization: request.headers.get('authorization'), forwarded: request.headers.get('x-sl-forwarded') });
        if (new URL(request.url).pathname === '/outside') return tools.json({ authorization: request.headers.get('authorization'), forwarded: request.headers.get('x-sl-forwarded') }); return null; } });
    const env = forwardedEnv(kv(), { SL_PROXY: 'on' }); env.ASSETS = { fetch: async (request) => { calls.assets.push({ authorization: request.headers.get('authorization'),
      forwarded: request.headers.get('x-sl-forwarded') }); return new Response('asset'); } };
    for (const [method, headers] of [['GET', { authorization: 'Bearer token' }], ['POST', { authorization: 'Bearer token', 'x-sl-forwarded': 'wrong-made-up-forward-secret-0000' }],
      ['OPTIONS', { authorization: 'Bearer token' }], ['HEAD', { authorization: 'Bearer token' }], ['GET', { 'x-sl-forwarded': 'wrong-made-up-forward-secret-0000' }]]) {
      const routes = calls.routes.length, assets = calls.assets.length;
      const r = await worker.fetch(new Request('https://worker.example/outside', { method, headers }), env, { waitUntil: () => {} });
      assert.equal(r.status, 403); assert.deepEqual(await r.json(), denied); assert.equal(calls.routes.length, routes); assert.equal(calls.assets.length, assets);
    }
    const proxyRoutes = calls.routes.length, proxyAssets = calls.assets.length;
    const proxy = await worker.fetch(new Request('https://worker.example/s/example.invalid/page', { headers: { authorization: 'Bearer token' } }), env, { waitUntil: () => {} });
    assert.equal(proxy.status, 403); assert.deepEqual(await proxy.json(), denied); assert.equal(calls.routes.length, proxyRoutes); assert.equal(calls.assets.length, proxyAssets);
    const trusted = await worker.fetch(new Request('https://worker.example/outside', {
      headers: { authorization: 'Bearer token', 'x-sl-forwarded': SECRET } }), env, { waitUntil: () => {} });
    assert.equal(trusted.status, 200); assert.deepEqual(await trusted.json(), { authorization: 'Bearer token', forwarded: null });
    const routes = calls.routes.length, assets = calls.assets.length;
    const refusedAsset = await worker.fetch(new Request('https://worker.example/asset', { headers: { authorization: 'Bearer token' } }), env, { waitUntil: () => {} });
    assert.equal(refusedAsset.status, 403); assert.equal(calls.routes.length, routes); assert.equal(calls.assets.length, assets);
    const asset = await worker.fetch(new Request('https://worker.example/asset', {
      headers: { authorization: 'Bearer token', 'x-sl-forwarded': SECRET } }), env, { waitUntil: () => {} });
    assert.equal(asset.status, 200); assert.deepEqual(calls.assets.at(-1), { authorization: 'Bearer token', forwarded: null });
    const ordinary = await worker.fetch(new Request('https://worker.example/asset'), env, { waitUntil: () => {} });
    assert.equal(ordinary.status, 200); assert.deepEqual(calls.assets.at(-1), { authorization: null, forwarded: null });
    const invalidRoutes = calls.routes.length, invalidAssets = calls.assets.length, invalidEnv = workerEnv(); invalidEnv.ASSETS = env.ASSETS;
    const unavailable = await worker.fetch(new Request('https://worker.example/asset', { headers: { authorization: 'Bearer token' } }), invalidEnv, { waitUntil: () => {} });
    assert.equal(unavailable.status, 503); assert.deepEqual(await unavailable.json(), unconfigured);
    assert.equal(calls.routes.length, invalidRoutes); assert.equal(calls.assets.length, invalidAssets);
    const ordinaryInvalid = await worker.fetch(new Request('https://worker.example/asset'), invalidEnv, { waitUntil: () => {} });
    assert.equal(ordinaryInvalid.status, 200); assert.equal(calls.routes.length, invalidRoutes + 1); assert.equal(calls.assets.length, invalidAssets + 1);
  });
  test('the Worker reads both secret entries again for every request', async () => {
    const replacement = 'replacement-forward-secret-0123456789', env = forwardedEnv(kv(), { [NEXT_FORWARD]: OLD_SECRET });
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    const request = (secret) => new Request('https://worker.example/api/probe', { headers: { 'x-sl-forwarded': secret } });
    assert.equal((await worker.fetch(request(SECRET), env, { waitUntil: () => {} })).status, 200);
    assert.equal((await worker.fetch(request(OLD_SECRET), env, { waitUntil: () => {} })).status, 200);
    env[FORWARD] = EXACT_SECRET; env[NEXT_FORWARD] = replacement;
    assert.equal((await worker.fetch(request(SECRET), env, { waitUntil: () => {} })).status, 403);
    assert.equal((await worker.fetch(request(OLD_SECRET), env, { waitUntil: () => {} })).status, 403);
    assert.equal((await worker.fetch(request(EXACT_SECRET), env, { waitUntil: () => {} })).status, 200);
    assert.equal((await worker.fetch(request(replacement), env, { waitUntil: () => {} })).status, 200);
  });
  test('a missing, empty, short, or outer-whitespace secret fails closed for either service header', async () => {
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => seen });
    for (const value of [undefined, '', 'short', ' '.repeat(32)]) { const env = workerEnv(); if (value !== undefined) env[FORWARD] = value;
      for (const headers of [{ authorization: 'Bearer token' }, { 'x-sl-forwarded': 'x'.repeat(32) }]) {
        const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers }), env, { waitUntil: () => {} });
        const answer = await r.json(); assert.equal(r.status, 503); assert.deepEqual(answer, unconfigured); if (value) assert.equal(JSON.stringify(answer).includes(value), false);
      }
      const outside = await worker.fetch(new Request('https://worker.example/asset', { headers: { authorization: 'Bearer token' } }), env, { waitUntil: () => {} });
      assert.equal(outside.status, 503); assert.deepEqual(await outside.json(), unconfigured);
    }
  });
  test('the forwarding secret reaches no route, extra, handler, auth, module, environment view, answer, or log', async () => {
    const observed = {}; const auth = { forwarded: true, config: {}, user: async (ctx, req) => { observed.auth = { ctx, req }; return { email: 'person@example.com', name: 'Person', first: 'Person' }; } };
    const module = { name: 'private', features: [], route: ({ route, ctx, ok }) => { if (route !== 'private') return null; observed.module = ctx; return ok({ secret: ctx.env?.[FORWARD] }); } };
    const worker = makeWorker({ auth, modules: [module], forwarded: true,
      routes: async (request, env) => { observed.route = { request, env }; return null; },
      requestExtras: async (request, env) => { observed.extra = { request, env }; return { extraSecret: request.headers.get('x-sl-forwarded'), envSecret: env[FORWARD] }; },
      wrap: (handle) => async (req, ctx) => { observed.handler = { req, ctx }; return handle(req, ctx); } });
    const errors = [], real = console.error; console.error = (...a) => errors.push(a);
    try { const r = await worker.fetch(new Request('https://worker.example/api/private', { headers: { authorization: 'Bearer token', 'x-sl-forwarded': SECRET } }),
      forwardedEnv(kv(), { [NEXT_FORWARD]: OLD_SECRET }), { waitUntil: () => {} });
      const body = await r.json(); assert.equal(r.status, 200); assert.equal(JSON.stringify(body).includes(SECRET), false); assert.equal(errors.some((a) => JSON.stringify(a).includes(SECRET)), false);
      for (const found of [observed.route, observed.extra]) { assert.equal(found.request.headers.get('x-sl-forwarded'), null);
        for (const entry of [FORWARD, NEXT_FORWARD]) assert.equal(found.env[entry], undefined); }
      for (const found of [observed.handler, observed.auth]) { assert.equal(found.req.extraSecret, null); assert.equal(found.req.envSecret, undefined);
        for (const entry of [FORWARD, NEXT_FORWARD]) assert.equal(found.ctx.env[entry], undefined); assert.equal(JSON.stringify(found.req).includes(SECRET), false); }
      for (const entry of [FORWARD, NEXT_FORWARD]) assert.equal(observed.module.env[entry], undefined);
    } finally { console.error = real; }
  });
  test('a refused forwarding claim reaches no route, extra, auth, or module and is not logged', async () => {
    const calls = { route: 0, extra: 0, auth: 0, module: 0 }; const auth = { forwarded: true, config: {}, user: async () => { calls.auth += 1; return { email: 'person@example.com' }; } };
    const module = { name: 'probe', features: [], route: () => { calls.module += 1; return { status: 200, body: {} }; } };
    const worker = makeWorker({ auth, modules: [module], forwarded: true, routes: async () => { calls.route += 1; return null; }, requestExtras: async () => { calls.extra += 1; return {}; } });
    const errors = [], real = console.error; console.error = (...a) => errors.push(a);
    try { const r = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { authorization: 'Bearer token', 'x-sl-forwarded': 'w'.repeat(32) } }), forwardedEnv(), { waitUntil: () => {} });
      assert.equal(r.status, 403); assert.deepEqual(await r.json(), denied); assert.deepEqual(calls, { route: 0, extra: 0, auth: 0, module: 0 }); assert.deepEqual(errors, []);
    } finally { console.error = real; }
  });
  test('a forwarded handler gets no raw request, while another request still does', async () => {
    const worker = makeWorker({ auth: forwardedAuth(), forwarded: true, wrap: () => async (_req, ctx) => ({ status: 200, body: { raw: !!ctx.request } }) });
    const forwarded = await worker.fetch(new Request('https://worker.example/api/probe', { headers: { authorization: 'Bearer t', 'x-sl-forwarded': SECRET, 'x-sl-session': 'page-session' } }), forwardedEnv(), { waitUntil: () => {} });
    const plain = await worker.fetch(new Request('https://worker.example/api/probe'), forwardedEnv(), { waitUntil: () => {} });
    assert.deepEqual(await forwarded.json(), { raw: false }); assert.deepEqual(await plain.json(), { raw: true });
  });
  test('the handler waitUntil uses the Worker execution context', async () => {
    const jobs = []; const worker = makeWorker({ wrap: () => async (_req, ctx) => { ctx.waitUntil(Promise.resolve('kept')); return { status: 200, body: { ok: true } }; } });
    const r = await worker.fetch(new Request('https://worker.example/api/probe'), workerEnv(), { waitUntil: (p) => jobs.push(p) });
    assert.equal(r.status, 200); assert.deepEqual(await Promise.all(jobs), ['kept', undefined], 'its own job, and the answer itself');
  });
  test('the whole answer is held, so a caller who has gone does not stop it half way; one that fails fails as before', async () => {
    const jobs = []; let go; const slow = new Promise((ok) => { go = ok; }); let written = false; const worker = makeWorker({ wrap: () => async (req) => { if (req.route === 'bad') throw new Error('broken'); await slow; written = true; return { status: 200, body: {} }; } });
    const call = (route) => worker.fetch(new Request(`https://worker.example/api/${route}`), workerEnv(), { waitUntil: (p) => jobs.push(p) }); const r = call('probe'); await new Promise((ok) => { setTimeout(ok, 10); });
    assert.equal(jobs.length, 1); let over = false; jobs[0].then(() => { over = true; }); await new Promise((ok) => { setTimeout(ok, 10); }); assert.equal(over, false, 'held while it works'); go(); await jobs[0]; assert.equal(written, true); assert.equal((await r).status, 200);
    await assert.rejects(call('bad'), /broken/); assert.equal(await jobs[1], undefined, 'its failure is told once, by the answer');
  });
});

describe('the Node host keeps post-response work under watch', () => {
  test('a returned job rejection is logged once and consumed', async () => {
    const dir = await tempDir('sd-jobs-'); let reject; const job = new Promise((_, no) => { reject = no; });
    const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, wrap: () => async () => ({ status: 200, body: { ok: true }, job }) });
    const errors = [], real = console.error; console.error = (...a) => errors.push(a);
    try { assert.equal((await nodeRequest(server.address().port, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 200);
      let done = false; const idle = server.jobsDone().then(() => { done = true; });
      await Promise.resolve(); assert.equal(done, false); reject(new Error('job failed')); await idle;
      assert.equal(errors.length, 1); assert.match(String(errors[0][0]), /job/); assert.match(String(errors[0][1]), /job failed/);
      await server.jobsDone(); assert.equal(errors.length, 1);
    } finally { console.error = real; await close(server); }
  });
  test('the handler context has waitUntil and jobsDone waits for it', async () => {
    const dir = await tempDir('sd-jobs-'); let finish; const job = new Promise((ok) => { finish = ok; });
    const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, wrap: () => async (_req, ctx) => { ctx.waitUntil(job); return { status: 200, body: { ok: true } }; } });
    try { assert.equal((await nodeRequest(server.address().port)).status, 200); let done = false; const idle = server.jobsDone().then(() => { done = true; });
      await Promise.resolve(); assert.equal(done, false); finish(); await idle; assert.equal(done, true);
    } finally { await close(server); }
  });
  test('one promise returned as job and passed to waitUntil is kept and logged once', async () => {
    const dir = await tempDir('sd-jobs-'); let reject; const job = new Promise((_, no) => { reject = no; });
    const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, wrap: () => async (_req, ctx) => { ctx.waitUntil(job); return { status: 200, body: { ok: true }, job }; } });
    const errors = [], real = console.error; console.error = (...a) => errors.push(a);
    try { assert.equal((await nodeRequest(server.address().port)).status, 200); const idle = server.jobsDone(); reject(new Error('one failure')); await idle;
      assert.equal(errors.length, 1); assert.match(String(errors[0][1]), /one failure/);
    } finally { console.error = real; await close(server); }
  });
});

describe('forwardedAuth', () => {
  const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
  let serial = 0; const profile = { email: 'User@Example.com', displayName: 'Example User', first_name: 'Example', userId: 'u1' };
  const token = (end, name = `t${serial += 1}`) => `h.${Buffer.from(JSON.stringify({ created_at: String(end - 3600e3), expires_in: String(3600e3) })).toString('base64url')}.${name}`;
  const fakeIMS = (answer) => { const calls = new Map(); globalThis.fetch = async (_url, init) => { const bearer = String(init?.headers?.authorization || '').replace(/^Bearer /, '');
    const n = (calls.get(bearer) || 0) + 1; calls.set(bearer, n); const a = await answer(bearer, n); if (a instanceof Error) throw a;
    const body = a && Object.hasOwn(a, 'raw') ? a.raw : JSON.stringify(a && Object.hasOwn(a, 'body') ? a.body : a ?? {});
    return new Response(body, { status: a?.status || 200, headers: { 'content-type': 'application/json' } }); }; return calls; };
  const ask = (h, ctx, route, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, selector: 'h1' }, query: {}, ...extra }, ctx);

  test('a valid forwarded token is the person from IMS', async () => {
    let now = 1760000000000; const good = token(now + 20 * 60e3); fakeIMS(async () => ({ body: profile }));
    const u = await forwardedAuth({ clock: () => now }).user(makeCtx(), { bearer: good });
    assert.deepEqual(u, { email: 'user@example.com', name: 'Example User', first: 'Example', userId: 'u1', token: good, via: 'forwarded', exp: now + 20 * 60e3 });
  });
  test('IMS refusals use the auth message and status 401', async () => {
    const now = 1760000000000;
    for (const status of [400, 401, 403]) { const t = token(now + 20 * 60e3); fakeIMS(async () => ({ status, raw: '' }));
      assert.deepEqual(await forwardedAuth({ clock: () => now, message: 'Sign in here.' }).user(makeCtx(), { bearer: t }), { error: 'Sign in here.', status: 401 }); }
  });
  test('an empty or too long token is refused without IMS; unverified people are refused after IMS', async () => {
    const now = 1760000000000; const noEmail = token(now + 20 * 60e3), unverified = token(now + 20 * 60e3), stringUnverified = token(now + 20 * 60e3);
    const calls = fakeIMS(async (t) => ({ body: t === noEmail ? { displayName: 'No Email' } : { ...profile, emailVerified: t === stringUnverified ? 'false' : false } }));
    const auth = forwardedAuth({ clock: () => now, message: 'Sign in here.' });
    for (const bearer of ['', 'x'.repeat(10001), noEmail, unverified, stringUnverified]) assert.deepEqual(await auth.user(makeCtx(), { bearer }), { error: 'Sign in here.', status: 401 });
    assert.equal(calls.has(''), false); assert.equal(calls.has('x'.repeat(10001)), false); assert.equal(calls.get(noEmail), 1);
  });
  test('a non-string bearer is not a forwarded call and does not ask IMS', async () => {
    const calls = fakeIMS(async () => ({ body: profile })); const other = { user: async () => ({ email: 'other@example.com' }) };
    assert.deepEqual(await forwardedAuth({ otherwise: other }).user(makeCtx(), { bearer: 17 }), { email: 'other@example.com' });
    assert.equal(await forwardedAuth().user(makeCtx(), { bearer: 17 }), null);
    assert.equal(calls.size, 0);
  });
  test('a token whose end cannot be read is checked by IMS and gets the fallback end', async () => {
    const now = 1760000000000; const opaque = 'opaque-token'; const calls = fakeIMS(async () => ({ body: profile }));
    const u = await forwardedAuth({ clock: () => now }).user(makeCtx(), { bearer: opaque });
    assert.equal(calls.get(opaque), 1); assert.equal(u.email, 'user@example.com'); assert.equal(u.exp, now + 20 * 3600e3);
  });
  test('exactly a minute left is still good', async () => {
    const now = 1760000000000; const soon = token(now + 60e3); const calls = fakeIMS(async () => ({ body: profile }));
    const u = await forwardedAuth({ clock: () => now }).user(makeCtx(), { bearer: soon });
    assert.equal(u.email, 'user@example.com'); assert.equal(u.exp, now + 60e3); assert.equal(calls.get(soon), 1);
  });
  test('network failures, 5xx, unexpected statuses and non-JSON answers are unavailable, not signed out', async () => {
    const now = 1760000000000; const cases = [new Error('offline'), { status: 500, raw: '' }, { status: 404, raw: '' }, { status: 429, raw: '' }, { status: 200, raw: '<html>' }];
    for (const answer of cases) { const t = token(now + 20 * 60e3); fakeIMS(async () => answer);
      assert.deepEqual(await forwardedAuth({ clock: () => now }).user(makeCtx(), { bearer: t }), { error: 'Could not check your sign-in: try again.', status: 503 }); }
  });
  test('a JSON answer that is not an object is a refused person, as for a profile without email', async () => {
    const now = 1760000000000;
    for (const body of [null, ['not', 'a', 'profile'], 'text', 17]) { const t = token(now + 20 * 60e3); fakeIMS(async () => ({ body }));
      assert.deepEqual(await forwardedAuth({ clock: () => now, message: 'Sign in here.' }).user(makeCtx(), { bearer: t }), { error: 'Sign in here.', status: 401 }); }
  });
  test('the IMS profile call stops after its time limit', async () => {
    const now = 1760000000000; const t = token(now + 20 * 60e3); let signal;
    globalThis.fetch = async (_url, init) => { signal = init.signal; if (!signal) throw new Error('no signal');
      return new Promise((ok, no) => { const guard = setTimeout(() => ok(Response.json(profile)), 100);
        signal.addEventListener('abort', () => { clearTimeout(guard); no(signal.reason); }, { once: true }); }); };
    const r = await forwardedAuth({ clock: () => now, timeout: 25 }).user(makeCtx(), { bearer: t });
    assert.ok(signal); assert.equal(signal.aborted, true); assert.deepEqual(r, { error: 'Could not check your sign-in: try again.', status: 503 });
  });
  test('a successful lookup is remembered for five minutes at most', async () => {
    let now = 1760000000000; const t = token(now + 20 * 60e3); const calls = fakeIMS(async () => ({ body: profile })); const auth = forwardedAuth({ clock: () => now });
    await auth.user(makeCtx(), { bearer: t }); now += 5 * 60e3 - 1; await auth.user(makeCtx(), { bearer: t }); assert.equal(calls.get(t), 1);
    now += 1; await auth.user(makeCtx(), { bearer: t }); assert.equal(calls.get(t), 2);
  });
  test('the memory never keeps a person past a minute before the token ends', async () => {
    let now = 1760000000000; const t = token(now + 3 * 60e3); const calls = fakeIMS(async () => ({ body: profile })); const auth = forwardedAuth({ clock: () => now });
    await auth.user(makeCtx(), { bearer: t }); now += 2 * 60e3; assert.equal((await auth.user(makeCtx(), { bearer: t })).email, 'user@example.com'); assert.equal(calls.get(t), 2);
    now += 1; assert.equal((await auth.user(makeCtx(), { bearer: t })).status, 401); assert.equal(calls.get(t), 3);
  });
  test('a token that reaches exactly a minute left while IMS answers is still good', async () => {
    let now = 1760000000000; const t = token(now + 3 * 60e3); fakeIMS(async () => { now += 2 * 60e3; return { body: profile }; });
    assert.equal((await forwardedAuth({ clock: () => now, message: 'Sign in here.' }).user(makeCtx(), { bearer: t })).email, 'user@example.com');
  });
  test('a token that falls below a minute left while IMS answers is refused', async () => {
    let now = 1760000000000; const t = token(now + 3 * 60e3); fakeIMS(async () => { now += 2 * 60e3 + 1; return { body: profile }; });
    assert.deepEqual(await forwardedAuth({ clock: () => now, message: 'Sign in here.' }).user(makeCtx(), { bearer: t }), { error: 'Sign in here.', status: 401 });
  });
  test('the memory keeps 300 tokens and drops the oldest first', async () => {
    const now = 1760000000000; const tokens = Array.from({ length: 301 }, (_, i) => token(now + 20 * 60e3, `many${i}`)); const calls = fakeIMS(async () => ({ body: profile }));
    const auth = forwardedAuth({ clock: () => now }); for (const t of tokens) await auth.user(makeCtx(), { bearer: t });
    await auth.user(makeCtx(), { bearer: tokens[300] }); assert.equal(calls.get(tokens[300]), 1);
    await auth.user(makeCtx(), { bearer: tokens[0] }); assert.equal(calls.get(tokens[0]), 2);
    await auth.user(makeCtx(), { bearer: tokens[2] }); assert.equal(calls.get(tokens[2]), 1);
  });
  test('a cache hit does not move the token up in the eviction order', async () => {
    const now = 1760000000000; const tokens = Array.from({ length: 301 }, (_, i) => token(now + 20 * 60e3, `fifo${i}`)); const calls = fakeIMS(async () => ({ body: profile }));
    const auth = forwardedAuth({ clock: () => now }); for (const t of tokens.slice(0, 300)) await auth.user(makeCtx(), { bearer: t });
    await auth.user(makeCtx(), { bearer: tokens[0] }); await auth.user(makeCtx(), { bearer: tokens[300] });
    await auth.user(makeCtx(), { bearer: tokens[1] }); await auth.user(makeCtx(), { bearer: tokens[0] });
    assert.equal(calls.get(tokens[0]), 2); assert.equal(calls.get(tokens[1]), 1);
  });
  test('touching an expired entry deletes it without disturbing the older eviction order', async () => {
    let now = 1760000000000; const tokens = Array.from({ length: 301 }, (_, i) => token(now + (i === 2 ? 2 * 60e3 : 20 * 60e3), `expired${i}`));
    const calls = fakeIMS(async () => ({ body: profile })); const auth = forwardedAuth({ clock: () => now });
    for (const t of tokens.slice(0, 300)) await auth.user(makeCtx(), { bearer: t });
    now += 61e3; assert.equal((await auth.user(makeCtx(), { bearer: tokens[2] })).status, 401);
    await auth.user(makeCtx(), { bearer: tokens[300] }); await auth.user(makeCtx(), { bearer: tokens[0] });
    assert.equal(calls.get(tokens[0]), 1);
  });
  test('a failed lookup is not remembered', async () => {
    const now = 1760000000000; const t = token(now + 20 * 60e3); const calls = fakeIMS(async (_t, n) => (n === 1 ? { status: 500, raw: '' } : { body: profile }));
    const auth = forwardedAuth({ clock: () => now }); assert.equal((await auth.user(makeCtx(), { bearer: t })).status, 503);
    assert.equal((await auth.user(makeCtx(), { bearer: t })).email, 'user@example.com'); assert.equal(calls.get(t), 2);
  });
  test('an IMS refusal is not remembered', async () => {
    const now = 1760000000000; const t = token(now + 20 * 60e3); const calls = fakeIMS(async (_t, n) => (n === 1 ? { status: 401, raw: '' } : { body: profile }));
    const auth = forwardedAuth({ clock: () => now }); assert.equal((await auth.user(makeCtx(), { bearer: t })).status, 401);
    assert.equal((await auth.user(makeCtx(), { bearer: t })).email, 'user@example.com'); assert.equal(calls.get(t), 2);
  });
  test('several successful calls at once share one lookup and each gets a copy', async () => {
    const now = 1760000000000; const t = token(now + 20 * 60e3); let answer; const held = new Promise((ok) => { answer = ok; }); const calls = fakeIMS(async () => held);
    const auth = forwardedAuth({ clock: () => now }); const people = Array.from({ length: 5 }, () => auth.user(makeCtx(), { bearer: t })); answer({ body: profile });
    const found = await Promise.all(people); assert.equal(calls.get(t), 1); assert.equal(found.every((u) => u.email === 'user@example.com'), true);
    found[0].name = 'Changed'; assert.equal(found[1].name, 'Example User');
    assert.equal((await auth.user(makeCtx(), { bearer: t })).name, 'Example User');
  });
  test('each memory hit gets a fresh copy', async () => {
    const now = 1760000000000; const t = token(now + 20 * 60e3); const calls = fakeIMS(async () => ({ body: profile })); const auth = forwardedAuth({ clock: () => now });
    await auth.user(makeCtx(), { bearer: t }); const hit = await auth.user(makeCtx(), { bearer: t }); hit.name = 'Changed';
    assert.equal((await auth.user(makeCtx(), { bearer: t })).name, 'Example User'); assert.equal(calls.get(t), 1);
  });
  test('two tokens at once have separate lookups and people', async () => {
    const now = 1760000000000; const a = token(now + 20 * 60e3, 'a'), b = token(now + 20 * 60e3, 'b'); const calls = fakeIMS(async (t) => ({ body: { ...profile, email: `${t.endsWith('.a') ? 'a' : 'b'}@example.com` } }));
    const auth = forwardedAuth({ clock: () => now }); const [ua, ub] = await Promise.all([auth.user(makeCtx(), { bearer: a }), auth.user(makeCtx(), { bearer: b })]);
    assert.equal(ua.email, 'a@example.com'); assert.equal(ub.email, 'b@example.com'); assert.equal(calls.get(a), 1); assert.equal(calls.get(b), 1);
  });
  test('tokens that differ only in their signature have separate lookups', async () => {
    const now = 1760000000000; const a = token(now + 20 * 60e3, 'signature-a'), b = a.replace(/signature-a$/, 'signature-b'); const calls = fakeIMS(async (t) => ({ body: { ...profile, email: `${t.endsWith('a') ? 'a' : 'b'}@example.com` } }));
    const auth = forwardedAuth({ clock: () => now }); assert.equal((await auth.user(makeCtx(), { bearer: a })).email, 'a@example.com'); assert.equal((await auth.user(makeCtx(), { bearer: b })).email, 'b@example.com');
    assert.equal(calls.get(a), 1); assert.equal(calls.get(b), 1);
  });
  for (const [what, answer, status, error] of [
    ['an unavailable lookup', { status: 500, raw: '' }, 503, 'Could not check your sign-in: try again.'],
    ['a refused lookup', { status: 401, raw: '' }, 401, 'Sign in to use Stardust.'],
  ]) {
    test(`five calls at once share ${what}, which is not remembered`, async () => {
      const now = 1760000000000; const t = token(now + 20 * 60e3); let release; const held = new Promise((ok) => { release = ok; }); const calls = fakeIMS(async () => held);
      const kept = []; const auth = forwardedAuth({ clock: () => now }); const ctx = { ...makeCtx(), waitUntil: (p) => kept.push(p) };
      const pending = Array.from({ length: 5 }, () => auth.user(ctx, { bearer: t })); assert.equal(calls.get(t), 1); assert.equal(kept.length, 1);
      release(answer); assert.deepEqual(await Promise.all(pending), Array.from({ length: 5 }, () => ({ error, status }))); await kept[0];
      await auth.user(ctx, { bearer: t }); assert.equal(calls.get(t), 2);
    });
  }
  test('a wrapper sees the auth/me person and changing it does not reach the next call', async () => {
    const now = 1760000000000; const end = now + 20 * 60e3, good = token(end); const calls = fakeIMS(async () => ({ body: profile })); const people = [];
    const wrap = (handler) => async (req, ctx) => { const answer = await handler(req, ctx); people.push(ctx.user); return answer; };
    const h = wrap(createHandler({ auth: forwardedAuth({ clock: () => now }) }));
    await ask(h, makeCtx(), 'auth/me', { bearer: good });
    assert.deepEqual(people[0], { email: 'user@example.com', name: 'Example User', first: 'Example', userId: 'u1', token: good, via: 'forwarded', exp: end });
    people[0].name = 'Changed'; await ask(h, makeCtx(), 'threads', { bearer: good });
    assert.equal(people[1].name, 'Example User'); assert.equal(calls.get(good), 1);
  });
  test('a wrapper sees no person after auth/me refuses the forwarded token', async () => {
    const now = 1760000000000; const refusedToken = token(now + 20 * 60e3); fakeIMS(async () => ({ status: 401, raw: '' })); const people = [];
    const wrap = (handler) => async (req, ctx) => { const answer = await handler(req, ctx); people.push(ctx.user); return answer; };
    const h = wrap(createHandler({ auth: forwardedAuth({ clock: () => now }) }));
    await ask(h, makeCtx(), 'auth/me', { bearer: refusedToken }); assert.deepEqual(people, [null]);
  });
  test('a wrapper sees no person after auth/me cannot reach IMS', async () => {
    const now = 1760000000000; const down = token(now + 20 * 60e3); fakeIMS(async () => new Error('down')); const people = [];
    const wrap = (handler) => async (req, ctx) => { const answer = await handler(req, ctx); people.push(ctx.user); return answer; };
    const h = wrap(createHandler({ auth: forwardedAuth({ clock: () => now }) }));
    await ask(h, makeCtx(), 'auth/me', { bearer: down }); assert.deepEqual(people, [null]);
  });
  test('auth/me reports the forwarded person and auth/logout ends nothing', async () => {
    const now = 1760000000000; const end = now + 20 * 60e3, good = token(end); const calls = fakeIMS(async () => ({ body: profile }));
    const h = createHandler({ auth: forwardedAuth({ clock: () => now }) }); const ctx = makeCtx();
    assert.deepEqual((await ask(h, ctx, 'auth/me', { bearer: good })).body, { name: 'Example User', first: 'Example', email: 'user@example.com', exp: end });
    assert.deepEqual((await ask(h, ctx, 'auth/logout', { bearer: '' })).body, { ok: true }); assert.equal(calls.has(''), false);
  });
  test('auth/me answers 401 for an unusable token, 401 for refusal and 503 when IMS is not reached', async () => {
    const now = 1760000000000; const refused = token(now + 20 * 60e3), down = token(now + 20 * 60e3);
    fakeIMS(async (t) => (t === refused ? { status: 401, raw: '' } : new Error('down'))); const h = createHandler({ auth: forwardedAuth({ clock: () => now }) });
    assert.equal((await ask(h, makeCtx(), 'auth/me', { bearer: '' })).status, 401);
    assert.equal((await ask(h, makeCtx(), 'auth/me', { bearer: refused })).status, 401);
    assert.equal((await ask(h, makeCtx(), 'auth/me', { bearer: down })).status, 503);
  });
  test('the person and auth/me cap a long token at 24 hours', async () => {
    const now = 1760000000000; const t = token(now + 48 * 3600e3); fakeIMS(async () => ({ body: profile })); const auth = forwardedAuth({ clock: () => now });
    assert.equal((await auth.user(makeCtx(), { bearer: t })).exp, now + 24 * 3600e3);
    assert.equal((await ask(createHandler({ auth }), makeCtx(), 'auth/me', { bearer: t })).body.exp, now + 24 * 3600e3);
  });
  test('without a forwarded token the other auth decides config, routes, open routes, message and user', async () => {
    const otherUser = { email: 'session@example.com', name: 'Session', first: 'Session', via: 'session' };
    const otherwise = { config: (ctx) => ({ required: true, signIn: ctx.env.SIGN_IN }), message: 'Session required.', open: (route) => route === 'public',
      route: async (req) => (req.route === 'auth/me' ? { status: 200, body: { name: 'Session' } } : null), user: async () => otherUser };
    const auth = forwardedAuth({ otherwise }); const ctx = makeCtx({ env: { SIGN_IN: 'https://signin.example' } });
    assert.deepEqual(auth.config(ctx), { required: true, signIn: 'https://signin.example' }); assert.equal(auth.message, 'Session required.'); assert.equal(auth.open('public'), true);
    assert.deepEqual(await auth.route({ route: 'auth/me' }, ctx), { status: 200, body: { name: 'Session' } }); assert.equal(await auth.user(ctx, {}), otherUser);
  });
  test('a forwarded token never falls through to the other auth or reads its session', async () => {
    const now = 1760000000000; const good = token(now + 20 * 60e3); fakeIMS(async () => ({ body: profile })); let routes = 0, users = 0;
    const otherwise = { config: {}, route: async () => { routes += 1; return { status: 418, body: {} }; }, user: async () => { users += 1; return { email: 'wrong@example.com' }; } };
    const sid = `as_${'ab'.repeat(24)}`; const auth = forwardedAuth({ otherwise, clock: () => now }); const ctx = makeCtx({ seed: { [`authsess:${sid}`]: { token: 'session', exp: now + 3600e3 } } }); const keys = []; const get = ctx.store.get; ctx.store.get = async (key) => { keys.push(key); return get(key); };
    const h = createHandler({ auth }); const r = await ask(h, ctx, 'threads', { bearer: good, sessionId: sid });
    assert.equal(r.status, 200); assert.equal(routes, 0); assert.equal(users, 0); assert.equal(keys.some((k) => k.startsWith('authsess:')), false); assert.equal(ctx.store.puts.some((k) => k.startsWith('authsess:')), false);
    assert.equal([...ctx.store.map.values()].some((v) => v.includes(good)), false);
  });
  test('the other auth config and open routes also apply to a forwarded call', async () => {
    const now = 1760000000000; const refusedToken = token(now + 20 * 60e3); fakeIMS(async () => ({ status: 401, raw: '' }));
    const otherwise = { config: { required: true, signIn: 'https://signin.example' }, open: (route) => route === 'public', user: async () => null };
    const h = createHandler({ auth: forwardedAuth({ otherwise, clock: () => now }) });
    assert.deepEqual((await ask(h, makeCtx(), 'auth/config', { bearer: refusedToken })).body, otherwise.config);
    const r = await ask(h, makeCtx(), 'public', { bearer: refusedToken }); assert.equal(r.status, 404); assert.equal(r.body.error, 'no such api');
  });
  test('without another auth config requires sign-in but has no sign-in page', async () => {
    const auth = forwardedAuth({ message: 'Forwarded sign-in required.' }); assert.deepEqual(auth.config, { required: true, signIn: null });
    const r = await ask(createHandler({ auth }), makeCtx(), 'threads'); assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'Forwarded sign-in required.' });
  });
  test('tokens are absent from every store entry and from refusal and unavailable answers', async () => {
    const now = 1760000000000; const good = token(now + 20 * 60e3, 'stored-secret'), refusedToken = token(now + 20 * 60e3, 'refused-secret'), down = token(now + 20 * 60e3, 'down-secret');
    fakeIMS(async (t) => (t === refusedToken ? { status: 401, raw: '' } : t === down ? new Error('down') : { body: profile })); const ctx = makeCtx();
    const h = createHandler({ auth: forwardedAuth({ clock: () => now }) });
    assert.equal((await ask(h, ctx, 'threads', { bearer: good })).status, 200);
    const refusedAnswer = await ask(h, ctx, 'threads', { bearer: refusedToken }); const unavailableAnswer = await ask(h, ctx, 'threads', { bearer: down });
    for (const secret of [good, refusedToken, down]) {
      assert.equal(JSON.stringify(refusedAnswer).includes(secret), false); assert.equal(JSON.stringify(unavailableAnswer).includes(secret), false);
      assert.equal([...ctx.store.map.values()].some((value) => value.includes(secret)), false);
    }
  });

  const PROD = 'https://ims.example/ims/profile/v1', STAGE = 'https://ims-stage.example/ims/profile/v1';
  const issued = (end, as, name = `t${serial += 1}`) => `h.${Buffer.from(JSON.stringify({ created_at: String(end - 3600e3), expires_in: String(3600e3), as })).toString('base64url')}.${name}`;
  // an IMS per address that knows only its own tokens ({ [url]: { [token]: profile } }); the list of [address, token] it was asked
  const imsAt = (known) => { const asked = []; globalThis.fetch = async (url, init) => { const t = String(init?.headers?.authorization || '').replace(/^Bearer /, ''); asked.push([String(url), t]);
    const p = known[String(url)]?.[t]; return p ? Response.json(p) : new Response('', { status: 401 }); }; return asked; };
  test('a profileUrl function is called with the token and the address it answers is the only one asked', async () => {
    const now = 1760000000000; const t = issued(now + 20 * 60e3, 'ims-na1-stg1'); const asked = imsAt({ [STAGE]: { [t]: profile } }); const given = [];
    const u = await forwardedAuth({ clock: () => now, profileUrl: (...args) => { given.push(args); return STAGE; } }).user(makeCtx(), { bearer: t });
    assert.deepEqual(given, [[t]]); assert.deepEqual(asked, [[STAGE, t]]);
    assert.deepEqual(u, { email: 'user@example.com', name: 'Example User', first: 'Example', userId: 'u1', token: t, via: 'forwarded', exp: now + 20 * 60e3 });
  });
  test('a { url, realm } answer is asked at its url, the person and auth/me carry the realm, and { url } alone gives none', async () => {
    const now = 1760000000000; const end = now + 20 * 60e3;
    for (const [answer, realm] of [[{ url: STAGE, realm: 'stage' }, 'stage'], [{ url: STAGE, realm: 'ims-na1-stg1' }, 'ims-na1-stg1'], [{ url: STAGE, realm: 'a0-'.repeat(10) + 'z9' }, 'a0-'.repeat(10) + 'z9'], [{ url: STAGE }, null]]) {
      const t = token(end); const asked = imsAt({ [STAGE]: { [t]: profile } }); const auth = forwardedAuth({ clock: () => now, profileUrl: () => answer }); const also = realm ? { realm } : {};
      assert.deepEqual(await auth.user(makeCtx(), { bearer: t }), { email: 'user@example.com', name: 'Example User', first: 'Example', userId: 'u1', token: t, via: 'forwarded', exp: end, ...also }, String(realm));
      const me = await ask(createHandler({ auth }), makeCtx(), 'auth/me', { bearer: t });
      assert.deepEqual(me.body, { name: 'Example User', first: 'Example', email: 'user@example.com', exp: end, ...also }, String(realm)); assert.deepEqual(asked, [[STAGE, t]], String(realm));
    }
  });
  test('a profileUrl function that answers null or undefined refuses the token with the message and asks no IMS', async () => {
    const now = 1760000000000;
    for (const answer of [null, undefined]) { const t = token(now + 20 * 60e3); const asked = imsAt({ [STAGE]: { [t]: profile } }); let given = 0;
      const auth = forwardedAuth({ clock: () => now, message: 'Sign in here.', profileUrl: () => { given += 1; return answer; } });
      assert.deepEqual(await auth.user(makeCtx(), { bearer: t }), { error: 'Sign in here.', status: 401 }, String(answer));
      assert.deepEqual(await ask(createHandler({ auth }), makeCtx(), 'auth/me', { bearer: t }), { status: 401, body: { error: 'Sign in here.' } }, String(answer));
      assert.equal(given, 2, String(answer)); assert.deepEqual(asked, [], String(answer)); }
  });
  test('a profileUrl function that throws or answers another shape is a sign-in that could not be checked, asks no IMS and is asked again', async () => {
    const now = 1760000000000;
    for (const [what, bad] of [['a throw', () => { throw new Error('no table'); }], ['an empty string', () => ''], ['a number', () => 17], ['false', () => false], ['true', () => true],
      ['an array', () => [STAGE]], ['a promise', () => Promise.resolve(STAGE)], ['a function', () => () => STAGE], ['no url', () => ({ realm: 'stage' })], ['an empty url', () => ({ url: '', realm: 'stage' })],
      ['a url that is no string', () => ({ url: new URL(STAGE) })], ['a url that throws', () => ({ get url() { throw new Error('x'); } })], ['an empty realm', () => ({ url: STAGE, realm: '' })],
      ['a null realm', () => ({ url: STAGE, realm: null })], ['a number realm', () => ({ url: STAGE, realm: 7 })], ['a capital in the realm', () => ({ url: STAGE, realm: 'Stage' })],
      ['a realm of 33 characters', () => ({ url: STAGE, realm: 'a'.repeat(33) })], ['a space in the realm', () => ({ url: STAGE, realm: 'st age' })], ['a realm ending in a new line', () => ({ url: STAGE, realm: 'stage\n' })]]) {
      const t = token(now + 20 * 60e3); const asked = imsAt({ [STAGE]: { [t]: profile } }); let given = 0;
      const auth = forwardedAuth({ clock: () => now, profileUrl: (x) => { given += 1; return given === 1 ? bad(x) : STAGE; } });
      assert.deepEqual(await auth.user(makeCtx(), { bearer: t }), { error: 'Could not check your sign-in: try again.', status: 503 }, what); assert.deepEqual(asked, [], what);
      assert.equal((await auth.user(makeCtx(), { bearer: t })).email, 'user@example.com', what); assert.equal(given, 2, what); assert.deepEqual(asked, [[STAGE, t]], what);
    }
  });
  test('a profileUrl function whose promise rejects is a sign-in that could not be checked: the rejection is caught, no IMS is asked, nothing is remembered', async () => {
    const now = 1760000000000; const unhandled = []; const note = (e) => unhandled.push(e); process.on('unhandledRejection', note);
    try {
      for (const [what, bad] of [['a rejected promise', () => Promise.reject(new Error('no table'))], ['an async function that throws', async () => { throw new Error('no table'); }]]) {
        const t = token(now + 20 * 60e3); const asked = imsAt({ [STAGE]: { [t]: profile } }); let given = 0;
        const auth = forwardedAuth({ clock: () => now, profileUrl: (x) => { given += 1; return given === 1 ? bad(x) : STAGE; } });
        assert.deepEqual(await auth.user(makeCtx(), { bearer: t }), { error: 'Could not check your sign-in: try again.', status: 503 }, what); assert.deepEqual(asked, [], what);
        await new Promise((ok) => { setImmediate(ok); }); // (a rejection nobody handles is told once this turn is over)
        assert.equal((await auth.user(makeCtx(), { bearer: t })).email, 'user@example.com', what); assert.equal(given, 2, what); assert.deepEqual(asked, [[STAGE, t]], what);
      }
      assert.deepEqual(unhandled, [], 'no unhandled rejection');
    } finally { process.off('unhandledRejection', note); }
  });
  test('a remembered token keeps the realm it was checked with when the profileUrl function answers another, and takes the new one once its memory is over', async () => {
    let now = 1760000000000; const t = token(now + 60 * 60e3); const asked = imsAt({ [STAGE]: { [t]: profile }, [PROD]: { [t]: profile } }); let answer = { url: STAGE, realm: 'stage' }; let given = 0;
    const auth = forwardedAuth({ clock: () => now, profileUrl: () => { given += 1; return answer; } }); const h = createHandler({ auth });
    const realm = async () => [(await auth.user(makeCtx(), { bearer: t })).realm, (await ask(h, makeCtx(), 'auth/me', { bearer: t })).body.realm];
    assert.deepEqual(await realm(), ['stage', 'stage']); answer = { url: PROD, realm: 'production' };
    now += 5 * 60e3 - 1; assert.deepEqual(await realm(), ['stage', 'stage'], 'remembered: the realm it was checked with'); assert.equal(given, 1); assert.deepEqual(asked, [[STAGE, t]]);
    now += 1; assert.deepEqual(await realm(), ['production', 'production'], 'the memory is over: checked again, where the function now says'); assert.equal(given, 2); assert.deepEqual(asked, [[STAGE, t], [PROD, t]]);
  });
  test('tokens of two environments are each checked at their own IMS and remembered apart with their realm; the token\'s as only chooses whom to ask', async () => {
    const now = 1760000000000; const end = now + 20 * 60e3; const a = issued(end, 'ims-na1'), b = issued(end, 'ims-na1-stg1'), claims = issued(end, 'ims-na1'), elsewhere = issued(end, 'ims-elsewhere');
    const places = new Map([['ims-na1', { url: PROD, realm: 'production' }], ['ims-na1-stg1', { url: STAGE, realm: 'stage' }]]); let given = 0;
    const asked = imsAt({ [PROD]: { [a]: { ...profile, userId: 'u-production' } }, [STAGE]: { [b]: { ...profile, userId: 'u-stage' }, [claims]: profile } });
    const auth = forwardedAuth({ clock: () => now, profileUrl: (t) => { given += 1; return places.get(tokenIssuer(t)); } });
    for (let round = 0; round < 2; round += 1) { const ua = await auth.user(makeCtx(), { bearer: a }), ub = await auth.user(makeCtx(), { bearer: b });
      assert.equal(ua.email, ub.email); assert.deepEqual([ua.realm, ua.userId], ['production', 'u-production']); assert.deepEqual([ub.realm, ub.userId], ['stage', 'u-stage']); }
    for (const t of [claims, elsewhere, 'opaque-token']) assert.deepEqual(await auth.user(makeCtx(), { bearer: t }), { error: 'Sign in to use Stardust.', status: 401 });
    assert.equal(given, 5); assert.deepEqual(asked, [[PROD, a], [STAGE, b], [PROD, claims]]);
  });
  test('calls at once for one token share one lookup and one answer of the profileUrl function', async () => {
    const now = 1760000000000; const t = token(now + 20 * 60e3); let release; const held = new Promise((ok) => { release = ok; }); const calls = fakeIMS(async () => held); let given = 0;
    const auth = forwardedAuth({ clock: () => now, profileUrl: () => { given += 1; return { url: STAGE, realm: 'stage' }; } });
    const people = Array.from({ length: 5 }, () => auth.user(makeCtx(), { bearer: t })); release({ body: profile });
    const found = await Promise.all(people); assert.equal(given, 1); assert.equal(calls.get(t), 1); assert.deepEqual(found.map((u) => u.realm), Array(5).fill('stage'));
  });
  test('one email address and user id at two environments, one named by its realm, are two people to what the core keeps; the realm\'s person ends no session of the sign-in', async () => {
    const now = 1760000000000; const end = now + 20 * 60e3; const prod = issued(end, 'ims-na1'), stage = issued(end, 'ims-na1-stg1'); imsAt({ [PROD]: { [prod]: profile }, [STAGE]: { [stage]: profile } });
    const places = new Map([['ims-na1', PROD], ['ims-na1-stg1', { url: STAGE, realm: 'stage' }]]); const sid = `authsess:as_${'cd'.repeat(24)}`;
    const h = createHandler({ auth: forwardedAuth({ clock: () => now, profileUrl: (t) => places.get(tokenIssuer(t)), otherwise: imsAuth({ signIn: 'https://signin.example' }) }) });
    const ctx = { ...makeCtx({ seed: { [sid]: { email: 'user@example.com', name: 'Example User', first: 'Example', userId: 'u1', exp: end } }, clock: () => now }), db: nodeDb(':memory:') };
    const owner = async (t) => (await ask(h, ctx, 'memory/mine', { bearer: t })).body.owner; assert.deepEqual([await owner(prod), await owner(stage)], ['p:u1', 'p:realm:stage:u1']);
    const forget = async (t) => (await ask(h, ctx, 'memory/forget', { bearer: t, body: { url: URL_ATTEND, all: true } })).body.removed.sessions;
    assert.equal(await forget(stage), 0); assert.ok(await ctx.store.get(sid), 'the session is of the person without a realm');
    assert.equal(await forget(prod), 1); assert.equal(await ctx.store.get(sid), null);
  });
});

describe('forwardedAuth with imsAuth through each host', () => {
  const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  let serial = 0; const token = (name) => `${b64({ alg: 'none' })}.${b64({ created_at: String(Date.now() - 1000), expires_in: String(3600e3), n: serial += 1 })}.${name}`;
  const sessionToken = token('session'), forwardedToken = token('forwarded'), refusedToken = token('refused'), down = token('down');
  const profiles = {
    [sessionToken]: { email: 'session@example.com', displayName: 'Session Example', first_name: 'Session', userId: 'u-session' },
    [forwardedToken]: { email: 'forwarded@example.com', displayName: 'Forwarded Example', first_name: 'Forwarded', userId: 'u-forwarded' },
  };
  let imsCalls; const fakeIMS = () => { imsCalls = []; globalThis.fetch = async (_url, init) => { const t = String(init?.headers?.authorization || '').replace(/^Bearer /, ''); imsCalls.push(t);
    if (t === down) throw new Error('down'); if (t === refusedToken) return new Response('', { status: 401 });
    return profiles[t] ? Response.json(profiles[t]) : new Response('', { status: 401 }); }; };
  const auth = () => forwardedAuth({ otherwise: imsAuth({ signIn: 'https://signin.example' }) });
  const modules = [{ name: 'who', features: [], route: ({ route, user, ok }) => (['who', 'events'].includes(route) ? ok({ email: user.email, via: user.via }) : null) }];
  const body = JSON.stringify({ url: URL_ATTEND, selector: 'h1' });
  const sid = `as_${'ab'.repeat(24)}`; const session = { token: sessionToken, email: 'session@example.com', name: 'Session Example',
    first: 'Session', userId: 'u-session', exp: Date.now() + 3600e3 };
  const direct = (h, ctx, route, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, selector: 'h1' }, query: {}, ...extra }, ctx);

  test('auth/me without a session or forwarded token stays signed out without asking IMS', async () => {
    fakeIMS(); const h = createHandler({ auth: auth() });
    const r = await direct(h, makeCtx(), 'auth/me');
    assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'signed out' }); assert.deepEqual(imsCalls, []);
  });

  test('forwarded logout asks no IMS and ends no session', async () => {
    fakeIMS(); const ctx = makeCtx({ seed: { [`authsess:${sid}`]: session } }); const h = createHandler({ auth: forwardedAuth({ otherwise: imsAuth({ signIn: 'https://signin.example', streams: ['events'] }) }), modules });
    const logout = await direct(h, ctx, 'auth/logout', { bearer: forwardedToken, sessionId: sid });
    assert.deepEqual(logout, { status: 200, body: { ok: true } }); assert.deepEqual(imsCalls, []); assert.ok(await ctx.store.get(`authsess:${sid}`)); assert.deepEqual(ctx.store.puts, []);
  });

  test('a refused forwarded stream token never becomes the session named by sls', async () => {
    fakeIMS(); const ctx = makeCtx({ seed: { [`authsess:${sid}`]: session } }); const h = createHandler({ auth: forwardedAuth({ otherwise: imsAuth({ signIn: 'https://signin.example', streams: ['events'] }) }), modules });
    const read = []; const get = ctx.store.get; ctx.store.get = async (key) => { read.push(key); return get(key); };
    const refused = await direct(h, ctx, 'events', { bearer: refusedToken, query: { sls: sid } });
    assert.equal(refused.status, 401); assert.equal(read.includes(`authsess:${sid}`), false); assert.equal(ctx.user, undefined);
  });

  test('Node: the forwarded person and failures win beside a live session, and logout leaves the session alive', async () => {
    fakeIMS(); const dir = await tempDir('sd-forwarded-e2e-'); const server = await startServer({ auth: auth(), modules, forwarded: true,
      env: { PORT: '0', SL_STATE: dir, [FORWARD]: SECRET }, llm: null, log: false }); const port = server.address().port;
    const ask = (route, { authorization, session, sent = body } = {}) => nodeRequest(port, { method: 'POST', route,
      headers: { 'content-type': 'application/json', ...(authorization != null ? { authorization, 'x-sl-forwarded': SECRET } : {}), ...(session ? { 'x-sl-session': session } : {}) }, body: sent });
    try {
      const signed = await ask('auth/session', { sent: JSON.stringify({ token: sessionToken }) }); const sid = signed.body.session; assert.match(sid, /^as_[a-f0-9]{48}$/);
      assert.deepEqual((await ask('who', { session: sid })).body, { email: 'session@example.com', via: 'session' });
      assert.deepEqual((await ask('who', { authorization: `Bearer ${forwardedToken}`, session: sid })).body, { email: 'forwarded@example.com', via: 'forwarded' });
      assert.equal((await ask('auth/me', { authorization: `Bearer ${forwardedToken}`, session: sid })).body.email, 'forwarded@example.com');
      assert.equal((await ask('who', { authorization: `Bearer ${refusedToken}`, session: sid })).status, 401);
      assert.equal((await ask('auth/me', { authorization: `Bearer ${refusedToken}`, session: sid })).status, 401);
      assert.equal((await ask('who', { authorization: `Bearer ${down}`, session: sid })).status, 503);
      assert.equal((await ask('auth/me', { authorization: `Bearer ${down}`, session: sid })).status, 503);
      assert.deepEqual((await ask('auth/logout', { authorization: `Bearer ${forwardedToken}`, session: sid })).body, { ok: true });
      assert.equal((await ask('auth/me', { session: sid })).body.email, 'session@example.com');
    } finally { await close(server); }
  });

  test('Worker: the forwarded person and failures win beside a live session, and logout leaves the session alive', async () => {
    fakeIMS(); const state = kv(), env = forwardedEnv(state), jobs = []; const worker = makeWorker({ auth: auth(), modules, forwarded: true });
    const ask = (route, { authorization, session, sent = body } = {}) => worker.fetch(new Request(`https://worker.example/api/${route}`, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(authorization != null ? { authorization, 'x-sl-forwarded': SECRET } : {}), ...(session ? { 'x-sl-session': session } : {}) }, body: sent }), env, { waitUntil: (p) => jobs.push(p) });
    const signed = await ask('auth/session', { sent: JSON.stringify({ token: sessionToken }) }); const sid = (await signed.json()).session; assert.match(sid, /^as_[a-f0-9]{48}$/);
    assert.deepEqual(await (await ask('who', { session: sid })).json(), { email: 'session@example.com', via: 'session' });
    assert.deepEqual(await (await ask('who', { authorization: `Bearer ${forwardedToken}`, session: sid })).json(), { email: 'forwarded@example.com', via: 'forwarded' });
    assert.equal((await (await ask('auth/me', { authorization: `Bearer ${forwardedToken}`, session: sid })).json()).email, 'forwarded@example.com');
    assert.equal((await ask('who', { authorization: `Bearer ${refusedToken}`, session: sid })).status, 401);
    assert.equal((await ask('auth/me', { authorization: `Bearer ${refusedToken}`, session: sid })).status, 401);
    assert.equal((await ask('who', { authorization: `Bearer ${down}`, session: sid })).status, 503);
    assert.equal((await ask('auth/me', { authorization: `Bearer ${down}`, session: sid })).status, 503);
    assert.deepEqual(await (await ask('auth/logout', { authorization: `Bearer ${forwardedToken}`, session: sid })).json(), { ok: true });
    assert.equal((await (await ask('auth/me', { session: sid })).json()).email, 'session@example.com');
    await Promise.all(jobs);
  });

  test('Worker: two calls share one IMS lookup handed to the execution context once', async () => {
    let answer; const held = new Promise((ok) => { answer = ok; }); let lookups = 0;
    globalThis.fetch = async () => { lookups += 1; return held; }; const jobs = []; let users = 0, bothStarted;
    const both = new Promise((ok) => { bothStarted = ok; }); const base = forwardedAuth();
    const observed = { ...base, async user(...args) { users += 1; if (users === 2) bothStarted(); return base.user(...args); } };
    const worker = makeWorker({ auth: observed, modules, forwarded: true });
    const request = () => new Request('https://worker.example/api/who', { method: 'POST',
      headers: { authorization: `Bearer ${forwardedToken}`, 'x-sl-forwarded': SECRET, 'content-type': 'application/json' }, body: '{}' });
    const responses = [worker.fetch(request(), forwardedEnv(), { waitUntil: (p) => jobs.push(p) }), worker.fetch(request(), forwardedEnv(), { waitUntil: (p) => jobs.push(p) })];
    await both; assert.equal(users, 2); assert.equal(lookups, 1); assert.equal(jobs.length, 3, 'the lookup once, and each of the two answers'); answer(Response.json(profiles[forwardedToken]));
    const replies = await Promise.all(responses); assert.deepEqual(replies.map((r) => r.status), [200, 200]); await Promise.all(jobs);
    assert.deepEqual(await Promise.all(replies.map((r) => r.json())), [{ email: 'forwarded@example.com', via: 'forwarded' }, { email: 'forwarded@example.com', via: 'forwarded' }]);
    assert.equal(users, 2); assert.equal(lookups, 1); assert.equal(jobs.length, 3);
  });
});

test('bearerOf accepts spaces after the token', () => {
  assert.equal(bearerOf('Bearer token  '), 'token');
});

test('tokenIssuer reads the environment a token names, only as a short plain name, and null for anything else', () => {
  const t = (payload) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
  for (const [payload, issuer] of [[{ as: 'ims-na1', created_at: '1', expires_in: '2' }, 'ims-na1'], [{ as: 'ims-na1-stg1' }, 'ims-na1-stg1'], [{ as: 'A.b_c-9' }, 'A.b_c-9'], [{ as: 'x'.repeat(64) }, 'x'.repeat(64)],
    [{}, null], [{ as: '' }, null], [{ as: 'x'.repeat(65) }, null], [{ as: 17 }, null], [{ as: true }, null], [{ as: null }, null], [{ as: ['ims-na1'] }, null], [{ as: { name: 'ims-na1' } }, null],
    [{ as: 'https://ims.example' }, null], [{ as: 'ims-na1/../x' }, null], [{ as: 'ims na1' }, null], [{ as: 'ims-na1\n' }, null], [null, null], ['ims-na1', null], [['ims-na1'], null]]) {
    assert.equal(tokenIssuer(t(payload)), issuer, JSON.stringify(payload));
  }
  for (const notToken of ['opaque-token', '', 'h..s', `h.${Buffer.from('not json').toString('base64url')}.s`, 'h.%%%.s', undefined, null, 17]) assert.equal(tokenIssuer(notToken), null, String(notToken));
});

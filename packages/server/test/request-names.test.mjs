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
// What a request names (its page as `url`, its space, its board) is named once and is text: every host makes the query the same way
// (query.mjs), and the handler holds the body and the address to one reading before any route runs.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { mkdtemp, rm } from 'node:fs/promises';
import { createHandler } from '../src/handlers.mjs';
import { startServer } from '../../node/server.mjs';
import { makeWorker } from '../../worker/src/index.mjs';
import { makeCtx, memStore, URL_ATTEND, PID } from './helpers.mjs';

const PAGE = URL_ATTEND, ELSE = 'https://main--other--example.aem.page/attend';
const twice = (name, a, b) => `${name}=${encodeURIComponent(a)}&${name}=${encodeURIComponent(b)}`;
// a handler that answers with what the host handed it
const calls = []; const echo = () => async (req) => { calls.push(req.route); return { status: 200, body: { query: req.query, body: req.body } }; };

// the two hosts, asked the same way: (method, path and query, body) → { status, body }
const dirs = []; const servers = []; after(async () => { for (const s of servers) await new Promise((ok) => s.close(ok)); for (const d of dirs) await rm(d, { recursive: true, force: true }); });
const kv = () => { const s = memStore(); return { get: async (k) => s.get(k), put: async (k, v) => s.put(k, JSON.parse(v)) }; };
const hosts = {
  'a Worker': async () => { const worker = makeWorker({ wrap: echo });
    return async (method, at, body) => { const r = await worker.fetch(new Request(`https://worker.example/api/${at}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }),
      { SL_STATE: kv(), ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } }, { waitUntil: () => {} }); return { status: r.status, body: await r.json() }; }; },
  'a Node host': async () => { const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-names-')); dirs.push(dir); const server = await startServer({ wrap: echo, env: { PORT: '0', SL_STATE: dir }, llm: null, log: false }); servers.push(server);
    return (method, at, body) => new Promise((ok, no) => { const text = body ? JSON.stringify(body) : '';
      const q = http.request({ host: '127.0.0.1', port: server.address().port, method, path: `/api/${at}`, headers: body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } : {} }, (res) => { let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => ok({ status: res.statusCode, body: JSON.parse(s) })); });
      q.on('error', no); q.end(text); }); },
};

for (const [name, make] of Object.entries(hosts)) describe(`what a request's address names, on ${name}`, () => {
  test('an address that names the page twice is refused before the handler runs, whatever the order', async () => { const ask = await make();
    for (const at of [`threads?${twice('url', PAGE, ELSE)}`, `threads?${twice('url', ELSE, PAGE)}`, `threads?${twice('url', PAGE, PAGE)}`, `threads?url=${encodeURIComponent(PAGE)}&space=sp_one1&url=${encodeURIComponent(ELSE)}`]) {
      calls.length = 0; const r = await ask('GET', at); assert.equal(r.status, 400, at); assert.equal(typeof r.body.error, 'string'); assert.deepEqual(calls, [], 'the handler was not asked'); }
    calls.length = 0; const posted = await ask('POST', `threads?${twice('url', PAGE, ELSE)}`, { text: 'hi' }); assert.equal(posted.status, 400); assert.deepEqual(calls, []); });
  test('a space or a board named twice is refused the same way', async () => { const ask = await make();
    for (const at of [`threads?${twice('space', 'sp_one1', 'sp_two2')}`, `board?${twice('board', 'bd_one1', 'bd_two2')}`]) { calls.length = 0; const r = await ask('GET', at); assert.equal(r.status, 400, at); assert.deepEqual(calls, []); } });
  test('an ordinary request is handed on as before: each name once in the address of a GET, in the body of a POST', async () => { const ask = await make();
    const got = await ask('GET', `threads?url=${encodeURIComponent(PAGE)}&space=sp_one1&sess=s_1&board=bd_one1`); assert.equal(got.status, 200);
    assert.deepEqual(got.body.query, { url: PAGE, space: 'sp_one1', sess: 's_1', board: 'bd_one1' });
    const posted = await ask('POST', 'reply', { url: PAGE, space: 'sp_one1', board: 'bd_one1', text: 'hi' }); assert.equal(posted.status, 200);
    assert.deepEqual(posted.body, { query: {}, body: { url: PAGE, space: 'sp_one1', board: 'bd_one1', text: 'hi' } }); });
  test('any other name given twice keeps its last value', async () => { const ask = await make();
    const r = await ask('GET', `threads?url=${encodeURIComponent(PAGE)}&since=1&since=2`); assert.equal(r.status, 200); assert.deepEqual(r.body.query, { url: PAGE, since: '2' }); });
});

describe('what a request names, as the handler reads it', () => {
  const handle = createHandler(); const ask = (method, route, body, query = {}) => handle({ method, route, body, query }, makeCtx());
  test('a page in the body and another in the address is refused', async () => {
    const r = await ask('POST', 'identify', { url: PAGE }, { url: ELSE }); assert.equal(r.status, 400); assert.equal(typeof r.body.error, 'string');
    assert.equal((await ask('POST', 'identify', { url: ELSE }, { url: PAGE })).status, 400);
    assert.equal((await ask('POST', 'identify', { url: PAGE, space: 'sp_one1' }, { space: 'sp_two2' })).status, 400, 'a space');
    assert.equal((await ask('POST', 'identify', { url: PAGE, board: 'bd_one1' }, { board: 'bd_two2' })).status, 400, 'a board'); });
  test('a page, a space or a board that is not text is refused, in the body or the address', async () => {
    for (const url of [[ELSE], [PAGE, ELSE], { href: ELSE }, 42, true]) assert.equal((await ask('POST', 'identify', { url })).status, 400, `body url ${JSON.stringify(url)}`);
    assert.equal((await ask('GET', 'threads', {}, { url: [PAGE, ELSE] })).status, 400, 'a host that hands a list for a name given twice');
    assert.equal((await ask('POST', 'identify', { url: PAGE, space: ['sp_one1'] })).status, 400, 'space'); assert.equal((await ask('POST', 'identify', { url: PAGE, board: { id: 'bd_one1' } })).status, 400, 'board');
    assert.equal((await ask('GET', 'threads', {}, { url: PAGE, space: ['sp_one1'] })).status, 400, 'space in the address'); });
  test('an ordinary request is answered as before', async () => {
    const got = await ask('GET', 'threads', {}, { url: PAGE, space: 'sp_one1', sess: 's_1', board: 'bd_one1' }); assert.equal(got.status, 200); assert.ok(Array.isArray(got.body.threads));
    const posted = await ask('POST', 'identify', { url: PAGE, title: 'Attend', space: 'sp_one1', sess: 's_1', board: 'bd_one1' }); assert.equal(posted.status, 200); assert.equal(posted.body.page.id, PID);
    // the same page in both, or a name left empty in one of them, is one reading
    assert.equal((await ask('POST', 'identify', { url: PAGE }, { url: PAGE })).status, 200); const half = await ask('POST', 'identify', { url: null, space: '' }, { url: PAGE, space: 'sp_one1' }); assert.equal(half.status, 200); assert.equal(half.body.page.id, PID);
    assert.equal((await ask('GET', 'models', {}, {})).status, 200, 'a request that names nothing'); });
});

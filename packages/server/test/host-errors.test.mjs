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
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http'; import net from 'node:net'; import { spawn } from 'node:child_process'; import { once } from 'node:events';
import os from 'node:os'; import path from 'node:path'; import { readFile, mkdtemp, rm } from 'node:fs/promises';

const HOST = new URL('../../node/server.mjs', import.meta.url).href;
const CHILD = `
import { startServer } from ${JSON.stringify(HOST)};
import fs from 'node:fs'; import path from 'node:path'; import { syncBuiltinESMExports } from 'node:module'; import { Readable } from 'node:stream'; import { writeFile } from 'node:fs/promises';
const mode = process.argv[1] || ''; const dir = process.argv[2];
const opts = { env: { PORT: '0', SL_STATE: dir }, llm: null, log: false };
if (mode === 'route') opts.routes = async (req) => { if (req.url !== '/') throw new Error('route-private-value'); return false; };
if (mode === 'handler') opts.wrap = () => async () => { throw new Error('handler-private-value'); };
if (mode === 'extras') opts.requestExtras = async () => { throw new Error('extras-private-value'); };
if (mode === 'started') opts.routes = async (req, res) => { if (req.url !== '/started') return false; res.writeHead(200, { 'content-type': 'text/plain' }); res.write('part'); throw new Error('started-private-value'); };
if (mode === 'ended') { const whole = Buffer.alloc(8 * 1024 * 1024, 'x');
  opts.routes = async (req, res) => { if (req.url !== '/ended') return false; res.writeHead(200, { 'content-type': 'text/plain', 'content-length': whole.length }); res.end(whole); throw new Error('ended-private-value'); }; }
if (mode === 'unprintable') { const value = { [Symbol.for('nodejs.util.inspect.custom')]() { throw new Error('inspector-private-value'); } };
  opts.routes = async (req) => { if (req.url !== '/unprintable') return false; throw value; }; }
if (mode === 'response') opts.routes = async (req, res, url, tools) => { if (req.url !== '/response') return false; return tools.toResponse(res, { status: 200, headers: new Headers({ 'content-type': 'text/plain' }), arrayBuffer: async () => { throw new Error('response-private-value'); } }); };
if (mode === 'stream') opts.wrap = () => async () => ({ stream: (async function* () { yield { type: 'part' }; throw new Error('stream-private-value'); })() });
if (mode === 'steady-stream') opts.wrap = () => async () => ({ stream: (async function* () { yield { type: 'part' }; await new Promise((ok) => setTimeout(ok, 50)); yield { type: 'end' }; console.log('STREAM DONE'); })() });
if (mode === 'file-error' || mode === 'file-close') { const file = path.join(dir, 'file'); await writeFile(file, Buffer.alloc(256 * 1024, 'x')); const createReadStream = fs.createReadStream;
  fs.createReadStream = (name, ...args) => { if (name !== file) return createReadStream(name, ...args);
    if (mode === 'file-error') return new Readable({ read() { this.destroy(new Error('file-private-sentence')); } });
    const stream = createReadStream(name, ...args); stream.once('data', () => stream.destroy()); return stream; };
  syncBuiltinESMExports();
  opts.routes = async (req, res, url, tools) => { if (req.url !== '/file') return false; await tools.sendFile(req, res, file); return true; }; }
if (mode === 'download') { const file = path.join(dir, 'download'); await writeFile(file, Buffer.alloc(8 * 1024 * 1024, 'x'));
  opts.routes = async (req, res, url, tools) => { if (req.url !== '/download') return false; await tools.sendFile(req, res, file); console.log('DOWNLOAD DONE'); return true; }; }
if (mode === 'file-before-transfer') { const file = path.join(dir, 'file-before-transfer'); await writeFile(file, 'content');
  opts.routes = async (req, res, url, tools) => { if (req.url !== '/file-before-transfer') return false; console.log('FILE WAITING'); await new Promise((ok) => res.once('close', ok));
    try { await tools.sendFile(req, res, file); console.log('FILE ROUTE DONE'); return true; } finally { console.log('FILE SETTLED'); } }; }
const server = await startServer(opts); console.log('PORT ' + server.address().port);
process.on('SIGTERM', () => server.close(() => process.exit(0)));
`;

const start = async (t, mode = '') => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-host-'));
  const child = spawn(process.execPath, ['--input-type=module', '-e', CHILD, mode, dir], { stdio: ['ignore', 'pipe', 'pipe'] }); const exited = once(child, 'exit');
  let out = '', err = ''; child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8'); child.stdout.on('data', (s) => { out += s; }); child.stderr.on('data', (s) => { err += s; });
  t.after(async () => { if (child.exitCode === null) child.kill('SIGTERM'); const kill = setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 1000);
    try { await exited; } finally { clearTimeout(kill); await rm(dir, { recursive: true, force: true }); } });
  const port = await new Promise((ok, no) => { const timer = setTimeout(() => no(new Error(`child did not listen: ${err}`)), 3000);
    const ready = () => { const m = out.match(/PORT (\d+)/); if (m) { clearTimeout(timer); child.stdout.off('data', ready); ok(Number(m[1])); } };
    child.stdout.on('data', ready); child.once('exit', (code) => { clearTimeout(timer); no(new Error(`child exited ${code}: ${err}`)); }); ready(); });
  return { child, port, output: () => out, errors: () => err };
};
const ask = (port, p = '/', method = 'GET', headers = {}, body = '') => new Promise((ok, no) => {
  const q = http.request({ host: '127.0.0.1', port, path: p, method, agent: false, headers: { connection: 'close', ...headers } }, (res) => { const a = [];
    res.on('data', (d) => a.push(d)); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(a) })); res.on('aborted', () => no(new Error('response aborted'))); res.on('error', no); });
  q.setTimeout(2000, () => q.destroy(new Error('request timed out'))); q.on('error', no); q.end(body);
});
const raw = (port, request) => new Promise((ok, no) => { let out = ''; const s = net.connect(port, '127.0.0.1', () => s.end(request));
  s.setEncoding('latin1'); s.setTimeout(2000, () => s.destroy(new Error('socket timed out'))); s.on('data', (d) => { out += d; }); s.on('error', no); s.on('end', () => ok(out)); });
const interrupted = (port, p) => new Promise((ok, no) => { let done = false; const finish = (result) => { if (!done) { done = true; ok(result); } };
  const q = http.request({ host: '127.0.0.1', port, path: p, agent: false }, (res) => { const a = []; res.on('data', (d) => a.push(d)); res.on('end', () => finish({ status: res.statusCode, body: Buffer.concat(a), interrupted: false }));
    res.on('aborted', () => finish({ status: res.statusCode, body: Buffer.concat(a), interrupted: true })); res.on('error', (e) => { if (e.code === 'ECONNRESET') finish({ status: res.statusCode, body: Buffer.concat(a), interrupted: true }); else no(e); }); });
  q.setTimeout(2000, () => q.destroy(new Error('request timed out'))); q.on('error', (e) => { if (e.code === 'ECONNRESET') finish({ status: null, body: Buffer.alloc(0), interrupted: true }); else no(e); }); q.end(); });
const rawBody = (s) => { const at = s.indexOf('\r\n\r\n'); if (at < 0) return ''; const head = s.slice(0, at).toLowerCase(), body = s.slice(at + 4); if (!head.includes('transfer-encoding: chunked')) return body;
  let out = '', atBody = 0; while (atBody < body.length) { const eol = body.indexOf('\r\n', atBody); const n = Number.parseInt(body.slice(atBody, eol), 16); if (!n) break; out += body.slice(eol + 2, eol + 2 + n); atBody = eol + 2 + n + 2; } return out; };
const logged = async (c, text) => { if (c.errors().includes(text)) return; await new Promise((ok, no) => { const timer = setTimeout(() => { c.child.stderr.off('data', saw); no(new Error(`not logged: ${c.errors()}`)); }, 2000);
  const saw = () => { if (c.errors().includes(text)) { clearTimeout(timer); c.child.stderr.off('data', saw); ok(); } }; c.child.stderr.on('data', saw); }); };
const completed = async (c, text) => { if (c.output().includes(text)) return; await new Promise((ok, no) => { const timer = setTimeout(() => { c.child.stdout.off('data', saw); no(new Error(`not completed: ${c.output()}${c.errors()}`)); }, 2000);
  const saw = () => { if (c.output().includes(text)) { clearTimeout(timer); c.child.stdout.off('data', saw); ok(); } }; c.child.stdout.on('data', saw); }); };
const occurrences = (s, part) => s.split(part).length - 1;

describe('the Node host contains request failures', () => {
  for (const p of ['/%ZZ', '/%', '/%E0%A4%A']) test(`${p} is refused and the process keeps answering`, async (t) => {
    const c = await start(t, 'route'); const r = await ask(c.port, p); assert.equal(r.status, 400); assert.equal(r.body.toString(), '{"error":"Bad request."}');
    assert.equal((await ask(c.port)).status, 200); assert.equal(c.errors(), '');
  });
  test('a target which URL refuses is refused before a route runs', async (t) => {
    const c = await start(t, 'route'); const r = await raw(c.port, 'GET // HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
    assert.match(r, /^HTTP\/1\.1 400 /); assert.equal(rawBody(r), '{"error":"Bad request."}'); assert.equal((await ask(c.port)).status, 200); assert.equal(c.errors(), '');
  });
  test('a route rejection is a fixed 500 and is logged once', async (t) => {
    const c = await start(t, 'route'); const r = await ask(c.port, '/throws'); assert.equal(r.status, 500); assert.equal(r.body.toString(), '{"error":"Internal server error."}');
    assert.doesNotMatch(r.body.toString(), /route-private-value/); assert.equal((await ask(c.port)).status, 200); await logged(c, 'route-private-value'); assert.equal(occurrences(c.errors(), 'route-private-value'), 1);
  });
  test('a handler rejection keeps the API 500 and is logged once', async (t) => {
    const c = await start(t, 'handler'); const r = await ask(c.port, '/api/anything'); assert.equal(r.status, 500); assert.equal(r.body.toString(), '{"error":"handler-private-value"}');
    assert.equal((await ask(c.port)).status, 200); await logged(c, '[api] /api/anything'); assert.equal(occurrences(c.errors(), 'handler-private-value'), 1); assert.equal(occurrences(c.errors(), '[request]'), 0);
  });
  test('request extras rejection keeps the API 500 and is logged once', async (t) => {
    const c = await start(t, 'extras'); const r = await ask(c.port, '/api/anything'); assert.equal(r.status, 500); assert.equal(r.body.toString(), '{"error":"extras-private-value"}');
    assert.equal((await ask(c.port)).status, 200); await logged(c, '[api] /api/anything'); assert.equal(occurrences(c.errors(), 'extras-private-value'), 1); assert.equal(occurrences(c.errors(), '[request]'), 0);
  });
  test('a rejection after headers interrupts that answer instead of answering twice', async (t) => {
    const c = await start(t, 'started'); const r = await interrupted(c.port, '/started'); assert.ok([200, null].includes(r.status)); assert.equal(r.interrupted, true); assert.ok('part'.startsWith(r.body.toString()));
    assert.equal((await ask(c.port)).status, 200); await logged(c, 'started-private-value'); assert.equal(occurrences(c.errors(), 'started-private-value'), 1);
  });
  test('a rejection after an answer ended leaves the complete answer alone', async (t) => {
    const c = await start(t, 'ended'); const r = await ask(c.port, '/ended'); assert.equal(r.status, 200); assert.deepEqual(r.body, Buffer.alloc(8 * 1024 * 1024, 'x'));
    assert.equal((await ask(c.port)).status, 200); await logged(c, 'ended-private-value'); assert.equal(occurrences(c.errors(), 'ended-private-value'), 1);
  });
  test('a rejection that cannot be printed does not end the process', async (t) => {
    const c = await start(t, 'unprintable'); const r = await interrupted(c.port, '/unprintable'); assert.equal(r.interrupted, true);
    assert.equal((await ask(c.port)).status, 200); assert.equal(c.child.exitCode, null);
  });
  test('a response body rejection interrupts its started answer', async (t) => {
    const c = await start(t, 'response'); const r = await interrupted(c.port, '/response'); assert.equal(r.interrupted, true); assert.equal(r.body.length, 0);
    assert.equal((await ask(c.port)).status, 200); await logged(c, 'response-private-value'); assert.equal(occurrences(c.errors(), 'response-private-value'), 1);
  });
  test('a streaming rejection interrupts the stream and the process keeps answering', async (t) => {
    const c = await start(t, 'stream'); const r = await interrupted(c.port, '/api/anything'); assert.equal(r.interrupted, true); assert.ok('data: {"type":"part"}\n\n'.startsWith(r.body.toString()));
    assert.equal((await ask(c.port)).status, 200); await logged(c, 'stream-private-value'); assert.equal(occurrences(c.errors(), 'stream-private-value'), 1);
  });
  test('a client may close a streaming answer without stopping the process', async (t) => {
    const c = await start(t, 'steady-stream'); await new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: c.port, path: '/api/anything', agent: false }, (res) => {
        res.once('data', () => { res.destroy(); ok(); }); res.on('error', no); }); t.after(() => q.destroy()); q.setTimeout(2000, () => q.destroy(new Error('request timed out'))); q.on('error', no); q.end(); }); await completed(c, 'STREAM DONE');
    assert.equal((await ask(c.port)).status, 200); assert.equal(c.errors(), '');
  });
  test('an asynchronous file read failure interrupts its started answer and is logged once', async (t) => {
    const c = await start(t, 'file-error'); const r = await interrupted(c.port, '/file'); assert.equal(r.interrupted, true); assert.doesNotMatch(r.body.toString(), /file-private-sentence/);
    assert.equal((await ask(c.port)).status, 200); await logged(c, 'file-private-sentence'); assert.equal(occurrences(c.errors(), 'file-private-sentence'), 1); assert.equal(occurrences(c.errors(), '[request]'), 1);
  });
  test('a file stream that closes early interrupts its answer and is logged once', async (t) => {
    const c = await start(t, 'file-close'); const r = await interrupted(c.port, '/file'); assert.equal(r.interrupted, true);
    assert.equal((await ask(c.port)).status, 200); await logged(c, '[request]'); assert.equal(occurrences(c.errors(), '[request]'), 1);
  });
  test('a client may close a file download without logging a server error', async (t) => {
    const c = await start(t, 'download'); await new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: c.port, path: '/download', agent: false }, (res) => {
        res.once('data', () => { res.destroy(); ok(); }); res.on('error', no); }); t.after(() => q.destroy()); q.setTimeout(2000, () => q.destroy(new Error('request timed out'))); q.on('error', no); q.end(); }); await completed(c, 'DOWNLOAD DONE');
    assert.equal((await ask(c.port)).status, 200); assert.equal(c.errors(), '');
  });
  test('a client may close before a file transfer without logging a server error', async (t) => {
    const c = await start(t, 'file-before-transfer'); const socket = net.connect(c.port, '127.0.0.1'); let ownDestroy = false;
    t.after(() => { ownDestroy = true; socket.destroy(); }); socket.setTimeout(2000, () => socket.destroy(new Error('socket timed out')));
    const clientError = new Promise((_, no) => { socket.on('error', (e) => { if (!(ownDestroy && e.code === 'ECONNRESET')) no(e); }); });
    await Promise.race([clientError, (async () => { await once(socket, 'connect'); socket.write('GET /file-before-transfer HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n'); await completed(c, 'FILE WAITING');
      ownDestroy = true; socket.destroy(); await completed(c, 'FILE SETTLED'); assert.equal((await ask(c.port)).status, 200); assert.equal(c.errors(), ''); assert.match(c.output(), /FILE ROUTE DONE/); })()]);
  });
});

test('successful files, refusals and preflights keep their exact answers', async (t) => {
  const c = await start(t); const expectedDemo = await readFile(new URL('../../node/demo/index.html', import.meta.url)); const demo = await ask(c.port, '/demo'); const missing = await ask(c.port, '/missing'); const options = await ask(c.port, '/api/models', 'OPTIONS', { 'access-control-request-headers': 'authorization, x-test' });
  const stable = (h) => { const { date, ...rest } = h; assert.match(date, /GMT$/); return rest; };
  assert.equal(demo.status, 200); assert.deepEqual(stable(demo.headers), { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-length': String(expectedDemo.length), 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-sl-session', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-private-network': 'true', connection: 'close' });
  assert.deepEqual(demo.body, expectedDemo);
  assert.equal(missing.status, 404); assert.deepEqual(stable(missing.headers), { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-sl-session', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-private-network': 'true', connection: 'close', 'transfer-encoding': 'chunked' }); assert.equal(missing.body.toString(), 'not found');
  assert.equal(options.status, 204); assert.deepEqual(stable(options.headers), { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-test', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-private-network': 'true', connection: 'close' }); assert.equal(options.body.length, 0);
});

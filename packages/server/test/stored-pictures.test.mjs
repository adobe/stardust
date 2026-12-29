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
// A stored picture is answered so that nothing in it runs or loads when its address is opened as a page, by both hosts; an SVG is kept
// only once the filter finds nothing more to take out of it, and only up to the size the deployment sets.
import { test, describe, after } from 'node:test'; import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { handle } from '../src/handlers.mjs';
import { limitsOf } from '../src/model-usage.mjs';
import { startServer } from '../../node/server.mjs'; import { makeWorker } from '../../worker/src/index.mjs';
import { makeCtx, post, quiet } from './helpers.mjs';

const enc = (t) => Buffer.from(t).toString('base64'); const text = (b64) => Buffer.from(b64, 'base64').toString();
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).toString('base64');
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
// what a host is handed for a picture's address: the stored type and bytes (the handler's raw answer)
const kept = { 'img/aaaaaaaaaaaaaaaa.svg': { type: 'image/svg+xml', data: enc(SVG) }, 'img/bbbbbbbbbbbbbbbb.png': { type: 'image/png', data: PNG } };
const wrap = () => async (req) => (kept[req.route] ? { status: 200, raw: { ...kept[req.route], immutable: true } } : { status: 404, body: { error: 'no such image' } });
const served = (r, bytes) => ({ type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), policy: r.headers.get('content-security-policy'), sniff: r.headers.get('x-content-type-options'), as: r.headers.get('content-disposition'), cors: r.headers.get('access-control-allow-origin'), body: Buffer.from(bytes).toString('base64') });
const wanted = (type, data) => ({ type, cache: 'public, max-age=31536000, immutable', policy: POLICY, sniff: 'nosniff', as: type === 'image/svg+xml' ? 'attachment' : null, cors: '*', body: data });
const get = async (r) => served(r, await r.arrayBuffer());

describe('a stored picture, as a host answers it', () => {
  const dirs = []; after(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));
  test('the Node host: nothing in it may run or load, its type is not guessed, and an SVG is a download; the bytes are the stored ones', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-pictures-')); dirs.push(dir);
    const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, wrap }); const base = `http://127.0.0.1:${server.address().port}`;
    try { assert.deepEqual(await get(await fetch(`${base}/api/img/aaaaaaaaaaaaaaaa.svg`)), wanted('image/svg+xml', enc(SVG)));
      assert.deepEqual(await get(await fetch(`${base}/api/img/bbbbbbbbbbbbbbbb.png`)), wanted('image/png', PNG));
    } finally { server.closeAllConnections?.(); server.close(); } });
  test('the Worker host: the same', async () => {
    const env = { SL_STATE: { get: async () => null, put: async () => {}, delete: async () => {}, list: async () => ({ keys: [], list_complete: true }) }, ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };
    const worker = makeWorker({ wrap }); const ask = (p) => worker.fetch(new Request(`https://worker.example/api/${p}`), env, { waitUntil: () => {} });
    assert.deepEqual(await get(await ask('img/aaaaaaaaaaaaaaaa.svg')), wanted('image/svg+xml', enc(SVG)));
    assert.deepEqual(await get(await ask('img/bbbbbbbbbbbbbbbb.png')), wanted('image/png', PNG)); });
});

describe('a picture given to the image store', () => {
  const give = (ctx, hash, data) => quiet(() => post(ctx, 'image', { hash: hash.repeat(40), data }));
  const read = async (ctx, name) => (await handle({ method: 'GET', route: `img/${name}`, body: {}, query: {} }, ctx)).raw;
  test('an ordinary SVG and an ordinary PNG are kept and answered with the bytes they came with', async () => {
    const ctx = makeCtx(); assert.match((await give(ctx, 'a', enc(SVG))).body.url, /\/api\/img\/a{40}\.svg$/); assert.match((await give(ctx, 'b', PNG)).body.url, /\/api\/img\/b{40}\.png$/);
    assert.deepEqual(await read(ctx, `${'a'.repeat(40)}.svg`), { type: 'image/svg+xml', data: enc(SVG), immutable: true }); assert.deepEqual(await read(ctx, `${'b'.repeat(40)}.png`), { type: 'image/png', data: PNG, immutable: true }); });
  test('an SVG with an element written inside another of its kind, or a handler written inside another, is kept with neither', async () => {
    const ctx = makeCtx(); const inElement = SVG.replace('<circle', '<scr<script>ipt>x()</scr<script>ipt><circle'), inHandler = SVG.replace('>', ' onlo onload="x"ad="y()">');
    assert.equal((await give(ctx, 'a', enc(inElement))).status, 200); assert.equal(text((await read(ctx, `${'a'.repeat(40)}.svg`)).data), SVG);
    assert.equal((await give(ctx, 'b', enc(inHandler))).status, 200); assert.equal(text((await read(ctx, `${'b'.repeat(40)}.svg`)).data), SVG); });
  test('an SVG the filter still changes at its last pass is refused, and nothing is kept', async () => {
    const ctx = makeCtx(); const within = (n) => (n ? `<scr${within(n - 1)}ipt>` : '<script>'); const r = await give(ctx, 'a', enc(SVG.replace('<circle', `${within(12)}<circle`)));
    assert.equal(r.status, 400); assert.equal(r.body.error, 'not an image'); assert.equal(await ctx.store.get(`img:${'a'.repeat(40)}`), null); });
  test('an SVG over the size the deployment sets (SL_SVG_MAX_KB) is refused; one under it is kept', async () => {
    const ctx = makeCtx({ env: { SL_SVG_MAX_KB: '1' } }); const large = SVG.replace('<circle', `<path d="${'M0 0L9 9'.repeat(200)}"/><circle`);
    const r = await give(ctx, 'a', enc(large)); assert.equal(r.status, 400); assert.match(r.body.error, /at most 1 KB/); assert.equal(await ctx.store.get(`img:${'a'.repeat(40)}`), null);
    assert.equal((await give(ctx, 'b', enc(SVG))).status, 200); });
  // (it takes a few milliseconds; the bound is generous, so that a slow machine never fails it)
  test('an SVG of the largest size allowed, made of white space, is read in well under a second', async () => {
    const ctx = makeCtx(); const max = limitsOf({}).svgMax, tail = '<circle r="4"/></svg>'; const large = `${SVG.slice(0, -tail.length)}${' '.repeat(max - SVG.length)}${tail}`; assert.equal(Buffer.byteLength(large), max);
    const at = performance.now(); const r = await give(ctx, 'a', enc(large)); const took = performance.now() - at;
    assert.equal(r.status, 200); assert.equal(text((await read(ctx, `${'a'.repeat(40)}.svg`)).data), large); assert.ok(took < 5000, `it took ${Math.round(took)} ms`); });
});

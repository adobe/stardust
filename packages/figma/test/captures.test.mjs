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
// What the Figma plugin's own calls (no session) may keep: a picture only for a capture that exists, under a name the server makes from its
// content, within a size and so many for one capture; a capture's id, its time and its sizes; an edit's picture address; the self-test.
// And what such a call sends where a word is expected: a part of it that cannot be read as one is left out, or answered as not there.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readdir, readFile, writeFile } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { startServer } from '../../node/server.mjs';
import { createHandler } from '../../server/src/handlers.mjs';
import { makeCtx, URL_ATTEND } from '../../server/test/helpers.mjs';
import { figmaModule } from '../src/module.mjs';
import { figmaWorkerRoutes } from '../src/worker.mjs'; import { figmaNodeRoutes } from '../src/node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const png = (...more) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, ...more]);
const A = png(1), B = png(2), C = png(3); const b64 = (buf) => buf.toString('base64'); const nameOf = (buf) => createHash('sha256').update(buf).digest('hex');
const CAP = 'cabcdef01'; const OWN = 'ab'.repeat(20); // (OWN: the name the plugin gives a picture, Figma's own hash of it)
const part = { cap: CAP, url: URL_ATTEND, space: '', label: 'Hero', tree: { tag: 'div' }, map: {}, edits: {} };

const later = () => new Promise((done) => { setImmediate(done); });
// a Worker: its KV as a map; the capture is there when asked for
const worker = (env = {}, { capture = true } = {}) => { const m = new Map(capture ? [[`figma:${CAP}`, JSON.stringify(part)]] : []);
  const kv = { get: async (k, t) => { await later(); return m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null; }, put: async (k, v) => { await later(); m.set(k, v); } }; // (a read and a write each take a moment, as a store's do)
  const send = (body) => figmaWorkerRoutes(new Request('https://w.example/api/figma/image', { method: 'POST', body: JSON.stringify(body) }), { SL_STATE: kv, ...env }, {});
  return { m, send, read: (address) => figmaWorkerRoutes(new Request(address), { SL_STATE: kv, ...env }, {}), pictures: () => [...m.keys()].filter((k) => /^figma-img:[a-f0-9]+$/.test(k)) }; };
// the Node host: its state in a folder of its own; the capture is a file of its store
const node = async (env = {}, { capture = true } = {}) => { const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-figma-captures-'));
  if (capture) await writeFile(path.join(dir, `figma_${CAP}.json`), JSON.stringify(part));
  const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, routes: figmaNodeRoutes({ env }) }); const base = `http://127.0.0.1:${server.address().port}`;
  return { base, send: (body) => fetch(`${base}/api/figma/image`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    pictures: () => readdir(path.join(dir, 'figma-img')).catch(() => []), file: (n) => readFile(path.join(dir, 'figma-img', n)),
    end: async () => { server.closeAllConnections?.(); server.close(); await rm(dir, { recursive: true, force: true }); } }; };

test('on a Worker: a picture sent without the capture it is for is not kept; nor one for a capture that is not there', async () => {
  const w = worker(); const r = await w.send({ hash: OWN, data: b64(A) }); assert.equal(r.status, 400, JSON.stringify(await r.clone().json())); assert.equal((await r.json()).url, undefined);
  assert.equal((await w.send({ hash: OWN, data: b64(A), cap: 'cnotthere1' })).status, 404); assert.equal((await worker({}, { capture: false }).send({ hash: OWN, data: b64(A), cap: CAP })).status, 404);
  assert.deepEqual(w.pictures(), []); });
test('on Node: the same', async () => {
  const n = await node(); try { const r = await n.send({ hash: OWN, data: b64(A) }); assert.equal(r.status, 400); assert.equal((await r.json()).url, undefined);
    assert.equal((await n.send({ hash: OWN, data: b64(A), cap: 'cnotthere1' })).status, 404); assert.deepEqual(await n.pictures(), []); } finally { await n.end(); } });

test('on a Worker: a picture for a capture that exists is kept under a name made from its content; other content has another name, and nothing is written over', async () => {
  const w = worker(); const first = await w.send({ hash: OWN, data: b64(A), cap: CAP }); assert.equal(first.status, 200); const a = (await first.json()).url;
  assert.equal(a, `https://w.example/api/figma/img/${nameOf(A)}.png`);
  const second = await (await w.send({ hash: OWN, data: b64(B), cap: CAP })).json(); assert.equal(second.url, `https://w.example/api/figma/img/${nameOf(B)}.png`); // the same name from the plugin, other content
  assert.equal(Buffer.from(await (await w.read(a)).arrayBuffer()).equals(A), true); assert.equal(Buffer.from(await (await w.read(second.url)).arrayBuffer()).equals(B), true);
  assert.equal((await (await w.send({ hash: 'cd'.repeat(20), data: b64(A), cap: CAP })).json()).url, a); assert.equal(w.pictures().length, 2); }); // the same picture twice is one
test('on Node: the same', async () => {
  const n = await node(); try { const a = (await (await n.send({ hash: OWN, data: b64(A), cap: CAP })).json()).url; assert.match(a, new RegExp(`^http://localhost:\\d+/figma/img/${nameOf(A)}\\.png$`));
    const b = (await (await n.send({ hash: OWN, data: b64(B), cap: CAP })).json()).url; assert.match(b, new RegExp(`^http://localhost:\\d+/figma/img/${nameOf(B)}\\.png$`));
    assert.equal(Buffer.from(await (await fetch(`${n.base}/figma/img/${nameOf(A)}.png`)).arrayBuffer()).equals(A), true);
    assert.equal((await n.file(`${nameOf(A)}.png`)).equals(A), true); assert.equal((await n.file(`${nameOf(B)}.png`)).equals(B), true);
    assert.equal((await (await n.send({ hash: 'cd'.repeat(20), data: b64(A), cap: CAP })).json()).url, a); assert.deepEqual((await n.pictures()).sort(), [`${nameOf(A)}.png`, `${nameOf(B)}.png`].sort());
  } finally { await n.end(); } });

test('a picture over the size a deployment sets is not kept, on a Worker and on Node', async () => {
  const env = { SL_FIGMA_IMAGE_MAX_BYTES: '64' }; const big = png(...new Array(100).fill(7));
  const w = worker(env); assert.equal((await w.send({ hash: OWN, data: b64(big), cap: CAP })).status, 413); assert.deepEqual(w.pictures(), []); assert.equal((await w.send({ hash: OWN, data: b64(A), cap: CAP })).status, 200);
  const n = await node(env); try { assert.equal((await n.send({ hash: OWN, data: b64(big), cap: CAP })).status, 413); assert.deepEqual(await n.pictures(), []); assert.equal((await n.send({ hash: OWN, data: b64(A), cap: CAP })).status, 200); } finally { await n.end(); } });

test('a capture keeps so many pictures and no more, on a Worker and on Node; one it already has is still answered', async () => {
  const env = { SL_FIGMA_IMAGES_PER_CAPTURE: '2' }; const [ha, hb, hc] = ['1a', '2b', '3c'].map((x) => x.repeat(20)); // (the names the plugin gives them)
  const w = worker(env); const a = (await (await w.send({ hash: ha, data: b64(A), cap: CAP })).json()).url; assert.equal((await w.send({ hash: hb, data: b64(B), cap: CAP })).status, 200);
  assert.equal((await w.send({ hash: hc, data: b64(C), cap: CAP })).status, 429); assert.equal(w.pictures().length, 2); assert.equal((await (await w.send({ hash: ha, data: b64(A), cap: CAP })).json()).url, a);
  const n = await node(env); try { assert.equal((await n.send({ hash: ha, data: b64(A), cap: CAP })).status, 200); assert.equal((await n.send({ hash: hb, data: b64(B), cap: CAP })).status, 200);
    assert.equal((await n.send({ hash: hc, data: b64(C), cap: CAP })).status, 429); assert.equal((await n.pictures()).length, 2); assert.equal((await n.send({ hash: ha, data: b64(A), cap: CAP })).status, 200); } finally { await n.end(); } });

test('what is sent as a picture is read whole: only a PNG, JPEG, GIF or WebP by its own first bytes, in base64 from end to end', async () => {
  const w = worker(); const not = [Buffer.from([0x89, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), Buffer.from([0xff, 0x00, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), Buffer.from('GIF8 and then words, not a picture')];
  for (const x of not) assert.equal((await w.send({ hash: OWN, data: b64(x), cap: CAP })).status, 400, x.toString('latin1').slice(0, 8));
  assert.equal((await w.send({ hash: OWN, data: `${b64(A)}<not base64>`, cap: CAP })).status, 400); assert.deepEqual(w.pictures(), []);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]); assert.match((await (await w.send({ hash: OWN, data: b64(jpg), cap: CAP })).json()).url, new RegExp(`${nameOf(jpg)}\\.jpg$`)); });

test('pictures sent at once for one capture take their turn: the count holds', async () => {
  const w = worker({ SL_FIGMA_IMAGES_PER_CAPTURE: '3' }); const sent = await Promise.all(Array.from({ length: 12 }, (_, i) => w.send({ data: b64(png(100 + i)), cap: CAP })));
  assert.deepEqual(sent.map((r) => r.status).sort(), [200, 200, 200, ...new Array(9).fill(429)]); assert.equal(w.pictures().length, 3); assert.equal(JSON.parse(w.m.get(`figma-img:of:${CAP}`)).length, 3);
  const n = await node({ SL_FIGMA_IMAGES_PER_CAPTURE: '3' }); try { const all = await Promise.all(Array.from({ length: 12 }, (_, i) => n.send({ data: b64(png(100 + i)), cap: CAP })));
    assert.deepEqual(all.map((r) => r.status).sort(), [200, 200, 200, ...new Array(9).fill(429)]); assert.equal((await n.pictures()).length, 3); } finally { await n.end(); } });

// ---------- a capture's id, its time, its sizes ----------
const h = createHandler({ modules: [figmaModule()] });
const call = (ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, local: true, ...extra }, ctx);
const src = (file) => readFile(path.join(HERE, '..', file), 'utf8');

test("a new capture's id comes from the browser's random source: c and 20 letters or digits, never the same twice; the plugin reads it in a layer's name", async () => {
  const m = /const newCap = \(\) => ([^\n]*?);\n/.exec(await src('addon/figma.js')); assert.ok(m, 'the add-on makes a capture id');
  let asked = 0; const crypto = { getRandomValues: (a) => { asked += 1; return globalThis.crypto.getRandomValues(a); } }; const noMath = { ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((k) => [k, Math[k]])), random: () => { throw new Error('not this source'); } };
  const newCap = new Function('crypto', 'Math', `const newCap = () => ${m[1]}; return newCap;`)(crypto, noMath); const ids = Array.from({ length: 200 }, () => newCap());
  for (const id of ids) assert.match(id, /^c[a-z0-9]{20}$/); assert.equal(new Set(ids).size, 200); assert.ok(asked >= 200);
  assert.ok(new Set(ids.map((id) => id.slice(1, 9))).size > 190, 'no part of it is the time');
  const CAP_IN_NAME = new Function(`return ${/const CAP = ([^\n]*?);\n/.exec(await src('plugin/code.js'))[1]};`)(); assert.equal(CAP_IN_NAME.exec(`Hero (sl:${ids[0]})`)[1], ids[0]); });

test('the server takes a new id, the short ids of captures made before, and a longer one (to 32); the plugin reads all three', async () => {
  const CAP_IN_NAME = new Function(`return ${/const CAP = ([^\n]*?);\n/.exec(await src('plugin/code.js'))[1]};`)();
  for (const cap of [`c${'k3'.repeat(10)}`, 'cmjq1x2y3ab12', `c${'z9'.repeat(16)}`]) { const ctx = makeCtx();
    assert.equal((await call(ctx, 'figma/capture', { cap, tree: { tag: 'div' } })).status, 200, cap); assert.equal((await h({ method: 'GET', route: 'figma/cap', body: {}, query: { cap } }, ctx)).status, 200, cap);
    assert.equal((await call(ctx, 'figma/edit', { cap, edits: [{ n: '1', text: 'words' }] })).body.saved, true, cap); assert.equal(CAP_IN_NAME.exec(`Hero (sl:${cap})`)?.[1], cap); }
  for (const cap of ['c12', `c${'a'.repeat(33)}`, 'cABCDEF12', 'x1234567']) assert.equal((await call(makeCtx(), 'figma/capture', { cap, tree: { tag: 'div' } })).status, 400, cap); });

test('a capture ends 7 days after it was last written (a deployment sets its own time): the plugin is then told there is no such capture, and its pictures are not taken', async () => {
  let now = Date.parse('2026-03-01T00:00:00Z'); const DAY = 864e5; const ctx = makeCtx({ clock: () => now });
  const asked = async () => [(await h({ method: 'GET', route: 'figma/cap', body: {}, query: { cap: CAP } }, ctx)).status, (await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: '1', text: 'x' }] }, { local: false })).status, (await call(ctx, 'figma/linked', { cap: CAP }, { local: false })).status];
  await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } }); now += 6 * DAY; assert.deepEqual(await asked(), [200, 200, 200]); // (the edit is a write: 7 days from here)
  now += 6 * DAY; assert.deepEqual(await asked(), [200, 200, 200]); now += 8 * DAY; assert.deepEqual(await asked(), [404, 404, 404]);
  assert.deepEqual((await call(ctx, 'figma/state')).body.caps, []);
  const short = makeCtx({ clock: () => now, env: { SL_FIGMA_CAPTURE_TTL_S: '3600' } }); await call(short, 'figma/capture', { cap: CAP, tree: { tag: 'div' } }); now += 3700e3;
  assert.equal((await h({ method: 'GET', route: 'figma/cap', body: {}, query: { cap: CAP } }, short)).status, 404); });

test("a capture's id that is already another space's or another page's is not written over; the same space on the same page sends it again", async () => {
  const ctx = makeCtx(); assert.equal((await call(ctx, 'figma/capture', { cap: CAP, space: 'sp_one001', label: 'first', tree: { tag: 'div' } })).status, 200);
  assert.equal((await call(ctx, 'figma/capture', { cap: CAP, space: 'sp_two002', label: 'second', tree: { tag: 'p' } })).status, 409);
  assert.equal((await call(ctx, 'figma/capture', { cap: CAP, space: 'sp_one001', url: `${URL_ATTEND}/other`, label: 'third', tree: { tag: 'p' } })).status, 409);
  assert.equal((await ctx.store.get(`figma:${CAP}`)).label, 'first'); assert.equal((await call(ctx, 'figma/capture', { cap: CAP, space: 'sp_one001', label: 'again', tree: { tag: 'div' } })).status, 200); });

test("a capture's tree and map, and the edits it holds, are kept within a size", async () => {
  const ctx = makeCtx({ env: { SL_FIGMA_CAPTURE_MAX_CHARS: '2000' } });
  assert.equal((await call(ctx, 'figma/capture', { cap: 'cbigtree01', tree: { tag: 'div', text: 'x'.repeat(3000) } })).status, 413); assert.equal((await call(ctx, 'figma/capture', { cap: 'cbigmap001', tree: { tag: 'div' }, map: { 1: 'y'.repeat(3000) } })).status, 413);
  assert.equal(await ctx.store.get('figma:cbigtree01'), null); assert.equal(await ctx.store.get('figma:cbigmap001'), null);
  await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } }); assert.equal((await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: '1', text: 'a'.repeat(900) }] })).body.saved, true);
  const over = await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: '2', text: 'b'.repeat(900) }, { n: '3', text: 'c'.repeat(900) }] }, { local: false }); assert.equal(over.body.saved, false);
  assert.deepEqual(Object.keys((await ctx.store.get(`figma:${CAP}`)).edits), ['1']); });

test("an edit's picture address is kept only in a form that stays inside the rule the page writes it into", async () => {
  const ctx = makeCtx(); await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } }); const sound = 'https://w.example/api/figma/img/0123456789abcdef.png';
  const out = ['https://w.example/a"); } * { display: none !important } x { y: url("', "https://w.example/a') ; b", 'https://w.example/a\\"b', 'https://w.example/a b.png', 'https://w.example/a(1).png', 'https://w.example/a\n.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'https://'];
  const r = await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: 'ok', img: { src: sound, fit: 'contain' } }, ...out.map((s, i) => ({ n: `no${i}`, img: { src: s } }))] }, { local: false }); assert.equal(r.status, 200);
  const kept = (await ctx.store.get(`figma:${CAP}`)).edits; assert.deepEqual(kept.ok.img, { src: sound, fit: 'contain' }); out.forEach((s, i) => assert.equal(kept[`no${i}`].img, null, s)); });

test('the page writes a picture address into its rule only in that form, whatever it was sent', async () => {
  const m = /\/\* PICTURE-START \*\/([\s\S]*?)\/\* PICTURE-END \*\//.exec(await src('addon/figma.js')); assert.ok(m, 'the add-on checks a picture address where it writes it');
  const { pictureAt } = new Function('URL', `${m[1]}; return { pictureAt };`)(URL); const sound = 'https://w.example/api/figma/img/0123456789abcdef.png';
  assert.equal(pictureAt(sound), sound); assert.equal(pictureAt('http://localhost:4330/figma/img/0123456789abcdef.jpg'), 'http://localhost:4330/figma/img/0123456789abcdef.jpg');
  for (const s of ['https://w.example/a"); } * { display: none !important } x { y: url("', "https://w.example/a')", 'https://w.example/a\\"b', 'https://w.example/a(1).png', 'javascript:alert(1)', '', null, undefined, {}]) assert.equal(pictureAt(s), null, String(s)); });

test("the self-test's result is kept only for a capture that exists, and within a size", async () => {
  const ctx = makeCtx(); const row = { name: 'TEXT', status: 'pass' };
  assert.equal((await call(ctx, 'figma/selftest', { cap: 'cnotthere1', summary: { pass: 1 }, rows: [row] }, { local: false })).status, 404); assert.equal(await ctx.store.get('figma-selftest'), null);
  await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } });
  assert.equal((await call(ctx, 'figma/selftest', { cap: CAP, summary: { pass: 1, fail: 0, skip: 0, cases: 1 }, rows: [row] }, { local: false })).status, 200); assert.deepEqual((await ctx.store.get('figma-selftest')).rows, [row]);
  assert.equal((await call(ctx, 'figma/selftest', { cap: CAP, summary: { pass: 1 }, rows: [{ name: 'x'.repeat(400000), status: 'pass' }] }, { local: false })).status, 413); assert.deepEqual((await ctx.store.get('figma-selftest')).rows, [row]); });

test("the self-test's result does not keep the capture's id: what anyone reads there names no capture", async () => {
  const ctx = makeCtx(); await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } }); await call(ctx, 'figma/selftest', { cap: CAP, summary: { pass: 1 }, rows: [{ name: 'TEXT', status: 'pass' }] }, { local: false });
  const read = await h({ method: 'GET', route: 'figma/selftest', body: {}, query: {} }, ctx); assert.equal(read.status, 200); assert.deepEqual(read.body.rows, [{ name: 'TEXT', status: 'pass' }]);
  assert.equal('cap' in read.body, false); assert.equal(JSON.stringify(read.body).includes(CAP), false); });

test('a capture last written longer ago than its time is ended when it is read, whatever the store still holds; one written since is not', async () => {
  const now = Date.parse('2026-03-20T00:00:00Z'); const DAY = 864e5; const ago = (d) => new Date(now - d * DAY).toISOString(); const ctx = makeCtx({ clock: () => now });
  const old = 'cmjq1x2y3ab12', live = 'cmjq1x2y3ab13', seen = 'cmjq1x2y3ab14'; // (made before captures had an end: nothing in the store ends them)
  await ctx.store.put(`figma:${old}`, { ...part, cap: old, at: ago(8) }); await ctx.store.put(`figma:${live}`, { ...part, cap: live, at: ago(6) }); await ctx.store.put(`figma:${seen}`, { ...part, cap: seen, at: ago(30), seen: ago(1) }); await ctx.store.put(`figma-page:${URL_ATTEND}`, [old, live, seen]);
  const asked = async (cap) => [(await h({ method: 'GET', route: 'figma/cap', body: {}, query: { cap } }, ctx)).status, (await call(ctx, 'figma/edit', { cap, edits: [{ n: '1', text: 'x' }] }, { local: false })).status, (await call(ctx, 'figma/linked', { cap }, { local: false })).status,
    (await call(ctx, 'figma/closed', { cap }, { local: false })).status, (await call(ctx, 'figma/selftest', { cap, summary: {}, rows: [] }, { local: false })).status];
  assert.deepEqual(await asked(old), [404, 404, 404, 404, 404]); assert.deepEqual(await asked(live), [200, 200, 200, 200, 200]); assert.deepEqual(await asked(seen), [200, 200, 200, 200, 200]);
  assert.deepEqual((await call(ctx, 'figma/state')).body.caps.map((c) => c.cap), [live, seen]);
  // an edit is a write: the capture's time counts from it. The picture route reads a capture the same way
  assert.equal(Date.parse((await ctx.store.get(`figma:${live}`)).seen), now);
  const w = worker(); w.m.set(`figma:${old}`, JSON.stringify({ ...part, cap: old, at: new Date(Date.now() - 8 * DAY).toISOString() })); assert.equal((await w.send({ data: b64(A), cap: old })).status, 404); assert.equal((await w.send({ data: b64(A), cap: CAP })).status, 200); });

test('a style value that leaves a bracket, a quote or a comment open is left out; one that closes them is kept as sent', async () => {
  const ctx = makeCtx(); await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } });
  const sound = { color: 'rgb(1, 2, 3)', 'font-family': '"Adobe Clean", \'Source Sans\', sans-serif', 'background-image': 'url("data:image/svg+xml,%3Csvg xmlns=\'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg\'%3E(a%3C%2Fsvg%3E")', width: 'calc(100% - (2 * 8px))', 'grid-template-areas': '"a b" "c d"', content: '"it\\"s"', 'grid-template-columns': '[full-start] 1fr [full-end]', 'z-index': null };
  const open = { 'background-color': 'red /* and then', 'border-color': 'rgb(1, 2', 'outline-color': 'red)', 'font-variant': '"open', 'text-shadow': "'open", 'column-gap': 'calc(1px]', 'row-gap': '"a\\"', 'text-indent': '"a\nb"', 'letter-spacing': '[a' };
  await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: '1', css: { ...sound, ...open }, segments: [{ text: 'a', css: { color: 'red', 'font-family': '"open' } }] }] }, { local: false });
  const kept = (await ctx.store.get(`figma:${CAP}`)).edits['1']; assert.deepEqual(kept.css, sound); assert.deepEqual(kept.segments, [{ text: 'a', css: { color: 'red' } }]); });

// (a part of a request with no text of its own: an object whose toString is not one)
const NO_WORD = () => JSON.parse('{ "toString": 1 }');
test('an edit with a part that cannot be read as a word (its node, a style value, the words of a run, a link, a node it orders or holds) is left out; the other edits of the request are kept', async () => {
  const ctx = makeCtx(); await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } });
  const edits = { 'its node': { n: NO_WORD(), text: 'a' }, 'a style value': { n: '2', css: { color: NO_WORD(), gap: '4px' } }, 'the words of a run': { n: '2', segments: [{ text: NO_WORD() }] }, 'a link': { n: '2', attr: { href: NO_WORD() } }, 'a node it orders': { n: '2', order: ['1', NO_WORD()] }, 'a node it holds': { n: '2', kids: ['1', NO_WORD()], css: { gap: '4px' } } };
  for (const [what, e] of Object.entries(edits)) { const r = await call(ctx, 'figma/edit', { cap: CAP, edits: [e, { n: '9', text: what }] }, { local: false }); assert.equal(r.status, 200, what); assert.equal(r.body.applied, 1, what); assert.equal(r.body.saved, true, what); }
  assert.equal((await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: NO_WORD(), text: 'a' }] }, { local: false })).body.applied, 0);
  assert.deepEqual((await ctx.store.get(`figma:${CAP}`)).edits, { 9: { text: 'a node it holds' } }); });

test('a request of the plugin that names its capture with anything but a word is answered as one for a capture that is not there: an edit, the self-test, a part linked or closed, a question to the page, a picture', async () => {
  const ctx = makeCtx(); await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } }); const w = worker();
  for (const cap of [NO_WORD(), [CAP], { cap: CAP }, 5, true, null]) { const as = JSON.stringify(cap);
    for (const [route, body] of [['figma/edit', { edits: [{ n: '1', text: 'a' }] }], ['figma/selftest', { summary: { pass: 1 }, rows: [] }], ['figma/linked', { linked: 1, total: 1 }], ['figma/closed', {}], ['figma/probe', { n: '1' }]]) assert.equal((await call(ctx, route, { cap, ...body }, { local: false })).status, 404, `${route} ${as}`);
    assert.equal((await call(ctx, 'figma/capture', { cap, tree: { tag: 'div' } })).status, 400, `figma/capture ${as}`); assert.equal((await w.send({ cap, data: b64(A) })).status, 400, `figma/image ${as}`); }
  assert.deepEqual((await ctx.store.get(`figma:${CAP}`)).edits, {}); assert.equal(await ctx.store.get('figma-selftest'), null); assert.deepEqual(w.pictures(), []);
  assert.equal((await call(ctx, 'figma/edit', { cap: CAP, edits: [{ n: '1', text: 'a' }] }, { local: false })).body.saved, true); });

test("the self-test's rows are kept as the list they came as; anything else is kept as no rows", async () => {
  const ctx = makeCtx(); await call(ctx, 'figma/capture', { cap: CAP, tree: { tag: 'div' } });
  for (const rows of ['rows', { length: 3 }, 7, true, null, undefined]) { assert.equal((await call(ctx, 'figma/selftest', { cap: CAP, summary: { pass: 1 }, rows }, { local: false })).status, 200, JSON.stringify(rows)); assert.deepEqual((await ctx.store.get('figma-selftest')).rows, [], JSON.stringify(rows)); }
  await call(ctx, 'figma/selftest', { cap: CAP, summary: { pass: 1 }, rows: [{ name: 'TEXT', status: 'pass' }] }, { local: false }); assert.deepEqual((await ctx.store.get('figma-selftest')).rows, [{ name: 'TEXT', status: 'pass' }]); });

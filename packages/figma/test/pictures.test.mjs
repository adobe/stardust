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
// A picture swapped in Figma is answered so that nothing in it runs or loads when its address is opened as a page: on a Worker and on Node.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../../node/server.mjs';
import { figmaWorkerRoutes } from '../src/worker.mjs'; import { figmaNodeRoutes } from '../src/node.mjs';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).toString('base64'); const cap = 'cabcdef02'; const part = JSON.stringify({ cap, url: 'https://example.com/', edits: {} }); // (a picture is kept for a capture that exists)
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const served = async (r) => ({ status: r.status, type: r.headers.get('content-type'), policy: r.headers.get('content-security-policy'), sniff: r.headers.get('x-content-type-options'), as: r.headers.get('content-disposition'), body: Buffer.from(await r.arrayBuffer()).toString('base64') });
const wanted = { status: 200, type: 'image/png', policy: POLICY, sniff: 'nosniff', as: null, body: PNG };

test('on a Worker: nothing in the picture may run or load, its type is not guessed; the bytes are the stored ones', async () => {
  const m = new Map([[`figma:${cap}`, part]]); const env = { SL_STATE: { get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } } };
  const up = await figmaWorkerRoutes(new Request('https://w.example/api/figma/image', { method: 'POST', body: JSON.stringify({ cap, data: PNG }) }), env, {}); assert.equal(up.status, 200);
  assert.deepEqual(await served(await figmaWorkerRoutes(new Request((await up.json()).url), env, {})), wanted); });
test('on Node: the same', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-figma-pictures-')); await writeFile(path.join(dir, `figma_${cap}.json`), part);
  const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, routes: figmaNodeRoutes({ env: {} }) }); const base = `http://127.0.0.1:${server.address().port}`;
  try { const up = await fetch(`${base}/api/figma/image`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cap, data: PNG }) }); assert.equal(up.status, 200);
    assert.deepEqual(await served(await fetch(`${base}${new URL((await up.json()).url).pathname}`)), wanted);
  } finally { server.closeAllConnections?.(); server.close(); await rm(dir, { recursive: true, force: true }); } });

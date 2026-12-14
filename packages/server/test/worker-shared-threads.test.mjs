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
// Threads on a Worker (packages/worker/src/engine-proxy.mjs): one copy in the engine's Durable Object for the requests and the runs, so a run
// started right after another sees its own new thread, and a request never writes back a list without the last run's answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedStore, requestStore } from '../../worker/src/engine-proxy.mjs';

// KV as one location sees it: its writes land at once, reads may give what it read last (another location's writes come later)
function kvAt() { const data = new Map(); const seen = new Map(); let stale = false;
  return { data, puts: [], stale: (on) => { stale = on; },
    get: async (k) => (stale && seen.has(k) ? seen.get(k) : (seen.set(k, data.get(k) ?? null), data.get(k) ?? null)),
    put: async function put(k, v, o) { this.puts.push([k, o]); data.set(k, structuredClone(v)); seen.set(k, structuredClone(v)); } }; }
const objectStorage = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k) }; };
// the Durable Object as a request reaches it: stateGet / statePut over its own store
const objectWith = (store) => ({ stateGet: (k) => store.get(k), statePut: (k, v, o) => store.put(k, v, o || undefined) });
const envWith = (obj, more = {}) => ({ SL_ENGINE_DO: { getByName: (n) => { assert.equal(n, 'stardust'); return obj; } }, ...more });

test('a thread written by a request is read by the run at once, though KV shows the run an older list', async () => {
  const kvDo = kvAt(); const storage = objectStorage(); const inObject = sharedStore(kvDo, storage);
  const key = 'threads:u_main_site_org_aem_page_:sp_x';
  await inObject.put(key, [{ id: 't1', entries: [{ id: 'e1' }] }]); // the first run's thread, as the object wrote it
  kvDo.stale(true); // the object's location keeps reading that list from KV
  const req = requestStore(envWith(objectWith(inObject)), kvAt());
  const threads = await req.get(key); threads.push({ id: 't2', entries: [{ id: 'e2' }] }); await req.put(key, threads); // a new request
  assert.deepEqual((await inObject.get(key)).map((t) => t.id), ['t1', 't2'], 'the run finds its thread');
  const later = await inObject.get(key); later[1].entries.push({ id: 'e3', plans: {} }); await inObject.put(key, later); // the run's plan
  assert.deepEqual((await req.get(key))[1].entries.map((e) => e.id), ['e2', 'e3'], 'and the next request reads the run\'s entry');
});

test('a thread is kept in KV too; every other key, and one that expires, in KV only', async () => {
  const kv = kvAt(); const storage = objectStorage(); const s = sharedStore(kv, storage);
  await s.put('threads:p', [{ id: 't' }]); assert.ok(storage.m.has('kv:threads:p')); assert.deepEqual(kv.data.get('threads:p'), [{ id: 't' }]);
  await s.put('views:p', [{ id: 'v' }]); assert.ok(!storage.m.has('kv:views:p')); assert.deepEqual(await s.get('views:p'), [{ id: 'v' }]);
  await s.put('threads:tmp', [1], { ttl: 600 }); assert.ok(!storage.m.has('kv:threads:tmp')); assert.deepEqual(kv.puts.at(-1), ['threads:tmp', { ttl: 600 }]);
});

test('a thread list too large for the object stays in KV only, and its older copy in the object goes', async () => {
  const kv = kvAt(); const storage = objectStorage(); const s = sharedStore(kv, storage);
  await s.put('threads:big', [{ id: 'small' }]); assert.ok(storage.m.has('kv:threads:big'));
  const big = [{ id: 'big', html: 'x'.repeat(2100000) }]; await s.put('threads:big', big);
  assert.ok(!storage.m.has('kv:threads:big')); assert.equal((await s.get('threads:big'))[0].id, 'big');
});

test('a KV copy that fails does not lose the thread', async () => {
  const kv = { get: async () => null, put: async () => { throw new Error('429 too many writes'); } }; const s = sharedStore(kv, objectStorage());
  const warn = console.warn; console.warn = () => {}; try { await s.put('threads:p', [{ id: 't' }]); } finally { console.warn = warn; }
  assert.deepEqual(await s.get('threads:p'), [{ id: 't' }]);
});

test('without the engine object (or with it off) a request uses KV as before', async () => {
  const kv = kvAt(); assert.equal(requestStore({}, kv), kv); assert.equal(requestStore(envWith({}, { SL_ENGINE: 'off' }), kv), kv);
  const calls = []; const obj = { stateGet: async (k) => { calls.push(['get', k]); return null; }, statePut: async (k) => { calls.push(['put', k]); } };
  const req = requestStore(envWith(obj), kv); await req.get('threads:a'); await req.put('threads:a', []); await req.put('session:a', { u: 1 }, { ttl: 60 });
  assert.deepEqual(calls, [['get', 'threads:a'], ['put', 'threads:a']]); assert.deepEqual(kv.puts, [['session:a', { ttl: 60 }]]);
});

test('right after a deploy, an object still on the older code: KV as before, and any other error is not hidden', async () => {
  const kv = kvAt(); const older = { stateGet: async () => { throw new TypeError('The RPC receiver does not implement the method "stateGet".'); }, statePut: async () => { throw new TypeError('The RPC receiver does not implement the method "statePut".'); } };
  const req = requestStore(envWith(older), kv); await req.put('threads:a', [{ id: 't' }]); assert.deepEqual(await req.get('threads:a'), [{ id: 't' }]); assert.deepEqual(kv.puts, [['threads:a', undefined]]);
  const broken = requestStore(envWith({ stateGet: async () => { throw new Error('storage down'); } }), kv); await assert.rejects(broken.get('threads:a'), /storage down/);
});

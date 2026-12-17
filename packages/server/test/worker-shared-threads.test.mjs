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
import { sharedStore, requestStore, sweepShared, kvStore } from '../../worker/src/engine-proxy.mjs';

// KV as one location sees it: its writes land at once, reads may give what it read last (another location's writes come later)
function kvAt() { const data = new Map(); const seen = new Map(); let stale = false;
  return { data, puts: [], stale: (on) => { stale = on; },
    get: async (k) => (stale && seen.has(k) ? seen.get(k) : (seen.set(k, data.get(k) ?? null), data.get(k) ?? null)),
    put: async function put(k, v, o) { this.puts.push([k, o]); data.set(k, structuredClone(v)); seen.set(k, structuredClone(v)); },
    delete: async (k) => { data.delete(k); seen.delete(k); }, list: async (prefix = '') => [...data.keys()].filter((k) => k.startsWith(prefix)) }; }
// a Durable Object's storage: one key or several (several answer a Map), list by prefix
const objectStorage = () => { const m = new Map(); return { m, get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => m.has(x)).map((x) => [x, m.get(x)])) : m.get(k)), put: async (k, v) => { m.set(k, v); },
  delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix = '' } = {}) => new Map([...m].filter(([k]) => k.startsWith(prefix))) }; };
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

test('a thread is kept in KV too; every other key in KV only', async () => {
  const kv = kvAt(); const storage = objectStorage(); const s = sharedStore(kv, storage);
  await s.put('threads:p', [{ id: 't' }]); assert.ok(storage.m.has('kv:threads:p')); assert.deepEqual(kv.data.get('threads:p'), [{ id: 't' }]);
  await s.put('views:p', [{ id: 'v' }]); assert.ok(!storage.m.has('kv:views:p')); assert.deepEqual(await s.get('views:p'), [{ id: 'v' }]);
});

test('a thread kept for a time stays in the object with its end: past it, it reads as absent and is deleted; kept again without one, it stays', async () => {
  let now = 1000; const clock = () => now; const kv = kvAt(); const storage = objectStorage(); const s = sharedStore(kv, storage, { clock });
  await s.put('threads:tmp', [{ id: 't' }], { ttl: 600 }); assert.ok(storage.m.has('kv:threads:tmp')); assert.equal(storage.m.get('exp:threads:tmp'), 1000 + 600e3); assert.deepEqual(kv.puts.at(-1), ['threads:tmp', { ttl: 600 }]);
  now += 599e3; assert.deepEqual(await s.get('threads:tmp'), [{ id: 't' }]); now += 2e3; assert.equal(await s.get('threads:tmp'), null); assert.ok(!storage.m.has('kv:threads:tmp') && !storage.m.has('exp:threads:tmp'));
  await s.put('threads:a', [1], { ttl: 600 }); await s.put('threads:a', [2]); assert.ok(!storage.m.has('exp:threads:a'), 'written again without an end: kept'); now += 1e9; assert.deepEqual(await s.get('threads:a'), [2]);
  await s.put('threads:b', [1], { ttl: 60 }); await s.put('threads:c', [1], { ttl: 6000 }); now += 61e3; assert.equal(await sweepShared(storage, { clock }), 1); assert.ok(!storage.m.has('kv:threads:b') && storage.m.has('kv:threads:c'));
});

test('a thread deleted is gone from the object and from KV; a request deletes it through the object, or on older code empties it there', async () => {
  const kv = kvAt(); const storage = objectStorage(); const s = sharedStore(kv, storage); await s.put('threads:p', [{ id: 't' }]); await s.put('views:p', [1]);
  await s.delete('threads:p'); await s.delete('views:p'); assert.equal(await s.get('threads:p'), null); assert.ok(!storage.m.has('kv:threads:p') && !kv.data.has('threads:p') && !kv.data.has('views:p'));
  const kv2 = kvAt(); const inObject = sharedStore(kv2, objectStorage()); const req = requestStore(envWith({ ...objectWith(inObject), stateDelete: (k) => inObject.delete(k) }), kv2);
  await req.put('threads:q', [1]); await req.delete('threads:q'); assert.equal(await req.get('threads:q'), null); assert.deepEqual(await req.list('threads:'), []);
  const kv3 = kvAt(); const old = sharedStore(kv3, objectStorage()); const req3 = requestStore(envWith({ ...objectWith(old), stateDelete: async () => { throw new TypeError('The RPC receiver does not implement the method "stateDelete".'); } }), kv3);
  await req3.put('threads:r', [1]); await req3.delete('threads:r'); assert.equal(await req3.get('threads:r'), null);
});

test('a store over a KV namespace: JSON values, a time to live of a minute at least, delete, and every key of a prefix across pages', async () => {
  const data = new Map(); const puts = []; const kv = { get: async (k, t) => { assert.equal(t, 'json'); return data.has(k) ? JSON.parse(data.get(k)) : null; }, put: async (k, v, o) => { puts.push(o); data.set(k, v); }, delete: async (k) => { data.delete(k); },
    list: async ({ prefix, limit, cursor }) => { const all = [...data.keys()].filter((k) => k.startsWith(prefix)).sort(); const from = Number(cursor || 0); const page = all.slice(from, from + 2); return { keys: page.map((name) => ({ name })), list_complete: from + 2 >= all.length, cursor: String(from + 2) }; } };
  const s = kvStore(kv); for (const k of ['a:1', 'a:2', 'a:3', 'b:1']) await s.put(k, { k }); await s.put('a:4', 1, { ttl: 5 }); assert.deepEqual(puts.at(-1), { expirationTtl: 60 }); assert.equal(puts[0], undefined);
  assert.deepEqual(await s.get('a:2'), { k: 'a:2' }); assert.deepEqual(await s.list('a:'), ['a:1', 'a:2', 'a:3', 'a:4']); await s.delete('a:2'); assert.equal(await s.get('a:2'), null); assert.equal((await s.list('')).length, 4);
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

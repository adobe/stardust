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
// The engine as a Worker's request sees it (engine-do.mjs holds it): the Durable Object's RPC methods, plain data in and out. Apart from
// the object's class, so the Worker's module loads where cloudflare:workers does not (Node tests).
const engineStub = (env) => (!env.SL_ENGINE_DO || env.SL_ENGINE === 'off' ? null : env.SL_ENGINE_DO.getByName('stardust'));
export const engineProxy = (env) => { const stub = engineStub(env); if (!stub) return null;
  return { start: (o) => stub.start(o), tools: (id) => stub.tools(id), partial: (id) => stub.partial(id), wait: (id) => stub.wait(id), answer: (c, id) => stub.answer(c, id), progress: (key, since) => stub.progress(key, since),
    // (an object still on older code, for minutes after a deploy, has no relay: the read goes without the page)
    relay: (id, a) => Promise.resolve().then(() => stub.relay(id, a)).catch(() => false),
    // (an object still on older code cannot stop a run yet: it says so)
    stop: (conv) => Promise.resolve().then(() => stub.stop(conv)).catch((e) => { if (/does not implement the method/i.test(String(e?.message || e))) return null; throw e; }) }; };

// Threads are written on both sides: by the Worker's requests (a new request, the creator's entries) and by the runs in the Durable Object
// (their plans, variants, answers). KV can take a minute to show a write made elsewhere: a run started right after another one read the
// thread list without its own new thread ("The thread is gone": nothing it made was kept), and a request wrote back a list without the
// last run's answer. So threads live in the object's own storage (strongly consistent, one copy for both sides), copied to KV as well;
// every other key stays in KV only. A value too large for the object's storage (or one that expires) stays in KV only, as before.
export const SHARED_KEY = /^threads:/;
const SHARED_MAX = 2000000 - 4096; // bytes: the object's storage holds 2 MB a value
const at = (k) => `kv:${k}`;
export const sharedStore = (kv, storage) => ({
  get: async (k) => { if (SHARED_KEY.test(k)) { const v = await storage.get(at(k)); if (typeof v === 'string') return JSON.parse(v); } return kv.get(k); },
  put: async (k, v, o) => {
    if (SHARED_KEY.test(k) && !o?.ttl) { const s = JSON.stringify(v);
      if (new TextEncoder().encode(s).length <= SHARED_MAX) { await storage.put(at(k), s); await Promise.resolve(kv.put(k, v, o)).catch((e) => console.warn('[stardust] the KV copy of', k, 'was not written:', e?.message || e)); return; }
      await storage.delete(at(k)); }
    return kv.put(k, v, o); },
});
// the store a Worker's request uses: a thread through the object (stateGet, statePut: the same copy its runs read), the rest in KV. Right
// after a deploy the object can still run the code from before, without those methods: then KV, as before, until it runs the new code.
const older = (e) => /does not implement the method/i.test(String(e?.message || e));
export const requestStore = (env, kv) => { const stub = engineStub(env); if (!stub) return kv;
  const via = (call, before) => Promise.resolve().then(call).catch((e) => { if (older(e)) return before(); throw e; });
  return { get: (k) => (SHARED_KEY.test(k) ? via(() => stub.stateGet(k), () => kv.get(k)) : kv.get(k)),
    put: (k, v, o) => (SHARED_KEY.test(k) ? via(() => stub.statePut(k, v, o ?? null), () => kv.put(k, v, o)) : kv.put(k, v, o)) }; };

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
    // (an object still on older code cannot delete conversations yet: they are queued, and deleted when the engine next starts)
    forget: (ids) => Promise.resolve().then(() => stub.forget(ids)).catch((e) => { if (/does not implement the method/i.test(String(e?.message || e))) return { removed: 0, queued: true }; throw e; }),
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
// A thread kept for a time (put's { ttl }: a site behind a login, docs/RETENTION.md) keeps its end beside it in the object's storage
// (exp:<key>): past it the thread reads as absent and is deleted there (when read, and by sweepShared); its KV copy ends by itself.
const endOf = (k) => `exp:${k}`;
export const sharedStore = (kv, storage, { clock = Date.now } = {}) => ({ ...kv,
  get: async (k) => { if (SHARED_KEY.test(k)) { const got = await storage.get([at(k), endOf(k)]); const v = got.get(at(k)); const end = got.get(endOf(k));
      if (typeof v === 'string') { if (end && end <= clock()) { await storage.delete([at(k), endOf(k)]); return null; } return JSON.parse(v); } } return kv.get(k); },
  put: async (k, v, o) => {
    if (SHARED_KEY.test(k)) { const s = JSON.stringify(v);
      if (new TextEncoder().encode(s).length <= SHARED_MAX) { await storage.put(at(k), s); if (o?.ttl > 0) await storage.put(endOf(k), clock() + Math.round(o.ttl * 1000)); else await storage.delete(endOf(k));
        await Promise.resolve(kv.put(k, v, o)).catch((e) => console.warn('[stardust] the KV copy of', k, 'was not written:', e?.message || e)); return; }
      await storage.delete([at(k), endOf(k)]); }
    return kv.put(k, v, o); },
  delete: async (k) => { if (SHARED_KEY.test(k)) await storage.delete([at(k), endOf(k)]); return kv.delete?.(k); },
});
// the threads past their end, deleted from the object's storage: the number
export async function sweepShared(storage, { clock = Date.now } = {}) { const ends = await storage.list({ prefix: 'exp:' }); const now = clock(); const over = [...ends].filter(([, end]) => end <= now).map(([k]) => k);
  for (let i = 0; i < over.length; i += 64) await storage.delete(over.slice(i, i + 64).flatMap((k) => [k, at(k.slice(4))])); return over.length; }
// a store over a KV namespace: values as JSON; a time to live in seconds (KV's least is a minute); delete; list(prefix) → the keys' names.
// A listing takes so many names and no more (listMax: each thousand is a call to the namespace), in the order of the alphabet: one that
// stopped there says so on the list it hands back (cut: { listed, after: the last name it reached }), so that whoever looks for a
// person's keys can say what was not looked at (retention.mjs)
export const LIST_MAX = 100000;
export const kvStore = (kv, { listMax = LIST_MAX } = {}) => ({ get: (k) => kv.get(k, 'json'), put: (k, v, o) => kv.put(k, JSON.stringify(v), o?.ttl > 0 ? { expirationTtl: Math.max(60, Math.round(o.ttl)) } : undefined),
  delete: (k) => kv.delete(k),
  async list(prefix = '', { limit = listMax } = {}) { const out = []; let cursor; do { const r = await kv.list({ prefix, limit: Math.min(1000, Math.max(1, limit - out.length)), ...(cursor ? { cursor } : {}) }); for (const k of r.keys || []) out.push(k.name); cursor = r.list_complete ? null : r.cursor; } while (cursor && out.length < limit);
    if (cursor) out.cut = { listed: out.length, after: out[out.length - 1] || '' }; return out; } });
// the store a Worker's request uses: a thread through the object (stateGet, statePut: the same copy its runs read), the rest in KV. Right
// after a deploy the object can still run the code from before, without those methods: then KV, as before, until it runs the new code.
const older = (e) => /does not implement the method/i.test(String(e?.message || e));
export const requestStore = (env, kv) => { const stub = engineStub(env); if (!stub) return kv;
  const via = (call, before) => Promise.resolve().then(call).catch((e) => { if (older(e)) return before(); throw e; });
  return { ...kv, get: (k) => (SHARED_KEY.test(k) ? via(() => stub.stateGet(k), () => kv.get(k)) : kv.get(k)),
    put: (k, v, o) => (SHARED_KEY.test(k) ? via(() => stub.statePut(k, v, o ?? null), () => kv.put(k, v, o)) : kv.put(k, v, o)),
    // (an object on the code from before has no delete: the thread is emptied there, and its KV copy deleted)
    delete: (k) => (SHARED_KEY.test(k) ? via(() => stub.stateDelete(k), async () => { await via(() => stub.statePut(k, null, null), () => null); return kv.delete?.(k); }) : kv.delete?.(k)) }; };
// What the engine's object runs with: what the host adds (given as it is, or made from the deployment's environment), under the deployment's
// own bindings and secrets, which win
export const envWith = (base, env = {}) => ({ ...(typeof base === 'function' ? base(env) : base), ...env });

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
// The engine on a Worker (packages/server/src/engine.mjs): one Durable Object holds it, its runs in the object's SQLite (Pi's own storage
// for it). The Worker's requests reach it by RPC (start, tools, wait, answer: plain data in and out) and follow the thread in KV; the object
// settles the runs it starts itself. While a run is open an alarm every 30 s keeps it awake and brings it back after an eviction, when Pi
// goes on from its last checkpoint and the open runs settle again. Export the class from the Worker's module and bind it as SL_ENGINE_DO:
//   export const StardustEngine = engineDurableObject();
//   "durable_objects": { "bindings": [{ "name": "SL_ENGINE_DO", "class_name": "StardustEngine" }] },
//   "migrations": [{ "tag": "engine-v1", "new_sqlite_classes": ["StardustEngine"] }]
import { DurableObject } from 'cloudflare:workers';
import { createEngine, durableStore } from '../../server/src/engine.mjs';
import { engineHost, engineResume } from '../../server/src/handlers.mjs';
import { sharedStore, sweepShared, kvStore as kvOf, envWith } from './engine-proxy.mjs';

export const kvStore = (env) => kvOf(env.SL_STATE);
const AWAKE_MS = 30000;
// baseEnv: what the host adds under the deployment's own bindings and secrets (as the Worker's fetch does): given as it is, or as a
// function of the deployment's environment, for what depends on it (engine-proxy.mjs envWith)
export function engineDurableObject(baseEnv = {}) {
  return class StardustEngine extends DurableObject {
    get envAll() { return envWith(baseEnv, this.env); }
    // the list of open runs in the object's own storage (strongly consistent), and the threads (stateStore)
    get runsStore() { return { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) }; }
    // threads in the object's own storage, the rest in KV (engine-proxy.mjs, sharedStore): the requests read and write threads through it
    get stateStore() { return sharedStore(kvStore(this.envAll), this.ctx.storage); }
    async stateGet(k) { return this.stateStore.get(k); }
    async statePut(k, v, o) { await this.stateStore.put(k, v, o || undefined); this.sweepSoon(); }
    async stateDelete(k) { await this.stateStore.delete(k); }
    // the threads kept for a time and past it leave the object's storage: looked for once an hour, while the object is in use
    sweepSoon() { if (Date.now() - (this.swept || 0) < 3600e3) return; this.swept = Date.now(); this.ctx.waitUntil(sweepShared(this.ctx.storage).catch((e) => console.error('[stardust] sweep', e?.message || e))); }
    engine() { if (!this.ready) this.ready = (async () => { const env = this.envAll; const store = this.stateStore; const runs = this.runsStore;
        const e = await createEngine({ ...(await durableStore(this.ctx.storage)), env, host: engineHost(store, env, { runs }) }); if (!e) throw new Error('the engine needs a Claude key');
        await engineResume(store, env, e, { runs }); await this.keepAwake(); return e; })().catch((err) => { this.ready = null; throw err; });
      return this.ready; }
    async keepAwake() { const runs = (await this.runsStore.get('engine:runs')) || []; if (runs.length) await this.ctx.storage.setAlarm(Date.now() + AWAKE_MS); }
    async start(o) { const r = await (await this.engine()).start(o); await this.ctx.storage.setAlarm(Date.now() + AWAKE_MS); return r; }
    async tools(id) { return (await this.engine()).tools(id); }
    async partial(id) { return (await this.engine()).partial(id); }
    async wait(id) { return (await this.engine()).wait(id); }
    async answer(conv, id) { return (await this.engine()).answer(conv, id); }
    async progress(key, since) { return (await this.engine()).progress(key, since); }
    async relay(id, answer) { return (await this.engine()).relay(id, answer); }
    async stop(conv) { return (await this.engine()).stop(conv); }
    async forget(convs) { return (await this.engine()).forget(convs); }
    async alarm() { await this.engine(); await this.keepAwake(); }
  };
}

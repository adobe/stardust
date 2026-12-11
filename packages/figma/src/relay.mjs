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
// The live line from Figma to the page on a Worker host (a Worker cannot hold a page's line open across requests): the relay Worker
// (relay/, a Durable Object per space + page). relayOf(env) is the module's ctx.relay, from SL_RELAY_URL (where pages connect) and
// SL_RELAY_SECRET (the same on both Workers); null without them. Give the host Worker a service binding RELAY to the relay when both are on
// the same Cloudflare account: a Worker cannot fetch another Worker of its account on workers.dev.
//   makeWorker({ modules: [figmaModule()], wrap: (h) => (req, ctx) => h(req, { ...ctx, relay: relayOf(ctx.env || {}) }) })
export function relayOf(env = {}) {
  const base = String(env.SL_RELAY_URL || '').replace(/\/$/, ''); if (!base || !env.SL_RELAY_SECRET) return null;
  const headers = { 'x-sl-relay': env.SL_RELAY_SECRET, 'content-type': 'application/json' };
  const send = (url, init) => (env.RELAY ? env.RELAY.fetch(new Request(url, init)) : fetch(url, init));
  const call = (what, key, body) => send(`${base}/${what}?key=${encodeURIComponent(key)}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { url: base.replace(/^http/, 'ws'),
    send: async (key, ev) => { try { const r = await call('broadcast', key, ev); return r.ok ? r.json() : { listening: 0 }; } catch { return { listening: 0 }; } },
    ask: async (key, q) => { try { const r = await call('ask', key, q); return r.ok ? r.json() : { error: `relay ${r.status}` }; } catch (e) { return { error: String(e?.message || e) }; } } };
}

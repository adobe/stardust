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
// Shared by the unit tests (node:test, `npm test` in live/api): an in-memory ctx for handle(), nothing on disk, no network, no model.
import { handle } from '../src/handlers.mjs';

// an Edge Delivery page: any page gets an identity from its URL (registry.mjs), and edsOf() reads org/site from the host
export const URL_ATTEND = 'https://main--demo--example.aem.page/attend';
export const PID = 'u_main_demo_example_aem_page_attend';
export const THREADS_KEY = `threads:${PID}`;
export const SITE_KEY = 'sitechanges:example/demo';

// a store like the server's: values are copied in and out (JSON), so a test never shares an object with what is "on disk"
// (a value kept for a time, put's { ttl } in seconds, is gone past it by the clock given; delete and list as a host's store has them)
export function memStore(seed = {}, { clock = Date.now } = {}) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)])); const ends = new Map();
  const gone = (k) => { const e = ends.get(k); if (!e || e > clock()) return false; m.delete(k); ends.delete(k); return true; };
  return { map: m, ends, puts: [], raw: (k) => (gone(k) ? null : m.get(k) ?? null),
    get: async (k) => (!gone(k) && m.has(k) && m.get(k) !== 'null' ? JSON.parse(m.get(k)) : null),
    async put(k, v, o) { this.puts.push(k); m.set(k, JSON.stringify(v ?? null)); if (o?.ttl > 0) ends.set(k, clock() + o.ttl * 1000); else ends.delete(k); },
    async delete(k) { m.delete(k); ends.delete(k); }, async list(prefix = '') { return [...m.keys()].filter((k) => k.startsWith(prefix) && !gone(k)); } };
}
// (siteFetch: this server's own read of a page, asked to learn whether its site is behind a login: here every site answers, so it is open)
// (SL_TEST_ACCESS=yes: where a test signs people in, they can read the site they work on, so what a site shares is shared between them as
// these tests expect; the tests of who sees a site's data (site-access.test.mjs) leave it out and answer for the content store themselves)
export function makeCtx({ seed = {}, env = {}, llm = null, clock = undefined } = {}) {
  return { store: memStore(seed, clock ? { clock } : {}), env: { SL_TEST_ACCESS: 'yes', ...env }, llm, ...(clock ? { clock } : {}), siteFetch: async () => new Response('', { status: 200 }), skillFetch: async () => new Response(null, { status: 200 }), assets: { json: async (p) => { throw new Error(`asset ${p} not found (test)`); } } };
}
export const post = (ctx, route, body = {}, extra = {}) => handle({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);

// a thread as the reply leaves it: the designer's request, then Stardust's answer with a change (a style, plus an insert and a script only
// the model may write) and its tuner set
export const MODEL_OPS = () => [{ op: 'style', css: '.ev-hero h1 { font-size: 64px; }' },
  { op: 'insert', parent: '.ev-hero', position: 'beforeend', html: '<div class="sl-glow"></div>' },
  { op: 'script', js: '(() => { window.__slStop["p_seed1"] = () => {}; })()' }];
export const TUNERS = () => [{ label: 'Title size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 10, max: 160, step: 1, value: 64, from: 64 }];
export function seedThread({ proposal = true, tuners = true, reach = null, id = 't_seed1' } = {}) {
  const e = { id: 'e_star1', author: 'stardust', text: 'Made the title bigger.', at: '2026-11-10T10:00:01.000Z' };
  if (proposal) e.proposal = { id: 'p_seed1', ops: MODEL_OPS(), note: 'Made the title bigger.', ...(reach ? { reach } : {}) };
  if (tuners) e.tuners = TUNERS();
  return { id, sourceId: null, kind: 'designer', selector: '.ev-hero h1', label: 'Title', quiet: false, createdAt: '2026-11-10T10:00:00.000Z', resolved: false,
    entries: [{ id: 'e_des1', author: 'designer', text: 'Make the title bigger', at: '2026-11-10T10:00:00.000Z' }, e] };
}
export const stored = async (ctx, key = THREADS_KEY) => ctx.store.get(key);
// the server logs each reply and tuner call: silent while a test runs
export async function quiet(fn) { const { log, error } = console; console.log = () => {}; console.error = () => {}; try { return await fn(); } finally { console.log = log; console.error = error; } }
// a message's words as one text, whether it was sent as a text or as blocks (a call's unchanging part is a block of its own: cache.mjs)
export const wordsOf = (content) => (typeof content === 'string' ? content : (content || []).map((b) => b.text || '').join('\n\n'));

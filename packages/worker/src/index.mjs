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
// Stardust on Cloudflare Workers: the API (packages/server) with its state in KV, and the overlay's scripts as static assets.
// The memory (packages/server/src/memorydb.mjs) in a D1 database when the Worker has one bound as SL_MEMORY, else under each browser's space in KV.
// Deploy your own (README): copy wrangler.example.jsonc to wrangler.jsonc, create the KV namespace, set the model key as a secret
// (npx wrangler secret put ANTHROPIC_API_KEY), then npm run deploy. With no sign-in (the default auth) a Worker answers nobody: it is never
// "this computer". Open it on purpose: a passcode (SL_CODE, asked for every model call), or SL_OPEN=1 (anyone may use it and spend the key),
// or give makeWorker an auth that signs people in. Forwarded auth uses SL_FORWARD_SECRET and optionally SL_FORWARD_SECRET_NEXT; each is
// 32 to 256 characters in the documented grammar. makeWorker() takes what a host adds: an auth, modules, profiles, a wrapper around the handler,
// and forwarded: true when a trusted service sends its secret and the signed-in person's token.
import { createHandler } from '../../server/src/handlers.mjs';
import { bearerOf, FORWARDED_DENIED, FORWARDED_HEADER, FORWARDED_UNCONFIGURED, forwardingDigests, forwardingMatches, forwardingOf, withoutForwarding } from '../../server/src/auth-forwarded.mjs';
import { ADOBE_TOKEN_HEADER, pageHeaders } from '../../server/src/auth-ims.mjs';
import { client } from '../../server/src/client.mjs';
import { queryOf } from '../../server/src/query.mjs';
import { parsePath, proxyRequest, fromCopy, injectFor } from '../../server/src/proxy.mjs';
import { engineProxy, requestStore, kvStore } from './engine-proxy.mjs';

const withoutTest = (env) => { if (!env || !('SL_TEST_ACCESS' in env)) return env; const { SL_TEST_ACCESS: _t, ...shown } = env; return shown; };
const withoutForwardedHeader = (request) => { const headers = new Headers(request.headers); headers.delete(FORWARDED_HEADER); return new Request(request, { headers }); };

export function makeWorker({ auth, modules = [], profiles, wrap = (h) => h, requestExtras = () => ({}), routes = null, headers: allow = [], forwarded = false } = {}) {
  if (forwarded !== false && forwarded != null && forwarded !== true) throw new Error('forwarded must be true');
  if (forwarded === true && auth?.forwarded !== true) throw new Error('forwarded needs an auth marked forwarded: true');
  const handle = wrap(createHandler({ auth, modules, profiles }));
  const setup = forwardingOf(forwarded, {});
  // With forwarding, the service's headers cannot be allowed for another origin, even when the host's headers option names them.
  const allowed = setup.on ? allow.flatMap((h) => String(h).split(',')).map((h) => h.trim()).filter((h) => h && !['*', 'authorization', FORWARDED_HEADER].includes(h.toLowerCase())) : allow;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': ['content-type', 'x-sl-session', ...allowed].join(', '), 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url), api = url.pathname.startsWith('/api/'), forwarding = forwardingOf(forwarded, env);
      // (a test's own answer about who reads a site is a developer's computer's only: a Worker never hands it on, site-access.mjs)
      const shownEnv = withoutTest(withoutForwarding(env, forwarding.names)), hasAuthorization = request.headers.has('authorization'), hasForwarding = request.headers.has(FORWARDED_HEADER);
      if (forwarding.on && (hasAuthorization || hasForwarding) && !forwarding.valid) return json({ error: FORWARDED_UNCONFIGURED }, 503);
      let trusted = false; if (forwarding.on && (hasAuthorization || hasForwarding)) {
        const matches = await forwardingMatches(request.headers.get(FORWARDED_HEADER), await forwardingDigests(forwarding.secrets)); trusted = hasForwarding && matches;
        if (!trusted) return json({ error: FORWARDED_DENIED }, 403);
      }
      const shownRequest = forwarding.on && hasForwarding ? withoutForwardedHeader(request) : request;
      // Without forwarding, a preflight gets back the headers it asks for. With forwarding, it gets only the configured allowed headers,
      // never the service's authorization or forwarding header.
      if (request.method === 'OPTIONS') { const asked = request.headers.get('access-control-request-headers'); return new Response(null, { status: 204, headers: { ...cors, ...(!setup.on && asked ? { 'access-control-allow-headers': pageHeaders(asked) } : {}) } }); }
      if (routes) { const r = await routes(shownRequest, shownEnv, ctx, { cors, json }); if (r) return r; }
      if (api) {
        const route = url.pathname.slice(5); const body = request.method === 'POST' ? await shownRequest.json().catch(() => ({})) : {};
        // (an address that names the page, the space or the board more than once is refused here: query.mjs)
        const asked = queryOf(url.searchParams); if (asked.error) return json({ error: asked.error }, 400);
        const query = asked.query; if (trusted) delete query.sls; const bearer = trusted ? (hasAuthorization ? bearerOf(request.headers.get('authorization')) : '') : undefined;
        const store = requestStore(shownEnv, kvStore(shownEnv.SL_STATE));
        const assets = { json: async (p) => { const r = await shownEnv.ASSETS.fetch(new URL(p, request.url)); if (!r.ok) throw new Error(`asset ${p}: ${r.status}`); return r.json(); } };
        const llm = await client(shownEnv); const waitUntil = (job) => ctx.waitUntil(job);
        const handed = { method: request.method, route, body, query, ...(trusted ? { bearer } : { sessionId: request.headers.get('x-sl-session') }), local: false, from: request.headers.get('origin') || '', ip: request.headers.get('cf-connecting-ip') || '', checked: request.headers.get('x-sl-checked') === '1', ...(await requestExtras(shownRequest, shownEnv)), ...(trusted ? {} : { adobeToken: request.headers.get(ADOBE_TOKEN_HEADER) || undefined }) };
        if (trusted) { handed.bearer = bearer; delete handed.sessionId; handed.query = query; } else if (forwarding.on) delete handed.bearer;
        // A forwarded module uses ctx.user.token. It does not get the raw request, which also carries the page's session header and sls.
        // (the whole answer is held by waitUntil: a caller who has gone, a page reloaded, must not stop it in the middle of a page's turn)
        const answer = Promise.resolve(handle(handed, { store, db: shownEnv.SL_MEMORY || null, assets, llm, env: shownEnv, ...(trusted ? {} : { request: shownRequest }), origin: url.origin, waitUntil, engine: engineProxy(shownEnv) }));
        ctx.waitUntil(answer.then(() => {}, () => {})); const r = await answer;
        if (r.job) ctx.waitUntil(r.job);
        if (r.stream) { const { readable, writable } = new TransformStream(); const w = writable.getWriter(); const enc = new TextEncoder();
          // a page gone (reloaded) does not stop the answer: writes to it fail quietly, and the Worker stays up until the answer is kept
          const send = (ev) => w.write(enc.encode(`data: ${JSON.stringify(ev)}\n\n`)).catch(() => {});
          ctx.waitUntil((async () => { try { for await (const ev of r.stream) send(ev); } catch (e) { send({ type: 'error', message: String(e?.message || e).slice(0, 300) }); } await w.close().catch(() => {}); })());
          return new Response(readable, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', ...cors } }); }
        if (r.raw) return new Response(Uint8Array.from(atob(r.raw.data), (c) => c.charCodeAt(0)), { status: r.status, headers: { 'content-type': r.raw.type, 'cache-control': r.raw.immutable ? 'public, max-age=31536000, immutable' : 'no-store', ...cors } });
        if (r.status === 204) return new Response(null, { status: 204, headers: cors });
        return json(r.body, r.status);
      }
      // the hosted copy of any page (SL_PROXY=on): it drops the page's CSP, so it is off by default and never for a public Worker
      if (shownEnv.SL_PROXY === 'on') { const copy = parsePath(url.pathname); if (copy) return proxyRequest(shownRequest, { ...copy, search: url.search, inject: injectFor(copy) });
        const back = fromCopy(shownRequest, url); if (back) return back; }
      return shownEnv.ASSETS.fetch(shownRequest);
    },
  };
}

export default makeWorker();

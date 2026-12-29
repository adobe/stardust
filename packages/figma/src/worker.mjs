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
// Refine in Figma on a Worker host: the routes that are not the API's JSON (makeWorker({ routes })). Figma's capture script, cached at the
// edge for a day; an image swapped in Figma, kept in KV (SL_STATE) for the capture it is for, under a name made from its content
// (image.mjs), and served from here. Returns null for any other path.
//   makeWorker({ modules: [figmaModule()], routes: (request, env, ctx, tools) => figmaWorkerRoutes(request, env, ctx, tools) })
import { rawHeaders } from '../../server/src/raw-answer.mjs';
export const FIGMA_CAPTURE = 'https://mcp.figma.com/mcp/html-to-design/capture.js';
import { IMG_TYPES, takeImage, imageBodyTooLong, imageTooLong } from './image.mjs';
export { IMG_TYPES };
export async function figmaWorkerRoutes(request, env, ctx, { cors = {} } = {}) {
  const url = new URL(request.url); const p = url.pathname;
  if (p === '/api/figma/capture.js' || p === '/figma/capture.js') { const cache = caches.default; const key = new Request(FIGMA_CAPTURE); let r = await cache.match(key);
    if (!r) { const up = await fetch(FIGMA_CAPTURE); if (!up.ok) return new Response(`Figma capture script: HTTP ${up.status}`, { status: 502, headers: cors }); r = new Response(await up.text(), { headers: { 'content-type': 'text/javascript', 'cache-control': 'public, max-age=86400' } }); ctx.waitUntil(cache.put(key, r.clone())); }
    return new Response(r.body, { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-store', ...cors } }); }
  if (p === '/api/figma/image' && request.method === 'POST') { const no = (r) => Response.json({ error: r.error }, { status: r.status, headers: cors }); if (imageBodyTooLong(request.headers.get('content-length'), env)) return no(imageTooLong(env));
    const body = await request.json().catch(() => ({})); if (env.SL_CODE && body.code !== env.SL_CODE) return Response.json({ error: 'passcode' }, { status: 401, headers: cors });
    // (the store as the API has it: a capture is the JSON the module wrote; a picture ends after its time, a capture's list of them with it)
    const store = { get: (k) => env.SL_STATE.get(k, 'json'), put: (k, v, o) => env.SL_STATE.put(k, JSON.stringify(v), o?.ttl > 0 ? { expirationTtl: Math.max(60, Math.round(o.ttl)) } : undefined) };
    const r = await takeImage(store, env, body, (im) => store.put(`figma-img:${im.name}`, { type: im.type, data: im.data }, { ttl: im.ttl }));
    return r.error ? no(r) : Response.json({ url: `${url.origin}/api/figma/img/${r.name}.${r.ext}` }, { headers: cors }); }
  const m = /^\/api\/figma\/img\/([a-f0-9]{16,64})\.(png|jpg|gif|webp)$/.exec(p);
  if (m) { const v = await env.SL_STATE.get(`figma-img:${m[1]}`, 'json'); if (!v) return new Response('not found', { status: 404, headers: cors }); const bin = Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0)); return new Response(bin, { headers: rawHeaders({ type: v.type, immutable: true }, cors) }); }
  return null;
}

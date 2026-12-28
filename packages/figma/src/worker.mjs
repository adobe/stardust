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
// edge for a day; an image swapped in Figma, kept in KV (SL_STATE) by its hash and served from here. Returns null for any other path.
//   makeWorker({ modules: [figmaModule()], routes: (request, env, ctx, tools) => figmaWorkerRoutes(request, env, ctx, tools) })
import { rawHeaders } from '../../server/src/raw-answer.mjs';
export const FIGMA_CAPTURE = 'https://mcp.figma.com/mcp/html-to-design/capture.js';
export const IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
export async function figmaWorkerRoutes(request, env, ctx, { cors = {} } = {}) {
  const url = new URL(request.url); const p = url.pathname;
  if (p === '/api/figma/capture.js' || p === '/figma/capture.js') { const cache = caches.default; const key = new Request(FIGMA_CAPTURE); let r = await cache.match(key);
    if (!r) { const up = await fetch(FIGMA_CAPTURE); if (!up.ok) return new Response(`Figma capture script: HTTP ${up.status}`, { status: 502, headers: cors }); r = new Response(await up.text(), { headers: { 'content-type': 'text/javascript', 'cache-control': 'public, max-age=86400' } }); ctx.waitUntil(cache.put(key, r.clone())); }
    return new Response(r.body, { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-store', ...cors } }); }
  if (p === '/api/figma/image' && request.method === 'POST') { const body = await request.json().catch(() => ({})); if (env.SL_CODE && body.code !== env.SL_CODE) return Response.json({ error: 'passcode' }, { status: 401, headers: cors });
    const hash = String(body.hash || ''); if (!/^[a-f0-9]{16,64}$/.test(hash) || typeof body.data !== 'string' || body.data.length > 20e6) return Response.json({ error: 'image needs a hash and data' }, { status: 400, headers: cors });
    const head = atob(body.data.slice(0, 24)); const ext = head.charCodeAt(0) === 0x89 ? 'png' : head.charCodeAt(0) === 0xff ? 'jpg' : head.startsWith('GIF8') ? 'gif' : head.slice(8, 12) === 'WEBP' ? 'webp' : null; if (!ext) return Response.json({ error: 'not an image' }, { status: 400, headers: cors });
    await env.SL_STATE.put(`figma-img:${hash}`, JSON.stringify({ type: IMG_TYPES[ext], data: body.data }), { expirationTtl: 30 * 86400 /* an uploaded image is kept 30 days */ }); return Response.json({ url: `${url.origin}/api/figma/img/${hash}.${ext}` }, { headers: cors }); }
  const m = /^\/api\/figma\/img\/([a-f0-9]{16,64})\.(png|jpg|gif|webp)$/.exec(p);
  if (m) { const v = await env.SL_STATE.get(`figma-img:${m[1]}`, 'json'); if (!v) return new Response('not found', { status: 404, headers: cors }); const bin = Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0)); return new Response(bin, { headers: rawHeaders({ type: v.type, immutable: true }, cors) }); }
  return null;
}

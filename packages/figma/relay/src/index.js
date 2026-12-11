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
// The Figma relay (../../README.md, "On a Worker host"). The hosted API can't hold a page's line open across requests, so each space +
// page gets a Durable Object: pages connect to it over a WebSocket (hibernating while idle), the API posts the designer's
// Figma edits to it (broadcast) and asks the page what it shows for the self-test (ask, answered over the same socket).
// The API's calls carry the shared secret; a page only needs the key (space + page), which is as private as the space.
import { DurableObject } from 'cloudflare:workers';

export class Line extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.waiting = new Map(); }
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/ws') { const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server); return new Response(null, { status: 101, webSocket: client }); }
    const pages = this.ctx.getWebSockets();
    if (pathname === '/broadcast') { const ev = await request.text(); let n = 0; for (const ws of pages) { try { ws.send(ev); n += 1; } catch { /* closing */ } } return Response.json({ listening: n }); }
    if (pathname === '/ask') { const q = await request.json(); if (!pages.length) return Response.json({ error: 'the page is not open' });
      const answer = new Promise((resolve) => { const t = setTimeout(() => { this.waiting.delete(q.id); resolve({ error: 'the page did not answer (is it open?)' }); }, 3500); this.waiting.set(q.id, (r) => { clearTimeout(t); resolve(r); }); });
      for (const ws of pages) { try { ws.send(JSON.stringify({ type: 'probe', ...q })); } catch { /* closing */ } } return Response.json(await answer); }
    return new Response('not found', { status: 404 });
  }
  webSocketMessage(ws, message) { let m; try { m = JSON.parse(message); } catch { return; } if (m.type !== 'probe-result') return; const w = this.waiting.get(m.id); if (w) { this.waiting.delete(m.id); w(m.result || {}); } }
  webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch { /* already closed */ } }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url); const key = url.searchParams.get('key') || '';
    if (!key || key.length > 600) return new Response('a key is needed', { status: 400 });
    if (url.pathname === '/ws') { if (request.headers.get('upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 }); }
    else if (!env.SL_RELAY_SECRET || request.headers.get('x-sl-relay') !== env.SL_RELAY_SECRET) return new Response('forbidden', { status: 403 });
    return env.LINES.get(env.LINES.idFromName(key)).fetch(request);
  },
};

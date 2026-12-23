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
// The overlay's forwarded sign-in: the browser calls the host under a path of
// its own origin; the host forwards to a stand-in API, adds authorization, and drops x-sl-session.
//   node forwarded.mjs
//   node forwarded.mjs --headed
import http from 'node:http';
import path from 'node:path';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { servedOverlay } from '../../packages/overlay/served.mjs';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '../..');
const OUT = path.join(HERE, 'out/forwarded'); const PREFIX = '/stand-in/overlay';
const HEADED = process.argv.includes('--headed'); const MATCH = process.env.FORWARDED_STEP || ''; const SESSION = `as_${'5e'.repeat(24)}`;
let hostBase = ''; let apiBase = '';
// (E2E_UI=next: the page's script element asks for the interface being built, docs/NEXT.md; the stand-in API keeps nothing off)
const UI = process.env.E2E_UI === 'next' ? ' data-ui="next"' : '';
const allSockets = new Set();
const state = { all: 0, fail: {}, assetFail: {}, me: 'person', identify: 'ok', busy: false, component: false, direct: false, directFlow: false, directRun: null, optelSource: null, replyResult: false, bodyFirst: false, fixList: [], addons: [], entry: null, board: [], hold: null, bodyHold: null, resourceHold: null, scriptHold: null, libraryRows: [], hostReqs: [], apiReqs: [], resources: [], beacons: [], sockets: [], streamCancelled: false, replyCancelled: false };
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const bodyOf = (req) => new Promise((resolve) => { let text = ''; req.on('data', (c) => { text += c; }); req.on('end', () => { try { resolve(text ? JSON.parse(text) : {}); } catch { resolve({ raw: text }); } }); });
const reset = (next = {}) => Object.assign(state, { all: 0, fail: {}, assetFail: {}, me: 'person', identify: 'ok', busy: false, component: false, direct: false, directFlow: false, directRun: null, optelSource: null, replyResult: false, bodyFirst: false, fixList: [], addons: [], entry: null, board: [], hold: null, bodyHold: null, resourceHold: null, scriptHold: null, libraryRows: [], hostReqs: [], apiReqs: [], resources: [], beacons: [], sockets: [], streamCancelled: false, replyCancelled: false, ...next });
const holding = (route, at = 1) => { const h = { route, at, seen: 0 }; h.here = new Promise((resolve) => { h.arrived = resolve; }); h.go = new Promise((resolve) => { h.release = resolve; }); h.done = new Promise((resolve) => { h.finished = resolve; }); return h; };
const resourceHolding = (part, at = 1) => holding(part, at);
async function held(h, name, res) {
  if (!h || !name.includes(h.route) || ++h.seen !== h.at) return;
  h.arrived(); res.once('finish', h.finished); await h.go;
}

async function apiAnswer(req, res) {
  const u = new URL(req.url, apiBase); const route = u.pathname.slice('/api/'.length); const body = req.method === 'POST' ? await bodyOf(req) : {};
  const got = { route, method: req.method, url: req.url, headers: { ...req.headers }, body }; state.apiReqs.push(got);
  if (got.headers.authorization !== 'Bearer forwarded-smoke-token') return json(res, 401, { error: 'the host did not sign this call' });
  if (got.headers['x-sl-session']) return json(res, 400, { error: 'the host forwarded x-sl-session' });
  if (state.hold?.route === route) { const h = state.hold; await held(h, route, res); if (h.seen === h.at && state.hold === h) state.hold = null; }
  if (route === 'auth/me') {
    const me = Array.isArray(state.me) ? state.me.shift() : state.me;
    if (me === 'network') return res.destroy();
    if (me === 401) return json(res, 401, { error: 'ended' });
    if (me === 404) return json(res, 404, { error: 'no person service' });
    if (me === 503) return json(res, 503, { error: 'identity unavailable' });
    return json(res, 200, { name: 'Signed-in person', first: 'Signed-in', email: 'person@example.test', exp: Date.now() + 3600e3 });
  }
  const failed = state.fail[route]; if (failed === 'network') return res.destroy(); const status = failed?.status || state.all;
  if (status) {
    if (failed && 'raw' in failed) { res.writeHead(status, { 'content-type': failed.type || 'text/plain', 'cache-control': 'no-store' }); return res.end(failed.raw); }
    return json(res, status, failed?.body || { error: status === 401 ? 'ended' : 'could not check sign-in' });
  }
  if (route === 't') { state.beacons.push(got.headers['sec-fetch-mode'] || ''); res.writeHead(204); return res.end(); }
  if (route === 'auth/config') return json(res, 200, { required: true, signIn: `${hostBase}/sign-in`, label: 'Sign in' });
  if (route === 'identify') {
    if (state.identify === 503) return json(res, 503, { error: '<b>API maintenance</b> '.repeat(30) });
    const at = new Date(Date.now() - 1000).toISOString();
    const redesign = state.direct ? [{ id: 't_redesign', kind: 'designer', selector: 'h1', label: 'Title', createdAt: at,
      entries: [{ id: 'e_redesign', author: 'stardust', text: 'A direction', at, redesign: { name: 'Direction', thumbnail: '/api/card-thumb.png', draftUrl: `${hostBase}/page` } }] }] : [];
    return json(res, 200, { page: { id: 'forwarded-smoke', name: 'Forwarded smoke', generic: true, ...(state.component ? { component: 'hero' } : {}), ...(state.directFlow ? { flow: 'direct' } : {}), ...(state.direct ? { draft: true, run: true } : {}) },
      threads: state.busy ? [{ id: 't_busy', kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries: [{ id: 'e_busy', author: 'designer', text: 'Change it', at }], busy: { at, agent: 'stardust' } }] : [],
      views: [], off: [], addons: state.addons, ...(redesign.length ? { threads: redesign } : {}) });
  }
  if (route === 'components') return json(res, 200, { blocks: { hero: { name: 'Hero', path: '/page', usedOn: ['/'], doc: {}, dims: [{ key: 'theme', name: 'Theme', default: 'default', values: [{ id: 'default', label: 'Default', classes: [] }] }], instances: [{ values: { theme: 'default' }, other: [], page: 'Home', from: '/' }] } } });
  if (route === 'direct/run') return json(res, 200, { run: state.directRun || { name: 'Direction', draftUrl: `${hostBase}/page`, steps: [{ kind: 'designs', done: 'Done', skel: 10, hold: 0, scroll: 0, base: '/api/direct', designs: [{ id: 'd1', name: 'One', img: '/one.png', gen: '/one.json', line: '', built: false }], thumbs: [] }] } });
  if (route === 'reply' || route === 'net-stream' || route === 'optel/read' || route === 'optel/issues' || route === 'fix') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    if (route === 'net-stream') res.once('close', () => { if (!res.writableEnded) state.streamCancelled = true; });
    if (route === 'reply') res.once('close', () => { if (!res.writableEnded) state.replyCancelled = true; });
    if (state.bodyFirst && state.bodyHold?.route === route) res.write('data: {"type":"thinking","text":"first"}\n\n');
    if (state.bodyHold?.route === route) { res.flushHeaders(); const h = state.bodyHold; await held(h, route, res); if (h.seen === h.at && state.bodyHold === h) state.bodyHold = null; }
    if (route === 'optel/read') res.write(`data: ${JSON.stringify({ type: 'pack', pack: { total: 100, byDevice: { desktop: { bundles: 100, estViews: 100, deviceShare: 1, channels: [], views: [], dict: [], days: 1, path: '/', device: 'desktop' }, mobile: { bundles: 0, deviceShare: 0 } }, domain: 'example.test', path: '/', days: 1 } })}\n\n`);
    else if (route === 'optel/issues') res.write(`data: ${JSON.stringify({ type: 'result', threads: [], summary: 'Read.' })}\n\n`);
    else if (route === 'reply' && state.replyResult) { const at = new Date().toISOString(); const proposal = { id: 'p_reach', note: 'Reach', shown: true, reach: { level: 'block', block: 'hero' }, ops: [{ op: 'style', css: '.hero { outline: 1px solid red; }' }] }; const entry = { id: 'e_reach', author: 'stardust', text: 'Changed.', at, proposal };
      res.write(`data: ${JSON.stringify({ type: 'result', entry, thread: { id: body.threadId, kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries: [entry] } })}\n\n`); }
    else res.write('data: {"type":"text","text":"ok"}\n\n'); return res.end(); }
  if (route === 'site/changes') return json(res, 200, { changes: [] });
  if (route === 'board/entry') return json(res, 200, { entry: state.entry });
  if (route === 'board') return json(res, 200, { board: state.board });
  if (route === 'threads' && req.method === 'POST') return json(res, 200, { thread: { id: 't_smoke', kind: 'designer', selector: body.selector, selectors: body.selectors, offset: body.offset, label: body.label, createdAt: new Date().toISOString(), entries: [] } });
  if (route === 'threads') return json(res, 200, { threads: [] });
  if (route === 'optel/source') return json(res, 200, state.optelSource || {});
  if (route === 'fix/list') return json(res, 200, { fixes: state.fixList });
  return json(res, 200, {});
}

const apiServer = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) return apiAnswer(req, res).catch((e) => { res.writeHead(500); res.end(String(e.stack || e)); });
  res.writeHead(404); res.end('not found');
});

const addon = `<script>
window.__slAddons=[{name:'forwarded-smoke',setup(kit){window.__forwardedKit=kit;return{ready(){window.__addonTicks=0;
const timer=setInterval(()=>{window.__addonTicks++;kit.api('addon/tick',{});},100);
kit.signIn.onEnded?.(()=>clearInterval(timer));},keep(){window.__keepStarted=(window.__keepStarted||0)+1;return window.__keepPromise},reset(){window.__addonReset=(window.__addonReset||0)+1}}}}];
</script>`;
const editAddon = `<script>window.__slAddons=[{name:'edit-smoke',setup(kit){window.__forwardedKit=kit;return{tools(){return'<button class="ed" title="Edit">Edit</button>'}}}}];</script>`;
const page = (kind, origin) => {
  const marked = kind === 'marked' ? ' data-stardust-extension' : ''; const manual = ['mount', 'mount-headers', 'manual', 'manual-host'].includes(kind);
  const forwarded = !['plain', 'plain-addon', 'plain-addon-frame', 'plain-frame', 'empty', 'capital', 'custom'].includes(kind); const add = ['addon', 'addon-fail', 'mount-headers', 'origin', 'inline', 'plain-addon', 'plain-addon-frame'].includes(kind) ? addon : kind === 'edit' ? editAddon : '';
  const auth = kind === 'empty' ? ' data-auth=""' : kind === 'capital' ? ' data-auth="Forwarded"' : forwarded ? ' data-auth="forwarded"' : '';
  const custom = kind === 'custom' ? `<script>Stardust.mount({api:'${origin}${PREFIX}',mode:'viewer',fetch:(url,init)=>{window.__customFetches.push(String(url));return window.__nativeFetch(url,init)}})</script>` : '';
  const siteScript = kind === 'library' ? '<script type="application/json" src="/scripts/scripts.js"></script>' : '';
  const hostObject = kind === 'manual-host' ? '<script>window.Stardust={host:true};</script>' : '';
  const api = kind === 'origin' ? origin : `${origin}${PREFIX}`;
  const pageUrl = /frame/.test(kind) ? "location.origin+'/page?kind=frame'" : "'https://page.example.test/hello'";
  return `<!doctype html><html${marked}><head><meta charset="utf-8"><title>Forwarded smoke</title></head><body>
${state.direct ? '<div id="sl-veil"></div>' : ''}<main><div class="section" data-section-status="loaded"><div class="hero block" data-block-name="hero" data-block-status="loaded"><div><div><h1>Host page</h1><p>The page is signed in by its host.</p><img alt="A square" width="100" height="80" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='80'%3E%3Crect width='100' height='80' fill='%23999'/%3E%3C/svg%3E"></div></div></div></div></main>${add}
<script>window.__extensionWanted=0;window.__rendererCalls=0;document.addEventListener('stardust:extension-wanted',()=>window.__extensionWanted++);window.__SL_PAGE_URL=${pageUrl};</script>
${hostObject}${siteScript}${kind === 'inline' ? '' : `<script src="${PREFIX}/overlay.js" data-api="${api}" data-mode="viewer"${UI}${auth}${manual || kind === 'custom' ? ' data-manual' : ''}></script>`}
${['mount', 'mount-headers'].includes(kind) ? `<script>Stardust.mount({api:'${api}',mode:'viewer',auth:'forwarded',transport:'bridge',pageUrl:window.__SL_PAGE_URL${kind === 'mount-headers' ? ",headers:{'x-sl-session':'mount-supplied'}" : ''}})</script>` : ''}
${custom}
</body></html>`;
};
const hostServer = http.createServer(async (req, res) => {
  const u = new URL(req.url, hostBase || 'http://127.0.0.1');
  const origin = `http://${req.headers.host}`;
  if (u.pathname === '/page') { if (u.searchParams.get('refuse') === '1') return json(res, 401, { error: 'page refused' }); await held(state.resourceHold, req.url, res); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page(u.searchParams.get('kind') || 'tag', origin)); }
  if (u.pathname === '/test-sync') { res.writeHead(204); return res.end(); }
  if (u.pathname === '/page.plain.html') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<div><div class="hero"><h1>Host page</h1></div></div>'); }
  if (u.pathname === '/tools/sidekick/library.json') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); return json(res, 200, { data: state.libraryRows }); }
  if (u.pathname === '/library.plain.html') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<div><div class="hero"><h2>Default</h2></div></div><div><div class="hero dark"><h2>Dark</h2></div></div>'); }
  if (u.pathname === '/blocks/hero/manifest.json') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); return json(res, 200, { variants: { default: 'Default', dark: 'Dark' } }); }
  // These preview and site-script names are the literal names libDetect and the site loader recognize; other fixtures stay neutral.
  if (u.pathname === '/scripts/scripts.js') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end('export const smoke = true;'); }
  if (u.pathname === '/scripts/aem.js') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end(`export function decorateButtons(){} export function decorateIcons(){} export function decorateSections(){} export function decorateBlocks(){} export async function loadSections(area){window.__rendererCalls++;const b=area.querySelector('.hero');await fetch('/blocks/hero/hero.js?variant='+encodeURIComponent([...b.classList].filter(x=>x!=='hero').join('-')||'default'));}`); }
  if (u.pathname === '/blocks/hero/hero.js') { state.resources.push(req.url); await held(state.resourceHold, req.url, res); res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end(''); }
  if (u.pathname === '/other-service') return json(res, 401, { error: 'The other service refused the call.' });
  if (u.pathname === '/unrelated.png') { state.resources.push(req.url); res.writeHead(503, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end('unavailable'); }
  if (u.pathname === `${PREFIX}/overlay.js`) { const failed = state.assetFail[u.pathname]; if (failed) { res.writeHead(failed); return res.end('unavailable'); }
    res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end(await servedOverlay(path.join(ROOT, 'packages/overlay/src'))); }
  if (u.pathname === `${PREFIX}/late.js` || u.pathname === '/late.js') { state.resources.push(req.url); const failed = state.assetFail[u.pathname]; if (failed) { res.writeHead(failed); return res.end('unavailable'); } const h = state.scriptHold; if (h) { h.arrived(); await h.go; if (state.scriptHold === h) state.scriptHold = null; }
    if (h) res.once('finish', h.finished);
    res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end("Stardust.use({name:'loaded-late',setup(){window.__loadedLate=(window.__loadedLate||0)+1;return{}}});"); }
  if (u.pathname === `${PREFIX}/missing.js` || u.pathname === '/missing.js') { state.resources.push(req.url); res.writeHead(404); return res.end('not found'); }
  if (u.pathname === `${PREFIX}/api/net-stream-cancel`) { state.hostReqs.push({ route: 'net-stream-cancel', method: req.method, url: req.url, headers: { ...req.headers }, body: {} });
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.flushHeaders(); res.once('close', () => { if (!res.writableEnded) state.streamCancelled = true; });
    await held(state.bodyHold, 'net-stream-cancel', res); res.write('data: {"type":"text","text":"late"}\n\n'); return res.end(); }
  if (((u.pathname.startsWith(`${PREFIX}/api/direct/`) || u.pathname.startsWith('/api/direct/')) && /\.(json|png)$/.test(u.pathname)) || u.pathname.startsWith(`${PREFIX}/api/card-thumb`) || u.pathname.startsWith('/api/card-thumb') || u.pathname.startsWith('/cases/')) {
    state.resources.push(req.url); await held(state.resourceHold, req.url, res); const failed = state.assetFail[u.pathname]; if (failed === 'network') return res.destroy();
    if (failed && typeof failed === 'object') { res.writeHead(failed.status || 500, { 'content-type': failed.type || 'text/plain', 'cache-control': 'no-store' }); return res.end(failed.raw || ''); }
    if (failed) return json(res, failed, { error: 'ended' }); if (u.pathname.endsWith('.json')) return json(res, 200, { w: 1, parts: [] });
    res.writeHead(200, { 'content-type': 'image/png' }); return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
  }
  if (u.pathname.startsWith(`${PREFIX}/api/`) || u.pathname.startsWith('/api/')) {
    const body = await bodyOf(req); const route = u.pathname.slice(u.pathname.startsWith('/api/') ? '/api/'.length : `${PREFIX}/api/`.length);
    const rec = { route, method: req.method, url: req.url, headers: { ...req.headers }, body }; state.hostReqs.push(rec); // (rec.answered: the API's answer went back)
    const headers = { ...req.headers, authorization: 'Bearer forwarded-smoke-token', host: new URL(apiBase).host };
    delete headers['x-sl-session']; delete headers['content-length'];
    if (state.identify === 'network' && route === 'identify') return res.destroy();
    const ac = new AbortController(); const abort = () => { if (!res.writableEnded) ac.abort(); }; res.once('close', abort);
    try { const answer = await fetch(`${apiBase}/api/${route}${u.search}`, { method: req.method, headers, body: req.method === 'GET' ? undefined : JSON.stringify(body), signal: ac.signal });
      res.writeHead(answer.status, Object.fromEntries(answer.headers)); if (answer.body && answer.headers.get('content-type')?.includes('event-stream')) { res.flushHeaders(); for await (const chunk of answer.body) res.write(chunk); return res.end(); }
      return res.end(Buffer.from(await answer.arrayBuffer())); }
    catch { return res.destroy(); }
    finally { rec.answered = true; res.off('close', abort); }
  }
  res.writeHead(404); res.end('not found');
});
hostServer.on('upgrade', (req, socket) => {
  state.resources.push(req.url); if (state.fail.socket?.status === 401) { socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return; }
  const key = req.headers['sec-websocket-key']; const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const c = { socket, closed: false }; state.sockets.push(c); socket.on('data', (b) => { if ((b[0] & 15) === 8) c.closed = true; }); socket.on('close', () => { c.closed = true; }); socket.on('error', () => { c.closed = true; });
  allSockets.add(socket); socket.on('close', () => allSockets.delete(socket));
});
let browser; const results = []; let shot = 0; let lastOpenContext = null;
const fail = (message) => { throw new Error(message); };
const waitFor = async (page, test, what, timeout = 7000) => { const end = Date.now() + timeout; while (Date.now() < end) { if (await test()) return; await page.waitForTimeout(80); } fail(`timed out waiting for ${what}`); };
const request = (route, after = 0) => state.hostReqs.find((r, i) => i >= after && r.route === route);
async function open(kind = 'tag', options = {}) {
  const ctx = await browser.newContext({ viewport: options.viewport || { width: 1280, height: 800 } });
  lastOpenContext = ctx;
  try {
    await ctx.addInitScript(({ session, fast, beaconFalse, seedLib, noMap, holdTimer, bridge, trackAnimations, trackClock }) => {
      localStorage.setItem('sl:auth', session); window.__authIo = []; const P = Storage.prototype;
      for (const key of ['getItem', 'setItem', 'removeItem']) { const native = P[key]; P[key] = function (...args) { if (this === localStorage && args[0] === 'sl:auth') window.__authIo.push(`${key}:${args[0]}`); return native.apply(this, args); }; }
      if (fast) { const native = window.setTimeout; window.setTimeout = (fn, ms, ...args) => native(fn, ms >= 2000 ? 120 : ms, ...args); }
      if (holdTimer) { const nativeSet = window.setTimeout.bind(window), nativeClear = window.clearTimeout.bind(window); let held = null;
        window.setTimeout = (fn, ms, ...args) => { if (!held && ms === holdTimer) { const id = {}; held = { id, fn, args }; window.__releaseHeldTimer = () => { const h = held; if (!h) return; held = null; window.setTimeout = nativeSet; window.clearTimeout = nativeClear; h.fn(...h.args); }; return id; } return nativeSet(fn, ms, ...args); };
        window.clearTimeout = (id) => { if (held?.id === id) { held = null; window.__heldTimerCancelled = true; return; } nativeClear(id); }; }
      window.__nativeFetch = window.fetch.bind(window); window.__windowFetches = []; window.__customFetches = []; window.__localRefusals = 0; window.__objectUrls = 0;
      window.fetch = (...args) => { window.__windowFetches.push(String(args[0])); return window.__nativeFetch(...args); };
      if (bridge) { window.__SL_BRIDGE = {}; window.addEventListener('message', async (e) => { const m = e.data; if (e.source !== window || m?.__sl !== 'req') return;
        try { const r = await window.__nativeFetch(m.url, m.init); const bytes = await r.arrayBuffer(); if (m.binary) { const data = btoa(String.fromCharCode(...new Uint8Array(bytes))); window.postMessage({ __sl: 'res', id: m.id, done: true, status: r.status, dataUrl: `data:${r.headers.get('content-type') || 'application/octet-stream'};base64,${data}` }, '*'); }
          else window.postMessage({ __sl: 'res', id: m.id, done: true, status: r.status, text: new TextDecoder().decode(bytes) }, '*'); }
        catch (error) { window.postMessage({ __sl: 'res', id: m.id, done: true, error: error.message }, '*'); } }); }
      if (trackAnimations) { window.__designFades = 0; const animate = Element.prototype.animate; Element.prototype.animate = function (...args) { if (this.classList?.contains('dview')) window.__designFades++; return animate.apply(this, args); }; }
      if (trackClock) { window.__forwardedClockHandlers = 0; window.__forwardedClockAdds = 0; const add = Set.prototype.add, remove = Set.prototype.delete;
        Set.prototype.add = function (value) { const had = this.has(value), result = add.call(this, value); if (!had && value?.name === 'stopClock') { window.__forwardedClockHandlers++; window.__forwardedClockAdds++; } return result; };
        Set.prototype.delete = function (value) { const had = this.has(value), result = remove.call(this, value); if (had && value?.name === 'stopClock') window.__forwardedClockHandlers--; return result; }; }
      const objectUrl = URL.createObjectURL.bind(URL); URL.createObjectURL = (...args) => { window.__objectUrls++; return objectUrl(...args); };
      const NativeResponse = window.Response; window.Response = class extends NativeResponse { constructor(body, init) { if (init?.status === 401 && String(body).includes('Your sign-in has ended.')) window.__localRefusals++; super(body, init); } };
      if (seedLib !== undefined) sessionStorage.setItem(`sl:lib:${location.origin}`, JSON.stringify(seedLib));
      if (noMap) window.__SL_NOMAP = true;
      if (beaconFalse) Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: () => false });
    }, { session: SESSION, fast: !!options.fast, beaconFalse: kind === 'custom', seedLib: options.seedLib, noMap: !!options.noMap, holdTimer: options.holdTimer || 0, bridge: !!options.bridge, trackAnimations: !!options.trackAnimations, trackClock: !!options.trackClock });
    const page = await ctx.newPage(); if (options.openFail) throw new Error('deliberate open setup failure');
    const problems = []; const away = []; const requests = []; const pageBase = options.preview ? `http://main--repo--owner.aem.page:${new URL(hostBase).port}` : hostBase;
    if (options.admin) await ctx.route('https://admin.hlx.page/**', async (route) => { state.resources.push(route.request().url()); const h = state.resourceHold; if (h && route.request().url().includes(h.route) && ++h.seen === h.at) { h.arrived(); await h.go; h.finished(); if (state.resourceHold === h) state.resourceHold = null; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ plugins: [{ id: 'library', title: 'Library', url: '/tools/sidekick/library.json' }] }) }); });
    page.on('pageerror', (e) => problems.push(e.message)); page.on('request', (r) => { requests.push(r.url()); const u = new URL(r.url()); const allowed = r.url().startsWith(pageBase) || r.url().startsWith(hostBase) || (options.admin && r.url().startsWith('https://admin.hlx.page/')) || (options.allowAway && options.allowAway.some((x) => r.url().startsWith(x))); if (/^https?:$/.test(u.protocol) && !allowed) away.push(r.url()); });
    await page.goto(`${pageBase}/page?kind=${kind}${options.hash || ''}`);
    const $ = (selector) => page.locator(`#stardust-host ${selector}`);
    return { ctx, page, $, problems, away, requests };
  } catch (e) { await ctx.close(); throw e; }
}
const settle = async (x) => { await x.$(':is(.bar, .nx-bar)').filter({ visible: true }).first().waitFor({ timeout: 8000 }); await waitFor(x.page, () => Promise.resolve(!!request('site/changes')), 'site/changes'); };
const turn = (x) => x.page.evaluate(() => fetch('/test-sync').then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
const resumeHash = () => `#sl-reveal=x&sl-direct=${encodeURIComponent(JSON.stringify({ ask: 'x', ms: 0, at: Date.now(), blocks: 1, from: 0 }))}`;
const designsRun = (n = 1, base = '/api/direct') => ({ name: 'Direction', draftUrl: `${hostBase}/page`, steps: [{ kind: 'designs', done: 'Done', skel: 10, hold: 0, scroll: 0, base,
  designs: Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}`, name: `Design ${i + 1}`, img: `/image-${i + 1}.png`, gen: null, line: '', built: false })), thumbs: [] }] });
const buildRun = () => ({ name: 'Direction', draftUrl: `${hostBase}/page`, steps: [{ kind: 'build', done: 'Done', sections: ['Page'], skel: 10, hold: 0, scroll: 0, base: '/api/direct', img: '/image-1.png', gen: null, name: 'Built design' }] });
const gateText = (x) => x.$('.startwrap .start').filter({ visible: true }).first().innerText({ timeout: 5000 }).catch(() => '');
async function gate(x) {
  const text = await gateText(x); if (!/Your sign-in has ended\.[\s\S]*Reload the page to sign in again\./i.test(text)) fail(`the gate says ${JSON.stringify(text)}`);
  if (await x.$('.startwrap .start > .x').filter({ visible: true }).count()) fail('the gate has a close button');
  if (await x.$('.toastwrap .toast').count()) fail('a toast is shown beside the gate');
}
const focusFail = async (x, status = 401, failure = { body: { error: 'ended' } }) => {
  state.fail.board = { status, ...failure }; const before = state.hostReqs.length; await x.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(x.page, () => Promise.resolve(!!request('board', before)), `board ${status}`);
  if (status === 401 && failure.body?.error !== 'passcode') await waitFor(x.page, () => gateText(x).then((t) => /Your sign-in has ended/i.test(t)), 'the forwarded gate');
};
// The Ask, in both interfaces. Today: ⌘K opens the Ask bar, and a click on a part opens the ask card. With E2E_UI=next (docs/NEXT.md, "The
// one ask") there is one ask: above the toolbar when nothing is chosen, where ⌘K puts the cursor, and at the part that was clicked.
const NEXT = process.env.E2E_UI === 'next';
const ASK = NEXT ? '.nx-ask' : '.xaskbar'; const ASK_AT_PART = NEXT ? '.nx-ask[data-at="part"]' : '.xchip';
const askInput = async (x) => { await x.page.keyboard.press('Meta+K'); return x.$(`${ASK} textarea`); };
// The toolbar, in both interfaces. Today: .bar, with the person on it (.ims: shown where someone is known or being checked, its title
// says who) and the menu behind .more. With E2E_UI=next (docs/NEXT.md, "the toolbar"): .nx-bar, the person behind the Stardust mark
// (window.__slNext.bar().person, and the first rows of the mark's menu), the menu from the mark. A phone keeps today's toolbar whatever
// the switch says, so each helper asks the page which one it draws. What the steps check is the same in both
const nxBar = (x) => x.page.evaluate(() => typeof window.__slNext?.bar === 'function').catch(() => false);
const barOf = async (x) => ((await nxBar(x)) ? '.nx-bar' : '.bar');
const who = async (x) => { if (await nxBar(x)) { const p = await x.page.evaluate(() => window.__slNext.bar().person); const title = { signed: `Signed in as ${p.name}`, checking: 'Checking who is signed in', unknown: 'Who is signed in could not be checked' }[p.state] || ''; return { shown: !!title, on: p.state === 'signed', title }; }
  const b = x.$('.bar .ims'); return { shown: (await b.filter({ visible: true }).count()) > 0, on: (await x.$('.bar .ims.on').count()) > 0, title: (await b.getAttribute('title')) || '' }; };
const whoShown = (x) => who(x).then((p) => p.shown); const whoOn = (x) => who(x).then((p) => p.on);
// A card that asks the API for a picture: the picture's failure is what makes the overlay check who is signed in. Today's column draws an
// older redesign run's entry with its thumbnail. With E2E_UI=next the card draws no older redesign run (docs/NEXT.md, "The card and the
// panel"): the picture an entry has in the new card is the one an add-on's entry hook draws, so the step adds an add-on with that hook,
// opens the panel and the card (a card asks for its pictures only when it is open), and reads that the picture is drawn there. The
// address is the same either way (the API's own, /api/card-thumb.png), so the failure and the check that follows are the same
// With the switch on a step may ask for more (`o`; off, nothing of it is read and the card is the one above):
//   picture: another address for the entry's picture (one of another origin);
//   hand: the new card has a second kind of picture, which today's card has not: the two small pictures of a picture replaced by hand
//     (the one it was, and the one it is, whose address is the API's: the API keeps a dropped picture). `hand` is that address: the card
//     then holds both kinds, the comment having the entry a drop on the page's picture leaves;
//   seen: false where the picture's failure brings the gate, which closes the panel: the step then reads the request itself
const PICTURE = NEXT ? '.nx-card.open .smoke-pic img' : '.card img';
const handEntry = (eid, address) => ({ id: `${eid}_hand`, author: 'stardust', kind: 'hand', text: 'Edited on the page.',
  tuners: [{ label: 'Image', selector: 'img', property: 'image', kind: 'image', unit: '', min: 0, max: 0, step: 0, why: 'edited on the page', value: address, from: '' }] });
const pictureCard = async (x, tid, eid, o = {}) => {
  await x.page.evaluate(({ tid, eid, next, src, hand }) => {
    const s = window.__stardustLive.state; s.comments = true;
    if (next) window.Stardust.use({ name: 'forwarded-picture', setup: () => ({ entry: (t, e) => (e.smokePicture ? `<div class="smoke-pic"><img data-src="${e.smokePicture}" alt=""></div>` : null) }) });
    const entry = next ? { id: eid, author: 'stardust', text: 'Image', at: new Date().toISOString(), smokePicture: src } : { id: eid, author: 'stardust', text: 'Image', at: new Date().toISOString(), redesign: { name: 'Image', thumbnail: '/api/card-thumb.png', draftUrl: location.href } };
    const byHand = next && hand ? [{ ...hand, at: new Date().toISOString(), tuners: hand.tuners.map((tn) => ({ ...tn, from: document.querySelector('img').src })) }] : [];
    s.threads.push({ id: tid, kind: 'designer', selector: 'h1', label: 'Title', createdAt: new Date().toISOString(), entries: [entry, ...byHand] }); window.__forwardedKit.render();
  }, { tid, eid, next: NEXT, src: o.picture || `${PREFIX}/api/card-thumb.png`, hand: o.hand ? handEntry(eid, o.hand) : null });
  if (!NEXT) return;
  if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.$('.nx-bar [data-n="changes"]').click();
  await x.$('.nx-card.folded').first().click(); if (o.seen !== false) await x.$('.nx-card.open .smoke-pic img').waitFor({ state: 'attached', timeout: 3000 });
};
// The same card made behind the gate, with E2E_UI=next. The add-on that draws an entry's picture is added before the gate comes (one
// added after it is not set up); the comment is put in the state after it, as its step does today, as the open card (the gate closes the
// panel and nothing opens it after: the card is still built, in the panel that is not shown, when the overlay draws). `o`: picture and
// hand as above, and redesign: an older redesign run's entry, as today's step gives it (the new card draws none of it)
const pictureAddon = (x) => x.page.evaluate(() => { window.Stardust.use({ name: 'forwarded-picture', setup: () => ({ entry: (t, e) => (e.smokePicture ? `<div class="smoke-pic"><img data-src="${e.smokePicture}" alt=""></div>` : null) }) }); });
const lateCard = (x, tid, eid, o) => x.page.evaluate(({ tid, eid, o, hand }) => {
  const s = window.__stardustLive.state, at = new Date().toISOString(); s.comments = true;
  const entries = [{ id: eid, author: 'stardust', text: 'Late', at, ...(o.redesign ? { redesign: o.redesign } : {}), ...(o.picture ? { smokePicture: o.picture } : {}) }];
  if (hand) entries.push({ ...hand, at, tuners: hand.tuners.map((tn) => ({ ...tn, from: document.querySelector('img').src })) });
  s.threads.push({ id: tid, kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries }); s.exp = new Set([tid]); s.open = tid;
}, { tid, eid, o, hand: o.hand ? handEntry(eid, o.hand) : null });
// (the two small pictures of the open card: the address each was given, null where none)
const handPair = (x) => x.page.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-answer .nx-pics img')].map((im) => im.getAttribute('src')));
// (a press on the person: today the button itself; with E2E_UI=next the mark's menu, and its "Try again" where the check failed)
const whoPress = async (x) => { if (!(await nxBar(x))) { await x.$('.bar .ims').click(); return; } await x.$('.nx-bar [data-n="mark"]').click(); await x.$('.menu').waitFor({ timeout: 3000 }); const again = x.$('.menu [data-a="who"]'); if (await again.count()) await again.click(); };
const menuOpen = async (x) => { await x.$((await nxBar(x)) ? '.nx-bar [data-n="mark"]' : '.bar .more').click(); };
const pointOn = async (x) => { const [on, btn] = (await nxBar(x)) ? ['.nx-bar [data-n="point"].on', '.nx-bar [data-n="point"]'] : ['.bar .sel.on', '.bar .sel']; if (!(await x.$(on).count())) await x.$(btn).click(); };
// (every tool a person could press: today's buttons, or the new toolbar's places but Close)
const tools = async (x, today) => ((await nxBar(x)) ? ['mark', 'board', 'point', 'use', 'used', 'width', 'changes', 'versions'].map((n) => `.nx-bar [data-n="${n}"]`) : today);
// the references: today from the toolbar's Save tool; with E2E_UI=next from the ask's attach, "A reference"
const openReferences = async (x) => { if (NEXT) { await x.$('.nx-ask .nx-at').click(); await x.$('.nx-ask-menu [data-a="ref"]').click(); } else await x.$('.bar .sv').click(); await x.$('.galwrap .gal').waitFor(); };
// Edit has no door of its own in either interface: this smoke's add-on puts a button in a card's composer. With E2E_UI=next the composer is
// not drawn (the ask stands in its place), so that same button is pressed where it is, unseen. What the step checks is the gate, not the door.
const openEdit = (x) => (NEXT ? x.$('.reply .ed').evaluate((b) => b.click()) : x.$('.reply .ed').click());
const press = async (x, selector) => { const b = await x.$(selector).boundingBox(); if (!b) return; await x.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const dropImage = (x) => x.page.evaluate(() => { const img = document.querySelector('img'); const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([1, 2, 3])], 'image.png', { type: 'image/png' })); const prevented = {};
  for (const type of ['dragenter', 'dragover', 'drop']) { const e = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }); img.dispatchEvent(e); prevented[type] = e.defaultPrevented; }
  const root = document.getElementById('stardust-host').shadowRoot; return { prevented, highlighted: root.querySelector('.hl').style.display !== 'none' || !!root.querySelector('.pins > .dz') }; });
const dropRef = (x, id) => x.page.evaluate((id) => { const el = document.querySelector('h1'), r = el.getBoundingClientRect(), dt = new DataTransfer();
  dt.setData('text/x-sl-ref', JSON.stringify({ id, host: 'other.example.test', label: 'Reference' })); const prevented = {};
  for (const type of ['dragenter', 'dragover', 'drop']) { const e = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: r.left + 5, clientY: r.top + 5 }); el.dispatchEvent(e); prevented[type] = e.defaultPrevented; }
  const root = document.getElementById('stardust-host').shadowRoot; return { prevented, highlighted: root.querySelector('.hl').style.display !== 'none', incoming: Object.keys(window.__stardustLive.state.incoming), threads: window.__stardustLive.state.threads.length }; }, id);
async function startFixRun(x) {
  await x.page.evaluate(() => { const s = window.__stardustLive.state, rd = window.__stardustLive.optel.state; rd.dev = 'desktop'; rd.canRedesign = true; rd.read = { facts: [], curve: [], sections: [], dims: [1280, 800] };
    s.threads.push({ id: 'i_clock', kind: 'issue', device: 'desktop', status: 'red', title: 'Clock issue', text: 'Clock issue', selector: 'h1', entries: [{ text: 'Clock issue' }], fix: true }); window.slRedesign = async () => ({ inPlace: {} }); });
  await x.$('.bar .opm').evaluate((b) => b.click()); const fix = x.$('.menu [data-o="fix"]'); await fix.waitFor({ timeout: 3000 }); await fix.click();
  const go = x.$('.startwrap [data-go]'); await go.waitFor({ timeout: 3000 }); await go.click();
}
async function step(label, setup, run) {
  if (MATCH && !label.toLowerCase().includes(MATCH.toLowerCase())) return;
  reset(setup); let x;
  let running;
  // (a step whose fact cannot be made in the interface it runs on answers "not made: …", with what it showed in its place: it is listed
  // with ◌ and its sentence, never as a plain pass)
  try { x = await open(setup?.kind, setup); running = run(x); const said = await Promise.race([running, new Promise((_, reject) => setTimeout(() => reject(new Error('step timed out')), 25000))]);
    if (x.problems.length) fail(`page errors: ${x.problems.join('; ')}`); if (x.away.length) fail(`unexpected requests: ${x.away.join(', ')}`); results.push({ label, ok: true, ...(typeof said === 'string' && said.startsWith('not made: ') ? { note: said } : {}) }); }
  catch (e) { results.push({ label, ok: false, error: String(e.message || e).split('\n')[0] }); if (/step timed out/.test(String(e.message || e))) await x?.ctx.close().catch(() => {}); }
  finally { for (const h of [state.hold, state.bodyHold, state.resourceHold, state.scriptHold]) { h?.arrived?.(); h?.release?.(); h?.finished?.(); } state.hold = null; state.bodyHold = null; state.resourceHold = null; state.scriptHold = null; await running?.catch?.(() => {}); await x?.page.screenshot({ path: path.join(OUT, `${String(++shot).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}.png`) }).catch(() => {}); await x?.ctx.close().catch(() => {});
    const r = results.at(-1); console.log(`${r.ok ? (r.note ? '◌' : '✓') : '✗'} ${label}${r.error ? `: ${r.error}` : r.note ? `: ${r.note}` : ''}`); }
}

try {
  await new Promise((resolve) => apiServer.listen(0, '127.0.0.1', resolve)); apiBase = `http://127.0.0.1:${apiServer.address().port}`;
  await new Promise((resolve) => hostServer.listen(0, '127.0.0.1', resolve)); hostBase = `http://127.0.0.1:${hostServer.address().port}`;
  await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: !HEADED, args: ['--host-resolver-rules=MAP main--repo--owner.aem.page 127.0.0.1'] });
  await step('script tag forwarded mode has no page session and shows the person', { kind: 'tag' }, async (x) => {
    await settle(x); if (!request('auth/me')) fail('auth/me was not asked');
    const sent = state.hostReqs.filter((r) => r.headers['x-sl-session']); if (sent.length) fail(`x-sl-session was sent on ${sent.map((r) => r.route).join(', ')}`);
    const io = await x.page.evaluate(() => window.__authIo); if (io.length) fail(`sl:auth was used: ${io.join(', ')}`);
    if (await x.page.evaluate(() => localStorage.getItem('sl:auth')) !== SESSION) fail('sl:auth changed');
    await waitFor(x.page, () => whoShown(x), 'the person'); const person = await who(x); if (person.title !== 'Signed in as Signed-in person') fail(`the person says ${JSON.stringify(person.title)}`);
    await whoPress(x); const menu = await x.$('.menu').innerText();
    // (E2E_UI=next: the person is read on the screen too, in the first row behind the mark, where today's title was read)
    if ((await nxBar(x)) && !/Signed in as Signed-in person/.test(menu)) fail(`the mark's menu does not say who is signed in: ${menu.slice(0, 120)}`); if (/Sign out/i.test(menu)) fail(`the menu offers Sign out: ${menu}`);
    const signIn = await x.$('button').evaluateAll((buttons) => buttons.map((b) => `${b.textContent} ${b.title}`).filter((t) => /\bSign in\b/i.test(t))); if (signIn.length) fail(`the overlay offers its own sign-in: ${signIn.join(' | ')}`);
    if (x.away.length) fail(`the page requested another origin: ${x.away.join(', ')}`);
  });

  await step('mount auth forwarded ignores bridge transport and has the same sessionless identity', { kind: 'mount' }, async (x) => {
    await settle(x); if (!request('auth/me')) fail('mount did not ask auth/me');
    if (state.hostReqs.some((r) => r.headers['x-sl-session'])) fail('mount sent x-sl-session');
    if ((await x.page.evaluate(() => window.__authIo)).length) fail('mount used sl:auth');
    if (!(await whoOn(x))) fail('mount did not show the person');
  });

  await step('forwarded mode strips a session header from mount and call headers', { kind: 'mount-headers' }, async (x) => {
    await settle(x); await x.page.evaluate(() => window.__forwardedKit.api('header-call', {}, 'POST', { 'x-sl-session': 'call-supplied' }));
    await waitFor(x.page, () => Promise.resolve(!!request('header-call')), 'the call with its own headers');
    const sent = state.hostReqs.filter((r) => r.headers['x-sl-session']); if (sent.length) fail(`x-sl-session was sent on ${sent.map((r) => r.route).join(', ')}`);
  });

  await step('kit net strips a session header from add-on fetch and JSON calls', { kind: 'addon' }, async (x) => {
    await settle(x); const before = state.hostReqs.length; const urls = { fetch: `${hostBase}${PREFIX}/api/net-fetch`, json: `${hostBase}${PREFIX}/api/net-json` };
    await x.page.evaluate(async ({ fetchUrl, jsonUrl }) => { const n = window.__forwardedKit.net;
      await n.fetch(fetchUrl, { headers: { 'x-sl-session': 'fetch-supplied', 'x-smoke-call': 'fetch' } });
      await n.json(jsonUrl, { headers: { 'x-sl-session': 'json-supplied', 'x-smoke-call': 'json' } }); }, { fetchUrl: urls.fetch, jsonUrl: urls.json });
    const calls = state.hostReqs.slice(before).filter((r) => /^net-(fetch|json)$/.test(r.route)); if (calls.length !== 2) fail(`kit.net made ${calls.length} calls`);
    if (calls.some((r) => r.headers['x-sl-session'])) fail('kit.net sent x-sl-session');
    if (calls.find((r) => r.route === 'net-fetch')?.headers['x-smoke-call'] !== 'fetch' || calls.find((r) => r.route === 'net-json')?.headers['x-smoke-call'] !== 'json') fail('kit.net lost another add-on header');
  });

  for (const form of ['Headers', 'pairs', 'Request']) await step(`kit net keeps ${form} headers except the page session`, { kind: 'addon' }, async (x) => {
    await settle(x); const route = `net-${form.toLowerCase()}`, url = `${hostBase}${PREFIX}/api/${route}`;
    await x.page.evaluate(async ({ form, url }) => { const headers = [['authorization', `Bearer ${form}`], ['x-smoke-form', form], ['x-sl-session', 'drop-me']]; const n = window.__forwardedKit.net;
      if (form === 'Headers') await n.fetch(new URL(url), { headers: new Headers(headers) });
      else if (form === 'pairs') await n.fetch(url, { headers });
      else await n.fetch(new Request(url, { method: 'POST', headers: new Headers(headers), body: JSON.stringify({ request: 'once' }) })); }, { form, url });
    const got = request(route); if (!got) fail(`${form} call did not reach the stand-in host`);
    if (got.headers.authorization !== `Bearer ${form}` || got.headers['x-smoke-form'] !== form) fail(`${form} lost headers: ${JSON.stringify(got.headers)}`);
    if (got.headers['x-sl-session']) fail(`${form} sent x-sl-session`);
    if (form === 'Request' && got.body?.request !== 'once') fail(`Request body arrived as ${JSON.stringify(got.body)}`);
  });

  await step('kit net keeps Map headers except the page session', { kind: 'addon' }, async (x) => {
    await settle(x); const route = 'net-map'; const url = `${hostBase}${PREFIX}/api/${route}`;
    await x.page.evaluate((u) => window.__forwardedKit.net.fetch(u, { headers: new Map([['authorization', 'Bearer m'], ['x-own', 'm'], ['x-sl-session', 's']]) }), url);
    const got = request(route); if (!got) fail('the Map call did not reach the stand-in host');
    if (got.headers.authorization !== 'Bearer m' || got.headers['x-own'] !== 'm') fail(`Map lost headers: ${JSON.stringify(got.headers)}`);
    if (got.headers['x-sl-session']) fail('Map sent x-sl-session');
  });

  await step('kit net treats null options like omitted options', { kind: 'addon' }, async (x) => {
    await settle(x); const urls = { fetch: `${hostBase}${PREFIX}/api/net-null-fetch`, json: `${hostBase}${PREFIX}/api/net-null-json` };
    const answers = await x.page.evaluate(async ({ fetchUrl, jsonUrl }) => { const n = window.__forwardedKit.net;
      const fetchWithout = await n.fetch(fetchUrl); const fetchWithNull = await n.fetch(fetchUrl, null);
      return { fetchWithout: { status: fetchWithout.status, body: await fetchWithout.json() }, fetchWithNull: { status: fetchWithNull.status, body: await fetchWithNull.json() },
        jsonWithout: await n.json(jsonUrl), jsonWithNull: await n.json(jsonUrl, null) }; }, { fetchUrl: urls.fetch, jsonUrl: urls.json });
    if (JSON.stringify(answers.fetchWithNull) !== JSON.stringify(answers.fetchWithout)) fail(`null fetch options answered ${JSON.stringify(answers)}`);
    if (JSON.stringify(answers.jsonWithNull) !== JSON.stringify(answers.jsonWithout)) fail(`null JSON options answered ${JSON.stringify(answers)}`);
    if (state.hostReqs.filter((r) => r.route === 'net-null-fetch').length !== 2 || state.hostReqs.filter((r) => r.route === 'net-null-json').length !== 2) fail('null options did not make the same calls as omitted options');
  });

  await step('a Request to the API address raises the forwarded gate on 401', { kind: 'addon', fail: { 'net-request-api': { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); const url = `${hostBase}${PREFIX}/api/net-request-api`; const status = await x.page.evaluate((u) => window.__forwardedKit.net.fetch(new Request(u)).then((r) => r.status), url);
    if (status !== 401) fail(`the Request answered ${status}`); await gate(x);
  });

  await step('a Request to another address returns 401 without raising the gate', { kind: 'addon' }, async (x) => {
    await settle(x); const answer = await x.page.evaluate(async (u) => { const r = await window.__forwardedKit.net.fetch(new Request(u, { headers: { authorization: 'Bearer elsewhere', 'x-smoke-form': 'Request elsewhere', 'x-sl-session': 'drop-me' } }));
      return { status: r.status, body: await r.json(), out: window.__forwardedKit.net.out() }; }, `${hostBase}/other-service`);
    if (answer.status !== 401 || answer.body?.error !== 'The other service refused the call.' || answer.out) fail(`other Request answer ${JSON.stringify(answer)}`);
    if (/Your sign-in has ended/i.test(await gateText(x))) fail('another-address Request raised the forwarded gate');
  });

  await step('the start asks identify while auth me is held', { kind: 'tag', hold: holding('auth/me') }, async (x) => {
    const h = state.hold; await h.here; await waitFor(x.page, () => Promise.resolve(!!request('identify')), 'identify while auth/me is held');
    h.release(); await h.done; await settle(x);
  });

  await step('open closes a context when setup fails before navigation', { kind: 'tag' }, async (x) => {
    await settle(x); let message = ''; try { await open('tag', { openFail: true }); } catch (e) { message = e.message; }
    if (!/deliberate open setup failure/.test(message)) fail(`the setup failure was ${JSON.stringify(message)}`);
    if (lastOpenContext.pages().length) fail('the failed setup left its context open');
  });

  await step('a later 401 raises a sticky gate and blocks page-event calls', { kind: 'tag' }, async (x) => {
    await settle(x); state.fail.board = { status: 401, body: { error: 'not signed in' } }; const before = state.hostReqs.length;
    await x.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await waitFor(x.page, () => Promise.resolve(state.hostReqs.length > before), 'the refused board call'); await gate(x);
    const stopped = state.hostReqs.length, refused = await x.page.evaluate(() => window.__localRefusals); await x.page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    await turn(x); if (state.hostReqs.length !== stopped) fail(`${state.hostReqs.length - stopped} request(s) reached the host behind the gate`);
    if (await x.page.evaluate(() => window.__localRefusals) !== refused) fail('a page event asked the gated fetch');
    if (await x.$(await barOf(x)).evaluate((b) => !b.closest('[inert]'))) fail('the toolbar is usable behind the gate');
  });

  await step('a resumed-reply timer 401 raises the gate and stops polling', { kind: 'tag', busy: true, fast: true, fail: { threads: { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); await waitFor(x.page, () => Promise.resolve(!!request('threads')), 'the resumed-reply poll'); await gate(x);
    const count = state.hostReqs.filter((r) => r.route === 'threads').length, refused = await x.page.evaluate(() => window.__localRefusals);
    // The only observable for a stopped future poll is passage beyond its next scheduled turn.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
    if (state.hostReqs.filter((r) => r.route === 'threads').length !== count) fail('the resumed-reply timer kept polling');
    if (await x.page.evaluate(() => window.__localRefusals) !== refused) fail('the resumed-reply timer asked the gated fetch');
  });

  await step('an add-on timer call through the kit gates once and stops', { kind: 'addon', fail: { 'addon/tick': { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); await waitFor(x.page, () => Promise.resolve(!!request('addon/tick')), 'the add-on call'); await gate(x);
    const requests = state.hostReqs.length; const ticks = await x.page.evaluate(() => window.__addonTicks);
    const refused = await x.page.evaluate(async () => { const r = await window.__forwardedKit.api('addon/after', {}); window.__forwardedKit.toast('not shown'); window.__forwardedKit.startCard('<p>not shown</p>'); return r; });
    if (refused?.error !== 'Your sign-in has ended.') fail(`the add-on's local refusal was ${JSON.stringify(refused)}`);
    // The add-on owns this interval; passage beyond several ticks is the only observable that it stopped.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 350)));
    if (state.hostReqs.length !== requests) fail('the add-on reached the host again behind the gate');
    if (await x.page.evaluate(() => window.__addonTicks) !== ticks) fail('the add-on timer did not stop when the gate came');
    await gate(x);
  });

  await step('a passcode 401 is not the forwarded gate', { kind: 'tag', fail: { board: { status: 401, body: { error: 'passcode' } } } }, async (x) => {
    await settle(x); const before = state.hostReqs.length; await x.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.length > before), 'the passcode answer'); state.fail.board = undefined; const after = state.hostReqs.length;
    await x.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await waitFor(x.page, () => Promise.resolve(state.hostReqs.length > after), 'the board call after the passcode answer');
    if (/Your sign-in has ended/i.test(await gateText(x))) fail('the passcode answer raised the forwarded gate');
    if (!(await whoOn(x))) fail('the person disappeared after the passcode answer');
    if (state.hostReqs.some((r) => r.headers['x-sl-session'])) fail('the passcode case sent x-sl-session');
    if ((await x.page.evaluate(() => window.__authIo)).length) fail('the passcode case used sl:auth');
    state.fail.board = { status: 401, body: { error: 'passcode' } }; const control = await open('plain'); try {
      await settle(control); const at = state.hostReqs.filter((r) => r.route === 'board').length; await control.page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await waitFor(control.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'board').length > at), 'the plain passcode answer');
      const forwardedCards = await x.$('.startwrap .start, .toastwrap .toast').filter({ visible: true }).count(), plainCards = await control.$('.startwrap .start, .toastwrap .toast').filter({ visible: true }).count();
      if (forwardedCards !== plainCards) fail(`forwarded and plain passcode UI differed: ${forwardedCards} and ${plainCards}`);
    } finally { await control.ctx.close(); }
  });

  await step('identify 503 shows the API words and Try again starts cleanly', { kind: 'tag', identify: 503, me: 503 }, async (x) => {
    const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 8000 }); const text = await gateText(x);
    if (!/The overlay could not start\./.test(text) || !/API maintenance/.test(text) || text.length > 260 || await x.$('.startwrap .sub b').count()) fail(`the start card says ${JSON.stringify(text)}`);
    state.identify = 'ok'; state.me = 'person'; const before = state.hostReqs.length; await again.click(); await waitFor(x.page, () => Promise.resolve(!!request('site/changes', before)), 'startup after Try again');
    await waitFor(x.page, () => whoOn(x), 'the person after Try again');
    if (await x.$('.startwrap .start, .toastwrap .toast').filter({ visible: true }).count()) fail('the successful retry still shows the old failure');
  });

  await step('Try again starts identify while auth me is held', { kind: 'tag', identify: 503, me: 503 }, async (x) => {
    const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 8000 }); const h = state.hold = holding('auth/me'); state.identify = 'ok'; state.me = 'person'; const before = state.hostReqs.length;
    await again.click(); await h.here; await turn(x);
    if (!request('identify', before)) fail('Try again waited for auth/me before identify');
    h.release(); await h.done; await waitFor(x.page, () => Promise.resolve(!!request('site/changes', before)), 'the retried start');
  });

  await step('Try again resumes the first direct start exactly once', { kind: 'tag', identify: 503, direct: true, hash: resumeHash() }, async (x) => {
    const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 8000 }); state.identify = 'ok'; const before = state.hostReqs.length;
    await again.click(); await waitFor(x.page, () => Promise.resolve(!!request('direct/run', before)), 'the first direct start after Try again');
    await x.$('.dgal').waitFor({ timeout: 5000 }); const runs = state.hostReqs.slice(before).filter((r) => r.route === 'direct/run').length;
    if (runs !== 1) fail(`Try again started the first direct run ${runs} times`);
  });

  await step('Try again after a failed first direct-flow start shows one direction card', { kind: 'tag', identify: 503, directFlow: true }, async (x) => {
    const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 8000 }); state.identify = 'ok'; await again.click();
    await x.$('.startwrap [data-kind="stardust"]').waitFor({ timeout: 5000 });
    if (await x.$('.startwrap [data-kind="stardust"]').count() !== 1) fail('the first direct-flow retry did not show exactly one direction card');
  });

  await step('Try again after a failed Reset does not repeat the direction card', { kind: 'tag', directFlow: true }, async (x) => {
    await settle(x); await x.$('.startwrap [data-kind="stardust"]').waitFor({ timeout: 5000 }); state.identify = 503;
    await menuOpen(x); await x.$('.menu [data-a="reset"]').click(); const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 5000 });
    state.identify = 'ok'; const before = state.hostReqs.length; await x.page.evaluate(() => { window.__stardustLive.state.site = null; }); await again.click();
    await waitFor(x.page, () => x.page.evaluate(() => Array.isArray(window.__stardustLive.state.site)), 'the retried Reset start in the page');
    if (await x.$('.startwrap [data-kind="stardust"]').count()) fail('Try again repeated the direction card after Reset');
    if (request('direct/run', before)) fail('Try again repeated the direct run after Reset');
  });

  const retryStale = holding('auth/me');
  await step('a stale auth me answer after Try again cannot replace the retry answer', { kind: 'tag', identify: 503, me: [404, 'person'], hold: retryStale }, async (x) => {
    await retryStale.here; const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 8000 }); state.identify = 'ok'; const before = state.hostReqs.length; await again.click();
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.slice(before).filter((r) => r.route === 'auth/me').length === 1), 'the retry auth/me');
    await waitFor(x.page, () => whoShown(x).then((shown) => !shown), 'the retry 404 to hide the person');
    retryStale.release(); await retryStale.done; await waitFor(x.page, () => Promise.resolve(!!request('site/changes', before)), 'the retried start'); await turn(x);
    if (await whoShown(x)) fail('the stale auth/me answer restored the person');
  });

  await step('auth me 503 alone lets startup run and leaves the person unknown', { kind: 'tag', me: 503 }, async (x) => {
    await settle(x); if (!request('identify')) fail('identify was not asked independently');
    if (await x.$('.startwrap [data-again]').count()) fail('auth/me alone showed the start card');
    const title = (await who(x)).title; if (!/could not be checked/i.test(title || '')) fail(`the person says ${JSON.stringify(title)}`);
    // (E2E_UI=next: the failure is the standing state `who` on the toolbar's line, the server's own sentence its tooltip; it ends when the check answers)
    if (NEXT) { await waitFor(x.page, () => x.page.evaluate(() => window.__slNext.setup()?.key === 'who'), 'the standing state who'); const s = await x.page.evaluate(() => window.__slNext.setup()); if (s.words !== '⚠ Could not check who is signed in' || !/identity unavailable/i.test(s.tip) || s.button !== 'Try again') fail(`the standing state says ${JSON.stringify(s)}`); }
    else if (!/identity unavailable/i.test(await x.$('.toastwrap .toast').innerText({ timeout: 4000 }).catch(() => ''))) fail('the auth/me failure toast was not shown');
    state.me = 'person'; const before = state.hostReqs.length; await whoPress(x); await waitFor(x.page, () => Promise.resolve(state.hostReqs.slice(before).some((r) => r.route === 'auth/me')), 'the person retry');
    await waitFor(x.page, () => whoOn(x), 'the signed-in person');
    if (NEXT && await x.page.evaluate(() => !!window.__slNext.setup())) fail('the standing state who stayed after the check answered');
  });

  await step('auth me network failure lets startup run and leaves the person unknown', { kind: 'tag', me: 'network' }, async (x) => {
    await settle(x); if (!request('identify')) fail('identify was not asked beside the failed auth/me');
    if (await x.$('.startwrap [data-again]').count() || /Your sign-in has ended/i.test(await gateText(x))) fail('auth/me network failure stopped the overlay');
    const title = (await who(x)).title; if (!/could not be checked/i.test(title || '')) fail(`the person says ${JSON.stringify(title)}`);
  });

  const knownCheck = holding('auth/me', 2);
  await step('a known person stays shown while a later auth check is pending', { kind: 'addon', me: ['person', 'person'], hold: knownCheck, assetFail: { [`${PREFIX}/api/card-thumb.png`]: 503 } }, async (x) => {
    await settle(x); await pictureCard(x, 't_known_check', 'e_known_check');
    await knownCheck.here; const person = await who(x); if (!person.on || !/Signed in as/.test(person.title)) fail(`the pending check changed the known person to ${JSON.stringify(person.title)}`);
    knownCheck.release(); await knownCheck.done; await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === 2), 'the later person answer');
  });

  const hiddenCheck = holding('auth/me', 2);
  await step('a person hidden by auth me 404 stays hidden through a later failed check', { kind: 'addon', me: [404, 503], hold: hiddenCheck, assetFail: { [`${PREFIX}/api/card-thumb.png`]: 503 } }, async (x) => {
    await settle(x); if (await whoShown(x)) fail('the first 404 did not hide the person');
    await pictureCard(x, 't_hidden_check', 'e_hidden_check');
    await hiddenCheck.here; if (await whoShown(x)) fail('the pending check showed the hidden person');
    hiddenCheck.release(); await hiddenCheck.done; await turn(x); if (await whoShown(x)) fail('the failed check showed the hidden person');
  });

  const identifyHold = holding('identify');
  await step('auth me 404 clears an earlier check failure before identify finishes', { kind: 'tag', me: [503, 404], hold: identifyHold }, async (x) => {
    await identifyHold.here; await waitFor(x.page, () => whoShown(x), 'the failed person check');
    await whoPress(x); await waitFor(x.page, () => whoShown(x).then((shown) => !shown), 'the later 404');
    identifyHold.release(); await identifyHold.done; await settle(x); if (NEXT ? await x.page.evaluate(() => !!window.__slNext.setup()) : await x.$('.toastwrap .toast').count()) fail('the earlier auth/me failure was shown after the 404');
  });

  await step('without forwarded mode the existing page session is still used', { kind: 'plain' }, async (x) => {
    await settle(x); const identify = request('identify'); if (identify?.headers['x-sl-session'] !== SESSION) fail(`identify used ${JSON.stringify(identify?.headers['x-sl-session'])}`);
    if (!(await x.page.evaluate(() => window.__authIo)).length) fail('the control did not read sl:auth');
    await waitFor(x.page, () => Promise.resolve(!!request('t')), 'the existing beacon', 8000);
    if (request('t').headers['sec-fetch-mode'] !== 'no-cors') fail(`the existing beacon mode was ${JSON.stringify(request('t').headers['sec-fetch-mode'])}`);
  });

  await step('without forwarded mode redesign images use their own addresses and no fetch', { kind: 'plain', direct: true, fast: true, directRun: designsRun(), hash: resumeHash() }, async (x) => {
    await x.$('.dgal').waitFor({ timeout: 5000 }); const image = x.$('.dgal img').first(); const src = await image.getAttribute('src');
    if (!src?.endsWith(`${PREFIX}/api/direct/image-1.png`)) fail(`the design image used ${JSON.stringify(src)}`);
    const fetched = await x.page.evaluate(() => window.__windowFetches.filter((u) => /\/api\/direct\/image-1\.png$/.test(u)));
    if (fetched.length) fail(`the overlay fetched its design image: ${fetched.join(', ')}`);
  });

  const repeatedDesigns = { name: 'Direction', draftUrl: '', steps: [{ kind: 'designs', done: 'Done', skel: 10, hold: 0, scroll: 0, base: '/api/direct', designs: [
    { name: 'No id one', img: '/no-id-one.png', gen: null, line: '', built: false }, { name: 'No id two', img: '/no-id-two.png', gen: null, line: '', built: false },
    { id: 'same', name: 'Same one', img: '/same-one.png', gen: null, line: '', built: false }, { id: 'same', name: 'Same two', img: '/same-two.png', gen: null, line: '', built: false },
  ], thumbs: [] }] };
  await step('without forwarded mode gallery pictures keep their design when ids are absent or shared', { kind: 'plain', direct: true, fast: true, directRun: repeatedDesigns, hash: resumeHash() }, async (x) => {
    await x.$('.dgal').waitFor({ timeout: 5000 }); const srcs = await x.$('.dgal img').evaluateAll((imgs) => imgs.map((img) => img.src));
    const want = ['/no-id-one.png', '/no-id-two.png', '/same-one.png', '/same-two.png']; if (srcs.length !== want.length || srcs.some((src, i) => !src.endsWith(`${PREFIX}/api/direct${want[i]}`))) fail(`gallery pictures were ${JSON.stringify(srcs)}`);
  });

  const badJsonRun = designsRun(); badJsonRun.steps[0].designs[0].gen = '/one.json';
  await step('forwarded and plain generation take the same path for a non-JSON asset answer', { kind: 'tag', direct: true, fast: true, trackAnimations: true, directRun: badJsonRun,
    assetFail: { [`${PREFIX}/api/direct/one.json`]: { status: 502, raw: 'not json', type: 'text/plain' } }, hash: resumeHash() }, async (x) => {
    await x.$('.dgal').waitFor({ timeout: 5000 }); const forwardedFades = await x.page.evaluate(() => window.__designFades); let control;
    try { control = await open('plain', { direct: true, fast: true, trackAnimations: true, hash: resumeHash() }); await control.$('.dgal').waitFor({ timeout: 5000 }); const plainFades = await control.page.evaluate(() => window.__designFades);
      if (forwardedFades !== plainFades) fail(`generation paths differed: forwarded ${forwardedFades}, plain ${plainFades}`); }
    finally { await control?.ctx.close().catch(() => {}); }
  });

  await step('forwarded mode keeps the page copy under the extension mark and uses fetch beacons', { kind: 'marked' }, async (x) => {
    await settle(x); if (await x.page.evaluate(() => window.__extensionWanted)) fail('the forwarded copy asked the extension to replace it');
    await waitFor(x.page, () => Promise.resolve(state.beacons.length > 0), 'the forwarded-mode beacon', 8000);
    if (state.beacons.some((mode) => mode !== 'cors')) fail(`forwarded-mode beacon modes were ${JSON.stringify(state.beacons)}`);
  });

  await step('a 401 on the forwarded-mode beacon raises the gate', { kind: 'tag', fast: true, fail: { t: { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await waitFor(x.page, () => Promise.resolve(!!request('t')), 'the refused forwarded-mode beacon', 8000); await gate(x);
  });

  await step('without forwarded mode the beacon fallback uses window fetch, not the app fetch', { kind: 'custom', fast: true }, async (x) => {
    await settle(x); await waitFor(x.page, () => x.page.evaluate(() => window.__windowFetches.some((u) => /\/api\/t$/.test(u))), 'the beacon through window.fetch');
    const got = await x.page.evaluate(() => ({ page: window.__windowFetches, app: window.__customFetches }));
    if (!got.page.some((u) => /\/api\/t$/.test(u))) fail(`window.fetch did not get the beacon: ${JSON.stringify(got)}`);
    if (got.app.some((u) => /\/api\/t$/.test(u))) fail(`the app fetch got the beacon: ${JSON.stringify(got)}`);
  });

  for (const kind of ['empty', 'capital']) await step(`data-auth ${kind === 'empty' ? 'empty' : 'Forwarded'} asks auth config and shows sign-in without waiting for auth me`, { kind, hold: holding('auth/me'), fail: { identify: { status: 401, body: { error: 'Sign in' } } } }, async (x) => {
    await waitFor(x.page, () => Promise.resolve(!!request('auth/config')), 'auth/config');
    await state.hold.here; await x.$('.startwrap [data-signin]').waitFor({ timeout: 2500 });
    state.hold.release();
  });

  await step('auth me 401 at the start raises only the gate while identify still answers', { kind: 'tag', me: 401 }, async (x) => {
    const here = x.page.url(); await waitFor(x.page, () => Promise.resolve(!!request('identify')), 'identify beside auth/me'); await gate(x);
    if (/could not start|cannot reach/i.test(await gateText(x))) fail('identify showed its own start failure over the gate');
    const signIn = await x.$('button').evaluateAll((buttons) => buttons.map((b) => `${b.textContent} ${b.title}`).filter((t) => /\bSign in\b/i.test(t))); if (signIn.length) fail(`the gate offers its own sign-in: ${signIn.join(' | ')}`);
    if (x.page.url() !== here) fail(`the startup 401 navigated to ${x.page.url()}`);
  });

  await step('the gate card is announced as an alert', { kind: 'tag', me: 401 }, async (x) => {
    await gate(x); if (await x.$('.startwrap .start').filter({ visible: true }).getAttribute('role') !== 'alert') fail('the gate has no alert role');
  });

  await step('later 503s toast each time and keep the shown person', { kind: 'tag' }, async (x) => {
    await settle(x); for (const word of ['one', 'two']) { state.fail.reply = { status: 503, body: { error: `later unavailable ${word}` } }; const before = state.hostReqs.length; const input = await askInput(x); await input.fill(`Try ${word}`); await input.press('Enter');
      await waitFor(x.page, () => Promise.resolve(!!request('reply', before)), `the ${word} later 503`); // (E2E_UI=next: what a request says back is said in its card, where it stays: the failure is read there)
      if (!new RegExp(`later unavailable ${word}`, 'i').test(await x.$(NEXT ? '.nx-card.open .nx-fail' : '.toastwrap .toast').innerText({ timeout: 3000 }).catch(() => ''))) fail(`the ${word} later 503 toast is missing`);
      if (!(await whoOn(x))) fail(`the ${word} later 503 hid the person`); }
    if (/Your sign-in has ended/i.test(await gateText(x))) fail('a later 503 raised the gate');
  });

  for (const [label, failure] of [['empty body', { raw: '' }], ['non JSON body', { raw: 'not json', type: 'text/plain' }]]) await step(`a 401 with ${label} raises the gate`, { kind: 'tag' }, async (x) => {
    await settle(x); await focusFail(x, 401, failure); await gate(x);
  });

  const replyHold = holding('reply');
  await step('a reply stream body held across the gate changes neither its thread nor the page', { kind: 'tag', bodyHold: replyHold, replyResult: true }, async (x) => {
    await settle(x); const input = await askInput(x); await input.fill('Change the heading'); await input.press('Enter'); await replyHold.here;
    const before = await x.page.evaluate(() => ({ threads: JSON.stringify(window.__stardustLive.state.threads), page: document.querySelector('main').outerHTML }));
    await focusFail(x); await gate(x); replyHold.release(); await turn(x);
    const after = await x.page.evaluate(() => ({ threads: JSON.stringify(window.__stardustLive.state.threads), page: document.querySelector('main').outerHTML }));
    if (after.threads !== before.threads || after.page !== before.page) fail('the held reply stream changed its thread or the page');
  });

  const lateReplyHeaders = holding('reply'); const lateReplyBody = holding('reply');
  await step('a reply whose headers arrive after the gate closes its open server connection', { kind: 'tag', hold: lateReplyHeaders, bodyHold: lateReplyBody }, async (x) => {
    await settle(x); const input = await askInput(x); await input.fill('Hold the reply headers'); await input.press('Enter'); await lateReplyHeaders.here;
    await focusFail(x); await gate(x); lateReplyHeaders.release(); await lateReplyBody.here;
    await waitFor(x.page, () => Promise.resolve(state.replyCancelled), 'the reply connection to close after late headers', 1200); lateReplyBody.release();
  });

  const partialReplyBody = holding('reply');
  await step('a reply being read when the gate comes closes its open server connection', { kind: 'tag', bodyHold: partialReplyBody, bodyFirst: true }, async (x) => {
    await settle(x); const input = await askInput(x); await input.fill('Hold the reply body'); await input.press('Enter'); await partialReplyBody.here;
    await x.$('.card').filter({ hasText: 'first' }).waitFor({ timeout: 5000 });
    await focusFail(x); await gate(x);
    await waitFor(x.page, () => Promise.resolve(state.replyCancelled), 'the partly read reply connection to close', 1200); partialReplyBody.release();
  });

  await step('the gate closes Ask, toast and tour, disables shortcuts and hides the person', { kind: 'addon' }, async (x) => {
    // (E2E_UI=next: the tour never starts there. The first-time card stands in its place, started as a start would once its wait is over,
    // before the cursor goes to the ask: it does not come while the cursor is in a field of Stardust's)
    await settle(x); if (NEXT) { await x.page.evaluate(() => window.__slNext.first.show()); await x.$('.nx-first').waitFor({ timeout: 3000 }); }
    await x.page.keyboard.press('Meta+K'); await x.$(ASK).waitFor({ timeout: 3000 });
    await x.page.evaluate(() => { window.__forwardedKit.toast('showing', 60000); window.__slTour.start(); }); await x.$(NEXT ? '.nx-first' : '.tour').waitFor({ timeout: 3000 });
    await focusFail(x); await gate(x);
    if (await x.$(`${ASK}, ${ASK_AT_PART}, .xchip, .toastwrap .toast, .tour, .nx-first`).filter({ visible: true }).count()) fail('an outside layer stayed visible');
    if (await whoShown(x)) fail('the person stayed visible');
    for (const key of ['Meta+K', 'Control+K']) await x.page.keyboard.press(key);
    if (await x.$(ASK).count()) fail('a shortcut opened Ask behind the gate');
    for (const tool of await tools(x, ['.bar .ask', '.bar .sel', '.bar .cmt', '.bar .sv', '.bar .views', '.bar .more', '.bar .ims'])) await press(x, tool);
    await gate(x);
  });

  await step('elements added after the gate are inert while the gate remains readable', { kind: 'tag' }, async (x) => {
    await settle(x); await focusFail(x); await gate(x);
    const inert = await x.page.evaluate(async () => { const root = document.getElementById('stardust-host').shadowRoot; const a = document.createElement('button'); a.textContent = 'late root'; root.append(a);
      const b = document.createElement('button'); b.textContent = 'late ui'; root.querySelector('.ui').append(b);
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { root: !!a.closest('[inert]'), ui: !!b.closest('[inert]'), gate: !!root.querySelector('.startwrap .start')?.closest('[inert]') }; });
    if (!inert.root || !inert.ui || inert.gate) fail(`late elements: ${JSON.stringify(inert)}`);
  });

  await step('an open Ask card closes when the gate comes', { kind: 'tag' }, async (x) => {
    await settle(x); await pointOn(x); await x.page.click('h1'); await x.$(ASK_AT_PART).waitFor({ timeout: 3000 });
    await focusFail(x); await gate(x); if (await x.$(`${ASK_AT_PART}, .xchip`).filter({ visible: true }).count()) fail('the Ask card stayed open');
  });

  await step('file and reference drops behind the gate are not intercepted or highlighted', { kind: 'addon' }, async (x) => {
    await settle(x); await focusFail(x); await gate(x); const before = await x.page.evaluate(() => ({ refused: window.__localRefusals, threads: window.__stardustLive.state.threads.length }));
    const image = await dropImage(x); const ref = await dropRef(x, 'r_smoke1234'); await turn(x);
    const after = await x.page.evaluate(() => ({ refused: window.__localRefusals, incoming: Object.keys(window.__stardustLive.state.incoming), threads: window.__stardustLive.state.threads.length }));
    if (Object.values(image.prevented).some(Boolean) || Object.values(ref.prevented).some(Boolean) || image.highlighted || ref.highlighted) fail(`drops were intercepted: ${JSON.stringify({ image, ref })}`);
    if (after.refused !== before.refused || after.incoming.length || after.threads !== before.threads || ref.incoming.length || ref.threads !== before.threads) fail(`drops changed state: ${JSON.stringify({ before, ref, after })}`);
  });

  await step('a queued beacon sends nothing after the gate', { kind: 'addon' }, async (x) => {
    await settle(x); const before = state.hostReqs.filter((r) => r.route === 't').length; await x.page.evaluate(() => { const nativeSet = window.setTimeout, nativeClear = window.clearTimeout; let held;
      window.setTimeout = (fn, ms, ...args) => { if (ms === 4000 && !held) { const id = {}; held = { id, run: () => fn(...args) }; window.__runQueuedBeacon = held.run; return id; } return nativeSet(fn, ms, ...args); };
      window.clearTimeout = (id) => { if (held?.id === id) { window.__queuedBeaconCancelled = true; return; } nativeClear(id); }; window.__forwardedKit.track('queued-before-gate'); });
    await x.page.evaluate(() => window.__forwardedKit.signIn.signedOut()); await gate(x); await x.page.evaluate(() => window.__runQueuedBeacon()); await turn(x);
    if (!(await x.page.evaluate(() => window.__queuedBeaconCancelled))) fail('the queued beacon timer was not cancelled');
    const after = state.hostReqs.filter((r) => r.route === 't').length; if (after !== before) fail(`${after - before} beacon request(s) left after the gate`);
  });

  await step('a held component canvas stops before plain html and leaves its chrome inert', { kind: 'tag', component: true, hold: holding('components') }, async (x) => {
    const h = state.hold; await h.here; await focusFail(x); await gate(x); const before = state.resources.length; h.release(); await h.done; await turn(x);
    if (state.resources.slice(before).some((u) => /page\.plain\.html/.test(u))) fail('the canvas requested page.plain.html behind the gate');
    if (await x.page.locator('.sl-cv-stage').count()) fail('the held component call built its stage behind the gate');
    for (const selector of ['.sl-cv-bar', '.sl-cv-nav', '.sl-cv-props', '.sl-bd-tools']) if (await x.page.locator(selector).count() && !(await x.page.locator(selector).evaluate((el) => !!el.closest('[inert]')))) fail(`${selector} is reachable`);
  });

  const directHold = holding('direct/run');
  await step('a direct resume stopped during direct run makes no JSON or image request', { kind: 'tag', direct: true, hold: directHold, hash: `#sl-reveal=x&sl-direct=${encodeURIComponent(JSON.stringify({ ask: 'x', ms: 0, at: Date.now(), blocks: 1, from: 0 }))}` }, async (x) => {
    await waitFor(x.page, () => Promise.resolve(!!request('direct/run')), 'direct/run', 5000); await directHold.here;
    await focusFail(x); await gate(x); const before = state.resources.length, refused = await x.page.evaluate(() => window.__localRefusals); directHold.release(); await directHold.done; await turn(x);
    const after = state.resources.slice(before).filter((u) => /\/api\/direct\//.test(u)); if (after.length) fail(`direct resume requested ${after.join(', ')}`);
    if (await x.page.evaluate(() => window.__localRefusals) !== refused) fail('direct resume asked the gated fetch');
    if (!(await x.page.locator('#sl-veil').count())) fail('the held direct/run changed the page behind the gate');
  });

  await step('a direct step animation and clock stop when the gate comes', { kind: 'tag', direct: true, holdTimer: 3000,
    directRun: { name: 'Direction', draftUrl: `${hostBase}/page`, steps: [{ kind: 'direction', title: 'Direction', done: 'Done', ms: 9000, moves: [['One', 'first', ''], ['Two', 'second', '']], kept: 'kept' }] }, hash: resumeHash() }, async (x) => {
    await waitFor(x.page, () => x.$('.runcard .mv').count().then((n) => n === 1), 'the first direct animation move'); await waitFor(x.page, () => x.page.evaluate(() => typeof window.__releaseHeldTimer === 'function'), 'the held direct animation');
    await waitFor(x.page, () => x.$('.runcard .clock').textContent().then((t) => t !== '0.0 s'), 'the direct clock to start'); await focusFail(x); await gate(x);
    const before = await x.$('.runcard').evaluate((c) => ({ html: c.innerHTML, clock: c.querySelector('.clock')?.textContent }));
    await x.page.evaluate(() => window.__releaseHeldTimer()); await turn(x);
    // Nothing fires when a stopped interval stays stopped, so pass beyond one 100 ms clock tick.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 180)));
    const after = await x.$('.runcard').evaluate((c) => ({ html: c.innerHTML, clock: c.querySelector('.clock')?.textContent }));
    if (JSON.stringify(after) !== JSON.stringify(before)) fail('the direct animation or clock continued behind the gate');
  });

  const clockFix = { threadId: 'i_clock', kind: 'issue', status: 'red', state: 'todo', title: 'Clock issue', text: 'Fix the clock', from: 'optel', code: false };
  await step('a completed forwarded fix run removes its gate clock handler', { kind: 'frame', trackClock: true, fixList: [clockFix] }, async (x) => {
    await settle(x); await startFixRun(x); await x.$('.startwrap .fixes.prog [data-again]').waitFor({ timeout: 5000 });
    const handlers = await x.page.evaluate(() => ({ adds: window.__forwardedClockAdds, left: window.__forwardedClockHandlers }));
    if (handlers.adds !== 1 || handlers.left !== 0) fail(`fix-run clock handlers ${JSON.stringify(handlers)}`);
  });

  await step('without forwarded mode a rejected fix stream leaves its clock running as before', { kind: 'plain-addon-frame', fail: { fix: 'network' }, fixList: [clockFix] }, async (x) => {
    await settle(x); await startFixRun(x); await x.$('.startwrap .fixes.prog').waitFor();
    await waitFor(x.page, () => Promise.resolve(x.problems.length > 0), 'the rejected fix stream'); const problem = x.problems.shift(); if (!/fetch|network/i.test(problem)) fail(`the rejected stream said ${JSON.stringify(problem)}`);
    const before = await x.$('.startwrap .fixes.prog .clock').textContent();
    await waitFor(x.page, () => x.$('.startwrap .fixes.prog .clock').textContent().then((text) => text !== before), 'the unchanged non-forwarded clock to keep running', 1200);
  });

  await step('a generic reveal stops its unit callbacks when the gate comes', { kind: 'tag', fast: true, holdTimer: 600 }, async (x) => {
    await settle(x); await x.page.evaluate(() => { const header = document.createElement('header'); header.style.height = '40px'; header.dataset.blockStatus = 'loaded'; header.textContent = 'Header'; document.body.prepend(header);
      document.querySelectorAll('main > .section').forEach((s) => { s.dataset.sectionStatus = 'loaded'; }); window.__revealEvents = []; window.__revealRun = window.__stardustLive.reveal({
      keepChrome: false, progress: (v) => window.__revealEvents.push(`progress:${v}`), unit: (k, n, s) => window.__revealEvents.push(`unit:${k}:${n}:${s}`), done: (v) => window.__revealEvents.push(`done:${v}`),
    }); });
    await waitFor(x.page, () => x.page.evaluate(() => window.__revealEvents.some((e) => e.startsWith('unit:')) && typeof window.__releaseHeldTimer === 'function'), 'the held reveal unit'); await focusFail(x); await gate(x);
    const before = await x.page.evaluate(() => window.__revealEvents.length); await x.page.evaluate(() => window.__releaseHeldTimer()); await x.page.evaluate(() => window.__revealRun); const after = await x.page.evaluate(() => window.__revealEvents.length);
    if (after !== before) fail(`reveal callbacks continued: ${before} → ${after}`);
  });

  await step('a 401 on direct design JSON raises the gate', { kind: 'tag', direct: true, assetFail: { [`${PREFIX}/api/direct/one.json`]: 401 }, hash: `#sl-reveal=x&sl-direct=${encodeURIComponent(JSON.stringify({ ask: 'x', ms: 0, at: Date.now(), blocks: 1, from: 0 }))}` }, async (x) => {
    await waitFor(x.page, () => Promise.resolve(!!request('direct/run')), 'direct/run before its design JSON');
    try { await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /\/api\/direct\/one\.json/.test(u))), 'direct design JSON'); } catch { fail(`no design JSON; resources ${state.resources.join(', ')}; routes ${state.hostReqs.map((r) => r.route).join(', ')}`); } await gate(x);
  });

  await step('a card rendered behind the gate does not assign an API thumbnail', { kind: 'addon' }, async (x) => {
    // (E2E_UI=next: the card's pictures are the one an add-on's entry draws and the two of a picture replaced by hand, lateCard above:
    // both of the API's addresses, neither asked for nor given to its picture behind the gate)
    await settle(x); if (NEXT) await pictureAddon(x); await focusFail(x); await gate(x); const before = state.resources.length;
    if (NEXT) await lateCard(x, 't_late', 'e_late', { picture: `${PREFIX}/api/card-thumb.png`, hand: `${PREFIX}/api/card-thumb-hand.png` }); else
    await x.page.evaluate(() => { const s = window.__stardustLive.state; s.comments = true; s.threads.push({ id: 't_late', kind: 'designer', selector: 'h1', label: 'Title', createdAt: new Date().toISOString(),
      entries: [{ id: 'e_late', author: 'stardust', text: 'Late', at: new Date().toISOString(), redesign: { name: 'Late', thumbnail: '/api/card-thumb.png', draftUrl: location.href } }] }); });
    await x.$(NEXT ? PICTURE : '.card img').waitFor({ state: 'attached', timeout: 3000 }); await turn(x); if (state.resources.slice(before).some((u) => /card-thumb/.test(u))) fail(`the late card requested its API thumbnail${NEXT ? `: ${state.resources.slice(before).filter((u) => /card-thumb/.test(u)).join(', ')}` : ''}`);
    const src = await x.$(NEXT ? PICTURE : '.card img[data-src], .card img').first().getAttribute('src').catch(() => null); if (src) fail(`the late card assigned ${src}`);
    if (NEXT) { const pair = await handPair(x); if (pair.length !== 2) fail(`the late card drew ${pair.length} of the 2 pictures of a picture replaced by hand`); if (pair[1]) fail(`the late card assigned ${pair[1]} to the picture replaced by hand`); }
  });

  const staleMe = holding('auth/me');
  await step('an auth me response completing after the gate cannot restore the person', { kind: 'tag', hold: staleMe }, async (x) => {
    await staleMe.here; await settle(x); await focusFail(x); await gate(x); staleMe.release(); await staleMe.done; await turn(x);
    if (await whoShown(x)) fail('the stale auth/me response restored the person');
    await gate(x);
  });

  await step('a failed add-on script load asks auth me once', { kind: 'addon-fail', addons: ['missing.js'] }, async (x) => {
    await settle(x); await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /missing\.js/.test(u))), 'the failed add-on script');
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === 2), 'auth/me after the script failure');
    await turn(x); const asks = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (asks !== 2) fail(`the failed script caused ${asks - 1} auth/me checks`);
  });

  const lateScript = holding('late.js');
  await step('an add-on that finishes loading after the gate is not set up', { kind: 'tag', addons: ['late.js'], scriptHold: lateScript }, async (x) => {
    await settle(x); await lateScript.here; await focusFail(x); await gate(x); lateScript.release(); await lateScript.done; await turn(x);
    if (await x.page.evaluate(() => window.__loadedLate || 0)) fail('the late script was set up behind the gate');
  });

  await step('kit net gives another service 401 to the add-on without raising the gate', { kind: 'addon' }, async (x) => {
    await settle(x); const url = `${hostBase}/other-service`;
    const answers = await x.page.evaluate(async (u) => { const n = window.__forwardedKit.net; const fetched = await n.fetch(u); return {
      fetch: { status: fetched.status, error: (await fetched.json()).error },
      json: await n.json(u),
      stream: await n.stream(u, () => {}),
    }; }, url);
    if (answers.fetch.status !== 401 || answers.fetch.error !== 'The other service refused the call.') fail(`fetch answer ${JSON.stringify(answers.fetch)}`);
    if (answers.json?.error !== 'The other service refused the call.') fail(`JSON answer ${JSON.stringify(answers.json)}`);
    if (answers.stream?.signedOut) fail(`stream answer ${JSON.stringify(answers.stream)}`);
    if (/Your sign-in has ended/i.test(await gateText(x)) || await x.page.evaluate(() => window.__forwardedKit.net.out())) fail('another service raised the forwarded gate');
  });

  await step('kit net stream distinguishes failed answers from a normal end', { kind: 'addon' }, async (x) => {
    await settle(x); const url = `${hostBase}${PREFIX}/api/net-stream`;
    state.fail['net-stream'] = { status: 503, body: { error: 'The stream is unavailable.' } };
    const failed = await x.page.evaluate((u) => window.__forwardedKit.net.stream(u, () => {}), url);
    if (failed?.error !== 'The stream is unavailable.' || failed?.status !== 503) fail(`failed stream answer ${JSON.stringify(failed)}`);
    const empty = await x.page.evaluate(async (u) => { const native = window.fetch; window.fetch = (url, init) => String(url) === u ? Promise.resolve(new Response(null, { status: 200 })) : native(url, init);
      return window.__forwardedKit.net.stream(u, () => {}); }, `${hostBase}${PREFIX}/api/net-stream-empty`);
    if (empty?.error !== 'HTTP 200' || empty?.status !== 200) fail(`bodyless stream answer ${JSON.stringify(empty)}`);
    state.fail['net-stream'] = undefined;
    const ended = await x.page.evaluate((u) => window.__forwardedKit.net.stream(u, () => {}), url);
    if (Object.keys(ended || {}).length) fail(`normal stream end ${JSON.stringify(ended)}`);
  });

  const cancelledStream = holding('net-stream-cancel');
  await step('kit net stream cancels its answer when the sign-in ends', { kind: 'addon', bodyHold: cancelledStream, fail: { 'net-fetch': { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); const answer = await x.page.evaluate(async ({ streamUrl, gateUrl }) => { window.__streamCancels = 0; const native = window.fetch;
      window.fetch = async (...args) => { const r = await native(...args); if (String(args[0]).endsWith('/api/net-stream-cancel')) { const cancel = r.body?.cancel?.bind(r.body);
          if (cancel) r.body.cancel = (...a) => { window.__streamCancels++; return cancel(...a); }; await window.__forwardedKit.net.fetch(gateUrl); } return r; };
      const result = await window.__forwardedKit.net.stream(streamUrl, () => {}); return { result, cancels: window.__streamCancels }; },
    { streamUrl: `${hostBase}${PREFIX}/api/net-stream-cancel`, gateUrl: `${hostBase}${PREFIX}/api/net-fetch` });
    if (!answer.result?.signedOut) fail(`ended stream answer ${JSON.stringify(answer.result)}`);
    if (answer.cancels !== 1) fail(`the answer body was cancelled ${answer.cancels} times`);
    await waitFor(x.page, () => Promise.resolve(state.streamCancelled), 'the server stream to be cancelled', 1200);
  });

  for (const method of ['fetch', 'json', 'stream']) await step(`kit net ${method} 401 raises the gate and sends nothing behind it`, { kind: 'addon', fail: { [`net-${method}`]: { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); const url = `${hostBase}${PREFIX}/api/net-${method}`;
    if (method === 'fetch') await x.page.evaluate((u) => window.__forwardedKit.net.fetch(u), url);
    else if (method === 'json') await x.page.evaluate((u) => window.__forwardedKit.net.json(u), url).catch(() => {});
    else await x.page.evaluate((u) => window.__forwardedKit.net.stream(u, () => {}), url).catch(() => {});
    await gate(x); const before = state.hostReqs.length;
    await x.page.evaluate(async ({ u, method }) => { const n = window.__forwardedKit.net; if (method === 'fetch') await n.fetch(u); else if (method === 'json') await n.json(u).catch(() => {}); else await n.stream(u, () => {}).catch(() => {}); }, { u: url, method });
    if (state.hostReqs.length !== before) fail(`${method} sent behind the gate`);
  });

  await step('kit bridge is refused and an add-on registered after the gate is not set up', { kind: 'addon' }, async (x) => {
    await settle(x); await focusFail(x); await gate(x); const out = await x.page.evaluate(async () => { const bridge = await window.__forwardedKit.bridge({ ping: true }); window.__lateSetup = 0;
      Stardust.use({ name: 'late', setup() { window.__lateSetup++; return {}; } }); await new Promise((resolve) => setTimeout(resolve, 0)); return { bridge, setup: window.__lateSetup }; });
    if (out.bridge?.error !== 'Your sign-in has ended.' || out.setup) fail(`late add-on result ${JSON.stringify(out)}`);
  });

  await step('kit net socket opens before the gate and is closed by it', { kind: 'addon' }, async (x) => {
    await settle(x); await x.page.evaluate((u) => { window.__forwardedSocket = window.__forwardedKit.net.socket(u); }, `${hostBase.replace(/^http/, 'ws')}/socket`);
    await waitFor(x.page, () => Promise.resolve(state.sockets.length === 1), 'the socket'); await focusFail(x); await gate(x);
    await waitFor(x.page, () => Promise.resolve(state.sockets[0].closed), 'the socket to close');
    const before = state.resources.length; const made = await x.page.evaluate((u) => window.__forwardedKit.net.socket(u), `${hostBase.replace(/^http/, 'ws')}/socket`);
    if (made !== null || state.resources.length !== before) fail('a socket opened behind the gate');
  });

  await step('a socket 401 check raises the gate', { kind: 'addon', me: ['person', 401], fail: { socket: { status: 401 } } }, async (x) => {
    await settle(x); await x.page.evaluate((u) => window.__forwardedKit.net.socket(u), `${hostBase.replace(/^http/, 'ws')}/socket`);
    await gate(x);
  });

  await step('auth me 404 hides the person without a toast', { kind: 'tag', me: 404 }, async (x) => {
    await settle(x); if (await whoShown(x)) fail('the person is visible for auth/me 404');
    if (await x.$('.toastwrap .toast').count()) fail('auth/me 404 showed a toast');
  });

  await step('identify unreachable shows the retryable API reached card', { kind: 'tag', identify: 'network' }, async (x) => {
    const again = x.$('.startwrap [data-again]'); await again.waitFor({ timeout: 8000 }); const text = await gateText(x);
    if (!/The overlay could not start\./.test(text) || !/The API could not be reached\./.test(text) || /npm start|extension options/i.test(text)) fail(`the network card says ${JSON.stringify(text)}`);
  });

  await step('while auth me is pending the person says the sign-in is being checked', { kind: 'tag', hold: holding('auth/me') }, async (x) => {
    const h = state.hold; await h.here; await settle(x); await waitFor(x.page, () => whoShown(x), 'the person while auth/me is pending');
    const title = (await who(x)).title; if (!/checking/i.test(title || '') || /could not/i.test(title || '')) fail(`the pending person says ${JSON.stringify(title)}`);
    h.release(); await h.done; await waitFor(x.page, () => whoOn(x), 'the person after auth/me');
  });

  await step('auth me 404 keeps the person hidden after a later 503', { kind: 'tag', me: 404 }, async (x) => {
    await settle(x); if (await whoShown(x)) fail('the person is visible after auth/me 404');
    state.fail.reply = { status: 503, body: { error: 'later unavailable' } }; const before = state.hostReqs.length; const input = await askInput(x); await input.fill('Try'); await input.press('Enter');
    await waitFor(x.page, () => Promise.resolve(!!request('reply', before)), 'the later 503');
    // (E2E_UI=next: what a request says back is said in its card, as in "later 503s toast each time …" above)
    if (!/later unavailable/i.test(await x.$(NEXT ? '.nx-card.open .nx-fail' : '.toastwrap .toast').innerText({ timeout: 3000 }).catch(() => ''))) fail('the later 503 toast is missing');
    if (await whoShown(x)) fail('the later 503 showed the person hidden by auth/me 404');
  });

  await step('an API image auth probe 404 hides the person', { kind: 'addon', me: ['person', 404], assetFail: { [`${PREFIX}/api/card-thumb.png`]: 503 } }, async (x) => {
    await settle(x); await pictureCard(x, 't_image404', 'e_image404');
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === 2), 'auth/me after the failed image'); await waitFor(x.page, () => whoShown(x).then((shown) => !shown), 'the person to hide after auth/me 404');
  });

  await step('kit bridge answers at once that forwarded mode has no bridge', { kind: 'addon' }, async (x) => {
    // The contract is an immediate answer; time is the only observation when it incorrectly stays pending.
    await settle(x); const out = await x.page.evaluate(() => Promise.race([
      window.__forwardedKit.bridge({ ping: true }).then((value) => ({ answered: true, value })),
      new Promise((resolve) => setTimeout(() => resolve({ answered: false }), 100)),
    ]));
    if (!out.answered || !/no bridge/i.test(out.value?.error || '')) fail(`kit.bridge result ${JSON.stringify(out)}`);
  });

  await step('kit net json uses the forwarded JSON contract', { kind: 'addon' }, async (x) => {
    await settle(x); state.fail['net-json'] = { status: 502, raw: 'not json', type: 'text/plain' };
    const bad = await x.page.evaluate((u) => window.__forwardedKit.net.json(u), `${hostBase}${PREFIX}/api/net-json`);
    if (bad?.error !== 'HTTP 502') fail(`the non-JSON answer was ${JSON.stringify(bad)}`);
    state.fail['net-json'] = { status: 401, body: { error: 'not the gate sentence' } };
    const ended = await x.page.evaluate((u) => window.__forwardedKit.net.json(u), `${hostBase}${PREFIX}/api/net-json`);
    if (ended?.error !== 'Your sign-in has ended.') fail(`the refused JSON answer was ${JSON.stringify(ended)}`);
    await gate(x);
  });

  await step('a core reply stream non-passcode 401 raises the gate', { kind: 'tag', fail: { reply: { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); const input = await askInput(x); await input.fill('Change the heading'); const before = state.hostReqs.length; await input.press('Enter');
    await waitFor(x.page, () => Promise.resolve(!!request('reply', before)), 'the refused core reply'); await gate(x);
  });

  await step('a passcode reply stream toasts without raising the gate', { kind: 'tag', fail: { reply: { status: 401, body: { error: 'passcode' } } } }, async (x) => {
    await settle(x); const input = await askInput(x); await input.fill('Change the heading'); const before = state.hostReqs.length; await input.press('Enter');
    // (E2E_UI=next: what a request says back is said in its card, as in "later 503s toast each time …" above: the passcode's words are read there)
    await waitFor(x.page, () => Promise.resolve(!!request('reply', before)), 'the passcode reply'); await waitFor(x.page, () => x.$(NEXT ? '.nx-card.open .nx-fail' : '.toastwrap .toast').innerText().then((t) => /passcode/i.test(t)).catch(() => false), 'the passcode toast');
    state.fail.reply = undefined; const after = state.hostReqs.length; const next = await askInput(x); await next.fill('Try again'); await next.press('Enter');
    await waitFor(x.page, () => Promise.resolve(!!request('reply', after)), 'the reply after the passcode answer');
    if (/Your sign-in has ended/i.test(await gateText(x))) fail('the passcode reply raised the gate');
  });

  await step('a gate raised while hidden is shown and toggle hides and shows it', { kind: 'tag' }, async (x) => {
    await settle(x); await x.$((await nxBar(x)) ? '.nx-bar [data-n="close"]' : '.bar .x').click(); if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== false) fail('the overlay did not close');
    await focusFail(x); if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== true) fail('the gate did not show the hidden overlay'); await gate(x);
    await x.page.evaluate(() => window.__stardustLive.toggle()); if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== false) fail('toggle did not hide the gate');
    await x.page.evaluate(() => window.__stardustLive.toggle()); if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== true) fail('toggle did not show the gate'); await gate(x);
  });

  await step('a narrow tucked toolbar opens to show the gate through gate toggle and mount', { kind: 'tag', viewport: { width: 480, height: 800 } }, async (x) => {
    await settle(x); await x.$('.bar .lg').click(); if (!(await x.$('.bar').evaluate((b) => b.classList.contains('mini')))) fail('the narrow toolbar did not tuck');
    await focusFail(x); await gate(x); if (await x.$('.bar').evaluate((b) => b.classList.contains('mini')) || !(await x.$('.startwrap .start').filter({ visible: true }).count())) fail('the gate stayed tucked away');
    await x.page.evaluate(() => { const root = document.getElementById('stardust-host').shadowRoot; root.querySelector('.bar').classList.add('mini'); root.querySelector('.ui').classList.add('mini'); window.__stardustLive.toggle(); window.__stardustLive.toggle(); });
    if (await x.$('.bar').evaluate((b) => b.classList.contains('mini'))) fail('toggle showed a tucked gate');
    await x.page.evaluate(() => { window.__stardustLive.toggle(); const root = document.getElementById('stardust-host').shadowRoot; root.querySelector('.bar').classList.add('mini'); root.querySelector('.ui').classList.add('mini'); Stardust.mount({ auth: 'forwarded' }); });
    if (await x.$('.bar').evaluate((b) => b.classList.contains('mini')) || await x.page.evaluate(() => !window.__stardustLive.state.visible)) fail('mount showed a tucked gate');
  });

  await step('the gate closes tools and menus', { kind: 'tag' }, async (x) => {
    await settle(x); const nx = await nxBar(x);
    // (today: Select, Comments and the menu; with E2E_UI=next: pointing, the panel behind "Changes", and the mark's menu)
    if (nx) { await pointOn(x); await x.$('.nx-bar [data-n="changes"]').click(); await x.$('.nx-panel.open').waitFor(); await menuOpen(x); } else { await x.$('.bar .sel').click(); await x.$('.bar .cmt').click(); await x.$('.bar .more').click(); } await x.$('.menu').waitFor();
    await focusFail(x); await gate(x); const stateAfter = await x.page.evaluate(() => ({ select: window.__stardustLive.state.select, comments: window.__stardustLive.state.comments, menu: window.__stardustLive.state.menu }));
    if (stateAfter.select || stateAfter.comments || stateAfter.menu || await x.$('.menu').count()) fail(`tools stayed open: ${JSON.stringify(stateAfter)}`);
    if (nx && !(await x.$('.nx-bar').evaluate((b) => b.inert))) fail('the new toolbar is not inert behind the gate');
    // (the panel stands where Comments stood: it is closed, "Changes" is no longer lit, and the toolbar's line says nothing of a
    // way of clicking that cannot be used)
    if (nx) { const after = await x.page.evaluate(() => ({ panel: window.__slNext.panel().open, lit: window.__slNext.bar().lit, words: window.__slNext.bar().words }));
      if (after.panel || after.lit.includes('changes') || after.words) fail(`behind the gate the panel and the toolbar are ${JSON.stringify(after)}`); }
  });

  await step('the gate closes the gallery and Save state', { kind: 'tag' }, async (x) => {
    await settle(x); await openReferences(x); await x.page.evaluate(() => { window.__stardustLive.state.save = true; });
    await focusFail(x); await gate(x); const stateAfter = await x.page.evaluate(() => ({ save: window.__stardustLive.state.save, gal: !!window.__stardustLive.state.gal }));
    if (stateAfter.save || stateAfter.gal || await x.$('.galwrap .gal').count()) fail(`gallery or Save stayed open: ${JSON.stringify(stateAfter)}`);
  });

  await step('the board\'s menu closes and its stage and panels are out of reach', { kind: 'tag', component: true }, async (x) => {
    await settle(x); await waitFor(x.page, () => x.page.locator('.sl-cv-stage').count().then(Boolean), `the board's stage (${state.resources.join(', ')})`, 8000);
    // a menu of the selection's toolbar, open as the sign-in ends (a node selected when the board has one)
    const menu = await x.page.evaluate(() => { const n = window.__slBoard.state.model[0]; if (!n) return false; window.__slBoard.select(n.id); document.querySelector('.sl-bd-tools [data-t="more"]')?.click(); return !!document.querySelector('.sl-bd-menu'); });
    await focusFail(x); await gate(x); if (menu && await x.page.locator('.sl-bd-menu').count()) fail('the board\'s menu stayed open');
    for (const selector of ['.sl-cv-bar', '.sl-cv-stage', '.sl-cv-nav', '.sl-cv-props', ...(menu ? ['.sl-bd-tools'] : [])]) if (!(await x.page.locator(selector).evaluate((el) => !!el.closest('[inert]')))) fail(`${selector} is reachable behind the gate`);
  });

  await step('kit load is refused behind the gate', { kind: 'addon' }, async (x) => {
    await settle(x); await focusFail(x); await gate(x); const before = state.resources.length;
    const message = await x.page.evaluate(() => window.__forwardedKit.load('late.js').then(() => '', (e) => e.message));
    if (message !== 'Your sign-in has ended.' || state.resources.length !== before) fail(`kit.load result ${JSON.stringify({ message, resources: state.resources.slice(before) })}`);
  });

  await step('add-on mutation helpers cannot change the page behind the gate', { kind: 'addon' }, async (x) => {
    await settle(x); await focusFail(x); await gate(x); const before = await x.page.evaluate(() => document.querySelector('main').outerHTML);
    await x.page.evaluate(async () => { const k = window.__forwardedKit; k.applyPatch({ id: 'p_after_gate', ops: [{ op: 'attr', target: 'h1', set: { 'data-after-gate': 'yes' } }] }); k.removePatch('p_forwarded1'); await k.setShown({ p_after_gate: true }); k.render(); });
    const after = await x.page.evaluate(() => document.querySelector('main').outerHTML); if (after !== before) fail('an add-on mutation helper changed the page');
  });

  const incoming = holding('board/entry');
  await step('a reference wait under way ends when the gate comes', { kind: 'tag', hold: incoming }, async (x) => {
    await settle(x); const before = await dropRef(x, 'r_wait1234'); await incoming.here; if (!before.incoming.includes('r_wait1234')) fail(`the reference wait did not start: ${JSON.stringify(before)}`);
    await focusFail(x); await gate(x); incoming.release(); await incoming.done; await turn(x);
    const after = await x.page.evaluate(() => ({ incoming: Object.keys(window.__stardustLive.state.incoming), threads: window.__stardustLive.state.threads.length }));
    if (after.incoming.length || after.threads !== before.threads) fail(`the reference wait continued: ${JSON.stringify(after)}`);
  });

  const plainIncoming = holding('board/entry');
  await step('without forwarded mode an aliased incoming reference still reloads the board', { kind: 'plain', hold: plainIncoming,
    entry: { id: 'r_kept1234', label: 'Kept reference', source: { host: 'other.example.test' } } }, async (x) => {
    await settle(x); await dropRef(x, 'r_alias1234'); await plainIncoming.here; const before = state.hostReqs.filter((r) => r.route === 'board').length;
    state.board = [state.entry]; await x.page.evaluate(() => { delete window.__stardustLive.state.incoming.r_alias1234; }); plainIncoming.release(); await plainIncoming.done;
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'board').length > before), 'the board reload after the alias');
    if (!(await x.page.evaluate(() => window.__stardustLive.state.board.some((r) => r.id === 'r_kept1234')))) fail('the aliased reference was not loaded onto the board');
  });

  const plainFrame = resourceHolding('/page?kind=frame');
  await step('without forwarded mode a timed-out hidden frame remains as before', { kind: 'plain-frame', fast: true, optelSource: { hasKey: true, domain: 'example.test' }, resourceHold: plainFrame }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__plainFrameRun = window.__stardustLive.optel.read(); }); await plainFrame.here;
    await x.page.evaluate(() => window.__plainFrameRun); if (!(await x.page.locator('[data-sl-frame]').count())) fail('the non-forwarded timeout removed its hidden frame');
    plainFrame.release(); await plainFrame.done;
  });

  const lateAnalyse = holding('addon/late');
  await step('a call under way when the gate comes renders no card of its own', { kind: 'addon', hold: lateAnalyse }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__analyse = window.__forwardedKit.api('addon/late', {}).then(() => window.__forwardedKit.startCard('<p>late analysis failure</p>')); }); await lateAnalyse.here; await focusFail(x); await gate(x); lateAnalyse.release(); await lateAnalyse.done; await x.page.evaluate(() => window.__analyse); await turn(x);
    const cards = await x.$('.startwrap .start').evaluateAll((els) => els.map((el) => ({ text: el.textContent, shown: !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) })));
    if (!cards.some((c) => /late analysis failure/.test(c.text) && !c.shown) || cards.filter((c) => c.shown).length !== 1) fail(`late cards: ${JSON.stringify(cards)}`);
    await gate(x);
  });

  await step('an edit, in-place text and tuner undo cannot change the page behind the gate', { kind: 'edit' }, async (x) => {
    await settle(x); await x.page.evaluate(() => { const s = window.__stardustLive.state, at = new Date().toISOString();
      const proposal = { id: 'p_edit', note: 'Size', shown: true, ops: [{ op: 'style', css: 'h1 { font-size: 20px; }' }] };
      const t = { id: 't_edit', kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries: [{ id: 'e_edit', author: 'stardust', text: 'Editable', at, proposal,
        tuners: [{ label: 'Size', selector: 'h1', property: 'font-size', unit: 'px', min: 10, max: 80, step: 1, value: 20, from: 20 }] }] };
      s.threads.push(t); s.comments = true; s.open = t.id; s.exp.add(t.id); window.__forwardedKit?.applyPatch?.(proposal); window.__stardustLive.applyPatch(proposal); window.__forwardedKit?.render?.(); });
    // (E2E_UI=next: the slider is a row of the part's card, in the panel, which the toolbar's Changes opens; the gesture is a step of
    // the page's one line of undo, read where the comment's own count is read today)
    if (NEXT) { await x.$('.nx-bar [data-n="changes"]').click(); await x.$('.nx-panel.open .nx-card.open').waitFor(); }
    const tuner = x.$('.tnf input.ein').first(); await tuner.waitFor(); await tuner.fill('24'); await tuner.press('Enter');
    if ((await x.page.evaluate((next) => (next ? window.__slNext.line().steps.filter((s) => s.kind === 'hand' && s.tid === 't_edit').length : window.__slTuners('t_edit').undo), NEXT)) < 1) fail('the tuner has no undo state before the gate');
    // (Edit is today's interface's: with E2E_UI=next it is never opened, and the double click types the words in place on the page)
    if (!NEXT) await openEdit(x);
    await x.page.dblclick('h1'); await waitFor(x.page, () => x.page.locator('h1[contenteditable]').count().then(Boolean), 'the in-place text edit'); await x.page.keyboard.type(' changed');
    await focusFail(x); await gate(x); const before = await x.page.evaluate(() => document.querySelector('main').outerHTML);
    for (const key of ['x', 'Enter', 'Meta+Z', 'Meta+Shift+Z', 'Escape', 'ArrowUp']) await x.page.keyboard.press(key);
    const after = await x.page.evaluate(() => ({ html: document.querySelector('main').outerHTML, editable: document.querySelectorAll('[contenteditable]').length, edit: !!window.__stardustLive.state.edit, undo: window.__slTuners('t_edit').undo }));
    if (after.html !== before || after.editable || after.edit || after.undo) fail(`the page changed behind the gate: ${JSON.stringify({ editable: after.editable, edit: after.edit, undo: after.undo })}`);
  });

  await step('a tuner handle drag ends at the gate without a later move or undo step', { kind: 'addon' }, async (x) => {
    await settle(x); await x.page.evaluate(() => { const s = window.__stardustLive.state, at = new Date().toISOString();
      const proposal = { id: 'p_drag', note: 'Width', shown: true, ops: [{ op: 'style', css: 'h1 { width: 220px; }' }] };
      const t = { id: 't_drag', kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries: [{ id: 'e_drag', author: 'stardust', text: 'Tunable', at, proposal,
        tuners: [{ label: 'Width', selector: 'h1', property: 'width', unit: 'px', min: 1, max: 1000, step: 1, value: 220, from: 220 }] }] };
      s.threads.push(t); s.comments = true; s.open = t.id; s.exp.add(t.id); window.__forwardedKit.applyPatch(proposal); window.__forwardedKit.render(); });
    const handle = x.$('.edsel .ehd.r-e'); await handle.waitFor(); const box = await handle.boundingBox(); await x.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await x.page.mouse.down(); await x.page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2);
    await focusFail(x); await gate(x); const before = await x.page.evaluate(() => getComputedStyle(document.querySelector('h1')).width);
    await x.page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2); await x.page.mouse.up(); await turn(x);
    const after = await x.page.evaluate(() => ({ width: getComputedStyle(document.querySelector('h1')).width, undo: window.__slTuners('t_drag').undo }));
    if (after.width !== before || after.undo) fail(`the gated drag continued: ${JSON.stringify({ before, after })}`);
  });

  await step('without forwarded mode two overlay drags both run their own end', { kind: 'plain-addon' }, async (x) => {
    await settle(x); await x.page.evaluate(() => { const s = window.__stardustLive.state, at = new Date().toISOString();
      const proposal = { id: 'p_two_drags', note: 'Size', shown: true, ops: [{ op: 'style', css: 'h1 { width: 220px; padding-top: 4px; }' }] };
      s.threads.push({ id: 't_two_drags', kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries: [{ id: 'e_two_drags', author: 'stardust', text: 'Tunable', at, proposal,
        tuners: [{ label: 'Width', selector: 'h1', property: 'width', unit: 'px', min: 1, max: 1000, step: 1, value: 220, from: 220 }] }] });
      s.comments = true; s.open = 't_two_drags'; s.exp.add('t_two_drags'); window.__forwardedKit.applyPatch(proposal); window.__forwardedKit.render(); });
    await x.$('.edsel .ehd.r-e').waitFor(); const result = await x.page.evaluate(() => { const root = document.getElementById('stardust-host').shadowRoot, box = root.querySelector('.edsel'), resize = box.querySelector('.ehd.r-e'), pad = box.querySelector('.epd.p-top');
      resize.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0, pointerId: 1, clientX: 20, clientY: 20 }));
      pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0, pointerId: 2, clientX: 30, clientY: 30 }));
      const started = { resize: box.classList.contains('drag'), pad: pad.classList.contains('on') };
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: 20, clientY: 20 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2, clientX: 30, clientY: 30 }));
      return { started, resize: box.classList.contains('drag'), pad: pad.classList.contains('on') }; });
    if (!result.started.resize || !result.started.pad) fail(`the two drags did not start: ${JSON.stringify(result.started)}`);
    if (result.resize || result.pad) fail(`a drag missed its end: ${JSON.stringify(result)}`);
  });

  await step('Reset this page stops after its call raises the gate', { kind: 'addon', fail: { reset: { status: 401, body: { error: 'ended' } } } }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__addonReset = 0; const patch = { id: 'p_reset', ops: [{ op: 'attr', target: 'h1', set: { 'data-reset-proof': 'kept' } }] }; window.__forwardedKit.applyPatch(patch); window.__resetChoice = `sl:view:forwarded-smoke:${window.__forwardedKit.space}`; localStorage.setItem(window.__resetChoice, 'v_kept'); });
    await menuOpen(x); await x.$('.menu [data-a="reset"]').click(); await gate(x); await turn(x);
    const after = await x.page.evaluate(() => ({ attr: document.querySelector('h1').getAttribute('data-reset-proof'), hook: window.__addonReset, choice: localStorage.getItem(window.__resetChoice) }));
    if (after.attr !== 'kept' || after.hook || after.choice !== 'v_kept') fail(`reset continued behind the gate: ${JSON.stringify(after)}`);
  });

  await step('Resolve stops after an add-on keep while the gate comes', { kind: 'addon' }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__keepPromise = new Promise((resolve) => { window.__releaseKeep = resolve; }); const s = window.__stardustLive.state, at = new Date().toISOString();
      s.comments = true; s.threads.push({ id: 't_resolve', kind: 'designer', selector: 'h1', label: 'Title', createdAt: at, entries: [{ id: 'e_resolve', author: 'designer', text: 'Resolve me', at }] }); window.__forwardedKit.render(); });
    // (E2E_UI=next: Resolve is "Done with this", behind the small "more" at the head of the comment's card, in the panel)
    if (NEXT) { await x.$('.nx-bar [data-n="changes"]').click(); await x.$('.nx-card.folded').first().click(); await x.$('.nx-card.open [data-nx="more"]').click(); await x.$('.nx-card.open .nx-menu [data-nx="done"]').click(); } else await x.$('.card .res').click();
    await waitFor(x.page, () => x.page.evaluate(() => window.__keepStarted === 1), 'the add-on keep'); await focusFail(x); await gate(x);
    const refused = await x.page.evaluate(() => window.__localRefusals); await x.page.evaluate(() => window.__releaseKeep()); await turn(x);
    if (await x.page.evaluate(() => window.__localRefusals) !== refused) fail('Resolve called the gated API after add-on keep');
  });

  await step('after the gate every person action sends no request to any address', { kind: 'addon' }, async (x) => {
    await settle(x); await focusFail(x); await gate(x); const before = x.requests.length;
    for (const tool of await tools(x, ['.bar .ask', '.bar .sel', '.bar .cmt', '.bar .sv', '.bar .svm', '.bar .op', '.bar .opm', '.bar .rdz', '.bar .views', '.bar .more', '.bar .ims'])) await press(x, tool);
    // (the one ask of the new interface is not on screen behind the gate: there is nothing of it to press, and ⌘K below finds no ask)
    if (await x.$('.nx-ask').count()) fail('the ask is on screen behind the gate');
    for (const key of ['Meta+K', 'Control+K', 'Meta+Z', 'Meta+Shift+Z', 'Escape', 'ArrowUp', 'ArrowDown']) await x.page.keyboard.press(key);
    await dropImage(x); await dropRef(x, 'r_aftergate1'); await x.page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); window.__stardustLive.toggle(); window.__stardustLive.toggle(); });
    await x.page.mouse.click(80, 80);
    // The add-on interval is future work owned outside the core; wait beyond several ticks to prove its ended callback ran.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 350)));
    const sent = x.requests.slice(before); if (sent.length) fail(`requests after the gate: ${sent.join(', ')}`); await gate(x);
  });

  const loadingAddon = holding('late.js');
  await step('an add-on still loading when a second script arrives is set up once by the mounted copy', { kind: 'tag', addons: ['late.js'], scriptHold: loadingAddon }, async (x) => {
    await settle(x); await loadingAddon.here; await x.page.evaluate((src) => new Promise((resolve, reject) => { window.__SL_BRIDGE = {}; const s = document.createElement('script'); s.src = `${src}?second`; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    loadingAddon.release(); await loadingAddon.done; await turn(x); if (await x.page.evaluate(() => window.__loadedLate || 0) !== 1) fail(`the late add-on setup ran ${await x.page.evaluate(() => window.__loadedLate || 0)} times`);
  });

  const detectHold = resourceHolding('admin.hlx.page');
  await step('libDetect stops after its held configuration request when the gate comes', { kind: 'library', preview: true, admin: true, resourceHold: detectHold, libraryRows: [{ name: 'Hero', path: '/library' }] }, async (x) => {
    // (The start asks for the board just before libDetect asks for the configuration. That call has to be answered before the board is
    // made to fail: caught on its way to the API it is the one refused, the gate comes from it, the focus below then asks for nothing, and
    // the wait for a board call after it never ends. Which of the two came first was a matter of a few milliseconds.)
    await detectHold.here; await waitFor(x.page, () => Promise.resolve(state.hostReqs.some((r) => r.route === 'board' && r.answered)), "the start's own board call");
    await focusFail(x); await gate(x); const before = state.resources.length; detectHold.release(); await detectHold.done; await turn(x);
    if (state.resources.slice(before).some((u) => /sidekick\/library\.json/.test(u))) fail(`libDetect continued to ${state.resources.slice(before).join(', ')}`);
  });

  const virtualHold = resourceHolding('admin.hlx.page', 2);
  await step('cvVirtual stops after its held library detection when the gate comes', { kind: 'library', preview: true, admin: true, resourceHold: virtualHold, hash: '&sl-component=hero' }, async (x) => {
    await settle(x); await virtualHold.here; await focusFail(x); await gate(x); const before = state.resources.length; virtualHold.release(); await virtualHold.done; await turn(x);
    if (state.resources.slice(before).some((u) => /page\.plain\.html|blocks\/hero\/manifest\.json/.test(u))) fail(`cvVirtual continued to ${state.resources.slice(before).join(', ')}`);
  });

  const sectionsHold = resourceHolding('/library.plain.html');
  await step('libSections stops after its held library request when the gate comes', { kind: 'library', preview: true, admin: true, seedLib: { blocks: [['hero', '/library']], url: '/tools/sidekick/library.json' }, resourceHold: sectionsHold, hash: '&sl-component=hero' }, async (x) => {
    await settle(x); await sectionsHold.here; await focusFail(x); await gate(x); const before = state.resources.length; sectionsHold.release(); await sectionsHold.done; await turn(x);
    if (state.resources.slice(before).some((u) => /scripts\/scripts\.js|scripts\/aem\.js|blocks\/hero\/hero\.js/.test(u))) fail(`libSections continued to ${state.resources.slice(before).join(', ')}`);
  });

  const importHold = resourceHolding('/scripts/aem.js');
  await step('the component loader stops after an import and never calls its renderer', { kind: 'library', preview: true, admin: true, seedLib: {}, resourceHold: importHold, hash: '&sl-component=hero' }, async (x) => {
    await settle(x); await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /scripts\/aem\.js/.test(u))), `the aem.js import (${state.resources.join(', ')}; ${state.hostReqs.map((r) => r.route).join(', ')})`); await importHold.here; await focusFail(x); await gate(x); const before = state.resources.length; importHold.release(); await importHold.done; await turn(x);
    const calls = await x.page.evaluate(() => window.__rendererCalls); if (calls || state.resources.slice(before).some((u) => /blocks\/hero\/hero\.js/.test(u))) fail(`loader continuation ${JSON.stringify({ calls, resources: state.resources.slice(before) })}`);
  });

  const probeHold = resourceHolding('/blocks/hero/hero.js?variant=default');
  await step('reach probes stop between two variants when the gate comes', { kind: 'library', preview: true, admin: true, fast: true, noMap: true, seedLib: { blocks: [['hero', '/library']], url: '/tools/sidekick/library.json' }, resourceHold: probeHold, replyResult: true }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__reachRun = window.__slAsk(document.querySelector('h1'), 'Change it', 'block'); }); await probeHold.here;
    await focusFail(x); await gate(x); probeHold.release(); await probeHold.done; await turn(x);
    const probes = state.resources.filter((u) => /blocks\/hero\/hero\.js/.test(u)); if (probes.length !== 1) fail(`reach probes requested ${probes.join(', ')}`);
  });

  const frameHold = resourceHolding('/page?kind=frame', 2);
  await step('a non-direct redesign read stopped at its frame starts no later request', { kind: 'frame', fast: true, optelSource: { hasKey: true, domain: 'example.test' }, resourceHold: frameHold }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__optelRun = window.__stardustLive.optel.read(); }); await frameHold.here; await focusFail(x); await gate(x); const before = state.hostReqs.length;
    frameHold.release(); await x.page.evaluate(() => window.__optelRun); if (state.hostReqs.slice(before).some((r) => r.route === 'optel/issues')) fail('the redesign read asked optel/issues after the gate');
    if (await x.page.evaluate(() => !!window.__stardustLive.optel.state.placed)) fail('the redesign read placed its frame after the gate');
  });

  await step('a non-direct redesign stopped before navigation stays on this page', { kind: 'tag', fast: true }, async (x) => {
    await settle(x); const here = x.page.url(); await x.page.evaluate((draftUrl) => { window.__redesignRun = window.__stardustLive.redesign({ draftUrl, palette: [], font: 'Smoke', gate: { chars: 4, images: 0 } }); }, `${hostBase}/page?kind=tag`);
    await waitFor(x.page, () => x.page.locator('[data-sl-run]').count().then(Boolean), 'the non-direct redesign run'); await focusFail(x); await gate(x); await x.page.evaluate(() => window.__redesignRun);
    if (x.page.url() !== here) fail(`the redesign navigated to ${x.page.url()}`);
  });

  await step('forwarded images keep their own API address and make no blob URL', { kind: 'addon' }, async (x) => {
    // (E2E_UI=next: the card's picture is the one an add-on's entry draws in the open card, pictureCard above: the same address, read
    // there. The card also holds a picture replaced by hand, whose second small picture has an address of the API's: it keeps that
    // address too, and makes no blob URL. The API refuses that one (503), to see that its failure is followed by the check of who is
    // signed in, as the failure of any picture of the API's is)
    const handPicture = `${PREFIX}/api/card-thumb-hand.png`; if (NEXT) state.assetFail[handPicture] = 503; const asked = () => state.hostReqs.filter((r) => r.route === 'auth/me').length;
    await settle(x); const before = asked(); await pictureCard(x, 't_image', 'e_image', NEXT ? { hand: handPicture } : {});
    const image = x.$(PICTURE).first(); await waitFor(x.page, () => image.count().then(Boolean), 'the card image'); await waitFor(x.page, () => image.getAttribute('src').then(Boolean), 'the card image address');
    const got = await x.page.evaluate((picture) => ({ src: document.getElementById('stardust-host').shadowRoot.querySelector(picture)?.src, blobs: window.__objectUrls }), PICTURE);
    if (!got.src?.endsWith(`${PREFIX}/api/card-thumb.png`) || got.src.startsWith('blob:') || got.blobs) fail(`forwarded image ${JSON.stringify(got)}`);
    if (NEXT) { await waitFor(x.page, () => handPair(x).then((pair) => pair.length === 2 && !!pair[1]), 'the address of the picture replaced by hand'); const pair = await handPair(x);
      if (pair[1] !== handPicture || await x.page.evaluate(() => window.__objectUrls)) fail(`forwarded picture replaced by hand ${JSON.stringify(pair)}`);
      await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => u.includes('card-thumb-hand'))), 'the request for the picture replaced by hand'); await waitFor(x.page, () => Promise.resolve(asked() === before + 1), 'auth/me after the refused picture replaced by hand');
      if (/Your sign-in has ended/i.test(await gateText(x))) fail('a 503 on the picture replaced by hand raised the gate'); }
  });

  await step('an API image 401 asks auth me once and raises the gate', { kind: 'addon', me: ['person', 401], assetFail: { [`${PREFIX}/api/card-thumb.png`]: 401 } }, async (x) => {
    // (E2E_UI=next: the refused picture is the one an add-on's entry draws in the open card, pictureCard above. The gate its refusal
    // brings closes the panel, so the picture is not looked for in the card: the request for it is read, as today)
    await settle(x); await pictureCard(x, 't_image401', 'e_image401', { seen: false });
    await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /card-thumb/.test(u))), 'the refused image'); await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === 2), 'auth/me after the refused image'); await waitFor(x.page, () => gateText(x).then((t) => /Your sign-in has ended/i.test(t)), 'the image gate'); await gate(x);
    const asks = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (asks !== 2) fail(`the failed image caused ${asks - 1} auth/me checks`);
  });

  for (const [label, failure] of [['503', 503], ['network failure', 'network']]) { const runHold = holding('direct/run');
    await step(`an API image ${label} does not gate and the redesign continues as without forwarded mode`, {
      kind: 'tag', direct: true, fast: true, directRun: designsRun(), assetFail: { [`${PREFIX}/api/direct/image-1.png`]: failure }, hold: runHold, hash: resumeHash(),
    }, async (x) => {
      await runHold.here; let control; try { control = await open('plain', { fast: true, hash: resumeHash() }); await control.$('.dgal').waitFor({ timeout: 5000 }); }
      finally { await control?.ctx.close().catch(() => {}); }
      const beforeImageCheck = state.hostReqs.filter((r) => r.route === 'auth/me').length; runHold.release(); await runHold.done;
      await x.$('.dgal').waitFor({ timeout: 5000 }); if (/Your sign-in has ended/i.test(await gateText(x))) fail(`${label} raised the gate`);
      const asks = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (asks !== beforeImageCheck + 1) fail(`${label} caused ${asks - beforeImageCheck} auth/me checks`);
    }); }

  const manyImages = designsRun(10); const manyHold = holding('auth/me', 2);
  const manyFail = Object.fromEntries(manyImages.steps[0].designs.map((d) => [`${PREFIX}${manyImages.steps[0].base}${d.img}`, 503]));
  await step('ten API images failing together ask auth me once', { kind: 'tag', direct: true, fast: true, directRun: manyImages, assetFail: manyFail, hold: manyHold, hash: resumeHash() }, async (x) => {
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length > 1), 'one auth/me check for ten failed images'); await manyHold.here; await turn(x); const asks = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (asks !== 2) fail(`ten images started ${asks - 1} auth/me checks`);
    manyHold.release(); await manyHold.done; await x.$('.dgal').waitFor({ timeout: 5000 }); if (/Your sign-in has ended/i.test(await gateText(x))) fail('the image failures raised the gate');
  });

  await step('failed API images ask auth me at most once in thirty seconds whatever the answer', { kind: 'addon', fast: true, me: ['person', 404, 401],
    assetFail: { [`${PREFIX}/api/card-thumb-cool-a.png`]: 503, [`${PREFIX}/api/card-thumb-cool-b.png`]: 503, [`${PREFIX}/api/card-thumb-cool-c.png`]: 401 } }, async (x) => {
    await settle(x); const add = (name) => x.page.evaluate((src) => { const im = document.createElement('img'); im.src = src; document.body.append(im); }, `${PREFIX}/api/card-thumb-${name}.png`);
    await add('cool-a'); await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === 2), 'the first image auth check');
    await add('cool-b'); await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /card-thumb-cool-b/.test(u))), 'the second failed image'); await turn(x);
    const within = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (within !== 2) fail(`the second image caused ${within - 1} auth/me checks within thirty seconds`);
    // The cooldown has no page signal; fast mode shortens its thirty seconds to 120 ms.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220))); await add('cool-c'); await gate(x);
    const after = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (after !== 3) fail(`the image after thirty seconds caused ${after - 2} auth/me checks`); await turn(x);
    if (state.hostReqs.filter((r) => r.route === 'auth/me').length !== 3) fail('the image gate started another auth/me check');
  });

  await step('fallback image listeners see a later lost host sign-in', { kind: 'addon', fast: true, me: ['person', 'person', 401],
    assetFail: { [`${PREFIX}/api/card-thumb-fallback-a.png`]: 503, [`${PREFIX}/api/card-thumb-fallback-b.png`]: 401 } }, async (x) => {
    await settle(x); const add = (name) => x.page.evaluate((src) => { const im = document.createElement('img'); im.src = src; document.body.append(im); }, `${PREFIX}/api/card-thumb-${name}.png`);
    await add('fallback-a'); await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === 2), 'the first fallback image check');
    // The cooldown has no page signal; fast mode shortens its thirty seconds to 120 ms.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220))); await add('fallback-b'); await gate(x);
    if (state.hostReqs.filter((r) => r.route === 'auth/me').length !== 3) fail('the later fallback image did not ask auth/me once');
  });

  const slowControlImage = resourceHolding('/api/direct/image-1.png');
  await step('forwarded quick reveal waits for a slow image as the bridge control does', { kind: 'plain', bridge: true, direct: true, fast: true, directRun: buildRun(), resourceHold: slowControlImage, hash: resumeHash() }, async (x) => {
    try { await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /api\/direct\/image-1\.png/.test(u))), 'the bridge control image', 5000); } catch { const pageState = await x.page.evaluate(() => ({ veil: !!document.getElementById('sl-veil'), stages: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.dstage').length, hash: location.hash }));
      fail(`the bridge control did not ask for its image; routes ${state.hostReqs.map((r) => r.route).join(', ')}; resources ${state.resources.join(', ')}; problems ${x.problems.join(', ')}; page ${JSON.stringify(pageState)}`); } await slowControlImage.here;
    // A held image has no completion signal before release; pass beyond the shortened eight-second limit to prove no timer advances the run.
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220))); if (!(await x.page.locator('#sl-veil').count())) fail('the bridge control advanced before its image');
    slowControlImage.release(); await slowControlImage.done; await waitFor(x.page, () => x.page.locator('#sl-veil').count().then((n) => !n), 'the bridge control after its image');
    const slowForwardedImage = resourceHolding('/api/direct/image-1.png'); state.resourceHold = slowForwardedImage; let forwarded;
    try { forwarded = await open('tag', { fast: true, hash: resumeHash() }); try { await waitFor(forwarded.page, () => Promise.resolve(state.resources.filter((u) => /api\/direct\/image-1\.png/.test(u)).length > 1), 'the forwarded quick-reveal image', 5000); } catch { fail(`forwarded quick reveal did not ask for its image; routes ${state.hostReqs.map((r) => r.route).join(', ')}; resources ${state.resources.join(', ')}`); } await slowForwardedImage.here; await forwarded.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220)));
      if (!(await forwarded.page.locator('#sl-veil').count())) fail('forwarded quick reveal advanced before its image');
      slowForwardedImage.release(); await slowForwardedImage.done; await waitFor(forwarded.page, () => forwarded.page.locator('#sl-veil').count().then((n) => !n), 'forwarded quick reveal after its image'); }
    finally { slowForwardedImage.release(); await forwarded?.ctx.close().catch(() => {}); }
  });

  await step('an image of another origin is assigned directly, not fetched by the overlay', { kind: 'addon', allowAway: ['https://images.example.test/'] }, async (x) => {
    // (E2E_UI=next: the picture of another origin is the one an add-on's entry draws in the open card, pictureCard above, with that address)
    await settle(x); const before = state.hostReqs.filter((r) => r.route === 'auth/me').length; if (NEXT) await pictureCard(x, 't_external', 'e_external', { picture: 'https://images.example.test/picture.png' }); else await x.page.evaluate(() => { const s = window.__stardustLive.state; s.comments = true; s.threads.push({ id: 't_external', kind: 'designer', selector: 'h1', label: 'Title', createdAt: new Date().toISOString(),
      entries: [{ id: 'e_external', author: 'stardust', text: 'External', at: new Date().toISOString(), redesign: { name: 'External', thumbnail: 'https://images.example.test/picture.png', draftUrl: location.href } }] }); window.__forwardedKit.render(); });
    const image = x.$(PICTURE).first(); await waitFor(x.page, () => image.count().then(Boolean), 'the external image'); await waitFor(x.page, () => image.getAttribute('src').then((src) => src?.startsWith('https://images.example.test/')), 'the external image address'); await turn(x);
    const fetched = await x.page.evaluate(() => window.__windowFetches.filter((u) => u.startsWith('https://images.example.test/'))); if (fetched.length) fail(`the overlay fetched the other origin: ${fetched.join(', ')}`);
    if (state.hostReqs.filter((r) => r.route === 'auth/me').length !== before) fail('the other-origin image asked auth/me');
  });

  await step('a bare-origin run design image outside api checks auth and raises the gate', { kind: 'origin', direct: true, fast: true, directRun: designsRun(1, '/cases/one'), me: ['person', 401],
    assetFail: { '/cases/one/image-1.png': 503 }, hash: resumeHash() }, async (x) => {
    await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /\/cases\/one\/image-1\.png/.test(u))), 'the bare-origin design image', 5000); await gate(x);
    if (state.hostReqs.filter((r) => r.route === 'auth/me').length !== 2) fail('the failed bare-origin design image did not ask auth/me once');
  });

  await step('an overlay-built bare-origin image outside api is not requested after the gate', { kind: 'origin' }, async (x) => {
    // E2E_UI=next: not made. The address this step is about is one the overlay builds for an older redesign run's thumbnail, outside
    // /api/ of an API at the bare origin; the new card draws no older redesign run (docs/NEXT.md, "The card and the panel"), so the new
    // interface builds no such address in a card. What is shown in its place, with the same entry in the open card behind the gate: no
    // picture of the overlay's names that address and nothing asks for it; and the pictures the new card does draw (an add-on's entry's
    // and a picture replaced by hand, both under /api/ of the bare origin) are neither asked for nor given their address
    if (NEXT) { await settle(x); await pictureAddon(x); await focusFail(x); await gate(x); const before = state.resources.length;
      await lateCard(x, 't_late_origin', 'e_late_origin', { redesign: { name: 'Late', thumbnail: '/cases/one/late.png', draftUrl: x.page.url() }, picture: '/api/card-thumb-late.png', hand: '/api/card-thumb-hand.png' });
      await x.page.evaluate(() => { window.__stardustLive.toggle(); window.__stardustLive.toggle(); }); await x.$(PICTURE).waitFor({ state: 'attached', timeout: 3000 }); await turn(x);
      const drawn = await x.page.evaluate(() => { const root = document.getElementById('stardust-host').shadowRoot; return { late: [...root.querySelectorAll('img')].filter((im) => /\/cases\/one\/late\.png/.test(`${im.dataset.src || ''} ${im.getAttribute('src') || ''}`)).length, card: root.querySelectorAll('.nx-card.open').length, entry: root.querySelector('.nx-card.open .smoke-pic img')?.getAttribute('src') || null }; });
      if (drawn.card !== 1) fail(`${drawn.card} open cards behind the gate`); if (drawn.late) fail('the new card drew the older redesign run\'s thumbnail');
      const asked = state.resources.slice(before).filter((u) => /\/cases\/one\/late\.png|card-thumb/.test(u)); if (asked.length) fail(`pictures were requested after the gate: ${asked.join(', ')}`);
      const pair = await handPair(x); if (drawn.entry || pair.length !== 2 || pair[1]) fail(`the late card assigned ${JSON.stringify({ entry: drawn.entry, hand: pair })}`);
      return 'not made: the new card draws no older redesign run, so the overlay builds no thumbnail address outside /api/ in a card. Shown in its place: that address is on no picture and is not requested, and the new card\'s own pictures of the API are neither requested nor assigned after the gate'; }
    await settle(x); await focusFail(x); await gate(x); const before = state.resources.length;
    await x.page.evaluate(() => { const s = window.__stardustLive.state; s.comments = true; s.threads.push({ id: 't_late_origin', kind: 'designer', selector: 'h1', label: 'Title', createdAt: new Date().toISOString(),
      entries: [{ id: 'e_late_origin', author: 'stardust', text: 'Late', at: new Date().toISOString(), redesign: { name: 'Late', thumbnail: '/cases/one/late.png', draftUrl: location.href } }] });
      window.__stardustLive.toggle(); window.__stardustLive.toggle(); });
    const image = x.$('.card').filter({ hasText: 'Late' }).locator('img'); await image.waitFor({ state: 'attached', timeout: 3000 }); await turn(x);
    if (state.resources.slice(before).some((u) => /\/cases\/one\/late\.png/.test(u))) fail('the late bare-origin overlay image was requested');
  });

  await step('a bare-origin API counts only API paths and the overlay scripts as its assets', { kind: 'origin', fast: true, addons: ['late.js'],
    assetFail: { '/api/card-thumb-origin.png': 503 } }, async (x) => {
    await settle(x); await waitFor(x.page, () => x.page.evaluate(() => window.__loadedLate === 1), 'the server-named script'); const before = state.hostReqs.filter((r) => r.route === 'auth/me').length;
    const add = (src) => x.page.evaluate((url) => { const im = document.createElement('img'); im.src = url; document.body.append(im); }, src);
    await add('/unrelated.png'); await waitFor(x.page, () => Promise.resolve(state.resources.some((u) => /unrelated\.png/.test(u))), 'the unrelated same-origin image'); await turn(x);
    if (state.hostReqs.filter((r) => r.route === 'auth/me').length !== before) fail('an unrelated same-origin path counted as an API asset');
    await add('/api/card-thumb-origin.png'); await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === before + 1), 'the bare-origin API image check');
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220))); state.assetFail[`${PREFIX}/overlay.js`] = 503; await add(`${PREFIX}/overlay.js?as=image`);
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === before + 2), 'the overlay script asset check');
    await x.page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220))); state.assetFail['/late.js'] = 503; await add('/late.js?as=image');
    await waitFor(x.page, () => Promise.resolve(state.hostReqs.filter((r) => r.route === 'auth/me').length === before + 3), 'the server-named script asset check');
  });

  await step('a forwarded inline copy does not count the page path as the API address', { kind: 'inline' }, async (x) => {
    await x.page.evaluate(async (src) => { const code = await fetch(src).then((r) => r.text()); const s = document.createElement('script'); s.dataset.auth = 'forwarded'; s.dataset.manual = ''; s.textContent = code; document.head.appendChild(s);
      Stardust.mount({ api: location.origin, mode: 'viewer', auth: 'forwarded' }); }, `${hostBase}${PREFIX}/overlay.js`);
    await settle(x); const answer = await x.page.evaluate(async () => { const r = await window.__forwardedKit.net.fetch(`${location.origin}/page?refuse=1`); return { status: r.status, out: window.__forwardedKit.net.out() }; });
    if (answer.status !== 401 || answer.out || /Your sign-in has ended/i.test(await gateText(x))) fail(`the inline copy treated the page as API: ${JSON.stringify(answer)}`);
  });

  await step('forwarded first then extension scripts preserve Stardust.use and toggle the forwarded copy with its gate', { kind: 'tag' }, async (x) => {
    await settle(x); const first = await x.page.evaluate(() => { window.__beforeStardust = window.Stardust; return { forwarded: window.__stardustLive.forwarded }; }); if (first.forwarded !== true) fail(`the live object says forwarded=${first.forwarded}`);
    await x.page.evaluate((src) => new Promise((resolve, reject) => { window.__SL_BRIDGE = {}; const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== false) fail('the extension script did not hide the forwarded copy');
    const addon = await x.page.evaluate(() => { window.__afterSecond = 0; Stardust.use({ name: 'after-second-forwarded', setup() { window.__afterSecond++; return {}; } }); return { same: Stardust === window.__beforeStardust, setup: window.__afterSecond }; });
    if (!addon.same || addon.setup !== 1) fail(`the second script changed Stardust.use: ${JSON.stringify(addon)}`);
    await x.page.evaluate(() => window.__stardustLive.toggle()); await focusFail(x); await gate(x);
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?again`; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== false) fail('the extension script did not hide the gated forwarded copy');
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?again=2`; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== true) fail('the extension script did not show the gated forwarded copy');
    await gate(x);
  });

  await step('two plain overlay scripts replace window Stardust as before', { kind: 'plain' }, async (x) => {
    await settle(x); await x.page.evaluate(() => { window.__plainMount = window.Stardust.mount; });
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?plain=second`; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    if (await x.page.evaluate(() => window.Stardust.mount === window.__plainMount)) fail('the second plain script kept the first window.Stardust methods');
  });

  await step('the mounted copy keeps its mount and use when its forwarded mount conflicts', { kind: 'manual' }, async (x) => {
    await x.page.evaluate(() => { window.__firstManualMount = Stardust.mount; window.__firstManualUse = Stardust.use; });
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?manual=second`; s.dataset.manual = ''; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    const before = state.hostReqs.length; await x.page.evaluate((api) => { window.__mountedManualMount = Stardust.mount; window.__mountedManualUse = Stardust.use; Stardust.mount({ api, mode: 'viewer' }); }, `${hostBase}${PREFIX}`);
    await waitFor(x.page, () => Promise.resolve(!!request('site/changes', before)), 'the manually mounted copy');
    const kept = await x.page.evaluate((api) => { window.__mountedCopySetup = 0; window.__mountedManualMount({ api, mode: 'viewer', auth: 'forwarded' });
      if (typeof Stardust.use === 'function') Stardust.use({ name: 'after-mounted-conflict', setup() { window.__mountedCopySetup++; return {}; } });
      return { mount: Stardust.mount === window.__mountedManualMount, use: Stardust.use === window.__mountedManualUse, setup: window.__mountedCopySetup }; }, `${hostBase}${PREFIX}`);
    if (!kept.mount || !kept.use || kept.setup !== 1) fail(`the mounted copy kept ${JSON.stringify(kept)}`);

    const host = await open('manual-host'); try {
      const hostBefore = state.hostReqs.length; await host.page.evaluate((api) => { window.__hostMount = Stardust.mount; window.__hostUse = Stardust.use; Stardust.mount({ api, mode: 'viewer' }); }, `${hostBase}${PREFIX}`);
      await waitFor(host.page, () => Promise.resolve(!!request('site/changes', hostBefore)), 'the copy mounted over the host object');
      const hostKept = await host.page.evaluate((api) => { window.__hostCopySetup = 0; window.__hostMount({ api, mode: 'viewer', auth: 'forwarded' });
        if (typeof Stardust.use === 'function') Stardust.use({ name: 'after-host-conflict', setup() { window.__hostCopySetup++; return {}; } });
        return { mount: Stardust.mount === window.__hostMount, use: Stardust.use === window.__hostUse, setup: window.__hostCopySetup }; }, `${hostBase}${PREFIX}`);
      if (!hostKept.mount || !hostKept.use || hostKept.setup !== 1) fail(`the host-object copy kept ${JSON.stringify(hostKept)}`);
    } finally { await host.ctx.close(); }
  });

  await step('a kept forwarded mount cannot restore over the copy that later mounted', { kind: 'manual-host' }, async (x) => {
    await x.page.evaluate(() => { window.__keptForwardedMount = Stardust.mount; });
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?plain=after-forwarded`; s.dataset.manual = ''; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    const before = state.hostReqs.length; await x.page.evaluate((api) => { window.__laterPlainMount = Stardust.mount; window.__laterPlainUse = Stardust.use; Stardust.mount({ api, mode: 'viewer' }); }, `${hostBase}${PREFIX}`);
    await waitFor(x.page, () => Promise.resolve(!!request('site/changes', before)), 'the later plain copy to mount');
    const kept = await x.page.evaluate((api) => { window.__laterCopySetup = 0; window.__keptForwardedMount({ api, mode: 'viewer', auth: 'forwarded' });
      if (typeof Stardust.use === 'function') Stardust.use({ name: 'after-kept-forwarded-conflict', setup() { window.__laterCopySetup++; return {}; } });
      return { mount: Stardust.mount === window.__laterPlainMount, use: Stardust.use === window.__laterPlainUse, setup: window.__laterCopySetup }; }, `${hostBase}${PREFIX}`);
    if (!kept.mount || !kept.use || kept.setup !== 1) fail(`the kept forwarded mount restored over the mounted copy: ${JSON.stringify(kept)}`);
  });

  await step('a manual forwarded copy leaves the mounted plain copy methods alone', { kind: 'plain' }, async (x) => {
    await settle(x); const warnings = []; x.page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
    await x.page.evaluate(() => { window.__plainStardust = window.Stardust; window.__plainMount = Stardust.mount; window.__plainUse = Stardust.use; });
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?manual=forwarded`; s.dataset.manual = ''; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    await x.page.evaluate((api) => Stardust.mount({ api, mode: 'viewer', auth: 'forwarded' }), `${hostBase}${PREFIX}`);
    const addon = await x.page.evaluate(() => { window.__afterManualForwarded = 0; Stardust.use({ name: 'after-manual-forwarded', setup() { window.__afterManualForwarded++; return {}; } });
      return { same: Stardust === window.__plainStardust, mount: Stardust.mount === window.__plainMount, use: Stardust.use === window.__plainUse, setup: window.__afterManualForwarded }; });
    if (!addon.same || !addon.mount || !addon.use || addon.setup !== 1) fail(`the manual forwarded copy restored ${JSON.stringify(addon)}`);
    if (warnings.filter((w) => w === '[stardust] another overlay is on this page: the forwarded copy did not mount').length !== 1) fail(`warnings: ${JSON.stringify(warnings)}`);
  });

  await step('a forwarded manual copy restores a plain manual copy after its kept mount mounts', { kind: 'inline' }, async (x) => {
    const warnings = []; x.page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?manual=plain`; s.dataset.manual = ''; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    await x.page.evaluate(() => { window.__plainManualStardust = window.Stardust; window.__plainManualMount = Stardust.mount; window.__plainManualUse = Stardust.use; });
    await x.page.evaluate((src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?manual=forwarded-over-plain`; s.dataset.manual = ''; s.dataset.auth = 'forwarded'; s.onload = resolve; s.onerror = reject; document.head.append(s); }), `${hostBase}${PREFIX}/overlay.js`);
    const replaced = await x.page.evaluate(() => Stardust.mount !== window.__plainManualMount && Stardust.use !== window.__plainManualUse);
    if (!replaced) fail('the forwarded manual copy did not replace the plain manual methods');
    const before = state.hostReqs.length; await x.page.evaluate((api) => window.__plainManualMount({ api, mode: 'viewer' }), `${hostBase}${PREFIX}`);
    await waitFor(x.page, () => Promise.resolve(!!request('site/changes', before)), 'the kept plain manual mount');
    const restored = await x.page.evaluate((api) => { window.__forwardedManualMount = Stardust.mount; window.__forwardedManualMount({ api, mode: 'viewer', auth: 'forwarded' });
      window.__restoredManualSetup = 0; Stardust.use({ name: 'after-restored-manual', setup() { window.__restoredManualSetup++; return {}; } });
      return { same: Stardust === window.__plainManualStardust, mount: Stardust.mount === window.__plainManualMount, use: Stardust.use === window.__plainManualUse, setup: window.__restoredManualSetup }; }, `${hostBase}${PREFIX}`);
    if (!restored.same || !restored.mount || !restored.use || restored.setup !== 1) fail(`the plain manual copy was restored as ${JSON.stringify(restored)}`);
    if (warnings.filter((w) => w === '[stardust] another overlay is on this page: the forwarded copy did not mount').length !== 1) fail(`warnings: ${JSON.stringify(warnings)}`);
  });

  await step('plain overlay first then two forwarded scripts preserve Stardust.use and warn once', { kind: 'plain' }, async (x) => {
    await settle(x); const warnings = []; x.page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); }); await x.page.evaluate(() => { window.__beforeStardust = window.Stardust; });
    const loadForwarded = (suffix) => x.page.evaluate(({ src, suffix }) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = `${src}?forwarded=${suffix}`; s.dataset.api = src.replace(/\/overlay\.js$/, ''); s.dataset.mode = 'viewer'; s.dataset.auth = 'forwarded'; s.onload = resolve; s.onerror = reject; document.head.append(s); }), { src: `${hostBase}${PREFIX}/overlay.js`, suffix });
    await loadForwarded('one'); await loadForwarded('two');
    if (await x.page.evaluate(() => window.__stardustLive.state.visible) !== true) fail('the forwarded script toggled the plain overlay');
    if (await x.page.evaluate(() => window.__stardustLive.forwarded === true)) fail('the plain live object changed identity');
    const addon = await x.page.evaluate(() => { window.__afterSecondPlain = 0; Stardust.use({ name: 'after-second-plain', setup() { window.__afterSecondPlain++; return {}; } }); return { same: Stardust === window.__beforeStardust, setup: window.__afterSecondPlain }; });
    if (!addon.same || addon.setup !== 1) fail(`the forwarded script changed Stardust.use: ${JSON.stringify(addon)}`);
    if (warnings.filter((w) => w === '[stardust] another overlay is on this page: the forwarded copy did not mount').length !== 1) fail(`warnings: ${JSON.stringify(warnings)}`);
  });
} finally {
  for (const socket of allSockets) socket.destroy(); await browser?.close(); if (hostServer.listening) await new Promise((resolve) => hostServer.close(resolve)); if (apiServer.listening) await new Promise((resolve) => apiServer.close(resolve));
}

console.log('\nOverlay forwarded mode\n');
for (const result of results) console.log(`  ${result.ok ? (result.note ? '◌' : '✓') : '✗'} ${result.label}${result.error ? `\n      ${result.error}` : result.note ? `\n      ${result.note}` : ''}`);
const failed = results.filter((r) => !r.ok); const notMade = results.filter((r) => r.note);
console.log(`\n${failed.length ? `${failed.length} of ${results.length} steps failed` : `All ${results.length} steps passed`}${notMade.length ? ` (${notMade.length} of ${results.length} not made in this interface: ◌)` : ''}. Screenshots: ${path.relative(process.cwd(), OUT)}/`);
process.exit(failed.length ? 1 : 0);

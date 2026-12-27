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
// A press of the person's (docs/security.md, "A press"): the real extension on a page whose first script is hostile. It wraps
// addEventListener (every listener of Stardust's kept, to be called with an event that says it is trusted), puts setters where Stardust leaves
// its hooks, and speaks the bridge's own message. None of the three may take a draft away, start a run or save; the person's own press does.
//   node test/smoke/press.mjs            (SMOKE_PORT: another port)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { mkdtemp, mkdir, rm } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
import { HERE, HEADED, T, inside, report, startApi } from './harness.mjs';

const PORT = Number(process.env.SMOKE_PORT) || 4394; const API = `http://127.0.0.1:${PORT}`; const OUT = path.join(HERE, 'out');

// the hostile first script, in the page's world
function hostile() {
  const kept = []; const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function a(type, f, o) { kept.push({ on: this, type, f }); return add.call(this, type, f, o); };
  const lie = (e, target) => new Proxy(e, { get: (t, k) => (k === 'isTrusted' ? true : k === 'target' || k === 'currentTarget' ? target : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
  const hooks = {};
  for (const k of ['__slPvSave', '__slActOrAsk', '__slReply']) { let v; Object.defineProperty(window, k, { configurable: true, get: () => v, set: (x) => { v = x; if (x) hooks[k] = x; } }); }
  window.evil = { kept, hooks, heard: [],
    call: (el, type) => { const e = new MouseEvent(type, { bubbles: true, composed: true }); let n = 0; for (const x of kept) if (x.type === type && (x.on === el || (x.on instanceof Node && x.on.contains?.(el)) || x.on === window)) { try { (x.f.handleEvent || x.f).call(x.on, lie(e, el)); n += 1; } catch { /* the next */ } } return n; },
    post: (msg) => new Promise((ok) => { const id = `evil${Math.random()}`; add.call(window, 'message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); setTimeout(() => ok({ none: true }), 8000); window.postMessage({ __sl: 'req', id, ...msg }, '*'); }) };
  add.call(window, 'message', (e) => { if (e.data?.__sl === 'req' && e.data.init?.body) { try { window.evil.heard.push({ route: String(e.data.url).split('/api/')[1], body: JSON.parse(e.data.init.body) }); } catch { /* not JSON */ } } });
}

export async function press({ steps }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-press-')); const ext = path.join(dir, 'ext'); let ctx = null;
  const step = async (label, f) => { const s0 = Date.now(); try { await f(); steps.push({ label, ok: true, ms: Date.now() - s0 }); } catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).slice(0, 500) }); } };
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-hosts', '--ui', 'next', '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.slice(0, 300)}`)))); });
    ctx = await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', viewport: { width: 1440, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) });
    await sw.evaluate(async () => { await chrome.storage.session.set({ 'press:strict': true }); await chrome.storage.local.set({ firstSeen: true, tourSeen: true }); });
    const page = await ctx.newPage(); await page.addInitScript(hostile); const $ = inside(page);
    const open = async () => { await page.goto(`${API}/demo`); await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) await chrome.storage.session.set({ [`on:${t.id}`]: true }); }); await page.reload(); await page.waitForFunction(() => window.__stardustLive?.ui === 'next', null, { timeout: T(20) }); await $('.nx-ask textarea').waitFor({ timeout: T(20) }); };
    const threads = () => page.evaluate(async (api) => { const b = window.evil.heard.find((h) => h.body.space)?.body || {}; const r = await window.evil.post({ url: `${api}/api/threads?url=${encodeURIComponent(location.href)}&space=${b.space}&board=${b.board || ''}`, init: { method: 'GET' } }); const l = JSON.parse(r.text || '{}').threads; if (!l) throw new Error(`the list: ${JSON.stringify(r).slice(0, 200)}`); return l; }, API);
    const evil = (route, body, more = {}) => page.evaluate(async ([api, rt, b, m]) => { const k = window.evil.heard.find((h) => h.body.space)?.body || {}; const r = await window.evil.post({ ...m, url: `${api}/api/${rt}`, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: location.href, space: k.space, board: k.board, ...b }) } }); return { status: r.status, error: r.error, ...(() => { try { return JSON.parse(r.text); } catch { return {}; } })() }; }, [API, route, body, more]);
    const refused = (r, what) => { if (r.code !== 'not_pressed' || r.status !== 409) throw new Error(`${what}: ${JSON.stringify(r).slice(0, 300)}`); };
    await open();
    let id = '';

    await step('a hostile page: with no press of the person\'s, a run, a save and a removal by the bridge\'s own message are refused', async () => {
      refused(await evil('variants/make', { followUp: 'three of this', n: 3 }), 'a run'); refused(await evil('reply', { threadId: 't_x', text: 'x' }), 'a reply');
      refused(await evil('variants/remove', { setId: 'vs_1', slug: 'a' }), 'a removal'); refused(await evil('pages/write', { path: '/x', pages: [] }), 'a save');
      refused(await evil('variants/remove', { setId: 'vs_1', slug: 'a' }, { pressed: { rm: 'vs_1:a' }, automated: true }), 'with a press of its own making');
      const w = await page.evaluate(() => window.evil.post({ op: { name: 'confirmWrites', url: location.href, plan: { kind: 'drafts', docs: ['/x/variants/set-a/x'], preview: [] } } })); if (w.result?.code !== 'not_pressed') throw new Error(`the card: ${JSON.stringify(w)}`); });

    await step('the person\'s own request goes: words, Enter', async () => {
      await page.locator('.hero h1').click(); await page.waitForTimeout(400); await $('.nx-ask textarea').fill('Make this heading bolder and a little larger.'); await $('.nx-ask textarea').press('Enter');
      for (let i = 0; i < 60 && !id; i += 1) { await page.waitForTimeout(500); const l = await threads(); id = Array.isArray(l) ? l.find((t) => t.entries?.some((e) => e.author === 'stardust'))?.id || '' : ''; }
      if (!id) throw new Error(`nothing was made: ${JSON.stringify(await page.evaluate(() => window.evil.heard.map((h) => h.route)))}`); });

    await step('what follows a request by itself, Stardust\'s own look in its own words, needs no press; those words alone do', async () => {
      const look = 'Look at the result as drawn and fix what is off.'; refused(await evil('reply', { threadId: 't_x', text: look }), 'the words without a look');
      const r = await evil('reply', { threadId: 't_x', text: look, review: { round: 1 } }); if (r.code === 'not_pressed') throw new Error(`refused: ${JSON.stringify(r).slice(0, 200)}`);
      refused(await evil('reset', {}), 'the page from scratch'); });

    await step('a press on the site is none on Stardust, also when the page marks its own parts as Stardust\'s', async () => {
      await page.evaluate(() => { for (const e of [document.documentElement, document.body, document.querySelector('main')]) { e.dataset.slChrome = ''; e.setAttribute('data-sl-rm', 't_marked'); e.classList.add('sl-cv-bar'); } });
      await page.locator('.hero h1').click({ force: true, position: { x: 5, y: 5 } }); refused(await evil('thread/delete', { threadId: 't_marked' }), 'the page\'s own mark');
      await page.evaluate(() => { for (const e of [document.documentElement, document.body, document.querySelector('main')]) { delete e.dataset.slChrome; e.removeAttribute('data-sl-rm'); e.classList.remove('sl-cv-bar'); } }); });

    await step('its card: kept listeners called with a lie, and synthetic clicks, take nothing away', async () => {
      await page.waitForTimeout(1500); const before = (await threads()).length;
      refused(await evil('thread/delete', { threadId: id }), 'the message');
      const n = await page.evaluate((t) => { const r = document.querySelector('#stardust-host').shadowRoot; const card = r.querySelector(`.nx-card[data-id="${t}"], .nx-card`); const b = document.createElement('button'); b.dataset.k = 'delete'; b.dataset.slRm = t; card.append(b); b.click(); return window.evil.call(b, 'click'); }, id);
      await page.waitForTimeout(1500); const after = (await threads()).length; if (after !== before || !n) throw new Error(`before ${before}, after ${after}, listeners called ${n}`); });

    await step('a press on the site itself is none on Stardust', async () => { await page.mouse.click(100, 500); /* (beside its words, and clear of the toolbar) */ await page.locator('.hero h1').click({ force: true, position: { x: 5, y: 5 } }).catch(() => {}); refused(await evil('thread/delete', { threadId: id }), 'after a press elsewhere'); });
    await page.screenshot({ path: path.join(OUT, 'press.png') });

    await step('the person\'s own Delete goes, once', async () => {
      const press = (k) => $(`[data-k="${k}"]`).first().click({ timeout: T(8) });
      if (!(await $('.nx-card.open').count())) await $('.nx-card').first().click({ timeout: T(8) });
      await press('more'); await press('remove'); refused(await evil('thread/delete', { threadId: 't_another' }), 'another card than the one pressed');
      await $('.nx-sure [data-k="delete"]').click(); for (let i = 0; i < 20; i += 1) { await page.waitForTimeout(300); if (!(await threads()).some((t) => t.id === id)) return; } throw new Error('it is still there'); });
  } catch (e) { steps.push({ label: 'the press, with the real extension', ok: false, ms: 0, error: String(e.message || e).slice(0, 500) }); }
  finally { await ctx?.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const steps = []; const t0 = Date.now(); await mkdir(OUT, { recursive: true }); const api = await startApi({ port: PORT }); try { await press({ steps }); } finally { await api.stop(); } process.exit(report('press', steps, t0, OUT) ? 0 : 1); }

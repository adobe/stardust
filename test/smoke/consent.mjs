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
// What Stardust sends, and the person's yes to it (packages/extension/consent.js), in the real extension: before the yes the icon's click opens the
// window that says it, no page has the overlay and nothing is asked of the server; Not now leaves it so; the yes starts it on that tab; a
// reload does not ask again; the options take it back, and the overlay goes. The server is counted by a door in front of it.
//   node test/smoke/consent.mjs   (SMOKE_PORT: another port, this one takes the third after it and the one after that)
import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import http from 'node:http'; import path from 'node:path'; import os from 'node:os'; import { mkdtemp, mkdir, rm } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
import { HERE, HEADED, T, fenced, own, report, startApi } from './harness.mjs';

const PORT = (Number(process.env.SMOKE_PORT) || 4394) + 3; const DOOR = own(PORT + 1); const API = `http://127.0.0.1:${DOOR}`; const OUT = path.join(HERE, 'out');
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); }); const must = (yes, what, got) => { if (!yes) throw new Error(`${what}: ${JSON.stringify(got)}`.slice(0, 500)); };
const until = async (f, ms, what) => { const t0 = Date.now(); for (;;) { const v = await f().catch(() => false); if (v) return v; if (Date.now() - t0 > ms) throw new Error(what); await wait(150); } };

export async function consent({ steps }) { await mkdir(OUT, { recursive: true }); const api = await startApi({ port: PORT, env: { SL_ON: 'next' } }); const calls = [];
  const door = http.createServer((q, s) => { if (q.url.startsWith('/api/')) calls.push(q.url); const r = http.request({ port: PORT, host: '127.0.0.1', path: q.url, method: q.method, headers: q.headers }, (a) => { s.writeHead(a.statusCode, a.headers); a.pipe(s); }); r.on('error', () => s.destroy()); q.pipe(r); }); await new Promise((ok) => { door.listen(DOOR, '127.0.0.1', ok); });
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-consent-')); const ext = path.join(dir, 'ext'); let ctx = null; let dead = false;
  const step = async (label, f) => { if (dead) return; const s0 = Date.now(); try { await f(); steps.push({ label: `the yes to what is sent: ${label}`, ok: true, ms: Date.now() - s0 }); } catch (e) { dead = true; steps.push({ label: `the yes to what is sent: ${label}`, ok: false, ms: Date.now() - s0, error: String(e.message || e).slice(0, 700) }); } };
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-hosts', '--ui', 'next', '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c ? no(new Error(err.slice(-400))) : ok())); });
    ctx = await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] }));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) }); await sw.evaluate(async () => { await chrome.storage.session.set({ 'consent:ask': true }); await chrome.storage.local.set({ firstSeen: true, tourSeen: true, name: 'Sam' }); });
    const page = await ctx.newPage(); await page.goto(`${API}/blocks`); const there = () => page.evaluate(() => !!window.__stardustLive);
    const click = () => sw.evaluate(async (at) => { const [t] = (await chrome.tabs.query({})).filter((x) => (x.url || '').startsWith(at)); return globalThis.stardustClicked(t); }, `${API}/blocks`);
    const window_ = async (f) => { const [w] = await Promise.all([ctx.waitForEvent('page', { timeout: T(10) }), f()]); await w.waitForLoadState(); await w.locator('#yes').waitFor(); return w; }; const quiet = async (what) => { await wait(1200); must(!(await there()) && !calls.length, what, { there: await there(), calls }); };
    let win = null;
    await step('the icon\'s first click opens the window that says it; the page has no overlay and the server is asked nothing', async () => { win = await window_(click); must(/\/consent\.html#tab:\d+$/.test(win.url()), 'another window', win.url());
      const said = await win.locator('body').innerText(); for (const w of ['The page', 'What you ask for', 'usage data', 'Who you are', 'AI model']) must(said.includes(w), `it does not say "${w}"`, said); must(await win.locator('#privacy').isHidden(), 'a privacy link to nowhere', ''); await win.screenshot({ path: path.join(OUT, 'consent-window.png') }); await quiet('before the yes'); });
    await step('nor on a tab marked for its site, on a site turned on, or for a page that asks by itself', async () => { await sw.evaluate(async (at) => { const site = globalThis.stardustGate.siteOf(at); const [t] = (await chrome.tabs.query({})).filter((x) => (x.url || '').startsWith(at)); await globalThis.stardustGate.mark(t.id, site); await globalThis.stardustGate.setAlways(site, true); }, `${API}/blocks`);
      await page.reload(); await page.evaluate((a) => postMessage({ __sl: 'req', id: 'x1', url: `${a}/api/identify`, init: { method: 'POST', body: '{}' } }, '*'), API); await quiet('a page got through'); await sw.evaluate(async (at) => globalThis.stardustGate.setAlways(globalThis.stardustGate.siteOf(at), false), `${API}/blocks`); });
    await step('Not now closes it, and nothing has changed; a sign-in from the options asks first too', async () => { await Promise.all([win.waitForEvent('close'), win.locator('#no').click()]); await quiet('after Not now');
      const o = await ctx.newPage(); await o.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`); await o.locator('#consentSay', { hasText: 'nothing is sent' }).waitFor({ timeout: T(5) }); const w = await window_(() => o.evaluate(() => { chrome.runtime.sendMessage({ type: 'sl-options-auth', signin: true }); })); must(w.url().endsWith('#signin'), 'another window', w.url()); await w.close(); await o.close(); });
    await step('the yes starts Stardust on that tab, and is kept', async () => { win = await window_(click); calls.length = 0; await Promise.all([win.waitForEvent('close'), win.locator('#yes').click()]); await until(there, T(20), 'the overlay did not come'); await until(async () => calls.length > 0, T(10), 'the server was asked nothing');
      const k = await sw.evaluate(async () => (await chrome.storage.local.get('consent')).consent); must(/^\d+\.\d+$/.test(k?.v || '') && Date.parse(k.at) > 0, 'the yes was not kept', k); const n = ctx.pages().length; await page.reload(); await until(there, T(20), 'it did not come back after a reload'); must(ctx.pages().length === n, 'asked again', ctx.pages().map((p) => p.url())); });
    await step('the options say since when, and take it back: the overlay goes, and nothing is sent', async () => { const o = await ctx.newPage(); await o.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`); await o.locator('#consentSay', { hasText: 'You agreed on' }).waitFor({ timeout: T(5) }); await o.locator('#consent').screenshot({ path: path.join(OUT, 'consent-options.png') });
      await o.locator('#consentStop').click(); await o.locator('#consentSay', { hasText: 'nothing is sent' }).waitFor({ timeout: T(5) }); await until(async () => !(await page.evaluate(() => document.getElementById('stardust-host')?.isConnected)), T(10), 'the overlay stayed'); await wait(500); calls.length = 0; await page.reload(); await quiet('after Stop'); await o.close(); });
    await step('other words ask again', async () => { await sw.evaluate(() => chrome.storage.local.set({ consent: { v: '0.0', at: new Date().toISOString() } })); win = await window_(click); await quiet('an old yes counted'); await win.close(); });
  } catch (e) { steps.push({ label: 'the yes to what is sent', ok: false, ms: 0, error: String(e.message || e).slice(0, 500) }); } finally { await ctx?.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); door.closeAllConnections?.(); door.close(); await api.stop(); } }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const steps = []; const t0 = Date.now(); await consent({ steps }); process.exit(report('the yes to what is sent', steps, t0, OUT) ? 0 : 1); }

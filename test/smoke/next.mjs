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
// Stardust smoke test, the interface being built behind a switch (docs/NEXT.md): the overlay on the demo page with the switch on, headless,
// against a server of its own (test/smoke/server.mjs, the fixed fake model) that allows it (SL_ON=next), on a fresh state. run.mjs is the
// same for today's interface, on a server that keeps the new one off. Each step of the build adds its checks here.
//   node test/smoke/next.mjs           every step
//   --headed                           watch it
// A screenshot per step in test/smoke/out/next/. It fails on an overlay error, an API error, or a step that never happens.
import { chromium } from 'playwright';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { mkdir, rm } from 'node:fs/promises';
import { startApi, before, watch, inHost, stepper } from './harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const OUT = path.join(HERE, 'out/next');
const HEADED = process.argv.includes('--headed');
// (SMOKE_PORT is run.mjs's port: this file takes the next one, the one after for a server that keeps the new interface off, and one more
// for a server that keeps it off and knows nobody)
const PORT = (Number(process.env.SMOKE_PORT) || 4394) + 1; const API = `http://127.0.0.1:${PORT}`; const API_OFF = `http://127.0.0.1:${PORT + 1}`; const API_OUT = `http://127.0.0.1:${PORT + 2}`;
const T = (s) => s * 1000;

const steps = [];
async function demo(browser, { off, out }) {
  await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // what the extension sets before it injects, with the switch on; and an add-on that keeps what the kit told it
  await before(ctx, { __SL_API: API, __SL_UI: 'next' });
  await ctx.addInitScript(() => { (window.__slAddons = window.__slAddons || []).push({ name: 'smoke-next', setup: (kit) => { window.__smokeKit = { next: kit.next }; return {}; } }); });
  const page = await ctx.newPage(); const problems = watch(page, API);
  const $ = inHost(page);
  const step = stepper({ page, problems, steps, out: OUT });
  // the overlay added by its two script tags, as run.mjs's first step does, then the one hook that says it is up
  const up = (p) => p.waitForFunction(() => window.__stardustLive?.ready === true, null, { timeout: T(15) });
  const tags = async (p, api = API) => { await p.addScriptTag({ url: `${api}/capture.js` }); await p.addScriptTag({ url: `${api}/overlay.js` }); await up(p); };
  const open = async (p, address) => { await p.goto(address); await tags(p, new URL(address).origin); };
  // what a page says of the switch
  const said = (p) => p.evaluate(() => { const h = document.getElementById('stardust-host'); const L = window.__stardustLive; const html = document.documentElement.classList;
    return { ui: L?.ui, ready: L?.ready, stopped: L?.stopped, host: h.getAttribute('data-ui'), theme: h.className, html: html.contains('sl-nx'), light: html.contains('sl-nx-light'), next: window.__slNext ? window.__slNext.on : null,
      kit: window.__smokeKit?.next, sheets: h.shadowRoot.adoptedStyleSheets.length, search: location.search, kept: sessionStorage.getItem('sl:ui-next'), refused: localStorage.getItem('sl:ui-refused'), stored: localStorage.getItem('sl:theme') }; });
  const on = (s) => s.ui === 'next' && s.host === 'next' && s.html && s.next === true && s.kit === true;
  const now = (s) => s.ui === 'now' && s.host === null && !s.html && !s.light && s.next === null && s.sheets === 2;
  const must = (part, ok, what, s) => { if (!ok) throw new Error(`(${part}) ${what}: ${JSON.stringify(s)}`); };
  try {
    await step('open: the switch on', async () => {
      // (a) the switch on: the host and <html> say so, window.__slNext is there, the kit says next, boot has drawn
      // (the third adopted sheet comes with the ground, the second pull request of step 0: its count joins this part then)
      await open(page, `${API}/demo`); await $('.bar').waitFor({ timeout: T(15) }); let s = await said(page);
      must('a', on(s) && s.ready === true && s.stopped === null && s.theme === 't-dark' && !s.light, 'the switch on', s);
      await page.screenshot({ path: path.join(OUT, 'a-the-switch-on.png') }).catch(() => {});
      // two themes: a stored Indigo draws as dark and stays stored; Light is light, and <html> follows it
      await page.evaluate(() => localStorage.setItem('sl:theme', 'indigo')); await page.reload(); await tags(page); s = await said(page);
      must('a', on(s) && s.theme === 't-dark' && !s.light && s.stored === 'indigo', 'a stored Indigo', s);
      await page.evaluate(() => localStorage.setItem('sl:theme', 'light')); await page.reload(); await tags(page); s = await said(page);
      must('a', on(s) && s.theme === 't-light' && s.light && s.stored === 'light', 'the light theme', s);
      await page.evaluate(() => localStorage.setItem('sl:theme', 'dark'));

      // (b) the address word, for the tab: ?sl-ui=now is today's interface, taken out of the address, kept across a reload; ?sl-ui=next brings it back
      await open(page, `${API}/demo?sl-ui=now`); s = await said(page);
      must('b', now(s) && s.search === '' && s.kept === '0' && s.kit === false && s.theme === 't-dark', '?sl-ui=now', s);
      await page.reload(); await tags(page); s = await said(page); must('b', now(s) && s.kept === '0', 'a reload after ?sl-ui=now', s);
      // (with the switch off a stored Indigo is Indigo, as today)
      await page.evaluate(() => localStorage.setItem('sl:theme', 'indigo')); await page.reload(); await tags(page); s = await said(page);
      must('b', now(s) && s.theme === 't-indigo', 'a stored Indigo with the switch off', s); await page.evaluate(() => localStorage.setItem('sl:theme', 'dark'));
      // (what else the address holds stays as it was written)
      await open(page, `${API}/demo?a=1%20b&sl-ui=next&c#d`); s = await said(page);
      must('b', on(s) && s.search === '?a=1%20b&c' && s.kept === '1' && (await page.evaluate(() => location.hash)) === '#d', '?sl-ui=next', s);
      await open(page, `${API}/demo`); s = await said(page); must('b', on(s) && s.kept === '1', 'the tab after ?sl-ui=next', s);

      // (c) off wins: a build without the switch says 'off', and the address says nothing
      { const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await before(c, { __SL_API: API, __SL_UI: 'off' });
        try { const p = await c.newPage(); watch(p, API, problems); await open(p, `${API}/demo?sl-ui=next`); s = await said(p);
          must('c', now(s) && s.kept === null && s.search === '?sl-ui=next', "window.__SL_UI = 'off' with ?sl-ui=next", s); } finally { await c.close(); } }
      // and with nothing asked at all it is off: today's interface, untouched
      { const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await before(c, { __SL_API: API });
        try { const p = await c.newPage(); watch(p, API, problems); await open(p, `${API}/demo`); s = await said(p);
          must('c', now(s) && s.kept === null && s.refused === null && s.theme === 't-dark', 'nothing asked', s); } finally { await c.close(); } }

      // (e) a phone keeps today's interface, whatever was asked
      { const c = await browser.newContext({ viewport: { width: 480, height: 900 } }); await before(c, { __SL_API: API, __SL_UI: 'next' });
        try { const p = await c.newPage(); watch(p, API, problems); await open(p, `${API}/demo`); s = await said(p); must('e', now(s), 'a window 480 px wide', s);
          await open(p, `${API}/demo?sl-ui=next`); s = await said(p); must('e', now(s) && s.kept === '1', 'a window 480 px wide with ?sl-ui=next', s); } finally { await c.close(); } }

      // (f) a server that keeps it off (no SL_ON, as a server that sets nothing): the overlay that started in the new interface loads the
      // page again, once, and comes back in today's; the refusal is remembered for the site, so the next visit does not load twice.
      // /demo?overlay brings the overlay by a script element of its own, so it is there again after the page is loaded again
      { const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await before(c, { __SL_API: off, __SL_UI: 'next' });
        try { const p = await c.newPage(); watch(p, off, problems); let loads = 0; p.on('framenavigated', (f) => { if (f === p.mainFrame()) loads += 1; });
          const settled = async () => { await p.waitForFunction(() => window.__stardustLive?.ready === true && window.__stardustLive.ui === 'now', null, { timeout: T(20) }).catch(() => { throw new Error("(f) the overlay did not come back in today's interface where the server says no"); }); await p.waitForTimeout(1500); await up(p); return said(p); };
          await p.goto(`${off}/demo?overlay`); s = await settled();
          must('f', now(s) && loads === 2 && s.kept === '0' && s.refused === off, `a server that says no (${loads} loads)`, s);
          await p.goto(`${off}/demo?overlay`); s = await settled(); must('f', now(s) && loads === 3, `the next visit (${loads} loads)`, s);
          // another tab of the same site has no word kept for it: the remembered refusal alone keeps it in today's interface, with one load
          const p2 = await c.newPage(); watch(p2, off, problems); let loads2 = 0; p2.on('framenavigated', (f) => { if (f === p2.mainFrame()) loads2 += 1; });
          await p2.goto(`${off}/demo?overlay`); await p2.waitForFunction(() => window.__stardustLive?.ready === true, null, { timeout: T(20) }); await p2.waitForTimeout(1500); s = await said(p2);
          must('f', now(s) && loads2 === 1 && s.kept === null && s.refused === off, `another tab of the site (${loads2} loads)`, s); } finally { await c.close(); } }
      // signed out, on a server that keeps it off: identify's refusal says so too, so a page opened with ?sl-ui=next by someone signed out
      // gets the one more load and ends on the sign-in card in today's interface, the rest of its address as it was written
      { const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await before(c, { __SL_API: out });
        try { const p = await c.newPage(); watch(p, out, problems); let loads = 0; p.on('load', () => { loads += 1; }); // (the page's loads: taking the word out of the address is not one)
          const refused = await p.request.post(`${out}/api/identify`, { data: { url: `${out}/demo` } }); const body = await refused.json().catch(() => null);
          if (refused.status() !== 401 || !Array.isArray(body?.off) || !body.off.includes('next')) throw new Error(`(f) the signed-out answer of identify: ${refused.status()} ${JSON.stringify(body)}`);
          await p.goto(`${out}/demo?overlay&sl-ui=next`); await p.waitForFunction(() => window.__stardustLive?.ready === true && window.__stardustLive.ui === 'now', null, { timeout: T(20) }).catch(() => { throw new Error("(f) signed out, the overlay did not come back in today's interface where the server says no"); });
          await p.waitForTimeout(1500); await up(p); s = await said(p);
          must('f', now(s) && loads === 2 && s.stopped === 'signed-out' && s.kept === '0' && s.refused === out && s.search === '?overlay', `signed out with ?sl-ui=next (${loads} loads)`, s); } finally { await c.close(); } }
      // a page whose <base> points at another origin: the word is still read, and the address is still cleaned
      { const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await before(c, { __SL_API: API });
        try { const p = await c.newPage(); watch(p, API, problems); await p.goto(`${API}/demo?sl-ui=next`); await p.evaluate((href) => { const b = document.createElement('base'); b.href = href; document.head.prepend(b); }, `http://localhost:${PORT}/`);
          await tags(p); s = await said(p); must('b', s.ui === 'next' && s.host === 'next' && s.kept === '1' && s.search === '', 'a <base> at another origin with ?sl-ui=next', s); } finally { await c.close(); } }
      // a refusal remembered for a server that no longer says no: this visit is still today's interface, and it ends the refusal
      { await page.evaluate((a) => { localStorage.setItem('sl:ui-refused', a); sessionStorage.removeItem('sl:ui-next'); }, API); await page.reload(); await tags(page); s = await said(page);
        must('f', now(s), 'a refusal remembered', s); await page.waitForFunction(() => localStorage.getItem('sl:ui-refused') === null, null, { timeout: T(10) }).catch(() => { throw new Error('(f) the refusal stayed after the server stopped saying no'); });
        await page.reload(); await tags(page); s = await said(page); must('f', on(s) && s.refused === null, 'the visit after the refusal ended', s); }
    });
  } catch (e) { if (steps.every((s) => s.ok)) steps.push({ label: 'nothing fails between the steps', ok: false, ms: 0, error: String(e?.message || e).split('\n')[0] }); } // (a step that fails has said so itself)
  if (problems.length && steps.every((s) => s.ok)) steps.push({ label: 'no errors after the last step', ok: false, error: problems.join('; ') });
  await ctx.close();
}

// three servers: one that allows the new interface (SL_ON names next, with whatever the caller's SL_ON holds), one that says nothing of
// it, and one that says nothing of it and knows nobody (every start there is signed out)
const api = await startApi({ port: PORT, env: { SL_ON: [process.env.SL_ON, 'next'].filter(Boolean).join(',') } });
const apiOff = await startApi({ port: PORT + 1, env: { SL_ON: '' } }).catch(async (e) => { await api.stop(); throw e; });
const apiOut = await startApi({ port: PORT + 2, env: { SL_ON: '', SMOKE_SIGNED_OUT: '1' } }).catch(async (e) => { await api.stop(); await apiOff.stop(); throw e; });
const browser = await chromium.launch({ headless: !HEADED, ...(process.env.SL_CHROME ? { channel: 'chrome' } : {}) });
const t0 = Date.now();
try { await demo(browser, { off: API_OFF, out: API_OUT }); } finally { await browser.close(); await api.stop(); await apiOff.stop(); await apiOut.stop(); }
const ok = steps.every((s) => s.ok);
console.log(`${ok ? '✓' : '✗'} next (${Math.round((Date.now() - t0) / 1000)} s)`);
for (const s of steps) console.log(`   ${s.ok ? '✓' : '✗'} ${s.label}  ${((s.ms || 0) / 1000).toFixed(1)} s${s.error ? `\n     ${s.error}` : ''}`);
console.log(`\nScreenshots: ${path.relative(process.cwd(), OUT)}/`);
process.exit(ok ? 0 : 1);

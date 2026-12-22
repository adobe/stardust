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
  const on = (s) => s.ui === 'next' && s.host === 'next' && s.html && s.next === true && s.kit === true && s.sheets === 3;
  const now = (s) => s.ui === 'now' && s.host === null && !s.html && !s.light && s.next === null && s.sheets === 2;
  const must = (part, ok, what, s) => { if (!ok) throw new Error(`(${part}) ${what}: ${JSON.stringify(s)}`); };
  // the ground (part d). A custom property as the colour it draws: read through a probe in the shadow root (or, on a board, in the page)
  const tokens = (p, names, inPage = false) => p.evaluate(([ns, pg]) => { const at = pg ? document.body : document.getElementById('stardust-host').shadowRoot; const i = document.createElement('i'); at.appendChild(i); const out = {};
    for (const n of ns) { i.style.color = ''; i.style.color = `var(${n}, rgba(1, 2, 3, 0.5))`; out[n] = getComputedStyle(i).color; } i.remove(); return out; }, [names, inPage]);
  // what a part of the overlay is drawn with
  const drawn = (q, props, pseudo = null) => $(q).first().evaluate((el, [ps, pse]) => { const cs = getComputedStyle(el, pse); return Object.fromEntries(ps.map((k) => [k, cs[k]])); }, [props, pseudo]);
  // (a colour without its alpha, however the browser writes it: rgb(), rgba(), or color(srgb …) for a mix)
  const hue = (c) => { const m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(c); const v = m ? m.slice(1, 4).map((x) => Math.round(parseFloat(x) * 255)) : (/^rgba?\(([^)]+)\)/.exec(c)?.[1] || '').split(',').slice(0, 3).map((x) => Math.round(parseFloat(x))); return `rgb(${v.join(', ')})`; };
  const AMBER = 'rgb(242, 169, 59)', NAVY = 'rgb(29, 42, 99)', WHITE = 'rgb(255, 255, 255)', INK = 'rgb(29, 29, 31)';
  // The sweep: no words in the colour of their own ground. Every part of the overlay that is drawn and has words of its own (in the shadow
  // root; on a board its bars in the page too, [data-sl-chrome]) is read with the ground it stands on: its own, else the nearest one under
  // it that is more than half opaque. It catches white on white from a rule nobody listed. A label made by ::before or ::after counts too
  const SWEEP = () => { const rgba = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const v = m[1].split(',').map((x) => parseFloat(x)); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
    const same = (a, b) => !!a && !!b && [0, 1, 2].every((i) => Math.abs(a[i] - b[i]) < 10); const host = document.getElementById('stardust-host'); const out = []; let read = 0;
    const name = (el) => `${el.localName}${String(el.className?.baseVal ?? el.className ?? '').trim().split(/\s+/).filter(Boolean).map((c) => `.${c}`).join('')}`;
    const ground = (el) => { for (let n = el; n && n.nodeType === 1 && n !== host && n !== document.body; n = n.parentElement) { const g = rgba(getComputedStyle(n).backgroundColor); if (g && g[3] > 0.5) return g; } return null; };
    for (const el of [...host.shadowRoot.querySelectorAll('*'), ...document.querySelectorAll('[data-sl-chrome], [data-sl-chrome] *')]) {
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue; const cs = getComputedStyle(el);
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) { const g = ground(el); if (g) { read += 1; if (same(rgba(cs.color), g)) out.push(`${name(el)} "${el.textContent.trim().slice(0, 24)}": ${cs.color} on its ground`); } }
      for (const pse of ['::before', '::after']) { const ps = getComputedStyle(el, pse); if (!/^"..*"$|attr\(|counter/.test(ps.content)) continue; const g = rgba(ps.backgroundColor); if (g && g[3] > 0.5) { read += 1; if (same(rgba(ps.color), g)) out.push(`${name(el)}${pse}: ${ps.color} on its ground`); } } }
    return { read, bad: [...new Set(out)] }; };
  const sweep = async (p, where) => { const got = await p.evaluate(SWEEP); if (got.read < 3) throw new Error(`(d) the sweep read ${got.read} parts with words ${where}`); if (got.bad.length) throw new Error(`(d) words in the colour of their own ground ${where}: ${got.bad.join(' | ')}`); };
  try {
    await step('open: the switch on', async () => {
      // (a) the switch on: the host and <html> say so, window.__slNext is there, the kit says next, boot has drawn, and the shadow root has
      // three adopted sheets (the third is the ground, NX_CSS)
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
          must('c', now(s) && s.kept === null && s.refused === null && s.theme === 't-dark', 'nothing asked', s);
          // (and a board then has its one sheet in the page: the colours' sheet is not there)
          await open(p, `${API}/blocks?sl-component=teaser`); await p.locator('.sl-cv-nav').waitFor({ timeout: T(15) }); s = await said(p);
          must('c', now(s) && (await p.evaluate(() => !!document.getElementById('sl-cv-css') && !document.getElementById('sl-nx-css'))), 'a board with nothing asked', s); } finally { await c.close(); } }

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

      // (d) the ground (docs/NEXT.md, "The colours"): today's pieces on the new colours. Navy, amber for what is selected, the one filled
      // control white, Stardust white, blue for keyboard focus; then the light theme; then a board
      { const heading = page.locator('.hero h1'); const eq = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`(d) ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
        await open(page, `${API}/demo`); s = await said(page); must('d', on(s) && s.theme === 't-dark', 'the dark theme', s);
        // the colours as custom properties, and today's set again to them
        eq('the colours', await tokens(page, ['--nx-ground', '--sl-chrome', '--sl-bg', '--sl-accent', '--sl-accent-fg', '--nx-signal', '--nx-signal-ink', '--sl-gold', '--sl-blue', '--nx-focus', '--sl-fg', '--sl-muted', '--sl-bar']),
          { '--nx-ground': NAVY, '--sl-chrome': NAVY, '--sl-bg': NAVY, '--sl-accent': WHITE, '--sl-accent-fg': NAVY, '--nx-signal': AMBER, '--nx-signal-ink': NAVY, '--sl-gold': WHITE, '--sl-blue': 'rgb(107, 140, 255)', '--nx-focus': 'rgb(107, 140, 255)', '--sl-fg': WHITE, '--sl-muted': 'rgb(169, 179, 224)', '--sl-bar': 'rgb(21, 30, 66)' });
        // Stardust's mark: white on its deep tile
        eq("the mark's core", await drawn('.bar .mk svg rect.core', ['fill']), { fill: WHITE }); eq("the mark's rays", await drawn('.bar .mk svg g', ['fill']), { fill: WHITE });
        // the part under the pointer, then selected: an amber outline, an amber tag with navy words
        if (!(await $('.bar .sel.on').count())) await $('.bar .sel').click(); await heading.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) });
        { let read = 0; for (const q of ['.hl', '.xbox']) if (await $(q).first().isVisible().catch(() => false)) { read += 1; eq(`${q}, the part under the pointer`, hue((await drawn(q, ['borderTopColor'])).borderTopColor), AMBER); }
          if (!read) throw new Error('(d) the part under the pointer: no outline was there to read'); }
        await heading.click(); await $('.xchip:not(.ghost) textarea').waitFor({ timeout: T(10) }); await $('.xsel').waitFor({ timeout: T(5) });
        eq("the selected heading's outline", await drawn('.xsel', ['borderTopColor', 'borderTopStyle']), { borderTopColor: AMBER, borderTopStyle: 'solid' });
        eq("the selected heading's tag", await drawn('.xselchip', ['backgroundColor', 'color']), { backgroundColor: AMBER, color: NAVY });
        // send: greyed while the box is empty, white with navy once there are words (the ask at the part, then the open card)
        eq('send, greyed', await drawn('.xchip:not(.ghost) .send', ['backgroundColor']), { backgroundColor: 'rgb(41, 55, 120)' });
        await $('.xchip:not(.ghost) textarea').fill('Make this heading bolder and a little larger.'); eq('send at the part', await drawn('.xchip:not(.ghost) .send', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY });
        await sweep(page, 'with the ask at the part'); await page.screenshot({ path: path.join(OUT, 'd-a-part-selected.png') }).catch(() => {});
        await $('.xchip:not(.ghost) textarea').press('Enter');
        await page.waitForFunction(() => { const r = document.querySelector('#stardust-host').shadowRoot; return !r.querySelector('.xchip:not(.ghost)') && !r.querySelector('.card .en.work') && r.querySelectorAll('.card .entries > .en').length >= 2; }, null, { timeout: T(60) });
        eq("the open card's ground", await drawn('.card:not(.min)', ['backgroundColor']), { backgroundColor: NAVY });
        await $('.card:not(.min) .reply textarea').fill('And a touch more space under it.'); eq('send in the open card', await drawn('.card:not(.min) .reply .send', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY });
        await sweep(page, 'with the card open'); await page.screenshot({ path: path.join(OUT, 'd-the-card-open.png') }).catch(() => {}); await $('.card:not(.min) .reply textarea').fill('');
        // a numbered pin: amber with a navy figure
        await page.keyboard.press('Escape'); await $('.cpn .cp').first().waitFor({ state: 'attached', timeout: T(5) }); eq('a numbered pin', await drawn('.cpn .cp', ['backgroundColor', 'color']), { backgroundColor: AMBER, color: NAVY });
        // keyboard focus: a toolbar button reached by Tab shows a blue outline, 2 px wide, 2 px away; so does a row of the menu
        await $('.bar .sel').focus(); await page.keyboard.press('Tab');
        { const f = await page.evaluate(() => { const el = document.getElementById('stardust-host').shadowRoot.activeElement; const cs = el && getComputedStyle(el); return el && { bar: !!el.closest('.bar') && el.localName === 'button', seen: el.matches(':focus-visible'), color: cs.outlineColor, style: cs.outlineStyle, width: cs.outlineWidth, away: cs.outlineOffset }; });
          eq('a toolbar button reached by Tab', f, { bar: true, seen: true, color: 'rgb(107, 140, 255)', style: 'solid', width: '2px', away: '2px' }); }
        await page.screenshot({ path: path.join(OUT, 'd-focus-on-the-toolbar.png') }).catch(() => {});
        // the menu: on the ground (its own colour is the toolbar's today), its switch's knob navy on the white track
        await $('.bar .more').click(); await $('.menu').waitFor({ timeout: T(5) }); eq("the menu's ground", await drawn('.menu', ['backgroundColor']), { backgroundColor: NAVY });
        eq("a switch that is on: its track and its knob", [await drawn('.menu .tgl.on', ['backgroundColor']), await drawn('.menu .tgl.on i', ['backgroundColor'])], [{ backgroundColor: WHITE }, { backgroundColor: NAVY }]);
        await $('.menu button').first().focus(); await page.keyboard.press('Tab');
        eq('a row of the menu reached by Tab', await page.evaluate(() => { const el = document.getElementById('stardust-host').shadowRoot.activeElement; const cs = getComputedStyle(el); return { menu: !!el.closest('.menu'), color: cs.outlineColor, style: cs.outlineStyle }; }), { menu: true, color: 'rgb(107, 140, 255)', style: 'solid' });
        await sweep(page, 'with the menu open'); await page.screenshot({ path: path.join(OUT, 'd-the-menu.png') }).catch(() => {}); await page.keyboard.press('Escape');
        // the other pieces that are kept, swept: the versions menu, the memory view, the Ask bar
        if (await $('.menu').count()) await page.keyboard.press('Escape'); await $('.bar .views').click(); await $('.menu [data-v=""]').waitFor({ timeout: T(5) });
        eq("the versions menu's main button", await drawn('.menu .vh button:last-child', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY }); await sweep(page, 'with the versions menu open'); await page.keyboard.press('Escape');
        await $('.bar .more').click(); await $('.menu [data-a="memory"]').click(); await $('.xmem .sec').first().waitFor({ timeout: T(10) }); eq("the memory view's ground", await drawn('.xmem', ['backgroundColor']), { backgroundColor: NAVY });
        await sweep(page, 'with the memory view open'); await $('.xmem [data-m=close]').click();
        await $('.bar .ask').click(); await $('.xaskbar textarea').waitFor({ timeout: T(5) }); await $('.xaskbar textarea').fill('x'); eq('send in the Ask bar', await drawn('.xaskbar .send', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY });
        await sweep(page, 'with the Ask bar open'); await $('.xaskbar textarea').fill(''); await page.keyboard.press('Escape');

        // the light theme: white surfaces, the one filled control dark with white, the selection still amber, an amber edge inside in dark amber
        await page.evaluate(() => localStorage.setItem('sl:theme', 'light')); await page.reload(); await tags(page); s = await said(page); must('d', on(s) && s.theme === 't-light' && s.light, 'the light theme', s);
        eq('the colours, light', await tokens(page, ['--nx-ground', '--sl-chrome', '--sl-accent', '--sl-accent-fg', '--nx-signal', '--nx-signal-edge', '--nx-focus', '--sl-fg']),
          { '--nx-ground': WHITE, '--sl-chrome': WHITE, '--sl-accent': INK, '--sl-accent-fg': WHITE, '--nx-signal': AMBER, '--nx-signal-edge': 'rgb(166, 109, 0)', '--nx-focus': 'rgb(79, 105, 242)', '--sl-fg': INK });
        eq("the mark's core, light", await drawn('.bar .mk svg rect.core', ['fill']), { fill: WHITE });
        if (!(await $('.bar .sel.on').count())) await $('.bar .sel').click(); const part = page.locator('.hero p').first(); await part.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await part.click();
        await $('.xchip:not(.ghost) textarea').waitFor({ timeout: T(10) }); await $('.xchip:not(.ghost) textarea').fill('Shorter, please.');
        eq('send, light', await drawn('.xchip:not(.ghost) .send', ['backgroundColor', 'color']), { backgroundColor: INK, color: WHITE });
        eq("the selected part's outline and tag, light", [await drawn('.xsel', ['borderTopColor']), await drawn('.xselchip', ['backgroundColor', 'color'])], [{ borderTopColor: AMBER }, { backgroundColor: AMBER, color: NAVY }]);
        eq("the ask's ground, light", await drawn('.xchip:not(.ghost)', ['backgroundColor']), { backgroundColor: WHITE });
        await sweep(page, 'in the light theme, with the ask at the part'); await page.screenshot({ path: path.join(OUT, 'd-light.png') }).catch(() => {}); await page.keyboard.press('Escape');
        await $('.bar .more').click(); await $('.menu').waitFor({ timeout: T(5) }); eq("the menu's ground, light", await drawn('.menu', ['backgroundColor']), { backgroundColor: WHITE }); await sweep(page, 'in the light theme, with the menu open'); await page.keyboard.press('Escape');

        // a board: the colours have a home in the page (#sl-nx-css, right after #sl-cv-css; the light values on html.sl-nx-light), and today's
        // board answers them: the selected frame's ring amber, Stardust's mark white
        const board = async () => { await page.goto(`${API}/blocks?sl-component=teaser`); await tags(page); await page.locator('.sl-cv-nav').waitFor({ timeout: T(15) }); await page.evaluate(() => window.__slTour?.end()); await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) }); };
        await board(); eq('the board, light: the sheets in the page and the theme', await page.evaluate(() => ({ after: document.getElementById('sl-cv-css')?.nextElementSibling?.id, n: document.querySelectorAll('#sl-nx-css').length, light: document.documentElement.classList.contains('sl-nx-light') })), { after: 'sl-nx-css', n: 1, light: true });
        eq('the colours on a board, light', await tokens(page, ['--nx-ground', '--nx-fill', '--nx-signal'], true), { '--nx-ground': WHITE, '--nx-fill': INK, '--nx-signal': AMBER });
        await page.evaluate(() => localStorage.setItem('sl:theme', 'dark')); await board();
        eq('the colours on a board', await tokens(page, ['--nx-ground', '--nx-fill', '--nx-fill-ink', '--nx-signal', '--nx-focus'], true), { '--nx-ground': NAVY, '--nx-fill': WHITE, '--nx-fill-ink': NAVY, '--nx-signal': AMBER, '--nx-focus': 'rgb(107, 140, 255)' });
        await page.evaluate(() => window.__slBoard.select('block:teaser')); await page.waitForSelector('.sl-bd-node.sel .sl-cv-box', { timeout: T(5) });
        { const b = await page.evaluate(() => ({ ring: getComputedStyle(document.querySelector('.sl-bd-node.sel .sl-cv-box')).boxShadow, mark: getComputedStyle(document.querySelector('.sl-cv-bar .mark')).color }));
          if (!b.ring.startsWith(`${AMBER} 0px 0px 0px `) || b.mark !== WHITE) throw new Error(`(d) the selected frame's ring and the top bar's mark: ${JSON.stringify(b)}`); }
        await sweep(page, 'on a board'); await page.screenshot({ path: path.join(OUT, 'd-a-board.png') }).catch(() => {}); }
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

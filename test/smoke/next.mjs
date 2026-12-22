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
//   node test/smoke/next.mjs           every step: the twelve of this file, then each piece's own (next.d/, its README.md)
//   NEXT_ONLY=<piece> node …/next.mjs  only the files of next.d/ whose name holds that word (comma separated), without the twelve
//   --headed                           watch it
// A screenshot per step in test/smoke/out/next/. It fails on an overlay error, an API error, or a step that never happens.
import { chromium } from 'playwright';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { mkdir, rm } from 'node:fs/promises';
import { startApi, before, watch, inHost, stepper, pieces } from './harness.mjs';
import { seedPages, SEEDED } from './seed-pages.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const OUT = path.join(HERE, 'out/next');
const HEADED = process.argv.includes('--headed');
// (SMOKE_PORT is run.mjs's port: this file takes the next one, the one after for a server that keeps the new interface off, and one more
// for a server that keeps it off and knows nobody)
const PORT = (Number(process.env.SMOKE_PORT) || 4394) + 1; const API = `http://127.0.0.1:${PORT}`; const API_OFF = `http://127.0.0.1:${PORT + 1}`; const API_OUT = `http://127.0.0.1:${PORT + 2}`;
const T = (s) => s * 1000;
const ONLY = process.env.NEXT_ONLY || '';
// (run.mjs's seeded pages, for the pieces' twins of its steps: /blocks with two runs of variants and a comment, in a space of its own)
const PAGES_SPACE = 'sp_smokepages';

const steps = [];
async function demo(browser, { off, out }) {
  await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // what the extension sets before it injects, with the switch on; and an add-on that keeps what the kit told it
  await before(ctx, { __SL_API: API, __SL_UI: 'next' });
  await ctx.addInitScript(() => { (window.__slAddons = window.__slAddons || []).push({ name: 'smoke-next', setup: (kit) => { window.__smokeKit = { next: kit.next }; return {}; } }); });
  const page = await ctx.newPage(); const problems = watch(page, API);
  const $ = inHost(page);
  const run = stepper({ page, problems, steps, out: OUT });
  // (NEXT_ONLY: the twelve steps of this file are passed over; what they define for the pieces' files is still defined)
  const step = ONLY ? async () => {} : run;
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
  // (found and read in one go, in the page: a card is another element each time it is built again, and one found a moment before it is
  // replaced would be read detached, with no style at all)
  const drawn = async (q, props, pseudo = null) => { await $(q).first().waitFor({ state: 'attached', timeout: T(30) });
    return page.evaluate(([sel, ps, pse]) => { const el = document.getElementById('stardust-host').shadowRoot.querySelector(sel); if (!el) throw new Error(`nothing drawn matches ${sel}`); const cs = getComputedStyle(el, pse); return Object.fromEntries(ps.map((k) => [k, cs[k]])); }, [q, props, pseudo]); };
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
  // what a piece's file is given (next.d/README.md); the helpers of step 1 join it below, where they are defined
  // (from step 2 a request opens the panel, and the panel stays open when its card closes: the ask is then the panel's foot. `shut`
  // closes the panel by its cross; `away` closes the open card, or lets the part go, with Escape, then the panel: the ask is above
  // the toolbar again)
  const shut = async () => { if (await $('.nx-panel.open').count()) { await $('.nx-panel .nx-panel-x').click(); await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) }); } };
  const away = async () => { await page.keyboard.press('Escape'); await shut(); };
  const given = { browser, ctx, page, problems, $, API, API_OFF: off, API_OUT: out, OUT, T, before, watch, up, tags, open, said, on, now, must, tokens, drawn, hue, AMBER, NAVY, WHITE, INK, shut, away, PAGES_SPACE, SEEDED };
  const sweep = async (p, where, least = 3) => { const got = await p.evaluate(SWEEP); if (got.read < least) throw new Error(`(d) the sweep read ${got.read} parts with words ${where}`); if (got.bad.length) throw new Error(`(d) words in the colour of their own ground ${where}: ${got.bad.join(' | ')}`); };
  given.sweep = sweep;
  try {
    await step('open: the switch on', async () => {
      // (a) the switch on: the host and <html> say so, window.__slNext is there, the kit says next, boot has drawn, and the shadow root has
      // three adopted sheets (the third is the ground, NX_CSS)
      await open(page, `${API}/demo`); await $('.nx-bar').waitFor({ timeout: T(15) }); let s = await said(page);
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
        eq("the mark's core", await drawn('.nx-bar [data-n="mark"] svg rect.core', ['fill']), { fill: WHITE }); eq("the mark's rays", await drawn('.nx-bar [data-n="mark"] svg g', ['fill']), { fill: WHITE });
        // the part under the pointer, then selected: an amber outline, an amber tag with navy words
        if (!(await $('.nx-bar [data-n="point"].on').count())) await $('.nx-bar [data-n="point"]').click(); await heading.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) });
        { let read = 0; for (const q of ['.hl', '.xbox']) if (await $(q).first().isVisible().catch(() => false)) { read += 1; eq(`${q}, the part under the pointer`, hue((await drawn(q, ['borderTopColor'])).borderTopColor), AMBER); }
          if (!read) throw new Error('(d) the part under the pointer: no outline was there to read'); }
        await heading.click(); await $('.nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) }); await $('.xsel').waitFor({ timeout: T(5) });
        eq("the selected heading's outline", await drawn('.xsel', ['borderTopColor', 'borderTopStyle']), { borderTopColor: AMBER, borderTopStyle: 'solid' });
        eq("the selected heading's tag", await drawn('.xselchip', ['backgroundColor', 'color']), { backgroundColor: AMBER, color: NAVY });
        // send: greyed while the box is empty, white with navy once there are words (the ask at the part, then in the open card: from
        // step 1 the one ask holds the line and send in both places, in place of the ask card and the card's composer)
        eq('send, greyed', await drawn('.nx-ask[data-at="part"] .nx-send', ['backgroundColor']), { backgroundColor: 'rgb(41, 55, 120)' });
        await $('.nx-ask[data-at="part"] textarea').fill('Make this heading bolder and a little larger.'); eq('send at the part', await drawn('.nx-ask[data-at="part"] .nx-send', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY });
        await sweep(page, 'with the ask at the part'); await page.screenshot({ path: path.join(OUT, 'd-a-part-selected.png') }).catch(() => {});
        await $('.nx-ask[data-at="part"] textarea').press('Enter');
        await page.waitForFunction(() => { const r = document.querySelector('#stardust-host').shadowRoot; const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return !r.querySelector('.nx-ask[data-at="part"]') && !Object.keys(s.working || {}).length && !!t && t.entries.length >= 2 && !!r.querySelector('.nx-card.open'); }, null, { timeout: T(60) });
        // (from step 2 the card is drawn in the panel, on the panel's ground, and the ask is the panel's foot)
        eq("the open card's ground", await drawn('.nx-panel', ['backgroundColor']), { backgroundColor: NAVY });
        await $('.nx-panel .nx-ask textarea').fill('And a touch more space under it.'); eq('send in the open card', await drawn('.nx-panel .nx-ask .nx-send', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY });
        await sweep(page, 'with the card open'); await page.screenshot({ path: path.join(OUT, 'd-the-card-open.png') }).catch(() => {}); await $('.nx-panel .nx-ask textarea').fill('');
        // a part's number: in its tag a navy disc with an amber figure; once its card is closed, a quiet pin on the ground with a muted figure
        // (step 2: today's numbered pin, amber with a navy figure, is no longer drawn)
        eq("the number in a part's tag", await drawn('.nx-mark .nx-tag .nx-n', ['backgroundColor', 'color']), { backgroundColor: NAVY, color: AMBER });
        await page.keyboard.press('Escape'); await $('.nx-pin').first().waitFor({ state: 'attached', timeout: T(5) }); eq('a quiet number', await drawn('.nx-pin', ['backgroundColor', 'color']), { backgroundColor: NAVY, color: 'rgb(169, 179, 224)' });
        // keyboard focus: a toolbar button reached by Tab shows a blue outline, 2 px wide, 2 px away; so does a row of the menu
        await $('.nx-bar [data-n="point"]').focus(); await page.keyboard.press('Tab');
        { const f = await page.evaluate(() => { const el = document.getElementById('stardust-host').shadowRoot.activeElement; const cs = el && getComputedStyle(el); return el && { bar: !!el.closest('.nx-bar') && el.localName === 'button', seen: el.matches(':focus-visible'), color: cs.outlineColor, style: cs.outlineStyle, width: cs.outlineWidth, away: cs.outlineOffset }; });
          eq('a toolbar button reached by Tab', f, { bar: true, seen: true, color: 'rgb(107, 140, 255)', style: 'solid', width: '2px', away: '2px' }); }
        await page.screenshot({ path: path.join(OUT, 'd-focus-on-the-toolbar.png') }).catch(() => {});
        // the menu: on the ground (its own colour is the toolbar's today), its switch's knob navy on the white track
        await $('.nx-bar [data-n="mark"]').click(); await $('.menu').waitFor({ timeout: T(5) }); eq("the menu's ground", await drawn('.menu', ['backgroundColor']), { backgroundColor: NAVY });
        eq("a switch that is on: its track and its knob", [await drawn('.menu .tgl.on', ['backgroundColor']), await drawn('.menu .tgl.on i', ['backgroundColor'])], [{ backgroundColor: WHITE }, { backgroundColor: NAVY }]);
        await $('.menu button').first().focus(); await page.keyboard.press('Tab');
        eq('a row of the menu reached by Tab', await page.evaluate(() => { const el = document.getElementById('stardust-host').shadowRoot.activeElement; const cs = getComputedStyle(el); return { menu: !!el.closest('.menu'), color: cs.outlineColor, style: cs.outlineStyle }; }), { menu: true, color: 'rgb(107, 140, 255)', style: 'solid' });
        await sweep(page, 'with the menu open'); await page.screenshot({ path: path.join(OUT, 'd-the-menu.png') }).catch(() => {}); await page.keyboard.press('Escape');
        // the other pieces that are kept, swept: the versions menu, the memory view; and the ask above the toolbar (the Ask bar until step 1)
        if (await $('.menu').count()) await page.keyboard.press('Escape'); await $('.nx-bar [data-n="versions"]').click(); await $('.menu [data-v=""]').waitFor({ timeout: T(5) });
        eq("the versions menu's main button", await drawn('.menu .vh button:last-child', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY }); await sweep(page, 'with the versions menu open'); await page.keyboard.press('Escape');
        await $('.nx-bar [data-n="mark"]').click(); await $('.menu [data-a="memory"]').click(); await $('.xmem .sec').first().waitFor({ timeout: T(10) }); eq("the memory view's ground", await drawn('.xmem', ['backgroundColor']), { backgroundColor: NAVY });
        await sweep(page, 'with the memory view open'); await $('.xmem [data-m=close]').click();
        // (step 2: the request above opened the panel, and the ask with no card open is its foot: swept there with words in it, the
        // folded card beside it. Then the panel is closed, and the ask above the toolbar is read as before)
        await $('.nx-panel .nx-ask textarea').fill('x'); await sweep(page, 'with words in the ask, in the panel'); await $('.nx-panel .nx-ask textarea').fill(''); await shut();
        await $('.xr > .nx-ask[data-at="bar"] textarea').waitFor({ timeout: T(5) }); await $('.nx-ask[data-at="bar"] textarea').fill('x'); eq('send above the toolbar', await drawn('.nx-ask[data-at="bar"] .nx-send', ['backgroundColor', 'color']), { backgroundColor: WHITE, color: NAVY });
        eq("the ask's ground above the toolbar", await drawn('.nx-ask[data-at="bar"]', ['backgroundColor']), { backgroundColor: NAVY });
        // (the panel is closed here, so little of Stardust has words of its own on screen: this place must read one part at least)
        await sweep(page, 'with words in the ask above the toolbar', 1); await $('.nx-ask[data-at="bar"] textarea').fill(''); await page.keyboard.press('Escape');

        // the light theme: white surfaces, the one filled control dark with white, the selection still amber, an amber edge inside in dark amber
        await page.evaluate(() => localStorage.setItem('sl:theme', 'light')); await page.reload(); await tags(page); s = await said(page); must('d', on(s) && s.theme === 't-light' && s.light, 'the light theme', s);
        eq('the colours, light', await tokens(page, ['--nx-ground', '--sl-chrome', '--sl-accent', '--sl-accent-fg', '--nx-signal', '--nx-signal-edge', '--nx-focus', '--sl-fg']),
          { '--nx-ground': WHITE, '--sl-chrome': WHITE, '--sl-accent': INK, '--sl-accent-fg': WHITE, '--nx-signal': AMBER, '--nx-signal-edge': 'rgb(166, 109, 0)', '--nx-focus': 'rgb(79, 105, 242)', '--sl-fg': INK });
        eq("the mark's core, light", await drawn('.nx-bar [data-n="mark"] svg rect.core', ['fill']), { fill: WHITE });
        if (!(await $('.nx-bar [data-n="point"].on').count())) await $('.nx-bar [data-n="point"]').click(); const part = page.locator('.hero p').first(); await part.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await part.click();
        await $('.nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) }); await $('.nx-ask[data-at="part"] textarea').fill('Shorter, please.');
        eq('send, light', await drawn('.nx-ask[data-at="part"] .nx-send', ['backgroundColor', 'color']), { backgroundColor: INK, color: WHITE });
        eq("the selected part's outline and tag, light", [await drawn('.xsel', ['borderTopColor']), await drawn('.xselchip', ['backgroundColor', 'color'])], [{ borderTopColor: AMBER }, { backgroundColor: AMBER, color: NAVY }]);
        eq("the ask's ground, light", await drawn('.nx-ask[data-at="part"]', ['backgroundColor']), { backgroundColor: WHITE });
        await sweep(page, 'in the light theme, with the ask at the part'); await page.screenshot({ path: path.join(OUT, 'd-light.png') }).catch(() => {}); await page.keyboard.press('Escape');
        await $('.nx-bar [data-n="mark"]').click(); await $('.menu').waitFor({ timeout: T(5) }); eq("the menu's ground, light", await drawn('.menu', ['backgroundColor']), { backgroundColor: WHITE }); await sweep(page, 'in the light theme, with the menu open'); await page.keyboard.press('Escape');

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
  // (the steps of step 1 run only when the switch's own step passed)
  if (steps.every((s) => s.ok)) {
    // ---- step 1: the one ask (docs/NEXT.md, "The one ask") ----
    // what the page says of the ask (window.__slNext.ask(): where it is, its grey words, how many there are), once it is in a place
    // and no piece is still fading; where a piece is drawn; whether the cursor is in the ask; the comments the overlay holds
    const ask = () => page.evaluate(() => window.__slNext.ask());
    const askAt = (place) => page.waitForFunction((p) => { const a = window.__slNext.ask(); return a.at === p && !a.fading; }, place, { timeout: T(10) }).catch(() => { throw new Error(`the ask did not come ${place ? `to "${place}"` : 'off the screen'}`); });
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom }; };
    const box = (q) => $(q).first().evaluate(rect); const near = (a, b, by = 1.5) => Math.abs(a - b) <= by;
    const focused = () => page.evaluate(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-ask'));
    const threads = () => page.evaluate(() => window.__stardustLive.state.threads.length);
    // never two: every change inside the overlay is watched from here on, and the most asks seen at once is kept
    const watchAsks = () => page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; window.__nxMost = 0; const see = () => { window.__nxMost = Math.max(window.__nxMost, r.querySelectorAll('.nx-ask').length); }; see(); new MutationObserver(see).observe(r, { childList: true, subtree: true }); });
    // one place, one ask: the ask is where it should be, it is the only one (a menu docked on the toolbar sits over it), and none of
    // today's three places to type is drawn: no Ask tool on the toolbar, no Ask bar, no ask card at a part, no composer in a card
    const settled = async (place, what) => { await askAt(place); const s = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const seen = (el) => !!el && el.getClientRects().length > 0;
      return { ask: window.__slNext.ask(), pieces: r.querySelectorAll('.nx-ask').length, askBar: r.querySelectorAll('.xaskbar').length, askCard: r.querySelectorAll('.xchip:not(.ghost)').length, composers: [...r.querySelectorAll('.cards > .card .reply, .nx-card .reply')].filter(seen).length, askTool: seen(r.querySelector('.bar .ask')), most: window.__nxMost }; });
      if (s.ask.at !== place || s.ask.n !== (place ? 1 : 0) || s.pieces !== s.ask.n || s.askBar || s.askCard || s.composers || s.askTool || s.most > 1) throw new Error(`${what}: ${JSON.stringify(s)}`); return s.ask; };
    Object.assign(given, { ask, askAt, rect, box, near, focused, threads, watchAsks, settled });
    try {
      await step('the ask above the toolbar', async () => {
        await open(page, `${API}/demo`); await watchAsks(); if (!(await $('.nx-bar [data-n="point"].on').count())) await $('.nx-bar [data-n="point"]').click(); await shut();
        // (a card kept open across the reload closes first)
        for (let i = 0; i < 3 && (await ask()).at !== 'bar'; i += 1) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
        await page.mouse.move(720, 40); const a = await settled('bar', 'at rest');
        if (a.words !== 'Ask Stardust, or point at a part' || a.send !== 'off' || a.text !== '' || a.form !== null || a.label.length || a.files.length) throw new Error(`at rest the ask says ${JSON.stringify(a)}`);
        // 460 px wide, centred over the toolbar, 12 px above it
        const b = await box('.nx-ask'), t = await box('.nx-bar'); if (!near(b.w, 460) || !near(b.x + b.w / 2, t.x + t.w / 2) || !near(t.y - b.b, 12)) throw new Error(`the ask is at ${JSON.stringify(b)}, the toolbar at ${JSON.stringify(t)}`);
        // it never takes the cursor by itself; ⌘K puts the cursor in it and opens no Ask bar; Escape takes the cursor out, the words
        // kept, and Stardust stays open
        if (await focused()) throw new Error('the ask above the toolbar took the cursor by itself');
        await page.keyboard.press('Control+k'); if (!(await focused()) || (await ask()).at !== 'bar' || await $('.xaskbar').count()) throw new Error('⌘K did not put the cursor in the ask');
        await page.keyboard.type('x'); await page.keyboard.press('Escape'); const e = await ask();
        if (await focused() || e.at !== 'bar' || e.text !== 'x' || e.send !== 'send' || !(await page.evaluate(() => window.__stardustLive.state.visible))) throw new Error(`after Escape: ${JSON.stringify(e)}`);
        await $('.nx-ask textarea').fill('');
        // while the page is being used (Select off) the words say so
        const words = (w) => page.waitForFunction((x) => window.__slNext.ask().words === x, w, { timeout: T(5) }).catch(() => { throw new Error(`the grey words did not become ${JSON.stringify(w)}`); });
        await $('.nx-bar [data-n="use"]').click(); await words('Ask Stardust'); await $('.nx-bar [data-n="point"]').click(); await words('Ask Stardust, or point at a part'); await settled('bar', 'Select on again'); });

      await step('point at a part', async () => { const heading = page.locator('.hero h1'); await heading.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) });
        const says = await $('.xchip.ghost').innerText(); if (!/Section 1/.test(says) || !/Heading/.test(says)) throw new Error(`the path says ${JSON.stringify(says)}`);
        // the path sits over the outline's top left, and stays there while the pointer moves inside the part
        const h = await heading.evaluate(rect), p1 = await box('.xchip.ghost'); if (!near(p1.x, h.x, 2) || p1.b > h.y || h.y - p1.b > 6) throw new Error(`the path is at ${JSON.stringify(p1)}, the part at ${JSON.stringify(h)}`);
        await page.mouse.move(h.x + h.w / 2 + 60, h.y + h.h / 2 + 8); await page.mouse.move(h.x + h.w / 2 + 110, h.y + h.h / 2 + 14); const p2 = await box('.xchip.ghost'); if (!near(p2.x, p1.x) || !near(p2.y, p1.y)) throw new Error(`the path follows the pointer: ${JSON.stringify(p1)} then ${JSON.stringify(p2)}`);
        // its last step filled, ↑ ↓ after it
        const last = await drawn('.xchip.ghost .xseg:last-of-type', ['backgroundColor', 'color']); const after = await $('.xchip.ghost .xcrumbs').evaluate((el) => getComputedStyle(el, '::after').content);
        if (last.backgroundColor !== AMBER || last.color !== NAVY || !/↑.*↓/.test(after)) throw new Error(`the path's last step is drawn ${JSON.stringify(last)}, and after it ${after}`);
        // pointing does not move the ask
        const a = await settled('bar', 'pointing at a part'); if (a.words !== 'Ask Stardust, or point at a part') throw new Error(`while pointing the ask says ${JSON.stringify(a)}`); });

      await step('the ask at the part', async () => { const part = page.locator('.hero p').first(); const n0 = await threads(); const posts = []; const onRq = (rq) => { if (rq.method() === 'POST') posts.push(new URL(rq.url()).pathname); }; page.on('request', onRq);
        try { await part.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await part.click(); const a = await settled('part', 'a click on a part');
          if (a.words !== 'Describe a change…' || a.send !== 'off' || a.label.length || !(await $('.nx-ask .nx-send').isDisabled())) throw new Error(`at the part the ask says ${JSON.stringify(a)}`);
          // 380 px wide, 10 px under the part, its left edge on the part's; the cursor in it
          const p = await part.evaluate(rect), b = await box('.nx-ask'); if (!near(b.w, 380) || !near(b.x, p.x) || !near(b.y - p.b, 10)) throw new Error(`the ask is at ${JSON.stringify(b)}, the part at ${JSON.stringify(p)}`);
          await page.waitForFunction(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-ask'), null, { timeout: T(5) }).catch(() => { throw new Error('the ask at the part did not take the cursor'); });
          // no comment exists yet, here or on the server
          if ((await threads()) !== n0 || posts.some((u) => /\/api\/(threads|reply|thread\/)/.test(u))) throw new Error(`a comment was made before anything was sent: ${posts.join(' ')}`);
          // Escape lets the part go: nothing is made, and the ask is above the toolbar again
          await page.keyboard.press('Escape'); await settled('bar', 'the part let go'); if ((await threads()) !== n0) throw new Error('Escape at a part made a comment');
          // a part that has a comment already: the click opens its card, and the ask is in it (no second comment on the same part)
          // (step 2: its card opens in the panel, which only a request, the Comments button and C open: the button is pressed first. With
          // the panel closed the ask comes to the part with the card's report: the card's own steps hold that)
          await $('.nx-bar [data-n="changes"]').click(); await $('.nx-panel.open').waitFor({ timeout: T(5) });
          await page.locator('.hero h1').hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await page.locator('.hero h1').click(); const c = await settled('panel', "a click on a part that has a comment");
          if ((await threads()) !== n0 || c.words !== 'Ask for another change to Heading…') throw new Error(`a part with a comment: ${(await threads()) - n0} more comments, the ask says ${JSON.stringify(c)}`);
          await away(); await settled('bar', 'that card closed'); } finally { page.off('request', onRq); } });

      await step('exactly one ask', async () => { await page.mouse.move(720, 40); await settled('bar', 'at rest');
        // at rest nothing draws: over two seconds no sync changes the screen and next to none is asked for (a sync that drew would loop)
        { const a0 = await ask(); await page.waitForTimeout(2000); const a1 = await ask(); console.log(`  the ask at rest, over two seconds: ${a1.ticks - a0.ticks} syncs asked for, ${a1.syncs - a0.syncs} run, ${a1.draws - a0.draws} that changed the screen`);
          if (a1.draws !== a0.draws || a1.ticks - a0.ticks > 3) throw new Error(`at rest, over two seconds: ${a1.ticks - a0.ticks} syncs asked for, ${a1.draws - a0.draws} that changed the screen`); }
        // a part is chosen
        const part = page.locator('.hero p').first(); await part.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await part.click(); await settled('part', 'a part chosen');
        // a request is sent (the fake answers): its card opens in the panel, and the ask is the panel's foot
        await $('.nx-ask textarea').fill('Shorter, please.'); await $('.nx-ask textarea').press('Enter');
        await page.waitForFunction(() => { const r = document.querySelector('#stardust-host').shadowRoot; const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return !Object.keys(s.working || {}).length && !!t && t.entries.length >= 2 && !!r.querySelector('.nx-card.open'); }, null, { timeout: T(60) });
        const c = await settled('panel', 'a request sent'); // (step 2: the ask names the part as its card's tag does: Paragraph, where step 1 said Text)
        if (!/^Ask for (a|another) change to Paragraph…$/.test(c.words)) throw new Error(`in the card the ask says ${JSON.stringify(c)}`);
        // (the card's own field, which is not drawn, is kept in step with the ask)
        await $('.nx-panel .nx-ask textarea').fill('And bolder.'); const own = await $('.nx-card.open .reply textarea').evaluate((el) => el.value); if (own !== 'And bolder.') throw new Error(`the card's own field holds ${JSON.stringify(own)}`); await $('.nx-panel .nx-ask textarea').fill('');
        // the card closed, and the panel: the ask comes back above the toolbar
        await away(); await settled('bar', 'the card closed');
        // a menu opened: it sits over the ask, which stays where it is (from step 3: until then the ask gave way), and the menu no
        // longer offers New page; closed: the ask is as it was
        await $('.nx-bar [data-n="mark"]').click(); await $('.menu').waitFor({ timeout: T(5) }); await settled('bar', 'a menu open'); if (await $('.menu [data-a="newpage"]').count()) throw new Error('the menu still offers New page');
        { const m = await box('.menu'), a = await box('.nx-ask'); if (m.b > a.y || a.y - m.b > 14) throw new Error(`the menu is at ${JSON.stringify(m)}, the ask under it at ${JSON.stringify(a)}`); }
        await page.keyboard.press('Escape'); await settled('bar', 'the menu closed'); });

      // attach is first on the ask's row, and the tools an add-on brings for the part come right after it (FEEDBACK F57), at the part and
      // in its card. The smoke's own add-on answers partTools with one button and has a hand-off of that id
      await step('attach, then the add-ons\' tools (F57)', async () => {
        await page.evaluate(() => { window.__slToolGot = []; window.__slPartTools = []; window.Stardust.use({ name: 'smoke-tool', setup: () => ({
          partTools: (el, t) => { window.__slPartTools.push([el?.localName || null, t?.id || null]); return '<button type="button" class="ic fg" data-tool="smoketool" title="Open it in the smoke tool">T</button>'; },
          handoff: () => ({ id: 'smoketool', name: 'Smoketool', open: (t, o) => { window.__slToolGot.push({ id: t.id, from: o?.from, entries: t.entries.length, card: !!document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open') }); } }) }) }); });
        const row = () => $('.nx-ask .nx-ask-row').evaluate((r) => [...r.querySelectorAll('button, textarea')].map((x) => (x.dataset.tool ? `tool:${x.dataset.tool}` : x.localName === 'textarea' ? 'words' : [...x.classList].find((k) => k.startsWith('nx-') && k !== 'nx-ic') || x.className)));
        const toasts = () => $('.toastwrap .toast').count(); const pick = async (file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: T(5) }), $('.nx-ask .nx-at').click()]); await fc.setFiles(file); };
        // above the toolbar there is no part: attach alone, then the words and send
        await page.mouse.move(720, 40); let a = await settled('bar', 'at rest'); let r = await row(); if (a.tools.length || a.reach || r.join(' ') !== 'nx-at words nx-send') throw new Error(`above the toolbar the row is ${r.join(' | ')}: ${JSON.stringify(a.tools)}`);
        // at a part: attach, the add-on's button right after it (asked with the part), the words, send
        const part = page.locator('.features article p').first(); const n0 = await threads(); await part.scrollIntoViewIfNeeded(); await part.hover(); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await part.click(); a = await settled('part', 'a part chosen'); r = await row();
        if (r[0] !== 'nx-at' || r[1] !== 'tool:smoketool' || r[2] !== 'words' || r.at(-1) !== 'nx-send' || a.tools.join() !== 'smoketool') throw new Error(`at the part the row is ${r.join(' | ')}`);
        { const asked = await page.evaluate(() => window.__slPartTools.at(-1)); if (asked[0] !== 'p' || asked[1] !== null) throw new Error(`at the part partTools was asked with ${JSON.stringify(asked)}`); }
        // attach: with nothing else to offer (the references are not on here) the file chooser opens at once, and no list. A file that
        // cannot be read is said in the ask: its label stays, struck through, the sentence under the words, and no toast; × takes it off
        await pick({ name: 'brief.key', mimeType: 'application/octet-stream', buffer: Buffer.from('not a file Stardust reads') }); await page.waitForFunction(() => window.__slNext.ask().refused.length === 1, null, { timeout: T(5) }).catch(() => { throw new Error('a file that cannot be read left no label in the ask'); });
        a = await settled('part', 'a file refused'); const struck = await $('.nx-ask .nx-ask-file.refused s').evaluate((x) => getComputedStyle(x).textDecorationLine);
        if (a.menu || a.refused.join() !== 'brief.key' || a.files.length || a.note !== "Can't read brief.key: attach an image, a PDF or a text file." || struck !== 'line-through' || await toasts()) throw new Error(`a file that cannot be read: ${JSON.stringify({ menu: a.menu, refused: a.refused, files: a.files, note: a.note, struck, toasts: await toasts() })}`);
        await $('.nx-ask .nx-ask-file.refused .nx-x').click(); a = await ask(); if (a.refused.length || a.note) throw new Error(`× on the refused file's label left ${JSON.stringify({ refused: a.refused, note: a.note })}`);
        // a file it can read is attached: its label before the words, and with it alone there is something to send
        await pick({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('A short note.') }); await page.waitForFunction(() => { const x = window.__slNext.ask(); return x.files.join() === 'notes.txt' && x.send === 'send'; }, null, { timeout: T(10) }).catch(() => { throw new Error('a text file was not attached at the part'); });
        if (await toasts()) throw new Error('attaching a file raised a toast'); await $('.nx-ask .nx-ask-file .nx-x').click(); await page.waitForFunction(() => window.__slNext.ask().files.length === 0, null, { timeout: T(5) });
        // the add-on's button pressed at the part: the part becomes a comment at once (no words, no model call) and the tool opens on
        // it; its card is open, and the ask is in it, with the same button right after attach (asked with the part and its comment)
        const posts = []; const onRq = (rq) => { if (rq.method() === 'POST') posts.push(new URL(rq.url()).pathname); }; page.on('request', onRq);
        try { await $('.nx-ask [data-tool="smoketool"]').click(); await page.waitForFunction(() => window.__slToolGot.length > 0, null, { timeout: T(10) }).catch(() => { throw new Error("the add-on's hand-off was not called"); });
          a = await settled('panel', "an add-on's tool pressed at a part"); r = await row(); const got = await page.evaluate(() => ({ opened: window.__slToolGot, asked: window.__slPartTools.at(-1) })); const made = (await threads()) - n0;
          if (made !== 1 || got.opened.length !== 1 || got.opened[0].from !== 'part' || got.opened[0].entries !== 0 || !got.opened[0].card || posts.some((u) => /\/api\/reply$/.test(u))) throw new Error(`pressed at the part: ${JSON.stringify({ made, opened: got.opened, posts })}`);
          if (r[0] !== 'nx-at' || r[1] !== 'tool:smoketool' || a.tools.join() !== 'smoketool' || got.asked[0] !== 'p' || got.asked[1] !== got.opened[0].id) throw new Error(`in the card the row is ${r.join(' | ')}, partTools asked with ${JSON.stringify(got.asked)}`);
          // pressed in the card: the tool opens on that card's comment, and no other comment is made
          await $('.nx-panel .nx-ask [data-tool="smoketool"]').click(); await page.waitForFunction(() => window.__slToolGot.length > 1, null, { timeout: T(10) }).catch(() => { throw new Error("the add-on's hand-off was not called from the card"); });
          const again = await page.evaluate(() => window.__slToolGot[1]); if (again.id !== got.opened[0].id || again.from !== 'comment' || (await threads()) - n0 !== 1 || posts.some((u) => /\/api\/reply$/.test(u))) throw new Error(`pressed in the card: ${JSON.stringify(again)}`);
          await settled('panel', "an add-on's tool pressed in a card"); await away(); await settled('bar', 'that card closed'); } finally { page.off('request', onRq); } });

      // (for the steps below: a part of the page chosen, the ask at it; a request under way answered, its card open; the requests the
      // overlay posts, each with its words and its comment)
      // (the pointer moves once more inside the part: where pointing at it scrolled the page, the first move is not read as pointing)
      const click = async (part) => { await part.scrollIntoViewIfNeeded(); await part.hover(); const r = await part.boundingBox(); await page.mouse.move(r.x + r.width / 2 + 4, r.y + r.height / 2 + 2, { steps: 3 }); await $('.xchip.ghost').waitFor({ timeout: T(10) }); await part.click(); };
      const choose = async (part, what) => { await click(part); return settled('part', what); };
      const answered = async (what) => { await askAt('panel'); await page.waitForFunction(() => { const r = document.querySelector('#stardust-host').shadowRoot; const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return !Object.keys(s.working || {}).length && !!t && t.entries.length >= 2 && !!r.querySelector('.nx-card.open'); }, null, { timeout: T(60) }).catch(() => { throw new Error(`${what}: the request was not answered`); }); return settled('panel', what); };
      const posted = () => { const posts = []; const onRq = (rq) => { if (rq.method() !== 'POST') return; let b = null; try { b = rq.postDataJSON(); } catch {} posts.push({ route: new URL(rq.url()).pathname.replace(/^\/api\//, ''), text: b?.text || '', threadId: b?.threadId || '', answer: b?.answer || null }); }; page.on('request', onRq); return { posts, off: () => page.off('request', onRq) }; };

      Object.assign(given, { click, choose, answered, posted });

      // A question of Stardust's belongs to the place it was asked in. Asked above the toolbar: the ask there has its grey words and
      // takes a typed answer. A part clicked meanwhile has its own grey words, and what is typed there is that part's request; so is
      // what is typed in its card. (act or ask's answers are stood in for: the smoke's server asks no question of its own)
      await step('a question is answered only where it was asked', async () => {
        const QUESTION = { ask: { key: 'explore', says: 'Variants of this page to compare, or one change to the page itself?', options: [{ id: 'o1', title: 'Three variants', sub: 'To compare them', likely: true }, { id: 'o2', title: 'Change this page', sub: 'One draft' }] } };
        await page.route(`${API}/api/ask/route`, async (r) => { const b = r.request().postDataJSON(); if (b.where !== 'page') return r.continue(); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.answer ? { act: { output: 'answer', text: b.text } } : QUESTION) }); });
        // (step 2: the question is in a card: asked with no part, a card of its own tagged with the page's name, open, and the panel
        // opens since a request was sent; the ask with no card is then the panel's foot. No question card of today's is drawn)
        const { posts, off } = posted(); const asked = () => page.evaluate(() => window.__slNext.panel().cards.filter((c) => c.kind === 'question')); const up = async () => (await asked()).length;
        try { await page.mouse.move(720, 40); await settled('bar', 'at rest'); await $('.nx-ask textarea').fill('Make this page better somehow'); await $('.nx-ask textarea').press('Enter');
          await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.kind === 'question' && c.open), null, { timeout: T(10) }).catch(() => { throw new Error('the question did not come in a card'); });
          const q0 = (await asked())[0]; const p0 = await page.evaluate(() => window.__slNext.panel());
          if (!p0.open || q0.own !== 'page' || q0.n || !q0.tag.includes(p0.title) || !/waiting for you$/.test(q0.tag) || q0.requests.join('|') !== 'Make this page better somehow' || q0.options.length !== 2 || !q0.options[0].likely || q0.options[0].key !== '1' || q0.buttons.filter((b) => b.filled).map((b) => b.words).join('|') !== 'Go on' || (await $('.xq').count())) throw new Error(`a question with no part, in its card: ${JSON.stringify({ panel: p0.open, title: p0.title, card: q0, old: await $('.xq').count() })}`);
          let a = await settled('panel', 'a question asked with no part'); if (a.words !== 'Say it in your own words…' || a.text !== '' || a.label.length) throw new Error(`with the question waiting the ask says ${JSON.stringify({ words: a.words, text: a.text, label: a.label })}`);
          // a part clicked while the question waits: the ask at the part says what it always says
          a = await choose(page.locator('.features article:nth-of-type(2) p'), 'a part clicked while a question waits'); if (a.words !== 'Describe a change…' || (await up()) !== 1) throw new Error(`at a part, with a question waiting above the toolbar: ${JSON.stringify({ words: a.words, questions: await up() })}`);
          // "1" sent there is the part's request: the question is not answered and stays
          let from = posts.length; await $('.nx-ask textarea').fill('1'); await $('.nx-ask textarea').press('Enter'); a = await answered('"1" sent at a part while a question waits');
          if (posts.slice(from).some((x) => x.answer) || !posts.slice(from).some((x) => x.route === 'reply' && x.text === '1') || (await up()) !== 1 || /own words/.test(a.words)) throw new Error(`"1" sent at the part: ${JSON.stringify({ posts: posts.slice(from).filter((x) => /^(ask\/route|reply)$/.test(x.route)), questions: await up(), words: a.words })}`);
          // so is "2" in that part's card
          from = posts.length; const card = await page.evaluate(() => window.__stardustLive.state.open); await $('.nx-panel .nx-ask textarea').fill('2'); await $('.nx-panel .nx-ask textarea').press('Enter');
          await page.waitForFunction(() => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return !!t && t.entries.length >= 4; }, null, { timeout: T(60) }); a = await answered('"2" sent in a card while a question waits');
          if (posts.slice(from).some((x) => x.answer) || !posts.slice(from).some((x) => x.route === 'reply' && x.text === '2' && x.threadId === card) || (await up()) !== 1) throw new Error(`"2" sent in the card: ${JSON.stringify({ posts: posts.slice(from).filter((x) => /^(ask\/route|reply)$/.test(x.route)), questions: await up() })}`);
          // back above the toolbar, where it was asked: the grey words are the question's, and "1" answers it
          await away(); a = await settled('bar', 'the card closed'); if (a.words !== 'Say it in your own words…') throw new Error(`back above the toolbar the ask says ${JSON.stringify(a.words)}`);
          from = posts.length; await $('.nx-ask textarea').fill('1'); await $('.nx-ask textarea').press('Enter'); await page.waitForFunction(() => !window.__slNext.panel().cards.some((c) => c.kind === 'question'), null, { timeout: T(10) }).catch(() => { throw new Error('"1" typed where the question was asked did not answer it'); });
          await answered('the question answered'); const ans = posts.slice(from).find((x) => x.route === 'ask/route'); if (ans?.answer?.key !== 'explore' || ans.answer.id !== 'o1' || ans.text !== 'Make this page better somehow') throw new Error(`the answer sent: ${JSON.stringify(ans)}`);
          await away(); a = await settled('bar', 'that card closed'); if (a.words !== 'Ask Stardust, or point at a part') throw new Error(`with no question the ask says ${JSON.stringify(a.words)}`); }
        finally { off(); await page.unroute(`${API}/api/ask/route`); } });

      // A double-click on a word typed in the ask at a part selects the word: the ask stays, with its words (today's rule lets the part
      // go on a double-click anywhere; the page keeps it: a double-click beside the part still lets it go)
      await step('a double-click on a typed word keeps the ask and the words', async () => {
        await page.mouse.move(720, 40); await settled('bar', 'at rest'); await choose(page.locator('.features article:nth-of-type(3) p'), 'a part chosen');
        const ta = $('.nx-ask[data-at="part"] textarea'); await ta.fill('hello world'); const b = await ta.boundingBox(); await page.mouse.dblclick(b.x + 14, b.y + b.height / 2); await page.waitForTimeout(300);
        const a = await settled('part', 'a double-click on a word typed at a part'); const picked = await ta.evaluate((t) => t.value.slice(t.selectionStart, t.selectionEnd));
        if (a.text !== 'hello world' || picked !== 'hello') throw new Error(`after the double-click the ask holds ${JSON.stringify(a.text)}, selected ${JSON.stringify(picked)}`);
        const m = await page.locator('main').boundingBox(); await page.mouse.dblclick(m.x + m.width - 6, m.y + 6); await settled('bar', 'a double-click on the page'); });

      // A comment that cannot be saved keeps the words. Sent from a part, the part becomes a comment and its card opens; the server
      // refuses the comment (stood in for), and the words are in that card's ask again, with the cursor. Sent again there, the same.
      // Once the server takes it, the request goes and the words leave
      await step('a comment that cannot be saved keeps the words', async () => {
        await page.route(`${API}/api/threads`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'The comment could not be kept.' }) }));
        const { posts, off } = posted(); const tried = () => posts.filter((x) => x.route === 'threads').length; const open = () => page.evaluate(() => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return t ? { draft: !!t.draft, entries: t.entries.length } : null; });
        const back = async (n, what) => { await page.waitForFunction(() => { const a = window.__slNext.ask(); return a.at === 'panel' && a.text === 'Shorter, please.'; }, null, { timeout: T(30) }).catch(() => { throw new Error(`${what}: the words were lost when the comment could not be saved`); });
          // (step 2: why it did not go is said in the comment's card, which stays, with "Send again"; no toast)
          const a = await settled('panel', what); const o = await open(); const c = await page.evaluate(() => { const x = window.__slNext.panel().cards.find((k) => k.open); return x ? { kind: x.kind, tag: x.tag, need: x.need, filled: x.buttons.filter((b) => b.filled).map((b) => b.words), words: x.buttons.map((b) => b.words) } : null; });
          const said = c?.kind === 'failure' && /did not go$/.test(c.tag) && c.need[0] === 'The request did not go.' && c.filled.join('|') === 'Send again' && c.words.includes('Change the words');
          if (tried() !== n || !(await focused()) || a.send !== 'send' || !o?.draft || o.entries || !said || (await $('.toastwrap .toast').count())) throw new Error(`${what}: ${JSON.stringify({ tried: tried(), cursor: await focused(), send: a.send, comment: o, card: c, toasts: await $('.toastwrap .toast').count() })}`); };
        try { await page.mouse.move(720, 40); await settled('bar', 'at rest'); await choose(page.locator('.features article:nth-of-type(3) p'), 'a part chosen');
          await $('.nx-ask textarea').fill('Shorter, please.'); await $('.nx-ask textarea').press('Enter'); await back(1, 'sent from a part');
          await $('.nx-card.open [data-nx="again"]').click(); await back(2, 'sent again by the card\'s Send again');
          await page.unroute(`${API}/api/threads`); await $('.nx-panel .nx-ask textarea').press('Enter'); const a = await answered('sent once the server takes the comment'); const o = await open();
          if (a.text !== '' || o?.draft || o?.entries < 2) throw new Error(`once the comment was saved: ${JSON.stringify({ text: a.text, comment: o })}`);
          await away(); await settled('bar', 'that card closed'); }
        finally { off(); await page.unroute(`${API}/api/threads`).catch(() => {}); } });

      // A comment that is still empty, its card open (an add-on's tool pressed at a part makes one): a click on its part puts the
      // cursor in its ask. The comment is not dropped, and no second one is made
      await step('a click on the part of an open, empty comment keeps the comment', async () => {
        await page.mouse.move(720, 40); await settled('bar', 'at rest'); const part = page.locator('.features article:nth-of-type(1) p'); const n0 = await threads(); const got0 = await page.evaluate(() => window.__slToolGot.length);
        await choose(part, 'a part chosen'); await $('.nx-ask [data-tool="smoketool"]').click(); await page.waitForFunction((n) => window.__slToolGot.length > n, got0, { timeout: T(10) }).catch(() => { throw new Error("the add-on's hand-off was not called"); });
        await settled('panel', "an add-on's tool pressed at a part"); const st = () => page.evaluate(() => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return { open: s.open || null, empty: !!t && !t.entries.length, n: s.threads.length }; }); const made = await st();
        if (!made.open || !made.empty || made.n - n0 !== 1) throw new Error(`the tool made ${JSON.stringify(made)}`);
        for (const nth of ['a click', 'a second click']) { await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur()); await click(part); await page.waitForTimeout(300); await settled('panel', `${nth} on the part of the open, empty comment`); const now = await st();
          if (now.open !== made.open || !now.empty || now.n !== made.n || !(await focused())) throw new Error(`${nth} on the part of the open, empty comment: ${JSON.stringify({ ...now, was: made.open, cursor: await focused() })}`); }
        await away(); await settled('bar', 'that card closed'); });

      // The part leaves the page while the ask is at it (a site draws a section again): the part is let go, and the ask is above the
      // toolbar again with the words typed at the part, and the cursor. A part that is only hidden keeps the ask where it was
      await step('the part removed from the page: the ask comes back above the toolbar with its words', async () => {
        await page.mouse.move(720, 40); await settled('bar', 'at rest'); const part = page.locator('.features article:nth-of-type(3) h2'); await choose(part, 'a part chosen'); await $('.nx-ask textarea').fill('Words typed at the part');
        const b0 = await box('.nx-ask'); await part.evaluate((el) => { el.style.display = 'none'; }); await page.waitForTimeout(300); await settled('part', 'the part hidden'); const b1 = await box('.nx-ask');
        if (!near(b0.x, b1.x) || !near(b0.y, b1.y)) throw new Error(`with its part hidden the ask went from ${JSON.stringify(b0)} to ${JSON.stringify(b1)}`); await part.evaluate((el) => { el.style.display = ''; }); await page.waitForTimeout(100);
        await part.evaluate((el) => { window.__nxGone = { el, parent: el.parentNode, next: el.nextSibling }; el.remove(); });
        // (its place is read once it has come in: 240 ms)
        try { const a = await settled('bar', 'the part removed from the page'); await page.waitForTimeout(400); const b = await box('.nx-ask'), t = await box('.nx-bar'); const left = await $('.xsel').count();
          if (a.text !== 'Words typed at the part' || !(await focused()) || left || !near(b.x + b.w / 2, t.x + t.w / 2) || !near(t.y - b.b, 12)) throw new Error(`the part removed: ${JSON.stringify({ text: a.text, cursor: await focused(), outlines: left, ask: b, toolbar: t })}`); }
        finally { await page.evaluate(() => { const g = window.__nxGone; g.parent.insertBefore(g.el, g.next); }); }
        await $('.nx-ask textarea').fill(''); await page.keyboard.press('Escape'); await settled('bar', 'at rest again'); });

      // On a block's board a request is a comment, and its card takes the ask. A frame's Ask tool and the Ask menu's choices are about
      // the frame: the open card closes, the ask is the general one with the cursor (and the choice's first words), and what is sent
      // from it is a new request on that frame, never one more request on the comment whose card was open. (From step 2 the request
      // opened the panel, so the general ask is the panel's foot, where it was above the toolbar)
      await step("on a board, a frame's Ask tool and the Ask menu are about the frame, whatever card is open", async () => {
        await page.goto(`${API}/blocks?sl-component=teaser`); await tags(page); await page.locator('.sl-cv-nav').waitFor({ timeout: T(15) }); await page.evaluate(() => window.__slTour?.end()); await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) }); await watchAsks();
        const { posts, off } = posted(); const openCard = () => page.evaluate(() => window.__stardustLive.state.open || null);
        const sent = (from, words, cards, n0, n1) => { const mine = posts.slice(from); const reply = mine.filter((x) => x.route === 'reply');
          if (!mine.some((x) => x.route === 'ask/route' && x.text === words) || reply.length !== 1 || reply[0].text !== words || cards.includes(reply[0].threadId) || n1 - n0 !== 1) throw new Error(`"${words}" sent from above the toolbar: ${n1 - n0} more comments, ${JSON.stringify(mine.filter((x) => /^(ask\/route|threads|reply)$/.test(x.route)))}; the cards open before: ${cards.join(', ')}`); };
        try {
          // a first request makes a look of the block; its card stays open
          await settled('bar', 'the board at rest'); await $('.nx-ask textarea').fill('A new variant of Teaser: calmer'); await $('.nx-ask textarea').press('Enter'); await answered('a first request on the board');
          await page.waitForFunction(() => window.__slBoard.nodes().some((n) => n.kind === 'look'), null, { timeout: T(30) }).catch(() => { throw new Error('the first request made no look'); });
          const ns = await page.evaluate(() => window.__slBoard.nodes().map((n) => ({ id: n.id, kind: n.kind, name: n.name }))); const look = ns.find((n) => n.kind === 'look'); const first = await openCard(); if (!first) throw new Error('the card of the first request is not open');
          // the look selected, its Ask tool pressed: the card closes, the ask above the toolbar is about the look and has the cursor
          await page.evaluate((id) => window.__slBoard.select(id), look.id); await page.locator('.sl-bd-tools [data-t="ask"]').first().click(); let a = await settled('panel', "a frame's Ask tool pressed with a card open");
          if (a.words !== 'Ask for a change to this look…' || a.label.join() !== look.name || a.text !== '' || !(await focused()) || await openCard()) throw new Error(`the look's Ask tool: ${JSON.stringify({ words: a.words, label: a.label, text: a.text, cursor: await focused(), open: await openCard() })}`);
          // sent: a new comment on the look's frame, with the request; nothing more on the first comment
          let from = posts.length, n0 = await threads(); await page.keyboard.type('Make it calmer still'); await page.keyboard.press('Enter'); await answered("a request sent after the frame's Ask tool"); sent(from, 'Make it calmer still', [first], n0, await threads());
          // the block selected, the Ask menu's "A new direction": again the card closes, and its first words are in the ask above the toolbar
          const second = await openCard(); await page.evaluate((id) => window.__slBoard.select(id), ns[0].id); await page.locator('.sl-bd-tools [data-t="ask:menu"]').first().click(); await page.locator('.sl-bd-menu [data-m="direction"]').click(); a = await settled('panel', "the Ask menu's choice with a card open");
          if (a.text !== 'A new direction for Teaser: ' || a.label.length || !(await focused()) || await openCard()) throw new Error(`the Ask menu's "A new direction": ${JSON.stringify({ text: a.text, label: a.label, cursor: await focused(), open: await openCard() })}`);
          from = posts.length; n0 = await threads(); await page.keyboard.type('bolder'); await page.keyboard.press('Enter'); await answered("a request sent after the Ask menu's choice"); sent(from, 'A new direction for Teaser: bolder', [first, second], n0, await threads());
          await away(); await settled('bar', 'that card closed'); } finally { off(); } });
    } catch (e) { if (steps.every((s) => s.ok)) steps.push({ label: 'nothing fails between the steps', ok: false, ms: 0, error: String(e?.message || e).split('\n')[0] }); } // (a step that fails has said so itself)
  }
  // ---- the pieces' own steps (next.d/, its README.md) ----
  // each file's steps after the twelve above, in name order, on the same page, context and servers. A file that fails does not stop
  // the files after it: each opens the page it needs first
  if (steps.every((s) => s.ok)) {
    const list = await pieces(path.join(HERE, 'next.d'), ONLY);
    if (ONLY && !list.length) steps.push({ label: `NEXT_ONLY=${ONLY}: no file of next.d/ has that in its name`, ok: false, ms: 0 });
    for (const piece of list) {
      const mine = (label, fn) => run(`${piece.name} · ${label}`, fn);
      const seen = steps.length;
      // (each file starts with nothing kept of the files before it: what the overlay keeps for a tab across a reload, such as
      // Stardust closed or the panel open, is forgotten, so a file's first load is a first load)
      await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('sl:ui:')) sessionStorage.removeItem(k); }).catch(() => {});
      try {
        await piece.run({ ...given, step: mine });
        if (steps.length === seen) steps.push({ label: `${piece.name} · it has at least one step`, ok: false, ms: 0, error: 'the file ran no step' });
      } catch (e) {
        // (a step that fails has said so itself)
        if (steps.slice(seen).every((s) => s.ok)) steps.push({ label: `${piece.name} · nothing fails between its steps`, ok: false, ms: 0, error: String(e?.message || e).split('\n')[0] });
      }
    }
  }
  if (problems.length && steps.every((s) => s.ok)) steps.push({ label: 'no errors after the last step', ok: false, error: problems.join('; ') });
  await ctx.close();
}

// three servers: one that allows the new interface (SL_ON names next, with whatever the caller's SL_ON holds), one that says nothing of
// it, and one that says nothing of it and knows nobody (every start there is signed out)
const api = await startApi({ port: PORT, env: { SL_ON: [process.env.SL_ON, 'next'].filter(Boolean).join(',') }, seed: (state) => seedPages(state, { port: PORT, space: PAGES_SPACE }) });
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

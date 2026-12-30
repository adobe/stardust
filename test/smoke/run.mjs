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
// Stardust smoke test: the overlay on the demo page (packages/node/demo), headless, injected as the extension injects it, against its own
// API (test/smoke/server.mjs: a fixed fake model, so no key and nothing billed) on a fresh state (a temp dir: your threads and versions are
// never touched).
//   node test/smoke/run.mjs            every step
//   --headed                           watch it
// A screenshot per step in test/smoke/out/. It fails on an overlay error, an API error, or a step that never happens.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { press, pressToday } from './press.mjs'; import { wall } from './wall.mjs'; import { behaviour } from './behaviour.mjs'; import { consent } from './consent.mjs'; import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { pathToFileURL } from 'node:url';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'; import http from 'node:http';
import { SEEDED, SEEDED_EDS, SEEDED_NEWPAGE } from './seed-pages.mjs'; import { HERE, HEADED, PAGES_SPACE, T, allowUserScripts, fenced, inside, own, prepare, report, startApi, stepper, watch } from './harness.mjs';

const OUT = path.join(HERE, 'out');
// (SMOKE_PORT: another port than its own, for when two smokes run on one computer)
const PORT = Number(process.env.SMOKE_PORT) || 4394; const API = `http://127.0.0.1:${PORT}`;

const steps = [];
async function demo(browser) {
  await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
  const ctx = await fenced(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
  await prepare(ctx, { __SL_API: API });
  const page = await ctx.newPage(); const problems = watch(page, API); const $ = inside(page);
  const step = stepper({ page, problems, steps, out: OUT });
  const ask = async (text, timeout) => { const before = await $('.card .entries > .en:not(.work)').count(); await $('.card:not(.min) .reply textarea').fill(text); await $('.card:not(.min) .reply textarea').press('Enter');
    await page.waitForFunction(([b]) => { const r = document.querySelector('#stardust-host').shadowRoot; return !r.querySelector('.card .en.work') && r.querySelectorAll('.card .entries > .en').length >= b + 2; }, [before], { timeout }); };
  const patches = () => page.evaluate(() => Object.keys(window.__slPatches || {}).length);
  const heading = page.locator('.hero h1');
  try {
    await step('open the page with the overlay', async () => { await page.goto(`${API}/demo`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await $('.bar').waitFor({ timeout: 15000 }); });
    await step('point at a part: its breadcrumb', async () => { if (!(await $('.bar .sel.on').count())) await $('.bar .sel').click(); await heading.hover(); await $('.xchip.ghost').waitFor({ timeout: 10000 }); const t = await $('.xchip.ghost').innerText(); if (!/Section 1/.test(t) || !/Heading/.test(t)) throw new Error(`the breadcrumb says ${JSON.stringify(t)}`); });
    await step('click it: the ask card', async () => { await heading.click(); await $('.xchip:not(.ghost) textarea').waitFor({ timeout: 10000 }); const ph = await $('.xchip:not(.ghost) textarea').getAttribute('placeholder'); if (ph !== 'Ask for a change to the heading, or leave a note…') throw new Error(`the field says ${JSON.stringify(ph)}`); if (!(await $('.xchip:not(.ghost) .xcrumbs .xclose').count()) || !(await $('.xchip:not(.ghost) .compose .send:disabled').count())) throw new Error('not one surface: the part named above, the prompt with its send under it'); if (await $('.card:not(.min)').count()) throw new Error('a comment was made before anything was asked'); });
    {
      await step('a change from Stardust', async () => { const p = await patches();
        // what the card says while it works: the model's working text (server.mjs THINKING, streamed in pieces cut inside words) as whole sentences only
        await page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; window.__slSaid = []; window.__slSaidObs = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const el = n.nodeType === 3 ? n.parentElement : n; const th = el?.closest?.('.thinking') || (n.nodeType === 1 ? n.querySelector?.('.thinking') : null); if (th) window.__slSaid.push((n.nodeType === 3 ? n.data : th.textContent).trim()); } }); window.__slSaidObs.observe(r, { childList: true, subtree: true, characterData: true }); });
        await $('.xchip:not(.ghost) textarea').fill('Make this heading bolder and a little larger.'); await $('.xchip:not(.ghost) textarea').press('Enter');
        await page.waitForFunction(() => { const r = document.querySelector('#stardust-host').shadowRoot; return !r.querySelector('.xchip:not(.ghost)') && !r.querySelector('.card .en.work') && r.querySelectorAll('.card .entries > .en').length >= 2; }, null, { timeout: T(60) }); if ((await patches()) <= p) throw new Error('no change came back'); const tt = await $('.card:not(.min) .hd .ttl').innerText(); if (!/Section 1[\s\S]*Heading/.test(tt)) throw new Error(`the card's head says "${tt}"`); const al = await $('.card:not(.min)').getAttribute('aria-label'); if (!/Hero heading weight/.test(al || '')) throw new Error(`the card is named "${al}"`);
        { const said = await page.evaluate(() => { window.__slSaidObs.disconnect(); return [...new Set(window.__slSaid.filter(Boolean))]; }); const whole = ['The heading should carry more weight.', 'A semibold weight and a larger size will do it without new wording for screen readers.'];
          if (!said.some((x) => whole.includes(x)) || said.some((x) => !whole.includes(x) && !/^[A-Z][^…]*(…|\.)$/.test(x))) throw new Error(`while it worked the card said: ${JSON.stringify(said)}`); }
        if ((await $('.card:not(.min) .hd button').evaluateAll((b) => b.map((x) => x.dataset.tip))).join() !== 'Delete,Resolve,Close') throw new Error('the head\'s actions are not Delete, Resolve, Close'); if (!(await $('.card:not(.min) .reply .send:disabled').count())) throw new Error('the reply\'s send is not there, greyed while the box is empty'); });
      await step('its switch: off, then on', async () => { await page.waitForFunction(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.card .en.work'), null, { timeout: T(20) }); const sw = $('.card:not(.min) .acts [data-show]').last(); await sw.click(); await page.waitForTimeout(400); if (await patches()) throw new Error('the change is still on the page'); await sw.click(); await page.waitForTimeout(400); if (!(await patches())) throw new Error('the change did not come back'); });
    }
    await step('Gallery and Split view are not in the toolbar (not ready yet); Versions is', async () => { for (const q of ['.bar .svs', '.bar .sps']) if (await $(q).isVisible()) throw new Error(`${q} is showing`); if (!(await $('.bar .views').isVisible())) throw new Error('Versions is missing'); });
    await step('the versions menu', async () => { if (await $('.card:not(.min)').count()) await page.keyboard.press('Escape'); await $('.bar .views').click(); await $('.menu [data-v=""]').waitFor(); await page.keyboard.press('Escape'); });
    await step('the toolbar Ask: a request about the page', async () => { if (await $('.card:not(.min)').count()) await page.keyboard.press('Escape'); await $('.bar .ask').click(); await $('.xaskbar textarea').waitFor(); if (!(await $('.xaskbar textarea').evaluate((i) => i.placeholder)).startsWith('Ask for a change, a variant')) throw new Error('not the page ask'); if (!/^About Demo$/.test((await $('.xaskbar .scope').innerText()).trim())) throw new Error(`the scope says ${await $('.xaskbar .scope').innerText()}`);
      if (!(await $('.xaskbar .send:disabled').count())) throw new Error('send is not greyed while the box is empty'); await $('.xaskbar textarea').fill('x'); if (await $('.xaskbar .send:disabled').count()) throw new Error('send stays greyed with words in the box'); await $('.xaskbar textarea').fill(''); await page.keyboard.press('Escape'); if (await $('.xaskbar').count()) throw new Error('Esc did not close it'); });
    // a change made for every page in another tab (the component canvas, kept in the site's list) shows here without a reload: when this tab
    // comes back into view, and when another tab of the site says its changes moved
    await step("a change made for every page in another tab shows here without a reload", async () => {
      const space = await page.evaluate(() => localStorage.getItem('sl:space')); const url = `${API}/demo`;
      const post = (route, body) => fetch(`${API}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, space, ...body }) }).then((r) => r.json());
      const t = (await post('threads', { selector: '.hero h1', text: 'on the canvas' })).thread; if (!t) throw new Error('no thread');
      const keep = (id, color) => post('edit/keep', { threadId: t.id, entryId: `ed${id}`, proposalId: `pe${id}`, ops: [{ op: 'style', css: `.hero h1 { color: ${color}; }` }], lines: ['Heading colour'], reach: { level: 'block', block: 'hero' } });
      const colour = () => heading.evaluate((h) => getComputedStyle(h).color);
      const r1 = await keep('sitetab1', 'rgb(1, 2, 3)'); if (r1.error) throw new Error(r1.error);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForFunction(() => getComputedStyle(document.querySelector('.hero h1')).color === 'rgb(1, 2, 3)', null, { timeout: 5000 }).catch(async () => { throw new Error(`back in view: the heading is ${await colour()}`); });
      const r2 = await keep('sitetab1', 'rgb(4, 5, 6)'); if (r2.error) throw new Error(r2.error);
      const other = await page.context().newPage(); try { await other.goto(`${API}/demo`); await other.evaluate((sp) => new BroadcastChannel('stardust-site-changes').postMessage({ space: sp, path: '/demo' }), space); await page.waitForFunction(() => getComputedStyle(document.querySelector('.hero h1')).color === 'rgb(4, 5, 6)', null, { timeout: 5000 }).catch(() => {}); } finally { await other.close(); }
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.hero h1')).color === 'rgb(4, 5, 6)', null, { timeout: 5000 }).catch(async () => { throw new Error(`told by another tab: the heading is ${await colour()}`); });
      await post('thread/delete', { threadId: t.id }); });
    await step('What Stardust remembers, from the menu: agreed for the site, yours, your taste, export; the site\'s not changed off a repository', async () => { if (await $('.menu').count()) await page.keyboard.press('Escape'); if (await $('.card:not(.min)').count()) await page.keyboard.press('Escape');
      await $('.bar .more').click(); await $('.menu [data-a="memory"]').click(); await $('.xmem .sec').first().waitFor({ timeout: 10000 }); const t = await $('.xmem').textContent();
      for (const want of [/Agreed for the site/, /Yours/, /Your taste/, /Export everything of yours/, /not on a site with a GitHub repository/]) if (!want.test(t)) throw new Error(`the memory view says: ${t.slice(0, 300)}`);
      if (await $('.xmem .it[data-id] [data-m=edit], .xmem [data-m=promote], .xmem [data-m=remove]').count()) throw new Error('changes to the site\'s memory offered without access'); await page.waitForTimeout(200);
      // (what is said of access is what was checked: here nothing, the page is off a repository; never the person's account, and no token asked for)
      if (/your (GitHub )?account/i.test(t)) throw new Error(`the memory view speaks of an account: ${t.slice(0, 300)}`); if (await $('.xmem [data-m=token]').count()) throw new Error('a token asked for off a repository');
      await page.screenshot({ path: path.join(OUT, 'memory-view.png') }); await $('.xmem [data-m=close]').click(); if (await $('.xmem').count()) throw new Error('the memory view stayed open'); });
    // an add-on's tool in a part's card (FEEDBACK F57, Figma's button): right after attach; pressed on a part with no comment, the part
    // becomes a comment at once (no words, no model call) and the tool opens on that comment, as from a comment's card
    await step('a part\'s card: an add-on\'s tool right after attach; pressed, the part becomes a comment and the tool opens on it', async () => { if (await $('.menu').count()) await page.keyboard.press('Escape'); if (await $('.card:not(.min)').count()) await page.keyboard.press('Escape');
      await page.evaluate(() => { window.__slToolGot = []; window.Stardust.use({ name: 'smoke-tool', setup: () => ({ partTools: () => '<button type="button" class="ic fg" data-tool="smoketool" title="Open it in the smoke tool">T</button>',
        handoff: () => ({ id: 'smoketool', name: 'Smoketool', open: (t) => { window.__slToolGot.push({ id: t.id, draft: !!t.draft, entries: t.entries.length, card: !!document.querySelector('#stardust-host').shadowRoot.querySelector('.card:not(.min)') }); } }) }) }); });
      const n0 = await page.evaluate(() => window.__stardustLive.state.threads.length); if (!(await $('.bar .sel.on').count())) await $('.bar .sel').click();
      const part = page.locator('.hero p').first(); await part.hover(); await $('.xchip.ghost').waitFor({ timeout: 10000 }); await part.click(); await $('.xchip:not(.ghost) textarea').waitFor({ timeout: 10000 });
      const row = await $('.xchip:not(.ghost) .row2').evaluate((r) => [...r.children].map((x) => `${x.localName}.${[...x.classList].join('.')}`)); if (row[0] !== 'button.ic.at' || row[1] !== 'button.ic.fg') throw new Error(`the part's card's tools: ${row.join(' | ')}`);
      await $('.xchip:not(.ghost) [data-tool="smoketool"]').click(); await page.waitForFunction(() => window.__slToolGot.length > 0, null, { timeout: 10000 });
      const got = await page.evaluate((n) => ({ opened: window.__slToolGot, threads: window.__stardustLive.state.threads.length - n }), n0);
      if (got.threads !== 1 || got.opened.length !== 1 || got.opened[0].entries !== 0 || !got.opened[0].card || await $('.xchip:not(.ghost)').count()) throw new Error(`pressed: ${JSON.stringify(got)}`); await page.keyboard.press('Escape'); });
    await step('reset the page', async () => { if (await $('.menu').count()) await page.keyboard.press('Escape'); await $('.bar .more').click(); await $('.menu [data-a="reset"]').click(); await page.waitForTimeout(800); if (await patches()) throw new Error('changes left on the page'); });
    // the board (?sl-component=<block>) on a page of blocks: the block is its root, drawn by the site's own code at a fifth of the page's width;
    // its two panels over the board (the navigator on the left, the block's properties on the right) folded at first; another block switched
    // in place, without loading the page again; a variant picked from the properties; Fit sets the board beside the open panels, 100% the block at its real size
    const canvas = async (q) => { await page.goto(`${API}/blocks${q}`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await page.locator('.sl-cv-nav').waitFor({ timeout: 15000 }); await page.evaluate(() => window.__slTour?.end()); };
    const frame = () => page.evaluate(() => { const b = document.querySelector('.sl-bd-node[data-id^="block:"] .sl-cv-box'); const r = b?.getBoundingClientRect(); return r && { x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width), cls: b.querySelector('[data-block-name]')?.className || '' }; });
    const nodes = () => page.evaluate(() => window.__slBoard.nodes());
    await step('the board: the block its root, real size; its panels folded at first; the navigator lists the page\'s blocks', async () => { await canvas('?sl-component=teaser'); await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: 15000 });
      const shut = await page.evaluate(() => ['.sl-cv-nav', '.sl-cv-props'].map((q) => document.querySelector(q).classList.contains('shut'))); if (shut.join() !== 'true,true') throw new Error(`folded: ${shut}`);
      const n = await nodes(); if (n.length !== 1 || n[0].id !== 'block:teaser' || n[0].w !== 288 || n[0].state !== 'live') throw new Error(`the board holds ${JSON.stringify(n)}`);
      await page.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click(); await page.waitForFunction(() => !document.querySelector('.sl-cv-nav').classList.contains('shut'));
      const items = await page.locator('.sl-cv-nav .it').allInnerTexts(); if (items.join() !== 'Quote,Teaser') throw new Error(`the navigator lists ${items}`); if ((await page.locator('.sl-cv-nav .it.cur').innerText()) !== 'Teaser') throw new Error('the block on the board is not marked'); });
    await step('another block from the navigator, in place', async () => { await page.evaluate(() => { window.__slSamePage = 1; }); await page.locator('.sl-cv-nav .it', { hasText: 'Quote' }).click();
      await page.waitForSelector('.sl-bd-node [data-block-name="quote"]', { timeout: 10000 }); const same = await page.evaluate(() => [window.__slSamePage, location.search]); if (same[0] !== 1 || same[1] !== '?sl-component=quote') throw new Error(`after the switch: ${same}`);
      await page.goBack(); await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: 10000 }); if (await page.evaluate(() => window.__slSamePage) !== 1) throw new Error('back loaded the page again'); });
    await step('the properties panel: the block\'s variants, one picked from it', async () => { await page.locator('.sl-cv-bar .sl-cv-proptg').click(); await page.waitForFunction(() => !document.querySelector('.sl-cv-props').classList.contains('shut'));
      const rows = await page.locator('.sl-cv-props button.row').allInnerTexts(); if (rows.length !== 2) throw new Error(`variants: ${rows}`);
      await page.locator('.sl-cv-props button.row', { hasText: 'Wide' }).click(); await page.waitForFunction(() => document.querySelector('.sl-bd-node[data-id="block:teaser"] [data-block-name="teaser"]')?.classList.contains('wide'), null, { timeout: 10000 }); });
    await step('Fit: the board whole beside the open panels; 100%: real size, the panels over it', async () => {
      // Fit is the default: with the panels opened since, the board was fitted again beside them without asking
      const f0 = await frame(); const edges = await page.evaluate(() => ({ l: document.querySelector('.sl-cv-nav').getBoundingClientRect().right, r: document.querySelector('.sl-cv-props').getBoundingClientRect().left, fit: document.querySelector('.sl-cv-bar [data-zoom="fit"]')?.classList.contains('on') }));
      if (!edges.fit || f0.x < edges.l || f0.right > edges.r) throw new Error(`by default the board sits at ${f0.x}–${f0.right}, the panels end at ${edges.l} and start at ${edges.r}, Fit ${edges.fit ? 'on' : 'off'}`);
      await page.locator('.sl-cv-bar [data-zoom="fit"]').click(); await page.waitForTimeout(400);
      const f = await frame(); const { l, r, vw } = await page.evaluate(() => ({ l: document.querySelector('.sl-cv-nav').getBoundingClientRect().right, r: document.querySelector('.sl-cv-props').getBoundingClientRect().left, vw: innerWidth }));
      if (f.x < l || f.right > r) throw new Error(`fitted at ${f.x}–${f.right}, the panels end at ${l} and start at ${r} (${vw} wide)`);
      // 100%: the block at its real size (as wide as the site draws it), and the zoom says so; the board's own layout says a fraction of it
      const before = await page.locator('.sl-cv-bar .zoom .pct').innerText();
      await page.locator('.sl-cv-bar [data-zoom="real"]').click(); await page.waitForTimeout(400); const g = await frame();
      const W = await page.evaluate(() => parseFloat(document.querySelector('.sl-bd-node[data-id="block:teaser"] .sl-cv-scaler')?.style.width || '0'));
      const said = await page.locator('.sl-cv-bar .zoom .pct').innerText();
      if (Math.abs(g.w - W) > 2 || said !== '100%' || before === '100%') throw new Error(`at 100% the block is ${g.w} wide (it is drawn ${W} wide), the zoom says ${said} (before: ${before})`); });
    // asked from the selected node, a new variant is a node connected to it (a variant of that variant, to its; each records what it came from);
    // the selection's toolbar holds its actions; a node dragged stays where it was put when the board opens again
    await step('the board: variants asked from a node are connected to it; a node dragged stays where it was put', async () => { if (await $('.card:not(.min)').count()) await page.keyboard.press('Escape');
      const askFrom = async (id, words) => { await page.evaluate((i) => window.__slBoard.select(i), id); await page.locator('.sl-bd-tools [data-t="ask"]').click(); await $('.xaskbar textarea').fill(words); await $('.xaskbar textarea').press('Enter');
        await page.waitForFunction(() => document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.card .entries > .en').length >= 2 && !document.querySelector('#stardust-host').shadowRoot.querySelector('.card .en.work'), null, { timeout: T(30) }); await page.waitForTimeout(800); };
      await page.evaluate(() => { window.__slPendLog = []; window.__slPending = (l) => window.__slPendLog.push(l); });
      await askFrom('block:teaser', 'Make a new variant with a bolder title'); let n = await nodes(); const v1 = n.find((x) => x.kind === 'look'); if (!v1 || v1.parent !== 'block:teaser') throw new Error(`after the first request: ${JSON.stringify(n)}`);
      await askFrom(v1.id, 'Make another variant of it'); n = await nodes(); const v2 = n.find((x) => x.kind === 'look' && x.id !== v1.id); if (!v2 || v2.parent !== v1.id) throw new Error(`after the second request: ${JSON.stringify(n)}`);
      if (await page.evaluate(() => document.querySelectorAll('.sl-bd-wires path').length) !== 2) throw new Error('not two connections');
      // no planning card (FEEDBACK F37): while a request was under way its node was there at once, unnamed, under what it was asked from;
      // a request that says how many shows that many, each as wide as the block
      { const seen = await page.evaluate(() => { const l = window.__slPendLog; delete window.__slPending; return l; }); if (!seen.length || seen.some((l) => l.some((x) => x.name || !x.planning)) || seen[0].length !== 1 || seen[0][0].parent !== 'block:teaser') throw new Error(`while the looks were made: ${JSON.stringify(seen).slice(0, 300)}`);
        await page.evaluate(() => { window.__slBoard.state.asked.set('t_smoke3', { from: 'block:teaser', cls: [], text: 'Three more', n: 3, test: true }); window.__slBoard.render(); }); await page.waitForTimeout(300);
        const three = (await nodes()).filter((x) => x.kind === 'making'); const tips = await page.evaluate(() => [...document.querySelectorAll('.sl-bd-node .sl-bd-st.making')].map((x) => x.dataset.tip));
        if (three.length !== 3 || three.some((x) => x.name || x.parent !== 'block:teaser' || x.w !== 288) || tips.join('|') !== 'Planning 1 of 3|Planning 2 of 3|Planning 3 of 3') throw new Error(`three looks asked for: ${JSON.stringify(three)} ${tips}`);
        await page.evaluate(() => { window.__slBoard.state.asked.delete('t_smoke3'); window.__slBoard.render(); }); await page.waitForTimeout(300); }
      await page.evaluate((i) => window.__slBoard.select(i), v1.id); const tools = await page.locator('.sl-bd-tools button[data-tip]:not(.chev)').evaluateAll((b) => b.map((x) => x.dataset.tip)); if (!tools.includes('Compare with what it came from') || !tools.includes('Review')) throw new Error(`its tools: ${tools}`);
      await page.keyboard.press('Escape'); await page.evaluate(() => window.__slBoard.select(null));
      const lb = await page.locator(`.sl-bd-node[data-id="${v1.id}"] .sl-bd-lbl .name`).boundingBox(); await page.mouse.move(lb.x + 4, lb.y + 4); await page.mouse.down(); await page.mouse.move(lb.x + 40, lb.y + 160, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(600);
      const was = n.find((x) => x.id === v1.id), moved = (await nodes()).find((x) => x.id === v1.id); if (moved.y < was.y + 100) throw new Error(`the drag left it at ${moved.x},${moved.y}`);
      await canvas('?sl-component=teaser'); await page.waitForFunction((id) => window.__slBoard?.nodes().some((x) => x.id === id), v2.id, { timeout: 15000 }); await page.waitForTimeout(800);
      const again = await nodes(); const back = again.find((x) => x.id === v1.id); if (back.x !== moved.x || back.y !== moved.y || again.find((x) => x.id === v2.id).parent !== v1.id) throw new Error(`opened again: ${JSON.stringify(again)} (it was put at ${moved.x},${moved.y})`); });
    // the board's selection tools: the view (a phone's width), Compare (the two over each other, a divider), Duplicate (a sibling, placed clear
    // of the node dragged), Stop while a request is made (the Ask bar says what is made); nothing of the comments is drawn on a node
    await step('the board: phone view, Compare, Duplicate, Stop; no marks on a node; placed clear of a dragged node', async () => { await canvas('?sl-component=teaser'); await page.waitForFunction(() => (window.__slBoard?.nodes() || []).filter((x) => x.kind === 'look').length >= 2, null, { timeout: 15000 }); await page.waitForTimeout(800);
      const n0 = await nodes(); const v1 = n0.find((x) => x.kind === 'look' && x.parent === 'block:teaser'); if (!(await $('.bar .cmt.on').count())) await $('.bar .cmt').click(); await page.waitForTimeout(400);
      const marks = await page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; const nodes = [...document.querySelectorAll('.sl-bd-node')].map((n) => n.getBoundingClientRect()); const over = (a) => nodes.some((b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom);
        return [...r.querySelectorAll('.cpn .cp, .selbox, .ckm i')].map((x) => x.getBoundingClientRect()).filter((x) => x.width && over(x)).length; }); if (marks) throw new Error(`${marks} comment marks drawn on the board's nodes`);
      await page.evaluate((i) => window.__slBoard.select(i), v1.id); await page.locator('.sl-bd-tools [data-t="view:menu"]').click(); await page.locator('.sl-bd-menu [data-m="phone"]').click();
      // one scale (FEEDBACK F39): a look is as wide as the block it is a look of, the root told by its place; a phone view is 390 px at that scale
      { if (n0.length < 3 || n0.some((x) => x.w !== 288) || n0.slice(1).some((x) => x.x <= n0[0].x)) throw new Error(`not one scale, the root on the left: ${JSON.stringify(n0.map((x) => [x.id, x.w, x.x]))}`); }
      await page.waitForFunction((i) => { const el = document.querySelector(`.sl-bd-node[data-id="${i}"]`); return el?.classList.contains('phone') && el.offsetWidth === 78 && el.querySelector('.sl-bd-phone iframe')?.contentDocument?.querySelector('.teaser'); }, v1.id, { timeout: 10000 });
      if ((await page.locator('.sl-bd-tools [data-t="view"]').getAttribute('data-tip')) !== 'Phone view') throw new Error('the view button does not say Phone view');
      const pw = await page.evaluate((i) => document.querySelector(`.sl-bd-node[data-id="${i}"] .sl-bd-phone iframe`).contentDocument.documentElement.clientWidth, v1.id); if (pw !== 390) throw new Error(`the phone frame is ${pw} px wide`);
      await page.locator('.sl-bd-tools [data-t="view:menu"]').click(); await page.locator('.sl-bd-menu [data-m="desktop"]').click(); await page.waitForFunction((i) => !document.querySelector(`.sl-bd-node[data-id="${i}"]`).classList.contains('phone'), v1.id);
      await page.locator('.sl-bd-tools [data-t="compare"]').click(); await page.waitForFunction(() => document.querySelectorAll('.sl-bd-cmp .side iframe').length === 2 && [...document.querySelectorAll('.sl-bd-cmp .side iframe')].every((f) => f.contentDocument?.querySelector('.teaser')), null, { timeout: 10000 });
      const tags = await page.locator('.sl-bd-cmp .tag').allInnerTexts(); if (tags[0] !== 'Teaser' || tags[1] !== v1.name) throw new Error(`the compare's sides: ${tags}`);
      const fb = await page.locator('.sl-bd-cmp .frame').boundingBox(); await page.mouse.move(fb.x + fb.width * 0.5, fb.y + 200); await page.mouse.down(); await page.mouse.move(fb.x + fb.width * 0.3, fb.y + 200, { steps: 4 }); await page.mouse.up();
      const clip = await page.evaluate(() => document.querySelector('.sl-bd-cmp .side.b').style.clipPath); if (!/inset\(0(px)? 0(px)? 0(px)? (2|3)\d(\.\d+)?%\)/.test(clip)) throw new Error(`the divider did not move: ${clip}`);
      await page.locator('.sl-bd-cmp .modes [data-m="side"]').click(); if (!(await page.locator('.sl-bd-cmp .div[hidden]').count())) throw new Error('side by side still shows the divider');
      await page.keyboard.press('Escape'); if (await page.locator('.sl-bd-cmp').count()) throw new Error('Esc did not close Compare');
      await page.evaluate((i) => window.__slBoard.select(i), v1.id); await page.locator('.sl-bd-tools [data-t="more"]').click(); await page.locator('.sl-bd-menu [data-m="dup"]').click();
      await page.waitForFunction((i) => (window.__slBoard?.nodes() || []).some((x) => x.id === `${i}-copy`), v1.id, { timeout: 10000 }); await page.waitForTimeout(600);
      const n1 = await nodes(); const cp = n1.find((x) => x.id === `${v1.id}-copy`); if (cp.parent !== v1.parent || cp.name !== `${v1.name} copy`) throw new Error(`the copy: ${JSON.stringify(cp)}`);
      const box = (id) => page.evaluate((i) => { const r = document.querySelector(`.sl-bd-node[data-id="${i}"]`); return { x: r.offsetLeft, y: r.offsetTop, w: r.offsetWidth, h: r.offsetHeight }; }, id); const a = await box(v1.id), b = await box(cp.id);
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) throw new Error(`the copy was placed under the node dragged: ${JSON.stringify([a, b])}`);
      // while a request is made: the bar says what is made from what, its send is Stop
      await page.evaluate(() => { window.__slBoard.state.asked.set('t_smoke', { from: 'block:teaser', text: 'Make 3 variants of it' }); window.__stardustLive.state.working.t_smoke = { thinking: '' }; window.__slBoard.select('block:teaser'); });
      await page.locator('.sl-bd-tools [data-t="ask"]').click(); await $('.xaskbar.making .send.stop').waitFor({ timeout: 5000 }); const sc = await $('.xaskbar .scope').innerText(); if (!/Teaser/.test(sc) || (await $('.xaskbar textarea').inputValue()) !== 'Make 3 variants of it' || !(await $('.xaskbar textarea[readonly]').count())) throw new Error(`while making the bar says ${sc}`);
      await page.evaluate(() => { window.__slBoard.state.asked.delete('t_smoke'); delete window.__stardustLive.state.working.t_smoke; window.__slBoard.select(null); }); await page.keyboard.press('Escape'); });
    // blocks assembled: Command-click puts a block below those shown (the same one again: another copy), in the root's element; a plain click shows one again
    await step('the board: Command-click assembles blocks', async () => { await page.goto(`${API}/blocks?sl-component=teaser`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => document.querySelector('.sl-bd-node [data-block-name="teaser"]'), null, { timeout: 15000 }); if (await page.locator('.sl-cv-nav.shut').count()) await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Backslash' : 'Control+Backslash');
      const mod = process.platform === 'darwin' ? 'Meta' : 'Control'; const cells = () => page.evaluate(() => [...document.querySelectorAll('.sl-bd-world > .sl-bd-node[data-id^="block:"] .sl-cv-area [data-block-name]')].filter((b) => !b.parentElement.closest('[data-block-name]')).map((b) => b.dataset.blockName));
      for (const b of ['quote', 'quote']) { await page.locator(`.sl-cv-nav a.it[href*="sl-component=${b}"]`).click({ modifiers: [mod] }); await page.waitForTimeout(1200); }
      const got = await cells(); if (got.join() !== 'teaser,quote,quote') throw new Error(`assembled ${JSON.stringify(got)}`);
      await page.locator('.sl-cv-nav a.it[href*="sl-component=teaser"]').click(); await page.waitForTimeout(1200); const one = await cells(); if (!one.length || one.some((x) => x !== 'teaser')) throw new Error(`a plain click shows ${JSON.stringify(one)}`); });
    // the page's board (?sl-variants): the page and its variants as whole pages, top-aligned so their sections compare, a mark beside each
    // variant where it changed, a variant's variants after it; First screen cuts every page at the fold; the selection's tools on a page (its
    // view on a phone, Compare, Duplicate, Delete); the gate measures the drafts as drawn on the board; opened on a variant, that is the root.
    // It reads the page as drawn too: its blocks with their markup, what a run's looks are written on
    // The page itself shows the page as it is, plus what its comments changed: nothing of a run (its drafts live on the board)
    await step('the page as it is: a run\'s look is not drawn on it and the run is not among its comments; a comment\'s change is', async () => {
      await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); await page.goto(`${API}/blocks`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => typeof window.__slShown === 'function' && window.__slShown().length > 0, null, { timeout: 20000 }); await page.waitForTimeout(800); if (!(await $('.bar .cmt.on').count())) await $('.bar .cmt').click(); await page.waitForTimeout(600);
      const got = await page.evaluate(() => ({ shown: window.__slShown().map((x) => x.id), run: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-run-look').trim(), comment: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-comment-change').trim() }));
      const cards = await $('.cards > *').evaluateAll((els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
      if (got.shown.includes(SEEDED.runLook) || got.run) throw new Error(`a run's look is drawn on the page: ${JSON.stringify(got)}`);
      if (!got.shown.includes(SEEDED.commentChange) || got.comment !== '1') throw new Error(`a comment's change is not drawn: ${JSON.stringify(got)}`);
      if (cards.some((c) => /Make 3 variants|Make a variant of it|a look made in the run/.test(c)) || !cards.some((c) => /More air around the page/.test(c))) throw new Error(`the page's comments: ${JSON.stringify(cards)}`);
      await page.screenshot({ path: path.join(OUT, 'page-as-it-is.png') });
    });
    // a new page (FEEDBACK F41): asked for in the Ask bar's composer, made on the page's board; its node afterwards, and the frame it grows in
    await step('a new page: the composer asks for its words and path; on the page\'s board its node has its tools and its run panel; a frame grows section by section over grey bands', async () => {
      await page.evaluate(() => localStorage.setItem('sl:space', 'sp_smokenewpage')); await page.goto(`${API}/blocks`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await $('.more').waitFor({ timeout: 15000 });
      await $('.more').click(); await $('button[data-a=newpage]').click(); await $('.xaskbar .npp input').waitFor({ timeout: 5000 }); if (await $('.npdlg').count()) throw new Error('the New page window is still there');
      await $('.xaskbar textarea').fill('Our opening hours\nand the rest'); const pathNow = await $('.xaskbar .npp input').inputValue(); if (pathNow !== '/blocks/our-opening-hours') throw new Error(`the path does not follow the first words: ${pathNow}`);
      const scope = (await $('.xaskbar .scope').textContent()).trim(); if (scope !== 'A new page at /blocks/our-opening-hours') throw new Error(`the composer does not say what it makes: ${scope}`);
      await $('.xaskbar .npp input').fill('/Not a path'); await $('.xaskbar .send').click(); await page.waitForTimeout(300); if (!(await $('.xaskbar').count()) || !/sl-variants/.test(page.url()) === false) throw new Error('a path that is none was sent');
      await page.keyboard.press('Escape'); if (await $('.xaskbar').count()) throw new Error('Escape does not close the composer');
      // its node on the page's board: the draft its thread keeps, drawn by the site's code on the page it was started from
      await page.goto(`${API}/blocks?sl-variants`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); const sel = `.sl-pv-frame[data-key="np:${SEEDED_NEWPAGE.thread}"]`;
      await page.waitForFunction(([q, title]) => document.querySelector(`${q} iframe`)?.contentDocument?.querySelector('main h1')?.textContent.trim() === title, [sel, SEEDED_NEWPAGE.title], { timeout: 25000 });
      const ns = await page.evaluate(() => [...document.querySelectorAll('.sl-bd-node')].map((n) => `${n.dataset.key}|${n.querySelector('.sl-bd-lbl')?.textContent.trim()}`)); if (ns.length !== 2 || !ns.some((x) => x === `np:${SEEDED_NEWPAGE.thread}|${SEEDED_NEWPAGE.path}`)) throw new Error(`the board's nodes: ${ns.join(', ')}`);
      const bar = await page.evaluate(() => [...document.querySelectorAll('span.count')].map((x) => x.textContent).join(' ') || [...(document.querySelector('#stardust-host')?.shadowRoot?.querySelectorAll('span.count') || [])].map((x) => x.textContent).join(' ')); if (!/1 new page/.test(bar)) throw new Error(`the top bar does not count the new page: ${bar.trim().slice(0, 120)}`);
      await page.locator(`${sel} .sl-bd-lbl`).click(); await page.waitForTimeout(400);
      const tools = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sl-bd-tools button[data-t]')].map((b) => [b.dataset.t, b.getAttribute('aria-disabled') === 'true' ? b.dataset.tip : 'on'])));
      if (!['view', 'compare', 'open', 'da', 'del', 'more'].every((t) => tools[t] === 'on') || !/Save it first/.test(tools.ask || '')) throw new Error(`its tools: ${JSON.stringify(tools)}`);
      const panel = await page.evaluate(() => ({ card: document.querySelector('.sl-pv-card')?.textContent || '', lines: [...document.querySelectorAll('.sl-pv-log > li')].map((l) => l.textContent.trim()), lists: [...document.querySelectorAll('.sl-pv-log .np-ck')].map((d) => `${d.querySelector('.np-ck-t')?.textContent}: ${[...d.querySelectorAll('li')].map((x) => x.textContent).join('; ')}`) }));
      if (!panel.card.includes(SEEDED_NEWPAGE.path) || !panel.lines.some((l) => /^A draft: drawn on the page it was started from/.test(l)) || panel.lists[0] !== 'Not on the page: 1 part of what you gave (8 of 9 are on it): A part that was left out.' || panel.lists[1] !== '1 link you gave is not a link on the page (1 of 2 are): Our menu: /menu') throw new Error(`its run panel: ${JSON.stringify(panel)}`);
      await page.screenshot({ path: path.join(OUT, 'new-page-node.png') });
      // the frame a new page grows in: empty with a band for each section to come, then each closed section drawn by the site's code, a band less
      await page.evaluate(() => window.__slNpTry('start')); await page.waitForFunction(() => window.__slNpGrow?.sections === 0 && window.__slNpGrow.bands === 3, null, { timeout: 25000 });
      const growing = () => page.evaluate(() => { const d = [...document.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === 'plan:newpage')?.querySelector('iframe')?.contentDocument; return d ? { h1: d.querySelector('main h1')?.textContent || '', main: getComputedStyle(d.querySelector('main')).display, bands: d.querySelectorAll('#sl-np-bandbox > .sl-np-band').length, quote: !!d.querySelector('main .quote'), script: !!d.querySelector('main script') } : null; });
      let g = await growing(); if (g.main !== 'none' || g.bands !== 3) throw new Error(`before anything is written: ${JSON.stringify(g)}`);
      await page.evaluate(() => window.__slNpTry('draw', '<div><h1>Growing</h1><p>First.</p></div><div><div class="quote"><div><div><p>Not closed yet')); await page.waitForFunction(() => window.__slNpGrow?.sections === 1, null, { timeout: 15000 });
      g = await growing(); if (g.h1 !== 'Growing' || g.main === 'none' || g.bands !== 2 || g.quote) throw new Error(`one section written: ${JSON.stringify(g)}`); await page.screenshot({ path: path.join(OUT, 'new-page-growing.png') });
      await page.evaluate(() => window.__slNpTry('final', '<div><h1>Growing</h1><p>First.</p></div><div><div class="quote"><div><div><p>Closed.</p></div></div></div></div>')); await page.waitForFunction(() => window.__slNpGrow?.final && window.__slNpGrow.sections === 2, null, { timeout: 15000 });
      g = await growing(); if (g.bands !== 0 || !g.quote) throw new Error(`made: ${JSON.stringify(g)}`); await page.evaluate(() => window.__slNpTry('end'));
      // (this board's space has no usage data key, which its board says once: not this step's matter)
      await page.waitForTimeout(500); for (let i = problems.length - 1; i >= 0; i -= 1) if (/^variants\/data: There is no usage data key/.test(problems[i])) problems.splice(i, 1);
    });
    await step('the page\'s board: whole pages top-aligned, change marks, a variant\'s variants, First screen, its tools, the gate', async () => {
      await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); await page.goto(`${API}/blocks?sl-variants`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => (window.__slBoard?.nodes() || []).length === 5 && [...document.querySelectorAll('.sl-pv-frame .box iframe')].every((f) => f.contentDocument?.querySelector('main > div')), null, { timeout: 20000 }); await page.waitForTimeout(1500);
      const ns = await nodes(); const by = (path) => ns.find((x) => x.id === `variant:${path}`); const qf = by(SEEDED.quoteFirst), bold = by(SEEDED.bolder);
      if (ns[0].id !== 'page:/blocks' || ns[0].kind !== 'page' || !qf || bold?.parent !== qf.id || ns.some((x) => x.y !== 0) || ns.some((x) => x.w !== 288)) throw new Error(`the board holds ${JSON.stringify(ns)}`);
      const kids = ns.filter((x) => x.parent === 'page:/blocks').sort((a, b) => a.x - b.x); if (kids.at(-1).id !== qf.id || bold.x <= qf.x || kids.some((x) => x.x <= ns[0].x)) throw new Error(`not in a row, the variant with variants last: ${JSON.stringify(ns.map((x) => [x.id, x.x]))}`);
      const marks = await page.evaluate((id) => document.querySelectorAll(`.sl-bd-node[data-id="${id}"] .sl-pg-marks .mark-ch`).length, qf.id); if (marks !== 2) throw new Error(`${marks} change marks beside Quote first`);
      // "The run" panel tells the run of the draft selected, with no run under way: what was asked, how many it made, what Stardust said
      { const told = async (id) => { await page.evaluate((x) => window.__slBoard.select(x), id); return page.evaluate(() => { const el = document.querySelector('.sl-cv-props.sl-pg-panel'); return { card: el.querySelector('.sl-pv-card:not([hidden])')?.textContent || '', lines: [...el.querySelectorAll('.sl-pv-log li')].map((l) => l.textContent), empty: !!el.querySelector('.sl-pg-empty') }; }); };
        const a = await told(qf.id); if (a.empty || !/^3 variants/.test(a.card) || !a.card.includes('Make 3 variants') || !a.lines.some((l) => /Variant quote-first/.test(l)) || !/3 variants made: drafts, nothing written to DA yet/.test(a.lines.at(-1))) throw new Error(`the run panel, a draft selected: ${JSON.stringify(a)}`);
        const b = await told(bold.id); if (!/^1 variant of Quote first/.test(b.card) || !b.card.includes('Make a variant of it') || b.lines.some((l) => /Variant quote-first:/.test(l))) throw new Error(`the run panel, a draft of another run selected: ${JSON.stringify(b)}`); await page.evaluate(() => window.__slBoard.select(null)); }
      const port = await page.evaluate((id) => { const el = document.querySelector(`.sl-bd-node[data-id="${id}"]`); return { port: el.querySelector('.sl-bd-port.in').offsetTop, fold: el._fold, box: el.querySelector('.box').offsetHeight }; }, qf.id);
      if (!(port.box > port.fold && port.port < port.fold)) throw new Error(`its in-port is not level with its first screen: ${JSON.stringify(port)}`);
      await page.evaluate((id) => window.__slBoard.select(id), qf.id); const tools = await page.locator('.sl-bd-tools button[data-tip]:not(.chev)').evaluateAll((b) => b.map((x) => x.dataset.tip));
      if (['Ask', 'Desktop view', 'Compare with what it came from', 'Open in a tab', 'Review', 'Save to DA', 'Delete', 'More'].join() !== tools.join()) throw new Error(`a variant's tools: ${tools}`);
      await page.locator('.sl-bd-tools [data-t="view:menu"]').click(); await page.locator('.sl-bd-menu [data-m="phone"]').click();
      await page.waitForFunction((id) => { const el = document.querySelector(`.sl-bd-node[data-id="${id}"]`); return el.offsetWidth === 78 && el.querySelector('.box iframe').contentDocument?.documentElement.clientWidth === 390; }, qf.id, { timeout: 10000 });
      await page.locator('.sl-bd-tools [data-t="view:menu"]').click(); await page.locator('.sl-bd-menu [data-m="desktop"]').click(); await page.waitForFunction((id) => document.querySelector(`.sl-bd-node[data-id="${id}"]`).offsetWidth === 288, qf.id);
      await page.locator('.sl-bd-tools [data-t="compare"]').click(); await page.waitForFunction(() => [...document.querySelectorAll('.sl-bd-cmp .side iframe')].filter((f) => f.contentDocument?.querySelector('main')).length === 2, null, { timeout: 10000 }); await page.keyboard.press('Escape');
      // Compare draws a draft as its node does, with its run's looks: the look's CSS is in the still (its side differs from the other as the
      // nodes do), in every mode; a look with behaviour is said not to be shown there, and what its script drew is in the still
      { const cmp = async (id) => { await page.evaluate((x) => window.__slBoard.select(x), id); await page.locator('.sl-bd-tools [data-t="compare"]').click();
          await page.waitForFunction(() => [...document.querySelectorAll('.sl-bd-cmp .side iframe')].filter((f) => f.contentDocument?.querySelector('main > div')).length === 2, null, { timeout: 10000 }); await page.waitForTimeout(500); };
        const spacing = (sel) => page.evaluate((q) => { const of = (f) => { const el = f?.contentDocument?.querySelector(q); return el ? f.contentWindow.getComputedStyle(el).letterSpacing : null; }; return [...document.querySelectorAll('.sl-bd-cmp .side iframe')].map(of); }, sel);
        const inNode = (id, sel) => page.evaluate(([i, q]) => { const f = document.querySelector(`.sl-bd-node[data-id="${i}"] .box iframe:last-of-type`); const el = f?.contentDocument?.querySelector(q); return el ? f.contentWindow.getComputedStyle(el).letterSpacing : null; }, [id, sel]);
        await page.waitForFunction((id) => document.querySelector(`.sl-bd-node[data-id="${id}"] .box iframe:last-of-type`)?.contentDocument?.getElementById('sl-pv-made'), bold.id, { timeout: 15000 });
        if (await inNode(bold.id, '.quote p') !== '3px') throw new Error(`the look is not drawn in its node: ${await inNode(bold.id, '.quote p')}`);
        await cmp(bold.id); for (const m of ['slider', 'side', 'toggle', 'overlay']) { await page.locator(`.sl-bd-cmp .modes button[data-m="${m}"]`).click(); const [was, now] = await spacing('.quote p'); if (was !== 'normal' || now !== '3px') throw new Error(`Compare (${m}) draws the draft without its look: ${was} / ${now}`); }
        if (await page.locator('.sl-bd-cmp .note').count()) throw new Error('a note about behaviour where there is none'); await page.screenshot({ path: path.join(OUT, 'pages-compare-look.png') }); await page.keyboard.press('Escape');
        const short = ns.find((x) => x.id === `variant:${SEEDED.short}`); await cmp(short.id); const [, h2] = await spacing('.teaser h2'); const note = await page.locator('.sl-bd-cmp .note').textContent().catch(() => '');
        const drew = await page.evaluate(() => document.querySelectorAll('.sl-bd-cmp .side iframe')[1]?.contentDocument?.querySelector('.teaser.clicky')?.dataset.clicky || '');
        if (h2 !== '2px' || !/Behaviour is not shown here: these are stills/.test(note) || drew !== '1') throw new Error(`Compare, a look with behaviour: ${JSON.stringify({ h2, note, drew })}`); await page.screenshot({ path: path.join(OUT, 'pages-compare-behaviour.png') }); await page.keyboard.press('Escape'); }
      await page.evaluate((id) => window.__slBoard.select(id), qf.id); await page.locator('.sl-bd-tools [data-t="more"]').click(); await page.locator('.sl-bd-menu [data-m="dup"]').click();
      await page.waitForFunction((p) => (window.__slBoard?.nodes() || []).some((x) => x.id === `variant:${p}-copy`), SEEDED.quoteFirst, { timeout: 10000 }); const cp = (await nodes()).find((x) => x.id === `variant:${SEEDED.quoteFirst}-copy`);
      if (cp.parent !== 'page:/blocks' || cp.name !== 'Quote first (copy)') throw new Error(`the copy: ${JSON.stringify(cp)}`);
      await page.evaluate((id) => window.__slBoard.select(id), cp.id); await page.locator('.sl-bd-tools [data-t="del"]').click(); await page.waitForFunction((id) => !(window.__slBoard?.nodes() || []).some((x) => x.id === id), cp.id, { timeout: 10000 });
      // the gate measures the drafts as drawn on the board, on a desktop and on a phone, against what they were made from
      const gate = await page.evaluate(() => window.__slBoard.pages.gate('vs_bbbbb2')); if (!gate.gate || gate.gate.undrawn.length || !/checked/.test(gate.r || '')) throw new Error(`the gate on the board: ${JSON.stringify(gate).slice(0, 300)}`);
      if ((await nodes()).some((x) => x.w !== 288)) throw new Error('the gate left a page at a phone\'s width');
      // while variants are made: the bar says so, a node is there at once under what they are made from
      await page.evaluate((id) => { const pv = window.__slBoard.pages.state; Object.assign(pv, { running: true, tid: 't_smoke', runText: 'Two takes on it', runFrom: id }); window.__slBoard.render(); window.__slBoard.select(id); }, qf.id);
      await page.locator('.sl-bd-tools [data-t="ask"]').click(); await $('.xaskbar.making .send.stop').waitFor({ timeout: 5000 }); const sc = await $('.xaskbar .scope').innerText(); const pend = (await nodes()).find((x) => x.kind === 'making');
      if (!/Planning what to make from Quote first/.test(sc) || pend?.parent !== qf.id) throw new Error(`while making: ${sc}, ${JSON.stringify(pend)}`);
      // no planning card (FEEDBACK F37): the nodes the request will make are there at once, as many as it says, unnamed, at the size of what
      // they become, their state saying Planning; one when the request does not say how many
      { const one = (await nodes()).filter((x) => x.kind === 'making'); if (one.length !== 1 || one[0].name || (await nodes()).some((x) => x.name === 'Planning')) throw new Error(`a run that does not say how many: ${JSON.stringify(one)}`);
        await page.evaluate(() => { window.__slBoard.pages.state.slots = { n: 3, output: 'variants' }; window.__slBoard.render(); }); const three = (await nodes()).filter((x) => x.kind === 'making');
        const tips = await page.evaluate(() => [...document.querySelectorAll('.sl-bd-node .sl-bd-st.making')].map((x) => x.dataset.tip)); const wires = await page.evaluate(() => document.querySelectorAll('.sl-bd-wires path').length);
        if (three.length !== 3 || three.some((x) => x.name || x.parent !== qf.id || x.w !== 288) || new Set(three.map((x) => x.x)).size !== 3 || tips.join('|') !== 'Planning 1 of 3|Planning 2 of 3|Planning 3 of 3' || wires < 3) throw new Error(`three variants asked for: ${JSON.stringify(three)} ${tips} ${wires}`);
        await page.evaluate(() => { window.__slBoard.pages.state.slots = null; }); }
      await page.evaluate(() => { Object.assign(window.__slBoard.pages.state, { running: false, tid: null, runFrom: null }); window.__slBoard.render(); }); await page.keyboard.press('Escape');
      // opened on a variant: that variant is the root, the page its breadcrumb
      await page.goto(`${API}/blocks?sl-variants&sl-root=${SEEDED.quoteFirst}`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => (window.__slBoard?.nodes() || []).length === 2, null, { timeout: 20000 }); const rooted = await nodes(); const crumbs = await page.locator('.sl-cv-bar .crumbs').innerText();
      if (rooted[0].id !== `variant:${SEEDED.quoteFirst}` || rooted[0].parent || !/\/blocks[\s\S]*Quote first/.test(crumbs)) throw new Error(`opened on a variant: ${JSON.stringify(rooted)} ${crumbs}`);
      await page.waitForFunction(() => typeof window.__slPvRendered === 'function', null, { timeout: 15000 });
      const got = await page.evaluate(() => ({ drawn: window.__slPvRendered().map((r) => r.block), order: window.__slPvOrder() }));
      if (!got.drawn.includes('teaser') || !got.drawn.includes('quote') || !got.order.includes('teaser')) throw new Error(`the board read ${JSON.stringify(got)}`);
      // the board's one routing, act or ask (intake.mjs): a plain change asked of the page makes a changed page; a number or variants, or a
      // variant selected, make variants; a new block its board; exploring with no count is asked about
      const routed = await page.evaluate(async () => { const r = (t, sel = null) => window.__slActOrAsk.route(t, [], 'board-page', sel).then((x) => x?.act?.output || `ask:${x?.ask?.key}`);
        return Promise.all([r('make the quote bigger'), r('Make 3 variants of the quote'), r('try two takes on the hero'), r('a new block for prices'), r('make the quote bigger', { kind: 'variant', id: 'variant:/x' }), r('try a bolder quote'), r('what should I improve here?')]); });
      if (routed.join() !== 'changed-page,variants,variants,block,variants,ask:explore,define') throw new Error(`the board's routing: ${routed.join()}`);
      // asked what to improve (no findings on the demo: nothing stands out): the Usage data panel says so beside the page, never a card over
      // it, and the Ask bar is ready for what to improve; closed
      await page.evaluate(() => window.__slActs.open('ask')); await page.waitForSelector('#stardust-host .xaskbar textarea[placeholder="What would you like better on this page?"]', { timeout: 30000 });
      if (await page.locator('.xdef').count() || await page.locator('#stardust-host .xdef').count()) throw new Error('a card opened over the page');
      const said = await page.locator('.sl-cv-nav:not(.shut) .sl-pg-acts').innerText(); if (!/Nothing stands out/.test(said) || await page.locator('.sl-pg-acts .go:not([hidden])').count()) throw new Error(`the panel's suggestions with nothing to suggest: ${said.slice(0, 160)}`);
      await page.locator('#stardust-host .xaskbar textarea').press('Escape'); await page.waitForTimeout(200);
      // a draft is drawn in the delivery pipeline's shape: its pictures as <picture>, its sections' settings applied and numbered
      const shaped = await page.evaluate(() => { const m = new DOMParser().parseFromString('<main><div><p><img src="/media_0a1b2c.jpg" alt="a"></p></div><div><p>b</p><div class="section-metadata"><div><div>Style</div><div>Dark, Wide</div></div></div></div></main>', 'text/html').querySelector('main');
        window.__slPvDelivered(m); const [a, b] = m.children; return { pic: !!a.querySelector('picture > img[src^="/media_0a1b2c.jpg?width=750"]'), sources: a.querySelectorAll('picture > source').length, cls: b.className, meta: !!b.querySelector('.section-metadata'), secs: [a.dataset.slSec, b.dataset.slSec] }; });
      if (!shaped.pic || shaped.sources !== 3 || shaped.cls !== 'dark wide' || shaped.meta || shaped.secs.join() !== '0,1') throw new Error(`a draft shaped as ${JSON.stringify(shaped)}`);
      // words covered by a panel drawn over them are found; words beside an icon in their own button are not
      // (in a frame of its own, as the canvas's frames are: the canvas is drawn over this page)
      const covered = await page.evaluate(async () => { const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;border:0';
        fr.srcdoc = '<body style="margin:0"><div id="box" style="position:relative;padding:20px"><p><a href="#">Check details</a></p><div style="position:absolute;left:0;top:0;width:100%;height:60px;background:#246"></div><p><a href="#"><span>Continue</span><img alt="" style="width:16px;height:16px"></a></p></div></body>';
        document.body.append(fr); await new Promise((ok) => { fr.onload = ok; }); const r = window.__slPvCovered(fr.contentDocument.getElementById('box')); fr.remove(); return r; });
      if (covered.length !== 1 || !/"Check details" is covered by div/.test(covered[0])) throw new Error(`covered words found: ${JSON.stringify(covered)}`);
      // the flow's labels never print over each other (a middle node and a last one at the same height share the space between them)
      const over = await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:368px;background:#151e42';
        d.innerHTML = window.__slPvSankey({ nodes: ['from Mobile', 'from Desktop', '7 · First visit on a phone', '5 · Clicked an ad or campaign link', 'to Mobile: quick tasks', 'to Prospect: answer and act'],
          links: [{ source: 'from Mobile', target: '7 · First visit on a phone', value: 0.65 }, { source: 'from Desktop', target: '5 · Clicked an ad or campaign link', value: 0.16 }, { source: '7 · First visit on a phone', target: 'to Mobile: quick tasks', value: 0.65 }, { source: '5 · Clicked an ad or campaign link', target: 'to Prospect: answer and act', value: 0.16 }] });
        document.body.append(d); const bx = [...d.querySelectorAll('text')].map((t) => t.getBoundingClientRect()); d.remove();
        return bx.some((a, i) => bx.some((b, j) => j > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)); });
      if (over) throw new Error('two of the flow\'s labels print over each other');
      // (it asks for the page's usage data as it opens: this site has no key for it, which the canvas says, and is no error)
      await page.waitForTimeout(1500); for (let i = problems.length - 1; i >= 0; i -= 1) if (/^variants\/data: There is no usage data key/.test(problems[i])) problems.splice(i, 1); });
    // a file given to the variants (the board's Usage data panel) is evidence by default (read into findings before the run), content with a
    // click on its chip (DESIGNER.md, decided 8)
    await step('a frame is the node\'s picture only with its blocks\' styles in: a draft whose block came without its stylesheet and script is covered and drawn again; one that keeps coming so says which block and offers Draw again', async () => {
      const n0 = problems.length; // (this page has no usage data key, which its board says once: not this step's matter)
      const open = async (refuse) => { await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); await page.goto(`${API}/eds?sl-variants`); await page.waitForTimeout(600); await page.request.get(`${API}/eds-site/refuse?${refuse}`); await page.evaluate(() => { window.__slStyledLog = []; window.__slStyled = (key, miss) => window.__slStyledLog.push([key, miss.map((x) => `${x.block} ${x.what}`).join(', ')]); }); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); };
      const draft = () => page.evaluate((key) => { const el = [...document.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === key); const d = el?.querySelector('iframe:last-of-type')?.contentDocument; const c = d?.querySelector('main .cards'); const link = d?.querySelector('link[href$="/blocks/cards/cards.css"]');
        const last = d?.defaultView.performance.getEntriesByType('resource').filter((e) => /cards\.css/.test(e.name)).at(-1)?.responseStatus;
        return { last, drawn: !!d?.__slDrawn, first: d?.querySelector('main > div [data-block-name]')?.dataset.blockName || '', status: c?.dataset.blockStatus || '', sheet: !!link?.sheet, decorated: c?.dataset.decorated === '1', ground: c ? d.defaultView.getComputedStyle(c.children[0]).backgroundColor : '', cls: el ? [...el.classList].filter((x) => ['unstyled', 'failed'].includes(x)).join(' ') : 'no node', card: el?.querySelector('.sl-bd-fail span')?.textContent || '', log: window.__slStyledLog }; }, SEEDED_EDS.cardsFirst);
      // refused at first (only the draft's frame, by the address that asks; twice, since a frame can load twice as the board opens): the
      // drawing without the stylesheet is not kept, a later one has everything
      await open('css=2&only=sl-df');
      await page.waitForFunction((key) => { const el = [...document.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === key); return el?.querySelector('iframe:last-of-type')?.contentDocument?.__slDrawn === true; }, SEEDED_EDS.cardsFirst, { timeout: 30000 });
      const once = await draft(); const seen = once.log.filter(([k]) => k === SEEDED_EDS.cardsFirst).map(([, m]) => m);
      if (!once.drawn || once.first !== 'cards' || once.last !== 200 || !once.decorated || once.ground !== 'rgb(255, 255, 255)' || once.cls || !seen.includes('cards styles') || seen.at(-1) !== '') throw new Error(`refused once: ${JSON.stringify(once)}`);
      const on = (await nodes()).find((x) => x.id === `variant:${SEEDED_EDS.cardsFirst}`); if (on?.unstyled) throw new Error(`the node still says ${on.unstyled}`);
      // refused every time: never counted as drawn, covered, then the card that says which block; Draw again once the site answers
      await open('css=99&only=sl-df');
      await page.waitForFunction((key) => [...document.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === key)?.classList.contains('failed'), SEEDED_EDS.cardsFirst, { timeout: 40000 });
      const kept = await draft(); if (kept.drawn || kept.cls !== 'unstyled failed' || !/not drawn whole: the cards block came without its styles\./.test(kept.card) || kept.log.filter(([k]) => k === SEEDED_EDS.cardsFirst).length !== 3) throw new Error(`refused every time: ${JSON.stringify(kept)}`);
      const gate = await page.evaluate((id) => window.__slGateRead(id, 'board'), SEEDED_EDS.set); if (gate.undrawn.join() !== 'cards-first' || !/the cards block came without its styles/.test(gate.undrawnWhy['cards-first'])) throw new Error(`the gate on a draft without its block's styles: ${JSON.stringify(gate)}`);
      await page.screenshot({ path: path.join(OUT, 'frame-without-styles.png') });
      await page.request.get(`${API}/eds-site/refuse`); await page.locator('.sl-pv-frame.failed .sl-bd-retry').click();
      await page.waitForFunction((key) => { const el = [...document.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === key); return el?.querySelector('iframe:last-of-type')?.contentDocument?.__slDrawn === true && !el.classList.contains('unstyled'); }, SEEDED_EDS.cardsFirst, { timeout: 30000 });
      const back = await draft(); if (back.last !== 200 || back.ground !== 'rgb(255, 255, 255)' || !back.decorated || back.cls || back.card) throw new Error(`after Draw again: ${JSON.stringify(back)}`);
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('a board\'s frames are opened a few at a time: a host that refuses a block\'s files when asked for much at once is never asked so, and no frame needs its files again', async () => {
      const n0 = problems.length; await page.evaluate(() => localStorage.setItem('sl:space', 'sp_smokecrowd')); await page.goto(`${API}/eds?sl-variants`); await page.waitForTimeout(700); await page.request.get(`${API}/eds-site/refuse?crowd=2`);
      await page.evaluate(() => { window.__slStyledLog = []; window.__slStyled = (key, miss) => window.__slStyledLog.push([key, miss.length]); }); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => { const fs = [...document.querySelectorAll('.sl-pv-frame')]; return fs.length === 4 && fs.every((el) => { const d = el.querySelector('iframe:last-of-type')?.contentDocument; return el.dataset.key === 'original' ? !!d?.querySelector('main .cards[data-decorated]') : d?.__slDrawn === true; }); }, null, { timeout: 40000 });
      const got = await page.evaluate(() => ({ turns: { max: window.__slTurns.max, queued: window.__slTurns.queued, busy: window.__slTurns.busy }, waiting: document.querySelectorAll('.sl-pv-frame.waiting, .sl-pv-frame.unstyled').length, misses: window.__slStyledLog.filter(([, n]) => n).length })); const host = await (await page.request.get(`${API}/eds-site/refuse?peek=1`)).json(); await page.request.get(`${API}/eds-site/refuse`);
      if (got.turns.max > 2 || got.turns.queued < 2 || got.waiting || got.misses || host.refused) throw new Error(`frames opened a few at a time: ${JSON.stringify(got)}, the host refused ${host.refused}`);
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('a block\'s board drawn before the page\'s comments are known gets its directions and spun-off blocks once they are, the view and the selection as they were', async () => {
      const n0 = problems.length; await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); let go = null; const late = new Promise((ok) => { go = ok; }); const slow = async (r) => { await late; await r.continue(); }; await page.route('**/api/site/changes', slow);
      await page.goto(`${API}/eds?sl-component=cards`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => document.querySelector('.sl-bd-node[data-id="block:cards"] .cards') && window.__slBoard.nodes().length === 1, null, { timeout: 25000 }); await page.waitForTimeout(500);
      await page.evaluate(() => window.__slBoard.select('block:cards')); await page.mouse.move(700, 700); await page.mouse.wheel(0, 60); await page.waitForTimeout(200); const v = await page.evaluate(() => window.__slBoard.view()); go();
      await page.waitForFunction(() => document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial') && window.__slBoard.nodes().some((x) => x.kind === 'spun'), null, { timeout: 10000 }).catch(async () => { throw new Error(`the board holds ${JSON.stringify((await nodes()).map((x) => x.id))}`); }); await page.waitForTimeout(500);
      const now = await page.evaluate(() => ({ v: window.__slBoard.view(), sel: window.__slBoard.state.sel })); await page.unroute('**/api/site/changes', slow); if (JSON.stringify(now.v) !== JSON.stringify(v) || now.sel !== 'block:cards') throw new Error(`the view or the selection moved: ${JSON.stringify({ was: v, now })}`);
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('a block\'s board: a direction of the block and a block spun off from it are nodes of their own under the block, each drawn by its own code; the Ask menu offers a variant, a direction, a spin-off', async () => {
      const n0 = problems.length; await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); await page.goto(`${API}/eds?sl-component=cards`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => (window.__slBoard?.nodes() || []).some((x) => x.kind === 'direction') && document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial')?.dataset.direction === '1', null, { timeout: 25000 }); await page.waitForTimeout(1500);
      const ns = await nodes(); const d = ns.find((x) => x.kind === 'direction'), sp = ns.find((x) => x.kind === 'spun');
      if (ns[0].id !== 'block:cards' || d?.id !== 'block:cards-editorial' || d.parent !== 'block:cards' || d.w !== 288 || sp?.id !== 'block:offer-cards' || sp.parent !== 'block:cards' || d.x <= ns[0].x) throw new Error(`the board holds ${JSON.stringify(ns)}`);
      { const cnt = await page.locator('.sl-cv-bar').innerText(); if (!/1 variant · 1 direction · 1 new block/.test(cnt)) throw new Error(`the top bar's count: ${cnt}`); }
      // one tree: the direction's own variant is a node under it here too, drawn by the direction's code with its look on
      { const dv = ns.find((x) => x.kind === 'dvar'); const gap = await page.evaluate(() => [...document.querySelectorAll('.sl-bd-node')].filter((x) => /^(block|look):cards-editorial/.test(x.dataset.id)).map((x) => [x.dataset.id, getComputedStyle(x.querySelector('.cards-editorial')).rowGap, x.querySelector('.cards-editorial').dataset.direction || '']));
        if (dv?.id !== 'look:cards-editorial:airy' || dv.parent !== d.id || dv.w !== 288 || dv.x <= d.x || JSON.stringify(gap) !== JSON.stringify([['block:cards-editorial', '24px', '1'], ['look:cards-editorial:airy', '64px', '1']])) throw new Error(`a direction's variant under it: ${JSON.stringify(dv)} ${JSON.stringify(gap)}`); }
      const drawn = await page.evaluate(() => { const cell = document.querySelector('.sl-bd-node[data-id="block:cards-editorial"]'); const b = cell.querySelector('.cards-editorial'); const root = document.querySelector('.sl-bd-node[data-id="block:cards"] .cards'); const cols = (x) => getComputedStyle(x).gridTemplateColumns.split(' ').length;
        return { cols: cols(b), rootCols: cols(root), ground: getComputedStyle(b.children[0]).backgroundColor, rootGround: getComputedStyle(root.children[0]).backgroundColor, tip: cell.querySelector('.sl-bd-lbl svg[data-tip]')?.dataset.tip || '', failed: cell.classList.contains('failed'), spunTip: document.querySelector('.sl-bd-node[data-id="block:offer-cards"] .sl-bd-lbl svg[data-tip]')?.dataset.tip || '' }; });
      if (drawn.cols !== 2 || drawn.rootCols !== 3 || drawn.ground !== 'rgb(250, 246, 240)' || drawn.rootGround !== 'rgb(255, 255, 255)' || drawn.failed || !/^A direction: the block itself rewritten/.test(drawn.tip) || !/spun off/.test(drawn.spunTip)) throw new Error(`the direction as drawn: ${JSON.stringify(drawn)}`);
      await page.evaluate((i) => window.__slBoard.select(i), d.id); const tools = await page.locator('.sl-bd-tools button[data-tip]:not(.chev)').evaluateAll((b) => b.map((x) => x.dataset.tip)); if (tools.join(' | ') !== 'Ask | Desktop view | Compare with what it came from | Open its board: a block in its own right, with its own variants and directions | Review | Save it on a branch of its own: choosing it replaces the block\'s code | Delete | More') throw new Error(`a direction's tools: ${tools.join(' | ')}`);
      // a node like any other: its phone view (390 px at the board's scale), Compare with the block it comes from, its review state
      await page.locator('.sl-bd-tools [data-t="view:menu"]').click(); await page.locator('.sl-bd-menu [data-m="phone"]').click(); await page.waitForFunction((i) => { const el = document.querySelector(`.sl-bd-node[data-id="${i}"]`); return el?.classList.contains('phone') && el.offsetWidth === 78 && el.querySelector('.sl-bd-phone iframe')?.contentDocument?.querySelector('.cards-editorial'); }, d.id, { timeout: 8000 });
      await page.locator('.sl-bd-tools [data-t="view:menu"]').click(); await page.locator('.sl-bd-menu [data-m="desktop"]').click(); await page.waitForTimeout(400);
      await page.locator('.sl-bd-tools [data-t="compare"]').click(); await page.waitForFunction(() => document.querySelectorAll('.sl-bd-cmp iframe').length >= 2 && [...document.querySelectorAll('.sl-bd-cmp iframe')].some((f) => f.contentDocument?.querySelector('.cards-editorial')) && [...document.querySelectorAll('.sl-bd-cmp iframe')].some((f) => f.contentDocument?.querySelector('.cards:not(.cards-editorial)')), null, { timeout: 8000 }); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.evaluate((i) => window.__slBoard.select(i), d.id); await page.locator('.sl-bd-tools [data-t="review:menu"]').click(); await page.locator('.sl-bd-menu [data-m="approved"]').click(); await page.waitForFunction((i) => (window.__slBoard.nodes().find((x) => x.id === i) || {}).state === 'approved', d.id, { timeout: 5000 });
      // Delete: a block spun off is taken off the board, its change switched off
      await page.evaluate((i) => window.__slBoard.select(i), sp.id); const spTools = await page.locator('.sl-bd-tools button[data-tip]:not(.chev)').evaluateAll((b) => b.map((x) => x.dataset.tip)); if (!spTools.includes('Save it as a new block, on a branch of its own') || !spTools.includes('Delete')) throw new Error(`a spun-off block's tools: ${spTools.join(' | ')}`);
      await page.locator('.sl-bd-tools [data-t="del"]').click(); await page.waitForFunction((i) => !(window.__slBoard.nodes() || []).some((x) => x.id === i) && !document.querySelector(`.sl-bd-node[data-id="${i}"]`), sp.id, { timeout: 5000 });
      { const cnt = await page.locator('.sl-cv-bar').innerText(); if (!/1 variant · 1 direction/.test(cnt) || /new block/.test(cnt)) throw new Error(`after Delete: ${cnt}`); }
      await page.evaluate(() => window.__slBoard.select('block:cards')); await page.locator('.sl-bd-tools [data-t="ask:menu"]').click(); const menu = await page.locator('.sl-bd-menu').innerText(); if (!/A new variant/.test(menu) || !/A new direction/.test(menu) || !/Spin off a new block/.test(menu)) throw new Error(`the Ask menu: ${menu}`);
      await page.locator('.sl-bd-menu [data-m="direction"]').click(); const said = await $('.xaskbar textarea').inputValue(); if (!/^A new direction for /.test(said)) throw new Error(`the Ask bar after "A new direction": ${said}`); await page.keyboard.press('Escape');
      await page.screenshot({ path: path.join(OUT, 'block-board-direction.png') });
      // Open: the direction's own board, where it is the root (a block in its own right)
      await page.evaluate((i) => window.__slBoard.select(i), d.id); await Promise.all([page.waitForURL(/sl-component=cards-editorial/, { timeout: 10000 }), page.locator('.sl-bd-tools [data-t="open"]').click()]); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => (window.__slBoard?.nodes() || [])[0]?.id === 'block:cards-editorial', null, { timeout: 20000 }); const own = await nodes(); if (own[0].parent || own[0].kind !== 'block') throw new Error(`the direction's own board: ${JSON.stringify(own)}`);
      const bar = await page.locator('.sl-cv-bar .crumbs').innerText(); if (!/Cards[\s\S]*Editorial/.test(bar)) throw new Error(`its breadcrumb: ${bar}`);
      // (back to the page's board, where the next step starts)
      await page.goto(`${API}/eds?sl-variants`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await page.waitForFunction(() => (window.__slBoard?.nodes() || []).length >= 1, null, { timeout: 20000 });
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('Fit on a block\'s board shows every node: fitted again when a node grows after it, never below 18% (a board too tall shows its tops), clear of an open comment card on the right; a spin-off planned is its own node', async () => {
      const n0 = problems.length; await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); await page.goto(`${API}/eds?sl-component=cards`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      // (once more if the board came without the block's direction: seen with another heavy run on the same computer)
      for (let k = 0; ; k += 1) { const ok = await page.waitForFunction(() => (window.__slBoard?.nodes() || []).some((x) => x.kind === 'direction'), null, { timeout: 20000 }).then(() => true, () => false); if (ok) break;
        if (k) throw new Error(`no direction on the board: it holds ${JSON.stringify(await nodes().catch(() => null))}`); await page.reload(); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); }
      await page.waitForTimeout(1500);
      const seen = () => page.evaluate(() => { const sb = document.querySelector('.sl-cv-stage').getBoundingClientRect(); const cards = [...document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.card:not(.min)')].map((c) => c.getBoundingClientRect());
        const ns = [...document.querySelectorAll('.sl-bd-node')].map((n) => ({ id: n.dataset.id, b: n.getBoundingClientRect() }));
        return { out: ns.filter(({ b }) => b.left < sb.left - 1 || b.right > sb.right + 1 || b.top < sb.top - 1 || b.bottom > sb.bottom + 1).map((x) => x.id), tops: ns.filter(({ b }) => b.left < sb.left - 1 || b.right > sb.right + 1 || b.top < sb.top - 1 || b.top > sb.bottom - 40).map((x) => x.id), under: ns.filter(({ b }) => cards.some((c) => b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom)).map((x) => x.id), fit: window.__slBoard.view().fit, pct: parseInt(document.querySelector('.sl-cv-bar .zoom .pct')?.textContent || '0', 10) }; });
      await page.locator('.sl-cv-bar .zoom [data-zoom="fit"]').click(); await page.waitForTimeout(500);
      // a node drawn taller after Fit (as a block's frame is once its code has run): still all in view, Fit still on
      await page.evaluate(() => { document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial').style.minHeight = '2000px'; window.__slBoard.render(); }); await page.waitForTimeout(800);
      { const g = await seen(); if (g.out.length || !g.fit || g.pct < 18) throw new Error(`after a node grew: ${JSON.stringify(g)}`); }
      // much taller, too tall to fit whole at a zoom where it can be read: Fit stops at 18% (of the real size), the nodes' tops in view
      await page.evaluate(() => { document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial').style.minHeight = '9000px'; window.__slBoard.render(); }); await page.waitForTimeout(800);
      { const g = await seen(); if (g.tops.length || !g.fit || g.pct !== 18) throw new Error(`after a node grew too tall to fit: ${JSON.stringify(g)}`); }
      await page.evaluate(() => { document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial').style.minHeight = ''; window.__slBoard.render(); }); await page.waitForTimeout(800);
      // a comment card open on the right (as a thread's card is on a board): Fit leaves the nodes clear of it (this board fits beside it above
      // 18%; at 18% a board wider than the room starts on the left, the rest reached by panning)
      // (the side panels shut for it, as earlier steps left them open, then as they were)
      const shut = []; for (const [panel, tg] of [['.sl-cv-nav', '.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)'], ['.sl-cv-props', '.sl-cv-bar .sl-cv-proptg']]) if (await page.locator(`${panel}:not(.shut)`).count() && await page.locator(tg).count()) { await page.locator(tg).click(); shut.push(tg); await page.waitForTimeout(300); }
      await page.evaluate(() => { const c = document.createElement('div'); c.className = 'card smoke-fit'; c.style.cssText = 'position:fixed;top:52px;right:8px;width:260px;height:420px'; document.querySelector('#stardust-host').shadowRoot.append(c); });
      await page.locator('.sl-cv-bar .zoom [data-zoom="fit"]').click(); await page.waitForTimeout(500);
      { const g = await seen(); await page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.querySelector('.smoke-fit')?.remove(); document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial').style.minHeight = ''; }); for (const tg of shut) await page.locator(tg).click(); if (g.out.length || g.under.length || g.pct <= 18) throw new Error(`Fit with a card open: ${JSON.stringify(g)}`); }
      // a block spun off, planned under its name (as a new block, or with no kind, the request saying spin): one node being made under the
      // block it is asked from, named as planned; never a look of this block (a skeleton left once the spun-off block is made)
      for (const kind of ['block', '']) { const tid = `t_spin_${kind || 'none'}`;
        const got = await page.evaluate(([i, k]) => { window.__slBoard.state.asked.set(i, { from: 'block:cards', cls: [], text: 'Spin this block off into a new block called promo-cards: the same cards, for promotions', n: 1, test: true }); window.__slBoard.plan(i, { name: 'promo-cards', title: 'Promo cards', what: 'The same cards, for promotions', ...(k ? { kind: k } : {}) }); window.__slBoard.render(); return new Promise((ok) => { setTimeout(() => { const ns = window.__slBoard.nodes(); window.__slBoard.planEnd(i); ok({ looks: ns.filter((x) => /promo/.test(x.id) && x.kind === 'look').map((x) => x.id), making: ns.filter((x) => x.kind === 'making').map((x) => [x.name, x.parent]) }); }, 300); }); }, [tid, kind]);
        if (got.looks.length || JSON.stringify(got.making) !== JSON.stringify([['Promo cards', 'block:cards']])) throw new Error(`a spin-off planned${kind ? ` as a ${kind}` : ' with no kind'}: ${JSON.stringify(got)}`); }
      await page.goto(`${API}/eds?sl-variants`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await page.waitForFunction(() => (window.__slBoard?.nodes() || []).length >= 1, null, { timeout: 20000 });
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('a page node is as tall as what its page draws: a widget the page fixes to the foot of its window does not hold the node at a taller height it had', async () => {
      const n0 = problems.length; await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE); await page.goto(`${API}/blocks?sl-variants`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction((k) => [...document.querySelectorAll('.sl-pv-frame')].some((x) => x.dataset.key === k && x.querySelector('iframe:last-of-type')?.contentDocument?.querySelector('footer')), SEEDED.short, { timeout: 30000 }); await page.waitForTimeout(3000);
      const got = await page.evaluate(async (k) => { const el = [...document.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === k); const fr = el.querySelector('iframe:last-of-type'); const d = fr.contentDocument; const wait = () => new Promise((r) => { setTimeout(r, 300); });
        const w = d.createElement('div'); w.style.cssText = 'position:fixed;right:16px;bottom:16px;width:40px;height:40px;border-radius:50%;background:#2563eb'; d.body.append(w);
        // the page drawn longer first (its frame measured to it), then shorter, as a changed page drawn after the page it changes
        const tall = d.createElement('div'); tall.style.height = '3000px'; d.querySelector('main').append(tall); el._measure(); await wait(); const grown = parseFloat(fr.style.height);
        tall.remove(); el._measure(); await wait(); el._measure(); await wait(); const after = parseFloat(fr.style.height); w.remove(); return { grown, after }; }, SEEDED.short);
      if (got.grown < 3000 || got.after > 1000) throw new Error(`the node's frame: ${JSON.stringify(got)}`);
      await page.goto(`${API}/eds?sl-variants`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await page.waitForFunction(() => (window.__slBoard?.nodes() || []).length >= 1, null, { timeout: 20000 });
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('a label drawn in a box narrower than its words is seen (a button squeezed into a strip): broken inside a word, or one word a line', async () => {
      const got = await page.evaluate(() => { const h = document.createElement('div'); h.innerHTML = '<a style="display:block;width:22px;overflow-wrap:anywhere;font:16px/1.2 system-ui">Apply</a><a style="display:block;width:56px;font:16px/1.2 system-ui">Explore our routes</a><a style="display:block;width:300px;font:16px/1.2 system-ui">Explore our routes</a><h3 style="width:400px;font:16px/1.2 system-ui">Two words</h3><p style="width:44px;font:16px/1.2 system-ui">From strawberries to supercars, parcels to pianos, we move it</p><p style="width:500px;font:16px/1.2 system-ui">From strawberries to supercars, parcels to pianos, we move it</p>'; document.body.append(h); const r = window.__slLabels(h); h.remove(); return r; });
      if (got.length !== 3 || !/^here: "From strawberries to supercars, parcels …" is drawn nearly one word a line \(\d+ lines for 10 words, in a column 44px wide\)/.test(got[2]) || !/^here: "Apply" is broken inside a word \(\d lines for 1 word, in a box 22px wide\)/.test(got[0]) || !/^here: "Explore our routes" is drawn one word a line \(3 lines for 3 words/.test(got[1])) throw new Error(`labels: ${JSON.stringify(got)}`); });
    await step('Improve this page from the menu (no Variants item): the Usage data panel with what is suggested, beside the page; with nothing to suggest, the Ask bar ready for what to improve', async () => {
      if (await $('.menu').count()) await page.keyboard.press('Escape'); await $('.bar .more').click(); const items = await $('.menu').textContent();
      // every item's words inside the menu, its sub-line wrapped when it is longer than the menu is wide (the menu is as wide as the toolbar)
      { const out = await $('.menu').evaluate((m) => { const r = m.getBoundingClientRect(); return [...m.querySelectorAll('button')].filter((b) => [b, ...b.querySelectorAll('.sub')].some((x) => x.getBoundingClientRect().right > r.right + 0.5 || x.scrollWidth > x.clientWidth + 1)).map((b) => b.textContent); });
        if (out.length) throw new Error(`past the menu's right edge: ${out.join(' | ')}`); }
      if (!/Improve this page/.test(items) || /Variants of this page/.test(items) || /The page's board/.test(items)) throw new Error(`the menu: ${items.slice(0, 200)}`); await $('.menu [data-a="improve"]').click();
      await page.waitForFunction(() => { const r = document.querySelector('#stardust-host')?.shadowRoot; return document.querySelector('.sl-cv-nav:not(.shut) .sl-pg-acts') && r?.querySelector('.xaskbar textarea[placeholder="What would you like better on this page?"]'); }, null, { timeout: 30000 });
      await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, 'improve.png') }); if (await page.locator('.xdef').count()) throw new Error('a card opened over the page');
      await $('.xaskbar textarea').press('Escape');
      await page.waitForTimeout(300); });
    await step('a file given to the variants: evidence by default, content with a click', async () => { const input = page.locator('.sl-pg-know input[type=file]'); await input.waitFor({ state: 'attached', timeout: 15000 });
      await input.setInputFiles({ name: 'survey.txt', mimeType: 'text/plain', buffer: Buffer.from('Q: what was hard?\nA: finding the rates (4 of 30)') });
      await page.waitForFunction(() => document.querySelector('.sl-pg-know .sl-pv-files span:not(.pending) button.as'), null, { timeout: 15000 });
      const as = () => page.evaluate(() => document.querySelector('.sl-pg-know .sl-pv-files button.as')?.textContent); if ((await as()) !== 'evidence') throw new Error(`the chip says ${await as()}`);
      await page.evaluate(() => document.querySelector('.sl-pg-know .sl-pv-files button.as').click()); await page.waitForFunction(() => document.querySelector('.sl-pg-know .sl-pv-files button.as')?.textContent === 'content', null, { timeout: 5000 }); });
    // evidence skills on their own install screen, in the Usage data panel (DESIGNER.md, decided 1 and 2): an address pasted fills in the
    // repository, its commit and its module; Install waits for them, saying why; the skill is listed with what it brings, then removed; back to
    // the usage data, read again. Skills belong to an Edge Delivery site: this page is served here, so its address goes to the server as one's
    await step('evidence skills: added on their own screen in the Usage data panel, listed, removed', async () => {
      const EDS = 'https://main--smoke--owner.aem.page/blocks'; const shot = (k) => page.screenshot({ path: path.join(OUT, `skills-${k}.png`) });
      await page.route(`${API}/api/skills**`, (rt) => rt.continue({ postData: JSON.stringify({ ...JSON.parse(rt.request().postData() || '{}'), url: EDS }) }));
      try {
        if (await page.locator('.sl-cv-nav.shut').count()) { await page.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click(); await page.waitForFunction(() => !document.querySelector('.sl-cv-nav').classList.contains('shut')); }
        const nav = page.locator('.sl-cv-nav'); await nav.locator('.sl-pg-skills .sk-open').waitFor({ timeout: 10000 }); await nav.locator('.sl-pg-skills .sk-open').scrollIntoViewIfNeeded(); await shot('0-panel');
        await nav.locator('.sl-pg-skills .sk-open').click(); await nav.locator('.sl-pg-install:not([hidden]) .sk-add').waitFor({ timeout: 5000 });
        if ((await nav.locator('.hd b').innerText()) !== 'Evidence skills' || !(await nav.locator('.hd .back').isVisible()) || await nav.locator('.ls').isVisible()) throw new Error('the install screen is not in the panel\'s place');
        const go = nav.locator('.sk-go'); if (!(await go.isDisabled()) || (await go.getAttribute('data-tip')) !== 'Fill in the repository, its commit and its module first') throw new Error(`Install before anything is filled: ${await go.getAttribute('data-tip')}`);
        await shot('1-empty');
        await nav.locator('input[name="repo"]').fill('https://github.com/owner/smoke-skills/blob/abcdef1/skills/survey/run.js'); await nav.locator('input[name="repo"]').press('Tab');
        const vals = await nav.locator('.sk-add input').evaluateAll((l) => Object.fromEntries(l.map((i) => [i.name, i.value])));
        if (vals.repo !== 'owner/smoke-skills' || vals.ref !== 'abcdef1' || vals['file-module'] !== 'skills/survey/run.js') throw new Error(`the pasted address filled in ${JSON.stringify(vals)}`);
        await nav.locator('input[name="label"]').fill('Survey reader'); if (await go.isDisabled()) throw new Error('Install stays disabled'); await shot('2-filled');
        await go.click(); await nav.locator('.sk-list li', { hasText: 'Survey reader' }).waitFor({ timeout: 5000 });
        const row = await nav.locator('.sk-list li').first().innerText(); if (!/Evidence · owner\/smoke-skills at abcdef1/.test(row)) throw new Error(`listed as ${row}`);
        if (!/Installed Survey reader/.test(await nav.locator('.sk-msg').innerText())) throw new Error('not said'); if (await nav.locator('input[name="repo"]').inputValue()) throw new Error('the form was not cleared');
        await shot('3-installed');
        await nav.locator('.sk-seg [data-as="audiences"]').click(); const files = await nav.locator('.sk-add input[name^="file-"]').evaluateAll((l) => l.map((i) => i.name));
        if (files.join() !== 'file-client,file-size,file-rules') throw new Error(`an audiences skill asks for ${files}`); await nav.locator('.sk-seg [data-as="evidence"]').click();
        // removing asks once: the first click only turns the icon into the word
        await nav.locator('[data-rm="survey-reader"]').click(); await page.waitForTimeout(300); if (!(await nav.locator('.sk-list li', { hasText: 'Survey reader' }).count()) || (await nav.locator('[data-rm="survey-reader"]').innerText()) !== 'Remove') throw new Error('removed on the first click');
        await nav.locator('[data-rm="survey-reader"]').click(); await nav.locator('.sk-have .muted', { hasText: 'None yet' }).waitFor({ timeout: 5000 });
        await nav.locator('.hd .back').click(); await nav.locator('.ls').waitFor({ timeout: 5000 }); if ((await nav.locator('.hd b').innerText()) !== 'Usage data') throw new Error('not back to the usage data');
        await page.waitForTimeout(1500); for (let i = problems.length - 1; i >= 0; i -= 1) if (/^variants\/data: There is no usage data key/.test(problems[i])) problems.splice(i, 1);
      } finally { await page.unroute(`${API}/api/skills**`); } });
    // a page whose flow is the redesign from a direction: an add-on set up before its comments are loaded is told when they are (ready), once,
    // before the direction card, which still opens after it. Keep this step last: its init script stays on the page for every later load
    // the gate compares like with like: findings keyed by kind and element, never numbers or words; a carousel's track is not a spill, a
    // hidden slide is not covered; an icon on a see-through pill over a picture is not judged, one in its ground's colour is
    await step('the gate: findings keyed by element; carousels, slides and icons over pictures judged as drawn', async () => {
      const got = await page.evaluate(async () => { const at = async (html, fn) => { const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px;border:0';
          fr.srcdoc = `<body style="margin:0">${html}</body>`; document.body.append(fr); await new Promise((ok) => { fr.onload = ok; }); const r = fn(fr.contentDocument); fr.remove(); return r; };
        const track = (n) => `<div id="a" class="carousel" style="overflow:hidden;width:600px"><div class="track" style="display:flex;width:${n * 500}px">${'<div class="slide" style="width:500px;height:40px">s</div>'.repeat(n)}</div></div>`;
        const spill = (w) => `<div id="a"><div class="wrapper" style="width:560px"><div style="width:${w}px;height:20px"></div></div></div>`;
        const slides = '<div id="a"><ul class="slides" style="position:relative;list-style:none;margin:0;padding:0;overflow:hidden;width:600px;height:80px"><li class="slide" style="position:absolute;inset:0;background:#fff"><a href="#">One offer</a></li><li class="slide" aria-hidden="true" style="position:absolute;inset:0;background:#fff;transform:translateX(600px)"><a href="#">Other offer</a></li><li class="slide" style="position:absolute;left:0;top:0;width:600px;height:80px;background:#246;transform:translateX(0)" aria-hidden="true"></li></ul></div>';
        const dot = (pill, icon) => `<style>.dot::before{content:"";display:block;width:8px;height:8px;margin:12px;border-radius:50%;background:${icon}}</style><div id="a" style="position:relative;width:600px;height:200px"><img alt="" style="position:absolute;inset:0;width:600px;height:200px;background:#333" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><button class="dot" aria-label="Slide 2" style="position:absolute;left:20px;top:150px;width:32px;height:32px;border:0;border-radius:16px;background:${pill}"></button></div>`;
        const flat = '<style>.next::after{content:"";display:block;width:10px;height:10px;margin:11px;background:#fff}</style><div id="a" style="background:#fff;padding:20px"><button class="next" aria-label="Next" style="width:32px;height:32px;border:0;background:#fff"></button></div>';
        const f = (d) => window.__slPvGateFound(d.getElementById('a'));
        // a card's own clear link stretched over it (the whole-card remedy) is no cover; one with a ground, or laid over the whole block, is
        const card = (cover, outside = false) => `<div id="a" style="position:relative;width:560px;padding:10px"><ul style="list-style:none;margin:0;padding:0;display:flex;gap:20px"><li style="position:relative;width:240px;height:120px"><div class="body"><p style="margin:0">The card's words here</p><p style="margin:0"><a href="/x">Read more</a></p></div>${outside ? '' : `<a class="cover" href="/x" aria-label="Open" style="position:absolute;inset:0;${cover}"></a>`}</li><li style="position:relative;width:240px"><p style="margin:0">Another card</p></li></ul>${outside ? `<a class="over" href="/y" style="position:absolute;inset:0;${cover}"></a>` : ''}</div>`;
        const covers = (d) => window.__slPvCovered(d.getElementById('a'));
        const own = await at(card(''), covers), opaque = await at(card('background:#fff'), covers), over = await at(card('', true), covers);
        return { own, opaque, over, six: await at(track(6), f), four: await at(track(4), f), wideA: await at(spill(700), f), wideB: await at(spill(900), f), slides: await at(slides, f),
          dot: await at(dot('rgba(255,255,255,.4)', '#fff'), (d) => window.__slPieceFindings2(d.getElementById('a'))), lost: await at(flat, (d) => window.__slPieceFindings2(d.getElementById('a'))) }; });
      if (got.own.length) throw new Error(`a card's own clear link over it found as a cover: ${JSON.stringify(got.own)}`);
      if (!got.opaque.length || !got.over.length) throw new Error(`a real cover not found (a ground, or a link over the whole block): ${JSON.stringify([got.opaque, got.over])}`);
      if (got.six.length || got.four.length) throw new Error(`a carousel's track found as a spill: ${JSON.stringify([got.six, got.four])}`);
      const key = (x) => x.map((l) => l.split(' | ')[0]); if (!got.wideA.length || key(got.wideA).join() !== key(got.wideB).join()) throw new Error(`a spill past the page's edge, keyed: ${JSON.stringify([got.wideA, got.wideB])}`);
      if (got.slides.some((l) => /^covered/.test(l))) throw new Error(`a hidden slide found covering one shown: ${JSON.stringify(got.slides)}`);
      if (got.dot.some((l) => /cannot be seen/.test(l))) throw new Error(`a slideshow's dot over its picture judged lost: ${JSON.stringify(got.dot)}`);
      if (!got.lost.some((l) => /cannot be seen/.test(l))) throw new Error(`an icon in its ground's colour not found: ${JSON.stringify(got.lost)}`);
      // pictures are given their time: one 3 s late loads, one with a broken address is broken (only that one counts), a lazy one off screen is left alone
      const pics = await page.evaluate(async (api) => { const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;border:0';
        fr.srcdoc = `<body style="margin:0"><main><div><img src="${api}/late.gif?${Date.now()}"><img src="${api}/missing-${Date.now()}.gif"><img loading="lazy" style="margin-top:6000px" src="${api}/late.gif?lazy"></div></main></body>`; document.body.append(fr); await new Promise((ok) => { fr.onload = ok; });
        const r = await window.__slPvPicsSettled(fr.contentDocument.querySelector('main')); fr.remove(); return r; }, API);
      if (pics.join() !== 'loaded,broken,waiting') throw new Error(`pictures after the wait: ${pics.join()}`);
      // a draft's picture written relative (./media_…) is drawn in the delivery shape too
      const rel = await page.evaluate(() => { const m = new DOMParser().parseFromString('<main><div><p><img src="./media_0a1b2c.jpg" alt="a"></p></div><div><p><img src="media_0d0e0f.png" alt="b"></p></div></main>', 'text/html').querySelector('main');
        window.__slPvDelivered(m); return [...m.querySelectorAll('picture > img')].map((i) => i.getAttribute('src')); });
      if (rel.length !== 2 || !rel[0].startsWith('/media_0a1b2c.jpg?width=750') || !rel[1].startsWith('/media_0d0e0f.png?width=750')) throw new Error(`relative pictures drawn as ${JSON.stringify(rel)}`); });
    await step('a thin page: no audience large and certain enough is said, the few listed as few; a brief\'s clicks are only readable ones', async () => {
      const brief = await page.evaluate(() => window.__slPvBrief({ source: { domain: 'www.example.com', path: '/sg' }, facts: { sampled: 100, views: 1000 }, skill: { id: 'cohorts' },
        audiences: [{ id: 'first', label: 'First visit on a phone', share: 0.6, lowSample: true, topClicks: [{ label: '#ensAcceptAll', share: 0.3 }, { label: 'Find a station', share: 0.2 }] }, { id: 'none', label: 'Everyone else', share: 0.4 }] }));
      if (!/^Too few visits to size audiences here \(100 sampled in 30 days\)/.test(brief || '') || !/First visit on a phone \(few\)/.test(brief) || /ensAcceptAll/.test(brief) || !/Find a station/.test(brief)) throw new Error(`the brief on a thin page: ${brief}`); });
    // The pill's single keys (FEEDBACK F22; DESIGN.md, Tooltips): each does what its button does; none while a field has the focus, a
    // modifier is held or Stardust is closed; a key Stardust takes does not reach the page's own listeners
    await step('the pill\'s keys: Select V, Comments C, The board B, Usage data D, Close Esc; not in a field, not with a modifier, not when closed; the page keeps its own keys then', async () => {
      const open = async (url) => { await page.goto(url); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await $('.bar').waitFor({ timeout: 15000 });
        await page.evaluate(() => { window.__pageKeys = []; for (const t of ['keydown', 'keypress', 'keyup']) document.addEventListener(t, (e) => window.__pageKeys.push(`${t}:${e.key}`)); if (!document.getElementById('site-field')) { const i = document.createElement('input'); i.id = 'site-field'; i.style.cssText = 'position:fixed;left:8px;top:8px;z-index:5'; document.body.append(i); const d = document.createElement('div'); d.id = 'site-edit'; d.contentEditable = 'true'; d.style.cssText = 'position:fixed;left:8px;top:40px;width:80px;height:20px;z-index:5'; document.body.append(d); } }); };
      const on = (q) => $(q).evaluate((b) => b.classList.contains('on')); const pageKeys = () => page.evaluate(() => { const k = window.__pageKeys.join(' '); window.__pageKeys = []; return k; }); const blur = () => page.evaluate(() => document.activeElement?.blur());
      const shown = () => page.evaluate(() => getComputedStyle(document.getElementById('stardust-host')).display !== 'none');
      await open(`${API}/blocks`); await blur();
      // the tooltips carry the keys, a name and its key an em space apart
      const tips = await page.evaluate(() => Object.fromEntries(['ask', 'sel', 'cmt', 'op', 'x'].map((c) => { const b = document.querySelector('#stardust-host').shadowRoot.querySelector(`.bar .${c}`); return [c, `${b.dataset.tip} ${b.dataset.key}`]; })));
      if (JSON.stringify(tips) !== JSON.stringify({ ask: 'Ask ⌘K', sel: 'Select V', cmt: 'Comments C', op: 'Usage data D', x: 'Close Stardust Esc' })) throw new Error(`the keys on the pill's buttons: ${JSON.stringify(tips)}`);
      const tip = async (q) => { await $(q).hover(); await page.waitForTimeout(500); const t = await $('.bartip.on').textContent().catch(() => ''); const r = await $('.bartip.on').boundingBox().catch(() => null); const b = await $(q).boundingBox(); return { t, above: !!r && r.y + r.height <= b.y + 1 && Math.abs(r.x + r.width / 2 - (b.x + b.width / 2)) < 3 }; };
      const st = await tip('.bar .sel'); await page.screenshot({ path: path.join(OUT, 'keys-tooltip.png') }); const xt = await tip('.bar .x'); await page.mouse.move(5, 300); await page.waitForTimeout(150);
      if (st.t !== 'Select\u2003V' || !st.above || xt.t !== 'Close Stardust\u2003Esc' || !xt.above || await $('.bartip.on').count()) throw new Error(`the tooltips: ${JSON.stringify([st, xt])}`);
      // V and C: what their buttons do, on and off; the page hears nothing of them
      for (const [key, q, name] of [['v', '.bar .sel', 'Select'], ['c', '.bar .cmt', 'Comments']]) { const was = await on(q); await page.keyboard.press(key); if ((await on(q)) === was) throw new Error(`${key.toUpperCase()} did not switch ${name}`); await page.keyboard.press(key); if ((await on(q)) !== was) throw new Error(`${key.toUpperCase()} did not switch ${name} back`); }
      const sel0 = await on('.bar .sel'), cmt0 = await on('.bar .cmt');
      let heard = await pageKeys(); if (heard) throw new Error(`the page heard keys Stardust took: ${heard}`);
      // a modifier held: not Stardust's; the page hears it
      for (const combo of ['Shift+v', 'Alt+c', 'Control+d']) await page.keyboard.press(combo); if ((await on('.bar .sel')) !== sel0 || (await on('.bar .cmt')) !== cmt0 || !/keydown:v .*keydown:c .*keydown:d/.test(heard = await pageKeys())) throw new Error(`a key with a modifier was taken: ${heard}`);
      // a field of the site's, something editable of the site's, Stardust's own Ask bar: the keys are typed there
      await page.focus('#site-field'); await page.keyboard.type('vcbd'); await page.focus('#site-edit'); await page.keyboard.type('vd');
      const typed = await page.evaluate(() => [document.getElementById('site-field').value, document.getElementById('site-edit').textContent]); if (typed.join('|') !== 'vcbd|vd' || (await on('.bar .sel')) !== sel0 || (await on('.bar .cmt')) !== cmt0 || /sl-variants/.test(page.url())) throw new Error(`typing in the site's fields: ${typed.join('|')}`);
      await blur(); await pageKeys(); await $('.bar .ask').click(); await $('.xaskbar textarea').waitFor(); await page.keyboard.type('vcd'); if ((await $('.xaskbar textarea').inputValue()) !== 'vcd' || (await on('.bar .sel')) !== sel0) throw new Error('typing in the Ask bar set a key off');
      // Esc: the nearest thing first (the Ask bar, then a menu), and only then Stardust itself
      await page.keyboard.press('Escape'); if (await $('.xaskbar').count() || !(await shown())) throw new Error('Esc in the Ask bar did not close just the Ask bar'); await blur();
      await $('.bar .more').click(); await $('.menu').waitFor(); const menu = await $('.menu').textContent(); if (!/The page's board.*· B/.test(menu)) throw new Error(`the menu does not say the board's key: ${menu.slice(0, 200)}`);
      await page.keyboard.press('v'); if ((await on('.bar .sel')) !== sel0) throw new Error('a key acted behind an open menu'); await page.keyboard.press('Escape'); if (await $('.menu').count() || !(await shown())) throw new Error('Esc with the menu open did not close just the menu');
      await pageKeys(); await page.keyboard.press('Escape'); if (await shown()) throw new Error('Esc with nothing open did not close Stardust');
      // closed: Stardust takes no key, the page has them all
      await page.keyboard.press('v'); await page.keyboard.press('d'); heard = await pageKeys(); if (!/keydown:v keypress:v keyup:v keydown:d keypress:d keyup:d/.test(heard) || /sl-variants/.test(page.url())) throw new Error(`closed, the page did not get its keys: ${heard}`);
      // D from the page: the page's board with its Usage data panel; D there closes and opens the panel; B goes back to the page, and to the board again
      await open(`${API}/blocks`); await blur(); await page.keyboard.press('d'); await page.waitForURL(/sl-variants/, { timeout: 15000 }); await open(page.url()); await page.locator('.sl-cv-nav').waitFor({ timeout: 20000 }); await blur();
      const panel = () => page.evaluate(() => !document.querySelector('.sl-cv-nav').classList.contains('shut')); const was = await panel(); await page.keyboard.press('d'); await page.waitForTimeout(300); const then = await panel(); await page.keyboard.press('d'); await page.waitForTimeout(300);
      if (was === then || (await panel()) !== was) throw new Error(`D on the page's board: ${was} → ${then} → ${await panel()}`); if (!(await panel())) { await page.keyboard.press('d'); await page.waitForTimeout(300); } await page.screenshot({ path: path.join(OUT, 'keys-usage-panel.png') });
      await page.keyboard.press('b'); await page.waitForURL((u) => !/sl-variants/.test(u.href), { timeout: 15000 }); await open(page.url()); await blur(); await page.keyboard.press('b'); await page.waitForURL(/sl-variants/, { timeout: 15000 });
      // (the board reads the page's usage data, and this page has no key: said by the board, not a failure here)
      await page.waitForTimeout(1500); for (let i = problems.length - 1; i >= 0; i -= 1) if (/^variants\/data: There is no usage data key/.test(problems[i])) problems.splice(i, 1); });
    await step('a direct-flow page: ready() once its comments are loaded, then the direction card', async () => { const url = `${API}/demo?direct`;
      const space = await page.evaluate(() => localStorage.getItem('sl:space')); // the comment is made in the space this browser reads
      const made = await page.request.post(`${API}/api/threads`, { data: { url, space, selector: '.hero h1', label: 'Heading', text: 'A comment from before' } }); if (!made.ok()) throw new Error(`the comment was not made (${made.status()})`);
      await page.addInitScript(() => { window.__slReady = []; (window.__slAddons = window.__slAddons || []).push({ name: 'smoke-ready', setup: (kit) => ({ ready: () => window.__slReady.push([kit.state.threads.length, !!kit.$('.startwrap .dir')]) }) }); });
      await page.goto(url); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await $('.startwrap .dir').waitFor({ timeout: 15000 });
      const told = await page.evaluate(() => window.__slReady); if (JSON.stringify(told) !== '[[1,false]]') throw new Error(`the add-on was told ${JSON.stringify(told)}, not once with the one comment and before the direction card`); });
    // (a card of the toolbar in a low window, at 700 by 380 and at 900 by 500: taller than the room above the toolbar and than the room under it)
    await step('a low window: a card that fits neither above nor below the toolbar stands at the top of the window, whole in it', async () => {
      await page.addInitScript(() => { (window.__slAddons = window.__slAddons || []).push({ name: 'smoke-kit', setup: (kit) => { window.__slSmokeKit = kit; return {}; } }); });
      for (const [w, h, tall] of [[700, 380, 290], [900, 500, 400]]) { await page.setViewportSize({ width: w, height: h }); await page.goto(`${API}/demo`); await page.addScriptTag({ url: `${API}/capture.js` }); await page.addScriptTag({ url: `${API}/overlay.js` }); await $('.bar').waitFor({ timeout: 15000 }); await page.waitForFunction(() => !!window.__slSmokeKit, null, { timeout: 15000 });
        const at = await page.evaluate((t) => { const k = window.__slSmokeKit; k.startCard(`<div style="height:${t}px">A tall card</div>`); const r = k.$('.startwrap .start').getBoundingClientRect(); const b = k.$('.bar').getBoundingClientRect(); return { card: [Math.round(r.top), Math.round(r.bottom)], bar: [Math.round(b.top), Math.round(b.bottom)], window: innerHeight }; }, tall);
        if (at.card[1] - at.card[0] + 18 <= at.bar[0] || at.card[1] - at.card[0] + 10 <= at.window - at.bar[1]) throw new Error(`at ${w} by ${h} the card has room beside the toolbar, so this step shows nothing: ${JSON.stringify(at)}`);
        if (at.card[0] < 0 || at.card[1] > at.window) throw new Error(`at ${w} by ${h} the card is not whole in the window: ${JSON.stringify(at)}`); }
      await page.setViewportSize({ width: 1440, height: 900 }); });
  } catch (e) { if (steps.every((s) => s.ok)) steps.push({ label: 'nothing fails between the steps', ok: false, ms: 0, error: String(e?.message || e).split('\n')[0] }); } // (a step that fails has said so itself)
  if (problems.length && steps.every((s) => s.ok)) steps.push({ label: 'no errors after the last step', ok: false, error: problems.join('; ') });
  await ctx.close();
}

// The extension, built as a person loads it: its background (a module service worker) loads the server's plain-JavaScript modules
// (packages/server/src/shared.mjs, copied into its shared/ by build.mjs), and they answer there as they do here in Node. Chrome's own check
// that the code both paths run loads in the extension: an import it cannot load stops the whole service worker.
const SHARED_PROBE = (S) => ({ modules: Object.keys(S).sort().map((k) => `${k}:${Object.keys(S[k]).length}`),
  sections: S.newpage.topDivs('<div><h1>A</h1></div><div><div class="cards"><div><div>x</div></div></div></div>').length,
  usage: S.usage.usageOf(['<div><div class="cards"><div><div>x</div></div></div></div>']), script: S.checks.scriptFindings('eval("x")'),
  css: S.scope.scopeCss('h1 { color: red; }', 'hero'), tokens: S.designPack.tokensOf({ color: { ink: { $value: '#000' } } }), optel: typeof S.optel.loadBundles });
// A site of its own for the extension's named operations (packages/extension/ops.js), on this machine: a page and its .plain.html pages,
// a skill's module (as the skills' CDN would serve it), and a day of Optel bundles that answer only to the right key. The extension is built
// with --test-sources pointing at it (its sandbox's policy lets this origin in, as it lets the CDN in).
const KEY = 'smoke-optel-key-0123456789abcdef'; const LEAK = { hits: 0 }; const NOW = new Date().toISOString(); // (a made-up key) gitleaks:allow
const BUNDLE = (path, clicks, ua = 'desktop:mac') => ({ id: Math.random().toString(36).slice(2), url: `https://www.example.com${path}`, time: NOW, timeSlot: NOW, userAgent: ua, weight: 100, events: [{ checkpoint: 'enter' }, ...clicks.map(([source, target = '']) => ({ checkpoint: 'click', source, target }))] });
const BUNDLES = [...Array(12)].map(() => BUNDLE('/', [['.cards .cards-card-image img'], ['.cards a', 'https://www.example.com/a']])).concat([BUNDLE('/elsewhere', [['.cards .cards-card-image img']])]);
const PAGE_BUNDLES = [...Array(9)].map(() => BUNDLE('/page', [['.cards a', 'https://www.example.com/a']])).concat([...Array(3)].map(() => BUNDLE('/page', [], 'mobile:ios')));
// (two files: the module and one it imports from its own repository, as a skill's files do)
const SKILL_MOD = (origin) => `import { said } from './lib/said.js';
export async function run({ page, optel, progress }) { const { bundles } = await optel.loadBundles({ last: '1d', granularity: 'hour' }); progress('read');
  let net = 'blocked'; try { await fetch('${origin}/leak'); net = 'open'; } catch {}
  return { findings: [{ id: 'f_smoke001', kind: 'traffic', says: said(optel.weightOf(bundles), page.path, net), strength: 'measured', numbers: [{ name: 'views', value: optel.weightOf(bundles), of: 'the page', sampled: bundles.length }] }] }; }`;
const SKILL_LIB = "export const said = (views, path, net) => views + ' views of ' + path + ', network ' + net;\n";
const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const SITE_PAGES = { '/index': '<div><div class="cards"><div><div><picture><img src="./media_1234abcd.jpg" width="900" alt="Spring"></picture></div><div><h3>Spring offers for everyone</h3><a href="/a">Go</a></div></div></div></div>',
  '/a': '<div><div class="hero dark"><div><div><h1>A</h1></div></div></div></div>' };
function fixtures() { return new Promise((ok) => { const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); const send = (code, type, body) => { r.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*' }); r.end(body); };
  if (u.pathname === '/leak') { LEAK.hits += 1; return send(200, 'text/plain', 'x'); }
  if (u.pathname === '/page') return send(200, 'text/html', '<!doctype html><title>p</title><main><div class="cards"><div class="cards-card-image"><img alt="Spring offers" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></div><a href="/a">Go</a></div></main>');
  if (u.pathname === '/query-index.json') return send(200, 'application/json', JSON.stringify({ data: [{ path: '/' }, { path: '/a' }] }));
  const plain = /^(.*)\.plain\.html$/.exec(u.pathname); if (plain && SITE_PAGES[plain[1]]) return send(200, 'text/html', SITE_PAGES[plain[1]]);
  if (u.pathname === '/gh/owner/smoke-skills@abcdef1/run.js') return send(200, 'text/javascript', SKILL_MOD(`http://${q.headers.host}`));
  if (u.pathname === '/gh/owner/smoke-skills@abcdef1/lib/said.js') return send(200, 'text/javascript', SKILL_LIB);
  // (this machine's own pages, read by day: the page's usage data for the data view and Fix the page)
  if (u.pathname.startsWith('/bundles/127.0.0.1/')) { if (u.searchParams.get('domainkey') !== KEY) return send(403, 'text/plain', ''); return send(200, 'application/json', JSON.stringify({ rumBundles: u.pathname.endsWith(NOW.slice(0, 10).replace(/-/g, '/')) ? PAGE_BUNDLES : [] })); }
  if (u.pathname.startsWith('/bundles/www.example.com/')) { if (u.searchParams.get('domainkey') !== KEY) return send(403, 'text/plain', ''); return send(200, 'application/json', JSON.stringify({ rumBundles: u.pathname.endsWith(`/${NOW.slice(11, 13)}`) && u.pathname.includes(NOW.slice(0, 10).replace(/-/g, '/')) ? BUNDLES : [] })); }
  send(404, 'text/plain', ''); }); srv.listen(0, '127.0.0.1', () => ok({ srv, origin: `http://127.0.0.1:${own(srv.address().port)}` })); }); }
// (a step that puts the bridge into a page itself says first that the start is the background's own, as the background does when it
// starts the overlay on a tab without a mark: the bridge asks before it passes anything, and is answered by that: gate.js starting)
const OPS = {
  // a skill in the sandbox (an offscreen document's sandboxed frame, a Worker in it): its reads through the background, which adds the key
  // (its files are fetched by the background and run only with the digests recorded at install: here, of the files the stand-in serves)
  async skill({ sw, fx }) { const acc = { domain: 'www.example.com', path: '/', key: KEY }; const digests = { 'run.js': sha256(SKILL_MOD(fx.origin)), 'lib/said.js': sha256(SKILL_LIB) };
    const run = (d) => sw.evaluate(async ([acc, d]) => { const sk = { id: 'smoke', kind: 'browser-module', slot: 'evidence', repo: 'owner/smoke-skills', ref: 'abcdef1', label: 'Smoke', files: { module: 'run.js' }, ...(d ? { digests: d } : {}) }; const p = [];
      const r = await stardustOps.runSkill(sk, acc, (t) => p.push(t)); return { r, p, checked: r.result ? stardustShared.skills.evidenceOf(r.result, sk) : null }; }, [acc, d]);
    // a file that is not the one installed (its digest differs), or a skill with no digests: not run, and it says which file and why
    const tampered = await run({ ...digests, 'lib/said.js': sha256('export const said = () => "something else";') }); if (tampered.r?.result || !/lib\/said\.js is not the file that was installed/.test(tampered.r?.error || '')) throw new Error(`a changed file was not refused: ${JSON.stringify(tampered.r).slice(0, 200)}`);
    const bare = await run(null); if (bare.r?.result || !/installed before its files were checked/.test(bare.r?.error || '')) throw new Error(`a skill without digests ran: ${JSON.stringify(bare.r).slice(0, 200)}`);
    const csp = await sw.evaluate(() => chrome.runtime.getManifest().content_security_policy.sandbox); if (/https?:/.test(csp)) throw new Error(`the sandbox's policy lets an address in: ${csp}`);
    const r = await run(digests);
    if (!r.r?.result) throw new Error(`the skill did not run: ${JSON.stringify(r.r).slice(0, 200)}`);
    if (r.checked.findings[0]?.says !== '1200 views of /, network blocked') throw new Error(`unexpected: ${JSON.stringify(r.checked).slice(0, 200)}`);
    if (r.checked.findings[0].source.id !== 'smoke@abcdef1' || r.p[0] !== 'read' || LEAK.hits) throw new Error(`source, progress or network wrong: ${JSON.stringify(r).slice(0, 200)} (leaks ${LEAK.hits})`);
    if (await sw.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length)) throw new Error('the offscreen document stayed open'); },
  // friction read in the background, named from the page in the tab; the key never in the page
  async friction({ sw, ctx, fx }) { const page = await ctx.newPage(); await page.goto(`${fx.origin}/page`);
    const r = await sw.evaluate(async ([url, key]) => { const [tab] = await chrome.tabs.query({ url }); return stardustOps.frictionRead({ domain: 'www.example.com', path: '/', key }, null, tab); }, [`${fx.origin}/page`, KEY]);
    const f = r.findings?.find((x) => x.where?.selector === '.cards .cards-card-image img'); if (!f) throw new Error(`no friction found: ${JSON.stringify(r).slice(0, 200)}`);
    if (!/"Spring offers" \(the picture in the cards block\)/.test(f.says) || f.numbers[0].sampled < 8) throw new Error(`not named for people: ${f.says}`);
    if ((await page.content()).includes(KEY)) throw new Error('the key reached the page'); await page.close(); },
  // through the bridge, as the overlay asks: the site's map crawled in the tab; the Optel key and another site refused
  async bridge({ sw, ctx, fx }) { const page = await ctx.newPage(); await page.goto(`${fx.origin}/page`);
    await sw.evaluate(async (url) => { const [tab] = await chrome.tabs.query({ url }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, `${fx.origin}/page`);
    const ask = (msg) => page.evaluate((m) => new Promise((ok) => { const id = `t${Math.random()}`; addEventListener('message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); postMessage({ __sl: 'req', id, ...m }, '*'); }), msg);
    const crawl = await ask({ op: { name: 'crawl', url: `${fx.origin}/page` } }); if (crawl.result?.record?.pages !== 2 || !crawl.result.record.usage.cards) throw new Error(`the crawl: ${JSON.stringify(crawl).slice(0, 200)}`);
    if (crawl.result.record.content[0].items[0]?.title !== 'Spring offers for everyone') throw new Error('the crawl\'s content');
    const other = await ask({ op: { name: 'crawl', url: 'https://www.example.org/' } }); if (!/own site/.test(other.error || '')) throw new Error(`another site was not refused: ${JSON.stringify(other).slice(0, 120)}`);
    const key = await ask({ url: `${API}/api/optel/access`, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } }); if (!/extension's own/.test(key.error || '')) throw new Error(`optel/access was forwarded for the page: ${JSON.stringify(key).slice(0, 120)}`);
    // a key shared with a site is the extension's to send (from its own page), never the page's
    const share = await ask({ url: `${API}/api/optel/key`, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${fx.origin}/page`, domain: '127.0.0.1', key: KEY }) } }); if (!/extension's own/.test(share.error || '')) throw new Error(`optel/key was forwarded for the page: ${JSON.stringify(share).slice(0, 120)}`);
    // a write asked by the page: here (no Edge Delivery site, no card in this build) the server's path; one with a made-up grant refused
    const w = await ask({ op: { name: 'confirmWrites', url: `${fx.origin}/page`, plan: { kind: 'drafts', docs: ['/page/variants/set-a/x'], preview: [] } } }); if (w.result?.code !== 'no_site') throw new Error(`a write was not sent to the server's path: ${JSON.stringify(w).slice(0, 160)}`);
    const d = await ask({ op: { name: 'writeDocument', url: `${fx.origin}/page`, grant: 'made-up', path: '/page/variants/set-a/x', html: '<body><header></header><main></main><footer></footer></body>' } }); if (d.result?.code !== 'not_confirmed') throw new Error(`an unconfirmed write was not refused: ${JSON.stringify(d).slice(0, 160)}`);
    await page.close(); },
  // the page's usage data read in the background with the key this browser keeps (chrome.storage.local: the server gives none): the data
  // view for the board's Usage data panel, which the server checks and keeps with its findings, and the read behind Fix the page; the key
  // never in the page. With no key here and a copy on the server, the read is left to the server
  async usage({ sw, ctx, fx }) { await writeFile(path.join(api.state, 'optelkey_127.0.0.1.json'), JSON.stringify({ key: KEY }));
    const page = await ctx.newPage(); const url = `${fx.origin}/page`; await page.goto(url);
    await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, url);
    const ask = (msg) => page.evaluate((m) => new Promise((ok) => { const id = `t${Math.random()}`; const evs = []; addEventListener('message', (e) => { if (e.data?.__sl !== 'res' || e.data.id !== id) return; if (e.data.ev) evs.push(JSON.parse(e.data.ev).type); if (e.data.done) ok({ ...e.data, evs }); }); postMessage({ __sl: 'req', id, ...m }, '*'); }), msg);
    const acc = await sw.evaluate((u) => stardustOps.access(u), url); if (acc.key || !acc.server) throw new Error(`the server's copy was handed to the browser, or not said: ${JSON.stringify(acc).replace(KEY, '<the key>').slice(0, 160)}`);
    const left = await ask({ op: { name: 'data', url, blocks: ['cards'] } }); if (left.result?.error !== 'the server reads') throw new Error(`with no key here the read was not left to the server: ${JSON.stringify(left).slice(0, 160)}`);
    const st0 = await ask({ op: { name: 'keyState', url } }); if (st0.result?.local !== false || st0.result?.shared !== true) throw new Error(`the key's state: ${JSON.stringify(st0.result)}`);
    await sw.evaluate((k) => chrome.storage.local.set({ optelKeys: { '127.0.0.1': { key: k, at: new Date().toISOString() } } }), KEY);
    const st1 = await ask({ op: { name: 'keyState', url } }); if (st1.result?.local !== true || JSON.stringify(st1).includes(KEY)) throw new Error(`the key's state with a key here: ${JSON.stringify(st1.result)}`);
    const d = await ask({ op: { name: 'data', url, blocks: ['cards'] } }); const data = d.result?.data;
    if (data?.facts?.views !== 1200 || data.facts.sampled !== 12 || !data.sections.some((x) => x.block === 'cards') || !d.evs.includes('progress')) throw new Error(`the data view: ${JSON.stringify(d).slice(0, 240)}`);
    const kept = await fetch(`${API}/api/variants/data/keep`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, data }) }).then((r) => r.json());
    if (kept.data?.source?.domain !== '127.0.0.1' || !(kept.findings > 0)) throw new Error(`not kept: ${JSON.stringify(kept).slice(0, 200)}`);
    // (with the page's own blocks, as the overlay lists them: what was clicked is placed on them by the link it went to, whatever the classes
    // of the page the visits were recorded on; friction is read from the same read)
    const own = { blocks: [{ block: 'offers', text: 'Spring offers', selector: 'main > .offers', links: [{ to: `${fx.origin}/a`, text: 'Go' }] }] };
    const pl = await ask({ op: { name: 'data', url, blocks: [], page: own } }); const sec = pl.result?.data?.sections || [];
    if (sec.length !== 1 || sec[0].block !== 'offers' || sec[0].text !== 'Spring offers' || sec[0].saw !== null || !(sec[0].clicked > 0.7)) throw new Error(`the data view on the page's own blocks: ${JSON.stringify(pl.result).slice(0, 300)}`);
    const fr = await ask({ op: { name: 'friction', url, page: own } }); if (!Array.isArray(fr.result?.findings) || fr.result.sampled !== 12) throw new Error(`friction from the page's one read: ${JSON.stringify(fr.result).slice(0, 200)}`);
    const p = await ask({ op: { name: 'pack', url } }); if (p.result?.pack?.total !== 12 || p.result.pack.byDevice.mobile.bundles !== 3 || !p.evs.includes('cached')) throw new Error(`Fix the page's read: ${JSON.stringify(p).slice(0, 200)}`);
    if ((await page.content()).includes(KEY) || JSON.stringify([d, p]).includes(KEY)) throw new Error('the key reached the page'); await page.close(); },
  // Looking at a draft without the tab (see.js): the page framed in the extension's offscreen document at each width, the draft drawn on
  // it there and checked as the gate checks, the page pictured by the browser; the tab neither scrolled nor joined by another. A site that
  // refuses frames is let into those frames alone; another site's page is not looked at for this one
  async see({ sw, ctx }) { const page = await ctx.newPage(); const url = `${API}/blocks`; await page.setViewportSize({ width: 900, height: 300 }); await page.goto(url); await page.evaluate(() => scrollTo(0, 120));
    await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, url);
    const ask = (msg) => page.evaluate((m) => new Promise((ok) => { const id = `t${Math.random()}`; const evs = []; addEventListener('message', (e) => { if (e.data?.__sl !== 'res' || e.data.id !== id) return; if (e.data.ev) evs.push(JSON.parse(e.data.ev).text); if (e.data.done) ok({ ...e.data, evs }); }); postMessage({ __sl: 'req', id, ...m }, '*'); }), msg);
    const before = { tabs: ctx.pages().length, y: await page.evaluate(() => scrollY) };
    // a draft whose second section spills sideways: the gate's finding, at both widths, and the page's own first section left alone
    const html = '<body><main><div><h2>A teaser, said otherwise</h2><p>Its words.</p></div><div><div style="width:3000px;height:20px">A row far too wide for its page</div></div></main></body>';
    const r = (await ask({ op: { name: 'see', url, job: { gate: true, review: { pieces: 12, total: 18, each: 4 }, original: { pictures: 3 }, made: { looks: [], blocks: [] }, base: null, drafts: [{ slug: 'wide', html, from: [0, null], looks: [], blocks: [] }] } } })).result || {};
    if (r.via !== 'hidden frames') throw new Error(`not seen in hidden frames: ${JSON.stringify(r).slice(0, 200)}`);
    for (const dev of ['desktop', 'phone']) { const g = r.gate?.[dev]?.wide; if (!g || g.undrawn || g.sections.join() !== '1' || !/section 2 on a (desktop|phone): .*spills \d+px out sideways/.test(g.why[0] || '')) throw new Error(`the gate on a ${dev}: ${JSON.stringify(g).slice(0, 200)}`); }
    const jpeg = (d) => typeof d === 'string' && d.startsWith('/9j/') && d.length > 2000; const pics = [...(r.original || []), ...(r.review?.pages?.[0]?.pictures || [])];
    if (!r.original?.length || !r.review?.pages?.[0]?.pictures.length || !pics.every((x) => jpeg(x.data) && x.part)) throw new Error(`the pictures: ${JSON.stringify(pics.map((x) => [x.part, String(x.data).length]))}`);
    await mkdir(OUT, { recursive: true }); await writeFile(path.join(OUT, 'see-original.jpg'), Buffer.from(r.original[0].data, 'base64')); await writeFile(path.join(OUT, 'see-draft.jpg'), Buffer.from(r.review.pages[0].pictures[0].data, 'base64'));
    // a block whose script (then whose stylesheet) the site's host refuses once: the page it leaves without them is not looked at as it is,
    // it is asked for again (FEEDBACK F45), and the draft is then checked whole
    for (const kind of ['js', 'css']) { await fetch(`${API}/eds-site/refuse?${kind}=1`); const eds = `${API}/eds`;
      const dhtml = '<body><main><div><div class="cards"><div><div><h3>One</h3><p>The first card.</p></div></div><div><div><h3>Two</h3><p>The second card.</p></div></div></div></div><div><div class="hero"><div><div><h1>An opening</h1></div></div></div></div></main></body>';
      const r3 = await sw.evaluate(([u, h]) => stardustOps.see({ url: u, job: { gate: true, made: { looks: [], blocks: [] }, base: null, drafts: [{ slug: 'cards-first', html: h, draft: true, from: [1, 0], looks: [], blocks: [] }] } }, null, { id: 1, url: u }), [eds, dhtml]);
      const left3 = await (await fetch(`${API}/eds-site/refuse?peek=1`)).json(); await fetch(`${API}/eds-site/refuse`);
      if (r3.via !== 'hidden frames' || !(r3.again >= 1) || left3[kind] !== 0 || ['desktop', 'phone'].some((dev) => !r3.gate?.[dev]?.['cards-first'] || r3.gate[dev]['cards-first'].undrawn || r3.gate[dev]['cards-first'].sections.length)) throw new Error(`a block's ${kind} refused once, in hidden frames: ${JSON.stringify(r3).slice(0, 300)} ${JSON.stringify(left3)}`); }
    // a revision of a block checked on a page that uses it (FEEDBACK F46): its instances measured before it is put on and after, and only
    // what it brought is said: here a grid of 24 columns, in which each card's heading is broken inside a word
    { const eds = `${API}/eds`; const rv = await sw.evaluate((u) => stardustOps.see({ url: u, job: { block: { name: 'cards', pages: [{ url: u, label: 'Edge' }], looks: [], revisions: [{ css: '.cards{grid-template-columns:repeat(24,1fr)}.cards>div{padding:0}.cards h3{overflow-wrap:anywhere;margin:0}' }], js: '' }, made: { looks: [], blocks: [] }, drafts: [], base: null } }, null, { id: 1, url: u }), eds);
      const fs = rv.block?.[eds]?.findings || []; if (rv.via !== 'hidden frames' || !fs.some((f) => /^Edge, the cards block \(desktop\): "(One|Two|Three)" is broken inside a word/.test(f)) || !fs.some((f) => /\(phone\)/.test(f))) throw new Error(`a revision on its page: ${JSON.stringify(rv).slice(0, 400)}`);
      const none = await sw.evaluate((u) => stardustOps.see({ url: u, job: { block: { name: 'cards', pages: [{ url: u, label: 'Edge' }], looks: [], revisions: [{ css: '.cards{gap:20px}' }], js: '' }, made: { looks: [], blocks: [] }, drafts: [], base: null } }, null, { id: 1, url: u }), eds);
      if ((none.block?.[eds]?.findings || []).length) throw new Error(`a revision that breaks nothing: ${JSON.stringify(none.block[eds].findings)}`); }
    const after = { tabs: ctx.pages().length, y: await page.evaluate(() => scrollY) }; if (after.tabs !== before.tabs || after.y !== before.y) throw new Error(`the tab was disturbed: ${JSON.stringify({ before, after })}`);
    const left = await sw.evaluate(async () => ({ doc: await chrome.offscreen.hasDocument(), scripts: (await chrome.scripting.getRegisteredContentScripts()).length, rules: (await chrome.declarativeNetRequest.getSessionRules()).length })); if (left.doc || left.scripts || left.rules) throw new Error(`left behind after the look: ${JSON.stringify(left)}`);
    // a block's change checked on a page of the site, at both widths, in the hidden frames (the Save code card's check): a look that
    // draws the block's words over each other is found on a desktop and on a phone
    const bc = (await ask({ op: { name: 'see', url, job: { made: { looks: [], blocks: [] }, drafts: [], block: { name: 'teaser', pages: [{ url, label: 'Blocks' }], looks: [{ block: 'teaser', class: 'squeezed', css: '.teaser.squeezed p{margin-top:-34px}' }], revisions: [], js: '' } } } })).result || {};
    const bf = bc.block?.[url]; if (bc.via !== 'hidden frames' || bf?.instances !== 2 || !bf.findings.some((f) => /^Blocks, the new look squeezed of teaser \(desktop\): text drawn over other text/.test(f)) || !bf.findings.some((f) => /\(phone\): text drawn over other text/.test(f))) throw new Error(`a block's check in hidden frames: ${JSON.stringify(bc).slice(0, 300)}`);
    // one element of this page pictured by the browser from the element itself, on the overlay's request (a board's own cell): nothing
    // captured, the page not scrolled
    const here = await page.evaluate(async () => { const done = new Promise((ok) => { const id = `h${Math.random()}`; addEventListener('message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); postMessage({ __sl: 'req', id, seeHere: true }, '*'); }); const r = await done;
      return { error: r.error || '', data: window.__slSeePicture ? await window.__slSeePicture(document.querySelector('.teaser'), 800) : null, raf: String(window.requestAnimationFrame).includes('native code'), y: scrollY }; });
    if (here.error || !jpeg(here.data) || !here.raf || here.y !== before.y) throw new Error(`a picture of an element of the page: ${JSON.stringify({ ...here, data: String(here.data).length })}`); await writeFile(path.join(OUT, 'see-element.jpg'), Buffer.from(here.data, 'base64'));
    // another site's page is not looked at for this one; nor this one for a page of another site
    const other = await ask({ op: { name: 'see', url, job: { gate: true, made: { looks: [], blocks: [] }, drafts: [{ slug: 'x', url: 'https://www.example.com/' }] } } }); if (other.result?.error !== 'Nothing to look at.') throw new Error(`another site's page was taken: ${JSON.stringify(other).slice(0, 160)}`);
    const away = await ask({ op: { name: 'see', url: 'https://www.example.com/', job: { original: { pictures: 1 }, drafts: [] } } }); if (!/own site/.test(away.error || '')) throw new Error(`a look at another site was not refused: ${JSON.stringify(away).slice(0, 160)}`);
    // a site that refuses frames by X-Frame-Options: seen all the same in the extension's frames (the rule takes that header off, and no other);
    // a page's own frame of it stays refused, during the look and after
    const no = `${API}/unframed`; await page.goto(no); await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, no);
    const framed = async () => { await page.evaluate((u) => new Promise((ok) => { document.getElementById('probe')?.remove(); const f = document.createElement('iframe'); f.id = 'probe'; f.src = u; f.onload = ok; setTimeout(ok, 3000); document.body.append(f); }), `${no}?in-a-page`); return !!page.frames().find((f) => f.url().startsWith(`${no}?in-a-page`)); };
    const [seen, during] = await Promise.all([ask({ op: { name: 'see', url: no, job: { original: { pictures: 1 }, made: { looks: [], blocks: [] }, drafts: [] } } }), new Promise((ok) => setTimeout(ok, 1500)).then(framed)]);
    if (seen.result?.via !== 'hidden frames' || !jpeg(seen.result.original?.[0]?.data)) throw new Error(`a site that refuses frames was not seen: ${JSON.stringify(seen).slice(0, 200)}`);
    if (during || await framed()) throw new Error('the site\'s refusal was lifted for a page\'s own frame too');
    // a page behind a wall the frames cannot pass: the extension asks, once, in its own window, for Chrome's screenshot permission; "Not now"
    // is kept, said, and not asked again; nothing is opened beside the tab
    const wall = `${API}/walled`; await page.goto(wall); await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, wall);
    const wjob = { op: { name: 'see', url: wall, job: { original: { pictures: 1 }, made: { looks: [], blocks: [] }, drafts: [] } } }; const asking = ctx.waitForEvent('page', { timeout: T(40) }); const answer = ask(wjob);
    const win = await asking; await win.waitForSelector('#yes'); await win.waitForFunction(() => /cannot be shown there: /.test(document.getElementById('lead').textContent)); if (!/pictures\.html#/.test(win.url())) throw new Error(`asked elsewhere than in the extension's own window: ${win.url()}`);
    await win.screenshot({ path: path.join(OUT, 'see-ask.png') }); const lead = await win.textContent('#lead'); await win.click('#no'); const refused = await answer;
    if (!/another page than the site's \("Sign in"\)/.test(lead) || refused.result?.via || refused.result?.asked !== 'no' || !/turned off.*looks at the screen instead/.test(refused.result?.left || '')) throw new Error(`a refusal: ${JSON.stringify(refused.result).slice(0, 240)} · ${lead.slice(0, 120)}`);
    const pagesNow = ctx.pages().length; const again = await ask(wjob); if (again.result?.asked !== '' || !/turned off/.test(again.result?.left || '') || ctx.pages().length !== pagesNow) throw new Error(`asked a second time: ${JSON.stringify(again.result).slice(0, 200)}`);
    if ((await sw.evaluate(async () => (await chrome.storage.local.get('seeAsked')).seeAsked)) !== 'no' || await sw.evaluate(() => chrome.permissions.contains({ permissions: ['debugger'] }))) throw new Error('the answer was not kept, or the permission is there without a yes');
    // a site whose policy names who may frame it keeps its policy: the hidden frames do not show it, and without the permission the look says so
    const kept = `${API}/unframed-policy`; await page.goto(kept); await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, kept);
    const unseen = await ask({ op: { name: 'see', url: kept, job: { original: { pictures: 1 }, made: { looks: [], blocks: [] }, drafts: [] } } });
    if (unseen.result?.via || !/did not open in a hidden frame/.test(unseen.result?.error || '') || !/turned off.*looks at the screen instead/.test(unseen.result?.left || '')) throw new Error(`a page whose policy refuses frames: ${JSON.stringify(unseen.result).slice(0, 240)}`);
    await page.close(); },
  // The same wall with Chrome's screenshot permission given (a copy of the build with it, as after a yes): the look runs in a background tab
  // of a window of its own, which a wall lets in as it lets the person in; the window is gone after and nothing stays attached
  async seeTab({ sw, ctx }) { const page = await ctx.newPage(); const wall = `${API}/walled`; await page.goto(wall); await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, wall);
    const ask = (msg) => page.evaluate((m) => new Promise((ok) => { const id = `t${Math.random()}`; addEventListener('message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); postMessage({ __sl: 'req', id, ...m }, '*'); }), msg);
    const shape = () => sw.evaluate(async () => ({ tabs: (await chrome.tabs.query({})).length, windows: (await chrome.windows.getAll()).length, attached: (await chrome.debugger.getTargets()).filter((t) => t.attached).length })); const before = await shape();
    const html = '<body><main><div><h2>A teaser, said otherwise</h2></div><div><div style="width:3000px;height:20px">A row far too wide for its page</div></div></main></body>';
    const r = (await ask({ op: { name: 'see', url: wall, job: { gate: true, original: { pictures: 2 }, made: { looks: [], blocks: [] }, base: null, drafts: [{ slug: 'wide', html, from: [0, null], looks: [], blocks: [] }] } } })).result || {};
    if (r.via !== 'a background tab' || !String(r.original?.[0]?.data || '').startsWith('/9j/')) throw new Error(`not seen in a background tab: ${JSON.stringify(r).slice(0, 240)}`);
    for (const dev of ['desktop', 'phone']) { const g = r.gate?.[dev]?.wide; if (!g || g.undrawn || g.sections.join() !== '1') throw new Error(`the gate in the tab on a ${dev}: ${JSON.stringify(g).slice(0, 200)}`); }
    // (attached counts what the test's own driver holds too: no more after than before)
    await writeFile(path.join(OUT, 'see-tab.jpg'), Buffer.from(r.original[0].data, 'base64'));
    // a site whose policy names who may frame it: not shown in the hidden frames (its policy is kept), so the look goes on in the background tab
    const kept = `${API}/unframed-policy`; await page.goto(kept); await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, kept);
    const k = (await ask({ op: { name: 'see', url: kept, job: { original: { pictures: 1 }, made: { looks: [], blocks: [] }, drafts: [] } } })).result || {};
    if (k.via !== 'a background tab' || !String(k.original?.[0]?.data || '').startsWith('/9j/')) throw new Error(`a page whose policy refuses frames was not seen in a background tab: ${JSON.stringify(k).slice(0, 240)}`);
    const after = await shape(); if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error(`left behind: ${JSON.stringify({ before, after })}`); await page.close(); },
  // a probe read in the background on the page's own visits (docs/MEASURES.md): only its counts come back, the server keeps the outcome
  async measure({ sw, ctx, fx }) { const page = await ctx.newPage(); const url = `${fx.origin}/page`; await page.goto(url);
    await sw.evaluate(async (u) => { const [tab] = await chrome.tabs.query({ url: u }); stardustGate.starting(tab.id, tab.url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] }); }, url);
    const post = (route, body) => fetch(`${API}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, ...body }) }).then((r) => r.json());
    const a = await post('measures/attach', { version: { kind: 'page', url }, intent: { id: 'i_smoke001', says: 'Visitors reach the cards\' pages.', reach: 'page', where: { page: '/page' }, source: 'stated', status: 'chosen', goal: { measure: { kind: 'clicks-to', locate: { block: 'cards' } }, now: 0.5 } } });
    if (!a.probe?.id) throw new Error(`no probe: ${JSON.stringify(a).slice(0, 200)}`);
    const r = await page.evaluate((m) => new Promise((ok) => { const id = `t${Math.random()}`; addEventListener('message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); postMessage({ __sl: 'req', id, ...m }, '*'); }), { op: { name: 'measure', url, probe: a.probe } });
    const c = r.result?.count; if (c?.sampled !== 9 || c.hits !== c.of || !c.of) throw new Error(`the read: ${JSON.stringify(r).slice(0, 200)}`); if (JSON.stringify(r).includes(KEY)) throw new Error('the key reached the page');
    const kept = await post('measures/keep', { probe: a.probe.id, count: c, days: r.result.days }); if (kept.outcome?.verdict !== 'better' || kept.finding?.kind !== 'outcome') throw new Error(`not kept: ${JSON.stringify(kept).slice(0, 200)}`);
    await page.close(); },
};
async function extension() { const s0 = Date.now(); const label = "the extension's background loads the shared modules, which answer as the server's";
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-ext-')); const ext = path.join(dir, 'ext'); let ctx = null; const fx = await fixtures();
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-sources', fx.origin, '--test-hosts', '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
      p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.trim().split('\n')[0]}`)))); });
    ctx = await allowUserScripts(await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] })));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) }).catch(() => { throw new Error('the background did not start (an import it could not load?)'); });
    const there = await sw.evaluate(`globalThis.stardustShared ? (${SHARED_PROBE})(globalThis.stardustShared) : null`); if (!there) throw new Error('the background has no shared modules');
    const here = SHARED_PROBE(await import(pathToFileURL(path.resolve(HERE, '../../packages/server/src/shared.mjs')).href));
    if (JSON.stringify(there) !== JSON.stringify(here)) throw new Error(`in the extension ${JSON.stringify(there).slice(0, 160)}, in Node ${JSON.stringify(here).slice(0, 160)}`);
    if (there.optel !== 'function' || there.sections !== 2) throw new Error(`unexpected answers: ${JSON.stringify(there).slice(0, 160)}`);
    steps.push({ label, ok: true, ms: Date.now() - s0 });
    for (const [k, name] of [['skill', 'the extension runs a skill in its sandbox (a Worker apart from the page, no network): its Optel reads through the background, which adds the key'],
      ['friction', 'friction read in the background from the page\'s Optel bundles, named from the page itself; the key never in the page'],
      ['bridge', 'through the bridge: the site\'s map crawled in the tab; another site, the Optel key and an unconfirmed write refused'],
      ['usage', 'the data view and Fix the page\'s read through the background, the key held there; the data view kept by the server with its findings'],
      ['measure', 'a probe read in the background on the page\'s own visits, its counts kept by the server as an outcome'],
      ['see', 'a draft drawn, checked and pictured in the extension\'s hidden frames at both widths, the tab untouched; a site that refuses frames let into those alone']]) {
      const t0 = Date.now(); try { await OPS[k]({ sw, ctx, fx }); steps.push({ label: name, ok: true, ms: Date.now() - t0 }); } catch (e) { steps.push({ label: name, ok: false, ms: Date.now() - t0, error: String(e.message || e).split('\n')[0] }); } }
  } catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).split('\n')[0] }); }
  // the same build with the permission it only may ask for (what a yes in its window gives): the background tab's route
  { const t0 = Date.now(); const name = 'a page behind a wall, the permission given: drawn, checked and pictured in a background tab, gone after'; let c2 = null;
    try { await ctx?.close().catch(() => {}); ctx = null; const mf = JSON.parse(await readFile(path.join(ext, 'manifest.json'), 'utf8')); mf.permissions.push('debugger'); mf.optional_permissions = (mf.optional_permissions || []).filter((x) => x !== 'debugger'); await writeFile(path.join(ext, 'manifest.json'), JSON.stringify(mf));
      c2 = await allowUserScripts(await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile-2'), { headless: !HEADED, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] }))); let [sw2] = c2.serviceWorkers(); if (!sw2) sw2 = await c2.waitForEvent('serviceworker', { timeout: T(15) });
      await OPS.seeTab({ sw: sw2, ctx: c2 }); steps.push({ label: name, ok: true, ms: Date.now() - t0 }); }
    catch (e) { steps.push({ label: name, ok: false, ms: Date.now() - t0, error: String(e.message || e).split('\n')[0] }); } finally { await c2?.close().catch(() => {}); } }
  await ctx?.close().catch(() => {}); fx.srv.close(); await rm(dir, { recursive: true, force: true }); }

// Site access (FEEDBACK F32, packages/extension/access.js), with the build people get: no site held from the start. A browser nobody can
// answer Chrome's own prompt in, so: the request is made and waits (seen), a "Not now" is kept and said, and a grant is one Chrome already
// holds for the profile (a first start of the same extension with the site among its own hosts: what Chrome keeps when hosts become
// optional, which is also what an update from the every-site build leaves, and what the extension gives back once)
async function access() { const label = 'site access: nothing held from the start, a site asked for in the extension\'s own window, a no kept, a grant used and removed, every site from an earlier version given back'; const s0 = Date.now();
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-acc-')); const ext = path.join(dir, 'ext'); const fx = await fixtures(); let ctx = null; const site = `${fx.origin}/page`; const pattern = `${fx.origin}/*`;
  const start = async (profile) => { ctx = await allowUserScripts(await fenced(await chromium.launchPersistentContext(path.join(dir, profile), { headless: !HEADED, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] }))); let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) }); await sw.evaluate(() => stardustConsent.give()); return sw; }; // (the yes of the consent step, whose window comes before this one: consent.mjs tests it)
  const stop = async () => { await ctx?.close().catch(() => {}); ctx = null; };
  const live = (page) => page.evaluate(() => !!window.__stardustLive); const on = async (sw, page) => { await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) await chrome.storage.session.set({ [`on:${t.id}`]: true }); }); await page.reload(); await page.waitForTimeout(1500); };
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.trim().split('\n')[0]}`)))); });
    const shipped = await readFile(path.join(ext, 'manifest.json'), 'utf8'); const mf = JSON.parse(shipped); const held = (more) => writeFile(path.join(ext, 'manifest.json'), JSON.stringify({ ...mf, host_permissions: [...mf.host_permissions, ...more] }));
    if (JSON.stringify(mf.host_permissions) !== JSON.stringify(['https://bundles.aem.page/*', 'https://admin.da.live/*', 'https://admin.hlx.page/*', 'https://api.github.com/*', `${API}/*`]) || shipped.includes('<all_urls>') || mf.content_scripts) throw new Error(`the build's hosts: ${JSON.stringify(mf.host_permissions)}`);
    // 1. a fresh install: a site's tab shows the extension nothing, the overlay does not come by itself, a look is refused in words
    let sw = await start('fresh'); let page = await ctx.newPage(); await page.goto(site);
    const seen = await sw.evaluate(async (u) => ({ urls: (await chrome.tabs.query({})).map((t) => t.url || ''), need: await stardustAccess.need(u), list: await stardustAccess.list() }), site);
    if (seen.urls.some((u) => u.startsWith(fx.origin)) || seen.need?.key !== fx.origin || seen.need.origins.join() !== pattern || seen.list.length) throw new Error(`a fresh install: ${JSON.stringify(seen)}`);
    await on(sw, page); if (await live(page)) throw new Error('the overlay came to a site that was not given');
    const look = await sw.evaluate((u) => stardustOps.see({ url: u, job: { original: { pictures: 1 }, made: { looks: [], blocks: [] }, drafts: [] } }, null, { id: 1, url: u }), site);
    if (look.via || look.error !== 'no access to the site' || !/was not given this site.*Site access/.test(look.left || '')) throw new Error(`a look at a site not given: ${JSON.stringify(look).slice(0, 200)}`);
    // 2. the icon's click (its handler, called here: a test cannot click the icon): the extension's own window asks for this site only
    const tabId = await sw.evaluate(async () => { const ts = await chrome.tabs.query({}); return ts[ts.length - 1].id; }); const asking = ctx.waitForEvent('page', { timeout: T(20) }); const answer = sw.evaluate(([id, u]) => stardustClicked({ id, url: u }), [tabId, site]);
    const win = await asking; await win.waitForSelector('#yes'); await win.waitForFunction(() => /only\.$/.test(document.getElementById('lead').textContent)); if (!/access\.html#/.test(win.url())) throw new Error(`asked elsewhere than in the extension's own window: ${win.url()}`);
    const said = `${await win.textContent('h1')} ${await win.textContent('#lead')}`; if (!said.includes(new URL(fx.origin).host) || /Edge Delivery/.test(said)) throw new Error(`the window's words: ${said}`); await win.screenshot({ path: path.join(OUT, 'access-ask.png') });
    // Allow: Chrome is asked (its own prompt, which nobody can answer here: the request waits, and nothing is granted by the click alone)
    await win.click('#yes'); await win.waitForTimeout(1500); const waits = await sw.evaluate(async (u) => ({ has: await stardustAccess.has(u), refused: await stardustAccess.refused() }), site);
    if (win.isClosed() || waits.has || Object.keys(waits.refused).length) throw new Error(`after Allow: ${JSON.stringify({ closed: win.isClosed(), ...waits })}`);
    // Not now: kept, the click answered, not asked a second time
    await win.click('#no'); if ((await answer) !== 'no') throw new Error('a "Not now" was not the answer'); const kept = await sw.evaluate(() => stardustAccess.refused()); if (!kept[fx.origin]) throw new Error(`the no was not kept: ${JSON.stringify(kept)}`);
    const n = ctx.pages().length; const again = await sw.evaluate(([id, u]) => stardustClicked({ id, url: u }), [tabId, site]); if (again !== 'no' || ctx.pages().length !== n) throw new Error('asked a second time after a no');
    // the options page: nothing given yet, Edge Delivery offered as one answer
    const id = new URL(sw.url()).host; let opt = await ctx.newPage(); await opt.setViewportSize({ width: 392, height: 900 }); await opt.goto(`chrome-extension://${id}/options.html`); await opt.waitForSelector('#granted div');
    const none = await opt.textContent('#granted'); if (!/Edge Delivery sites not given\s*Give access/.test(none.replace(/\s+/g, ' ')) || !/No other site yet/.test(none)) throw new Error(`the options with nothing given: ${none}`); await opt.locator('#access').screenshot({ path: path.join(OUT, 'access-options-none.png') });
    if (await opt.locator('#uiRow').isVisible()) throw new Error('the build people get shows the switch of the new interface (docs/NEXT.md)'); await stop();
    // 3. the same extension with this site and Edge Delivery already Chrome's to give (held at a first start, optional after): used, listed, removed
    await held([pattern, 'https://*.aem.page/*', 'https://*.aem.live/*', 'https://*.preview.aem.new/*']); await start('granted'); await stop(); await writeFile(path.join(ext, 'manifest.json'), shipped);
    sw = await start('granted'); page = await ctx.newPage(); await page.goto(site); const got = await sw.evaluate(async (u) => ({ has: await stardustAccess.has(u), need: await stardustAccess.need(u), list: (await stardustAccess.list()).map((g) => g.name), edge: await stardustAccess.has('https://main--web--acme.aem.page/') }), site);
    if (!got.has || got.need || !got.edge || got.list.join() !== `Edge Delivery sites,${new URL(fx.origin).host}`) throw new Error(`what Chrome kept granted: ${JSON.stringify(got)}`);
    await on(sw, page); await page.waitForFunction(() => !!window.__stardustLive, null, { timeout: T(20) }).catch(() => { throw new Error('the overlay did not come to a site that was given'); });
    { const ui = await page.evaluate(() => [window.__SL_UI, window.__stardustLive.ui].join()); if (ui !== 'off,now') throw new Error(`this build has no new interface, and the overlay was told: ${ui}`); }
    opt = await ctx.newPage(); await opt.setViewportSize({ width: 392, height: 900 }); await opt.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`); await opt.waitForFunction(() => document.querySelectorAll('#granted button').length === 2); await opt.locator('#access').screenshot({ path: path.join(OUT, 'access-options-given.png') });
    await opt.locator('#granted div', { hasText: new URL(fx.origin).host }).locator('button').click(); await opt.waitForFunction(() => document.querySelectorAll('#granted button').length === 1);
    if (await sw.evaluate((u) => stardustAccess.has(u), site)) throw new Error('Remove left the site granted'); await page.reload(); await page.waitForTimeout(1500); if (await live(page)) throw new Error('the overlay came back to a site that was removed'); await stop();
    // 4. an update from the build that held every site: Chrome keeps every site granted; the extension gives it back, once
    await writeFile(path.join(ext, 'manifest.json'), JSON.stringify({ ...mf, host_permissions: ['<all_urls>'], optional_host_permissions: undefined })); await start('update'); await stop(); await writeFile(path.join(ext, 'manifest.json'), shipped);
    sw = await start('update'); await new Promise((ok) => setTimeout(ok, 1500)); const after = await sw.evaluate(async () => ({ origins: (await chrome.permissions.getAll()).origins, narrowed: (await chrome.storage.local.get('accessNarrowed')).accessNarrowed, any: await stardustAccess.has('https://www.example.com/') }));
    if (after.any || !after.narrowed || after.origins.some((p) => /^(<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*)$/.test(p))) throw new Error(`after an update from every site: ${JSON.stringify(after)}`);
    steps.push({ label, ok: true, ms: Date.now() - s0 }); }
  catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).split('\n')[0] }); }
  finally { await stop(); fx.srv.close(); await rm(dir, { recursive: true, force: true }); } }

const api = await startApi({ port: PORT });
const browser = await chromium.launch({ headless: !HEADED, ...(process.env.SL_CHROME ? { channel: 'chrome' } : {}) });
const t0 = Date.now();
try { await demo(browser); } finally { await browser.close(); }
try { await extension(); await access(); await press({ steps }); await pressToday({ steps }); await wall({ steps }); await behaviour({ steps }); await consent({ steps }); } finally { await api.stop(); }
const ok = report('demo', steps, t0, OUT);
process.exit(ok ? 0 : 1);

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
// The wall with the real extension (docs/security.md, "The extension"), in today's interface and in the new one: five frames of the tab's own
// page, each with the overlay and the changes the server keeps for the page. A frame gets the overlay only where it shows the tab's own
// site, also when the person turned the frame's site on. A change made in one frame goes to the frames that show the sender's site. A
// change that came by such a message is applied without its script, unless the server keeps that change with that script for the page.
// And the overlay's start: the bridge, the values the extension gives and the overlay land in one document, also when the page is loaded
// again between two of them. The bridge asks the background before anything starts in its document: a frame sent on to another site while
// the overlay is on its way gets nothing there, a page loaded again right after it loaded has the overlay whole or not at all, and a page
// that comes back from the back-forward cache has a bridge that answers. And the overlay comes once to a document: a page whose address
// changes in place while the overlay is on its way has it shown, and the tab keeps it.
// On a server of its own, one port above the smoke's, that allows the new interface (SL_ON=next): a build with the switch stays in it there.
//   node test/smoke/wall.mjs [next|today]   (one pass alone; SMOKE_PORT: another port, this one takes the next; SMOKE_TRIES: how many times
//                                            the timed steps try, 12 without it)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
import { HERE, HEADED, T, allowUserScripts, fenced, report, startApi, watch } from './harness.mjs';

const PORT = (Number(process.env.SMOKE_PORT) || 4394) + 1; const API = `http://127.0.0.1:${PORT}`; const OUT = path.join(HERE, 'out');
// the same server under its other name: another site, as the gate counts sites
const OTHER = `http://localhost:${PORT}`; const SPACE = 'sp_smokewall'; const TRIES = Number(process.env.SMOKE_TRIES) || 12;
// a comment's change the server keeps for /blocks in this space: a style, and a script that counts its runs on the window it runs in
const KEPT = { id: 'p_wallkept', css: 'main { --sl-wall-kept: 1; }', js: 'window.wallKept = (window.wallKept || 0) + 1;' };
const AT = '2026-01-05T10:00:00.000Z';
const seed = (state) => writeFile(path.join(state, `threads_u_127_0_0_1_${PORT}_blocks_${SPACE}.json`), JSON.stringify([{ id: 't_wall', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Page', createdAt: AT,
  entries: [{ id: 'e_wall1', author: 'designer', text: 'Count the visits', at: AT }, { id: 'e_wall2', author: 'stardust', text: 'Counted.', at: AT, proposal: { id: KEPT.id, note: 'Counted', shown: true, ops: [{ op: 'style', css: KEPT.css }, { op: 'script', js: KEPT.js }] } }] }]));

const until = async (f, ms, what) => { const t0 = Date.now(); for (;;) { const v = await f().catch(() => null); if (v) return v; if (Date.now() - t0 > ms) throw new Error(what); await new Promise((ok) => { setTimeout(ok, 250); }); } };
const inAll = (frames, fn, arg) => Promise.all(frames.map((f) => f.evaluate(fn, arg)));
const has = (name) => (frames) => inAll(frames, (n) => getComputedStyle(document.querySelector('main')).getPropertyValue(n).trim() === '1', name);

async function pass({ steps, state, ui }) {
  const name = ui ? 'the new interface' : 'today\'s interface'; const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-wall-')); const ext = path.join(dir, 'ext'); let ctx = null;
  const step = async (label, f) => { const s0 = Date.now(); try { const seen = await f(); steps.push({ label: `the wall, ${name}: ${label}${typeof seen === 'string' ? ` [${seen}]` : ''}`, ok: true, ms: Date.now() - s0 }); } catch (e) { steps.push({ label: `the wall, ${name}: ${label}`, ok: false, ms: Date.now() - s0, error: String(e.message || e).slice(0, 500) }); } };
  try {
    await seed(state);
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-hosts', ...(ui ? ['--ui', ui] : []), '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.slice(0, 300)}`)))); });
    // (wide enough for the new interface in a frame of the wall: a third of the window, 600 px or more)
    // (with the back-forward cache, as a person's browser has it)
    ctx = await allowUserScripts(await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', viewport: ui ? { width: 1920, height: 1080 } : { width: 1440, height: 900 }, ignoreDefaultArgs: ['--disable-back-forward-cache'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] })));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) });
    await sw.evaluate(() => chrome.storage.local.set({ firstSeen: true, tourSeen: true, name: 'Sam' }));
    // (the page's space, and an add-on of the page's that keeps the overlay's kit: what it applies, the overlay applies as its own)
    await ctx.addInitScript((sp) => { try { localStorage.setItem('sl:space', sp); localStorage.setItem('sl:name', 'Sam'); } catch { /* a page without storage */ }
      (window.__slAddons = window.__slAddons || []).push({ name: 'smoke-wall', setup: (kit) => { window.wallKit = kit; return {}; } });
      addEventListener('pageshow', (e) => { if (e.persisted) window.wallBack = (window.wallBack || 0) + 1; }); }, SPACE);
    const page = await ctx.newPage(); const problems = watch(page, API); const top = page.mainFrame();
    const tab = () => sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => (t.url || '').startsWith(u))?.id, `${API}/blocks`);
    // what the page asks of the bridge, and what it says to the frames of the wall, as the overlay does both: a message on its own window
    const askIn = (where, m, ms = 15000) => where.evaluate(([msg, wait]) => new Promise((ok) => { const id = `w${Math.random()}`; const on = (e) => { if (e.data?.__sl !== 'res' || e.data.id !== id || !e.data.done) return; removeEventListener('message', on); ok(e.data); };
      addEventListener('message', on); postMessage({ __sl: 'req', id, ...msg }, '*'); setTimeout(() => ok({ silent: true }), wait); }), [m, ms]); const ask = (m, ms) => askIn(page, m, ms);
    const send = (frame, data) => frame.evaluate((d) => postMessage({ __sl: 'wall-out', data: { ...d, from: location.pathname } }, '*'), data);
    const walls = () => page.frames().filter((f) => /^sl-wall-\d$/.test(f.name()));
    const beside = async () => { await page.evaluate((u) => new Promise((ok) => { document.querySelector('iframe[name="beside"]')?.remove(); const f = document.createElement('iframe'); f.name = 'beside'; f.src = u; f.style.cssText = 'position:fixed;right:0;bottom:0;width:320px;height:200px;border:0'; f.onload = ok; document.documentElement.append(f); }), `${OTHER}/blocks`);
      return until(async () => page.frames().find((f) => f.name() === 'beside' && f.url().startsWith(OTHER)), T(10), 'the frame of the other site did not load'); };
    await page.goto(`${API}/blocks`); await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) await chrome.storage.session.set({ [`on:${t.id}`]: true }); }); await page.reload();
    await page.waitForFunction((w) => window.__stardustLive?.ui === w, ui ? 'next' : 'now', { timeout: T(20) });

    await step('a frame of a site the person turned on, in a tab of another site, does not get the overlay; a tab of that site does', async () => {
      await sw.evaluate((u) => stardustGate.setAlways(stardustGate.siteOf(u), true), `${OTHER}/blocks`);
      const f = await beside(); const r = await ask({ wallFrame: { name: 'beside', role: 'tile', s: 1 } }); await page.waitForTimeout(1500);
      const got = { error: r.error || '', overlay: await f.evaluate(() => !!window.__stardustLive), held: await sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => /^wall:\d+:beside$/.test(k)).length) };
      if (!/shows another site/.test(got.error) || got.overlay || got.held) throw new Error(`the frame of the other site: ${JSON.stringify(got)}`);
      const own = await ctx.newPage(); try { await own.goto(`${OTHER}/blocks`); await own.waitForFunction(() => !!window.__stardustLive, null, { timeout: T(20) }).catch(() => { throw new Error('a tab of the site turned on did not get the overlay'); }); } finally { await own.close(); } });

    let frames = [];
    await step('five frames of the tab\'s own page, each with the overlay and the change the server keeps for the page, its script run in each', async () => {
      await page.evaluate(() => { location.hash = 'sl-wall'; }); await page.reload();
      frames = await until(async () => { const l = walls(); return l.length === 5 && (await inAll(l, () => !!window.__stardustLive)).every(Boolean) && l; }, T(60), 'the five frames did not all get the overlay');
      const uis = await inAll(frames, () => window.__stardustLive.ui); if (uis.some((u) => u !== (ui ? 'next' : 'now'))) throw new Error(`the frames' interface: ${uis.join()}`);
      await until(async () => (await inAll([top, ...frames], () => window.wallKept >= 1 && getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-wall-kept').trim() === '1')).every(Boolean), T(30), `the kept change is not on every frame with its script: ${JSON.stringify(await inAll([top, ...frames], () => [window.wallKept || 0, getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-wall-kept').trim()]))}`);
      await page.screenshot({ path: path.join(OUT, `wall-${ui || 'today'}.png`) }); });

    await step('a change that comes by a message from another frame is applied without its script, unless the server keeps that change with that script for the page', async () => {
      if (frames.length !== 5) throw new Error('no wall to try it on');
      // a change no frame has from the server: its style and its markup, read as any markup a change brings; its script left out
      await send(top, { type: 'wall-apply', level: 'site', patch: { id: 'p_wallnew', ops: [{ op: 'style', css: 'main { --sl-wall-new: 1; }' }, { op: 'script', js: 'window.wallNew = 1;' }, { op: 'insert', parent: 'main', position: 'beforeend', html: '<p class="wall-new" onclick="window.wallNew = 2">New<script>window.wallNew = 3</script></p>' }] } });
      await until(async () => (await has('--sl-wall-new')(frames)).every(Boolean), T(15), 'the change did not reach the five frames');
      await page.waitForTimeout(500); const fresh = await inAll(frames, () => { const p = document.querySelector('main .wall-new'); p?.click(); return [window.wallNew ?? null, !!p, p?.hasAttribute('onclick') ?? null, p?.querySelectorAll('script').length ?? null]; });
      if (fresh.some((x) => JSON.stringify(x) !== '[null,true,false,0]')) throw new Error(`a change the server does not keep, in the frames [what ran, its markup, a handler, a script element]: ${JSON.stringify(fresh)}`);
      // the kept change taken off and sent again as the server keeps it: its script runs again
      const runs = () => inAll(frames, () => window.wallKept || 0); const n0 = await runs(); const off = async () => { await send(top, { type: 'wall-remove', id: KEPT.id, level: 'site' }); await until(async () => (await has('--sl-wall-kept')(frames)).every((x) => !x), T(15), 'the kept change was not taken off in the frames'); };
      await off(); await send(top, { type: 'wall-apply', level: 'site', patch: { id: KEPT.id, ops: [{ op: 'style', css: KEPT.css }, { op: 'script', js: KEPT.js }] } });
      await until(async () => (await has('--sl-wall-kept')(frames)).every(Boolean), T(15), 'the kept change did not come back in the frames'); await page.waitForTimeout(500);
      const n1 = await runs(); if (n1.some((n, i) => n <= n0[i])) throw new Error(`the kept change's own script did not run again: ${n0.join()} → ${n1.join()}`);
      // the same change with another script than the server keeps: applied without it
      await off(); await send(top, { type: 'wall-apply', level: 'site', patch: { id: KEPT.id, ops: [{ op: 'style', css: KEPT.css }, { op: 'script', js: `window.wallOther = 1; ${KEPT.js}` }] } });
      await until(async () => (await has('--sl-wall-kept')(frames)).every(Boolean), T(15), 'the kept change did not come back in the frames'); await page.waitForTimeout(500);
      const other = await inAll(frames, () => window.wallOther ?? null); if (other.some((x) => x !== null)) throw new Error(`a script the server does not keep ran in the frames: ${JSON.stringify(other)}`);
      // and gives way to the same change whole, when the overlay applies it as its own: its script runs then
      const n2 = await runs(); await inAll(frames, ([id, css, js]) => { window.wallKit.applyPatch({ id, ops: [{ op: 'style', css }, { op: 'script', js }] }); }, [KEPT.id, KEPT.css, KEPT.js]); await page.waitForTimeout(800);
      const n3 = await runs(); if (n3.some((n, i) => n <= n2[i]) || (await has('--sl-wall-kept')(frames)).some((x) => !x)) throw new Error(`the change whole did not take the place of the one that came without its script: ${n2.join()} → ${n3.join()}`);
      // the page under the wall reads a message the same way
      await page.evaluate(() => postMessage({ __sl: 'relay', data: { type: 'wall-apply', level: 'site', patch: { id: 'p_walltop', ops: [{ op: 'style', css: 'main { --sl-wall-top: 1; }' }, { op: 'script', js: 'window.wallTop = 1;' }] } } }, '*'));
      await until(async () => (await has('--sl-wall-top')([top]))[0], T(10), 'the change did not reach the page under the wall'); await page.waitForTimeout(500);
      const under = await top.evaluate(() => window.wallTop ?? null); if (under !== null) throw new Error('its script ran in the page under the wall'); });

    await step('a change goes to the frames that show the sender\'s site: a frame held for the wall that shows another site gets nothing and sends nothing', async () => {
      if (frames.length !== 5) throw new Error('no wall to try it on');
      // a frame of the other site, held as the wall's frames are, the bridge in it, and what the bridge says there written down
      const f = await beside(); const id = await tab();
      await sw.evaluate(async (t) => { const all = await chrome.scripting.executeScript({ target: { tabId: t, allFrames: true }, func: () => ({ name: window.name, url: location.href }) }); const hit = all.find((x) => x.result?.name === 'beside');
        await chrome.storage.session.set({ [`wall:${t}:beside`]: { id: hit.frameId, url: hit.result.url } }); await chrome.scripting.executeScript({ target: { tabId: t, frameIds: [hit.frameId] }, files: ['bridge.js'] }); }, id);
      const listen = () => { window.wallHeard = []; addEventListener('message', (e) => { if (e.data?.__sl === 'relay') window.wallHeard.push(e.data.data?.type); }); };
      await f.evaluate(listen); await frames[0].evaluate(listen);
      await send(top, { type: 'wall-apply', level: 'site', patch: { id: 'p_wallsite', ops: [{ op: 'style', css: 'main { --sl-wall-site: 1; }' }] } });
      await until(async () => (await frames[0].evaluate(() => window.wallHeard)).includes('wall-apply'), T(15), 'the change did not reach a frame of the tab\'s own site'); await page.waitForTimeout(1000);
      const heard = await f.evaluate(() => window.wallHeard); if (heard.length) throw new Error(`the frame of the other site was told: ${heard.join()}`);
      await send(f, { type: 'wall-apply', level: 'site', patch: { id: 'p_wallbeside', ops: [{ op: 'style', css: 'main { --sl-wall-beside: 1; }' }] } }); await page.waitForTimeout(2000);
      const from = await has('--sl-wall-beside')([top, ...frames]); if (from.some(Boolean)) throw new Error(`a change sent from the frame of the other site was applied on the tab's site: ${from.join()}`);
      if (problems.length) throw new Error(problems.join('; ')); });

    await step('a page loaded again while the overlay is on its way gets the overlay whole: the bridge, its values and the overlay in one document', async () => {
      // (made to happen: in the background, the step that puts the overlay in loads the tab again first, once, and waits for the new document)
      await sw.evaluate(() => { const orig = chrome.scripting.executeScript.bind(chrome.scripting); let held = false;
        chrome.scripting.executeScript = async (inj) => { if (!held && inj.world === 'MAIN' && inj.files?.includes('overlay.js') && !inj.target.frameIds) { held = true; chrome.scripting.executeScript = orig; const { tabId } = inj.target;
          const born = async () => (await orig({ target: { tabId }, func: () => performance.timeOrigin }).catch(() => []))[0]?.result; const was = await born();
          await chrome.tabs.reload(tabId); for (let i = 0; i < 400; i += 1) { const t = await born(); if (t && t !== was) break; await new Promise((ok) => { setTimeout(ok, 5); }); } }
          return orig(inj); }; });
      await page.reload({ waitUntil: 'load' }).catch(() => {});
      const got = await until(() => page.evaluate(() => (window.__stardustLive ? { api: typeof window.__SL_API, bridge: window.__SL_BRIDGE === true, ui: window.__stardustLive.ui } : null)), T(20), 'the page loaded again got no overlay');
      if (got.api !== 'string' || !got.bridge || got.ui !== (ui ? 'next' : 'now')) throw new Error(`the page loaded again got the overlay without what the extension gives it: ${JSON.stringify(got)}`);
      const r = await ask({ splitState: true }, 5000); if (r.silent || r.error) throw new Error(`the bridge does not answer there: ${JSON.stringify(r).slice(0, 200)}`); });

    await step('a page whose address changes in place while the overlay is on its way gets the overlay once: it is shown, the tab keeps it, and it comes back when the page is loaded again', async () => {
      // (made to happen: in the background, the step that puts the overlay in holds the overlay's start back in the page for a moment first, once, and
      // changes the page's address in place after it, which the browser reports as a page that has loaded)
      await sw.evaluate(() => { const orig = chrome.scripting.executeScript.bind(chrome.scripting); let held = false; globalThis.wallPut = 0; globalThis.wallOrig = orig;
        chrome.scripting.executeScript = async (inj) => { const file = inj.world === 'MAIN' && inj.files?.includes('overlay.js') && !inj.target.frameIds; if (file) globalThis.wallPut += 1; if (!file || held) return orig(inj); held = true; const { tabId } = inj.target;
          await orig({ target: { tabId }, world: 'MAIN', func: () => { addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'start' || e.data.late) return; e.stopImmediatePropagation(); setTimeout(() => postMessage({ ...e.data, late: true }, '*'), 600); }, true); } });
          const r = await orig(inj); await orig({ target: { tabId }, world: 'MAIN', func: () => { location.hash = 'later'; } }); return r; }; });
      let got = null;
      try { await page.reload({ waitUntil: 'load' }).catch(() => {}); await page.waitForFunction(() => !!window.__stardustLive, null, { timeout: T(20) }).catch(() => { throw new Error('the page got no overlay'); }); await page.waitForTimeout(1500);
        got = { ...(await page.evaluate(() => ({ at: location.hash, shown: window.__stardustLive.state.visible, hosts: document.querySelectorAll('#stardust-host').length }))), put: await sw.evaluate(() => globalThis.wallPut), kept: !!(await sw.evaluate((t) => stardustGate.markOf(t), await tab())) };
      } finally { await sw.evaluate(() => { chrome.scripting.executeScript = globalThis.wallOrig; }); await page.evaluate(() => history.replaceState(null, '', location.pathname + location.search)).catch(() => {}); }
      const said = `the overlay's file put in ${got.put === 1 ? 'once' : `${got.put} times`}: ${JSON.stringify(got)}`;
      if (got.at !== '#later') throw new Error(`the page's address did not change in place, ${said}`);
      if (got.shown !== true || got.hosts !== 1 || got.put !== 1 || !got.kept) throw new Error(`after the page's address changed in place, ${said}`);
      await page.reload({ waitUntil: 'load' }).catch(() => {}); await page.waitForFunction((w) => window.__stardustLive?.ui === w, ui ? 'next' : 'now', { timeout: T(20) }).catch(() => { throw new Error(`the overlay did not come back when the page was loaded again, ${said}`); });
      return said; });

    await step('a frame sent on to another site while the overlay is on its way to it: the other site\'s document gets no overlay, none of its values and no bridge that answers', async () => {
      const id = await tab(); const framed = () => page.frames().find((f) => f.name() === 'onward');
      const put = (u) => page.evaluate((src) => new Promise((ok) => { document.querySelector('iframe[name="onward"]')?.remove(); const f = document.createElement('iframe'); f.name = 'onward'; f.src = src; f.style.cssText = 'position:fixed;right:0;bottom:0;width:320px;height:200px;border:0'; f.onload = ok; document.documentElement.append(f); }), u);
      // what the frame's document has once it shows the other site: the overlay, a value the extension gives, a bridge that answers
      const look = async () => { const f = framed(); const at = await f.evaluate(() => [location.origin, !!window.__stardustLive || !!document.querySelector('#stardust-host'), [window.__SL_API, window.__SL_BOARD, window.__SL_BRIDGE].some((v) => v !== undefined)]).catch(() => null); if (!at || at[0] !== OTHER) return null;
        return { overlay: at[1], values: at[2], bridge: !(await askIn(f, { splitState: true }, 1200)).silent }; };
      // (made to happen once: in the background, the step that puts the bridge into the frame sends the frame on first and waits for the new document)
      await put(`${API}/blocks?onward`);
      await sw.evaluate((to) => { const orig = chrome.scripting.executeScript.bind(chrome.scripting); let done = false;
        chrome.scripting.executeScript = async (inj) => { if (!done && inj.files?.includes('bridge.js') && inj.target.frameIds) { done = true; chrome.scripting.executeScript = orig; const { tabId, frameIds } = inj.target;
          await orig({ target: { tabId, frameIds }, func: (u) => { location.href = u; }, args: [to] });
          for (let i = 0; i < 400; i += 1) { const [r] = await orig({ target: { tabId, frameIds }, func: () => location.origin }).catch(() => []); if (r?.result === new URL(to).origin) break; await new Promise((ok) => { setTimeout(ok, 5); }); } }
          return orig(inj); }; }, `${OTHER}/blocks?onward`);
      await ask({ wallFrame: { name: 'onward', role: 'tile', s: 1 } }, 20000); await page.waitForTimeout(1500);
      const made = await look(); if (!made) throw new Error('the frame was not sent on to the other site');
      // (and by timing: the frame shows the tab's site when the overlay is asked for it, and is sent on a few milliseconds later)
      const timed = { tries: 0, sentOn: 0, overlay: 0, values: 0, bridge: 0 };
      for (let i = 0; i < TRIES; i += 1) { const d = [0, 0, 1, 1, 2, 2, 3, 3, 4, 5, 6, 8][i % 12]; await put(`${API}/blocks?onward=${i}`); await page.waitForTimeout(150);
        await page.evaluate(([u, wait]) => new Promise((ok) => { const rid = `w${Math.random()}`; const on = (e) => { if (e.data?.__sl !== 'res' || e.data.id !== rid || !e.data.done) return; removeEventListener('message', on); ok(); };
          addEventListener('message', on); postMessage({ __sl: 'req', id: rid, wallFrame: { name: 'onward', role: 'tile', s: 1 } }, '*'); setTimeout(() => { document.querySelector('iframe[name="onward"]').src = u; }, wait); setTimeout(ok, 8000); }), [`${OTHER}/blocks?onward=${i}`, d]);
        await page.waitForTimeout(1200); const seen = await look(); timed.tries += 1; if (seen) { timed.sentOn += 1; for (const k of ['overlay', 'values', 'bridge']) if (seen[k]) timed[k] += 1; } }
      await page.evaluate(() => document.querySelector('iframe[name="onward"]')?.remove()); await sw.evaluate((t) => chrome.storage.session.remove(`wall:${t}:onward`), id);
      const said = `sent on before the bridge, once: ${JSON.stringify(made)}; sent on a few milliseconds after the overlay was asked for, ${timed.tries} times: ${JSON.stringify(timed)}`;
      if (made.overlay || made.values || made.bridge || timed.overlay || timed.values || timed.bridge) throw new Error(`the other site's document, ${said}`);
      return said; });

    await step('a page loaded again right after it loaded, many times: the overlay is there whole, with its values and a bridge that answers, or not there', async () => {
      const got = { tries: 0, whole: 0, none: 0, half: 0 }; const halves = [];
      for (let i = 0; i < TRIES; i += 1) { const d = (i * 3) % 60; await page.reload({ waitUntil: 'load' }).catch(() => {}); await page.waitForTimeout(d); await page.reload({ waitUntil: 'load' }).catch(() => {});
        let seen = null; const t0 = Date.now();
        for (;;) { seen = await page.evaluate(() => ({ overlay: !!window.__stardustLive, api: typeof window.__SL_API === 'string', flag: window.__SL_BRIDGE === true, hosts: document.querySelectorAll('#stardust-host').length })).catch(() => null);
          if ((seen?.overlay && seen.api && seen.flag) || Date.now() - t0 > 2500) break; await page.waitForTimeout(100); }
        const r = seen?.overlay ? await ask({ splitState: true }, 2500) : { silent: true };
        const k = !seen?.overlay ? 'none' : seen.api && seen.flag && seen.hosts === 1 && !r.silent && !r.error ? 'whole' : 'half'; got[k] += 1; got.tries += 1; if (k === 'half') halves.push({ after: d, ...seen, answers: !r.silent && !r.error }); }
      const said = `loaded again 0 to 57 ms after it had loaded, ${got.tries} times: ${JSON.stringify(got)}`;
      if (got.half) throw new Error(`the overlay without what the extension gives it, ${said} ${JSON.stringify(halves.slice(0, 3))}`);
      await page.waitForFunction((w) => window.__stardustLive?.ui === w, ui ? 'next' : 'now', { timeout: T(20) }).catch(() => { throw new Error(`the overlay did not come back in the end, ${said}`); });
      return said; });

    await step('Back and Forward: a page that comes back from the back-forward cache has the overlay, and its bridge answers', async () => {
      const there = () => page.waitForFunction(() => !!window.__stardustLive, null, { timeout: T(20) });
      const answers = async () => { const r = await ask({ splitState: true }, 5000); return !r.silent && !r.error; };
      const look = async () => ({ ...(await page.evaluate(() => ({ at: location.pathname, kept: window.wallBack || 0, overlay: !!window.__stardustLive }))), answers: await answers() });
      await page.goto(`${API}/blocks`); await there(); if (!(await answers())) throw new Error('the bridge does not answer on the page before it is left');
      await page.goto(`${API}/eds`); await there();
      await page.goBack({ waitUntil: 'commit' }); await page.waitForTimeout(800); const back = await look();
      await page.goForward({ waitUntil: 'commit' }); await page.waitForTimeout(800); const forward = await look();
      await page.goBack({ waitUntil: 'commit' }); await page.waitForTimeout(800); const again = await look();
      const said = `back: ${JSON.stringify(back)}; forward: ${JSON.stringify(forward)}; back again: ${JSON.stringify(again)}`;
      if (back.at !== '/blocks' || forward.at !== '/eds' || !back.kept || !forward.kept) throw new Error(`the pages did not come back from the cache, ${said}`);
      if ([back, forward, again].some((x) => !x.overlay || !x.answers)) throw new Error(`after Back and Forward, ${said}`);
      return said; });
  } catch (e) { steps.push({ label: `the wall, ${name}, with the real extension`, ok: false, ms: 0, error: String(e.message || e).slice(0, 500) }); }
  finally { await ctx?.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); }
}

export async function wall({ steps, only = '' }) { const api = await startApi({ port: PORT, env: { SL_ON: 'next' } });
  try { if (only !== 'next') await pass({ steps, state: api.state, ui: '' }); if (only !== 'today') await pass({ steps, state: api.state, ui: 'next' }); } finally { await api.stop(); } }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const steps = []; const t0 = Date.now(); await mkdir(OUT, { recursive: true }); await wall({ steps, only: process.argv[2] || '' }); process.exit(report('wall', steps, t0, OUT) ? 0 : 1); }

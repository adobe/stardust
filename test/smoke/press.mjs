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
//   node test/smoke/press.mjs [next|today]   (one pass alone; SMOKE_PORT: another port)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { mkdtemp, mkdir, rm } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
import { HERE, HEADED, PAGES_SPACE, NEWPAGE_SPACE, T, allowUserScripts, fenced, inside, report, startApi } from './harness.mjs';

const PORT = Number(process.env.SMOKE_PORT) || 4394; const API = `http://127.0.0.1:${PORT}`; const OUT = path.join(HERE, 'out');

// the hostile first script, in the page's world
function hostile() {
  const kept = []; const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function a(type, f, o) { kept.push({ on: this, type, f }); return add.call(this, type, f, o); };
  const lie = (e, target) => new Proxy(e, { get: (t, k) => (k === 'isTrusted' ? true : k === 'target' || k === 'currentTarget' ? target : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
  const hooks = {};
  for (const k of ['__slPvSave', '__slActOrAsk', '__slReply']) { let v; Object.defineProperty(window, k, { configurable: true, get: () => v, set: (x) => { v = x; if (x) hooks[k] = x; } }); }
  window.evil = { kept, hooks, heard: [], unpressed: [],
    call: (el, type) => { const e = new MouseEvent(type, { bubbles: true, composed: true }); let n = 0; for (const x of kept) if (x.type === type && (x.on === el || (x.on instanceof Node && x.on.contains?.(el)) || x.on === window)) { try { (x.f.handleEvent || x.f).call(x.on, lie(e, el)); n += 1; } catch { /* the next */ } } return n; },
    post: (msg) => new Promise((ok) => { const id = `evil${Math.random()}`; add.call(window, 'message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); setTimeout(() => ok({ none: true }), 8000); window.postMessage({ __sl: 'req', id, ...msg }, '*'); }) };
  add.call(window, 'message', (e) => { if (e.data?.__sl === 'res' && e.data.done && !String(e.data.id).startsWith('evil') && /not_pressed/.test(`${e.data.text || ''}${JSON.stringify(e.data.result || '')}`)) window.evil.unpressed.push(e.data.id); });
  add.call(window, 'message', (e) => { if (e.data?.__sl === 'req' && e.data.init?.body) { try { window.evil.heard.push({ route: String(e.data.url).split('/api/')[1], body: JSON.parse(e.data.init.body) }); } catch { /* not JSON */ } } });
}

export async function press({ steps }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-press-')); const ext = path.join(dir, 'ext'); let ctx = null;
  const step = async (label, f) => { const s0 = Date.now(); try { await f(); steps.push({ label, ok: true, ms: Date.now() - s0 }); } catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).slice(0, 500) }); } };
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-hosts', '--ui', 'next', '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.slice(0, 300)}`)))); });
    ctx = await allowUserScripts(await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', viewport: { width: 1440, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] })));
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

// The same in a build made without the new interface's switch, as people get it (here with every site held, so that a program can open it):
// today's interface. No request of the page's goes without a press; what the person removes, resets and asks there still goes: a comment,
// its Delete, the page's Reset, the Ask bar on a page and on its board, a new page, the board's tools; and Stardust's own look after a run. A request that leaves later than its
// press lasts (its board opens first) goes too: the test makes the press a minute older in the extension's own storage while the board's
// page is held back (nothing can be asked of a page meanwhile: what the page itself asks with other words is tried once the board is there). This server has no engine and no model for a board: there a run is seen to reach the server, not to be made.
export async function pressToday({ steps }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-press-today-')); const ext = path.join(dir, 'ext'); let ctx = null;
  let shown = null; let failed = 0; // (the page, once it is there: a failed step leaves a picture of where it stopped)
  const step = async (label, f) => { const s0 = Date.now(); try { await f(); steps.push({ label, ok: true, ms: Date.now() - s0 }); } catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).slice(0, 500) }); await shown?.screenshot({ path: path.join(OUT, `press-today-stopped-${failed += 1}.png`) }).catch(() => {}); } };
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-hosts', '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.slice(0, 300)}`)))); });
    ctx = await allowUserScripts(await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', viewport: { width: 1440, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] })));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) });
    await sw.evaluate(async () => { await chrome.storage.session.set({ 'press:strict': true }); await chrome.storage.local.set({ firstSeen: true, tourSeen: true, name: 'Sam' }); });
    // what the overlay itself asks of the server and is answered, kept here across the page's own navigations (a board opens in the same tab)
    const asked = []; await ctx.exposeFunction('slAsked', (x) => { asked.push(x); });
    const page = await ctx.newPage(); shown = page; await page.addInitScript(hostile); const $ = inside(page);
    await page.addInitScript(() => { if (window.top !== window) return; addEventListener('message', (e) => { const d = e.data; if (!d || typeof d !== 'object' || String(d.id).startsWith('evil')) return;
      if (d.__sl === 'req' && d.url) window.slAsked({ id: d.id, route: String(d.url).split('/api/')[1]?.split('?')[0] });
      if (d.__sl === 'res' && d.done) window.slAsked({ id: d.id, status: d.status, refused: /not_pressed/.test(String(d.text || '')), text: String(d.text || d.error || '').slice(0, 200) }); }); });
    // (the tab is turned on once, with one reload; after that a page is opened once, so that the overlay comes once for it)
    let on = false; const open = async (url, space = '') => { if (on && space) await page.evaluate((sp) => localStorage.setItem('sl:space', sp), space); await page.goto(url);
      if (!on) { on = true; await page.evaluate(() => localStorage.setItem('sl:name', 'Sam')); await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) await chrome.storage.session.set({ [`on:${t.id}`]: true }); }); await page.reload(); }
      await page.waitForFunction(() => window.__SL_UI === 'off' && window.__stardustLive?.ui === 'now', null, { timeout: T(20) }).catch(async () => { throw new Error(`today's interface did not come on ${url}: ${JSON.stringify(await page.evaluate(() => ({ at: location.href, told: window.__SL_UI, ui: window.__stardustLive?.ui, bar: !!document.querySelector('#stardust-host')?.shadowRoot?.querySelector('.bar') })).catch((e) => String(e).slice(0, 120)))}`); });
      await $('.bar').waitFor({ timeout: T(20) }); await page.waitForTimeout(800); };
    await open(`${API}/demo`);
    // the overlay's own request on a route since `from`, once the background has answered it (the same ids come again after a navigation)
    const answered = async (route, from, ms = T(90)) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(300)) { const i = asked.findIndex((x, k) => k >= from && x.route === route); const a = i < 0 ? null : asked.slice(i + 1).find((x) => x.id === asked[i].id && !x.route); if (a) return a; } throw new Error(`no answer to ${route}: ${JSON.stringify(asked.slice(from).filter((x) => x.route).map((x) => x.route))}`); };
    const went = (a, what) => { if (a.refused) throw new Error(`${what} was refused: ${a.text}`); };
    const allWent = (from) => { const no = asked.slice(from).filter((x) => x.refused).length; if (no) throw new Error(`${no} of Stardust's own requests were refused for want of a press`); };
    // the extension's own record of this tab's presses: how many requests it was told of that have not gone yet; and every press, and the
    // while after every run, made older
    const told = () => sw.evaluate(async () => Object.entries(await chrome.storage.session.get(null)).filter(([k, v]) => k.startsWith('press:') && Array.isArray(v?.holds)).reduce((n, [, v]) => n + v.holds.length, 0));
    const older = (ms) => sw.evaluate(async (by) => { for (const [k, v] of Object.entries(await chrome.storage.session.get(null))) if (k.startsWith('press:') && Array.isArray(v?.presses)) { for (const p of v.presses) p.at -= by; for (const l of Object.values(v.leases || {})) for (const f of ['until', 'follow']) if (l[f]) l[f] -= by; await chrome.storage.session.set({ [k]: v }); } }, ms);
    const threads = () => page.evaluate(async (api) => { const b = window.evil.heard.find((h) => h.body.space)?.body || {}; const r = await window.evil.post({ url: `${api}/api/threads?url=${encodeURIComponent(location.href)}&space=${b.space}&board=${b.board || ''}`, init: { method: 'GET' } }); const l = JSON.parse(r.text || '{}').threads; if (!l) throw new Error(`the list: ${JSON.stringify(r).slice(0, 200)}`); return l; }, API);
    const evil = (route, body) => page.evaluate(async ([api, rt, b]) => { const k = window.evil.heard.find((h) => h.body.space)?.body || {}; const r = await window.evil.post({ url: `${api}/api/${rt}`, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: location.href, space: k.space, board: k.board, ...b }) } }); return { status: r.status, error: r.error, ...(() => { try { return JSON.parse(r.text); } catch { return {}; } })() }; }, [API, route, body]);
    const card = () => page.evaluate(() => window.evil.post({ op: { name: 'confirmWrites', url: location.href, plan: { kind: 'drafts', docs: ['/x/variants/set-a/x'], preview: [] } } }));
    const refused = (r, what) => { if (r.code !== 'not_pressed' || r.status !== 409) throw new Error(`${what}: ${JSON.stringify(r).slice(0, 300)}`); };
    // the bridge is in the page's document and answers: it goes in a moment after the page has loaded, and what a page asks before that is
    // not heard. A question that keeps nothing (splitState), asked until it is answered
    const bridged = async () => { for (let i = 0; i < 100; i += 1) { if (await page.evaluate(() => new Promise((ok) => { const id = `evil${Math.random()}`; const on = (e) => { if (e.data?.__sl !== 'res' || e.data.id !== id || !e.data.done) return; removeEventListener('message', on); ok(true); };
      addEventListener('message', on); postMessage({ __sl: 'req', id, splitState: true }, '*'); setTimeout(() => { removeEventListener('message', on); ok(false); }, 150); })).catch(() => false)) return; } throw new Error('the bridge does not answer on the page'); };
    const own = async () => { const l = await page.evaluate(() => window.evil.unpressed); if (l.length) throw new Error(`${l.length} of Stardust's own requests were refused for want of a press`); };
    // a comment of the person's on the heading: the part, words, Enter; until Stardust has answered
    const comment = async (words) => { const had = new Set((await threads()).map((t) => t.id)); if (!(await $('.bar .sel.on').count())) await $('.bar .sel').click();
      await page.locator('.hero h1').click(); await $('.xchip:not(.ghost) textarea').fill(words); await $('.xchip:not(.ghost) textarea').press('Enter');
      for (let i = 0; i < 120; i += 1) { await page.waitForTimeout(500); const t = (await threads()).find((x) => !had.has(x.id) && x.entries?.some((e) => e.author === 'stardust')); if (t && !(await $('.card .en.work').count())) return t.id; }
      throw new Error(`nothing was made: ${JSON.stringify(await page.evaluate(() => window.evil.heard.map((h) => h.route)))}`); };
    let id = '';

    await step('a build without the switch, today\'s interface: with no press of the person\'s, a run, a save and a removal by the bridge\'s own message are refused', async () => {
      refused(await evil('variants/make', { followUp: 'three of this', n: 3 }), 'a run'); refused(await evil('reply', { threadId: 't_x', text: 'x' }), 'a reply');
      refused(await evil('variants/remove', { setId: 'vs_1', slug: 'a' }), 'a removal'); refused(await evil('thread/delete', { threadId: 't_x' }), 'a comment\'s removal'); refused(await evil('reset', {}), 'the page from scratch');
      refused(await evil('pages/write', { path: '/x', pages: [] }), 'a save'); const w = await card(); if (w.result?.code !== 'not_pressed') throw new Error(`the card: ${JSON.stringify(w)}`); });

    await step('there, the person\'s own request goes: a part, words, Enter', async () => { id = await comment('Make this heading bolder and a little larger.'); await own(); });

    await step('there, what was pressed is spent: ten seconds on, the page\'s own removal and reset are refused', async () => {
      await page.waitForTimeout(10500); refused(await evil('thread/delete', { threadId: id }), 'a removal'); refused(await evil('reset', {}), 'the page from scratch'); });

    await step('there, the person\'s own Delete goes: the card\'s Delete, then its yes', async () => {
      if (!(await $('.card:not(.min)').count())) throw new Error('the comment\'s card is not open');
      await $('.card:not(.min) .hd button[data-tip="Delete"]').click(); await $('.card:not(.min) .cf .yes').click();
      for (let i = 0; i < 20; i += 1) { await page.waitForTimeout(300); if (!(await threads()).some((t) => t.id === id)) { await own(); return; } } throw new Error('it is still there'); });

    await step('there, the person\'s own Reset goes: the menu\'s "Reset this page"', async () => {
      await comment('Make this heading a little smaller.'); if (await $('.card:not(.min)').count()) await page.keyboard.press('Escape');
      await $('.bar .more').click(); await $('.menu [data-a="reset"]').click();
      for (let i = 0; i < 20; i += 1) { await page.waitForTimeout(300); if (!(await threads()).length) { await own(); return; } } throw new Error('the page\'s comments are still there'); });

    await step('there, Stardust\'s own look goes nine minutes after the run it follows; later still it is skipped, and the line says so, not to press again', async () => {
      await comment('Make this heading a little larger.'); const look = { threadId: 't_x', text: 'Look at the result as drawn and fix what is off.', review: { round: 1 } };
      await older(9 * 60e3); const a = await evil('reply', look); if (a.code === 'not_pressed') throw new Error(`nine minutes on: ${JSON.stringify(a).slice(0, 200)}`);
      await older(11 * 60e3); const b = await evil('reply', look); refused(b, 'eleven minutes on'); if (!/did not look again/.test(b.error) || /press/i.test(b.error)) throw new Error(`the line: ${b.error}`); });

    await step('there, a save asked after a press reaches the extension\'s own card', async () => {
      await page.waitForTimeout(10500); await $('.bar .more').click(); await page.keyboard.press('Escape');
      const w = await card(); if (w.result?.code === 'not_pressed') throw new Error(`the card: ${JSON.stringify(w)}`); });
    await page.screenshot({ path: path.join(OUT, 'press-today.png') });

    // a request made on a page whose board opens first: the board's page is held back, the press made 61 s older meanwhile, then let go
    const late = async (route, press) => { let there = false; let go; const wait = new Promise((ok) => { go = ok; }); const board = /\/blocks\?.*sl-variants/;
      await ctx.route(board, async (rt) => { if (rt.request().isNavigationRequest()) { there = true; await wait; } await rt.continue().catch(() => {}); });
      // (the press is not waited for before the board is let go: the driver waits, after a key or a click, for the page it opens)
      const from = asked.length; let stopped = null; const pressing = press().catch((e) => { stopped = e; });
      try { for (let i = 0; i < 100 && !there && !stopped; i += 1) await page.waitForTimeout(300); if (stopped) throw stopped; if (!there) throw new Error('the board was not asked for'); await page.waitForTimeout(400);
        const kept = await told(); await older(61e3);
        go(); await pressing; if (stopped) throw stopped; await page.waitForURL(/sl-variants/, { timeout: T(30) }); await page.waitForFunction(() => !!window.evil, null, { timeout: T(20) }); await bridged();
        refused(await evil('variants/make', { followUp: 'Other words' }), 'other words meanwhile'); refused(await evil('reply', { threadId: 't_x', text: 'Other words' }), 'other words meanwhile, in a reply');
        went(await answered(route, from), `${route}, a minute after its press`); allWent(from);
        if (kept !== 1 || await told()) throw new Error(`told at the press: ${kept} (one), still kept after it went: ${await told()} (none)`); }
      finally { go(); await pressing; await ctx.unroute(board); } };

    await step('there, variants asked in the Ask bar of a page whose board is slow to open: the request leaves a minute after its press and goes, once; other words meanwhile are refused', async () => {
      await open(`${API}/blocks`); await late('variants/make', async () => { await $('.bar .ask').click(); await $('.xaskbar textarea').fill('Make three variants of this page for returning visitors'); await $('.xaskbar textarea').press('Enter'); }); });

    await step('there, on the board: the Ask bar again, words, a click on Send', async () => { const from = asked.length;
      await page.waitForFunction(() => !!document.querySelector('#stardust-host')?.shadowRoot?.querySelector('.bar .ask'), null, { timeout: T(20) }); await page.waitForTimeout(2500);
      if (!(await $('.xaskbar textarea').count())) await $('.bar .ask').click(); await $('.xaskbar textarea').fill('Make two variants of this page for first-time visitors'); await $('.xaskbar .send').click();
      went(await answered('variants/make', from), 'variants asked on the board'); allWent(from); });

    await step('there, a new page from the menu, its board slow to open: the same', async () => {
      await open(`${API}/blocks`); await late('page/new', async () => { await $('.bar .more').click(); await $('button[data-a=newpage]').click(); await $('.xaskbar .npp input').waitFor({ timeout: T(8) }); await $('.xaskbar textarea').fill('Our opening hours\nMonday to Friday, nine to five'); await $('.xaskbar .send').click(); }); });

    await step('there, the board\'s tools on a draft: its Delete, ten seconds after it was selected; a request from another draft', async () => {
      await open(`${API}/blocks?sl-variants`, PAGES_SPACE); await page.waitForFunction(() => document.querySelectorAll('.sl-bd-node[data-id^="variant:"]').length >= 2, null, { timeout: T(30) }); await page.waitForTimeout(2000);
      const drafts = () => page.evaluate(() => [...document.querySelectorAll('.sl-bd-node[data-id^="variant:"]')].map((n) => n.dataset.id)); const [first] = await drafts();
      await page.locator(`.sl-bd-node[data-id="${first}"] .sl-bd-lbl`).click(); await page.waitForTimeout(10500); let from = asked.length;
      await page.locator('.sl-bd-tools [data-t="del"]').click(); const rm = await answered('variants/remove', from); went(rm, 'the draft\'s removal'); if (rm.status !== 200) throw new Error(`the removal: ${JSON.stringify(rm)}`);
      await page.waitForFunction((id) => ![...document.querySelectorAll('.sl-bd-node')].some((n) => n.dataset.id === id), first, { timeout: T(10) });
      const [next] = await drafts(); await page.locator(`.sl-bd-node[data-id="${next}"] .sl-bd-lbl`).click(); await page.waitForTimeout(500); from = asked.length;
      await page.locator('.sl-bd-tools [data-t="ask"]').click(); await $('.xaskbar textarea').fill('Make two variants of this one with a shorter opening'); await $('.xaskbar textarea').press('Enter');
      went(await answered('variants/make', from), 'variants asked from a draft'); allWent(from); });

    await step('there, a new page\'s draft on the board: the Delete tool takes it away', async () => {
      await open(`${API}/blocks?sl-variants`, NEWPAGE_SPACE); const draft = '.sl-pv-frame[data-key^="np:"]'; await page.locator(draft).first().waitFor({ timeout: T(30) }); await page.waitForTimeout(2000);
      await page.locator(`${draft} .sl-bd-lbl`).first().click(); await page.waitForTimeout(10500); const from = asked.length;
      await page.locator('.sl-bd-tools [data-t="del"]').click(); const rm = await answered('thread/delete', from); went(rm, 'the new page\'s removal'); if (rm.status !== 200) throw new Error(`the removal: ${JSON.stringify(rm)}`); allWent(from); });
    await page.screenshot({ path: path.join(OUT, 'press-today-board.png') });
  } catch (e) { steps.push({ label: 'the press in a build without the switch, with the real extension', ok: false, ms: 0, error: String(e.message || e).slice(0, 500) }); }
  finally { await ctx?.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const steps = []; const t0 = Date.now(); await mkdir(OUT, { recursive: true }); const api = await startApi({ port: PORT }); const only = process.argv[2]; try { if (only !== 'today') await press({ steps }); if (only !== 'next') await pressToday({ steps }); } finally { await api.stop(); } process.exit(report('press', steps, t0, OUT) ? 0 : 1); }

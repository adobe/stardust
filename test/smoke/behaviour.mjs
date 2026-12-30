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
// Drafts' behaviour in the real extension (packages/extension/code.js): Chrome's switch "Allow User Scripts" off, then on, in the new interface
// and in today's. Off: a change with a script, a draft with a look's script and a made block are drawn without it, it is said once with the way
// to the window that explains the switch, nothing runs. On, without loading the page again: all of it runs, in the tab, in the board's frames, in the
// extension's hidden frames. Also under a site's strict policy (a nonce), where no script element of ours could run. A page
// asks for nothing but names: its own texts run nowhere. And a draft's code can be read.
//   node test/smoke/behaviour.mjs [next|today]   (one pass alone; SMOKE_PORT: another port, this one takes the second after it)
import { chromium } from 'playwright'; import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
import { HERE, HEADED, PAGES_SPACE, T, allowUserScripts, fenced, inside, report, startApi, watch } from './harness.mjs'; import { SEEDED } from './seed-pages.mjs'; import { codeName } from '../../packages/extension/code.js';

const PORT = (Number(process.env.SMOKE_PORT) || 4394) + 2; const API = `http://127.0.0.1:${PORT}`; const OUT = path.join(HERE, 'out'); const AT = '2026-01-05T10:00:00.000Z';
const RUN = { id: 'p_ran', css: 'main { --sl-ran: 1; }', js: "window.ran = (window.ran || 0) + 1; document.querySelector('main').dataset.ran = '1'; window.__smPatches[PATCH_ID].stop = function () { window.stopped = 1; };" };
// a comment of the page's whose change has a script, beside what the seeds keep for /blocks
async function seed(state) { const f = path.join(state, `threads_u_127_0_0_1_${PORT}_blocks_${PAGES_SPACE}.json`); const l = JSON.parse(await readFile(f, 'utf8'));
  l.push({ id: 't_ran', kind: 'designer', selector: '.quote', offset: { x: 0.5, y: 0 }, label: 'Quote', createdAt: AT, entries: [{ id: 'e_ran1', author: 'designer', text: 'Count the visits', at: AT }, { id: 'e_ran2', author: 'stardust', text: 'Counted.', at: AT, proposal: { id: RUN.id, note: 'Counted', shown: true, ops: [{ op: 'style', css: RUN.css }, { op: 'script', js: RUN.js }] } }] }); await writeFile(f, JSON.stringify(l)); }
const until = async (f, ms, what) => { const t0 = Date.now(); let v; for (;;) { v = await f().catch((e) => ({ threw: String(e.message).slice(0, 200) })); if (v && !v.threw && !v.no) return v; if (Date.now() - t0 > ms) throw new Error(`${what}: ${JSON.stringify(v)}`); await new Promise((ok) => { setTimeout(ok, 200); }); } };
const must = (yes, what, got) => { if (!yes) throw new Error(`${what}: ${JSON.stringify(got)}`.slice(0, 600)); };

async function pass({ steps, ui }) { const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-behaviour-')); const ext = path.join(dir, 'ext'); let ctx = null; let dead = false; const name = ui ? 'the new interface' : 'today\'s interface';
  const step = async (label, f) => { if (dead) return; const s0 = Date.now(); try { await f(); steps.push({ label: `${name}: ${label}`, ok: true, ms: Date.now() - s0 }); } catch (e) { dead = true; steps.push({ label: `${name}: ${label}`, ok: false, ms: Date.now() - s0, error: String(e.message || e).slice(0, 700) }); } };
  try {
    await new Promise((ok, no) => { const p = spawn(process.execPath, [path.resolve(HERE, '../../packages/extension/build.mjs'), '--api', API, '--test-hosts', ...(ui ? ['--ui', ui] : []), '--out', ext], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`the extension did not build: ${err.slice(0, 300)}`)))); });
    ctx = await fenced(await chromium.launchPersistentContext(path.join(dir, 'profile'), { headless: !HEADED, channel: 'chromium', viewport: { width: 1440, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] }));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: T(15) }); await sw.evaluate(() => chrome.storage.local.set({ firstSeen: true, tourSeen: true, name: 'Sam' }));
    await ctx.addInitScript((sp) => { try { localStorage.setItem('sl:space', sp); localStorage.setItem('sl:name', 'Sam'); } catch { /* no storage */ } }, PAGES_SPACE);
    const page = await ctx.newPage(); const problems = watch(page, API); const $ = inside(page); const shot = (n) => page.screenshot({ path: path.join(OUT, `behaviour-${ui || 'today'}-${n}.png`) });
    const mark = () => sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) await chrome.storage.session.set({ [`on:${t.id}`]: true }); });
    const open = async (at) => { await page.goto(`${API}${at}`); await mark(); await page.reload(); await page.waitForFunction((w) => window.__stardustLive?.ui === w, ui ? 'next' : 'now', { timeout: T(20) }); };
    const ask = (m) => page.evaluate((msg) => new Promise((ok) => { const id = `t${Math.random()}`; addEventListener('message', (e) => { if (e.data?.__sl === 'res' && e.data.id === id && e.data.done) ok(e.data); }); postMessage({ __sl: 'req', id, ...msg }, '*'); setTimeout(() => ok({ silent: true }), 30000); }), m);
    const said = () => (ui ? $('.nx-hint') : $('.toastwrap .toast')).filter({ hasText: 'Drawn still' }); const ran = () => page.evaluate(() => ({ ran: window.ran || 0, on: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-ran').trim() === '1' }));
    const pieces = () => page.evaluate(() => { const d = [...document.querySelectorAll('.sl-pv-frame iframe')].map((f) => f.contentDocument?.querySelector('.teaser.clicky')).find(Boolean); return d ? { clicky: d.dataset.clicky || '', still: d.hasAttribute('data-sl-still') } : { no: 1 }; });
    const block = () => page.evaluate(() => { const b = document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial'); return b ? { made: b.dataset.direction || '', still: b.hasAttribute('data-sl-still') } : { no: 1 }; });
    const hidden = async () => { const r = await ask({ url: `${API}/api/block/replay`, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${API}/blocks`, space: PAGES_SPACE, block: 'quote', ops: [{ op: 'script', js: RUN.js }] }) } }); const { js } = JSON.parse(r.text || '{}'); must(js, 'no replay', r);
      const s = await ask({ op: { name: 'see', url: `${API}/blocks`, job: { made: { looks: [], blocks: [] }, drafts: [], block: { name: 'quote', pages: [{ url: `${API}/blocks`, label: 'Blocks' }], looks: [], revisions: [{ css: '' }], js } } } }); must(s.result?.via === 'hidden frames', 'not in the hidden frames', s); return s.result.block[`${API}/blocks`]; };

    await step('the switch off: a change with a script is on the page without it, said once, with the way to allow it', async () => { await open('/blocks'); await until(async () => { const r = await ran(); return r.on || { no: 1, ...r }; }, T(20), 'the change is not on the page');
      await said().waitFor({ timeout: T(10) }); must(!(await ran()).ran, 'the script ran', await ran()); must((await said().count()) === 1, 'said more than once', await said().allTextContents()); await shot('off'); });
    await step('off: the hidden frames, a draft on its board and a made block are drawn still, and marked so', async () => { must((await hidden()).replayed === 0, 'it ran in the hidden frames', await hidden());
      await open('/eds?sl-component=cards'); let b = await until(async () => { const x = await block(); return x.still ? x : { ...x, no: 1 }; }, T(30), 'the made block is not drawn still'); must(!b.made, 'its module ran', b);
      await open('/blocks?sl-variants'); b = await until(async () => { const x = await pieces(); return x.still ? x : { ...x, no: 1 }; }, T(30), 'the look is not marked still'); must(!b.clicky, 'the look\'s script ran', b); await page.waitForTimeout(700); await shot('off-board'); });
    await step('its button opens the window that explains; the switch turned on is seen there, and what is on the board runs without a reload', async () => {
      const [win] = await Promise.all([ctx.waitForEvent('page', { timeout: T(10) }), said().locator('button', { hasText: 'How to allow it' }).click()]); await win.waitForLoadState(); must(/\/behaviour\.html/.test(win.url()), 'another window', win.url());
      await win.getByText('It is off now.').waitFor({ timeout: T(5) }); await win.screenshot({ path: path.join(OUT, `behaviour-${ui || 'today'}-window.png`) }); await allowUserScripts(ctx, true);
      await win.getByText('It is on.').waitFor({ timeout: T(5) }); await until(async () => { const x = await pieces(); return x.clicky === '1' && !x.still ? x : { ...x, no: 1 }; }, T(15), 'the look did not run'); if (ui) must((await said().count()) === 0, 'still said', await said().allTextContents()); await shot('on-board'); });
    await step('on: the change\'s script runs in the page, once; the made block by its module; the replay in the hidden frames', async () => { await open('/blocks'); await until(async () => { const r = await ran(); return r.ran ? r : { ...r, no: 1 }; }, T(20), 'the script did not run'); await page.waitForTimeout(800); must((await ran()).ran === 1, 'it ran more than once', await ran()); must((await said().count()) === 0, 'said as if off', '');
      const h = await hidden(); must(h.replayed === 1, 'the replay did not run in the hidden frames', h); must(await sw.evaluate(async () => (await chrome.userScripts.getScripts()).length === 0), 'user scripts left behind', '');
      await open('/eds?sl-component=cards'); await until(async () => { const x = await block(); return x.made === '1' && !x.still ? x : { ...x, no: 1 }; }, T(30), 'the module did not run'); });
    await step('the same under a strict policy of the site\'s (a nonce), where a script element of ours would not run', async () => { await open('/blocks?policy=strict'); const strict = await page.evaluate(() => { const e = document.createElement('script'); e.textContent = 'window.loose = 1;'; document.body.append(e); return window.loose || 0; }); must(!strict, 'the policy is not there', strict); await until(async () => { const r = await ran(); return r.ran === 1 ? r : { ...r, no: 1 }; }, T(20), 'the script did not run');
      await open('/blocks?policy=strict&sl-variants'); await until(async () => { const x = await pieces(); return x.clicky === '1' ? x : { ...x, no: 1 }; }, T(30), 'the look did not run in the board\'s frame'); });
    await step('a page gets nothing run but what the server gave: its own text, a name for it, and what the server hands back of it', async () => { await open('/blocks'); await until(async () => ((await ran()).ran ? true : { no: 1 }), T(20), 'the page'); const mine = 'window.mine = 1;';
      for (const c of [{ need: [mine] }, { need: [codeName(mine)] }, { need: [{ code: mine }] }, { js: mine }, { need: [codeName(mine)], into: 'top' }]) await ask({ code: c });
      const r = await ask({ url: `${API}/api/block/replay`, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${API}/blocks`, space: PAGES_SPACE, block: 'quote', ops: [{ op: 'script', js: mine }] }) } }); const { js } = JSON.parse(r.text || '{}'); must(js, 'the server gave no replay', r); const back = await ask({ code: { need: [codeName(js), codeName(mine)] } });
      must(back.on === true && !back.got.length, 'a page\'s own code was taken', back); const seen = await page.evaluate((n) => [typeof window.mine, n.filter((x) => window.__slCode?.[x]).length], [codeName(js), codeName(mine)]); must(seen.join() === 'undefined,0', 'it is on the page', seen); });
    if (ui) await step('its code can be read: from the comment\'s menu', async () => { await $('.nx-pin').filter({ hasText: /^\d+$/ }).last().click(); await $('.nx-bar [data-n=changes]').click(); await $('.nx-card.open [data-k=more]').first().click();
      await $('.nx-moremenu [data-k="show-code"]').click(); await $('.codeshow pre').first().waitFor({ timeout: T(5) }); must((await $('.codeshow pre').first().textContent()).includes('window.ran = (window.ran || 0) + 1'), 'another text', ''); await shot('code'); await $('.codeshow [data-c=close]').click(); must((await $('.codeshow').count()) === 0, 'it stays', ''); });
    await step('no error of the overlay\'s on the way', async () => { must(!problems.length, 'problems', problems); });
    if (dead) { await shot('failed').catch(() => {}); }
  } catch (e) { steps.push({ label: `${name}: the extension with the switch off, then on`, ok: false, ms: 0, error: String(e.message || e).slice(0, 500) }); } finally { await ctx?.close().catch(() => {}); await rm(dir, { recursive: true, force: true }); } }

export async function behaviour({ steps, only = '' }) { await mkdir(OUT, { recursive: true }); const api = await startApi({ port: PORT, env: { SL_ON: 'next' } }); try { await seed(api.state); for (const ui of ['next', '']) if (!only || (only === 'next') === !!ui) await pass({ steps, ui }); } finally { await api.stop(); } }
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const steps = []; const t0 = Date.now(); await behaviour({ steps, only: /^(next|today)$/.test(process.argv[2] || '') ? process.argv[2] : '' }); process.exit(report('drafts\' behaviour', steps, t0, OUT) ? 0 : 1); }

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
// What the smoke's files share (run.mjs: today's interface; next.mjs: the one being built, docs/NEXT.md): the server each starts for
// itself, what a page is given before the overlay comes, the listeners that record a problem, and a step.
import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, rm, readdir } from 'node:fs/promises';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// The smoke's server (server.mjs: the open-source Node host with a fixed fake model) on a port, on a fresh state (a temp dir, filled by
// `seed(state)` when the file brings pages of its own), with the caller's environment and `env` over it (SL_ON, for instance)
export async function startApi({ port, env = {}, seed = null }) {
  const state = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-')); if (seed) await seed(state);
  const all = { ...process.env, ...env, PORT: String(port), HOST: '127.0.0.1', SL_STATE: state };
  const proc = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { env: all, stdio: ['ignore', 'pipe', 'pipe'] }); let log = '';
  proc.stderr.on('data', (d) => { log += d; }); proc.stdout.on('data', (d) => { log += d; });
  await new Promise((ok, no) => { const t = setTimeout(() => no(new Error(`the API did not start:\n${log}`)), 15000); proc.stdout.on('data', () => { if (/Stardust →/.test(log)) { clearTimeout(t); ok(); } }); proc.on('exit', () => no(new Error(log))); });
  console.log(log.trim().split('\n').map((l) => `  ${l}`).join('\n'));
  // (stopped: the server's log is read for a request off this machine that its own guard did not make (server.mjs); one is the
  // run's failure, with its address)
  return { state, stop: async () => { proc.kill(); await rm(state, { recursive: true, force: true });
    const left = [...new Set([...log.matchAll(/\[smoke\] a request off this machine was not made: (\S+)/g)].map((m) => m[1]))];
    if (left.length) throw new Error(`the smoke's server on ${port} asked for a host that is not this machine: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}`); } };
}

// what the extension sets before it injects: the page's globals (window.__SL_API, window.__SL_UI …) and the designer's name, so the name
// prompt stays away
export const before = (ctx, globals = {}, name = 'Sam') => ctx.addInitScript(({ globals: g, name: n }) => { Object.assign(window, g); try { localStorage.setItem('sl:name', n); } catch {} }, { globals, name });

// a page's problems, as they happen: an error from the overlay's own scripts, an answer of 500 or more or an error event from the API, a
// request that leaves this machine
export function watch(page, api, problems = []) {
  page.on('pageerror', (e) => { if (/\/(overlay|capture)\.js/.test(e.stack || '')) problems.push(`overlay error: ${e.message}`); });
  page.on('requestfinished', async (rq) => { const u = rq.url(); if (!u.startsWith(`${api}/api/`)) return; const r = await rq.response().catch(() => null); if (!r) return;
    const route = new URL(u).pathname.slice(5); if (r.status() >= 500) problems.push(`API ${r.status()} on ${route}`);
    if ((r.headers()['content-type'] || '').includes('event-stream')) { const body = await r.text().catch(() => ''); for (const l of body.split('\n')) if (l.includes('"type":"error"')) problems.push(`${route}: ${JSON.parse(l.slice(6)).message}`); } });
  page.on('request', (rq) => { const u = new URL(rq.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !/^(data|blob):$/.test(u.protocol)) problems.push(`a request off this machine: ${u.origin}`); }); // (blob: a block made in Stardust, its module loaded from this page's own memory)
  return problems;
}

// the overlay's own parts: a selector inside its host
export const inHost = (page) => (s) => page.locator(`#stardust-host ${s}`);

// A card's Undo, pressed as a person presses it (the new interface: no hook on window takes a step back). The panel is opened by its
// place on the toolbar when it is closed, the comment's card by a click on its row when it is folded, then its Undo is pressed with
// the mouse. `rest` (the default): the card is folded and the panel closed after, and the cursor is in no field, as before the press.
// Answers the button's word ("Undo", or "Redo" when the card's last step was taken back)
export async function cardUndo(page, tid, { timeout = 10000, rest = true } = {}) {
  const host = inHost(page);
  if (!(await page.evaluate(() => window.__slNext.panel().open))) await host('.nx-bar [data-n="changes"]').click();
  await host('.nx-panel.open').waitFor({ timeout }).catch(async () => { throw new Error(`the panel did not open for the card's Undo: ${JSON.stringify(await page.evaluate(() => ({ panel: window.__slNext.panel().open, shown: window.__slNext.panel().shown, ask: window.__slNext.ask().at, menu: !!window.__stardustLive.state.menu, visible: window.__stardustLive.state.visible, focus: document.getElementById('stardust-host').shadowRoot.activeElement?.className || '' })))}`); });
  const isOpen = () => page.evaluate((id) => window.__slNext.panel().cards.find((c) => c.id === id)?.open === true, tid);
  if (!(await isOpen())) {
    const at = await page.evaluate((id) => {
      const c = [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-panel .nx-card')].find((x) => x._tid === id);
      if (!c) return null;
      c.scrollIntoView({ block: 'nearest' });
      const b = (c.querySelector('.nx-fold-row') || c).getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }, tid);
    if (!at) throw new Error(`the panel has no card for the comment ${tid}`);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction((id) => window.__slNext.panel().cards.find((c) => c.id === id)?.open === true, tid, { timeout }).catch(() => { throw new Error(`the card of the comment ${tid} did not open on a click on its row`); });
  }
  const b = host('.nx-card.open [data-nx="undo"]');
  await b.waitFor({ timeout }).catch(() => { throw new Error(`the open card of the comment ${tid} has no Undo`); });
  const word = (await b.textContent()).trim();
  await b.click();
  if (!rest) return word;
  await page.waitForTimeout(200);
  if (await isOpen()) await page.keyboard.press('Escape');
  if (await host('.nx-panel.open').count()) {
    await host('.nx-panel .nx-panel-x').click();
    await host('.nx-panel.open').waitFor({ state: 'detached', timeout }).catch(async () => { throw new Error(`the panel did not close after the card's Undo: ${JSON.stringify(await page.evaluate(() => { const P = window.__slNext.panel(); return { panel: P.open, shown: P.shown, cards: P.cards.map((c) => ({ id: c.id, open: c.open, kind: c.kind, line: c.line })), ask: window.__slNext.ask().at, working: Object.keys(window.__stardustLive.state.working || {}).length }; }))}`); });
  }
  await page.evaluate(() => { document.getElementById('stardust-host').shadowRoot.activeElement?.blur(); document.activeElement?.blur?.(); });
  return word;
}

// a step: it fails on what it throws and on a problem recorded while it ran; its result joins `steps`, its picture goes to `out`
export function stepper({ page, problems, steps, out }) { let n = 0;
  return async (label, fn) => { const s0 = Date.now(); const before = problems.length;
    try { await fn(); if (problems.length > before) throw new Error(problems.slice(before).join('; ')); steps.push({ label, ok: true, ms: Date.now() - s0 }); }
    catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).split('\n')[0] }); throw e; }
    finally { await page.screenshot({ path: path.join(out, `${String(++n).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`) }).catch(() => {}); } };
}

// The steps each piece of the new interface brings: the files of a folder named NN-<piece>.mjs (or NNx-<piece>.mjs, the letter of the
// piece's pull request: 04c-undo-line.mjs), in name order, each exporting one
// function (its default) that is given what a step needs. `only` (NEXT_ONLY) keeps the files whose name holds one of its words, comma
// separated. A file is loaded when its turn comes, so one that does not load fails as its own step and the others still run
export async function pieces(dir, only = '') {
  const want = String(only || '').split(',').map((x) => x.trim()).filter(Boolean);
  const names = (await readdir(dir).catch(() => [])).filter((f) => /^\d\d[a-z]?-.+\.mjs$/.test(f)).sort();
  const mine = names.filter((f) => !want.length || want.some((w) => f.includes(w)));
  return mine.map((f) => ({
    name: f.replace(/\.mjs$/, ''),
    run: async (given) => {
      let mod = null;
      try { mod = await import(pathToFileURL(path.join(dir, f)).href); } catch (e) { throw new Error(`${f} did not load: ${String(e?.message || e).split('\n')[0]}`); }
      if (typeof mod.default !== 'function') throw new Error(`${f} exports no function as its default`);
      return mod.default(given);
    },
  }));
}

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
// What the overlay's smokes share (run.mjs: today's interface; next.mjs: the new one): their server on a fresh state, a page as the
// extension prepares it before it injects, what counts as a problem, and the step that takes a picture and says how long it took.
import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { seedPages, seedNewPage } from './seed-pages.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url)); export const PAGES_SPACE = 'sp_smokepages'; export const NEWPAGE_SPACE = 'sp_smokenewpage';
export const HEADED = process.argv.includes('--headed'); export const T = (s) => s * 1000;

// server.mjs on a port, its state a temp dir (nothing of yours is touched), `env` over this process's own
export async function startApi({ port, env: more = {} }) {
  const state = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-')); await seedPages(state, { port, space: PAGES_SPACE }); await seedNewPage(state, { port, space: NEWPAGE_SPACE });
  const env = { ...process.env, ...more, PORT: String(port), HOST: '127.0.0.1', SL_STATE: state };
  const proc = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] }); let log = '';
  proc.stderr.on('data', (d) => { log += d; }); proc.stdout.on('data', (d) => { log += d; });
  await new Promise((ok, no) => { const t = setTimeout(() => no(new Error(`the API did not start:\n${log}`)), 15000); proc.stdout.on('data', () => { if (/Stardust →/.test(log)) { clearTimeout(t); ok(); } }); proc.on('exit', () => no(new Error(log))); });
  console.log(log.trim().split('\n').map((l) => `  ${l}`).join('\n'));
  own(port);
  return { state, api: `http://127.0.0.1:${port}`, log: () => log, stop: async () => { proc.kill(); await rm(state, { recursive: true, force: true }); } };
}

// The smoke's browsers ask only the smoke's own servers: in a context that is fenced, a request to this computer (127.0.0.1, localhost) on
// a port the smoke did not start is refused. own(port) names a server the smoke started (startApi names its own); fenced(ctx) is called on
// every context before a page opens in it. The refusal comes before any handler a step gives for a request (ctx.route, page.route), so
// none of them answers or passes on such a request (run.mjs, press.mjs, wall.mjs, next.mjs and op-markup.mjs call it; forwarded.mjs has servers and
// contexts of its own and does not)
const OWN = new Set(); export const own = (port) => { OWN.add(Number(port)); return port; };
const LOCAL = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i;
const others = (url) => { if (!LOCAL.test(url)) return false; const u = new URL(url); return !OWN.has(Number(u.port) || (/^(https|wss):$/.test(u.protocol) ? 443 : 80)); };
export async function fenced(ctx) { const first = new Map();
  const wrap = (x) => { if (x.fencedRoutes) return; x.fencedRoutes = true; const route = x.route.bind(x); const unroute = x.unroute.bind(x);
    x.route = (url, handler, options) => { const h = (r, q) => (others(r.request().url()) ? r.abort() : handler(r, q)); first.set(handler, h); return route(url, h, options); };
    x.unroute = (url, handler) => unroute(url, handler && (first.get(handler) || handler)); };
  await ctx.route(LOCAL, (r) => (others(r.request().url()) ? r.abort() : r.fallback()));
  wrap(ctx); for (const page of ctx.pages()) wrap(page); ctx.on('page', wrap); return ctx; }

// Chrome's own switch for an extension, "Allow User Scripts" (packages/extension/code.js), turned on (or off) as the person does it on
// Chrome's page for the extension: drafts' behaviour runs only with it. Every smoke that has the extension turns it on; behaviour.mjs is the
// one that begins without it
export async function allowUserScripts(ctx, on = true) { const page = await ctx.newPage(); try { await page.goto('chrome://extensions');
  await page.evaluate(async (yes) => { const own = (await chrome.developerPrivate.getExtensionsInfo()).filter((x) => x.location === 'UNPACKED' || /stardust/i.test(x.name)); for (const x of own) await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: x.id, userScriptsAccess: yes }); }, on); } finally { await page.close(); } return ctx; }

// what the extension sets before it injects (`globals`: window.__SL_API …), and the designer's name, so the name prompt stays away
export const prepare = (ctx, globals) => ctx.addInitScript((g) => { Object.assign(window, g); try { localStorage.setItem('sl:name', 'Sam'); } catch {} }, globals);

// a page's problems: an error of the overlay's, an answer of 500 or more, an error a stream ended with, a request off this machine
export function watch(page, api, problems = []) {
  page.on('pageerror', (e) => { if (/\/(overlay|capture)\.js/.test(e.stack || '')) problems.push(`overlay error: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).map((l) => l.trim().replace(/^at |http\S*\//g, '')).join(' < ')}`); });
  page.on('requestfinished', async (rq) => { const u = rq.url(); if (!u.startsWith(`${api}/api/`)) return; const r = await rq.response().catch(() => null); if (!r) return;
    const route = new URL(u).pathname.slice(5); if (r.status() >= 500) problems.push(`API ${r.status()} on ${route}`);
    if ((r.headers()['content-type'] || '').includes('event-stream')) { const body = await r.text().catch(() => ''); for (const l of body.split('\n')) if (l.includes('"type":"error"')) problems.push(`${route}: ${JSON.parse(l.slice(6)).message}`); } });
  page.on('request', (rq) => { const u = new URL(rq.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !/^(data|blob):$/.test(u.protocol)) problems.push(`a request off this machine: ${u.origin}`); }); // (blob: a block made in Stardust, its module loaded from this page's own memory)
  return problems; }

// a locator inside the overlay
export const inside = (page) => (s) => page.locator(`#stardust-host ${s}`);

// step(label, fn): a problem met during it fails it, a failure ends what follows; a picture of the page is kept either way, as NN-label.png
export function stepper({ page, problems, steps, out, prefix = '' }) { let n = 0;
  return async (label, fn) => { const s0 = Date.now(); const before = problems.length;
    try { await fn(); if (problems.length > before) throw new Error(problems.slice(before).join('; ')); steps.push({ label, ok: true, ms: Date.now() - s0 }); }
    catch (e) { steps.push({ label, ok: false, ms: Date.now() - s0, error: String(e.message || e).split('\n')[0] }); throw e; }
    finally { await page.screenshot({ path: path.join(out, `${prefix}${String(++n).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`) }).catch(() => {}); } }; }

// the list at the end; true when every step passed
export function report(name, steps, t0, out) { const ok = steps.every((s) => s.ok);
  console.log(`${ok ? '✓' : '✗'} ${name} (${Math.round((Date.now() - t0) / 1000)} s)`);
  for (const s of steps) console.log(`   ${s.skipped ? '–' : s.ok ? '✓' : '✗'} ${s.label}  ${(s.ms / 1000).toFixed(1)} s${s.error ? `\n     ${s.error}` : ''}`);
  console.log(`\nScreenshots: ${path.relative(process.cwd(), out)}/`); return ok; }

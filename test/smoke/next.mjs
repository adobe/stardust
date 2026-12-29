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
// Stardust smoke test, the new interface (docs/NEXT.md): the overlay with its switch on, against servers of its own with the fixed fake model.
//   node test/smoke/next.mjs            every file of next.d/, in the order of their names
//   NEXT_ONLY=<text>                    only the files whose name holds it
//   NEXT_OUT=<folder>                   where the pictures go (out-next): each of several runs at one time needs one of its own
//   SMOKE_PORT=<n>                      its ports: n (a server that allows the new interface, SL_ON=next) and n + 1 (one that says no)
//   --headed                            watch it
// A file has a browser context, a page and an overlay's space of its own, so it finds nothing another file left (sl:ui: keys, comments) and
// passes alone as it does with the others. A step that fails ends its file; the next file runs. next-files.mjs says what a file may bring.
import { chromium } from 'playwright';
import path from 'node:path'; import { mkdir, rm } from 'node:fs/promises';
import { HERE, HEADED, T, fenced, inside, prepare, report, startApi, stepper, watch } from './harness.mjs';
import { load, nextServers, stepFiles } from './next-files.mjs';

const OUT = path.join(HERE, process.env.NEXT_OUT || 'out-next'); const PORT = Number(process.env.SMOKE_PORT) || 4404; const ONLY = process.env.NEXT_ONLY || '';
await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
const steps = []; const fail = (label, e) => steps.push({ label, ok: false, ms: 0, error: String(e?.message || e).split('\n')[0] });
const files = (await stepFiles()).filter((f) => f.includes(ONLY)); if (!files.length) fail(`no file of next.d/ holds "${ONLY}"`, 'nothing was run');
for (const p of (await nextServers()).problems) fail(`next.d/${p.split(':')[0]}`, p);

const env = { SMOKE_NEXT: '1', SL_OFF: '' };
const yes = await startApi({ port: PORT, env: { ...env, SL_ON: 'next' } });
const no = await startApi({ port: PORT + 1, env: { ...env, SL_ON: '' } }).catch(async (e) => { await yes.stop(); throw e; });
const browser = await chromium.launch({ headless: !HEADED, ...(process.env.SL_CHROME ? { channel: 'chrome' } : {}) });

// what a file gets. open(): another context, prepared as the first is (globals over the usual ones; what it opens is watched too).
// visit(path): a page of the server with the overlay added as the extension adds it (its two scripts), up and drawn
async function kit(file) { const problems = []; const contexts = [];
  const open = async ({ api = yes.api, globals = {}, width = 1440, height = 900, ...more } = {}) => {
    const ctx = await fenced(await browser.newContext({ viewport: { width, height }, ...more })); contexts.push(ctx); await prepare(ctx, { __SL_API: api, __SL_UI: 'next', ...globals });
    const page = await ctx.newPage(); watch(page, api, problems); const $ = inside(page);
    const ready = async () => { await page.waitForFunction(() => window.__stardustLive?.ready, null, { timeout: T(15) }); return page.evaluate(() => ({ ui: window.__stardustLive.ui, stopped: window.__stardustLive.stopped })); };
    const visit = async (where) => { await page.goto(`${api}${where}`); for (const f of ['capture.js', 'overlay.js']) await page.addScriptTag({ url: `${api}/${f}` }); return ready(); };
    const shadow = (fn, arg) => page.evaluate(([f, a]) => (0, eval)(`(${f})`)(document.querySelector('#stardust-host').shadowRoot, a), [String(fn), arg]); // fn(root, arg), in the page
    return { ctx, page, $, ready, visit, shadow, api }; };
  const first = await open(); const name = file.replace(/\.mjs$/, '');
  return { ...first, open, no: no.api, T, OUT, problems, step: stepper({ page: first.page, problems, steps, out: OUT, prefix: `${name}-` }), shot: (what, page = first.page) => page.screenshot({ path: path.join(OUT, `${name}-${what}.png`) }),
    close: () => Promise.all(contexts.map((c) => c.close().catch(() => {}))) }; }

const t0 = Date.now();
try { for (const f of files) { let steps1; try { steps1 = (await load(f)).default; if (typeof steps1 !== 'function') throw new Error('it exports no default function'); } catch (e) { fail(`next.d/${f} did not load`, e); continue; }
  const h = await kit(f); const had = steps.length;
  try { await steps1(h); if (steps.length === had) fail(`next.d/${f}`, 'it ran no step'); } catch (e) { if (steps.every((s, i) => i < had || s.ok)) fail(`next.d/${f}, outside its steps`, e); } finally { await h.close(); } } }
finally { await browser.close(); await yes.stop(); await no.stop(); }
process.exit(report('the new interface', steps, t0, OUT) ? 0 : 1);

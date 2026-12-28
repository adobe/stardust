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
// Stardust — the offscreen document's side of a look (FEEDBACK F31): it holds the page in a hidden frame, one page at a time, at 1440 or 390
// px, and asks the page's side (see-frame.js, which the background registers for the page's site while this is open) to draw, measure and
// picture. The frames are the page's own site, not this page's: all it can do with one is send it a step and take its answer. The steps
// are see-run.js's; the job comes from the background over a port it checks is this page's, and the answer goes back the same way.
import { runSee, Blocked, WIDTHS, HEIGHTS } from './see-run.js';

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms)); const frames = new Set(); const pending = new Map(); let seq = 0;
// a document nobody looks at is laid out only when asked: asked a few times a second, each frame keeps its size and its page its layout
setInterval(() => { for (const fr of frames) fr.el.getBoundingClientRect(); }, 200);
window.addEventListener('message', (e) => { const fr = [...frames].find((x) => x.el.contentWindow === e.source); if (!fr || e.origin !== fr.origin) return; const m = e.data || {};
  if (m.see === 'hello') { fr.fresh = true; const w = fr.onHello; fr.onHello = null; w?.(); }
  else if (m.see === 'done' && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.t); if (m.error) p.no(new Error(String(m.error))); else p.ok(m.result); } });

// the page in a frame of its own: there once its own side has said hello (it does as the page starts). A page that never does was sent
// elsewhere (a sign-in on another address), or will not be framed: the caller takes another route
async function open(url, dev) { const el = document.createElement('iframe'); const fr = { el, origin: new URL(url).origin, fresh: false, onHello: null }; frames.add(fr);
  el.style.cssText = `position:absolute;left:0;top:0;width:${WIDTHS[dev]}px;height:${HEIGHTS[dev]}px;border:0`;
  const hello = (ms) => new Promise((ok) => { if (fr.fresh) { ok(true); return; } const t = setTimeout(() => { fr.onHello = null; ok(false); }, ms); fr.onHello = () => { clearTimeout(t); ok(true); }; });
  const load = () => { fr.fresh = false; const loaded = new Promise((ok) => el.addEventListener('load', ok, { once: true })); el.src = url; if (!el.isConnected) document.body.append(el); el.getBoundingClientRect();
    return Promise.race([hello(30000), loaded.then(() => pause(3000)).then(() => fr.fresh)]); };
  const close = async () => { frames.delete(fr); el.remove(); };
  if (!(await load())) { await close(); throw new Blocked('the page did not open in a hidden frame (it refuses frames, or was sent to another address)', true); }
  const call = (fn, args = {}, ms = 30000) => new Promise((ok, no) => { const id = `c${++seq}`; const t = setTimeout(() => { pending.delete(id); no(new Error(`the page in the hidden frame did not answer (${fn})`)); }, ms);
    pending.set(id, { ok, no, t }); try { el.contentWindow.postMessage({ see: 'call', id, fn, args }, fr.origin); } catch (e) { clearTimeout(t); pending.delete(id); no(e); } });
  return { call, close, grow: async (h, w = 0) => { el.style.height = `${Math.max(HEIGHTS[dev], Math.round(h))}px`; el.style.width = `${w || WIDTHS[dev]}px`; el.getBoundingClientRect(); await pause(80); },
    picture: (rects, max) => call('picture', { rects, max }, 180000).catch(() => []),
    reload: async () => { if (!(await load())) throw new Blocked('the page did not open in a hidden frame (it refuses frames, or was sent to another address)', true); } }; }

const port = chrome.runtime.connect({ name: 'sl-see' });
port.onMessage.addListener(async (m) => { if (!m?.job) return;
  try { port.postMessage({ done: await runSee(m.job, { open, parallel: true, progress: (text) => port.postMessage({ progress: text }) }) }); }
  catch (e) { port.postMessage({ done: e?.blocked ? { blocked: String(e.message), refused: !!e.refused } : { error: String(e?.message || e).slice(0, 300) } }); } });

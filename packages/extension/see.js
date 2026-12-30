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
// Stardust — seeing a page without disturbing the person (FEEDBACK F31; BROWSER.md). The overlay asks the background to look at a set's
// drafts (the operation "see", for the tab's own site like every other): each is drawn on the page at 1440 and 390 px, checked as the gate
// checks, measured and pictured as the review does, and only results come back. The person's tab is not scrolled, resized or brought
// forward, and no tab opens beside it.
//   The default: hidden frames. An offscreen document (see.html) frames the page; the page's side (see-frame.js: the overlay's own drawing
//   and measuring code) is registered as a content script for the page's site only while a look runs, and wakes only inside that document's
//   frame. A site that refuses to be framed is let in for those frames alone: a session rule that takes its refusal (X-Frame-Options, and
//   nothing else: its Content-Security-Policy stays) off the answers to frames this extension's own page asks for, outside any tab.
//   The fallback: a background tab. A page the frames cannot show (its policy names who may frame it; or it is behind a login whose
//   cookie is not sent to a frame of another site's page, or sent elsewhere), or pictures asked to be exact: the page opened in a tab of a minimised window, driven and pictured with
//   Chrome's screenshot command (chrome.debugger). That needs the "debugger" permission, which the extension only may ask for: asked once,
//   in the extension's own window (pictures.html), when a page first needs it. Refused, or forbidden by a policy: no look from here, and
//   the overlay goes on as before (the board's own frames, the picture of the screen).
// One look at a time, and never while a skill runs: Chrome gives an extension one offscreen document (exclusive is ops.js's queue).
import { runSee, WIDTHS, HEIGHTS } from './see-run.js';

export const SEE_RULE = 990001; const SCRIPT = 'sl-see'; const CODES = 'sl-see-code'; const HOST = 'see.html';
const words = (e) => String(e?.message || e).slice(0, 300); const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/; const SLUG = /^[a-z0-9][a-z0-9._-]{0,120}$/i;
const madeOf = (m) => ({ looks: (Array.isArray(m?.looks) ? m.looks : []).filter((l) => NAME.test(l?.block || '') && NAME.test(l?.class || '')).slice(0, 40).map((l) => ({ block: l.block, class: l.class, css: str(l.css, 200000), js: str(l.js, 200000) })),
  blocks: (Array.isArray(m?.blocks) ? m.blocks : []).filter((b) => NAME.test(b?.name || '')).slice(0, 20).map((b) => ({ name: b.name, css: str(b.css, 200000), js: str(b.js, 200000) })) });
const int = (x, lo, hi, d) => (Number.isInteger(x) ? Math.max(lo, Math.min(hi, x)) : d);

// What a tab's overlay may ask to have looked at: its own page (the caller has checked the address is the tab's site), drafts as documents
// to draw on it, and written variants on the same site (its own address, or another branch of the same repository). Everything else is dropped
export function jobOf(raw, url, siteKey) { if (!raw || typeof raw !== 'object') return null; let page; try { page = new URL(url); } catch { return null; } if (!/^https?:$/.test(page.protocol)) return null;
  const site = siteKey(page.href); const mine = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) && (x.origin === page.origin || (!!site && site.startsWith('eds:') && siteKey(x.href) === site)) ? x.href.split('#')[0] : null; } catch { return null; } };
  const doc = (d) => { const html = str(d?.html, 1500000); if (html) return { html }; const u = d?.url ? mine(d.url) : null; return u ? { url: u } : null; };
  const drafts = []; for (const d of (Array.isArray(raw.drafts) ? raw.drafts : []).slice(0, 12)) { const what = doc(d); if (!what || !SLUG.test(d?.slug || '')) return null;
    drafts.push({ slug: d.slug, draft: !!what.html, ...what, from: Array.isArray(d.from) ? d.from.slice(0, 300).map((x) => (Number.isInteger(x) ? x : null)) : null,
      ...(d.on === 'phone' ? { on: 'phone' } : {}), looks: (Array.isArray(d.looks) ? d.looks : []).filter((l) => NAME.test(l?.block || '') && NAME.test(l?.class || '')).slice(0, 40).map((l) => ({ block: l.block, class: l.class })), blocks: (Array.isArray(d.blocks) ? d.blocks : []).filter((b) => NAME.test(b || '')).slice(0, 20) }); }
  let base = null; if (raw.base) { const what = doc(raw.base); if (!what) return null; base = { ...what, made: madeOf(raw.base.made) }; }
  const job = { url: page.href.split('#')[0], made: madeOf(raw.made), base, drafts };
  if (raw.next === true) job.next = true; // (the new interface asks: its measures)
  if (raw.gate === true && drafts.length) job.gate = true;
  if (raw.review && typeof raw.review === 'object' && drafts.length) job.review = { pieces: int(raw.review.pieces, 0, 12, 12), total: int(raw.review.total, 0, 18, 18), each: int(raw.review.each, 0, 4, 4), ...(raw.review.joins === true ? { joins: true } : {}), ...(raw.review.sizes === true ? { sizes: true } : {}) };
  if (raw.original && typeof raw.original === 'object') job.original = { pictures: int(raw.original.pictures, 1, 4, 3), ...(raw.original.phone === true ? { phone: true } : {}), ...(raw.original.sizes === true ? { sizes: true } : {}) };
  // a block's change checked on its pages (Save code): the pages on this site only, at most three
  if (raw.block && typeof raw.block === 'object' && NAME.test(raw.block.name || '')) { const pages = []; for (const pg of (Array.isArray(raw.block.pages) ? raw.block.pages : []).slice(0, 3)) { const u = pg?.url ? mine(pg.url) : null; if (!u) return null; pages.push({ url: u, label: str(pg.label, 120) }); }
    if (pages.length) job.block = { name: raw.block.name, pages, looks: madeOf({ looks: raw.block.looks }).looks, revisions: (Array.isArray(raw.block.revisions) ? raw.block.revisions : []).slice(0, 20).map((r) => ({ css: str(r?.css, 200000) })), js: str(raw.block.js, 200000) }; }
  return job.gate || job.review || job.original || job.block ? job : null; }
export const originsOf = (job) => [...new Set([job.url, job.base?.url, ...job.drafts.map((d) => d.url), ...(job.block?.pages || []).map((p) => p.url)].filter(Boolean).map((u) => new URL(u).origin))];
// the rule that lets a site into this extension's own frames, and no others: answers to frames asked for by this extension's page, outside
// any tab, for the looked-at hosts. A site's page in a tab, or a frame inside any page, keeps its refusal. X-Frame-Options is the one header
// taken off: a site's Content-Security-Policy is never removed, so a page whose policy refuses the frame is looked at another way (see)
export const ruleFor = (hosts, id) => ({ id: SEE_RULE, priority: 1, action: { type: 'modifyHeaders', responseHeaders: [{ header: 'x-frame-options', operation: 'remove' }] },
  condition: { tabIds: [-1], initiatorDomains: [id], requestDomains: hosts, resourceTypes: ['sub_frame'] } });

// code: drafts' behaviour (code.js): what the server gave of it, put into the hidden frames, or the background tab, as Chrome's user scripts.
// Without it, or with "Allow User Scripts" off, the drafts are drawn and measured without their behaviour, and what is seen says so
export function createSee({ exclusive, siteKey, before = async () => {}, ask = null, can = null, code = null, api = chrome }) {
  const owned = new Set(); let waiter = null;
  api.runtime.onConnect.addListener((port) => { if (port.name !== 'sl-see') return;
    if (port.sender?.tab || port.sender?.url !== api.runtime.getURL(HOST)) { port.disconnect(); return; } const w = waiter; waiter = null; if (w) w(port); else port.disconnect(); });
  const has = () => api.permissions.contains({ permissions: ['debugger'] }).catch(() => false);
  const closeDoc = () => api.offscreen.closeDocument().catch(() => {});
  const tidy = async () => { await api.scripting.unregisterContentScripts({ ids: [SCRIPT] }).catch(() => {}); try { await api.userScripts?.unregister({ ids: [CODES] }); } catch {} await api.declarativeNetRequest.updateSessionRules({ removeRuleIds: [SEE_RULE] }).catch(() => {}); };

  // the job's drafts' code, when Chrome lets it run (none: drawn without)
  const codesFor = async (job) => { try { return code && (await code.on()) ? await code.forLook(job) : new Map(); } catch { return new Map(); } };

  // the default route: the offscreen document's hidden frames
  async function hidden(job, progress) { const origins = originsOf(job); await before(); await closeDoc(); await tidy(); const got = new Promise((ok) => { waiter = ok; });
    try { await api.declarativeNetRequest.updateSessionRules({ removeRuleIds: [SEE_RULE], addRules: [ruleFor(origins.map((o) => new URL(o).hostname), api.runtime.id)] });
      await api.scripting.registerContentScripts([{ id: SCRIPT, matches: origins.map((o) => `${o}/*`), js: ['see-frame.js'], allFrames: true, runAt: 'document_start', world: 'MAIN', persistAcrossSessions: false }]);
      const codes = await codesFor(job); if (codes.size) await api.userScripts.register([{ id: CODES, matches: origins.map((o) => `${o}/*`), js: code.registered(codes, `chrome-extension://${api.runtime.id}`), allFrames: true, runAt: 'document_start', world: 'MAIN' }]).catch((e) => console.warn('[stardust] the drafts\' behaviour in the hidden frames', words(e)));
      await api.offscreen.createDocument({ url: HOST, reasons: ['IFRAME_SCRIPTING', 'DOM_SCRAPING'], justification: 'Draws a draft of the page in a hidden frame to check and picture it, without touching the tab.' });
      const port = await Promise.race([got, new Promise((ok) => setTimeout(() => ok(null), 20000))]); if (!port) { waiter = null; return { error: 'The hidden frames did not start.' }; }
      try { return await new Promise((resolve) => { let over = false; const done = (r) => { if (over) return; over = true; clearTimeout(t); resolve(r); }; const t = setTimeout(() => done({ error: 'Looking took too long (8 minutes).' }), 8 * 60e3);
        port.onMessage.addListener((m) => { if (m?.progress) progress?.({ text: String(m.progress).slice(0, 200) }); else if (m?.done) done(m.done); });
        port.onDisconnect.addListener(() => done({ error: 'The hidden frames closed.' })); port.postMessage({ job }); }); }
      finally { try { port.disconnect(); } catch {} } }
    catch (e) { return { error: words(e) }; } finally { waiter = null; await closeDoc(); await tidy(); } }

  // the fallback: a background tab in a minimised window, under Chrome's screenshot command
  async function inTab(job, progress) { const source = `window.__slSeeTab = true;\n${await (await fetch(api.runtime.getURL('see-frame.js'))).text()}`;
    const win = await api.windows.create({ url: 'about:blank', focused: false, state: 'minimized' }).catch(() => api.windows.create({ url: 'about:blank', focused: false, width: 1440, height: 900 }));
    const tabId = win.tabs[0].id; owned.add(tabId); const target = { tabId }; const send = (method, params = {}) => api.debugger.sendCommand(target, method, params); let attached = false;
    const loaded = (ms) => new Promise((ok) => { const t = setTimeout(end, ms); function end() { clearTimeout(t); api.debugger.onEvent.removeListener(on); ok(); } function on(src, method) { if (src.tabId === tabId && method === 'Page.loadEventFired') end(); } api.debugger.onEvent.addListener(on); });
    try { await api.debugger.attach(target, '1.3'); attached = true; await send('Page.enable'); await send('Page.addScriptToEvaluateOnNewDocument', { source });
      const open = async (url, dev) => { const size = (h, w = 0) => send('Emulation.setDeviceMetricsOverride', { width: w || WIDTHS[dev], height: Math.max(HEIGHTS[dev], Math.round(h || 0)), deviceScaleFactor: 1, mobile: false });
        const go = async () => { await size(0); const w = loaded(30000); await send('Page.navigate', { url }); await w; if (codes.size) await code.install({ tabId }, codes); }; const codes = await codesFor(job); await go();
        const call = async (fn, args = {}, ms = 30000) => { const r = await Promise.race([send('Runtime.evaluate', { expression: `window.__slSee ? window.__slSee.call(${JSON.stringify(fn)}, ${JSON.stringify(args)}) : { error: 'the page is not ready' }`, awaitPromise: true, returnByValue: true }), new Promise((ok) => setTimeout(() => ok(null), ms))]);
          const v = r?.result?.value; if (!v) throw new Error(`the page in the background tab did not answer (${fn})`); if (v.error) throw new Error(v.error); return v.result; };
        const picture = async (rects, max) => { const out = []; for (const r of rects) { const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: true, clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: Math.min(1, max / Math.max(r.w, r.h)) } }).catch(() => null); out.push(shot?.data || null); } return out; };
        return { call, picture, grow: size, reload: go, close: async () => {} }; };
      return await runSee(job, { open, progress: (text) => progress?.({ text }) }); }
    finally { if (attached) await api.debugger.detach(target).catch(() => {}); owned.delete(tabId); await api.windows.remove(win.id).catch(() => {}); } }

  const guarded = async (fn) => { try { return await fn(); } catch (e) { return e?.blocked ? { blocked: words(e), refused: !!e.refused } : { error: words(e) }; } };
  // the operation. Its answer: what was seen and how (via: hidden frames, or a background tab), or an error with, where the person can do
  // something about it, what to say (left) and what they answered when asked (asked)
  async function see({ url, job: raw }, progress, tab) { const t0 = Date.now(); const job = jobOf(raw, url, siteKey); if (!job) return { error: 'Nothing to look at.' };
    // (a hidden frame of a site, its script and its cookies need the site: one Stardust was not given is looked at on the board instead)
    if (can && !(await can(originsOf(job)))) return { error: 'no access to the site', ms: Date.now() - t0, left: 'Stardust was not given this site, so it cannot look at the drafts in the background: it looks at the screen instead. The extension\'s options give it (Site access).' };
    const { seeExact, seeAsked } = await api.storage.local.get(['seeExact', 'seeAsked']); let leave = await has();
    let r = leave && seeExact && (job.review || job.original) ? { blocked: 'exact pictures are asked for' }
      : await exclusive(() => guarded(() => hidden(job, progress)));
    let via = 'hidden frames'; let asked = '';
    if (r?.blocked) { const why = r.blocked;
      if (!leave && ask && seeAsked !== 'no') { asked = await ask(tab, why).catch(() => 'no'); if (asked === 'no' || asked === 'refused') await api.storage.local.set({ seeAsked: 'no' }); leave = await has(); }
      if (!leave) return { error: why, asked, ms: Date.now() - t0, left: `Stardust's hidden frames cannot show this page (${why})${asked === 'refused' ? ', and Chrome did not give its screenshot permission (it may be forbidden here)' : asked === 'no' || seeAsked === 'no' ? ', and looking in a background tab is turned off (the extension\'s options turn it on)' : ''}: it looks at the screen instead.` };
      progress?.({ text: 'Looking in a background tab…' }); r = await exclusive(() => guarded(() => inTab(job, progress))); via = 'a background tab';
      if (r?.blocked || r?.error) return { error: r.blocked || r.error, asked, ms: Date.now() - t0, left: `The page could not be seen in a background tab either (${r.blocked || r.error}): Stardust looks at the screen instead.` }; }
    return r?.error ? { error: r.error, ms: Date.now() - t0 } : { ...r, via, asked, ms: Date.now() - t0 }; }
  return { see, owns: (tabId) => owned.has(tabId), has, hidden, inTab }; }

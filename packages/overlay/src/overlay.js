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
/* Stardust — the overlay. One classic script, host-agnostic: injected by the extension (main world) or appended by the viewer.
   Nothing here edits the page's source. Changes are DOM patches applied in the browser and persisted by the API as views. */
(function () {
  const script = document.currentScript; const VERSION = '0.1.0'; const PRIOR_STARDUST = window.Stardust; const PRIOR_STARDUST_METHODS = PRIOR_STARDUST && ['mount', 'use'].map((k) => [k, Object.getOwnPropertyDescriptor(PRIOR_STARDUST, k)]); const KEEP_STARDUST = !!window.__stardustLive && (window.__stardustLive.forwarded || script?.dataset.auth === 'forwarded');
  const restorePriorStardust = () => { if (!PRIOR_STARDUST) return; for (const [k, d] of PRIOR_STARDUST_METHODS) { if (d) Object.defineProperty(PRIOR_STARDUST, k, d); else delete PRIOR_STARDUST[k]; } window.Stardust = PRIOR_STARDUST; };
  let mounted = null; let publishedMount = null;
  // add-ons (Stardust.use(addon)): features a server module brings, each a script of its own (packages/overlay/README.md, "Add-ons").
  // Registered before or after mount; one registered before this script ran waits in window.__slAddons
  const ADDONS = []; const ADDON_FILES = new Set(); const API_ASSETS = new Set(); let addonUse = null;
  const use = (a) => { if (!a || !a.name || typeof a.setup !== 'function' || ADDONS.some((x) => x.name === a.name)) return; ADDONS.push(a); addonUse?.(a); };
  // what the page says when nothing calls mount(): the extension's globals, a script tag's data-attributes
  const fromPage = () => ({ api: window.__SL_API || script?.dataset.api || '', mode: script?.dataset.mode || window.__SL_MODE || '', transport: window.__SL_BRIDGE ? 'bridge' : 'fetch',
    user: { name: window.__SL_NAME || '' }, code: window.__SL_CODE || '', model: window.__SL_MODEL || '', effort: window.__SL_EFFORT || '', board: window.__SL_BOARD || '', pageUrl: window.__SL_PAGE_URL || '', ...(script?.dataset.auth === 'forwarded' ? { auth: 'forwarded' } : {}) });
  // Stardust.mount(options): { api, mode ('extension' | 'viewer' | 'app'), transport ('fetch' | 'bridge'), fetch, headers, user: { name }, code,
  // model, effort, board, pageUrl, off: [features to hide], auth: false | 'forwarded' | { signIn, required, label } } — see packages/overlay/README.md
  function start(O) {
  if (window.__stardustLive) {
    if (O.auth === 'forwarded' && !window.__stardustLive.forwarded) { if (window.__stardustLive !== mounted && window.Stardust?.mount === publishedMount) restorePriorStardust(); if (!window.__stardustForwardedConflict) { window.__stardustForwardedConflict = true; console.warn('[stardust] another overlay is on this page: the forwarded copy did not mount'); } return window.__stardustLive; }
    window.__stardustLive.toggle(); return window.__stardustLive; }
  const here = location.origin;
  const own = (() => { try { return script?.src ? new URL(script.src).origin : null; } catch { return null; } })();
  const API = (O.api || own || (location.port === '4330' ? here : 'http://127.0.0.1:4330')).replace(/\/$/, '');
  const ASSETS = API; const MODE = O.mode || 'extension'; const FORWARDED = O.auth === 'forwarded';
  const assetAddress = (path) => { const url = `${ASSETS}${path}`; try { API_ASSETS.add(new URL(url, location.href).pathname); } catch {} return url; };
  // the transport: through the extension's bridge, or fetch (the host's own, which may add its auth, and its headers on every API call)
  const BRIDGE = !FORWARDED && O.transport === 'bridge'; const FETCH = typeof O.fetch === 'function' ? O.fetch : (...a) => fetch(...a); const XH = O.headers && typeof O.headers === 'object' ? O.headers : {};
  const PAGE_URL = () => O.pageUrl || window.__SL_PAGE_URL || '';
  const firstName = (v) => { const w = String(v || '').trim().split(/\s+/)[0] || ''; return w ? w[0].toUpperCase() + w.slice(1) : ''; };
  // a designer who has not signed in or given a name is "You" on their own comments, with a small star as avatar (an avatar of their own is coming)
  const AUTHOR = { name: firstName(localStorage.getItem('sl:name')) || firstName(O.user?.name), get initials() { return this.name ? this.name[0].toUpperCase() : '✦'; } };
  // the redesign pane of a split is another site: the designer's name comes with it
  if (!AUTHOR.name) { try { const n = firstName(JSON.parse(decodeURIComponent((location.hash.match(/sl-split=([^&]*)/) || [])[1] || '%7B%7D')).name); if (n) { AUTHOR.name = n; localStorage.setItem('sl:name', n); } } catch {} }
  // who speaks on the page: the designer, OpTel (the site's memory, data) and Stardust (the design agent). Old entries say 'memory' = OpTel.
  const agentOf = (who) => (who === 'memory' || who === 'optel' ? 'optel' : who === 'stardust' ? 'stardust' : 'designer');
  /* ---------- add-ons: the hooks of the ones set up (addonSetup, at boot once the server says which features are on) ---------- */
  const AD = { on: [] };
  const hooks = (name, ...a) => AD.on.flatMap((x) => { const f = x.hooks?.[name]; if (typeof f !== 'function') return []; try { return [f(...a)]; } catch (e) { console.error(`[stardust] ${x.a.name}.${name}`, e); return []; } });
  const hookHtml = (name, ...a) => hooks(name, ...a).filter((h) => typeof h === 'string').join('');
  const hookFirst = (name, ...a) => hooks(name, ...a).find((h) => h != null && h !== false) ?? null;
  // work an add-on holds live (an open session in another tool) becomes a change first: before a reply, a resolve, a save
  const keepLive = (tid) => Promise.all(hooks('keep', tid)).catch(() => {});

  /* ---------- patches: declarative DOM changes, reversible ---------- */
  const P = (window.__slPatches = window.__slPatches || {}); window.__slStop = window.__slStop || {};
  // A patch waits for what it changes: every element its ops name must exist, and a header or footer it touches must be loaded
  // (EDS fills them after the page, replacing their content: anything inserted before would be wiped). Up to 15 s, then it applies.
  const chromeLoaded = (el) => { const c = el?.closest?.('header, footer'); if (!c) return true; return c.children.length > 0 && !c.querySelector('[data-block-status]:not([data-block-status="loaded"])'); };
  function patchReady(patch) { for (const o of patch.ops || []) { const sel = o.op === 'insert' ? o.parent : o.op === 'move' ? o.parent : o.target; if (!sel || o.op === 'style' || o.op === 'script') continue;
      if (/\[data-slp=/.test(sel)) continue; // marked by this patch's own attr ops
      let el; try { el = document.querySelector(sel); } catch { continue; } if (!el || !chromeLoaded(el)) return false; if (o.op === 'move' && !/\[data-slp=/.test(o.target)) { try { if (!document.querySelector(o.target)) return false; } catch {} } } return true; }
  const waiting = {};
  // pages measure themselves once (where each fade-in sits, how tall a scroll stage is) and again on resize: after a change moves or
  // resizes things, one resize event has them measure the page as it is now (else a moved section's cards stay invisible)
  // the page's sections numbered in document order before any change: a version that reorders them is saved as the document's sections
  // reordered (EDS: one decorated .section per authored section; panels a block pulls in stay nested, in order)
  const stampSections = () => { if (stampSections.done) return; const all = [...document.querySelectorAll('main .section')]; if (!all.length) return; stampSections.done = true; all.forEach((x, i) => x.setAttribute('data-sl-n', String(i))); };
  const remeasure = () => { clearTimeout(remeasure.t); remeasure.t = setTimeout(() => window.dispatchEvent(new Event('resize')), 50); };
  // the wall: a change applied or taken off in one of its frames (or the page under them) goes to the others (not the check's or the plan's own, nor one that came from there).
  // It carries how far the change reaches (PROMPT-SCOPE-LEVELS.md) and the page it was made on: the extension sends an element-level change to the frames showing
  // the same page only (a selector by position would hit an unrelated section elsewhere), a block or style change to every frame
  let WALL_IN = false; const wallOut = (data) => { if (BRIDGE && !WALL_IN) window.postMessage({ __sl: 'wall-out', data: { ...data, from: location.pathname } }, '*'); };
  // a canvas frame being built and decorated (cvFrame, cvShow): the overlay's doing, never a script's effect to undo with its change
  const cvBuilding = (n) => n.classList?.contains('sl-cv-cell') || !!n.closest?.('.sl-cv-cell[data-sl-building]');
  function applyPatch(patch, force) { if (P[patch.id]) return; if (!force && waiting[patch.id]) return; const level = patch.level || levelOf(patch.id); if (!force) wallOut({ type: 'wall-apply', patch: JSON.parse(JSON.stringify(patch)), level });
    if (!force && !patchReady(patch)) { const t0 = Date.now(); waiting[patch.id] = new MutationObserver(() => { if (patchReady(patch) || Date.now() - t0 > 15000) { waiting[patch.id].disconnect(); clearTimeout(waiting[patch.id].t); delete waiting[patch.id]; applyPatch(patch, true); } });
      waiting[patch.id].observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-block-status'] }); waiting[patch.id].t = setTimeout(() => { if (!waiting[patch.id]) return; waiting[patch.id].disconnect(); delete waiting[patch.id]; applyPatch(patch, true); }, 15000); return; } stampSections(); patchedAt = Date.now(); const rec = { nodes: [], attrs: [], id: patch.id, mut: [], added: [], patch, level };
    // anything a script changes in the DOM (inline styles, classes, attributes, added nodes) is recorded for a clean revert. Only a script or a
    // click changes the DOM indirectly: for the other ops nothing is recorded, else a patch applied while the page still decorates its blocks
    // would count the page's own work as its (and take it away when switched off; seen with a style patch applied at load)
    const indirect = (patch.ops || []).some((o) => o.op === 'script' || o.op === 'click');
    const seen = new Set(); const mo = new MutationObserver((list) => { if (!indirect) return; for (const m of list) { if (m.type === 'attributes') { const k = m.attributeName; if (ours(m.target) || m.target.closest?.('[data-sl-patch]')) continue; const key = `${k}|${rec.mut.length}`; if (![...rec.mut].some((x) => x.el === m.target && x.name === k)) rec.mut.push({ el: m.target, name: k, old: m.oldValue }); } else if (m.type === 'childList') for (const n of m.addedNodes) if (n.nodeType === 1 && !ours(n) && !n.hasAttribute('data-sl-patch') && !rec.nodes.includes(n) && !rec.moved?.has(n) && !cvBuilding(n)) rec.added.push(n); } });
    if (indirect) mo.observe(document.documentElement, { attributes: true, attributeOldValue: true, subtree: true, childList: true }); rec.stopObserving = () => { try { mo.takeRecords().length && mo.callback; } catch {} mo.disconnect(); }; setTimeout(() => mo.disconnect(), 1500);
    for (const o of patch.ops || []) { try {
      if (o.op === 'insert') { const parent = document.querySelector(o.parent); if (!parent) continue; const tpl = document.createElement('template'); tpl.innerHTML = String(o.html || '').trim(); const nodes = [...tpl.content.childNodes]; nodes.forEach((n) => n.nodeType === 1 && n.setAttribute('data-sl-patch', patch.id)); const frag = document.createDocumentFragment(); nodes.forEach((n) => frag.appendChild(n));
        if (o.position === 'afterbegin') parent.insertBefore(frag, parent.firstChild); else if (o.position === 'beforebegin') parent.parentNode.insertBefore(frag, parent); else if (o.position === 'afterend') parent.parentNode.insertBefore(frag, parent.nextSibling); else parent.appendChild(frag); rec.nodes.push(...nodes.filter((n) => n.nodeType === 1)); }
      else if (o.op === 'style') { try { const sh = new CSSStyleSheet(); sh.replaceSync(o.css || ''); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; rec.sheets = rec.sheets || []; rec.sheets.push(sh); } catch { const s = document.createElement('style'); s.setAttribute('data-sl-patch', patch.id); s.textContent = o.css || ''; document.head.appendChild(s); rec.nodes.push(s); } }
      else if (o.op === 'attr') { document.querySelectorAll(o.target).forEach((el) => { const snap = {}; for (const k of [...Object.keys(o.set || {}), ...(o.remove || [])]) snap[k] = el.getAttribute(k); rec.attrs.push({ el, snap }); for (const [k, v] of Object.entries(o.set || {})) el.setAttribute(k, v); for (const k of o.remove || []) el.removeAttribute(k); }); }
      // structure: move page elements, or wrap siblings in a new element (a carousel track, a grid); content is never copied or lost
      else if (o.op === 'move' || o.op === 'wrap') { const els = [...document.querySelectorAll(o.target)].filter((el) => !ours(el)); if (!els.length) continue; rec.moves = rec.moves || []; rec.moved = rec.moved || new Set();
        const take = (el) => { rec.moves.push({ el, parent: el.parentNode, next: el.nextSibling }); rec.moved.add(el); };
        if (o.op === 'move') { const ref = document.querySelector(o.parent); if (!ref) continue; const pos = o.position || 'beforeend';
          for (const el of pos === 'afterbegin' || pos === 'afterend' ? [...els].reverse() : els) { take(el); if (pos === 'afterbegin') ref.insertBefore(el, ref.firstChild); else if (pos === 'beforebegin') ref.parentNode.insertBefore(el, ref); else if (pos === 'afterend') ref.parentNode.insertBefore(el, ref.nextSibling); else ref.appendChild(el); } }
        else { const tpl = document.createElement('template'); tpl.innerHTML = String(o.html || '<div></div>').trim(); const w = tpl.content.firstElementChild; if (!w) continue; w.setAttribute('data-sl-patch', patch.id);
          els[0].parentNode.insertBefore(w, els[0]); rec.nodes.push(w); const inner = (o.into && w.querySelector(o.into)) || w; for (const el of els) { take(el); inner.appendChild(el); } } }
      // a text node's words or styled spans, or an element's markup (an icon redrawn elsewhere); put back on removal
      else if (o.op === 'content') { const el = document.querySelector(o.target); if (!el) continue; rec.content = rec.content || [];
        if (o.index != null) { const tn = el.childNodes[o.index]; if (!tn || tn.nodeType !== 3) continue; const c = { tn, text: tn.nodeValue }; if (o.html != null) { const tpl = document.createElement('template'); tpl.innerHTML = o.html; c.added = [...tpl.content.childNodes]; tn.after(...c.added); tn.nodeValue = ''; } else tn.nodeValue = o.text ?? ''; rec.content.push(c); }
        else { rec.content.push({ el, html: el.innerHTML, viewBox: el.getAttribute('viewBox') }); if (o.viewBox) el.setAttribute('viewBox', o.viewBox); el.innerHTML = o.html ?? ''; } }
      // a component the page's script drives (a tab, a carousel dot): its own control clicked; undone by clicking back what was active
      else if (o.op === 'click') { const el = document.querySelector(o.target); if (!el) continue; const was = [...(el.parentElement?.children || [])].find((x) => x !== el && (x.classList.contains('active') || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true'));
        rec.clicks = rec.clicks || []; rec.clicks.push(was || null); el.click(); }
      // one of the site's blocks placed by an element, in a section of its own after (or before) that element's section, decorated and loaded
      // by the site's own code (a block made in Stardust by its module) once it is in place
      else if (o.op === 'block') { const at = document.querySelector(o.target); const sec = at && [...document.querySelectorAll('main > div')].find((x) => x.contains(at) && !x.closest('.sl-cv-stage')); if (!sec) continue;
        const tpl = document.createElement('template'); tpl.innerHTML = String(o.html || '').trim(); const blk = tpl.content.firstElementChild; if (!blk) continue;
        const sc = document.createElement('div'); sc.setAttribute('data-sl-patch', patch.id); sc.append(blk); const wrap = document.createElement('div'); wrap.style.display = 'contents'; wrap.append(sc);
        if (o.position === 'beforebegin') sec.before(wrap); else sec.after(wrap); rec.nodes.push(sc, wrap); placeLoad(wrap, sc, blk.classList[0]); }
      else if (o.op === 'script') { const s = document.createElement('script'); s.setAttribute('data-sl-patch', patch.id); s.textContent = `(function(PATCH_ID){ var __id=PATCH_ID; window.__smPatches=window.__smPatches||{}; window.__smPatches[__id]=window.__smPatches[__id]||{}; ${o.js}\n})(${JSON.stringify(patch.id)})`; document.body.appendChild(s); rec.nodes.push(s); }
    } catch (e) { console.warn('[stardust live] patch op failed', o.op, e); } }
    P[patch.id] = rec; if ((patch.ops || []).some((o) => o.op !== 'script')) remeasure(); }
  function removePatch(id, quiet) { if (!quiet && !/^(chk|plan)_/.test(id)) wallOut({ type: 'wall-remove', id, level: P[id]?.level || levelOf(id) }); if (waiting[id]) { waiting[id].disconnect(); clearTimeout(waiting[id].t); delete waiting[id]; } const rec = P[id]; if (!rec) return; patchedAt = Date.now(); try { window.__slStop[id]?.(); window.__smPatches?.[id]?.stop?.(); } catch {} delete window.__slStop[id]; if (window.__smPatches) delete window.__smPatches[id];
    [...(rec.moves || [])].reverse().forEach(({ el, parent, next }) => { try { parent.insertBefore(el, next && next.parentNode === parent ? next : null); } catch {} }); rec.nodes.forEach((n) => n.remove()); if (rec.sheets) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => !rec.sheets.includes(x)); rec.attrs.forEach(({ el, snap }) => { for (const [k, v] of Object.entries(snap)) v == null ? el.removeAttribute(k) : el.setAttribute(k, v); });
    (rec.added || []).forEach((n) => n.remove()); [...(rec.mut || [])].reverse().forEach(({ el, name, old }) => { try { old == null ? el.removeAttribute(name) : el.setAttribute(name, old); } catch {} });
    [...(rec.clicks || [])].reverse().forEach((w) => { try { w?.click(); } catch {} });
    [...(rec.content || [])].reverse().forEach((c) => { try { if (c.tn) { (c.added || []).forEach((x) => x.remove()); c.tn.nodeValue = c.text; } else { c.el.innerHTML = c.html; if (c.viewBox == null) c.el.removeAttribute('viewBox'); else c.el.setAttribute('viewBox', c.viewBox); } } catch {} }); delete P[id]; remeasure(); }
  const removeAllPatches = () => Object.keys(P).forEach(removePatch);

  /* ---------- state ---------- */
  // site: the changes made for every page of the site (block code, shared styles), from the API; reach: the level picked on each comment's card
  const S = { rdOpt: {}, page: null, threads: [], views: [], viewId: null, pending: {}, scroll: {}, open: null, exp: new Set(), select: false, comments: false, round: new Set(), visible: true, working: {}, menu: null, save: false, board: [], attach: {}, strip: {}, incoming: {}, site: [], reach: {}, edit: null };
  // the component canvas's state (the code is under "the component canvas")
  const CV = { on: false, id: '', data: null, b: null, picked: [0], zoom: null, docs: false, src: [], frames: new Map(), shown: null, stage: null, gen: 0, links: null, open: null, asm: [] };
  // the board's state (the code is under "the board"): its view, its nodes and their elements, the selection, what the server keeps of it, the
  // requests under way (each its node it was asked from, for the skeleton set at once)
  const BD = { view: { x: 0, y: 0, s: 1 }, fit: false, touched: false, sel: null, model: [], els: new Map(), skels: new Map(), store: null, asked: new Map(), rootCls: null, saidFrom: new Set(), free: new Set(), up: [] };
  let touchAt = 0; const touched = () => Date.now() - touchAt < 900; // the last press was a finger (its emulated mouse events follow it)
  // a hosted copy (/s/<host>/<path>, lib/proxy.mjs) keeps the page's real identity: the API gets it, and pages this one opens or frames go through the same copy
  // the page's identity (window.__SL_PAGE_URL when the page is served elsewhere: a hosted copy on the API's origin, or a dev site's page served by the
  // AEM CLI on localhost). A copy is the former only: there the /s/ routes exist, so links to other pages go through them (copyUrl)
  const COPY = !!PAGE_URL() && location.origin === API; const pageUrl = () => PAGE_URL() || location.href.split('#')[0];
  const copyUrl = (u) => { if (!COPY) return u; try { const x = new URL(u, pageUrl()); return `${location.origin}/s/${x.host}${x.pathname}${x.search}`; } catch { return u; } };
  const code = () => O.code || localStorage.getItem('sl:code') || '';
  const SPACE = (() => { const m = (location.hash + '&' + location.search).match(/[#&?]space=([a-z0-9_-]{4,40})/i); let v = m ? m[1] : localStorage.getItem('sl:space'); if (!v) v = `sp_${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem('sl:space', v); return v; })();
  // usage analytics (when the server keeps them): this visit's id (this tab; a new one after 30 idle minutes) goes with every API call, and what only the
  // page sees (a change applied or not, the on-page check, toasts, script errors, leaving) goes to /api/t in small batches. Headless runs are internal.
  const SESS = (() => { try { const o = JSON.parse(sessionStorage.getItem('sl:sess') || 'null'); if (o?.id && Date.now() - o.t < 30 * 60e3) return o.id; } catch {} return `ss_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; })();
  // carried over by a moved copy's hand-off (functions/[[path]].js); the space and the flag, once adopted, leave the address bar, so a URL copied
  // from it does not hand this space to whoever opens it ("Copy link to my comments" is the deliberate way)
  if (/[#&]sl-internal=1\b/.test(location.hash)) localStorage.setItem('sl:internal', '1');
  if (/[#&](space|sl-internal)=/.test(location.hash)) { const h = location.hash.slice(1).split('&').filter((x) => x && !/^(space|sl-internal)=/.test(x)).join('&'); history.replaceState(history.state, '', `${location.pathname}${location.search}${h ? `#${h}` : ''}`); }
  // the sign-in, when the API asks for one (set from GET /api/auth/config or the host's `auth` option, further down): the page holds only a
  // Stardust session (x-sl-session), never the sign-in provider's token; it comes back in the address from the sign-in website, with our state
  const AUTH = { url: null, on: false, label: 'Sign in' };
  // Behind a host that signs the person in, this page holds no session: one another use left stays untouched and unsent. Any non-passcode
  // 401 is a sticky gate; every API call, including an add-on's, is refused locally behind it.
  let forwardedOut = false; const FORWARDED_ENDED = 'Your sign-in has ended.'; const FORWARDED_GATE = `<p><b>${FORWARDED_ENDED}</b></p><p class="sub">Reload the page to sign in again.</p>`;
  const FORWARDED_ENDED_HANDLERS = new Set();
  const refused = () => new Response(JSON.stringify({ error: FORWARDED_ENDED }), { status: 401, headers: { 'content-type': 'application/json' } });
  const apiFetch = (url, init) => (forwardedOut ? Promise.resolve(refused()) : FETCH(url, init));
  const LINES = new Set(), FRAME_WAITS = new Set();
  let AUTH_SESS = FORWARDED ? '' : localStorage.getItem('sl:auth') || '';
  if (!FORWARDED && /[#&]sl-(session|state)=/.test(location.hash)) { const h = new URLSearchParams(location.hash.slice(1)); const sid = h.get('sl-session') || '', st = h.get('sl-state') || '', want = sessionStorage.getItem('sl:auth:state'); sessionStorage.removeItem('sl:auth:state');
    if (want && st === want && /^as_[a-f0-9]{48}$/.test(sid)) { AUTH_SESS = sid; localStorage.setItem('sl:auth', sid); }
    const rest = location.hash.slice(1).split('&').filter((x) => x && !/^sl-(session|state)=/.test(x)).join('&'); history.replaceState(history.state, '', `${location.pathname}${location.search}${rest ? `#${rest}` : ''}`); }
  const INTERNAL = !!navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent) || localStorage.getItem('sl:internal') === '1';
  const TQ = []; let tqT = 0;
  const track = (name, props = {}, extra = {}) => { if (forwardedOut) return; try { sessionStorage.setItem('sl:sess', JSON.stringify({ id: SESS, t: Date.now() })); TQ.push({ name, at: new Date().toISOString(), props, ...extra }); clearTimeout(tqT); tqT = setTimeout(flushTrack, TQ.length > 20 || name === 'identity' ? 0 : 4000); } catch {} };
  function flushTrack() { if (forwardedOut) TQ.length = 0; if (!TQ.length) return; const body = JSON.stringify({ sess: SESS, space: SPACE, url: pageUrl(), ...(INTERNAL ? { internal: true } : {}), events: TQ.splice(0, 60) }); const to = `${API}/api/t`;
    try { if (BRIDGE) { viaBridge(to, { method: 'POST', headers: { 'content-type': 'text/plain' }, body }, false); return; } if (!FORWARDED && navigator.sendBeacon?.(to, new Blob([body], { type: 'text/plain' }))) return;
      (FORWARDED ? apiFetch(to, { method: 'POST', body, keepalive: true }).then((r) => forwardedRefused(r)) : window.fetch(to, { method: 'POST', body, keepalive: true })).catch(() => {}); } catch {} }
  track('start', { mode: MODE, copy: !!PAGE_URL(), frame: window.top === window ? 'top' : 'frame', ref: document.referrer.slice(0, 300), src: (location.search + '&' + location.hash).match(/[?&#]src=([\w-]{1,40})/)?.[1] || '', vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, touch: matchMedia('(pointer: coarse)').matches, lang: navigator.language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const ownJs = (f) => { const n = String(f || '').split(/[?#]/)[0].split('/').pop(); return n === 'overlay.js' || ADDON_FILES.has(n); };
  addEventListener('error', (e) => { if (ownJs(e.filename)) track('jserror', { msg: String(e.message).slice(0, 300), at: `${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}` }); });
  addEventListener('unhandledrejection', (e) => { const st = String(e.reason?.stack || ''); if (/overlay\.js/.test(st) || [...ADDON_FILES].some((f) => st.includes(`/${f}`))) track('jserror', { msg: String(e.reason?.message || e.reason).slice(0, 300), at: st.split('\n')[1]?.trim().slice(0, 200) || '' }); });
  // transport: direct fetch, or through the extension's background when the bridge is present (page CSP / local-network rules do not apply there)
  // the inspiration board follows the designer across sites (the extension keeps its id); without the extension, this browser's space
  const BOARD = O.board || SPACE;
  const BR = BRIDGE; const pending = {}; let seq = 0;
  // the page's zoom (split view zooms both pages out to show desktop layouts) and the visual viewport's scale (pinch zoom, or a page wider
  // than a phone that the browser shows zoomed out): our UI keeps its normal size, so UZ = 1 / (zoom × scale), and the panels and the toolbar
  // live in the visible part of the page (the .ui layer follows it). Under 600 px of it, the phone layout (data-ph); a finger, data-touch
  let UZ = 1, TZ = 1; const VV = window.visualViewport;
  const vp = () => (VV ? { x: VV.offsetLeft, y: VV.offsetTop, w: VV.width, h: VV.height, s: VV.scale } : { x: 0, y: 0, w: innerWidth, h: innerHeight, s: 1 });
  const PH = () => host.hasAttribute('data-ph'); const TOUCH = () => host.hasAttribute('data-touch');
  // a side frame of the wall: the toolbar starts tucked into a dot in its own blue, a click opens it
  const TILE = !!window.__SL_TILE;
  // a frame of the wall (window.__SL_WALL: its role, centre or tile, and its scale): its zoom is the tab's times that scale
  const WF = window.__SL_WALL || null; let FS = WF?.s || 1;
  function fit() { const v = vp(); UZ = 1 / (TZ * v.s); host.style.setProperty('--uz', UZ); document.documentElement.style.setProperty('--sl-uz', UZ);
    for (const [k, n] of [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]]) host.style.setProperty(k, `${n}px`);
    host.toggleAttribute('data-ph', v.w / UZ < 600); host.toggleAttribute('data-touch', matchMedia('(pointer: coarse)').matches); }
  const setZoom = (z) => { TZ = z > 0 ? z : 1; fit(); render(); };
  const relayOut = (data) => { if (BR) window.postMessage({ __sl: 'relay-out', data }, '*'); };
  if (BR) window.addEventListener('message', (e) => { if (e.source !== window) return; if (e.data?.__sl === 'zoom') setZoom(e.data.z * FS); if (e.data?.__sl === 'relay') onRelay(e.data.data); if (e.data?.__sl === 'split') { S.split = !!e.data.on; render(); } });
  if (BR) window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'res') return; const h = pending[e.data.id]; if (!h) return; if (e.data.ev) { try { h.onEvent?.(JSON.parse(e.data.ev)); } catch {} } if (e.data.done) { delete pending[e.data.id]; h.resolve(e.data); } });
  // the extension's sign-in: asked of the background, which holds the session; the page only learns who it is
  const extReq = (body) => new Promise((resolve) => { const id = `r${++seq}`; pending[id] = { resolve }; window.postMessage({ __sl: 'req', id, ...body }, '*'); });
  // a named operation of the background (its ops.js: skills in its sandbox, friction, the site's map, the design system), for this page's site:
  // its progress as events, its result at the end ({ error } when it cannot); none without the extension
  const extOp = (name, args = {}, onEvent = null) => (BR ? new Promise((resolve) => { const id = `r${++seq}`; pending[id] = { resolve: (r) => resolve(r.error ? { error: r.error } : r.result || {}), onEvent }; window.postMessage({ __sl: 'req', id, op: { name, url: pageUrl(), ...args } }, '*'); }) : Promise.resolve({ error: 'no extension' }));
  // the site's design system read by the extension with its own GitHub token, once in a while: a run started meanwhile waits for it (a while)
  let designAt = 0, designP = null; const designRead = () => { if (!BR) return Promise.resolve(null); if (designP && Date.now() - designAt < 10 * 60e3) return designP; designAt = Date.now(); designP = extOp('design').catch(() => null); return designP; };
  const designReady = () => Promise.race([designRead(), pause(15000)]);
  const viaBridge = (url, init, stream, onEvent, binary, capture) => new Promise((resolve) => { const id = `r${++seq}`; pending[id] = { resolve, onEvent }; window.postMessage({ __sl: 'req', id, url, init, stream, binary: !!binary, capture: !!capture }, '*'); });
  // the screen as the designer sees it now, for Stardust (extension only): our own UI hidden for the instant, scaled to ≤1568 px
  // The tab as the designer sees it, with nothing hidden or faded. Our own panels are not part of the page: what lies under the
  // comment card is filled in from a picture taken while no card was open (same scroll, same window), the toolbar and other
  // panels are blanked out. Their boxes go along, so the model knows what each area is.
  const grab = async () => { const r = await Promise.race([viaBridge('', {}, false, null, false, true), pause(8000).then(() => null)]); if (!r?.dataUrl) return null;
    return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); setTimeout(() => res(null), 8000); i.src = r.dataUrl; }); };
  // the clean picture: retaken (quietly, at most about once a second) whenever the page settles with no card open
  let bg = null; let bgTimer = 0; let bgLast = 0; let patchedAt = 0;
  function scheduleBg() { if (!BR) return; clearTimeout(bgTimer); bgTimer = setTimeout(async () => {
    if (!S.visible || root.querySelector('.card') || document.visibilityState !== 'visible') return; if (Date.now() - bgLast < 1200) { scheduleBg(); return; }
    bgLast = Date.now(); const at = { scrollY: Math.round(scrollY), w: innerWidth, h: innerHeight }; const img = await grab().catch(() => null);
    if (img && !root.querySelector('.card') && Math.round(scrollY) === at.scrollY) bg = { img, ...at, at: Date.now() }; }, 450); }
  async function captureScreen(target) { if (!BR) return null; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const vis = (b) => b.width && b.height && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth && b.width * b.height < innerWidth * innerHeight * 0.9;
    const ui = [...root.querySelectorAll('.card, .bar, .toast, .runwrap > *, .startwrap > *')].map((e) => ({ kind: e.matches('.card') ? 'card' : e.matches('.bar') ? 'toolbar' : 'panel', b: e.getBoundingClientRect() })).filter((u) => vis(u.b));
    const img = await grab(); if (!img) return null;
    const k = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); const sx = c.width / innerWidth, sy = c.height / innerHeight;
    const clean = bg && bg.scrollY === Math.round(scrollY) && bg.w === innerWidth && bg.h === innerHeight && Date.now() - bg.at < 10 * 60e3 ? bg : null;
    g.fillStyle = '#9a9aa0'; for (const u of ui) { const { left, top, width, height } = u.b;
      // the card's drop shadow reaches ~30 px around it (more below): the clean picture covers that too
      if (u.kind === 'card' && clean) { const bx = clean.img.naturalWidth / innerWidth, by = clean.img.naturalHeight / innerHeight; const L = Math.max(0, left - 30), T = Math.max(0, top - 24), R = Math.min(innerWidth, left + width + 30), B = Math.min(innerHeight, top + height + 40);
        g.drawImage(clean.img, L * bx, T * by, (R - L) * bx, (B - T) * by, L * sx, T * sy, (R - L) * sx, (B - T) * sy); u.filled = Math.round((Date.now() - clean.at) / 1000); u.stale = patchedAt > clean.at; }
      else g.fillRect(left * sx, top * sy, width * sx, height * sy); }
    const box = target?.getBoundingClientRect(); const fixed = [...document.querySelectorAll('body *')].filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed' && cs.position !== 'sticky') return false; const b = e.getBoundingClientRect(); return b.width > innerWidth * 0.5 && b.height > 40 && b.bottom > 0 && b.top < innerHeight && !ours(e) && !e.closest('[data-sl-frame]'); }).slice(0, 4).map((e) => { const b = e.getBoundingClientRect(); return { what: (e.className && String(e.className).split(' ')[0]) || e.tagName.toLowerCase(), top: Math.round(b.top), bottom: Math.round(b.bottom) }; });
    return { image: c.toDataURL('image/jpeg', 0.8).split(',')[1], mediaType: 'image/jpeg', viewport: { w: innerWidth, h: innerHeight, scrollY: Math.round(scrollY) }, target: box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } : null, fixed, ui: ui.map((u) => ({ kind: u.kind, x: Math.round(u.b.left), y: Math.round(u.b.top), w: Math.round(u.b.width), h: Math.round(u.b.height), filledSecondsAgo: u.filled ?? null, changedSince: !!u.stale })) }; }
  // The model picked for Stardust's replies (the extension's options, or sl:model in this page's storage); empty: the server's default
  const MODEL = O.model || localStorage.getItem('sl:model') || '';
  // the viewer's session goes with every call (the extension's background adds its own); add-ons call through it too. Forwarded mode strips one
  // even when a caller supplied it in mount headers or a call's own headers.
  const withoutSession = (headers) => (FORWARDED ? Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== 'x-sl-session')) : headers);
  const authHdr = () => (BR ? {} : withoutSession({ ...XH, ...(AUTH_SESS ? { 'x-sl-session': AUTH_SESS } : {}) })); window.__slAuthHdr = authHdr;
  const EFFORT = O.effort || localStorage.getItem('sl:effort') || '';
  const api = async (route, body, method = 'POST', headers = {}, more = {}) => { const url = `${API}/api/${route}${method === 'GET' ? `?url=${encodeURIComponent(pageUrl())}&space=${SPACE}&sess=${SESS}&board=${BOARD}` : ''}`; const init = { method, ...more, headers: withoutSession({ 'content-type': 'application/json', ...authHdr(), ...headers }), body: method === 'GET' ? undefined : JSON.stringify({ url: pageUrl(), title: document.title, code: code(), space: SPACE, sess: SESS, board: BOARD, ...(MODEL ? { model: MODEL } : {}), ...(EFFORT ? { effort: EFFORT } : {}), ...body }) };
    if (BR) { const r = await viaBridge(url, init, false); if (r.error) throw new Error(r.error); try { return JSON.parse(r.text); } catch { return { error: `HTTP ${r.status}` }; } }
    const r = await apiFetch(url, init); if (FORWARDED && forwardedOut) return { error: FORWARDED_ENDED }; return FORWARDED ? forwardedJson(r) : r.json(); };
  const apiAddress = (u) => { try { const x = new URL(u instanceof Request ? u.url : u, location.href), b = new URL(`${API}/`, location.href); if (x.origin !== b.origin) return false; if (b.pathname !== '/') return x.pathname === b.pathname.slice(0, -1) || x.pathname.startsWith(b.pathname);
      return x.pathname.startsWith('/api/') || (script?.src && x.pathname === new URL(script.src, location.href).pathname) || API_ASSETS.has(x.pathname); } catch { return false; } };
  const imgCache = {}; async function imgUrl(u) { if (FORWARDED) return forwardedOut && apiAddress(u) ? '' : u;
    if (!BR || !/^https?:/.test(u)) return u; if (imgCache[u]) return imgCache[u]; const r = await viaBridge(u, {}, false, null, true); return (imgCache[u] = r.dataUrl || u); }
  const assetJson = async (u) => { const r = await (FORWARDED ? apiFetch(u) : window.fetch(u)); if (!FORWARDED) return r.json(); if (await forwardedRefused(r)) return null; return r.json(); };
  // a call the API refused for want of a sign-in: the page says so, with the way to sign in
  const isSignIn = (e) => /^Sign in\b/.test(String(e || ''));
  async function wantsPasscode(r) { return (await r?.clone().json().catch(() => null))?.error === 'passcode'; }
  async function forwardedRefused(r) { if (!FORWARDED || r?.status !== 401 || await wantsPasscode(r)) return false; signedOut(); return true; }
  async function forwardedJson(r) { if (await forwardedRefused(r)) return { error: FORWARDED_ENDED }; return r.json().catch(() => ({ error: `HTTP ${r.status}` })); }
  const FORWARDED_IMAGE_CHECK_MS = 30000; let forwardedImageCheck = null, forwardedImageCooldown = false;
  const forwardedImageFailed = (e) => { const src = e?.target?.currentSrc || e?.target?.src || ''; if (!FORWARDED || forwardedOut || !apiAddress(src) || forwardedImageCooldown || forwardedImageCheck) return; forwardedImageCooldown = true; setTimeout(() => { forwardedImageCooldown = false; }, FORWARDED_IMAGE_CHECK_MS);
    forwardedImageCheck = forwardedCheckAuth().finally(() => { forwardedImageCheck = null; }); };
  const setImageSrc = (im, src) => { if (FORWARDED && apiAddress(src) && !im.hasAttribute('data-sl-image-watched')) { im.setAttribute('data-sl-image-watched', ''); im.addEventListener('error', forwardedImageFailed); } im.src = src; };
  if (FORWARDED) document.addEventListener('error', (e) => { if (e.target?.localName === 'img' && !e.target.hasAttribute('data-sl-image-watched') && apiAddress(e.target.currentSrc || e.target.src)) forwardedImageFailed(e); }, true);
  // A run's read of a site behind a login (the server cannot read it; this page, with the site's login, can): the path fetched here, on this
  // page's own site only, and the answer sent back to the run (engine/relay). An answer from somewhere else (a login page) is a 401.
  function slRelay(ev) { const path = String(ev?.path || ''); if (!/^\/(?!\/)/.test(path)) return;
    fetch(new URL(path, location.origin).href, { credentials: 'include' }).then(async (r) => (r.redirected && new URL(r.url).origin !== location.origin ? { status: 401, body: '' } : { status: r.status, type: r.headers.get('content-type') || '', body: (await r.text()).slice(0, 800000) }))
      .catch(() => ({ status: 502, body: '' })).then((a) => api('engine/relay', { id: ev.id, ...a }).catch(() => {})); }
  async function stream(route, body, onEvent0) { const onEvent = (ev) => (ev?.type === 'relay' ? slRelay(ev) : onEvent0(ev)); const url = `${API}/api/${route}`; const init = { method: 'POST', headers: { 'content-type': 'application/json', ...authHdr() }, body: JSON.stringify({ url: pageUrl(), title: document.title, code: code(), space: SPACE, sess: SESS, board: BOARD, ...(MODEL ? { model: MODEL } : {}), ...(EFFORT ? { effort: EFFORT } : {}), ...(BR ? { relay: true } : {}), ...body }) };
    if (BR) { const r = await viaBridge(url, init, true, onEvent); if (r.error) return onEvent({ type: 'error', message: r.error }); if (r.text) { let j = {}; try { j = JSON.parse(r.text); } catch {} if (j.error) { if (isSignIn(j.error)) signedOut(); onEvent({ type: 'error', message: j.error === 'passcode' ? 'Live changes need the passcode.' : j.error }); } } return; }
    const r = await apiFetch(url, init); if (await forwardedRefused(r)) return onEvent({ type: 'error', message: FORWARDED_ENDED }); if (forwardedOut) { await r.body?.cancel().catch(() => {}); return; }
    if (!r.headers.get('content-type')?.includes('event-stream')) { const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` })); if (isSignIn(j.error)) signedOut(); onEvent({ type: 'error', message: j.error === 'passcode' ? 'Live changes need the passcode.' : j.error || `HTTP ${r.status}` }); return; }
    const rd = r.body.getReader(), line = FORWARDED ? { close: () => rd.cancel().catch(() => {}) } : null; if (line) LINES.add(line); const dec = new TextDecoder(); let buf = '';
    try { for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const text = buf.slice(0, i).trim(); buf = buf.slice(i + 2); if (!forwardedOut && text.startsWith('data: ')) { try { onEvent(JSON.parse(text.slice(6))); } catch {} } } } }
    finally { if (line) LINES.delete(line); } }

  /* ---------- shadow UI ---------- */
  const THEMES = { dark: 'Dark', light: 'Light', indigo: 'Indigo', cream: 'Cream' };
  const host = document.createElement('div'); host.id = 'stardust-host'; host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;'; document.documentElement.appendChild(host); const setTheme = (t) => { const k = THEMES[t] ? t : 'dark'; host.className = `t-${k}`; localStorage.setItem('sl:theme', k); }; setTheme(localStorage.getItem('sl:theme') || 'dark');
  if (TILE) host.setAttribute('data-tile', '');
  const root = host.attachShadow({ mode: 'open' }); if (FORWARDED) root.addEventListener('error', (e) => { if (e.target?.localName === 'img' && !e.target.hasAttribute('data-sl-image-watched') && apiAddress(e.target.currentSrc || e.target.src)) forwardedImageFailed(e); }, true); fit();
  if (VV) { let raf = 0; const onVV = (e) => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const was = UZ + (PH() ? 'p' : ''); fit(); if (e.type === 'resize' || was !== UZ + (PH() ? 'p' : '')) { placeBar(); render(); } }); }; VV.addEventListener('resize', onVV); VV.addEventListener('scroll', onVV); }
  const MARK = (size = 16, cls = '') => `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 200 200" fill="none"><g fill="#e8b95e"><rect x="92" y="26" width="16" height="16"/><rect x="92" y="46" width="16" height="16" opacity=".7"/><rect x="92" y="66" width="16" height="16" opacity=".5"/><rect x="92" y="118" width="16" height="16" opacity=".5"/><rect x="92" y="138" width="16" height="16" opacity=".7"/><rect x="92" y="158" width="16" height="16"/><rect x="26" y="92" width="16" height="16"/><rect x="46" y="92" width="16" height="16" opacity=".7"/><rect x="66" y="92" width="16" height="16" opacity=".5"/><rect x="118" y="92" width="16" height="16" opacity=".5"/><rect x="138" y="92" width="16" height="16" opacity=".7"/><rect x="158" y="92" width="16" height="16"/></g><g fill="#e8b95e" opacity=".6"><rect x="60" y="60" width="12" height="12"/><rect x="128" y="60" width="12" height="12"/><rect x="60" y="128" width="12" height="12"/><rect x="128" y="128" width="12" height="12"/></g><rect x="85" y="85" width="30" height="30" fill="none" stroke="#ffd98a" stroke-width="2" opacity=".5"/><rect class="core" x="85" y="85" width="30" height="30" fill="#ffd98a"/></svg>`;
  const I = { sliders: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M2 4h10M2 10h10"/><circle cx="5" cy="4" r="1.6" fill="var(--sl-bar,#000)"/><circle cx="9" cy="10" r="1.6" fill="var(--sl-bar,#000)"/></svg>', user: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="5.5" r="3"/><path d="M2.5 14c.6-3 3-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/></svg>', wand: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="M2.5 13.5 8.8 7.2"/><path d="M11.8 1.8Q11.8 4.2 14.2 4.2Q11.8 4.2 11.8 6.6Q11.8 4.2 9.4 4.2Q11.8 4.2 11.8 1.8Z" fill="currentColor" stroke-width="1.2"/><path d="M5.6 2Q5.6 3.4 7 3.4Q5.6 3.4 5.6 4.8Q5.6 3.4 4.2 3.4Q5.6 3.4 5.6 2Z" fill="currentColor" stroke-width="0.7"/><path d="M13.4 8.4Q13.4 9.6 14.6 9.6Q13.4 9.6 13.4 10.8Q13.4 9.6 12.2 9.6Q13.4 9.6 13.4 8.4Z" fill="currentColor" stroke-width="0.6"/></svg>', edit: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M6 3H3.5a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1H10a1 1 0 0 0 1-1V8M8.5 2.5h3v3M11.5 2.5 6.5 7.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>', ship: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M7 9.5V2.5M4.5 5 7 2.5 9.5 5M2.5 8.5v2a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>', pen: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M9.5 2.5 11.5 4.5 5 11 2.5 11.5 3 9 9.5 2.5Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>', link: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M6 8a2.5 2.5 0 0 0 3.5 0l2-2A2.5 2.5 0 0 0 8 2.5l-.8.8M8 6a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 6 11.5l.8-.8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>', cursor: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 2.5 13 7.5 8.6 8.9 7 13.5 3 2.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>', menu: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2.5 4h11M2.5 8h11M2.5 12h11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>', clip: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m11.6 6.6-4.7 4.7a3 3 0 0 1-4.2-4.2l4.9-4.9a2 2 0 0 1 2.8 2.8L5.6 9.8a1 1 0 0 1-1.4-1.4l4.4-4.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>', file: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M3.5 1.8h4.5l2.5 2.5v7.9h-7z"/><path d="M8 1.8v2.5h2.5"/></svg>', save: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 2.5h8v11l-4-2.8-4 2.8v-11Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>', board: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M8 13.5s-5.5-3.3-5.5-7A3 3 0 0 1 8 4.6a3 3 0 0 1 5.5 1.9c0 3.7-5.5 7-5.5 7z"/></svg>', chev: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m3.5 5.5 3.5 3.5 3.5-3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>', comment: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2.5 3.5h11v7h-6L5 13v-2.5H2.5v-7Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>', split: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="2" y="3" width="12" height="10" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M8 3v10" stroke="currentColor" stroke-width="1.4"/></svg>', layers: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="m8 2.5 6 3-6 3-6-3 6-3Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="m2 8.5 6 3 6-3M2 11l6 3 6-3" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" opacity=".7"/></svg>', more: '<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="11" cy="7" r="1.2"/></svg>', check: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="5.5" stroke="currentColor" stroke-width="1.2"/><path d="m4.5 7 1.8 1.8L9.8 5.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>', x: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m3.5 3.5 7 7m0-7-7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>', send: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M7 11V3.5M3.8 6.7 7 3.5l3.2 3.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>', up: '<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 8.5v-7M1.8 4.7 5 1.5l3.2 3.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>', down: '<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 1.5v7M1.8 5.3 5 8.5l3.2-3.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>' };
  const CSS_TEXT = `
    :host{all:initial;
      --sl-bg:rgba(28,28,30,.96);--sl-bg-soft:rgba(28,28,30,.9);--sl-fg:#f5f5f7;--sl-muted:#9a9aa0;--sl-line:rgba(255,255,255,.12);--sl-hover:rgba(255,255,255,.1);--sl-field:rgba(255,255,255,.07);--sl-accent:#6b8cff;--sl-accent-fg:#fff;--sl-tint:rgba(107,140,255,.2);--sl-btn:#f5f5f7;--sl-btn-fg:#1d1d1f;
      --sl-bar:rgba(21,30,66,.8);--sl-bar-fg:#d2d2d7;--sl-bar-on:#fff;--sl-bar-on-fg:#1d1d1f;--sl-bar-line:rgba(130,150,230,.22);--sl-chip:#ffd98a;--sl-shadow:0 8px 30px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.08);--sl-pin-shadow:0 2px 8px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.1)}
    :host(.t-light){--sl-bg:#fff;--sl-bg-soft:rgba(255,255,255,.94);--sl-fg:#1d1d1f;--sl-muted:#86868b;--sl-line:rgba(0,0,0,.08);--sl-hover:#f2f2f4;--sl-field:#fff;--sl-accent:#3b63fb;--sl-accent-fg:#fff;--sl-tint:#eef2ff;--sl-btn:#1d1d1f;--sl-btn-fg:#fff;
      --sl-bar:rgba(255,255,255,.8);--sl-bar-fg:#3a3a3c;--sl-bar-on:#1d1d1f;--sl-bar-on-fg:#fff;--sl-bar-line:rgba(0,0,0,.12);--sl-chip:#9a6b00;--sl-shadow:0 8px 30px rgba(0,0,0,.22),0 0 0 1px rgba(0,0,0,.06);--sl-pin-shadow:0 2px 8px rgba(0,0,0,.3),0 0 0 1px rgba(0,0,0,.08)}
    :host(.t-indigo){--sl-bg:rgba(27,42,107,.97);--sl-bg-soft:rgba(27,42,107,.92);--sl-fg:#fff;--sl-muted:rgba(255,255,255,.66);--sl-line:rgba(255,255,255,.18);--sl-hover:rgba(255,255,255,.12);--sl-field:rgba(255,255,255,.09);--sl-accent:#ffd98a;--sl-accent-fg:#1b2a6b;--sl-tint:rgba(255,217,138,.22);--sl-btn:#ffd98a;--sl-btn-fg:#1b2a6b;
      --sl-bar:rgba(27,42,107,.85);--sl-bar-fg:rgba(255,255,255,.85);--sl-bar-on:#ffd98a;--sl-bar-on-fg:#1b2a6b;--sl-bar-line:rgba(255,255,255,.2);--sl-chip:#ffd98a;--sl-shadow:0 8px 30px rgba(10,16,48,.5),0 0 0 1px rgba(255,255,255,.1);--sl-pin-shadow:0 2px 8px rgba(10,16,48,.5),0 0 0 1px rgba(255,255,255,.12)}
    :host(.t-cream){--sl-bg:#fff6e0;--sl-bg-soft:rgba(255,246,224,.95);--sl-fg:#2b2416;--sl-muted:#8a7a5a;--sl-line:rgba(43,36,22,.12);--sl-hover:rgba(43,36,22,.07);--sl-field:#fffdf7;--sl-accent:#b45309;--sl-accent-fg:#fff;--sl-tint:rgba(180,83,9,.12);--sl-btn:#2b2416;--sl-btn-fg:#fff6e0;
      --sl-bar:rgba(255,241,204,.96);--sl-bar-fg:#5a4b2e;--sl-bar-on:#2b2416;--sl-bar-on-fg:#fff6e0;--sl-bar-line:rgba(43,36,22,.14);--sl-chip:#b45309;--sl-shadow:0 8px 30px rgba(60,40,0,.22),0 0 0 1px rgba(43,36,22,.08);--sl-pin-shadow:0 2px 8px rgba(60,40,0,.28),0 0 0 1px rgba(43,36,22,.1)}
    *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
    .layer{position:fixed;inset:0;pointer-events:none}
    .cards.editing{height:calc(var(--vh,100vh) / var(--uz,1) - 16px)} .cards.editing > .card.ehide{display:none} .cards.editing > .card.editing{flex:0 1 auto;max-height:46%}
    .epanel{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;background:var(--sl-bar);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);backdrop-filter:blur(18px) saturate(1.4);pointer-events:auto;color:var(--sl-fg);font-size:12px;line-height:1.35;overflow:hidden;animation:fade .15s ease-out}
    .epanel .eh{display:flex;align-items:center;gap:6px;padding:7px 6px 7px 10px;border-bottom:1px solid var(--sl-bar-line);background:rgba(0,0,0,.14)} .epanel .eh b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0} .epanel .eh .fp{color:var(--sl-muted);font-size:11px;white-space:nowrap} .epanel .eh button{all:unset;cursor:pointer;color:var(--sl-muted);display:inline-flex;padding:3px;border-radius:5px} .epanel .eh button:hover{background:var(--sl-hover);color:var(--sl-fg)}
    .epanel .eb{flex:1;min-height:0;overflow:auto;padding:0 0 10px;scrollbar-width:thin} .epanel .empty{padding:14px 12px;color:var(--sl-muted);line-height:1.45}
    .epanel .ereach{display:flex;gap:2px;padding:8px 10px 2px} .epanel .ereach button{all:unset;cursor:pointer;flex:1;display:flex;align-items:center;justify-content:center;gap:5px;padding:5px 6px;border-radius:6px;color:var(--sl-muted);font-size:11px;white-space:nowrap;overflow:hidden;min-width:0} .epanel .ereach button span{overflow:hidden;text-overflow:ellipsis} .epanel .ereach button.on{background:var(--sl-hover);color:var(--sl-fg)} .epanel .ereach button:disabled{opacity:.4;cursor:default}
    .epanel .hint{padding:4px 12px 8px;color:var(--sl-muted);font-size:10.5px;line-height:1.4}
    .epanel .esec{border-top:1px solid var(--sl-bar-line)} .epanel .esh{all:unset;cursor:pointer;display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;padding:8px 12px;font-weight:600;font-size:11.5px} .epanel .esh::before{content:"▸";color:var(--sl-muted);font-size:10px;width:10px} .epanel .esh.open::before{content:"▾"} .epanel .esb{display:grid;gap:6px;padding:0 12px 10px}
    .epanel .ef{display:grid;grid-template-columns:58px 1fr;align-items:center;gap:6px} .epanel .ef>label{color:var(--sl-muted);font-size:11px} .epanel .ec{display:flex;gap:4px;align-items:center;min-width:0}
    .epanel .ein{all:unset;box-sizing:border-box;flex:1;min-width:0;width:100%;height:26px;border:1px solid var(--sl-line);border-radius:6px;padding:0 7px;background:var(--sl-field);color:var(--sl-fg);font:12px/1 -apple-system,system-ui,sans-serif} .epanel .ein:focus{border-color:var(--sl-accent)} .epanel select.ein{appearance:auto;padding-right:2px} .epanel input[type=number].ein{appearance:textfield}
    .epanel .elen{display:flex;align-items:center;gap:3px;flex:1;min-width:0} .epanel .eshort{color:var(--sl-muted);font-size:10px;min-width:14px;text-align:center;flex:none}
    .epanel .etok{all:unset;cursor:pointer;width:18px;height:24px;display:inline-flex;align-items:center;justify-content:center;color:var(--sl-muted);border-radius:5px;font-size:12px;flex:none} .epanel .etok:hover{background:var(--sl-hover);color:var(--sl-fg)}
    .epanel .etk{margin:-3px 0 0 64px;color:var(--sl-muted);font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer} .epanel .etk:hover{color:var(--sl-fg)}
    .epanel .equad{display:grid;grid-template-columns:1fr 1fr;gap:4px;flex:1;min-width:0} .epanel .elink{all:unset;cursor:pointer;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;color:var(--sl-muted);border-radius:5px;flex:none} .epanel .elink.on{background:var(--sl-hover);color:var(--sl-fg)}
    .epanel .eseg{display:inline-flex;border:1px solid var(--sl-line);border-radius:6px;overflow:hidden;flex:1;min-width:0} .epanel .eseg button{all:unset;cursor:pointer;flex:1;text-align:center;padding:5px 4px;color:var(--sl-muted);font-size:11px;border-right:1px solid var(--sl-line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .epanel .eseg button:last-child{border-right:0} .epanel .eseg button.on{background:var(--sl-hover);color:var(--sl-fg)}
    .epanel .esw{all:unset;box-sizing:border-box;width:26px;height:26px;border-radius:6px;border:1px solid var(--sl-line);padding:0;flex:none;cursor:pointer;background:none} .epanel .esw::-webkit-color-swatch-wrapper{padding:2px} .epanel .esw::-webkit-color-swatch{border:0;border-radius:3px}
    .epanel .emini{all:unset;cursor:pointer;padding:5px 9px;border:1px solid var(--sl-line);border-radius:6px;font-size:11px;color:var(--sl-fg);white-space:nowrap} .epanel .emini:hover{background:var(--sl-hover)}
    .epop{position:fixed;width:240px;max-height:300px;background:var(--sl-bg);border:1px solid var(--sl-line);border-radius:10px;box-shadow:var(--sl-shadow);display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;color:var(--sl-fg);font-size:12px;z-index:5} .epop input{all:unset;box-sizing:border-box;margin:6px;height:26px;border:1px solid var(--sl-line);border-radius:6px;padding:0 7px;background:var(--sl-field);color:var(--sl-fg);font:12px/1 -apple-system,system-ui,sans-serif} .epop .list{overflow:auto} .epop .row{all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 10px} .epop .row:hover{background:var(--sl-hover)} .epop .dot{width:12px;height:12px;border-radius:50%;border:1px solid var(--sl-line);flex:none} .epop .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .epop .vl{color:var(--sl-muted);font-size:10.5px;white-space:nowrap}
    .edsel{position:fixed;pointer-events:none;outline:2px solid var(--sl-accent);outline-offset:1px;display:none;box-sizing:border-box} .edsel.typing{outline-style:dashed} .edsel.typing .ehd,.edsel.typing .epd,.edsel.small .epd{display:none}
    .edsel .ehd{position:absolute;z-index:2;width:9px;height:9px;box-sizing:border-box;background:#fff;border:1.5px solid var(--sl-accent);border-radius:2px;pointer-events:auto;box-shadow:0 1px 2px rgba(0,0,0,.25)} .edsel .r-n{top:-5px;left:calc(50% - 4.5px);cursor:ns-resize} .edsel .r-s{bottom:-5px;left:calc(50% - 4.5px);cursor:ns-resize} .edsel .r-e{right:-5px;top:calc(50% - 4.5px);cursor:ew-resize} .edsel .r-w{left:-5px;top:calc(50% - 4.5px);cursor:ew-resize} .edsel .r-ne{top:-5px;right:-5px;cursor:nesw-resize} .edsel .r-sw{bottom:-5px;left:-5px;cursor:nesw-resize} .edsel .r-nw{top:-5px;left:-5px;cursor:nwse-resize} .edsel .r-se{bottom:-5px;right:-5px;cursor:nwse-resize}
    .edsel .epd{position:absolute;pointer-events:auto;background:rgba(255,140,0,0);transition:background .12s} .edsel .epd:hover,.edsel .epd.on{background:rgba(255,140,0,.3)} .edsel .epd::after{content:attr(data-v);position:absolute;font:600 10px/16px -apple-system,system-ui,sans-serif;color:#fff;background:#e07a00;padding:0 5px;border-radius:3px;opacity:0;pointer-events:none;white-space:nowrap;transition:opacity .12s} .edsel .epd:hover::after,.edsel .epd.on::after{opacity:1}
    .edsel .p-top{left:0;right:0;top:0;cursor:ns-resize} .edsel .p-bottom{left:0;right:0;bottom:0;cursor:ns-resize} .edsel .p-left{top:0;bottom:0;left:0;cursor:ew-resize} .edsel .p-right{top:0;bottom:0;right:0;cursor:ew-resize} .edsel .p-top::after{top:100%;left:50%;transform:translate(-50%,2px)} .edsel .p-bottom::after{bottom:100%;left:50%;transform:translate(-50%,-2px)} .edsel .p-left::after{left:100%;top:50%;transform:translate(2px,-50%)} .edsel .p-right::after{right:100%;top:50%;transform:translate(-2px,-50%)}
    .edsel .emv{position:absolute;inset:0;z-index:1;pointer-events:none;cursor:grab;display:none} .edsel.frame .emv{display:block;pointer-events:auto} .edsel .emv.on{cursor:grabbing} .edsel.frame .epd{display:none}
    .edsel.nosq .ehd{display:none}
    .cpn{position:fixed;inset:0;pointer-events:none} .cpn .cp{all:unset;position:absolute;pointer-events:auto;cursor:pointer;width:20px;height:20px;border-radius:10px 10px 10px 2px;background:var(--sl-accent);color:#fff;font:700 10.5px/20px -apple-system,system-ui,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.3)} .cpn .cp.off{background:#9aa0ad} .cpn .cp:hover{filter:brightness(1.12)}
    .bar .cmt[data-c]:not([data-c=""])::after{content:attr(data-c);position:absolute;top:0;right:-2px;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:#ffd98a;color:#3b2a00;font:700 9.5px/14px -apple-system,system-ui,sans-serif;text-align:center}
    .first{position:fixed;inset:0;pointer-events:none;z-index:3} .first b{position:absolute;transform:translate(-50%,-100%);font:600 9.5px/15px -apple-system,system-ui,sans-serif;color:#fff;background:rgba(20,24,50,.88);padding:0 4px;border-radius:4px;white-space:nowrap} .first .coach{position:absolute;transform:translate(-50%,-100%);padding:7px 14px;border-radius:10px;background:var(--sl-accent);color:#fff;font:600 13px/1.3 -apple-system,system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.22)}
    .fsug{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px 0;min-height:24px;align-items:center} .fsug.wait{opacity:.55;padding-left:14px} .reply .fsug button{all:unset;cursor:pointer;display:inline-block;width:auto;height:auto;flex:none;padding:2px 9px;border-radius:11px;border:1px solid color-mix(in srgb,var(--sl-accent) 55%,transparent);font:500 11.5px/18px -apple-system,system-ui,sans-serif;color:var(--sl-fg);white-space:nowrap;opacity:.9} .reply .fsug button:hover{background:color-mix(in srgb,var(--sl-accent) 22%,transparent);opacity:1}
    .ckm{position:fixed;inset:0;pointer-events:none} .ckm i{position:absolute;box-sizing:border-box;outline:1.5px dashed #e0a100;outline-offset:-2px;background:repeating-linear-gradient(135deg,rgba(224,161,0,.14) 0 8px,transparent 8px 16px)} .ckm i::after{content:attr(data-t);position:absolute;left:8px;top:8px;font:600 11px/18px -apple-system,system-ui,sans-serif;color:#6b4b00;background:#ffe9a8;padding:0 7px;border-radius:4px;white-space:nowrap}
    .cka{display:flex;gap:8px;margin:6px 0 2px} .cka button{all:unset;cursor:pointer;font:600 11.5px/22px -apple-system,system-ui,sans-serif;padding:0 10px;border-radius:6px;background:#ffd98a;color:#3b2a00} .cka button.cko{background:rgba(127,127,127,.22);color:inherit} .cka button:hover{filter:brightness(1.08)}
    .tnh{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .18s} .tnh.show,.tnh.drag,.tnh.lit{opacity:1} .tnh.lit:not(.show):not(.drag) .th:not(.hot){opacity:0;pointer-events:none} .tnh.drag .th:not(.on){opacity:.25}
    .tnh .th{position:absolute;pointer-events:auto;touch-action:none;user-select:none;box-sizing:border-box} .tnh .th .pill{position:absolute;left:50%;top:100%;transform:translate(-50%,4px);font:600 10.5px/16px -apple-system,system-ui,sans-serif;color:#fff;background:var(--sl-accent);padding:0 6px;border-radius:8px;white-space:nowrap;opacity:0;transition:opacity .12s;pointer-events:none} .tnh .th:hover .pill,.tnh .th.on .pill,.tnh .th.hot .pill{opacity:1} .tnh .th.hot{animation:tnhot 1s ease-in-out infinite} @keyframes tnhot{50%{filter:brightness(1.6)}}
    .tnh .gap{background:rgba(59,99,251,0);transition:background .12s} .tnh .gap::before{content:'';position:absolute;background:var(--sl-accent);opacity:.55} .tnh .gap.gy{cursor:ns-resize} .tnh .gap.gy::before{left:10%;right:10%;top:50%;height:1px} .tnh .gap.gx{cursor:ew-resize} .tnh .gap.gx::before{top:10%;bottom:10%;left:50%;width:1px} .tnh .gap:hover,.tnh .gap.on{background:rgba(59,99,251,.10)} .tnh .gap.hot{background:rgba(59,99,251,.22)} .tnh .gap.hot::before{opacity:1} .tnh .gap .pill{top:50%;transform:translate(-50%,-50%)}
    .tnh .chip{width:24px;height:24px;border-radius:12px;background:#fff;color:var(--sl-accent);border:1.5px solid var(--sl-accent);display:flex;align-items:center;justify-content:center;font:600 11px/1 -apple-system,system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.18);cursor:ew-resize} .tnh .chip.wide{width:auto;padding:0 7px;white-space:nowrap} .tnh .chip.ns{cursor:ns-resize} .tnh .chip.time{font-size:14px} .tnh .chip.on,.tnh .chip:hover,.tnh .chip.hot{background:var(--sl-accent);color:#fff}
    .tnh .zone{background:rgba(255,140,0,0);transition:background .12s} .tnh .zone:hover,.tnh .zone.on,.tnh .zone.hot{background:rgba(255,140,0,.28)} .tnh .zone.margin{outline:1px dashed rgba(59,99,251,.5);outline-offset:-1px} .tnh .zone.margin:hover,.tnh .zone.margin.on,.tnh .zone.margin.hot{background:rgba(59,99,251,.14)} .tnh .zone.t,.tnh .zone.b{cursor:ns-resize} .tnh .zone.l,.tnh .zone.r{cursor:ew-resize} .tnh .zone .pill{background:#e07a00;top:50%;transform:translate(-50%,-50%)} .tnh .zone.margin .pill{background:var(--sl-accent)}
    .tnh .sq{width:9px;height:9px;background:#fff;border:1.5px solid var(--sl-accent);border-radius:2px;box-shadow:0 1px 2px rgba(0,0,0,.25)} .tnh .sq.e{cursor:ew-resize} .tnh .sq.s{cursor:ns-resize} .tnh .dot{width:10px;height:10px;border-radius:50%;background:#fff;border:1.5px solid #ff7a59;box-shadow:0 1px 2px rgba(0,0,0,.25);cursor:nwse-resize} .tnh .dot .pill{background:#ff7a59}
    .tnh .move{cursor:grab;outline:1.5px dashed rgba(59,99,251,.7);outline-offset:2px} .tnh .move.on{cursor:grabbing;outline-style:solid} .tnh .swatch{width:18px;height:18px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1.5px var(--sl-accent),0 1px 3px rgba(0,0,0,.3);cursor:pointer;overflow:hidden} .tnh .swatch input{position:absolute;inset:-8px;width:40px;height:40px;opacity:0;cursor:pointer}
    .tnr .tnf.hot label{color:var(--sl-fg)}
    .dz{position:fixed;inset:0;pointer-events:none;z-index:3} .dz .dzp{position:absolute;box-sizing:border-box;border:1.5px dashed rgba(0,0,0,.3);border-radius:8px} .dz .dzp.here{border-color:transparent}
    .dz .dzt{position:absolute;display:none;align-items:center;justify-content:center;box-sizing:border-box;border:2px dashed rgba(0,0,0,.6);border-radius:8px;background:rgba(255,255,255,.55);backdrop-filter:grayscale(1);animation:fade .12s ease-out}
    .dz .dzt .lbl{display:flex;align-items:center;justify-content:center;width:64px;height:64px;border:2px dashed rgba(0,0,0,.6);border-radius:10px;background:rgba(255,255,255,.75);color:#333;font-size:0} .dz .dzt .lbl::before{content:'';display:block;width:32px;height:32px;background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' fill='none' stroke='%23333' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='4' y='6' width='24' height='20' rx='3'/><circle cx='12' cy='13' r='2.5'/><path d='M5 24l7-7 5 5 4-4 6 6'/></svg>") center/contain no-repeat}
    .dz .dzt.small .lbl{width:40px;height:40px} .dz .dzt.small .lbl::before{width:22px;height:22px}
    .edsel .lbl{position:absolute;left:50%;top:100%;transform:translate(-50%,6px);background:var(--sl-accent);color:#fff;font:600 10.5px/16px -apple-system,system-ui,sans-serif;padding:0 6px;border-radius:3px;white-space:nowrap;display:none} .edsel.drag .lbl{display:block}
    .epop .sep{padding:6px 10px 2px;color:var(--sl-muted);font-size:10.5px} .epop .row.more{color:var(--sl-accent);font-size:11px}
    .epanel .grip{cursor:ew-resize;user-select:none} .epanel label.grip:hover,.epanel .eshort.grip:hover{color:var(--sl-fg)}
    .reply .tools .ed.on{background:var(--sl-hover);color:var(--sl-fg)}
    .tnr{margin:7px 0 2px;display:flex;flex-direction:column;gap:4px} .tnr .tnf{display:grid;grid-template-columns:76px minmax(40px,1fr) 104px;align-items:center;gap:6px} .tnr .tns{-webkit-appearance:none;appearance:none;width:100%;height:14px;margin:0;background:none;cursor:pointer} .tnr .tns::-webkit-slider-runnable-track{height:3px;border-radius:2px;background:var(--sl-line)} .tnr .tns::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;margin-top:-4.5px;border-radius:50%;background:var(--sl-fg);border:2px solid var(--sl-bar);box-shadow:0 0 0 1px var(--sl-line)} .tnr .tnf.tuned .tns::-webkit-slider-thumb{background:var(--sl-accent)} .tnr .tns::-moz-range-track{height:3px;border-radius:2px;background:var(--sl-line)} .tnr .tns::-moz-range-thumb{width:10px;height:10px;border-radius:50%;background:var(--sl-fg);border:1px solid var(--sl-line)} .tnr .tns:focus-visible{outline:none} .tnr .tsw{all:unset;box-sizing:border-box;width:26px;height:24px;border-radius:6px;border:1px solid var(--sl-line);padding:0;cursor:pointer;background:none;justify-self:start} .tnr .tsw::-webkit-color-swatch-wrapper{padding:2px} .tnr .tsw::-webkit-color-swatch{border:none;border-radius:4px} .tnr .tnf.color{grid-template-columns:76px 30px 1fr} .tnr .tnf.words{grid-template-columns:76px 1fr} .tnr .tnf>label{color:var(--sl-muted);font-size:11px;cursor:ew-resize;user-select:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .tnr .tnf>label:hover{color:var(--sl-fg)} .tnr .tnf.tuned>label{color:var(--sl-accent)} .tnr .tnf.off>label{color:#e5533d;text-decoration:underline dotted;text-underline-offset:2px}
    .tnr .tnc{display:flex;align-items:center;gap:3px;min-width:0} .tnr .ein{all:unset;box-sizing:border-box;flex:1;min-width:0;width:100%;height:24px;border:1px solid var(--sl-line);border-radius:6px;padding:0 7px;background:var(--sl-field);color:var(--sl-fg);font-size:12px;font-variant-numeric:tabular-nums} .tnr .ein:focus{border-color:var(--sl-accent)} .tnr .tnu{color:var(--sl-muted);font-size:10.5px;min-width:16px;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:72px}
    .en .dsk{margin:6px 0 0;font-size:11.5px;line-height:1.4;color:var(--sl-muted)} .en .dsk p{margin:2px 0} .en .dsk p[title]{cursor:help} .en .dsk .f{color:var(--sl-fg)} .en .dsk .f::before{content:'· ';color:var(--sl-muted)}
    .tnr .etok{all:unset;cursor:pointer;width:18px;height:22px;display:inline-flex;align-items:center;justify-content:center;color:var(--sl-muted);border-radius:5px;font-size:12px;flex:none} .tnr .etok:hover{background:var(--sl-hover);color:var(--sl-fg)} .tnr .etok.on{color:var(--sl-accent)} .tnr .tnd{color:var(--sl-muted);font-size:11px;margin-top:2px;word-wrap:break-word} .tnr .tnd:empty{display:none} .tnr.tnw{flex-direction:row;align-items:center;gap:8px;color:var(--sl-muted);font-size:11px;margin:6px 0 2px}
    .hl{position:fixed;border:1px solid #6b8cff;background:rgba(107,140,255,.06);pointer-events:none;display:none;box-shadow:0 0 0 1px rgba(255,255,255,.25) inset}
    .hl.save{border-color:#ffb02e;background:rgba(255,176,46,.08)} .hl.save .tag{background:#fff1d6;color:#5a3b00} .hl.saving{display:block!important;border:2px solid #ffb02e;animation:svp 1s ease-in-out infinite} @keyframes svp{50%{background:rgba(255,176,46,.18)}}
    .hl .tag{position:absolute;left:-1px;top:-24px;display:flex;align-items:center;gap:6px;background:#e9efff;color:#1b2a6b;font:500 12px/18px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;padding:1px 8px 1px 6px;border-radius:5px;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.2)}
    .hl .tag .ic{display:inline-flex;width:14px;height:14px;color:#3f4f93;flex:none} .hl .tag .ic svg{width:14px;height:14px;display:block} .hl .tag .w{color:#4b5563;font-weight:400} .hl .tag .walk{color:#3f4f93;font-size:11px;margin-left:2px} .hl .tag .walk b{font-weight:600;color:#1b2a6b}
    .mark{position:fixed;display:none;pointer-events:none;border:2px solid #ffb02e;border-radius:3px;box-shadow:0 0 0 4px rgba(255,176,46,.25);animation:svp 1.2s ease-in-out 3} .mark.on{display:block}
    .hl .dot{position:absolute;width:5px;height:5px;background:#fff;border-radius:50%;left:4px;top:4px} .hl.tap .tag{pointer-events:auto;display:flex;align-items:center;gap:2px;padding:3px 3px 3px 10px;border-radius:10px;max-width:calc(var(--vw,100vw) / var(--uz,1) - 24px);box-sizing:border-box} .hl.tap .tag b{font-weight:500;overflow:hidden;text-overflow:ellipsis;margin-right:4px;min-width:0} .hl.tap .tag button{all:unset;flex:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;min-width:32px;height:32px;border-radius:8px} .hl.tap .tag button[data-k=go]{padding:0 12px;margin-left:4px;background:#3b63fb;color:#fff;font:600 12px/1 -apple-system,sans-serif} .hl.tap.save .tag button[data-k=go]{background:#b45309}
    @keyframes drop{from{opacity:0;transform:translate(-4px,-40px)}to{opacity:1;transform:translate(-4px,-28px)}} @keyframes spin{to{transform:rotate(360deg)}}
    .av{width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex:none;font:600 10px/1 -apple-system,sans-serif;color:#fff;background:#6e6e73} .av.ch{background:var(--sl-ch,#fff);box-shadow:inset 0 0 0 1px rgba(255,255,255,.22);transition:background .35s cubic-bezier(.42,0,0,1)}
    .av.mem{background:radial-gradient(circle at 50% 50%,#151e42,#08101f)} .av.sd{background:radial-gradient(circle at 50% 50%,#151e42,#08101f)} .av.sd svg .core{animation:pulse 2.4s ease-in-out infinite} @keyframes pulse{0%,100%{opacity:1}50%{opacity:.1}}
    .card{position:relative;flex:none;width:100%;display:flex;flex-direction:column;max-height:calc(var(--vh,100vh) * .5 / var(--uz,1));background:var(--sl-bar);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);pointer-events:auto;color:var(--sl-fg);backdrop-filter:blur(18px) saturate(1.4);font-size:12.5px;line-height:1.4;overflow:hidden;animation:fade .15s ease-out} .card.still{animation:none} .card:focus-within{border-color:var(--sl-accent)} .card.min{cursor:pointer} .card.lit,.card.min:hover{border-color:var(--sl-accent)} .card.min.resolved{opacity:.6} .card .pv{display:none}
.card .hd .ttl{display:flex;align-items:center;gap:8px;flex:1;min-width:0;padding:0 4px 0 6px;font-size:13px;color:var(--sl-fg)} .card .hd .ttl b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .card .hd .ttl svg{flex:none;color:#b4c4ff} .card.min .hd .ttl{display:none} .card:not(.min) .hd .sp{display:none} .card.min .pv{display:block;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 2px 0 8px;font-size:12px;color:var(--sl-fg)} .card.min .sp{display:none} .card .cf{display:flex;align-items:center;gap:6px;padding:7px 8px 7px 12px;background:rgba(255,77,79,.14);border-bottom:1px solid var(--sl-bar-line);font-size:12px} .card .cf span{flex:1} .card .cf button{all:unset;cursor:pointer;padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:500;background:var(--sl-hover);color:var(--sl-fg)} .card .cf .yes{background:#ff4d4f;color:#fff} .card .hd .st{width:8px;height:8px;border-radius:50%;flex:none;margin-left:6px} .card .hd .st,.card .issue i{cursor:pointer;transition:transform .15s} .card .hd .st:hover,.card .issue i:hover{transform:scale(1.5)}
    .card.docked{position:fixed;width:340px;max-height:calc(var(--vh,100vh) * .6 / var(--uz,1));zoom:var(--uz,1);overflow:visible;animation:startIn .2s ease-out} .card.docked.still{animation:none} .card.docked>.hd{border-radius:11px 11px 0 0} .card.docked>.reply{border-radius:0 0 11px 11px}
    @keyframes fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
    .card .hd{display:flex;align-items:center;gap:6px;min-height:28px;box-sizing:border-box;padding:4px 6px 4px 4px;background:rgba(0,0,0,.14);border-bottom:1px solid var(--sl-bar-line);color:var(--sl-fg);user-select:none} .card .hd .sp{flex:1} .card .hd button{all:unset;cursor:pointer;color:var(--sl-muted);display:inline-flex;padding:3px;border-radius:5px} .card .hd button:hover{background:var(--sl-hover);color:var(--sl-fg)} .card .hd button.res.on{color:#34a853} .card.resolved .entries{opacity:.75}
    .entries{flex:1 1 auto;min-height:0;overflow:auto;padding:0 10px} .card>:not(.entries){flex:none}
    .cards{position:fixed;top:8px;right:8px;width:300px;max-height:calc(var(--vh,100vh) / var(--uz,1) - 16px);display:flex;flex-direction:column;gap:6px;overflow:auto;overscroll-behavior:contain;scrollbar-width:none;pointer-events:auto} .cards::-webkit-scrollbar{display:none} .cards:empty{display:none}
    .card .tgs{display:none;flex-direction:column;padding:0 8px 6px 10px} .card.min>.tgs:not(:empty){display:flex} .card .tgs .sh{all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;padding:3px 0;color:var(--sl-fg)} .card .tgs .sh .lb{flex:1;min-width:0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11.5px;color:var(--sl-muted)} .card .tgs .sh:hover .lb{color:var(--sl-fg)}
    .en{display:flex;gap:9px;padding:6px 2px 8px} .en .b{flex:1;min-width:0} .en .who{display:flex;align-items:baseline;gap:6px;font-size:11.5px} .en .who b{font-weight:600} .en .who time{color:var(--sl-muted);font-size:11px} .en .who .src{color:var(--sl-muted);font-size:10.5px;letter-spacing:.2px} .en .who .m{margin-left:auto;color:var(--sl-muted);cursor:pointer;display:inline-flex;align-self:center}
    .en p{margin:3px 0 0;white-space:pre-wrap;word-wrap:break-word} .en .why{margin-top:4px;color:var(--sl-muted);font-size:11.5px} .en .why.hidden{display:none}
    .en .link{all:unset;cursor:pointer;color:var(--sl-accent);font-size:11px;margin-top:3px;display:inline-block} .en .link:hover{text-decoration:underline}
    .en .impact p{color:var(--sl-fg);background:var(--sl-tint);border-radius:6px;padding:5px 7px} .en .kind{font-size:10.5px;color:var(--sl-muted);text-transform:none;margin-right:4px}
    .acts{display:flex;gap:6px;margin-top:6px} .acts button{all:unset;cursor:pointer;font:500 11.5px/1 -apple-system,sans-serif;padding:6px 10px;border-radius:999px;background:var(--sl-btn);color:var(--sl-btn-fg)} .acts button.sec{background:var(--sl-hover);color:var(--sl-fg)} .acts button.sh{background:none;color:var(--sl-fg);display:inline-flex;align-items:center;gap:7px;padding:6px 4px} .acts .sh .tgl{margin-left:0} .acts .kept{font-size:11px;color:#34a853;align-self:center}
    .sug{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px} .sug button{all:unset;cursor:pointer;font:500 11.5px/1 -apple-system,sans-serif;padding:5px 9px;border-radius:999px;border:1px solid var(--sl-line);color:var(--sl-accent)} .sug button:hover{background:var(--sl-hover)}
    .rd{margin-top:8px} .rd .opt{all:unset;box-sizing:border-box;display:flex;gap:10px;align-items:center;width:100%;padding:6px;margin-bottom:6px;border-radius:8px;border:1px solid var(--sl-line);cursor:pointer} .rd .opt:hover{background:var(--sl-hover)} .rd .opt.on{border-color:var(--sl-accent)} .rd .opt img{width:72px;height:44px;flex:none;aspect-ratio:auto;margin:0;border-radius:4px} .rd .opt .ic{width:72px;height:44px;flex:none;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border-radius:4px;border:1px solid var(--sl-line);background:var(--sl-field)} .rd .opt .tx{display:flex;flex-direction:column;gap:1px;min-width:0} .rd .opt .sub{color:var(--sl-muted);font-size:11.5px} .rd img{display:block;width:100%;border-radius:6px;border:1px solid var(--sl-line);aspect-ratio:16/9;object-fit:cover;object-position:top;margin-bottom:6px}
    .wf{position:absolute;left:0;right:0;border:1px dashed #9aa4b2;background:repeating-linear-gradient(135deg,#f3f4f6 0 12px,#e9ebef 12px 24px);display:flex;align-items:flex-start;justify-content:flex-start;padding:10px 14px;font:500 12px/1 ui-monospace,Menlo,monospace;color:#5b6472;box-sizing:border-box;transition:opacity .45s}
    .dots{display:inline-flex;gap:3px;align-items:center;height:14px} .dots i{width:4px;height:4px;border-radius:50%;background:var(--sl-muted);animation:bl 1.2s infinite} .dots i:nth-child(2){animation-delay:.2s} .dots i:nth-child(3){animation-delay:.4s} @keyframes bl{0%,80%,100%{opacity:.25}40%{opacity:1}}
    .thinking{color:var(--sl-muted);font-size:11px;margin-top:3px;max-height:28px;overflow:hidden}
    .en.fresh{animation:fade .25s ease-out} .thinking.step{animation:fade .22s ease-out} .en.work .wav{display:inline-flex}
    .av.ghost{background:var(--sl-hover);animation:ghost 1.4s ease-in-out infinite} @keyframes ghost{50%{opacity:.4}}
    .en.work.known .wav .av{animation:agentIn .3s cubic-bezier(.2,.7,.2,1)} .en.work.known .who b{display:inline-block;animation:fade .3s ease-out} @keyframes agentIn{from{opacity:0;transform:scale(.6)}}
    .selbox{position:absolute;pointer-events:none;box-sizing:content-box;margin:-5px;padding:5px;--g:linear-gradient(var(--sl-accent) 0 0);background:var(--g) 0 0/10px 2px,var(--g) 0 0/2px 10px,var(--g) 100% 0/10px 2px,var(--g) 100% 0/2px 10px,var(--g) 0 100%/10px 2px,var(--g) 0 100%/2px 10px,var(--g) 100% 100%/10px 2px,var(--g) 100% 100%/2px 10px;background-repeat:no-repeat;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sl-accent) 45%,transparent);filter:drop-shadow(0 0 1px rgba(255,255,255,.9))}
    .fgl{margin:4px 0 0;padding:0;list-style:none;font-size:12px} .fgl li{padding:1px 0;word-wrap:break-word} .fgl li.more,.fgm{color:var(--sl-muted);font-size:11px} .fgm{margin-top:3px} .reply .bd.on{background:var(--sl-hover);color:var(--sl-fg)}
    .strip{display:flex;gap:6px;overflow-x:auto;padding:8px 10px 2px} .strip img,.att img{display:block;object-fit:cover;border-radius:6px;background:var(--sl-hover)} .strip button{all:unset;cursor:grab;flex:none;position:relative;border-radius:7px;box-shadow:0 0 0 1px var(--sl-line)} .strip button.on{box-shadow:0 0 0 2px var(--sl-accent)} .strip img{width:64px;height:48px}
    .att{display:flex;gap:6px;flex-wrap:wrap;padding:6px 10px 0} .att span{display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--sl-muted);background:var(--sl-hover);border-radius:7px;padding:3px 6px 3px 3px;max-width:100%} .att img{width:28px;height:22px;border-radius:4px} .att b{font-weight:500;color:var(--sl-fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px} .att i{cursor:pointer;font-style:normal;padding:0 2px} .att span[data-open]{cursor:pointer} .att span[data-open]:hover{background:var(--sl-line)} .att span[data-open]:hover b{text-decoration:underline;text-underline-offset:2px}
    .reply .in.drop{background:var(--sl-tint)} .en .refs{display:flex;gap:6px;flex-wrap:wrap;margin-top:5px} .en .refs figure{margin:0;font-size:10.5px;color:var(--sl-muted)} .en .refs img{display:block;width:96px;height:68px;object-fit:cover;border-radius:6px;box-shadow:0 0 0 1px var(--sl-line);margin-bottom:2px}
    .reply .tools .rc.on{background:var(--sl-hover);color:var(--sl-fg)} .reply .tools .rc+.rc{margin-left:0} .acts .rl{font-size:11px;color:var(--sl-muted);align-self:center;margin-left:auto}
    .reply .in{display:flex;flex-direction:column;padding:9px 8px 7px 12px} .entries:not(:empty)~.reply{border-top:1px solid var(--sl-bar-line)} .reply textarea{all:unset;display:block;box-sizing:border-box;width:100%;min-height:34px;max-height:119px;overflow-y:auto;font-size:12.5px;line-height:17px;color:var(--sl-fg);white-space:pre-wrap;overflow-wrap:break-word;padding-right:5px} .reply textarea::placeholder{color:var(--sl-muted)} .reply .tools{display:flex;align-items:center;gap:2px;margin:5px 0 0 -5px} .reply .tools .sp{flex:1} .reply button{all:unset;cursor:pointer;width:24px;height:24px;border-radius:6px;flex:none;color:var(--sl-muted);display:inline-flex;align-items:center;justify-content:center} .reply button:hover{background:var(--sl-hover);color:var(--sl-fg)} .reply button.go{margin-left:4px;border-radius:50%;background:var(--sl-accent);color:var(--sl-accent-fg);opacity:0;transform:scale(.6);pointer-events:none;transition:opacity .15s,transform .15s} .reply .in.has button.go{opacity:1;transform:none;pointer-events:auto} .att .fi,.en .refs .fi{display:flex;align-items:center;justify-content:center;color:var(--sl-muted);background:var(--sl-hover)} .att .fi{width:28px;height:22px;border-radius:4px} .en .refs .fi{width:96px;height:68px;border-radius:6px;box-shadow:0 0 0 1px var(--sl-line);margin-bottom:2px} .en .refs figcaption{max-width:96px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .bar{position:fixed;left:50%;bottom:55px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;height:56px;max-width:calc(var(--vw,100vw) / var(--uz,1) - 16px);box-sizing:border-box;background:var(--sl-bar);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);pointer-events:auto;backdrop-filter:blur(24px);overflow:hidden} .bar.drag{box-shadow:var(--sl-shadow),0 12px 32px rgba(0,0,0,.3)}
    .bar button{all:unset;cursor:pointer;color:var(--sl-bar-fg);display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:8px;position:relative} .bar button:hover{background:var(--sl-hover)} .bar button.on{background:var(--sl-bar-on);color:var(--sl-bar-on-fg)} .bar .ims.on b{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--sl-bar-on-fg);color:var(--sl-bar-on);font:700 11px/1 -apple-system,BlinkMacSystemFont,sans-serif} .bar .sep{width:1px;align-self:stretch;background:var(--sl-bar-line);margin:0 4px} .bar .tg .rdz:not(.top){display:none!important} .bar .svs,.bar .ops,.bar .sps{display:inline-flex;align-items:center;gap:0} .bar .cms{display:inline-flex;align-items:center;gap:16px} .bar .svm,.bar .cmm,.bar .opm,.bar .spm{width:16px!important;height:32px;border-radius:6px;margin-left:1px} .bar .svm svg,.bar .cmm svg,.bar .opm svg,.bar .spm svg{width:12px!important;height:12px!important} .bar .op.hidden+.opm{display:none} .bar button.wait{opacity:.38;cursor:default} .bar button.wait:hover{background:none} .bar .op.wait+.opm{opacity:.38;pointer-events:none} .menu button[disabled]{opacity:.4;cursor:default} .menu .vh{display:flex;align-items:center;gap:6px;padding:6px 6px 6px 10px;font-size:12px;color:var(--sl-muted)} .menu .vh span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:8px} .menu .vh button{all:unset;cursor:pointer;width:auto;padding:5px 10px;border-radius:999px;font-size:11.5px;font-weight:500;background:var(--sl-hover);color:var(--sl-fg)} .menu .vh button:last-child{background:var(--sl-accent);color:var(--sl-accent-fg)} .menu .vh button::before,.menu .vi::before{display:none} .vh button:disabled,.menu .vi:disabled{opacity:.4;cursor:default} .menu:has(.vm){max-width:440px;min-width:300px} .menu.notched::after,.gal.notched::after,.start.notched::after,.card.docked.notched::after{content:'';position:absolute;left:var(--nx);bottom:-7px;width:12px;height:12px;margin-left:-7px;background:var(--sl-bar);border:solid var(--sl-bar-line);border-width:0 1px 1px 0;transform:rotate(45deg);clip-path:polygon(100% 0,100% 100%,0 100%);pointer-events:none} .menu.below::after,.gal.below::after,.start.below::after{bottom:auto;top:-7px;transform:rotate(225deg)} .bar button.open{background:var(--sl-hover)} .menu .vr{display:flex;align-items:center} .menu .vr>button:first-child{flex:1;min-width:0;overflow:hidden} .menu .vr .vn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis} .menu .vr .sub{flex:none} .menu .vi{flex:none} .menu .vi.in{color:var(--sl-accent)!important} .menu .vi.busy{animation:slbusy 1.2s ease-in-out infinite} .menu .vi.once{animation:slbusy .9s ease-in-out 1} @keyframes slbusy{50%{opacity:.35}} .menu .vr.lit>button:first-child{animation:sllit 1.4s ease-out 1} @keyframes sllit{0%{background:var(--sl-hover)}100%{background:transparent}} .menu .vi{width:auto!important;padding:7px 6px!important;color:var(--sl-muted)!important} .menu .vi:hover{color:var(--sl-fg)!important} .menu .vr>button.on .vn{cursor:text} .menu .vr input{all:unset;flex:1;margin:3px 6px;padding:6px 8px;border-radius:6px;background:var(--sl-field);color:var(--sl-fg);font-size:12.5px} .bar .views.dirty::after{content:'';position:absolute;top:5px;right:5px;width:7px;height:7px;border-radius:50%;background:var(--sl-accent)} .bar .sv::after{content:'';position:absolute;top:5px;right:6px;width:8px;height:8px;border-radius:50%;box-sizing:border-box;opacity:0;pointer-events:none;box-shadow:0 0 0 2px var(--sl-bar)} .bar .sv.on::after{box-shadow:0 0 0 2px var(--sl-bar-on)} .bar .sv.saving::after{opacity:1;border:1.5px solid currentColor;border-right-color:transparent;animation:slSpin .7s linear infinite} .bar .sv.saved::after{opacity:1;background:#2fb344;animation:svOk 1.5s cubic-bezier(.2,.7,.2,1) forwards} @keyframes svOk{0%{transform:scale(1)}30%{transform:scale(1.45)}55%{transform:scale(1)}80%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1)}} .gal{position:fixed;width:min(760px, calc(var(--vw,100vw) / var(--uz,1) - 32px));box-sizing:border-box;padding:10px;background:var(--sl-bar);color:var(--sl-fg);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);backdrop-filter:blur(24px);pointer-events:auto;animation:fade .15s ease-out} .gal .gh{display:flex;gap:8px;margin-bottom:10px} .gal input{all:unset;flex:1;box-sizing:border-box;font-size:12.5px;padding:8px 10px;border-radius:8px;background:var(--sl-field);color:var(--sl-fg)} .gal input::placeholder{color:var(--sl-muted)} .gal .gr{display:flex;gap:10px;overflow-x:auto;overflow-y:hidden;padding-bottom:6px;min-height:136px;scrollbar-width:thin;overscroll-behavior-x:contain} .gal .gt{all:unset;cursor:pointer;flex:none;width:168px;display:flex;flex-direction:column;gap:6px;position:relative} .gal .gt:focus-visible img,.gal .gt:focus-visible .gi{box-shadow:0 0 0 2px var(--sl-accent)} .gal .gx{position:absolute;top:6px;right:6px;width:20px;height:20px;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font:600 14px/20px -apple-system,sans-serif;font-style:normal;text-align:center;display:none;cursor:pointer} .gal .gt:hover .gx,.gal .gt:focus-visible .gx,.gal .gt:focus-within .gx{display:block} :host([data-touch]) .gal .gx{display:block;width:26px;height:26px;line-height:26px} .gal .gx:hover{background:#000} .gal .gt img,.gal .gt .gi{display:block;width:168px;height:112px;object-fit:cover;object-position:top;border-radius:8px;box-shadow:0 0 0 1px var(--sl-bar-line);background:var(--sl-hover)} .gal .gt:hover img,.gal .gt:hover .gi{box-shadow:0 0 0 2px var(--sl-accent)} .gal .gt span{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .gal .ge{margin:12px 4px;color:var(--sl-muted);font-size:12px} .tgl{margin-left:auto;padding-left:0;width:28px;height:16px;border-radius:8px;background:var(--sl-hover);position:relative;flex:none;transition:background .15s} .tgl i{position:absolute;left:2px;top:2px;width:12px;height:12px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s} .tgl.on{background:var(--sl-accent)} .tgl.on i{transform:translateX(12px)} .bar .tg{display:flex;align-items:center;gap:16px;padding:0 8px} .bar.ask .tg{display:none} .bar.ask .who{flex:1}
    .bar .lg{display:flex;align-items:center;justify-content:center;gap:4px;min-width:56px;align-self:stretch;box-sizing:border-box;padding:0 4px 0 0;margin-right:-8px;cursor:grab;touch-action:none} .bar.drag .lg{cursor:grabbing} .bar .grip{width:2px;height:16px;border-radius:1px;background:var(--sl-bar-fg);opacity:.2;flex:none} .bar .lg:hover .grip,.bar.drag .grip{opacity:.6} .bar .mk{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:8px;background:radial-gradient(circle,#151e42,#08101f 140%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)} .bar button svg{width:20px;height:20px} .bar .more{margin-right:8px} .bar .x{align-self:stretch;width:37px;height:auto;border-radius:0;margin-left:-8px;border-left:1px solid var(--sl-bar-line);background:rgba(255,255,255,.05)} .bar .x svg{width:18px;height:18px} .bar .x:hover{background:rgba(255,255,255,.05);opacity:.5} .bar .who{display:flex;align-items:center;gap:6px;margin:0 6px 0 2px;animation:fade .25s ease-out} .bar .who input{all:unset;width:170px;font:500 13px/1 -apple-system,sans-serif;color:var(--sl-bar-fg);padding:7px 10px;border-radius:999px;background:var(--sl-hover)} .bar .who input::placeholder{color:var(--sl-muted)} .bar .who button{width:26px;height:26px;border-radius:50%;background:var(--sl-accent);color:var(--sl-accent-fg)}
    .bar.ask > button:not(.x),.bar.ask .sep{display:none} .bar .views{width:auto;padding:0 10px;font:500 12px/1 -apple-system,sans-serif;gap:6px}
    .bar .n{position:absolute;top:3px;right:3px;min-width:14px;height:14px;border-radius:7px;background:var(--sl-accent);color:var(--sl-accent-fg);font:600 9px/14px -apple-system,sans-serif;text-align:center;padding:0 3px}
    .menu{position:fixed;bottom:123px;left:50%;transform:translateX(-50%);background:var(--sl-bar);color:var(--sl-fg);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);backdrop-filter:blur(18px) saturate(1.4);padding:6px;width:max-content;min-width:220px;max-width:340px;pointer-events:auto;font-size:12.5px;box-sizing:border-box}
    .menu button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;width:100%;padding:7px 10px;border-radius:6px;gap:10px;align-items:center;color:var(--sl-fg);white-space:nowrap} .menu button:hover{background:var(--sl-hover)}
    .menu button::before{content:"";display:inline-block;width:12px;flex:none;font-size:11px;line-height:1;text-align:center} .menu button.on::before{content:"✓"}
    .menu .sub{color:var(--sl-muted);font-size:11px;margin-left:auto;padding-left:18px;flex:none} .menu hr{border:0;border-top:1px solid var(--sl-line);margin:4px 0} .menu .sw{width:12px;height:12px;border-radius:50%;flex:none;box-shadow:0 0 0 1px var(--sl-line)}
    .start input{all:unset;box-sizing:border-box;font-size:12.5px;padding:7px 10px;border-radius:8px;border:1.5px solid var(--sl-accent);background:var(--sl-field);color:var(--sl-fg)}
    .start{position:fixed;bottom:123px;left:50%;transform:translateX(-50%);background:var(--sl-bar);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);backdrop-filter:blur(24px);padding:14px 16px;width:340px;pointer-events:auto;font-size:13px;color:var(--sl-fg);animation:startIn .2s ease-out} @keyframes startIn{from{opacity:0;translate:0 4px}} .start p{margin:0 0 10px;line-height:1.4} .start > .x{all:unset;float:right;cursor:pointer;color:var(--sl-muted);font-size:16px;line-height:1;margin:-6px -8px 0 8px;padding:2px 4px;position:relative;z-index:1} .start > .x:hover{color:var(--sl-fg)} .start .acts{margin:0} .start:has(.slcf){backdrop-filter:none;-webkit-backdrop-filter:none;background:linear-gradient(var(--sl-bar),var(--sl-bar)),var(--sl-under,#10162e);animation:none} .start:has(.slcf){z-index:2147483000} .start:has(.slcf) > .x{display:none} :host(.t-light) .start:has(.slcf){--sl-under:#fff} :host(.t-cream) .start:has(.slcf){--sl-under:#fbf7ef} .start .slcf{display:block;width:100%;min-width:min(440px,calc(100vw - 64px));height:220px;border:0;background:transparent;color-scheme:normal} .tour{position:fixed;inset:0;z-index:2147483600;pointer-events:auto;font:13px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif} .tour svg{position:absolute;inset:0;width:100%;height:100%} .tour .tsel{position:fixed;border:1.5px solid #6b8cff;border-radius:5px;box-shadow:0 0 0 4px rgba(107,140,255,.22);pointer-events:none} .tour .tsel .tag{position:absolute;left:-1px;top:-24px;background:#e9efff;color:#1b2a6b;font:500 12px/18px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;padding:1px 8px;border-radius:5px;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.2)} .tour .tring{position:fixed;border-radius:12px;pointer-events:none;box-shadow:0 0 0 2px #fff,0 0 0 6px rgba(107,140,255,.65);animation:tpulse 1.4s ease-in-out infinite} @keyframes tpulse{50%{box-shadow:0 0 0 2px #fff,0 0 0 11px rgba(107,140,255,.2)}} .tour .tip{position:fixed;width:330px;zoom:var(--uz,1);background:var(--sl-bar);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);border:1px solid var(--sl-bar-line);border-radius:14px;box-shadow:var(--sl-shadow),0 12px 40px rgba(0,0,0,.35);color:var(--sl-fg);padding:15px 18px 14px;transition:left .22s ease,top .22s ease} .tour .tk{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--sl-muted)} .tour .tt{display:block;font-size:15.5px;margin:1px 0 6px} .tour p{margin:0 0 14px;line-height:1.5} .tour p i{font-style:normal;color:var(--sl-fg);opacity:.85} .tour .tchip{display:inline-block;padding:0 8px;border-radius:999px;background:rgba(107,140,255,.2);font-weight:600;white-space:nowrap} .tour .ta{display:flex;align-items:center;gap:12px} .tour .skip,.tour .back{all:unset;cursor:pointer;color:var(--sl-muted);font-size:12.5px} .tour .skip:hover,.tour .back:hover{color:var(--sl-fg)} .tour .dots{flex:1;display:flex;gap:5px;justify-content:center} .tour .dots i{width:6px;height:6px;border-radius:50%;background:var(--sl-muted);opacity:.45} .tour .dots i.on{opacity:1} .tour .dots i.on{background:var(--sl-accent)} .tour .next{all:unset;cursor:pointer;background:var(--sl-accent);color:#fff;font-weight:600;font-size:13.5px;padding:8px 22px;border-radius:999px;box-shadow:0 2px 10px rgba(59,99,251,.4)} .tour .next:hover{filter:brightness(1.08)} .tour .next:focus-visible{outline:2px solid #fff;outline-offset:2px} .run{list-style:none;margin:0;padding:0;display:grid;gap:7px} .run li{display:grid;grid-template-columns:14px 1fr;column-gap:8px;animation:fade .2s ease-out} .run li i{width:10px;height:10px;margin-top:3px;border-radius:50%;border:1.5px solid #0d99ff;border-right-color:transparent;animation:slSpin .7s linear infinite} .run li.ok i{border:0;animation:none;margin-top:0} .run li.ok i::before{content:'✓';color:#34a853;font:700 12px/16px -apple-system,sans-serif;font-style:normal} .run b{font-weight:600} .run span{grid-column:2;color:var(--sl-muted);font-size:12px} .run .sw{display:flex;gap:4px;padding-top:4px} .run .sw em{width:14px;height:14px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(127,127,127,.35);animation:fade .3s ease-out backwards} @keyframes slSpin{to{transform:rotate(360deg)}} .start textarea{width:100%;height:120px;font:11px/1.4 ui-monospace,Menlo,monospace;border:1px solid var(--sl-line);background:var(--sl-field);color:var(--sl-fg);border-radius:6px;padding:6px;margin-bottom:8px;resize:none}
    .toast{position:fixed;top:14px;left:50%;transform:translateX(-50%);background:var(--sl-bar);color:var(--sl-bar-fg);box-shadow:var(--sl-shadow);font-size:12px;padding:8px 14px;border-radius:999px;pointer-events:none;animation:fade .2s ease-out;max-width:calc(var(--vw,100vw) * .7 / var(--uz,1))} .toast.act{pointer-events:auto;display:flex;align-items:center;gap:12px} .toast.act button{all:unset;cursor:pointer;font-weight:600;color:var(--sl-accent)}
    .hidden{display:none!important}
    .bar,.menu,.gal,.start,.runcard,.toast,.cards,.hl .tag,.wait{zoom:var(--uz,1)}
    .ui{position:fixed;left:var(--vx,0px);top:var(--vy,0px);width:var(--vw,100vw);height:var(--vh,100vh);transform:translateZ(0);pointer-events:none}
    :host([data-ph]) .bar{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom, 0px));transform:none;max-width:none;gap:0;padding:0 2px 0 0} :host([data-ph]) .bar .lg{min-width:48px;margin-right:0;padding:0;cursor:pointer} :host([data-ph]) .bar .grip,:host([data-ph]) .bar .sep,:host([data-ph]) .bar > .x{display:none}
    :host([data-ph]) .bar .tg{flex:1;gap:0;padding:0;justify-content:space-around} :host([data-ph]) .bar button{width:40px;height:44px} :host([data-ph]) .bar .svm,:host([data-ph]) .bar .cmm,:host([data-ph]) .bar .opm,:host([data-ph]) .bar .spm{width:18px!important;height:44px;margin-left:0} :host([data-ph]) .bar .more{margin-right:0}
    :host([data-tile]) .ui .bar.mini{left:12px;right:auto;bottom:12px;transform:none;width:14px;height:14px;padding:0;gap:0;border-radius:50%} :host([data-tile]) .bar.mini > :not(.lg){display:none} :host([data-tile]) .bar.mini .lg{min-width:14px;margin:0;padding:0;cursor:pointer} :host([data-tile]) .bar.mini .mk,:host([data-tile]) .bar.mini .grip{display:none}
    :host([data-tile]) .ui.mini .cards,:host([data-tile]) .ui.mini .startwrap,:host([data-tile]) .ui.mini .menuwrap,:host([data-tile]) .ui.mini .galwrap,:host([data-tile]) .ui.mini .runwrap{display:none}
    :host([data-ph]) .bar.mini{left:auto;width:auto;padding:0 4px} :host([data-ph]) .bar.mini > :not(.lg){display:none} :host([data-ph]) .ui.mini .cards,:host([data-ph]) .ui.mini .startwrap,:host([data-ph]) .ui.mini .menuwrap,:host([data-ph]) .ui.mini .galwrap,:host([data-ph]) .ui.mini .runwrap{display:none}
    :host([data-touch]) textarea,:host([data-touch]) input{font-size:16px!important}
    :host([data-touch]) .card .hd{min-height:40px} :host([data-touch]) .card .hd button{padding:8px} :host([data-touch]) .menu button{min-height:40px} :host([data-touch]) .card .tools button{min-width:36px;min-height:36px} :host([data-touch]) .tgl{width:36px;height:22px;border-radius:11px} :host([data-touch]) .tgl i{width:18px;height:18px} :host([data-touch]) .tgl.on i{transform:translateX(14px)}
    :host([data-ph]) .start .optel-read .acts{position:sticky;bottom:-14px;margin:0 -16px -14px;padding:8px 16px 14px;background:var(--sl-bar)}
    :host([data-ph]) .cards{left:8px;right:8px;width:auto} :host([data-ph]) .card{max-height:var(--colh,50vh)} :host([data-ph]) .ui.over .cards{display:none}
    :host([data-ph]) .runcard{left:8px;right:8px;top:auto;bottom:calc(72px + env(safe-area-inset-bottom, 0px));width:auto;max-height:calc(var(--vh,100vh) * .5 / var(--uz,1))} :host([data-ph]) .ui.focus .runcard{padding-bottom:0;overflow:hidden} :host([data-ph]) .ui.focus .runcard>:not(.rh){display:none} :host([data-ph]) .ui.focus .runcard .rh{margin-bottom:0;padding-bottom:12px;border-radius:12px}
    :host([data-touch]) .runcard .rh button{min-width:32px;min-height:32px;display:inline-flex;align-items:center;justify-content:center} :host([data-touch]) .start > .x{padding:8px 10px;margin:-12px -14px 0 8px}
    :host([data-ph]) .optel-read{min-width:0;max-width:none} .pfold{display:none!important} :host([data-ph]) .start .pfold{all:unset;display:inline-flex!important;margin-left:auto;width:28px;height:28px;align-items:center;justify-content:center;color:var(--sl-muted);cursor:pointer;transform:rotate(180deg)} :host([data-ph]) .start.min .pfold,:host([data-ph]) .ui.focus .start .pfold{transform:none}
    :host([data-ph]) .start.min .optel-read>:not(.hd2),:host([data-ph]) .ui.focus .start .optel-read>:not(.hd2){display:none} :host([data-ph]) .start.min .hd2,:host([data-ph]) .ui.focus .start .hd2{margin-bottom:0} :host([data-ph]) .start .hd2{cursor:pointer;min-height:28px}
    .wait{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);opacity:.8}.wait svg .core{animation:pulse 2.4s ease-in-out infinite}
  `;
  const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS_TEXT); root.adoptedStyleSheets = [sheet];
  root.innerHTML = `<div class="hl"><span class="dot"></span><span class="tag"></span></div><div class="mark"></div>
  <div class="layer pins"></div>
  <div class="ui"><div class="cards"></div><div class="startwrap"></div><div class="menuwrap"></div><div class="galwrap"></div><div class="toastwrap"></div>
  <div class="bar">
    <span class="lg" title="Drag to move (double-click: back in place)"><i class="grip"></i><span class="mk">${MARK(22)}</span></span><form class="who hidden"><input placeholder="Your name" autocomplete="given-name" maxlength="40"><button type="submit" title="Continue">${I.send}</button></form><span class="sep"></span>
    <span class="tg"><button class="ask" title="Ask: a request about this page, no part selected (⌘K)"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.6Q8.6 7.4 14.4 8Q8.6 8.6 8 14.4Q7.4 8.6 1.6 8Q7.4 7.4 8 1.6Z"/></svg></button><span class="cms"><button class="sel" title="Select: click any element to start a change">${I.cursor}</button><button class="cmt" title="Comments: every comment on this page">${I.comment}</button></span>
    <span class="svs"><button class="sv" title="Save: pick parts of this page to keep, or drag them onto the page being redesigned">${I.save}</button><button class="svm" title="Save or gallery">${I.chev}</button></span>
    <span class="ops"><button class="op hidden" title="Real Usage Data: read this page with its real visits, and the status of the read"></button><button class="opm" title="Read or fix">${I.chev}</button></span>
    <button class="rdz hidden" title="Redesign the page for its open issues">${MARK(16)}</button>
    <button class="views" title="Versions">${I.layers}</button><span class="sps${BR ? '' : ' hidden'}"><button class="spl" title="Split view: open a page beside this one">${I.split}</button><button class="spm" title="Split view or wall">${I.chev}</button></span></span>
    <span class="sep"></span><button class="ims hidden" title="Sign in">${I.user}</button><button class="more" title="Menu">${I.menu}</button><button class="x" title="Close Stardust">${I.x}</button>
  </div></div>`;
  const $ = (s) => root.querySelector(s); const ui = $('.ui'); const hl = $('.hl'); const pinsL = $('.pins'); const cardsL = $('.cards'); const bar = $('.bar');
  const forwardedInert = (el) => { if (el?.nodeType === 1 && !el.closest('.startwrap')) el.inert = true; }; let forwardedObserver = null;
  const showBar = () => { bar.classList.remove('mini'); ui.classList.remove('mini'); const mark = $('.bar .lg'); if (mark) mark.title = 'Tuck the toolbar away'; };
  if (TILE) { bar.classList.add('mini'); ui.classList.add('mini'); }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (iso) => { const s = (Date.now() - new Date(iso)) / 1000; return s < 60 ? 'Just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString(); };
  const toast = (t, ms = 3500, act = null) => { if (forwardedOut) return; track('toast', { text: String(t).slice(0, 300) }); const w = $('.toastwrap'); w.innerHTML = `<div class="toast${act ? ' act' : ''}">${esc(t)}${act ? `<button>${esc(act.label)}</button>` : ''}</div>`; if (act) w.querySelector('button').onclick = () => { w.innerHTML = ''; clearTimeout(toast.t); act.run(); }; clearTimeout(toast.t); toast.t = setTimeout(() => { w.innerHTML = ''; }, ms); };
  const BARS = '<svg width="12" height="12" viewBox="0 0 12 12" fill="#ffd98a"><rect x="1" y="7" width="2.6" height="4" rx=".6"/><rect x="4.7" y="4.5" width="2.6" height="6.5" rx=".6"/><rect x="8.4" y="1.5" width="2.6" height="9.5" rx=".6"/></svg>';
  const topLine = (t) => { const f = String(t || '').split(/(?<=[.!?])\s+/)[0] || ''; return f.length > 72 ? `${f.slice(0, 70).trim()}…` : f; };
  const avatar = (who) => { const a = agentOf(who); return a === 'optel' ? `<span class="av mem" title="Real Usage Data: the site's memory, real visitor data">${BARS}</span>` : a === 'stardust' ? `<span class="av sd" title="Stardust: the design agent">${MARK(16)}</span>` : AUTHOR.name ? `<span class="av">${AUTHOR.initials}</span>` : '<span class="av ch"></span>'; };
  const nameOf = (who) => ({ optel: 'Real Usage Data', stardust: 'Stardust', designer: AUTHOR.name || 'You' }[agentOf(who)]);
  const scrollToEl = (el) => { const y = el.getBoundingClientRect().top + (window.__lenis ? window.__lenis.scroll : window.scrollY) - Math.max(90, innerHeight * 0.25); if (window.__lenis?.scrollTo) window.__lenis.scrollTo(y); else window.scrollTo({ top: y, behavior: 'smooth' }); };

  /* ---------- element helpers ---------- */
  // ours: our shadow host, and on a component page the frames' labels (light DOM). The canvas around the frames is not page content either (cvOut),
  // but it holds them, so it is checked on the pointer's own element only
  const ours = (el) => !!el && el.nodeType === 1 && (el === host || host.contains(el) || !!el.closest('[data-sl-chrome]'));
  function cvOut(el) { return CV.on && !!el?.closest?.('.sl-cv-stage') && !el.closest('.sl-cv-area'); }
  // The anonymous designer's avatar is a chameleon: it takes the colour under the pointer. A photo gives the pixels around the
  // pointer (a fresh 8 px canvas each time: a cross-origin image taints a canvas for good, so that one is dropped and the band's
  // colour stands in); text gives its ink; anything else the nearest painted background. One custom property on the host moves them all.
  const chameleon = (() => { let raf = 0, last = null;
    const rgb = (v) => { const m = /rgba?\(([^)]+)\)/.exec(v || ''); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).map(Number); return a > 0.05 ? `rgb(${r}, ${g}, ${b})` : null; };
    const pixels = (el, x, y) => { try { const cv = document.createElement('canvas'); cv.width = cv.height = 8; const cx = cv.getContext('2d', { willReadFrequently: true }); const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null;
      const nw = el.naturalWidth || el.videoWidth || r.width, nh = el.naturalHeight || el.videoHeight || r.height; const sx = ((x - r.left) / r.width) * nw, sy = ((y - r.top) / r.height) * nh; const w = Math.max(2, (nw / r.width) * 12);
      cx.drawImage(el, sx - w / 2, sy - w / 2, w, w, 0, 0, 8, 8); const d = cx.getImageData(0, 0, 8, 8).data; let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 10) continue; R += d[i]; G += d[i + 1]; B += d[i + 2]; n += 1; } return n ? `rgb(${Math.round(R / n)}, ${Math.round(G / n)}, ${Math.round(B / n)})` : null; } catch { return null; } };
    const at = (x, y) => { const els = document.elementsFromPoint(x, y).filter((e) => !ours(e)).slice(0, 8);
      for (const el of els) { if ((el.localName === 'img' && el.complete && el.naturalWidth) || (el.localName === 'video' && el.readyState > 1)) { const c = pixels(el, x, y); if (c) return c; continue; }
        const st = getComputedStyle(el); if (/^(h[1-6]|p|a|span|li|strong|em|b|button|label|blockquote|cite|td|th|dt|dd)$/.test(el.localName) && el.textContent.trim()) { const c = rgb(st.color); if (c) return c; }
        const bg = rgb(st.backgroundColor); if (bg) return bg; const gi = /rgba?\([^)]+\)/.exec(st.backgroundImage || ''); if (gi) { const c = rgb(gi[0]); if (c) return c; } }
      return null; };
    const set = (c) => { if (!c || c === last) return; last = c; host.style.setProperty('--sl-ch', c); };
    return { watch() { document.addEventListener('pointermove', (e) => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; set(at(e.clientX, e.clientY)); }); }, { passive: true }); } }; })();
  // A part inside a canvas frame is named from its frame's id (sl-cv-<instance>), however deep: a frame copies a block that is also on the page
  // under the canvas, so a path of classes alone would find the hidden original first
  function selectorFor(el) { if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`; const parts = []; let n = el; const fr = el.closest?.('.sl-cv-area[id]');
    if (fr && fr !== el) { while (n && n !== fr) { let s = n.localName; const cls = [...n.classList].filter((c) => !/^(is-|has-|js-|active|open)/.test(c)).slice(0, 2); if (cls.length) s += `.${cls.map((c) => CSS.escape(c)).join('.')}`; const sib = [...n.parentNode.children].filter((x) => x.localName === n.localName); if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(n) + 1})`; parts.unshift(s); n = n.parentNode; } return `#${CSS.escape(fr.id)} > ${parts.join(' > ')}`; }
    while (n && n.nodeType === 1 && n !== document.body && parts.length < 7) { if (n.id && document.querySelectorAll(`#${CSS.escape(n.id)}`).length === 1) { parts.unshift(`#${CSS.escape(n.id)}`); break; } let s = n.localName; const cls = [...n.classList].filter((c) => !/^(is-|has-|js-|active|open)/.test(c)).slice(0, 2); if (cls.length) s += `.${cls.map((c) => CSS.escape(c)).join('.')}`; const sib = [...n.parentNode.children].filter((x) => x.localName === n.localName); if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(n) + 1})`; parts.unshift(s); n = n.parentNode; }
    const sel = parts.join(' > '); try { if (document.querySelectorAll(sel).length === 1) return sel; } catch {} return parts.join(' > '); }
  const labelFor = (el) => `${el.localName}${el.id ? `#${el.id}` : ''}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
  /* ---------- part names: what a part is to the designer, from the document's structure ----------
     A page is a document: sections (between ---), blocks (tables named by their header), their rows and cells, and content (words,
     pictures) in a cell or between blocks (default content). The hover tag, the comment's label and the lines name a part by that: its
     words when it has them, its role in its block (the class the block gives it: title, eyebrow, photo), its place (row 2 of 6, cell 1 of 2),
     with an icon for the level. The selector stays as the tooltip and in the thread's data. */
  const PN_ICON = { section: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1" y="3.5" width="12" height="7" rx="1"/></svg>', block: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="1.5" width="11" height="11" rx="1.5"/><path d="M1.5 5h11M6 5v7.5"/></svg>', row: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1" y="4" width="12" height="6" rx="1"/><path d="M5 4v6M9 4v6"/></svg>', cell: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="3" y="3" width="8" height="8" rx="1"/></svg>', text: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M3 3.5h8M7 3.5v8"/></svg>', photo: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="2.5" width="11" height="9" rx="1.5"/><path d="M2 10l3-3 2.5 2.5L10 7l2.5 3"/><circle cx="9.5" cy="5.5" r="1"/></svg>', content: '<svg viewBox="0 0 14 14" fill="currentColor"><circle cx="7" cy="7" r="2.5"/></svg>' };
  const PN_LEVEL = { section: 'a section of the page', block: 'a block', row: 'a row of the block', cell: 'a cell of the row', text: 'words', photo: 'a picture', content: 'content' };
  const PN_TEXT = 'h1, h2, h3, h4, h5, h6, p, a, button, li, span, label, blockquote, cite, figcaption, dt, dd, td, th, summary, em, strong, small';
  const PN_WRAP = /(-inner|-container|-wrapper|-list|-content|-body|-items|-track)$/; // what the decoration adds around the rows and cells: transparent for the levels
  const PN_ROLE = { image: 'photo', img: 'photo', picture: 'photo', photo: 'photo', media: 'photo', text: 'text', body: 'text', copy: 'text', title: 'title', heading: 'title', eyebrow: 'eyebrow', kicker: 'eyebrow', link: 'link', links: 'links', cta: 'link', button: 'button', icon: 'icon', icons: 'icons', dots: 'dots', dot: 'dot', quote: 'quote', attribution: 'attribution', caption: 'caption', label: 'label', logo: 'logo', nav: 'navigation' };
  const PN_KIND = { h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', h5: 'Heading', h6: 'Heading', p: 'Paragraph', a: 'Link', button: 'Button', li: 'Item', ul: 'List', ol: 'List', img: 'Photo', picture: 'Photo', svg: 'Icon', video: 'Video', blockquote: 'Quote', figcaption: 'Caption', span: 'Text', label: 'Label', table: 'Table', nav: 'Navigation', header: 'Page header', footer: 'Page footer' };
  const pnHuman = (bn) => { const w = String(bn || '').replace(/^ev-/, '').replace(/-/g, ' ').trim(); return w ? w[0].toUpperCase() + w.slice(1) : ''; };
  const pnWords = (el) => { const w = el.matches?.(PN_TEXT) || el.matches?.('h1, h2, h3, h4, h5, h6') ? el.textContent.replace(/\s+/g, ' ').trim() : (el.querySelector?.('img')?.getAttribute('alt') || el.getAttribute?.('alt') || el.getAttribute?.('aria-label') || '').trim(); return w ? `“${w.slice(0, 28)}${w.length > 28 ? '…' : ''}”` : ''; };
  const pnWrap = (n) => PN_WRAP.test(n.classList?.[0] || '') || n.classList?.contains('ev-container') || (n.localName === 'a' && n.children.length > 0 && [...n.childNodes].every((k) => (k.nodeType === 1 ? /^(div|picture|figure|ul|ol|section)$/.test(k.localName) : !k.textContent.trim()))); // a link around the cells is not a level
  // the class the block gives the part (ev-tile-grid-image → photo), read on the element or its first wrapper
  const pnRole = (el, b) => { const bn = b && blockName(b); if (!bn) return null; for (const n of [el, ...(pnWrap(el) ? [] : [el.firstElementChild].filter(Boolean))]) for (const c of n.classList || []) { if (c.startsWith(`${bn}-`)) { const k = c.slice(bn.length + 1).replace(/s$/, ''); if (PN_ROLE[k]) return PN_ROLE[k]; if (PN_ROLE[`${k}s`]) return PN_ROLE[`${k}s`]; } } return null; };
  const pnKids = (p) => [...(p?.children || [])].filter((x) => !ours(x) && x.getClientRects().length);
  // the level of an element in the document: a section (main's child), a block, a row (first level under the block, wrappers skipped), a cell, content
  function pnLevel(el) { if (!el || el === document.body || el === document.documentElement) return null; if (el.localName === 'main') return 'content'; if (el.parentElement?.localName === 'main') return 'section'; if (el.matches('header, footer, nav')) return 'section'; const b = blockOf(el); if (b === el) return 'block'; if (!b) return el.matches('img, picture, svg, video') ? 'photo' : el.matches(PN_TEXT) ? 'text' : 'content';
    let depth = 0; for (let n = el; n && n !== b; n = n.parentElement) if (!pnWrap(n)) depth += 1; if (depth === 0) return 'block'; if (depth === 1) return 'row'; if (depth === 2) return pnKids(el).length || !el.matches(PN_TEXT) ? 'cell' : 'text'; if (el.matches('img, picture, svg, video')) return 'photo'; return el.matches(PN_TEXT) ? 'text' : 'content'; }
  // the name: { level, role, words, text }
  function partName(el) { const level = pnLevel(el); if (!level) return { level: 'content', role: 'Page', words: '', text: 'Page' }; const b = blockOf(el); const B = b ? pnHuman(blockName(b)) : ''; const role = b ? pnRole(el, b) : null; const pos = (n) => { const ks = pnKids(n.parentElement); return { i: ks.indexOf(n) + 1, m: ks.length }; };
    let out; if (level === 'section') { const names = [...new Set([...el.querySelectorAll('.block, [data-block-status], [data-block]')].map((x) => pnHuman(blockName(x))).filter(Boolean))].slice(0, 2); const { i } = pos(el); out = { role: `Section ${i || ''}`.trim(), words: names.length ? `· ${names.join(', ')}` : pnWords(el.querySelector?.('h1, h2, h3') || el) }; }
    else if (level === 'block') { const vars = [...b.classList].filter((c) => c !== blockName(b) && c !== 'block' && !/^(sl-|is-|has-|js-|ev-container)/.test(c)).slice(0, 2); out = { role: B || 'Block', words: vars.length ? `(${vars.join(', ')})` : '' }; }
    else if (level === 'row') { const { i, m } = pos(el); out = { role: `${B} · row ${i} of ${m}${role ? ` · ${role}` : ''}`, words: pnWords(el.querySelector?.('h1, h2, h3, h4') || el) }; }
    else if (level === 'cell') { let row = el.parentElement; while (row && pnWrap(row)) row = row.parentElement; const r = pos(row || el), c = pos(el); out = { role: `${B} · row ${r.i} · ${role || `cell ${c.i} of ${c.m}`}`, words: role === 'photo' ? '' : pnWords(el.querySelector?.('h1, h2, h3, h4') || el) }; }
    else if (level === 'photo') out = { role: 'Photo', words: pnWords(el) };
    else { const kind = role === 'eyebrow' ? 'Eyebrow' : role === 'title' ? 'Heading' : role === 'quote' ? 'Quote' : role === 'attribution' ? 'Attribution' : role === 'link' ? 'Link' : PN_KIND[el.localName] || (role ? role[0].toUpperCase() + role.slice(1) : 'Part'); out = { role: kind, words: `${pnWords(el)}${!b && level === 'text' ? ' · default content' : ''}`.trim() }; }
    return { level, ...out, text: `${out.role}${out.words ? ` ${out.words}` : ''}` }; }
  // the hover tag: the icon, the name, and where ↑ and ↓ would take the pick (levels, never the decoration's wrappers)
  function partTag(el, up, down) { const n = partName(el); while (up && pnWrap(up) && up.parentElement) up = up.parentElement; while (down && pnWrap(down) && down.firstElementChild) down = down.firstElementChild; const short = (x) => partName(x).role.split(' · ').pop(); return `<span class="ic" title="${esc(PN_LEVEL[n.level])}">${PN_ICON[n.level]}</span><span class="nm">${esc(n.role)}</span>${n.words ? `<span class="w">${esc(n.words)}</span>` : ''}${up || down ? `<span class="walk">${up ? `↑ <b>${esc(short(up))}</b>` : ''}${up && down ? ' · ' : ''}${down ? `↓ <b>${esc(short(down))}</b>` : ''}</span>` : ''}`; }
  window.__slPartName = (el) => partName(el); // for tests
  // the page's CSS custom properties as they resolve on its root: a change can only use var() names the page defines (a brief's token names can differ)
  function cssVars() { const cs = getComputedStyle(document.documentElement); const out = []; for (let i = 0; i < cs.length; i += 1) { const k = cs[i]; if (k.startsWith('--') && !k.startsWith('--sl-')) out.push(`${k}: ${cs.getPropertyValue(k).trim()}`); } return out.join('\n').slice(0, 6000); }
  // The CSS that styles an element or a section, for Stardust: every rule that matches it or anything inside it. At-rules are opened (a rule
  // under @media, @supports or @layer comes with its wrapper), a state rule (:hover, :focus-within) is found by its selector without the
  // state (the motion a designer asks about lives there), and a rule written nested (one rule holding a whole block's CSS) counts when the
  // element sits inside what it names. `first`: block names whose rules come first, so a cut for length drops the shared styles before the
  // block's own. `skip`: rule texts already sent. The live changes are adopted sheets, not in document.styleSheets: they are sent apart.
  const CSS_STATE = /:(hover|focus(-visible|-within)?|active|visited|checked|disabled|target)\b|::?(before|after|marker|placeholder|first-line|first-letter|backdrop|selection)\b/g;
  function cssPack(el, max = 7000, first = [], skip = null, sheets = null) { const mine = [], rest = [];
    const hit = (r) => { for (const part of splitSel(r.selectorText)) { const p = part.replace(CSS_STATE, '').trim(); if (!p) continue; try { if (el.matches(p) || el.querySelector(p) || (r.cssRules?.length && el.closest(p))) return true; } catch {} } return false; };
    const walk = (rules, wrap) => { for (const r of rules) { if (r.type === 1) { if (!r.selectorText || !hit(r)) continue; const text = wrap.reduceRight((acc, w) => `${w} { ${acc} }`, r.cssText); if (skip?.has(text)) continue; (first.some((n) => token(n).test(r.selectorText)) ? mine : rest).push(text); }
      else if (r.cssRules && r.type !== 7 && r.type !== 8) { const head = r.cssText.slice(0, r.cssText.indexOf('{')).trim(); if (/^@(media|supports|layer|container)\b/.test(head)) walk(r.cssRules, [...wrap, head]); } } };
    for (const sh of sheets || document.styleSheets) { if (sh.ownerNode?.hasAttribute?.('data-sl-patch')) continue; let rules; try { rules = sh.cssRules; } catch { continue; } walk(rules, []); }
    const used = []; let n = 0, cut = false; for (const x of [...mine, ...rest]) { if (n + x.length > max) { cut = true; if (!used.length) { used.push(x.slice(0, max)); n = max; } break; } used.push(x); n += x.length + 1; }
    return { css: used.join('\n'), cut, used }; }
  // the blocks an element is in or holds, by name
  const blocksIn = (el) => { const q = '.block, [data-block-name], [data-block-status]'; return [...new Set([el.closest?.(q), ...(el.querySelectorAll?.(q) || [])].filter(Boolean).map((b) => b.dataset.blockName || blockName(b)).filter((n) => n && /^[a-z0-9-]{2,60}$/.test(n) && !/^(section-)?metadata$/.test(n)))].slice(0, 6); };
  // rules of other comments' changes that are on the page and style this element (this thread's own changes are listed with their patches)
  function cssOther(el, t) { const own = new Set(t.entries.map((e) => e.proposal?.id).filter(Boolean)); const sheets = Object.entries(P).filter(([id]) => !own.has(id) && !/^(chk|plan|pck)/.test(id)).flatMap(([, rec]) => rec.sheets || []); return sheets.length ? cssPack(el, 3000, [], null, sheets).css : ''; }
  // a block's own script, as the site serves it (the URL the page loaded it from, else the site's code path): its first comment dropped when it
  // is a licence, cut at 6,000 characters. Kept per block name; null when it cannot be read (another origin without CORS, a block with no script).
  const JS_SEEN = new Map();
  async function blockScript(name) { if (JS_SEEN.has(name)) return JS_SEEN.get(name);
    const want = new RegExp(`/blocks/${name}/${name}\\.js(\\?|$)`); const seen = performance.getEntriesByType('resource').map((e) => e.name).find((u) => want.test(u)); const url = seen || `${location.origin}${window.hlx?.codeBasePath || ''}/blocks/${name}/${name}.js`;
    const got = (async () => { try { const r = await fetch(url, { credentials: 'omit' }); if (!r.ok || /text\/html/.test(r.headers.get('content-type') || '')) return null; let js = await r.text(); const c = /^\s*\/\*(?:(?!\*\/)[\s\S])*\*\/\s*/.exec(js); if (c && /copyright|licen[sc]e/i.test(c[0])) js = js.slice(c[0].length); js = js.trim(); return js ? { js: js.slice(0, 6000), cut: js.length > 6000 } : null; } catch { return null; } })();
    JS_SEEN.set(name, got); return got; }
  // the scripts of the blocks around the pinned element: the pinned section's first, then a section the designer names, then the other; three at most
  async function mapScripts(map) { if (!map?.blocks?.length) return map; const names = map.blocks.slice(0, 3); const got = await Promise.race([Promise.all(names.map(blockScript)), new Promise((r) => setTimeout(() => r(null), 2500))]);
    const { blocks, ...rest } = map; if (!got) return { ...rest, scripts: [], have: { ...map.have, noScript: names } };
    return { ...rest, scripts: names.map((n, i) => (got[i] ? { block: n, js: got[i].js, cut: got[i].cut } : null)).filter(Boolean), have: { ...map.have, noScript: names.filter((n, i) => !got[i]) } }; }
  const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  function locate(loc) { if (!loc) return null; const h = norm(loc.heading); const pool = loc.cls ? [...document.querySelectorAll(`.${CSS.escape(loc.cls)}`)] : [...document.querySelectorAll('main .section > div, main > div > div, .con-block')]; if (!pool.length) return null; if (!h) return pool[0];
    // the heading names the region; when a block holds several items (cards), pin the item that carries the heading, not the whole block
    for (const el of pool) { const hd = [...el.querySelectorAll('h1,h2,h3,h4')].find((x) => norm(x.textContent).startsWith(h.slice(0, 24))); if (hd) { const item = hd.closest('li, article, [class*="card"]:not([class*="cards"]), .plan, .tile') || (hd.parentElement !== el ? hd.parentElement : null); return item && el.contains(item) && item !== el && el.querySelectorAll('h1,h2,h3,h4').length > 1 ? item : el; } }
    return pool.find((el) => norm(el.textContent).includes(h.slice(0, 24))) || (loc.cls ? pool[0] : null); }
  const targetOf = (t) => { try { if (t.kind === 'issue' && RD.mode === 'redesign') { const el = t.probe && locateIn(document, t.probe.locate); return el ? sectionOf(el) || el : null; } if (t.selector) return document.querySelector(t.selector); if (t.locator) return (t._el && t._el.isConnected) ? t._el : (t._el = locate(t.locator)); return null; } catch { return null; } };
  function pinPoint(t) { const el = targetOf(t); if (!el) return null; const r = el.getBoundingClientRect(); if (!r.width && !r.height) return null; const o = t.offset || { x: 0, y: 0 };
    let x = r.left + o.x * r.width + (o.x < 0.05 ? 18 : o.x > 0.95 ? -40 : 0), y = r.top + o.y * r.height + (o.y < 0.05 ? 44 : o.y > 0.95 ? -8 : 0);
    // while the element is partly on screen, keep its pin inside the visible part
    const vt = Math.max(r.top, 0), vb = Math.min(r.bottom, innerHeight); if (r.bottom > 0 && r.top < innerHeight && vb - vt > 60) y = Math.max(vt < 60 ? 112 : vt + 44, Math.min(vb - 10, y));
    return { x: Math.max(8, Math.min(innerWidth - 36, x)), y: Math.max(8, Math.min(innerHeight - 8, y)), r }; }

  /* ---------- select mode ---------- */
  let hover = null;
  function onMove(e) { if (forwardedOut || !(S.select || S.save || S.comments || S.edit) || !S.visible || hl.classList.contains('saving') || touched()) return; const path = e.composedPath(); if (path.some(ours) || cvOut(e.target)) { hl.style.display = 'none'; hover = null; S.pick = null; hoverE(null); xrHoverOff(); return; } let el = document.elementFromPoint(e.clientX, e.clientY); if (!el || ours(el) || el === document.documentElement || el === document.body) { hl.style.display = 'none'; hover = null; S.pick = null; hoverE(null); xrHoverOff(); return; }
    if (el.closest('[data-sl-patch]')) el = el.closest('[data-sl-patch]');
    // edit mode (EDIT.md): the part under the pointer, at the level ↑ ↓ picked; nothing while words are being typed
    if (S.edit) { if (S.edit.editing) { hl.style.display = 'none'; hover = null; return; } if (!held(el)) S.pick = edPick(el); return S.pick ? drawPick() : drawHl(el); }
    if (!S.save) hoverE(el); if (S.comments) return;
    if (S.save) { S.overFrame = el.localName === 'iframe'; if (S.overFrame || !window.__slCapture) { S.pick = null; hl.style.display = 'none'; hover = null; return; } if (!held(el)) S.pick = pickAt(el, e.clientX, e.clientY); return drawPick(); }
    if (XR) XR.pointed = el; if (!held(el)) S.pick = pickAt(el, e.clientX, e.clientY); if (S.pick) return drawPick();
    drawHl(el); }
  function drawHl(el) { hover = el; if (xrOn()) { hl.style.display = 'none'; return xrHover(el); } const r = el.getBoundingClientRect(); Object.assign(hl.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); hl.classList.toggle('save', !!S.save); const tag = hl.querySelector('.tag');
    // a finger's pick carries its controls; rebuilt only when they change, so a tap on them survives a redraw (the page scrolling)
    hl.classList.toggle('tap', !!S.tapPick); if (S.tapPick) { const h = `<b>${esc(partName(el).text)}</b><button data-k="up" title="Bigger part">${I.up}</button><button data-k="down" title="Smaller part">${I.down}</button><button data-k="go">${S.save ? 'Save' : 'Comment'}</button>`; if (tag._h !== h) { tag.innerHTML = h; tag._h = h; }
      const y = r.top - 42 * UZ >= 8 ? -42 * UZ : Math.min(Math.max(8 - r.top, 4), Math.max(4, r.height - 40 * UZ)); Object.assign(tag.style, { top: `${y / UZ}px`, left: `${Math.max(4 - r.left, -1) / UZ}px` }); return; }
    tag._h = null; const up = S.pick ? S.pick.chain[S.pick.idx + 1] : el.parentElement, down = S.pick ? S.pick.chain[S.pick.idx - 1] : null; tag.innerHTML = `${S.save ? '<span class="nm">Save ·</span>' : ''}${partTag(el, up && up !== document.body && up !== document.documentElement ? up : null, down)}`; tag.title = labelFor(el); tag.style.top = r.top < 30 ? '4px' : '-24px'; tag.style.left = r.top < 30 ? '4px' : '-1px'; }
  // the comment of the element under the pointer (the nearest commented element around it): its card lights up in the column and
  // the element is marked, as when the pointer is on the card
  let hoverEl = null;
  function hitThread(el) { let hit = null, best = Infinity;
    if (el) for (const t of S.threads) { if (!cardNodes.has(t.id)) continue; const els = t.selectors?.length > 1 ? t.selectors.map((q) => { try { return document.querySelector(q); } catch { return null; } }) : [targetOf(t)];
      for (const n of els) { if (!n || !n.contains(el)) continue; let d = 0; for (let x = el; x && x !== n; x = x.parentElement) d++; if (d < best) { best = d; hit = t; } } }
    return hit; }
  function hoverE(el) { if (el === hoverEl) return; hoverEl = el; const hit = hitThread(el); const id = hit ? hit.id : null; if (id !== S.hoverE) { S.hoverE = id; render(); } }
  document.addEventListener('mouseleave', () => hoverE(null));
  // a level chosen with ↑ / ↓ holds while the pointer stays inside the picked element (a click's jitter must not undo it)
  const held = (el) => !!(S.pick?.manual && S.pick.chain[S.pick.idx]?.contains(el));
  const drawPick = () => { const el = S.pick?.chain[S.pick.idx]; if (el) drawHl(el); };
  // ↑ / ↓ in Save mode: a level up or down from what the pointer picked (over a component preview's iframe, the frame moves its own)
  function stepPick(dir) { if (S.save && (S.overFrame || !S.pick)) { if (BR) window.postMessage({ __sl: 'frame-key', dir }, '*'); return; } S.pick.idx = Math.max(0, Math.min(S.pick.chain.length - 1, S.pick.idx + (dir === 'up' ? 1 : -1))); S.pick.manual = true; drawPick(); }
  function onClick(e) { if (forwardedOut || !S.visible) return; if (e.composedPath().some(ours) || cvOut(e.target)) return; if (TNW) { if (e.target === TNW.el || TNW.el.contains(e.target)) { e.preventDefault(); return; } tnTextCommit(); } // a click that places the caret never follows the link around the text
    if (S.edit) { if (touched()) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); edClick(e.clientX, e.clientY, e.metaKey || e.ctrlKey); return; }
    if (touched()) { if (S.select || S.save || (S.comments && hitThread(e.target))) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); } return; }
    if (S.comments && !S.save) { const t = hitThread(document.elementFromPoint(e.clientX, e.clientY)); if (t) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return openThread(t); } }
    if (S.save) { const el = hover || document.elementFromPoint(e.clientX, e.clientY); if (!el || ours(el)) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); hover = null; saveRef(el); return; }
    if (!S.select) { if (dropDrafts()) render(); return; } const el = hover || document.elementFromPoint(e.clientX, e.clientY); if (!el || ours(el)) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    const open = e.shiftKey && S.threads.find((x) => x.id === S.open && S.exp.has(x.id) && x.kind === 'designer'); if (open) { hover = null; return toggleSel(open, el); } // shift-click: one comment, several parts
    const r = el.getBoundingClientRect(); const offset = { x: r.width ? (e.clientX - r.left) / r.width : 0, y: r.height ? (e.clientY - r.top) / r.height : 0 }; hl.style.display = 'none'; hover = null; if (e.detail > 1) return;
    // the comment is made at once (it waited 240 ms for a possible double-click on anything inside a link or a list item: the page looked dead);
    // a double-click on a text then edits its words in place within this same comment (tnThreadFor takes the open draft)
    if (xrOn()) return xrPin(XR.ghostFor && XR.ghostFor.isConnected ? XR.ghostFor : el, e.clientX, e.clientY); // the ask card (as in AWT): the comment is made when the request is sent
    newThread(el, offset); }
  const openThread = (t) => { S.exp.add(t.id); S.open = t.id; dropDrafts(); render(); const c = cardNodes.get(t.id)?.el; if (c) revealCard(c); if (PH()) showTarget(t); };
  const selsOf = (t) => (t.selectors?.length ? t.selectors : [t.selector]);
  async function toggleSel(t, el) { const sel = selectorFor(el); const sels = selsOf(t).filter((x) => x !== sel); if (sels.length === selsOf(t).length) sels.push(sel); if (!sels.length) return;
    t.selectors = sels.length > 1 ? sels : undefined; t.selector = sels[0]; t.label = sels.length > 1 ? `${sels.length} parts` : partName(el); render();
    if (!t.draft) { const r = await api('thread/selectors', { threadId: t.id, selectors: sels, label: t.label }); if (forwardedOut) return; if (r.thread) Object.assign(t, r.thread); } }
  for (const el of [bar, $('.menuwrap'), $('.startwrap')]) el.addEventListener('wheel', (e) => { e.stopPropagation(); e.preventDefault(); }, { passive: false });
  // the pointer left this page for a frame (or the window): its pick is gone, ↑ / ↓ go to the frame
  document.addEventListener('mouseout', (e) => { if (S.save && (!e.relatedTarget || e.relatedTarget.localName === 'iframe')) { S.pick = null; S.overFrame = true; hover = null; if (!hl.classList.contains('saving')) hl.style.display = 'none'; } }, true);
  document.addEventListener('mousemove', onMove, true); document.addEventListener('click', onClick, true);
  window.addEventListener('pointerdown', (e) => { if (S.menu && !e.composedPath().some(ours)) closeMenu(); }, true);
  // A finger has no hover (MOBILE.md §5): the first tap points (the outline, its label with ⌃ ⌄ for a bigger or smaller part, and the verb),
  // the second tap on the pointed part acts (comment, save); a long press adds a part to the open comment, as Shift-click does. A press that
  // moves is a scroll. While Select or Save is on (or, in Comments, on a commented element) the page never gets the press: no swipe, no menu
  // opening under the pick. stopPropagation only: our own listeners on window (Save's drag) still run
  const blocks = (e) => !forwardedOut && S.visible && !e.composedPath().some(ours) && !cvOut(e.target) && (S.select || S.save || (S.comments && !!hitThread(e.target)));
  let press = null;
  for (const ty of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) window.addEventListener(ty, (e) => {
    if (e.pointerType === 'touch') touchAt = Date.now();
    if (ty === 'pointerdown' && e.pointerType === 'touch' && !e.composedPath().some(ours)) { clearTimeout(press?.lp); const p = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() }; p.lp = setTimeout(() => { if (press === p && !p.moved) { p.long = true; longPress(p.x, p.y); } }, 500); press = p; }
    if (ty === 'pointerup' && press && e.pointerId === press.id) { const p = press; press = null; clearTimeout(p.lp); touchAt = Date.now(); if (!p.moved && !p.long && Date.now() - p.t < 600) tapAt(p.x, p.y); }
    if (blocks(e)) e.stopPropagation(); }, { capture: true, passive: true });
  window.addEventListener('pointermove', (e) => { if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) { press.moved = true; clearTimeout(press.lp); } }, { capture: true, passive: true });
  window.addEventListener('pointercancel', (e) => { if (press && e.pointerId === press.id) { clearTimeout(press.lp); press = null; } }, true);
  window.addEventListener('contextmenu', (e) => { if (touched() && (S.select || S.save) && !e.composedPath().some(ours)) e.preventDefault(); }, true);
  function tapAt(x, y) { if (forwardedOut || !S.visible) return; let el = document.elementFromPoint(x, y); if (!el || ours(el) || cvOut(el) || el === document.documentElement || el === document.body) return; el = el.closest('[data-sl-patch]') || el;
    if (S.select || S.save) { const cur = S.tapPick && hl.style.display === 'block' && (S.pick?.chain[S.pick.idx] || hover); if (cur && cur.contains(el)) return act(cur, x, y);
      if (S.save && el.localName === 'iframe') return; S.pick = pickAt(el, x, y); S.tapPick = true; if (!S.save) hoverE(el); return drawPick(); }
    if (S.comments) { const t = hitThread(el); if (t) openThread(t); } }
  // the pointed part follows the page as it scrolls
  addEventListener('scroll', () => { if (S.tapPick && hl.style.display === 'block' && (S.select || S.save)) drawPick(); }, { capture: true, passive: true });
  const chainOf = (el) => { const out = []; for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) out.push(n); return out; };
  // What a click picks: a component, not a text run. From the deepest element up to the nearest one big enough to be a thing,
  // with words or media in it (a transparent hit area over a card is not the thing), then up through wrappers that are barely
  // bigger (a card's back layer, its tab), never past about one screen. ↑ / ↓ move the pick along the same chain. The one picker
  // of every host (the extension's capture.js calls it through window.__slPick; a frame's Save mode, where the overlay is not, climbs from the element).
  const filled = (n) => n.textContent.trim().length > 0 || !!n.querySelector('img, svg, picture, video, canvas') || /^(img|svg|picture|video|canvas)$/.test(n.localName);
  const rectOf = (x) => x.getBoundingClientRect(); const area = (x) => { const r = rectOf(x); return r.width * r.height; };
  const tooBig = (x) => { const r = rectOf(x); return r.height > innerHeight * 1.25 || r.width * r.height > innerWidth * innerHeight * 1.1; };
  function pickAt(el, x, y, { grow = 1.7, whole = false } = {}) {
    // a page-sized layer under the pointer (a background, a grid's gap): start from the first layer at that point that is a thing
    if (el && tooBig(el) && x != null) { const under = document.elementsFromPoint(x, y).find((n) => n !== document.body && n !== document.documentElement && !n.closest('#stardust-host, [data-sl-frame-hl]') && !tooBig(n) && filled(n)); if (under) el = under;
      // empty space (a grid's gap, the margin between sections): the nearest thing to the pointer, the bigger one on a tie
      else { const dist = (r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        const near = [...el.querySelectorAll('*')].map((n) => [n, rectOf(n)]).filter(([n, r]) => r.width >= 140 && r.height >= 90 && dist(r) < 240 && !tooBig(n) && filled(n)).sort((p, q) => dist(p[1]) - dist(q[1]) || q[1].width * q[1].height - p[1].width * p[1].height)[0]; if (near) el = near[0]; } }
    const chain = chainOf(el); if (!chain.length) return null; let i = 0;
    while (i < chain.length - 1) { const n = chain[i]; const r = rectOf(n); if (r.width >= 140 && r.height >= 90 && !/^inline/.test(getComputedStyle(n).display) && filled(n)) break; if (tooBig(chain[i + 1])) break; i += 1; }
    // wrappers with no box of their own (an inline <picture>, display: contents) are passed through, never picked
    // one of several alike (an <article> among articles, a card in a grid) is the component: the climb stops at the item
    const item = (n) => { const p = n.parentElement; if (!p) return false; const k = (x) => `${x.localName}.${x.classList[0] || ''}`; const alike = [...p.children].filter((c) => c.localName === n.localName && (c.localName !== 'div' || k(c) === k(n)) && area(c) > 0); return alike.length >= 2 && area(n) >= 140 * 90; };
    // headings tell one thing from several: a card has one (a title with its subtitle counts once), a row of cards or a titled group of them has more.
    // Size alone cannot: two cards side by side are barely bigger than one. The climb never goes from one thing into several
    const heads = (n) => [...n.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter((h) => { const b = h.previousElementSibling; return !(b && /^h[1-6]$/.test(b.localName) && b.localName < h.localName); }).length;
    const several = (cur, nx) => heads(cur) <= 1 && heads(nx) >= 2;
    for (let j = i; j < chain.length - 1;) { if (item(chain[i]) && j === i) break; const nx = chain[j + 1]; if (tooBig(nx) || several(chain[i], nx)) break; if (!area(nx)) { j += 1; continue; } if (area(nx) <= area(chain[i]) * grow) { i = j = j + 1; } else break; }
    // part of an item (a tile's text, its image): the item is the thing, when it sits within a few levels and fits a screen
    if (!item(chain[i])) for (let j = i + 1; j < Math.min(chain.length, i + 5); j += 1) { if (tooBig(chain[j]) || several(chain[i], chain[j])) break; if (item(chain[j])) { i = j; break; } }
    // part of a thing with one heading (a card's text column, its picture): the whole card, however much bigger, when asked to (a drop lands on the card)
    if (whole) for (let j = i + 1; j < Math.min(chain.length, i + 5); j += 1) { const nx = chain[j]; if (tooBig(nx) || several(chain[i], nx)) break; if (heads(nx) === 1 && filled(nx)) i = j; }
    return { chain, idx: i }; }
  // a drop target is the component around what is under the pointer (a tile, not only its image): it climbs further
  const fitPick = (el, opts) => { const p = pickAt(el, undefined, undefined, { whole: true, ...opts }); return p ? p.chain[p.idx] : el; };
  window.__slPick = { pickAt, fit: fitPick };
  function act(el, x, y) { S.tapPick = false; S.pick = null; hl.style.display = 'none'; hover = null; if (S.save) return saveRef(el);
    const r = el.getBoundingClientRect(); newThread(el, { x: r.width ? (x - r.left) / r.width : 0, y: r.height ? (y - r.top) / r.height : 0 });
    if (!localStorage.getItem('sl:hint:lp')) { localStorage.setItem('sl:hint:lp', '1'); setTimeout(() => toast('Long-press to add a part.', 3500), 900); } }
  function longPress(x, y) { const el = document.elementFromPoint(x, y); if (!el || ours(el)) return; const open = S.select && S.threads.find((t) => t.id === S.open && S.exp.has(t.id) && t.kind === 'designer'); if (open) { S.tapPick = false; S.pick = null; hl.style.display = 'none'; toggleSel(open, el.closest('[data-sl-patch]') || el); } }
  // the pointed part's controls
  hl.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; e.stopPropagation(); const el = S.pick?.chain[S.pick.idx] || hover; if (b.dataset.k === 'go') { if (el) { const r = el.getBoundingClientRect(); act(el, r.left + r.width / 2, r.top + Math.min(r.height / 2, 40)); } return; } if (S.pick) stepPick(b.dataset.k); });
  // ↑ / ↓ walk the pick wherever the keyboard focus sits (a toolbar button just clicked, the page), except while typing in a field
  const typing = (e) => e.composedPath().some((n) => n.nodeType === 1 && (/^(input|textarea|select)$/.test(n.localName) || n.isContentEditable));
  const inTuner = (e) => { const n = e.composedPath()[0]; return !!n?.closest?.('.tnf:not(.words)') || (n?.localName === 'textarea' && !n.value && !!n.closest?.('.reply')); }; /* also an empty reply box: there is no typing to undo there, so ⌘Z is the tuners' */ // a tuner's number, slider or swatch: ⌘Z there is the tuner's undo, not the field's
  document.addEventListener('keydown', (e) => { if (forwardedOut || TNW) return; if (!S.edit && S.open && (!typing(e) || inTuner(e)) && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { const t = S.threads.find((x) => x.id === S.open); if (t && TN[t.id]) { const f = inTuner(e) && e.composedPath()[0].localName !== 'textarea' ? e.composedPath()[0] : null; tnScrubOff(t); if (e.shiftKey ? tnRedo(t) : tnUndo(t)) { if (f?.isConnected) { f.blur(); tnRefresh(t); f.focus({ preventScroll: true }); } e.preventDefault(); e.stopPropagation(); return; } if (f) { e.preventDefault(); return; } } }
    if (S.edit && !typing(e)) { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) edRedo(); else edUndo(); return; } if (e.key === 'Escape') { e.preventDefault(); if ($('.epop')) $('.epop').remove(); else edClose(); return; } if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && S.pick) { e.preventDefault(); e.stopPropagation(); stepPick(e.key === 'ArrowUp' ? 'up' : 'down'); return; } }
    if ((S.save || (S.select && S.pick)) && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !typing(e)) { e.preventDefault(); e.stopPropagation(); stepPick(e.key === 'ArrowUp' ? 'up' : 'down'); return; } if (e.key === 'Escape') { if (XR?.card) { xrDismiss(); return; } if (S.gal) { galleryClose(); return; } const rc = $('.runwrap .runcard'); if (rc && RD.run?.done) { $('.runwrap').replaceChildren(); return; } if (RD.keyCancel) { RD.keyCancel(); return; } if ($('.startwrap [data-kind]') && !RD.busy) { startCard(''); return; } if (S.save) { setSave(false); hl.style.display = 'none'; render(); } else if (S.menu) { closeMenu(); } else if (S.open) { S.exp.delete(S.open); S.open = null; dropDrafts(); render(); } } }, true);

  // a new comment with nothing in it goes when the designer moves on; one with words or attachments waiting stays, and one whose Edit panel is open
  const typedIn = (t) => cardNodes.get(t.id)?.el.querySelector('.reply textarea')?.value.trim() || '';
  const dropDrafts = () => { const n = S.threads.length; S.threads = S.threads.filter((t) => !(t.draft && !t.entries.length && !typedIn(t) && !(S.attach[t.id] || []).length && t.id !== S.edit?.tid)); if (S.open && !S.threads.some((t) => t.id === S.open)) S.open = null; S.exp.forEach((id) => { if (!S.threads.some((t) => t.id === id)) S.exp.delete(id); }); return n !== S.threads.length; };
  const firstDone = () => { if (!bar.classList.contains('named')) return; bar.classList.remove('named'); bar.parentNode.querySelector('.first')?.remove(); try { localStorage.setItem('sl:seen', '1'); } catch {} };
  async function newThread(el, offset) { firstDone(); S.wasOpen = { id: S.open, at: Date.now() }; if (!S.comments && !S.select) setCm('select', true); dropDrafts(); const t = { id: `tmp_${Date.now()}`, selector: selectorFor(el), offset, label: partName(el).text, kind: 'designer', entries: [], createdAt: new Date().toISOString(), draft: true }; S.threads.push(t); S.round = new Set([t.id]); S.exp.add(t.id); S.open = t.id; t._grow = true; fsugLoad(t); render(); if (PH()) showTarget(t); cardNodes.get(t.id)?.el.querySelector('.reply textarea')?.focus({ preventScroll: PH() }); }

  /* ---------- the selection and the ask card (as in AWT) ----------
     With Select on (desktop): the part under the pointer is outlined softly, its block (an EDS or Milo block) is outlined dashed with its
     name, and a breadcrumb follows the pointer: the site › Section N › ◈ the block ↗ › the part. A click pins that breadcrumb as the ask
     card: a grip to move it (double-click: to the other side), the names as levels to ask about (the deepest by default; the outline and
     the selection chip follow the level), ✕, and one field, "Ask about <level>…" (Enter sends, Shift+Enter breaks a line). Sent, it
     becomes a comment on that level's element, as a pick always did (newThread), with the words as its first request (reply): the
     comment's card in the column takes over (answers, switches, tuners, reach, versions). Esc, ✕ or a click outside close it, nothing
     made. Phones and touch keep their tap-to-point controls; Save and Edit keep the pick's outline. */
  var XR = { mx: 0, my: 0, ghost: null, ghostFor: null, card: null, levels: [], level: null, click: null, track: new Set(), raf: 0, hi: null, sel: null, blockBox: null };
  const XR_CSS = `.xr{position:fixed;inset:0;pointer-events:none}
.xaskbar{position:fixed;width:min(560px,calc(100vw - 16px));box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:14px;background:var(--sl-bar);border:1px solid var(--sl-bar-line);color:var(--sl-fg);box-shadow:var(--sl-shadow);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);pointer-events:auto}
.xaskbar .xaf{display:flex;align-items:center;gap:10px;height:46px;padding:0 12px;border-radius:10px;background:var(--sl-field);outline:1px solid rgba(180,196,255,.35)}
.xaskbar .xaf:focus-within{outline-color:var(--sl-accent)}
.xaskbar .xaf>span{display:inline-flex;color:var(--sl-accent)}
.xaskbar input{all:unset;flex:1;min-width:0;height:30px;color:var(--sl-fg);font-size:14px}
.xaskbar input::placeholder{color:var(--sl-muted)}
.npdlg{position:fixed;left:50%;top:calc(50% - 44px);transform:translate(-50%,-50%);width:min(640px,calc(100vw - 24px));max-height:calc(100vh - 136px);overflow:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:14px;background:var(--sl-bar);border:1px solid var(--sl-bar-line);color:var(--sl-fg);box-shadow:var(--sl-shadow);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);pointer-events:auto;z-index:5;font-size:13px}
.npdlg h2{margin:0;font-size:15px;font-weight:600}
.npdlg textarea{all:unset;box-sizing:border-box;width:100%;min-height:140px;padding:10px 12px;border-radius:10px;background:var(--sl-field);outline:1px solid rgba(180,196,255,.35);color:var(--sl-fg);font-size:13px;line-height:1.45;white-space:pre-wrap}
.npdlg label.np-path{display:flex;align-items:center;gap:8px;color:var(--sl-muted)}
.npdlg label.np-path input{all:unset;flex:1;padding:6px 10px;border-radius:8px;background:var(--sl-field);outline:1px solid rgba(180,196,255,.25);color:var(--sl-fg);font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
.npdlg .np-files{display:flex;flex-wrap:wrap;gap:6px}.npdlg .np-files span{padding:3px 8px;border-radius:999px;background:rgba(255,255,255,.08);font-size:11px}.npdlg .np-files span.pending{opacity:.6}.np-files button.as{all:unset;margin-left:6px;padding:0 6px;border-radius:999px;background:rgba(255,255,255,.12);font-size:10px;cursor:pointer}
.npdlg .np-note{color:var(--sl-muted);font-size:12px;margin:0}
.npdlg .np-acts{display:flex;gap:8px;justify-content:flex-end;align-items:center}.npdlg .np-acts .sp{flex:1}
.npdlg button{font:600 12px/1 -apple-system,BlinkMacSystemFont,"Inter",sans-serif;padding:8px 12px;border-radius:999px;border:1px solid var(--sl-bar-line);background:transparent;color:var(--sl-fg);cursor:pointer}
.npdlg button.go{background:var(--sl-accent);border-color:transparent;color:#fff}.npdlg button:disabled{opacity:.5;cursor:default}
.npdlg .np-log{margin:0;padding:0;list-style:none;color:var(--sl-muted);font-size:12px;display:flex;flex-direction:column;gap:3px;max-height:min(240px,30vh);overflow-y:auto;flex:none}.npdlg .np-log b{color:var(--sl-fg);font-weight:500}
.npdlg .np-done a{color:var(--sl-accent);font-weight:600}
.xaskbar kbd{font:11px/1 -apple-system,BlinkMacSystemFont,sans-serif;padding:3px 5px;border-radius:4px;background:rgba(255,255,255,.1);color:var(--sl-muted)}
.xbox{position:fixed;pointer-events:none;border:1.5px solid #0d99ff;border-radius:2px;box-sizing:border-box}
.xbox.soft{border-color:#0d99ffaa;background:#0d99ff12}.xbox.dashed{border-style:dashed}
.xbox>.xtag{position:absolute;left:-1.5px;top:-20px;padding:2px 6px;border-radius:3px;background:#0a72c4;color:#fff;font:600 11px/14px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;white-space:nowrap;zoom:var(--uz,1)}
.xsel{position:fixed;pointer-events:none;border:1px solid #6b8cff;box-shadow:0 0 0 1px rgba(255,255,255,.25) inset;box-sizing:border-box}
.xselchip{position:absolute;left:-1px;top:-24px;display:flex;align-items:center;gap:6px;pointer-events:auto;background:#e9efff;color:#1b2a6b;font:500 12px/18px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;padding:1px 8px 1px 6px;border-radius:5px;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.2);zoom:var(--uz,1)}
.xsel.below .xselchip{top:auto;bottom:-24px}
.xselchip .ic{display:inline-flex;width:14px;height:14px;color:#3f4f93}.xselchip .ic svg{width:14px;height:14px}
.xselchip .walk{all:unset;cursor:pointer;color:#3f4f93;font-size:11px;padding:0 2px;border-radius:3px}.xselchip .walk:hover{background:#d4defc;color:#1b2a6b}.xselchip .walk:focus-visible{outline:2px solid #3f4f93}
.xselchip .w{color:#4b5563;font-weight:400}
.xchip{position:fixed;display:flex;flex-direction:column;gap:6px;width:max-content;min-width:min(408px,calc(100vw - 16px));max-width:min(630px,calc(100vw - 16px));padding:6px;border-radius:12px;background:var(--sl-bar);border:1px solid var(--sl-bar-line);color:var(--sl-fg);box-shadow:var(--sl-shadow);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);font:12.5px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;box-sizing:border-box;pointer-events:auto;zoom:var(--uz,1)}
.xchip.ghost{pointer-events:none!important;min-width:0}
.xchip[data-drag]{cursor:grab}.xchip.dragging{cursor:grabbing;user-select:none}.xchip[data-drag] .xask,.xchip[data-drag] .xask textarea{cursor:text}
.xchip .xgrip{display:inline-flex;align-items:center;justify-content:center;width:16px;height:24px;margin-right:1px;border-radius:5px;color:var(--sl-muted)}.xchip .xgrip:hover{background:var(--sl-hover);color:var(--sl-fg)}
.xchip .xcrumbs{display:flex;align-items:center;flex-wrap:wrap;gap:2px;padding-right:26px}.xchip.ghost .xcrumbs{padding-right:0}
.xchip .xseg{all:unset;box-sizing:border-box;max-width:100%;overflow:hidden;text-overflow:ellipsis;display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:6px;color:var(--sl-fg);font-weight:500;white-space:nowrap}
.xchip button.xseg{cursor:pointer}.xchip button.xseg:hover{background:var(--sl-hover)}.xchip button.xseg:focus-visible{outline:2px solid var(--sl-accent)}
.xchip .xseg[aria-pressed=true]{background:rgba(0,0,0,.3);box-shadow:inset 0 0 0 1px var(--sl-line)}
.xchip .xseg.k-site{color:#c7b8ff}.xchip .xseg.k-block{color:#9ccfff}.xchip .xseg.k-section{color:#b4bccf}.xchip .xseg.k-element{color:#ffd59a}
.xchip .xsep{color:var(--sl-muted)}.xchip .xseg svg{flex:none;margin-right:5px}
.xchip .xopen{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-left:-1px;border-radius:6px;color:#9ccfff;opacity:.8;text-decoration:none}.xchip .xopen:hover,.xchip .xopen:focus-visible{opacity:1;background:var(--sl-hover);outline:none}
.xchip .xclose{all:unset;position:absolute;top:8px;right:8px;width:24px;height:24px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;color:var(--sl-muted);cursor:pointer}.xchip .xclose:hover,.xchip .xclose:focus-visible{background:var(--sl-hover);color:var(--sl-fg);outline:none}
.xchip .xask{display:flex;align-items:flex-start;gap:6px;min-height:30px;padding:7px 8px;box-sizing:border-box;border-radius:8px;background:var(--sl-field);border:1px solid var(--sl-line);color:var(--sl-muted)}.xchip .xask:focus-within{border-color:var(--sl-accent)}
.xchip .xask>span{display:inline-flex;height:16px;align-items:center}
.xchip .xask textarea{all:unset;flex:1;min-width:0;color:var(--sl-fg);font-size:12.5px;line-height:16px;white-space:pre-wrap;overflow-wrap:anywhere;resize:none;max-height:160px;overflow-y:auto}.xchip .xask textarea::placeholder{color:var(--sl-muted)}`;
  { const xs = new CSSStyleSheet(); xs.replaceSync(XR_CSS); root.adoptedStyleSheets = [...root.adoptedStyleSheets, xs]; }
  const xl = document.createElement('div'); xl.className = 'xr'; root.insertBefore(xl, ui);
  const XI = { // the icons: AWT's line icons (16×16)
    svg: (d, size = 14) => `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`,
    ask: '<path d="M8 1.6Q8.6 7.4 14.4 8Q8.6 8.6 8 14.4Q7.4 8.6 1.6 8Q7.4 7.4 8 1.6Z"/>',
    block: `<path d="${[[8, 4], [12, 8], [8, 12], [4, 8]].map(([x, y]) => `M${x} ${y - 2.2}l2.2 2.2-2.2 2.2-2.2-2.2z`).join('')}"/>`,
    open: '<path d="M9.4 2.2h4.4v4.4"/><path d="M13.8 2.2 7.6 8.4"/><path d="M12 9.6v3a1.2 1.2 0 0 1-1.2 1.2H3.4a1.2 1.2 0 0 1-1.2-1.2V5.2A1.2 1.2 0 0 1 3.4 4h3"/>',
    grip: '<circle cx="6" cy="4" r=".6"/><circle cx="10" cy="4" r=".6"/><circle cx="6" cy="8" r=".6"/><circle cx="10" cy="8" r=".6"/><circle cx="6" cy="12" r=".6"/><circle cx="10" cy="12" r=".6"/>',
    x: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>' };
  function xrOn() { return !!XR && S.visible && S.select && !S.save && !S.edit && !PH() && !TOUCH() && !touched() && !TILE; }
  window.addEventListener('mousemove', (e) => { XR.mx = e.clientX; XR.my = e.clientY; }, true);
  // the site: an Edge Delivery site by its name (<ref>--<site>--<org>.aem.page|live), else the host
  function xrSite() { let u; try { u = new URL(pageUrl()); } catch { return ''; } const m = /^[a-z0-9-]+--([a-z0-9-]+)--[a-z0-9-]+\.aem\.(page|live)$/.exec(u.hostname);
    return m ? m[1].split('-').map((w) => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ') : u.host.replace(/^www\./, ''); }
  // the region of the page an element is in: a section (main's child: EDS sections, a page's <section>s), else the header, footer or nav
  function xrSection(n) { let top = null; for (let x = n; x && x !== document.body && x !== document.documentElement; x = x.parentElement) { if (x.parentElement?.localName === 'main') return { el: x, label: `Section ${pnKids(x.parentElement).indexOf(x) + 1}` }; if (x.matches('header, footer, nav')) top = x; }
    return top ? { el: top, label: top.localName === 'header' ? 'Header' : top.localName === 'footer' ? 'Footer' : 'Navigation' } : null; }
  // the part in words, so a block's frame, its content area, its image and its card are told apart: the block's own class (hero-banner-copy
  // → Copy), else what the tag is, else the name Stardust gives it
  const XR_TAGS = { img: 'Image', picture: 'Image', video: 'Video', svg: 'Icon', h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', h5: 'Heading', h6: 'Heading', p: 'Text', a: 'Link', button: 'Button', ul: 'List', ol: 'List', li: 'List item', sup: 'Reference', span: 'Text', strong: 'Bold text', em: 'Italic text', figure: 'Figure', figcaption: 'Caption', form: 'Form', input: 'Field', label: 'Label', article: 'Card', blockquote: 'Quote' };
  function xrName(n, b) { const bn = b ? blockName(b) : ''; const own = bn && [...n.classList].find((k) => k.startsWith(`${bn}-`)); if (own) return pnHuman(own.slice(bn.length + 1));
    if (XR_TAGS[n.localName]) return XR_TAGS[n.localName]; const r = partName(n).role.split(' · ').pop(); return r ? r[0].toUpperCase() + r.slice(1) : 'Container'; }
  // the levels of a part: the site (a name, not a level), its section, its block, the part itself
  // the blocks a part is in, outermost first: a block the site's code builds inside another (a carousel's cards) is in both; inside a block of
  // its own name (a grid's cards) it is that block's part, named once
  function xrBlocks(n) { const inner = blockOf(n); if (!inner) return []; const out = [inner]; const sel = '.block, [data-block-status], [data-block]';
    for (let x = inner.parentElement?.closest(sel); x && !ours(x); x = x.parentElement?.closest(sel)) out.unshift(x);
    return out.filter((b, i) => !out.slice(i + 1).some((o) => blockName(o) === blockName(b))); }
  function xrLevels(n) { const sec = xrSection(n); const out = [{ kind: 'site', label: xrSite() }];
    if (sec) out.push({ kind: 'section', label: sec.label, el: sec.el });
    for (const b of xrBlocks(n)) if (b !== sec?.el) out.push({ kind: 'block', label: pnHuman(blockName(b)) || 'Block', name: blockName(b), el: b });
    const b = out.findLast((x) => x.kind === 'block')?.el; if (n !== sec?.el && !out.some((x) => x.el === n)) out.push({ kind: 'element', label: xrName(n, b), el: n });
    return out.filter((x) => x.kind !== 'site' || x.label); }
  // a box that follows its element as the page moves (one loop for all of them)
  function xrBox(node, cls, label) { const b = document.createElement('div'); b.className = `xbox ${cls}`; if (label) { const t = document.createElement('span'); t.className = 'xtag'; t.textContent = label; b.append(t); } xl.prepend(b); const it = { node, b }; XR.track.add(it); xrPlace(it); xrLoop(); return { remove() { b.remove(); XR.track.delete(it); } }; }
  function xrPlace(it) { const r = it.node.getBoundingClientRect(); Object.assign(it.b.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, display: r.width || r.height ? '' : 'none' }); it.after?.(r); }
  function xrLoop() { if (XR.raf) return; const f = () => { XR.raf = 0; if (!XR.track.size) return; XR.track.forEach(xrPlace); XR.raf = requestAnimationFrame(f); }; XR.raf = requestAnimationFrame(f); }
  // a card in page coordinates: kept inside the window, clear of the toolbar at the bottom (the card is zoomed with the rest of our UI)
  function xrAt(c, x, y, bottom = 96) { const r = c.getBoundingClientRect(); const l = Math.max(8, Math.min(x, innerWidth - r.width - 8)), t = Math.max(8, Math.min(y, innerHeight - r.height - bottom)); c.style.left = `${l / UZ}px`; c.style.top = `${t / UZ}px`; }
  // the breadcrumb: on hover a ghost (names only), pinned the ask card
  function xrCrumbs(levels, pinned) { const cr = document.createElement('div'); cr.className = 'xcrumbs';
    levels.forEach((x, i) => { if (i) { const s = document.createElement('span'); s.className = 'xsep'; s.setAttribute('aria-hidden', 'true'); s.textContent = '›'; cr.append(s); }
      const seg = document.createElement(pinned && x.el ? 'button' : 'span'); seg.className = `xseg k-${x.kind}`; if (pinned && x.el) seg.type = 'button';
      seg.innerHTML = `${x.kind === 'block' ? XI.svg(XI.block) : ''}${esc(x.label)}`; seg._lv = x;
      if (pinned && x.el) { seg.onmouseenter = () => { XR.hi?.remove(); if (x !== XR.level) XR.hi = xrBox(x.el, 'soft', x.label); }; seg.onmouseleave = () => { XR.hi?.remove(); XR.hi = null; }; seg.onclick = () => { XR.hi?.remove(); XR.hi = null; xrLevel(x); } }
      cr.append(seg);
      // the block's canvas (every variant of it on the site, side by side), as its comment card offers it
      // not on the block's own canvas (it would open the canvas being looked at); on another block's canvas, yes
      if (x.kind === 'block' && !(CV.on && CV.id === x.name) && /^[a-z][a-z0-9-]*$/.test(x.name || '')) { const href = cvHref(x.name, x.el);
        const a = document.createElement('a'); a.className = 'xopen'; a.href = href; a.dataset.cmpl = ''; a.title = `Open the ${x.label} canvas in a new tab: every variant of it on the site`; a.setAttribute('aria-label', a.title); a.innerHTML = XI.svg(XI.open); if (!pinned) a.tabIndex = -1; cr.append(a); } });
    return cr; }
  function xrHoverOff() { if (!XR) return; XR.ghost?.remove(); XR.ghost = null; XR.ghostFor = null; XR.hover?.forEach((h) => h.remove()); XR.hover = null; }
  // the pointed part (Stardust's pick: a component, not a text run; ↑ ↓ walk it): its block dashed with its name, the part soft, the ghost
  function xrHover(n) { if (XR.card) return xrHoverOff(); // the element under the pointer, as AWT names it; the pick once ↑ / ↓ walked it
    if (!S.pick?.manual && XR.pointed && n.contains(XR.pointed) && !ours(XR.pointed)) n = XR.pointed;
    if (n !== XR.ghostFor) { xrHoverOff(); XR.ghostFor = n; const lv = xrLevels(n); const b = lv.findLast((x) => x.kind === 'block');
      XR.hover = [b ? xrBox(b.el, 'dashed', b.label) : null, n !== b?.el ? xrBox(n, 'soft') : null].filter(Boolean);
      const g = document.createElement('div'); g.className = 'xchip ghost'; g.append(xrCrumbs(lv, false)); xl.append(g); XR.ghost = g; }
    xrAt(XR.ghost, XR.mx + 14, XR.my + 18); }
  // the selection: an outline on the level asked about, and a chip to walk it: ↑ to the section, ↓ into the block, its items
  function xrItems(block) { const q = [block]; while (q.length) { const n = q.shift(); const kids = [...n.children].filter((k) => k.getClientRects().length && !ours(k)); if (kids.length >= 2 && kids.every((k) => k.className === kids[0].className && k.localName === kids[0].localName)) return kids; q.push(...kids); } return []; }
  function xrSelect() { XR.sel?.remove(); XR.sel = null; const lv = XR.level; if (!lv?.el) return; const sec = XR.levels.find((x) => x.kind === 'section'); const blk = XR.levels.findLast((x) => x.kind === 'block');
    const chip = document.createElement('span'); chip.className = 'xselchip'; chip.setAttribute('role', 'group'); chip.setAttribute('aria-label', 'Selection');
    const add = (...xs) => xs.filter(Boolean).forEach((x) => chip.append(typeof x === 'string' ? document.createTextNode(x) : x));
    const span = (cls, html) => { const s = document.createElement('span'); s.className = cls; s.innerHTML = html; return s; };
    const walk = (label, to, aria) => { const w = document.createElement('button'); w.className = 'walk'; w.type = 'button'; w.textContent = label; w.setAttribute('aria-label', aria); w.onclick = (e) => { e.stopPropagation(); xrLevel(to); }; return w; };
    if (lv.kind === 'section') { const inner = XR.levels.find((x) => x.kind === 'block') || (() => { const b = lv.el.querySelector('.block, [data-block-status], [data-block]'); return b && !ours(b) ? { kind: 'block', label: pnHuman(blockName(b)) || 'Block', name: blockName(b), el: b } : null; })();
      add(span('ic', PN_ICON.section), lv.label, inner ? span('w', `· ${esc(inner.label)}`) : null, inner ? walk(`↓ ${inner.label}`, inner, `Ask about the ${inner.label.toLowerCase()}`) : null); }
    else if (lv.kind === 'block') { const items = xrItems(lv.el); const it = items[0] && { kind: 'element', label: `${xrName(items[0], lv.el)} 1 of ${items.length}`, el: items[0] };
      // up: the block it is built in, else its section
      const up = XR.levels.slice(0, XR.levels.indexOf(lv)).findLast((x) => x.kind === 'block') || sec;
      add(span('ic', PN_ICON.block), lv.label, up ? walk(`↑ ${up.label}`, up, `Ask about ${up.kind === 'block' ? 'the ' : ''}${up.label.toLowerCase()}`) : null, it ? span('w', '·') : null, it ? walk(`↓ ${it.label}`, it, `Ask about ${it.label.toLowerCase()}`) : null); }
    else { const up = blk || sec; add(span('ic', PN_ICON.content), lv.label, up ? walk(`↑ ${up.label}`, up, `Ask about the ${up.label.toLowerCase()}`) : null); }
    const box = document.createElement('div'); box.className = 'xsel'; box.append(chip); xl.prepend(box);
    const it = { node: lv.el, b: box, after: (r) => { const inside = r.top < 28 && r.bottom > innerHeight - 28; box.classList.toggle('below', r.top < 28 && !inside); chip.style.top = inside ? `${Math.max(4, 4 - r.top) / UZ}px` : ''; } };
    XR.track.add(it); xrPlace(it); xrLoop(); XR.sel = { box, remove() { box.remove(); XR.track.delete(it); } }; }
  // the level asked about: the field says it, the selection moves to it (a walk into an item makes the item the part)
  function xrLevel(x) { if (!XR.card) return; if (!XR.levels.includes(x)) { XR.levels = [...XR.levels.filter((l) => l.kind !== 'element'), x]; const cr = XR.card.querySelector('.xcrumbs'); const nc = xrCrumbs(XR.levels, true); nc.prepend(cr.querySelector('.xgrip')); cr.replaceWith(nc); }
    XR.level = x; XR.card.querySelectorAll('.xseg').forEach((s) => s._lv && s.setAttribute('aria-pressed', String(s._lv === x))); const ta = XR.card.querySelector('textarea'); ta.placeholder = `Ask about ${x.label}…`; xrSelect(); ta.focus({ preventScroll: true }); }
  function xrDismiss() { XR.card?.remove(); XR.card = null; XR.sel?.remove(); XR.sel = null; XR.hi?.remove(); XR.hi = null; XR.blockBox?.remove(); XR.blockBox = null; XR.levels = []; XR.level = null; xrHoverOff(); }
  function xrClear() { xrDismiss(); }
  // a click: the breadcrumb pinned at the pointer as the ask card, on the part the pick chose
  function xrPin(n, x, y) { xrDismiss(); XR.click = { x, y }; XR.levels = xrLevels(n); const b = XR.levels.findLast((l) => l.kind === 'block'); if (b) XR.blockBox = xrBox(b.el, 'dashed');
    const c = document.createElement('div'); c.className = 'xchip'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Ask about this part');
    const cr = xrCrumbs(XR.levels, true); const grip = document.createElement('span'); grip.className = 'xgrip'; grip.title = 'Drag to move · double-click to move it to the other side'; grip.innerHTML = XI.svg(XI.grip); cr.prepend(grip); c.append(cr);
    const lab = document.createElement('label'); lab.className = 'xask'; const ic = document.createElement('span'); ic.innerHTML = XI.svg(XI.ask); const ta = document.createElement('textarea'); ta.rows = 1; ta.setAttribute('aria-label', 'Ask about this part'); lab.append(ic, ta); c.append(lab);
    const xb = document.createElement('button'); xb.className = 'xclose'; xb.type = 'button'; xb.setAttribute('aria-label', 'Close'); xb.innerHTML = XI.x; xb.onclick = () => xrDismiss(); c.append(xb);
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); xrGo(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; const r = c.getBoundingClientRect(); if (r.bottom > innerHeight - 8) c.style.top = `${Math.max(8, innerHeight - 8 - r.height) / UZ}px`; });
    xl.append(c); XR.card = c; xrAt(c, x + 14, y + 18); xrDrag(c); track('ask-card', { level: XR.levels.at(-1)?.kind });
    xrLevel(XR.levels.at(-1)); setTimeout(() => ta.focus({ preventScroll: true }), 0); }
  // sent: a comment on the level's element (as a pick makes it), the words its first request; the comment's card goes on from there
  async function xrGo() { const ta = XR.card?.querySelector('textarea'); const v = ta?.value.trim(); const lv = XR.level; if (!v || !lv?.el) return; const n = lv.el; const r = n.getBoundingClientRect(); const cl = (k) => Math.max(0, Math.min(1, k));
    const offset = { x: r.width ? cl((XR.click.x - r.left) / r.width) : 0.5, y: r.height ? cl((XR.click.y - r.top) / r.height) : 0.5 }; xrDismiss();
    await newThread(n, offset); const t = S.threads[S.threads.length - 1]; if (t) await reply(t, v); }
  /* ---------- page variants (GENERATION.md use case 5) ----------
     The page canvas (?sl-variants, or the menu's "Variants of this page"): what the page's visitors do (C3: the flow as a Sankey, its blocks,
     the groups worth a variant), the default follow-up the data suggests with the creator's own context, then N variants made by the engine,
     each a whole page written beside the page (<page>/variants/<slug>, never indexed, pointing at the page; their new blocks on one branch),
     shown as frames beside the original, as on a design canvas: phone or desktop, select one and open it; each with its card: why it is there. */
  const PV = { on: false, explain: null, dev: 'desktop', sel: null, sets: [], data: null };
  const PV_CSS = `body.sl-pv{overflow:hidden!important}body.sl-pv>*:not(.sl-pv):not(.sl-pv-why):not(#stardust-host){visibility:hidden!important}
.sl-pv h2,.sl-pv h3,.sl-pv p,.sl-pv ul,.sl-pv ol,.sl-pv li,.sl-pv table,.sl-pv td,.sl-pv details,.sl-pv summary{all:revert;font:inherit;color:inherit}
.sl-pv{--pv-top:44px;--pv-side:380px;--pv-line:rgba(130,150,230,.22);--pv-fg:#f5f5f7;--pv-muted:#ccd0e1;--pv-field:rgba(255,255,255,.07);--pv-field-hi:rgba(255,255,255,.13);--pv-accent:#b4c4ff;--pv-sel:#3d5fd0;position:fixed;inset:0;z-index:2147483000;background:#eceef3 radial-gradient(circle,rgba(21,30,66,.16) 1px,transparent 1.2px) 0 0/16px 16px;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Inter",system-ui,sans-serif;color:var(--pv-fg)}
.sl-pv-bar{position:absolute;z-index:3;inset:0 0 auto;height:var(--pv-top);display:flex;align-items:center;gap:14px;padding-right:14px;background:rgba(21,30,66,.94);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border-bottom:1px solid var(--pv-line);color:var(--pv-fg)}
.sl-pv-mark{width:44px;height:100%;display:grid;place-items:center;flex:none;color:var(--pv-accent);border-right:1px solid var(--pv-line)}.sl-pv-mark svg{width:15px;height:15px}
.sl-pv-crumb{display:flex;align-items:center;gap:6px;flex:none;font-size:13px;color:var(--pv-muted);white-space:nowrap}.sl-pv-crumb .sep{opacity:.7}.sl-pv-crumb strong{color:var(--pv-fg);font-weight:600}
.sl-pv-chip{flex:none;height:20px;padding:0 8px;border-radius:10px;background:var(--pv-field);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:var(--pv-muted);font-size:11px;line-height:20px;white-space:nowrap}
.sl-pv-bar .sp{flex:1}.sl-pv-bar button{flex:none;height:26px;padding:0 10px;border:0;border-radius:6px;background:var(--pv-field);color:var(--pv-muted);font:12px/1 inherit;cursor:pointer;white-space:nowrap}.sl-pv-bar button:hover,.sl-pv-bar button:focus-visible{color:var(--pv-fg);background:var(--pv-field-hi);outline:none}.sl-pv-bar button.on{color:var(--pv-fg);background:var(--pv-field-hi)}.sl-pv-bar button:disabled{opacity:.45;cursor:default}
.sl-pv-seg,.sl-pv-zoom{flex:none;display:flex;align-items:center;gap:2px;padding:2px;border-radius:7px;background:var(--pv-field)}.sl-pv-seg button,.sl-pv-zoom button{height:24px;min-width:28px;padding:0 8px;background:none}
.sl-pv-zoom .sep{width:1px;height:16px;margin:0 3px;background:var(--pv-line)}.sl-pv-zoom input{box-sizing:border-box;width:52px;height:24px;padding:0 4px;border:0;border-radius:5px;background:none;color:inherit;font:inherit;font-size:12px;text-align:center;font-variant-numeric:tabular-nums}.sl-pv-zoom input:focus{background:rgba(0,0,0,.25);box-shadow:inset 0 0 0 1px var(--pv-accent);outline:none}
.sl-pv-side{position:absolute;z-index:2;top:var(--pv-top);left:0;bottom:0;width:var(--pv-side);box-sizing:border-box;overflow:auto;padding:16px 16px 24px;background:rgba(21,30,66,.94);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border-right:1px solid var(--pv-line);display:flex;flex-direction:column;gap:12px;color:var(--pv-fg)}
.sl-pv-side h3{margin:6px 0 0;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--pv-muted)}.sl-pv-side p{margin:0}.sl-pv-side .muted{color:var(--pv-muted);font-size:12px}.sl-pv-side b{font-weight:600}
.sl-pv-side textarea,.sl-pv-side input{box-sizing:border-box;width:100%;font:13px/1.45 inherit;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:var(--pv-field);color:var(--pv-fg)}.sl-pv-side textarea:focus,.sl-pv-side input:focus{outline:none;border-color:var(--pv-accent)}.sl-pv-side ::placeholder{color:rgba(204,208,225,.55)}
.sl-pv-side textarea{min-height:110px;resize:vertical}.sl-pv-side button{font:600 12px/1 inherit;padding:7px 11px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:transparent;color:var(--pv-fg);cursor:pointer}.sl-pv-side button.go{background:var(--pv-sel);border-color:var(--pv-sel);color:#fff}.sl-pv-side button:disabled{opacity:.5;cursor:default}
.sl-pv-row{display:flex;gap:8px;align-items:center}.sl-pv-blocks{width:100%;border-collapse:collapse;font-size:12px}.sl-pv-blocks td{padding:3px 4px;border-bottom:1px solid rgba(255,255,255,.08)}.sl-pv-blocks i{display:inline-block;height:6px;border-radius:3px;background:var(--pv-accent);vertical-align:middle}.sl-pv-blocks i.c{background:#f0a32c}
.sl-pv ul.sl-pv-groups{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}.sl-pv-groups li{padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.06)}
.sl-pv ul.sl-pv-log{margin:0;padding:0;list-style:none;font-size:12px;color:var(--pv-muted);display:flex;flex-direction:column;gap:3px}.sl-pv-log b{color:var(--pv-fg)}
.sl-pv ul.sl-pv-log li.done{display:flex;gap:10px;align-items:flex-start;margin-top:10px;padding:12px;border-radius:10px;background:rgba(63,191,127,.16);box-shadow:inset 0 0 0 1px rgba(110,220,150,.4);color:var(--pv-fg);font-size:13px}.sl-pv-log li.done .ck{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#3fbf7f;color:#0b1a12;font-weight:700;font-size:13px}.sl-pv-log li.done span{display:flex;flex-direction:column;gap:2px}.sl-pv-log li.done small{color:var(--pv-muted);font-size:12px}
.sl-pv-form{display:flex;flex-direction:column;gap:14px}.sl-pv-ask{display:flex;flex-direction:column;gap:12px}.sl-pv-ask[hidden],.sl-pv-card[hidden]{display:none}
.sl-pv-side h2{margin:2px 0 0;font-size:18px;line-height:1.3;font-weight:600;letter-spacing:-.01em;color:var(--pv-fg)}.sl-pv-ask>p.muted{margin-top:-4px;line-height:1.5}
.sl-pv ol.sl-pv-auds{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}.sl-pv-auds li{display:flex;gap:10px;align-items:flex-start;padding:10px 8px 10px 10px;border-radius:10px;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1)}
.sl-pv-auds li:focus-within{box-shadow:inset 0 0 0 1px var(--pv-accent)}.sl-pv-auds .num{flex:none;width:22px;height:22px;margin-top:5px;border-radius:50%;display:grid;place-items:center;background:var(--pv-sel);color:#fff;font-size:12px;font-weight:600}
.sl-pv-auds .f{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}.sl-pv-side .sl-pv-auds input.nm{padding:6px 8px;font-weight:600}.sl-pv-side .sl-pv-auds textarea.tx{min-height:44px;max-height:200px;field-sizing:content;padding:6px 8px;font-size:12.5px;resize:none}
.sl-pv-auds .tag{font-size:11px;color:var(--pv-accent)}.sl-pv-side .sl-pv-auds button.rm{flex:none;border:0;background:none;padding:4px 6px;color:var(--pv-muted);font-size:17px;line-height:1}.sl-pv-side .sl-pv-auds button.rm:hover{color:var(--pv-fg)}
.sl-pv-side button.add{border-style:dashed}.sl-pv-side button.add[hidden]{display:none}.sl-pv-side .hint{font-size:12px}
.sl-pv details.sl-pv-more summary,.sl-pv details.sl-pv-usage summary{cursor:pointer;list-style:none;color:var(--pv-muted);font-size:12.5px}.sl-pv details summary::-webkit-details-marker{display:none}
.sl-pv details summary::before{content:"▸";display:inline-block;width:14px;transition:transform .15s}.sl-pv details[open]>summary::before{transform:rotate(90deg)}.sl-pv details[open]>summary{color:var(--pv-fg);margin-bottom:8px}
.sl-pv details.sl-pv-more textarea{min-height:72px}.sl-pv details.sl-pv-more p{margin:0 0 6px}.sl-pv details.sl-pv-usage summary{font-size:13px}.sl-pv details.sl-pv-usage{display:flex;flex-direction:column;gap:10px}
.sl-pv-know{display:flex;flex-direction:column;gap:8px;border-radius:10px}.sl-pv-know.drop{box-shadow:0 0 0 2px var(--pv-accent);background:rgba(180,196,255,.08)}
.sl-pv-side textarea.know{min-height:150px;max-height:360px;field-sizing:content;line-height:1.5}.sl-pv-files{display:flex;flex-wrap:wrap;gap:6px}.sl-pv-files:empty{display:none}
.sl-pv-files span{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:3px 4px 3px 10px;border-radius:999px;background:rgba(255,255,255,.08);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sl-pv-files span.pending{opacity:.55}.sl-pv-files button.as,.np-files button.as{border:0;margin-left:4px;padding:1px 6px;border-radius:999px;background:rgba(255,255,255,.1);color:inherit;font-size:10.5px;cursor:pointer}.sl-pv-found{display:flex;flex-direction:column;gap:4px;margin-top:6px;font-size:12px}.sl-pv-found:empty{display:none}.sl-pv-found label{display:flex;gap:6px;align-items:flex-start;line-height:1.35}.sl-pv-found p{margin:0}
.sl-pv-side button.attach{flex:none;white-space:nowrap}.sl-pv-side .sl-pv-files button{border:0;padding:0 6px;background:none;color:var(--pv-muted);font-size:14px;line-height:1}.sl-pv-side select{font:inherit;font-size:12.5px;padding:5px 8px;border-radius:7px;border:1px solid rgba(255,255,255,.14);background:var(--pv-field);color:var(--pv-fg)}
.sl-pv-side button.go{width:100%;padding:12px 14px;font-size:13.5px}.sl-pv-connect{margin:0;font-size:12px;display:flex;flex-direction:column;gap:6px}.sl-pv-side .sl-pv-connect button.link{border:0;background:none;padding:0;color:var(--pv-accent);font-weight:600}
.sl-pv-card{display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:10px;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}.sl-pv-card b{font-size:14px}.sl-pv-card span{color:var(--pv-muted);font-size:12.5px;line-height:1.45}.sl-pv-side .sl-pv-card button{align-self:flex-start;margin-top:4px}
.sl-pv-moments{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}.sl-pv-moments li{display:flex;flex-direction:column;gap:2px}.sl-pv-moments li b{font-size:12.5px}.sl-pv-moments span{color:var(--pv-fg,#f5f5f7)!important}.sl-pv-moments i{display:block;font-style:normal;color:var(--pv-muted)}
.sl-pv-frames{position:absolute;top:var(--pv-top);left:var(--pv-side);right:0;bottom:0;overflow:auto}.sl-pv-world{position:relative}
.sl-pv-frame{position:absolute;display:flex;flex-direction:column;gap:8px}.sl-pv-frame .hd{display:flex;gap:10px;align-items:baseline;min-width:0;height:18px;font:12px/1.4 -apple-system,BlinkMacSystemFont,"Inter",system-ui,sans-serif;color:#151e42;white-space:nowrap}.sl-pv-frame .hd b{font-weight:600;min-width:2.5em;overflow:hidden;text-overflow:ellipsis;flex:0 1 auto}.sl-pv-frame .hd{overflow:hidden}.sl-pv-frame .hd .sp{min-width:4px}.sl-pv-frame .hd a,.sl-pv-frame .hd button,.sl-pv-frame .hd .sl-pv-draft{flex:none}.sl-pv-frame.narrow .hd .aud{display:none}.sl-pv-frame.tiny .hd .sl-pv-draft,.sl-pv-frame.tiny .hd [data-save]{display:none}.sl-pv-frame.tiny .hd{gap:8px}.sl-pv-frame .hd .sp{flex:1}
.sl-pv-frame .hd .sl-pv-draft{flex:none;padding:1px 7px;border-radius:9px;background:#fff3cd;color:#7a5b00;font-size:11px;font-weight:600;letter-spacing:.02em}.sl-pv-frame .hd .aud{color:#5d6382;overflow:hidden;text-overflow:ellipsis;min-width:0}.sl-pv-frame .hd a,.sl-pv-frame .hd button{all:unset;cursor:pointer;color:var(--pv-sel);font-weight:600}.sl-pv-frame .hd .st{color:var(--pv-sel);font-weight:600}
.sl-pv-frame .box{position:relative;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(20,30,70,.14),0 8px 28px rgba(21,30,66,.08);cursor:pointer}.sl-pv-frame.sel .box{box-shadow:0 0 0 2px var(--pv-sel),0 8px 28px rgba(21,30,66,.12)}
.sl-pv-frame.building .box{animation:sl-pv-glow 1.8s ease-in-out infinite}@keyframes sl-pv-glow{0%,100%{box-shadow:0 0 0 2px rgba(61,95,208,.35),0 8px 28px rgba(21,30,66,.08)}50%{box-shadow:0 0 0 4px rgba(61,95,208,.95),0 8px 28px rgba(61,95,208,.28)}}
.sl-pv-frame.fresh .box{animation:sl-pv-pulse 1.4s ease 1}@keyframes sl-pv-pulse{0%{box-shadow:0 0 0 0 rgba(63,191,127,.95)}60%{box-shadow:0 0 0 18px rgba(63,191,127,0)}100%{box-shadow:0 1px 3px rgba(20,30,70,.14)}}
.sl-pv-frame .hd .pg{flex:none;width:64px;height:4px;border-radius:2px;background:rgba(61,95,208,.18);overflow:hidden;align-self:center}.sl-pv-frame .hd .pg b{display:block;width:0;height:100%;background:var(--pv-sel);transition:width .5s ease}.sl-pv-frame:not(.building) .hd .pg{display:none}
.sl-pv-frame iframe{transition:opacity .5s ease;border:0;transform-origin:0 0;pointer-events:none;position:absolute;left:0;top:0;background:#fff}
.sl-pv-frame .box.ph{display:grid;place-items:start center;cursor:default;background:#f4f6fe}.sl-pv-frame .box.ph>div{position:sticky;top:0;display:flex;flex-direction:column;gap:6px;max-width:80%;padding-top:40px;text-align:center;color:#5d6382;font-size:13px}.sl-pv-frame .box.ph b{font-size:16px;color:#151e42}.sl-pv-frame .box.ph p{margin:0}
.sl-pv-frame.planned.making .box.ph::after,.sl-pv-frame.planned.writing .box.ph::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.7) 50%,transparent 70%) 0 0/250% 100%;animation:sl-cv-shimmer 1.4s linear infinite}.sl-pv-frame.planned.made .box.ph{background:#eaf7ee}
@keyframes sl-cv-shimmer{from{background-position:120% 0}to{background-position:-120% 0}}
.sl-pv-why{position:fixed;z-index:2147483001;right:24px;top:64px;width:min(420px,calc(100vw - 48px));max-height:calc(100vh - 96px);overflow:auto;padding:16px;border-radius:12px;background:#fff;color:#151e42;box-shadow:0 12px 40px rgba(21,30,66,.25);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Inter",system-ui,sans-serif}
.sl-pv-why h3{margin:0 0 6px;font-size:15px}.sl-pv-why h4{margin:12px 0 4px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#5d6382}.sl-pv-why p{margin:0}.sl-pv-why ul{margin:0;padding-left:18px}.sl-pv-why button{all:unset;position:absolute;right:12px;top:10px;cursor:pointer;font-size:18px;color:#5d6382}`;
  const pvPct = (x) => `${Math.round((x || 0) * 100)}%`;
  // the flow as a Sankey: where visits come from → where they first click (or not) → where that click goes; columns by the node's kind
  function pvSankey(flow, W = 368, H = 260) { const col = (n) => (n.startsWith('from ') ? 0 : n.startsWith('to ') ? 2 : 1); const cols = [[], [], []]; for (const n of flow.nodes) cols[col(n)].push(n);
    const val = (n) => Math.max(flow.links.filter((l) => l.source === n).reduce((a, l) => a + l.value, 0), flow.links.filter((l) => l.target === n).reduce((a, l) => a + l.value, 0)); const pos = new Map(); const gap = 6, nw = 8, xs = [0, (W - nw) / 2, W - nw];
    cols.forEach((c, i) => { const tot = c.reduce((a, n) => a + val(n), 0) || 1; const k = (H - gap * Math.max(0, c.length - 1)) / tot; let y = 0; for (const n of c.sort((a, b) => val(b) - val(a))) { const h = Math.max(2, val(n) * k); pos.set(n, { x: xs[i], y, h, k, out: 0, in: 0 }); y += h + gap; } });
    const paths = flow.links.map((l) => { const a = pos.get(l.source), b = pos.get(l.target); if (!a || !b) return ''; const w = Math.max(1, l.value * a.k); const y0 = a.y + a.out + w / 2, y1 = b.y + b.in + w / 2; a.out += w; b.in += w; const x0 = a.x + nw, x1 = b.x, m = (x0 + x1) / 2;
      return `<path d="M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}" stroke="${/left without/.test(l.target) ? '#e27b6b' : '#8fa6ff'}" stroke-opacity=".42" stroke-width="${w}" fill="none"><title>${esc(`${l.source} → ${l.target}: ${pvPct(l.value)} of visits`)}</title></path>`; }).join('');
    // labels: the first column's run right of its bars, the last column's left of theirs, the middle's right of its own; a middle label and a
    // last-column label at about the same height share the space between those bars, each cut to its half (the whole label on hover)
    const CH = 5.4; const ly = (p) => p.y + Math.min(p.h / 2, 10) + 3; const span = xs[2] - (xs[1] + nw) - 8;
    const lastYs = [...pos].filter(([, p]) => p.x === xs[2]).map(([, p]) => ly(p)); const midYs = [...pos].filter(([, p]) => p.x === xs[1] && cols[1].length).map(([, p]) => ly(p));
    const nodes = [...pos].map(([n, p]) => { const right = p.x > W / 2 + 10; const label = `${n} ${pvPct(val(n))}`; const mid = p.x === xs[1] && !right;
      const shared = (mid ? lastYs : right && p.x === xs[2] ? midYs : []).some((y) => Math.abs(y - ly(p)) < 12); const max = shared ? Math.max(6, Math.floor((span / 2 - 4) / CH)) : mid || right ? Math.floor(span / CH) : 34;
      const shown = label.length > max ? `${label.slice(0, max - 1)}…` : label;
      return `<rect x="${p.x}" y="${p.y}" width="${nw}" height="${p.h}" fill="#b4c4ff"/><text x="${right ? p.x - 4 : p.x + nw + 4}" y="${ly(p)}" font-size="9.5" text-anchor="${right ? 'end' : 'start'}" fill="#f5f5f7" stroke="#151e42" stroke-width="3" paint-order="stroke"><title>${esc(label)}</title>${esc(shown)}</text>`; }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Where visits come from, where they click, where they go">${paths}${nodes}</svg>`; }
  const pvOrder = () => [...new Set([...document.querySelectorAll('main [data-block-name]')].filter((el) => !el.closest('[data-sl-chrome]')).map((el) => el.dataset.blockName))];
  async function pvMount() { if (PV.on || forwardedOut) return; PV.on = true; closeMenu?.(); bar.classList.remove('named'); bar.parentNode?.querySelector('.first')?.remove(); /* the page editor's first-use line is not for a canvas */ try { const u = new URL(location.href); if (!u.searchParams.has('sl-variants')) { u.searchParams.set('sl-variants', ''); history.replaceState(history.state, '', `${u.pathname}${u.search.replace(/=(?=&|$)/g, '')}${u.hash}`); } } catch {}
    if (!document.getElementById('sl-pv-css')) { const st = document.createElement('style'); st.id = 'sl-pv-css'; st.textContent = PV_CSS; document.head.append(st); }
    // the page's width and screen height as it is drawn now: each frame shows the page at that width, its screen-height units as on this screen
    PV.pageW = Math.max(1024, Math.min(1920, document.documentElement.clientWidth || innerWidth)); PV.vh = Math.max(640, innerHeight); PV.fit = true; PV.zoom = null; PV.h = {};
    const root = document.createElement('div'); root.className = 'sl-pv'; root.dataset.slChrome = ''; PV.root = root; document.body.classList.add('sl-pv');
    const name = /^\/?(index)?$/.test(location.pathname.replace(/\/$/, '')) ? 'Home' : (document.querySelector('main h1')?.textContent || '').trim().slice(0, 60) || location.pathname;
    root.innerHTML = `<div class="sl-pv-bar"><span class="sl-pv-mark" aria-hidden="true">${CV_MARK}</span><nav class="sl-pv-crumb" aria-label="Breadcrumb"><span>${esc(name)}</span><span class="sep" aria-hidden="true">›</span><strong aria-current="page">Variants</strong></nav><span class="sl-pv-chip sl-pv-count"></span><button type="button" data-pv="earlier" hidden>Earlier runs</button><button type="button" data-pv="over" hidden>Start over</button><button type="button" data-pv="save" hidden title="Write these variants to DA and preview them (never published)">Save to DA</button><button type="button" data-pv="code" hidden title="Their new looks and blocks on a branch, with a pull request for the code owner">Save code</button><button type="button" data-pv="share" hidden title="Let everyone with Stardust on these pages see these variants and their new looks, before their code is on GitHub">Share</button><span class="sp"></span>
      <div class="sl-pv-seg" role="group" aria-label="Device"><button type="button" data-dev="desktop" class="on">Desktop</button><button type="button" data-dev="phone">Phone</button></div>
      <div class="sl-pv-zoom" role="group" aria-label="Zoom"><button type="button" data-zoom="fit" class="on" title="Every page side by side in the window">Fit</button><button type="button" data-zoom="real" title="Real size">100%</button><span class="sep" aria-hidden="true"></span><button type="button" data-zoom="out" aria-label="Zoom out">−</button><input type="text" inputmode="numeric" value="100%" aria-label="Zoom, in percent" spellcheck="false" autocomplete="off"><button type="button" data-zoom="in" aria-label="Zoom in">+</button></div>
      <button type="button" data-pv="open" disabled>Open ↗</button><button type="button" data-pv="close">Close</button></div>
      <aside class="sl-pv-side"><div class="sl-pv-data"><p class="muted">Reading this page's usage data…</p></div></aside><div class="sl-pv-frames"><div class="sl-pv-world"></div></div>`;
    document.body.append(root); root.querySelectorAll('[data-dev]').forEach((b) => { b.onclick = () => { if (PV.dev === b.dataset.dev) return; PV.dev = b.dataset.dev; root.querySelectorAll('[data-dev]').forEach((x) => x.classList.toggle('on', x === b)); pvDevice(); }; });
    root.querySelector('[data-pv=close]').onclick = () => { root.remove(); document.body.classList.remove('sl-pv'); PV.on = false; removeEventListener('resize', pvLayout); const u = new URL(location.href); u.searchParams.delete('sl-variants'); history.replaceState(history.state, '', `${u.pathname}${u.search}${u.hash}`); };
    root.querySelector('[data-pv=earlier]').onclick = () => { PV.earlier = !PV.earlier; pvFrames(); };
    // sharing the newest set of this space (its unfinished looks and blocks, before their code is on GitHub), or no longer
    root.querySelector('[data-pv=save]').onclick = () => { const st = pvMine(); if (st) pvSave(st, st.variants.filter((v) => v.draft)); };
    root.querySelector('[data-pv=code]').onclick = () => { const st = pvMine(); if (st) pvSaveCode(st); };
    root.querySelector('[data-pv=share]').onclick = async () => { const st = pvMine(); if (!st) return; const on = !st.shared;
      const r = await api('variants/share', { setId: st.id, shared: on }).catch((e) => ({ error: String(e?.message || e) })); if (r?.error) return toast(r.error, 5000);
      PV.sets = [...(r.sets || []), ...PV.sets.filter((x) => x.fromOthers)].sort((a, b) => String(a.at).localeCompare(String(b.at))); pvFrames(); track('variants', { share: on });
      toast(on ? 'Shared: everyone with Stardust on these pages now sees these variants and their new looks, before their code is on GitHub.' : 'No longer shared: these variants and their new looks are yours again.', 5000); };
    root.querySelector('[data-pv=over]').onclick = () => { if (PV.running) { toast('Variants are being made: start over once they are done.', 3500); return; } try { localStorage.setItem(pvFromKey(), new Date().toISOString()); } catch {} PV.earlier = false; PV.sel = null; PV.planned = []; PV.asked = [];
      const side = root.querySelector('.sl-pv-side'); side.querySelector('.sl-pv-form')?.remove(); side.scrollTop = 0; pvFrames(); if (PV.asking) pvAsk(PV.data || null, PV.failed || null); track('variants', { startOver: true }); };
    root.querySelector('[data-pv=open]').onclick = () => { const f = PV.sel && pvAll().find((x) => x.key === PV.sel); if (f?.url) pvOpen(f.url); };
    // a frame's Open ↗: the variant in a new tab with Stardust on it (pvOpen)
    root.addEventListener('click', (e) => { const a = e.target.closest?.('.sl-pv-frame .hd a[target=_blank]'); if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); pvOpen(a.href); });
    // zoom, as on the components canvas: Fit (every page side by side), 100%, − and +, a typed value; a pinch (⌘ or ctrl and the wheel) too
    root.querySelectorAll('[data-zoom]').forEach((b) => { b.onclick = () => { const k = b.dataset.zoom; if (k === 'fit' || k === 'real') { PV.fit = k === 'fit'; PV.zoom = k === 'real' ? 1 : null; }
      else { const cur = pvZoom(); PV.fit = false; PV.zoom = Math.max(0.05, Math.min(2, Math.round((cur + (k === 'in' ? 0.05 : -0.05)) * 100) / 100)); } pvLayout(); }; });
    const zv = root.querySelector('.sl-pv-zoom input'); zv.onfocus = () => zv.select();
    zv.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { const pz = parseFloat(zv.value); if (pz > 0) { PV.fit = false; PV.zoom = Math.max(0.05, Math.min(2, pz / 100)); } zv.blur(); pvLayout(); } if (e.key === 'Escape') { zv.blur(); pvLayout(); } };
    const fr = root.querySelector('.sl-pv-frames'); fr.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = fr.getBoundingClientRect(); const z0 = pvZoom();
      const z1 = Math.max(0.05, Math.min(2, z0 * Math.exp(-e.deltaY * 0.004))); const px = fr.scrollLeft + e.clientX - r.left, py = fr.scrollTop + e.clientY - r.top; PV.fit = false; PV.zoom = z1; pvLayout();
      fr.scrollLeft = px * (z1 / z0) - (e.clientX - r.left); fr.scrollTop = py * (z1 / z0) - (e.clientY - r.top); }, { passive: false });
    addEventListener('resize', pvLayout);
    track('variants', { open: true }); PV.siteRead = pvSiteRead().catch(() => {}); PV.friction = pvFriction(); designRead(); PV.sets = (await api('variants', {}, 'GET').catch(() => null))?.sets || []; pvFrames(); pvData(); }
  // A variant opened from the canvas comes up with Stardust on it, so its new looks and blocks are drawn there at once: with the extension, its
  // background opens the tab and puts the overlay on it; without it (the site's own loader), the address names this canvas's server (?sl=)
  function pvOpen(href) { const u = new URL(href, location.href); u.searchParams.delete('r'); track('variants', { open: true });
    if (u.searchParams.has('sl-df')) { u.searchParams.set('sl-draft', u.searchParams.get('sl-df')); u.searchParams.delete('sl-df'); } // a draft: the original page, drawing it
    if (BR) { extReq({ openVariant: u.href }).then((r) => { if (!r || r.error) window.open(u.href, '_blank', 'noopener'); }); return; }
    if (u.origin === location.origin) u.searchParams.set('sl', API); window.open(u.href, '_blank', 'noopener'); }
  // Friction on the page (what visitors try and fail to do), read by the extension from the page's usage data and kept as the page's findings,
  // which the run rests on; nothing shown (findings, not UI)
  const pvFriction = () => (BR ? extOp('friction').then((r) => (r?.findings?.length && !forwardedOut ? api('findings/keep', { from: 'friction', findings: r.findings }) : null)).catch(() => null) : Promise.resolve(null));
  // The site's map (how it writes its blocks, what each page offers) for the variants: read by the server; a site behind a login it cannot read
  // is read here, in the browser that has the login, with the server's own order (its index, else its sitemap, else its links), and sent
  const pvPlain = (p) => `${p === '/' || p === '' ? '/index' : p.replace(/\/$/, '').replace(/\.html$/, '')}.plain.html`;
  const pvGet = async (p) => { try { const r = await fetch(new URL(p, location.origin).href, { credentials: 'include' }); if (!r.ok || (r.redirected && new URL(r.url).origin !== location.origin)) return null; return await r.text(); } catch { return null; } };
  // With the extension, the extension reads it (its background, with this tab's login) unless the day's map is there: a site's map is read
  // in one person's browser and kept a day for everyone on the site
  async function pvSiteRead() {
    if (BR) { const st = await api('site/read', { fresh: true }).catch(() => null); if (!st?.need || forwardedOut) return; const r = await extOp('crawl'); if (forwardedOut) return;
      if (r?.record) { await api('site/read', { record: r.record }).catch(() => {}); return; } }
    const st = await api('site/read', {}).catch(() => null); if (!st?.need || forwardedOut) return;
    let paths = []; const qi = await pvGet('/query-index.json?limit=500'); if (qi) { try { paths = (JSON.parse(qi).data || []).map((r) => r.path).filter((p) => typeof p === 'string'); } catch {} }
    if (!paths.length) { const sm = await pvGet('/sitemap.xml'); if (sm) paths = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { try { return new URL(m[1]).pathname; } catch { return null; } }).filter(Boolean); }
    const pages = [];
    if (paths.length) { const pick = [...new Set(paths)].filter((p) => !/^\/(nav|footer|fragments)\b/.test(p)).slice(0, 60); for (let i = 0; i < pick.length; i += 6) { const b = pick.slice(i, i + 6); (await Promise.all(b.map((p) => pvGet(pvPlain(p))))).forEach((h, k) => { if (h) pages.push({ path: b[k], html: h }); }); } }
    else { const seen = new Set(); const queue = [location.pathname, '/nav', '/footer'];
      while (queue.length && pages.length < 60) { const b = queue.splice(0, 6).filter((p) => !seen.has(p)); b.forEach((p) => seen.add(p)); if (!b.length) continue;
        (await Promise.all(b.map((p) => pvGet(pvPlain(p))))).forEach((h, k) => { if (!h) return; pages.push({ path: b[k], html: h });
          for (const m of h.matchAll(/href="([^"#?]+)"/g)) { let p; try { const u = new URL(m[1], location.origin); if (u.origin !== location.origin) continue; p = u.pathname.replace(/\.html$/, ''); } catch { continue; } if (!/\.[a-z0-9]{2,5}$/i.test(p) && !seen.has(p) && !queue.includes(p)) queue.push(p); } }); } }
    if (pages.length && !forwardedOut) await api('site/read', { pages }).catch(() => {}); }
  // the original and the newest run's variants; earlier runs on request ("Earlier runs"); "Start over" sets every run so far aside (only on this
  // computer: nothing is deleted)
  const pvFromKey = () => `sl:pv-from:${location.pathname}`; const pvFrom = () => { try { return localStorage.getItem(pvFromKey()) || ''; } catch { return ''; } };
  // a variant is on the canvas once written to DA (its url), or as a draft (drawn from its document on the original page, nothing written)
  const pvShown = (v) => !!(v.url || v.draft);
  const pvDraftSrc = (st, v) => { const u = new URL(location.href); u.searchParams.delete('sl-variants'); u.hash = ''; u.searchParams.set('sl-df', `${st.id}:${v.slug}`); return u.href; }; // (a frame's: the canvas draws it; sl-draft in a tab of its own draws itself)
  const pvRuns = () => PV.sets.filter((st) => st.variants.some(pvShown) && st.at > pvFrom());
  const pvMine = () => pvRuns().filter((st) => !st.fromOthers).at(-1) || null; // the newest set of this space, the one Share shares
  const pvAll = () => { const runs = pvRuns(); const shown = PV.earlier ? [...runs].reverse() : runs.slice(-1);
    return [{ key: 'original', title: 'The page as it is', url: (() => { const u = new URL(location.href); u.searchParams.delete('sl-variants'); u.hash = ''; return u.href; })(), original: true },
      ...shown.flatMap((st) => st.variants.filter(pvShown).map((v) => ({ key: v.path, title: v.title, url: v.url || pvDraftSrc(st, v), draft: !v.url, v, set: st })))]; };
  // The frames: each page whole, at the page's width, side by side to the right (the original first), on the canvas's ground. A frame is kept
  // while its page is the same (zooming moves and scales it, never loads it again). A page on this site's own address is measured to its full
  // height, its screen-height units held at this screen's (a hero "as tall as the screen" stays so, not as tall as the whole frame); a page
  // on another address (a branch of its own) shows its first screen only.
  const PV_GAP = 56, PV_PAD = 32, PV_HD = 26;
  const pvW = () => (PV.dev === 'phone' ? 390 : PV.pageW || 1440); const pvVh = () => (PV.dev === 'phone' ? 844 : PV.vh || 900);
  const pvItems = () => [...pvAll().map((f) => ({ ...f, kind: 'page' })), ...(PV.planned || []).map((v) => ({ key: `plan:${v.key || v.slug}`, kind: 'plan', v }))];
  const pvSrc = (f) => (PV.bust && !f.original ? `${f.url}${f.url.includes('?') ? '&' : '?'}r=${PV.bust}` : f.url);
  function pvZoom() { if (!PV.fit && PV.zoom) return PV.zoom; const fr = PV.root?.querySelector('.sl-pv-frames'); const n = Math.max(1, PV.items?.length || 1); const room = (fr?.clientWidth || innerWidth - 380) - PV_PAD * 2 - PV_GAP * (n - 1);
    return Math.max(0.05, Math.min(1, room / (n * pvW()))); }
  // a page's screen-height units as numbers of pixels of this screen (its stylesheets, as they load), so its height can be measured whole
  const PV_VH = new WeakMap(); // each rule's values as the page wrote them, so they are held again at another device's screen height
  function pvHold(doc, vh) { const fix = (v) => v.replace(/(-?\d*\.?\d+)[sdl]?vh\b/g, (_m, n) => `${((parseFloat(n) * vh) / 100).toFixed(2)}px`);
    const hold = (st) => { let had = PV_VH.get(st); for (let i = 0; i < st.length; i += 1) { const pr = st[i]; const v = st.getPropertyValue(pr); if (/vh\b/.test(v)) { if (!had) PV_VH.set(st, had = {}); had[pr] = { v, p: st.getPropertyPriority(pr) }; } }
      if (had) for (const [pr, o] of Object.entries(had)) { const want = fix(o.v); if (st.getPropertyValue(pr) !== want) st.setProperty(pr, want, o.p); } };
    const walk = (rules) => { for (const r of rules) { if (r.style) hold(r.style); if (r.cssRules) walk(r.cssRules); } };
    for (const sh of doc.styleSheets) { try { walk(sh.cssRules); } catch {} }
    for (const el of doc.querySelectorAll('[style*="vh"]')) hold(el.style); }
  function pvMeasure(el, fr = el.querySelector('iframe:last-of-type')) { let doc = null; try { doc = fr.contentDocument; } catch {} if (!doc?.documentElement) { el.dataset.top = '1'; return; } delete el.dataset.top;
    const once = () => { if (!el.isConnected || !fr.isConnected) return false; const vh = pvVh(); try { pvHold(doc, vh); const h = Math.max(vh, Math.ceil(doc.documentElement.scrollHeight)); if (Math.abs(h - (PV.h[el.dataset.key] || 0)) > 4) { PV.h[el.dataset.key] = h; el.querySelectorAll('iframe').forEach((f) => { f.style.height = `${h}px`; }); pvLayout(); } } catch {} return true; };
    el._measure = once;
    // to another device: the same page, its frame at the device's width and one screen tall, so it lays out as there and is measured from the start
    el._fit = () => { el.querySelectorAll('iframe').forEach((f) => { f.style.width = `${pvW()}px`; f.style.height = `${pvVh()}px`; }); delete PV.h[el.dataset.key]; once(); for (const ms of [300, 900, 2000, 4000]) setTimeout(once, ms); };
    let k = 0; const tick = () => { if (!once() || (k += 1) > 30) return; setTimeout(tick, k < 10 ? 500 : 1500); }; tick(); }
  // A variant being built is drawn on the original page as its plan comes (the engine streams it while it writes it): every section grey at
  // first; in the plan's order as its entries complete, each turning to colour when its change is applied (words replaced, a picture swapped);
  // a block whose items are being replaced, a section copied from another page and the section being written now carry a moving light; what
  // the plan leaves out folds away when the variant is made. Then the written page takes the frame's place, with one pulse.
  const PV_BUILD_CSS = `main>.section{transition:filter .7s ease,opacity .7s ease}main>.section:not(.sl-on){filter:grayscale(1);opacity:.45}
.sl-now,.sl-wait,.sl-slot{position:relative}.sl-sweep{position:absolute;inset:0;pointer-events:none;z-index:50;background:linear-gradient(100deg,transparent 25%,rgba(255,255,255,.65) 50%,transparent 75%) 0 0/250% 100%;animation:sl-sweep 1.5s linear infinite}
@keyframes sl-sweep{from{background-position:120% 0}to{background-position:-120% 0}}.sl-slot{min-height:480px;display:grid;place-items:center;background:#e9edf7;color:#5d6382;font:600 30px/1.3 system-ui,sans-serif}
.sl-cut{overflow:hidden!important;transition:max-height .8s ease,opacity .5s ease;opacity:0!important}.sl-hl{animation:sl-hl 2.2s ease 1}
@keyframes sl-hl{0%,45%{background:rgba(255,214,90,.9);box-shadow:0 0 0 8px rgba(255,214,90,.9)}100%{background:transparent;box-shadow:0 0 0 0 transparent}}`;
  // the entries of a plan written so far (each complete), and the one being written (its section, once it is there)
  function pvPlanParse(str) { const t = String(str || ''); const start = t.indexOf('['); const done = []; if (start < 0) return { done, cur: null };
    let depth = 0, inStr = false, bs = false, from = -1;
    for (let i = start + 1; i < t.length; i += 1) { const c = t[i]; if (inStr) { if (bs) bs = false; else if (c === '\\') bs = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{' || c === '[') { if (!depth && c === '{') from = i; depth += 1; }
      else if (c === '}' || c === ']') { if (!depth) break; depth -= 1; if (!depth && from >= 0) { try { done.push(JSON.parse(t.slice(from, i + 1))); } catch {} from = -1; } } }
    const m = from >= 0 ? /"from"\s*:\s*(\d+)/.exec(t.slice(from)) : null; return { done, cur: m ? Number(m[1]) : null }; }
  const pvText = (h) => (new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
  const pvSweep = (node, on = true) => { const had = [...node.children].find((c) => c.classList?.contains('sl-sweep')); if (on && !had) { const d = node.ownerDocument.createElement('div'); d.className = 'sl-sweep'; node.append(d); } if (!on) had?.remove(); };
  const pvHl = (node) => { if (!node) return; node.classList.remove('sl-hl'); void node.offsetWidth; node.classList.add('sl-hl'); setTimeout(() => node.classList.remove('sl-hl'), 2400); };
  // one replacement of the plan, on the drawn page: a picture swapped, or the words found in one text of the section; false when not found
  function pvEdit(doc, node, ed) { const find = String(ed?.find || ''), rep = String(ed?.replace || ''); const media = /media_[0-9a-f]+\.[a-z0-9]+/i;
    const mf = media.exec(find)?.[0], mr = media.exec(rep)?.[0]; if (mf && mr) { const img = [...node.querySelectorAll('img')].find((i) => (i.getAttribute('src') || '').includes(mf)); if (!img) return false;
      img.closest('picture')?.querySelectorAll('source').forEach((x) => x.remove()); img.removeAttribute('srcset'); img.src = new URL(`/${mr}`, doc.baseURI).href; pvHl(img); return true; }
    const f = pvText(find), r = pvText(rep); if (!f) return true; const w = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let tn = w.nextNode(); tn; tn = w.nextNode()) { const v = tn.nodeValue; for (const ff of [f, f.replace(/'/g, '’'), f.replace(/’/g, "'")]) { const i = v.indexOf(ff); if (i < 0) continue;
      tn.nodeValue = `${v.slice(0, i)}${r}${v.slice(i + ff.length)}`; const href = /href="([^"]+)"/.exec(rep)?.[1]; const a = tn.parentElement?.closest('a'); if (href && a) a.setAttribute('href', href); pvHl(tn.parentElement); return true; } }
    return false; }
  const pvSecName = (node, i) => { const h = node.querySelector('h1, h2, h3, h4'); const t = (h?.textContent || '').trim(); const blk = node.querySelector('[data-block-name]')?.dataset.blockName; return t ? `“${t.length > 40 ? `${t.slice(0, 39)}…` : t}”` : blk ? `the ${blk} section` : `section ${i + 1}`; };
  function pvBuildInit(el) { if (el._b) return el._b; const fr = el.querySelector('iframe'); let doc = null; try { doc = fr?.contentDocument; } catch {} const main = doc?.querySelector('main'); const secs = main ? [...main.children].filter((x) => x.classList.contains('section')) : []; if (!secs.length) return null;
    if (!doc.getElementById('sl-pv-build')) { const st = doc.createElement('style'); st.id = 'sl-pv-build'; st.textContent = PV_BUILD_CSS; doc.head.append(st); }
    el._b = { doc, main, secs, n: 0, placed: [], top: -1, now: null, cut: false }; return el._b; }
  // the plan so far, applied to a building frame; final: the variant is made (what the plan leaves out folds away)
  const pvEmpty = (nd) => !nd.textContent.trim() && !nd.querySelector('img, video, iframe, picture'); // a section the page's metadata leaves empty
  function pvBuild(el, plan, final = false) { if (plan != null) el._plan = plan; if (final) el._final = true; const b = pvBuildInit(el); if (!b) return; const slug = el._slug || ''; const { done, cur } = pvPlanParse(el._plan);
    for (let k = b.n; k < done.length; k += 1) { const e = done[k] || {}; let node = null, what = '';
      if (Number.isInteger(e.from) && b.secs[e.from] && !b.placed.includes(b.secs[e.from])) { node = b.secs[e.from]; const name = pvSecName(node, e.from); let missed = 0;
        for (const ed of [].concat(e.edits || [])) if (!pvEdit(b.doc, node, ed)) missed += 1;
        const rows = [].concat(e.rows || []); for (const r of rows) { const cls = String(r?.block || '').trim().split(/\s+/).filter(Boolean); const blk = cls.length ? node.querySelector(cls.map((c) => `.${CSS.escape(c)}`).join('')) : null; if (blk) { blk.classList.add('sl-wait'); pvSweep(blk); } }
        const looked = pvLook(b.doc, node, e); if (looked.length) pvDress(el);
        node.classList.add('sl-on'); if (missed) { node.classList.remove('sl-on'); pvSweep(node); } const up = e.from < b.top; b.top = Math.max(b.top, e.from);
        what = `${name} ${up ? 'moved up' : 'kept'}${(e.edits || []).length ? ', its words rewritten' : ''}${rows.length ? ', its items being replaced' : ''}${looked.length ? `, in its new look ${looked.join(', ')}` : ''}`; }
      else if (typeof e.page === 'string' || typeof e.html === 'string') { node = b.doc.createElement('div'); node.className = 'section sl-slot sl-on'; node.textContent = e.page ? `From ${e.page}` : 'A new block'; pvSweep(node); what = e.page ? `a section from ${e.page}` : `the new block ${pvBlocksIn(e.html).join(', ') || ''}`.trim();
        if (typeof e.html === 'string') { const slot = node; pvMadeSection(el, b, e.html).then((sec) => { if (!sec || !slot.isConnected) return; const k = b.placed.indexOf(slot); if (k >= 0) b.placed[k] = sec; slot.replaceWith(sec); pvHl(sec); setTimeout(() => el._measure?.(), 300); }).catch((x) => console.warn('[stardust live] new block in a frame', x)); } }
      b.n = k + 1; if (!node) continue; b.placed.push(node); if (!pvEmpty(node)) PV.say?.(`<b>${esc(slug)}</b>: ${esc(what)}`); }
    for (const nd of b.placed) b.main.append(nd); for (const nd of b.secs) if (!b.placed.includes(nd)) b.main.append(nd);
    // the section being written now: a moving light on it, while it is grey
    if (b.now && b.now !== b.secs[cur]) { b.now.classList.remove('sl-now'); if (!b.now.classList.contains('sl-wait') && b.now.classList.contains('sl-on')) pvSweep(b.now, false); }
    b.now = Number.isInteger(cur) && b.secs[cur] && !b.placed.includes(b.secs[cur]) ? b.secs[cur] : null; if (b.now) { b.now.classList.add('sl-now'); pvSweep(b.now); }
    for (const nd of b.placed) if (nd.classList.contains('sl-on') && !nd.querySelector(':scope > .sl-wait') && !nd.classList.contains('sl-slot')) pvSweep(nd, false);
    if (el._final && !b.cut) { b.cut = true; for (const nd of b.secs) if (!b.placed.includes(nd) && !pvEmpty(nd)) { PV.say?.(`<b>${esc(slug)}</b>: ${esc(pvSecName(nd, b.secs.indexOf(nd)))} cut`); pvSweep(nd, false); nd.style.maxHeight = `${nd.offsetHeight}px`; nd.classList.add('sl-cut'); requestAnimationFrame(() => { nd.style.maxHeight = '0px'; }); } }
    const hd = el.querySelector('.hd .st'); const pg = el.querySelector('.hd .pg b'); const n = b.placed.length; if (pg) pg.style.width = `${Math.min(100, Math.round((n / Math.max(n, b.secs.length)) * 100))}%`;
    if (hd && el.dataset.state === 'making') hd.textContent = `Building · ${n} section${n === 1 ? '' : 's'}`; setTimeout(() => el._measure?.(), 900); }
  // The looks and blocks a run made, drawn in the frames before any code is on the site (the frames are on the page's own address: same
  // origin): their CSS in the frame's page, after the site's own; a made block decorated by its module where the site's code could not load
  // it (as madeOnPage does on a page); a look's behaviour run once in the frame. The written variant keeps its address, so measuring it, the
  // phone view and the review see it as drawn. A set's pieces come with it (set.made); a run's as they stream (PV.made).
  // a written variant's pieces are its set's; a frame being built takes the run's as they come; the original page has none
  const pvMadeOf = (el) => { const it = el?._it; if (!it || it.original) return { looks: [], blocks: [] }; if (it.set) return it.set.made || { looks: [], blocks: [] };
    return { looks: [...(PV.made?.looks || new Map()).values()], blocks: [...(PV.made?.blocks || new Map()).values()] }; };
  const pvBlocksIn = (html) => [...String(html || '').matchAll(/<div class="([a-z0-9-]+)[^"]*"/g)].map((m) => m[1]).filter((n) => n !== 'section-metadata');
  const pvDoc = (el) => { const fr = el?.querySelector('iframe:last-of-type'); try { return fr?.contentDocument?.documentElement ? fr.contentDocument : null; } catch { return null; } };
  // a plan step's look on the section's block: its class added (the frame's CSS draws it); the looks put on, by name
  function pvLook(doc, node, e) { const out = []; for (const lk of [].concat(e.look || [], e.looks || [])) { const block = String(lk?.block || '').trim(), cls = String(lk?.class || '').trim(); if (!BLOCK_RE.test(block) || !BLOCK_RE.test(cls)) continue;
    const blk = [...node.querySelectorAll(`.${CSS.escape(block)}`)].find((x) => x.dataset.blockName === block || x.classList[0] === block); if (!blk) continue; blk.classList.add(cls); pvHl(blk); out.push(cls); } void doc; return out; }
  function pvDress(el) { const doc = pvDoc(el); if (doc) pvDressDoc(doc, pvMadeOf(el), () => setTimeout(() => el._measure?.(), 300)); }
  function pvDressDoc(doc, made, after = () => {}) { if (!doc?.head || (!made.looks.length && !made.blocks.length)) return;
    let st = doc.getElementById('sl-pv-made'); if (!st) { st = doc.createElement('style'); st.id = 'sl-pv-made'; } const css = [...made.blocks.map((x) => x.css || ''), ...made.looks.map((x) => x.css || '')].join('\n');
    if (st.textContent !== css) st.textContent = css; if (doc.head.lastElementChild !== st) doc.head.append(st); // after the site's stylesheets, as they load
    // a look's behaviour, once per frame's page (a classic script in the frame, finding its blocks there)
    for (const lk of made.looks) { if (!lk.js || !doc.querySelector(`.${CSS.escape(lk.block)}.${CSS.escape(lk.class)}`)) continue; const key = `${lk.block}.${lk.class}`; doc.__slLooks ||= new Set(); if (doc.__slLooks.has(key)) continue; doc.__slLooks.add(key);
      // (under the page's own policy: its nonce, and Trusted Types where it requires them)
      const sc = doc.createElement('script'); const nonce = doc.querySelector('script[nonce]')?.nonce || doc.querySelector('script[nonce]')?.getAttribute('nonce'); if (nonce) sc.nonce = nonce; const tp = pvPolicy(doc.defaultView);
      try { sc.textContent = tp ? tp.createScript(lk.js) : lk.js; doc.body.append(sc); } catch (e) { console.warn('[stardust live] a look\'s script', e); } }
    pvMadeBlocks(doc, made).then(after).catch((x) => console.warn('[stardust live] new block in a frame', x)); }
  // a made block in a frame's page: once the site's code is done with it (it has no code for it yet), decorated by its module
  async function pvMadeBlocks(doc, made) { for (const bk of made.blocks) { if (!BLOCK_RE.test(bk.name)) continue;
    const els = [...doc.querySelectorAll(`main [data-block-name="${bk.name}"]`)].filter((x) => !x.dataset.slMade); if (!els.length) continue;
    PV.hasCode ||= new Map(); if (!PV.hasCode.has(bk.name)) PV.hasCode.set(bk.name, fetch(`${window.hlx?.codeBasePath || ''}/blocks/${bk.name}/${bk.name}.js`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false));
    if (await PV.hasCode.get(bk.name)) continue; const mod = await cvMadeModule({ id: `pv:${bk.name}:${(bk.js || '').length}:${(bk.js || '').slice(-40)}`, block: { name: bk.name, js: bk.js } });
    for (const x of els) { for (let i = 0; i < 20 && x.dataset.blockStatus && x.dataset.blockStatus !== 'loaded'; i += 1) await pause(250); if (x.dataset.slMade) continue; x.dataset.slMade = '1';
      try { await mod.default?.(x); x.dataset.blockStatus = 'loaded'; delete x.dataset.failed; } catch (e) { x.dataset.failed = 'true'; console.warn('[stardust live] new block', e); } } } }
  // a section of a block made in the run, built in a building frame as the site builds its sections (its wrappers, its buttons), then decorated
  let pvAemP = null; const pvAem = () => (pvAemP ||= import(new URL(`${window.hlx?.codeBasePath || ''}/scripts/aem.js`, location.origin).href).catch(() => null));
  async function pvMadeSection(el, b, html) { const doc = b.doc; const aem = await pvAem(); const sec = doc.createElement('div'); sec.className = 'section'; const tmp = doc.createElement('div'); tmp.innerHTML = html; let dc = null;
    for (const n of [...tmp.childNodes]) { if (n.nodeType === 1 && n.localName === 'div' && n.classList.length) { const name = n.classList[0];
        if (name === 'section-metadata') { for (const row of n.children) { const k = (row.children[0]?.textContent || '').trim().toLowerCase(); const v = (row.children[1]?.textContent || '').trim(); if (k === 'style' && v) sec.classList.add(...v.split(',').map((x) => x.trim().toLowerCase().replace(/[^0-9a-z]+/g, '-')).filter(Boolean)); } continue; }
        dc = null; const w = doc.createElement('div'); w.className = `${name}-wrapper`; n.classList.add('block'); n.dataset.blockName = name; n.dataset.blockStatus = 'initialized'; w.append(n); sec.append(w); sec.classList.add(`${name}-container`); }
      else if (n.nodeType === 1 || n.textContent.trim()) { if (!dc) { dc = doc.createElement('div'); dc.className = 'default-content-wrapper'; sec.append(dc); } dc.append(n); } }
    try { aem?.decorateButtons?.(sec); aem?.decorateIcons?.(sec); } catch {} sec.dataset.sectionStatus = 'loaded'; sec.classList.add('sl-on');
    b.main.append(sec); sec.style.display = 'none'; pvDress(el); // its CSS in the frame, then its module, as on a written page
    const made = pvMadeOf(el); for (const bk of made.blocks) for (const x of sec.querySelectorAll(`[data-block-name="${bk.name}"]`)) { x.dataset.blockStatus = 'loaded'; }
    for (const bk of made.blocks) { const els = [...sec.querySelectorAll(`[data-block-name="${bk.name}"]`)]; if (!els.length) continue; const mod = await cvMadeModule({ id: `pv:${bk.name}:${(bk.js || '').length}:${(bk.js || '').slice(-40)}`, block: { name: bk.name, js: bk.js } });
      for (const x of els) { x.dataset.slMade = '1'; try { await mod.default?.(x); } catch (e) { x.dataset.failed = 'true'; console.warn('[stardust live] new block', e); } } }
    sec.style.display = ''; return sec; }
  // a frame's page swapped for another (the written variant, a revision): the new one loads under the old, then takes its place with one pulse
  // a variant's plan, drawn in the frame set for it: the frame planned under its name, else the first planned frame not yet taken
  function pvDraft(callId, slug, plan, final) { PV.drafts ||= new Map(); const P = PV.planned || []; // by its name first (a call's id can change while it is written)
    const pl = (slug && P.find((v) => v.slug === slug)) || (callId && PV.drafts.get(callId)) || P.find((v) => !v.callId); if (!pl) return; if (callId) { pl.callId ||= callId; PV.drafts.set(callId, pl); }
    if (final && slug) pl.slug = slug; const el = [...(PV.root?.querySelectorAll('.sl-pv-frame') || [])].find((x) => x.dataset.key === `plan:${pl.key || pl.slug}`); if (!el) return; if (slug) el._slug = slug; pvBuild(el, plan, final); }
  // the frames settled: no page still taking another's place
  const pvSettled = async () => { for (let i = 0; i < 40 && [...(PV.root?.querySelectorAll('.sl-pv-frame .box') || [])].some((bx) => bx.querySelectorAll('iframe').length > 1); i += 1) await pause(500); };
  const pvDressSoon = (el) => { if (el._it?.original) return; for (const ms of [0, 800, 2000, 4500]) setTimeout(() => pvDress(el), ms); };
  // A draft: the variant's document (variants/doc), drawn on the original page: once the site has decorated the page, its main is replaced by
  // the variant's sections and decorated again by the site's own code (imported in that page's own realm, so its blocks load there), then the
  // run's new looks and blocks are drawn on it as on a written page. Pictures named by the site's preview address are taken from the page's own.
  const pvDrafts = new Map(); const pvDraftDoc = (setId, slug) => { const k = `${setId}:${slug}:${PV.bust || 0}`; if (!pvDrafts.has(k)) pvDrafts.set(k, api('variants/doc', { setId, slug }).catch(() => null)); return pvDrafts.get(k); };
  // the site has decorated the page's sections (its first pass): the main can be replaced then; a section that never finishes loading (a
  // fragment the site fails to fetch) does not hold it up
  const pvReady = async (doc) => { for (let i = 0; i < 60; i += 1) { if (doc.querySelector('main > .section')) { await pause(400); return true; } await pause(250); } return false; };
  // The site's code, run on a draft's sections in the page's own realm, as the site runs it, under the page's own policy: no eval (a strict
  // Content Security Policy forbids it), a module script carrying the page's nonce (allowed by nonce-… and strict-dynamic) that imports the
  // site's modules there and hands them back, and Trusted Types where the page requires them. If the page refuses even that, the site's
  // modules run from this window on the frame's elements, and the blocks' stylesheets are copied into the frame.
  const pvTT = new WeakMap(); const pvPolicy = (win) => { if (pvTT.has(win)) return pvTT.get(win); let p = null;
    try { if (win.trustedTypes?.createPolicy) p = win.trustedTypes.createPolicy(`sl-draft-${Math.random().toString(36).slice(2, 8)}`, { createHTML: (x) => x, createScript: (x) => x, createScriptURL: (x) => x }); } catch { p = null; } pvTT.set(win, p); return p; };
  const pvHtml = (win, el, html) => { const p = pvPolicy(win); el.innerHTML = p ? p.createHTML(html) : html; };
  function pvImportIn(win, urls) { return new Promise((resolve, reject) => { const d = win.document; const id = `__slImport${Math.random().toString(36).slice(2, 10)}`; const p = pvPolicy(win);
    const t = setTimeout(() => { delete win[id]; reject(new Error('the page did not run the import')); }, 8000); win[id] = (mods) => { clearTimeout(t); delete win[id]; resolve(mods); };
    const sc = d.createElement('script'); sc.type = 'module'; const nonce = d.querySelector('script[nonce]')?.nonce || d.querySelector('script[nonce]')?.getAttribute('nonce'); if (nonce) sc.nonce = nonce;
    const code = `Promise.all(${JSON.stringify(urls)}.map((u) => import(u).catch(() => null))).then((m) => window[${JSON.stringify(id)}]?.(m));`;
    try { sc.textContent = p ? p.createScript(code) : code; d.head.append(sc); } catch (e) { clearTimeout(t); delete win[id]; reject(e); } }); }
  async function pvDecorate(win, main) { const tag = [...win.document.querySelectorAll('script[src]')].find((x) => /\/scripts\/scripts\.js(\?|$)/.test(x.src));
    const src = tag?.src || new URL('/scripts/scripts.js', win.location.origin).href; const urls = [src, new URL('aem.js', src).href, new URL('lib-franklin.js', src).href];
    let mods = null, here = false; if (win === window) mods = await Promise.all(urls.map((u) => import(u).catch(() => null)));
    else { mods = await pvImportIn(win, urls).catch(() => null); if (!mods || !mods.some(Boolean)) { here = true; mods = await Promise.all(urls.map((u) => import(u).catch(() => null))); } }
    const [site, a1, a2] = mods || []; const aem = [a1, a2].find((m) => m?.decorateBlock || m?.decorateBlocks); if (!aem) return false;
    if (typeof site?.decorateMain === 'function') { try { await site.decorateMain(main); } catch { aem.decorateSections?.(main); aem.decorateBlocks?.(main); } } else { aem.decorateButtons?.(main); aem.decorateIcons?.(main); aem.decorateSections?.(main); aem.decorateBlocks?.(main); }
    if (typeof aem.loadSections === 'function') await aem.loadSections(main); else { aem.updateSectionsStatus?.(main); for (const b of main.querySelectorAll('.block')) await aem.loadBlock(b); aem.updateSectionsStatus?.(main); }
    if (here) { const head = win.document.head; const base = window.hlx?.codeBasePath || ''; for (const n of new Set([...main.querySelectorAll('[data-block-name]')].map((b) => b.dataset.blockName))) { const href = new URL(`${base}/blocks/${n}/${n}.css`, win.location.origin).href;
      if (!head.querySelector(`link[href="${href}"]`)) { const l = win.document.createElement('link'); l.rel = 'stylesheet'; l.href = href; head.append(l); } } }
    return true; }
  // A draft is a document as DA keeps it; a page is what the delivery pipeline makes of one. Before the site's code decorates a draft it gets
  // the pipeline's shape: each picture a <picture> with its sizes (a block that builds from its pictures finds them), and each section's
  // settings (section-metadata) applied to the section (its style as classes, the rest as data-), not left as a block the site has not.
  // (each of the draft's sections numbered by its place in the document, data-sl-sec, for the gate to name it)
  function pvDelivered(main) { const d = main.ownerDocument; [...main.children].filter((x) => x.localName === 'div').forEach((x, i) => { x.dataset.slSec = String(i); }); const cls = (v) => String(v).toLowerCase().replace(/[^0-9a-z]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    for (const img of [...main.querySelectorAll('img')]) { if (img.closest('picture')) continue; const raw = img.getAttribute('src') || ''; const pic = d.createElement('picture');
      if (/^(\.?\/)?media_[0-9a-f]+\.(jpe?g|png|webp|gif)/i.test(raw)) { const path = raw.split('?')[0].replace(/^(\.?\/)?/, '/'); const ext = /\.png$/i.test(path) ? 'png' : 'jpg'; const at = (w, f) => `${path}?width=${w}&format=${f}&optimize=medium`;
        for (const [set, media, type] of [[at(2000, 'webply'), '(min-width: 600px)', 'image/webp'], [at(750, 'webply'), '', 'image/webp'], [at(2000, ext), '(min-width: 600px)', '']]) { const so = d.createElement('source'); if (type) so.type = type; so.srcset = set; if (media) so.media = media; pic.append(so); }
        img.setAttribute('src', at(750, ext)); }
      img.loading = img.loading || 'lazy'; img.replaceWith(pic); pic.append(img); }
    for (const sec of main.querySelectorAll(':scope > div')) for (const meta of [...sec.querySelectorAll(':scope > .section-metadata')]) {
      for (const row of meta.querySelectorAll(':scope > div')) { const [k, v] = [...row.children].map((x) => x.textContent.trim()); if (!k) continue;
        if (/^style$/i.test(k)) String(v || '').split(',').map(cls).filter(Boolean).forEach((c) => sec.classList.add(c)); else sec.dataset[cls(k).replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = v || ''; }
      meta.remove(); } }
  async function pvDrawDoc(doc, html) { const main = doc.querySelector('main'); const src = new DOMParser().parseFromString(html, 'text/html').querySelector('main'); if (!main || !src) return false;
    src.querySelectorAll('.metadata').forEach((m) => m.remove());
    src.querySelectorAll('img[src]').forEach((i) => i.setAttribute('src', i.getAttribute('src').replace(/^https:\/\/[a-z0-9-]+--[a-z0-9-]+--[a-z0-9-]+\.aem\.(page|live)(\/media_)/, '$2').replace(/^(\.\/)?(media_)/, '/$2'))); pvDelivered(src);
    pvHtml(doc.defaultView, main, src.innerHTML); return pvDecorate(doc.defaultView, main); }
  async function pvDrawDraft(el) { const it = el._it; const doc = pvDoc(el); if (!it?.draft || !doc) return; const d = await pvDraftDoc(it.set.id, it.v.slug); if (!d?.html || !el.isConnected) return;
    await pvReady(doc); if (doc !== pvDoc(el)) return; await pvDrawDoc(doc, d.html); pvDressSoon(el); el._measure?.(); }
  // Saving drafts to DA, on request: each draft's document written and previewed, never published (pages/write, the documents only); then a
  // written variant like any. Their code (new looks and blocks) is saved on its own (Save code, pages/code).
  async function pvSave(st, vs) { if (!st || !vs?.length) return; const say = PV.say || ((h) => toast(h.replace(/<[^>]+>/g, ''), 5000)); const drafts = vs.filter((v) => !v.url); if (!drafts.length) return;
    const base = drafts[0].path.replace(/\/variants\/.+$/, ''); const folder = /\/variants\/(set-[a-z0-9]+)\//.exec(drafts[0].path)?.[1] || null; say(`Saving ${drafts.length === 1 ? drafts[0].slug : `${drafts.length} variants`} to DA…`);
    const docs = (await Promise.all(drafts.map((v) => pvDraftDoc(st.id, v.slug)))).map((d, i) => (d?.html ? { path: drafts[i].path, html: d.html } : null)).filter(Boolean); if (!docs.length) return say('Their documents could not be read: nothing was saved.');
    const w = await api('pages/write', { path: base, set: folder, pages: docs, blocks: [], looks: [] }).catch((e) => ({ error: String(e?.message || e) })); if (w?.error) return say(`Not saved: ${esc(w.error)}`); for (const l of w.left || []) say(esc(l));
    const saved = Object.fromEntries(Object.entries(w.urls || {}).filter(([p]) => !(w.unpreviewed || []).includes(p))); const r = await api('variants/written', { setId: st.id, urls: saved }).catch(() => null); PV.sets = r?.sets || PV.sets; pvFrames();
    say(`Saved to DA and previewed, never published: ${Object.keys(saved).length} of ${docs.length}.`); track('variants', { saved: Object.keys(saved).length }); }
  async function pvSaveCode(st) { if (!st?.made || (!st.made.looks?.length && !st.made.blocks?.length)) return toast('These variants have no new looks or blocks to save.', 3500); const say = PV.say || ((h) => toast(h.replace(/<[^>]+>/g, ''), 6000));
    const p0 = st.variants[0].path; const base = p0.replace(/\/variants\/.+$/, ''); const folder = /\/variants\/(set-[a-z0-9]+)\//.exec(p0)?.[1] || null; say('Saving their code…'); await pvCode(st.id, base, folder, st.made, say); }
  function pvSwap(el, src, title) { const box = el.querySelector('.box'); const old = [...box.querySelectorAll('iframe')]; const nx = document.createElement('iframe'); nx.src = src; nx.title = title || '';
    nx.style.cssText = `width:${pvW()}px;height:${old[0]?.style.height || `${pvVh()}px`};opacity:0`; box.append(nx); pvLayout();
    nx.addEventListener('load', () => { pvMeasure(el, nx); if (el._it?.draft) pvDrawDraft(el).catch((e) => console.warn('[stardust live] draft', e)); else pvDressSoon(el); setTimeout(() => { old.forEach((f) => f.remove()); nx.style.opacity = '1'; delete el._b; el.classList.remove('building'); el.classList.add('fresh'); setTimeout(() => el.classList.remove('fresh'), 1500); }, 1400); }, { once: true }); }
  const pvMoment = (m) => (m ? `${m.kind === 'block' ? `new block ${m.name}` : `${m.name} look${m.block ? ` of ${m.block}` : ''}`}${m.what ? `: ${m.what}` : ''}` : '');
  const pvHead = (it) => (it.kind === 'plan' ? `<b title="${esc(it.v.slug)}">${esc(it.v.slug)}</b><span class="aud">${esc([it.v.for, it.v.moments?.[0] ? `✦ ${pvMoment(it.v.moments[0])}` : ''].filter(Boolean).join(' · '))}</span><span class="sp"></span><span class="st"></span><i class="pg"><b></b></i>`
    : `<b title="${esc(it.original ? 'Original' : it.v.slug)}">${esc(it.original ? 'Original' : it.v.slug)}</b>${it.draft ? '<span class="sl-pv-draft" title="Drawn by Stardust, not written to DA yet">draft</span>' : ''}<span class="aud">${esc(it.original ? 'as it is today' : `${it.set?.fromOthers ? `shared${it.set.sharedBy ? ` by ${it.set.sharedBy}` : ''} · ` : ''}${it.v.audience || it.v.intent || ''}`)}</span><span class="sp"></span>${it.original ? '' : '<button type="button" data-why>Why</button>'}${it.draft && !it.set?.fromOthers ? '<button type="button" data-save>Save to DA</button>' : ''}<a href="${esc(it.url)}" target="_blank" rel="noopener">Open ↗</a>`);
  function pvFrames() { const world = PV.root?.querySelector('.sl-pv-world'); if (!world) return; const all = pvAll(); const items = pvItems(); PV.items = items; const W = pvW(), vh = pvVh();
    PV.root.querySelector('.sl-pv-count').textContent = `${all.length - 1} variant${all.length === 2 ? '' : 's'}${PV.planned?.length ? ` · ${PV.planned.length} being made` : ''}`;
    { const mine = pvMine(); const sv = PV.root.querySelector('[data-pv=save]'); const drafts = (mine?.variants || []).filter((v) => v.draft).length; sv.hidden = !drafts || !!PV.running; sv.textContent = drafts > 1 ? `Save ${drafts} to DA` : 'Save to DA';
      const cd = PV.root.querySelector('[data-pv=code]'); cd.hidden = !mine || !!PV.running || !(mine.made?.looks?.length || mine.made?.blocks?.length); }
    { const mine = pvMine(); const sh = PV.root.querySelector('[data-pv=share]'); sh.hidden = !mine || !!PV.running; sh.textContent = mine?.shared ? 'Shared ✓' : 'Share'; sh.classList.toggle('on', !!mine?.shared); }
    { const runs = pvRuns().length; const e = PV.root.querySelector('[data-pv=earlier]'); e.hidden = runs < 2; e.classList.toggle('on', !!PV.earlier); e.textContent = PV.earlier ? `All ${runs} runs` : `Earlier runs (${runs - 1})`; PV.root.querySelector('[data-pv=over]').hidden = !runs; }
    const STATE = { made: 'made · being written', writing: 'being written and previewed' }; const byKey = (k) => [...world.children].find((x) => x.dataset.key === k);
    // a variant just written takes over the frame it was built in
    for (const it of items) if (it.kind === 'page' && !it.original && !byKey(it.key)) { const b = byKey(`plan:${it.v.slug}`) || [...world.children].find((x) => x.dataset.key?.startsWith('plan:') && x._slug === it.v.slug); if (b) b.dataset.key = it.key; }
    const keep = new Set(items.map((it) => it.key)); for (const el of [...world.children]) if (!keep.has(el.dataset.key)) el.remove();
    for (const it of items) { let el = byKey(it.key); const fresh = !el; if (fresh) { el = document.createElement('div'); el.dataset.key = it.key; world.append(el); }
      el._it = it;
      if (it.kind === 'plan') { const v = it.v; if (fresh) { el._slug = v.slug; el.className = 'sl-pv-frame building'; el.innerHTML = `<div class="hd">${pvHead(it)}</div><div class="box"><iframe src="${esc(pvAll()[0].url)}" title="${esc(v.title || v.slug)}" style="width:${W}px;height:${vh}px"></iframe></div>`;
          el.querySelector('iframe').addEventListener('load', () => { pvMeasure(el); setTimeout(() => pvBuild(el), 600); }, { once: true }); }
        el.dataset.state = v.state; const st = el.querySelector('.hd .st'); if (st && (v.state !== 'making' || !el._b)) st.textContent = v.state === 'making' ? 'Building' : STATE[v.state] || ''; continue; }
      const id = pvSrc(it); el.classList.toggle('sel', PV.sel === it.key); if (el.dataset.id === id) continue;
      if (!fresh && el.querySelector('iframe')) { el.dataset.id = id; el.querySelector('.hd').innerHTML = pvHead(it); delete el.dataset.state; pvSwap(el, pvSrc(it), it.title); }
      else { el.className = `sl-pv-frame${PV.sel === it.key ? ' sel' : ''}`; el.dataset.id = id; delete PV.h[it.key]; el.innerHTML = `<div class="hd">${pvHead(it)}</div><div class="box"><iframe src="${esc(pvSrc(it))}" title="${esc(it.title)}" style="width:${W}px;height:${vh}px"></iframe></div>`;
        el.querySelector('iframe').addEventListener('load', () => { pvMeasure(el); if (el._it?.draft) pvDrawDraft(el).catch((e) => console.warn('[stardust live] draft', e)); else pvDressSoon(el); }, { once: true }); }
      el.querySelector('.box').onclick = () => { PV.sel = el._it.key; world.querySelectorAll('.sl-pv-frame').forEach((x) => x.classList.toggle('sel', x === el)); PV.root.querySelector('[data-pv=open]').disabled = false; };
      el.querySelector('[data-why]')?.addEventListener('click', () => pvWhy(el._it.v)); el.querySelector('[data-save]')?.addEventListener('click', () => pvSave(el._it.set, [el._it.v])); }
    pvLayout(); }
  // Desktop ↔ Phone at once: every frame keeps its page and takes the device's width (the page lays itself out for it, as a window resized
  // would), then is measured again; a page this canvas cannot measure (another address) shows the device's first screen
  function pvDevice() { for (const el of PV.root?.querySelectorAll('.sl-pv-frame') || []) { if (el._fit) el._fit(); else el.querySelectorAll('iframe').forEach((f) => { f.style.width = `${pvW()}px`; f.style.height = `${pvVh()}px`; }); } pvLayout(); }
  // where each frame goes at the zoom: side by side, its header unscaled above it, the page scaled inside its box
  function pvLayout() { const world = PV.root?.querySelector('.sl-pv-world'); if (!world || !PV.items) return; const z = pvZoom(), W = pvW(), vh = pvVh();
    const tallest = Math.max(vh, ...Object.values(PV.h || {})); let x = PV_PAD, maxH = 0;
    // (a narrow frame's head keeps its name and actions: narrow drops its audience, tiny its draft mark and Save to DA, which the bar has)
    for (const it of PV.items) { const el = [...world.children].find((c) => c.dataset.key === it.key); if (!el) continue; const h = it.kind === 'plan' ? (PV.h[it.key] || PV.h.original || tallest) : el.dataset.top ? vh : (PV.h[it.key] || vh);
      el.style.left = `${x}px`; el.style.top = `${PV_PAD}px`; el.style.width = `${Math.round(W * z)}px`; el.classList.toggle('narrow', W * z < 480); el.classList.toggle('tiny', W * z < 320); const box = el.querySelector('.box'); box.style.width = `${Math.round(W * z)}px`; box.style.height = `${Math.round(h * z)}px`;
      el.querySelectorAll('iframe').forEach((fr) => { fr.style.transform = `scale(${z})`; }); x += W * z + PV_GAP; maxH = Math.max(maxH, h * z); }
    world.style.width = `${Math.round(x - PV_GAP + PV_PAD)}px`; world.style.height = `${Math.round(PV_PAD * 2 + PV_HD + maxH)}px`;
    const zv = PV.root.querySelector('.sl-pv-zoom input'); if (zv && document.activeElement !== zv) zv.value = `${Math.round(z * 100)}%`;
    PV.root.querySelector('[data-zoom=fit]')?.classList.toggle('on', !!PV.fit); PV.root.querySelector('[data-zoom=real]')?.classList.toggle('on', !PV.fit && PV.zoom === 1); }
  window.__slPieceFindings = (made) => pvPieces(document, made || PV.explain?.made || { looks: [], blocks: [] }).flatMap((pc) => pvPieceFindings(pc, 'this page', innerWidth < 700 ? 'phone' : 'desktop')); // for tests
  window.__slVariantsWritten = async (setId, urls, branch) => { const r = await api('variants/written', { setId, urls, branch }).catch(() => null); PV.sets = r?.sets || PV.sets; pvFrames(); return PV.sets.length; }; // for tests
  // the explain card (C8): what a variant is for, who it is for, the facts it rests on with their numbers, the rules it bends
  function pvWhy(v) { if (!v) return; document.querySelector('.sl-pv-why')?.remove(); const d = document.createElement('div'); d.className = 'sl-pv-why'; d.dataset.slChrome = ''; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Why this variant');
    const lines = String(v.signals || '').split(/\n+/).map((x) => x.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
    d.innerHTML = `<button aria-label="Close">×</button><h3>${esc(v.title || v.slug)}</h3><p>${esc(v.intent || '')}</p>${v.audience ? `<h4>For</h4><p>${esc(v.audience)}</p>` : ''}${lines.length ? `<h4>What the data says</h4><ul>${lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${v.bends ? `<h4>Rules it bends</h4><p>${esc(v.bends)}</p>` : ''}${v.looks?.length ? `<h4>New looks for it</h4><p>${esc(v.looks.map((x) => `${x.class} (${x.block})`).join(', '))}</p>` : ''}${v.blocks?.length ? `<h4>Blocks made for it</h4><p>${esc(v.blocks.join(', '))}</p>` : ''}${v.page ? `<h4>A variant of</h4><p><a href="${esc(v.page)}">${esc(new URL(v.page).pathname)}</a></p>` : ''}`;
    d.querySelector('button').onclick = () => d.remove(); document.body.append(d); track('variants', { why: true }); }
  // the data view, then the request: the default follow-up, the creator's context, how many
  async function pvData() { const el = PV.root?.querySelector('.sl-pv-data'); if (!el) return; let data = null, failed = null;
    // the site's skills run by the extension (its sandbox, apart from this page; the usage data key stays in the extension): the audiences an
    // audiences skill sizes, an evidence skill's findings, kept as the page's; without the extension, or when it cannot, the server's data view
    const ev = BR ? await extOp('evidence', {}, (p) => { if (p?.text && PV.on) el.innerHTML = `<p class="muted">${esc(p.text)}</p>`; }) : null; if (forwardedOut || !PV.on) return;
    for (const x of ev?.evidence || []) if (x.findings?.length) api('findings/keep', { from: 'skill', skill: x.skill.id, findings: x.findings }).catch(() => {});
    if (ev?.nokey && !ev.error) { el.innerHTML = ''; PV.failed = { code: 'nokey', domain: ev.domain }; PV.asking = true; pvAsk(null, PV.failed); return; }
    const sk = ev?.audiences?.skill; const r = ev?.audiences;
    if (r?.data) { await api('variants/audiences', { data: r.data }).catch(() => {}); PV.failed = null; PV.asking = true; PV.data = r.data; pvAudiencesView(r.data, el, sk); pvAsk(r.data); return; }
    if (r?.error) el.innerHTML = `<p class="muted">${esc(sk.label)} could not read this page's traffic (${esc(r.error.slice(0, 160))}): the usage data instead.</p>`;
    await stream('variants/data', { blocks: pvOrder() }, (ev) => { if (ev.type === 'progress') el.innerHTML = `<p class="muted">Reading this page's usage data… ${ev.done || 0}/${ev.total || '?'}</p>`; else if (ev.type === 'data') data = ev.data; else if (ev.type === 'error') failed = ev; });
    if (forwardedOut || !PV.on) return; PV.failed = failed; PV.asking = true; if (!data) { el.innerHTML = ''; pvAsk(null, failed); return; }
    PV.data = data; const f = data.facts; el.innerHTML = `<details class="sl-pv-usage"><summary>What visitors do here <span class="muted">${esc(`${f.views.toLocaleString()} views${f.days ? ` in ${f.days} days` : ''}`)}</span></summary>
      <p>${esc(`${pvPct(f.bounce)} of visits leave without a click`)}${data.source?.mapped ? ` <span class="muted">(read on ${esc(data.source.domain)}${esc(data.source.path)})</span>` : ''}.</p>
      <h3>The flow</h3>${pvSankey(data.flow)}<h3>Its blocks</h3><table class="sl-pv-blocks"><tbody>${data.sections.map((x) => `<tr><td>${esc(x.block)}</td>${data.sections.some((y) => y.saw) ? `<td><i style="width:${Math.round(x.saw * 90)}px"></i> ${pvPct(x.saw)} saw</td>` : ''}<td><i class="c" style="width:${Math.round(x.clicked * 90)}px"></i> ${pvPct(x.clicked)} clicked</td></tr>`).join('')}</tbody></table></details>`;
    pvAsk(data); }
  // a click as a brief can use it: named by its words, its label or the page it leads to; consent, cookie and dialog clicks, undefined,
  // a picture's path and generated class names left out
  const pvClickOk = (l) => { const s = String(l || '').trim(); return !!s && !/^(undefined|null)$/i.test(s) && !PV_BARE.test(s) && !/consent|cookie|onetrust|accept\s*all|#ens|gdpr|privacy-?banner|\bclose\b|dismiss|modal|dialog/i.test(s)
    && !/\.(png|jpe?g|svg|gif|webp|ico)(\?|$)/i.test(s) && !/\.(sc|css|jsx|emotion)-[a-z0-9]+|[#.][a-z]*-?[0-9a-f]{6,}\b/.test(s); };
  // a selector of tag names only ("button", "nav button") names nothing a person would recognise
  const PV_BARE = /^(a|button|nav|header|footer|main|div|span|li|ul|ol|section|article|aside|img|picture|svg|p|h[1-6]|form|input|label|select)(\s+(a|button|nav|header|footer|main|div|span|li|ul|ol|section|article|aside|img|picture|svg|p|h[1-6]|form|input|label|select))*$/i;
  function pvAudiencesView(data, el, sk) { const f = data.facts;
    el.innerHTML = `<details class="sl-pv-usage" open><summary>Who visits <span class="muted">${esc(`${(f.views || 0).toLocaleString()} views in ${f.days || 30} day${f.days === 1 ? '' : 's'}`)}</span></summary>
      <p class="muted">${esc(`${f.sampled} sampled visits of ${data.source.domain}${data.source.path}, sized by ${sk.label}`)}${f.didNothing != null ? `; ${pvPct(f.didNothing)} did nothing on the page` : ''}.</p>
      ${data.flow.links.length ? `<h3>The flow</h3>${pvSankey(data.flow)}` : ''}<h3>Its audiences</h3><table class="sl-pv-blocks"><tbody>${data.audiences.map((a) => `<tr><td>${esc(a.label)}${a.lowSample ? ' <span class="muted">(few)</span>' : ''}</td><td><i style="width:${Math.round(a.share * 90)}px"></i> ${pvPct(a.share)}</td><td>${a.didNothing != null ? `${pvPct(a.didNothing)} did nothing` : ''}</td></tr>`).join('')}</tbody></table></details>`; }
  // each of the page's blocks as the site draws it (its first instance: markup trimmed, the CSS rules naming it): a look made for a variant is
  // written against what the site's code makes of the block, not its authored rows
  const pvRendered = () => { const out = []; const seen = new Set();
    for (const el of document.querySelectorAll('main [data-block-name]')) { const n = el.dataset.blockName; if (seen.has(n) || !BLOCK_RE.test(n) || el.closest('[data-sl-chrome]')) continue; seen.add(n); // (the canvas's own, not the page's body, which carries .sl-pv while it is open)
      const c = el.cloneNode(true); c.querySelectorAll('svg, script, style, source, noscript, iframe, video').forEach((x) => x.replaceWith(document.createComment(x.localName)));
      const html = c.outerHTML.replace(/\s(srcset|sizes|style|loading|decoding|fetchpriority|data-(?!block-name)[a-z-]+)="[^"]*"/g, '').replace(/<!--([a-z]+)-->/g, '<$1/>').replace(/>\s+</g, '><').replace(/>([^<]{80})[^<]+</g, '>$1…<');
      out.push({ block: n, classes: [...el.classList].filter((x) => x !== n && x !== 'block'), html: html.slice(0, 9000), css: String(cssOfBlock(n) || '').slice(0, 7000) }); if (out.length >= 24) break; }
    return out; };
  window.__slPvRendered = pvRendered; window.__slPvGateFound = (a) => [...pvGateFound(a)].map(([k, f]) => `${k} | ${f.text}`); window.__slPieceFindings2 = (el, dev) => pvPieceFindings({ el, what: 'x' }, 'x', dev || 'desktop', true); window.__slPvPicsSettled = async (m) => { await pvPicturesSettled(m); return Promise.all([...m.querySelectorAll('img')].map(async (im) => (im.naturalWidth ? 'loaded' : im.complete ? ((await pvPicBroken(im)) ? 'broken' : 'timing') : 'waiting'))); }; window.__slPvOrder = () => pvOrder(); window.__slPvDelivered = (m) => pvDelivered(m); window.__slPvCovered = (a) => pvCovered(a, 'x'); window.__slPvSankey = (f) => pvSankey(f); window.__slPvClickOk = (l) => pvClickOk(l); window.__slPvBrief = (d) => { pvAsk(d); return PV.root?.querySelector('.sl-pv-form .know')?.value ?? null; }; // for tests
  const pvSiteName = (d) => { const m = /^[a-z0-9-]+--([a-z0-9-]+)--([a-z0-9-]+)\.aem\.(page|live)$/i.exec(d || ''); return m ? m[1] : d; };
  function pvAsk(data, failed = null) { const side = PV.root?.querySelector('.sl-pv-side'); if (!side) return; const w = document.createElement('div'); w.className = 'sl-pv-form';
    // what the creator knows, in their own words and files: Stardust finds the audiences in it (with usage data, its groups are there to start from)
    const worth = (data?.audiences || []).filter((a) => a.id !== 'none' && !a.lowSample && a.share >= 0.03).slice(0, 6);
    const line = (a, few) => { const clicks = (a.topClicks || []).filter((c) => pvClickOk(c.label)).slice(0, 3); return `- ${a.label}${few && a.lowSample ? ' (few)' : ''}: ${pvPct(a.share)} of views${a.didNothing != null ? `; ${pvPct(a.didNothing)} did nothing` : ''}${clicks.length ? `; top clicks: ${clicks.map((c) => `${c.label} (${pvPct(c.share)})`).join(', ')}` : ''}${a.goal ? `; goal: ${a.goal}` : ''}${a.experience ? `; for: ${a.experience}` : ''}.`; };
    // no audience large and certain enough: said, with the few there are as a start, marked as few
    const few = !worth.length ? (data?.audiences || []).filter((a) => a.id !== 'none' && a.share > 0).slice(0, 6) : [];
    const fromData = worth.length ? `From this page's real traffic (${data.source.domain}${data.source.path}, ${data.facts.sampled} sampled visits in ${data.facts.days || 30} day${data.facts.days === 1 ? '' : 's'}, sized by ${data.skill?.id || 'an audiences skill'}):\n${worth.map((a) => line(a)).join('\n')}`
      : data?.audiences?.length ? `Too few visits to size audiences here (${data.facts.sampled} sampled in ${data.facts.days || 30} days): describe them${few.length ? ', or use the cohorts below as a start' : ''}.${few.length ? `\n${few.map((a) => line(a, true)).join('\n')}` : ''}`
      : data?.groups?.length ? `From this page's usage data:\n${data.groups.slice(0, 6).map((g) => `- ${g.label}: ${pvPct(g.share)} of visits; ${pvPct(g.bounce)} leave without a click${g.topBlock ? `; most clicks in ${g.topBlock}` : ''}.`).join('\n')}` : '';
    const T = { id: `pv_${Date.now()}` };
    w.innerHTML = `<div class="sl-pv-card" hidden></div><div class="sl-pv-ask"><h2>Who are the variants for?</h2>
      <p class="muted">Describe your audiences in your own words, or paste or attach what you have: a list, a table, a report, a brief. Stardust finds the audiences in it and makes a variant for each, citing only what you give.</p>
      <div class="sl-pv-know"><textarea class="know" aria-label="What you know about the audiences" placeholder="e.g. Existing members: about a fifth of visits, mostly on phones, looking for My Membership and member benefits. Retirement planners, 55 to 67: read about annuities; 1 in 5 asks for a representative.">${esc(fromData)}</textarea>
        <div class="sl-pv-files"></div><div class="sl-pv-row"><button type="button" class="attach">Attach files</button><span class="muted hint">text, CSV, PDF or images · or drop them here</span></div><input type="file" multiple hidden></div>
      <details class="sl-pv-more"><summary>Anything to keep or avoid?</summary><textarea class="keep" aria-label="Anything to keep or avoid" placeholder="A campaign to feature, a message to keep, something that must not change"></textarea></details>
      <details class="sl-pv-more"><summary>Options</summary><label class="sl-pv-row muted">How many <select class="count" aria-label="How many variants"><option value="">One per audience</option>${[1, 2, 3, 4, 5, 6].map((k) => `<option value="${k}">${k}</option>`).join('')}</select></label>
        <p class="muted">The brief, what Stardust is asked word for word:</p><textarea class="brief" aria-label="The brief"></textarea></details>
      <button type="button" class="go">Make the variants</button>${data ? '' : `<p class="sl-pv-connect"><button type="button" class="link">Connect usage data</button> <span class="muted">to start from what visitors actually do</span></p>`}</div><ul class="sl-pv-log"></ul>`;
    side.prepend(w); const know = w.querySelector('.know'), go = w.querySelector('.go'), brief = w.querySelector('.brief'), keep = w.querySelector('.keep'), sel = w.querySelector('.count'), card = w.querySelector('.sl-pv-card'), ask = w.querySelector('.sl-pv-ask'), log = w.querySelector('.sl-pv-log');
    const filesEl = w.querySelector('.sl-pv-files'), pick = w.querySelector('input[type=file]'); w.addEventListener('keydown', (e) => e.stopPropagation()); let edited = false;
    const attached = () => (S.attach[T.id] || []).map((id) => S.files?.[id]).filter(Boolean); const count = () => Number(sel.value) || 0;
    const autoBrief = () => { const k = count(); return k ? `Make ${k} variant${k === 1 ? '' : 's'} of this page for the audiences in what I know, keeping the page's content and voice.` : 'Make a variant of this page for each audience in what I know, keeping the page\'s content and voice.'; };
    const sync = () => { const ok = !!know.value.trim() || attached().length > 0; go.disabled = !ok; go.textContent = ok ? (count() ? `Make ${count()} variant${count() === 1 ? '' : 's'}` : 'Make the variants') : 'Say who they are for to start'; if (!edited) brief.value = autoBrief(); };
    const drawFiles = () => { filesEl.innerHTML = attached().map((f) => `<span class="${f.pending ? 'pending' : ''}" data-id="${esc(f.id)}">${esc(f.label)}${fileAsChip(f.id, 'variants')}<button type="button" aria-label="Remove ${esc(f.label)}">×</button></span>`).join('');
      filesEl.querySelectorAll('span').forEach((x) => { x.querySelector('button[aria-label]').onclick = () => { S.attach[T.id] = (S.attach[T.id] || []).filter((id) => id !== x.dataset.id); drawFiles(); }; }); fileAsBind(filesEl, 'variants', drawFiles); sync(); readEvidence(); };
    // the evidence files read into findings before the run, about a dozen ticked to go with it (decided 3); a run started before they are
    // read goes as it is (the agent reads the files during the run)
    const found = document.createElement('div'); found.className = 'sl-pv-found'; let evKey = '', evPicked = new Set();
    const readEvidence = async () => { if (!found.isConnected) filesEl.after(found); const ids = attached().some((f) => f.pending) ? null : attached().filter((f) => fileAs(f.id, 'variants') === 'evidence').map((f) => f.id); if (!ids) return;
      const k = ids.join(','); if (k === evKey) return; evKey = k; evPicked = new Set(); found.innerHTML = ids.length ? '<p class="muted">Reading what the files say…</p>' : ''; if (!ids.length) return;
      const r = await api('findings/attachments', { refs: ids, refsAs: refsAsOf(ids, 'variants') }).catch((e) => ({ error: String(e?.message || e) })); if (k !== evKey || forwardedOut || !PV.on) return;
      if (!r?.findings?.length) { found.innerHTML = r?.error ? `<p class="muted">${esc(String(r.error).slice(0, 140))}: Stardust reads the files during the run.</p>` : ''; return; }
      evPicked = new Set(r.picked || []); found.innerHTML = `<p class="muted">What the files say (the ticked ones go with the run):</p>${r.findings.map((f) => `<label><input type="checkbox" data-f="${esc(f.id)}"${evPicked.has(f.id) ? ' checked' : ''}> ${esc(f.says)}${f.quote ? ` <span class="muted">${esc(f.quote)}</span>` : ''}</label>`).join('')}`;
      found.querySelectorAll('input').forEach((i) => { i.onchange = () => { if (i.checked) evPicked.add(i.dataset.f); else evPicked.delete(i.dataset.f); }; }); };
    const addFiles = (list) => { if (list.length) attachFiles(T, list, 20, drawFiles); };
    w.querySelector('.attach').onclick = () => pick.click(); pick.onchange = () => { addFiles([...pick.files]); pick.value = ''; };
    const zone = w.querySelector('.sl-pv-know'); zone.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); zone.classList.add('drop'); } }); zone.addEventListener('dragleave', () => zone.classList.remove('drop'));
    zone.addEventListener('drop', (e) => { zone.classList.remove('drop'); const fl = [...(e.dataTransfer?.files || [])]; if (!fl.length) return; e.preventDefault(); addFiles(fl); });
    know.addEventListener('paste', (e) => { const fl = [...(e.clipboardData?.files || [])]; if (fl.length) { e.preventDefault(); addFiles(fl); } });
    know.oninput = sync; sel.onchange = sync; brief.oninput = () => { edited = brief.value.trim() !== autoBrief(); };
    w.querySelector('.sl-pv-connect .link')?.addEventListener('click', (e) => { const p = e.target.closest('p'); p.innerHTML = `<span class="muted">Usage data for ${esc(pvSiteName(failed?.domain))}: its key</span><span class="sl-pv-row"><input type="password" autocomplete="off" aria-label="Usage data key"><button type="button">Connect</button></span>`;
      const inp = p.querySelector('input'); inp.focus(); p.querySelector('button').onclick = async () => { const r = await api('optel/key', { domain: failed?.domain, key: inp.value.trim() }).catch((x) => ({ error: String(x) })); if (r?.error) return toast(r.error, 5000); w.remove(); pvData(); }; });
    drawFiles();
    const say = (h) => { log.insertAdjacentHTML('beforeend', `<li>${h}</li>`); }; PV.say = say; new MutationObserver(() => { side.scrollTop = side.scrollHeight; }).observe(log, { childList: true, subtree: true, characterData: true }); // the latest line stays in sight
    // while a run goes and after it: the request as a card above the chat; "Edit and run again" opens the form again
    const folded = (on, running = false) => { ask.hidden = on; card.hidden = !on; if (!on) return; const plan = (PV.planned?.length ? PV.planned : PV.asked || []).map((v) => v.title || v.slug); const k = plan.length || count();
      const said = know.value.trim().replace(/\s+/g, ' '); const files = attached().map((f) => f.label);
      const withM = (PV.planned?.length ? PV.planned : PV.asked || []).filter((v) => v.moments?.length);
      card.innerHTML = `<b>${k ? `${k} variant${k === 1 ? '' : 's'}` : 'Variants'}</b><span>${esc(plan.length ? plan.join(' · ') : `${said.length > 140 ? `${said.slice(0, 139)}…` : said}${files.length ? `${said ? ' · ' : ''}${files.join(', ')}` : ''}`)}</span>${withM.length ? `<ul class="sl-pv-moments">${withM.map((v) => `<li><b>${esc(v.title || v.slug)}</b>${v.moments.map((m) => `<span>✦ ${esc(pvMoment(m))}${m.why ? ` <i>${esc(m.why)}</i>` : ''}</span>`).join('')}</li>`).join('')}</ul>` : ''}<button type="button"${running ? ' disabled' : ''}>Edit and run again</button>`; card.querySelector('button').onclick = () => folded(false); };
    PV.fold = folded; const idle = () => { PV.running = false; sync(); folded(true, false); pvFrames(); }; // the bar again (Share shows once a run is over)
    go.onclick = async () => { if (go.disabled) return; if (attached().some((f) => f.pending)) { toast('The files are still being read.', 3000); return; } go.disabled = true; PV.running = true; PV.planned = []; PV.asked = []; folded(true, true); log.innerHTML = ''; const made = [...new Map((S.site || []).filter((c) => c.block?.name && c.shown !== false).map((c) => [c.block.name, { name: c.block.name, title: c.block.title || '', sample: c.block.sample || '' }])).values()].slice(-12);
      const entries = []; let set = null, failed = '';
      const pageMeta = Object.fromEntries([...document.head.querySelectorAll('meta[name]')].map((m) => [m.name.toLowerCase(), m.content || '']).filter(([k, v]) => v && /^[a-z][a-z0-9-]*$/.test(k))); // the server keeps how the site draws the page
      const t0 = Date.now(); const first = log.firstElementChild; const tick = setInterval(() => { if (!PV.on) return clearInterval(tick); const li = log.querySelector('li.tick') || (() => { const x = document.createElement('li'); x.className = 'tick'; log.prepend(x); return x; })(); li.textContent = `${Math.round((Date.now() - t0) / 1000)} s`; }, 1000); void first;
      const outline = pvOutline(); const pictures = await pvSeeOriginal(say).catch(() => []);
      await Promise.race([Promise.all([PV.siteRead, PV.friction, designReady()]), pause(20000)]); const plain = (await pvGet(pvPlain(location.pathname))) || ''; // the page's own content, as this browser reads it
      PV.planned = []; PV.made = { looks: new Map(), blocks: new Map() }; await stream('variants/make', { followUp: (brief.value.trim() || autoBrief()), context: [know.value.trim(), keep.value.trim() ? `Keep or avoid: ${keep.value.trim()}` : ''].filter(Boolean).join('\n\n'), refs: S.attach[T.id] || [], refsAs: refsAsOf(S.attach[T.id], 'variants'), findings: [...evPicked], ...(count() ? { n: count() } : {}), blocks: cvSiteBlocks(), made, pageMeta, rendered: pvRendered(), outline, pictures, ...(plain ? { plain } : {}) }, (ev) => { if (ev.type === 'thread') { S.threads.push({ ...ev.thread }); say('Reading the page, the site and its design system…'); }
        else if (ev.type === 'draft' && ev.tool === 'make_variant') pvDraft(ev.callId, ev.slug, ev.sections, false);
        else if (ev.type === 'result' && ev.entry.plans) { PV.planned = ev.entry.plans.items.map((v) => ({ ...v, key: v.slug, state: 'making' })); PV.asked = PV.planned.map((v) => ({ ...v })); say(`Planned: ${esc(ev.entry.plans.items.map((v) => v.title || v.slug).join(' · '))}`);
          for (const v of ev.entry.plans.items) for (const m of v.moments || []) say(`<b>${esc(v.slug)}</b> ✦ ${esc(pvMoment(m))}${m.why ? ` <span class="muted">${esc(m.why)}</span>` : ''}`); pvFrames(); PV.fold?.(true, true); }
        else if (ev.type === 'result' && ev.entry.proposal?.reach?.look?.class && ev.entry.proposal.reach.block) { const pr = ev.entry.proposal; entries.push(ev.entry);
          PV.made.looks.set(`${pr.reach.block} ${pr.reach.look.class}`, { block: pr.reach.block, class: pr.reach.look.class, note: pr.reach.look.note || pr.note || '', css: (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n'), js: (pr.ops || []).filter((o) => o.op === 'script').map((o) => o.js).join('\n') });
          say(`New look <b>${esc(pr.reach.look.class)}</b> of ${esc(pr.reach.block)}: ${esc(pr.reach.look.note || pr.note || '')}`); PV.root?.querySelectorAll('.sl-pv-frame.building').forEach((x) => pvDress(x)); }
        else if (ev.type === 'tool') say(esc(ev.label)); else if (ev.type === 'result') { entries.push(ev.entry); if (ev.entry.variant) { const vv = ev.entry.variant; pvDraft(vv.callId, vv.slug, vv.plan || '', true); say(`Variant <b>${esc(vv.slug)}</b>: ${esc(vv.intent)}`); const pl = PV.planned.find((v) => v.callId && v.callId === vv.callId) || PV.planned.find((v) => v.slug === vv.slug); if (pl) pl.state = 'made'; else PV.planned.push({ slug: ev.entry.variant.slug, title: ev.entry.variant.title, for: ev.entry.variant.audience, what: ev.entry.variant.intent, state: 'made' }); pvFrames(); } else if (ev.entry.proposal?.block) { const pr = ev.entry.proposal; PV.made.blocks.set(pr.block.name, { name: pr.block.name, js: pr.block.js || '', css: (pr.ops || []).filter((o) => o.op === 'style').map((o) => o.css).join('\n') }); say(`New block <b>${esc(pr.block.name)}</b>${pr.block.note ? `: ${esc(pr.block.note)}` : ''}`); } else say(esc(ev.entry.text).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')); }
        else if (ev.type === 'design') { if (ev.state === 'no-source') say("<b>The site's design system could not be read</b>: add your GitHub token in the extension's options, or upload design/. These variants are made without it."); else if (ev.state === 'read') say(`Following the site's design system (${esc(ev.sha || 'design/')})`); }
        else if (ev.type === 'set') set = ev.set; else if (ev.type === 'error') failed = ev.message; });
      clearInterval(tick); if (forwardedOut) return; if (!set?.variants.length) { PV.planned = []; pvFrames(); say(failed ? `It stopped: ${esc(failed)}` : 'No variant was made.'); idle(); return; }
      // drafts: nothing is written to DA; each is drawn on the original page in its frame, from its document. Saved on request (Save to DA), and
      // their code on its own (Save code)
      const base = set.variants[0].path.replace(/\/variants\/.+$/, ''); const folder = /\/variants\/(set-[a-z0-9]+)\//.exec(set.variants[0].path)?.[1] || null;
      const last = new Map(); for (const e of entries) if (e.variant && !e.variant.replacedBy) last.set(e.variant.slug, e.variant);
      window.__slVariants = { path: base, set: folder, pages: [...last.values()].map((v) => ({ path: v.path, html: v.html })), setId: set.id }; // for tests
      PV.sets = (await api('variants', {}, 'GET').catch(() => null))?.sets || [...PV.sets.filter((x) => x.id !== set.id), set]; PV.planned = []; pvFrames();
      say('Drafts: drawn on the page, nothing written to DA. <b>Save to DA</b> when you are happy with them; their new code has its own <b>Save code</b>.');
      PV.after = () => pvReview(set.id, base, folder, null, say); track('variants', { made: set.variants.length, drafts: true });
      // then Stardust looks at them as written, once, and fixes what is off (with the extension, which takes the pictures)
      let looked = ''; if (PV.after) { const after = PV.after; PV.after = null; looked = await after().catch((e) => { console.warn('[stardust live] review', e); say(`The look at the variants stopped: ${esc(String(e?.message || e).slice(0, 160))}`); return ''; }) || ''; }
      // then the gate: whatever is still broken is taken back, so no draft is left broken
      const gated = await pvGate(set.id, say).catch((e) => { console.warn('[stardust live] gate', e); return ''; }); if (gated) looked = looked ? `${looked}; ${gated}` : gated;
      clearInterval(tick); idle(); const k = set.variants.length;
      log.insertAdjacentHTML('beforeend', `<li class="done" role="status"><span class="ck" aria-hidden="true">✓</span><span><b>Variants completed</b><small>${k} draft${k === 1 ? '' : 's'}, nothing written to DA yet, in ${Math.round((Date.now() - t0) / 1000)} s${looked ? `; ${esc(looked)}` : ''}. ${k === 1 ? 'It is' : 'They are'} on the canvas, to the right of the original.</small></span></li>`); }; }
  // the frames of a set, looked at as written: a picture of each (desktop), the same conversation fixes what is off, the fixed pages written again
  const pvWin = (key) => { const fr = [...(PV.root?.querySelectorAll('.sl-pv-frame') || [])].find((x) => x.dataset.key === key)?.querySelector('iframe'); try { return fr?.contentWindow?.document ? fr.contentWindow : null; } catch { return null; } };
  const pvMeasured = (key, label) => { const w = pvWin(key); return w ? measureArea(w.document.querySelector('main') || w.document.body, label) : []; };
  // what is measured on a variant and not on the original (what the original shows too is the site's own, not the variant's)
  const pvNew = (findings, slug) => { const own = new Set(pvMeasured('original', slug)); return findings.filter((f) => !own.has(f)); };
  // The new pieces of a variant (its looks and blocks made in the run) are where it is most likely to be off: looked at first, close up, on a
  // desktop and on a phone, and measured for what breaks them most (a picture its CSS turns into one flat colour, a block that uses only part
  // of its width, an empty box given a ground or a border), beside what any area is measured for.
  const pvMadeFor = (v, made) => ({ looks: (made?.looks || []).filter((l) => (v.looks || []).some((x) => x.block === l.block && x.class === l.class)), blocks: (made?.blocks || []).filter((b) => (v.blocks || []).includes(b.name)) });
  const pvPieces = (doc, made) => { if (!doc) return []; const out = [];
    for (const l of made.looks || []) for (const el of doc.querySelectorAll(`.${CSS.escape(l.block)}.${CSS.escape(l.class)}`)) out.push({ el, what: `the new look ${l.class} of ${l.block}` });
    for (const b of made.blocks || []) for (const el of doc.querySelectorAll(`[data-block-name="${CSS.escape(b.name)}"]`)) out.push({ el, what: `the new block ${b.name}` });
    return out.slice(0, 4); };
  // an element named as its markup has it, for a finding the agent can act on: tag, classes, label, words
  const pvName = (k) => `${k.localName}${[...k.classList].filter((c) => !/^sl-/.test(c)).slice(0, 3).map((c) => `.${c}`).join('')}${k.getAttribute('aria-label') ? `[aria-label="${k.getAttribute('aria-label').slice(0, 30)}"]` : ''}${k.textContent.trim() ? ` "${k.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"` : ''}`;
  // words covered by something else drawn over them (a picture, a panel): at three points across each text, what the page shows there is
  // neither the text nor its own parent's (an icon beside it in the same button is not over it), nor something holding the text
  function pvCovered(area, at) { const d = area.ownerDocument, win = d.defaultView, vh = win.innerHeight, vw = win.innerWidth; const out = [];
    for (const k of area.querySelectorAll('a, button, h1, h2, h3, h4, h5, p, li, span, label')) { if (out.length >= 2) break;
      if (![...k.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || k.closest('[aria-hidden="true"], [inert]')) continue; const cs = win.getComputedStyle(k); if (cs.visibility === 'hidden' || Number(cs.opacity) === 0 || k.offsetParent === null) continue;
      const r = k.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.top < 0 || r.bottom > vh || r.left < 0 || r.right > vw) continue;
      const hit = [0.5, 0.2, 0.8].map((f) => d.elementFromPoint(r.left + r.width * f, r.top + r.height / 2)).find((h) => h && !(k.parentElement || k).contains(h) && !h.contains(k) && !h.closest('[data-sl-chrome]'));
      if (hit) out.push(`${at}: "${k.textContent.trim().slice(0, 40)}" is covered by ${pvName(hit)} drawn over it`); }
    return out; }
  function pvPieceFindings({ el, what }, label, dev, alone = false) { const win = el.ownerDocument.defaultView; const at = `${label}, ${what} (${dev})`; const out = [];
    let flat = 0; const flats = []; for (const img of el.querySelectorAll('img')) { if (!img.complete || !img.naturalWidth || img.offsetWidth < 16 || img.offsetParent === null) continue;
      try { const c = document.createElement('canvas'); c.width = 24; c.height = 24; const x = c.getContext('2d', { willReadFrequently: true }); x.filter = win.getComputedStyle(img).filter || 'none'; x.drawImage(img, 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data; let lo = 255, hi = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; n += 1; const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
        if (n > 120 && hi - lo < 6) { flat += 1; flats.push(`img${img.alt ? `[alt="${img.alt.slice(0, 30)}"]` : ''} in ${pvName(img.parentElement)}`); } } catch {} }
    if (flat) out.push(`${at}: ${flat} picture${flat === 1 ? '' : 's'} draw${flat === 1 ? 's' : ''} as one flat colour (a filter or a ground over it hides what it shows): ${flats.slice(0, 3).join('; ')}`);
    const r = el.getBoundingClientRect(); if (dev === 'desktop' && r.width > 600) { let l = Infinity, rt = -Infinity; for (const k of el.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width < 4 || b.height < 4 || b.width > r.width * 0.97) continue; l = Math.min(l, b.left); rt = Math.max(rt, b.right); }
      const used = rt > l ? (rt - l) / r.width : 1; if (used < 0.5) out.push(`${at}: its content sits in ${Math.round(used * 100)}% of its ${Math.round(r.width)}px width, the rest empty (right only if meant)`); }
    // a control drawn with an icon only (a scroll arrow, a carousel's arrows): not empty, but its icon must show on its ground (an icon drawn
    // by a mask takes its background colour; a picture icon is the flat-picture measure's)
    const glyph = (k) => { for (const n of [k, ...k.querySelectorAll('*')]) for (const ps of ['::before', '::after']) { const st = win.getComputedStyle(n, ps); if (st.content && st.content !== 'none' && st.content !== 'normal') return { color: st.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(st.backgroundColor) ? st.backgroundColor : st.color, img: /url\(/.test(st.backgroundImage) || /url\(/.test(st.content) }; } return null; };
    const alphaOf = (c) => { const m = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(c) || /\/\s*([\d.]+)\s*\)/.exec(c); return m ? Number(m[1]) : 1; };
    const rgbOf = (c) => (/rgba?\(([^)]+)\)/.exec(c)?.[1] || '255,255,255').split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
    const blendOf = (top, base) => { const a = alphaOf(top); const t = rgbOf(top), b = rgbOf(base); return `rgb(${t.map((x, i) => Math.round(x * a + b[i] * (1 - a))).join(', ')})`; };
    const overPicture = (k) => { const r = k.getBoundingClientRect(); return (el.ownerDocument.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2) || []).some((n) => !k.contains(n) && n.matches('img, video, picture, canvas, iframe')); };
    const groundOf = (k) => { if (overPicture(k)) return null; const layers = [];
      for (let n = k; n && n !== el.ownerDocument.documentElement; n = n.parentElement) { const st = win.getComputedStyle(n); if (st.backgroundImage && st.backgroundImage !== 'none') return null; const c = st.backgroundColor;
        if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) { if (alphaOf(c) < 0.98) layers.push(c); else return layers.reduceRight((acc, l) => blendOf(l, acc), c); } }
      return layers.reduceRight((acc, l) => blendOf(l, acc), 'rgb(255, 255, 255)'); };
    const lumOf = (c) => { const v = (/rgba?\(([^)]+)\)/.exec(c)?.[1] || '255,255,255').split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number).map((x) => { const t = x / 255; return t <= 0.03928 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    let lost = 0; const losts = []; const controls = new Set([...(el.matches('a, button') ? [el] : []), ...el.querySelectorAll('a, button, [role="button"]')].filter((k) => !k.textContent.trim() && k.offsetParent !== null && k.offsetWidth * k.offsetHeight >= 400 && !k.querySelector('img, svg, picture, video')));
    for (const k of controls) { const g = glyph(k); if (!g || g.img) continue; const gr = groundOf(k); if (!gr) continue; const a = lumOf(g.color), b = lumOf(gr); if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 1.6) { lost += 1; losts.push(pvName(k)); } }
    if (lost) out.push(`${at}: ${lost} control${lost === 1 ? '' : 's'} drawn with an icon only, the icon in about its ground's colour so it cannot be seen: ${losts.slice(0, 3).join('; ')} (give its icon a colour that shows, or hide the control by its class when the look does not need it)`);
    let empty = 0; const empties = []; for (const k of [el, ...el.querySelectorAll('*')]) { if (k.textContent.trim() || controls.has(k) || k.closest('a, button, [role="button"]') && [...controls].some((c) => c.contains(k)) || k.matches('img, svg, video, picture, canvas, iframe, input') || k.querySelector('img, svg, video, picture, canvas, iframe, input') || glyph(k)) continue;
      if (k.offsetWidth * k.offsetHeight < 900 || k.offsetParent === null) continue; const st = win.getComputedStyle(k); if (st.visibility === 'hidden') continue;
      if (!/rgba\(0, 0, 0, 0\)|transparent/.test(st.backgroundColor) || (parseFloat(st.borderTopWidth) > 0 && st.borderTopStyle !== 'none')) { empty += 1; empties.push(`${pvName(k)} ${k.offsetWidth}×${k.offsetHeight}`); } }
    if (empty) out.push(`${at}: ${empty} empty box${empty === 1 ? '' : 'es'} with a ground or a border and nothing in ${empty === 1 ? 'it' : 'them'}: ${empties.slice(0, 3).join('; ')}`);
    // words set too small to read (a look that shrank the block's type)
    const small = []; { const tw = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) { const k = n.parentElement; if (!k || n.textContent.trim().length <= 20 || small.includes(k) || k.offsetParent === null) continue; if (parseFloat(win.getComputedStyle(k).fontSize) < 13) small.push(k); } }
    if (small.length) out.push(`${at}: ${small.length} text${small.length === 1 ? '' : 's'} set below 13px, too small to read: ${small.slice(0, 2).map((k) => `${pvName(k)} at ${Math.round(parseFloat(win.getComputedStyle(k).fontSize))}px`).join('; ')}`);
    // text drawn over other text (a layout the look broke): two texts, neither inside the other, a third of the smaller over the other
    const texts = [...el.querySelectorAll('h1, h2, h3, h4, h5, h6, p, a, li, span, button')].filter((k) => k.offsetParent !== null && [...k.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && win.getComputedStyle(k).opacity !== '0' && win.getComputedStyle(k).visibility !== 'hidden')
      .slice(0, 80).map((k) => ({ k, b: k.getBoundingClientRect() })).filter((x) => x.b.width > 4 && x.b.height > 4);
    let over = null; for (let i = 0; i < texts.length && !over; i += 1) for (let j = i + 1; j < texts.length; j += 1) { const a = texts[i], c = texts[j]; if (a.k.contains(c.k) || c.k.contains(a.k)) continue;
      const w = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), h = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (w > 4 && h > 4 && w * h > 0.3 * Math.min(a.b.width * a.b.height, c.b.width * c.b.height)) { over = [a.k, c.k]; break; } }
    if (over) out.push(`${at}: text drawn over other text ("${over[0].textContent.trim().slice(0, 40)}" and "${over[1].textContent.trim().slice(0, 40)}")`);
    // a lifted box inside a lifted box (a shadow that blurs, not inset: a lift, not a hairline drawn with a shadow): a system lifts one level
    const lifts = (k) => (win.getComputedStyle(k).boxShadow || 'none').split(/,(?![^(]*\))/).some((x) => !/inset/.test(x) && Number((x.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g) || [])[2]?.replace('px', '')) > 0);
    const lifted = [el, ...el.querySelectorAll('*')].filter((k) => k.offsetParent !== null && k.offsetWidth * k.offsetHeight >= 400 && lifts(k));
    const nested = lifted.filter((k) => lifted.some((o) => o !== k && o.contains(k)));
    if (nested.length) out.push(`${at}: ${nested.length} lifted box${nested.length === 1 ? '' : 'es'} (a shadow) inside a lifted box, where the design system lifts one level: ${nested.slice(0, 3).map((k) => `${pvName(k)} in ${pvName(lifted.find((o) => o !== k && o.contains(k)))}`).join('; ')}`);
    return alone ? out : [...out, ...pvCovered(el, at), ...measureArea(el, at)]; }
  // a picture of an element of a frame's page, close up (the frame scrolled to it, cut to it)
  async function pvPieceShot(el, frameEl, frs) { const fr = frameEl.querySelector('.box iframe:last-of-type'); if (!fr) return null; const z = pvZoom(); const r = el.getBoundingClientRect(); frs.scrollLeft = Math.max(0, frameEl.offsetLeft - PV_PAD);
    frs.scrollTop = Math.max(0, frameEl.offsetTop + frameEl.querySelector('.box').offsetTop + r.top * z - PV_PAD); await pause(700); const fb = fr.getBoundingClientRect();
    const rect = { left: fb.left + r.left * z, top: fb.top + r.top * z, right: fb.left + r.right * z, bottom: fb.top + Math.min(r.bottom, r.top + 1600) * z };
    return shotOf({ getBoundingClientRect: () => rect }, 1000, { stay: true, clip: frs }); }
  // every variant's new pieces, measured (and pictured, with the extension) at a device's width
  async function pvPiecesAt(dev, vs, made, frs, { images, findings, pictures }) { const was = PV.dev, wz = { fit: PV.fit, zoom: PV.zoom };
    if (PV.dev !== dev) { PV.dev = dev; PV.root.querySelectorAll('[data-dev]').forEach((x) => x.classList.toggle('on', x.dataset.dev === dev)); pvDevice(); await pause(3500); }
    if (dev === 'phone') { PV.fit = false; PV.zoom = 1; pvLayout(); await pause(500); }
    try { for (const v of vs) { const el = [...PV.root.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === v.path); let doc = null; try { doc = el?.querySelector('.box iframe:last-of-type')?.contentDocument; } catch {} if (!doc) continue;
      for (const pc of pvPieces(doc, pvMadeFor(v, made))) { findings.push(...pvPieceFindings(pc, v.slug, dev)); if (pictures && images.length < 12) { const data = await pvPieceShot(pc.el, el, frs); if (data) images.push({ data, label: `${v.slug}: ${pc.what}, close up, on a ${dev}` }); } } } }
    finally { if (PV.dev !== was) { PV.dev = was; PV.root.querySelectorAll('[data-dev]').forEach((x) => x.classList.toggle('on', x.dataset.dev === was)); pvDevice(); await pause(3000); } PV.fit = wz.fit; PV.zoom = wz.zoom; pvLayout(); } }
  // a frame's page whole, in up to `max` pictures (only its first screen on another address)
  async function pvPageShots(el, frs, label, max, images) { const box = el?.querySelector('.box'); if (!box) return; const hz = box.offsetHeight, view = frs.clientHeight - PV_PAD; const slices = el.dataset.top ? 1 : Math.max(1, Math.min(max, Math.ceil(hz / view))); frs.scrollLeft = Math.max(0, el.offsetLeft - PV_PAD);
    for (let i = 0; i < slices; i += 1) { frs.scrollTop = el.offsetTop + box.offsetTop - PV_PAD / 2 + (slices > 1 ? Math.round((i * Math.max(0, hz - view)) / (slices - 1)) : 0); await pause(700);
      const data = await shotOf(box, 1000, { stay: true, clip: frs }); if (data) images.push({ data, label: `${label}: ${el.dataset.top ? 'its first screen (the rest cannot be seen from here)' : slices === 1 ? 'the whole page' : i === 0 ? 'the top' : i === slices - 1 ? 'the bottom' : 'further down'}` }); } }
  // Before the variants are made, Stardust sees the page as it is drawn: its outline, measured on the original frame (each section's height,
  // ground, heading and text, pictures, columns, numbered as the request numbers them), and with the extension pictures of it
  function pvOutline() { const w = pvWin('original'); const doc = w?.document; const main = doc?.querySelector('main'); if (!main) return []; const cs = (e) => w.getComputedStyle(e); const W = doc.documentElement.clientWidth; const out = [];
    const col = (c) => (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c) ? c : null);
    for (const [i, sec] of [...main.children].filter((x) => x.classList.contains('section')).entries()) { const r = sec.getBoundingClientRect(); if (r.height < 8) continue;
      const blocks = [...sec.querySelectorAll('[data-block-name]')].map((b) => [b.dataset.blockName, ...[...b.classList].filter((c) => c !== b.dataset.blockName && c !== 'block')].join(' ')).slice(0, 3);
      const big = [...sec.querySelectorAll('img, video')].find((m) => { const b = m.getBoundingClientRect(); return b.width * b.height > r.width * r.height * 0.5; });
      let ground = big ? `a ${big.localName === 'video' ? 'video' : 'picture'} filling it` : null;
      if (!ground) for (let n = sec.querySelector('[data-block-name]') || sec; n && n !== doc.documentElement; n = n.parentElement) { const st = cs(n); if (/url\(/.test(st.backgroundImage)) { ground = 'a picture behind it'; break; } if (col(st.backgroundColor)) { ground = st.backgroundColor; break; } }
      const h = sec.querySelector('h1, h2, h3'); const p = sec.querySelector('p'); const pics = [...sec.querySelectorAll('img')].map((m) => m.getBoundingClientRect()).filter((b) => b.width > 40); const largest = pics.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const blk = sec.querySelector('[data-block-name]'); let cols = 0; if (blk) { const row = blk.children.length === 1 ? blk.firstElementChild.children : blk.children; const kids = [...row].map((k) => k.getBoundingClientRect()).filter((b) => b.width > 20 && b.height > 10); if (kids.length) { const top = Math.min(...kids.map((b) => b.top)); cols = new Set(kids.filter((b) => Math.abs(b.top - top) < 30).map((b) => Math.round(b.left / 10))).size; } }
      out.push(`Section ${i}${blocks.length ? ` (${blocks.join(' + ')})` : ' (default content)'}: ${Math.round(r.height)}px tall; ground ${ground || 'the page\'s'}${h ? `; heading "${h.textContent.trim().slice(0, 50)}" ${Math.round(parseFloat(cs(h).fontSize))}px ${cs(h).color}${cs(h).textAlign === 'center' ? ', centred' : ''}` : ''}${p ? `; text ${Math.round(parseFloat(cs(p).fontSize))}px ${cs(p).color}` : ''}${pics.length ? `; ${pics.length} picture${pics.length === 1 ? '' : 's'}, the largest ${Math.round(largest.width)}×${Math.round(largest.height)}` : ''}${cols > 1 ? `; ${cols} columns` : ''}`); if (out.length >= 24) break; }
    return out.length ? [`At ${W}px wide (a desktop), ${Math.round(doc.documentElement.scrollHeight)}px tall in all:`, ...out] : []; }
  async function pvSeeOriginal(say) { if (!BR || document.hidden) return []; const frs = PV.root?.querySelector('.sl-pv-frames'); const el = [...(PV.root?.querySelectorAll('.sl-pv-frame') || [])].find((x) => x.dataset.key === 'original'); if (!frs || !el) return [];
    say('Looking at the page as it is drawn…'); const was = { fit: PV.fit, zoom: PV.zoom, x: frs.scrollLeft, y: frs.scrollTop }; const images = [];
    PV.fit = false; PV.zoom = Math.min(1, (frs.clientWidth - PV_PAD * 2) / pvW()); pvLayout(); await pause(500);
    try { await pvPageShots(el, frs, 'The page as it is drawn today (desktop)', 3, images); } finally { PV.fit = was.fit; PV.zoom = was.zoom; pvLayout(); frs.scrollLeft = was.x; frs.scrollTop = was.y; } return images; }
  async function pvReview(setId, base, folder, branch, say) { const st = PV.sets.find((x) => x.id === setId); if (!st || forwardedOut) return '';
    // on a branch of their own (new blocks), the variants are right only once its code reaches its preview: looked at then, not before
    // (a set kept on the page's own address draws its new pieces live: nothing to wait for)
    const away = (() => { try { return new URL(st.variants.find((x) => x.url)?.url || location.href).origin !== location.origin; } catch { return false; } })();
    if (branch && away) { const first = st.variants.find((x) => x.url)?.url; const t0 = Date.now(); let ready = false; say('Waiting for the new blocks\' code to reach the preview before looking…');
      while (!ready && Date.now() - t0 < 6 * 60e3 && !forwardedOut) { ready = !!(await api('site/ready', { page: first }).catch(() => null))?.ready; if (!ready) await pause(10000); }
      if (!ready) return say('The new blocks\' code has not reached the preview yet: the variants were not looked at. Open this canvas again in a few minutes to see them styled.');
      PV.bust = Date.now(); pvFrames(); await pause(4000); }
    // without the extension (the overlay installed on the site itself) no picture can be taken: the variants are measured as drawn, and only
    // what the measuring finds goes to Stardust
    await pvSettled(); const frs0 = PV.root.querySelector('.sl-pv-frames'); if (!BR) { say('Measuring the variants as drawn, their new looks and blocks first…'); const findings = []; await pause(3000);
      for (const dev of ['desktop', 'phone']) await pvPiecesAt(dev, st.variants.filter(pvShown), st.made, frs0, { images: [], findings, pictures: false });
      for (const v of st.variants.filter(pvShown)) findings.push(...pvNew(pvMeasured(v.path, v.slug), v.slug));
      if (!findings.length) { say('Nothing to fix in what was measured.'); return 'measured, nothing to fix'; } return pvAgain(setId, base, folder, branch, say, await pvReviewRun(setId, base, folder, branch, say, { images: [], findings })); }
    // the pictures are taken of the screen: with the tab in the background, it waits for the designer to come back (10 minutes at most)
    if (document.hidden) { say('<b>Come back to this tab</b>: Stardust looks at the variants as they are drawn on screen.'); await new Promise((ok) => { const go = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', go); ok(); } }; document.addEventListener('visibilitychange', go); setTimeout(() => { document.removeEventListener('visibilitychange', go); ok(); }, 10 * 60e3); }); if (document.hidden) return say('The tab stayed in the background: the variants were not looked at.'); await pause(800); }
    say('Looking at the variants as written… keep this tab in front.'); const images = []; const findings = [];
    const frs = PV.root.querySelector('.sl-pv-frames'); const was = { fit: PV.fit, zoom: PV.zoom, x: frs.scrollLeft, y: frs.scrollTop }; const vs = st.variants.filter(pvShown);
    PV.fit = false; PV.zoom = Math.min(1, (frs.clientWidth - PV_PAD * 2) / pvW()); pvLayout(); await pause(400);
    // the new looks and blocks first, close up: on a desktop, then on a phone
    for (const dev of ['desktop', 'phone']) await pvPiecesAt(dev, vs, st.made, frs, { images, findings, pictures: true });
    const per = Math.max(1, Math.min(4, Math.floor((18 - images.length) / Math.max(1, vs.length))));
    try { for (const v of vs) { const el = [...PV.root.querySelectorAll('.sl-pv-frame')].find((x) => x.dataset.key === v.path); const box = el?.querySelector('.box'); if (!box) continue; const fr = box.querySelector('iframe');
      let ready = false; try { ready = fr.contentDocument?.readyState === 'complete'; } catch { ready = true; }
      if (!ready) await new Promise((ok) => { let done = false; const end = () => { if (!done) { done = true; ok(); } }; fr.addEventListener('load', end, { once: true }); setTimeout(end, 9000); }); await pause(1500);
      let win = null; try { win = fr.contentWindow?.document ? fr.contentWindow : null; } catch { win = null; } const label = `${v.slug} ("${v.title}"), for ${v.audience || v.intent || 'its intent'}`;
      // the page whole where the frame is on this site's own address; on another address (a branch of its own), only its first screen
      await pvPageShots(el, frs, label, per, images);
      if (win) findings.push(...pvNew(measureArea(win.document.querySelector('main') || win.document.body, v.slug), v.slug)); } }
    finally { PV.fit = was.fit; PV.zoom = was.zoom; pvLayout(); frs.scrollLeft = was.x; frs.scrollTop = was.y; }
    if (!images.length) return say(`No picture could be taken of them${document.hidden ? ' (the tab went to the background)' : ''}: they were not looked at.`);
    return pvAgain(setId, base, folder, branch, say, await pvReviewRun(setId, base, folder, branch, say, { images, findings })); }
  // The gate: what makes a draft broken, measured on each as drawn on a desktop and on a phone, and only where the original is not so
  // already. In a new look or block: something spilling sideways, a block the site's code did not draw, text over text, a control that
  // cannot be seen, a look that changes nothing on screen. Elsewhere, by section: a picture that did not load, a block not drawn, a
  // section's settings shown as text, a section spilling sideways. What fails is taken back (variants/revert): the look removed (the block as
  // the site draws it), a new block removed, a section given back as the page has it. The worst a creator sees is a milder variant.
  const PV_HARD = /text drawn over other text|is covered by .* drawn over it|cannot be seen|spills \d+px out sideways|was not decorated/;
  async function pvAtDevice(dev, fn) { const was = PV.dev, wz = { fit: PV.fit, zoom: PV.zoom };
    if (PV.dev !== dev) { PV.dev = dev; PV.root.querySelectorAll('[data-dev]').forEach((x) => x.classList.toggle('on', x.dataset.dev === dev)); pvDevice(); await pause(3500); }
    if (dev === 'phone') { PV.fit = false; PV.zoom = 1; pvLayout(); await pause(500); }
    try { return await fn(); } finally { if (PV.dev !== was) { PV.dev = was; PV.root.querySelectorAll('[data-dev]').forEach((x) => x.classList.toggle('on', x.dataset.dev === was)); pvDevice(); await pause(3000); } PV.fit = wz.fit; PV.zoom = wz.zoom; pvLayout(); } }
  // does a look change what is on screen? its class taken off and put back, the block's elements compared (on the device it is for)
  function pvLookShows(el, cls) { const win = el.ownerDocument.defaultView; const els = [el, ...el.querySelectorAll('*')].slice(0, 80);
    const P = ['display', 'color', 'backgroundColor', 'backgroundImage', 'fontSize', 'fontWeight', 'paddingTop', 'paddingLeft', 'marginTop', 'gridTemplateColumns', 'flexDirection', 'borderTopWidth', 'borderTopLeftRadius', 'boxShadow', 'width', 'height', 'order', 'textTransform', 'letterSpacing', 'gap'];
    const snap = () => els.map((x) => { const c = win.getComputedStyle(x); return P.map((k) => c[k]).join('|'); }).join('\n'); const on = snap(); el.classList.remove(cls); const off = snap(); el.classList.add(cls); return on !== off; }
  // The gate compares like with like. Each finding is keyed by its kind and its element (the block, and the element's own class or tag),
  // never by numbers or words: a carousel's width or a slide's label may differ and still be the same thing. The original page is measured
  // as the drafts are, section by section, every finding (none dropped after the first), at the same width; a draft's section is compared
  // with the section of the original it came from (the variant's from), a section the variant made new with nothing.
  const pvPart = (el) => { const b = el.closest('[data-block-name]'); const c = [...el.classList].find((x) => !/^sl-/.test(x) && !/\d{3,}|^sc-|^css-/.test(x)); return `${b?.dataset.blockName || 'default'} ${c ? `.${c}` : el.localName}`; };
  const pvNorm = (f) => f.replace(/^[^:]*: /, '').replace(/\[aria-label="[^"]*"\]/g, '').replace(/"[^"]*"/g, '"…"').replace(/\d+(\.\d+)?/g, '#');
  // something clips it: an ancestor that hides or scrolls what goes past its edge (a carousel's track in its window)
  const pvClipped = (el) => { const win = el.ownerDocument.defaultView; for (let a = el.parentElement; a && a !== el.ownerDocument.body; a = a.parentElement) if (/hidden|clip|auto|scroll/.test(win.getComputedStyle(a).overflowX)) return true; return false; };
  // two elements in sibling slides of one carousel: the same kind of child of one parent, one of them hidden or outside the window it shows in
  const pvOffSlide = (x) => { if (x.getAttribute('aria-hidden') === 'true' || x.inert) return true; const win = x.ownerDocument.defaultView; const r = x.getBoundingClientRect(); if (Number(win.getComputedStyle(x).opacity) === 0 || win.getComputedStyle(x).visibility === 'hidden') return true;
    for (let a = x.parentElement; a && a !== x.ownerDocument.body; a = a.parentElement) if (/hidden|clip|auto|scroll/.test(win.getComputedStyle(a).overflowX)) { const w = a.getBoundingClientRect(); return r.right <= w.left + 2 || r.left >= w.right - 2; } return false; };
  const pvSlides = (a, b) => { let p = a.parentElement; while (p && !p.contains(b)) p = p.parentElement; if (!p || p.children.length < 2) return false; const ka = [...p.children].find((c) => c.contains(a)), kb = [...p.children].find((c) => c.contains(b)); if (!ka || !kb || ka === kb) return false;
    const sig = (x) => `${x.localName}.${x.classList[0] || ''}`; return sig(ka) === sig(kb) && (pvOffSlide(ka) || pvOffSlide(kb)); };
  // an area's findings for the gate: key → { text, el }. A spill counts only where it reaches past the page's edge and nothing clips it;
  // covered words only where what is over them is not a sibling slide of the same carousel
  function pvGateFound(area) { const d = area.ownerDocument, win = d.defaultView, W = d.documentElement.clientWidth, vh = win.innerHeight; const out = new Map(); const add = (k, text, el) => { if (!out.has(k)) out.set(k, { text, el }); };
    for (const b of area.querySelectorAll('[data-block-name]')) if (b.dataset.blockStatus !== 'loaded' || b.dataset.failed) add(`undecorated ${b.dataset.blockName}`, `the ${b.dataset.blockName} block was not decorated by the site's code`, b);
    for (const el of [area, ...area.querySelectorAll('*')]) { if (el.scrollWidth <= el.clientWidth + 4 || el.clientWidth <= 40 || win.getComputedStyle(el).overflowX !== 'visible') continue;
      const r = el.getBoundingClientRect(); const past = Math.max(r.left + el.scrollWidth - W, -r.left); if (past <= 2 || pvClipped(el)) continue;
      add(`spill ${pvPart(el)}`, `${pvPart(el).split(' ')[1]} spills ${Math.round(el.scrollWidth - el.clientWidth)}px out sideways`, el); }
    for (const k of area.querySelectorAll('a, button, h1, h2, h3, h4, h5, p, li, span, label')) {
      if (![...k.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || k.closest('[aria-hidden="true"], [inert]')) continue; const cs = win.getComputedStyle(k); if (cs.visibility === 'hidden' || Number(cs.opacity) === 0 || k.offsetParent === null) continue;
      const r = k.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.top < 0 || r.bottom > vh || r.left < 0 || r.right > W) continue;
      const hit = [0.5, 0.2, 0.8].map((f) => d.elementFromPoint(r.left + r.width * f, r.top + r.height / 2)).find((h) => h && !(k.parentElement || k).contains(h) && !h.contains(k) && !h.closest('[data-sl-chrome]'));
      // (the site's footer is the same on every draft, and never drawn over the page's content but while the frame still grows)
      if (hit && !pvSlides(k, hit) && !(hit.closest('footer') && !k.closest('footer'))) add(`covered ${pvPart(k)}`, `"${k.textContent.trim().slice(0, 40)}" is covered by ${pvName(hit)} drawn over it`, k); }
    return out; }
  // a piece's hard findings (a look, a new block): the gate's own, and the piece checks that make a draft broken
  const pvPieceHard = (el, dev) => { const m = new Map(pvGateFound(el)); for (const f of pvPieceFindings({ el, what: 'x' }, 'x', dev, true)) if (PV_HARD.test(f)) m.set(`piece ${pvNorm(f)}`, { text: f.replace(/^x, x \([a-z]+\): /, ''), el }); return m; };
  const pvOrigSections = () => { const w = pvWin('original'); const main = w?.document.querySelector('main'); if (!main) return []; return [...main.children].filter((x) => x.localName === 'div').map((sec) => new Set(pvGateFound(sec).keys())); };
  // a page's pictures given their time: those on their way are waited for, 8 s at most for all of them (a lazy one not yet asked for is
  // left alone: asking for every picture at once is what a site's proxy refuses, 429)
  async function pvPicturesSettled(main) { if (!main) return; const imgs = [...main.querySelectorAll('img')].filter((im) => !im.complete && im.loading !== 'lazy');
    await Promise.race([Promise.allSettled(imgs.map((im) => im.decode())), pause(8000)]); }
  // a picture that drew nothing is broken only if its address is: asked for again (with the frame's sign-in), it fails as a missing file
  // would (4xx but 429, 5xx); one that answers, or is refused for being asked too often, is the frame's timing
  async function pvPicBroken(im) { const u = im.currentSrc || im.src; if (!u) return false; try { const r = await fetch(u, { credentials: 'include', cache: 'no-store' }); return !r.ok && r.status !== 429; } catch { return false; } }
  // a frame as tall as its page once its pictures are in (its height follows the page, measured again)
  async function pvGrown(key) { const el = [...(PV.root?.querySelectorAll('.sl-pv-frame') || [])].find((x) => x.dataset.key === key); if (el?._measure) { el._measure(); await pause(300); } }
  const pvPicPath = (im) => { try { return new URL(im.currentSrc || im.src, im.ownerDocument.baseURI).pathname; } catch { return ''; } };
  async function pvGateAt(dev, vs, made, bad, shows) { const orig = pvOrigSections(); const all = new Set(orig.flatMap((x) => [...x]));
    const om = pvWin('original')?.document.querySelector('main'); await pvPicturesSettled(om); await pvGrown('original'); const loads = new Set([...(om?.querySelectorAll('img') || [])].filter((im) => im.naturalWidth).map(pvPicPath));
    for (const v of vs) { let doc = null; try { doc = pvWin(v.path)?.document || null; } catch {} const it = bad.get(v.slug) || { looks: new Map(), blocks: new Set(), sections: new Set(), why: [], undrawn: false }; const mine = pvMadeFor(v, made); const inPiece = [];
      if (!doc || (v.draft && !doc.querySelector('main > [data-sl-sec]'))) { it.undrawn = true; bad.set(v.slug, it); continue; }
      await pvPicturesSettled(doc.querySelector('main')); await pvGrown(v.path);
      // a look: only what its class adds (measured with the class on, then off), on the device it is for
      for (const l of mine.looks || []) for (const el of doc.querySelectorAll(`.${CSS.escape(l.block)}.${CSS.escape(l.class)}`)) { inPiece.push(el); const k = `${l.block} ${l.class}`;
        const scoped = /^\s*@media\s*\(max-width/.test(l.css || '') ? 'phone' : /^\s*@media\s*\(min-width/.test(l.css || '') ? 'desktop' : null;
        if (!scoped || scoped === dev) shows.set(`${v.slug} ${k}`, (shows.get(`${v.slug} ${k}`) || false) || pvLookShows(el, l.class));
        const on = pvPieceHard(el, dev); el.classList.remove(l.class); const off = pvPieceHard(el, dev); el.classList.add(l.class);
        const added = [...on].filter(([key]) => !off.has(key)).map(([, f]) => f.text);
        if (added.length) { it.looks.set(k, l); it.why.push(`the ${l.class} look of ${l.block} on a ${dev}: ${added[0]}`); } }
      // a new block: all of it is new, compared with nothing
      for (const b of mine.blocks || []) for (const el of doc.querySelectorAll(`[data-block-name="${CSS.escape(b.name)}"]`)) { inPiece.push(el);
        const hard = [...pvPieceHard(el, dev).values()].map((f) => f.text); if (hard.length) { it.blocks.add(b.name); it.why.push(`the new block ${b.name} on a ${dev}: ${hard[0]}`); } }
      if (v.draft) for (const sec of doc.querySelectorAll('main > [data-sl-sec]')) { if (inPiece.some((p) => sec.contains(p) && !p.contains(sec) && sec.querySelectorAll('[data-block-name]').length <= 1)) continue; const i = Number(sec.dataset.slSec); const why = [];
        const from = Array.isArray(v.from) ? v.from[i] : undefined; const base = from === undefined ? all : Number.isInteger(from) ? (orig[from] || new Set()) : new Set();
        // a picture that failed (not one still on its way); one the original loads at the same address is the frame's timing, not the draft's
        const dead = []; for (const im of [...sec.querySelectorAll('img')].filter((x) => x.complete && !x.naturalWidth && x.offsetParent !== null && !inPiece.some((p) => p.contains(x)) && !loads.has(pvPicPath(x))).slice(0, 12)) if (await pvPicBroken(im)) dead.push(im);
        if (dead.length) why.push(`${dead.length} picture${dead.length === 1 ? '' : 's'} not loaded`);
        if ([...sec.querySelectorAll('.section-metadata, .metadata')].some((x) => x.offsetParent !== null)) why.push("its settings shown as text");
        for (const [key, f] of pvGateFound(sec)) if (!base.has(key) && !inPiece.some((p) => p.contains(f.el))) why.push(f.text);
        if (why.length) { it.sections.add(i); it.why.push(`section ${i + 1} on a ${dev}: ${why[0]}`); } }
      bad.set(v.slug, it); } }
  async function pvGate(setId, say) { const st = PV.sets.find((x) => x.id === setId); if (!st || !PV.root || forwardedOut) return ''; const vs = st.variants.filter((v) => pvShown(v) && v.draft); if (!vs.length) return '';
    await pvSettled(); await pause(2500); const bad = new Map(), shows = new Map();
    for (const dev of ['desktop', 'phone']) await pvAtDevice(dev, async () => pvGateAt(dev, vs, st.made, bad, shows));
    for (const [k, seen] of shows) if (!seen) { const [slug, block, cls] = k.split(' '); const it = bad.get(slug); const l = (st.made?.looks || []).find((x) => x.block === block && x.class === cls); if (it && l && !it.looks.has(`${block} ${cls}`)) { it.looks.set(`${block} ${cls}`, l); it.why.push(`the ${cls} look of ${block} changes nothing on screen`); } }
    const reverts = [...bad.entries()].map(([slug, it]) => ({ slug, looks: [...it.looks.values()].map(({ block, class: cls }) => ({ block, class: cls })), blocks: [...it.blocks], sections: [...it.sections], why: it.why })).filter((r) => r.looks.length || r.blocks.length || r.sections.length);
    const undrawn = [...bad.entries()].filter(([, it]) => it.undrawn).map(([slug]) => slug); window.__slGate = { reverts, undrawn }; // for tests
    if (undrawn.length) say(`<b>${undrawn.map(esc).join(', ')}</b> could not be drawn here, so ${undrawn.length === 1 ? 'it was' : 'they were'} not checked: open ${undrawn.length === 1 ? 'it' : 'them'} on ${undrawn.length === 1 ? 'its' : 'their'} own before saving.`);
    if (!reverts.length) { if (undrawn.length) return `not checked: ${undrawn.length} draft${undrawn.length === 1 ? '' : 's'} could not be drawn`; say('Checked on a desktop and a phone: nothing broken.'); return 'checked, nothing broken'; }
    const r = await api('variants/revert', { setId, reverts }).catch((e) => ({ error: String(e?.message || e) })); if (r?.error) { say(`Something is still broken, and could not be taken back: ${esc(r.error)}`); return 'checked, something still broken'; }
    PV.sets = r.sets || PV.sets; pvDrafts.clear(); PV.bust = Date.now(); pvFrames(); PV.root.querySelectorAll('.sl-pv-frame').forEach((el) => pvDress(el));
    say(`Still broken after looking, so taken back (the site's own instead): ${reverts.flatMap((x) => x.why.slice(0, 2).map((w) => `<b>${esc(x.slug)}</b>, ${esc(w)}`)).join('; ')}.`); track('variants', { gate: reverts.length });
    return `checked; ${(r.done || []).length || reverts.length} broken piece${((r.done || []).length || reverts.length) === 1 ? '' : 's'} taken back`; }
  // After a fix, the new pieces are measured again (and pictured, with the extension), on a desktop and on a phone: what is still off goes
  // back to the same conversation once more. Two rounds at most.
  async function pvAgain(setId, base, folder, branch, say, first) { if (!/fixed/.test(first || '') || forwardedOut) return first; const st = PV.sets.find((x) => x.id === setId); const frs = PV.root?.querySelector('.sl-pv-frames'); if (!st || !frs) return first;
    await pvSettled(); await pause(4000); const vs = st.variants.filter(pvShown); const images = [], findings = []; const pics = !!BR && !document.hidden; const was = { fit: PV.fit, zoom: PV.zoom, x: frs.scrollLeft, y: frs.scrollTop };
    if (pics) { PV.fit = false; PV.zoom = Math.min(1, (frs.clientWidth - PV_PAD * 2) / pvW()); pvLayout(); await pause(400); }
    try { for (const dev of ['desktop', 'phone']) await pvPiecesAt(dev, vs, st.made, frs, { images, findings, pictures: pics }); } finally { PV.fit = was.fit; PV.zoom = was.zoom; pvLayout(); frs.scrollLeft = was.x; frs.scrollTop = was.y; }
    if (!findings.length) { say('Looked again after the fix: the new looks hold.'); return `${first}; looked again, they hold`; }
    say('Looked again after the fix: the new looks still have something off, one more round…'); const second = await pvReviewRun(setId, base, folder, branch, say, { images, findings: findings.slice(0, 20) });
    return `${first}; looked again, ${String(second || 'stopped').replace(/^looked at, /, '')}`; }
  // a set's new code written again (its looks or blocks revised): the set's branch, from the page's ref, and its pull request
  async function pvCode(setId, base, folder, made, say) { const st = PV.sets.find((x) => x.id === setId);
    const w = await api('pages/code', { path: base, set: folder, pages: (st?.variants || []).map((v) => v.path), blocks: made.blocks || [], looks: (made.looks || []).map(({ block, class: cls, css, js, note }) => ({ block, class: cls, css, js, note })) }).catch((e) => ({ error: String(e?.message || e) }));
    if (w?.error) say(`Fixed, but its code not written again: ${esc(w.error)}`); else if (w?.branch) say(`Their code written again on ${esc(w.branch)}${w.pr ? `, <a href="${esc(w.pr)}" target="_blank" rel="noopener">its pull request</a> updated` : ''}.`); }
  // the review itself: the set's conversation looks (pictures and measures, or measures only) and fixes; the fixed pages are written again
  async function pvReviewRun(setId, base, folder, branch, say, { images, findings }) {
    let revised = null; await stream('variants/review', { setId, review: { images, findings: findings.slice(0, 20) } }, (ev) => { if (ev.type === 'tool') say(esc(ev.label)); else if (ev.type === 'result' && ev.entry.variant) say(`Fixed <b>${esc(ev.entry.variant.slug)}</b>: ${esc(ev.entry.variant.intent)}`); else if (ev.type === 'result' && !ev.entry.review && ev.entry.author === 'stardust' && !ev.entry.plans) say(esc(ev.entry.text)); else if (ev.type === 'revised') revised = ev; else if (ev.type === 'error') say(`The look stopped: ${esc(ev.message)}`); });
    // a look or a block revised after looking (no page changed): the set's pieces as revised, its record written again (each variant's own
    // page draws them from it) and every frame drawn again with them
    const was = PV.sets.find((x) => x.id === setId)?.made; const lookFix = !!revised?.made && JSON.stringify(revised.made) !== JSON.stringify(was || null);
    if (!forwardedOut && lookFix && branch) await pvCode(setId, base, folder, revised.made, say); // the set's branch written again with them
    if (!forwardedOut && lookFix && !revised.pages?.length) { const r = await api('variants/written', { setId, urls: {}, ...(branch ? { branch } : {}) }).catch(() => null); PV.sets = r?.sets || PV.sets.map((x) => (x.id === setId ? { ...x, made: revised.made } : x));
      pvFrames(); PV.root?.querySelectorAll('.sl-pv-frame').forEach((el) => pvDress(el)); say('Fixed after looking: the new looks drawn again in every frame.'); track('review', { variants: true, looks: true }); return 'looked at, its new looks fixed'; }
    if (forwardedOut || !revised?.pages?.length) { if (revised) { say('Nothing changed after looking.'); return 'looked at, nothing to change'; } return ''; }
    // a revised draft is drawn again from its new document; only a variant already saved to DA is written again
    const toWrite = revised.pages.filter((x) => !x.draft); if (!toWrite.length) { const r = await api('variants', {}, 'GET').catch(() => null); PV.sets = r?.sets || PV.sets; pvDrafts.clear(); PV.bust = Date.now(); pvFrames(); say(`Fixed after looking: ${revised.pages.length} draft${revised.pages.length === 1 ? '' : 's'} drawn again.`); track('review', { variants: true, fixed: revised.pages.length }); return `looked at, ${revised.pages.length} fixed`; }
    const w = await api('pages/write', { path: base, set: folder, pages: toWrite.map((x) => ({ path: x.path, html: x.html })), blocks: [] }).catch((e) => ({ error: String(e?.message || e) }));
    if (w?.error) return say(`Fixed, but not written: ${esc(w.error)}`); const r = await api('variants/written', { setId, urls: w.urls || {}, branch }).catch(() => null); PV.sets = r?.sets || PV.sets; PV.bust = Date.now(); pvFrames();
    say(`Written again: ${revised.pages.length} fixed after looking.`); track('review', { variants: true, fixed: revised.pages.length }); return `looked at, ${revised.pages.length} fixed`; }
  // The site's design system (menu, Design system): what Stardust follows here (read from the site's repository, or uploaded for the site), and
  // a design/ folder uploaded from this computer, kept by Stardust for the site so everyone working on it gets it; or the uploaded one removed.
  async function dsOpen() { if (forwardedOut || XR.ds) return; xrAskBarClose(); const d = document.createElement('div'); d.className = 'npdlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Design system'); XR.ds = d;
    const close = () => { d.remove(); XR.ds = null; }; xl.append(d);
    const draw = async (note = '') => { d.innerHTML = '<h2>Design system</h2><p class="np-note">Reading it…</p>'; await designReady(); const st = await api('design/state', {}).catch((e) => ({ error: String(e?.message || e) })); if (forwardedOut || !XR.ds) return;
      const when = (x) => { try { return new Date(x).toLocaleDateString(); } catch { return ''; } };
      const what = st.error ? `It could not be read: ${esc(st.error)}` : st.state === 'read' ? `Stardust follows <b>${esc(st.name || 'its design system')}</b>${st.from === 'upload' ? ', uploaded for this site' : st.from === 'repo' ? ", from the site's repository" : st.from === 'browser' ? ", from the site's repository (read by the extension)" : ''}: ${st.tokens} tokens, ${st.contracts} block contracts.`
        : st.state === 'no-source' ? "None yet: the site's repository cannot be read without your GitHub token (the extension's options), and none was uploaded." : st.state === 'none' ? 'None: the site has no design/ folder, and none was uploaded.' : `It could not be read (${esc(st.state)}).`;
      d.innerHTML = `<h2>Design system</h2><p>${what}</p>${st.upload ? `<p class="np-note">Uploaded by ${esc(st.upload.by)} on ${esc(when(st.upload.at))}: ${st.upload.files} files. Everyone working on ${esc(st.site || 'this site')} in Stardust gets it${st.from === 'repo' ? ", but the site's own repository comes first" : ''}.</p>` : ''}${note ? `<p class="np-note">${note}</p>` : ''}
        <p class="np-note">Upload a design/ folder (DESIGN.md, PRODUCT.md, tokens/, components/) to have Stardust follow it on ${esc(st.site || 'this site')}, for everyone working on it.</p>
        <div class="np-acts">${st.upload ? '<button type="button" data-ds="remove">Remove the uploaded one</button>' : ''}<span class="sp"></span><button type="button" data-ds="close">Close</button><button type="button" class="go" data-ds="pick">Upload a design/ folder</button></div><input type="file" webkitdirectory multiple hidden>`;
      const pick = d.querySelector('input[type=file]'); d.querySelector('[data-ds=close]').onclick = close; d.querySelector('[data-ds=pick]').onclick = () => pick.click();
      const rm = d.querySelector('[data-ds=remove]'); if (rm) rm.onclick = async () => { await api('design/remove', {}).catch(() => {}); dsChanged(); draw('The uploaded design system was removed.'); };
      pick.onchange = async () => { const list = [...pick.files].filter((f) => /\.(md|json)$/i.test(f.name) && f.size < 400000); if (!list.length) return draw('That folder has no design system files (.md, .json).');
        const files = {}; for (const f of list) { const rel = (f.webkitRelativePath || f.name).split('/'); const at = rel.indexOf('design'); files[(at >= 0 ? rel.slice(at + 1) : rel.slice(1)).join('/') || f.name] = await f.text(); }
        const r = await api('design/upload', { files }).catch((e) => ({ error: String(e?.message || e) })); if (forwardedOut) return;
        if (r.error) return draw(`Not uploaded: ${esc(r.error)}`); dsChanged(); track('design-upload', { files: r.counts.files, tokens: r.counts.tokens, contracts: r.counts.contracts });
        draw(`Uploaded: ${r.counts.files} files, ${r.counts.tokens} tokens, ${r.counts.contracts} block contracts.${r.left.length ? ` Left out (not part of a design system): ${esc(r.left.slice(0, 5).join(', '))}.` : ''}`); }; };
    draw(); track('design', { open: true }); }
  // what was read from the design system is read again (the canvas's block list and properties)
  function dsChanged() { DS_SAID.clear?.(); if (CV.on) { CV.contracts = {}; cvBlockItems.p = null; CV.navReload?.(); cvDocs(); } }
  // New page (GENERATION.md use case 1): the creator's intent and files (up to 20), and the path it takes (under this page, its slug from the
  // first words; from the home page, at the top), shown and editable: the dialog is the confirmation. Stardust makes it (the engine, in a thread
  // of this page: the blocks it needs, then the document); then it is written: the DA page with its images, previewed, never published, and its
  // new blocks on a branch of their own (with the designer's GitHub token; else they stay in Stardust, drawn live, until a version is saved).
  const npSlug = (txt) => String(txt || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').split('-').filter(Boolean).slice(0, 6).join('-').slice(0, 60).replace(/-+$/, '') || 'new-page';
  const npBase = () => location.pathname.replace(/\.html$/, '').replace(/\/index$/, '').replace(/\/+$/, '');
  const PAGE_PATH = /^\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
  async function npFree(path) { for (let k = 1; k < 20; k += 1) { const p = k === 1 ? path : `${path}-${k}`; const r = await fetch(`${p}.plain.html`, { method: 'HEAD', cache: 'no-store' }).catch(() => null); if (!r || r.status === 404) return p; } return `${path}-${Date.now().toString(36)}`; }
  // A new page's draft (its thread keeps it): opened on the page it was started from (?sl-np=<thread>), drawn as the new page; written to DA on
  // request (pages/write: the document, its attached images, its new blocks on a branch of their own), and the writing recorded (page/written)
  const npDraftHref = (threadId) => { const u = new URL(location.href); for (const k of ['sl-variants', 'sl-draft', 'sl-df', 'sl-np']) u.searchParams.delete(k); u.hash = ''; u.searchParams.set('sl-np', threadId); return u.href; };
  async function npSave(threadId) { const x = await api('page/draft', { threadId }).catch((e) => ({ error: String(e?.message || e) })); if (x?.error || !x?.html) return { error: x?.error || 'That new page is not there any more.' };
    const w = await api('pages/write', { path: x.path, html: x.html, images: x.images || [], blocks: x.blocks || [] }).catch((e) => ({ error: String(e?.message || e) })); if (w?.error) return w;
    const r = await api('page/written', { threadId, href: w.url, ...(w.branch ? { branch: w.branch } : {}) }).catch(() => null);
    const t = S.threads.find((y) => y.id === threadId); const e = t && [...t.entries].reverse().find((y) => y.newPage && !y.newPage.replacedBy); if (e && r?.written) { e.newPage.written = r.written; render(); }
    track('newpage', { saved: true, blocks: (x.blocks || []).length, images: (x.images || []).length, branch: !!w.branch }); return w; }
  // in the new page's thread: its draft, opened or saved from there; once written, where
  const npHtml = (t, e) => { const np = e.newPage; if (!np?.html || np.replacedBy || CV.on) return '';
    return np.written ? `<p class="npl">Written: <a href="${esc(np.written.url)}" target="_blank" rel="noopener">open ${esc(np.path)}</a></p>`
      : `<p class="npl"><a href="${esc(npDraftHref(t.id))}" target="_blank" rel="noopener">Open the draft of ${esc(np.path)} ↗</a> <button type="button" data-npsave="${esc(t.id)}">Save to DA</button></p>`; };
  function npOpen() { if (forwardedOut || XR.np) return; xrAskBarClose(); const t = { id: `np_${Date.now()}` }; S.attach[t.id] = [];
    const d = document.createElement('div'); d.className = 'npdlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'New page'); let edited = false;
    d.innerHTML = `<h2>New page</h2><textarea placeholder="What the page is for, and the words it should say: paste them, or attach files (text, PDF, images). Stardust keeps your words as they are." aria-label="What the page is for"></textarea>
      <div class="np-files"></div><label class="np-path">Path <input type="text" spellcheck="false" aria-label="The new page's path" value="${esc(`${npBase()}/new-page`)}"></label>
      <p class="np-note">Stardust makes it as a draft, drawn on this page for you to look at. Save it to DA when you are happy with it: it is written there and previewed, never published, and blocks the page needs that the site lacks go on a branch of their own.</p>
      <ul class="np-log" hidden></ul><div class="np-acts"><button type="button" data-np="attach">Attach files</button><span class="sp"></span><button type="button" data-np="cancel">Cancel</button><button type="button" class="go" data-np="go">Make the page</button></div><input type="file" multiple hidden>`;
    const ta = d.querySelector('textarea'), path = d.querySelector('.np-path input'), files = d.querySelector('.np-files'), log = d.querySelector('.np-log'), pick = d.querySelector('input[type=file]'), go = d.querySelector('[data-np=go]');
    const drawFiles = () => { files.innerHTML = (S.attach[t.id] || []).map((id) => S.files?.[id]).filter(Boolean).map((f) => `<span class="${f.pending ? 'pending' : ''}">${esc(f.label)}${fileAsChip(f.id, 'newpage')}</span>`).join(''); fileAsBind(files, 'newpage', drawFiles); };
    ta.oninput = () => { if (!edited) path.value = `${npBase()}/${npSlug(ta.value.split(/\n/)[0])}`; }; path.oninput = () => { edited = true; };
    for (const el of [ta, path]) el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
    d.querySelector('[data-np=attach]').onclick = () => pick.click(); pick.onchange = () => { attachFiles(t, [...pick.files], 20, drawFiles); pick.value = ''; };
    const close = () => { d.remove(); XR.np = null; delete S.attach[t.id]; }; d.querySelector('[data-np=cancel]').onclick = close;
    const say = (html) => { log.hidden = false; log.insertAdjacentHTML('beforeend', `<li>${html}</li>`); log.scrollTop = log.scrollHeight; };
    go.onclick = async () => { const intent = ta.value.trim(); if (!intent) return ta.focus(); let p = path.value.trim().replace(/\/+$/, ''); if (!PAGE_PATH.test(p)) { toast('The path: lowercase words joined by hyphens, starting with /.', 5000); return path.focus(); }
      if ((S.attach[t.id] || []).some((id) => S.files?.[id]?.pending)) { toast('The files are still being read.', 3000); return; }
      go.disabled = true; ta.readOnly = true; path.readOnly = true; const free = await npFree(p); if (free !== p) { say(`A page is at ${esc(p)} already: this one takes <b>${esc(free)}</b>.`); p = free; path.value = p; }
      const made = [...new Map((S.site || []).filter((c) => c.block?.name && c.shown !== false).map((c) => [c.block.name, { name: c.block.name, title: c.block.title || '', sample: c.block.sample || '' }])).values()].slice(-12);
      let th = null; const entries = []; let failed = '';
      await designReady(); await stream('page/new', { intent, path: p, refs: S.attach[t.id] || [], refsAs: refsAsOf(S.attach[t.id], 'newpage'), blocks: cvSiteBlocks(), made }, (ev) => { if (ev.type === 'thread') { th = ev.thread; S.threads.push({ ...th }); render(); say('Reading the site and its design system…'); }
        else if (ev.type === 'tool') say(esc(ev.label)); else if (ev.type === 'result') { entries.push(ev.entry);
          { const tt = th && S.threads.find((x) => x.id === th.id); if (tt && !tt.entries.some((x) => x.id === ev.entry.id)) { tt.entries.push(ev.entry); render(); } } // its card shows the run as it goes (the draft's actions with the page)
          if (ev.entry.newPage) say(`<b>${esc(ev.entry.newPage.title)}</b>: ${esc(ev.entry.text)}`); else if (ev.entry.proposal?.block) say(`New block <b>${esc(ev.entry.proposal.block.name)}</b>: ${esc(ev.entry.proposal.block.note || '')}`); else say(esc(ev.entry.text)); }
        else if (ev.type === 'error') failed = ev.message; });
      if (forwardedOut) return; const np = [...entries].reverse().find((e) => e.newPage)?.newPage; if (!np) { say(failed ? `It stopped: ${esc(failed)}` : 'No page was made.'); go.disabled = false; ta.readOnly = false; path.readOnly = false; return; }
      // a draft: nothing is written until the creator saves it (its thread keeps it: it can be opened and saved from there later)
      window.__slNewPage = { path: np.path, threadId: th?.id || null }; // for tests
      const acts = d.querySelector('.np-acts'); const draftActs = () => { acts.innerHTML = `<p class="np-done">A draft, not written to DA yet.</p><span class="sp"></span><button type="button" data-np="open">Open draft ↗</button><button type="button" data-np="close">Close</button><button type="button" class="go" data-np="save">Save to DA</button>`;
        acts.querySelector('[data-np=open]').onclick = () => window.open(npDraftHref(th.id), '_blank', 'noopener'); acts.querySelector('[data-np=close]').onclick = close; acts.querySelector('[data-np=save]').onclick = async (ev) => { ev.target.disabled = true; say('Writing it…'); const w = await npSave(th.id); if (forwardedOut) return;
          if (w?.error) { say(`Not written: ${esc(w.error)}`); ev.target.disabled = false; return; } for (const l of w.left || []) say(esc(l));
          acts.innerHTML = `<p class="np-done">Written and previewed${w.branch ? `, its new blocks on ${esc(w.branch)}` : ''}: <a href="${esc(w.url)}" target="_blank" rel="noopener">open ${esc(np.path)}</a></p><span class="sp"></span><button type="button" data-np="close">Close</button>`;
          acts.querySelector('[data-np=close]').onclick = close; }; };
      if (!th?.id) { say('It was made, but its thread is not there to keep it as a draft.'); go.disabled = false; return; }
      draftActs(); say(`A draft of <b>${esc(np.path)}</b>: open it to look at it, save it to DA when you are happy with it.`); track('newpage', { blocks: np.blocks.length, images: np.images.length, draft: true }); };
    xl.append(d); XR.np = d; setTimeout(() => ta.focus(), 0); track('newpage', { open: true }); }
  // the toolbar's Ask (AWT's ✦ Ask): a request about the whole page, no part selected; ⌘K opens and closes it. Sent, it is a comment on the
  // page (main, else the body) whose first request is the words; that comment's card goes on from there, as for a part. On a block's canvas
  // the page is the block: the comment is on the block in view (the first frame), so Stardust reads its code and can make it a new look.
  const cvBlockInView = () => { if (!CV.on || !CV.b) return null; const n = (BD.sel && bdNode(BD.sel)) || BD.model[0]; const f = n?.frame && !n.frame.failed ? n.frame : BD.model[0]?.frame; return f?.area.querySelector(`.${CSS.escape(CV.id)}`) || null; };
  // on the board the Ask bar says what it is about: the node selected, else the board's root
  const xrAskWhat = () => { const n = CV.on && CV.b ? (BD.sel && bdNode(BD.sel)) || BD.model[0] : null; return n ? `Ask about ${n.name}: a change, variants…` : null; };
  function xrAskBarScope() { const inp = XR.bar?.querySelector('input'); const w = xrAskWhat(); if (inp && w) { inp.placeholder = w; inp.setAttribute('aria-label', w); } }
  function xrAskBarClose() { XR.bar?.remove(); XR.bar = null; $('.ask')?.classList.remove('on'); }
  function xrAskBar() { if (forwardedOut) return; if (XR.bar) return xrAskBarClose(); xrDismiss();
    const b = document.createElement('div'); b.className = 'xaskbar'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Ask');
    const f = document.createElement('label'); f.className = 'xaf'; const ic = document.createElement('span'); ic.innerHTML = XI.svg(XI.ask, 15);
    const what = cvBlockInView() ? `this ${CV.b.name.toLowerCase()} block` : CV.on && CV.fresh ? 'the new block: what it is for, what it shows' : 'this page'; const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = xrAskWhat() || `Ask for a change to ${what}…`; inp.setAttribute('aria-label', xrAskWhat() || `Ask for a change to ${what}`);
    const k = document.createElement('kbd'); k.textContent = '↵'; f.append(ic, inp, k); b.append(f);
    inp.addEventListener('keydown', async (e) => { e.stopPropagation(); if (e.key === 'Escape') return xrAskBarClose(); if (e.key !== 'Enter' || e.isComposing) return; const v = inp.value.trim(); if (!v) return;
      xrAskBarClose(); track('ask-bar', { sent: true }); const n = cvBlockInView() || (CV.on && CV.fresh && document.getElementById('sl-cv-new')) || document.querySelector('main') || document.body; let t = null;
      // whatever stops the request before it is under way, the words are never lost: they wait in the card's box, with what went wrong
      try { await newThread(n, { x: 0.5, y: 0 }); t = S.threads[S.threads.length - 1]; if (t) await reply(t, v); }
      catch (er) { console.warn('[stardust live] ask', er); track('ask-bar', { failed: String(er?.message || er).slice(0, 120) }); toast(`The request did not go: ${String(er?.message || er).slice(0, 120)}. Your words are in the card: send them again.`, 7000); }
      if (t && !t.entries?.some((e) => e.author !== 'stardust')) { const box = cardNodes.get(t.id)?.el.querySelector('.reply textarea'); if (box && !box.value) { box.value = v; box.focus({ preventScroll: true }); } } });
    xl.append(b); XR.bar = b; $('.ask')?.classList.add('on'); xrAskBarPlace(); track('ask-bar', {}); inp.focus({ preventScroll: true }); }
  // centred over the toolbar, wherever the toolbar was dragged
  function xrAskBarPlace() { const b = XR.bar; if (!b) return; const r = bar.getBoundingClientRect(); const w = b.offsetWidth, h = b.offsetHeight;
    Object.assign(b.style, { left: `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) / UZ}px`, top: `${(r.top - h - 12 > 8 ? r.top - h - 12 : Math.min(r.bottom + 12, innerHeight - h - 8)) / UZ}px` }); }
  window.addEventListener('pointerdown', (e) => { if (XR.bar && !e.composedPath().some((x) => x === XR.bar || x?.classList?.contains?.('ask'))) xrAskBarClose(); }, true);
  window.addEventListener('resize', () => xrAskBarPlace());
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && S.visible && !forwardedOut) { e.preventDefault(); e.stopPropagation(); xrAskBar(); return; }
    if (e.key === 'Escape' && XR.bar) { e.preventDefault(); e.stopPropagation(); xrAskBarClose(); } }, true);
  // the card moves by its background (its names, its field and its buttons work as ever); a double-click sends it to the other side
  function xrDrag(c) { c.dataset.drag = '1'; const interactive = (t) => t.closest?.('button, a, input, select, textarea, label');
    const put = (x, y) => xrAt(c, x, y, 8);
    c.addEventListener('pointerdown', (e) => { if (e.button !== 0 || interactive(e.target)) return; const r = c.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; c.setPointerCapture(e.pointerId); c.classList.add('dragging');
      const move = (m) => put(m.clientX - dx, m.clientY - dy); const up = () => { c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.classList.remove('dragging'); };
      c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); e.preventDefault(); });
    c.addEventListener('dblclick', (e) => { if (interactive(e.target)) return; const r = c.getBoundingClientRect(); put(r.left + r.width / 2 > innerWidth / 2 ? 8 : innerWidth - r.width - 8, r.top); }); }
  // a press anywhere else in our UI (the toolbar, a comment) closes the card; a press on the page is a new pick (onClick pins it again)
  window.addEventListener('pointerdown', (e) => { if (!XR.card) return; const p = e.composedPath(); if (p.includes(XR.card) || p.includes(XR.sel?.box)) return; if (p.some(ours)) xrDismiss(); }, true);
  document.addEventListener('dblclick', () => { if (XR.card) xrDismiss(); }, true);
  addEventListener('scroll', () => { if (!XR.card) xrHoverOff(); }, { capture: true, passive: true });
  window.__slAskCard = { get open() { return !!XR.card; }, get level() { return XR.level ? { kind: XR.level.kind, label: XR.level.label } : null; }, get levels() { return XR.levels.map((x) => ({ kind: x.kind, label: x.label })); } }; // for tests

  /* ---------- render ---------- */
  // Every comment is a card in the column on the right, oldest at the top, newest at the bottom (where a new one opens): collapsed to its
  // first line and its Show switches, or expanded (any number at once). Cards are persistent nodes, so typing, scrolling and transitions
  // survive re-renders. The marks layer (pinNodes) holds the highlight of the elements commented on.
  const pinNodes = new Map(); const cardNodes = new Map(); const nowMs = () => performance.now();
  function render() { if (XR && (XR.card || XR.ghost) && !xrOn()) xrClear(); scheduleBg(); if (S.page) siteNudge(); if (CV.on) cvLooks(); const show = S.visible; { const n = S.threads.filter((t) => !t.draft && !isDock(t) && t.kind !== 'issue').length; $('.cmt').dataset.c = n && !S.comments ? String(n) : ''; } bar.classList.toggle('hidden', !show || !!S.barOff); { const sp = $('.spl'); sp.classList.toggle('on', !!S.split); sp.title = S.split ? 'Exit split view' : 'Split view: open a page beside this one'; } $('.views').classList.toggle('dirty', !!S.page && edited()); $('.sel').classList.toggle('on', S.select); $('.cmt').classList.toggle('on', S.comments); { const sv = $('.sv'), gm = S.svMode === 'gallery'; sv.classList.toggle('on', gm ? !!S.gal : !!S.save); const sig = S.svMode; if (sv.dataset.n !== sig) { sv.dataset.n = sig; sv.innerHTML = gm ? I.board : I.save; sv.title = gm ? 'Gallery: your references' : 'Save: pick parts of this page to keep, or drag them onto the page being redesigned'; } }
    paintDock(); const dk = dockId();
    if (!show || !(S.comments || S.select)) { if (S.edit) edClose(); pinsL.innerHTML = ''; pinNodes.clear(); cardsL.innerHTML = ''; for (const id of [...cardNodes.keys()]) if (id !== dk) cardNodes.delete(id); ui.classList.remove('focus'); return; }
    const seen = new Set(); const shown = new Set(); let due = 0; const order = [];
    S.threads.forEach((t) => { if (isDock(t) || !shows(t) || (t.kind === 'issue' && (t.device || 'mobile') !== RD.dev)) return; const p = pinPoint(t); if (!p) return; const first = t.entries[0];
      // memory suggestions all show as soon as they exist, wherever their element is (expanding one, or its dot, scrolls to it); several arrive one after the other
      const memo = !t.quiet && !t.draft && first && agentOf(first.author) !== 'designer';
      if (memo && !t._shown) { t._shown = true; t._delay = due++ * 160; }
      if (t.live && first) { const el = targetOf(t); if (el) { const top = el.getBoundingClientRect().top + (window.__lenis ? window.__lenis.scroll : scrollY); const idx = Math.min(t.live.depth.length - 1, Math.floor(top / (t.live.vh * t.live.grain))); const v = t.live.depth[idx]; first.text = v == null ? 'reach' : `≈${Math.round(v * 100)}% get here`; } }
      order.push(t); });
    order.sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
    for (const t of order) { mountCard(t); shown.add(t.id); }
    placeCards(); placeEdit(); tnBox(); tnhSync(); cpSync();
    scopeMarks(seen);
    for (const [id, node] of pinNodes) if (!seen.has(id)) { node.remove(); pinNodes.delete(id); }
    for (const [id, n] of cardNodes) if (!shown.has(id) && id !== dk) { n.el.remove(); cardNodes.delete(id); }
    // the column in timeline order; nodes move only when the order changed, so typing goes on undisturbed
    const nodes = order.map((t) => cardNodes.get(t.id).el); if (nodes.some((n, i) => cardsL.children[i] !== n)) { const f = root.activeElement; nodes.forEach((n) => cardsL.appendChild(n)); if (f && cardsL.contains(f)) f.focus({ preventScroll: true }); }
    for (const t of order) cardNodes.get(t.id).el.classList.toggle('lit', S.hoverE === t.id || S.flash === t.id);
    if (PH() && S.open && S.exp.has(S.open)) { const c = cardNodes.get(S.open)?.el, pr = cardsL.getBoundingClientRect(), r = c?.getBoundingClientRect(); if (r && r.top < pr.top) cardsL.scrollTop -= (pr.top - r.top) / UZ; }
    S.threads.forEach((t) => { t._new = false; }); }
  // The open comment's scope (its element, or each of its parts), marked by its corners and a faint line just outside it (kept inside the viewport, so a full-width element still shows them), clear of the element while it is edited; and what add-ons mark (hook marks).
  // They live in the pins layer, keyed like pins.
  function scopeMarks(seen) { const box = (key, r, cls, zoomed) => { const k = zoomed ? UZ : 1; let n = pinNodes.get(key); if (!n) { n = document.createElement('div'); pinsL.appendChild(n); pinNodes.set(key, n); } n.className = cls; Object.assign(n.style, { left: `${r.left / k}px`, top: `${r.top / k}px`, width: r.width ? `${r.width}px` : '', height: r.height ? `${r.height}px` : '' }); seen.add(key); return n; }; // pins are zoomed like the UI (÷ UZ), outlines follow the page
    const lit = S.threads.filter((t) => !isDock(t) && (S.exp.has(t.id) || S.hoverT === t.id || S.hoverE === t.id || S.flash === t.id)); const scope = lit.flatMap((t) => (t.selectors?.length > 1 ? t.selectors.map((x) => { try { return document.querySelector(x); } catch { return null; } }) : [targetOf(t)]));
    scope.forEach((el, i) => { if (!el) return; const r = el.getBoundingClientRect(); if (!(r.width || r.height) || r.bottom <= 0 || r.top >= innerHeight) return;
      const W = document.documentElement.clientWidth, l = Math.max(r.left, 7), t = Math.max(r.top, 7); box(`sel:${i}`, { left: l, top: t, width: Math.min(r.right, W - 7) - l, height: Math.min(r.bottom, innerHeight - 7) - t }, 'selbox'); });
    // an option of a card's reach switch under the pointer: what it reaches on this page, outlined the same way
    if (S.reachHl) { const t = S.threads.find((x) => x.id === S.reachHl.tid); if (t) reachEls(t, S.reachHl.level).forEach((el, i) => { const r = el.getBoundingClientRect(); if (!(r.width || r.height) || r.bottom <= 0 || r.top >= innerHeight) return;
      const W = document.documentElement.clientWidth, l = Math.max(r.left, 7), tp = Math.max(r.top, 7); box(`reach:${i}`, { left: l, top: tp, width: Math.min(r.right, W - 7) - l, height: Math.min(r.bottom, innerHeight - 7) - tp }, 'selbox'); }); }
    hooks('marks', { seen, box }); }
  // the clock for "0.3 s after it is visible" and for folding the first line back to the avatar
  setInterval(() => { if (!S.visible || !S.comments) return; const now = nowMs(); if (S.threads.some((t) => !t.quiet && !t.draft && t.entries[0] && agentOf(t.entries[0].author) !== 'designer' && (!t._shown || (t._wideUntil && t._wideUntil > now - 600)))) render(); }, 200);

  // The open card is rebuilt only when its content changes; otherwise it is just moved with its pin (no flicker on re-render).
  const cardKey = (t) => `${CV.links ? 'L' : ''}${CV.on ? 'C' : ''}${S.lib ? 'B' : ''}${S.reachV || 0}|${t.id}|${t.fix ? 'F' : ''}|${t.entries.length}|${t.entries.map((e) => `${e.proposal ? (usedIn(e.proposal) ? 'u' : 'n') + (P[e.proposal.id] ? 1 : 0) : ''}${hookHtml('entryKey', e)}${e.edit ? `e${e.edit.edits}${e.edit.live ? 'L' : ''}${e.text.length}` : ''}${e.tuners ? `t${e.tuners.length}${e.tunes || ''}` : ''}${e.tunote ? 'N' : ''}${e.checks ? 'K' : ''}`).join('')}|${t.resolved ? 1 : 0}|${S.edit?.tid === t.id ? 'E' : ''}|${S.working[t.id] ? (S.working[t.id].tuning ? `wt${S.working[t.id].tuning}` : 'w') : ''}|${S.views.length}|${S.viewId}|${S.strip[t.id] ? 's' : ''}${(S.attach[t.id] || []).join(',')}|${S.board.length}`;
  function mountCard(t) { const key = cardKey(t), cur = cardNodes.get(t.id); if (cur?.el?.isConnected && TN[t.id]?.scrub) return; // a tuner gesture is running (TUNERS.md): the card waits for its end
    if (cur && cur.key === key && cur.el.isConnected) { const min = !S.exp.has(t.id) && !isDock(t); if (cur.el.classList.contains('min') !== min) { cur.el.classList.toggle('min', min); cur.el.querySelector('.fold').title = min ? 'Expand' : 'Collapse'; } const pv = cur.el.querySelector('.hd .pv'); const txt = previewOf(t); if (pv && !S.working[t.id] && pv.textContent !== txt) pv.textContent = txt; const tb = cur.el.querySelector('.hd .ttl b'); if (tb && tb.textContent !== titleOf(t)) tb.textContent = titleOf(t); if (S.working[t.id]) { const th = cur.el.querySelector('.thinking'); if (th && th.textContent !== (S.working[t.id].thinking || '')) follow(t, th, () => { th.textContent = S.working[t.id].thinking || ''; }); } return; }
    const prev = cur?.el?.isConnected ? cur.el.querySelector('.reply textarea') : null; const typed = prev ? { v: prev.value, f: prev.matches(':focus') || host.shadowRoot?.activeElement === prev } : null;
    const c = card(t); if (isDock(t)) { dockCard(c, t, !!cur?.el?.isConnected); } else if (cur?.el?.isConnected) { c.classList.add('still'); cur.el.replaceWith(c); } else { if (t._delay) c.style.animationDelay = `${t._delay}ms`; cardsL.appendChild(c); }
    if (t._grow) { t._grow = false; requestAnimationFrame(() => revealCard(c)); } if (typed) { const inp = c.querySelector('.reply textarea'); if (inp) { inp.value = typed.v; if (typed.f) inp.focus({ preventScroll: true }); } } c._upd?.(); const en = c.querySelector('.entries'); en.scrollTop = S.scroll[t.id] ?? 1e6; cardNodes.set(t.id, { key, el: c }); }
  // The redesign conversation (the toolbar's Stardust, on a page with a prepared redesign): a comment card about the whole page, docked on the
  // toolbar like its other panels instead of in the column; ✕ closes it (the thread stays, and opens again from the same icon)
  const isDock = (t) => t.kind === 'redesign';
  const dockId = () => $('.startwrap > .card.docked')?._tid || null;
  function dockCard(c, t, still) { if (forwardedOut) return; c.classList.add('docked'); if (still) c.classList.add('still'); c.dataset.kind = 'stardust'; c._tid = t.id; c.classList.remove('min'); c.querySelector('.fold')?.remove(); c.querySelector('.res')?.remove();
    const x = c.querySelector('.del'); x.title = 'Close'; x.onclick = (e) => { e.stopPropagation(); startCard(''); };
    $('.startwrap').replaceChildren(c); const b = $('.rdz'); dock(c, b.getBoundingClientRect().width ? b : $('.more')); new ResizeObserver(() => { if (c.isConnected) { dock(c, c._from); if (PH()) placeCards(); } }).observe(c); }
  function paintDock() { const id = dockId(); if (!id) return; const t = S.threads.find((x) => x.id === id); if (!t || !S.visible) return startCard(''); mountCard(t); }
  async function redesignCard() { closeMenu(); if (dockId()) return startCard('');
    const r = await api('threads', { kind: 'redesign' }); if (forwardedOut) return; if (!r.thread) return toast(r.error || 'Could not open the redesign', 4000);
    let t = S.threads.find((x) => x.id === r.thread.id); if (t) Object.assign(t, r.thread); else S.threads.push((t = r.thread));
    S.exp.add(t.id); startCard(''); mountCard(t); cardNodes.get(t.id)?.el.querySelector('.reply textarea')?.focus({ preventScroll: true }); }
  // Where the column is. On a desktop, the top right corner (under the run card while there is one). On a phone, the sheet: the bottom edge,
  // above the toolbar and the panel docked on it (Real Usage Data, Fix the page, the run), at most about half the screen. One thing at a time:
  // while a comment is open the panel folds to its header (focus) so the comment has the room; a menu or the gallery puts the column away (over)
  function placeCards() { const rc = $('.runwrap .runcard');
    if (!PH()) { ui.classList.remove('focus', 'over'); Object.assign(cardsL.style, { top: rc ? `${rc.getBoundingClientRect().bottom / UZ + 8}px` : '', bottom: '', maxHeight: '' }); cardsL.style.removeProperty('--colh'); return; }
    ui.classList.toggle('focus', !!(S.open && S.exp.has(S.open) && cardNodes.has(S.open))); ui.classList.toggle('over', !!(S.menu || S.gal));
    const o = vp(), bt = bar.getBoundingClientRect().top - o.y; let top = bt; for (const el of [rc, $('.startwrap > *')]) { const r = el?.getBoundingClientRect(); if (r?.height) top = Math.min(top, r.top - o.y); }
    const h = Math.max(o.h * 0.55 - (bt - top), 140); Object.assign(cardsL.style, { top: 'auto', bottom: `${(o.h - top + 8) / UZ}px`, maxHeight: `${h / UZ}px` }); cardsL.style.setProperty('--colh', `${h / UZ}px`); }
  // a panel folded for an open comment (phone) comes back when its header is tapped: the comment folds instead
  const unfocus = () => { if (!PH() || !ui.classList.contains('focus') || !S.open) return false; S.exp.delete(S.open); S.open = null; dropDrafts(); render(); return true; };
  // a panel docked on the toolbar changes size (folds, grows with its steps): the column moves with it
  const stackRO = new ResizeObserver(() => { if (PH()) placeCards(); });
  // the column scrolls to show a card (a new comment, or one just opened); on a phone, its header first
  function revealCard(c) { const r = c.getBoundingClientRect(), pr = cardsL.getBoundingClientRect(); if (r.bottom > pr.bottom && !(PH() && r.height >= pr.height)) cardsL.scrollTop += (r.bottom - pr.bottom) / UZ; else if (r.top < pr.top || (PH() && r.top > pr.top)) cardsL.scrollTop -= (pr.top - r.top) / UZ; }
  function goTo(t) { const el = targetOf(t); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); S.flash = t.id; clearTimeout(goTo.t); goTo.t = setTimeout(() => { if (S.flash === t.id) { S.flash = null; render(); } }, 2000); render(); }
  // an opened comment brings its element on screen when it is not
  function showTarget(t) { const el = targetOf(t); if (!el) return; const r = el.getBoundingClientRect();
    if (PH()) { const o = vp(); if (r.top < o.y + 8 || r.top > o.y + o.h * 0.4) { const y = r.top + (window.__lenis ? window.__lenis.scroll : scrollY) - o.y - o.h * 0.1; if (window.__lenis?.scrollTo) window.__lenis.scrollTo(y); else window.scrollTo({ top: y, behavior: 'smooth' }); } return; }
    if (r.bottom < 80 || r.top > innerHeight - 80) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  // what the agent writes as it works stays in view: a thread at its end follows the text down (one scrolled up to read stays where it is)
  function follow(t, node, change) { change(); const en = node.closest('.entries'); if (en && S.stuck?.[t.id] !== false) en.scrollTop = en.scrollHeight; }
  const previewOf = (t) => { const f = t.entries[0]; if (isDock(t)) return 'Redesign this page'; return (t.quiet ? f?.text : topLine(f?.text)) || (t.draft ? topLine(typedIn(t)) || 'New comment' : 'Comment'); };
  // the thread's name in its card's header (as AWT's request card): the title of Stardust's latest answer, else "Request"
  const titleOf = (t) => t.title || (t.kind === 'redesign' ? 'This page' : 'Request');
  function card(t) { const c = document.createElement('div'); c.className = `card${t.resolved ? ' resolved' : ''}`;
    // collapsed, the card keeps its changes at hand: one switch per change, named by what it did
    const tgs = t.entries.map((e) => (e.proposal ? showTgl(`data-show="${e.proposal.id}"`, !!P[e.proposal.id], e.proposal.note || 'Show') : hookHtml('toggle', t, e))).join('');
    const entries = t.entries.map((e) => entryHtml(t, e)).join('') + (S.working[t.id] && !S.working[t.id].tuning ? workingHtml(S.working[t.id]) : '');
    if (!S.exp.has(t.id)) c.classList.add('min');
    c.innerHTML = `<div class="hd${t.resolved ? ' resolved' : ''}">${t.kind === 'issue' ? `<i class="st" style="background:${COL[t.status] || COL.grey}"></i>` : ''}<span class="ttl">${XI.svg(XI.ask, 16)}<b>${esc(titleOf(t))}</b></span><span class="pv">${S.working[t.id] ? '<span class="dots"><i></i><i></i><i></i></span>' : esc(previewOf(t))}</span><span class="sp"></span><button class="fold" title="${S.exp.has(t.id) ? 'Collapse' : 'Expand'}">${I.chev}</button><button class="res${t.resolved ? ' on' : ''}" title="${t.resolved ? 'Reopen' : 'Resolve'}">${I.check}</button><button class="del" title="Delete">${I.x}</button></div><div class="tgs">${tgs}</div><div class="entries">${entries}</div><div class="reply">${boardHtml(t)}${fsugHtml(t)}<div class="in"><textarea rows="2" placeholder="${(S.attach[t.id] || []).some((id) => !S.files?.[id]) ? 'What to infuse? Or just send' : (S.attach[t.id] || []).length ? 'What to do with it? Or just send' : t.entries.length ? 'Reply' : 'What would you like to do here?'}" ${S.working[t.id] ? 'disabled' : ''}></textarea><div class="tools"><button class="at" title="Attach an image, a PDF or a text file">${I.clip}</button>${S.board.length ? `<button class="bd" title="Your references">${I.save}</button>` : ''}${hookHtml('tools', t)}<span class="sp"></span>${reachHtml(t)}<button class="go" title="Send">${I.send}</button></div><input type="file" class="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.markdown,.csv,.json,.css,.html,.htm,.svg,.xml,.yaml,.yml" hidden></div></div>`;
    { const l = cmpLink(t); if (l) c.querySelector('.hd').insertAdjacentHTML('afterend', l); }
    // collapse to its first line and switches (the element stays highlighted until the pointer leaves it); a click anywhere on it, or the chevron, expands it again and brings its element on screen
    const fold = () => { const exp = !S.exp.has(t.id); if (exp) { S.exp.add(t.id); S.open = t.id; } else { S.exp.delete(t.id); if (S.open === t.id) S.open = null; S.hoverT = c.matches(':hover') ? t.id : null; }
      c.classList.toggle('min', !exp); c.querySelector('.fold').title = exp ? 'Collapse' : 'Expand'; if (exp) { c.querySelector('.entries').scrollTop = S.scroll[t.id] ?? 1e6; revealCard(c); showTarget(t); } if (!exp && dropDrafts()) S.hoverT = null; render(); };
    // ✕ deletes the comment, once confirmed in the card; its changes come off the page and out of every view
    c.querySelector('.del').onclick = (e) => { e.stopPropagation(); if (c.querySelector('.cf')) return; const changes = t.entries.some((x) => x.proposal);
      c.querySelector('.hd').insertAdjacentHTML('afterend', `<div class="cf"><span>${changes ? 'Delete this comment and its changes?' : 'Delete this comment?'}</span><button class="no">Cancel</button><button class="yes">Delete</button></div>`);
      c.querySelector('.cf .no').onclick = () => c.querySelector('.cf').remove(); c.querySelector('.cf .yes').onclick = () => deleteThread(t); };
    c.addEventListener('mouseenter', () => { if (touched()) return; if (c.classList.contains('min') && S.hoverT !== t.id) { S.hoverT = t.id; render(); } });
    c.addEventListener('mouseleave', () => { if (S.hoverT === t.id) { S.hoverT = null; render(); } });
    c.querySelector('.fold').onclick = (e) => { e.stopPropagation(); fold(); }; c.addEventListener('click', (e) => { if (c.classList.contains('min') && !e.target.closest('button')) fold(); });
    // a click anywhere in an expanded card makes it the open one: its handles take the page and ⌘Z is its
    c.addEventListener('pointerdown', () => { if (!c.classList.contains('min') && S.open !== t.id && !t.draft) { S.open = t.id; render(); } }, true);
    // the status dot takes the designer to the part of the page it is about: scrolled to, marked, its comment lit
    c.querySelectorAll('.hd .st, .issue i').forEach((d) => { d.title = 'Go to this part of the page'; d.onclick = (e) => { e.stopPropagation(); goTo(t); }; });
    c.querySelector('.res').onclick = async () => { if (t.draft) return; await keepLive(t.id); if (forwardedOut) return; const r = await api('thread/resolve', { threadId: t.id, resolved: !t.resolved }); if (forwardedOut) return; if (r.thread) Object.assign(t, r.thread); render(); };
    // two lines that grow with the text; Send shows once there is something to send (words, a reference or a file)
    const inp = c.querySelector('.reply textarea'); const inBox = c.querySelector('.reply .in');
    c._upd = () => { inp.style.height = 'auto'; inp.style.height = `${Math.min(inp.scrollHeight, 119)}px`; inBox.classList.toggle('has', !!(inp.value.trim() || (S.attach[t.id] || []).length)); };
    const send = () => { const v = inp.value.trim(); const refs = S.attach[t.id] || []; if (v || refs.length) { inp.value = ''; c._upd(); delete S.attach[t.id]; delete S.strip[t.id]; reply(t, v, refs); } };
    wireBoard(c, t); tnWire(c, t); inp.oninput = c._upd; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } e.stopPropagation(); }; c.querySelector('.go').onclick = send; c._upd();
    c.querySelectorAll('[data-why]').forEach((b) => { b.onclick = () => { const w = b.parentNode.querySelector('.why'); w.classList.toggle('hidden'); b.textContent = w.classList.contains('hidden') ? 'Why' : 'Hide'; }; });
    const ph0 = inp.placeholder; const rdPh = () => { if (c.querySelector('[data-rdopt]')) inp.placeholder = S.rdOpt[t.id] === 'craft' ? 'Which direction? In your words' : ph0; }; rdPh();
    c.querySelectorAll('[data-rdopt]').forEach((b) => { b.onclick = () => { S.rdOpt[t.id] = b.dataset.rdopt; c.querySelectorAll('[data-rdopt]').forEach((x) => x.classList.toggle('on', x === b)); rdPh(); }; });
    const words = () => t.entries.filter((e) => agentOf(e.author) === 'designer').map((e) => e.text).join(' ').trim().slice(0, 240) || null;
    c.querySelectorAll('[data-redesign]').forEach((b) => { b.onclick = () => (S.rdOpt[t.id] === 'craft' ? toast('Crafting a new design is not built yet.', 3500) : S.page?.run ? directRun(words()) : redesignRun({ ...S.page?.redesign, ...t.entries.find((x) => x.redesign)?.redesign })); });
    // how far the next change reaches: the pick holds for the comment; hovering an option outlines what it reaches on this page
    c.querySelectorAll('[data-reach]').forEach((b) => { b.onclick = () => { const was = reachLevel(t); S.reach[t.id] = b.dataset.reach; c.querySelectorAll('[data-reach]').forEach((x) => x.classList.toggle('on', x === b)); if (was !== b.dataset.reach) rescope(t, b.dataset.reach); };
      b.onmouseenter = () => { if (touched()) return; S.reachHl = { tid: t.id, level: b.dataset.reach }; render(); }; b.onmouseleave = () => { if (S.reachHl?.tid === t.id) { S.reachHl = null; render(); } }; });
    c.querySelectorAll('[data-use]').forEach((b) => { b.onclick = () => use(t, b.dataset.use); });
    c.querySelectorAll('[data-sug]').forEach((b) => { b.onclick = () => reply(t, b.dataset.sug); });
    c.querySelectorAll('[data-npsave]').forEach((b) => { b.onclick = async () => { b.disabled = true; b.textContent = 'Writing…'; const w = await npSave(b.dataset.npsave); if (w?.error) { b.disabled = false; b.textContent = 'Save to DA'; toast(`Not written: ${w.error}`, 6000); } else toast(`Written and previewed: ${w.url}`, 5000); }; });
    c.querySelectorAll('[data-show]').forEach((b) => { b.onclick = (ev) => { if (c.classList.contains('min') && !ev.target.closest('.tgl')) { openThread(t); return; } setShown({ [b.dataset.show]: !P[b.dataset.show] }); }; });
    c.querySelectorAll('img[data-src]').forEach(async (im) => { const src = await imgUrl(im.dataset.src); if (src && (!forwardedOut || !apiAddress(src))) setImageSrc(im, src); });
    const en = c.querySelector('.entries'); en.addEventListener('scroll', () => { S.scroll[t.id] = en.scrollTop; if (Date.now() - (en._user || 0) < 800) (S.stuck = S.stuck || {})[t.id] = en.scrollHeight - en.scrollTop - en.clientHeight < 48; }, { passive: true });
    // only the designer's own scrolling decides whether the thread follows its end (our jumps to the end, and content growing, don't)
    for (const ty of ['wheel', 'touchmove', 'pointerdown', 'keydown']) en.addEventListener(ty, () => { en._user = Date.now(); }, { passive: true });
    en.addEventListener('load', () => { if (S.stuck?.[t.id] !== false) en.scrollTop = en.scrollHeight; }, true);
    // the wheel scrolls the thread, then the column; never the page behind
    const edge = (el, dy) => (el.scrollTop <= 0 && dy < 0) || (el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && dy > 0);
    for (const ev of ['wheel', 'touchmove', 'touchstart']) c.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'wheel' && (edge(en, e.deltaY) || !e.composedPath().includes(en)) && edge(cardsL, e.deltaY)) e.preventDefault(); }, { passive: false });
    return c; }
  // Who is working shows only once known: until then the dots alone (no avatar that could turn out wrong).
  const workingHtml = (w) => `<div class="en work${w.agent ? '' : ' pending'}"><span class="wav">${w.agent ? avatar(w.agent) : '<span class="av ghost"></span>'}</span><div class="b"><div class="who"><b>${w.agent ? nameOf(w.agent) : '&nbsp;'}</b></div><p><span class="dots"><i></i><i></i><i></i></span></p><div class="thinking">${esc(w.thinking || '')}</div></div></div>`;
  function setAgent(t, agent) { const w = S.working[t.id]; if (!w || w.agent === agent) return; w.agent = agent; const el = cardNodes.get(t.id)?.el.querySelector('.en.work'); if (!el) return;
    el.classList.remove('pending'); el.querySelector('.wav').innerHTML = avatar(agent); const b = el.querySelector('.who b'); b.textContent = nameOf(agent); el.classList.add('known'); }
  // requests that fit the part, written by the model when a comment opens on it (API route suggest, about a second): three chips over the
  // empty box, a click sends that request; only during the first three requests of a browser (sl:asks), never once the designer types
  const fsugOn = (t) => !!t.draft && !t.entries.length && !S.working[t.id] && !(S.attach[t.id] || []).length && Number(localStorage.getItem('sl:asks') || 0) < 3;
  const fsugInner = (g) => (g.state === 'wait' ? '<span class="dots"><i></i><i></i><i></i></span>' : g.list.map((x) => `<button type="button">${esc(x)}</button>`).join(''));
  const fsugHtml = (t) => (fsugOn(t) && t._sug && t._sug.state !== 'none' ? `<div class="fsug${t._sug.state === 'wait' ? ' wait' : ''}">${fsugInner(t._sug)}</div>` : '');
  function fsugPaint(t) { const c = cardNodes.get(t.id)?.el; const box = c?.querySelector('.fsug'); if (!box) return; const g = t._sug; if (!g || g.state !== 'ok' || !fsugOn(t) || c.querySelector('.reply textarea')?.value.trim()) { box.remove(); return; } box.classList.remove('wait'); box.innerHTML = fsugInner(g); }
  function fsugLoad(t) { if (t._sug || !fsugOn(t) || !S.page) return; const el = targetOf(t); if (!el || ours(el)) return; const g = t._sug = { state: 'wait', list: [] }; const html = (el.outerHTML.length > 6000 ? compactHtml(el) : el.outerHTML).slice(0, 6000);
    const end = () => { if (forwardedOut) return; if (g.state === 'wait') g.state = 'none'; fsugPaint(t); }; setTimeout(end, 9000);
    api('suggest', { part: partName(el).text, html }).then((r) => { if (forwardedOut || g.state !== 'wait') return; g.list = (Array.isArray(r?.suggest) ? r.suggest : []).filter((x) => typeof x === 'string').slice(0, 3); g.state = g.list.length ? 'ok' : 'none'; fsugPaint(t); }, end); }
  const showTgl = (attr, on, label = 'Show') => `<button class="sh" ${attr} title="${on ? 'On the page: switch off to hide it' : 'Off the page: switch on to show it'}"><span class="lb">${esc(label)}</span><span class="tgl${on ? ' on' : ''}"><i></i></span></button>`;
  function entryHtml(t, e) { const pr = e.proposal; let acts = '';
    // adding a change to a view (use()) is off for now: a change only shows or hides
    if (pr) acts = `<div class="acts">${showTgl(`data-show="${pr.id}"`, !!P[pr.id])}${pr.reach ? `<span class="rl">${esc(reachLabel(pr.reach))}</span>${reachNote(pr)}` : ''}${pr.replacedBy && !P[pr.id] ? '<span class="rl" title="A later change in this thread took its place. Switch it on to bring it back.">Replaced</span>' : ''}</div>`;
    const why = e.why ? `<button class="link" data-why>Why</button><div class="why hidden">${esc(e.why)}</div>` : '';
    if (e.redesign) { const [nm, from] = String(e.redesign.name || '').split(/ \((.*)\)$/); const pick = S.rdOpt[t.id] || 'design';
      acts = `<div class="rd"><button class="opt${pick === 'design' ? ' on' : ''}" data-rdopt="design"><img data-src="${esc(e.redesign.thumbnail.startsWith('http') ? e.redesign.thumbnail : assetAddress(e.redesign.thumbnail))}" alt=""><span class="tx"><b>${esc(nm)}</b><span class="sub">${esc(from ? from.charAt(0).toUpperCase() + from.slice(1) : 'Made for this site')}</span></span></button><button class="opt${pick === 'craft' ? ' on' : ''}" data-rdopt="craft"><span class="ic">${MARK(22)}</span><span class="tx"><b>A new design</b><span class="sub">Crafted by Stardust for this page &middot; soon</span></span></button><div class="acts"><button data-redesign="${esc(e.redesign.draftUrl)}">Redesign this page</button></div></div>`; }
    const first = t.kind === 'issue' && t.entries[0] === e; const head = first ? `<div class="issue"><i style="background:${COL[t.status] || COL.grey}"></i><b>${esc(t.title || '')}</b><span class="dev">${devName(t.device || 'mobile')}</span></div>` : '';
    // an add-on's own entries (a stretch of work in another tool, an image edited there)
    { const own = hookFirst('entry', t, e, acts); if (own) return own; }
    // a stretch of edits on the page (EDIT.md): the net change, one line per part (live while the panel is open)
    if (e.edit) { const f = e.edit; const ls = f.lines || []; const more = ls.length > 6 ? `<li class="more">+${ls.length - 6} more</li>` : '';
      return `<div class="en">${avatar(e.author)}<div class="b"><div class="who"><b>${nameOf(e.author)}</b><span class="src">${f.live ? 'Editing on the page' : 'Edited on the page'}</span><time>${ago(e.updatedAt || e.at)}</time></div>${ls.length ? `<ul class="fgl">${ls.slice(0, 6).map((l) => `<li>${esc(l)}</li>`).join('')}${more}</ul>` : `<p>${esc(e.text)}</p>`}<div class="fgm">${f.edits} edit${f.edits === 1 ? '' : 's'}</div>${acts}</div></div>`; }
    if (e.review) return `<div class="en review">${avatar('stardust')}<div class="b"><div class="who"><b>Stardust</b><time>${ago(e.at)}</time></div><p class="rv">Looked at the result as drawn, to fix what is off.</p></div></div>`;
    return `<div class="en${S.fresh?.has(e.id) ? ' fresh' : ''}">${avatar(e.author)}<div class="b"><div class="who"><b>${nameOf(e.author)}</b><time>${ago(e.at)}</time></div>${head}${e.refs?.length ? `<div class="refs">${e.refs.map((r) => `<figure>${r.thumb ? `<img src="${boardThumb(r)}" alt="">` : `<span class="fi">${I.file}</span>`}<figcaption title="${esc(r.file ? r.label : r.host)}">${esc(r.file ? r.label : r.host)}</figcaption></figure>`).join('')}</div>` : ''}<div class="${e.kind === 'impact' ? 'impact' : ''}"><p>${e.kind === 'impact' ? `<span class="kind">${e.basis === 'prepared' ? 'Read from the site:' : 'Estimated:'}</span>` : ''}${esc(e.text)}</p></div>${dsChecks(e)}${planHtml(e)}${handoffLink(e, t)}${npHtml(t, e)}${why}${ckActs(t, e)}${tnHtml(t, e)}${S.working[t.id]?.tuning === e.id ? `<div class="tnr tnw"><span class="dots"><i></i><i></i><i></i></span><span class="lbl">${esc(S.working[t.id].thinking || 'Finding what to tune…')}</span></div>` : ''}${acts}${sugHtml(t, e)}</div></div>`; }
  // the next step the agent offers, under the thread's last answer only: a click sends it as the designer's reply
  const sugHtml = (t, e) => (e.suggest?.length && t.entries[t.entries.length - 1] === e && !S.working[t.id] && !t.resolved ? `<div class="sug">${e.suggest.map((s) => `<button data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '');

  /* ---------- the page map: what Stardust knows of the page beyond the pinned element ----------
     An outline of every section (selector, blocks, headings, position, items), and the HTML + CSS of the pinned element's
     section and its neighbours. About 3–6k tokens; it lets a designer say "the two cards below the hero" from any thread. */
  const mapSections = () => { const main = document.querySelector('main'); let secs = main ? [...main.querySelectorAll(':scope > .section')] : [];
    if (!secs.length) secs = pageBlocks().map((b) => b.el); return secs.filter((x) => x.getBoundingClientRect().height > 20 && !ours(x)); };
  // long markup made readable instead of clipped: a run of like siblings (cards, tab panels, list items) keeps its first in full and the
  // rest as one line each (classes, the attributes that tell them apart, heading), so the model knows they are there and how to reach them
  const sig = (el) => `${el.localName}.${[...el.classList].filter((c) => !/^(active|is-|has-|anim-|sl-)/.test(c) && !/--active$/.test(c)).sort().join('.')}`;
  function compactHtml(el) { const c = el.cloneNode(true);
    const brief = (k) => `<${sig(k)}${k.id ? `#${k.id}` : ''}${[...k.attributes].filter((a) => /^(data-tab|aria-label|aria-selected|hidden)$/.test(a.name)).map((a) => `[${a.name}${a.value ? `="${a.value}"` : ''}]`).join('')}> "${(k.querySelector('h1,h2,h3,h4,h5,h6')?.textContent || k.textContent).replace(/\s+/g, ' ').trim().slice(0, 50)}"`;
    const walk = (node) => { const kids = [...node.children]; for (let i = 0; i < kids.length;) { let j = i + 1; while (j < kids.length && sig(kids[j]) === sig(kids[i])) j += 1;
      if (j - i >= 3 || (j - i === 2 && kids[i].outerHTML.length > 1500)) { const rest = kids.slice(i + 1, j); const line = rest.map(brief).join(' · ').replace(/--/g, '—');
        rest.forEach((k) => k.remove()); kids[i].after(document.createComment(` ${rest.length} more like the one above, same structure: ${line} `)); walk(kids[i]); }
      else for (let k = i; k < j; k += 1) walk(kids[k]); i = j; } };
    walk(c); return c.outerHTML; }
  const lean = (html, n) => { const h = html.replace(/<svg\b[\s\S]*?<\/svg>/gi, '<svg/>').replace(/\s(srcset|sizes|data-[\w-]+-status|loading|decoding|fetchpriority)="[^"]*"/gi, '').replace(/="data:[^"]{60,}"/g, '="data:…"').replace(/\s{2,}/g, ' ');
    return h.length > n ? `${h.slice(0, n)}…(clipped)` : h; };
  // how the page is tied together, measured here: what overlaps what, sticky scroll stages, what fades in, what its script drives.
  // Stardust reads it to know what can move where (and how a tab is switched).
  const secLabel = (el) => { const t = el.querySelector?.('h1,h2,h3,h4')?.textContent.replace(/\s+/g, ' ').trim(); return t ? `the "${t.slice(0, 40)}" section` : `\`${selectorFor(el)}\``; };
  const clsOf = (x) => (typeof x.className === 'string' ? x.className : '');
  function wiring(sec, prev) { const out = []; const r = sec.getBoundingClientRect();
    if (prev) { const over = Math.round(prev.getBoundingClientRect().bottom - r.top); if (over > 20) out.push(`slides ${over}px over the end of the section above (${secLabel(prev)}): the two are one unit, nothing goes between them`); }
    const els = [sec, ...sec.querySelectorAll('*')].slice(0, 800);
    const sticky = els.find((x) => getComputedStyle(x).position === 'sticky' && x.getBoundingClientRect().height > 100);
    if (sticky) out.push(`scroll stage: \`${selectorFor(sticky)}\` stays pinned while the section's ${Math.round(r.height)}px scroll past`);
    const faded = els.filter((x) => x.getBoundingClientRect().height > 0 && (getComputedStyle(x).opacity === '0' || /(^|\s)(anim-[\w-]+|reveal[\w-]*|fade-?in[\w-]*|aos-[\w-]+)(\s|$)/.test(clsOf(x)))).length;
    if (faded) out.push(`${faded} element${faded > 1 ? 's' : ''} fade in when scrolled to (the page's script reveals them)`);
    for (const tl of sec.querySelectorAll('[role="tablist"], .tab-bar, .tabs-list')) { const tabs = [...tl.querySelectorAll('[role="tab"], .tab, :scope > button')]; if (tabs.length < 2) continue;
      const on = tabs.find((x) => x.getAttribute('aria-selected') === 'true') || tabs.find((x) => x.classList.contains('active'));
      out.push(`tabs \`${selectorFor(tl)}\`: ${tabs.map((x) => `"${x.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}"`).join(', ')}${on ? `, "${on.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}" showing` : ''}; ${sec.querySelectorAll('[role="tabpanel"], .tab-panel').length || 'their'} panels; the page's script switches them: click a tab`); }
    const car = sec.querySelector('[aria-roledescription="carousel"], [class*="carousel"], [class*="swiper"], [class*="slider"]'); if (car) out.push(`carousel \`${selectorFor(car)}\`, driven by the page's script`);
    return out; }
  function pageMap(target, opts = {}) { const secs = mapSections(); const y0 = scrollY; const box = (el) => { const r = el.getBoundingClientRect(); return `y ${Math.round(r.top + y0)}, h ${Math.round(r.height)}`; };
    const chrome = ['header', 'footer'].map((q) => document.querySelector(q)).filter(Boolean).map((el) => `${el.localName} (site chrome, shared by every page: change it only when the designer targets it) ${box(el)}`);
    const lines = secs.map((sec, i) => { const blocks = [...sec.querySelectorAll('[data-block-name], :scope > div > [class]')].filter((b, j, a) => a.indexOf(b) === j).slice(0, 4)
      .map((b) => { const items = [...b.children].filter((c) => c.offsetHeight > 0); const it = items.length > 1 ? `, ${items.length} items (${items[0].localName}${items[0].classList[0] ? `.${items[0].classList[0]}` : ''})` : ''; return `${b.dataset.blockName || b.classList[0] || b.localName} \`${selectorFor(b)}\`${it}`; });
      const heads = [...sec.querySelectorAll('h1,h2,h3,h4')].filter((h) => h.getBoundingClientRect().height > 0).slice(0, 4).map((h) => `${h.localName} "${h.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)}"`);
      const wire = wiring(sec, secs[i - 1]);
      return `${i + 1}. \`${selectorFor(sec)}\` ${box(sec)}${target && sec.contains(target) ? ' ← the pinned element is here' : ''}\n   blocks: ${blocks.join('; ') || '(default content)'}\n   ${heads.join(' · ') || sec.textContent.replace(/\s+/g, ' ').trim().slice(0, 90)}${wire.length ? `\n   wiring: ${wire.join('; ')}` : ''}`; });
    const at = Math.max(0, secs.findIndex((x) => target && x.contains(target))); const near = [secs[at - 1], secs[at], secs[at + 1]].filter(Boolean);
    // the sections' CSS shares 16,000 characters: the pinned section 6,000 (what the target's own CSS already carries is not repeated), its
    // neighbours 5,000 each, or 7,000 and 3,000 when the designer's words point at one of them (its block, its heading, "below", "above")
    const pinned = secs[at]; const said = String(opts.text || '').toLowerCase(); const wordsOf = (x) => [...blocksIn(x).flatMap((n) => [n, n.replace(/-/g, ' ')]), ...[...x.querySelectorAll('h1,h2,h3,h4')].slice(0, 3).flatMap((h) => h.textContent.toLowerCase().match(/[a-z]{4,}/g) || [])];
    const named = !said ? null : near.find((x) => x !== pinned && wordsOf(x).some((w) => new RegExp(`\\b${w.replace(/[^a-z0-9 -]/g, '')}\\b`).test(said))) || (/\b(below|beneath|under(neath)?|next|following)\b/.test(said) && secs[at + 1]) || (/\b(above|previous|preceding)\b/.test(said) && at > 0 && secs[at - 1]) || null;
    const order = [pinned, named, ...near].filter((x, i, a) => x && a.indexOf(x) === i); const room = (x) => (x === pinned ? 6000 : named ? (x === named ? 7000 : 3000) : 5000);
    const packs = order.map((x) => { const names = blocksIn(x); return { x, names, label: `section ${secs.indexOf(x) + 1} (${names.join(', ') || 'default content'})${x === pinned ? ', the pinned one' : ''}`, ...cssPack(x, room(x), names, x === pinned ? opts.skip : null) }; });
    return { outline: [`Viewport ${innerWidth}×${innerHeight}, page height ${document.documentElement.scrollHeight}.`, ...chrome, ...lines].join('\n'),
      near: near.map((x) => { const full = lean(x.outerHTML, Infinity); return { selector: selectorFor(x), html: full.length <= 7000 ? full : lean(compactHtml(x), 7000) }; }),
      css: packs.filter((p) => p.css).map((p) => `/* ${p.label} */\n${p.css}`).join('\n'), have: { css: packs.filter((p) => p.css).map((p) => ({ section: p.label, cut: p.cut })) }, blocks: [...new Set(packs.flatMap((p) => p.names))] }; }

  /* ---------- the inspiration board (INFUSE.md) ----------
     A save keeps the ingredient, not only the picture: a crop, the HTML, every rule that styles the element or its children
     (inside media queries too, with :hover / :focus states and the keyframes they use), and a computed summary of its look.
     On a Refero style page, the style's DESIGN.md comes along. */
  async function saveRef(el, opts = {}) { if (!BR || !window.__slCapture) return toast('Saving to the board needs the Stardust extension.', 4000); svBusy(true);
    let r = el.getBoundingClientRect(); if (!opts.shot && (r.top < 0 || r.bottom > innerHeight)) { el.scrollIntoView({ block: r.height > innerHeight ? 'start' : 'center' }); await new Promise((ok) => setTimeout(ok, 450)); r = el.getBoundingClientRect(); }
    const fetchText = (u) => viaBridge(u, {}, false).then((x) => (x.status === 200 && x.text) || '');
    let packed; try { packed = await window.__slCapture.pack(el, fetchText, { scroll: !opts.id }); } catch (e) { svBusy(false); return toast(`Could not save: ${e.message}`, 4500); }
    return keep({ x: r.left, y: r.top, w: r.width, h: r.height }, packed, opts); }
  // a save made inside a child frame (a component preview in an iframe): placed on the top page through its iframe
  function frameSaved(d) { const frames = [...document.querySelectorAll('iframe')].filter((f) => f.getBoundingClientRect().width > 0); const base = (u) => String(u || '').split('#')[0];
    const f = frames.find((x) => base(x.src) === base(d.href)) || frames.find((x) => base(d.href).startsWith(base(x.src)) && x.src) || frames.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; if (!f) return;
    const fr = f.getBoundingClientRect(); const k = f.clientWidth / (d.vw || f.clientWidth); keep({ x: fr.left + f.clientLeft + d.rect.x * k, y: fr.top + f.clientTop + d.rect.y * k, w: d.rect.w * k, h: d.rect.h * k }, d.ref, { id: d.id }); }
  // the picture (our own UI hidden for the instant, the element cropped to what is on screen), then Stardust reads it and the board keeps it
  // the Save icon's badge: a ring turning while a reference is being saved, then a green dot that bubbles up and fades
  function svBusy(on) { const sv = $('.sv'); clearTimeout(svBusy.t); sv.classList.remove('saved'); sv.classList.toggle('saving', on); }
  function svDone() { const sv = $('.sv'); sv.classList.remove('saving'); sv.classList.add('saved'); clearTimeout(svBusy.t); svBusy.t = setTimeout(() => sv.classList.remove('saved'), 1600); }
  const shoot = async () => { hl.style.display = 'none'; host.style.visibility = 'hidden'; await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const img = await grab().catch(() => null); host.style.visibility = ''; return img; };
  async function keep(rect, packed, opts = {}) { svBusy(true); hl.style.display = 'none'; const img = await (opts.shot || shoot());
    const box = { x: Math.max(0, rect.x), y: Math.max(0, rect.y) }; box.w = Math.min(innerWidth, rect.x + rect.w) - box.x; box.h = Math.min(innerHeight, rect.y + rect.h) - box.y;
    Object.assign(hl.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }); hl.classList.add('saving'); hl.querySelector('.tag').textContent = 'Saving…';
    const crop = (maxW, q) => { if (!img || box.w < 4 || box.h < 4) return ''; const k = img.naturalWidth / innerWidth; const sc = Math.min(1, maxW / (box.w * k)); const c = document.createElement('canvas'); c.width = Math.round(box.w * k * sc); c.height = Math.round(box.h * k * sc); c.getContext('2d').drawImage(img, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q).split(',')[1]; };
    const ref = { ...packed, id: opts.id || undefined, kind: packed.designMd ? 'style' : 'element', source: { url: location.href, title: document.title, about: (document.querySelector('meta[name="description"], meta[property="og:description"]')?.content || '').slice(0, 400) }, image: crop(1200, 0.85), thumb: crop(480, 0.8), box: { w: Math.round(rect.w), h: Math.round(rect.h) } };
    try { const res = await api('board/save', { ref }); if (res.error) throw new Error(res.error); S.board = res.board || S.board; boardSeen = S.board.map((r) => r.id).join(); render();
      // the same thing was on the board already: nothing new; a drag's drop beside learns the id it is on the board under
      if (res.entry?.dup) { if (opts.id && opts.id !== res.entry.id) relayOut({ type: 'ref-alias', from: opts.id, to: res.entry.id }); toast(`Already on the board: ${res.entry.label}`, 4000); svDone(); return; }
      if (BR) window.postMessage({ __sl: 'board-changed' }, '*');
      if (packed.follow) { let h = ''; try { h = new URL(packed.follow).hostname.replace(/^www\./, ''); } catch {} window.postMessage({ __sl: 'follow', id: res.entry.id, url: packed.follow }, '*'); toast(`Saved: ${res.entry.label} · reading the real thing on ${h}…`, 8000); }
      else toast(`Saved: ${res.entry.label}${res.entry.qualities?.length ? ` · ${res.entry.qualities.slice(0, 2).join(', ')}` : ''}`, 4500); svDone(); }
    catch (e) { svBusy(false); toast(`Could not save: ${e.message}`, 4500); } finally { hl.classList.remove('saving'); hl.style.display = 'none'; } }
  // Save mode reaches into child frames too (the extension injects the capture there); their saves come back through the bridge
  // the follow came back (the background read the real site): what it found, then every tab rereads the board
  if (BR) window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'followed') return; const d = e.data.data || {};
    toast(d.error ? `Could not read ${d.host || 'the site'}: ${d.error}` : d.miss ? `Picture only: ${d.host} no longer shows it` : `From ${d.host}: ${d.entry?.label || ''}${d.entry?.qualities?.length ? ` · ${d.entry.qualities.slice(0, 2).join(', ')}` : ''}`, 6000); loadBoard(); });
  const setSave = (on) => { S.save = on; if (BR) window.postMessage({ __sl: 'frames', on }, '*'); };
  if (BR) window.addEventListener('message', (e) => { if (e.source === window && e.data?.__sl === 'frame-saved') frameSaved(e.data.data); });
  // the board follows the designer across tabs: reread when this tab comes back (a save made on another site shows at once)
  let boardSeen = ''; const loadBoard = () => api('board', {}).then((b) => { if (!Array.isArray(b.board)) return; const sig = b.board.map((r) => r.id).join(); if (sig === boardSeen) return; boardSeen = sig; S.board = rmPending ? b.board.filter((r) => r.id !== rmPending.ref.id) : b.board; for (const r of b.board) delete S.incoming[r.id]; cardNodes.forEach((n) => { n.key = ''; }); render(); if (S.gal) galleryDraw(); }).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!forwardedOut && document.visibilityState === 'visible' && S.page) { loadBoard(); refreshSite(); } }); addEventListener('focus', () => { if (!forwardedOut && S.page) { loadBoard(); refreshSite(); } });
  // The changes made for every page of the site follow from tab to tab (the component canvas and the page it came from, one after the other
  // or side by side): a tab reads the site's list again when it comes back into view, and when another tab of this site and space says its
  // own changed (a BroadcastChannel, same origin). A tab says so when its block, variant or site-wide changes (shown, ops) differ after a redraw.
  function siteBc() { if (S.siteBc === undefined) { S.siteBc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('stardust-site-changes') : null; if (S.siteBc) S.siteBc.onmessage = (e) => { if (e.data?.space === SPACE && e.data?.path !== undefined) refreshSite(); }; } return S.siteBc; }
  function siteNudge() { const sig = JSON.stringify(proposals().filter((pr) => pr.reach && pr.reach.level !== 'element').map((pr) => [pr.id, shownOf(pr), pr.ops]));
    if (S.siteSig === undefined) { S.siteSig = sig; siteBc(); return; } if (sig === S.siteSig) return; S.siteSig = sig;
    clearTimeout(S.siteSigT); S.siteSigT = setTimeout(() => siteBc()?.postMessage({ space: SPACE, path: location.pathname }), 800); }
  async function refreshSite() { if (!S.page || forwardedOut) return; if (S.siteBusy) { S.siteAgain = true; return; } S.siteBusy = true; // a call meanwhile reads it once more after
    try { const got = await api('site/changes', {}).then((x) => (Array.isArray(x.changes) ? x.changes : null)).catch(() => null); if (!got || forwardedOut) return;
      const mine = new Set(proposals().map((pr) => pr.id)); const before = new Map(S.site.map((c) => [c.proposalId, c])); S.site = got; let moved = false;
      for (const c of got) { if (mine.has(c.proposalId)) continue; const was = before.get(c.proposalId); const on = c.shown !== false && Array.isArray(c.ops);
        if (on && (!was || was.shown === false || JSON.stringify(was.ops) !== JSON.stringify(c.ops))) { removePatch(c.proposalId); applyPatch({ id: c.proposalId, ops: c.ops }); moved = true; } // new ops: off, then on again
        else if (!on && was && was.shown !== false) { removePatch(c.proposalId); moved = true; } }
      for (const id of before.keys()) if (!mine.has(id) && !got.some((c) => c.proposalId === id)) { removePatch(id); moved = true; }
      if (moved) render(); placeMade(); madeOnPage().catch(() => {}); } finally { S.siteBusy = false; if (S.siteAgain) { S.siteAgain = false; setTimeout(refreshSite, 250); } } }
  // a block made on a new block's canvas for a request of this page (block.for: the thread): once made, the thread asks for it to be placed
  // by its selection, as any change; once per block and thread (a placement already in the thread, or asked in this tab, is not asked again)
  function placeMade() { if (CV.on || forwardedOut) return; for (const c of S.site || []) { const b = c.block; if (!b?.for || c.shown === false) continue; const t = S.threads.find((x) => x.id === b.for); if (!t || S.working[t.id]) continue;
    const ho = [...t.entries].reverse().find((e) => e.handoff); if (!ho) continue; const key = `${t.id}|${b.name}`; if ((S.placing ||= new Set()).has(key)) continue;
    if (t.entries.some((e) => e.at > ho.at && e.proposal?.ops?.some((o) => o.op === 'block' && o.block === b.name))) continue; S.placing.add(key);
    reply(t, `Place the new “${b.title || b.name}” block here, with its sample content.`); } }
  if (BR) window.addEventListener('message', (e) => { if (e.source === window && e.data?.__sl === 'board' && S.page) loadBoard(); });
  // A reference dragged in from the other pane is read there and saved; this pane asks the API for it until it is there (or it was
  // on the board already, under another id), instead of waiting for the other pane's message, which can be lost. After 90 s the chip says so.
  async function watchIncoming(id, host) { const t0 = Date.now();
    while (!forwardedOut && S.incoming[id] && !S.incoming[id].failed) { await new Promise((ok) => setTimeout(ok, 1500)); if (forwardedOut || !S.incoming[id]) return;
      const r = await api('board/entry', { id }).catch(() => ({})); const e = r.entry;
      if (forwardedOut) return;
      if (e) { if (e.id !== id) for (const k of Object.keys(S.attach)) S.attach[k] = (S.attach[k] || []).map((x) => (x === id ? e.id : x)); delete S.incoming[id];
        if (!S.board.some((x) => x.id === e.id)) { boardSeen = ''; await loadBoard(); if (forwardedOut) return; } render(); return; }
      if (Date.now() - t0 > 90000) { Object.assign(S.incoming[id], { label: `Could not read it from ${host}`, failed: true }); render(); return; } } }
  const refHost = (r) => (r.live?.host && !r.live.miss ? r.live.host : r.source.host);
  const boardThumb = (r) => (r.thumb ? `data:image/jpeg;base64,${r.thumb}` : '');

  // the board inside a comment: a strip of saved references (click or drag into the field to attach), the attached ones above the field
  const boardHtml = (t) => { const at = (S.attach[t.id] || []).map((id) => S.board.find((r) => r.id === id) || S.incoming[id] || S.files?.[id]).filter(Boolean);
    return `${at.length ? `<div class="att">${at.map((r) => `<span${r.source?.url ? ` data-open="${r.id}" title="Open it beside this page"` : ''}>${r.thumb ? `<img src="${boardThumb(r)}" alt="">` : S.files?.[r.id] && !r.pending ? `<span class="fi">${I.file}</span>` : r.failed ? '' : '<span class="dots"><i></i><i></i><i></i></span>'}<b>${esc(r.label)}</b><i data-unref="${r.id}" title="Remove">×</i></span>`).join('')}</div>` : ''}`; };
  // a board reference attached to a comment (or detached): at most three, the field focused after
  const attachToggle = (tid, id, on) => { const a = new Set(S.attach[tid] || []); if (on ?? !a.has(id)) a.add(id); else a.delete(id); S.attach[tid] = [...a].slice(-3); render(); cardNodes.get(tid)?.el.querySelector('.reply textarea')?.focus({ preventScroll: true }); };
  function wireBoard(c, t) { const toggle = (id, on) => attachToggle(t.id, id, on);
    // the card's bookmark: the gallery for this comment, where a click attaches the reference (it is on the board already)
    c.querySelector('.reply .bd')?.addEventListener('click', (e) => { e.stopPropagation(); galleryToggle(t.id); });
    hooks('card', c, t); // an add-on's tools and entries on this card
    c.querySelector('.reply .ed')?.addEventListener('click', () => edOpen(t));
    c.querySelectorAll('[data-unref]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); toggle(b.dataset.unref, false); }; });
    // the chip itself opens the reference beside the page, so it can be looked at before the message goes (× still removes it)
    c.querySelectorAll('.att [data-open]').forEach((b) => { b.onclick = () => openModel(S.board.find((r) => r.id === b.dataset.open)); });
    const fileIn = c.querySelector('.reply .file'); c.querySelector('.reply .at')?.addEventListener('click', () => fileIn.click()); fileIn.onchange = () => { attachFiles(t, [...fileIn.files]); fileIn.value = ''; };
    c.querySelector('.reply textarea').onpaste = (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); attachFiles(t, fs); } };
    const box = c.querySelector('.reply .in'); box.ondragover = (e) => { const ty = [...e.dataTransfer.types]; if (ty.includes('text/x-sl-ref') || ty.includes('Files')) { e.preventDefault(); box.classList.add('drop'); } };
    box.ondragleave = () => box.classList.remove('drop'); box.ondrop = (e) => { const raw = e.dataTransfer.getData('text/x-sl-ref'); let id = raw; try { id = JSON.parse(raw).id; } catch {} const fs = [...(e.dataTransfer.files || [])]; box.classList.remove('drop'); if (id) { e.preventDefault(); toggle(id, true); } else if (fs.length) { e.preventDefault(); attachFiles(t, fs); } }; }
  // files attached to a message (the card's +, a drop or a paste): images, PDFs and text go with it to Stardust as references, not onto the board.
  // An image also goes to the image store as it is, so Stardust can put it on the page by its URL.
  const TEXT_EXT = /\.(txt|md|markdown|csv|json|css|html?|svg|xml|ya?ml)$/i;
  // A file given to an output is evidence (it says why: read into findings) or content (what the page should say: kept as it is): a default
  // by output (a new page's files content, the variants' evidence), a toggle per file on its chip (DESIGNER.md, decided 8)
  const fileAs = (id, output) => S.fileAs?.[id] || (output === 'newpage' ? 'content' : 'evidence');
  const refsAsOf = (ids, output) => Object.fromEntries((ids || []).map((id) => [id, fileAs(id, output)]));
  const fileAsChip = (id, output) => `<button type="button" class="as" data-as="${esc(id)}" title="Evidence says why (Stardust reads it into findings); content is what the page should say (kept as it is). Click to switch.">${fileAs(id, output)}</button>`;
  const fileAsBind = (el, output, redraw) => el.querySelectorAll('button.as').forEach((b) => { b.onclick = () => { S.fileAs = S.fileAs || {}; S.fileAs[b.dataset.as] = fileAs(b.dataset.as, output) === 'evidence' ? 'content' : 'evidence'; redraw(); }; });
  async function attachFiles(t, files, max = 3, onDraw = null) { S.files = S.files || {}; const redraw = () => { const n = cardNodes.get(t.id); if (n) n.key = ''; render(); onDraw?.(); };
    for (const f of files.slice(0, max)) { const kind = /^image\/(png|jpeg|webp|gif)$/.test(f.type) ? 'image' : f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 'pdf' : /^text\//.test(f.type) || TEXT_EXT.test(f.name) ? 'text' : null;
      if (!kind) { toast(`Can't read ${f.name}: attach an image, a PDF or a text file.`, 4000); continue; }
      if (f.size > (kind === 'pdf' ? 6e6 : kind === 'text' ? 1e6 : 15e6)) { toast(`${f.name} is too large to attach.`, 4000); continue; }
      const id = `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; S.files[id] = { id, label: f.name, mime: f.type || kind, thumb: '', pending: true }; S.attach[t.id] = [...(S.attach[t.id] || []), id].slice(-max); redraw();
      const stopped = () => { if (!forwardedOut) return false; S.attach[t.id] = (S.attach[t.id] || []).filter((x) => x !== id); delete S.files[id]; return true; };
      try { const ref = { id, attach: true, label: f.name, mime: f.type || kind };
        if (kind === 'image') { const bm = await createImageBitmap(f); if (stopped()) return; const jpg = (max, q) => { const k = Math.min(1, max / Math.max(bm.width, bm.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bm, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q).split(',')[1]; };
          ref.image = jpg(1568, 0.85); ref.thumb = jpg(160, 0.7); S.files[id].thumb = ref.thumb; redraw();
          const bytes = new Uint8Array(await f.arrayBuffer()); if (stopped()) return; const hash = await hashOf(bytes); if (stopped()) return; const up = await api('image', { hash, data: b64of(bytes) }); if (stopped()) return; if (up.url) ref.url = up.url; }
        else if (kind === 'pdf') { ref.pdf = b64of(new Uint8Array(await f.arrayBuffer())); if (stopped()) return; }
        else { ref.text = await f.text(); if (stopped()) return; }
        const r = await api('board/save', { ref }); if (stopped()) return; if (!r.entry) throw new Error(r.error || 'not attached'); S.files[id].pending = false;
      } catch (e) { toast(`${f.name}: ${e.message}`, 4000); S.attach[t.id] = (S.attach[t.id] || []).filter((x) => x !== id); delete S.files[id]; }
      redraw(); } }
  const b64of = (bytes) => { let bs = ''; for (let i = 0; i < bytes.length; i += 32768) bs += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(bs); };
  const hashOf = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');

  /* ---------- drag a reference into a page (split view: a model on one side, the site on the other) ----------
     Model side, in Save mode: pressing on the pick makes it natively draggable (a drag between split panes only exists as a
     native drag). On dragstart it is saved to the board under an id named here, and the drag carries that id. Site side: a drag
     carrying our type outlines the component under the pointer; the drop opens a comment there with the reference attached. */
  const DT = 'text/x-sl-ref'; let dragEl = null; let dragPrev = null; let dragCss = '';
  const undrag = () => { if (!dragEl) return; if (dragPrev == null) dragEl.removeAttribute('draggable'); else dragEl.setAttribute('draggable', dragPrev); dragEl.style.removeProperty('-webkit-user-drag'); if (dragCss) dragEl.style.setProperty('-webkit-user-drag', dragCss); dragEl = null; };
  window.addEventListener('mousedown', (e) => { if (!S.save || e.button || e.composedPath().some(ours)) return; const el = S.pick?.chain[S.pick.idx]; if (!el) return;
    undrag(); dragEl = el; dragPrev = el.getAttribute('draggable'); dragCss = el.style.getPropertyValue('-webkit-user-drag'); el.setAttribute('draggable', 'true'); el.style.setProperty('-webkit-user-drag', 'element', 'important'); e.stopImmediatePropagation(); }, true);
  // the page never gets the press either: a carousel would start a swipe (or a slider a drag of its own) instead of ours
  for (const type of ['pointerdown', 'touchstart']) window.addEventListener(type, (e) => { if (!S.save || e.button || e.composedPath().some(ours) || !S.pick?.chain[S.pick.idx]) return; e.stopImmediatePropagation(); }, { capture: true, passive: true });
  window.addEventListener('mouseup', () => setTimeout(undrag, 0), true);
  window.addEventListener('dragstart', (e) => { if (!S.save || !dragEl) return; const el = dragEl; const id = `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; const r = el.getBoundingClientRect();
    e.stopImmediatePropagation(); e.dataTransfer.setData(DT, JSON.stringify({ id, host: location.hostname.replace(/^www\./, ''), label: partName(el).text })); e.dataTransfer.setData('text/plain', `${labelFor(el)} · ${location.href}`); e.dataTransfer.effectAllowed = 'copy';
    if (e.target !== el) try { e.dataTransfer.setDragImage(el, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top)); } catch {}
    // the picture now, while this pane is the active one: the drop makes the other pane active, and Chrome captures only the active tab
    const shot = shoot(); setTimeout(() => saveRef(el, { id, shot }), 0); }, true);
  window.addEventListener('dragend', () => { undrag(); hl.style.display = 'none'; }, true);
  let dropEl = null;
  const ourDrag = (e) => !dragEl && [...(e.dataTransfer?.types || [])].includes(DT); // a drag that started on this page is not dropped back into it
  window.addEventListener('dragover', (e) => { if (forwardedOut || !ourDrag(e) || !S.visible || e.composedPath().some(ours)) return; e.preventDefault(); e.stopImmediatePropagation(); e.dataTransfer.dropEffect = 'copy';
    const at = document.elementFromPoint(e.clientX, e.clientY); if (!at || ours(at)) return; const el = fitPick(at, { grow: 2.6 }); if (el === dropEl && hl.style.display === 'block') return; dropEl = el;
    const r = el.getBoundingClientRect(); Object.assign(hl.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); hl.classList.add('save'); hl.querySelector('.tag').textContent = `Infuse into · ${labelFor(el)}`; hl.querySelector('.tag').style.top = r.top < 30 ? '4px' : '-24px'; }, true);
  window.addEventListener('dragenter', (e) => { if (!forwardedOut && ourDrag(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('dragleave', (e) => { if (!forwardedOut && ourDrag(e) && !e.relatedTarget) { hl.style.display = 'none'; dropEl = null; } }, true);
  window.addEventListener('drop', (e) => { if (forwardedOut || !ourDrag(e) || e.composedPath().some(ours)) return; e.preventDefault(); e.stopImmediatePropagation(); hl.style.display = 'none'; hl.classList.remove('save'); const el = dropEl; dropEl = null; if (!el) return; if (S.gal) galleryClose();
    let d = {}; try { d = JSON.parse(e.dataTransfer.getData(DT)); } catch { return; } if (!/^r_[a-z0-9]{8,24}$/.test(d.id || '')) return;
    if (!S.board.some((r) => r.id === d.id)) { S.incoming[d.id] = { id: d.id, label: `Reading it from ${d.host}…`, source: { host: d.host }, thumb: '' }; watchIncoming(d.id, d.host); }
    const r = el.getBoundingClientRect(); newThread(el, { x: r.width ? (e.clientX - r.left) / r.width : 0, y: r.height ? (e.clientY - r.top) / r.height : 0 }); const t = S.threads[S.threads.length - 1]; S.attach[t.id] = [d.id]; render();
    cardNodes.get(t.id)?.el.querySelector('.reply textarea')?.focus({ preventScroll: true }); }, true);

  /* ---------- actions ---------- */
  async function deleteThread(t) { if (!t.draft) { const r = await api('thread/delete', { threadId: t.id }); if (forwardedOut) return; if (r.error) return toast(r.error, 4000); S.views = r.views || S.views; }
    for (const e of t.entries) if (e.proposal) removePatch(e.proposal.id); S.threads = S.threads.filter((x) => x !== t); S.site = S.site.filter((c) => c.threadId !== t.id); S.exp.delete(t.id); if (S.open === t.id) S.open = null; if (S.hoverT === t.id) S.hoverT = null; render(); }
  async function saveDraft(t) { if (!t.draft) return true; const r = await Promise.race([api('threads', { selector: t.selector, selectors: t.selectors, offset: t.offset, label: t.label }).catch((e) => ({ error: String(e?.message || e) })), new Promise((ok) => setTimeout(() => ok({ error: 'Stardust did not answer in 20 seconds' }), 20000))]); if (forwardedOut) return false; if (!r.thread) { toast(r.error || 'Could not save the comment'); return false; } const idx = S.threads.indexOf(t); const old = t.id; Object.assign(t, r.thread, { draft: false }); if (S.exp.delete(old)) S.exp.add(t.id); if (S.round.delete(old)) S.round.add(t.id); if (S.reach[old]) { S.reach[t.id] = S.reach[old]; delete S.reach[old]; } const n = cardNodes.get(old); if (n) { cardNodes.delete(old); cardNodes.set(t.id, n); } S.open = t.id; S.threads[idx] = t; return true; }
  // opts.replaces: changes of this thread that the answer's change takes over from (the reach switched): they go off the moment the new one
  // goes on, in the same frame, so the part never loses the change in between; with no change in the answer they stay
  async function reply(t, text, refs = [], opts = {}) { try { localStorage.setItem('sl:asks', String(Number(localStorage.getItem('sl:asks') || 0) + 1)); } catch {} if (!(await saveDraft(t)) || forwardedOut) return; await keepLive(t.id); if (forwardedOut) return; // writing here ends a live session in another tool: it is kept first
    // on a block's canvas, a request in so many words for a new variant makes one (the "new" reach); a thread that made a look works on its frame
    if (CV.on && NEWV.test(text) && !lookOf(t) && libHas(reachBlock(t)) && reachBlock(t) === CV.id) S.reach[t.id] = 'new';
    const el = (reachLevel(t) === 'variant' && lookEl(t)) || targetOf(t); const tcss = el ? cssPack(el, 7000, blocksIn(el)) : null; const target = el ? { selector: t.selector, html: (el.outerHTML.length > 20000 ? compactHtml(el) : el.outerHTML).slice(0, 20000), css: tcss.css, other: cssOther(el, t), vars: cssVars() } : { selector: t.selector, html: '', css: '', vars: cssVars() };
    // who answers is asked now, alongside the screen capture: the thread shows that agent from the start (no switch)
    const named = refs.length ? 'stardust' : (text.match(/@(optel|stardust)\b/i) || [])[1]?.toLowerCase() || null;
    const routed = named ? Promise.resolve(named) : api('route', { threadId: t.id, text }).then((r) => r.agent || null).catch(() => null);
    const mine = { id: `e_${Date.now()}`, author: 'designer', text, at: new Date().toISOString(), refs: refs.map((id) => { const b = S.board.find((r) => r.id === id); const f = S.files?.[id]; return b ? { id, label: b.label, host: refHost(b), thumb: b.thumb } : f ? { id, label: f.label, host: '', thumb: f.thumb, file: f.mime } : null; }).filter(Boolean) };
    t.entries.push(mine); fresh(mine.id); S.working[t.id] = { thinking: '', agent: named }; S.scroll[t.id] = 1e6; (S.stuck = S.stuck || {})[t.id] = true; render();
    // on the board: the node it is asked from (its lineage, kept by the server), and for a generation a skeleton under it at once
    const bdFrom = CV.on ? bdNodeOf(t) : null; const bdFromId = bdFrom && /^(block|look):/.test(bdFrom) && bdFrom !== 'block:new' ? bdFrom : null; const bdFromCls = bdFromId ? bdClsOf(bdNode(bdFromId)) : [];
    if (CV.on && bdFrom && !opts.review && (BD_GEN.test(text) || (CV.fresh && !CV.b))) { BD.asked.set(t.id, { from: bdFromId, cls: bdFromCls, text }); bdRender(); }
    const screen = await captureScreen(el).catch(() => null); if (forwardedOut) { delete S.working[t.id]; return; }
    routed.then((a) => { if (a && !forwardedOut) setAgent(t, a); });
    const agent = await routed; if (forwardedOut) { delete S.working[t.id]; return; }
    // OpTel's tool steps replace the thinking line, each fading in
    const line = (s, step) => { S.working[t.id].thinking = s; const th = cardNodes.get(t.id)?.el.querySelector('.thinking, .tnw .lbl'); if (!th) return; follow(t, th, () => { th.textContent = s; }); if (step) { th.classList.remove('step'); void th.offsetWidth; th.classList.add('step'); } };
    // the page map with the neighbours' CSS (a section the designer's words point at gets more room) and the blocks' own scripts
    const map = window.__SL_NOMAP ? null : await mapScripts(pageMap(el, { text, skip: tcss ? new Set(tcss.used) : null })); if (forwardedOut) { delete S.working[t.id]; return; } let got = null, before = null; let took = [...(opts.replaces || [])];
    // how far the change reaches, with the CSS of that level as the page has it: the block's whole CSS, or the shared styles
    // on the block's canvas, at any reach: the block, its looks, its CSS and the pinned instance's classes, so Stardust can make new looks of it
    // when the designer asks for new variants in their own words
    const rc = reachOf(t); const cvb = CV.on && CV.b && reachBlock(t) === CV.id ? CV.id : null;
    const reach = { level: rc.level, block: rc.block, ...(rc.classes ? { classes: rc.classes } : {}), ...(rc.look ? { look: rc.look } : {}), ...(rc.level === 'new' || cvb ? { looks: cvKnownLooks(cvb || rc.block) } : {}),
      ...(cvb ? { canvas: cvb, own: ownClasses(t), ...(/^(block|variant|new)$/.test(rc.level) ? {} : { blockCss: cssOfBlock(cvb) }) } : {}), css: /^(block|variant|new)$/.test(rc.level) ? cssOfBlock(rc.block) : rc.level === 'style' ? cssShared() : '' };
    // on a new block's canvas: the request makes the block, or revises the one made here; the site's blocks are names it must not take
    const nbr = CV.on && CV.fresh ? { level: 'new-block', newBlock: { name: CV.b?.made ? CV.id : null, blocks: cvSiteBlocks(), ...(CV.forT ? { for: CV.forT } : {}), ...(CV.b?.made && bdFromCls.length ? { from: bdFromCls } : {}) } } : null;
    await tnFlush(t); if (forwardedOut) { delete S.working[t.id]; return; } /* what the hand tuned is saved before Stardust reads the thread */
    // this thread's changes that are on the page: Stardust sees their patches, and may write one change that takes their place (<replaces>)
    const active = t.entries.filter((e) => e.proposal && P[e.proposal.id]).map((e) => e.proposal.id); let broke = false;
    const made = CV.on ? [] : [...new Map((S.site || []).filter((c) => c.block?.name && c.shown !== false).map((c) => [c.block.name, { name: c.block.name, title: c.block.title || '', sample: c.block.sample || '' }])).values()].slice(-12);
    const madeHere = new Set(); // looks (their class) and made blocks ('*') this run made: looked at once it is over
    await stream('reply', { threadId: t.id, text, refs, target, screen, agent, map, device: RD.dev, block: blockKey(el), reach: nbr || reach, active, ...(bdFromId ? { from: bdFromId } : {}), ...(CV.on ? {} : { blocks: cvSiteBlocks(), made }), ...(opts.review ? { review: opts.review } : {}) }, (ev) => { if (ev.type === 'agent') setAgent(t, ev.agent);
      else if (ev.type === 'tool') { const w = S.working[t.id]; w.label = ev.label; line(`${ev.label}…`, true); w.step = true;
        // how long it has been, on the step's line, every second while it runs
        if (!w.tick) { const t0 = Date.now(); w.tick = setInterval(() => { const ww = S.working[t.id]; if (!ww) { clearInterval(w.tick); return; } if (ww.label && ww.step) { const th = cardNodes.get(t.id)?.el.querySelector('.thinking'); if (th) th.textContent = `${ww.label}… ${Math.round((Date.now() - t0) / 1000)} s`; } }, 1000); } }
      else if (ev.type === 'draft') { if (CV.on) cvDraft(t, ev); }
      else if (ev.type === 'progress') { line(`Reading the whole site… ${Math.round((ev.done / ev.total) * 100)}%`); S.working[t.id].step = true; }
      else if (ev.type === 'thinking') { const w = S.working[t.id]; line(((w.step ? '' : w.thinking) + ev.text).slice(-160), w.step); w.step = false; }
      else if (ev.type === 'error') { toast(ev.message, 6000); }
      else if (ev.type === 'design') dsSay(ev);
      else if (ev.type === 'engine') t.engine = { ...ev.engine, done: false }; // a run on the engine: followed if this stream breaks
      else if (ev.type === 'result') { tnAdopt(t, ev.thread); fresh(ev.entry.id); S.scroll[t.id] = 1e6; if (ev.entry.proposal) { took = [...new Set([...took, ...(ev.entry.proposal.replaces || [])])]; for (const id of took) if (id !== ev.entry.proposal.id) removePatch(id); got = ev.entry; before = snapBefore(ev.entry.proposal.ops); applyPatch({ id: ev.entry.proposal.id, ops: ev.entry.proposal.ops });
          // a new look: the thread goes on in it, and the canvas shows it beside the instance it came from
          const lk = ev.entry.proposal.reach?.look; if (lk) { S.reach[t.id] = 'variant'; if (CV.on) cvLookShow(lk.class); } if (ev.entry.proposal.block) { cvMadeTakeOver(ev.entry.proposal); if (CV.on) cvMadeShow(ev.entry.proposal.block.name); } if (CV.on) cvDraftDone(t, ev.entry.proposal); }
        if (ev.entry.plan && CV.on) cvPlan(t, ev.entry.plan);
        if (CV.on && ev.entry.proposal) { const lk = ev.entry.proposal.reach?.look?.class || (ev.entry.proposal.block ? /^([a-z0-9-]+):/.exec(ev.entry.text || '')?.[1] : null); if (lk && lk !== ev.entry.proposal.block?.name) madeHere.add(lk); else if (ev.entry.proposal.block) madeHere.add('*'); }
        // the answer shows now; what follows in the stream (the tuners, then the check) is a line under it, not a new entry
        if (S.working[t.id] && ev.entry.author === 'stardust' && !ev.entry.plan) { S.working[t.id].tuning = ev.entry.id; S.working[t.id].thinking = 'Finding what to tune…'; render(); } }
      else if (ev.type === 'tuners') tnOffered(t, ev); }).catch((e) => { broke = true; console.warn('[stardust live] the answer stream stopped', e?.message || e); }); if (CV.on) { if (!broke) cvDraftsEnd(t); else { BD.asked.delete(t.id); bdRender(); } } if (!broke && CV.on && madeHere.size && !opts.review) setTimeout(() => cvReview(t, [...madeHere]).catch((e) => console.warn('[stardust live] review', e)), 1800); if (forwardedOut) { delete S.working[t.id]; return; } // a run on the engine goes on: followed below
    if (got) track('apply', { result: P[got.proposal.id] ? 'applied' : waiting[got.proposal.id] ? 'waiting' : 'failed', ops: got.proposal.ops?.length || 0 }, { thread: t.id, proposal: got.proposal.id });
    // the changes the new one took over from: kept off once the stream is over (a save inside the stream would write them back on)
    if (got && took.length) { const off = took.filter((id) => id !== got.proposal.id); await setShown(Object.fromEntries(off.map((id) => [id, false]))); if (forwardedOut) { delete S.working[t.id]; return; }
      // their tuner sets retire with them (a tuner moved there would bring the old change back on top of the new one)
      for (const e of t.entries) if (e.tuners?.length && e !== got && off.includes(tnProposal(t, e)?.id)) { delete e.tuners; delete e.tuned; api('proposal/tune', { threadId: t.id, entryId: e.id, tuners: [] }).catch(() => {}); } render(); }
    // a look's CSS has nothing on the page to check until its frame is drawn: its reach is checked (step 2), not the page
    if (got && P[got.proposal.id] && !got.proposal.reach?.look && !got.proposal.block) await verify(t, got, before, { el, target, line, reach }).catch((e) => { console.warn('[stardust live] check', e); track('check', { result: 'crashed', msg: String(e?.message || e).slice(0, 200) }, { thread: t.id, proposal: got.proposal.id }); }); if (forwardedOut) { delete S.working[t.id]; return; }
    // step 2: a variant or block change is checked on every variant of the library (the card says which it reached)
    { const last = [...t.entries].reverse().find((x) => x.author === 'stardust' && x.proposal?.reach && P[x.proposal.id]); if (last && !last.proposal.block && /^(block|variant)$/.test(last.proposal.reach.level)) reachCheck(last.proposal).then((res) => { if (!res) return; (S.reachRes ||= {})[last.proposal.id] = res; S.reachV = (S.reachV || 0) + 1; render(); }).catch((e) => console.warn('[stardust live] reach check', e)); }
    if ((t.engine && !t.engine.done) || broke) followRun(t); // a run goes on without this stream (or may: it broke): the card follows its thread
    delete S.working[t.id]; if (!(S.exp.has(t.id) && (shows(t) || dockId() === t.id))) toast('A thread has an answer', 2500); render(); }
  // A run on the engine (engine.mjs) goes on without the stream that started it (a closed tab, a reload, a restart of the server): the card
  // follows its thread until it settles, putting each change on the page as it arrives, as the stream would have
  async function followRun(t) { if ((S.following ||= new Set()).has(t.id)) return; S.following.add(t.id); const t0 = Date.now();
    try { while (Date.now() - t0 < 15 * 60000) { await pause(2500); if (forwardedOut) return; const r = await api('threads', {}, 'GET').catch(() => null); if (!Array.isArray(r?.threads)) continue; /* the server away (a restart): ask again */ const nt = r.threads.find((x) => x.id === t.id); if (!nt) return;
        const known = new Set(t.entries.map((e) => e.id)); const add = (nt.entries || []).filter((e) => !known.has(e.id));
        if (add.length) { tnAdopt(t, nt); for (const e of add) { fresh(e.id); if (e.proposal && shownOf(e.proposal) && !P[e.proposal.id]) applyPatch({ id: e.proposal.id, ops: e.proposal.ops }); const lk = e.proposal?.reach?.look; if (lk) { S.reach[t.id] = 'variant'; if (CV.on) cvLookShow(lk.class); } if (e.proposal?.block) { cvMadeTakeOver(e.proposal); if (CV.on) cvMadeShow(e.proposal.block.name); } if (CV.on && e.proposal) cvDraftDone(t, e.proposal); if (CV.on && e.plan) cvPlan(t, e.plan); } S.scroll[t.id] = 1e6; render(); }
        if (!nt.engine || nt.engine.done) { tnAdopt(t, nt); if (CV.on) cvDraftsEnd(t); render(); return; } } } finally { S.following.delete(t.id); } }
  // The reach switched on a card that already has a change: the change is made again at the new reach. The last request
  // is re-asked in the thread as the designer's words ("Same change, for all tile-grid blocks: …"); the thread's changes stay on the page until
  // the new one lands, then go off in the same frame (the first card never loses the change); Stardust answers in the card with the change at
  // that reach (its own tuners follow). A switch on a card without a change just holds for the next request, as before.
  async function rescope(t, level) { if (S.working[t.id] || t.draft || !t.entries.some((e) => e.author === 'stardust' && e.proposal)) return;
    const where = level === 'block' ? `for all ${reachBlock(t) || 'these'} blocks` : level === 'new' ? `as a new variant of the ${reachBlock(t) || ''} block` : level === 'variant' ? `for this variant of ${reachBlock(t) || 'the'} block only (${reachClasses(t).join(' ')})` : level === 'style' ? 'for every page' : 'for this page only';
    const last = [...t.entries].reverse().find((e) => e.proposal && (e.author === 'stardust' || e.proposal.kind === 'tuned')); const note = String(last.proposal.note || '').replace(/ · tuned$/, '').split(/(?<=[.!?])\s+/).filter((x) => !/\?$/.test(x)).join(' '); const tuned = t.entries.find((e) => e.tuners?.length && tnProposal(t, e) === last.proposal)?.tuned || [];
    const live = t.entries.filter((e) => e.proposal && P[e.proposal.id]).map((e) => e.proposal.id); // stay on until the new change is on the page
    track('rescope', { level, off: live.length }, { thread: t.id }); await reply(t, `Same change, ${where}: ${note || 'the change above'}${tuned.length ? ` (tuned to: ${tuned.join(', ')})` : ''}`, [], { replaces: live }); }
  window.__slThread = (id) => S.threads.find((x) => x.id === (id || S.open)) || null; // for tests
  /* ---------- a change checked on the page ----------
     Once Stardust's patch is on the page: is what it moved, changed or added visible, uncovered and sized, and does no section newly
     slide over another? What the check finds goes back to Stardust for one more try, which takes the first answer's place. */
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const whatIs = (el) => (el.parentElement?.localName === 'main' ? secLabel(el) : `\`${selectorFor(el)}\``);
  const opacityOf = (el) => { let o = 1; for (let x = el; x && x !== document.documentElement && o > 0.05; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity) || 0; return o; };
  const partsOf = (el) => [...el.querySelectorAll('h1,h2,h3,h4,h5,h6,p,a,button,img,picture,li')].slice(0, 200).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 2 && r.height > 2; });
  const seenParts = (el) => partsOf(el).filter((x) => opacityOf(x) > 0.1 && getComputedStyle(x).visibility !== 'hidden').length;
  const touchedBy = (ops) => { const out = new Set(); for (const o of ops || []) { if (!['move', 'wrap', 'attr'].includes(o.op)) continue; try { document.querySelectorAll(o.target).forEach((x) => { if (!ours(x)) out.add(x); }); } catch {} } return [...out].slice(0, 8); };
  const overlapsNow = () => { const secs = mapSections(); const out = []; for (let i = 1; i < secs.length; i += 1) { const px = Math.round(secs[i - 1].getBoundingClientRect().bottom - secs[i].getBoundingClientRect().top); if (px > 20) out.push({ a: secs[i - 1], b: secs[i], px }); } return out; };
  const pinnedUi = (e) => { for (let x = e, n = 0; x && n < 10; x = x.parentElement, n += 1) { if (x.localName === 'header' || ['fixed', 'sticky'].includes(getComputedStyle(x).position)) return true; } return false; };
  // what a style op styles (its rules' selectors, a few elements each, and the pictures inside them): checked for one thing only, still having a size
  const styledBy = (ops) => { const out = new Set(); for (const o of ops || []) { if (o.op !== 'style' || !o.css) continue; let sh; try { sh = new CSSStyleSheet(); sh.replaceSync(o.css); } catch { continue; }
      const walk = (rules) => { for (const r of rules) { if (out.size > 40) return; if (r.type !== 1) { if (r.cssRules) walk(r.cssRules); continue; } for (const s of splitSel(r.selectorText)) { try { for (const x of [...document.querySelectorAll(s.replace(TAIL, ''))].slice(0, 6)) { if (ours(x)) continue; out.add(x); for (const m of [...x.querySelectorAll('img, video, picture')].slice(0, 3)) out.add(m); } } catch {} } } }; walk(sh.cssRules); } return [...out].slice(0, 60); };
  // how much of the page's height nothing occupies (no words, no picture, no painted box), and the tallest such band: a change that opens a
  // blank band (a margin that pushes a section down, a height with nothing in it) is seen as the difference
  function blankOf() { const main = document.querySelector('main') || document.body; const mr = main.getBoundingClientRect(); const iv = []; const tw = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT); let n = 0, el;
    while ((el = tw.nextNode()) && n < 5000) { n += 1; if (ours(el)) continue; const r = el.getBoundingClientRect(); if (r.height < 2 || r.width < 2) continue; const leaf = el.matches('img, video, canvas, svg, iframe, input, button, select, textarea, hr') || [...el.childNodes].some((c) => c.nodeType === 3 && c.nodeValue.trim()); const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
      if (!leaf && cs.backgroundImage === 'none' && /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(cs.backgroundColor)) continue; iv.push([Math.max(r.top - mr.top, 0), Math.min(r.bottom - mr.top, mr.height), el]); }
    iv.sort((a, b) => a[0] - b[0]); let end = 0, px = 0, max = { px: 0, from: 0, to: 0, next: null }; for (const [a, b, x] of iv) { if (a > end) { px += a - end; if (a - end > max.px) max = { px: a - end, from: end, to: a, next: x }; } end = Math.max(end, b); } if (mr.height > end) px += mr.height - end;
    return { px, max, top: mr.top + scrollY }; }
  function snapBefore(ops) { const els = touchedBy(ops); const styled = styledBy(ops).filter((x) => !els.includes(x)); return { els, seen: new Map(els.map((x) => [x, seenParts(x)])), size: new Map(els.map((x) => [x, x.getBoundingClientRect().height])), overlaps: overlapsNow(), styled: new Map(styled.map((x) => { const r = x.getBoundingClientRect(); return [x, r.width >= 4 && r.height >= 4]; })), blank: blankOf() }; }
  // Motion a change declares at rest that is not in effect: an element takes its whole transition list from one rule, so when another rule
  // (an earlier change, the site) wins, the property this change animates is not in the list and its size or place jumps. Read from the
  // change's own sheets: each rule that names transition properties, on the first elements it matches; fine when the list the page computes
  // is one this change set itself. `only`: one element (a tuner's). The same for an animation's name.
  const tpList = (v) => String(v || '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'none');
  const tpCovers = (list, p) => list.includes('all') || list.includes(p) || tnShorts(p).some((x) => list.includes(x)) || list.some((x) => tnShorts(x).includes(p));
  const restParts = (r) => splitSel(r.selectorText || '').filter((x) => !tnState(x) && !tnPseudo(x));
  const elIs = (el, sel) => { try { return el.matches(sel); } catch { return false; } };
  function motionRules(sheets, prop) { const out = []; const walk = (list) => { for (const r of list) { if (r.type === 4) { try { if (!matchMedia(r.conditionText).matches) continue; } catch {} } if (r.type === 1) { const v = tpList(r.style[prop]); if (v.length) out.push({ r, v, sh: r.parentStyleSheet }); } if (r.cssRules?.length && r.type !== 7) walk(r.cssRules); } };
    for (const sh of sheets) { try { walk(sh.cssRules); } catch {} } return out; }
  function motionWinner(el, now, mine, prop) { let by = null; const patches = new Set(Object.values(P).flatMap((rec) => rec.sheets || []));
    for (const { r, v } of motionRules([...document.styleSheets, ...document.adoptedStyleSheets].filter((sh) => !mine.includes(sh)), prop)) { if (v.join(',') !== now.join(',')) continue; const part = restParts(r).find((x) => elIs(el, x)); if (part) by = `${patches.has(r.parentStyleSheet) ? 'an earlier change' : 'the site\'s own rule'} (\`${part.slice(0, 140)}\`)`; }
    return by || 'another rule'; }
  function motionMiss(sheets, only = null) { const out = [];
    for (const [prop, word] of [['transitionProperty', 'transition'], ['animationName', 'animation']]) { const rules = motionRules(sheets, prop).filter((x) => !x.v.includes('all')); const seen = new Set();
      for (const { r, v } of rules) { for (const part of restParts(r)) { for (const el of (only ? (elIs(only, part) ? [only] : []) : edQ(part).slice(0, 3))) { if (seen.has(el)) continue; seen.add(el);
        const now = tpList(getComputedStyle(el)[prop]); const own = rules.filter((x) => restParts(x.r).some((y) => elIs(el, y))).map((x) => x.v.join(',')); if (own.includes(now.join(','))) continue; // a rule of this change decides
        const miss = v.filter((p) => (word === 'transition' ? !tpCovers(now, p) : !now.includes(p))); if (!miss.length) continue;
        out.push({ el, text: `the ${word} this change sets on ${whatIs(el)} (${v.join(', ')}) is not in effect: ${motionWinner(el, now, sheets, prop)} sets its ${word} to "${now.join(', ') || 'none'}" and wins whole, so ${miss.join(', ')} ${word === 'transition' ? (miss.length > 1 ? 'do not animate' : 'does not animate') : 'does not run'}` }); if (out.length >= 2) return out; } } } }
    return out; }
  window.__slMotion = (css) => { const sh = new CSSStyleSheet(); sh.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; const f = motionMiss([sh]).map((x) => x.text); document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sh); return f; }; /* for tests: a stylesheet on the page for a moment, what the motion check finds */
  // for tests: what a request about this element would carry of the page's code (the target's CSS, the map with its budget, the scripts);
  // and a tuned value written into a css text
  window.__slContext = async (el, text = '') => { const tcss = cssPack(el, 7000, blocksIn(el)); const map = await mapScripts(pageMap(el, { text, skip: new Set(tcss.used) })); return { target: { css: tcss.css, cut: tcss.cut }, map }; };
  window.__slTuneCss = (css, sel, prop, value) => tnCssSet(css, sel, prop, value, null);
  const CKM = new Map(); /* what the last check of a change found, as places on the page: proposal id → [{ at: () => rect, label }] */
  const MEDIA = 'img, svg, video, picture, canvas, iframe, input, select, textarea';
  function checkChange(id, before) { const rec = P[id]; if (!rec) return []; const found = []; const marks = []; CKM.set(id, marks); const boxOf = (el) => () => { let x = el; for (let i = 0; x && i < 6; i += 1, x = x.parentElement) { const r = x.getBoundingClientRect(); if (r.width >= 4 && r.height >= 4) return r; } return null; };
    // a part the change styled that showed before and has no size now (a picture collapsed, a block hidden)
    for (const [el, was] of before.styled || []) { if (!was || !el.isConnected) continue; const r = el.getBoundingClientRect(); if (r.width >= 4 && r.height >= 4) continue; const hidden = getComputedStyle(el).display === 'none'; const name = partName(el).text || whatIs(el); found.push(`${name} showed before this change and ${hidden ? 'is hidden' : 'has no size'} now`); marks.push({ at: boxOf(el.parentElement), label: `${partName(el).text} · not showing` }); if (found.length >= 2) break; }
    // a transition or animation the change sets that another rule overrides: the change jumps instead of easing
    for (const m of motionMiss(rec.sheets || [])) { found.push(m.text); marks.push({ at: boxOf(m.el), label: 'Motion not in effect' }); }
    // a blank band the change opened
    if (before.blank) { const now = blankOf(); const grew = now.px - before.blank.px; if (grew > 300 && now.max.px > 300 && now.max.px - before.blank.max.px > 200) { const nx = now.max.next; found.push(`a blank band about ${Math.round(now.max.px / 10) * 10}px tall opened ${nx ? `above ${whatIs(nx.closest('main > *') || nx)}` : 'on the page'}: nothing shows in it`); const { from, to, top } = { ...now.max, top: now.top }; marks.push({ at: () => ({ left: 0, top: top + from - scrollY, width: document.documentElement.clientWidth, height: to - from }), label: 'Blank band' }); } }
    const added = rec.nodes.filter((n) => n.nodeType === 1 && !/^(style|script)$/.test(n.localName));
    for (const el of [...new Set([...before.els, ...added])].filter((x) => x.isConnected)) { const r = el.getBoundingClientRect(); const name = whatIs(el);
      if ((r.height < 4 || r.width < 4) && (added.includes(el) || before.size.get(el) >= 4)) { found.push(`${name} has no size on the page now`); continue; }
      const was = before.seen.has(el) ? before.seen.get(el) : partsOf(el).length; const now = seenParts(el);
      if (r.top < innerHeight && r.bottom > 0 && was >= 2 && now < was * 0.5) found.push(`${name} is in view but ${was - now} of its ${was} visible parts are invisible now (opacity 0)`);
      // decoration (hidden from assistive tech, or no words and no picture: a band, a shade) may sit under or over anything, and a shape cut by a
      // clip-path fills only part of its box (the page answers what is under the rest): neither is checked for being covered
      const decor = el.getAttribute('aria-hidden') === 'true' || (!el.textContent.trim() && !el.matches(MEDIA) && !el.querySelector(MEDIA)); if (decor || getComputedStyle(el).clipPath !== 'none') continue;
      const y0 = Math.max(r.top, 0), y1 = Math.min(r.bottom, innerHeight); if (y1 - y0 < 40) continue; let hit = 0, tot = 0, by = null;
      for (const fx of [0.2, 0.5, 0.8]) for (const fy of [0.2, 0.5, 0.8]) { const x = r.left + r.width * fx, y = y0 + (y1 - y0) * fy; if (x < 0 || x > innerWidth) continue; tot += 1;
        const top = document.elementsFromPoint(x, y).find((e) => !ours(e)); if (top && !el.contains(top) && !top.contains(el) && !pinnedUi(top)) { hit += 1; by = by || top; } }
      if (tot && hit / tot >= 0.5) found.push(`${name} is covered by ${whatIs(by.closest('main > *') || by)}`); }
    for (const o of overlapsNow()) if (!before.overlaps.some((p) => p.a === o.a && p.b === o.b)) found.push(`${secLabel(o.b)} now slides ${o.px}px over ${secLabel(o.a)}, covering it`);
    // a button or link the change styled whose words now match their background (or sit transparent on a field of their colour) is unreadable:
    // a var() that does not exist leaves a background empty, and white words on a white field
    const sels = (rec.sheets || []).flatMap((sh) => { const out = []; const walk = (rules) => { for (const r of rules) { if (r.type === 4) walk(r.cssRules); else if (r.type === 1) out.push(...splitSel(r.selectorText)); } }; try { walk(sh.cssRules); } catch {} return out; });
    const cands = new Set(); for (const s of sels.slice(0, 80)) { if (cands.size > 60) break; for (const el of edQ(s.replace(TAIL, '')).slice(0, 40)) { if (el.matches('a, button, .btn')) cands.add(el); else el.querySelectorAll('a, button, .btn').forEach((x) => cands.add(x)); } }
    for (const el of cands) { if (!el.isConnected || !el.getClientRects().length) continue; const why = unreadable(el); if (why) { found.push(`${whatIs(el)} is unreadable: ${why}`); break; } }
    return [...new Set(found)].slice(0, 5); }
  const rgbOf = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const [r, g, b, a] = m[1].split(/[\s,/]+/).map(parseFloat); return { r, g, b, a: Number.isNaN(a) || a == null ? 1 : a }; };
  const nearColour = (a, b) => !!(a && b) && Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 30;
  // the colour behind an element: the nearest painted background up the tree (an image counts as unknown), else the page's white
  const behind = (el) => { for (let x = el; x && x !== document.documentElement; x = x.parentElement) { const cs = getComputedStyle(x); const c = rgbOf(cs.backgroundColor); if (c && c.a > 0.5) return c; if (cs.backgroundImage !== 'none') return null; } return { r: 255, g: 255, b: 255, a: 1 }; };
  function unreadable(el) { const cs = getComputedStyle(el); const fg = rgbOf(cs.color); if (!fg || fg.a < 0.5 || !(el.textContent || '').trim()) return null; const own = rgbOf(cs.backgroundColor);
    if (own && own.a > 0.5) return nearColour(fg, own) ? `its words are ${cs.color} on a ${cs.backgroundColor} background` : null;
    if (cs.backgroundImage !== 'none') return null; const back = behind(el.parentElement); return back && nearColour(fg, back) ? `its background is transparent and its words (${cs.color}) match the field behind it` : null; }
  // the check on its own, for tests (live/smoke): these ops on the page for a moment, what the check finds, then taken off
  window.__slCheck = async (ops) => { const id = `chk_${Date.now()}`; const b = snapBefore(ops); applyPatch({ id, ops }, true); await pause(1200); const f = checkChange(id, b); removePatch(id); return f; };
  // a comment on an element with a message, at a reach level, for tests: the thread as it stands once the answer (and its check) is in
  window.__slAsk = async (el, text, level) => { await newThread(el, { x: 0.5, y: 0.5 }); const t = S.threads[S.threads.length - 1]; if (level) S.reach[t.id] = level; await reply(t, text); return t; };
  window.__slReply = async (threadId, text, level) => { const t = S.threads.find((x) => x.id === threadId); if (!t) throw new Error('no such thread'); if (level) S.reach[t.id] = level; await reply(t, text); return t; };
  async function verify(t, e, before, { el, target, line, reach }) { const id = e.proposal.id; line('Checking the change on the page…'); await pause(1200); if (forwardedOut) return;
    // a change made for every page must stay at its level (reachFindings) as well as work on this page (checkChange)
    const miss0 = reachFindings(e.proposal); const found = [...miss0, ...checkChange(id, before)].slice(0, 5);
    const ck = (result, more = {}) => track('check', { result, findings: found.map((f) => String(f).slice(0, 200)), ...more }, { thread: t.id, proposal: id }); if (!found.length) { ck('ok'); return; }
    removePatch(id); await pause(400); if (forwardedOut) return; line('Fixing what the check found…'); let got = null, th = '';
    const active = t.entries.filter((x) => x.proposal && P[x.proposal.id]).map((x) => x.proposal.id); const took = e.proposal.replaces || [];
    const repairMap = window.__SL_NOMAP ? null : await mapScripts(pageMap(el, { text: found.join(' ') })); if (forwardedOut) return;
    await stream('reply', { threadId: t.id, repair: { entryId: e.id, findings: found }, target, agent: 'stardust', map: repairMap, device: RD.dev, block: blockKey(el), reach, active }, (ev) => {
      if (ev.type === 'thinking') { th = (th + ev.text).slice(-160); line(th); } else if (ev.type === 'error') toast(ev.message, 6000);
      else if (ev.type === 'result') { tnAdopt(t, ev.thread); got = ev.entry; render(); } else if (ev.type === 'tuners') tnOffered(t, ev); }); if (forwardedOut) return;
    // no second answer: the first change comes back, switched off when it reached beyond its level (it would land on every page)
    if (!got) { ck(miss0.length ? 'no-repair-off' : 'no-repair'); const m0 = CKM.get(id) || []; applyPatch({ id, ops: e.proposal.ops }); CKM.set(id, m0); if (miss0.length) setShown({ [id]: false }); const r0 = await api('thread/add', { threadId: t.id, entries: [{ author: 'stardust', text: `Checked on the page: ${found[0]}${miss0.length ? ' Switched off.' : ''}` }] }); if (forwardedOut) return; if (r0.thread) Object.assign(t, r0.thread); ckShow(t, id); return; }
    // Stardust asks instead: the changes the first one took the place of are back on (the server switched them on again)
    if (!got.proposal) { ck('repair-asked'); for (const pr of proposals()) if (took.includes(pr.id) && shownOf(pr) && !P[pr.id]) applyPatch({ id: pr.id, ops: pr.ops }); render(); return; }
    const b2 = snapBefore(got.proposal.ops); applyPatch({ id: got.proposal.id, ops: got.proposal.ops }); if (!P[got.proposal.id]) { ck('repair-not-applied', { next: got.proposal.id }); return; } line('Checking the change on the page…'); await pause(1200); if (forwardedOut) return;
    const miss = reachFindings(got.proposal); const still = [...miss, ...checkChange(got.proposal.id, b2)]; ck(still.length ? (miss.length ? 'still-broken-off' : 'still-broken') : 'repaired', { next: got.proposal.id, still: still.map((f) => String(f).slice(0, 200)) }); if (!still.length) return;
    if (miss.length) setShown({ [got.proposal.id]: false });
    const r = await api('thread/add', { threadId: t.id, entries: [{ author: 'stardust', text: `Checked on the page: ${still[0]}${miss.length ? ' Switched off.' : ''}` }] }); if (forwardedOut) return; if (r.thread) Object.assign(t, r.thread); ckShow(t, got.proposal.id); }
  // what the check found, marked where it is on the page (hatched, named) while that change is on and its comment open; and the two ways out
  // under the check's line in the card: Fix it (Stardust is asked again with the finding) and Switch off
  window.__slCheckOps = (ops) => { const id = `pck${Math.random().toString(36).slice(2, 8)}`; const before = snapBefore(ops); applyPatch({ id, ops }, true); const found = checkChange(id, before); const marks = (CKM.get(id) || []).filter((m) => m.at()).length; removePatch(id); CKM.delete(id); return { found, marks }; }; /* for tests: a change applied, checked and taken off */
  const CP = { layer: null, key: '' };
  function cpSync() { const list = S.visible && (S.select || S.comments) && !S.edit && !S.save && !TOUCH() ? S.threads.filter((t) => !t.draft && !isDock(t) && t.kind !== 'issue' && t.entries.some((e) => e.proposal)).sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0)) : [];
    const isOn = (t) => t.entries.some((e) => e.proposal && P[e.proposal.id]); const key = list.map((t) => `${t.id}:${isOn(t) ? 1 : 0}`).join(); if (!list.length) { CP.layer?.remove(); CP.layer = null; CP.key = ''; return; } if (CP.layer?.isConnected && CP.key === key) return;
    CP.layer?.remove(); const L = edH('div', { class: 'cpn' }); CP.layer = L; CP.key = key; list.forEach((t, i) => { const b = edH('button', { class: `cp${isOn(t) ? '' : ' off'}`, title: `${previewOf(t)}${isOn(t) ? '' : ' · switched off'}` }, String(i + 1)); b._t = t; b.onclick = (e) => { e.stopPropagation(); S.round.add(t.id); openThread(t); }; L.appendChild(b); }); pinsL.appendChild(L);
    const tick = () => { if (CP.layer !== L || !L.isConnected) return; const used = new Map(); for (const b of L.children) { const el = targetOf(b._t); const r = el && !ours(el) ? el.getBoundingClientRect() : null; const vis = !!r && r.bottom > 0 && r.top < innerHeight && (r.width > 0 || r.height > 0) && S.open !== b._t.id; b.style.display = vis ? '' : 'none'; if (vis) { const k = `${Math.round(r.left)},${Math.round(r.top)}`; const i = used.get(k) || 0; used.set(k, i + 1); b.style.left = `${Math.max(2, r.left - 9) + i * 16}px`; b.style.top = `${Math.max(2, r.top - 11)}px`; } } requestAnimationFrame(tick); }; tick(); }
  const CK = { tid: null, pid: null, layer: null, raf: 0 };
  function ckHide() { CK.layer?.remove(); CK.layer = null; CK.tid = CK.pid = null; }
  function ckShow(t, pid) { ckHide(); const marks = CKM.get(pid) || []; if (!marks.length || !P[pid]) return; CK.tid = t.id; CK.pid = pid; const L = edH('div', { class: 'ckm' }); for (const m of marks.slice(0, 3)) { const b = edH('i', { 'data-t': m.label }); b._at = m.at; L.appendChild(b); } $('.pins').appendChild(L); CK.layer = L;
    const tick = () => { if (!CK.layer || CK.layer !== L) return; if (!P[pid] || S.open !== t.id || !S.exp.has(t.id)) return ckHide(); for (const b of L.children) { const r = b._at(); if (!r) { b.style.display = 'none'; continue; } Object.assign(b.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); } requestAnimationFrame(tick); }; tick(); }
  const ckLine = (e) => (e?.author === 'stardust' && /^Checked on the page: /.test(e.text || '') ? e.text.replace(/^Checked on the page: /, '').replace(/ Switched off\.$/, '') : '');
  const ckOn = (t) => [...t.entries].reverse().map((x) => x.proposal).find((p) => p && P[p.id]) || null; /* the thread's latest change that is on the page */
  const ckActs = (t, e) => (ckLine(e) && t.entries[t.entries.length - 1] === e && ckOn(t) && !S.working[t.id] ? '<div class="cka"><button class="ckf" title="Ask Stardust again, with what the check found">Fix it</button><button class="cko" title="Take this change off the page">Switch off</button></div>' : '');
  cardsL.addEventListener('click', (e) => { const s = e.target.closest?.('.fsug button'); if (!s) return; e.stopPropagation(); const id = [...cardNodes].find(([, v]) => v.el?.contains(s))?.[0]; const t = S.threads.find((x) => x.id === id); if (!t || S.working[t.id]) return; const text = s.textContent; s.parentElement.remove(); reply(t, text); }); /* a click on an offered request sends it (not only fills the box) */
  cardsL.addEventListener('click', (e) => { const b = e.target.closest?.('.ckf, .cko'); if (!b) return; e.stopPropagation(); const id = [...cardNodes].find(([, v]) => v.el?.contains(b))?.[0]; const t = S.threads.find((x) => x.id === id); if (!t) return; const pr = ckOn(t);
    if (b.classList.contains('cko')) { if (pr) setShown({ [pr.id]: false }); ckHide(); render(); } else { ckHide(); reply(t, `Fix what the check found: ${ckLine(t.entries[t.entries.length - 1])}`); } });
  // an entry that just arrived fades in once (the mark is dropped after the animation, so later rebuilds do not replay it)
  function fresh(id) { S.fresh = S.fresh || new Set(); S.fresh.add(id); setTimeout(() => S.fresh.delete(id), 700); }
  // A change is shown or hidden (on the page) and, separately, added to the current view or not; only added changes go to next steps. Both persist.
  const curView = () => S.views.find((v) => v.id === S.viewId); const usedIn = (pr) => !!curView()?.patches.some((p) => p.id === pr.id);
  const shownOf = (pr) => pr.shown ?? !pr.discarded; const proposals = () => S.threads.flatMap((t) => t.entries.map((e) => e.proposal).filter(Boolean));
  async function use(t, proposalId) { const pr = t.entries.find((x) => x.proposal?.id === proposalId)?.proposal; if (!pr) return; const used = !usedIn(pr);
    const r = await api('use', { threadId: t.id, proposalId, viewId: S.viewId, used }); if (forwardedOut) return; if (r.error) return toast(r.error); S.views = r.views; if (r.view) { S.viewId = r.view.id; localStorage.setItem(`sl:view:${S.page.id}:${SPACE}`, S.viewId); } Object.assign(t, r.thread);
    if (used) applyPatch({ id: pr.id, ops: pr.ops }); render(); if (!used || pr.impacted || pr.kept) return; // impact once per change (kept = older data, already has it)
    S.working[t.id] = { thinking: '', agent: 'optel' }; render(); await stream('impact', { threadId: t.id, proposalId }, (ev) => { if (ev.type === 'result') Object.assign(t, ev.thread); else if (ev.type === 'error') toast(ev.message, 5000); }); delete S.working[t.id]; render(); }
  async function setShown(map) { const all = proposals(); for (const [id, on] of Object.entries(map)) { const pr = all.find((x) => x.id === id); if (pr) pr.shown = on; if (!on) removePatch(id); else if (pr) applyPatch({ id, ops: pr.ops }); } render(); const r = await api('show', { shown: map }); if (r.error) toast(r.error); }
  /* ---------- versions: named snapshots of which changes are on (and the redesign under them) ----------
     What the page shows is the work in progress; opening a version loads it, and once anything changes the menu says "Edited since …" with
     Save (over the version it came from) and Save as new. Opening another version keeps the work in progress as one Unsaved entry.
     A saved version is a page of its own: the menu opens it, or opens it in its editor. */
  // the changes on the page: this page's proposals, the site's changes made on other pages (block code, shared styles), the view's own
  const working = () => { const v = curView(); const ids = proposals().filter((pr) => P[pr.id]).map((pr) => pr.id); for (const c of S.site) if (P[c.proposalId] && !ids.includes(c.proposalId)) ids.push(c.proposalId); for (const x of v?.patches || []) if (P[x.id] && !ids.includes(x.id)) ids.push(x.id); return ids; };
  // each with its reach, so the plan sorts a block or style change into its layer as written (sitePlan)
  const workingPatches = () => { const v = curView(); return working().map((id) => { const r = reachById(id); return { id, ops: proposals().find((pr) => pr.id === id)?.ops || S.site.find((c) => c.proposalId === id)?.ops || v?.patches.find((x) => x.id === id)?.ops || [], ...(r ? { reach: r } : {}) }; }); };
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  // work still live in an add-on counts as edits: the dot and Save / Save as new appear at once (a save keeps it as a change first)
  const liveWork = () => hooks('live').some(Boolean);
  function edited() { const v = curView(); if (v?.kind === 'unsaved') return true; if (liveWork()) return true; return !sameSet(working(), (v?.patches || []).map((x) => x.id)) || (RD.runShown || null) !== (v?.runId || null); }
  // live work becomes changes first, so a version (or the Unsaved entry) has it
  const keepAll = () => Promise.all(S.threads.map((t) => keepLive(t.id))).catch(() => {});
  async function keepUnsaved() { await keepAll(); if (forwardedOut || !edited()) return; const w = working(); if (S.views.some((v) => v.kind !== 'unsaved' && sameSet(w, v.patches.map((x) => x.id)) && (v.runId || null) === (RD.runShown || null))) return;
    const r = await api('views/save', { kind: 'unsaved', patches: workingPatches(), runId: RD.runShown || null, base: S.viewId }); if (r.views) S.views = r.views; }
  // opening a version shows exactly its changes (Original: none) and its redesign
  async function applyView(id, keep = true) { track('version', { id: id || 'original', kind: S.views.find((x) => x.id === id)?.kind || (id ? 'gone' : 'original') }); if (keep) { await keepUnsaved(); if (forwardedOut) return; } const v = S.views.find((x) => x.id === id) || null; const prev = curView(); const ids = new Set((v?.patches || []).map((x) => x.id));
    const swap = !!(v?.runId || RD.mode === 'redesign'); if (swap) { const done = await showRedesign(v?.runId ? v : null); if (forwardedOut || (!done && v?.runId)) return; }
    for (const x of prev?.patches || []) if (!ids.has(x.id) && !proposals().some((pr) => pr.id === x.id)) removePatch(x.id);
    S.viewId = v ? v.id : null; if (S.page) localStorage.setItem(`sl:view:${S.page.id}:${SPACE}`, S.viewId || '');
    for (const x of v?.patches || []) if (!proposals().some((pr) => pr.id === x.id)) applyPatch({ id: x.id, ops: x.ops });
    // the site's changes made on other pages follow the version too (Original shows none of them)
    for (const c of S.site) { if (proposals().some((pr) => pr.id === c.proposalId)) continue; if (ids.has(c.proposalId)) applyPatch({ id: c.proposalId, ops: c.ops }); else removePatch(c.proposalId); }
    await setShown(Object.fromEntries(proposals().map((pr) => [pr.id, ids.has(pr.id)]))); if (forwardedOut) return; if (swap) reapplyEdits(); render(); }
  async function saveVersion(over) { await keepAll(); if (forwardedOut) return; const r = await api('views/save', { viewId: over || null, patches: workingPatches(), runId: RD.runShown || null }); if (forwardedOut || r.error) return toast(r.error, 4000);
    S.views = r.views; S.viewId = r.view.id; if (S.page) localStorage.setItem(`sl:view:${S.page.id}:${SPACE}`, S.viewId); render();
    // an add-on may take the saved version further (Save to EDS makes it a page): then it says so itself; else the save is said here
    const said = over ? `Saved “${r.view.name}”.` : `Saved as “${r.view.name}”.`; const st = await Promise.all(hooks('saved', r.view)); if (forwardedOut) return; if (!st.includes('started')) toast(said, 3500); return r.view; }
  /* ---------- the plan: a version's changes sorted into the site's code ----------
     Made here, from the page with the changes applied: each op translated by layer. CSS rules are rebased to the block's own selectors
     (the block class in the rule's text when Stardust wrote it, else the shortest selector inside the block that picks the same elements);
     other ops inside one block are kept to replay after decorate(); an image swap is the picture's place in its block. What has no place
     in the site's code is listed (left). The reach check reads it; an add-on may send it on (kit.plan). */
  // a block: EDS boilerplate (.block), Milo (data-block-status / data-block), or, on a designer's static page whose EDS copy has one block per
  // section (S.page.eds.blocks: { selector, prefix }), the section itself, named by the copy's block name
  // section (S.page.eds.blocks: [[selector, blockName], …]), the designer's element is the block, named as in the copy
  const edsBlocks = () => (Array.isArray(S.page?.eds?.blocks) ? S.page.eds.blocks : null);
  // the outermost matching element stands for the block (a card inside the cards' viewport is one block, not one per card)
  const mapped = (el) => { for (const [sel, name] of edsBlocks() || []) { try { let hit = el.closest(sel); if (!hit) continue; for (let up = hit.parentElement?.closest(sel); up; up = up.parentElement?.closest(sel)) hit = up; return { el: hit, name }; } catch {} } return null; };
  // a block built inside another (a card builder: home's product range draws discover cards) is the innermost element whose first class names a
  // block whose CSS the page loaded (/blocks/<name>/<name>.css): its rules, and a change to them, are that block's on every page
  let LB = null, LBat = 0; const loadedBlocks = () => { if (LB && Date.now() - LBat < 1000) return LB; LBat = Date.now(); return (LB = new Set([...document.styleSheets].map((x) => /\/blocks\/([a-z0-9-]+)\/\1\.css/.exec(x.href || '')?.[1]).filter(Boolean))); };
  const blockOf = (el) => { if (!el?.closest) return null; const b = el.closest('.block, [data-block-status], [data-block]'); if (b) { const lb = loadedBlocks(); for (let x = el; x && x !== b; x = x.parentElement) if (lb.has(x.classList?.[0])) return x; return b; } return mapped(el)?.el || null; };
  // an EDS or Milo block is named by its first class (the redesign's own blocks are sl-…, so the name is taken before any filtering)
  const blockName = (b) => { if (!b.classList.contains('block') && !b.hasAttribute('data-block-status') && !b.hasAttribute('data-block')) { const m = mapped(b); if (m && m.el === b) return m.name; }
    if (b.dataset.blockName) return b.dataset.blockName; if (b.classList[0] && b.classList[0] !== 'block') return b.classList[0]; return [...b.classList].filter((c) => c !== 'block' && c !== 'section' && !/^sl-/.test(c))[0] || null; };
  // the element's block by name, for the site's memory (the same block on another page): Milo and EDS say it in data-block-name
  const blockKey = (el) => { const b = blockOf(el); return b ? b.dataset.blockName || blockName(b) : null; };
  /* ---------- how far a comment's change reaches (docs/PROMPT-SCOPE-LEVELS.md) ----------
     This page (the default); This variant (every block of the selection's name with the same variant classes, on every page); All <block>
     blocks (every block of the name, every variant, on every page: the block's code). A change at style level (the site's shared styles,
     every page) is still read and kept, but the card no longer offers it. The level is picked on the card, kept on the thread and on each
     proposal made under it; block, variant and style changes are kept for the site (S.site) and applied on every page of it. */
  // How far a change reaches: where the site has a library of its blocks (component pages, or a library found on an
  // Edge Delivery host), the block or one of its variants; anywhere else, this page only. On a canvas frame with a library, the variant first.
  // a canvas is the block's own place, a virtual one too (drawn from this page): there a change may reach the block, a variant, or make a new look
  const libHas = (b) => !!b && (!!CV.links?.has(b) || (CV.on && !!CV.b && CV.id === b) || !!S.lib?.blocks?.has(b));
  const RUNTIME_CLS = /^(block$|sl-|is-|has-|js-|in-view$|is-visible$|aos-animate$|appear$|ev-container$)/;
  const reachBlock = (t) => { const el = targetOf(t); return (el && blockKey(el)) || t.reach?.block || null; };
  // the classes of the pinned block (its variant), without what scripts add
  const ownClasses = (t) => { const el = targetOf(t); const b = el && blockOf(el); const n = b && blockName(b); return b ? [...b.classList].filter((c) => c !== n && !RUNTIME_CLS.test(c)) : (t.reach?.classes || []); };
  // A new look (the "new" reach): Stardust names it, and it is a variant of that one class from then on (reach.look: its class, what it is for,
  // the classes of the instance it started from). The thread works on the look it made, its latest; the switch can still take it elsewhere.
  const lookOf = (t) => [...t.entries].reverse().map((e) => e.proposal?.reach).find((r) => r?.level === 'variant' && r.look?.class)?.look || (t.reach?.level === 'variant' && t.reach.look?.class ? t.reach.look : null);
  const reachClasses = (t) => { const lk = lookOf(t); return lk ? [lk.class] : ownClasses(t); };
  // asked for in so many words on a canvas: a new variant, another look (not "another style", "try another one" or "the new variants": those are
  // changes to what is there)
  const NEWV = /\b(a\s+new|another|an?\s+(?:extra|additional))\s+(variant|look)\b/i;
  const reachLevel = (t) => { const b = reachBlock(t); if (!libHas(b)) return 'element'; const lv = S.reach[t.id] || t.reach?.level; if (lv && lv !== 'style') return lv;
    return CV.on && targetOf(t)?.closest?.('.sl-cv-area') ? (reachClasses(t).length ? 'variant' : 'block') : 'element'; };
  const reachOf = (t) => { const level = isDock(t) ? 'element' : reachLevel(t); const block = /^(block|variant|new)$/.test(level) ? reachBlock(t) : null; if (/^(block|variant|new)$/.test(level) && !block) return { level: 'element', block: null };
    if (level === 'new') { const classes = ownClasses(t); return { level, block, ...(classes.length ? { classes } : {}) }; }
    if (level === 'variant') { const classes = reachClasses(t); const lk = lookOf(t); return classes.length ? { level, block, classes, ...(lk ? { look: lk } : {}) } : { level: 'block', block }; } return { level, block }; };
  const reachLabel = (r) => (r?.level === 'block' ? `All ${r.block} blocks` : r?.level === 'variant' ? (r.look ? `New look: ${r.look.class}` : `This variant (${(r.classes || []).join(' ')})`) : r?.level === 'new' ? 'New variant' : r?.level === 'style' ? 'Every page' : '');
  // a change's reach by its id: its proposal's, or the site's list (a change made on another page)
  const reachById = (id) => proposals().find((p) => p.id === id)?.reach || ((c) => (c ? { level: c.level, block: c.block, ...(c.classes ? { classes: c.classes } : {}) } : null))(S.site.find((c) => c.proposalId === id)) || null;
  const levelOf = (id) => reachById(id)?.level || 'element';
  // what a level reaches on this page: the selection, every block of the name, or every section (the shared styles)
  const reachEls = (t, level) => { if (level === 'variant') { const b = reachBlock(t), cls = reachClasses(t); return b ? blocksNamed(b).filter((x) => cls.every((c) => x.classList.contains(c))) : []; } if (level === 'style') return [...document.querySelectorAll('main > .section, main > div')].filter((x) => !ours(x) && x.getBoundingClientRect().height > 0); if (level === 'block') { const b = reachBlock(t); return b ? blocksNamed(b) : []; } return selsOf(t).map((q) => { try { return document.querySelector(q); } catch { return null; } }).filter(Boolean); };
  // the switch on the card: three small icons at the end of its tool row, each where it applies, the element on by default;
  // the block option names the block and counts its instances in its tooltip
  const REACH_I = { element: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="2.5" width="9" height="9" rx="1.5"/><rect x="5.5" y="5.5" width="3" height="3" rx=".5" fill="currentColor" stroke="none"/></svg>',
    block: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2" width="4" height="4" rx=".8"/><rect x="8" y="2" width="4" height="4" rx=".8"/><rect x="2" y="8" width="4" height="4" rx=".8"/><rect x="8" y="8" width="4" height="4" rx=".8"/></svg>',
    style: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M7 1.8c2.2 2.8 3.6 4.8 3.6 6.6a3.6 3.6 0 0 1-7.2 0C3.4 6.6 4.8 4.6 7 1.8Z"/></svg>',
    variant: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2" width="4" height="4" rx=".8" fill="currentColor"/><rect x="8" y="2" width="4" height="4" rx=".8"/><rect x="2" y="8" width="4" height="4" rx=".8"/><rect x="8" y="8" width="4" height="4" rx=".8"/></svg>',
    new: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2" width="4" height="4" rx=".8"/><rect x="8" y="2" width="4" height="4" rx=".8"/><rect x="2" y="8" width="4" height="4" rx=".8"/><path d="M10 7.8v4.4M7.8 10h4.4" stroke-linecap="round"/></svg>' };
  const reachHtml = (t) => { if (isDock(t)) return ''; const b = reachBlock(t); if (!libHas(b)) return ''; const cur = reachOf(t).level; const cls = reachClasses(t);
    const opt = (lv, title) => `<button class="rc${cur === lv ? ' on' : ''}" data-reach="${lv}" title="${esc(title)}">${REACH_I[lv]}</button>`;
    const lk = lookOf(t); const canNew = CV.on && CV.id === b;
    return `${opt('element', 'This page only')}${cls.length ? opt('variant', lk ? `The new look (${lk.class}): every ${b} block that carries it, on every page; no other variant` : `This variant (${cls.join(' ')}): every ${b} block with these classes, on every page; no other variant`) : ''}${opt('block', `All ${b} blocks: every variant, on every page`)}${canNew ? opt('new', `New variant: a look of its own for the ${b} block, made from this one, beside it on the canvas; no other ${b} block changes`) : ''}`; };
  // the page's CSS rules that pass a test (media queries kept), for Stardust: a block's whole CSS, or the shared styles not tied to any block
  function cssWhere(test, max = 12000) { const out = []; let n = 0;
    const pick = (rules) => { const got = []; for (const r of rules) { if (r.type === 4) { const inner = pick(r.cssRules); if (inner.length) got.push(`@media ${r.conditionText} {\n${inner.join('\n')}\n}`); } else if (r.type === 1 && test(r.selectorText, r)) got.push(r.cssText); } return got; };
    for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } if (sh.ownerNode?.hasAttribute?.('data-sl-patch')) continue; for (const s of pick(rules)) { if (n > max) break; out.push(s); n += s.length; } }
    return out.join('\n').slice(0, max); }
  const blockNames = () => [...new Set([...document.querySelectorAll('.block, [data-block-status], [data-block]')].map(blockName).filter(Boolean))];
  const cssOfBlock = (name) => cssWhere((sel) => token(name).test(sel));
  const cssShared = () => { const names = blockNames(); return cssWhere((sel, r) => !/\/blocks\//.test(r.parentStyleSheet?.href || '') && !names.some((b) => token(b).test(sel))); };
  // what ties a selector to this page rather than the site: a position, an id, a mark, a block's class or its section's
  const tiedTo = (sel) => { if (/#|:nth-|\[data-sl-|\.sl-mark-/.test(sel)) return 'a position or an id'; const b = blockNames().find((n) => token(n).test(sel) || sel.includes(`.${n}-container`)); return b ? `the ${b} block` : /-container\b/.test(sel) ? 'one section' : null; };
  // a block's rule starts at the block (a leading main or body is let through) and is tied to nothing on this page
  const startsAtBlock = (sel, name) => { const parts = sel.trim().replace(/^(?:body|main)(?:\s*>)?\s+/, '').split(/[\s>+~]+/); return !!parts[0] && token(name).test(parts[0]) && !/#|:nth-|\[data-sl-|\.sl-mark-/.test(sel); };
  // the answer stays at its level (§3): its CSS sorted into layers as Save does (planOf): at block level every rule lands in the block's code,
  // nothing left over, narrowed or swapping an image; at style level every rule lands in the shared stylesheet and nothing edits the page
  function reachFindings(pr) { const r = pr.reach; if (!r || r.level === 'element') return []; let plan; try { plan = sitePlan({ patches: [{ id: pr.id, ops: pr.ops, reach: r }] }); } catch (e) { return [`the change could not be sorted into the site's code: ${e.message}`]; }
    const out = [...plan.left]; const want = (r.level === 'block' || r.level === 'variant') ? r.block : '_global';
    for (const k of Object.keys(plan.code)) if (k !== want) out.push((r.level === 'block' || r.level === 'variant') ? `a change reached outside the ${r.block} block: it lands in ${k === '_global' ? 'the shared styles' : `the ${k} block`}` : `a change is tied to the ${k} block, not to the site's shared styles`);
    if (plan.marks?.length) out.push('a change is narrowed to one instance on this page'); if (plan.images?.length) out.push('an image change: images belong to each page');
    if (r.level === 'style' && Object.values(plan.code).some((p) => p.ops?.length)) out.push('a style for every page is CSS only; this change edits the page');
    return [...new Set(out)].slice(0, 5); }
  const edSection = (el) => el?.closest?.('main > .section') || null; const secClass = (sec) => [...sec.classList].find((c) => /-container$/.test(c)) || null;
  // own classes for a selector, without transient state classes (animation and state flags come and go)
  const edCls = (el) => [...el.classList].filter((c) => c !== 'block' && !/^(sl-|anim-|is-|has-)/.test(c) && !/^(active|open|visible|hidden|loaded|appear)$/.test(c)); const nth = (e) => `${e.localName}:nth-child(${[...e.parentElement.children].indexOf(e) + 1})`;
  // the shortest selector under root that picks exactly these elements: own classes, the parent's class and own, else the path of classes
  // from root as "> …"; each one narrowed with :not(.class) by what it picks too much of, and a position only when no class tells them apart
  function relSel(root, els) { const q = (sel) => { try { return [...root.querySelectorAll(`:scope ${sel}`)]; } catch { return []; } };
    const fits = (got) => got.length === els.length && els.every((e) => got.includes(e)); const mine = new Set(els.flatMap(edCls));
    const narrow = (sel) => { let s = sel; for (let i = 0; i < 4; i++) { const got = q(s); if (fits(got)) return s; if (!els.every((e) => got.includes(e))) return null;
      const counts = {}; got.filter((e) => !els.includes(e)).forEach((e) => edCls(e).forEach((c) => { if (!mine.has(c)) counts[c] = (counts[c] || 0) + 1; })); const cls = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]; if (!cls) return null;
      s = splitSel(s).map((part) => `${part}:not(.${cls})`).join(', '); } return null; };
    const c = edCls(els[0]); if (c.length && els.every((e) => edCls(e).join() === c.join())) { const own = `.${c.join('.')}`; const one = narrow(own); if (one) return one; const p = els[0].parentElement; if (p && p !== root && edCls(p).length) { const two = narrow(`.${edCls(p)[0]} > ${own}`); if (two) return two; } }
    const path = (el, strict) => { const parts = []; for (let e = el; e && e !== root; e = e.parentElement) parts.unshift(edCls(e).length && !strict ? `.${edCls(e)[0]}` : nth(e)); return `> ${parts.join(' > ')}`; };
    const paths = [...new Set(els.map((e) => path(e)))]; return narrow(paths.join(', ')) || [...new Set(els.map((e) => path(e, true)))].join(', '); }
  const splitSel = (s) => { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--; if (ch === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
  const TAIL = /((?:::?(?:hover|focus|focus-visible|focus-within|active|visited|link|checked|disabled|placeholder-shown|before|after|marker|placeholder|selection|first-line|first-letter))+)$/;
  // a rule's state pseudo-classes anywhere in it (a hover on an ancestor, :not(:hover) on the element) are not on the page at save time:
  // they come out of the selector used to find the rule's elements and stay in the selector that is written
  const STATE = /:(?:hover|focus-within|focus-visible|focus|active|visited|target)\b/g;
  const STATES_ONLY = /:(?:not|is|where)\(\s*(?::(?:hover|focus-within|focus-visible|focus|active|visited|target)\b\s*,?\s*)+\)/g;
  const unstate = (sel) => { let out = sel; for (let i = 0; i < 3; i += 1) out = out.replace(STATES_ONLY, '').replace(STATE, '').replace(/:(is|where)\(\s*,\s*/g, ':$1(').replace(/,\s*\)/g, ')').replace(/:(?:is|where)\(\s*\)/g, ''); return out; };
  // specificity (ids, classes + attributes + pseudo-classes, elements), the contents of :not/:is/:where/:has counted as written
  const spec = (sel) => { const t = sel.replace(/::?[\w-]+(?=\(|$|[\s>+~.,#[:])/g, (m) => (/^::/.test(m) ? ' x' : /^:(not|is|where|has)$/.test(m) ? '' : ' .p')); const a = (t.match(/#[\w-]+/g) || []).length, b = (t.match(/\.[\w-]+|\[[^\]]*\]/g) || []).length, c = (t.match(/(^|[\s>+~(,])[a-z][\w-]*/gi) || []).length; return [a, b, c]; };
  const weaker = (x, y) => (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) < 0;
  // the rules of the page's own stylesheets that set the same properties on the element: the rebased rule must not lose to them
  const competing = (el, props) => { let top = [0, 0, 0]; for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules; } catch { continue; } const walk = (list) => { for (const r of list) { if (r.type !== 1 && r.cssRules) { walk(r.cssRules); continue; } if (r.type !== 1 || !r.selectorText) continue; if (!props.some((pr) => r.style.getPropertyValue(pr))) continue; for (const part of splitSel(r.selectorText)) { try { if (el.matches(part)) { const sp = spec(part); if (weaker(top, sp)) top = sp; } } catch {} } } }; walk(rs); } return top; };
  // the rebased selector made as specific as the original and as the page's competing rules, by repeating its first class
  const padTo = (sel, need) => { let out = sel; for (let i = 0; i < 6 && weaker(spec(out), need); i += 1) { const m = /\.[\w-]+/.exec(out); if (!m) break; out = `${out.slice(0, m.index)}${m[0]}${out.slice(m.index)}`; } return out; };
  const hasState = (sel) => unstate(sel) !== sel;
  // the selector's suffixes at its top-level combinators (`.a:has(.b:hover) > .c:not(:hover)` → `.c:not(:hover)`, `> .c:not(:hover)`…), so a
  // rebased selector can keep the rule's own compounds, states included, under the block's or section's own class
  const suffixes = (sel) => { const out = []; let d = 0; for (let i = 0; i < sel.length; i++) { const ch = sel[i]; if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--; else if (!d && /[\s>+~]/.test(ch) && !/[\s>+~]/.test(sel[i - 1] || '')) out.push(sel.slice(i).trim()); } return out; };
  const token = (name) => new RegExp(`\\.${name.replace(/[-]/g, '\\-')}(?![\\w-])`);
  const edQ = (sel) => { try { return [...document.querySelectorAll(sel)].filter((e) => !ours(e)); } catch { return []; } };
  const imgRef = (v) => { const m = /\/img\/([a-f0-9]{16,64})\.(png|jpg|gif|webp)\b/.exec(String(v || '')); return m ? { url: String(v), hash: m[1], ext: m[2] } : null; };
  // a section's own words (not those of sections nested in it): the API checks the document's sections against them before reordering
  const ownText = (sec) => { let out = ''; const w = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n && out.length < 800; n = w.nextNode()) if (n.parentElement?.closest('.section') === sec) out += ` ${n.nodeValue}`; return out.replace(/\s+/g, ' ').trim().slice(0, 600); };
  const isSection = (el) => el?.matches?.('main > .section');
  // the element alone among its kind on the page: its rarest own class (of two as rare, the rarer on the whole page), then two of them
  // (null when no class tells it apart)
  const soleSel = (el, kind) => { const peers = edQ(kind); const n = (c) => peers.filter((p) => p.matches(c)).length; const cls = edCls(el).filter((c) => c !== 'section').map((c) => `.${c}`).sort((a, b) => n(a) - n(b) || edQ(a).length - edQ(b).length);
    if (cls[0] && n(cls[0]) === 1) return `${kind}${cls[0]}`; for (const [i, a] of cls.entries()) for (const c of cls.slice(i + 1)) if (n(`${a}${c}`) === 1) return `${kind}${a}${c}`; return null; };
  // a mark (per-instance edits): when no class tells a section or a block apart from its like, the save adds a class to that
  // one in the document (the section's section-metadata style, the block's class list), never a place, which breaks once the author edits
  // the content. While the plan is made the class is on the page too, so the rebased selectors are checked with it. A section is its number
  // in the document (data-sl-n), a block its place among the blocks of its name in that section. No marks on a redesign (its document is
  // made anew) or where the sections are not numbered: places then, as a last resort.
  const MARKS = { on: null }; const secOf = (el) => el.closest('main .section');
  const markOf = (el) => { const m = MARKS.on; if (!m) return null; if (m.has(el)) return m.get(el).cls; const sec = isSection(el) ? el : secOf(el); const n = sec?.dataset.slN; if (n == null) return null; let mk;
    if (el === sec) mk = { section: +n, cls: `sl-mark-${n}` };
    else { const name = blockName(el); const k = [...sec.querySelectorAll(`.${name}`)].filter((x) => blockOf(x) === x && secOf(x) === sec).indexOf(el); if (k < 0) return null; mk = { section: +n, block: name, index: k, cls: `sl-mark-${n}-${k + 1}` }; }
    el.classList.add(mk.cls); m.set(el, mk); return mk.cls; };
  // a section by its classes (section-metadata styles), else by a mark, else by its place in main as a last resort
  const sectionSel = (sec) => { const own = soleSel(sec, 'main > .section'); if (own) return own; const mk = markOf(sec); return mk ? `main .section.${mk}` : `main > .section:nth-child(${[...sec.parentElement.children].indexOf(sec) + 1})`; };
  // one block among the blocks of its name: its variant classes, else its section's classes before it, else a mark; null when it is the only one
  const blockSel = (b, name) => { if (edQ(`.${name}`).length < 2) return null; const own = soleSel(b, `.${name}`); if (own) return own; const sec = edSection(b); if (!sec) return null; const one = (s) => (edQ(s).length === 1 ? s : null);
    const ss = soleSel(sec, 'main > .section'); const bySec = ss && one(`${ss} .${name}`); if (bySec) return bySec; const mk = markOf(b); if (mk) return `.${name}.${mk}`;
    // no marks: the shortest path to it from the section (classes, then places)
    return one(`${sectionSel(sec)} .${name}`) || one(`${sectionSel(sec)} ${relSel(sec, [b])}`); };
  // the blocks of a name in document order (EDS, Milo, or the designer's elements mapped to the copy's blocks): an image's block by its place
  const blocksNamed = (name) => [...new Set([...(document.querySelector('main') || document.body).querySelectorAll('*')].filter((e) => !ours(e)).map(blockOf).filter(Boolean))].filter((b) => blockName(b) === name);
  function sitePlan(v) { MARKS.on = v.runId || !document.querySelector('main .section[data-sl-n]') ? null : new Map();
    // each patch with its reach (a block or style change goes to its layer as written): the version's own, else the proposal's or the site's
    const withReach = { ...v, patches: (v.patches || []).map((x) => (x.reach ? x : ((r) => (r ? { ...x, reach: r } : x))(reachById(x.id)))) };
    // a block made in Stardust and placed by this version comes with it: its CSS (its change) and its files (newBlocks, below)
    for (const x of [...withReach.patches]) for (const o of x.ops || []) { const m = o.op === 'block' ? cvMadeOf(o.block) : null; if (m && !withReach.patches.some((y) => y.id === m.id)) withReach.patches.push({ id: m.id, ops: m.ops, reach: { level: 'block', block: o.block } }); }
    try { const plan = planOf(withReach); const used = JSON.stringify(plan.code); const marks = [...(MARKS.on?.values() || [])].filter((mk) => new RegExp(`\\.${mk.cls}(?![\\w-])`).test(used)); if (marks.length) plan.marks = marks;
      // the new looks the version's changes make (a block's variant of one class, made in Stardust): the save declares them with the block's code
      const looks = new Map(); for (const x of withReach.patches) { const r = x.reach; if (r?.level === 'variant' && r.look?.class && plan.code[r.block] && !looks.has(`${r.block}.${r.look.class}`)) looks.set(`${r.block}.${r.look.class}`, { block: r.block, class: r.look.class, note: r.look.note || '', from: r.look.from || [] }); }
      if (looks.size) plan.looks = [...looks.values()];
      // the new blocks the version's changes make (make_block): the save writes their module, their contract and its reference document (their
      // CSS is the change's, in plan.code under their name)
      const made = new Map(); for (const x of withReach.patches) { const b = proposals().find((p) => p.id === x.id)?.block || S.site.find((c) => c.proposalId === x.id)?.block;
        if (b?.name && !made.has(b.name)) made.set(b.name, { name: b.name, title: b.title || '', note: b.note || '', js: b.js || '', contract: b.contract || null, md: b.md || '' }); }
      if (made.size) plan.newBlocks = [...made.values()]; return plan; } finally { for (const [el, mk] of MARKS.on || []) el.classList.remove(mk.cls); MARKS.on = null; } }
  function planOf(v) { const plan = { code: {}, images: [], left: [] }; let reorder = false; const add = (name, part) => { const k = name || '_global'; plan.code[k] = plan.code[k] || { css: [], ops: [] }; return plan.code[k]; }; const pics = new Set();
    // one selector of a CSS rule: where its elements live decides the layer and the rebased selector; the rebased selector must pick on the
    // page what the rule picked (a rule for one hero must not reach every section with a background), else the block's or section's own
    // selector narrows it, else the rule is left
    // a change made for every page (PROMPT-SCOPE-LEVELS.md) goes to its layer as written, never narrowed: at style level the rule must be the site's
    // (tied to nothing on this page), at block level it must start at the block; otherwise it is left, with the reason
    // an element an add-on marked for its own rules ([data-slp="…"], set by the change's attr ops) has no mark in the site's code: a rule
    // written against the mark is rebased to the element's selector in its block or section, never saved with it
    // (an add-on writes a change for every block without marks: what it still marks is this page's, at any reach)
    const MARKED = /\[data-slp=/;
    let reach = null;
    const place = (sel, ds, media, at = MARKED.test(sel) ? null : reach) => { if (at?.level === 'style') { const why = tiedTo(sel); return why ? plan.left.push(`a rule tied to this page (${why}), not the site's shared styles: ${sel.slice(0, 80)}`) : add(null).css.push({ sel, ds, media }); }
      if (at?.level === 'block' || at?.level === 'variant') return startsAtBlock(sel, at.block) ? add(at.block).css.push({ sel, ds, media }) : plan.left.push(`a rule reached outside the ${at.block} block: ${sel.slice(0, 80)}`);
      const tail = TAIL.exec(sel)?.[1] || ''; const probe = tail ? sel.slice(0, -tail.length) : sel; const els = edQ(unstate(probe)); if (!els.length) return plan.left.push(`a style for ${sel.slice(0, 60)}: nothing on the page matches`);
      const exact = (s) => { const got = edQ(unstate(s)); return got.length === els.length && els.every((e) => got.includes(e)); };
      // a rule with a state inside it keeps that state: a candidate that lost it would style the elements at rest
      const pick = (name, cands) => { let hit = null; for (const c of cands) { const s = typeof c === 'function' ? c() : c; if (s && !MARKED.test(s) && exact(s) && (!hasState(probe) || hasState(s))) { hit = s; break; } } if (!hit) return plan.left.push(`a style for ${sel.slice(0, 60)}: no selector in the code picks only those elements`);
        // as specific as the rule was on the canvas, and as the block's or site's own rules for the same properties on the same element
        const props = ds.map((d) => d.split(':')[0].trim()); const need = [spec(probe), competing(els[0], props)].reduce((x, y) => (weaker(x, y) ? y : x)); add(name).css.push({ sel: `${padTo(hit, need)}${tail}`, ds, media }); };
      const roots = [...new Set(els.map(blockOf))]; if (roots.length === 1 && roots[0]) { const b = roots[0], name = blockName(b); const m = token(name).exec(probe);
        // the block itself: its own selector (on a designer's static page the mapped element stands for the block)
        const own = els.length === 1 && els[0] === b ? '' : ` ${relSel(b, els)}`;
        // on a designer's static page the block's name is the copy's, not a class here: nothing to check it against
        if (!b.matches(`.${name}`)) { add(name).css.push({ sel: m && !MARKED.test(sel) ? sel.slice(m.index) : `.${name}${own}${tail}`, ds, media }); return; }
        return pick(name, [m && probe.slice(m.index), ...[probe, ...suffixes(probe)].filter((x) => !/^[>+~]/.test(x)).map((x) => `.${name} ${x}`), `.${name}${own}`, () => ((one) => one && `${one}${own}`)(blockSel(b, name))]); }
      const secs = [...new Set(els.map(edSection))]; if (secs.length === 1 && secs[0]) { const sec = secs[0], sc = secClass(sec), name = sc ? sc.replace(/-container$/, '') : null; const m = sc && token(sc).exec(probe); const rel = els.length === 1 && els[0] === sec ? '' : ` ${relSel(sec, els)}`;
        return pick(name, [m && `main ${probe.slice(m.index).replace(/^(\.[\w-]+):nth-of-type\(\d+\)/, '$1')}`, ...[probe, ...suffixes(probe)].filter((x) => !/^[>+~]/.test(x)).map((x) => `main .${sc || 'section'} ${x}`), `main .${sc || 'section'}${rel}`, () => `${sectionSel(sec)}${rel}`]); }
      plan.left.push(`a style for ${sel.slice(0, 60)}: it spans sections`); };
    const frames = []; const walk = (rules, media) => { for (const r of rules) { if (r.type === 4) { walk(r.cssRules, media ? `${media} and ${r.conditionText}` : r.conditionText); continue; } if (r.type === 7) { frames.push(r); continue; } if (r.type !== 1) { plan.left.push(`a ${r.cssText.split(/[\s{]/)[0]} rule`); continue; }
      const ds = r.style.cssText.split(/;(?![^(]*\))/).map((d) => d.trim()).filter(Boolean); if (ds.length) for (const sel of splitSel(r.selectorText)) place(sel, ds, media);
      for (const u of r.style.cssText.matchAll(/url\(["']?([^"')]+)["']?\)/g)) { const ref = imgRef(u[1]); if (ref && !plan.images.some((im) => im.css && im.hash === ref.hash)) plan.images.push({ css: true, ...ref }); } } };
    const keep = () => { for (const f of frames.splice(0)) { const name = f.name; const b = Object.entries(plan.code).find(([, part]) => part.css.some((r) => r.ds.some((d) => /^animation(-name)?:/.test(d) && new RegExp(`\\b${name}\\b`).test(d))))?.[0]; (plan.code[b || '_global'] = plan.code[b || '_global'] || { css: [], ops: [] }).raw = [...(plan.code[b || '_global'].raw || []), f.cssText]; } };
    // an op's elements: on the page as it is; an attr op whose change hid them from its own selector (a class swapped) is found in its
    // record, and its selector is made with the attributes as they were
    const recorded = (pid, o) => { const rec = P[pid]; if (!rec) return []; const keys = [...Object.keys(o.set || {}), ...(o.remove || [])]; return (rec.attrs || []).filter((a) => keys.length && keys.every((k) => k in a.snap)).map((a) => a); };
    // A change that restructures the page (moves, wraps, inserts) is planned step by step: each op's elements are found on the page as it
    // stands when that op runs, which is how the block's code replays them. Looked up on the finished page instead, a wrap's own target no
    // longer matches (the cards now sit inside the wrapper) and the op was left out of the save, with every move before it (four
    // bento columns were saved as CSS only). The change is taken off, its ops go back on one at a time as each is planned, then the whole
    // change is put back; all inside one task, so nothing paints in between.
    const DOM_OP = /^(insert|move|wrap|attr|content|click)$/;
    for (const p of v.patches || []) { const pReach = p.reach && /^(block|variant|style)$/.test(p.reach.level) ? p.reach : null; reach = pReach;
      const steps = !!P[p.id] && (p.ops || []).some((o) => /^(move|wrap|insert)$/.test(o.op)) && (p.ops || []).filter((o) => DOM_OP.test(o.op)).length > 1; const temps = []; if (steps) removePatch(p.id, true);
      for (const o of p.ops || []) { reach = MARKED.test(`${o.target || ''} ${o.parent || ''}`) ? null : pReach; try {
      if (o.op === 'style') { try { const sh = new CSSStyleSheet(); sh.replaceSync(o.css || ''); walk(sh.cssRules, null); keep(); } catch { plan.left.push('a style Stardust wrote: unreadable'); } continue; }
      // a behaviour goes with the block it names (the earliest in its text; the reach's block at block level), else with the page
      if (o.op === 'script') { const js = String(o.js || '').trim(); if (!js) continue; if (reach?.level === 'style') { plan.left.push('a behaviour: a style for every page is CSS only'); continue; }
        const named = blockNames().map((n) => [n, js.search(new RegExp(`\\.${n.replace(/-/g, '\\-')}(?!\\w)`))]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
        add(reach?.level === 'block' || reach?.level === 'variant' ? reach.block : named[0]?.[0] || null).ops.push({ op: 'script', js }); continue; }
      // a block placed on the page: the document gets it, in a section of its own by the section it was placed by (numbered as before the changes)
      if (o.op === 'block') { const at = edQ(o.target)[0]; const sec = at && [...document.querySelectorAll('main .section[data-sl-n]')].find((x) => x.contains(at)); if (!sec) { plan.left.push(`the ${o.block || 'new'} block placed on the page: the section it was placed by is not one of the document's`); continue; }
        (plan.placed ||= []).push({ section: +sec.dataset.slN, position: o.position === 'beforebegin' ? 'before' : 'after', block: o.block, html: o.html }); continue; }
      if (reach?.level === 'style') { plan.left.push(`a ${o.op}: a style for every page is CSS only`); continue; }
      if ((reach?.level === 'block' || reach?.level === 'variant') && o.op === 'content') { plan.left.push('a text change: words belong to each page, not the block'); continue; }
      if (o.op === 'attr') { const set = o.set || {}; const keys = Object.keys(set).filter((k) => k !== 'data-slp'); const ref = imgRef(set.src) || imgRef(set.srcset);
        if (ref) { const el = edQ(o.target)[0]; const img = el?.localName === 'img' ? el : null; if (!img) continue; const pic = img.closest('picture') || img; if (pics.has(pic)) continue; pics.add(pic); const b = blockOf(pic), root = b || document.querySelector('main') || document.body;
          // the picture it was: EDS names it media_<hash> in the delivered page (the API finds its place in the document there); a Milo section
          // background is the section-metadata's background, by its path
          const was = P[p.id]?.attrs?.find((a) => a.el === img)?.snap?.src || img.getAttribute('src'); const media = /media_[0-9a-f]{20,}\.[a-z0-9]+/i.exec(was || '')?.[0] || null;
          const bg = img.closest('.section-background') ? (() => { try { return new URL(was, location.href).pathname; } catch { return null; } })() : null;
          const all = [...root.querySelectorAll('picture, img')].filter((x) => (x.localName === 'picture' || !x.closest('picture')) && (b || !blockOf(x))); plan.images.push({ block: b ? blockName(b) : null, blockIndex: b ? blocksNamed(blockName(b)).indexOf(b) : 0, index: all.indexOf(pic), media, ...(bg ? { bg } : {}), alt: img.alt || '', ...ref }); continue; }
        if (!keys.length && !(o.remove || []).length) continue; if (keys.every((k) => k === 'style') && !(o.remove || []).length) continue; }
      const sels = [o.target, o.op === 'insert' || o.op === 'move' ? o.parent : null].filter(Boolean); let sets = sels.map(edQ); let was = null;
      // whole sections moved among main's sections: the document's sections in the new order (sections nested in them go along)
      if (o.op === 'move' && sets[0].length && sets[0].every(isSection) && sets[1].length && (['beforebegin', 'afterend'].includes(o.position) ? isSection(sets[1][0]) : sets[1][0].localName === 'main')) { reorder = true; continue; }
      if (o.op === 'attr' && !sets[0].length) { was = recorded(p.id, o); sets[0] = was.map((a) => a.el); } if (sets.some((x) => !x.length)) { plan.left.push(`a ${o.op}: nothing on the page matches`); continue; }
      let roots = [...new Set(sets.flat().map(blockOf))];
      // a change for every block of the name: every element must be in a block of that name; the op is written against the first block and replays on each
      if (reach?.level === 'block' || reach?.level === 'variant') { if (!roots.length || roots.some((x) => !x || blockName(x) !== reach.block)) { plan.left.push(`a ${o.op} reached outside the ${reach.block} block`); continue; } const b0 = roots[0]; sets = sets.map((els) => els.filter((x) => blockOf(x) === b0)); roots = [b0]; if (sets.some((x) => !x.length)) { plan.left.push(`a ${o.op}: nothing in one ${reach.block} block matches`); continue; } }
      if (roots.length !== 1 || !roots[0]) { plan.left.push(`a ${o.op} outside a block`); continue; } const b = roots[0], rel = (els) => splitSel(relSel(b, els)).map((x) => `:scope ${x}`).join(', '); /* every selector of a list starts at the block */
      const op = { ...o }; delete op.target; delete op.parent; if (o.op === 'attr') { op.set = Object.fromEntries(Object.entries(o.set || {}).filter(([k]) => k !== 'data-slp')); if (!Object.keys(op.set).length) delete op.set; }
      if (was) { const nowv = was.map((a) => Object.fromEntries(Object.keys(a.snap).map((k) => [k, a.el.getAttribute(k)]))); was.forEach((a) => Object.entries(a.snap).forEach(([k, val]) => (val == null ? a.el.removeAttribute(k) : a.el.setAttribute(k, val)))); op.target = rel(sets[0]); was.forEach((a, i) => Object.entries(nowv[i]).forEach(([k, val]) => (val == null ? a.el.removeAttribute(k) : a.el.setAttribute(k, val)))); }
      else op.target = rel(sets[0]); if (sels[1]) op.parent = rel(sets[1]);
      // a change made on one of several blocks of the name replays on that one only: its variant classes or its mark (its place in the
      // document without marks)
      const name = blockName(b); if (b.matches(`.${name}`) && !reach) { const all = edQ(`main .${name}`); if (all.length > 1 && all.includes(b)) { const only = soleSel(b, `.${name}`) || ((mk) => mk && `.${name}.${mk}`)(markOf(b)); if (only) op.only = only; else op.nth = all.indexOf(b); } } add(name).ops.push(op);
      } finally { if (steps && DOM_OP.test(o.op)) { const tid = `plan_${p.id}_${temps.length}`; applyPatch({ id: tid, ops: [o] }, true); temps.push(tid); } } }
      if (steps) { for (const tid of temps.reverse()) removePatch(tid); applyPatch({ id: p.id, ops: p.ops }, true); } }
    // on a redesign the run's units are the document's order already
    if (reorder && !v.runId) { const secs = [...document.querySelectorAll('main .section')]; if (secs.every((x) => x.hasAttribute('data-sl-n'))) plan.sections = secs.map((x) => ({ n: +x.dataset.slN, text: ownText(x) }));
      else plan.left.push('the new order of sections: a section on the page was not there before the changes'); }
    return plan; }
  // the plan for some ops on their own, for tests: applied for a moment, planned, taken off
  window.__slSitePlan = (v) => sitePlan(v); window.__slShown = () => proposals().filter((p) => shownOf(p) && P[p.id]).map((p) => ({ id: p.id, ops: p.ops, reach: p.reach })); // for tests
  window.__slPlanOf = (ops, reach = null) => { const id = `plan_${Date.now()}`; applyPatch({ id, ops }, true); const plan = sitePlan({ patches: [{ id, ops, ...(reach ? { reach } : {}) }] }); removePatch(id); return plan; };
  // the level check on its own, for tests: these ops at this reach for a moment, what the check finds, then taken off
  window.__slReachCheck = (ops, reach) => { const id = `plan_${Date.now()}`; applyPatch({ id, ops }, true); const found = reachFindings({ id, ops, reach }); removePatch(id); return found; };
  // the menu stays open through an action: the row lights up, the icon blinks while the page is saved, the row reads the step
  const menuOpen = () => !!(S.menu && $('.menu .vm')); const lit = (id) => { S.vlit = { id: id || '', at: Date.now() }; }; const redraw = (id) => { if (id !== undefined) lit(id); if (menuOpen()) versionsMenu(); };
  // the page settled: no change still waiting for its elements (up to 15 s)
  const settled = async () => { for (let i = 0; i < 60 && Object.keys(waiting).length; i++) await new Promise((r) => setTimeout(r, 250)); };
  function versionsMenu() { const base = curView(), ed = edited(), name = (v) => (v ? v.name : 'Original'); const unsaved = S.views.find((v) => v.kind === 'unsaved');
    const sub = (v) => (!v ? 'as designed' : v.kind === 'unsaved' ? 'kept automatically' : hookFirst('versionSub', v) || `${v.kind === 'redesign' ? `redesign, ${v.fixes || 0} fixes` : `${v.patches.length} change${v.patches.length === 1 ? '' : 's'}`} · ${ago(v.at).toLowerCase()}`);
    const row = (v) => `<div class="vr${S.vlit && S.vlit.id === (v?.id || '') && Date.now() - S.vlit.at < 1500 ? ' lit' : ''}"><button data-v="${v?.id || ''}" class="${(S.viewId || null) === (v?.id || null) ? 'on' : ''}"><span class="vn">${esc(name(v))}</span><span class="sub">${sub(v)}</span></button>${v && v.kind !== 'unsaved' ? hookHtml('versionRow', v) : ''}</div>`;
    // what Save writes over: the version open, or the one the Unsaved changes started from
    const over = base?.kind === 'unsaved' ? S.views.find((v) => v.id === base.base && v.kind !== 'unsaved') : base;
    // a reviewer environment without versions (SL_OFF versions): the edits show, nothing offers to keep them
    const head = ed ? `<div class="vh"><span>${base?.kind === 'unsaved' ? `Unsaved changes${over ? ` since ${esc(over.name)}` : ''}` : `Edited since ${esc(name(base))}`}</span>${S.off?.has('versions') ? '' : ((dis) => `${over ? `<button data-vs="save"${dis}>Save</button>` : ''}<button data-vs="new"${dis}>Save as new</button>`)(needSignIn() ? ` disabled title="${esc(signInHint())}"` : '')}</div><hr>` : '';
    openMenu(`<div class="vm"></div>${head}${unsaved ? row(unsaved) : ''}${row(null)}${S.views.filter((v) => v.kind !== 'unsaved').map(row).join('')}`, (m) => {
      // the open version's name renames it: Enter saves, Escape leaves it
      m.querySelectorAll('[data-v]').forEach((b) => { b.onclick = async (e) => { const v = b.classList.contains('on') && e.target.closest('.vn') && S.views.find((x) => x.id === b.dataset.v && x.kind !== 'unsaved'); if (v) return rename(v, b.closest('.vr'));
        if ((S.viewId || '') === b.dataset.v && !edited()) return; lit(b.dataset.v); b.classList.add('lit'); await applyView(b.dataset.v || null); redraw(b.dataset.v); }; });
      m.querySelectorAll('[data-vs]').forEach((b) => { b.onclick = async () => { b.disabled = true; b.textContent = 'Saving…'; const v = await saveVersion(b.dataset.vs === 'save' ? over.id : null); redraw(v ? v.id : undefined); }; });
      hooks('versionsMenu', m); }, $('.views')); }
  function rename(v, r) { r.innerHTML = `<input value="${esc(v.name)}" maxlength="60">`; const i = r.querySelector('input'); i.focus(); i.select();
    i.onkeydown = async (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') return versionsMenu(); if (ev.key !== 'Enter') return; const name = i.value.trim(); if (!name || name === v.name) return versionsMenu(); i.disabled = true; const x = await api('views/rename', { viewId: v.id, name }); if (x.views) S.views = x.views; else if (x.error) toast(x.error, 4000); versionsMenu(); }; }

  /* ---------- analyse / start ---------- */
  // A call already under way may still build a card after the gate. Keep its DOM hidden so its caller can finish without replacing the gate.
  const forwardedAside = (html) => { const w = $('.startwrap'); w.querySelector('.start.aside')?.remove(); if (html) w.insertAdjacentHTML('beforeend', `<div class="start aside" style="display:none"><button class="x" title="Close">×</button>${html}</div>`); };
  // a card closes the menu open over it (a save's confirmation was drawn under the versions menu, its Save button out of reach)
  function startCard(html) { if (forwardedOut && html !== FORWARDED_GATE) return forwardedAside(html); const w = $('.startwrap'); if (html && S.menu) closeMenu(); w.innerHTML = html ? `<div class="start"${html === FORWARDED_GATE ? ' role="alert"' : ''}><button class="x" title="Close">×</button>${html}</div>` : '';
    const c = w.querySelector('.start'); if (c) { dock(c, startFrom(c)); new ResizeObserver(() => { if (c.isConnected) { dock(c, c._from); if (PH()) placeCards(); } }).observe(c);
      // on a phone a panel with a header folds to it (a tap on the header), to see the page under it
      const hd = c.querySelector('.hd2'); if (hd) { hd.insertAdjacentHTML('beforeend', `<button class="pfold" title="Fold">${I.chev}</button>`); hd.addEventListener('click', (e) => { if (!PH() || (e.target.closest('button, a, input, label') && !e.target.closest('.pfold'))) return; if (unfocus()) return c.classList.remove('min'); c.classList.toggle('min'); }); } }
    if (PH() && c?.querySelector('.hd2') && S.open) { S.exp.delete(S.open); S.open = null; dropDrafts(); render(); }
    if (PH()) placeCards(); const x = w.querySelector('.start > .x'); if (x) x.onclick = (e) => { e.stopPropagation(); if (RD.keyCancel) RD.keyCancel(); startCard(''); }; }
  async function analyse() { if (S.page && (S.page.generic || !S.page.optel?.prepared)) return optelRun(true); startCard(`<p><span class="dots"><i></i><i></i><i></i></span> Reading the page with what the site knows…</p>`); const r = await api('analyse', {}); if (forwardedOut) return;
    if (r.needsAgent) return startCard('<p>There is no prepared reading for this page.</p>'), wireStart();
    if (r.error) return startCard(`<p>${esc(r.error)}</p>`), wireStart();
    const had = new Set(S.threads.map((t) => t.id)); S.threads = r.threads.map((t) => ({ ...t, _new: !had.has(t.id) })); startCard(''); setCm('comments', true); if (r.audienceLine) toast(r.audienceLine, 6000); }
  function wireStart(prompt) { const w = $('.startwrap'); w.querySelector('[data-copy]')?.addEventListener('click', () => { navigator.clipboard.writeText(prompt); toast('Copied'); }); w.querySelector('[data-close]')?.addEventListener('click', () => startCard('')); w.querySelector('[data-analyse]')?.addEventListener('click', analyse); }

  /* ---------- toolbar ---------- */
  // a card the toolbar opens (a menu, the gallery): as wide as the toolbar and right over it (under it, when there is no room above),
  // with a notch pointing at the icon that opened it (a tool's chevron: the tool), and that icon lit while it is open
  // want: a width of its own (the gallery: as wide as its references), at least the toolbar's and at most the window's, centred on the toolbar
  function dock(el, from, want = 0) { el._from = from; el._want = want; const b = bar.getBoundingClientRect(); if (!b.width) { Object.assign(el.style, { width: '', minWidth: '', maxWidth: '', left: '', top: '', bottom: '', transform: '' }); el.classList.remove('notched', 'below'); return; }
    const o = vp(), bl = b.left - o.x, bt = b.top - o.y, bb = b.bottom - o.y;
    const w = Math.min(o.w - 16, Math.max(b.width, want * UZ)), x = Math.max(8, Math.min(o.w - 8 - w, bl + b.width / 2 - w / 2)); Object.assign(el.style, { width: `${w / UZ}px`, minWidth: '0', maxWidth: 'none', maxHeight: PH() ? `${(o.h * 0.5) / UZ}px` : '', overflowY: PH() ? 'auto' : '' });
    const r = el.getBoundingClientRect(), up = bt - r.height - 10 >= 8, y = up ? bt - r.height - 10 : bb + 10;
    Object.assign(el.style, { left: `${x / UZ}px`, top: `${y / UZ}px`, bottom: 'auto', transform: 'none' }); el.classList.toggle('below', !up);
    const at = from && (from.closest('.cms, .svs, .ops, .sps') || from); el.classList.toggle('notched', !!at && !PH()); if (!at) return; const a = at.getBoundingClientRect(); el.style.setProperty('--nx', `${(a.left - o.x + a.width / 2 - x) / UZ}px`); }
  // the toolbar moved (dragged, the window resized, the page zoomed): its cards go with it
  function redock() { for (const el of [$('.menu'), $('.galwrap > .gal'), $('.startwrap > *')]) if (el) dock(el, el._from, el._want); }
  new ResizeObserver(() => redock()).observe(bar);
  // a card from the toolbar's Stardust or OpTel points at that icon; when the toolbar doesn't show it, at the menu it was in
  const startFrom = (c) => { const k = c.querySelector('[data-kind]')?.dataset.kind; const b = k === 'optel' ? $('.op') : k === 'stardust' ? $('.rdz') : null; return b && !b.classList.contains('hidden') && b.getBoundingClientRect().width ? b : k ? $('.more') : null; };
  function closeMenu() { S.menu = null; $('.menuwrap').innerHTML = ''; bar.querySelectorAll('button.open').forEach((x) => x.classList.remove('open')); if (PH()) placeCards(); }
  function openMenu(html, wire, from) { closeMenu(); S.menu = true; $('.menuwrap').innerHTML = `<div class="menu">${html}</div>`; const m = $('.menu'); wire(m); dock(m, from); from?.classList.add('open'); if (PH()) placeCards(); }
  // the comment tool: Select (a click opens a new comment; only the comments opened in this round show) or Comments (every comment,
  // collapsed). One tool at a time: Save or the gallery from the toolbar end it, and its comments go out of sight.
  // Select and Comments are two switches, independent: Select picks parts of the page and starts changes; Comments shows every
  // comment on the page (pins and cards) and lets the designer use them. With Comments off only the current comment shows: the one the last
  // selection made (S.round holds it).
  S.cmMode = 'select';
  function shows(t) { return S.comments || (S.select && S.round.has(t.id)); }
  function setCm(mode, on) { on = !!on; if (forwardedOut && on) return; const key = mode === 'comments' ? 'comments' : 'select'; if (S[key] === on) { render(); return; } track('mode', { mode: key, on }); if (on) { if (S.save) setSave(false); if (S.gal) galleryClose(); }
    S[key] = on; if (key === 'select' && on) S.round = new Set(); if (!S.select && !S.comments) { S.exp.clear(); S.open = null; S.round = new Set(); } else if (key === 'comments' && !on) { for (const id of [...S.exp]) if (!S.round.has(id)) S.exp.delete(id); if (S.open && !S.round.has(S.open)) S.open = null; }
    if (!S.select) { hl.style.display = 'none'; hover = null; } hoverE(null); dropDrafts(); render(); paintPage(); }
  $('.ask').onclick = () => xrAskBar();
  $('.sel').onclick = () => setCm('select', !S.select); $('.cmt').onclick = () => setCm('comments', !S.comments);
  // the Save tool: Select (pick parts of the page to keep, or drag them onto the page being redesigned) or Gallery (the references); its chevron chooses
  S.svMode = !BR || localStorage.getItem('sl:svmode') === 'gallery' ? 'gallery' : 'select'; if (!BR) $('.svm').classList.add('hidden');
  function saveToggle(on = !S.save) { track('board', { on: !!on }); if (S.gal) galleryClose(); setSave(on); if (S.save) { if (S.select) setCm('select', false); if (S.comments) setCm('comments', false); if (!S.board.length) toast('Click anything worth keeping, or drag it onto the page being redesigned.', 3500); } hl.style.display = 'none'; render(); }
  $('.sv').onclick = () => { if (S.svMode === 'gallery') { if (!S.gal) { if (S.select) setCm('select', false); if (S.comments) setCm('comments', false); } galleryToggle(); } else saveToggle(); };
  $('.svm').onclick = () => { if (S.menu) return closeMenu(); openMenu(`<button data-m="select" class="${S.svMode === 'select' ? 'on' : ''}">Select<span class="sub">keep or drag parts of this page</span></button><button data-m="gallery" class="${S.svMode === 'gallery' ? 'on' : ''}">Gallery<span class="sub">your references</span></button>`, (m) => m.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { closeMenu(); S.svMode = b.dataset.m; localStorage.setItem('sl:svmode', S.svMode); if (S.svMode === 'gallery') { if (S.save) setSave(false); if (S.select || S.comments) setCm(S.cmMode, false); if (!S.gal) galleryToggle(); else render(); } else saveToggle(true); }; }), $('.svm')); };
  $('.views').onclick = () => { if (S.menu) return closeMenu(); versionsMenu(); };
  /* ---------- the designer's references (the board), as a gallery over the toolbar ----------
     Every reference saved from any site: its picture and what it is (Stardust names the design, not the content). Typing filters; Enter asks
     Stardust (AI search). A click opens the reference in split view, in Save mode, to drag any part of it into the page; a reference can also be
     dragged straight onto an element (a comment opens with it) or into a comment. Save (keep parts of this page) lives here too. */
  // the gallery: from the toolbar, a click on a reference opens its page beside (openModel); from a comment card (forId), a click attaches it to that comment
  function galleryToggle(forId = null) { if (S.gal) { if (S.gal.forId === forId) return galleryClose(); S.gal.forId = forId; return; } closeMenu(); S.gal = { q: '', ids: null, busy: false, forId }; galleryDraw(true); render(); loadBoard(); }
  function galleryClose() { S.gal = null; $('.galwrap').innerHTML = ''; render(); }
  function galleryDraw(first) { const g = S.gal, w = $('.galwrap'); if (!g) return;
    if (first || !w.firstElementChild) { w.innerHTML = `<div class="gal"><div class="gh"><input placeholder="Search your references: describe a look, a component, a mood"></div><div class="gr"></div></div>`;
      const inp = w.querySelector('input'); if (!TOUCH()) setTimeout(() => inp.focus({ preventScroll: true }), 30);
      // the search is Stardust's: it reads what the designer asks for against each reference's design (indexed when it was saved), as they type
      const search = async () => { clearTimeout(g.t); const q = g.q.trim(); if (!q) { g.ids = null; g.busy = false; return galleryDraw(); } const n = (g.n = (g.n || 0) + 1); g.busy = true; galleryDraw();
        const r = await api('board/search', { q }).catch((x) => ({ error: x.message })); if (forwardedOut || S.gal !== g || n !== g.n) return; g.busy = false; if (r.error) toast(r.error, 4000); else g.ids = r.ids; galleryDraw(); };
      inp.oninput = () => { g.q = inp.value; clearTimeout(g.t); g.t = setTimeout(search, 600); if (!g.q.trim()) search(); };
      inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') return galleryClose(); if (e.key === 'Enter') search(); };
      const row = w.querySelector('.gr'); row.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); row.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; }, { passive: false }); }
    const items = g.ids ? g.ids.map((id) => S.board.find((r) => r.id === id)).filter(Boolean) : S.board;
    const row = w.querySelector('.gr'); row.innerHTML = g.busy ? '<p class="ge"><span class="dots"><i></i><i></i><i></i></span> Stardust is looking…</p>' : items.length ? items.map((r) => `<div class="gt" role="button" tabindex="0" draggable="true" data-gm="${r.id}" title="${esc(r.design || r.label)}${r.design || !r.qualities?.length ? '' : `: ${esc(r.qualities.join('; '))}`} · ${esc(refHost(r))}">${r.thumb ? `<img src="${boardThumb(r)}" alt="">` : '<i class="gi"></i>'}<span>${esc(r.label)}</span><i class="gx" title="Remove from the board">×</i></div>`).join('')
      : `<p class="ge">${!S.board.length ? 'No references yet. With Save (the bookmark), click anything worth keeping, on any site.' : 'Nothing fits that. Try other words.'}</p>`;
    row.querySelectorAll('[data-gm]').forEach((b) => { const r = S.board.find((x) => x.id === b.dataset.gm); b.onclick = () => { if (g.forId) { attachToggle(g.forId, r.id, true); galleryClose(); } else openModel(r); };
      b.ondragstart = (e) => { e.dataTransfer.setData('text/x-sl-ref', JSON.stringify({ id: r.id, host: refHost(r), label: r.label })); e.dataTransfer.effectAllowed = 'copy'; };
      // remove: the × (hover or focus), or Delete on the focused tile; Enter opens, like a click
      b.querySelector('.gx').onclick = (e) => { e.stopPropagation(); removeRef(r); }; b.querySelector('.gx').onmousedown = (e) => e.stopPropagation();
      b.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeRef(r); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } }; });
    // opened from the toolbar, it points at Save; from a comment card (to attach), it has no notch
    // as wide as every reference on the board side by side (168 px tiles, 10 px gaps, its padding and border), so a search doesn't resize it
    dock(w.firstElementChild, g.forId ? null : $('.sv'), S.board.length * 178 + 12); }
  // a reference removed from the gallery: gone from the board here at once, from the server after a moment (Undo in the toast puts it back)
  let rmPending = null;
  // the board the server answers with leaves out the next removal still waiting; a removal that fails puts its reference back, and says so
  const flushRemove = () => { const p = rmPending; if (!p) return; rmPending = null; clearTimeout(p.t);
    const back = (why) => { if (!S.board.some((x) => x.id === p.ref.id)) S.board.splice(Math.min(p.at, S.board.length), 0, p.ref); if (S.gal) galleryDraw(); render(); toast(`Could not remove ${p.ref.label}: ${String(why).slice(0, 80)}`, 5000); };
    api('board/remove', { id: p.ref.id }).then((res) => { if (!Array.isArray(res.board)) return back(res.error || 'no answer'); boardSeen = res.board.map((r) => r.id).join(); S.board = rmPending ? res.board.filter((r) => r.id !== rmPending.ref.id) : res.board; if (S.gal) galleryDraw(); render(); if (BR) window.postMessage({ __sl: 'board-changed' }, '*'); }).catch((e) => back(e.message)); };
  function removeRef(r) { flushRemove(); const at = S.board.indexOf(r); if (at < 0) return; S.board = S.board.filter((x) => x !== r); rmPending = { ref: r, at, t: setTimeout(flushRemove, 6000) }; galleryDraw(); render();
    toast(`Removed: ${r.label}`, 6000, { label: 'Undo', run: () => { if (rmPending?.ref !== r) return; clearTimeout(rmPending.t); rmPending = null; S.board.splice(Math.min(at, S.board.length), 0, r); galleryDraw(); render(); } }); }
  addEventListener('pagehide', flushRemove);
  // leaving: how long, and whether an answer was still being written (the server finishes it; the visitor never saw it)
  const T0 = Date.now(); addEventListener('pagehide', () => { track('leave', { secs: Math.round((Date.now() - T0) / 1000), busy: Object.keys(S.working || {}).length, threads: (S.threads || []).length }); flushTrack(); });
  // a reference opens beside the page (split view, Save mode): drag any part of it onto an element here
  // a reference saved before its place was recorded: found by its own markup instead (its tag and classes, then its first words)
  function whereOf(html) { const t = document.createElement('template'); t.innerHTML = String(html || ''); const el = t.content.firstElementChild; if (!el) return null;
    const tag = el.tagName.toLowerCase(); const cls = [...el.classList].filter((c) => /^[a-z][\w-]*$/i.test(c)).slice(0, 3).map((c) => `.${CSS.escape(c)}`).join('');
    return { sel: tag + cls, tag, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80), y: 0 }; }
  async function openModel(r) { const u = r?.source?.url; if (!u) return toast('This reference has no page to open.', 3500); if (S.gal) galleryClose();
    if (!BR) { window.open(u, '_blank', 'noopener'); return; } const wh = r.where || whereOf(r.html); const at = wh && !wh.frame ? `&sl-at=${encodeURIComponent(JSON.stringify(wh))}` : ''; const x = await splitOpen(`${u.split('#')[0]}#sl-model${at}`, 0.5); toast(x?.error ? `No split view: ${String(x.error).slice(0, 90)}` : 'Drag any part of it onto this page.', 4500); }
  // outside the gallery and its buttons, a click closes it
  window.addEventListener('pointerdown', (e) => { if (!S.gal) return; const path = e.composedPath(); if (path.includes($('.galwrap')) || path.includes($('.sv')) || path.includes($('.svm')) || path.includes($('.menuwrap')) || path.includes($('.toastwrap')) || path.some((x) => x.classList?.contains('bd'))) return; galleryClose(); }, true);
  // Sign-in, only when the API asks for one (GET /api/auth/config: { required, signIn, label? }, or the host's mount option `auth`). It runs on a
  // website of its own (signIn), never on this page: the page holds only a Stardust session (x-sl-session), handed back in the address (the
  // state checked at the start). With the extension, its background signs in and holds the session; the page only learns who is signed in.
  // No sign-in configured: nobody signs in, and nothing of it shows.
  let imsOn = false; let imsProfile = null; let imsSigned = false; let forwardedProblemText = ''; let forwardedAuthGen = 0; let forwardedPersonMissing = false;
  // saving a version writes as the signed-in designer: on the viewer the controls wait for the sign-in; a local API (the development loop) needs none
  const API_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(API);
  const needSignIn = () => AUTH.on && MODE === 'viewer' && !imsSigned && !API_LOCAL;
  const signInHint = () => (FORWARDED ? 'Who is signed in could not be checked' : imsOn ? `${AUTH.label} to save versions` : 'Saving versions needs a sign-in this host does not offer');
  const authSignIn = () => { if (FORWARDED || !AUTH.url) return; const st = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('sl:auth:state', st); track('signin'); flushTrack();
    location.href = `${AUTH.url}/?back=${encodeURIComponent(location.href)}&state=${st}&api=${encodeURIComponent(API)}`; }; // the server the session is for (a sign-in website may serve more than one)
  function forwardedProblem(message) { if (!FORWARDED || forwardedOut) return; forwardedProblemText = String(message || 'Could not check the sign-in.').slice(0, 200); imsSigned = false; imsProfile = null; const b = $('.ims');
    if (b) { b.classList.remove('on'); b.classList.toggle('hidden', forwardedPersonMissing); b.title = 'Who is signed in could not be checked'; b.innerHTML = I.user; } if (S.page) toast(forwardedProblemText, 6000); }
  function forwardedProblemShow() { if (forwardedProblemText && S.page) toast(forwardedProblemText, 6000); }
  async function forwardedMe() { if (forwardedOut) return { ended: true }; const r = await apiFetch(`${API}/api/auth/me`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    if (!r) return { error: 'Could not check the sign-in.' }; if (await forwardedRefused(r)) return { ended: true }; const j = await r.json().catch(() => null);
    if (r.status === 404) return { missing: true }; if (j?.email) return { me: j }; return { error: j?.error || `HTTP ${r.status}` }; }
  async function authUi(b) { const wasSigned = imsSigned; let me = null, forwardedResult = null;
    if (BR) me = (await extReq({ auth: 'state' }))?.me || null;
    else if (FORWARDED) { if (!imsSigned && !forwardedPersonMissing) { b.classList.remove('on', 'hidden'); b.title = 'Checking who is signed in'; b.innerHTML = I.user; } const gen = ++forwardedAuthGen, r = forwardedResult = await forwardedMe(); if (forwardedOut || gen !== forwardedAuthGen) return r; if (r.me) { me = r.me; forwardedProblemText = ''; forwardedPersonMissing = false; }
      else if (r.missing) { forwardedProblemText = ''; forwardedPersonMissing = true; imsSigned = false; imsProfile = null; b.classList.remove('on'); b.classList.add('hidden'); b.title = 'Who is signed in is not available'; b.innerHTML = I.user; return r; } else if (!r.ended) { forwardedProblem(r.error); return r; } else return r; }
    else if (AUTH_SESS) { const r = await api('auth/me', {}, 'POST', { 'x-sl-session': AUTH_SESS }).catch(() => null); if (r?.email) me = r; else if (r?.error) { AUTH_SESS = ''; localStorage.removeItem('sl:auth'); } }
    imsSigned = !!me; imsProfile = me ? { displayName: me.name, first_name: me.first, email: me.email } : null;
    if (!me) { b.classList.remove('on'); b.classList.toggle('hidden', FORWARDED && forwardedOut); b.title = FORWARDED ? 'Who is signed in could not be checked' : `${AUTH.label} to use Stardust`; b.innerHTML = I.user; if (!FORWARDED && wasSigned) { AUTHOR.name = ''; localStorage.removeItem('sl:name'); render(); } if (S.menu && $('.menu .vm')) versionsMenu(); return; }
    const name = me.name || me.email || 'Signed in'; const first = firstName(me.first || name); if (first && AUTHOR.name !== first) { AUTHOR.name = first; localStorage.setItem('sl:name', first); render(); }
    b.classList.remove('hidden'); b.classList.add('on'); b.title = `Signed in as ${name}`; b.innerHTML = `<b>${esc((first || name)[0].toUpperCase())}</b>`; if (S.menu && $('.menu .vm')) versionsMenu(); return forwardedResult || me; }
  const imsSignIn = () => { if (!imsOn || FORWARDED) return; if (BR) { track('signin'); flushTrack(); extReq({ auth: 'signin' }); return; } authSignIn(); };
  async function imsUi() { const b = $('.ims'); if (!b) return; if (!imsOn) { b.classList.add('hidden'); return; } if (FORWARDED) return authUi(b); b.classList.remove('hidden'); return authUi(b); }
  $('.ims').onclick = async () => { if (S.menu) return closeMenu(); if (!imsOn) return;
    if (FORWARDED) { if (!imsSigned) return imsUi(); const who = imsProfile?.displayName || imsProfile?.email || 'you'; const email = imsProfile?.email || '';
      return openMenu(`<div class="vh"><span>Signed in as ${esc(who)}</span></div>${email && email !== who ? `<div class="vh"><span class="sub">${esc(email)}</span></div>` : ''}`, () => {}, $('.ims')); }
    if (!imsSigned) return imsSignIn(); const who = imsProfile?.displayName || imsProfile?.email || 'you'; const email = imsProfile?.email || '';
    return openMenu(`<div class="vh"><span>Signed in as ${esc(who)}</span></div>${email && email !== who ? `<div class="vh"><span class="sub">${esc(email)}</span></div>` : ''}<hr><button data-a="out">Sign out</button>`, (m) => { m.querySelector('[data-a="out"]').onclick = async () => { closeMenu(); track('signout'); flushTrack(); if (BR) await extReq({ auth: 'signout' }); else { await api('auth/logout', {}, 'POST', { 'x-sl-session': AUTH_SESS }).catch(() => null); AUTH_SESS = ''; localStorage.removeItem('sl:auth'); } imsUi(); signedOut(); }; }, $('.ims')); };
  // what the API asks of the people who use it: the host's own answer (mount option `auth`: false, or { signIn, required, label }), else the API's
  const authReady = (FORWARDED ? Promise.resolve(null) : O.auth !== undefined ? Promise.resolve(O.auth || null) : api('auth/config', {}, 'GET').catch(() => null)).then((c) => {
    const u = typeof c?.signIn === 'string' ? c.signIn.trim().replace(/\/$/, '') : ''; AUTH.url = /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/.test(u) ? u : null;
    AUTH.on = typeof c?.required === 'boolean' ? c.required : !!AUTH.url; if (typeof c?.label === 'string' && c.label.trim()) AUTH.label = c.label.trim().slice(0, 40);
    imsOn = FORWARDED || (AUTH.on && (BR || !!AUTH.url)); if (FORWARDED) return imsUi(); imsUi(); });
  // signed out: when the API needs a sign-in, nothing works without it, so the page says that and nothing else, in place of the panel; signed in
  // again (the extension tells every tab; the viewer comes back from the sign-in website), the overlay starts over
  let gated = false;
  async function signedOut() { if (gated) return; gated = true; if (FORWARDED) { forwardedOut = true; forwardedAuthGen += 1; S.visible = true; host.style.display = ''; showBar(); const b = $('.ims'); b?.classList.add('hidden'); } else { await authReady; imsUi(); }
    startCard(FORWARDED ? FORWARDED_GATE : imsOn ? `<p><b>${esc(AUTH.label)}</b> to use Stardust here.</p><p class="sub">What you ask, change and save goes out as you.</p><div class="acts"><button data-signin>${esc(AUTH.label)}</button></div>`
      : `<p>Stardust needs a sign-in, and this host cannot sign in.</p><p class="sub">Use the Stardust extension, or open the page where the sign-in can return.</p>`);
    $('.startwrap [data-signin]')?.addEventListener('click', () => imsSignIn()); if (FORWARDED) forwardedShut(); }
  function forwardedShut() { $('.startwrap > .start > .x')?.remove(); xrDismiss(); xrAskBarClose(); closeMenu(); if (S.gal?.t) clearTimeout(S.gal.t); if (S.gal) galleryClose(); if (S.save) setSave(false); setCm('select', false); setCm('comments', false);
    for (const el of root.children) { if (el === ui) for (const child of ui.children) forwardedInert(child); else forwardedInert(el); } if (!forwardedObserver) { forwardedObserver = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) forwardedInert(n); }); forwardedObserver.observe(root, { childList: true, subtree: true }); } for (const [id, w] of Object.entries(waiting)) { w.disconnect(); clearTimeout(w.t); delete waiting[id]; } clearTimeout(resume.t); for (const id of Object.keys(S.incoming)) delete S.incoming[id];
    if (rmPending) { clearTimeout(rmPending.t); rmPending = null; } if (S.edit) { clearTimeout(S.edit.t); edClose(); } for (const T of Object.values(TN)) { for (const id of Object.keys(T.timers)) { clearTimeout(T.timers[id]); delete T.timers[id]; } T.undo.length = 0; T.redo.length = 0; T.scrub = null; T.dirty.clear(); } for (const stop of edDragStops) stop();
    hl.style.display = 'none'; clearTimeout(press?.lp); press = null; undrag(); tnTextCommit(true); dzHide(); root.querySelectorAll('.dname, .dstage').forEach((el) => el.remove()); document.querySelectorAll('[data-sl-run]').forEach((el) => el.remove()); for (const cancel of FRAME_WAITS) cancel(); FRAME_WAITS.clear(); clearTimeout(toast.t); $('.toastwrap').innerHTML = ''; $('.first')?.remove(); tourAway(); bdMenuClose(); for (const el of [CV.bar, CV.stage, CV.nav, CV.props, BD.tools]) if (el) el.inert = true; for (const line of LINES) line.close(); LINES.clear();
    clearTimeout(tqT); TQ.length = 0; clearInterval(DR.timer); DR.timer = null; RD.keyCancel?.(); for (const fn of [DR.readyRes, DR.doneRes, DR.pickRes, DR.builtRes, DR.finRes]) { try { fn?.(); } catch {} } for (const fn of FORWARDED_ENDED_HANDLERS) { try { fn(); } catch (e) { console.error('[stardust] add-on sign-in ended', e); } } }
  function signedIn() { if (!gated) return; gated = false; startCard(''); boot(true); }
  if (BR) window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'auth') return; imsUi(); if (e.data.me) signedIn(); else signedOut(); });
  // a save's confirmation, with the extension: a card here that frames the extension's own page (confirm.html). The page this runs on
  // cannot read it, type in it or click it; the frame tells the card its height, nothing else. Closing the card (its ×) is a no
  const CONFIRM_SRC = /^chrome-extension:\/\/[a-p]{32}\/confirm\.html#[a-f0-9]{24}$/;
  if (BR) window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'confirm') return;
    if (e.data.close) { if ($('.startwrap .slcf')) startCard(''); return; } if (!CONFIRM_SRC.test(e.data.src || '')) return;
    // nothing of ours may lie over the frame (Chrome then counts it as covered): the first-use coach goes, a save being a real action
    firstDone(); const theme = /t-(light|cream)/.test(host.className) ? 'light' : 'dark';
    startCard(`<iframe class="slcf" title="Confirm the save" src="${esc(e.data.src)}&theme=${theme}"></iframe>`); });
  window.addEventListener('message', (e) => { const f = $('.startwrap .slcf'); if (!f || e.source !== f.contentWindow || typeof e.data?.__slConfirmH !== 'number') return;
    f.style.height = `${Math.round(Math.min(Math.max(e.data.__slConfirmH, 80), innerHeight * 0.72))}px`; });

  /* ---------- the first-run tour ----------
     Four steps over the page itself, the first time someone signed in opens Stardust (once per browser with the extension, which keeps it
     for every site; once per site on the viewer), and again from the menu. It only draws: the page dimmed with holes over what each step is
     about, a sample selection on a real heading or block, a ring on the toolbar's button, a tooltip. Nothing is selected, asked, read or saved;
     the page cannot be clicked while it runs; the scroll it took to show a part is given back at the end. Skip or Esc ends it, Next (Enter, →)
     goes on, Back (←) goes back. */
  const TOUR = { on: false, i: 0, el: null, raf: 0, y: 0, steps: [], keys: null };
  const tourSeen = async () => { if (localStorage.getItem('sl:tour') === '1') return true; if (BR) return !!(await extReq({ tour: 'get' }))?.seen; return false; };
  const tourMark = () => { try { localStorage.setItem('sl:tour', '1'); } catch {} if (BR) extReq({ tour: 'done' }); };
  // what can be pointed at: on screen and seen (an element a canvas hides has a size but is not seen)
  const tShown = (el) => { if (el?.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null; const r = el?.getBoundingClientRect?.(); return r && r.width > 4 && r.height > 4 ? r : null; };
  const tInView = (el) => { const r = tShown(el); return !!r && r.top >= 56 && r.bottom <= innerHeight - 150; };
  // what the steps point at, on this page as it is: a heading to ask about, a block for its canvas, the toolbar's own buttons
  const tourHeading = () => { const hs = [...document.querySelectorAll('main h1, main h2, main h3, h1, h2')].filter((h) => !ours(h) && tShown(h)); return hs.find(tInView) || hs[0] || null; };
  const tourBlock = () => { const bs = [...document.querySelectorAll('main .block, main [data-block-status], main [data-block]')].filter((b) => !ours(b) && !/metadata$/.test(b.classList[0] || '') && (tShown(b)?.height || 0) > 60 && blockName(b));
    return bs.find(tInView) || bs.find((b) => tShown(b).top >= 0 && tShown(b).top < innerHeight - 200) || bs[0] || null; };
  const tourBtn = (...sels) => sels.map((q) => $(q)).find((b) => b && !b.classList.contains('hidden') && tShown(b)) || null;
  function tourSteps() { const h = tourHeading(); const b = tourBlock(); const bn = b ? pnHuman(blockName(b)) : '';
    return [
      { t: 'Select and ask', page: h, bar: tourBtn('.sel'), tag: h ? partName(h).text : '',
        p: `With <b>Select</b> on, click any part of the page${h ? ', like this one,' : ''} and say what you would like: <i>“make it bolder”</i>, <i>“round the corners”</i>. Stardust changes it live, and every change gets a switch to turn it off again.` },
      { t: 'Open a block’s canvas', page: b, bar: null, tag: bn,
        p: b ? `Select a block, or anything in it, and its card offers <span class="tchip">◆ Open the ${esc(bn)} canvas</span>: every variant of this block across the site, side by side, to change them together.`
          : 'On an Edge Delivery site, select a block, or anything in it, and its card offers <span class="tchip">◆ Open the canvas</span>: every variant of that block across the site, side by side, to change them together.' },
      { t: 'Read real usage', page: null, bar: tourBtn('.op', '.opm'),
        p: '<b>Real Usage Data</b> reads this page with its real visits: how far people get, what they click, where they leave. Each finding becomes a thread you can ask Stardust to fix.' },
      { t: 'Save the version', page: null, bar: tourBtn('.views'),
        p: 'Your changes stay a draft until you keep them here as a <b>version</b>. <b>Save as a page</b> then writes it to your site, a new branch of its repository and a copy of the page in DA, only after you confirm, with your own GitHub token.' }].filter((st) => !(st.t === 'Save the version' && S.off?.has('versions'))); }
  function tourStart() { if (TOUR.on) return; closeMenu(); firstDone(); TOUR.on = true; TOUR.i = 0; TOUR.y = scrollY; TOUR.steps = tourSteps(); track('tour', { step: 'start' });
    const t = document.createElement('div'); t.className = 'tour'; t.innerHTML = `<svg aria-hidden="true"></svg><div class="tsel"><span class="tag"></span></div><div class="tring"></div>
      <div class="tip" role="dialog" aria-modal="true" aria-labelledby="sl-tour-t"><div class="tk"></div><b class="tt" id="sl-tour-t"></b><p></p><div class="ta"><button class="skip">Skip tour</button><span class="dots">${TOUR.steps.map(() => '<i></i>').join('')}</span><button class="back">Back</button><button class="next">Next</button></div></div>`;
    root.appendChild(t); TOUR.el = t;
    // the page under it takes no clicks while it runs; the tooltip's buttons do
    t.addEventListener('pointerdown', (e) => { if (!e.target.closest('.tip')) { e.preventDefault(); e.stopPropagation(); } }, true);
    t.querySelector('.skip').onclick = () => tourEnd(false); t.querySelector('.next').onclick = () => tourGo(TOUR.i + 1); t.querySelector('.back').onclick = () => tourGo(TOUR.i - 1);
    TOUR.keys = (e) => { if (!TOUR.on) return; const k = e.key; if (!['Escape', 'Enter', 'ArrowRight', 'ArrowLeft'].includes(k)) return; e.preventDefault(); e.stopPropagation();
      if (k === 'Escape') tourEnd(false); else if (k === 'ArrowLeft') tourGo(TOUR.i - 1); else tourGo(TOUR.i + 1); };
    addEventListener('keydown', TOUR.keys, true); tourGo(0); const loop = () => { if (!TOUR.on) return; tourPlace(); TOUR.raf = requestAnimationFrame(loop); }; loop(); }
  function tourGo(i) { if (i < 0) return; if (i >= TOUR.steps.length) return tourEnd(true); TOUR.i = i; const st = TOUR.steps[i]; const t = TOUR.el;
    t.querySelector('.tk').textContent = `${i + 1} of ${TOUR.steps.length}`; t.querySelector('.tt').textContent = st.t; t.querySelector('p').innerHTML = st.p;
    t.querySelectorAll('.dots i').forEach((d, k) => d.classList.toggle('on', k === i)); t.querySelector('.back').style.visibility = i ? '' : 'hidden';
    t.querySelector('.next').textContent = i === TOUR.steps.length - 1 ? 'Start' : 'Next'; t.querySelector('.tsel .tag').textContent = st.tag || '';
    if (st.page && !tInView(st.page)) st.page.scrollIntoView({ block: 'center', behavior: 'smooth' });
    track('tour', { step: i + 1 }); setTimeout(() => t.querySelector('.next')?.focus({ preventScroll: true }), 30); }
  // every frame while it runs (the page scrolls, animates, resizes): the holes, the sample selection, the ring and the tooltip follow
  function tourPlace() { const t = TOUR.el; const st = TOUR.steps[TOUR.i]; if (!t || !st) return; const pr = st.page && tShown(st.page); const br = st.bar && tShown(st.bar);
    const pad = (r, n) => r && { x: r.left - n, y: r.top - n, w: r.width + 2 * n, h: r.height + 2 * n };
    const holes = [pad(pr, 6), pad(br, 5)].filter(Boolean);
    t.querySelector('svg').innerHTML = `<defs><mask id="sl-tour-m"><rect width="100%" height="100%" fill="white"/>${holes.map((h) => `<rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" rx="9" fill="black"/>`).join('')}</mask></defs><rect width="100%" height="100%" fill="rgba(8,10,28,.56)" mask="url(#sl-tour-m)"/>`;
    const sel = t.querySelector('.tsel'); sel.style.display = pr ? '' : 'none'; if (pr) Object.assign(sel.style, { left: `${pr.left}px`, top: `${pr.top}px`, width: `${pr.width}px`, height: `${pr.height}px` });
    sel.querySelector('.tag').style.display = st.tag ? '' : 'none';
    const ring = t.querySelector('.tring'); ring.style.display = br ? '' : 'none'; if (br) Object.assign(ring.style, { left: `${br.left - 4}px`, top: `${br.top - 4}px`, width: `${br.width + 8}px`, height: `${br.height + 8}px` });
    const tip = t.querySelector('.tip'); const tr = tip.getBoundingClientRect(); const tw = tr.width, th = tr.height, m = 14; const barTop = tShown(bar)?.top ?? innerHeight;
    const clampX = (x) => Math.max(12, Math.min(innerWidth - tw - 12, x)); let x, y;
    if (pr) { x = clampX(pr.left + Math.min(pr.width, 480) / 2 - tw / 2); const below = pr.bottom + m, above = pr.top - m - th;
      y = below + th <= barTop - 12 ? below : above >= 12 ? above : Math.max(12, Math.min(barTop - th - 12, pr.top + 16)); }
    else if (br) { x = clampX(br.left + br.width / 2 - tw / 2); y = Math.max(12, br.top - th - 18); }
    else { x = (innerWidth - tw) / 2; y = Math.max(12, (innerHeight - th) / 2); }
    tip.style.left = `${x / UZ}px`; tip.style.top = `${y / UZ}px`; }
  function tourEnd(done) { if (!TOUR.on) return; tourAway();
    tourMark(); track('tour', { step: done ? 'done' : 'skip', at: TOUR.i + 1 }); if (Math.abs(scrollY - TOUR.y) > 2) scrollTo({ top: TOUR.y, behavior: 'smooth' }); }
  function tourAway() { if (!TOUR.on) return; TOUR.on = false; cancelAnimationFrame(TOUR.raf); removeEventListener('keydown', TOUR.keys, true); TOUR.el?.remove(); TOUR.el = null; }
  // the first time, once the person is signed in and the overlay is up: not in a frame of a wall, on a phone, in a canvas, in Save mode or a split,
  // nor in automated runs (tests start it themselves: window.__slTour)
  function maybeTour() { if (INTERNAL || TILE || PH() || CV.on || S.save || S.barOff || gated || TOUR.on) return;
    setTimeout(async () => { if (TOUR.on || gated || CV.on || PV.on || S.save || (await tourSeen())) return; tourStart(); }, 1400); } // never over a canvas: it is about the page
  window.__slTour = { start: () => tourStart(), next: () => tourGo(TOUR.i + 1), end: () => tourEnd(false), get state() { return { on: TOUR.on, i: TOUR.i, steps: TOUR.steps.map((x) => ({ t: x.t, page: !!x.page, bar: !!x.bar, tag: x.tag || '' })) }; } };
  // the menu: Stardust's redesign for this page (how it was made, or make one) when the page has it, comments shown or hidden, theme, reset
  $('.more').onclick = () => { if (S.menu) return closeMenu(); const dark = () => host.className !== 't-light'; const rz = $('.rdz'); const rzLabel = rz.title.replace(/^Stardust: /, ''); const tgl = (on) => `<span class="tgl${on ? ' on' : ''}"><i></i></span>`;
    openMenu(`${rz.classList.contains('hidden') || rz.classList.contains('top') ? '' : `<button data-a="rdz"${rz.disabled ? ' disabled' : ''}>${esc(rzLabel.charAt(0).toUpperCase() + rzLabel.slice(1))}</button><hr>`}<button data-a="theme">Dark mode${tgl(dark())}</button><hr><button data-a="design">Design system<span class="sub">what Stardust follows on this site; add one</span></button>${CV.on || S.off?.has('newpage') ? '' : '<button data-a="newpage">New page<span class="sub">from your words and files, under this one</span></button>'}${CV.on || PV.on || S.off?.has('variants') ? '' : '<button data-a="variants">Variants of this page<span class="sub">from what its visitors do</span></button>'}${PV.explain ? '<button data-a="why">Why this variant<span class="sub">its intent and the data behind it</span></button>' : ''}<hr><button data-a="tour">Take the tour<span class="sub">four steps, nothing changes</span></button><button data-a="reset">Reset this page<span class="sub">my threads and views</span></button>${PH() ? '<hr><button data-a="close">Close</button>' : ''}`, (m) => m.querySelectorAll('[data-a]').forEach((b) => { b.onclick = async () => {
      closeMenu(); if (b.dataset.a === 'close') return toggle(); if (b.dataset.a === 'theme') { setTheme(dark() ? 'light' : 'dark'); return; } if (b.dataset.a === 'tour') { tourStart(); return; } if (b.dataset.a === 'newpage') { npOpen(); return; } if (b.dataset.a === 'design') { dsOpen(); return; } if (b.dataset.a === 'variants') { pvMount(); return; } if (b.dataset.a === 'why') { pvWhy(PV.explain); return; } if (b.dataset.a === 'rdz') rz.onclick(); if (b.dataset.a === 'reset') { await api('reset', {}); if (forwardedOut) return; removeAllPatches(); hooks('reset'); S.threads = []; S.views = []; S.viewId = null; S.open = null; S.exp.clear();
          // the page from scratch: no read, no tints, no run card, the original page back
          try { RD.site?.show('original'); } catch {} Object.assign(RD, { reads: {}, read: null, started: false, run: null, runCard: null, mode: 'original' }); $('.runwrap').replaceChildren(); untint(document); startCard(''); if (S.page) localStorage.removeItem(`sl:view:${S.page.id}:${SPACE}`);
          render(); boot(true); } }; }), $('.more')); };
  /* ---------- edit on the page (EDIT.md): the comment card's Edit tool ----------
     The card's Edit tool opens a panel under the card, in the
     same column. The designer picks a part of the page (a click; ↑ ↓ for a bigger or smaller part; a click on a sibling stays at the same
     level, a click inside drills in; double-click a text to edit its words; drop an image on a picture) and changes its properties. Every
     change is a patch op of the kind Stardust writes (a style rule with a selector, a content op for words, attr ops for an image), so Show,
     versions, the save plan and the site changes take it unchanged. A stretch of edits is one entry in the thread, the net change updated
     in place, one line per property ("“Register now”: padding 16px → 24px"), kept as a proposal whose patch is the live one on the page; its
     reach (this element, all blocks of the name, every page) is the panel's switch. ⌘Z undoes within the stretch; Esc closes the panel and
     ends it. Values are raw; the site's tokens (:root custom properties) are offered (◇) and named when a value matches one. */
  const ED_TEXT = 'h1, h2, h3, h4, h5, h6, p, a, button, li, span, label, blockquote, cite, figcaption, dt, dd, td, th, summary, em, strong, small';
  const ED_LONG = { padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'], margin: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
    'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'], 'border-width': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'] };
  const ED_SIDE = /^(padding|margin|border)-(top|right|bottom|left)(-width|-color|-style)?$|^border-(top|bottom)-(left|right)-radius$/;
  const edRand = () => Math.random().toString(36).slice(2, 10);
  // the part's name in the thread's lines: its words when it has them, else what it is
  const edName = (el) => { if (!el) return 'part'; if (el.matches('img, picture, svg, video')) { const alt = (el.querySelector?.('img') || el).getAttribute?.('alt')?.trim(); return alt ? `Image “${alt.slice(0, 28)}”` : 'Image'; }
    const own = el.matches(ED_TEXT) ? el.textContent.replace(/\s+/g, ' ').trim() : ''; if (own) return `“${own.slice(0, 28)}${own.length > 28 ? '…' : ''}”`;
    const b = blockOf(el); if (b === el) return `${blockName(b)} block`; const hd = el.querySelector?.('h1, h2, h3, h4')?.textContent.replace(/\s+/g, ' ').trim(); if (hd && !el.matches('main, body')) return `Part “${hd.slice(0, 26)}${hd.length > 26 ? '…' : ''}”`; return labelFor(el); };
  const edShort = (v) => String(v ?? '').replace(/(-?\d+\.\d+)px/g, (_, n) => `${Math.abs(n) >= 10 ? Math.round(n) : Math.round(n * 10) / 10}px`).replace(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g, (_, r, g, b, a) => (a != null && Number(a) < 1 ? `rgba(${r},${g},${b},${a})` : `#${[r, g, b].map((x) => (+x).toString(16).padStart(2, '0')).join('')}`)).replace(/^var\((--[^)]+)\)$/, '$1').replace(/^"|"$/g, '').slice(0, 48);
  // what the probe says a value is, in the engine's words (px, rgb): a token's value and a field's value meet here
  let edProbe = null; const edEval = (prop, v) => { if (!edProbe) { edProbe = document.createElement('i'); edProbe.style.cssText = 'position:absolute;left:-9999px;top:0;width:0;height:0;visibility:hidden;pointer-events:none'; root.appendChild(edProbe); }
    const p = /color$/.test(prop) ? 'color' : /font-family/.test(prop) ? 'font-family' : 'width'; edProbe.style.setProperty(p, ''); edProbe.style.setProperty(p, v); if (!edProbe.style.getPropertyValue(p)) return null; return getComputedStyle(edProbe).getPropertyValue(p); };
  // the site's tokens: the custom properties its root rules define (:root, html, body and its variants, as Milo sites do; ours left out), typed by their value
  let EDT = null, EDTat = 0;
  const edType = (name, v) => (/^(#|rgba?\(|hsla?\(|oklch\(|color\()/.test(v) || /^(white|black|transparent|currentcolor)$/i.test(v) ? 'color' : /font-family|-font$|^--font/.test(name) || (/,/.test(v) && /[a-z]/i.test(v) && !/\d/.test(v)) ? 'font' : /^-?[\d.]+(px|rem|em|vw|vh|%|ch)$|^clamp\(|^calc\(/.test(v) ? 'length' : /^-?[\d.]+$/.test(v) ? 'number' : 'other');
  function edTokens() { if (EDT && Date.now() - EDTat < 4000) return EDT; EDTat = Date.now(); const found = new Map();
    for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules; } catch { continue; } if (sh.ownerNode?.hasAttribute?.('data-sl-patch')) continue; for (const r of rs) { if (r.type !== 1 || !r.style || !/(^|,)\s*(:root|html|body)(\.[\w-]+)*\s*(,|$)/.test(r.selectorText || '')) continue; for (const p of r.style) if (p.startsWith('--') && !p.startsWith('--sl-')) found.set(p, r.style.getPropertyValue(p).trim()); } }
    const cs = getComputedStyle(document.documentElement); EDT = [...found].map(([name, value]) => ({ name, value, computed: cs.getPropertyValue(name).trim() })); for (const t of EDT) { t.type = edType(t.name, t.value); if (t.type === 'other' && /^var\(/.test(t.value)) { const ref = EDT.find((o) => t.value.includes(`${o.name})`)); if (ref) t.type = edType(ref.name, ref.value); } } return EDT; }
  const edKind = (prop) => (/color$/.test(prop) ? 'color' : /font-family/.test(prop) ? 'font' : 'length');
  // the token a value is: bound (var(--x)), or one whose value is the same thing
  function edMatch(prop, value) { const m = /^var\((--[^),]+)/.exec(String(value || '')); if (m) return { name: m[1], bound: true }; const kind = edKind(prop); if (kind === 'font') return null; const want = edEval(prop, value); if (!want) return null;
    const hit = edTokens().find((t) => t.type === kind && edEval(prop, t.computed) === want); return hit ? { name: hit.name, bound: false } : null; }
  /* the stretch: S.edit = { tid, el, entryId, pid, changes: Map(key → { kind, el, prop, from, to }), undo, redo, reach, edits, open } */
  const edOn = () => !!S.edit;
  function edOpen(t) { if (S.edit?.tid === t.id) return edClose(); if (S.edit) edClose(); if (!S.select && !S.comments) setCm('select', true); const el = targetOf(t);
    S.edit = { tid: t.id, el: el && !ours(el) ? el : null, entryId: null, pid: null, changes: new Map(), undo: [], redo: [], reach: 'element', edits: 0, open: new Set(['layout', 'typography', 'fill']), linked: { padding: true, margin: true, radius: true, border: true } };
    S.exp.add(t.id); S.open = t.id; dropDrafts(); track('edit', { on: true }); render(); edBoxLoop(ED_CTL); }
  async function edClose() { const E = S.edit; if (!E) return; if (E.scrub) edScrubOff(); S.edit = null; clearTimeout(E.t); if (E.editing) edTextCommit(E, true); edPop(); S.pick = null; hl.style.display = 'none'; hover = null;
    for (const n of cardsL.children) n.classList.remove('ehide', 'editing'); track('edit', { on: false, edits: E.edits, lines: E.changes.size }); render(); if (E.entryId) await edKeep(E, true); }
  function edSelect(el) { const E = S.edit; if (!E || !el || ours(el) || el === document.documentElement || el === document.body) return; if (E.scrub) edScrubOff(); if (E.editing) edTextCommit(E); E.el = el; S.pick = null; hl.style.display = 'none'; hover = null; render(); }
  // the selection's box, following the page as it scrolls (its own loop while the panel is open)
  // a drag on something of ours: the pointer held, every move reported as a delta, the end reported too
  // (heard on the window, so a gesture outlives the element it started on: a card rebuilt mid-drag replaces the label, the drag goes on)
  const edDragStops = new Set();
  function edDrag(e, onMove, onEnd) { e.preventDefault(); e.stopPropagation(); const g = e.currentTarget; const x0 = e.clientX, y0 = e.clientY; try { g.setPointerCapture(e.pointerId); } catch {}
    const move = (ev) => { if (!forwardedOut) onMove(ev.clientX - x0, ev.clientY - y0, ev); }; const stop = () => up(null, true); const up = (ev, cancel = false) => { window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); edDragStops.delete(stop); try { g.releasePointerCapture(e.pointerId); } catch {} if (!cancel) onEnd?.(ev); };
    edDragStops.add(stop);
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); }
  const edNum = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  // the selection box with handles, driven by whoever owns it (ctl): the Edit panel (ED_CTL), or the tuners of an open thread (tnBox).
  // ctl = { alive(), el(), begin(), set(prop, value), end(), batch?(fn), typing?() }: a drag is one gesture between begin and end
  const ED_CTL = { alive: () => !!S.edit, el: () => (S.edit?.el?.isConnected ? S.edit.el : null), begin: () => edScrubOn(), set: (p, v) => edSet(p, v), end: () => edScrubOff(), batch: (fn) => edBatch(fn), typing: () => !!S.edit?.editing };
  function edBoxLoop(ctl) { let b = $('.edsel'); if (!b) { b = edH('div', { class: 'edsel' }); $('.pins').appendChild(b); const run = (fn) => (b._ctl?.batch ? b._ctl.batch(fn) : fn());
      // the handles: a mid-side square resizes one way, a corner both; the zone inside each edge is the padding, dragged as in design tools
      for (const d of ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw']) { const h = edH('div', { class: `ehd r-${d}` }); h.onpointerdown = (e) => { const c = b._ctl; const el = c?.el(); if (!el || e.button !== 0) return; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); c.begin(); b.classList.add('drag');
        // the handle moves the box's edge: with content-box sizing the width property is the box less its padding and borders
        const inX = cs.boxSizing === 'content-box' ? ['padding-left', 'padding-right', 'border-left-width', 'border-right-width'].reduce((a, k) => a + edNum(cs.getPropertyValue(k)), 0) : 0, inY = cs.boxSizing === 'content-box' ? ['padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'].reduce((a, k) => a + edNum(cs.getPropertyValue(k)), 0) : 0;
        edDrag(e, (dx, dy) => { run(() => { if (/e|w/.test(d)) c.set('width', `${Math.max(1, Math.round(r.width + (d.includes('e') ? dx : -dx) - inX))}px`); if (/n|s/.test(d)) c.set('height', `${Math.max(1, Math.round(r.height + (d.includes('s') ? dy : -dy) - inY))}px`); }); const q = el.getBoundingClientRect(); b.querySelector('.lbl').textContent = `${Math.round(q.width)} × ${Math.round(q.height)}`; }, () => { b.classList.remove('drag'); c.end(); }); }; b.appendChild(h); }
      for (const side of ['top', 'right', 'bottom', 'left']) { const h = edH('div', { class: `epd p-${side}`, title: `${side} padding: drag` }); h.onpointerdown = (e) => { const c = b._ctl; const el = c?.el(); if (!el || e.button !== 0) return; const start = edNum(getComputedStyle(el).getPropertyValue(`padding-${side}`)); c.begin(); h.classList.add('on');
        edDrag(e, (dx, dy) => { const dd = side === 'top' ? dy : side === 'bottom' ? -dy : side === 'left' ? dx : -dx; c.set(`padding-${side}`, `${Math.max(0, Math.round(start + dd))}px`); }, () => { h.classList.remove('on'); c.end(); }); }; b.appendChild(h); }
      // the move surface: when the controller frames a photo, a drag inside the box pans it and the wheel zooms it (one gesture each)
      const mv = edH('div', { class: 'emv', title: 'Drag to move the photo · ⌥ wheel to zoom' }); mv.onpointerdown = (e) => { const c = b._ctl; if (!c?.move || e.button !== 0) return; c.begin(); mv.classList.add('on'); edDrag(e, (dx, dy) => c.move(dx, dy), () => { mv.classList.remove('on'); c.end(); }); };
      mv.addEventListener('wheel', (e) => { const c = b._ctl; if (!c?.zoom || !e.altKey) return; e.preventDefault(); e.stopPropagation(); if (!b._wheel) c.begin(); clearTimeout(b._wheel); c.zoom(Math.exp(-e.deltaY * 0.0015)); b._wheel = setTimeout(() => { b._wheel = 0; c.end(); }, 350); }, { passive: false }); b.appendChild(mv);
      b.appendChild(edH('div', { class: 'lbl' })); }
    b._ctl = ctl;
    const tick = () => { if (b._ctl !== ctl) return; if (!ctl.alive()) { b.remove(); return; } b.classList.toggle('nosq', !!ctl.squares && !ctl.squares()); const el = ctl.el(); if (!el) { b.style.display = 'none'; } else { const r = el.getBoundingClientRect(); const W = document.documentElement.clientWidth, l = Math.max(r.left, 2), t = Math.max(r.top, 2); const w = Math.max(0, Math.min(r.right, W - 2) - l), hgt = Math.max(0, Math.min(r.bottom, innerHeight - 2) - t);
        Object.assign(b.style, { display: r.width || r.height ? 'block' : 'none', left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${hgt}px` }); b.classList.toggle('typing', !!ctl.typing?.()); b.classList.toggle('small', w < 40 || hgt < 40); b.classList.toggle('frame', !!ctl.surface?.()); const yield_ = ctl.zones?.() || []; for (const side of ['top', 'right', 'bottom', 'left']) b.querySelector(`.p-${side}`).style.display = yield_.includes(side) ? 'none' : '';
        const cs = getComputedStyle(el); for (const side of ['top', 'right', 'bottom', 'left']) { const z = b.querySelector(`.p-${side}`); const v = edNum(cs.getPropertyValue(`padding-${side}`)); const th = Math.max(6, Math.min(v, (side === 'top' || side === 'bottom' ? hgt : w) / 2)); z.style[side === 'top' || side === 'bottom' ? 'height' : 'width'] = `${th}px`; z.dataset.v = `${Math.round(v)}`; } } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  // a click on the page in edit mode picks what the highlight shows (the exact element under the pointer, or the level ↑ ↓ chose); ⌘-click
  // picks the exact element whatever the level; when the pick would leave the selection's level for something above it (the section the
  // page falls back to), the sibling at the same level is picked instead
  function edClick(x, y, exact) { const E = S.edit; const under = document.elementFromPoint(x, y); if (!under || ours(under)) return; if (exact) return edSelect(under); let el = S.pick?.manual ? S.pick.chain[S.pick.idx] : null; const cur = E.el?.isConnected ? E.el : null; const picked = S.pick?.chain[S.pick.idx] || under;
    if (!el && cur && cur !== under && !cur.contains(under) && cur.parentElement && picked.contains(cur.parentElement)) { const sib = [...cur.parentElement.children].find((s) => s !== cur && s.contains(under)); if (sib) el = sib; }
    edSelect(el || picked); }
  // what the pointer is on, exactly (a design tool's precision, not the comment's "thing"): the element under it that has a box, wrappers without
  // one (display: contents, an inline picture around its img) passed through; ↑ ↓ walk up and down from there
  function edPick(el) { const chain = chainOf(el); if (!chain.length) return null; let i = 0; while (i < chain.length - 1 && (!area(chain[i]) || getComputedStyle(chain[i]).display === 'contents')) i += 1; return { chain, idx: i }; }
  // the ids come with the first change: the entry is the designer's, its proposal is the patch on the page
  const edStart = (E) => { if (!E.entryId) { E.entryId = `ed${edRand()}`; E.pid = `pe${edRand()}`; } };
  const edKey = (el, prop) => `${selectorFor(el)}|${prop}`;
  // the block the stretch is about: one block under every changed part (else block reach is not offered)
  function edBlock(E) { const els = E.changes.size ? [...E.changes.values()].map((c) => c.el) : [E.el]; const keys = [...new Set(els.map((el) => (el ? blockKey(el) : null)))]; return keys.length === 1 ? keys[0] : null; }
  // the selector a change is written with, by reach: the part's own path; from its block; or the kind of element, anywhere on the site
  function edSel(el, level) { if (level === 'style') { const cls = [...el.classList].filter((c) => !/^(is-|has-|js-|active|open|sl-)/.test(c) && !new Set(blockNames()).has(c)).slice(0, 2); return `${el.localName}${cls.map((c) => `.${CSS.escape(c)}`).join('')}`; }
    // from its block: the kind of element at its place in the block (the classes on the way down, no positions), so the same element in every
    // item of the block and in every instance of the block on the site changes with it (an image: every image of every two-up)
    if (level === 'block') { const b = blockOf(el); const name = b && blockName(b); if (name) { if (el === b) return `.${name}`; const parts = []; for (let n = el; n && n !== b; n = n.parentElement) { const cls = [...n.classList].filter((c) => !/^(is-|has-|js-|active|open|sl-)/.test(c))[0]; parts.unshift(n === el ? `${n.localName}${cls ? `.${CSS.escape(cls)}` : ''}` : cls ? `.${CSS.escape(cls)}` : null); } return `.${name} ${parts.filter(Boolean).join(' ')}`; } } return selectorFor(el); }
  // the stretch as patch ops: one style rule per selector (as specific as the site's own rule for the property, so the change shows), the words, the images
  function edOps(E) { const by = new Map(); const ops = [];
    for (const c of E.changes.values()) { if (!c.el?.isConnected) continue;
      if (c.kind === 'text') { ops.push({ op: 'content', target: selectorFor(c.el), html: c.to }); continue; }
      if (c.kind === 'image') { ops.push({ op: 'attr', target: selectorFor(c.el), set: { src: c.to }, remove: ['srcset'] }); const pic = c.el.closest('picture'); if (pic) ops.push({ op: 'attr', target: `${selectorFor(pic)} > source`, set: { srcset: c.to } }); continue; }
      const sel = edSel(c.el, E.reach); const g = by.get(sel) || { el: c.el, sel, ds: [] }; g.ds.push(`${c.prop}: ${c.to}`); by.set(sel, g); }
    const css = [...by.values()].map((g) => `${padTo(g.sel, competing(g.el, g.ds.map((d) => d.split(':')[0].trim())))} { ${g.ds.join('; ')} }`).join('\n'); if (css) ops.unshift({ op: 'style', css }); return ops; }
  // the lines of the entry: one per part, its properties in plain words; sides and corners that changed alike read as one
  function edLines(E) { const by = new Map(), sides = new Map(); const add = (who, p) => { if (!p) return; const l = by.get(who) || []; if (!l.includes(p)) l.push(p); by.set(who, l); };
    for (const c of E.changes.values()) { const who = edName(c.el); if (c.kind === 'text') { add(who, `words → “${c.plain.slice(0, 40)}${c.plain.length > 40 ? '…' : ''}”`); continue; } if (c.kind === 'image') { add(who, 'new image'); continue; }
      const m = ED_SIDE.exec(c.prop); if (m) { const fam = m[1] ? `${m[1]}${m[3] ? m[3].replace('-', ' ') : ''}` : 'radius'; const side = m[1] ? m[2] : `${m[4]} ${m[5]}`; const key = `${who}|${fam}|${edShort(c.from)}|${edShort(c.to)}`; const g = sides.get(key) || { who, fam, from: c.from, to: c.to, list: [] }; g.list.push(side); sides.set(key, g); continue; }
      add(who, `${c.prop.replace(/-/g, ' ')} ${edShort(c.from)} → ${edShort(c.to)}`); }
    for (const g of sides.values()) add(g.who, `${g.fam}${g.list.length === 4 ? '' : ` ${g.list.join(', ')}`} ${edShort(g.from)} → ${edShort(g.to)}`);
    return [...by].map(([who, ps]) => `${who}: ${ps.join(', ')}`); }
  // the page shows the stretch as it is now: the live patch is the proposal (same id), replaced on every change
  function edApply(E) { if (!E.pid) return; removePatch(E.pid); const ops = edOps(E); if (ops.length) applyPatch({ id: E.pid, ops }, true); }
  const edSched = (E) => { clearTimeout(E.t); E.t = setTimeout(() => edKeep(E, false), 700); };
  // the stretch kept in the thread (a draft comment gets its id from the API on its first save: the stretch follows it)
  async function edKeep(E, final) { const t = S.threads.find((x) => x.id === E.tid); if (!t || !E.entryId) return; if (!(await saveDraft(t)) || forwardedOut) return; E.tid = t.id; const block = edBlock(E); const reach = E.reach === 'element' || (E.reach === 'block' && !block) ? null : { level: E.reach, block: E.reach === 'block' ? block : null };
    const r = await api('edit/keep', { threadId: t.id, entryId: E.entryId, proposalId: E.pid, lines: edLines(E), ops: edOps(E), edits: E.edits, reach, live: !final }); if (forwardedOut) return; if (r.error) return toast(r.error, 4000); Object.assign(t, r.thread); S.scroll[t.id] = 1e6; render(); }
  const edCommit = (E) => { edStart(E); edApply(E); if (E.scrub) { if (!E.rafR) E.rafR = requestAnimationFrame(() => { E.rafR = 0; edRefresh(); }); return; } if (!E.batch || !E.batch.length || E.batch.length === 1) E.edits += 1; E.redo = []; edSched(E); edRefresh(); };
  // a property set from the panel: the change keeps what the part had before the stretch; back to that, the change goes
  // one gesture is one undo step: the four sides of a linked quad, or a token put on all four, go and come back together (edBatch)
  const edPush = (E, item) => { if (E.scrub) { if (!E.scrub.keys.has(item.key)) { E.scrub.keys.add(item.key); E.scrub.items.push(item); } return; } if (E.batch) E.batch.push(item); else E.undo.push([item]); };
  // a continuous gesture (a colour wheel, a drag on a handle or a label, a value typed, keys held) is one edit and one undo step: the page
  // follows every frame, the thread and the API hear of it when it ends
  const edScrubOn = () => { const E = S.edit; if (E && !E.scrub) E.scrub = { keys: new Set(), items: [] }; };
  const edScrubOff = () => { const E = S.edit; const sc = E?.scrub; if (!sc) return; E.scrub = null; if (sc.items.length) { E.undo.push(sc.items); E.redo = []; E.edits += 1; edSched(E); edRefresh(); } };
  function edBatch(fn) { const E = S.edit; if (!E) return; if (E.batch) return fn(); E.batch = []; try { fn(); } finally { const b = E.batch; E.batch = null; if (b.length) E.undo.push(b); } }
  function edSet(prop, value) { const E = S.edit; const el = E?.el; if (!el?.isConnected) return; const v = String(value).trim(); if (!v) return; const key = edKey(el, prop); const prev = E.changes.get(key) || null; if (prev && prev.to === v) return; const from = prev ? prev.from : getComputedStyle(el).getPropertyValue(prop).trim();
    const same = edEval(prop, v) != null && edEval(prop, v) === edEval(prop, from) && !/^var\(/.test(v); if (!prev && same) return; edPush(E, { key, prev }); if (same) E.changes.delete(key); else E.changes.set(key, { kind: 'style', el, prop, from, to: v }); edCommit(E); }
  const edSwap = (E, items) => items.map((u) => { const cur = E.changes.get(u.key) || null; if (u.prev) E.changes.set(u.key, u.prev); else E.changes.delete(u.key); return { key: u.key, prev: cur }; });
  function edUndo() { const E = S.edit; const g = E?.undo.pop(); if (!g) return; E.redo.push(edSwap(E, [...g].reverse())); edApply(E); edSched(E); edRefresh(); }
  function edRedo() { const E = S.edit; const g = E?.redo.pop(); if (!g) return; E.undo.push(edSwap(E, [...g].reverse())); edApply(E); edSched(E); edRefresh(); }
  // words, in place: the part is edited where it is; the new words become a content op (the page keeps the original under it)
  function edTextStart(el) { const E = S.edit; if (!E || !el?.matches(ED_TEXT) || E.editing) return; if (E.el !== el) edSelect(el); const before = el.innerHTML; E.editing = { el, before };
    el.setAttribute('contenteditable', 'true'); el.setAttribute('spellcheck', 'false'); el.focus(); try { const rg = document.createRange(); rg.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); } catch {}
    const onKey = (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); edTextCommit(E, true); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); edTextCommit(E); } }; const onBlur = () => edTextCommit(E);
    el.addEventListener('keydown', onKey); el.addEventListener('blur', onBlur); E.editing.off = () => { el.removeEventListener('keydown', onKey); el.removeEventListener('blur', onBlur); }; }
  function edTextCommit(E, cancel) { const ed = E.editing; if (!ed) return; E.editing = null; ed.off(); const { el, before } = ed; el.removeAttribute('contenteditable'); el.removeAttribute('spellcheck'); const after = el.innerHTML; el.innerHTML = before; if (cancel || after === before) return;
    const key = edKey(el, 'words'); const prev = E.changes.get(key) || null; const from = prev ? prev.from : before; const tmp = document.createElement('div'); tmp.innerHTML = after; const plain = tmp.textContent.replace(/\s+/g, ' ').trim(); edPush(E, { key, prev }); if (after === from) E.changes.delete(key); else E.changes.set(key, { kind: 'text', el, prop: 'words', from, to: after, plain }); edCommit(E); }
  // an image dropped on a picture: stored by its hash (the image store), then attr ops swap the IMG and its picture's sources
  async function edImageDrop(file, target) { const E = S.edit; const img = target.closest?.('img') || target.closest?.('picture, figure, [class*="image"], [class*="img"]')?.querySelector('img') || (E.el?.matches('img') ? E.el : E.el?.querySelector?.('img')); if (!img) return toast('Drop the image on a picture.', 3000); if (!/^image\//.test(file.type)) return toast('That is not an image.', 3000);
    toast('Placing the image…', 20000); const bytes = new Uint8Array(await file.arrayBuffer()); if (forwardedOut) return; const hash = await hashOf(bytes); if (forwardedOut) return; const up = await api('image', { hash, data: b64of(bytes) }); if (forwardedOut || !up.url) return toast(up.error || 'The image did not upload.', 4000);
    const key = edKey(img, 'image'); const prev = E.changes.get(key) || null; edPush(E, { key, prev }); E.changes.set(key, { kind: 'image', el: img, prop: 'image', from: prev ? prev.from : img.currentSrc || img.src, to: up.url }); edSelect(img); edCommit(E); toast('The image is on the page.', 2500); }
  document.addEventListener('dragover', (e) => { if (edOn() && !e.composedPath().some(ours) && e.dataTransfer?.types.includes('Files')) e.preventDefault(); }, true);
  document.addEventListener('drop', (e) => { if (!edOn() || e.composedPath().some(ours)) return; const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); edImageDrop(f, e.target); }, true);
  document.addEventListener('dblclick', (e) => { if (!edOn() || e.composedPath().some(ours) || S.edit.editing) return; e.preventDefault(); e.stopPropagation(); const el = e.target.closest?.(ED_TEXT); if (el && !ours(el)) return edTextStart(el); const under = document.elementFromPoint(e.clientX, e.clientY); if (under && !ours(under)) edSelect(under); }, true);
  /* ---------- the panel ---------- */
  const edH = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (k === 'html') n.innerHTML = v; else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); } for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k))); return n; };
  // the column in edit mode: the card at the top, folded to its height; the panel takes the rest; the other cards wait
  function placeEdit() { const E = S.edit; cardsL.classList.toggle('editing', !!E); const old = cardsL.querySelector(':scope > .epanel'); if (!E) { old?.remove(); return; } const c = cardNodes.get(E.tid)?.el; if (!c?.isConnected) { old?.remove(); return; }
    for (const n of cardsL.children) { if (n === c) { n.classList.add('editing'); n.classList.remove('ehide'); } else if (!n.classList.contains('epanel')) n.classList.add('ehide'); }
    const p = old || edH('div', { class: 'epanel' }); if (c.nextSibling !== p) c.after(p); if (!old) { for (const ev of ['wheel', 'touchmove', 'touchstart']) p.addEventListener(ev, (e) => { e.stopPropagation(); const sc = p.querySelector('.eb'); if (ev === 'wheel' && sc && ((sc.scrollTop <= 0 && e.deltaY < 0) || (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1 && e.deltaY > 0))) e.preventDefault(); }, { passive: false }); // keys inside the panel stay inside it (the page's own shortcuts must not fire); ⌘Z / ⇧⌘Z and Esc on a button or a section still mean undo, redo and Done
      p.addEventListener('keydown', (e) => { const inField = /^(input|textarea|select)$/.test(e.target.localName); if (!inField && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) edRedo(); else edUndo(); } else if (!inField && e.key === 'Escape') { e.preventDefault(); if ($('.epop')) $('.epop').remove(); else edClose(); } e.stopPropagation(); }); }
    edRender(p); }
  const edRefresh = () => { const p = cardsL.querySelector(':scope > .epanel'); if (p) p._refresh?.(); const t = S.threads.find((x) => x.id === S.edit?.tid); if (t) { const c = cardNodes.get(t.id)?.el; const row = c?.querySelector('.reply .ed'); if (row) row.classList.toggle('on', true); } };
  function edRender(p) { const E = S.edit; const el = E.el?.isConnected ? E.el : null; const block = edBlock(E); const key = `${el ? selectorFor(el) : ''}|${E.reach}|${block || ''}|${[...E.open].join()}|${Object.values(E.linked).join()}|${el ? getComputedStyle(el).display : ''}`; if (p._key === key) { p._refresh?.(); return; } p._key = key; const fields = []; p._refresh = () => { for (const f of fields) f(); };
    const head = edH('div', { class: 'eh' }, edH('b', { title: el ? labelFor(el) : '' }, el ? edName(el) : 'Edit on the page'), edH('span', { class: 'fp' }, el ? `${el.localName}${block ? ` · ${block}` : ''}` : ''), edH('button', { class: 'x', title: 'Done (Esc)', html: I.x, onclick: () => edClose() }));
    const body = edH('div', { class: 'eb' }); p.replaceChildren(head, body);
    if (!el) { body.append(edH('div', { class: 'empty' }, 'Click a part of the page to edit it. ⌘-click or double-click picks the exact element; ↑ ↓ a bigger or smaller part; double-click a text to change its words; drop an image on a picture.')); return; }
    // reach: the panel's switch is the card's (same icons, same meaning); block only while every changed part is in one block
    const reach = edH('div', { class: 'ereach' }); const opt = (lv, label, title, dis) => reach.append(edH('button', { class: E.reach === lv ? 'on' : '', title, disabled: dis || null, html: `${REACH_I[lv]}<span>${esc(label)}</span>`, onclick: () => { E.reach = lv; if (E.entryId) { edApply(E); edSched(E); } p._key = ''; edRender(p); } }));
    const cnt = (lv) => { try { return edQ(edSel(el, lv)).length; } catch { return 0; } }; const kind = `${el.localName}${el.classList[0] ? `.${el.classList[0]}` : ''}`;
    opt('element', 'Element', 'This element only, on this page'); const bk = block || blockKey(el); if (bk) opt('block', `All ${bk}`, block ? `Every ${kind} at this place in a ${bk} block: ${cnt('block')} on this page, and in every ${bk} on every page` : 'The parts changed so far are in different blocks', !block && E.changes.size > 0); opt('style', 'Every page', `Every ${kind} on the site, in the shared styles: ${cnt('style')} on this page`);
    body.append(reach, edH('div', { class: 'hint' }, 'Click a part to pick it · ⌘-click or double-click the exact element · ↑ ↓ bigger or smaller · double-click a text to edit its words · drop an image on a picture · ⌘Z undoes'));
    const cs = () => getComputedStyle(el); const mine = (prop) => E.changes.get(edKey(el, prop))?.to; const get = (prop) => mine(prop) ?? cs().getPropertyValue(prop).trim();
    const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v)); return m ? String(Math.round(Number(m[1]) * 100) / 100) : String(v); };
    const isTyping = (n) => root.activeElement === n;
    const tokBtn = (prop, kind) => edH('button', { class: 'etok', title: 'A token of the site', html: '◇', onclick: (e) => edPop(e.currentTarget, kind || edKind(prop), (name) => edSet(prop, `var(${name})`)) });
    // a label or a short dragged sideways scrubs its value, as in design tools (⇧ ten times faster); the page follows every frame
    const grip = (n, props, { min = 0, step = 1 } = {}) => { if (!props?.length) return n; n.classList.add('grip'); n.title = `${n.title ? `${n.title} · ` : ''}drag to change`; n.onpointerdown = (e) => { if (e.button !== 0 || !S.edit?.el) return; const starts = props.map((pr) => edNum(get(pr))); edScrubOn(); edDrag(e, (dx, _dy, ev) => { edBatch(() => props.forEach((pr, i) => edSet(pr, `${Math.max(min, Math.round((starts[i] + dx * step * (ev.shiftKey ? 10 : 1)) * 10) / 10)}px`))); }, () => edScrubOff()); }; return n; };
    const NEG = /margin|letter-spacing|text-indent|^top$|^left$|^right$|^bottom$/;
    // what a typed value is worth as the pointer types it: a number is px, else a value the engine accepts
    const typed = (prop, kind, v) => { v = v.trim(); if (!v) return null; if (/^-?\d+(\.\d+)?$/.test(v)) return kind === 'number' ? v : `${v}px`; return kind === 'number' || /^var\(/.test(v) || edEval(prop, v) ? v : null; };
    // a value field: the raw value, ◇ for a token, and under it the token the value is (bound: as var(); equal: named, a click binds it)
    const hintOf = (prop, input) => { const h = edH('div', { class: 'etk' }); const f = () => { const v = get(prop); const m = edMatch(prop, v); h.textContent = m ? (m.bound ? `${m.name.replace(/^--/, '')} = ${edShort(cs().getPropertyValue(prop).trim())}` : `= ${m.name.replace(/^--/, '')}`) : ''; h.title = m && !m.bound ? 'Use the token instead of the value' : m ? 'Bound to this token' : ''; h.onclick = m && !m.bound ? () => edSet(prop, `var(${m.name})`) : null; h.style.display = m ? '' : 'none'; if (input && !isTyping(input)) input.value = /^var\(/.test(v) ? v : px(v); }; fields.push(f); f(); return h; };
    const len = (prop, { short, kind } = {}) => { const input = edH('input', { class: 'ein', type: 'text', title: prop, spellcheck: 'false' }); const live = () => { const v = typed(prop, kind, input.value); if (v) { edScrubOn(); edSet(prop, v); } };
      input.oninput = live; input.onblur = () => edScrubOff(); input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { live(); input.blur(); } if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && /^-?[\d.]+(px)?$/.test(input.value.trim())) { e.preventDefault(); const n = parseFloat(input.value) + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1); input.value = String(Math.round(n * 100) / 100); live(); } if (e.key === 'Escape') { input.blur(); } };
      const wrap = edH('div', { class: 'elen' }, short ? grip(edH('span', { class: 'eshort' }, short), kind === 'number' ? null : [prop], { min: NEG.test(prop) ? -1e4 : 0 }) : null, input, tokBtn(prop, kind)); return { wrap, hint: hintOf(prop, input), input }; };
    const row = (label, ...controls) => edH('div', { class: 'ef' }, edH('label', {}, label), edH('div', { class: 'ec' }, ...controls));
    const lenRow = (label, prop, o) => { const f = len(prop, o); const r = row(label, f.wrap); if (o?.kind !== 'number') grip(r.querySelector('label'), [prop], { min: NEG.test(prop) ? -1e4 : 0 }); return [r, f.hint]; };
    const color = (label, prop) => { const sw = edH('input', { type: 'color', class: 'esw', title: prop }); const input = edH('input', { class: 'ein', type: 'text', spellcheck: 'false' }); sw.oninput = () => { input.value = sw.value; edScrubOn(); edSet(prop, sw.value); }; sw.onchange = () => { edSet(prop, sw.value); edScrubOff(); }; const live = () => { const v = input.value.trim(); if (v && (/^var\(/.test(v) || edEval(prop, v))) { edScrubOn(); edSet(prop, v); } }; input.oninput = live; input.onblur = () => edScrubOff(); input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { live(); input.blur(); } };
      const h = hintOf(prop, null); const f = () => { const v = get(prop); const hex = edShort(cs().getPropertyValue(prop).trim()); if (/^#[0-9a-f]{6}$/i.test(hex)) sw.value = hex; if (!isTyping(input)) input.value = /^var\(/.test(v) ? v : hex; }; fields.push(f); f(); return [row(label, edH('div', { class: 'elen' }, sw, input, tokBtn(prop, 'color'))), h]; };
    const select = (label, prop, options) => { const sel = edH('select', { class: 'ein' }, ...options.map((o) => edH('option', { value: typeof o === 'string' ? o : o.value }, typeof o === 'string' ? o : o.label))); sel.onchange = () => edSet(prop, sel.value); sel.onkeydown = (e) => e.stopPropagation();
      const f = () => { const v = get(prop); if ([...sel.options].some((o) => o.value === v)) sel.value = v; else { sel.append(edH('option', { value: v }, edShort(v))); sel.value = v; } }; fields.push(f); f(); return row(label, sel); };
    const seg = (label, prop, options) => { const btns = options.map((o) => edH('button', { title: o.value, html: o.label, onclick: () => edSet(prop, o.value) })); const f = () => { const v = get(prop); btns.forEach((b, i) => b.classList.toggle('on', options[i].value === v || (options[i].alts || []).includes(v))); }; fields.push(f); f(); return row(label, edH('div', { class: 'eseg' }, ...btns)); };
    // four sides as one while linked (one value sets all four), else each
    const quad = (label, fam, linkKey, kind) => { const props = ED_LONG[fam]; const linked = E.linked[linkKey]; const link = edH('button', { class: `elink${linked ? ' on' : ''}`, title: linked ? 'Set each side' : 'Link the sides', html: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M6 8.5a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5L7 4"/><path d="M8 5.5a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 6 11l1-1"/></svg>', onclick: () => { E.linked[linkKey] = !linked; p._key = ''; edRender(p); } });
      if (linked) { const input = edH('input', { class: 'ein', type: 'text', spellcheck: 'false' }); const live = () => { const v = typed(props[0], kind, input.value); if (v) { edScrubOn(); edBatch(() => { for (const pr of props) edSet(pr, v); }); } }; input.oninput = live; input.onblur = () => edScrubOff(); input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { live(); input.blur(); } if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && /^-?[\d.]+(px)?$/.test(input.value.trim())) { e.preventDefault(); const n = parseFloat(input.value) + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1); input.value = String(Math.round(n * 100) / 100); live(); } };
        const f = () => { if (isTyping(input)) return; const vs = props.map((pr) => get(pr)); input.value = vs.every((v) => v === vs[0]) ? (/^var\(/.test(vs[0]) ? vs[0] : px(vs[0])) : 'mixed'; }; fields.push(f); f();
        const tok = edH('button', { class: 'etok', title: 'A token of the site', html: '◇', onclick: (e) => edPop(e.currentTarget, kind || 'length', (name) => edBatch(() => { for (const pr of props) edSet(pr, `var(${name})`); })) }); const r = row(label, edH('div', { class: 'elen' }, input, tok), link); grip(r.querySelector('label'), props, { min: NEG.test(fam) ? -1e4 : 0 }); return [r, hintOf(props[0], null)]; }
      const shorts = linkKey === 'radius' ? ['TL', 'TR', 'BR', 'BL'] : ['T', 'R', 'B', 'L']; const ls = props.map((pr, i) => len(pr, { short: shorts[i], kind })); return [row(label, edH('div', { class: 'equad' }, ...ls.map((l) => l.wrap)), link), ...ls.map((l) => l.hint)]; };
    const section = (id, title, build) => { const open = E.open.has(id); const sec = edH('section', { class: 'esec' }, edH('button', { class: `esh${open ? ' open' : ''}`, onclick: () => { if (E.open.has(id)) E.open.delete(id); else E.open.add(id); p._key = ''; edRender(p); } }, title)); if (open) sec.append(edH('div', { class: 'esb' }, ...build().flat())); body.append(sec); };
    section('layout', 'Layout', () => { const out = [select('Display', 'display', ['block', 'flex', 'grid', 'inline-flex', 'inline-block', 'inline', 'none'])]; const d = get('display');
      if (/flex/.test(d)) { out.push(seg('Direction', 'flex-direction', [{ value: 'row', label: '→' }, { value: 'column', label: '↓' }, { value: 'row-reverse', label: '←' }, { value: 'column-reverse', label: '↑' }]), seg('Wrap', 'flex-wrap', [{ value: 'nowrap', label: 'No wrap' }, { value: 'wrap', label: 'Wrap' }]),
        seg('Align', 'align-items', [{ value: 'flex-start', label: 'Start', alts: ['start', 'normal'] }, { value: 'center', label: 'Centre' }, { value: 'flex-end', label: 'End', alts: ['end'] }, { value: 'stretch', label: 'Stretch' }]), seg('Distribute', 'justify-content', [{ value: 'flex-start', label: 'Start', alts: ['normal', 'start'] }, { value: 'center', label: 'Centre' }, { value: 'flex-end', label: 'End', alts: ['end'] }, { value: 'space-between', label: 'Between' }])); }
      if (/grid/.test(d)) out.push(lenRow('Columns', 'grid-template-columns', { kind: 'number' }), seg('Align', 'align-items', [{ value: 'start', label: 'Start', alts: ['normal', 'flex-start'] }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'End' }, { value: 'stretch', label: 'Stretch' }]));
      if (/flex|grid/.test(d)) { const a = len('column-gap', { short: '↔' }), b = len('row-gap', { short: '↕' }); out.push(row('Gap', edH('div', { class: 'equad' }, a.wrap, b.wrap)), a.hint, b.hint); }
      out.push(quad('Padding', 'padding', 'padding'), quad('Margin', 'margin', 'margin')); return out; });
    section('size', 'Size', () => { const w = len('width'), h = len('height'), mw = len('min-width', { short: 'W' }), mh = len('min-height', { short: 'H' }), xw = len('max-width', { short: 'W' }), xh = len('max-height', { short: 'H' });
      const rw = row('Width', w.wrap), rh = row('Height', h.wrap); grip(rw.querySelector('label'), ['width']); grip(rh.querySelector('label'), ['height']);
      return [rw, w.hint, rh, h.hint, row('Min', edH('div', { class: 'equad' }, mw.wrap, mh.wrap)), mw.hint, mh.hint, row('Max', edH('div', { class: 'equad' }, xw.wrap, xh.wrap)), xw.hint, xh.hint]; });
    section('typography', 'Typography', () => { const fams = [...new Set([...document.fonts].map((f) => f.family.replace(/^"|"$/g, '')))]; const cur = get('font-family'); const out = [];
      const fam = edH('select', { class: 'ein' }, ...[cur, ...fams.filter((f) => !cur.includes(f))].map((f) => edH('option', { value: f }, f.split(',')[0].replace(/"/g, '')))); fam.onchange = () => edSet('font-family', fam.value); fam.onkeydown = (e) => e.stopPropagation(); fields.push(() => { fam.value = get('font-family'); });
      out.push(row('Font', edH('div', { class: 'elen' }, fam, tokBtn('font-family', 'font'))), select('Weight', 'font-weight', ['300', '400', '500', '600', '700', '800'].map((w) => ({ value: w, label: `${{ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' }[w]} ${w}` }))));
      const fs = len('font-size', { short: 'Aa' }), lh = len('line-height', { short: '↕' }); out.push(row('Size', edH('div', { class: 'equad' }, fs.wrap, lh.wrap)), fs.hint, lh.hint, lenRow('Tracking', 'letter-spacing'));
      out.push(seg('Align', 'text-align', [{ value: 'left', label: 'Left', alts: ['start'] }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right', alts: ['end'] }, { value: 'justify', label: 'Justify' }]), seg('Case', 'text-transform', [{ value: 'none', label: 'Aa' }, { value: 'uppercase', label: 'AA' }, { value: 'lowercase', label: 'aa' }, { value: 'capitalize', label: 'Ab' }]), seg('Line', 'text-decoration-line', [{ value: 'none', label: 'None' }, { value: 'underline', label: 'Under' }, { value: 'line-through', label: 'Through' }]), color('Colour', 'color')); return out; });
    section('fill', 'Fill', () => { const bg = len('background-image', { kind: 'number' }); return [color('Colour', 'background-color'), row('Image', bg.wrap), bg.hint]; });
    section('stroke', 'Stroke', () => [quad('Width', 'border-width', 'border'), select('Style', 'border-top-style', ['none', 'solid', 'dashed', 'dotted', 'double']), color('Colour', 'border-top-color')]);
    section('radius', 'Corner radius', () => [quad('Radius', 'border-radius', 'radius')]);
    section('effects', 'Effects', () => { const op = edH('input', { class: 'ein', type: 'number', min: 0, max: 100, step: 1 }); const setOp = (n) => edSet('opacity', String(Math.max(0, Math.min(100, Math.round(n))) / 100)); op.oninput = () => { if (op.value !== '') { edScrubOn(); setOp(Number(op.value)); } }; op.onblur = () => edScrubOff(); op.onkeydown = (e) => e.stopPropagation(); fields.push(() => { if (!isTyping(op)) op.value = Math.round(parseFloat(get('opacity')) * 100); });
      const pct = edH('span', { class: 'eshort grip', title: 'drag to change' }, '%'); pct.onpointerdown = (e) => { if (e.button !== 0) return; const start = Math.round(parseFloat(get('opacity')) * 100); edScrubOn(); edDrag(e, (dx) => setOp(start + dx), () => edScrubOff()); };
      const sh = len('box-shadow', { kind: 'number' }); return [row('Opacity', edH('div', { class: 'elen' }, op, pct)), select('Shadow', 'box-shadow', [{ value: 'none', label: 'None' }, { value: 'rgba(0, 0, 0, 0.08) 0px 1px 2px 0px', label: 'Small' }, { value: 'rgba(0, 0, 0, 0.12) 0px 8px 24px 0px', label: 'Medium' }, { value: 'rgba(0, 0, 0, 0.18) 0px 24px 64px 0px', label: 'Large' }]), row('Custom', sh.wrap), sh.hint]; });
    section('visibility', 'Visibility', () => { const hidden = get('display') === 'none'; return [row('', edH('div', { class: 'ec' }, hidden ? edH('button', { class: 'emini', onclick: () => edSet('display', mine('display') ? E.changes.get(edKey(el, 'display')).from : 'block') }, 'Show') : edH('button', { class: 'emini', onclick: () => edSet('display', 'none') }, 'Hide this part')))]; });
    p._refresh(); }
  // the tokens of a kind, with their values; a pick binds the field to the token
  // rel: what the property is about (a spacing tuner wants spacing tokens): those first, the others under a line, or a word when there are none
  function edPop(anchor, kind, onPick, rel = null) { $('.epop')?.remove(); if (!anchor) return; const all = edTokens().filter((t) => t.type === kind || (kind === 'length' && t.type === 'number')); const hit = (t) => !rel || rel.test(t.name); const list = [...all.filter(hit), ...all.filter((t) => !hit(t))]; const pop = edH('div', { class: 'epop' }); const search = edH('input', { type: 'text', placeholder: list.length ? 'Search the site\'s tokens' : 'This site defines no tokens of this kind' }); const rows = edH('div', { class: 'list' });
    const draw = (q) => { const shown = list.filter((t) => !q || t.name.includes(q) || t.value.includes(q)); const nRel = rel ? shown.filter(hit).length : shown.length; const hideOthers = rel && !q && !pop._all; rows.replaceChildren(...(rel && !q && !nRel && shown.length ? [edH('div', { class: 'sep' }, `This site has no tokens for ${kind === 'color' ? 'this colour' : 'this'}.`), ...(hideOthers ? [edH('button', { class: 'row more', onclick: () => { pop._all = true; draw(''); } }, `Show its other ${kind === 'color' ? 'colours' : 'lengths'} (${shown.length})`)] : [])] : []), ...shown.flatMap((t, i) => (hideOthers && !hit(t) ? [] : [...(rel && !q && i === nRel && nRel ? [edH('div', { class: 'sep' }, 'Other lengths')] : []), edH('button', { class: 'row', onclick: () => { onPick(t.name); $('.epop')?.remove(); } }, t.type === 'color' ? edH('span', { class: 'dot', style: `background:${t.computed}` }) : null, edH('span', { class: 'nm' }, t.name.replace(/^--/, '')), edH('span', { class: 'vl' }, edShort(t.computed).slice(0, 18)))]))); };
    search.oninput = () => draw(search.value.trim()); search.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') $('.epop')?.remove(); }; draw(''); pop.append(search, rows); const r = anchor.getBoundingClientRect(); Object.assign(pop.style, { top: `${Math.min(r.bottom / UZ + 4, innerHeight / UZ - 310)}px`, right: `${Math.max(8, (innerWidth - r.right) / UZ)}px` }); ui.appendChild(pop); setTimeout(() => search.focus(), 0);
    const close = (e) => { if (!e.composedPath().includes(pop)) { pop.remove(); document.removeEventListener('pointerdown', close, true); } }; document.addEventListener('pointerdown', close, true); }
  /* ---------- tuners (TUNERS.md): a request first, then the right properties to tune it by hand ----------
     No editing without a request. The designer asks in the thread; Stardust answers
     (a change, or none when the words ask only for tuners); a second model call picks the handful of numeric properties worth tuning that
     change on that part, each with its own selector (a card pinned, "make the title bigger" → font-size on the title). They render inside
     the entry, under the answer: a label that scrubs when dragged (⇧ ×10), a number with ↑ ↓, ◇ for a token. Every gesture rewrites the
     proposal's own ops in place (Stardust's ops kept as its base; the same Show switch; the entry says "Tuned by you"), applied live, one
     undo step per gesture (⌘Z / ⇧⌘Z while the thread is open), kept debounced (proposal/tune). The thread's part keeps its handles on
     the page: a drag on one adds the matching tuner to the thread's latest set and applies it as a tuner drag would. A later request for
     more tuners adds to the set at the current values. No visual diff of the tuners: the Show switch stays the before/after. */
  const TN = {}; // per thread: { undo: [group], redo: [group], scrub: { keys, items, src } | null, t: timer }
  const tnOf = (t) => TN[t.id] || (TN[t.id] = { undo: [], redo: [], scrub: null, timers: {}, dirty: new Map(), chain: Promise.resolve() }); // timers: one pending save per entry; dirty: the entries tuned since their last save landed
  const tnKey = (tn) => `${tn.selector}|${tn.property}`;
  const tnEntry = (t) => [...t.entries].reverse().find((e) => e.tuners?.length) || null; // the latest tuner set: where the handles and ⌘Z go
  const tnOwner = (t, key) => t.entries.find((e) => e.tuners?.some((x) => tnKey(x) === key)) || null;
  // the proposal a tuner set edits: the entry's own, or the earlier one it was added to (tunes)
  const tnProposal = (t, e) => e.proposal || (e.tunes ? t.entries.map((x) => x.proposal).find((p) => p?.id === e.tunes) : null) || null;
  const tnTuners = (t, pr) => t.entries.filter((e) => e.tuners?.length && tnProposal(t, e) === pr).flatMap((e) => e.tuners); // every set that edits this proposal
  // a state in a selector (.card:hover): the rule keeps it, the element is found and read without it (nothing is hovered while the designer tunes)
  const TN_STATE = /:(hover|focus(-visible|-within)?|active)/g; const tnState = (sel) => { TN_STATE.lastIndex = 0; return TN_STATE.test(sel); };
  // a pseudo-element (an overlay drawn by ::after): the host element is found, the pseudo is read and measured with getComputedStyle(el, pseudo)
  const TN_PSEUDO = /::?(before|after|marker|placeholder|first-line|first-letter|backdrop)\b/; const tnPseudo = (sel) => { const m = TN_PSEUDO.exec(sel); return m ? `::${m[1]}` : ''; };
  const tnPlain = (sel) => sel.replace(TN_STATE, '').replace(TN_PSEUDO, '');
  const tnEl = (sel) => { try { const all = [...document.querySelectorAll(tnPlain(sel))].filter((x) => !ours(x)); if (all.length < 2) return all[0] || null; const t = S.threads.find((x) => x.id === S.open); const near = t && targetOf(t); return (near && (all.find((x) => x === near || near.contains(x)) || all.find((x) => x.contains(near)))) || all[0]; } catch { return null; } };
  const tnIs = (el, sel) => { try { return !!el && el.matches(tnPlain(sel)); } catch { return false; } }; // this element is one of the selector's (every instance at block or site reach, not only the preferred one)
  const tnCs = (tn, el) => getComputedStyle(el, tnPseudo(tn.selector) || null);
  // framing a photo (TUNERS.md): zoom is the individual `scale`, the pan is `translate` (or `object-position`) as two tuners, one per axis,
  // written as one declaration per pair; on the page the photo can be dragged and zoomed with the wheel (the move surface of the selection box)
  const TN_PAIR = { 'translate-x': ['translate', 0, 'px'], 'translate-y': ['translate', 1, 'px'], 'object-position-x': ['object-position', 0, '%'], 'object-position-y': ['object-position', 1, '%'] };
  const tnFraming = (tn) => !!TN_PAIR[tn.property] || tn.property === 'scale';
  // one number of a computed pair ("9px -18px", "50% 50%", "none"), in the pair's unit (a px object-position read as a share of the box)
  function tnPairRead(el, tn) { const [real, idx, unit] = TN_PAIR[tn.property]; const c = tnCs(tn, el).getPropertyValue(real).trim(); if (!c || c === 'none') return real === 'object-position' ? 50 : 0; const parts = c.split(/\s+/); const v = parts[idx] ?? (real === 'translate' ? '0px' : parts[0]); const n = parseFloat(v) || 0;
    if (unit === '%' && /px$/.test(v)) { const r = el.getBoundingClientRect(); const size = idx ? r.height : r.width; return size ? Math.round((n / size) * 1000) / 10 : n; } return n; }
  // the declaration a tuner writes: its own, or the pair's (the other axis from its sibling tuner, else from the page)
  function tnDeclOf(tn, all) { const p = TN_PAIR[tn.property]; if (!p) return [tn.property, tnVal(tn)]; const [real, idx, unit] = p; const el = tnEl(tn.selector); const otherProp = Object.keys(TN_PAIR).find((k) => TN_PAIR[k][0] === real && TN_PAIR[k][1] === 1 - idx);
    const sib = all.find((x) => x !== tn && x.selector === tn.selector && x.property === otherProp); const ov = sib && sib.value != null ? sib.value : el ? tnPairRead(el, { property: otherProp, selector: tn.selector }) : 0; const a = idx === 0 ? tn.value : ov, b = idx === 0 ? ov : tn.value; return [real, `${a}${unit} ${b}${unit}`]; }
  // the value a state or pseudo rule gives (the site's sheets and the live patches'): the last rule naming that state and pseudo on this element
  // that sets the property; a shorthand expands through the CSSOM. The resting element cannot say what it is on hover.
  function tnRuleValue(el, sel, prop) { const state = tnState(sel), pseudo = tnPseudo(sel); if (!state && !pseudo) return null; let v = null;
    for (const sh of [...document.styleSheets, ...document.adoptedStyleSheets]) { const walk = (list, on) => { for (const r of list) { if (r.type !== 1 && r.cssRules) { if (r.type === 4) { try { if (!matchMedia(r.conditionText).matches) continue; } catch {} } walk(r.cssRules, on); continue; } if (r.type !== 1 || !r.selectorText) continue; const val = r.style.getPropertyValue(prop); if (!val) continue;
      for (const part of splitSel(r.selectorText)) { if (tnState(part) !== state || tnPseudo(part) !== pseudo) continue; try { if (el.matches(tnPlain(part))) v = val.trim(); } catch {} } } }; try { walk(sh.cssRules); } catch {} } return v; }
  const tnRound = (n, step) => { const str = String(step); const k = str.indexOf('.'); const f = 10 ** (k < 0 ? 0 : str.length - k - 1); return Math.round(n * f) / f; };
  const tnFmt = (n) => (n == null ? '' : String(n));
  const tnColor = (tn) => tn.kind === 'color' || /color$|^(fill|stroke)$/.test(tn.property);
  const tnTime = (tn) => /^(transition|animation)-(duration|delay)$/.test(tn.property);
  const tnWords = (tn) => tn.kind === 'text' || tn.kind === 'image';
  const tnVal = (tn) => (tn.token ? `var(${tn.token})` : tnColor(tn) ? String(tn.value) : `${tn.value}${tn.unit || ''}`);
  // the value the page has now for a tuner: the change's own declaration when it is a plain number in the tuner's unit, else the computed style
  // (a length in px; line-height as a ratio of the font size; rem and em from the root's or the element's font size; % cannot be measured: px then)
  function tnFill(tn, ops) { const el = tnEl(tn.selector); if (!el) return false; let n = null;
    const ruled = tnRuleValue(el, tn.selector, tn.property); const cs = tnCs(tn, el); const read = (p) => (ruled != null ? edEval(p, ruled) || ruled : cs.getPropertyValue(p).trim());
    if (tnColor(tn)) { tn.kind = 'color'; tn.unit = ''; const c = read(tn.property); if (!c) return false; tn.value = edShort(c); if (tn.from == null) tn.from = tn.value; return true; }
    if (tnTime(tn)) { const secs = parseFloat((ruled ?? cs.getPropertyValue(tn.property)).split(',')[0]); if (!Number.isFinite(secs)) return false; tn.value = tnRound(tn.unit === 'ms' ? secs * 1000 : secs, tn.step); if (tn.from == null) tn.from = tn.value; return true; }
    if (TN_PAIR[tn.property]) { tn.unit = TN_PAIR[tn.property][2]; n = tnPairRead(el, tn); } else if (tn.property === 'scale') { tn.unit = ''; const c = cs.getPropertyValue('scale').trim(); n = !c || c === 'none' ? 1 : parseFloat(c); }
    const dec = tnDecl(ops, tn.selector, tn.property); if (dec != null) { const m = /^(-?[\d.]+)([a-z%]*)$/i.exec(dec.trim()); if (m && (m[2] || '') === (tn.unit || '')) n = parseFloat(m[1]); }
    if (n == null && ruled != null && !tn.unit) { const r = parseFloat(ruled); if (Number.isFinite(r) && /^-?[\d.]+$/.test(ruled)) n = r; }
    if (n == null) { const c = ruled != null && /^-?[\d.]+px$/.test(ruled) ? ruled : cs.getPropertyValue(tn.property).trim(); const px = c === 'normal' || c === 'auto' || c === 'none' ? 0 : parseFloat(c);
      if (tn.property === 'line-height' && !tn.unit) n = c === 'normal' ? 1.2 : px / (parseFloat(cs.fontSize) || 16);
      else if (tn.unit === 'rem') n = px / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16); else if (tn.unit === 'em') n = px / (parseFloat(cs.fontSize) || 16);
      else { if (tn.unit === '%') tn.unit = 'px'; n = px; } }
    if (!Number.isFinite(n)) return false; tn.value = tnRound(n, tn.step); if (tn.from == null) tn.from = tn.value; return true; }
  // the rules of a css text, at-rules opened: [{ sel, body, at }] with the at-rule chain each rule sits in, so a declaration under @media counts
  // only when the media matches now, and a tuned value goes to every rule that sets the property (the breakpoints follow the designer's hand)
  function tnRules(css, at = []) { const out = []; let d = 0, start = 0, open = 0; for (let i = 0; i < css.length; i += 1) { const ch = css[i]; if (ch === '{') { if (!d) open = i; d += 1; } else if (ch === '}') { d -= 1; if (!d) { const sel = css.slice(start, open).trim(); const body = css.slice(open + 1, i); if (/^@(media|supports|container|layer)\b/.test(sel)) out.push({ sel, at, kids: tnRules(body, [...at, sel]) }); else out.push({ sel, body, at }); start = i + 1; } } } return out; }
  const tnJoin = (rules) => rules.map((r) => (r.kids ? `${r.sel} {\n${tnJoin(r.kids)}\n}` : `${r.sel} { ${r.body.trim()} }`)).join('\n');
  const tnFlat = (rules) => rules.flatMap((r) => (r.kids ? tnFlat(r.kids) : [r]));
  const tnNow = (r) => r.at.every((a) => { const m = /^@media\s*(.*)$/.exec(a); if (!m) return true; try { return matchMedia(m[1]).matches; } catch { return true; } });
  const tnNorm = (sel) => sel.replace(/(\.[\w\\-]+)(?:\1)+/g, '$1').replace(/\s*([>+~])\s*/g, ' $1 ').replace(/\s+/g, ' ').trim(); // padTo's repeated class folded, spacing evened
  const tnHits = (rules, sel) => { const want = tnNorm(sel); return tnFlat(rules).filter((r) => splitSel(r.sel).some((x) => tnNorm(x) === want)); };
  // the declaration a proposal's style ops make for a selector and property as the page stands now (the last one that applies wins), or null
  function tnDecl(ops, sel, prop) { let v = null; const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;!]+)`, 'gi'); for (const o of ops || []) { if (o.op !== 'style') continue; for (const r of tnHits(tnRules(o.css || ''), sel)) { if (!tnNow(r)) continue; let m; re.lastIndex = 0; while ((m = re.exec(r.body))) v = m[1].trim(); } } return v; }
  // a declaration set in a css text: in every rule for the selector that already sets the property (its !important kept), and where none of them
  // applies now, in the top-level rule for the selector or a new one as specific as the site's own
  // the shorthands that set a property (padding sets padding-top, font sets font-size): a rule with one of them sets the property too
  const tnShorts = (prop) => { let m; if ((m = /^(padding|margin)-(top|right|bottom|left)$/.exec(prop))) return [m[1]]; if ((m = /^border-(top|right|bottom|left)-width$/.exec(prop))) return [`border-${m[1]}`, 'border-width', 'border']; if (prop === 'border-width') return ['border'];
    if (/^border-.*radius$/.test(prop)) return ['border-radius']; if (/^(row|column)-gap$/.test(prop)) return ['gap', 'grid-gap']; if (/^(font-size|line-height|font-weight)$/.test(prop)) return ['font']; if (/^(top|right|bottom|left)$/.test(prop)) return ['inset']; if (/^flex-(grow|basis)$/.test(prop)) return ['flex']; if ((m = /^(transition|animation)-/.exec(prop))) return [m[1]]; return []; };
  function tnCssSet(css, sel, prop, value, el) { const rules = tnRules(css); const hits = tnHits(rules, sel); const re = new RegExp(`(^|;)(\\s*)${prop}\\s*:[^;]*`, 'i'); const shorts = tnShorts(prop); const sets = (body) => shorts.some((p) => new RegExp(`(^|;)\\s*${p}\\s*:`, 'i').test(body)); let now = false;
    for (const r of hits) { if (r.at.some((a) => /prefers-reduced-motion/.test(a))) continue; if (re.test(r.body)) r.body = r.body.replace(re, (m, a, b) => `${a}${b}${prop}: ${value}${/!important/i.test(m) ? ' !important' : ''}`); else if (sets(r.body)) { const b = r.body.trim(); r.body = `${b}${b.endsWith(';') ? '' : ';'} ${prop}: ${value}`; } else continue; if (tnNow(r)) now = true; }
    if (!now && hits.some((r) => r.at.some((a) => /prefers-reduced-motion/.test(a)) && tnNow(r) && (re.test(r.body) || sets(r.body)))) return tnJoin(rules); // motion is reduced on this screen and the rule that says so decides: nothing to write
    if (!now) { const top = hits.find((r) => !r.at.length); if (top) { const b = top.body.trim(); top.body = `${b}${b && !b.endsWith(';') ? ';' : ''} ${prop}: ${value}`; } else rules.push({ sel: el ? padTo(sel, tnCompeting(el, prop, sel)) : sel, body: ` ${prop}: ${value} `, at: [] }); }
    return tnJoin(rules); }
  // what the page should show for a tuner, in the computed style's terms (px for lengths, a ratio for line-height, a number), and what it shows
  function tnExpect(tn, el) { if (tnColor(tn)) return edEval(tn.property, tnVal(tn)); if (tnTime(tn) && !tn.token) return tn.unit === 'ms' ? tn.value / 1000 : tn.value; if (tn.token) { const n = parseFloat(edTokens().find((x) => x.name === tn.token)?.computed); return Number.isFinite(n) ? n : null; } if (tn.unit === '%') return null;
    if (tn.unit === 'rem') return tn.value * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16); if (tn.unit === 'em') return tn.value * (parseFloat(getComputedStyle(el).fontSize) || 16); return tn.value; }
  function tnRead(tn, el) { if (TN_PAIR[tn.property]) return tnPairRead(el, tn); const cs = tnCs(tn, el); if (tn.property === 'scale') { const c = cs.getPropertyValue('scale').trim(); return !c || c === 'none' ? 1 : parseFloat(c); } const c = cs.getPropertyValue(tn.property).trim().split(',')[0]; if (tn.property === 'line-height' && !tn.unit) return c === 'normal' ? 1.2 : parseFloat(c) / (parseFloat(cs.fontSize) || 16); return parseFloat(c); }
  // a transition on the property would make the first reading the old value (a progress bar easing from 150 to 99 px read 150, and the tuner
  // was marked off): transitions and animations are off on the element while a tuner is measured (a sheet for the moment, the pseudo included)
  // (a duration is measured with transitions on, or it reads 0)
  function tnMeasure(tn, el, fn) { if (tnTime(tn)) return fn(); let sh; try { sh = new CSSStyleSheet(); sh.replaceSync(`${tnPlain(tn.selector)}${tnPseudo(tn.selector)} { transition: none !important; animation: none !important; }`); } catch { return fn(); }
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; try { return fn(); } finally { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sh); } }
  // (a state cannot be measured unhovered: written, not checked)
  const tnTakes = (tn, el) => { if (tnState(tn.selector)) return true; const want = tnExpect(tn, el); if (want == null) return true; return tnMeasure(tn, el, () => { if (tnColor(tn)) return tnCs(tn, el).getPropertyValue(tn.property).trim() === want; const got = tnRead(tn, el); return Number.isFinite(got) && Math.abs(got - want) <= Math.max(0.5, Math.abs(want) * 0.01); }); };
  // the strongest rule on the page that sets the property on the element: the site's sheets (competing) and the live patches' own sheets
  // (for a state selector: the rules of the site and of the patches that name that state on this element, matched with the state taken out)
  function tnCompeting(el, prop, sel = '') { const state = !!sel && tnState(sel), pseudo = sel ? tnPseudo(sel) : ''; const own = state || !!pseudo; let top = own ? [0, 0, 0] : competing(el, [prop]); const sheets = own ? [...document.styleSheets, ...document.adoptedStyleSheets] : [...document.adoptedStyleSheets];
    for (const sh of sheets) { const walk = (list) => { for (const r of list) { if (r.type !== 1 && r.cssRules) { walk(r.cssRules); continue; } if (r.type !== 1 || !r.selectorText || !r.style.getPropertyValue(prop)) continue; for (const part of splitSel(r.selectorText)) { if (own && (tnState(part) !== state || tnPseudo(part) !== pseudo)) continue; try { if (el.matches(own ? tnPlain(part) : part)) { const sp = spec(part); if (weaker(top, sp)) top = sp; } } catch {} } } }; try { walk(sh.cssRules); } catch {} } return top; }
  // The tuned ops, checked on the page: Stardust's base with each tuner written into the rules that set its property; then every tuner that
  // left its start value is measured on its element. One the page does not show (the site's rule is stronger, another of the patch's selectors
  // for the same element wins, a shorthand we did not know, an inline style) gets a rule of its own, padded above whatever wins, then with
  // !important; one that still does not take is marked (off): the number shown is never one the page does not have. Applied under the id.
  function tnBuild(id, base, tuners) { const live = tuners.filter((tn) => !tnWords(tn) && tn.value != null && (tn.value !== tn.from || tn.token)); const extra = new Map();
    // words and images: a content op (the words in place), attr ops (the picture and its sources), after the style
    const words = () => tuners.filter((tn) => tnWords(tn) && tn.value != null && tn.value !== tn.from).flatMap((tn) => { if (tn.kind === 'text') return [{ op: 'content', target: tnPlain(tn.selector), html: tn.value }]; const el = tnEl(tn.selector); const pic = el?.closest?.('picture'); return [{ op: 'attr', target: tnPlain(tn.selector), set: { src: tn.value }, remove: ['srcset'] }, ...(pic ? [{ op: 'attr', target: `${selectorFor(pic)} > source`, set: { srcset: tn.value } }] : [])]; });
    const build = () => { const ops = base.map((o) => ({ ...o })); let st = ops.find((o) => o.op === 'style'); if (!st) { st = { op: 'style', css: '' }; ops.unshift(st); } for (const tn of live) { const [p, v] = tnDeclOf(tn, tuners); st.css = tnCssSet(st.css || '', tn.selector, p, v, tnEl(tn.selector)); } if (extra.size) st.css = `${st.css.trim()}\n${[...extra.values()].join('\n')}`; const out = st.css.trim() ? ops : ops.filter((o) => o !== st); return [...out, ...words()]; };
    const show = () => { const ops = build(); removePatch(id); applyPatch({ id, ops }, true); return ops; };
    for (const tn of tuners) if (!live.includes(tn)) delete tn.off; let ops = show(); const off = [];
    for (const tn of [...live]) { const el = tnEl(tn.selector); if (!el) continue; let takes = tnTakes(tn, el);
      for (const imp of ['', ' !important']) { if (takes) break; { const [p, v] = tnDeclOf(tn, tuners); extra.set(tn, `${padTo(tn.selector, tnCompeting(el, p, tn.selector))} { ${p}: ${v}${imp} }`); } ops = show(); takes = tnTakes(tn, el); }
      if (!takes) { extra.delete(tn); live.splice(live.indexOf(tn), 1); ops = show(); off.push(tnKey(tn)); } tn.off = takes ? undefined : true; }
    return { ops, off }; }
  // the proposal as tuned, the live patch replaced in place
  function tnApply(t, e) { let pr = tnProposal(t, e); if (!pr) { const rc = reachOf(t); pr = e.proposal = { id: `pt${edRand()}`, ops: [], base: [], note: 'Tuned by hand', kind: 'tuned', shown: true, ...(rc.level !== 'element' ? { reach: rc } : {}) }; }
    if (!pr.base) pr.base = pr.ops; pr.ops = tnBuild(pr.id, pr.base, tnTuners(t, pr)).ops; if (pr.shown === false) setShown({ [pr.id]: true }); }
  const tnPush = (T, item) => { if (!T.scrub.keys.has(item.key)) { T.scrub.keys.add(item.key); T.scrub.items.push(item); } };
  // a tuner set to a value (clamped to its range, rounded to its step) or bound to a token: part of the running gesture, else a gesture of its own
  function tnSet(t, e, tn, value, token = null) { const T = tnOf(t); const typed = T.scrub?.src === 'type'; const color = tnColor(tn) || tnWords(tn); const v = token || color ? value : typed ? tnRound(value, tn.step) : Math.max(tn.min, Math.min(tn.max, tnRound(value, tn.step))); if (typed && !token && !color) { tn.min = Math.min(tn.min, v); tn.max = Math.max(tn.max, v); } if (v === tn.value && (token || null) === (tn.token || null)) return;
    const solo = !T.scrub; if (solo) tnScrubOn(t, 'set'); tnPush(T, { key: tnKey(tn), prev: { value: tn.value, token: tn.token || null } }); tn.value = v; if (token) tn.token = token; else delete tn.token; tnApply(t, e); tnRefresh(t); if (solo) tnScrubOff(t); }
  // a continuous gesture (a drag on a label or a handle, a value typed, ↑ ↓ held) is one edit and one undo step: the page follows every frame,
  // the thread and the API hear of it when it ends
  const tnScrubOn = (t, src) => { const T = tnOf(t); if (!T.scrub) T.scrub = { keys: new Set(), items: [], src }; };
  function tnScrubOff(t) { const T = tnOf(t); const sc = T.scrub; if (!sc) return; T.scrub = null; if (!sc.items.length) return; T.undo.push(sc.items); T.redo = [];
    for (const it of sc.items) { const e = tnOwner(t, it.key); const tn = e?.tuners.find((x) => tnKey(x) === it.key); if (tn) track('tune', { what: 'used', property: tn.property, from: it.prev.value, to: tn.token || tn.value, src: sc.src }, { thread: t.id, proposal: tnProposal(t, e)?.id }); if (e) tnSched(t, e); }
    render(); tnRefresh(t); }
  const tnSwap = (t, items) => items.map((u) => { const e = tnOwner(t, u.key); const tn = e?.tuners.find((x) => tnKey(x) === u.key); if (!tn) return u; const cur = { value: tn.value, token: tn.token || null }; tn.value = u.prev.value; if (u.prev.token) tn.token = u.prev.token; else delete tn.token; tnApply(t, e); tnSched(t, e); return { key: u.key, prev: cur }; });
  function tnUndo(t) { const T = TN[t.id]; const g = T?.undo.pop(); if (!g) return false; T.redo.push(tnSwap(t, [...g].reverse())); tnRefresh(t); return true; }
  function tnRedo(t) { const T = TN[t.id]; const g = T?.redo.pop(); if (!g) return false; T.undo.push(tnSwap(t, [...g].reverse())); tnRefresh(t); return true; }
  const tnSched = (t, e) => { const T = tnOf(t); T.dirty.set(e.id, (T.dirty.get(e.id) || 0) + 1); clearTimeout(T.timers[e.id]); T.timers[e.id] = setTimeout(() => { delete T.timers[e.id]; tnKeep(t, e.id); }, 700); };
  // the saves that are waiting go now: before a request (Stardust reads the thread), and when the page is left (kept alive past the unload)
  function tnFlush(t, leaving) { const T = TN[t.id]; if (!T) return Promise.resolve(); const ids = Object.keys(T.timers); for (const id of ids) { clearTimeout(T.timers[id]); delete T.timers[id]; } return Promise.all(ids.map((id) => tnKeep(t, id, leaving).catch(() => {}))); }
  addEventListener('pagehide', () => { for (const t of S.threads || []) if (TN[t.id]) { tnScrubOff(t); tnFlush(t, true); } });
  // a thread as the server sends it during an answer: what the hand tuned since its last save stays (the snapshot was read before those gestures)
  function tnAdopt(t, thread) { const T = TN[t.id]; if (T?.dirty.size) for (const id of T.dirty.keys()) { const le = t.entries.find((x) => x.id === id); const ne = (thread.entries || []).find((x) => x.id === id); if (!le || !ne) continue; if (le.tuners) ne.tuners = le.tuners; if (le.tuned) ne.tuned = le.tuned; const lp = tnProposal(t, le); const np = lp && (thread.entries || []).map((x) => x.proposal).find((p) => p?.id === lp.id); if (np) { np.ops = lp.ops; if (lp.base) np.base = lp.base; } else if (lp && le.proposal === lp) ne.proposal = lp; }
    Object.assign(t, thread); }
  // "font-size 40 → 52px": the net change of each tuner that left its start value
  const tnPlainText = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.replace(/\s+/g, ' ').trim(); };
  const tnLines = (e) => { const all = e.tuners || []; const dup = (tn) => all.filter((x) => x.property === tn.property).length > 1; return all.filter((tn) => tn.value != null && (tn.value !== tn.from || tn.token)).map((tn) => tn.kind === 'text' ? `words → “${tnPlainText(tn.value).slice(0, 40)}${tnPlainText(tn.value).length > 40 ? '…' : ''}”` : tn.kind === 'image' ? `${tn.label}: new image` : `${dup(tn) ? tn.label : tn.property} ${tnFmt(tn.from)} → ${tn.token ? tn.token.replace(/^--/, '') : `${tnFmt(tn.value)}${tn.unit || ''}`}${tn.off ? ' (not taking on this page)' : ''}`); };
  // the tuned proposal kept in place (debounced while tuning): its ops and base, the tuners with their values, the entry's lines
  function tnKeep(t, eid, leaving) { const T = tnOf(t); const run = async () => { if (leaving ? t.draft : !(await saveDraft(t))) return; if (forwardedOut) return; const e = t.entries.find((x) => x.id === eid); if (!e?.tuners?.length) return; const pr = tnProposal(t, e); const lines = tnLines(e); e.tuned = lines; const rev = T.dirty.get(eid);
    const r = await api('proposal/tune', { threadId: t.id, entryId: e.id, proposalId: pr?.id, ops: pr?.ops, tuners: e.tuners, tuned: lines, reach: pr?.reach || null }, 'POST', {}, leaving ? { keepalive: true } : {}); if (forwardedOut) return; if (r.error) return toast(r.error, 4000); if (T.dirty.get(eid) === rev) T.dirty.delete(eid);
    if (r.entry) { e.updatedAt = r.entry.updatedAt; if (pr && r.entry.proposal?.id === pr.id) pr.note = r.entry.proposal.note; } };
    if (leaving) return run(); T.chain = T.chain.then(run, run).catch(() => {}); return T.chain; } /* one save at a time per thread, in the order the gestures ended */
  // tuners arrived with an answer (or a later request for more): their values filled from the page (a tuner whose selector matches nothing is dropped),
  // the start values kept with them
  function tnOffered(t, ev) { tnAdopt(t, ev.thread); const e = t.entries.find((x) => x.id === ev.entry.id); if (!e) return; if (!e.tuners?.length) { render(); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => { const pr = tnProposal(t, e); const n = e.tuners.length; const seen = new Set(); const gone = []; const still = []; const sheets = pr && P[pr.id]?.sheets; e.tuners = e.tuners.filter((tn) => { if (tn.value != null ? !tnEl(tn.selector) : !tnFill(tn, pr?.ops)) { gone.push(tn.label); return false; }
        // a timing whose transition is not the one the page runs (another rule sets the element's transition and wins): tuning it would move nothing
        if (sheets && /^(transition|animation)-(duration|delay)$/.test(tn.property) && motionMiss(sheets, tnEl(tn.selector)).some((m) => m.text.startsWith(`the ${tn.property.split('-')[0]} `))) { still.push(tn.label); return false; } const k = `${tn.property}|${selectorFor(tnEl(tn.selector))}|${tnState(tn.selector) ? 'state' : ''}${tnPseudo(tn.selector)}`; if (seen.has(k)) return false; seen.add(k); return true; });
      if (gone.length) e.tunote = `${e.tunote ? `${e.tunote} ` : ''}No tuner for ${gone.join(', ')}: its part is not on this page as named.`;
      if (still.length) e.tunote = `${e.tunote ? `${e.tunote} ` : ''}No tuner for ${still.join(', ')}: another rule sets that motion here, so the timing would change nothing.`;
      track('tune', { what: 'offered', n: e.tuners.length, dropped: n - e.tuners.length, props: e.tuners.map((x) => x.property).join(','), more: !!e.tunes }, { thread: t.id, proposal: pr?.id });
      if (e.tuners.length) api('proposal/tune', { threadId: t.id, entryId: e.id, tuners: e.tuners, tuned: tnLines(e) }).catch(() => {}); render(); tnRefresh(t); })); }
  // the tokens a tuner's property is about, by name
  const tnRel = (tn) => (/^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)/.test(tn.property) ? /space|spacing|gap|pad|margin|inset|gutter|size|unit/i : /radius/.test(tn.property) ? /radius|round|corner/i : /^font-size$/.test(tn.property) ? /font|text|type|size|heading|title|body/i : /line-height/.test(tn.property) ? /leading|line/i : /letter-spacing/.test(tn.property) ? /tracking|letter/i : /width|height/.test(tn.property) ? /width|height|size|container|max|min/i : /border/.test(tn.property) ? /border|stroke|line/i : null);
  // the site's design system on an answer's change (GENERATION.md C9): the raw values tied to its tokens, and what is left as findings
  // a request handed to a new block's canvas: the link opens it in a new tab with the request, which it sends; the block made there is placed here
  const handoffLink = (e, t) => { if (!e.handoff?.request || CV.on) return ''; const placed = t.entries.some((x) => x.proposal?.ops?.some((o) => o.op === 'block') && x.at > e.at);
    const u = new URL(location.href); u.hash = ''; for (const k of ['sl-component', 'sl-at']) u.searchParams.delete(k); u.searchParams.set('sl-new-block', ''); u.searchParams.set('sl-for', t.id); u.searchParams.set('sl-ask', e.handoff.request);
    return placed ? '' : `<a class="cmpl" data-cmpl href="${esc(`${u.pathname}${u.search}`)}" title="Opens a new block's canvas in a new tab, with this request; the block is placed here once made"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${[[8, 4], [12, 8], [8, 12], [4, 8]].map(([x, y]) => `M${x} ${y - 2.2}l2.2 2.2-2.2 2.2-2.2-2.2z`).join('')}"/></svg>Make it on its canvas</a>`; };
  const planHtml = (e) => (e.plan ? `<div class="plan">${(e.plan.swatches || []).length ? `<div class="sw">${e.plan.swatches.map((x) => `<span title="${esc(x.name)}"><i style="background:${esc(x.value)}"></i>${esc(x.name)}</span>`).join('')}</div>` : ''}${e.plan.bends ? `<p class="bends">Bends: ${esc(e.plan.bends)}</p>` : ''}</div>` : '');
  const dsChecks = (e) => { const c = e.checks; if (!c || (!c.fixed?.length && !c.findings?.length)) return '';
    return `<div class="dsk">${c.fixed?.length ? `<p title="${esc(c.fixed.join('\n'))}">Tied ${c.fixed.length} value${c.fixed.length === 1 ? '' : 's'} to the design system's tokens.</p>` : ''}${(c.findings || []).map((f) => `<p class="f">${esc(f)}</p>`).join('')}</div>`; };
  // how the site's design system was read, said once per site in this tab: followed, not given (no token), refused, or not there
  const DS_SAID = new Set();
  function dsSay(ev) { const host = location.host; const k = `${host}|${ev.state}`; if (DS_SAID.has(k)) return; DS_SAID.add(k);
    const eds = /\.aem\.(page|live)$/.test(host); const ext = window.__SL_MODE === 'extension';
    if (ev.state === 'read') toast(`Following this site's design system (${ev.sha || 'design/'}).`, 3500);
    else if (ev.state === 'no-source' && eds) toast(`Stardust is not reading this site's design system: ${ext ? "add your GitHub token in the extension's options" : 'give it your GitHub token'} and every change follows it.`, 7000);
    else if (ev.state === 'error' && ev.code === 'token') toast("GitHub refused your token: Stardust works without the site's design system.", 7000);
    else if (ev.state === 'error' && ev.code === 'repo') toast("Your GitHub token cannot read this site's repository: Stardust works without its design system.", 7000); }
  function tnHtml(t, e) { if (!e.tuners?.length) return e.tunote ? `<div class="tnr"><div class="tnd">${esc(e.tunote)}</div></div>` : ''; const lines = tnLines(e);
    return `<div class="tnr" data-tne="${esc(e.id)}">${e.tuners.map((tn, i) => { if (tnWords(tn)) return `<div class="tnf words${tn.value !== tn.from ? ' tuned' : ''}" data-i="${i}" data-tk="${esc(tnKey(tn))}"><label title="${esc(tn.selector)}">${esc(tn.label)}</label><div class="tnc">${tn.kind === 'text' ? `<input class="ein" type="text" spellcheck="false" value="${esc(tnPlainText(tn.value))}" title="the words, in place">` : `<span class="tnu" style="max-width:none">${esc(fileOf(tn.value) || 'image')}</span>`}</div></div>`; const col = tnColor(tn); const hex = col && /^#[0-9a-f]{6}$/i.test(String(tn.value)) ? tn.value : '#888888'; return `<div class="tnf${tn.value !== tn.from || tn.token ? ' tuned' : ''}${tn.off ? ' off' : ''}${col ? ' color' : ''}" data-i="${i}" data-tk="${esc(tnKey(tn))}"><label class="${col ? '' : 'grip'}" title="${tn.off ? 'Not taking on this page: something else sets it · ' : ''}${esc(tn.why || '')}${col ? '' : `${tn.why ? ' · ' : ''}drag to change, ⇧ faster`}">${esc(tn.label)}</label>${col ? `<input class="tsw" type="color" value="${hex}" title="${esc(tn.why || tn.label)}: pick a colour">` : `<input class="tns" type="range" min="${tn.min}" max="${tn.max}" step="${tn.step}" value="${esc(tnFmt(tn.value ?? tn.min))}" title="${esc(tn.why || tn.label)}">`}<div class="tnc"><input class="ein" type="text" spellcheck="false" value="${esc(tnFmt(tn.value))}" title="${esc(tn.property)} on ${esc(tn.selector)}"><span class="tnu">${esc(tn.unit || '')}</span><button class="etok${tn.token ? ' on' : ''}" title="${tn.token ? `Bound to ${esc(tn.token)} · a token of the site` : 'A token of the site'}">◇</button></div></div>`; }).join('')}<div class="tnd">${esc(lines.length ? `Tuned by you: ${lines.join(', ')}` : '')}</div>${e.tunote ? `<div class="tnd note">${esc(e.tunote)}</div>` : ''}</div>`; }
  // the tuners of a card wired: label drags scrub (⇧ ×10), typing and ↑ ↓ set, ◇ binds a token; a tuner without a value yet (an older save) is filled from the page
  function tnWire(c, t) { for (const box of c.querySelectorAll('.tnr')) { const eid = box.dataset.tne; const E = () => t.entries.find((x) => x.id === eid); let filled = false; for (const tn of E()?.tuners || []) if (tn.value == null && tnFill(tn, tnProposal(t, E())?.ops)) filled = true;
      box.querySelectorAll('.tnf.words').forEach((row) => { const i = +row.dataset.i; const TNi = () => E()?.tuners?.[i]; const input = row.querySelector('input.ein'); const rich = () => /<[a-z]/i.test(String(TNi()?.value ?? '')); row._refresh = () => { const tn = TNi(); if (tn && input && root.activeElement !== input) input.value = tnPlainText(tn.value); if (input) { input.readOnly = rich(); input.title = rich() ? 'These words have formatting (a link, emphasis, a line break): double-click them on the page to edit' : 'the words, in place'; } row.classList.toggle('tuned', !!tn && tn.value !== tn.from); }; row.onmouseenter = () => tnhHot(row.dataset.tk, true, 'hov', eid); row.onmouseleave = () => tnhHot(row.dataset.tk, false); row.addEventListener('focusin', () => tnhHot(row.dataset.tk, true, 'foc', eid)); row.addEventListener('focusout', () => tnhHot(row.dataset.tk, false, 'foc'));
        if (input) { input.oninput = () => { const tn = TNi(); if (!tn || rich()) return; tnScrubOn(t, 'type'); tnSet(t, E(), tn, esc(input.value)); }; input.onblur = () => tnScrubOff(t); input.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') input.blur(); }; } });
      box.querySelectorAll('.tnf:not(.words)').forEach((row) => { const i = +row.dataset.i; const TNi = () => E()?.tuners?.[i]; const input = row.querySelector('input.ein'); const unit = row.querySelector('.tnu'); const slider = row.querySelector('input.tns');
        row._refresh = () => { const tn = TNi(); if (!tn) return; if (root.activeElement !== input) input.value = tnFmt(tn.value); if (slider && root.activeElement !== slider) { slider.min = tn.min; slider.max = tn.max; slider.step = tn.step; slider.value = tn.value ?? tn.min; } unit.textContent = tn.unit || ''; const tk = row.querySelector('.etok'); tk.classList.toggle('on', !!tn.token); tk.title = tn.token ? `Bound to ${tn.token} · a token of the site` : 'A token of the site'; row.classList.toggle('tuned', tn.value !== tn.from || !!tn.token); row.classList.toggle('off', !!tn.off); };
        // the slider: the visible handle; a drag on it is one gesture (pointerdown to pointerup), ← → one step
        if (slider) { slider.onpointerdown = () => tnScrubOn(t, 'slider'); slider.oninput = () => { const tn = TNi(); if (!tn) return; tnScrubOn(t, 'slider'); tnSet(t, E(), tn, parseFloat(slider.value)); }; slider.onpointerup = slider.onpointercancel = () => tnScrubOff(t); slider.onkeyup = () => tnScrubOff(t); slider.onblur = () => tnScrubOff(t); slider.onkeydown = (e) => e.stopPropagation(); }
        const sw = row.querySelector('input.tsw'); if (sw) { sw.oninput = () => { const tn = TNi(); if (!tn) return; tnScrubOn(t, 'swatch'); tnSet(t, E(), tn, sw.value); }; sw.onchange = () => tnScrubOff(t); const f0 = row._refresh; row._refresh = () => { f0(); const tn = TNi(); const v = tn && edShort(edEval(tn.property, tnVal(tn)) || ''); if (/^#[0-9a-f]{6}$/i.test(v || '')) sw.value = v; }; }
        const live = (src) => { const tn = TNi(); if (!tn) return; if (tnColor(tn)) { const v = input.value.trim(); if (v && (/^var\(/.test(v) || edEval(tn.property, v))) { tnScrubOn(t, src); tnSet(t, E(), tn, v); } return; } const n = parseFloat(input.value); if (!Number.isFinite(n)) return; tnScrubOn(t, src); tnSet(t, E(), tn, n); };
        input.oninput = () => live('type'); input.onblur = () => tnScrubOff(t);
        input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { live('type'); input.blur(); } else if (e.key === 'Escape') input.blur(); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const tn = TNi(); if (!tn || tnColor(tn)) return; const n = (parseFloat(input.value) || 0) + (e.shiftKey ? 10 : 1) * tn.step * (e.key === 'ArrowUp' ? 1 : -1); input.value = tnFmt(tnRound(n, tn.step)); live('key'); } };
        row.querySelector('label').onpointerdown = (e) => { if (e.button !== 0) return; const tn = TNi(); if (!tn || tnColor(tn)) return; const start = tn.value ?? 0; tnScrubOn(t, 'drag'); edDrag(e, (dx, _dy, ev) => { const x = TNi(); if (x) tnSet(t, E(), x, start + dx * x.step * (ev.shiftKey ? 10 : 1)); }, () => tnScrubOff(t)); };
        row.onmouseenter = () => tnhHot(row.dataset.tk, true, 'hov', eid); row.onmouseleave = () => tnhHot(row.dataset.tk, false); row.addEventListener('focusin', () => tnhHot(row.dataset.tk, true, 'foc', eid)); row.addEventListener('focusout', () => tnhHot(row.dataset.tk, false, 'foc'));
        row.querySelector('.etok').onclick = (e) => { const tn = TNi(); if (!tn) return; edPop(e.currentTarget, tnColor(tn) ? 'color' : 'length', (name) => { const tok = edTokens().find((x) => x.name === name); const n = parseFloat(tok?.computed); const x = TNi(); if (x) { tnScrubOn(t, 'token'); tnSet(t, E(), x, tnColor(x) ? edShort(tok?.computed || x.value) : Number.isFinite(n) ? tnRound(n, x.step) : x.value, name); tnScrubOff(t); } }, tnRel(tn)); }; });
      if (filled) tnSched(t, E()); box.querySelectorAll('.tnf').forEach((row) => row._refresh?.()); } }
  function tnRefresh(t) { const c = cardNodes.get(t.id)?.el; if (!c) return; for (const box of c.querySelectorAll('.tnr')) { const e = t.entries.find((x) => x.id === box.dataset.tne); box.querySelectorAll('.tnf').forEach((row) => row._refresh?.()); const d = box.querySelector('.tnd'); if (d && e) { const lines = tnLines(e); d.textContent = lines.length ? `Tuned by you: ${lines.join(', ')}` : ''; } } }
  // handles on the thread's part while its latest tuner set is open: a drag adds the matching tuner to that set, at the
  // selection's selector, and applies it as a tuner drag would
  const TN_LABEL = { width: 'Width', height: 'Height', 'padding-top': 'Padding top', 'padding-right': 'Padding right', 'padding-bottom': 'Padding bottom', 'padding-left': 'Padding left' };
  function tnHandle(t, prop, value) { const e = tnEntry(t); if (!e) return; const sel = t.selector; const el = tnEl(sel); let tn = e.tuners.find((x) => x.property === prop && (x.selector === sel || (el && tnEl(x.selector) === el))); // the set's own tuner for this part and property, in whatever selector form
    if (!tn) { tn = { label: TN_LABEL[prop] || prop, selector: sel, property: prop, unit: 'px', min: /padding/.test(prop) ? 0 : 1, max: /padding/.test(prop) ? 400 : 4000, step: 1, why: 'from the handle on the page', value: null, from: null }; if (!tnFill(tn, tnProposal(t, e)?.ops)) return; e.tuners.push(tn); render(); }
    tnSet(t, e, tn, parseFloat(value)); }
  function tnBox() { const t = S.threads.find((x) => x.id === S.open); const e = t && !S.edit && S.exp.has(t.id) && !TOUCH() ? tnEntry(t) : null; if (!e) { if (S.tnBox) { S.tnBox.on = false; S.tnBox = null; } return; } if (S.tnBox?.tid === t.id) return; if (S.tnBox) S.tnBox.on = false;
    const ctl = { tid: t.id, on: true, alive: () => ctl.on, el: () => { const el = targetOf(t); return el && !ours(el) && el.isConnected ? el : null; }, zones: () => { const el = targetOf(t); return (tnEntry(t)?.tuners || []).filter((x) => /^padding-/.test(x.property) && tnEl(x.selector) === el).map((x) => x.property.split('-')[1]); }, // the sides whose padding has a handle of its own: the generic zone yields there
      squares: () => (tnEntry(t)?.tuners || []).some((x) => /^(min-|max-)?(width|height)$/.test(x.property)), begin: () => tnScrubOn(t, 'handle'), set: (prop, v) => tnHandle(t, prop, v), end: () => tnScrubOff(t) }; S.tnBox = ctl; edBoxLoop(ctl); }
  /* ---------- words and images on the page: double-click a text to change its words in place, drop an image file on a
     picture to replace it. Both become tuners of the open comment's latest set ("Words", "Image": a content op, attr ops), applied live, one
     undo step, kept with the set; with no comment open, a comment is made on the part first. */
  // the open comment takes the edit when the part is inside its part; else the edit is a new selection, a new comment
  function tnThreadFor(el) { const t = S.threads.find((x) => x.id === S.open); const tgt = t ? targetOf(t) : null; const inside = !!tgt && (tgt === el || tgt.contains(el)); if (inside && !t.draft) return Promise.resolve(t); return (async () => { let nt = inside ? t : null; if (!nt) { await newThread(el, { x: 0.5, y: 0.5 }); nt = S.threads[S.threads.length - 1]; } /* the comment the click just made (a draft on this part) takes the edit */ if (!(await saveDraft(nt))) return null; const r = await api('thread/add', { threadId: nt.id, entries: [{ author: 'stardust', text: 'Edited on the page.' }] }); if (r.thread) Object.assign(nt, r.thread); S.open = nt.id; S.exp.add(nt.id); render(); return nt; })(); }
  // the set that takes a words or image tuner: the latest set of the thread, or the thread's last Stardust entry made into one
  function tnSetFor(t) { let e = tnEntry(t); if (!e) { e = [...t.entries].reverse().find((x) => x.author === 'stardust'); if (!e) return null; e.tuners = []; } return e; }
  async function tnWordsTuner(el, kind, value, from, label) { const t = await tnThreadFor(el); if (forwardedOut || !t) return; const e = tnSetFor(t); if (!e) return toast('No comment can take this edit here.', 3000); const sel = selectorFor(el); let tn = e.tuners.find((x) => x.kind === kind && x.selector === sel);
    if (!tn) { tn = { label, selector: sel, property: kind === 'text' ? 'words' : 'image', kind, unit: '', min: 0, max: 0, step: 0, why: 'edited on the page', value: from, from }; e.tuners.push(tn); }
    tnScrubOn(t, kind === 'text' ? 'words' : 'drop'); tnSet(t, e, tn, value); tnScrubOff(t); render(); }
  const tnLeafOk = (el) => !!el && el.nodeType === 1 && !ours(el) && [...el.childNodes].some((c) => c.nodeType === 3 && c.nodeValue.trim()) && !el.querySelector('img, picture, video, svg, canvas, iframe, div, p, h1, h2, h3, h4, h5, h6, ul, ol, li, table, section, article, figure');
  const tnTextLeaf = (n) => (tnLeafOk(n) ? n : (() => { const el = n?.closest?.(ED_TEXT); return tnLeafOk(el) ? el : null; })()); /* the element under the pointer when it holds words itself (a div title counts), else its nearest text element; never a container of blocks or pictures */
  // the first click of this double-click made a comment on the text; when the comment that was open has that text inside its part, the words
  // are its (an edit joins the open comment when the part is inside its part): the empty new one goes and the earlier one is open again
  function tnBackTo(el) { const w = S.wasOpen; const cur = S.threads.find((x) => x.id === S.open); const prev = w && Date.now() - w.at < 700 ? S.threads.find((x) => x.id === w.id && !x.draft) : null; if (!prev || !cur?.draft || cur.entries.length || cur === prev) return; const tgt = targetOf(prev); if (!tgt || !(tgt === el || tgt.contains(el))) return; S.threads = S.threads.filter((x) => x !== cur); S.exp.delete(cur.id); S.round.delete(cur.id); S.round.add(prev.id); S.exp.add(prev.id); S.open = prev.id; render(); }
  let TNW = null; // the text being edited in place: { el, before }
  function tnTextStart(el) { if (TNW || !tnLeafOk(el)) return; const before = el.innerHTML; TNW = { el, before }; el.setAttribute('contenteditable', 'plaintext-only'); if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true'); el.setAttribute('spellcheck', 'false'); el.classList.add('sl-words'); el.focus(); try { const rg = document.createRange(); rg.selectNodeContents(el); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); } catch {}
    const onKey = (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); tnTextCommit(true); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); tnTextCommit(); } }; const t0 = Date.now(); const onBlur = () => { setTimeout(() => { if (TNW?.el !== el) return; if (Date.now() - t0 < 1000 && document.activeElement && ours(document.activeElement)) { el.focus(); return; } if (document.activeElement !== el) tnTextCommit(); }, 0); }; /* a card redrawn as the edit starts takes the focus for a moment: the edit keeps it */ const onPaste = (e) => { e.preventDefault(); const tx = e.clipboardData?.getData('text/plain') || ''; if (tx) document.execCommand('insertText', false, tx.replace(/\s*\n\s*/g, ' ')); }; el.addEventListener('keydown', onKey); el.addEventListener('blur', onBlur); el.addEventListener('paste', onPaste); TNW.off = () => { el.removeEventListener('keydown', onKey); el.removeEventListener('blur', onBlur); el.removeEventListener('paste', onPaste); }; }
  function tnTextCommit(cancel) { const w = TNW; if (!w) return; TNW = null; w.off(); const { el, before } = w; el.removeAttribute('contenteditable'); el.removeAttribute('spellcheck'); el.classList.remove('sl-words'); const after = el.innerHTML; el.innerHTML = before; if (cancel || after === before) return;
    // the words the page had before any edit of this set are the start value: a patch's content op is already on the element when it shows
    const t = S.threads.find((x) => x.id === S.open); const have = t && tnEntry(t)?.tuners.find((x) => x.kind === 'text' && x.selector === selectorFor(el)); tnWordsTuner(el, 'text', after, have ? have.from : before, 'Words'); }
  async function tnImageDrop(file, target) { const pic = dzPicOf(target); const img = pic ? (pic.localName === 'img' ? pic : pic.querySelector('img')) : null; if (!/^image\//.test(file.type)) return toast('Only an image can be dropped on the page.', 3000); if (!img) return toast('Drop the image on a picture.', 3000); if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) return toast('Use a PNG, JPEG, GIF or WebP image.', 4000); if (file.size > 15e6) return toast('That image is over 15 MB: use a smaller one.', 4000);
    toast('Placing the image…', 20000); const bytes = new Uint8Array(await file.arrayBuffer()); if (forwardedOut) return; const hash = await hashOf(bytes); if (forwardedOut) return; const up = await api('image', { hash, data: b64of(bytes) }); if (forwardedOut || !up.url) return toast(up.error || 'The image did not upload.', 4000);
    const t = S.threads.find((x) => x.id === S.open); const have = t && tnEntry(t)?.tuners.find((x) => x.kind === 'image' && x.selector === selectorFor(img)); await tnWordsTuner(img, 'image', up.url, have ? have.from : img.currentSrc || img.src, 'Image'); if (!forwardedOut) toast('The image is on the page.', 2500); }
  document.addEventListener('dblclick', (e) => { clearTimeout(S.clickT); if (!S.visible || S.edit || TNW || e.composedPath().some(ours) || !(S.select || S.comments)) return; const el = tnTextLeaf(e.target); if (!el) return; e.preventDefault(); e.stopPropagation(); tnBackTo(el); tnTextStart(el); }, true);
  // the drop target: while an image file is dragged over the page every picture in view shows it can take it, and the one under
  // the pointer says so ("Drop to replace “alt”"); cleared on drop or when the drag leaves the window
  let DZ = null; const dzPicOf = (target) => { const p = target?.closest?.('img, picture') || target?.closest?.('figure, [class*="image"], [class*="img"], [class*="photo"], [class*="media"]')?.querySelector('img, picture'); return p ? p.closest('picture') || p : null; };
  const dzTargets = () => [...new Set([...document.querySelectorAll('img, picture')].filter((x) => !ours(x) && x.getClientRects().length && tnhVis(x)).map((x) => x.closest('picture') || x))].slice(0, 24);
  function dzShow(target) { if (!DZ) { DZ = edH('div', { class: 'dz' }); for (const p of dzTargets()) { const b = edH('div', { class: 'dzp' }); b._el = p; DZ.appendChild(b); } DZ.appendChild(edH('div', { class: 'dzt' }, edH('span', { class: 'lbl' }))); $('.pins').appendChild(DZ); }
    for (const b of DZ.querySelectorAll('.dzp')) { const r = b._el.getBoundingClientRect(); Object.assign(b.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); }
    const t = DZ.querySelector('.dzt'); const pic = dzPicOf(target); if (pic) { const r = pic.getBoundingClientRect(); Object.assign(t.style, { display: 'flex', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); t.querySelector('.lbl').textContent = `Drop to replace ${pnWords(pic.querySelector?.('img') || pic) || 'this picture'}`; t.classList.toggle('small', r.width < 120 || r.height < 120); t.title = t.querySelector('.lbl').textContent; for (const b of DZ.querySelectorAll('.dzp')) b.classList.toggle('here', b._el === pic); } else { t.style.display = 'none'; for (const b of DZ.querySelectorAll('.dzp')) b.classList.remove('here'); } }
  const dzHide = () => { DZ?.remove(); DZ = null; };
  // what a dragged file is over: the page's element; under a handle or the selection layer, the element beneath it; over a card or a bar, nothing
  const dzOver = (e) => { const p = e.composedPath(); if (!p.some(ours)) return e.target; const layer = $('.pins'); if (!layer || !p.includes(layer)) return null; return document.elementsFromPoint(e.clientX, e.clientY).find((x) => !ours(x)) || null; };
  document.addEventListener('dragover', (e) => { if (!S.visible || S.edit || forwardedOut || !e.dataTransfer?.types.includes('Files')) return; const over = dzOver(e); if (!over) { dzShow(null); return; } e.preventDefault(); dzShow(over); }, true);
  for (const k of ['dragover', 'drop']) window.addEventListener(k, (e) => { if (!forwardedOut && S.visible && !e.defaultPrevented && e.dataTransfer?.types.includes('Files')) e.preventDefault(); }); // nothing took the file: the tab stays on the page
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget || e.relatedTarget === document.documentElement) dzHide(); }, true); addEventListener('blur', dzHide);
  document.addEventListener('drop', (e) => { dzHide(); if (!S.visible || S.edit || forwardedOut) return; const over = dzOver(e); const f = e.dataTransfer?.files?.[0]; if (!over || !f) return; e.preventDefault(); e.stopPropagation(); tnImageDrop(f, over); }, true);
  window.__slDropUi = () => (DZ ? { pics: DZ.querySelectorAll('.dzp').length, here: !!DZ.querySelector('.dzp.here'), label: DZ.querySelector('.dzt').style.display !== 'none' ? DZ.querySelector('.dzt .lbl').textContent : null } : null); // for tests
  window.__slTextEdit = (el, html) => { tnTextStart(el); el.innerHTML = html; tnTextCommit(); }; // for tests
  /* ---------- handles on the page: every tuner of the open thread's latest set has a handle where its property lives ----------
     The kind follows the property and the element: a margin between siblings is a gap zone in the gap; a grid or flex gap is a zone in every
     gutter; padding a zone inside the edge, a margin at an outer edge a dashed zone outside; font-size an Aa chip at the end of the first line,
     letter-spacing an A↔A chip under it, line-height a ↕ chip at the left; width and height squares on the edges; border-radius a dot inside each
     corner; left and top a move surface; scale a ⤡ ring (the framer's move surface is the selection box's); a colour a swatch dot; opacity a ◐
     chip. At block or site reach every matching element gets the handle and any of them moves the one tuner. Handles show while the pointer is
     over the page (not over the cards) and the others fade during a drag; a drag is one gesture through tnSet (ops, undo, save, measure). */
  const TNH = { layer: null, key: '', items: [], raf: 0, show: false, hov: '', foc: '', eid: '', last: '' };
  // the set the handles are for: the one last pointed at in the card (a row hovered, a value focused), else the latest; it stays when the
  // pointer goes back to the page, so its handles can be taken; a new set takes over when it arrives
  const tnhEntry = (t) => (TNH.eid && t.entries.find((x) => x.id === TNH.eid && x.tuners?.length)) || tnEntry(t);
  const tnhCur = (t, e) => t.entries.find((x) => x.id === e.id) || e; // the layer's set, fresh
  const tnEls = (sel) => { try { return [...document.querySelectorAll(tnPlain(sel))].filter((x) => !ours(x) && x.getClientRects().length).slice(0, 12); } catch { return []; } };
  const tnhVis = (el) => { const r = el.getBoundingClientRect(); return r.bottom > -40 && r.top < innerHeight + 40 && (r.width || r.height); };
  // what kind of handle a tuner gets on an element
  function tnhKind(tn, el) { const p = tn.property; if (tnColor(tn)) return 'swatch'; if (p === 'opacity') return 'opacity'; if (p === 'scale') return 'ring'; if (TN_PAIR[p]) return TN_PAIR[p][1] === 0 ? 'frame' : null; if (tnTime(tn)) return 'time'; if (tn.kind === 'text' || tn.kind === 'image') return null;
    if (/^margin-(top|bottom)$/.test(p)) { const sib = p === 'margin-top' ? el.previousElementSibling : el.nextElementSibling; return sib && !ours(sib) && sib.getClientRects().length ? 'gap' : 'margin'; } if (/^margin-(left|right)$/.test(p)) return 'margin';
    if (/^padding-/.test(p)) return 'pad'; if (p === 'gap' || p === 'column-gap' || p === 'row-gap') return /grid|flex/.test(getComputedStyle(el).display) ? 'gutters' : null;
    if (p === 'font-size') return 'size'; if (p === 'letter-spacing') return 'track'; if (p === 'line-height') return 'lead'; if (/^(min-|max-)?width$/.test(p)) return 'sqW'; if (/^(min-|max-)?height$/.test(p)) return 'sqH'; if (/radius$/.test(p)) return 'dots'; if (/^(left|top)$/.test(p)) return 'move'; return null; }
  // the lines of an element's own words (the boxes of its text nodes, joined per line): where a type chip sits, not the block's edge
  const tnhLines = (el) => { const out = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const rg = document.createRange(); let tx, n = 0; while ((tx = tw.nextNode()) && n < 40) { if (!tx.nodeValue.trim()) continue; n += 1; rg.selectNodeContents(tx); for (const c of rg.getClientRects()) { if (c.width < 1 || c.height < 1) continue; const k = out.find((o) => Math.abs(o.top - c.top) < c.height * 0.5); if (k) { k.left = Math.min(k.left, c.left); k.right = Math.max(k.right, c.right); k.bottom = Math.max(k.bottom, c.bottom); } else out.push({ left: c.left, right: c.right, top: c.top, bottom: c.bottom }); } } return out.sort((a, b) => a.top - b.top); };
  const tnhEl = (cls, tk, title) => { const n = edH('div', { class: `th ${cls}`, 'data-tk': tk, title }); n.appendChild(edH('span', { class: 'pill' })); return n; };
  const tnhPlace = (n, x, y, w, hgt) => { Object.assign(n.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${hgt}px` }); };
  const tnhPill = (n, text) => { const p = n.querySelector(':scope > .pill'); if (p && p.textContent !== text) p.textContent = text; };
  const tnhVal = (tn) => `${tnFmt(tn.value)}${tn.unit || ''}`;
  // a drag on a handle: one gesture; the tuner moves from where it was when the pointer went down
  function tnhGrab(n, t, tn, onMove) { n.onpointerdown = (e) => { if (e.button !== 0) return; const e0 = tnhEntry(t); if (!e0) return; const start = tn.value ?? 0; const starts = Object.fromEntries(e0.tuners.map((x) => [tnKey(x), x.value])); tnScrubOn(t, `handle:${n.className.split(' ')[1]}`); n.classList.add('on'); TNH.layer?.classList.add('drag');
    edDrag(e, (dx, dy, ev) => onMove(dx, dy, ev.altKey ? 0.1 : ev.shiftKey ? 10 : 1, start, starts, ev), () => { n.classList.remove('on'); TNH.layer?.classList.remove('drag'); tnScrubOff(t); }); }; }
  // a tuner lit from its card row: hovered (hov) or its value, slider or swatch focused (foc); its handles show on the page, alone, while the
  // pointer is over the cards, and stand out among the others when it is over the page
  const tnhIsHot = (tk) => !!tk && (tk === TNH.hov || tk === TNH.foc);
  function tnhLit() { const L = TNH.layer; if (!L) return; L.classList.toggle('lit', !!(TNH.hov || TNH.foc)); L.querySelectorAll('.th').forEach((n) => n.classList.toggle('hot', tnhIsHot(n.dataset.tk))); }
  function tnhHot(tk, on, src = 'hov', eid = '') { if (on) TNH[src] = tk; else if (TNH[src] === tk) TNH[src] = ''; if (on && eid) TNH.eid = eid; tnhSync(); tnhLit(); }
  const tnhRowHot = (tk, on) => { const eid = TNH.key.split('|')[1] || ''; for (const c of cardsL.querySelectorAll(`.tnf[data-tk="${CSS.escape(tk)}"]`)) c.classList.toggle('hot', on && c.closest('.tnr')?.dataset.tne === eid); };
  // one handle item: its node(s) and a layout function that keeps it where the property lives
  const tnhSlot = (e, tn, el) => e.tuners.filter((x) => x !== tn && e.tuners.indexOf(x) < e.tuners.indexOf(tn) && (tnColor(x) || x.property === 'opacity' || tnTime(x)) && tnIs(el, x.selector)).length; // the corner chips of one element stack
  function tnhMake(t, e, tn, el, kind) { const L = TNH.layer; const tk = tnKey(tn); const add = (cls, title) => { const n = tnhEl(cls, tk, title || tn.label); if (tnhIsHot(tk)) n.classList.add('hot'); n.onmouseenter = () => tnhRowHot(tk, true); n.onmouseleave = () => tnhRowHot(tk, false); L.appendChild(n); return n; }; const set = (v) => tnSet(t, tnhCur(t, e), tn, v); const R = () => el.getBoundingClientRect();
    if (kind === 'gap') { const sib = tn.property === 'margin-top' ? el.previousElementSibling : el.nextElementSibling; const n = add('gap gy'); tnhGrab(n, t, tn, (dx, dy, k, s) => set(s + dy * k)); // the zone is the gap itself: down opens it, for the lower part's margin-top and the upper part's margin-bottom alike
      return { n, lay: () => { const A = (tn.property === 'margin-top' ? sib : el).getBoundingClientRect(), B = (tn.property === 'margin-top' ? el : sib).getBoundingClientRect(); const g = Math.max(B.top - A.bottom, 0), z = Math.max(g, 12); tnhPlace(n, Math.min(A.left, B.left), A.bottom + g / 2 - z / 2, Math.max(A.width, B.width), z); tnhPill(n, tnhVal(tn)); } }; }
    if (kind === 'margin' || kind === 'pad') { const side = tn.property.split('-')[1]; const out = kind === 'margin'; const n = add(`zone ${side[0]}${out ? ' margin' : ''}`, `${tn.label} · drag`); tnhGrab(n, t, tn, (dx, dy, k, s) => { const d = side === 'top' ? dy : side === 'bottom' ? -dy : side === 'left' ? dx : -dx; set(s + (out ? -d : d) * k); });
      return { n, lay: () => { const B = R(); const th = Math.max(parseFloat(getComputedStyle(el).getPropertyValue(tn.property)) || 0, 8); if (!out) { if (side === 'top') tnhPlace(n, B.left, B.top, B.width, th); if (side === 'bottom') tnhPlace(n, B.left, B.bottom - th, B.width, th); if (side === 'left') tnhPlace(n, B.left, B.top, th, B.height); if (side === 'right') tnhPlace(n, B.right - th, B.top, th, B.height); } else { if (side === 'top') tnhPlace(n, B.left, B.top - th, B.width, th); if (side === 'bottom') tnhPlace(n, B.left, B.bottom, B.width, th); if (side === 'left') tnhPlace(n, B.left - th, B.top, th, B.height); if (side === 'right') tnhPlace(n, B.right, B.top, th, B.height); } tnhPill(n, tnhVal(tn)); } }; }
    if (kind === 'gutters') { const kids = () => [...el.children].filter((x) => !ours(x) && x.getClientRects().length); const cols = tn.property !== 'row-gap', rows = tn.property !== 'column-gap'; const pool = []; const take = (i, cls) => { pool[i] = pool[i] || add(`gap ${cls}`); pool[i].classList.toggle('gx', cls === 'gx'); pool[i].classList.toggle('gy', cls === 'gy'); tnhGrab(pool[i], t, tn, (dx, dy, k, s) => set(s + (cls === 'gx' ? dx : dy) * k)); return pool[i]; };
      return { n: null, lay: () => { const ks = kids(); const bx = ks.map((x) => x.getBoundingClientRect()); let i = 0; const B = R(); if (cols) for (let a = 0; a < bx.length - 1; a += 1) { const L2 = bx[a], Rr = bx[a + 1]; if (Math.abs(L2.top - Rr.top) > 2 || Rr.left < L2.right) continue; const w = Math.max(Rr.left - L2.right, 12); const n = take(i++, 'gx'); tnhPlace(n, L2.right + (Rr.left - L2.right) / 2 - w / 2, Math.min(L2.top, Rr.top), w, Math.max(L2.height, Rr.height)); tnhPill(n, tnhVal(tn)); }
        if (rows) { const tops = [...new Set(bx.map((b) => Math.round(b.top)))].sort((a, b) => a - b); for (let r = 0; r < tops.length - 1; r += 1) { const above = bx.filter((b) => Math.round(b.top) === tops[r]), below = bx.filter((b) => Math.round(b.top) === tops[r + 1]); const ab = Math.max(...above.map((b) => b.bottom)), bt = Math.min(...below.map((b) => b.top)); if (bt < ab) continue; const hh = Math.max(bt - ab, 12); const n = take(i++, 'gy'); tnhPlace(n, B.left, ab + (bt - ab) / 2 - hh / 2, B.width, hh); tnhPill(n, tnhVal(tn)); } }
        for (let j = i; j < pool.length; j += 1) pool[j].style.display = 'none'; for (let j = 0; j < i; j += 1) pool[j].style.display = ''; }, nodes: pool }; }
    if (kind === 'size' || kind === 'track' || kind === 'lead') { const n = add(`chip${kind === 'lead' ? ' ns' : ''}`, `${tn.label} · drag`); n.insertAdjacentText('afterbegin', kind === 'size' ? 'Aa' : kind === 'track' ? 'A↔A' : '↕'); const per = kind === 'lead' ? 0.005 : kind === 'track' ? 0.1 : 1; tnhGrab(n, t, tn, (dx, dy, k, s) => set(s + (kind === 'lead' ? dy : dx) * per * k));
      if (kind === 'track') n.classList.add('wide'); const withSize = () => kind === 'track' && tnhCur(t, e).tuners.some((x) => x.property === 'font-size' && !x.off && tnIs(el, x.selector)); const put = (x, y) => Object.assign(n.style, { left: `${x}px`, top: `${y}px`, height: '24px', width: kind === 'track' ? '' : '24px' });
      return { n, lay: () => { const ls = tnhLines(el); const B = R(); const F = ls[0] || B, last = ls[ls.length - 1] || B; if (kind === 'lead') { put(Math.max(2, F.left - 32), F.top + (F.bottom - F.top) / 2 - 12); tnhPill(n, tnhVal(tn)); return; }
        const W = document.documentElement.clientWidth, need = 8 + 24 + 6 + 40; let row = F; if (F.right + need > W - 4) row = last; let x = row.right + 8, y = row.top + (row.bottom - row.top) / 2 - 12; if (x + need - 8 > W - 4) { x = Math.max(4, W - need - 4); y = last.bottom + 6; } put(x + (withSize() ? 30 : 0), y); tnhPill(n, tnhVal(tn)); } }; }
    if (kind === 'sqW' || kind === 'sqH') { const n = add(`sq ${kind === 'sqW' ? 'e' : 's'}`, `${tn.label} · drag`); tnhGrab(n, t, tn, (dx, dy, k, s) => set(s + (kind === 'sqW' ? dx : dy) * k)); return { n, lay: () => { const B = R(); if (kind === 'sqW') tnhPlace(n, B.right - 5, B.top + B.height / 2 - 5, 9, 9); else tnhPlace(n, B.left + B.width / 2 - 5, B.bottom - 5, 9, 9); tnhPill(n, tnhVal(tn)); } }; }
    if (kind === 'dots') { const ks = /^border-(top|bottom)-(left|right)-radius$/.exec(tn.property); const corners = ks ? [`${ks[1][0]}${ks[2][0]}`] : ['tl', 'tr', 'br', 'bl']; const ns = corners.map((c) => { const n = add('dot', `${tn.label} · drag toward the centre to round more`); tnhGrab(n, t, tn, (dx, dy, k, s) => set(s - ((c[1] === 'l' ? -dx : dx) + (c[0] === 't' ? -dy : dy)) / 2 * k)); n.dataset.c = c; return n; });
      return { n: null, nodes: ns, lay: () => { const B = R(); const r = Math.max(tn.value || 0, 6); for (const n of ns) { const c = n.dataset.c; tnhPlace(n, (c[1] === 'l' ? B.left + r : B.right - r) - 5, (c[0] === 't' ? B.top + r : B.bottom - r) - 5, 10, 10); tnhPill(n, tnhVal(tn)); } } }; }
    if (kind === 'move') { const n = add('move', 'drag to place'); const other = (p) => (tnhCur(t, e)).tuners.find((x) => x.property === p && tnIs(el, x.selector)); tnhGrab(n, t, tn, (dx, dy, k, s, starts) => { const lx = other('left'), ty = other('top'); if (lx) tnSet(t, tnhCur(t, e), lx, starts[tnKey(lx)] + dx * k); if (ty) tnSet(t, tnhCur(t, e), ty, starts[tnKey(ty)] + dy * k); });
      return { n, lay: () => { const B = R(); tnhPlace(n, B.left, B.top, B.width, B.height); tnhPill(n, `${tnFmt(other('left')?.value ?? '·')}, ${tnFmt(other('top')?.value ?? '·')}`); } }; }
    if (kind === 'frame') { const n = add('move', 'drag to move the photo · ⌥ wheel to zoom'); const real = TN_PAIR[tn.property][0]; const ax = (i) => (tnhCur(t, e)).tuners.find((x) => TN_PAIR[x.property]?.[0] === real && TN_PAIR[x.property]?.[1] === i && tnIs(el, x.selector)); const zoomT = () => (tnhCur(t, e)).tuners.find((x) => x.property === 'scale' && tnIs(el, x.selector));
      tnhGrab(n, t, tn, (dx, dy, k, s, starts) => { const B = R(); for (const [i, d, size] of [[0, dx, B.width], [1, dy, B.height]]) { const a = ax(i); if (!a) continue; const s0 = starts[tnKey(a)] ?? (real === 'translate' ? 0 : 50); tnSet(t, tnhCur(t, e), a, real === 'translate' ? s0 + d * k : s0 - (d / size) * 100 * k); } });
      let wt = 0; n.addEventListener('wheel', (ev) => { const z = zoomT(); if (!z || !ev.altKey) return; ev.preventDefault(); ev.stopPropagation(); if (!wt) { tnScrubOn(t, 'handle:wheel'); TNH.layer?.classList.add('drag'); } clearTimeout(wt); tnSet(t, tnhCur(t, e), z, Math.max(1, (z.value ?? 1) * Math.exp(-ev.deltaY * 0.0015))); wt = setTimeout(() => { wt = 0; TNH.layer?.classList.remove('drag'); tnScrubOff(t); }, 350); }, { passive: false });
      return { n, lay: () => { const B = R(); tnhPlace(n, B.left, B.top, B.width, B.height); const x = ax(0), y = ax(1), z = zoomT(); tnhPill(n, `${x ? tnhVal(x) : ''} ${y ? tnhVal(y) : ''}${z ? ` · ×${tnFmt(z.value)}` : ''}`.trim()); const pl = n.querySelector(':scope > .pill'); if (pl) pl.style.top = `${Math.max(B.height - 30, 4)}px`; } }; }
    if (kind === 'ring') { const n = add('chip', 'zoom · drag'); n.insertAdjacentText('afterbegin', '⤡'); tnhGrab(n, t, tn, (dx, dy, k, s) => set(s * Math.exp((dx - dy) * 0.004 * k))); return { n, lay: () => { const B = (el.parentElement || el).getBoundingClientRect(); tnhPlace(n, B.right - 34, B.bottom - 34, 24, 24); tnhPill(n, `×${tnFmt(tn.value)}`); } }; }
    if (kind === 'swatch') { const n = add('swatch', `${tn.label} · click`); const inp = edH('input', { type: 'color' }); inp.oninput = () => { tnScrubOn(t, 'handle:swatch'); set(inp.value); }; inp.onchange = () => tnScrubOff(t); inp.onpointerdown = (ev) => ev.stopPropagation(); n.appendChild(inp);
      return { n, lay: () => { const B = R(); const y = B.top + 10 + tnhSlot(tnhCur(t, e), tn, el) * 28; tnhPlace(n, B.right - 28, y + 3, 18, 18); const hex = edShort(edEval(tn.property, tnVal(tn)) || ''); n.style.background = hex || tn.value; if (/^#[0-9a-f]{6}$/i.test(hex) && root.activeElement !== inp) inp.value = hex; tnhPill(n, String(tn.value)); } }; }
    if (kind === 'opacity') { const n = add('chip', `${tn.label} · drag`); n.insertAdjacentText('afterbegin', '◐'); tnhGrab(n, t, tn, (dx, dy, k, s) => set(s + dx * 0.004 * k)); return { n, lay: () => { const B = R(); tnhPlace(n, B.right - 34, B.top + 10 + tnhSlot(tnhCur(t, e), tn, el) * 28, 24, 24); tnhPill(n, tnFmt(tn.value)); } }; }
    // motion: a ◷ chip for a duration or a delay; a drag scrubs the time (10 ms per px, ⇧ 100 ms, ⌥ 1 ms)
    if (kind === 'time') { const n = add('chip time', `${tn.label} · drag`); n.insertAdjacentText('afterbegin', '◷'); const per = tn.unit === 'ms' ? 10 : 0.01; tnhGrab(n, t, tn, (dx, dy, k, s) => set(s + dx * per * k)); return { n, lay: () => { const B = R(); tnhPlace(n, B.right - 34, B.top + 10 + tnhSlot(tnhCur(t, e), tn, el) * 28, 24, 24); tnhPill(n, tnhVal(tn)); } }; }
    return null; }
  // the layer rebuilt when the open thread's set changes shape; laid out every frame while it exists
  function tnhSync() { const t = S.threads.find((x) => x.id === S.open); const last = t ? tnEntry(t)?.id || '' : ''; if (last !== TNH.last) { TNH.last = last; TNH.eid = ''; } const e = t && !S.edit && S.exp.has(t.id) && !TOUCH() ? tnhEntry(t) : null; const key = e ? `${t.id}|${e.id}|${e.tuners.map((x) => `${tnKey(x)}:${x.off ? 'o' : ''}`).join()}` : '';
    if (key === TNH.key) return; TNH.key = key; TNH.layer?.remove(); TNH.layer = null; TNH.items = []; if (!e) return;
    const L = edH('div', { class: 'tnh' }); $('.pins').appendChild(L); TNH.layer = L; L.classList.toggle('show', TNH.show); L.classList.toggle('lit', !!(TNH.hov || TNH.foc));
    for (const tn of e.tuners) { if (tn.off) continue; for (const el of tnEls(tn.selector)) { const kind = tnhKind(tn, el); if (!kind) continue; const it = tnhMake(t, e, tn, el, kind); if (it) { it.el = el; TNH.items.push(it); } } }
    if (!TNH.raf) { const tick = () => { TNH.raf = 0; if (!TNH.layer) return; if (TNH.foc && root.activeElement?.closest?.('.tnf')?.dataset.tk !== TNH.foc) tnhHot(TNH.foc, false, 'foc'); for (const it of TNH.items) { const on = it.el.isConnected && tnhVis(it.el); for (const n of [it.n, ...(it.nodes || [])]) if (n) n.style.visibility = on ? '' : 'hidden'; if (on) it.lay(); } TNH.raf = requestAnimationFrame(tick); }; TNH.raf = requestAnimationFrame(tick); } }
  // the handles show while the pointer is over the page (not over our cards and bars), and while one is being dragged
  document.addEventListener('pointermove', (e) => { const over = !e.composedPath().some(ours) || (TNH.layer && e.composedPath().includes(TNH.layer)); if (over !== TNH.show) { TNH.show = over; TNH.layer?.classList.toggle('show', over); } }, true);
  window.__slHandles = () => (TNH.layer ? [...TNH.layer.querySelectorAll('.th')].filter((n) => n.style.display !== 'none' && n.style.visibility !== 'hidden').map((n) => { const r = n.getBoundingClientRect(); return { cls: n.className.replace(/^th /, ''), tk: n.dataset.tk, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, pill: n.querySelector('.pill')?.textContent }; }) : []); // for tests
  // for tests: a base and tuners built and checked on the page (what each tuner's element shows, which are off), then taken off again
  window.__slTuneCheck = (base, tuners, keep) => { const id = `chk_tn${edRand()}`; const r = tnBuild(id, base, tuners); const got = tuners.map((tn) => { const el = tnEl(tn.selector); return el ? { got: tnMeasure(tn, el, () => tnRead(tn, el)), off: !!tn.off } : null; }); if (!keep) removePatch(id); return { id, ops: r.ops, off: r.off, got, css: r.ops.find((o) => o.op === 'style')?.css || '' }; }; window.__slTuneDrop = (id) => removePatch(id); window.__slTuneFill = (tn, ops) => (tnFill(tn, ops) ? tn : null); // for tests: a tuner read from the page
  // for tests: the latest tuner set of a thread, and a tuner set by hand
  window.__slTuners = (threadId) => { const t = S.threads.find((x) => x.id === threadId) || S.threads.find((x) => x.id === S.open) || [...S.threads].reverse().find((x) => tnEntry(x)); const e = t && tnEntry(t); return e ? { open: S.open, threadId: t.id, entryId: e.id, proposalId: tnProposal(t, e)?.id || null, tuners: e.tuners, tuned: tnLines(e), undo: TN[t.id]?.undo.length || 0 } : { none: true, open: S.open, threads: S.threads.map((x) => ({ id: x.id, draft: !!x.draft, entries: x.entries.map((y) => `${y.author}:${y.tuners?.length || 0}:${y.proposal ? 'p' : ''}`) })) }; };
  // split view, from the toolbar: Chrome's own split beside this page, opened on its pick-a-tab frame (through the extension); the site chosen there
  // gets its own overlay. The reference flow (a gallery click) is one use of the same split, opening the page in Save mode to drag its parts here
  $('.spl').onclick = async () => { closeMenu(); if (S.split) { const r = await bridgeReq({ unsplit: true }); if (r.error) toast(String(r.error).slice(0, 90), 4000); else { S.split = false; render(); } return; } const r = await splitOpen(); if (r.error) toast(`No split view: ${String(r.error).slice(0, 90)}`, 5000); };
  $('.spm').onclick = () => { if (S.menu) return closeMenu(); if (WF) return openMenu('<button data-w="exit">Exit wall<span class="sub">back to this page alone</span></button>', (m) => { m.querySelector('[data-w]').onclick = () => { closeMenu(); parent.postMessage({ __sl: 'wall-exit' }, '*'); }; }, $('.spm'));
    openMenu(`<button data-w="split">${S.split ? 'Exit split view' : 'Split view'}<span class="sub">a page beside this one</span></button><button data-w="wall">Wall<span class="sub">this page among four more</span></button>`, (m) => m.querySelectorAll('[data-w]').forEach((b) => { b.onclick = () => { closeMenu(); if (b.dataset.w === 'split') return $('.spl').onclick(); wallOpen(); }; }), $('.spm')); };
  if (WF) $('.spl').classList.add('hidden');
  // The wall: five frames over this page, this page down the middle at full height and two pages stacked on each side (the extension says
  // which: on a site with a page set its other pages, else this one), each showing its 1440 px desktop layout scaled to its cell. The
  // toolbar moves to the middle frame (its Exit wall comes back here); a change made in any frame goes to the others and to this page
  const WALL = { el: null, frames: [] };
  async function wallOpen() { if (WALL.el || !BR) return; const r = await bridgeReq({ wall: true }); if (r.error) return toast(`No wall: ${String(r.error).slice(0, 90)}`, 5000);
    const el = document.createElement('div'); el.id = 'sl-wall'; el.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:#1c1c1e;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:6px;padding:6px;box-sizing:border-box;';
    const here = location.href.split('#')[0]; const cells = [[r.around[0], '1', '1'], [r.around[1], '1', '2'], [here, '2', '1 / 3'], [r.around[2], '3', '1'], [r.around[3], '3', '2']];
    WALL.frames = cells.map(([url, col, row], k) => { const c = document.createElement('div'); c.style.cssText = `grid-column:${col};grid-row:${row};position:relative;overflow:hidden;background:#fff;`;
      const f = document.createElement('iframe'); f.name = `sl-wall-${k}`; f.style.cssText = 'position:absolute;left:0;top:0;width:1440px;border:0;transform-origin:0 0;'; f.src = url; c.appendChild(f); el.appendChild(c);
      const role = url === here && k === 2 ? 'centre' : 'tile'; f.onload = () => bridgeReq({ wallFrame: { name: f.name, role, s: f.s } }); return f; });
    WALL.el = el; WALL.over = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden'; document.documentElement.appendChild(el); host.style.display = 'none'; closeMenu(); wallFit(); addEventListener('resize', wallFit); }
  function wallFit() { for (const f of WALL.frames) { const c = f.parentElement; const sc = c.clientWidth / 1440; f.style.height = `${c.clientHeight / sc}px`; f.style.transform = `scale(${sc})`; if (f.s && f.s !== sc) f.contentWindow?.postMessage({ __sl: 'wall-scale', s: sc }, '*'); f.s = sc; } }
  function wallClose() { if (!WALL.el) return; removeEventListener('resize', wallFit); WALL.el.remove(); WALL.el = null; WALL.frames = []; document.documentElement.style.overflow = WALL.over; host.style.display = S.visible === false ? 'none' : ''; render(); bridgeReq({ wallEnd: true }); }
  addEventListener('message', (e) => { if (e.data?.__sl === 'wall-exit' && WALL.frames.some((f) => f.contentWindow === e.source)) wallClose();
    if (WF && e.source === parent && e.data?.__sl === 'wall-scale' && e.data.s > 0) { const z = TZ / FS; FS = e.data.s; setZoom(z * FS); } });
  $('.op').innerHTML = BARS.replace('width="12" height="12"', 'width="16" height="16"').replace('fill="#ffd98a"', 'fill="currentColor"');
  $('.op').onclick = () => optelStatus();
  $('.opm').onclick = () => { if (S.menu) return closeMenu(); const n = openIssues().length; const here = typeof window.slRedesign === 'function';
    openMenu(`<button data-o="read">Read<span class="sub">real visits to this page</span></button><button data-o="fix"${RD.canRedesign && here ? '' : ' disabled'}>Fix the page<span class="sub">${!RD.canRedesign ? 'not prepared for this page' : !here ? 'on the site\'s own page' : n ? `${n} open issue${n > 1 ? 's' : ''}` : 'your comments'}</span></button>`,
      (m) => m.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { closeMenu(); if (b.dataset.o === 'read') optelStatus(); else fixesCard(); }; }), $('.opm')); };
  $('.rdz').onclick = () => { if (isDirect()) return S.off?.has('direct') ? closeMenu() : directToggle(); if (S.page?.redesign?.draftUrl) return redesignCard(); if (S.page?.draft && S.page?.run) return directToggle(); closeMenu(); const w = $('.runwrap');
    if ($('.startwrap [data-kind="stardust"]')) return startCard('');
    if (w.firstElementChild) { w.replaceChildren(); return; }
    if (RD.runCard) { w.replaceChildren(RD.runCard); return; }
    fixesCard(); };
  // a card that is open lights its toolbar icon
  const syncIcons = () => { $('.op').classList.toggle('on', !!$('.startwrap [data-kind="optel"]')); $('.rdz').classList.toggle('on', !!($('.startwrap [data-kind="stardust"]') || $('.runwrap').firstElementChild)); };
  addEventListener('resize', () => { onDevice(); paintPage(); });
  // the toolbar moves by its logo, like the Sidekick, and stays where it was left (double-click: back in place)
  // kept as where its centre is, as a share of the window: a split view (half the width, the page zoomed out) keeps it in the same place
  // (a position from before, in pixels, is dropped: the toolbar goes back to the bottom centre)
  S.barPos = (() => { try { const p = JSON.parse(localStorage.getItem('sl:barpos')); return typeof p?.fx === 'number' ? p : null; } catch { return null; } })();
  // on a phone it has the bottom edge (no room to move it, and it is where the thumbs are): the logo tucks it into the corner instead
  function placeBar() { const p = PH() || TILE ? null : S.barPos; if (!p) { Object.assign(bar.style, { left: '', top: '', bottom: '', transform: '' }); redock(); return; } const r = bar.getBoundingClientRect(), o = vp();
    const x = Math.max(8, Math.min(o.w - 8 - r.width, p.fx * o.w - r.width / 2)), y = Math.max(8, Math.min(o.h - 8 - r.height, p.fy * o.h - r.height / 2)); Object.assign(bar.style, { left: `${x / UZ}px`, top: `${y / UZ}px`, bottom: 'auto', transform: 'none' }); redock(); }
  const lg = $('.bar .lg'); lg.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); if (PH() || TILE) { if (!bar.classList.contains('ask')) { closeMenu(); const m = bar.classList.toggle('mini'); ui.classList.toggle('mini', m); lg.title = m ? 'Show Stardust' : 'Tuck the toolbar away'; } return; } lg.setPointerCapture(e.pointerId); closeMenu(); const r = bar.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top; bar.classList.add('drag');
    lg.onpointermove = (m) => { const o = vp(); S.barPos = { fx: (m.clientX - o.x - dx + r.width / 2) / o.w, fy: (m.clientY - o.y - dy + r.height / 2) / o.h }; placeBar(); };
    lg.onpointerup = lg.onpointercancel = () => { lg.onpointermove = lg.onpointerup = lg.onpointercancel = null; bar.classList.remove('drag'); if (S.barPos) localStorage.setItem('sl:barpos', JSON.stringify(S.barPos)); }; };
  lg.ondblclick = () => { S.barPos = null; localStorage.removeItem('sl:barpos'); placeBar(); };
  addEventListener('resize', placeBar); requestAnimationFrame(placeBar);
  $('.bar .x').onclick = () => toggle();
  function toggle() { S.visible = !S.visible; if (S.visible && forwardedOut) showBar(); track(S.visible ? 'open' : 'close'); host.style.display = S.visible ? '' : 'none'; hl.style.display = 'none'; if (!S.visible) closeMenu(); render(); if (BR) window.postMessage({ __sl: 'shown', on: S.visible }, '*'); }

  /* ---------- the redesign run, as in the framed app: read the live page, learn the design, map; then the draft renders the way a model writes ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const frame = () => new Promise((r) => requestAnimationFrame(r));
  const PACE = 4.5; // the run's tempo: 1 = the framed app's, higher = slower
  const rnd = (a, b) => a + Math.random() * (b - a); const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
  const RUN_STEPS = ['Reading the current page', 'Learning the new design', 'Mapping blocks to modules', 'Rendering the new design'];
  // updated in place, line by line: rebuilding the card on every progress tick would replay its entrance
  function stepList(lines) { let ol = $('.startwrap .run'); if (!ol) { startCard('<ol class="run"></ol>'); ol = $('.startwrap .run'); }
    lines.forEach((l, k) => { const html = `<i></i><b>${esc(l.title)}</b>${l.detail ? `<span>${esc(l.detail)}</span>` : ''}${l.swatches ? `<span class="sw">${l.swatches.map((c, j) => `<em style="background:${esc(c)};animation-delay:${j * 70}ms"></em>`).join('')}</span>` : ''}`;
      let li = ol.children[k]; if (!li) { li = document.createElement('li'); ol.appendChild(li); } if (li.className !== l.state) li.className = l.state; if (li.dataset.h !== html) { li.innerHTML = html; li.dataset.h = html; } }); }
  // blocks of a Milo or Edge Delivery page: the children of each section
  const pageBlocks = () => { const eds = [...document.querySelectorAll('main > .section, main > div.section, main > section')].flatMap((s) => [...s.children].filter((c) => c.offsetHeight > 0 && !/section-metadata|section-background/.test(c.className || ''))).map((el) => ({ el, name: (el.classList[0] || el.querySelector('[class]')?.classList[0] || el.localName).replace(/-wrapper$/, '') }));
    if (eds.length) return eds; // AEM Sites: the outermost .section components inside main
    return [...document.querySelectorAll('main .section')].filter((el) => !el.parentElement.closest('main .section') && el.offsetHeight > 0).map((el) => ({ el, name: [...el.classList].find((c) => !/^(section|removeFocus|parbase)$/.test(c)) || el.localName })); };
  const pageY = (el) => el.getBoundingClientRect().top + scrollY;
  // instant, even where the page asks for smooth scrolling (a smooth scroll restarted every frame lags behind)
  const scrollToY = (y) => { const L = window.__lenis || window.lenis; if (L?.scrollTo) L.scrollTo(y, { immediate: true, force: true }); else scrollTo({ top: y, behavior: 'instant' }); };
  function pageLayer() { const l = document.createElement('div'); l.setAttribute('data-sl-run', ''); l.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:0;pointer-events:none;z-index:2147483000;font:600 13px/22px -apple-system,Inter,system-ui,sans-serif'; document.body.appendChild(l); return l; }
  let runBusy = false;
  async function redesignRun(rd) { if (forwardedOut || runBusy || !rd?.draftUrl) return; runBusy = true; S.open = null; S.exp.clear(); dropDrafts(); render();
    const lines = []; const step = (title) => { const l = { title, state: 'busy' }; lines.push(l); stepList(lines); return l; }; const ok = (l, detail) => { Object.assign(l, { state: 'ok', detail }); stepList(lines); };
    // 1. a scan line sweeps the page down to the end of its content (not scrollHeight: the scan line itself stretches that); each block is outlined with its name as the scan reaches it
    const l1 = step(RUN_STEPS[0]); const blocks = await scanPage((n) => { l1.detail = `${n} blocks`; stepList(lines); }); if (forwardedOut) { runBusy = false; return; }
    ok(l1, `${blocks.length} blocks · ${new Set(blocks.map((b) => b.name)).size} kinds`);
    // 2. the design's palette and type  3. this page's blocks onto its modules, content kept
    const l2 = step(RUN_STEPS[1]); await sleep(rnd(500, 800) * PACE); if (forwardedOut) { runBusy = false; return; } l2.swatches = rd.palette || []; stepList(lines); await sleep(rnd(700, 1000) * PACE); if (forwardedOut) { runBusy = false; return; } ok(l2, `${(rd.palette || []).length} colours · ${rd.font || 'type and tokens'}`);
    const l3 = step(RUN_STEPS[2]); await sleep(rnd(600, 1000) * PACE); if (forwardedOut) { runBusy = false; return; } ok(l3, rd.gate ? `every word and image kept: ${rd.gate.chars.toLocaleString('en-US')} characters, ${rd.gate.images} images` : `${blocks.length} blocks`);
    // 4. the draft has its own URL: the live page is never shown changed. The draft picks the run up from here.
    step(RUN_STEPS[3]); await sleep(400 * PACE); if (forwardedOut) { runBusy = false; return; }
    const prior = lines.slice(0, 3).map(({ title, detail, swatches }) => ({ title, detail, swatches }));
    location.href = `${copyUrl(rd.draftUrl)}#sl-reveal=${encodeURIComponent(location.href)}&sl-run=${encodeURIComponent(JSON.stringify(prior))}`; }
  // a scan line sweeps the page down to the end of its content (not scrollHeight: the scan line itself stretches that); each block is outlined with its name as the scan reaches it
  async function scanPage(onCount, tempo = 1) { const layer = pageLayer(); const blocks = pageBlocks(); const marks = new Map();
    const scan = document.createElement('div'); scan.style.cssText = 'position:absolute;left:0;right:0;height:120px;margin-top:-120px;background:linear-gradient(180deg,rgba(13,153,255,0),rgba(13,153,255,.14));border-bottom:2px solid #0d99ff'; layer.appendChild(scan);
    const H = () => Math.max(...['main', 'footer'].map((q) => { const el = document.querySelector(q); return el ? pageY(el) + el.offsetHeight : 0; })); let y = 0, v = rnd(0.9, 1.3), tick = 0; scrollToY(0); await sleep(200); if (forwardedOut) { layer.remove(); return blocks; }
    while (y < H()) { await frame(); if (forwardedOut) { layer.remove(); return blocks; } v = clampN(v * rnd(0.92, 1.1), 0.5, 2); y += (v * 24) / (PACE * tempo); scan.style.top = `${y}px`; scrollToY(clampN(y - innerHeight * 0.6, 0, H() - innerHeight));
      if (++tick % 10 === 0) for (const b of pageBlocks()) if (!blocks.some((x) => x.el === b.el)) blocks.push(b); // lazy sections load as the scan scrolls
      for (const b of blocks) { const r = b.el.getBoundingClientRect(), top = r.top + scrollY; let m = marks.get(b);
        if (!m && top <= y) { m = document.createElement('div'); m.style.cssText = 'position:absolute;border:1.5px solid #0d99ff;background:rgba(13,153,255,.05)'; m.innerHTML = `<span style="position:absolute;top:-1px;left:-1px;background:#0d99ff;color:#fff;padding:0 7px;border-radius:0 0 4px 0;zoom:var(--sl-uz,1)">${esc(b.name)}</span>`; layer.appendChild(m); marks.set(b, m); onCount?.(marks.size); }
        if (m) Object.assign(m.style, { left: `${r.left}px`, width: `${r.width}px`, top: `${top}px`, height: `${r.height}px` }); } }
    scan.remove(); return blocks; }

  // the wireframe: every word becomes a bar, every painted box loses its paint, every image goes flat (classes removed when done)
  const WIRE = `.sm-box.sm-pend{background-color:transparent!important;background-image:none!important;box-shadow:none!important;border-color:rgba(0,0,0,.08)!important;outline:1px dashed rgba(0,0,0,.16)!important;outline-offset:-1px}.sm-box.sm-pend::before,.sm-box.sm-pend::after{opacity:0!important}
.sm-w.sm-pend{color:transparent!important;-webkit-text-fill-color:transparent!important;background:rgba(0,0,0,.075)!important;border-radius:3px;text-shadow:none!important}
.sm-media.sm-pend{filter:brightness(0) invert(.94)!important;outline:1px solid rgba(0,0,0,.06);outline-offset:-1px}
.sm-hide{display:none!important}.sm-in{animation:smIn .6s ease-out}@keyframes smIn{from{opacity:0}}
.sm-tok{animation:smTok .28s ease-out}@keyframes smTok{from{opacity:0;filter:blur(3px)}}.sm-dev{animation:smDev 1.2s cubic-bezier(.2,.7,.2,1)}@keyframes smDev{from{filter:blur(18px) saturate(0) brightness(1.3);opacity:.4}}.sm-paint{animation:smPaint .55s ease-out}@keyframes smPaint{from{opacity:.3}}
.sm-ov{position:absolute;left:0;right:0;outline:3px solid #0d99ff;outline-offset:-3px;transition:top .2s,height .2s,opacity .3s}.sm-ov b{zoom:var(--sl-uz,1);position:absolute;left:0;top:0;display:inline-flex;gap:8px;align-items:center;background:#0d99ff;color:#fff;padding:0 12px;height:28px;border-radius:0 0 6px 0;font:600 14px/1 -apple-system,Inter,system-ui,sans-serif;white-space:nowrap}
.sm-ov b i{width:12px;height:12px;border-radius:50%;border:2px solid #fff;border-right-color:transparent;animation:smSpin .7s linear infinite}@keyframes smSpin{to{transform:rotate(360deg)}}`;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'TEXTAREA', 'svg', 'SVG']); const vis = (el) => el.getClientRects().length > 0;
  function paints(el) { const cs = getComputedStyle(el); const bg = cs.backgroundColor; const hasBg = (bg && bg !== 'transparent' && !/rgba\(\d+,\s*\d+,\s*\d+,\s*0\)/.test(bg)) || cs.backgroundImage !== 'none';
    const bw = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none'); return hasBg || bw || cs.boxShadow !== 'none'; }
  function wrapWords(root) { const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => { for (let p = n.parentNode; p && p !== root.parentNode; p = p.parentNode) { if (SKIP.has(p.nodeName) || p.classList?.contains('sm-t')) return NodeFilter.FILTER_REJECT; } return /\S/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
    const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    for (const n of nodes) { const t = document.createElement('span'); t.className = 'sm-t'; for (const part of n.nodeValue.split(/(\s+)/)) { if (!part) continue; if (/^\s+$/.test(part)) t.append(part); else { const w = document.createElement('span'); w.className = 'sm-w sm-pend'; w.textContent = part; t.append(w); } } n.replaceWith(t); } }
  // atoms in document order: box (paint), word (token), media (develops); hidden atoms cost nothing
  function atomsOf(root) { const out = []; const walk = (el) => { if (SKIP.has(el.nodeName) && el.nodeName !== 'svg') return;
      if (el.classList.contains('sm-w')) { out.push({ k: 'w', el, cost: vis(el) ? 1 : 0 }); return; }
      if (el !== root && el.classList.contains('sm-box')) out.push({ k: 'b', el, cost: vis(el) ? 0.5 : 0 });
      if (el.classList.contains('sm-media')) { out.push({ k: 'm', el, cost: vis(el) ? 2.5 : 0 }); if (el.nodeName === 'svg') return; }
      for (const c of el.children) walk(c); };
    walk(root); return out; }
  function markBoxes(root) { for (const el of [root, ...root.querySelectorAll('*')]) { if (el.closest('.sm-t') || SKIP.has(el.nodeName) || (el.closest('svg') && el.nodeName !== 'svg')) continue;
      if (/^(IMG|VIDEO|CANVAS|svg|PICTURE)$/.test(el.nodeName)) { if (el.nodeName !== 'PICTURE') el.classList.add('sm-media', 'sm-pend'); continue; }
      if (paints(el)) el.classList.add('sm-box', 'sm-pend'); } }
  function resolveAtom(a) { a.el.classList.remove('sm-pend'); if (!a.cost) return; if (a.k === 'w') a.el.classList.add('sm-tok'); else if (a.k === 'm') { a.el.classList.add('sm-dev'); if (a.el.nodeName === 'VIDEO') a.el.play?.().catch(() => {}); } else a.el.classList.add('sm-paint'); }
  // one block: think, then stream its atoms at a wandering rate, sometimes stalling; a block with its own duration (u.ms) streams evenly to finish on time
  async function renderUnit(u, layer) { u.el.classList.remove('sm-hide'); u.el.classList.add('sm-in'); u.active = true; u.progress = 0; u.y = pageY(u.el);
    const ov = document.createElement('div'); ov.className = 'sm-ov'; ov.innerHTML = `<b><i></i>${esc(u.label)}</b>`; layer.appendChild(ov); const place = () => { const r = u.el.getBoundingClientRect(); ov.style.top = `${r.top + scrollY}px`; ov.style.height = `${r.height}px`; }; place(); const ro = new ResizeObserver(place); ro.observe(u.el);
    const A = u.atoms; const cost = u.ms ? A.reduce((n, a) => n + a.cost, 0) : 0;
    await sleep(u.ms ? u.ms * 0.12 : rnd(240, 950) * u.pace); if (forwardedOut) { ro.disconnect(); ov.remove(); u.active = false; u.done = true; return; } if (u.el.classList.contains('sm-pend')) resolveAtom({ k: 'b', el: u.el, cost: 1 });
    let i = 0, budget = 0, t = performance.now(), rate = u.ms ? Math.max(cost, 1) / (u.ms * 0.88 / 1000) : rnd(38, 80) / u.pace;
    while (i < A.length) { await frame(); if (forwardedOut) break; const now = performance.now(); budget += ((now - t) / 1000) * rate; t = now; if (!u.ms) rate = clampN(rate * rnd(0.9, 1.12), 16 / u.pace, 170 / u.pace);
      if (!u.ms && Math.random() < 0.012) { await sleep(rnd(140, 520) * u.pace); if (forwardedOut) break; t = performance.now(); }
      while (i < A.length && (budget >= A[i].cost || !A[i].cost)) { const a = A[i++]; budget -= a.cost; resolveAtom(a); if (a.cost && (i % 4 === 0 || a.k !== 'w')) u.y = pageY(a.el); }
      u.progress = i / A.length; }
    ro.disconnect(); ov.style.opacity = '0'; setTimeout(() => ov.remove(), 320); u.active = false; u.done = true; u.progress = 1; }
  // the draft (an Edge Delivery page, kept hidden by the extension's veil until now) arrives as a wireframe and renders block by block
  function stepUi(prior) { const lines = prior.map((l) => ({ ...l, state: 'ok' })); const l4 = { title: RUN_STEPS[3], state: 'busy' }; lines.push(l4); stepList(lines);
    return { progress: (d) => { l4.detail = d; stepList(lines); }, done: (d) => { l4.state = 'ok'; l4.detail = d; stepList(lines); } }; }
  // loaded: EDS boilerplate marks sections (data-section-status), Milo marks blocks (data-block-status, the footer being one)
  async function pageReady() { const secReady = (s) => s.dataset.sectionStatus === 'loaded' || (s.dataset.status === 'decorated' && [...s.querySelectorAll('[data-block-status]')].every((b) => b.dataset.blockStatus === 'loaded'));
    const footReady = (f) => !f || f.dataset.blockStatus === 'loaded' || f.querySelector('[data-block-status="loaded"]');
    for (let k = 0; k < 80; k++) { const secs = [...document.querySelectorAll('main > .section')]; if (secs.length && secs.every(secReady) && footReady(document.querySelector('footer'))) break; await sleep(100); } }
  async function reveal(ui) {
    await pageReady(); if (forwardedOut) return; await frame(); if (forwardedOut) return; const sheet = new CSSStyleSheet(); sheet.replaceSync(WIRE); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    // a redesign in a design the site already has (keepChrome) keeps that design's nav and footer: they show as they are, only the page is written
    const units = [ui.keepChrome ? null : document.querySelector('header'), ...document.querySelectorAll('main > .section'), ui.keepChrome ? null : document.querySelector('footer')].filter((el) => el && el.offsetHeight > 20)
      .map((el) => ({ el, label: el.localName === 'header' ? 'Global nav' : el.localName === 'footer' ? 'Footer' : [...el.children].map((c) => (c.classList[0] || '').replace(/-wrapper$/, '')).filter((c) => c && !/^(default-content|section-metadata|section-background|content)$/.test(c)).join(' + ') || 'Text' }));
    // the first three blocks at the run's tempo, the rest three times faster
    // the header (the global nav) in 5 seconds
    units.forEach((u, k) => { u.pace = k < 3 ? PACE : PACE / 3; u.ms = u.el.localName === 'header' ? 5000 : 0; wrapWords(u.el); markBoxes(u.el); u.atoms = atomsOf(u.el); }); document.querySelectorAll('video').forEach((x) => x.pause());
    // a block is not on the page until its turn: placeholders for the whole page at once would look like a fake
    units.forEach((u) => u.el.classList.add('sm-hide'));
    let layer = null, follow = true, running = false; const stop = () => { follow = false; }; const clean = () => { running = false; removeEventListener('wheel', stop);
      document.querySelectorAll('.sm-t').forEach((t) => { const p = t.parentNode; t.replaceWith(document.createTextNode(t.textContent)); p?.normalize(); });
      const SM = ['sm-box', 'sm-media', 'sm-pend', 'sm-paint', 'sm-dev', 'sm-tok', 'sm-hide', 'sm-in']; document.querySelectorAll(SM.map((c) => `.${c}`).join(',')).forEach((el) => { el.classList.remove(...SM); if (!el.classList.length) el.removeAttribute('class'); });
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sheet); layer?.remove(); document.querySelectorAll('video[autoplay]').forEach((x) => x.play?.().catch(() => {})); };
    scrollToY(0); document.getElementById('sl-veil')?.remove(); ui.progress(`0 of ${units.length} blocks`); await sleep(450 * PACE); if (forwardedOut) { clean(); return; }
    layer = pageLayer(); running = true; addEventListener('wheel', stop, { passive: true });
    (function loop() { if (!running) return; requestAnimationFrame(loop); if (!follow || performance.now() - SY.remote < 800) return; const act = units.filter((u) => u.active); if (!act.length) return;
      const want = clampN(Math.min(...act.map((u) => u.y)) - innerHeight * 0.36, 0, document.documentElement.scrollHeight - innerHeight); const cur = scrollY; if (Math.abs(want - cur) >= 1) scrollToY(cur + (want - cur) * 0.07); })();
    const t0 = performance.now(); let n = 0; const active = new Set();
    for (const [k, u] of units.entries()) { if (forwardedOut) break; ui.unit?.(k, units.length, 'now'); const p = renderUnit(u, layer).then(() => { n++; if (!forwardedOut) { ui.unit?.(k, units.length, 'ok'); ui.progress(`${n} of ${units.length} blocks`); } }).finally(() => active.delete(p)); active.add(p);
      const th = rnd(0.3, 0.85); while (!forwardedOut && u.progress < th && !u.done) await sleep(40); while (!forwardedOut && active.size >= 2) await Promise.race(active); } // the next block starts before this one is finished
    await Promise.all(active); running = false; removeEventListener('wheel', stop); if (forwardedOut) { clean(); return; } ui.done(`${units.filter((u) => !/^(header|footer)$/.test(u.el.localName)).length} sections${ui.keepChrome ? '' : ', nav and footer'} · ${Math.round((performance.now() - t0) / 1000)} s`);
    // give the page back its own DOM, so selectors and patches see the draft as authored
    await sleep(1300); clean(); if (forwardedOut) return;
    const L = window.__lenis || window.lenis; if (L?.scrollTo) L.scrollTo(0, { duration: 1.6 }); else scrollTo({ top: 0, behavior: 'smooth' }); // land on the finished page
    await sleep(1500); }

  /* ---------- OpTel read + full-page redesign ----------
     OpTel reads any page from its real visits (pulled by the API with the domain's key), placed on this page's own layout
     (a hidden copy at the read device's width); the issues come back as OpTel threads pinned to their sections, coloured. */
  const COL = { red: '#ff4d4f', yellow: '#f5b301', green: '#2fb344', grey: '#8e8e93' };
  const pctOf = (x) => `${Math.round(x * 100)}%`;
  // the read follows the window: phone width (the site's 900 px breakpoint) reads phones, wider reads desktop (the visible width at scale 1)
  const devOf = () => { const v = vp(); return v.w * v.s < 900 ? 'mobile' : 'desktop'; }; const devName = (d) => (d === 'mobile' ? 'phones' : 'desktop');
  const RD = { read: null, reads: {}, dev: devOf(), busy: false, layers: new Map() };
  const DEV = { mobile: [390, 844], desktop: [1440, 900] };
  const reachAt = (y, curve = RD.read?.curve) => { const c = curve || []; if (!c.length) return null; if (y <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i += 1) if (c[i][0] >= y) { const [ay, ar] = c[i - 1]; const [by, br] = c[i]; return ar + ((br - ar) * (y - ay)) / (by - ay || 1); } return c[c.length - 1][1]; };
  const docTop = (el) => el.getBoundingClientRect().top + el.ownerDocument.defaultView.scrollY;
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const fileOf = (u) => { try { return decodeURIComponent(String(u || '').replace(/[?#].*$/, '').split('/').pop()); } catch { return ''; } };
  const bare = (p) => p.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const pathKey = (h) => { try { const u = new URL(h, location.href); return u.hash && bare(u.pathname) === bare(location.pathname) ? u.hash : bare(u.pathname); } catch { return String(h || ''); } };
  function sectionsIn(doc) { const main = doc.querySelector('main'); let secs = main ? [...main.querySelectorAll(':scope > .section')] : [];
    if (!secs.length) secs = main ? [...main.children] : [...doc.body.children].filter((e) => !e.matches('header,footer,script,style,noscript,[data-sl-frame],#stardust-host'));
    return secs.filter((s) => s.getBoundingClientRect().height > 30 && getComputedStyle(s).display !== 'none' && getComputedStyle(s).position !== 'fixed'); }
  const nthSel = (el) => { const parts = []; let e = el; while (e && e.parentElement && e.tagName !== 'BODY') { const i = [...e.parentElement.children].indexOf(e) + 1; parts.unshift(`${e.tagName.toLowerCase()}:nth-child(${i})`); if (e.tagName === 'MAIN') { parts[0] = 'main'; break; } e = e.parentElement; } if (e?.tagName === 'BODY') parts.unshift('body'); return parts.join(' > '); };
  // a section's selector that survives changes to the page: its id, or a class only it has among main's sections; its position only as a
  // last resort (a moved section would leave its comments pinned to whatever comes into its place)
  const stableSel = (el) => { const d = el.ownerDocument; if (el.id && d.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`;
    if (el.parentElement?.localName === 'main') for (const c of el.classList) { if (/^(section|container|is-|has-|anim-|sl-)/.test(c)) continue; const q = `main > .${CSS.escape(c)}`; if (d.querySelectorAll(q).length === 1) return q; }
    return nthSel(el); };
  function locateIn(doc, loc) {
    const root = doc.querySelector('main') || doc.body; if (!loc) return null;
    if (loc.block) return root.querySelector(`.${CSS.escape(loc.block)}`);
    if (loc.href) return [...root.querySelectorAll('a[href]')].find((a) => shown(a) && pathKey(a.getAttribute('href')) === pathKey(loc.href)) || null;
    if (loc.text) { const t = loc.text.replace(/\s+/g, ' ').trim(); const all = [...root.querySelectorAll('h1,h2,h3,h4,p,a,li,strong,em,span,div,label,button')].filter((e) => shown(e) && e.textContent.replace(/\s+/g, ' ').trim().startsWith(t));
      return all.find((e) => !all.some((o) => o !== e && e.contains(o))) || null; }
    return null;
  }
  // a hidden copy of this page (or of a redesign) at the read device's width, settled: lazy media loaded, banner away
  function frameFor(url, [w, h]) { if (forwardedOut) return Promise.reject(new Error(FORWARDED_ENDED)); return new Promise((resolve, reject) => { const f = document.createElement('iframe'); f.setAttribute('data-sl-frame', ''); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    // inside the viewport (lazy media in a frame only loads when the frame is on screen), invisible, behind the page
    f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;border:0;pointer-events:none;opacity:0;z-index:-2147483647`; const end = (fn, value, remove = false) => { clearTimeout(to); FRAME_WAITS.delete(cancel); f.onload = null; if (remove) f.remove(); fn(value); }; const cancel = () => end(reject, new Error(FORWARDED_ENDED), true); const to = setTimeout(() => end(reject, new Error('The page did not load in time.'), FORWARDED), 40000);
    if (FORWARDED) FRAME_WAITS.add(cancel); f.onload = () => end(resolve, f); f.src = url; document.documentElement.appendChild(f); }); }
  async function settle(f) { const d = f.contentDocument; const w = f.contentWindow; try { const st = d.createElement('style'); st.textContent = '.cookie-banner,[id^=onetrust]{display:none!important}'; d.head.appendChild(st); } catch {}
    await new Promise((r) => setTimeout(r, 1200)); if (forwardedOut) return; d.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
    for (let y = 0; y < d.documentElement.scrollHeight; y += 500) { w.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); if (forwardedOut) return; } w.scrollTo(0, 0);
    const t0 = performance.now(); while (performance.now() - t0 < 8000 && [...d.images].some((i) => !i.complete && i.getBoundingClientRect().height >= 0)) { await new Promise((r) => setTimeout(r, 200)); if (forwardedOut) return; } await new Promise((r) => setTimeout(r, 500)); }

  // the views placed on the layout: depth curve, and per section reach, image views, clicks, form
  // the site's memory knows the page by regions (the reading's selectors): each section carries its region, if any
  const regionIn = (el) => (RD.regions || []).find((r) => { try { return el.matches(r.selector) || el.querySelector(r.selector); } catch { return false; } })?.id || null;
  function placeVisits(doc, pack, viewport) {
    if (RD.source?.geometry?.[pack.device]) return placeReplacing(doc, pack, viewport);
    const D = pack.dict; const secs = sectionsIn(doc).map((el, i) => ({ el, n: i + 1, sel: stableSel(el), y: Math.round(docTop(el)), h: Math.round(el.getBoundingClientRect().height) }));
    const secOf = (el) => (el ? secs.find((s) => s.el.contains(el)) || null : null);
    // images by file name (a copy's re-hosted files carry their original names through aliases)
    const alias = RD.aliases || {}; const media = {}; doc.querySelectorAll('img, video, source').forEach((m) => { let k = fileOf(m.currentSrc || m.src || m.srcset || m.poster); k = alias[k] || k; if (k && !(k in media) && shown(m.closest('picture') || m)) media[k] = m.closest('picture') || m; });
    const q1 = (sel) => { try { return sel ? doc.querySelector(sel) : null; } catch { return null; } };
    // a recorded selector may carry the old site's wrappers (#aem-specific-data form#x): fall back to its tail
    const q = (sel) => { if (!sel) return null; const parts = String(sel).trim().split(/\s+/); for (let i = 0; i < parts.length; i += 1) { const el = q1(parts.slice(i).join(' ')); if (el && !(i === parts.length - 1 && /^[a-z]+$/i.test(parts[i]))) return el; } return null; };
    const links = [...doc.querySelectorAll('a[href]')].filter(shown);
    const linkFor = (target) => { if (!target) return null; const k = pathKey(target); return links.find((a) => pathKey(a.getAttribute('href')) === k) || null; };
    const W = pack.views.reduce((s, v) => s + v.w, 0) || 1;
    const depth = pack.views.map((v) => { let d = 0; for (const m of v.m) { const el = media[D[m]]; if (el) d = Math.max(d, docTop(el)); } for (const b of v.b) { const el = q(D[b]); if (el) d = Math.max(d, docTop(el)); } return { d, w: v.w }; });
    const observed = [...Object.values(media), ...[...new Set(pack.views.flatMap((v) => v.b))].map((b) => q(D[b])).filter(Boolean)];
    const ys = [...new Set(observed.map((el) => Math.floor(docTop(el))))].filter((y) => y > 0).sort((a, b) => a - b);
    const curve = [[0, 1], ...ys.map((y) => [y, +(depth.filter((x) => x.d >= y).reduce((s, x) => s + x.w, 0) / W).toFixed(3)])];
    for (let i = 1; i < curve.length; i += 1) curve[i][1] = Math.min(curve[i][1], curve[i - 1][1]);
    const sections = secs.map((s) => {
      const imgs = Object.entries(media).filter(([, el]) => s.el.contains(el)).map(([k]) => k); const ids = new Set(imgs.map((k) => D.indexOf(k)).filter((i) => i >= 0));
      const seenW = ids.size ? pack.views.filter((v) => v.m.some((m) => ids.has(m))).reduce((a, v) => a + v.w, 0) / W : null;
      const clicks = {}; let clickW = 0;
      for (const v of pack.views) { let hit = false; for (const [src, tgt, consent] of v.c) { if (consent) continue; const el = linkFor(D[tgt]) || q(D[src]); if (secOf(el) !== s) continue; hit = true; const label = (el.textContent || D[tgt] || '').replace(/\s+/g, ' ').trim().slice(0, 40) || '(no label)'; clicks[label] = (clicks[label] || 0) + 1; } if (hit) clickW += v.w; }
      const form = s.el.querySelector('form'); let f = null;
      if (form) { const fids = new Set(D.map((x, i) => [x, i]).filter(([x]) => { const el = q(x); return el && (el === form || form.contains(el) || el.contains(form)); }).map(([, i]) => i));
        const saw = pack.views.filter((v) => v.b.some((b) => fids.has(b))); f = { seen: +(saw.reduce((a, v) => a + v.w, 0) / W).toFixed(3), n: saw.length, submits: saw.filter((v) => v.f === 2).length }; }
      const heading = s.el.querySelector('h1,h2,h3')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) || '';
      const block = s.el.querySelector('div[data-block-name]')?.dataset.blockName || null;
      const ctas = [...s.el.querySelectorAll('a[href]')].filter(shown).slice(0, 6).map((a) => ({ text: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), href: pathKey(a.getAttribute('href')) })).filter((c) => c.text);
      return { n: s.n, sel: s.sel, y: s.y, h: s.h, region: regionIn(s.el), reach: +(reachAt(s.y, curve) ?? 1).toFixed(3), seen: seenW == null ? null : +seenW.toFixed(3), heading, block, text: s.el.textContent.replace(/\s+/g, ' ').trim().slice(0, 300),
        clicks: clickW ? { share: +(clickW / W).toFixed(3), top: Object.entries(clicks).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, n]) => ({ label, n })) } : null, form: f, ctas };
    });
    return { curve, sections, viewport, height: doc.documentElement.scrollHeight };
  }
  // a design that replaces a live page (RD.source): the visits were recorded on today's page, so how deep each one went is
  // read there (where each recorded block and image sits on it, measured) and laid on this design by position; a section that plays a part
  // of today's page (roles) gets that part's numbers: who saw it there, where it sat, its clicks. Others are new; below today's length, unmeasured.
  function placeReplacing(doc, pack, viewport) {
    const D = pack.dict; const G = RD.source.geometry[pack.device]; const roles = (RD.source.roles || []).map((r) => ({ ...r, res: r.from.map((x) => new RegExp(x)) }));
    const plays = (r, src) => r.res.some((re) => re.test(src || ''));
    const W = pack.views.reduce((a, v) => a + v.w, 0) || 1; const at = (k) => G.blocks[D[k]] ?? null; const atM = (k) => G.media[D[k]] ?? null;
    const depth = pack.views.map((v) => ({ d: Math.max(0, ...v.b.map(at).filter((y) => y != null), ...v.m.map(atM).filter((y) => y != null)), w: v.w }));
    const ys = [...new Set(pack.views.flatMap((v) => [...v.b.map(at), ...v.m.map(atM)]).filter((y) => y != null && y > 0))].sort((a, b) => a - b);
    const curve = [[0, 1], ...ys.map((y) => [y, +(depth.filter((x) => x.d >= y).reduce((a, x) => a + x.w, 0) / W).toFixed(3)])];
    for (let i = 1; i < curve.length; i += 1) curve[i][1] = Math.min(curve[i][1], curve[i - 1][1]);
    const sections = sectionsIn(doc).map((el, i) => { const y = Math.round(docTop(el)); const role = roles.find((r) => { try { return el.matches(r.selector) || el.querySelector(r.selector); } catch { return false; } });
      let today = null; let clicks = null;
      if (role) { const ids = new Set(D.map((x, k) => (plays(role, x) ? k : -1)).filter((k) => k >= 0));
        const tops = Object.entries(G.blocks).filter(([k]) => plays(role, k)).map(([, v]) => v);
        today = { what: role.today, seen: +(pack.views.filter((v) => v.b.some((b) => ids.has(b))).reduce((a, v) => a + v.w, 0) / W).toFixed(3), y: tops.length ? Math.min(...tops) : null };
        const by = {}; let cw = 0;
        for (const v of pack.views) { const hits = v.c.filter(([src, , consent]) => !consent && ids.has(src)); if (!hits.length) continue; cw += v.w;
          for (const [src, tgt] of hits) { const label = (D[tgt] || D[src].split(/\s+/).pop()).slice(0, 40); by[label] = (by[label] || 0) + 1; } }
        if (cw) clicks = { share: +(cw / W).toFixed(3), top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, n]) => ({ label, n })) }; }
      const ctas = [...el.querySelectorAll('a[href],button')].filter(shown).slice(0, 6).map((a) => ({ text: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), href: a.getAttribute('href') || '' })).filter((c) => c.text);
      return { n: i + 1, sel: stableSel(el), y, h: Math.round(el.getBoundingClientRect().height), region: regionIn(el), reach: y > G.height ? null : +(reachAt(y, curve) ?? 1).toFixed(3), seen: null,
        heading: el.querySelector('h1,h2,h3')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) || '', block: null, text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 300), today, novel: !role, clicks, form: null, ctas }; });
    return { curve, sections, viewport, height: doc.documentElement.scrollHeight };
  }

  /* the tints: a quiet layer in a document — 5 px edge + soft wash per section that has an OpTel issue, one figure */
  const LAYER_CSS = `:host{all:initial}.b{position:absolute;left:0;right:0;pointer-events:none;box-sizing:border-box;transition:background-color .4s}.b::before{content:"";position:absolute;inset:0;background:var(--c);opacity:.07}.b::after{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--c)}
    .fig{position:absolute;left:12px;top:8px;font:700 11px/1 -apple-system,BlinkMacSystemFont,sans-serif;color:#fff;background:var(--c);border-radius:999px;padding:4px 7px;box-shadow:0 2px 6px rgba(0,0,0,.2)}.fig i{font-style:normal;font-weight:500;opacity:.85;margin-left:3px}`;
  function tint(doc, items) {
    let host = RD.layers.get(doc); if (!host || !host.isConnected) { host = doc.createElement('div'); host.setAttribute('data-sl-tint', ''); host.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:0;z-index:2147482000;pointer-events:none';
      const sr = host.attachShadow({ mode: 'open' }); sr.innerHTML = `<style>${LAYER_CSS}</style><div class="l"></div>`; doc.body.appendChild(host); RD.layers.set(doc, host); }
    const y0 = doc.defaultView.scrollY;
    // a section that starts under a fixed bar (a floating nav, say) shows its figure below the bar
    const bar = Math.max(0, ...[...doc.body.children].filter((e) => !e.matches('[data-sl-tint],#stardust-host') && getComputedStyle(e).position === 'fixed').map((e) => e.getBoundingClientRect()).filter((r) => r.top <= 0 && r.height < 160 && r.width > 300).map((r) => r.bottom));
    host.shadowRoot.querySelector('.l').innerHTML = items.map((it) => { const el = it.el; if (!el || !el.isConnected) return ''; const r = el.getBoundingClientRect(); const top = r.top + y0;
      return `<div class="b" style="--c:${COL[it.status] || COL.grey};top:${top}px;height:${r.height}px">${it.figure ? `<span class="fig"${top < bar ? ` style="top:${bar - top + 8}px"` : ''}>${esc(it.figure)}${it.projected ? '<i>proj.</i>' : ''}</span>` : ''}</div>`; }).join('');
  }
  const untint = (doc) => { RD.layers.get(doc)?.remove(); RD.layers.delete(doc); };
  const issueThreads = () => S.threads.filter((t) => t.kind === 'issue' && (t.device || 'mobile') === RD.dev);
  const RANK = { red: 3, yellow: 2, green: 1, grey: 0 };
  function paintPage() { if (!S.comments) return untint(document); const proj = RD.mode === 'redesign'; const by = new Map();
    for (const t of issueThreads()) { if (t.resolved || t.status === 'grey') continue; let it;
      if (proj) { const el = t.probe && locateIn(document, t.probe.locate); const s = t.projected; if (!el || !s) continue; it = { el: sectionOf(el), status: s.status, figure: s.value != null && t.probe.kind !== 'fold' ? pctOf(s.value) : '', projected: true }; }
      else it = { el: t.selector ? document.querySelector(t.selector) : null, status: t.status, figure: t.value != null ? pctOf(t.value) : '' };
      if (!it.el) continue; const cur = by.get(it.el); if (!cur || RANK[it.status] > RANK[cur.status]) by.set(it.el, it); }
    tint(document, [...by.values()]); }

  // the OpTel read, from the toolbar
  function readCard(lines, acts = '') { startCard(`<div class="optel-read" data-kind="optel"><div class="hd2">${BARS}<b>Real Usage Data</b><span class="dev">${devName(RD.dev)}</span></div><ul>${lines.map((l) => `<li class="${l.cls || ''}">${l.html || esc(l.text)}</li>`).join('')}</ul>${acts}</div>`); }
  async function optelRun(force) {
    if (forwardedOut || RD.busy) return; RD.busy = true; const lines = []; const put = (text, cls) => { lines.push({ text, cls }); readCard(lines); }; const last = (text, cls) => { lines[lines.length - 1] = { text, cls }; readCard(lines); };
    try {
      let src = await api('optel/source', {}); if (forwardedOut) { RD.busy = false; return; } if (src.error) throw new Error(src.error); RD.canRedesign = !!src.redesign; RD.canCode = !!src.code; RD.aliases = src.aliases || null; RD.source = src.source || null; RD.regions = src.regions || null;
      if (!src.hasKey) { const ok = await askKey(src.domain); if (forwardedOut) { RD.busy = false; return; } if (!ok) { RD.busy = false; return startCard(''); } src = await api('optel/source', {}); if (forwardedOut) { RD.busy = false; return; } }
      const dev = RD.dev; put(`Reading ${src.domain}: the real visits to this page on ${devName(dev)}`, 'now');
      let pack = null; let fail = null;
      await stream('optel/read', { force: !!force }, (ev) => {
        if (ev.type === 'progress') last(ev.unit === 'hour' ? `Reading ${src.domain} hour by hour: day ${ev.days}, ${ev.done} of ${ev.total} hours${ev.views ? `, ${ev.views.toLocaleString('en-US')} views so far` : ''}` : `Pulling ${ev.days} days of visits: ${ev.done} of ${ev.total} days`, 'now');
        else if (ev.type === 'widen') put(`Only ${ev.views} views in 30 days: widening to 90`, 'now');
        else if (ev.type === 'cached') put('Using the visits pulled in the last hours', '');
        else if (ev.type === 'pack') pack = ev.pack;
        else if (ev.type === 'error') fail = ev.message === 'nokey' ? 'No domain key for this site.' : ev.message; }); if (forwardedOut) { RD.busy = false; return; }
      if (fail) throw new Error(fail); if (!pack?.byDevice) throw new Error('No visits came back.');
      const all = pack; pack = { ...all.byDevice[dev], domain: all.domain, path: all.path, days: all.days }; const other = all.byDevice[dev === 'mobile' ? 'desktop' : 'mobile'];
      lines.forEach((l) => { l.cls = 'done'; });
      if (!all.total) throw new Error(`No recorded visits to this page in ${all.days} days.`);
      // too few views on this device to read it: say so, and where the visitors are
      if (pack.bundles < 40) { RD.reads[dev] = { thin: true, n: pack.bundles, share: pack.deviceShare, otherShare: other?.deviceShare || 0 }; RD.read = null; render(); paintPage(); RD.busy = false; return thinCard(dev); }
      put(`${pack.estViews.toLocaleString('en-US')} views on ${devName(dev)} in ${pack.days} days, ${pctOf(pack.deviceShare)} of all visits`, 'done');
      if (pack.channels[0]) put(`${pctOf(pack.channels[0].share)} came from ${pack.channels[0].key.replace(/:/g, ' ')}`, 'done');
      put(`Placing the visits on this page, as ${dev === 'mobile' ? 'a phone' : 'a desktop screen'} shows it`, 'now');
      const dims = DEV[pack.device] || DEV.desktop; const f = await frameFor(copyUrl(pageUrl()), dims); if (forwardedOut) { f.remove(); RD.busy = false; return; } await settle(f); if (forwardedOut) { f.remove(); RD.busy = false; return; } const placed = placeVisits(f.contentDocument, pack, dims[1]); f.remove(); RD.placed = placed;
      const half = Math.max(2, Math.ceil((placed.curve.find(([, r]) => r < 0.5)?.[0] || placed.height) / dims[1]));
      last(`Placed on ${placed.sections.length} sections. Half the visitors are gone by screen ${half}`, 'done');
      put('Reading the real usage data', 'now'); let thought = '';
      const source = RD.source?.geometry?.[pack.device] ? { url: RD.source.page, height: RD.source.geometry[pack.device].height, dropped: RD.source.dropped || [] } : undefined;
      const input = { dims, facts: { title: document.title, path: pack.path, domain: pack.domain, days: pack.days, device: pack.device, deviceShare: pack.deviceShare, estViews: pack.estViews, bundles: pack.bundles, channels: pack.channels, bounce: pack.bounce, consentShown: pack.consentShown, cwv: pack.cwv, source }, sections: placed.sections, curve: placed.curve, viewport: dims[1] };
      let result = null;
      await stream('optel/issues', { input }, (ev) => {
        if (ev.type === 'thinking') { thought += ev.text; const s = thought.split(/\n\s*\n/).filter(Boolean).pop() || ''; const first = (s.trim().split(/(?<=[.!?])\s+/)[0] || '').split(/\s+/).slice(0, 22).join(' '); last(first || 'Reading the real usage data', 'now think'); }
        else if (ev.type === 'result') result = ev; else if (ev.type === 'error') fail = ev.message; }); if (forwardedOut) { RD.busy = false; return; }
      if (fail) throw new Error(fail); if (!result) throw new Error('The real usage data did not come back.');
      RD.read = RD.reads[dev] = { facts: input.facts, curve: placed.curve, sections: placed.sections, dims }; RD.mode = 'original'; RD.started = true;
      S.threads = [...S.threads.filter((t) => !(t.kind === 'issue' && (t.device || 'mobile') === dev)), ...result.threads.filter((t) => t.kind === 'issue' && (t.device || 'mobile') === dev)];
      const cnt = (st) => issueThreads().filter((t) => t.status === st).length;
      RD.read.summary = result.summary || ''; RD.read.at = new Date().toISOString();
      last(result.summary || 'Read.', 'done');
      readCard(lines, `<p class="tally">${['red', 'yellow', 'green'].map((c) => `<i style="background:${COL[c]}"></i>${cnt(c)}`).join('')}<span>${cnt('red') + cnt('yellow')} to fix, ${cnt('green')} working</span></p>`);
      setCm('comments', true);
    } catch (e) { lines.forEach((l) => { if (l.cls === 'now') l.cls = 'done'; }); readCard([...lines, { text: e.message || String(e), cls: 'err' }], '<div class="acts"><button data-again>Try again</button></div>'); $('.startwrap [data-again]').onclick = () => optelRun(force); }
    RD.busy = false;
  }
  // the read behind the issues on screen, kept by the API with them; a new read only when asked for
  async function lastRead(dev = RD.dev) { if (RD.reads[dev]) return RD.reads[dev]; try { const r = await api('optel/last', { device: dev }); if (forwardedOut) return null; if (r.read?.curve) { RD.reads[dev] = { facts: r.read.facts, curve: r.read.curve, sections: r.read.sections, dims: r.read.dims || DEV[dev], summary: r.read.summary || '', at: r.read.at || null }; if (dev === RD.dev) RD.read = RD.reads[dev]; return RD.reads[dev]; } } catch {} return null; }
  // OpTel on the toolbar: the analysis and its status. Not read yet → read; read → what was read, the tally, Read again
  async function optelStatus() { closeMenu(); if (RD.keyCancel) return RD.keyCancel(); if (RD.busy) return;
    if ($('.startwrap [data-kind="optel"]')) return startCard('');
    const dev = RD.dev; if (RD.reads[dev]?.thin) return thinCard(dev);
    const r = RD.reads[dev] || (issueThreads().length ? await lastRead(dev) : null); if (!r?.facts) return unreadCard();
    const f = r.facts; const cnt = (st) => issueThreads().filter((t) => t.status === st && !t.resolved).length;
    readCard([{ text: `Read ${r.at ? ago(r.at).toLowerCase() : 'earlier'} from ${f.domain}, on ${devName(dev)}`, cls: 'done' },
      { text: `${(f.estViews || 0).toLocaleString('en-US')} views on ${devName(dev)} in ${f.days} days, ${pctOf(f.deviceShare || 0)} of all visits`, cls: 'done' },
      ...(f.channels?.[0] ? [{ text: `${pctOf(f.channels[0].share)} came from ${f.channels[0].key.replace(/:/g, ' ')}`, cls: 'done' }] : []),
      ...(r.summary ? [{ text: r.summary, cls: 'done' }] : [])],
      `<p class="tally">${['red', 'yellow', 'green'].map((c) => `<i style="background:${COL[c]}"></i>${cnt(c)}`).join('')}<span>${cnt('red') + cnt('yellow')} to fix, ${cnt('green')} working</span></p><div class="acts"><button class="sec" data-again title="Pulls the visits again and replaces Real Usage Data's comments on ${devName(dev)}">Read again</button></div>`);
    $('.startwrap [data-again]').onclick = () => optelRun(true); }
  // not read yet: the card offers the read (a prepared page with no comments yet reads what the site knows)
  function unreadCard() { readCard([], '<div class="acts"><button data-optel>Analyse this page</button></div>');
    $('.startwrap [data-optel]').onclick = () => (S.page && !S.page.generic && S.page.optel?.prepared && !S.threads.length ? analyse() : optelRun()); }
  function thinCard(dev) { const r = RD.reads[dev]; const otherDev = dev === 'mobile' ? 'desktop' : 'mobile';
    readCard([{ text: `${r.n} ${devName(dev)} views in this period: too few to read.`, cls: 'err' }, { text: `${pctOf(r.otherShare)} of visitors use ${devName(otherDev)}. View the page at ${otherDev === 'mobile' ? 'phone' : 'desktop'} width.`, cls: 'done' }]); }
  // the window crossed the breakpoint: show that device's read (reading it the first time)
  function onDevice() { const d = devOf(); if (d === RD.dev || isDirect()) return; RD.dev = d; RD.read = RD.reads[d] && !RD.reads[d].thin ? RD.reads[d] : null; S.open = null; S.exp.clear();
    render(); paintPage();
    if (RD.reads[d]?.thin) return thinCard(d);
    if (issueThreads().length) { lastRead(d); if (!RD.busy) startCard(''); return; }
    if (RD.started && !RD.busy) return optelRun();
    if (!RD.busy) startCard(''); }
  function askKey(domain) { return new Promise((resolve) => {
    startCard(`<div class="optel-read" data-kind="optel"><div class="hd2">${BARS}<b>Real Usage Data</b></div><p>Read this page with its real visits. It needs the site's domain key, once.</p>
      <label class="fld">Data from<input data-d value="${esc(domain)}"></label><label class="fld">Domain key<input data-k type="password" autocomplete="off" placeholder="from the site's usage data link"></label><p class="err hidden"></p>
      <div class="acts"><button data-go>Read</button></div></div>`);
    const w = $('.startwrap'); const d = w.querySelector('[data-d]'); const k = w.querySelector('[data-k]'); const er = w.querySelector('.err'); for (const i of [d, k]) i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); };
    const go = async () => { er.classList.add('hidden'); const r = await api('optel/key', { domain: d.value.trim(), key: k.value.trim() }); if (forwardedOut) return resolve(false); if (r.error) { er.textContent = r.error; er.classList.remove('hidden'); return; } RD.keyCancel = null; resolve(true); };
    w.querySelector('[data-go]').onclick = go; RD.keyCancel = () => { RD.keyCancel = null; resolve(false); }; setTimeout(() => k.focus(), 50); }); }
  const OPTEL_CSS = `.optel-read{min-width:280px;max-width:320px}.optel-read .hd2{display:flex;gap:7px;align-items:center;margin-bottom:8px}.optel-read ul{list-style:none;margin:0;padding:0}.optel-read li{padding:3px 0 3px 18px;position:relative;color:var(--sl-muted)}
    .optel-read li::before{content:"";position:absolute;left:2px;top:8px;width:7px;height:7px;border-radius:50%;background:var(--sl-muted);opacity:.5}.optel-read li.done{color:var(--sl-fg)}.optel-read li.done::before{content:"✓";background:none;opacity:1;color:#2fb344;top:2px;left:1px;width:auto;height:auto;font-size:12px}
    .optel-read li.now{color:var(--sl-fg)}.optel-read li.now::before{background:#ffd98a;opacity:1;animation:pulse 1s ease-in-out infinite}.optel-read li.think{font-style:italic;color:var(--sl-muted)}.optel-read li.err{color:#ff6b6b}.optel-read li.err::before{background:#ff6b6b;opacity:1}
    .optel-read .tally{display:flex;gap:6px;align-items:center;margin:8px 0}.optel-read .tally i{width:9px;height:9px;border-radius:50%;display:inline-block;margin-left:4px}.optel-read .tally span{margin-left:6px;color:var(--sl-muted)}
    .optel-read .fld{display:block;margin:6px 0;font-size:11px;color:var(--sl-muted)}.optel-read .fld input{all:unset;box-sizing:border-box;display:block;width:100%;margin-top:3px;padding:7px 9px;border-radius:7px;background:var(--sl-hover);color:var(--sl-fg);font-size:12.5px}.optel-read .err{color:#ff6b6b;margin:4px 0}
    @keyframes pulse{50%{opacity:.35}}
    .optel-read .fx{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:10px;align-items:center;width:calc(100% + 12px);padding:6px;margin:0 -6px;border-radius:8px}.optel-read .fx:hover{background:var(--sl-hover)}.optel-read .fx .ft{flex:1;min-width:0}.optel-read .fx .issue{display:flex;gap:6px;align-items:center;margin:0 0 2px}.optel-read .fx .issue i{width:8px;height:8px;border-radius:50%;flex:none}.optel-read .fx .issue b{font-size:12.5px}.optel-read .fx .ft>span:last-child{display:block}.optel-read .fx .default{color:var(--sl-muted)}.optel-read .acts button[disabled]{opacity:.4;cursor:default}.optel-read .fx[disabled]{cursor:default}.optel-read .fx[disabled]:hover{background:none}.optel-read .fx .ok{color:#2fb344;font-weight:600;width:28px;text-align:center}.optel-read .fx.code{margin-top:6px;border-top:1px solid var(--sl-bar-line);border-radius:0 0 8px 8px;padding-top:10px}
    .optel-read.prog .fx{cursor:default}.optel-read.prog .fx:hover{background:none}.optel-read.prog .fx.skip .ft{opacity:.55}.optel-read .clock{margin-left:auto;font:600 12px/1 -apple-system,sans-serif;font-variant-numeric:tabular-nums;color:var(--sl-accent)}.optel-read.prog .st{color:var(--sl-muted);margin:0 0 6px}.optel-read.prog .note{color:var(--sl-accent);margin:6px 0 0}.optel-read.prog .note:empty{display:none}.optel-read.prog .acts:empty{display:none} .start .prog .acts{margin-top:12px}
    .optel-read .fx .ps{width:28px;flex:none;display:flex;justify-content:center}.optel-read .fx .ps::before{content:"";width:8px;height:8px;border-radius:50%;border:1.5px solid var(--sl-muted)}.optel-read .fx.writing .ps::before{border-color:#ffd98a;border-top-color:transparent;animation:spin .8s linear infinite}.optel-read .fx.done .ps::before{content:"✓";border:0;width:auto;height:auto;color:#2fb344;font-weight:600}.optel-read .fx.skip .ps::before{border-style:dashed}
    .card .hd .fold{all:unset;cursor:pointer;color:var(--sl-muted);display:inline-flex;padding:3px;border-radius:5px;transition:transform .2s;transform:rotate(180deg)}.card.min .hd .fold{transform:none}
    .card.min>:not(.hd){display:none}.card.min>.cf{display:flex}.card.min .hd{border-bottom:0}.card.min .hd{cursor:pointer}
    .bar .op.on svg,.bar .op.on svg *,.bar .rdz:not(.top).on svg,.bar .rdz:not(.top).on svg *{fill:var(--sl-bar-on-fg)}
    .card .issue{display:flex;gap:6px;align-items:center;margin:2px 0 6px}.card .issue .dev,.optel-read .dev{margin-left:auto;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--sl-muted)}.card .issue i{width:8px;height:8px;border-radius:50%}.card .issue b{font-size:12.5px}`;
  /* ---------- the redesign, in place: Stardust rewrites the page for the issues kept; OpTel scores it as projected ---------- */
  const sectionOf = (el) => el?.closest('main > .section, main > div') || null;
  // the score of an issue on a document: projected for a redesign (same probes, this page's own curve)
  function project(doc, t) {
    const p = t.probe; if (!p) return null; const el = locateIn(doc, p.locate); if (!el) return { status: 'grey', value: null, missing: true };
    const y = docTop(el); const r = reachAt(y); const vh = RD.read?.dims?.[1] || 844;
    if (p.kind === 'reach') return { status: r < p.red ? 'red' : r < p.yellow ? 'yellow' : 'green', value: r };
    if (p.kind === 'fold') return { status: y + el.getBoundingClientRect().height <= vh - 120 ? 'green' : y < vh ? 'yellow' : 'red', value: r };
    if (p.kind === 'after') { const below = locateIn(doc, p.below); return { status: below && y > docTop(below) ? 'green' : t.status === 'red' ? 'red' : 'yellow', value: r }; }
    return { status: r >= (t.value ?? 0) * 0.8 ? 'green' : 'yellow', value: r };
  }
  const projLine = (t, s) => { const p = t.probe || {}; if (!s || s.missing) return 'Not found in the redesign.';
    if (p.kind === 'fold') return s.status === 'green' ? 'Projected: the ask now sits inside the first screen.' : 'Projected: the ask is still at the fold.';
    if (p.kind === 'after') return s.status === 'green' ? `Projected: now out of the way, after the ${p.below?.block ? 'form' : 'next ask'}.` : 'Projected: still in the way.';
    return `Projected ${pctOf(s.value || 0)} get here, was ${pctOf(t.value || 0)}.`; };

  const openIssues = () => issueThreads().filter((t) => !t.resolved && (t.status === 'red' || t.status === 'yellow'));
  // Fix the page, from OpTel's menu: one row per comment with something to fix (OpTel's issues, the designer's own comments). Done
  // rows are kept changes (the redesign keeps them); to do rows carry the fix their comment settled on, or OpTel's suggestion that
  // Stardust makes its own in the run; a switch leaves one out. A row that needs block code waits for the code switch, which the
  // site offers when its repo takes a version (the choice is kept per page).
  const codeKey = () => `sl:fixcode:${S.page?.id || ''}`;
  async function fixesCard() { closeMenu(); $('.runwrap').replaceChildren();
    if (RD.run && !RD.run.done && RD.run.rows) return progressCard(RD.run);
    if (!RD.read) await lastRead(); if (forwardedOut) return;
    if (!RD.read) return toast('Read the page\'s real usage data first.', 3000);
    const head = `<div class="optel-read fixes" data-kind="optel"><div class="hd2">${BARS}<b>Fix the page</b><span class="dev">${devName(RD.dev)}</span></div>`;
    startCard(`${head}<p><span class="dots"><i></i><i></i><i></i></span> Reading the comments…</p></div>`);
    const r = await api('fix/list', {}); if (forwardedOut || !$('.startwrap .fixes')) return;
    const byId = new Map(S.threads.map((t) => [t.id, t])); const rows = (r.fixes || []).map((f) => ({ ...f, t: byId.get(f.threadId) })).filter((f) => f.t);
    if (!rows.length) { startCard(''); return toast('Nothing to fix.', 3000); }
    const order = [...rows.filter((f) => f.state === 'todo' && !f.code), ...rows.filter((f) => f.state === 'todo' && f.code), ...rows.filter((f) => f.state === 'done')];
    let code = !!RD.canCode && localStorage.getItem(codeKey()) === '1';
    const on = (f) => f.state === 'todo' && f.t.fix !== false && (!f.code || code);
    const row = (f, i) => { const done = f.state === 'done', off = f.code && !code; const sub = done ? `Done: ${f.text}` : off ? `Needs block code: ${f.text}` : f.text || 'Stardust decides';
      return `<button class="fx${done ? ' done' : ''}" data-i="${i}"${done || off ? ' disabled' : ''}><span class="ft"><span class="issue"><i style="background:${f.kind === 'issue' ? COL[f.status] : 'var(--sl-accent)'}"></i><b>${esc(f.title)}</b></span><span class="${f.from === 'optel' || off ? 'default' : ''}">${esc(sub)}</span></span>${done ? '<span class="ok">✓</span>' : `<span class="tgl${on(f) ? ' on' : ''}"><i></i></span>`}</button>`; };
    const draw = () => { startCard(`${head}${order.map(row).join('')}${RD.canCode ? `<button class="fx code"><span class="ft"><b>Change block code</b><span class="default">a variant for this page; other pages unchanged</span></span><span class="tgl${code ? ' on' : ''}"><i></i></span></button>` : ''}<div class="acts"><button data-go>Fix the page</button></div></div>`);
      const w = $('.startwrap'); const go = w.querySelector('[data-go]'); go.disabled = !order.some(on);
      w.querySelectorAll('.fx[data-i]:not([disabled])').forEach((b) => { b.onclick = () => { const t = order[b.dataset.i].t; t.fix = t.fix === false; draw(); render(); api('thread/fix', { threadId: t.id, fix: t.fix }).then((x) => { if (x.error) toast(x.error); }); }; });
      const c = w.querySelector('.fx.code'); if (c) c.onclick = () => { code = !code; localStorage.setItem(codeKey(), code ? '1' : '0'); draw(); };
      go.onclick = () => fixPageRun(order, code); };
    draw(); }
  // once the designer confirms, the same card shows the work: the rows chosen, each lit as the section that fixes it is written
  const clockOf = (run) => `${((run.done ? run.ms || 0 : performance.now() - run.t0) / 1000).toFixed(1)} s`;
  function progressCard(run) { startCard(`<div class="optel-read fixes prog" data-kind="optel"><div class="hd2">${BARS}<b>${esc(run.name)}</b><span class="clock">${clockOf(run)}</span></div><p class="st"></p><div class="rows"></div><p class="note"></p><div class="acts"></div></div>`); if (PH() && !run.done) $('.startwrap .start')?.classList.add('min'); paintRun(run); }
  const rowState = (run, key) => { const ls = run.lines.filter((l) => l.ids.includes(key)); if (!ls.length) return run.done ? 'skip' : 'wait';
    const s = ls.map((l) => run.sec[l.id]); return s.every((x) => x === 'done') ? 'done' : s.some(Boolean) && !run.done ? 'writing' : 'wait'; };
  function paintRun(run) { const c = $('.startwrap .fixes.prog'); if (!c || RD.run !== run) return;
    c.querySelector('.st').textContent = run.status; c.querySelector('.note').textContent = run.note || '';
    c.querySelector('.rows').innerHTML = run.rows.map((f) => { const s = rowState(run, f.key);
      return `<div class="fx ${s}"><span class="ft"><span class="issue"><i style="background:${f.color}"></i><b>${esc(f.title)}</b></span><span class="default">${esc(s === 'skip' ? 'Not in the plan' : f.text || 'Stardust decides')}</span></span><span class="ps"></span></div>`; }).join('');
    const a = c.querySelector('.acts'); if (!run.done) return a.replaceChildren();
    if (PH() && !run._shown) { run._shown = true; c.closest('.start')?.classList.remove('min'); }
    a.innerHTML = run.fail ? '<button data-again>Try again</button>' : `<button data-o class="sec">Original</button><button data-r>${esc(run.name)}</button><button data-again class="sec">Redesign again</button>`;
    a.querySelector('[data-again]').onclick = () => fixesCard();
    if (!run.fail) { a.querySelector('[data-o]').onclick = () => applyView(null); a.querySelector('[data-r]').onclick = () => applyView(S.viewId || run.viewId); } }
  // a change by selector lands on the elements there when it is applied: after the page's sections are rebuilt (a redesign shown),
  // the kept changes that edit elements are applied again, on the elements now there (CSS changes hold by themselves). A change that
  // moves or adds whole sections is not: the redesign's order already places them
  const sectionLevel = (o) => [o.target, o.parent].some((sel) => { try { const el = sel && document.querySelector(sel); return !!el && (el.matches('main > .section') || el.localName === 'main'); } catch { return false; } });
  const reapplyEdits = () => { for (const x of workingPatches()) { const edits = x.ops.filter((o) => !['style', 'script'].includes(o.op)); if (edits.length && !edits.some(sectionLevel)) { removePatch(x.id); applyPatch(x); } } };

  function runCard(run) { const w = $('.runwrap'); w.innerHTML = `<div class="runcard${localStorage.getItem('sl:runmin') === '1' || PH() ? ' min' : ''}"><div class="rh">${MARK(16)}<b>${esc(run.name)}</b><span class="clock">0.0 s</span><span class="state"></span><button class="fold" title="Collapse to see the page">${I.chev}</button><button class="x" title="Hide">×</button></div><div class="st">Stardust is reading what Real Usage Data found</div><div class="acts"></div><ul class="read"></ul><ul class="think"></ul><ol class="plan"></ol><p class="note"></p></div>`;
    const c = w.querySelector('.runcard'); RD.runCard = c; stackRO.observe(c); if (PH() && S.open) { S.exp.delete(S.open); S.open = null; dropDrafts(); render(); } c.querySelector('.x').onclick = (e) => { e.stopPropagation(); w.replaceChildren(); };
    // collapse to the header bar (name, clock, state) to watch the page change; the choice is remembered
    const fold = () => { const m = c.classList.toggle('min'); localStorage.setItem('sl:runmin', m ? '1' : '0'); c.querySelector('.fold').title = m ? 'Show the details' : 'Collapse to see the page'; };
    c.querySelector('.fold').onclick = (e) => { e.stopPropagation(); if (unfocus()) return; fold(); }; c.querySelector('.rh').onclick = () => { if (unfocus()) return; if (c.classList.contains('min')) fold(); };
    return c; }
  const runState = (card, st) => { const el = card.querySelector('.state'); el.className = `state ${st}`; el.title = st === 'ok' ? 'Done' : 'Stopped'; el.textContent = st === 'ok' ? '✓' : '!'; };

  // a section's number in the page's document (the site stamps it as data-sl-doc), which the redesign keeps sections by
  const docN = (sel) => { try { return Number(document.querySelector(sel)?.closest('[data-sl-doc]')?.dataset.slDoc) || null; } catch { return null; } };
  async function fixPageRun(fixes = [], code = false) {
    if (RD.run && !RD.run.done) return toast('A redesign is already running.', 2500);
    let site = null; try { site = await window.slRedesign?.(); } catch {} if (forwardedOut) return; if (!site?.inPlace) return toast('This site cannot show a redesign in place yet.', 4000);
    const ip = site.inPlace; RD.site = ip;
    const short = (t) => (t.sourceId || '').split(':')[1] || t.id;
    const fx = new Map(fixes.map((f) => [f.t.id, f])); const chosen = (f) => f.state === 'todo' && f.t.fix !== false && !f.t.resolved && (!f.code || code);
    let nc = 0; const cid = new Map(); const comments = fixes.filter((f) => f.kind === 'comment' && f.state === 'todo').map((f) => ({ id: (cid.set(f.t.id, `c${++nc}`), `c${nc}`), threadId: f.t.id, kind: 'comment', status: 'comment', title: f.title, fixText: f.text, decided: true, fix: chosen(f) }));
    const issues = issueThreads().map((t) => ({ id: short(t), kind: 'issue', state: fx.get(t.id)?.state || null, status: t.status, title: t.title, text: t.entries[0]?.text || '', fixText: fx.get(t.id)?.text ?? (t.fixText || ''), decided: fx.get(t.id)?.from === 'comments', fix: fx.has(t.id) ? chosen(fx.get(t.id)) : !!t.fix && !t.resolved, section: docN(t.selector) || RD.read.sections.find((s) => s.sel === t.selector)?.n || null }));
    const read = { facts: RD.read.facts, curve: RD.read.curve, sections: RD.read.sections.map(({ n, y, reach, heading, text, clicks, sel }) => ({ n, doc: docN(sel), y, reach, heading, text: (text || '').slice(0, 80), clicks })), issues: [...issues, ...comments], allowCode: code };
    const nRuns = S.views.filter((v) => v.kind === 'redesign').length + 1;
    const rows = fixes.filter(chosen).map((f) => ({ key: f.kind === 'comment' ? cid.get(f.t.id) : short(f.t), title: f.title, text: f.text, color: f.kind === 'issue' ? COL[f.status] : 'var(--sl-accent)' }));
    const run = RD.run = { id: null, name: `Redesign ${nRuns}`, t0: performance.now(), follow: true, done: false, frame: null, ready: false, q: [], chain: Promise.resolve(), plan: {}, answered: new Set(), lines: [], rows, sec: {}, status: 'Stardust is reading what Real Usage Data found' };
    progressCard(run); const paint = () => paintRun(run); const st = (x) => { run.status = x; paint(); };
    const timer = setInterval(() => { const k = RD.run === run && $('.startwrap .fixes.prog .clock'); if (k) k.textContent = clockOf(run); }, 100); const stopClock = () => { clearInterval(timer); FORWARDED_ENDED_HANDLERS.delete(stopClock); }; if (FORWARDED) FORWARDED_ENDED_HANDLERS.add(stopClock);
    const stopFollow = () => { run.follow = false; }; addEventListener('wheel', stopFollow, { once: true, passive: true }); addEventListener('touchmove', stopFollow, { once: true, passive: true });
    // a hidden phone-width copy receives the same sections: the projections are measured there
    frameFor(copyUrl(`${pageUrl().split('?')[0]}?sl-redesign`), RD.read.dims).then((f) => { if (forwardedOut) f.remove(); else run.frame = f; }).catch(() => {});
    const toFrame = (m) => { if (run.ready) run.frame.contentWindow.postMessage(m, '*'); else run.q.push(m); };
    const onMsg = (e) => { if (!run.frame || e.source !== run.frame.contentWindow || e.data?.from !== 'sl-redesign') return;
      if (e.data.sl === 'ready') { run.ready = true; run.q.splice(0).forEach((m) => run.frame.contentWindow.postMessage(m, '*')); }
      if (e.data.sl === 'rendered') rescore(e.data.id); };
    addEventListener('message', onMsg);
    // thoughts: the first sentence of the latest summarised paragraph, as the card's status
    let thought = '';
    const thoughts = () => { const paras = thought.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).slice(0, -1); const last = paras[paras.length - 1]; if (last) st((last.split(/(?<=[.!?])\s+/)[0] || '').split(/\s+/).slice(0, 24).join(' ')); };
    // OpTel re-reads the redesign after every section: projected scores, the page's tints, and the threads whose fix just landed
    // what a thread hears from the run is added one at a time (each add rewrites the page's threads)
    let adds = Promise.resolve(); const addTo = (threadId, entries, projected) => { adds = adds.then(() => api('thread/add', { threadId, entries, projected })).catch(() => {}); return adds; };
    const rescore = (sectionId) => { const d = run.frame?.contentDocument; if (!d) return; const scores = {};
      for (const t of issueThreads()) { if (t.status === 'grey') continue; const s = project(d, t); if (!s) continue; scores[t.id] = s; t.projected = s; }
      run.scores = scores; RD.mode = 'redesign'; paintPage(); render();
      if (!sectionId) return;
      for (const t of issueThreads()) { if (run.answered.has(t.id) || !t.probe || t.status === 'grey') continue; const el = locateIn(d, t.probe.locate); if (!el || sectionOf(el)?.dataset.slId !== sectionId) continue;
        run.answered.add(t.id); const sid = short(t); const line = run.lines.find((l) => l.ids.includes(sid) && l.id === sectionId) || run.lines.find((l) => l.ids.includes(sid));
        const entries = [{ author: 'stardust', text: line ? line.text : `Moved to the new "${sectionId}" section.` }, { author: 'optel', kind: 'impact', basis: 'projected', text: projLine(t, scores[t.id]) }];
        t.entries.push(...entries.map((x) => ({ ...x, id: `e_${Date.now()}${Math.random()}`, at: new Date().toISOString() })));
        addTo(t.id, entries, scores[t.id]); }
      render(); };
    const place = (ev) => { run.chain = run.chain.then(async () => {
      try { const sec = await ip.section(run.id, { id: ev.id, html: ev.html, keep: ev.keep }); if (forwardedOut) return; run.sec[ev.id] = 'done'; paint();
        if (run.follow && sec) { const y = sec.getBoundingClientRect().top + scrollY - 90; scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); } } catch (e) { toast(`Section ${ev.id}: ${e.message}`, 4000); } }); };
    let fail = null;
    await stream('fix', { read }, (ev) => {
      if (ev.type === 'needsAgent') { fail = 'This site has no prepared design for Stardust yet.'; return; }
      if (ev.type === 'start') { run.id = ev.id; ip.start(ev.id); const r = ev.read || {}; st(`Read ${r.sections} sections and ${r.blocks} blocks of the site's design`); }
      else if (ev.type === 'thinking') { if (!thought) st('Stardust is thinking'); thought += ev.text; thoughts(); }
      else if (ev.type === 'writing') st('Stardust is rewriting the page');
      else if (ev.type === 'plan') { const m = ev.line.match(/^([a-z0-9][a-z0-9-]*)\s*(?:\([^)]*\))?\s*:\s*/i); const id = m ? m[1] : ''; const text = m ? ev.line.slice(m[0].length) : ev.line;
        run.lines.push({ id, text: text.replace(/\s*\((?:[ic]\d+[,\s]*)+\)\s*$/, '').trim() || text, ids: (text.match(/\b[ic]\d+\b/g) || []) }); paint(); }
      else if (ev.type === 'block') { run.chain = run.chain.then(() => ip.block({ name: ev.name, css: ev.css, js: ev.js, run: run.id })); toFrame({ sl: 'block', name: ev.name, css: ev.css, js: ev.js }); st(`New block: ${ev.name}`); }
      else if (ev.type === 'blockedit') { run.chain = run.chain.then(() => ip.block({ name: ev.name, css: ev.css, js: ev.js, edit: true, run: run.id })); toFrame({ sl: 'block', name: ev.name, css: ev.css, js: ev.js, edit: true }); st(`Block code: ${ev.name}${ev.variant ? `, ${ev.variant}` : ''}`); }
      else if (ev.type === 'section') { if (!run.sec[ev.id]) run.sec[ev.id] = 'writing'; st(`Writing ${ev.id}`); place(ev); toFrame({ sl: 'section', id: ev.id, html: ev.html, keep: ev.keep }); }
      else if (ev.type === 'note') { run.note = ev.text; paint(); }
      else if (ev.type === 'error') fail = ev.message;
      else if (ev.type === 'done') run.ms = ev.ms; }).finally(FORWARDED ? stopClock : () => {}); if (forwardedOut) { stopClock(); removeEventListener('wheel', stopFollow); removeEventListener('message', onMsg); run.frame?.remove(); return; }
    stopClock(); removeEventListener('wheel', stopFollow); await run.chain; if (forwardedOut) { removeEventListener('message', onMsg); run.frame?.remove(); return; }
    if (fail || !run.id) { run.done = true; run.fail = true; run.ms = performance.now() - run.t0; st(`Stopped: ${fail || 'no answer'}`); removeEventListener('message', onMsg); run.frame?.remove(); return; }
    setTimeout(() => { if (!forwardedOut) rescore(null); }, 1500);
    reapplyEdits();
    // the designer's own comments hear what was done for them (the issues hear it as their sections land)
    for (const c of comments.filter((x) => x.fix)) { const line = run.lines.find((l) => l.ids.includes(c.id)); const t = S.threads.find((x) => x.id === c.threadId); if (!line || !t) continue;
      const entries = [{ author: 'stardust', text: line.text }]; t.entries.push(...entries.map((x) => ({ ...x, id: `e_${Date.now()}${Math.random()}`, at: new Date().toISOString() }))); addTo(t.id, entries); }
    const r = await api('views/redesign', { runId: run.id, fixes: read.issues.filter((i) => i.fix).length, ms: run.ms, patches: workingPatches() }); if (forwardedOut) return; if (r.views) { S.views = r.views; S.viewId = r.view.id; localStorage.setItem(`sl:view:${S.page.id}:${SPACE}`, S.viewId); }
    run.viewId = r.view?.id; run.done = true; st(`Done. Kept as ${run.name}.`); setTimeout(() => { if (!forwardedOut) scrollTo({ top: 0, behavior: 'smooth' }); }, 1200);
    render(); setTimeout(() => { removeEventListener('message', onMsg); }, 4000);
  }
  // switching Original ↔ Redesign N on the page itself (a run not in memory is rebuilt from the stored one)
  async function showRedesign(view) {
    let ip = RD.site; if (!ip) { try { ip = RD.site = (await window.slRedesign?.())?.inPlace; } catch {} } if (forwardedOut || !ip) return false;
    if (!view) { ip.show('original'); RD.mode = 'original'; RD.runShown = null; paintPage(); render(); return true; }
    if (!ip.has(view.runId)) { const r = await api('redesign', { id: view.runId }); if (forwardedOut) return false; if (!r.sections) { toast('That redesign is no longer stored.', 3000); return false; } ip.start(view.runId);
      for (const b of r.blocks || []) { await ip.block({ ...b, run: view.runId }); if (forwardedOut) return false; } for (const e of r.edits || []) { await ip.block({ ...e, edit: true, run: view.runId }); if (forwardedOut) return false; }
      for (const s of r.sections) { await ip.section(view.runId, { ...s, keep: s.keep ? [s.keep] : null }); if (forwardedOut) return false; } }
    ip.show(view.runId); RD.mode = 'redesign'; RD.runShown = view.runId; render(); paintPage(); return true;
  }
  const RUN_CSS = `.runcard{position:fixed;right:16px;top:16px;width:320px;max-height:calc(var(--vh,100vh) / var(--uz,1) - 110px);overflow:auto;background:var(--sl-bar);color:var(--sl-fg);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);pointer-events:auto;backdrop-filter:blur(24px);font:12.5px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;padding:12px;animation:fade .15s ease-out}
    .runcard .rh{display:flex;gap:7px;align-items:center;margin:-12px -12px 6px;padding:12px 12px 6px;position:sticky;top:-12px;z-index:1;background:var(--sl-bar);border-radius:12px 12px 0 0}
    .runcard.folded .read,.runcard.folded .think,.runcard.folded .plan{display:none}
    .runcard .fold{all:unset;cursor:pointer;color:var(--sl-muted);display:inline-flex;margin-left:4px;transition:transform .2s}.runcard.min .fold{transform:rotate(180deg)}
    .runcard.min{padding-bottom:0;overflow:hidden}.runcard.min>:not(.rh){display:none}.runcard.min .rh{margin-bottom:0;padding-bottom:12px;cursor:pointer;border-radius:12px}
    .runcard .state{display:none;width:14px;height:14px;flex:none;align-items:center;justify-content:center;font:700 10px/1 -apple-system,sans-serif;border-radius:50%}
    .runcard .state.ok,.runcard .state.err{display:inline-flex}.runcard .state.ok{background:#2fb344;color:#fff}.runcard .state.err{background:#ff6b6b;color:#fff}.runcard .more{all:unset;cursor:pointer;color:var(--sl-accent);font-size:11.5px}.runcard .rh b{font-size:13px}.runcard .clock{margin-left:auto;font:600 13px/1 -apple-system,sans-serif;font-variant-numeric:tabular-nums;color:var(--sl-accent)}.runcard .x{all:unset;cursor:pointer;color:var(--sl-muted);font-size:16px;margin-left:6px}
    .runcard .st{color:var(--sl-muted);margin-bottom:6px}.runcard ul,.runcard ol{list-style:none;margin:0 0 6px;padding:0}.runcard .read li::before{content:"✓";color:#2fb344;margin-right:7px}
    .runcard .think li{margin:0 0 4px;padding-left:10px;border-left:2px solid var(--sl-hover);color:var(--sl-muted)}.runcard .think li.now{color:var(--sl-fg);border-color:#ffd98a}.runcard .think.past{display:none}
    .runcard .plan li{margin:0 0 5px;padding-left:18px;position:relative;color:var(--sl-muted)}.runcard .plan li b{font-weight:600}.runcard .plan li::before{content:"";position:absolute;left:2px;top:4px;width:8px;height:8px;border-radius:50%;border:1.5px solid var(--sl-muted)}
    .runcard .plan li.writing{color:var(--sl-fg)}.runcard .plan li.writing::before{border-color:#ffd98a;border-top-color:transparent;animation:spin .8s linear infinite}.runcard .plan li.done{color:var(--sl-fg)}.runcard .plan li.done::before{content:"✓";border:0;top:0;left:1px;width:auto;height:auto;color:#2fb344;animation:none}
    .runcard .note{color:var(--sl-accent);margin:6px 0}.runcard .acts{display:flex;gap:6px}.runcard .acts:not(:empty){margin:2px 0 10px}.runcard .acts button{all:unset;cursor:pointer;font:600 12px/1 -apple-system,sans-serif;padding:7px 11px;border-radius:999px;background:var(--sl-accent);color:var(--sl-accent-fg)}.runcard .acts button.sec{background:var(--sl-hover);color:var(--sl-fg);font-weight:500}
    @keyframes spin{to{transform:rotate(360deg)}}`;
  /* ---------- redesign from a direction ----------
     On the live page the designer gives Stardust a direction. The run reads the page, extracts the brand, sets the direction,
     prototypes, reviews and builds it in AEM (prepared: what Stardust did on this site, replayed from its artifacts); then the
     redesign opens at its own URL (Edge Delivery) and renders there block by block. From then on the designer works on it in threads. */
  const DR = { card: null, busy: false, timer: null };
  const isDirect = () => S.page?.flow === 'direct';
  // the signature as a glyph: one edge swept 14° from vertical
  const FIN = '<svg width="18" height="12" viewBox="0 0 18 12"><path d="M3 0H18V12H0Z" fill="#da0530"/></svg>';
  const WEIGHT = { 'gotham-xlight': 200, 'gotham-light': 300, 'gotham-book': 400, 'gotham-medium': 500 };
  // each move drawn small on its left (the run names its drawing: moves are [words, what they become, drawing])
  const ART_ = (bg, d) => `<svg width="32" height="24" viewBox="0 0 48 36"><rect width="48" height="36" fill="${bg}"/>${d}</svg>`;
  const ART = {
    thin: ART_('#fff', '<text x="24" y="25" text-anchor="middle" font-family="gotham-xlight,Gotham,Helvetica Neue,Helvetica,sans-serif" font-weight="200" font-size="19" fill="#222">Aa</text>'),
    asym: ART_('#fff', '<rect x="5" y="5" width="25" height="12" fill="#c9c9cf"/><rect x="33" y="5" width="10" height="12" fill="#e2e2e6"/><rect x="5" y="20" width="10" height="11" fill="#e2e2e6"/><rect x="18" y="20" width="25" height="11" fill="#c9c9cf"/>'),
    onered: ART_('#fff', [0, 1, 2].flatMap((r) => [0, 1, 2].map((k) => `<rect x="${8 + k * 12}" y="${5 + r * 10}" width="8" height="6" rx="1" fill="${r === 1 && k === 1 ? '#da0530' : '#d6d6da'}"/>`)).join('')),
    fin: ART_('#fff', '<path d="M30 0H48V36H21Z" fill="#da0530"/><rect x="5" y="9" width="13" height="3" fill="#222"/><rect x="5" y="15" width="10" height="3" fill="#222"/><rect x="5" y="24" width="8" height="4" fill="#da0530"/>'),
    panelover: ART_('#111', '<rect x="8" y="17" width="32" height="15" fill="#e3242b"/><path d="M0 0H48V12Q48 17 43 17H5Q0 17 0 12Z" fill="#fff"/><rect x="5" y="5" width="20" height="3.5" fill="#111"/>'),
    alternate: ART_('#fff', '<rect x="4" y="5" width="16" height="3" fill="#222"/><rect x="4" y="10" width="13" height="2" fill="#bbb"/><rect x="25" y="3" width="19" height="13" rx="2" fill="#e4e4e8"/><rect x="4" y="20" width="19" height="13" rx="2" fill="#e4e4e8"/><rect x="28" y="22" width="16" height="3" fill="#222"/><rect x="28" y="27" width="13" height="2" fill="#bbb"/>'),
    cards3: ART_('#fff', [0, 1, 2].map((k) => `<rect x="${3 + k * 15}" y="6" width="12" height="24" rx="2" fill="#e4e4e8"/><rect x="${5 + k * 15}" y="9" width="5" height="5" rx="1" fill="#3b63fb"/><rect x="${5 + k * 15}" y="18" width="8" height="2" fill="#555"/>`).join('')),
    photopanel: ART_('#fff', '<rect x="3" y="4" width="42" height="28" rx="4" fill="#e4e4e8"/><rect x="25" y="8" width="16" height="20" rx="2" fill="#9aa3ad"/><path d="M25 28l6-8 4 5 3-3 3 6Z" fill="#5f6b77"/><rect x="7" y="12" width="13" height="3" fill="#222"/><rect x="7" y="18" width="10" height="2" fill="#999"/>'),
    tabs: ART_('#fff', '<rect x="10" y="3" width="9" height="5" rx="2.5" fill="#222"/><rect x="21" y="3" width="8" height="5" rx="2.5" fill="#d8d8dc"/><rect x="31" y="3" width="8" height="5" rx="2.5" fill="#d8d8dc"/><rect x="3" y="12" width="13" height="21" rx="2" fill="#e4e4e8"/><rect x="18" y="12" width="13" height="21" rx="2" fill="#e4e4e8"/><rect x="33" y="12" width="13" height="21" rx="2" fill="#111"/>')
  };
  // design names go without "The": on the card, every mention of one of the run's designs
  const bareName = (n) => String(n || '').replace(/^The\s+/i, '');
  const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const unThe = (t) => (DR.names ? String(t).replace(DR.names, '$1') : t);
  // the direction card. A prepared run brings its own direction (run.phrase): → in the empty field types it in as the designer would; a key of
  // theirs stops the typing and leaves the field to them; Enter or Redesign while it types takes the whole phrase
  function directAsk() {
    startCard(`<div class="optel-read" data-kind="stardust"><div class="hd2">${MARK(16)}<b>Stardust</b></div><p>Redesign this page. Which direction?</p><textarea class="dir" rows="3" placeholder="In your words"></textarea><div class="acts"><button data-go>Redesign</button></div></div>`);
    const ta = $('.startwrap .dir'); let typing = null; const stopTyping = () => { if (typing) { clearTimeout(typing.t); typing = null; } };
    const go = () => { if (typing) { ta.value = typing.phrase; stopTyping(); } const v = ta.value.trim(); if (!v) return ta.focus(); directRun(v); };
    let phrase = null; api('direct/run', {}).then((r) => { phrase = r.run?.phrase || null; }).catch(() => {});
    const typeIn = () => { if (!phrase || typing || ta.value) return; typing = { phrase, t: null }; let i = 0;
      const step = () => { if (!typing || !ta.isConnected) return stopTyping(); i += 1; ta.value = phrase.slice(0, i); ta.scrollTop = ta.scrollHeight; ta.rows = Math.max(3, Math.ceil(ta.value.length / 48));
        if (i >= phrase.length) return stopTyping(); typing.t = setTimeout(step, /[.,]/.test(phrase[i - 1]) ? 260 : 22 + Math.random() * 30); };
      typing.t = setTimeout(step, 120); };
    ta.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); return go(); } if (e.key === 'ArrowRight') { if (!ta.value) { e.preventDefault(); typeIn(); } return; } stopTyping(); };
    ta.oninput = stopTyping; $('.startwrap [data-go]').onclick = go; setTimeout(() => ta.focus(), 50); }
  // the run card: the redesign run card's header (name, clock, fold, ×), the designer's words, the steps
  function directCard(run, ask) { const names = [...new Set(run.steps.flatMap((s) => [...(s.designs || []), ...(s.thumbs || []), ...(s.name ? [s] : [])]).map((d) => bareName(d.name)).filter(Boolean))];
    DR.names = names.length ? new RegExp(`\\b[Tt]he (${names.map(escRe).join('|')})\\b`, 'g') : null;
    const c = runCard({ name: run.name.replace(/^The\s+(\S)/, (m, a) => a.toUpperCase()) }); c.classList.add('direct'); DR.card = c; RD.runCard = null;
    c.querySelector('.rh').insertAdjacentHTML('afterend', `${ask ? `<div class="ask">${avatar('designer')}<p>${esc(ask)}</p></div>` : ''}<ol class="steps"></ol>`);
    // the card follows the run as it grows, 30 px under its last line, unless the designer scrolls up to read (back at the end, it follows again)
    let follow = true; c.addEventListener('wheel', () => requestAnimationFrame(() => { follow = c.scrollHeight - c.clientHeight - c.scrollTop < 4; }), { passive: true });
    new ResizeObserver(() => { if (follow && !c.classList.contains('min')) c.scrollTo({ top: c.scrollHeight, behavior: 'smooth' }); }).observe(c.querySelector('.steps')); return c; }
  const drItem = (c, st, state = 'busy') => { const li = document.createElement('li'); li.className = state; li.innerHTML = `<i></i><b>${esc(st.title)}</b><span class="d"></span><div class="x"></div>`; c.querySelector('.steps').appendChild(li); c.scrollTop = c.scrollHeight; return li; };
  const drDetail = (li, t) => { li.querySelector('.d').textContent = unThe(t || ''); };
  const drOk = (li, t) => { li.className = 'ok'; drDetail(li, t); };
  const drClock = (c, t0) => { clearInterval(DR.timer); DR.total = null; const el = c.querySelector('.clock'); const tick = () => { if (forwardedOut) { clearInterval(DR.timer); DR.timer = null; return; } el.textContent = `${((performance.now() - t0) / 1000).toFixed(1)} s`; }; tick(); DR.timer = setInterval(tick, 100); };
  // the run is over once the designer has something to choose from: the clock stops there, not when they pick (once; returns the total)
  const drStop = (c, t0) => { if (DR.total == null) { clearInterval(DR.timer); DR.total = performance.now() - t0; c.querySelector('.clock').textContent = `${(DR.total / 1000).toFixed(1)} s`; runState(c, 'ok'); } return DR.total; };
  // what each step shows while it works (pace = ms per item; 0 = all at once, for a finished run)
  async function drShow(c, li, st, pace) { if (forwardedOut) return; const x = li.querySelector('.x'); const wait = (ms) => (pace ? sleep(ms) : null);
    if (st.kind === 'brand') { x.insertAdjacentHTML('beforeend', '<span class="sw"></span><span class="faces"></span>'); const per = (st.ms * 0.55) / st.palette.length;
      for (const p of st.palette) { x.querySelector('.sw').insertAdjacentHTML('beforeend', `<em style="background:${esc(p.hex)}" title="${esc(`${p.name} ${p.hex}`)}"></em>`); await wait(per); if (forwardedOut) return; }
      for (const f of st.faces) { x.querySelector('.faces').insertAdjacentHTML('beforeend', `<em style="font-family:${esc(f)},gotham,-apple-system,sans-serif;font-weight:${WEIGHT[f] || 400}" title="${esc(f)}">Aa</em>`); await wait((st.ms * 0.35) / st.faces.length); if (forwardedOut) return; }
      x.querySelector('.faces').insertAdjacentHTML('beforeend', '<span>Gotham</span>'); }
    if (st.kind === 'direction') { for (const [w, m, art] of st.moves) { const words = `${st.quote === false ? `<b>${esc(w)}</b>` : `<q>${esc(w)}</q>`}<span>${esc(unThe(m))}</span>`;
        x.insertAdjacentHTML('beforeend', ART[art] ? `<p class="mv drawn"><span class="art">${ART[art]}</span><span>${words}</span></p>` : `<p class="mv">${words}${/tail fin|signature/.test(w) ? FIN : ''}</p>`); await wait(st.ms / (st.moves.length + 1)); if (forwardedOut) return; }
      x.insertAdjacentHTML('beforeend', `<p class="keep">${esc(st.kept)}</p>`); await wait(st.ms / (st.moves.length + 1)); if (forwardedOut) return; }
    if (st.kind === 'plain' && pace) { await sleep(st.ms); if (forwardedOut) return; }
    c.scrollTop = c.scrollHeight; }
  // Building the prototype: one chip per section, lit as the redesign renders that block (on the right pane, or here)
  const drChips = (li, st, cls) => { li.querySelector('.x').innerHTML = `<span class="secs">${(st.sections || st.designs.map((d) => bareName(d.name))).map((n) => `<span class="${cls}">${esc(n)}</span>`).join('')}</span>`; };
  const buildUi = (li, st) => ({ progress: () => {}, done: () => {}, keepChrome: st.chrome === 'kept',
    unit: (k, n, state) => { const els = [...li.querySelectorAll('.secs span')]; const i = n === els.length ? k : Math.round((k * (els.length - 1)) / Math.max(1, n - 1)); const el = els[i]; if (!el || (state === 'now' && el.className === 'ok')) return;
      el.className = state; if (state === 'now') drDetail(li, `Writing ${st.sections[i].toLowerCase()} (${i + 1} of ${els.length})`); } });
  // once the brand and the direction are set, the run waits for the craft: the button goes on here; the plug discloses the connectors, the
  // design and coding agents that could craft the designs instead (only this one runs here). The clock waits while they choose (returns the new start)
  const PLUG = (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>`;
  const CHEV = (d = 'M6 9l6 6 6-6') => `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const CONNECTORS = [
    ['Firefly Builder', '<svg width="16" height="16" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#eb1000"/><text x="12" y="16.6" text-anchor="middle" font-family="-apple-system,Helvetica,Arial,sans-serif" font-weight="700" font-size="12.5" fill="#fff">Fi</text></svg>'],
    ['Figma Make', '<svg width="16" height="16" viewBox="0 0 38 57"><path d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z" fill="#1abcfe"/><path d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z" fill="#0acf83"/><path d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19z" fill="#ff7262"/><path d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z" fill="#f24e1e"/><path d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z" fill="#a259ff"/></svg>'],
    ['Claude Design', `<svg width="16" height="16" viewBox="0 0 24 24"><g stroke="#d97757" stroke-width="2.6" stroke-linecap="round">${[0, 30, 60, 90, 120, 150].map((a) => `<path d="M12 3v18" transform="rotate(${a} 12 12)"/>`).join('')}</g></svg>`]
  ];
  function drCraft(c, t0) { clearInterval(DR.timer); const paused = performance.now(); const li = document.createElement('li'); li.className = 'craft';
    li.innerHTML = `<i></i><div class="x"><button data-sd>Craft the designs</button><button data-plug aria-label="Connectors" aria-expanded="false">${PLUG()}${CHEV()}</button>
      <div class="cmenu" hidden><button data-add><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>Add connector</span>${CHEV('M9 6l6 6-6 6')}</button><button data-manage><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span>Manage connectors</span></button><hr>
        ${CONNECTORS.map(([n, ic]) => `<button data-tool="${esc(n)}">${ic}<span>${esc(n)}</span></button>`).join('')}</div></div>`;
    c.querySelector('.steps').appendChild(li); c.scrollTop = c.scrollHeight;
    const plug = li.querySelector('[data-plug]'); const menu = li.querySelector('.cmenu');
    plug.onclick = () => { menu.hidden = !menu.hidden; plug.setAttribute('aria-expanded', String(!menu.hidden)); plug.classList.toggle('on', !menu.hidden); c.scrollTop = c.scrollHeight; };
    li.querySelectorAll('[data-tool]').forEach((b) => { b.onclick = () => toast(`${b.dataset.tool} is not connected here.`, 3500); });
    li.querySelector('[data-add]').onclick = li.querySelector('[data-manage]').onclick = () => toast('Connectors are not built yet.', 3500);
    return new Promise((res) => { const ended = () => { FORWARDED_ENDED_HANDLERS.delete(ended); li.remove(); res(t0); }; if (FORWARDED) FORWARDED_ENDED_HANDLERS.add(ended);
      li.querySelector('[data-sd]').onclick = () => { FORWARDED_ENDED_HANDLERS.delete(ended); li.remove(); const t = t0 + (performance.now() - paused); drClock(c, t); res(t); }; }); }
  async function directRun(ask) { if (forwardedOut || DR.busy) return; DR.busy = true; startCard(''); localStorage.setItem('sl:direct:ask', ask);
    const r = await api('direct/run', {}).catch((e) => ({ error: e.message })); if (forwardedOut) { DR.busy = false; return; } if (!r.run) { DR.busy = false; return toast(r.error || 'No redesign is prepared for this page.', 4000); }
    const run = r.run;
    // this page keeps only the run; the redesign opens beside it (split view) when the build starts
    DR.split = null; if (BR) { S.barOff = true; render(); }
    // a step `alongside` the next runs on the card while the next one goes on (the review, while the more designs play)
    const c = directCard(run, ask); let t0 = performance.now(); drClock(c, t0); let blocks = 0; const side = [];
    for (const [i, st] of run.steps.entries()) { if (forwardedOut) { DR.busy = false; return; } if (st.kind === 'build') { t0 = await drCraft(c, t0); if (forwardedOut) { DR.busy = false; return; } } const li = drItem(c, st);
      if (st.kind === 'scan') { blocks = (await scanPage((n) => drDetail(li, `${n} sections`), st.pace || 1)).length; if (forwardedOut) { DR.busy = false; return; } drOk(li, st.done.replace('{blocks}', blocks)); scrollTo({ top: 0, behavior: 'smooth' }); continue; }
      // split view (extension, Chrome 155+): the redesign's tab opens beside this one as the build starts (the page stays
      // whole until then), hidden until it renders, at least a second after the split
      if (st.kind === 'build' && BR && DR.split == null) { drDetail(li, 'Opening the new page'); DR.ready = new Promise((res) => { DR.readyRes = res; }); document.querySelectorAll('[data-sl-run]').forEach((l) => l.remove());
        const sp = await splitOpen(`${run.draftUrl}#sl-split=${encodeURIComponent(JSON.stringify({ ask, name: AUTHOR.name }))}`); if (forwardedOut) { DR.busy = false; return; } DR.split = !sp.error; DR.splitAt = performance.now();
        if (!DR.split) { console.info('[stardust live] no split view:', sp.error); S.barOff = false; render(); } }
      if (st.kind === 'build' && !DR.split) { // no split view: the prototype opens at its own URL in this tab (the live page is never shown changed) and the run continues there
        drDetail(li, 'Opening the prototype'); await sleep(1200); if (forwardedOut) { DR.busy = false; return; } const info = { ask, ms: performance.now() - t0, at: Date.now(), blocks, from: i };
        location.href = `${copyUrl(run.draftUrl)}#sl-reveal=${encodeURIComponent(location.href)}&sl-direct=${encodeURIComponent(JSON.stringify(info))}`; return; }
      if (st.kind === 'build') { drDetail(li, 'Waiting for the new page'); const ok = await Promise.race([DR.ready.then(() => true), sleep(60000).then(() => false)]); if (forwardedOut) { DR.busy = false; return; }
        if (!ok) { drDetail(li, 'The new page did not open.'); runState(c, 'err'); clearInterval(DR.timer); DR.busy = false; return; }
        await sleep(Math.max(0, 1000 - (performance.now() - DR.splitAt))); if (forwardedOut) { DR.busy = false; return; }
        // the comparison starts: the original is shown clean (no outlines), its carousels held on their first slide; the chips light as
        // the right pane renders each block
        document.querySelectorAll('[data-sl-run]').forEach((l) => l.remove()); holdCarousels(); drChips(li, st, ''); drDetail(li, '');
        DR.buildUi = buildUi(li, st); const done = new Promise((res) => { DR.doneRes = res; }); relayOut({ type: 'build', info: { ask, ms: performance.now() - t0, blocks, keepChrome: st.chrome === 'kept', quick: st.skel ? { name: st.name, skel: st.skel, hold: st.hold, scroll: st.scroll, base: st.base, player: st.player, img: st.img, gen: st.gen } : null } });
        await done; if (forwardedOut) { DR.busy = false; return; } drOk(li, st.done); continue; }
      // the other designs play on the right from their top: the original goes back to its first fold beside them
      if (st.kind === 'designs' && DR.split) { DR.dsUi = designsUi(li, st, true, () => drStop(c, t0)); scrollTo({ top: 0, behavior: 'smooth' }); const picked = new Promise((res) => { DR.pickRes = res; }); relayOut({ type: 'designs', st }); await picked; if (forwardedOut) { DR.busy = false; return; } drOk(li, st.done); continue; }
      if (st.alongside) { side.push(drShow(c, li, st, true).then(() => { if (!forwardedOut) drOk(li, st.done); })); continue; }
      await drShow(c, li, st, true); if (forwardedOut) { DR.busy = false; return; } drOk(li, st.done); }
    await Promise.all(side); if (forwardedOut) { DR.busy = false; return; } const total = drStop(c, t0); DR.busy = false;
    relayOut({ type: 'fin', total }); await sleep(1200); if (forwardedOut) return; c.classList.add('min'); }
  // a page's carousels held on their first slide (AEM core carousels: their own pause, then their first indicator), so its first fold
  // stays what the redesigns are compared with
  const holdCarousels = () => document.querySelectorAll('.cmp-carousel').forEach((c) => { c.querySelector('.cmp-carousel__action--pause')?.click(); c.querySelector('.cmp-carousel__indicator')?.click(); });
  const bridgeReq = (body) => new Promise((resolve) => { const id = `r${++seq}`; pending[id] = { resolve }; window.postMessage({ __sl: 'req', id, ...body }, '*'); });
  const splitOpen = (url, zoom) => bridgeReq({ split: { url: url || null, zoom } }).then((r) => { if (!r.error) { S.split = true; render(); } return r; });
  // whether this page is in a split view already (the icon lights; a click on it unsplits); the extension says again whenever that changes
  if (BR) bridgeReq({ splitState: true }).then((r) => { if (r.on) { S.split = true; render(); } });
  // the redesign pane of a split: it renders when the run on the original reaches the build, and reports each block to the run card there
  async function directBuild(info) { root.querySelector('.wait')?.remove(); let keys = false; DR.info = info;
    const bui = { keepChrome: !!info?.keepChrome, progress: () => { if (!keys) { keys = true; relayOut({ type: 'keys', keys: myKeys() }); } }, unit: (k, n, s) => relayOut({ type: 'unit', k, n, s }), done: () => {} };
    await (info?.quick ? quickReveal(info.quick, bui) : reveal(bui)); if (forwardedOut) return;
    relayOut({ type: 'keys', keys: myKeys() }); relayOut({ type: 'done' }); DR.builtRes?.(); }
  // the run is over (the review ran on the original): this pane is the designer's now
  function directFinish(m) { if (forwardedOut) return; localStorage.setItem('sl:direct:last', JSON.stringify({ ...DR.info, total: m.total }));
    S.barOff = false; setCm('select', true); if (S.visible) toast('Select anything on the page and tell Stardust what to change.', 5000); DR.finRes?.(); }
  // the built design picked in the gallery of more designs: the run ends on the original, then this page goes on alone, at 100%, the overlay
  // open
  async function designPicked() { const fin = new Promise((res) => { DR.finRes = res; }); relayOut({ type: 'picked' });
    const ended = await Promise.race([fin.then(() => true), sleep(4000).then(() => false)]); DR.finRes = null; if (forwardedOut) return;
    const r = await bridgeReq({ unsplit: true, single: true }); if (!r.error) { S.split = false; SY.partner = null; }
    if (!S.visible) toggle(); if (!ended) directFinish({}); render(); }
  // the other pane of the split
  function onRelay(m) {
    if (hooks('relay', m).some(Boolean)) return; // an add-on's own messages (it may also look at one and let it through)
    if (m.type === 'hello') { SY.partner = m.keys?.length ? m.keys : SY.partner; relayOut({ type: 'keys', keys: myKeys() }); DR.readyRes?.(); }
    else if (m.type === 'keys') SY.partner = m.keys;
    else if (m.type === 'scroll') syncIn(m);
    else if (m.type === 'build') directBuild(m.info);
    else if (m.type === 'unit') DR.buildUi?.unit(m.k, m.n, m.s);
    else if (m.type === 'done') DR.doneRes?.();
    else if (m.type === 'fin') directFinish(m);
    else if (m.type === 'designs') directDesigns(m.st, { at: (i, s) => relayOut({ type: 'dsat', i, s }), choose: () => relayOut({ type: 'dschoose' }) }).then(designPicked);
    else if (m.type === 'dsat') DR.dsUi?.at(m.i, m.s);
    else if (m.type === 'dschoose') DR.dsUi?.choose();
    else if (m.type === 'picked') DR.pickRes?.();
    else if (m.type === 'gone') { SY.partner = null; S.barOff = false; render(); }
    else if (m.type === 'wall-sync') { for (const r of Object.values(P)) if (r.patch && !/^(chk|plan)_/.test(r.id)) wallOut({ type: 'wall-apply', patch: JSON.parse(JSON.stringify(r.patch)), level: r.level || levelOf(r.id) }); }
    else if (m.type === 'wall-apply' || m.type === 'wall-remove') { WALL_IN = true; try { if (m.type === 'wall-apply') { applyPatch({ ...m.patch, level: m.level || m.patch.level || 'element' }); } else removePatch(m.id); } finally { WALL_IN = false; } }
    // a reference dragged in was on the board already: the comment holds it under the id it is on the board under
    else if (m.type === 'ref-alias') { for (const k of Object.keys(S.attach)) S.attach[k] = (S.attach[k] || []).map((x) => (x === m.from ? m.to : x)); delete S.incoming[m.from]; render(); } }
  // Parallel scrolling: the two pages share their headings (the redesign keeps every word), so a position on one page is
  // "t of the way from heading a to heading b" and lands at the same point between the same headings on the other.
  const SY = { partner: null, ignore: 0, remote: 0 }; const FOCUS = 0.3;
  const anchorEls = () => [...document.querySelectorAll('h1,h2,h3')].filter((el) => !ours(el) && !el.closest('header,footer,nav,[data-sl-frame]') && el.getBoundingClientRect().height > 0);
  const keyOf = (el) => norm(el.textContent).slice(0, 48);
  const myKeys = () => [...new Set(anchorEls().map(keyOf).filter(Boolean))];
  function shared() { const P = SY.partner || []; const out = [{ k: '^', y: 0 }]; let last = -1; const seen = new Set();
    for (const el of anchorEls()) { const k = keyOf(el); const i = P.indexOf(k); const y = docTop(el); if (seen.has(k) || i <= last || y <= out[out.length - 1].y) continue; last = i; seen.add(k); out.push({ k, y }); }
    out.push({ k: '$', y: document.documentElement.scrollHeight }); return out; }
  function syncOut() { if (!SY.partner || performance.now() < SY.ignore) return; const A = shared(); const f = scrollY + innerHeight * FOCUS; let i = 0; while (i < A.length - 2 && A[i + 1].y <= f) i += 1;
    const a = A[i], b = A[i + 1]; relayOut({ type: 'scroll', a: a.k, b: b.k, t: clampN((f - a.y) / Math.max(1, b.y - a.y), 0, 1) }); }
  function syncIn(m) { const pos = (k) => { if (k === '^') return 0; if (k === '$') return document.documentElement.scrollHeight; const el = anchorEls().find((e) => keyOf(e) === k); return el ? docTop(el) : null; };
    const ya = pos(m.a), yb = pos(m.b); if (ya == null || yb == null) return; SY.ignore = performance.now() + 150; SY.remote = performance.now();
    scrollToY(clampN(ya + m.t * (yb - ya) - innerHeight * FOCUS, 0, document.documentElement.scrollHeight - innerHeight)); }
  let syTick = false; addEventListener('scroll', () => { if (!SY.partner || syTick) return; syTick = true; requestAnimationFrame(() => { syTick = false; syncOut(); }); }, { passive: true });
  // the finished steps (the card reopened later), or, arriving without split view, the steps done before the build
  async function directDone(run, info, live) { const c = directCard(run, info.ask);
    for (const [i, st] of run.steps.entries()) { if (live && i >= (info.from ?? run.steps.length)) return { c, rest: run.steps.slice(i) };
      const li = drItem(c, st, 'ok'); if (st.kind === 'designs') { li.querySelector('.x').innerHTML = `<div class="dz">${[...st.designs, ...(st.thumbs || [])].map((d) => dzTile(st, d, 'ok')).join('')}</div>`; dzLoad(li); } else if (st.kind === 'build') drChips(li, st, 'ok'); else await drShow(c, li, st, 0); if (forwardedOut) return { c, rest: [] }; drDetail(li, st.done.replace('{blocks}', info.blocks || '')); }
    c.querySelector('.clock').textContent = info.total ? `${(info.total / 1000).toFixed(1)} s` : ''; runState(c, 'ok'); return { c, rest: [] }; }
  // on the prototype's own URL (no split view): the steps done so far, then the page renders block by block, then the rest of the run
  async function directResume(info) { const r = await api('direct/run', {}).catch(() => ({})); if (forwardedOut) return; if (!r.run) { document.getElementById('sl-veil')?.remove(); return; }
    const { c, rest } = await directDone(r.run, info, true); if (forwardedOut) return; const t0 = performance.now() - info.ms - Math.max(0, Date.now() - info.at); drClock(c, t0);
    const side = []; for (const st of rest) { if (forwardedOut) return; const li = drItem(c, st); if (st.alongside) { side.push(drShow(c, li, st, true).then(() => { if (!forwardedOut) drOk(li, st.done); })); continue; } if (st.kind === 'build') { drChips(li, st, ''); await (st.skel ? quickReveal(st, buildUi(li, st)) : reveal(buildUi(li, st))); } else if (st.kind === 'designs') await directDesigns(st, designsUi(li, st, false, () => drStop(c, t0))); else await drShow(c, li, st, true); if (forwardedOut) return; drOk(li, st.done); }
    await Promise.all(side); if (forwardedOut) return; const total = drStop(c, t0);
    localStorage.setItem('sl:direct:last', JSON.stringify({ ...info, total }));
    await sleep(1200); if (forwardedOut) return; c.classList.add('min');
    setCm('select', true); if (!S.visible) toggle(); toast('Select anything on the page and tell Stardust what to change.', 5000); }
  // More designs from the same direction. The built one is this page; the others play over it, each
  // generated (the generating animation, skeleton mode: the design's own structure drawn in dots, then its picture revealed behind
  // a scan line) and scrolled down (not when the step has no `scroll`); then all of them in a gallery, where the built one opens: the gallery dissolves onto this page, at its top
  // On the card the designs are thumbnails, two per row. Each comes as its design does on the right: dots while it is generated, its picture
  // swept in from 0.64 of the generation (as UI generation does), then panned down as the design scrolls there. After the last one, the
  // designs only in the gallery, one at a time, opening as the design's name does
  // the pictures come through the extension (a site's CSP can refuse images from the API), each fetched once, all of them as the step starts
  const dzPics = {}; const dzPic = (u) => dzPics[u] || (dzPics[u] = imgUrl(u));
  const dzSrc = (st, d) => assetAddress(`${st.base}${d.img}`);
  const dzTile = (st, d, cls) => `<figure class="${cls}"><span class="im"><img data-dz="${esc(dzSrc(st, d))}" alt=""><i></i></span><figcaption>${esc(bareName(d.name))}</figcaption></figure>`;
  const dzLoad = (el) => el.querySelectorAll('img[data-dz]').forEach(async (im) => { const src = await dzPic(im.dataset.dz); if (src && (!forwardedOut || !apiAddress(src))) setImageSrc(im, src); im.removeAttribute('data-dz'); });
  const designsUi = (li, st, split, stop) => { if (!forwardedOut) [...st.designs, ...(st.thumbs || [])].forEach((d) => dzPic(dzSrc(st, d)));
    li.querySelector('.x').innerHTML = `<div class="dz">${st.designs.filter((d) => d.built).map((d) => dzTile(st, d, 'ok')).join('')}</div>`;
    const dz = li.querySelector('.dz'), tiles = {}, gen = st.skel / 1.09, ease = 'cubic-bezier(.45,0,.25,1)'; dzLoad(dz);
    return { at: (i, state) => { const d = st.designs[i]; if (!d) return;
        if (state === 'now' && !tiles[i]) { dz.insertAdjacentHTML('beforeend', dzTile(st, d, 'now')); tiles[i] = dz.lastElementChild; dzLoad(tiles[i]); drDetail(li, `${d.name} (${i + 1} of ${st.designs.length})`); }
        const f = tiles[i]; if (!f) return; const img = f.querySelector('img');
        if (state === 'gen') setTimeout(() => { if (forwardedOut) return; f.querySelector('i').animate([{ top: '0%', opacity: 1 }, { top: '100%', opacity: 1 }], { duration: gen * 0.36 });
          img.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: gen * 0.36, fill: 'forwards' }); }, gen * 0.64);
        if (state === 'scroll') img.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-Math.max(0, img.offsetHeight - f.querySelector('.im').clientHeight)}px)` }], { duration: st.scroll, easing: ease, fill: 'forwards' });
        if (state === 'ok') { f.className = 'ok'; img.animate([{ transform: getComputedStyle(img).transform }, { transform: 'translateY(0)' }], { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }); } },
      choose: () => { if (forwardedOut) return; stop(); drOk(li, split ? 'Choose one on the right' : 'Choose one'); (st.thumbs || []).forEach((d, k) => setTimeout(() => { if (forwardedOut) return; dz.insertAdjacentHTML('beforeend', dzTile(st, d, 'ok toast')); dzLoad(dz.lastElementChild); }, k * 220)); } }; };
  // The generating state, our own: the design's structure (measured on the design: { w, parts: box | text with its lines | icon with its paths })
  // drawn in dots, part after part from the top, then its picture swept in under a scan line. Without a structure the picture simply comes.
  // With reduced motion, the picture fades in at the same moment, nothing drawn. Same surface as before: css, fit(S, w, h), generate(view, o).
  const UIGEN = (() => { const NS = 'http://www.w3.org/2000/svg'; const mk = (tag, at = {}, parent = null) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); parent?.appendChild(e); return e; };
    const css = `.sl-gen{position:absolute;pointer-events:none;overflow:visible;z-index:2}
.sl-gen path{fill:none;stroke:var(--sl-gen-dot,rgba(170,180,210,.85));stroke-width:1.6;stroke-linecap:round;stroke-dasharray:0 5}
.sl-gen path.t{stroke-width:2.4;stroke-dasharray:0 4;stroke:var(--sl-gen-text,rgba(200,206,226,.9))} .sl-gen path.i{stroke-dasharray:0 3}
.sl-gen path.on{stroke:var(--sl-accent,#6b8cff)} .sl-gen .scan{stroke:var(--sl-accent,#6b8cff);stroke-width:2;stroke-dasharray:none;filter:drop-shadow(0 0 6px var(--sl-accent,#6b8cff))}`;
    // the structure at the view's width: what lies outside the view (a carousel's other slides) is left out
    const fit = (S, w, h) => { if (!S?.parts?.length || !(S.w > 0)) return null; const k = w / S.w;
      const parts = S.parts.map((q) => ({ ...q, x: q.x * k, y: q.y * k, w: q.w * k, h: q.h * k, r: (q.r || 0) * k, lines: (q.lines || []).map((l) => ({ x: l.x * k, x2: l.x2 * k, y: l.y * k, h: l.h * k })), k }))
        .filter((q) => q.w > 1 && q.h > 1 && q.x + q.w > 0 && q.x < w && q.y < h && q.y + q.h > 0).sort((a, b) => a.y - b.y || a.x - b.x).slice(0, 400);
      return { w, h, k, parts }; };
    const boxPath = (q) => { const r = Math.min(q.r || 0, q.w / 2, q.h / 2), { x, y, w, h } = q;
      return `M${x + r},${y}H${x + w - r}${r ? `A${r},${r} 0 0 1 ${x + w},${y + r}` : ''}V${y + h - r}${r ? `A${r},${r} 0 0 1 ${x + w - r},${y + h}` : ''}H${x + r}${r ? `A${r},${r} 0 0 1 ${x},${y + h - r}` : ''}V${y + r}${r ? `A${r},${r} 0 0 1 ${x + r},${y}` : ''}Z`; };
    function generate(view, { duration = 2000, measured: M = null, into = view.parentNode, sweep = true } = {}) {
      const draw = duration * 0.64, pass = duration * 0.36, img = view.querySelector('img'); const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce || !M?.parts?.length) { const a = view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.min(400, pass), delay: draw, fill: 'backwards' });
        return { finished: a.finished.then(() => {}, () => {}) }; }
      const vr = view.getBoundingClientRect(), ir = into.getBoundingClientRect();
      const svg = mk('svg', { class: 'sl-gen', width: vr.width, height: vr.height, viewBox: `0 0 ${vr.width} ${vr.height}` }); Object.assign(svg.style, { left: `${vr.left - ir.left}px`, top: `${vr.top - ir.top}px` }); into.appendChild(svg);
      const H = Math.max(1, M.h);
      for (const q of M.parts) { const g = mk('g', {}, svg);
        if (q.kind === 'text') for (const l of q.lines.length ? q.lines : [{ x: q.x, x2: q.x + q.w, y: q.y, h: q.h }]) mk('path', { class: 't', d: `M${l.x},${l.y + l.h / 2}H${l.x2}` }, g);
        else if (q.kind === 'icon') for (const s of q.paths || []) { if (s.tag !== 'path' || !s.attrs?.d) continue; const m = (s.m || [1, 0, 0, 1, 0, 0]).map((v) => v * q.k); mk('path', { class: 'i', d: s.attrs.d, transform: `matrix(${m.join(' ')})`, 'vector-effect': 'non-scaling-stroke' }, g); }
        else mk('path', { class: q.interactive ? 'on' : '', d: boxPath(q) }, g);
        // each part comes in by its place on the design: the top first
        g.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: Math.max(160, draw * 0.3), delay: (Math.max(0, q.y) / H) * draw * 0.7, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }); }
      const parts = []; if (sweep) { const line = mk('path', { class: 'scan', d: `M0,0H${vr.width}` }, svg);
        parts.push(line.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${vr.height}px)`, opacity: 1 }], { duration: pass, delay: draw, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'both' }));
        parts.push(svg.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }], { duration: pass, delay: draw, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' }));
        if (img) parts.push(img.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: pass, delay: draw, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'both' })); }
      const finished = Promise.all([new Promise((ok) => setTimeout(ok, duration)), ...parts.map((a) => a.finished.catch(() => {}))]).then(() => { svg.remove(); });
      return { finished }; }
    return { css, fit, generate }; })();
  let UGEN = null;
  const uiGen = () => UGEN || (UGEN = Promise.resolve(UIGEN).then((g) => { const css = document.createElement('style'); css.textContent = g.css; root.appendChild(css); return g; }));
  // the stage over the page: a view of a design's picture, from its top
  function designStage() { const stage = document.createElement('div'); stage.className = 'dstage'; stage.innerHTML = '<div class="dview"><img alt=""></div>';
    stage.addEventListener('wheel', (e) => { if (!e.target.closest?.('.dgal')) e.preventDefault(); }, { passive: false });
    ui.prepend(stage); requestAnimationFrame(() => stage.classList.add('on')); return { stage, view: stage.querySelector('.dview'), img: stage.querySelector('.dview img') }; }
  // one design generated in `ms`: its structure (measured on the design itself, fitted to the view) drawn and the picture revealed
  // its name on a card where the toolbar sits (the toolbar gives way), without "The", until the skeleton is done and the design reveals; the
  // card opens 0.5 s into the skeleton and closes with the overlay's own card motion (a 10 px rise from .98 scale; 300 ms in, 200 ms out)
  // (UI generation's sweep starts at 0.64 of its run)
  async function generated(g, S, view, img, im, ms, name) { img.getAnimations().forEach((a) => a.cancel());
    const nc = name ? designName(name) : null, dur = ms / 1.09; setTimeout(() => { if (!forwardedOut) nc?.(); }, (g && S ? 0.64 * dur : 0.5 * ms));
    if (im.hasAttribute('data-sl-image-watched')) img.setAttribute('data-sl-image-watched', ''); if (!g || !S) { img.src = im.src; await sleep(ms); return; }
    const r = view.getBoundingClientRect(); const run = g.generate(view, { mode: 'skeleton', duration: dur, measured: g.fit(S, r.width, r.height), into: view.parentNode, sweep: true });
    img.src = im.src; await run.finished; }
  function designName(name) { const el = document.createElement('div'); el.className = 'dname'; el.textContent = name.replace(/^The\s+/i, '');
    ui.appendChild(el); const t = setTimeout(() => { if (forwardedOut) return; bar.classList.add('under'); el.classList.add('on'); }, 500);
    return () => { clearTimeout(t); el.classList.remove('on'); bar.classList.remove('under'); setTimeout(() => el.remove(), 400); }; }
  // the built design arrives as the others do: generated over its picture while the page loads under the veil, then the page itself,
  // scrolled top to bottom; its sections light on the card as they come into view (with no `scroll`, all at once, the page left at its top)
  async function quickReveal(st, u) { if (forwardedOut) return; const src = (name) => assetAddress(`${st.base}${name}`), { stage, view, img } = designStage();
    document.querySelectorAll('img[loading="lazy"]').forEach((x) => { x.loading = 'eager'; });
    const im = new Image(); if (FORWARDED) setImageSrc(im, src(st.img)); else im.src = src(st.img);
    const image = im.decode().catch(() => {}), ready = FORWARDED ? new Promise((ok) => { const done = () => { FORWARDED_ENDED_HANDLERS.delete(done); ok(); }; FORWARDED_ENDED_HANDLERS.add(done); image.then(done); }) : image;
    const [g, S] = await Promise.all([uiGen().catch(() => null), st.gen ? (FORWARDED ? assetJson(src(st.gen)) : fetch(src(st.gen)).then((r) => r.json())).catch(() => null) : null, ready]); if (forwardedOut) { stage.remove(); return; }
    await Promise.all([generated(g, S, view, img, im, st.skel, st.name), pageReady()]); if (forwardedOut) { stage.remove(); return; } scrollToY(0); document.getElementById('sl-veil')?.remove(); await frame(); if (forwardedOut) { stage.remove(); return; }
    stage.classList.remove('on'); await sleep(400); stage.remove(); if (forwardedOut) return; await sleep(st.hold || 0); if (forwardedOut) return;
    const units = [u.keepChrome ? null : document.querySelector('header'), ...document.querySelectorAll('main > .section'), u.keepChrome ? null : document.querySelector('footer')].filter((el) => el && el.offsetHeight > 20);
    u.progress?.(); const tops = units.map(docTop), lit = new Set(), light = (k) => { if (!lit.has(k)) { lit.add(k); u.unit?.(k, units.length, 'ok'); } };
    const H = document.documentElement.scrollHeight - innerHeight, t0 = performance.now(), ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    if (st.scroll) await new Promise((ok) => { (function step() { if (forwardedOut) return ok(); const t = Math.min(1, (performance.now() - t0) / st.scroll); scrollToY(H * ease(t)); tops.forEach((y, k) => { if (y < scrollY + innerHeight * 0.9) light(k); }); if (t < 1) requestAnimationFrame(step); else ok(); })(); }); if (forwardedOut) return;
    units.forEach((_, k) => light(k)); }
  async function directDesigns(st, u) { if (forwardedOut) return; const file = (name) => assetAddress(`${st.base}${name}`), src = (d) => file(d.img);
    const all = [...st.designs, ...(st.thumbs || [])];
    const imgs = new Map(all.map((d) => { const im = new Image(); if (FORWARDED) setImageSrc(im, src(d)); else im.src = src(d); return [d.id, im]; }));
    const [g, S] = await Promise.all([uiGen().catch(() => null), Promise.all(st.designs.map((d) => (d.gen ? (FORWARDED ? assetJson(file(d.gen)) : fetch(file(d.gen)).then((r) => r.json())).catch(() => null) : null)))]); if (forwardedOut) return;
    const { stage, view, img } = designStage();
    for (const [i, d] of st.designs.entries()) { if (d.built) continue; u.at(i, 'now');
      const im = imgs.get(d.id); await Promise.race([im.decode().catch(() => {}), sleep(8000)]); if (forwardedOut) { stage.remove(); return; }
      u.at(i, 'gen'); await generated(g, S[i], view, img, im, st.skel, d.name); if (forwardedOut) { stage.remove(); return; } await sleep(st.hold || 0); if (forwardedOut) { stage.remove(); return; }
      const H = img.getBoundingClientRect().height, V = stage.clientHeight; if (st.scroll) { u.at(i, 'scroll');
      await img.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-Math.max(0, H - V)}px)` }], { duration: st.scroll, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' }).finished.catch(() => {}); if (forwardedOut) { stage.remove(); return; } }
      u.at(i, 'ok'); }
    u.choose(); const gal = document.createElement('div'); gal.className = 'dgal';
    gal.innerHTML = `<div class="in"><div class="grid">${all.map((d) => `<button data-id="${esc(d.id)}"><img${FORWARDED && apiAddress(src(d)) ? ' data-sl-image-watched' : ''} src="${esc(src(d))}" alt=""><b>${esc(bareName(d.name))}</b><span>${esc(d.line)}</span></button>`).join('')}</div></div>`;
    stage.appendChild(gal); view.classList.add('out'); requestAnimationFrame(() => gal.classList.add('on'));
    const built = st.designs.find((d) => d.built)?.id;
    // a played design opens its prototype in a new tab, the gallery staying (the first folds have none)
    await new Promise((ok) => { const ended = () => { FORWARDED_ENDED_HANDLERS.delete(ended); ok(); }; if (FORWARDED) FORWARDED_ENDED_HANDLERS.add(ended); gal.querySelectorAll('button').forEach((b) => { const d = all.find((x) => x.id === b.dataset.id);
      b.onclick = () => { if (forwardedOut) return; if (b.dataset.id === built) ended(); else if (d?.proto) window.open(file(d.proto), '_blank', 'noopener'); }; }); }); if (forwardedOut) { stage.remove(); return; }
    scrollTo(0, 0); stage.classList.remove('on'); await sleep(450); stage.remove(); }
  // Stardust on the toolbar: the ask, or the run card (a finished one is rebuilt from the prepared run)
  async function directToggle() { closeMenu(); const w = $('.runwrap');
    if ($('.startwrap [data-kind="stardust"]')) return startCard('');
    if (w.firstElementChild) { w.replaceChildren(); return; }
    if (DR.card) { w.replaceChildren(DR.card); return; }
    let last = null; try { last = JSON.parse(localStorage.getItem('sl:direct:last') || 'null'); } catch {}
    if (S.page?.draft) { const r = await api('direct/run', {}).catch(() => ({})); if (forwardedOut) return; if (r.run) return directDone(r.run, last || {}, false); }
    if (!S.page?.draft) directAsk(); }
  const DIRECT_CSS = `.start textarea.dir{height:auto;font:13px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;padding:8px 9px;border-radius:8px}
    .runcard.direct .st,.runcard.direct .read,.runcard.direct .think,.runcard.direct .plan,.runcard.direct .note{display:none}
    .runcard .ask{display:flex;gap:8px;align-items:flex-start;margin:2px 0 12px;padding:8px 9px;border-radius:8px;background:var(--sl-hover)}.runcard .ask p{margin:0}
    .runcard .steps{list-style:none;margin:0 0 4px;padding:0;display:grid;gap:9px}.runcard .steps li{display:grid;grid-template-columns:14px 1fr;column-gap:8px;animation:fade .2s ease-out}
    .runcard .steps li>i{width:10px;height:10px;margin-top:3px;border-radius:50%;border:1.5px solid #ffd98a;border-right-color:transparent;animation:spin .8s linear infinite}
    .runcard .steps li.ok>i{border:0;animation:none;margin-top:0;width:auto;height:auto}.runcard .steps li.ok>i::before{content:"✓";color:#2fb344;font:700 12px/16px -apple-system,sans-serif;font-style:normal}
    .runcard .steps b{font-weight:600}.runcard .steps .d{grid-column:2;color:var(--sl-muted);font-size:12px}.runcard .steps .d:empty,.runcard .steps .x:empty{display:none}.runcard .steps .x{grid-column:2}
    .runcard .sw{display:flex;flex-wrap:wrap;gap:4px;padding-top:6px}.runcard .sw em{width:16px;height:16px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(127,127,127,.35);animation:fade .3s ease-out backwards}
    .runcard .faces{display:flex;gap:10px;align-items:baseline;padding-top:7px;font-size:20px;line-height:1;color:var(--sl-fg)}.runcard .faces em{font-style:normal;animation:fade .3s ease-out backwards}.runcard .faces span{font-size:11px;color:var(--sl-muted)}
    .runcard .mv{margin:5px 0 0;font-size:12px;line-height:1.4;animation:fade .3s ease-out backwards}.runcard .mv q,.runcard .mv b{color:var(--sl-fg);white-space:nowrap;margin-right:5px} .runcard .mv b{font-weight:500}.runcard .mv span{color:var(--sl-muted)}.runcard .mv svg{vertical-align:-1px;margin-left:6px}
    .runcard .keep{margin:5px 0 0;color:var(--sl-muted);font-size:11.5px;animation:fade .3s ease-out backwards}
    .runcard.direct:not(.min){padding-bottom:30px}
    .runcard .steps li.craft>i{width:8px;height:8px;margin:9px 0 0 1px;border:0;border-radius:50%;background:#ffd98a;animation:none}
    .runcard .craft .x{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    .runcard .craft>.x>button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 11px;border-radius:999px;font:600 12px/1 -apple-system,sans-serif;color:var(--sl-fg);background:var(--sl-hover);animation:fade .2s ease-out}
    .runcard .craft>.x>button:hover,.runcard .craft>.x>button.on{background:var(--sl-line)}.runcard .craft>.x>[data-sd]{background:var(--sl-accent);color:var(--sl-accent-fg)}.runcard .craft>.x>[data-sd]:hover{filter:brightness(1.08);background:var(--sl-accent)}
    .runcard .craft [data-plug]{padding:0 8px}.runcard .craft svg{flex:none;display:block}
    .runcard .cmenu{flex-basis:100%;display:grid;padding:4px;border-radius:10px;background:var(--sl-field);box-shadow:inset 0 0 0 1px var(--sl-line);animation:fade .15s ease-out}.runcard .cmenu[hidden]{display:none}
    .runcard .cmenu button{all:unset;cursor:pointer;display:grid;grid-template-columns:16px 1fr auto;align-items:center;column-gap:9px;padding:6px 8px;border-radius:6px;font:400 12.5px/1.2 -apple-system,sans-serif;color:var(--sl-fg)}.runcard .cmenu button:hover{background:var(--sl-hover)}
    .runcard .cmenu button>svg:first-child{justify-self:center}.runcard .cmenu button>svg:last-child:not(:first-child){color:var(--sl-muted)}.runcard .cmenu hr{border:0;border-top:1px solid var(--sl-line);margin:4px 6px}
    .runcard .mv.drawn{display:grid;grid-template-columns:32px 1fr;column-gap:8px;align-items:start;margin-top:7px}.runcard .mv.drawn q,.runcard .mv.drawn b{white-space:normal}
    .runcard .mv .art{width:32px;height:24px;border-radius:4px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(127,127,127,.35)}.runcard .mv .art svg{display:block;margin:0}
    .runcard .dz{display:grid;grid-template-columns:1fr 1fr;gap:9px 8px;padding-top:7px}.runcard .dz figure{margin:0;display:grid;gap:4px}
    .runcard .dz .im{position:relative;display:block;aspect-ratio:4/3;border-radius:6px;overflow:hidden;background:radial-gradient(rgba(127,127,127,.5) .8px,transparent 1.2px) 0 0/5px 5px,rgba(127,127,127,.12);box-shadow:inset 0 0 0 1px rgba(127,127,127,.35)}
    .runcard .dz img{position:absolute;left:0;top:0;width:100%;height:auto;background:#fff}.runcard .dz figure.now img{clip-path:inset(0 0 100% 0)}
    .runcard .dz .im i{position:absolute;left:0;right:0;top:0;height:2px;background:#0d99ff;opacity:0}
    .runcard .dz figcaption{font-size:11px;line-height:1.2;color:var(--sl-muted);transition:color .2s}.runcard .dz figure.now .im{box-shadow:0 0 0 1.5px #ffd98a}.runcard .dz figure.now figcaption,.runcard .dz figure.ok figcaption{color:var(--sl-fg)}
    .runcard .dz figure.toast{animation:dzIn 300ms cubic-bezier(.2,.8,.2,1) backwards}@keyframes dzIn{from{opacity:0;transform:translateY(10px) scale(.98)}}
    .dstage{position:absolute;inset:0;overflow:hidden;background:#fff;pointer-events:auto;opacity:0;transition:opacity .4s ease-in-out}.dstage.on{opacity:1}
    .dview{position:absolute;inset:0;overflow:hidden}.dname{position:fixed;left:50%;bottom:55px;translate:-50% 0;box-sizing:border-box;display:flex;align-items:center;padding:22px 44px 26px;background:var(--sl-bar);border:1px solid var(--sl-bar-line);border-radius:12px;box-shadow:var(--sl-shadow);backdrop-filter:blur(24px);color:var(--sl-fg);font:600 100px/1 -apple-system,BlinkMacSystemFont,sans-serif;letter-spacing:-.02em;white-space:nowrap;pointer-events:none;opacity:0;transform:translateY(10px) scale(.98);will-change:transform,opacity;transition:opacity 200ms cubic-bezier(.2,.8,.2,1),transform 200ms cubic-bezier(.2,.8,.2,1)}.dname.on{opacity:1;transform:translateY(0) scale(1);transition:opacity 300ms cubic-bezier(.2,.8,.2,1),transform 300ms cubic-bezier(.2,.8,.2,1)}:host([data-ph]) .dname{bottom:calc(8px + env(safe-area-inset-bottom, 0px));font-size:min(100px,11vw);padding:14px 24px 16px}.bar.under{opacity:0;transition:opacity .3s ease-in-out}.dview.out{opacity:0;transition:opacity .4s ease-in-out}.dview img{display:block;width:100%;height:auto;will-change:transform}
    .dgal{position:absolute;left:0;top:0;width:calc(var(--vw,100vw) / var(--uz,1));height:calc(var(--vh,100vh) / var(--uz,1));zoom:var(--uz,1);box-sizing:border-box;display:flex;overflow:auto;overscroll-behavior:contain;padding:28px 24px;background:var(--sl-bg);color:var(--sl-fg);font:13px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;opacity:0;filter:blur(2px);transition:opacity .4s ease-in-out,filter .4s ease-in-out}
    .dgal.on{opacity:1;filter:blur(0)}.dgal .in{margin:auto;width:100%;max-width:960px}
    .dgal .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:20px 16px}
    .dgal button{all:unset;cursor:pointer;display:flex;flex-direction:column;gap:2px;transition:transform .2s cubic-bezier(.22,1,.36,1)}.dgal button:hover{transform:translateY(-2px)}
    .dgal img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;object-position:top;border-radius:8px;box-shadow:0 0 0 1px var(--sl-line);margin-bottom:6px;transition:box-shadow .2s}.dgal button:hover img{box-shadow:0 0 0 2px #ffd98a}
    .dgal b{font-weight:600}.dgal span{color:var(--sl-muted);font-size:12px}
    .runcard .secs{display:flex;flex-wrap:wrap;gap:4px;padding-top:6px}.runcard .secs span{font-size:11px;padding:3px 7px;border-radius:999px;background:var(--sl-hover);color:var(--sl-muted);transition:color .2s,box-shadow .2s}.runcard .secs span.now{color:var(--sl-fg);box-shadow:inset 0 0 0 1px #ffd98a}.runcard .secs span.ok{color:var(--sl-fg)}`;
  { const st = document.createElement('style'); st.textContent = OPTEL_CSS + RUN_CSS + DIRECT_CSS; root.appendChild(st); const w = document.createElement('div'); w.className = 'runwrap'; ui.appendChild(w);
    new MutationObserver(syncIcons).observe($('.startwrap'), { childList: true, subtree: true }); new MutationObserver(syncIcons).observe(w, { childList: true }); }

  // a reference opened beside the page: its saved part, found again (its path, else its tag and first words nearest where it was), scrolled to and
  // ringed until the designer presses anywhere. The page may still be rendering: it is looked for again for a few seconds
  async function markSaved(raw) { let w; try { w = JSON.parse(raw); } catch { return; } if (!w?.sel) return;
    const norm = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim(); const top = (el) => el.getBoundingClientRect().top + scrollY;
    const find = () => { let el = null; try { el = document.querySelector(w.sel); } catch {} const k = String(w.text || '').slice(0, 40); if (el && (!k || norm(el).startsWith(k))) return el;
      if (k.length < 12 || !w.tag) return el; return [...document.querySelectorAll(w.tag)].filter((x) => norm(x).startsWith(k) && !ours(x)).sort((a, b) => Math.abs(top(a) - w.y) - Math.abs(top(b) - w.y))[0] || el; };
    let el = null; for (let i = 0; i < 16 && !(el = find()); i += 1) { await new Promise((ok) => setTimeout(ok, 250)); if (forwardedOut) return; }
    if (!el) { scrollTo({ top: Math.max(0, w.y - innerHeight / 3), behavior: 'smooth' }); return; }
    el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight * 0.8 ? 'start' : 'center', behavior: 'smooth' });
    const m = $('.mark'); m.classList.add('on'); const follow = () => { if (!m.classList.contains('on')) return; const b = el.getBoundingClientRect(); Object.assign(m.style, { left: `${b.left - 3}px`, top: `${b.top - 3}px`, width: `${b.width + 6}px`, height: `${b.height + 6}px` }); requestAnimationFrame(follow); }; follow();
    addEventListener('pointerdown', () => m.classList.remove('on'), { once: true, capture: true }); }

  /* ---------- the component canvas ---------- */
  // On a component page of a site (/system/components/<block>: a real page that holds only the block's instances, one per combination of
  // options found on the site's pages) everything around the instances is drawn here and is in neither the page's content nor the site's code:
  // the bar (the way back, one pill per option of the instances shown, On the pages, zoom, docs), the canvas (a dot grid; one frame at real size,
  // or several side by side, fitted) and the docs panel. Each frame is an instance as it is on its page: the page's authored markup (.plain.html)
  // decorated by the site's own pipeline (Milo's loadArea on an area of its own, a <main>, so the site's `main > .section` rules hold as on a
  // page). The picker offers only what the pages use: a site's variants may come with content of their own, so picking a value
  // shows the instance that has it, and a value no page uses is greyed. The frames are page content: comments, tuners and handles work on them
  // as on any page. /system/components is the list. Data: the API's route `components`.
  // the site's page titles and its name, from the component data (components.json: { site, pages: { path: title }, blocks })
  const CV_PAGES = new Proxy({}, { get: (_, p) => CV.data?.pages?.[p] });
  // the canvas chrome: its app bar (the mark
  // or the way back, the name, the variants chip, the options as pills, the zoom), its sheet, its labelled frame with corner marks, its dashed
  // grid of frames, its docs under the canvas and its list of components; in the page (light DOM), marked as ours (data-sl-chrome)
  const CV_PAGE_CSS = `body.sl-cv > main > :not(.sl-cv-stage),body.sl-cv > header,body.sl-cv > footer{display:none!important}
html.sl-cv,body.sl-cv{overflow:hidden!important;overscroll-behavior:none!important}
body.sl-cv > main{display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;min-height:0!important;background:none!important;transform:none!important}
body.sl-cv > main > .sl-cv-stage{display:block!important;margin:0!important;padding:0!important;max-width:none!important}
body.sl-cv{--cv-top:46px;--bd-font:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
.sl-cv-stage{position:fixed!important;z-index:1;left:0;right:0;bottom:0;top:var(--cv-top);overflow:hidden;background-color:#eceef4;background-image:radial-gradient(#cdd2df 1.1px,transparent 1.3px);background-size:18px 18px;touch-action:none;cursor:default;font:12px/1.35 var(--bd-font)}
.sl-cv-stage.panning{cursor:grabbing}
.sl-bd-world{position:absolute;left:0;top:0;transform-origin:0 0;visibility:hidden}
.sl-bd-world.on{visibility:visible}
.sl-bd-wires{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.sl-bd-wires path{fill:none;stroke:#9eacf3;stroke-width:2;stroke-linecap:round;vector-effect:non-scaling-stroke}
.sl-bd-wires path.sel{stroke:#4f69f2}
.sl-bd-wires path.pending{stroke:#ccd2e8}
.sl-bd-node{position:absolute;left:0;top:0;width:200px;box-sizing:border-box;user-select:none;-webkit-user-select:none;font:12px/1.35 var(--bd-font);letter-spacing:0;text-transform:none;color:#353c5c}
.sl-bd-node .sl-bd-lbl{position:relative;display:flex;align-items:center;gap:6px;height:18px;margin:0 0 calc(3px * var(--bdi,1));width:calc(100% * var(--bds,1));transform:scale(var(--bdi,1));transform-origin:0 100%;box-sizing:border-box;padding:0;font:600 12px/18px var(--bd-font);color:#353c5c;white-space:nowrap;font-variant-numeric:tabular-nums;cursor:grab}
.sl-bd-node .sl-bd-lbl > svg{width:14px;height:14px;flex:none;color:#5d6584}
.sl-bd-node .sl-bd-lbl .name{min-width:0;overflow:hidden;text-overflow:ellipsis}
.sl-bd-node .sl-bd-lbl .sp{flex:1}
.sl-bd-node .sl-cv-box{position:relative;display:block;background:#fff;box-shadow:0 0 0 calc(1px * var(--bdi,1)) rgba(20,26,51,.12);cursor:grab;border-radius:0}
.sl-bd-node .sl-cv-clip{position:absolute;inset:0;overflow:hidden;content-visibility:auto}
.sl-bd-node .sl-cv-scaler{position:absolute;left:0;top:0;transform-origin:0 0}
.sl-bd-node.sel .sl-cv-box,.sl-bd-node.sel .sl-bd-card{box-shadow:0 0 0 calc(2px * var(--bdi,1)) #4f69f2,0 calc(12px * var(--bdi,1)) calc(30px * var(--bdi,1)) rgba(20,26,51,.16)}
.sl-bd-node.dragging .sl-cv-box,.sl-bd-node.dragging .sl-bd-card{cursor:grabbing;box-shadow:0 0 0 calc(2px * var(--bdi,1)) #4f69f2,0 calc(22px * var(--bdi,1)) calc(44px * var(--bdi,1)) rgba(20,26,51,.22)}
.sl-bd-node.rejected .sl-cv-box{opacity:.55;filter:grayscale(1)}
.sl-bd-node.skeleton .sl-cv-box{position:absolute!important;visibility:hidden;pointer-events:none}
.sl-bd-node .sl-bd-asm .sl-cv-box{box-shadow:none}
.sl-bd-node .sl-bd-asm{display:block;box-shadow:0 0 0 calc(1px * var(--bdi,1)) rgba(20,26,51,.12);background:#fff}
.sl-bd-node.sel .sl-bd-asm{box-shadow:0 0 0 calc(2px * var(--bdi,1)) #4f69f2}
.sl-bd-card{position:relative;display:block;background:#fff;box-shadow:0 0 0 calc(1px * var(--bdi,1)) rgba(20,26,51,.12);cursor:grab;box-sizing:border-box}
.sl-bd-card[hidden]{display:none}
.sl-bd-skel{aspect-ratio:16/10;padding:12px 14px;display:grid;gap:8px;grid-template-rows:18px 10px 10px minmax(0,1fr) auto;overflow:hidden;cursor:default}
.sl-bd-skel i{display:block;border-radius:3px;background:#e1e4ed}
.sl-bd-skel i:nth-child(1){width:62%}.sl-bd-skel i:nth-child(2){width:88%}.sl-bd-skel i:nth-child(3){width:74%}
.sl-bd-skel::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 20%,#eef0f6 45%,transparent 70%);transform:translateX(-100%);animation:sl-bd-sheen 2.2s cubic-bezier(.16,1,.3,1) infinite;mix-blend-mode:lighten;pointer-events:none}
@keyframes sl-bd-sheen{to{transform:translateX(100%)}}
.sl-bd-skel .what{position:relative;z-index:1;font:400 calc(12px * var(--bdi,1))/1.35 var(--bd-font);color:#5d6584;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.sl-bd-new{display:grid;place-content:center;justify-items:center;gap:10px;padding:18px 16px;aspect-ratio:16/10;text-align:center;font:400 12px/1.4 var(--bd-font);color:#5d6584}
.sl-bd-new b{font:600 13px/1.3 var(--bd-font);color:#141a33}
.sl-bd-node button.sl-bd-go{all:unset;box-sizing:border-box;height:30px;padding:0 12px;border-radius:9px;background:#4f69f2;color:#fff;font:600 12px/30px var(--bd-font);cursor:pointer}
.sl-bd-node button.sl-bd-go:hover{background:#3550d8}
.sl-bd-fail{display:grid;place-content:center;justify-items:center;gap:10px;padding:18px;aspect-ratio:16/10;text-align:center;font:400 12px/1.4 var(--bd-font);color:#353c5c;background:#fff}
.sl-bd-fail svg{width:20px;height:20px;color:#a3241a}
.sl-bd-node button.sl-bd-retry{all:unset;box-sizing:border-box;padding:6px 12px;border-radius:8px;background:#e7ebff;color:#3550d8;font:600 12px/1.2 var(--bd-font);cursor:pointer}
.sl-bd-node.failed .sl-cv-box{position:absolute!important;visibility:hidden}
.sl-bd-port{position:absolute;z-index:2;top:0;width:26px;height:26px;transform:scale(var(--bdi,1));box-sizing:border-box;border-radius:50%;background:#fff;box-shadow:0 0 0 3px #eceef4,inset 0 0 0 1px rgba(20,26,51,.16);display:grid;place-items:center;color:#353c5c}
.sl-bd-port[hidden]{display:none}
.sl-bd-port > svg{width:13px;height:13px}
.sl-bd-port.in{left:calc(-17px * var(--bdi,1) - 13px)}
.sl-bd-port.out{right:calc(-17px * var(--bdi,1) - 13px)}
.sl-bd-port .badge{position:absolute;top:-7px;right:-8px;min-width:17px;height:17px;box-sizing:border-box;padding:0 5px;border-radius:9px;background:#4f69f2;color:#fff;font:700 11px/17px var(--bd-font);text-align:center;font-variant-numeric:tabular-nums;box-shadow:0 0 0 2px #eceef4}
.sl-bd-st{position:relative;flex:none;width:18px;height:18px;border-radius:50%;display:inline-grid;place-items:center;cursor:default;outline:none}
.sl-bd-st svg{width:11px;height:11px}
.sl-bd-st.live{color:#353c5c;background:#fff;box-shadow:inset 0 0 0 1px #dde0ea}
.sl-bd-st.draft{color:#4f5675;background:#e3e6ef}
.sl-bd-st.making{color:#3550d8;background:#e7ebff}
.sl-bd-st.making svg{animation:sl-bd-spin 1.1s linear infinite}
@keyframes sl-bd-spin{to{transform:rotate(360deg)}}
.sl-bd-st.review{color:#8f4300;background:#fcebd2}
.sl-bd-st.approved{color:#17663f;background:#dcf1e5}
.sl-bd-st.rejected{color:#a3241a;background:#fae1de}
.sl-bd-st.saved{color:#2b45c6;background:#e4e9ff}
.sl-bd-st:focus-visible{outline:2px solid #4f69f2;outline-offset:2px}
.sl-bd-node.arrive .sl-cv-box{animation:sl-bd-arrive .5s cubic-bezier(.16,1,.3,1)}
@keyframes sl-bd-arrive{from{opacity:0;transform:translateY(8px) scale(.97)}}
@media (prefers-reduced-motion:reduce){.sl-bd-skel::after,.sl-bd-st.making svg,.sl-bd-node.arrive .sl-cv-box{animation:none}}
.sl-cv-bar,.sl-bd-tools,.sl-bd-menu,.sl-cv-nav,.sl-cv-props{font:13px/1.3 var(--bd-font);-webkit-font-smoothing:antialiased;letter-spacing:normal;text-transform:none;box-sizing:border-box}
.sl-cv-bar *,.sl-bd-tools *,.sl-bd-menu *,.sl-cv-nav *,.sl-cv-props *{box-sizing:border-box;letter-spacing:normal}
.sl-cv-bar{position:fixed;z-index:2147483000;inset:0 0 auto;height:var(--cv-top);display:flex;align-items:center;gap:6px;padding:0 10px;background:#151e42;color:#f2f4fb}
.sl-cv-bar .ib,.sl-cv-nav .ib{all:unset;box-sizing:border-box;position:relative;flex:none;width:32px;height:32px;border-radius:8px;display:grid;place-items:center;cursor:pointer;color:#aeb7da}
.sl-cv-bar .ib:hover,.sl-cv-nav .ib:hover{background:rgba(180,196,255,.10);color:#f2f4fb}
.sl-cv-bar .ib.on{color:#f2f4fb}
.sl-cv-bar .ib svg,.sl-cv-nav .ib svg{width:19px;height:19px}
.sl-cv-bar .mark{flex:none;width:30px;height:30px;border-radius:8px;background:#0d1330;color:#ffd98a;display:grid;place-items:center}
.sl-cv-bar .mark svg{width:16px;height:16px}
.sl-cv-bar .crumbs{display:flex;align-items:center;gap:2px;min-width:0;margin-left:6px;white-space:nowrap}
.sl-cv-bar .crumbs a,.sl-cv-bar .crumbs b{padding:4px 6px;border-radius:8px;font:600 13px/1.3 var(--bd-font);overflow:hidden;text-overflow:ellipsis}
.sl-cv-bar .crumbs a{color:#aeb7da!important;text-decoration:none!important}
.sl-cv-bar .crumbs a:hover{color:#f2f4fb!important;background:rgba(180,196,255,.10)}
.sl-cv-bar .crumbs b{color:#f2f4fb;font-weight:700}
.sl-cv-bar .crumbs .sep{display:inline-grid;color:#737ea9}
.sl-cv-bar .crumbs .sep svg{width:14px;height:14px}
.sl-cv-bar .count{flex:none;margin-left:6px;height:22px;padding:0 9px;border-radius:999px;background:rgba(255,255,255,.07);color:#aeb7da;font:600 12px/22px var(--bd-font);font-variant-numeric:tabular-nums}
.sl-cv-bar .sp{flex:1}
.sl-cv-bar .zoom{display:flex;align-items:center;gap:2px;margin-right:6px;font-variant-numeric:tabular-nums}
.sl-cv-bar .zoom button{all:unset;box-sizing:border-box;height:30px;padding:0 8px;border-radius:8px;cursor:pointer;color:#aeb7da;font:500 13px/30px var(--bd-font)}
.sl-cv-bar .zoom button:hover{color:#f2f4fb;background:rgba(180,196,255,.10)}
.sl-cv-bar .zoom button.on{color:#f2f4fb;font-weight:700}
.sl-cv-bar :focus-visible,.sl-bd-tools :focus-visible,.sl-bd-menu :focus-visible,.sl-cv-nav :focus-visible,.sl-cv-props :focus-visible{outline:2px solid #4f69f2;outline-offset:2px}
.sl-bd-tools{position:fixed;z-index:2147482995;display:flex;align-items:center;gap:2px;padding:4px;border-radius:12px;background:#151e42;border:1px solid rgba(255,255,255,.16);box-shadow:0 10px 28px rgba(13,19,48,.28);color:#f2f4fb;white-space:nowrap}
.sl-bd-tools[hidden]{display:none}
.sl-bd-tools .grp{display:flex;align-items:center}
.sl-bd-tools button{all:unset;box-sizing:border-box;position:relative;width:32px;height:32px;border-radius:8px;display:grid;place-items:center;cursor:pointer;color:#f2f4fb}
.sl-bd-tools button:hover,.sl-bd-tools button.open{background:rgba(180,196,255,.10)}
.sl-bd-tools button svg{width:17px;height:17px}
.sl-bd-tools button.ask svg{color:#ffd98a}
.sl-bd-tools button.chev{width:18px;margin-left:-4px;color:#aeb7da}
.sl-bd-tools button.chev svg{width:12px;height:12px}
.sl-bd-tools button[aria-disabled=true]{cursor:default}
.sl-bd-tools button[aria-disabled=true] svg{opacity:.45}
.sl-bd-tools button[aria-disabled=true]:hover{background:none}
.sl-bd-tools .div{width:1px;height:20px;background:rgba(180,196,255,.16);margin:0 4px}
.sl-bd-menu{position:fixed;z-index:2147482996;min-width:200px;max-width:300px;padding:4px 0;border-radius:12px;background:#151e42;border:1px solid rgba(255,255,255,.16);box-shadow:0 10px 28px rgba(13,19,48,.28);color:#f2f4fb}
.sl-bd-menu button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;padding:8px 14px;cursor:pointer;font:600 13px/1.3 var(--bd-font);color:#f2f4fb}
.sl-bd-menu button:hover{background:rgba(180,196,255,.10)}
.sl-bd-menu button svg{width:15px;height:15px;flex:none;color:#aeb7da}
.sl-bd-menu button small{margin-left:auto;font:400 12px/1.3 var(--bd-font);color:#aeb7da}
.sl-bd-menu button[aria-disabled=true]{cursor:default;color:#737ea9}
.sl-bd-menu button[aria-disabled=true]:hover{background:none}
.sl-bd-menu button.on{background:rgba(180,196,255,.10)}
.sl-bd-menu hr{border:0;border-top:1px solid rgba(180,196,255,.16);margin:4px 0}
.sl-bd-menu p{margin:0;padding:6px 14px 8px;font:400 12px/1.35 var(--bd-font);color:#aeb7da}
.sl-bd-menu input{all:unset;box-sizing:border-box;display:block;width:100%;padding:9px 14px;border-bottom:1px solid rgba(180,196,255,.16);font:400 13px/1.3 var(--bd-font);color:#f2f4fb;caret-color:#ffd98a}
.sl-cv-nav,.sl-cv-props{position:fixed;z-index:2147482990;top:calc(var(--cv-top) + 12px);bottom:12px;width:290px;display:flex;flex-direction:column;overflow:hidden;border-radius:12px;background:#1d2a63;border:1px solid rgba(255,255,255,.16);box-shadow:0 14px 34px rgba(13,19,48,.26);color:#f2f4fb;transition:transform .25s cubic-bezier(.16,1,.3,1),opacity .2s}
.sl-cv-nav{left:12px}
.sl-cv-props{right:12px;overflow:auto;display:block}
.sl-cv-nav.shut{transform:translateX(calc(-100% - 16px));opacity:0;pointer-events:none}
.sl-cv-props.shut{transform:translateX(calc(100% + 16px));opacity:0;pointer-events:none}
.sl-cv-nav .hd,.sl-cv-props .hd{display:flex;align-items:center;gap:4px;padding:10px 8px 10px 14px;border-bottom:1px solid rgba(180,196,255,.16)}
.sl-cv-nav .hd b{flex:1;font:700 14px/1.3 var(--bd-font)}
.sl-cv-nav .ib{width:28px;height:28px}
.sl-cv-nav .ib svg{width:16px;height:16px}
.sl-cv-nav input{all:unset;box-sizing:border-box;display:block;width:100%;padding:9px 14px;border-bottom:1px solid rgba(180,196,255,.16);font:400 13px/1.3 var(--bd-font);color:#f2f4fb;caret-color:#ffd98a}
.sl-cv-nav input::placeholder{color:#737ea9}
.sl-cv-nav input[hidden]{display:none}
.sl-cv-nav .ls{flex:1;overflow:auto;padding:4px 0 10px}
.sl-cv-nav .gr{padding:6px 0}
.sl-cv-nav .gr + .gr{border-top:1px solid rgba(180,196,255,.16)}
.sl-cv-nav .gn{display:block;padding:4px 14px 4px;font:400 12px/1.35 var(--bd-font);color:#aeb7da}
.sl-cv-nav .it{all:unset;box-sizing:border-box;display:block;width:100%;padding:7px 14px;cursor:pointer;font:400 13px/1.3 var(--bd-font);color:#f2f4fb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl-cv-nav .it:hover{background:rgba(180,196,255,.10)}
.sl-cv-nav .it.cur{background:rgba(180,196,255,.10);font-weight:600}
.sl-cv-nav .it.dim{color:#aeb7da}
.sl-cv-nav .muted,.sl-cv-props .muted{margin:8px 14px;font:400 12px/1.35 var(--bd-font);color:#aeb7da}
.sl-cv-props .hd{display:block;padding:12px 14px 10px}
.sl-cv-props .hd b{display:block;font:700 17px/1.3 var(--bd-font);letter-spacing:-.01em}
.sl-cv-props .hd code{display:block;margin-top:2px;font:400 12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#aeb7da}
.sl-cv-props .meta{margin:8px 14px;font:400 12px/1.35 var(--bd-font);color:#aeb7da}
.sl-cv-props p{margin:0 14px;font:400 13px/1.45 var(--bd-font);color:#f2f4fb}
.sl-cv-props section{padding:10px 0;border-top:1px solid rgba(180,196,255,.16)}
.sl-cv-props h4{all:unset;display:block;margin:0 14px 6px;font:400 12px/1.35 var(--bd-font);color:#aeb7da}
.sl-cv-props h4 span{font-variant-numeric:tabular-nums}
.sl-cv-props .row{all:unset;box-sizing:border-box;display:flex;align-items:baseline;justify-content:space-between;gap:8px;width:100%;padding:7px 14px;cursor:pointer;font:400 13px/1.3 var(--bd-font);color:#f2f4fb}
.sl-cv-props .row:hover{background:rgba(180,196,255,.10)}
.sl-cv-props .row.on{background:rgba(180,196,255,.10);font-weight:600}
.sl-cv-props .row.off{color:#737ea9;cursor:default}
.sl-cv-props .row.plain{cursor:default}
.sl-cv-props .row.plain:hover{background:none}
.sl-cv-props .row small{font:400 11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;color:#aeb7da;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:55%}
.sl-cv-props .row small.prose{font:400 12px/1.3 var(--bd-font);white-space:normal}
:is(.sl-cv-bar,.sl-bd-tools,.sl-cv-stage,.sl-cv-nav) [data-tip]::after{content:attr(data-tip);position:absolute;z-index:30;top:calc(100% + 10px);left:50%;transform:translateX(-50%);padding:5px 9px;border-radius:6px;background:#fff;color:#141a33;box-shadow:0 0 0 1px rgba(20,26,51,.16),0 6px 18px rgba(13,19,48,.20);font:500 12px/1.3 var(--bd-font);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .08s linear}
:is(.sl-cv-bar,.sl-bd-tools,.sl-cv-stage,.sl-cv-nav) [data-tip]::before{content:"";position:absolute;z-index:31;top:calc(100% + 6px);left:calc(50% - 4px);width:8px;height:8px;background:#fff;box-shadow:-1px -1px 0 0 rgba(20,26,51,.16);transform:rotate(45deg);opacity:0;pointer-events:none;transition:opacity .08s linear}
:is(.sl-cv-bar,.sl-bd-tools,.sl-cv-stage,.sl-cv-nav) :is([data-tip]:hover,[data-tip]:focus-visible)::after,:is(.sl-cv-bar,.sl-bd-tools,.sl-cv-stage,.sl-cv-nav) :is([data-tip]:hover,[data-tip]:focus-visible)::before{opacity:1;transition-delay:.35s}
:is(.sl-cv-bar,.sl-bd-tools,.sl-cv-stage,.sl-cv-nav) [data-key]::after{content:attr(data-tip) "\\2003" attr(data-key)}
:is(.sl-cv-bar,.sl-cv-nav) [data-tip-align=end]::after{left:auto;right:-4px;transform:none}
.sl-cv-stage .sl-bd-st[data-tip]::after{top:calc(100% + 9px);left:auto;right:-4px;transform:none}
.sl-cv-stage .sl-bd-st[data-tip]::before{top:calc(100% + 5px);left:auto;right:5px}
.sl-cv-stage .sl-bd-lbl[data-tip]::after{top:auto;bottom:calc(100% + 8px);left:-4px;transform:none}
.sl-cv-stage .sl-bd-lbl[data-tip]::before{top:auto;bottom:calc(100% + 4px);left:14px;box-shadow:1px 1px 0 0 rgba(20,26,51,.16)}
.sl-cv-stage .sl-bd-lbl[data-tip]:not(:has(.name:hover)):hover::after,.sl-cv-stage .sl-bd-lbl[data-tip]:not(:has(.name:hover)):hover::before{opacity:0;transition-delay:0s}
.sl-cv-pick{display:flex;flex-direction:column;align-items:center;gap:6px;padding:160px 24px;text-align:center;font:13px/1.45 var(--bd-font);color:#5d6584}
.sl-cv-pick b{font:600 16px/1.3 var(--bd-font);color:#141a33}
/* a frame is a main as on its page: the site's own rules for main (its width, centred by its auto margins, its side padding) hold, so the block
   sits where it sits on the page; only the vertical margins and padding go */
.sl-cv-area{display:flow-root;box-sizing:border-box;margin-top:0;margin-bottom:0;padding-top:0;padding-bottom:0;background:none}
.sl-cv-area > .section{margin-top:0;margin-bottom:0}
.sl-cv-area [data-sl-context],.sl-cv-area .default-content-wrapper:not(:has(> :not([data-sl-context]))){display:none!important}
`;
  const CV_UI_CSS = `.en.review .rv{margin:2px 0 0;color:var(--sl-muted,#ccd0e1);font-style:italic;font-size:12px}.card .plan{margin:6px 0 2px}.card .plan .sw{display:flex;flex-wrap:wrap;gap:6px 10px}.card .plan .sw span{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--sl-muted,#ccd0e1)}.card .plan .sw i{width:14px;height:14px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}.card .plan .bends{margin:6px 0 0;font-size:11.5px;color:var(--sl-muted,#ccd0e1)}
:host([data-cv]) .cards{top:52px;max-height:calc(var(--vh,100vh) / var(--uz,1) - 60px)}:host([data-cv][data-props]) .cards{right:280px}
.card .rk{margin-left:6px;font-size:11px;color:#9fe3b0}.card .rk.leak{color:#ffb27a}
.card .cmpl{display:flex;align-items:center;gap:7px;width:max-content;max-width:calc(100% - 24px);box-sizing:border-box;margin:8px 12px 2px;padding:5px 10px 5px 8px;border:1px solid rgba(180,196,255,.55);border-radius:7px;background:rgba(180,196,255,.12);color:#dfe5ff;font:500 12px/1.2 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;text-decoration:none}
.card .cmpl svg{width:14px;height:14px;flex:none;fill:none;stroke:#b4c4ff;stroke-width:1.3;stroke-linejoin:round}.card .cmpl:hover{background:rgba(180,196,255,.24);border-color:#b4c4ff;color:#fff}.card.min .cmpl{display:none}`;
  { const st = document.createElement('style'); st.textContent = CV_UI_CSS; root.append(st); }
  const CV_MARK = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${[[8, 4], [12, 8], [8, 12], [4, 8]].map(([x, y]) => `M${x} ${y - 2.2}l2.2 2.2-2.2 2.2-2.2-2.2z`).join('')}"/></svg>`;
  const CV_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const cvApplies = (d, v) => Object.entries(d.when || {}).every(([k, ids]) => ids.includes(v[k]));
  const cvVal = (d, id) => d.values.find((v) => v.id === id);
  const cvSave = () => { try { sessionStorage.setItem(`sl:cv:${CV.id}`, JSON.stringify({ picked: CV.picked, zoom: CV.zoom, docs: CV.docs })); } catch {} };
  // Only what the pages use: a block's variants may come with content of their own (one variant reads a category, another an icon,
  // a number and a caption), so a value is a way to the instance that has it, never a class put on another instance's content. A frame is an
  // instance as it is on its page; ⌘-click shows several side by side; a value no page uses is listed, greyed, with the reason.
  const cvWith = (key, v) => CV.b.instances.map((_, i) => i).filter((i) => !CV.b.instances[i].gone && CV.b.instances[i].values[key] === v);
  // the instance with that value that keeps most of the current frame's other values
  function cvNear(key, v) { const cur = CV.b.instances[CV.picked[0] ?? 0].values; let best = null, score = -1;
    for (const i of cvWith(key, v)) { const n = CV.b.dims.filter((d) => d.key !== key && CV.b.instances[i].values[d.key] === cur[d.key]).length; if (n > score) { score = n; best = i; } } return best; }
  // the block's classes on its page: its name, its options' classes, its other classes (one-page fixes)
  function cvClasses(i) { const x = CV.b.instances[i]; const cls = [CV.id, ...x.other]; for (const d of CV.b.dims) { if (!(d.key in x.values)) continue; for (const c of cvVal(d, x.values[d.key])?.classes || []) if (!cls.includes(c)) cls.push(c); } return cls.join(' '); }
  const cvPage = (i) => { const I = CV.b.instances; return I.filter((x) => x.page === I[i].page).length > 1 ? `${I[i].page} · ${cvLabel(I[i].values)}` : I[i].page; };
  const cvLabel = (vals) => CV.b.dims.filter((d) => d.key in vals && vals[d.key] !== d.default).map((d) => cvVal(d, vals[d.key])?.label).filter(Boolean).join(' · ') || 'Default';
  // the section metadata folded into a section's attributes (rendering v2) back into its block, as the site's scripts.js does before Milo
  function cvSection(src) { const s = src.cloneNode(true); const rows = []; const styles = [...s.classList]; if (styles.length) rows.push(['style', styles.join(', ')]);
    for (const [k, v] of Object.entries(s.dataset)) if (v) rows.push([k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`), v]);
    s.removeAttribute('class'); for (const k of Object.keys(s.dataset)) delete s.dataset[k];
    if (rows.length && !s.querySelector(':scope > .section-metadata')) { const m = document.createElement('div'); m.className = 'section-metadata';
      for (const [k, v] of rows) { const r = document.createElement('div'); const a = document.createElement('div'); a.textContent = k; const b = document.createElement('div'); b.textContent = v; r.append(a, b); m.append(r); } s.append(m); }
    return s; }
  // A frame is decorated by the site's own code, as its pages are (any Edge Delivery site, not only Milo). The site's scripts.js is
  // imported by the URL the page loaded it from (the module the page already ran: nothing runs twice). Milo (it exports getLibs): Milo's
  // loadArea. Any other site (the boilerplate's aem.js, or the older lib-franklin.js): the site's decorateMain when scripts.js exports it
  // (buttons, icons, auto blocks, sections, blocks, as its pages get), else decorateSections + decorateBlocks; then loadSections, or loadBlock
  // block by block on an aem.js that has no loadSections.
  let cvRenderer = null;
  async function cvLoader() { if (forwardedOut) return null; if (cvRenderer) return cvRenderer;
    const tag = [...document.querySelectorAll('script[src]')].find((x) => /\/scripts\/scripts\.js(\?|$)/.test(x.src));
    if (forwardedOut) return null;
    const src = tag?.src || new URL('/scripts/scripts.js', location.origin).href; let site = null; try { site = await import(src); } catch {} if (forwardedOut) return null;
    if (typeof site?.getLibs === 'function') { let libs = 'https://main--milo--adobecom.aem.live/libs'; try { libs = site.getLibs() || libs; } catch {}
      if (forwardedOut) return null;
      const milo = await import(`${libs}/utils/utils.js`); if (forwardedOut) return null; cvRenderer = { kind: 'milo', render: (area) => milo.loadArea(area) }; return cvRenderer; }
    let aem = null; for (const f of ['aem.js', 'lib-franklin.js']) { if (forwardedOut) return null; try { aem = await import(new URL(f, src).href); if (forwardedOut) return null; if (aem?.decorateBlock || aem?.decorateBlocks) break; } catch {} aem = null; }
    if (!aem) throw new Error('this site has no Edge Delivery block loader the overlay knows (scripts/aem.js)');
    cvRenderer = { kind: 'aem', render: async (area, blk = CV.id) => {
      // the site's decorateMain as far as it goes (a step may expect the whole page: aem.live's throws on a lone section); if it stops, aem.js
      // finishes only what it left: the sections not decorated yet, and the frame's own block if it is not (never a wrapper: decorateBlocks would
      // take a block's wrapper for a block)
      // a section's metadata as a block (as the canvas copies a section): a site whose code does not read section-metadata (its sections come
      // with their styles as classes, rendering v2) would show it as text; its styles go back on the section as classes, the rest as data
      if (![aem.decorateSections, site?.decorateSections, site?.decorateMain].some((f) => typeof f === 'function' && /section-metadata/.test(String(f)))) {
        const cls = (v) => String(v).toLowerCase().trim().replace(/[^0-9a-z]+/g, '-').replace(/^-+|-+$/g, '');
        for (const m of area.querySelectorAll(':scope > div > .section-metadata')) { const sec = m.parentElement;
          for (const row of m.children) { const k = cls(row.children[0]?.textContent || ''); const v = (row.children[1]?.textContent || '').trim(); if (!k || !v) continue;
            if (k === 'style') sec.classList.add(...v.split(',').map(cls).filter(Boolean)); else sec.dataset[k.replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = v; }
          m.remove(); } }
      if (typeof site?.decorateMain === 'function') { try { await site.decorateMain(area); if (forwardedOut) return; } catch (e) { if (forwardedOut) return; area.dataset.slPartial = String(e?.message || e).slice(0, 120);
        aem.decorateSections?.(area); for (const b of area.querySelectorAll(`.${CSS.escape(blk)}:not([data-block-status])`)) aem.decorateBlock?.(b); } }
      else { aem.decorateButtons?.(area); aem.decorateIcons?.(area); aem.decorateSections?.(area); aem.decorateBlocks?.(area); }
      if (forwardedOut) return; await cvMadeDecorate(area); if (forwardedOut) return; if (typeof aem.loadSections === 'function') await aem.loadSections(area);
      else { aem.updateSectionsStatus?.(area); for (const b of area.querySelectorAll('.block')) { await aem.loadBlock(b); if (forwardedOut) return; } aem.updateSectionsStatus?.(area); } } };
    return cvRenderer; }
  // What a site does to its page after the page has loaded is not done to the frames: an entrance animation that waits for the block to scroll
  // into view (aem.live: .fade-up at opacity 0 until its page-level observer adds .in-view) would leave a frame blank. A frame shows the block's
  // end state: an element of the block at opacity 0 with a transition or an animation gets the in-view classes common on Edge Delivery sites.
  const CV_INVIEW = ['in-view', 'is-visible', 'aos-animate'];
  function cvReveal(f) { const blk = f.area.querySelector(`.${CSS.escape(CV.id)}`); if (!blk) return 0; let n = 0;
    for (const el of [blk, ...blk.querySelectorAll('*')]) { const cs = getComputedStyle(el); if (cs.opacity !== '0' || cs.display === 'none') continue;
      if ((cs.transitionDuration || '0s').split(',').every((x) => parseFloat(x) === 0) && cs.animationName === 'none') continue; el.classList.add(...CV_INVIEW); n += 1; }
    return n; }
  async function cvLoadArea(area) { const r = await cvLoader(); if (forwardedOut || !r) return; await r.render(area); }
  // the page is decorated by the site first (Milo collects main's sections when it starts: the stage joins main only after)
  const cvPageReady = async () => { const done = (m) => m?.querySelector(':scope > .section') && !m.querySelector(':scope > [data-status]') && ![...m.querySelectorAll(':scope > [data-section-status]')].some((x) => x.dataset.sectionStatus !== 'loaded');
    for (let k = 0; k < 60; k += 1) { if (done(document.querySelector('main'))) return; await new Promise((ok) => setTimeout(ok, 250)); } };
  async function cvSource() { const html = await fetch(`${location.pathname.replace(/\/$/, '')}.plain.html`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).catch(() => ''); if (forwardedOut) return [];
    const d = new DOMParser().parseFromString(`<main>${html}</main>`, 'text/html'); return [...d.querySelectorAll('main > div')].filter((s) => s.querySelector(`:scope > .${CSS.escape(CV.id)}`)); }
  function cvFrame(i, vals) { const cls = cvClasses(i, vals), key = `${i}|${cls}`; let f = CV.frames.get(key); if (f) return f;
    const cell = document.createElement('div'); cell.className = 'sl-cv-cell sl-bd-node'; cell.dataset.slBuilding = '';
    cell.innerHTML = '<div class="sl-bd-lbl" data-sl-chrome></div><div class="sl-cv-box"><div class="sl-cv-clip"><div class="sl-cv-scaler"><main class="sl-cv-area"></main></div></div></div><span class="sl-bd-port in" data-sl-chrome hidden></span><span class="sl-bd-port out" data-sl-chrome hidden></span>';
    // the section as on its page, the block alone in view: the section's own text stays, hidden (a site's code and CSS read a section's headings
    // and structure: aem.live's title section makes its first heading the eyebrow); its other blocks go
    if (CV.src[i]?.rendered) { const live = CV.src[i].rendered; const chain = []; for (let n = live.parentElement; n && n.localName !== 'main'; n = n.parentElement) chain.unshift(n);
      // what holds it is there for the site's CSS, not for where its code moved it (a carousel's list translated to its current slide)
      let top = null, at = null; for (const n of chain) { const c = n.cloneNode(false); for (const k of ['transform', 'translate', 'animation']) c.style.setProperty(k, 'none', 'important'); if (!top) top = c; else at.append(c); at = c; } const copy = live.cloneNode(true); copy.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); if (CV.b.instances[i].look) copy.classList.add(CV.b.instances[i].look);
      if (at) at.append(copy); const area = cell.querySelector('.sl-cv-area'); area.id = cvAreaId(i); area.append(top || copy); if (CV.b.frame?.background) cell.querySelector('.sl-cv-box').style.background = CV.b.frame.background;
      f = { key, cell, area, i, vals, cls, ready: Promise.resolve(), done: true, failed: '' }; CV.frames.set(key, f);
      new ResizeObserver(() => { cancelAnimationFrame(cvLayout.raf); cvLayout.raf = requestAnimationFrame(cvLayout); }).observe(area); return f; }
    const sec = cvSection(CV.src[i]); for (const b of [...sec.children]) { if (b.classList.contains(CV.id)) b.className = cls; else if (b.classList.contains('section-metadata')) continue; else if (b.localName === 'div' && b.classList.length) b.remove(); else b.setAttribute('data-sl-context', ''); }
    const area = cell.querySelector('.sl-cv-area'); area.id = cvAreaId(i); area.append(sec); if (CV.b.frame?.background) cell.querySelector('.sl-cv-box').style.background = CV.b.frame.background;
    f = { key, cell, area, i, vals, cls, ready: null, failed: '' }; CV.frames.set(key, f);
    new ResizeObserver(() => { cancelAnimationFrame(cvLayout.raf); cvLayout.raf = requestAnimationFrame(cvLayout); }).observe(area); return f; }
  // ---------- the board (DESIGNER.md "The board", decisions 24 to 30; its look: DESIGN.md and docs/ux) ----------
  // The block canvas became the board: the element it is opened for (its root: the block, or one of its looks with ?sl-root=<class>) and its
  // descendants, each a node that IS the element, drawn live by the site's own code in its frame (cvFrame), square, a hairline edge, nothing on
  // it; its name, type and state in an 18 px row above; round ports outside; plain lines from a parent's out-port to its children's in-ports,
  // in the gaps between rows. Laid out from the window (the root on the left, its children in columns), at real size (the root 288 px wide, a
  // fifth of a 1440 page; a look 200 px), then free to pan, zoom and drag; where nodes were dragged, the connections, reviews and names are kept
  // per site on the server (elements.mjs). Every action on the selection is in one navy toolbar above it. A generation shows its nodes at once
  // as skeletons: one while Stardust plans, then one per look the plan names, each filled when made.
  const BD_W = { root: 288, node: 200 };
  const BD_PAD = 48, BD_BELOW = 120, BD_G = [170, 260], BD_CG = [90, 150], BD_RG = 56;
  const BI = { // the board's icons: one drawn set, 1.6 px strokes on a 24 px grid (docs/ux)
    mark: '<path d="M12 2.5c.6 4.9 2.4 7.4 9.5 9.5-7.1 2.1-8.9 4.6-9.5 9.5-.6-4.9-2.4-7.4-9.5-9.5 7.1-2.1 8.9-4.6 9.5-9.5Z" fill="currentColor"/>',
    ask: '<path d="M12 3.5c.5 4.1 2 6.2 8 8-6 1.8-7.5 3.9-8 8-.5-4.1-2-6.2-8-8 6-1.8 7.5-3.9 8-8Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    block: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 10h10M7 14h6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    look: '<circle cx="6.5" cy="6" r="2.3" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="17.5" cy="6" r="2.3" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="18.5" r="2.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6.5 8.3v1.2c0 2.4 5.5 2.6 5.5 6.7M17.5 8.3v1.2c0 2.4-5.5 2.6-5.5 6.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    live: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/>',
    draft: '<path d="M14.5 5.5 18.5 9.5M5 19l1-4.5L15.8 4.7a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L9.5 18 5 19Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    making: '<path d="M12 4a8 8 0 1 1-8 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    eye: '<path d="M2.8 12s3.3-6 9.2-6 9.2 6 9.2 6-3.3 6-9.2 6-9.2-6-9.2-6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
    check: '<path d="m5.5 12.5 4 4 9-9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    cross: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    save: '<path d="M12 4v10m0 0-4-4m4 4 4-4M5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    code: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    open: '<path d="M13.5 4.5H19.5V10.5M19.5 4.5 11 13M17.5 14v4.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1H10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    compare: '<rect x="3.5" y="5" width="17" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3.5v17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="m8.5 10-2 2 2 2M15.5 10l2 2-2 2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    desktop: '<rect x="3.5" y="5" width="17" height="11.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 20h6M12 16.5V20" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    phone: '<rect x="7" y="3.5" width="10" height="17" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M11 17.5h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    trash: '<path d="M4.5 6.5h15M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.5 6.5l.8 12.1a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12.1M10 10.5v6M14 10.5v6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    stop: '<rect x="7.5" y="7.5" width="9" height="9" rx="1.6" fill="currentColor"/>',
    more: '<circle cx="6" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="18" cy="12" r="1.5" fill="currentColor"/>',
    down: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    chev: '<path d="m9.5 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    panelL: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.5 4.5v15" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    panelR: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M14.5 4.5v15" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    alert: '<path d="M12 4 21 19.5H3L12 4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 10v4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="17" r=".9" fill="currentColor"/>',
    search: '<circle cx="10.5" cy="10.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m15 15 4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    plus: '<path d="M12 5.5v13M5.5 12h13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' };
  const bdSvg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${BI[k] || ''}</svg>`;
  const BD_STATE = { live: ['live', 'Live block'], draft: ['draft', 'Draft'], made: ['draft', 'Made in Stardust, not saved'], making: ['making', 'Making'], review: ['eye', 'Needs review'], approved: ['check', 'Approved'], rejected: ['cross', 'Rejected'], saved: ['save', 'Saved'] };
  const bdRootId = () => (CV.b || CV.id ? `block:${CV.id || 'new'}` : 'block:new');
  // where the board came from in the store's terms: the root it is opened for (positions are kept per root)
  const bdBoardRoot = () => (BD.rootCls ? `look:${CV.id}:${BD.rootCls}` : bdRootId());
  // the site's lineage as the server recorded it (elements.mjs): each made element's node and the node it was made from
  function bdLineage() { const m = new Map(); for (const t of S.threads) for (const e of t.entries) if (e.node && e.from) m.set(e.node, e.from); for (const c of S.site || []) if (c.node && c.from && !m.has(c.node)) m.set(c.node, c.from); return m; }
  // the nodes: { id, kind (block | look | new | making), name, parent, state, frame, i, cls, what, pending }
  function bdModel() { const out = []; const B = CV.b; const I = B?.instances || []; const st = BD.store || { from: {}, review: {}, names: {} }; const lin = bdLineage();
    const asking = [...BD.asked.entries()].filter(([tid]) => S.working[tid]);
    if (!B) { if (CV.fresh) { const busy = asking.length > 0; out.push({ id: 'block:new', kind: busy ? 'making' : 'new', name: 'New block', parent: null, state: busy ? 'making' : 'draft', what: busy ? asking[0][1].text : '' }); } return out; }
    const root = B.made ? 0 : (CV.picked.find((i) => I[i] && !I[i].look && !I[i].gone) ?? I.findIndex((x) => !x.look && !x.gone));
    const rx = I[Math.max(0, root)]; const rootName = st.names[`block:${CV.id}`] || (B.made ? B.name : cvLabel(rx?.values || {}) === 'Default' ? B.name : `${B.name} · ${cvLabel(rx.values)}`);
    out.push({ id: `block:${CV.id}`, kind: 'block', name: rootName, parent: null, state: B.made ? 'made' : 'live', i: Math.max(0, root) });
    const d0 = B.dims?.[0]; const clsOf = (x) => x.look || (B.made ? (x.values.variant === '(none)' ? null : x.values.variant) : null);
    I.forEach((x, i) => { const cls = clsOf(x); if (i === root || x.gone || !cls) return; const id = `look:${CV.id}:${cls}`; const d = CV.drafts?.get(cls);
      // what it was made from: the board's own record, else the server's lineage, else the skeleton's request, else its classes (the look it starts from)
      const fromCls = x.lookFrom || []; const byCls = [...fromCls].reverse().map((c) => `look:${CV.id}:${c}`).find((k) => I.some((y) => `look:${CV.id}:${clsOf(y)}` === k));
      const lk = d0 && cvVal(d0, x.values.variant);
      out.push({ id, kind: 'look', cls, i, name: st.names[id] || d?.title || (lk?.label || cvWords(cls)).replace(/ · new$/, '').replace(/^Default · /, ''), parent: st.from[id] || lin.get(id) || d?.from || byCls || `block:${CV.id}`,
        state: d ? 'making' : st.review[id] || 'draft', skeleton: !!d && !d.css, what: d?.what || '' }); });
    // a request under way that has not named what it makes yet: one pending node under what it was asked from
    for (const [tid, a] of asking) if (![...(CV.drafts?.values() || [])].some((d) => d.thread === tid)) out.push({ id: `pending:${tid}`, kind: 'making', pending: true, tid, name: 'Planning', parent: a.from || out[0].id, state: 'making', what: a.text });
    // the tree: a parent that is not on the board is the root; nothing is its own ancestor
    const ids = new Set(out.map((n) => n.id)); const byId = new Map(out.map((n) => [n.id, n]));
    for (const n of out) { if (n.parent && !ids.has(n.parent)) n.parent = out[0].id; for (let p = byId.get(n.parent), k = 0; p && k < 50; p = byId.get(p.parent), k += 1) if (p === n) { n.parent = out[0].id; break; } }
    // opened on one of its looks: that look is the root, the rest of the tree above it is its breadcrumb
    if (BD.rootCls) { const r = byId.get(`look:${CV.id}:${BD.rootCls}`); if (r) { const keep = new Set([r.id]); let grew = true; while (grew) { grew = false; for (const n of out) if (!keep.has(n.id) && keep.has(n.parent)) { keep.add(n.id); grew = true; } }
      BD.up = []; for (let p = byId.get(r.parent); p; p = byId.get(p.parent)) BD.up.unshift(p); const sub = out.filter((n) => keep.has(n.id)); r.parent = null; return sub; } }
    BD.up = []; return out; }
  const bdKids = (id) => BD.model.filter((n) => n.parent === id);
  const bdNode = (id) => BD.model.find((n) => n.id === id) || null;
  const bdEl = (id) => BD.els.get(id) || null;
  // a frame node's frame (cvFrame), made once per instance and classes
  const bdFrame = (n) => (n.i != null && CV.b?.instances[n.i] ? cvFrame(n.i, CV.b.instances[n.i].values) : null);
  // a node with no frame: a skeleton (being made), the empty new block
  function bdSkel(n) { let el = BD.skels.get(n.id); if (!el) { el = document.createElement('div'); el.className = 'sl-bd-node'; el.dataset.slChrome = ''; el.innerHTML = '<div class="sl-bd-lbl"></div><div class="sl-bd-card"></div><span class="sl-bd-port in"></span><span class="sl-bd-port out"></span>'; BD.skels.set(n.id, el); }
    const card = el.querySelector('.sl-bd-card');
    if (n.kind === 'new') { if (!card.querySelector('#sl-cv-new')) { card.innerHTML = '<main class="sl-cv-area" id="sl-cv-new"><div class="sl-bd-new"><b>A new block</b><span>Say what it is for, what it shows and how it behaves. Stardust makes it in the site\'s design system.</span><button type="button" class="sl-bd-go">Describe the block</button></div></main>'; card.querySelector('.sl-bd-go').onclick = (e) => { e.stopPropagation(); xrAskBar(); }; } }
    else { const what = n.what ? esc(n.what.slice(0, 160)) : 'Being made'; if (card.dataset.what !== what) { card.dataset.what = what; card.innerHTML = `<div class="sl-bd-skel" aria-label="Being made"><i></i><i></i><i></i><i></i><span class="what">${what}</span></div>${n.id === 'block:new' ? '<main class="sl-cv-area" id="sl-cv-new" hidden></main>' : ''}`; } }
    return el; }
  // the label row: the type icon, the name (in full in a tooltip when cut short), the state icon with its words in its tooltip
  // a node's type: a block, a new block's direction (a block too), a variant (of a block, or of a direction)
  const bdIcon = (n) => { if (!n.parent) return n.kind === 'look' ? 'look' : 'block'; const p = bdNode(n.parent); return CV.b?.made && p && !p.parent && !BD.rootCls ? 'block' : 'look'; };
  function bdLabel(el, n) { const lbl = el.querySelector('.sl-bd-lbl'); if (!lbl) return; const [ic, words] = BD_STATE[n.state] || BD_STATE.draft;
    const making = n.state === 'making' ? `Making${n.of ? ` ${n.of}` : ''}` : words; const key = `${n.kind}|${n.name}|${n.state}|${making}|${bdIcon(n)}`; if (lbl.dataset.k === key) return; lbl.dataset.k = key;
    lbl.innerHTML = `${bdSvg(bdIcon(n))}<span class="name">${esc(n.name)}</span><span class="sp"></span><span class="sl-bd-st ${n.state === 'made' ? 'draft' : n.state}" tabindex="0" role="img" aria-label="${esc(making)}" data-tip="${esc(making)}">${bdSvg(ic)}</span>`;
    requestAnimationFrame(() => { const nm = lbl.querySelector('.name'); if (nm && nm.scrollWidth > nm.clientWidth + 1) lbl.dataset.tip = n.name; else delete lbl.dataset.tip; }); }
  // the out-port's badge: a bare number, its words in the tooltip ("3 directions", "2 variants, 1 being made")
  const bdNoun = (n, kids) => { const k = kids.filter((x) => !x.pending && x.state !== 'making').length, m = kids.length - k; const what = CV.b?.made && !n.parent ? 'direction' : 'variant';
    return [k ? `${k} ${what}${k === 1 ? '' : 's'}` : '', m ? `${m} being made` : ''].filter(Boolean).join(', '); };
  function bdPorts(el, n) { const kids = bdKids(n.id); const pin = el.querySelector('.sl-bd-port.in'), pout = el.querySelector('.sl-bd-port.out'); if (!pin || !pout) return;
    pin.hidden = !n.parent; pout.hidden = !kids.length; const ic = bdSvg('block');
    if (pin.dataset.ic !== ic) { pin.dataset.ic = ic; pin.innerHTML = ic; } const words = bdNoun(n, kids); const key = `${ic}|${kids.length}|${words}`;
    if (pout.dataset.k !== key) { pout.dataset.k = key; pout.innerHTML = `${ic}${kids.length ? `<span class="badge" data-tip="${esc(words)}">${kids.length}</span>` : ''}`; } }
  // ---------- frames at node size ----------
  const cvW = () => document.documentElement.clientWidth;
  // a frame's own box (in an assembly it sits with the kept ones)
  const cvBox = (f) => (f.box ||= f.cell.querySelector('.sl-cv-box'));
  // how much smaller a frame is drawn than at its page's width, on screen (the node's size and the board's zoom together)
  const cvScale = (f) => { const r = f.area.getBoundingClientRect().width; return r && f.area.offsetWidth ? r / f.area.offsetWidth : 1; };
  function cvPull(f) { const blk = f.area.querySelector(`.${CSS.escape(CV.id)}`); if (!blk) return; f.area.style.paddingTop = ''; f.area.style.paddingBottom = ''; const z = cvScale(f) || 1;
    const span = () => { const br = blk.getBoundingClientRect(); let top = br.top, bottom = br.bottom;
      for (const n of blk.querySelectorAll('*')) { const r = n.getBoundingClientRect(); if (!r.width || !r.height || (r.top >= top && r.bottom <= bottom) || r.height / z >= innerHeight * 0.9 || n.closest('dialog')) continue;
        const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') continue; top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); } return [top, bottom]; };
    const over = Math.round((f.area.getBoundingClientRect().top - span()[0]) / z); if (over > 0) f.area.style.paddingTop = `${over}px`;
    const need = Math.ceil((span()[1] - f.area.getBoundingClientRect().top) / z) - f.area.offsetHeight; if (need > 0) f.area.style.paddingBottom = `${need}px`; }
  // the frame's height: from the highest to the lowest thing the block draws (cvPull), or, for a block that takes no room and draws nothing in
  // flow, how far its parts reach; at least the block's own least height (components.json `frame`)
  function cvExtent(f) { const fr = CV.b?.frame || {}; if (!f.done) return Math.max(f.area.offsetHeight, fr.minHeight || 0, 120); f.area.style.minHeight = ''; cvPull(f); let h = f.area.offsetHeight;
    if (h < 40) { const top = f.area.getBoundingClientRect().top, z = cvScale(f) || 1;
      for (const n of f.area.querySelectorAll('*')) { const r = n.getBoundingClientRect(); if (!r.width || !r.height || r.height / z >= innerHeight * 0.9) continue; const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.opacity === '0' || cs.display === 'none') continue; h = Math.max(h, (r.bottom - top) / z); } }
    h = Math.max(Math.round(h), fr.minHeight || 0, 24); f.area.style.minHeight = `${h}px`; return h; }
  // a frame drawn at a width: the site's page width scaled down to it
  function bdSizeBox(box, W, w, h) { const sc = box.querySelector('.sl-cv-scaler'); const z = w / W; sc.style.width = `${W}px`; sc.style.transform = `scale(${z})`; box.style.width = `${w}px`; box.style.height = `${Math.max(8, Math.round(h * z))}px`; }
  function cvLayout() { if (!CV.stage || !BD.model.length) return; const W = cvW();
    for (const n of BD.model) { const el = bdEl(n.id); if (!el) continue; const w = n.parent ? BD_W.node : BD_W.root; el.style.width = `${w}px`;
      if (n.frame) { const f = n.frame; const h = cvExtent(f); f.h = h; bdSizeBox(cvBox(f), W, w, h);
        if (!n.parent) for (const a of CV.asm || []) bdSizeBox(a.box, W, w, a.h); } }
    bdPlace(); bdApply(); }
  // ---------- layout: from the window (docs/ux/board.js), then where the creator dragged each node ----------
  const bdW = (id) => bdEl(id)?.offsetWidth || BD_W.node, bdH = (id) => bdEl(id)?.offsetHeight || 140;
  const bdRoom = () => { const sb = CV.stage.getBoundingClientRect(); const l = CV.nav && !CV.nav.classList.contains('shut') ? CV.nav.offsetWidth + 12 : 0, r = CV.props && !CV.props.classList.contains('shut') ? CV.props.offsetWidth + 12 : 0;
    return { w: sb.width, h: sb.height, l, r }; };
  function bdPlace() { const root = BD.model[0]; if (!root || !CV.stage) return; const P = new Map(); const at = BD.store?.at?.[bdBoardRoot()] || {};
    // where the creator put a node stays (per root, on the server); its own children follow it
    const room = bdRoom(); const bw = room.w, usable = Math.max(200, room.h - BD_PAD - BD_BELOW);
    // the root's children: those that have children of their own go last, so their branch grows to the right
    const ch = bdKids(root.id).sort((a, b) => (bdKids(a.id).length ? 1 : 0) - (bdKids(b.id).length ? 1 : 0));
    let lane = null;
    if (!ch.length) P.set(root.id, { x: 0, y: 0 });
    else { const cellW = Math.max(...ch.map((n) => bdW(n.id))), cellH = Math.max(...ch.map((n) => bdH(n.id)));
      const branchW = (n) => { const k = bdKids(n.id); return k.length ? Math.max(...k.map((x) => bdW(x.id))) : 0; }; const deepest = Math.max(0, ...ch.map(branchW));
      const widthFor = (cols, g, cg) => BD_PAD + bdW(root.id) + g + cols * cellW + (cols - 1) * cg + (deepest ? g + deepest : 0) + BD_PAD;
      // as many rows as fit above the toolbar; more rows only if the columns would not fit the width
      let rows = Math.max(1, Math.min(ch.length, Math.floor((usable + BD_RG) / (cellH + BD_RG)))); let cols = Math.ceil(ch.length / rows);
      const gridFits = (c) => BD_PAD + bdW(root.id) + BD_G[0] + c * cellW + (c - 1) * BD_CG[0] + BD_PAD <= bw;
      while (rows < ch.length && !gridFits(cols)) { rows += 1; cols = Math.ceil(ch.length / rows); }
      // spare width opens the gaps, up to a limit
      const spare = Math.max(0, bw - widthFor(cols, BD_G[0], BD_CG[0])), gens = deepest ? 2 : 1;
      const g = Math.min(BD_G[1], BD_G[0] + spare * 0.6 / gens), cg = cols > 1 ? Math.min(BD_CG[1], BD_CG[0] + spare * 0.4 / (cols - 1)) : BD_CG[0];
      const used = Math.min(rows, ch.length), gridH = used * cellH + (used - 1) * BD_RG; const x0 = bdW(root.id) + g;
      ch.forEach((n, i) => { const c = Math.floor(i / rows), r = i % rows; P.set(n.id, { x: x0 + c * (cellW + cg), y: r * (cellH + BD_RG), col: c }); });
      // the root level with the middle of what can be seen of its children
      P.set(root.id, { x: 0, y: Math.max(0, Math.min(gridH, usable) / 2 - bdH(root.id) / 2) });
      // a branch's own children: a column to its right, from its row down (and theirs, further right)
      const branch = (n, cw) => { const kept = at[n.id], o = kept ? { x: kept[0], y: kept[1] } : P.get(n.id); let y = o.y; for (const k of bdKids(n.id)) { P.set(k.id, { x: o.x + cw + g, y }); y += bdH(k.id) + 40; branch(k, bdW(k.id)); } };
      for (const n of ch) branch(n, cellW);
      lane = { gutter: x0 - g * 0.4, cg }; }
    // a node dragged is free: its lines run straight to it
    for (const n of BD.model) { const el = bdEl(n.id); if (!el) continue; const p = P.get(n.id) || { x: 0, y: 0 }; const kept = at[n.id]; const x = kept ? kept[0] : p.x, y = kept ? kept[1] : p.y;
      el.style.left = `${x}px`; el.style.top = `${y}px`; el.dataset.col = p.col ?? ''; el.dataset.free = kept || BD.free?.has(n.id) ? '1' : ''; }
    BD.lane = lane; if (!BD.touched) bdHome(); }
  // the board's extent, its nodes' boxes
  const bdBox = (ids = BD.model.map((n) => n.id)) => { const els = ids.map(bdEl).filter(Boolean); if (!els.length) return null;
    return { x0: Math.min(...els.map((e) => e.offsetLeft)), y0: Math.min(...els.map((e) => e.offsetTop)), x1: Math.max(...els.map((e) => e.offsetLeft + e.offsetWidth)), y1: Math.max(...els.map((e) => e.offsetTop + e.offsetHeight)) }; };
  // it opens at real size, centred when it fits, from the left when it does not
  // zoom is said against the element itself: 100% is a node drawn at its real size (the selected one, else the root); the board's own
  // layout draws nodes at a fraction of it (a 1440 px block in a 288 px node: 20%)
  const bdReal = (id) => { const el = id && bdEl(id); const sc = el?.querySelector(':scope > .sl-cv-box .sl-cv-scaler'); const W = parseFloat(sc?.style.width || '') || cvW(); const w = el ? bdCard(el).offsetWidth : 0; return W && w ? W / w : 1; };
  const bdRef = () => (BD.sel && bdNode(BD.sel) ? BD.sel : BD.model[0]?.id);
  const bdMaxS = () => 2 * Math.max(1, ...BD.model.map((n) => bdReal(n.id)));
  // a node at its real size, centred in the room beside the panels, its top under the bar
  function bdRealSize(id = bdRef()) { const el = id && bdEl(id); if (!el) return; const room = bdRoom(); const s = bdReal(id); const c = bdCard(el); const w = c.offsetWidth * s;
    const aw = room.w - room.l - room.r; BD.fit = false; BD.view = { s, x: room.l + Math.max(24, (aw - w) / 2) - (el.offsetLeft + c.offsetLeft) * s, y: 32 - el.offsetTop * s }; }
  function bdHome() { const b = bdBox(); if (!b) return; const room = bdRoom(); const usable = room.h - BD_PAD - BD_BELOW; const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const aw = room.w - room.l - room.r; BD.fit = false; BD.view = { s: 1, x: room.l + (w + 2 * BD_PAD + 60 <= aw ? (aw - w) / 2 : BD_PAD + 30) - b.x0, y: (h <= usable ? BD_PAD + (usable - h) / 2 : BD_PAD) - b.y0 }; }
  // Fit: all of it, beside the open panels and above the toolbar, never larger than real size
  function bdFitTo(ids, max = 1) { const b = bdBox(ids); if (!b) return; const room = bdRoom(); const pad = 40, w = room.w - room.l - room.r - 2 * pad, h = room.h - BD_BELOW - 2 * 24;
    const bw = b.x1 - b.x0 + 60, bh = b.y1 - b.y0 + 24; const s = Math.max(0.05, Math.min(max, w / bw, h / bh));
    BD.view = { s, x: room.l + pad + (w - bw * s) / 2 - (b.x0 - 30) * s, y: 24 + 21 * s + Math.max(0, (h - bh * s) / 2) - b.y0 * s }; }
  const bdSkelCard = (what) => { const c = document.createElement('div'); c.className = 'sl-bd-card'; c.dataset.slChrome = ''; c.dataset.what = what; c.innerHTML = `<div class="sl-bd-skel" aria-label="Being made"><i></i><i></i><i></i><i></i><span class="what">${what}</span></div>`; return c; };
  // a node's element as drawn: its assembly, its skeleton or failure card, else its frame
  const bdCard = (el) => el.querySelector(':scope > .sl-bd-asm') || ((el.classList.contains('skeleton') || el.classList.contains('failed') || !el.querySelector(':scope > .sl-cv-box')) ? el.querySelector(':scope > .sl-bd-card') : el.querySelector(':scope > .sl-cv-box')) || el;
  // ---------- drawing: the world's transform, the lines, the ports, the selection toolbar ----------
  const bdPortXY = (id, side) => { const el = bdEl(id); const pt = el?.querySelector(`.sl-bd-port.${side}`); if (!el || !pt) return null; return { x: el.offsetLeft + pt.offsetLeft + pt.offsetWidth / 2, y: el.offsetTop + pt.offsetTop + pt.offsetHeight / 2 }; };
  const bdCurve = (a, b) => { const dx = Math.max(40, (b.x - a.x) / 2); return `C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`; };
  function bdPath(p, n) { const a = bdPortXY(p.id, 'out'), b = bdPortXY(n.id, 'in'); if (!a || !b) return ''; const ne = bdEl(n.id), pe = bdEl(p.id);
    // a child beyond the first column: the line runs in the gap between rows, so it never passes behind another node
    if (BD.lane && !ne.dataset.free && !pe.dataset.free && !p.parent && +ne.dataset.col > 0) { const lane = ne.offsetTop - BD_RG / 2, gx = BD.lane.gutter, ex = ne.offsetLeft - BD.lane.cg * 0.6;
      return `M${a.x} ${a.y} ${bdCurve(a, { x: gx, y: lane })} L ${ex} ${lane} ${bdCurve({ x: ex, y: lane }, b)}`; }
    return `M${a.x} ${a.y} ${bdCurve(a, b)}`; }
  function bdApply() { const world = CV.stage?.querySelector('.sl-bd-world'); if (!world) return; const v = BD.view;
    world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.s})`; world.classList.add('on');
    // names, states, ports, lines and edges keep Stardust's own sizes at any zoom: only the elements are drawn larger or smaller
    world.style.setProperty('--bds', String(v.s)); world.style.setProperty('--bdi', String(1 / v.s));
    for (const n of BD.model) { const el = bdEl(n.id); if (!el) continue; const c = bdCard(el);
      for (const pt of el.querySelectorAll(':scope > .sl-bd-port')) pt.style.top = `${(c.offsetTop || 21) + (c.offsetHeight || 40) / 2 - 13}px`; }
    const sel = BD.sel; CV.stage.querySelector('.sl-bd-wires').innerHTML = BD.model.filter((n) => n.parent && bdEl(n.parent)).map((n) => { const p = bdNode(n.parent);
      const cls = n.state === 'making' ? 'pending' : sel === p.id ? 'sel' : ''; return `<path class="${cls}" d="${bdPath(p, n)}"/>`; }).join('');
    const z = CV.bar?.querySelector('.zoom [data-zoom="real"]'); if (z) { z.textContent = `${Math.round((v.s / bdReal(bdRef())) * 100)}%`; z.title = 'Real size: the selected element as it is drawn on the site'; z.classList.toggle('on', !BD.fit); CV.bar.querySelector('.zoom [data-zoom="fit"]')?.classList.toggle('on', BD.fit); }
    bdToolsPlace(); }
  // after a pan or a zoom settles, what is pinned to the frames (comments, the selection) is placed again
  const bdSettled = () => { clearTimeout(bdSettled.t); bdSettled.t = setTimeout(() => { if (CV.on) remeasure(); }, 140); };
  // ---------- the board's nodes, in place ----------
  function bdRender() { if (!CV.on || !CV.stage) return; const world = CV.stage.querySelector('.sl-bd-world'); if (!world) return;
    const model = bdModel(); const was = new Set(BD.model.map((n) => n.id)); BD.model = model; const keep = new Set();
    for (const n of model) { const f = n.kind === 'block' || n.kind === 'look' ? bdFrame(n) : null; n.frame = f; const el = f ? f.cell : bdSkel(n); keep.add(el);
      if (f) { el.dataset.id = n.id; f.node = n.id; }
      el.dataset.id = n.id; if (el.parentElement !== world) world.append(el); if (BD.els.get(n.id) !== el) { if (was.has(n.id) && BD.els.get(n.id)) el.classList.add('arrive'); BD.els.set(n.id, el); }
      el.classList.toggle('skeleton', !!n.skeleton); el.classList.toggle('rejected', n.state === 'rejected'); el.classList.toggle('sel', BD.sel === n.id);
      if (f) { const what = esc((n.what || 'Being made').slice(0, 160)); let sk = el.querySelector(':scope > .sl-bd-card:not(.fail)');
        if (n.skeleton && (!sk || sk.dataset.what !== what)) { sk?.remove(); el.insertBefore(bdSkelCard(what), el.querySelector(':scope > .sl-bd-port')); } else if (!n.skeleton && sk) sk.remove(); }
      bdLabel(el, n); }
    // the making count ("Making 2 of 3") of the looks a run plans together
    { const groups = new Map(); for (const n of model) if (n.state === 'making') { const tid = n.tid || CV.drafts?.get(n.cls)?.thread || ''; groups.set(tid, [...(groups.get(tid) || []), n]); }
      for (const g of groups.values()) g.forEach((n, k) => { n.of = `${k + 1} of ${g.length}`; bdLabel(bdEl(n.id), n); }); }
    for (const n of model) bdPorts(bdEl(n.id), n);
    // an assembly: the blocks kept above this one, in the root's element, one column with no gap
    const rootEl = bdEl(model[0]?.id); if (rootEl && model[0].frame) { const own = cvBox(model[0].frame); let wrap = rootEl.querySelector(':scope > .sl-bd-asm');
      if ((CV.asm || []).length) { if (!wrap) { wrap = document.createElement('div'); wrap.className = 'sl-bd-asm'; rootEl.insertBefore(wrap, own); } wrap.replaceChildren(...CV.asm.map((a) => a.box), own); }
      else if (wrap) { rootEl.insertBefore(own, wrap); wrap.remove(); } }
    for (const [id, el] of BD.els) if (!keep.has(el) || !model.some((n) => n.id === id)) { if (!keep.has(el)) el.remove(); BD.els.delete(id); }
    for (const [id, el] of BD.skels) if (!keep.has(el)) { el.remove(); BD.skels.delete(id); }
    for (const el of [...world.querySelectorAll(':scope > .sl-bd-node')]) if (!keep.has(el)) el.remove();
    if (BD.sel && !bdNode(BD.sel)) BD.sel = null;
    cvLayout(); bdBar(); bdKeepFrom();
    // what was just asked for or made comes into view, beside the node it came from (the board moves, never its zoom up)
    const fresh = was.size ? model.filter((n) => !was.has(n.id)) : []; if (fresh.length && BD.touched) { bdReveal([...new Set(fresh.flatMap((n) => [n.id, n.parent].filter(Boolean)))]); bdApply(); } }
  function bdReveal(ids) { const b = bdBox(ids); if (!b) return; const room = bdRoom(); const v = BD.view; const L = room.l + 40, R = room.w - room.r - 40, T = 40, B = room.h - BD_BELOW;
    const x0 = b.x0 * v.s + v.x, x1 = b.x1 * v.s + v.x, y0 = b.y0 * v.s + v.y, y1 = b.y1 * v.s + v.y;
    if (x1 - x0 > R - L || y1 - y0 > B - T) { bdFitTo(ids, v.s); return; }
    let dx = 0, dy = 0; if (x1 > R) dx = R - x1; if (x0 + dx < L) dx = L - x0; if (y1 > B) dy = B - y1; if (y0 + dy < T) dy = T - y0; v.x += dx; v.y += dy; if (dx || dy) BD.fit = false; }
  // the connections the board drew from what it knows are kept, so it comes back as it was whatever is recorded later
  function bdKeepFrom() { if (!BD.store) return; const add = {}; for (const n of BD.model) if (n.kind === 'look' && n.parent && n.state !== 'making' && !BD.store.from[n.id] && !BD.saidFrom.has(n.id)) { BD.saidFrom.add(n.id); add[n.id] = n.parent; }
    if (Object.keys(add).length) bdStore({ from: add }); }
  function bdStore(patch) { if (!BD.store || forwardedOut) return; const r = bdBoardRoot(); const s = BD.store;
    if (patch.at) s.at = { ...s.at, [r]: { ...(s.at[r] || {}), ...patch.at } }; for (const k of ['from', 'review', 'names']) if (patch[k]) { s[k] = { ...s[k] }; for (const [id, v] of Object.entries(patch[k])) { if (v == null) delete s[k][id]; else s[k][id] = v; } }
    api('elements/save', { root: r, ...patch }).then((x) => { if (x?.error) console.warn('[stardust live] the board was not kept', x.error); }).catch(() => {}); }
  // One request for the frames: every node's frame decorated by the site's own code (cvLoadArea), then drawn at its size
  async function cvShow() { if (!CV.stage) return; const gen = ++CV.gen; bdRender(); const list = BD.model.map((n) => n.frame).filter(Boolean); CV.shown = list;
    for (const f of list) if (!f.ready) f.ready = cvLoadArea(f.area).catch((e) => { f.failed = String(e?.message || e); }).then(() => { f.done = true; });
    cvLayout(); await Promise.all(list.map((f) => f.ready)); if (forwardedOut || gen !== CV.gen) return; const I = CV.b?.instances || [];
    for (const f of list) if (!f.revealed) { f.revealed = true; cvReveal(f); } for (const f of list) delete f.cell.dataset.slBuilding;
    // a look with behaviour: its scripts ran when its change was applied, before its frame existed; they run again now that it is drawn
    for (const f of list) { const lk = I[f.i]?.look; if (lk && !f.scripted) { f.scripted = true; cvLookScripts(lk); } }
    // a frame the site's code did not draw: a card that says so, and Try again
    for (const f of list) { const b = f.area.querySelector(`.${CSS.escape(CV.id)}`); const bad = f.failed || !b || b.dataset.failed; f.cell.classList.toggle('failed', !!bad);
      let card = f.cell.querySelector(':scope > .sl-bd-card.fail'); if (bad && !card) { card = document.createElement('div'); card.className = 'sl-bd-card fail'; card.dataset.slChrome = '';
        card.innerHTML = `<div class="sl-bd-fail">${bdSvg('alert')}<span>The site's code did not draw this block${f.failed ? `: ${esc(f.failed.slice(0, 80))}` : ''}.</span><button type="button" class="sl-bd-retry">Try again</button></div>`;
        card.querySelector('.sl-bd-retry').onclick = (e) => { e.stopPropagation(); CV.frames.delete(f.key); f.cell.remove(); cvShow(); }; f.cell.insertBefore(card, f.cell.querySelector(':scope > .sl-bd-port')); } else if (!bad && card) card.remove(); }
    bdRender(); render(); }
  // ---------- the pointer: a node selects and drags (by its card, or by its label while Select picks parts); the board pans; ⌘/pinch zooms ----------
  function bdSelect(id) { BD.sel = id && bdNode(id) ? id : null; for (const [k, el] of BD.els) el.classList.toggle('sel', k === BD.sel); bdTools(); bdApply(); if (XR?.bar) xrAskBarScope(); }
  function bdWire() { const st = CV.stage; if (!st || st.dataset.wired) return; st.dataset.wired = '1';
    st.addEventListener('pointerdown', (e) => { if (e.button !== 0 || forwardedOut) return; const el = e.target.closest?.('.sl-bd-node'); const onLabel = !!e.target.closest?.('.sl-bd-lbl');
      if (e.target.closest?.('button, a, input, textarea, [tabindex]:not(.sl-bd-st)') && !e.target.closest('.sl-bd-lbl')) return;
      // a node: selected, and dragged once the pointer moves (while Select is on, its card is the page's: its parts are picked, the label drags)
      if (el && el.dataset.id && (onLabel || !(S.select || S.comments || S.save || S.edit))) { e.preventDefault(); const id = el.dataset.id; bdSelect(id);
        const sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop; let moved = false; st.setPointerCapture(e.pointerId);
        const move = (m) => { if (!moved && Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) < 4) return; moved = true; el.classList.add('dragging'); el.dataset.free = '1'; (BD.free ||= new Set()).add(id);
          el.style.left = `${ox + (m.clientX - sx) / BD.view.s}px`; el.style.top = `${oy + (m.clientY - sy) / BD.view.s}px`; bdApply(); };
        const up = () => { st.removeEventListener('pointermove', move); st.removeEventListener('pointerup', up); st.removeEventListener('pointercancel', up); el.classList.remove('dragging');
          if (moved) { BD.touched = true; bdStore({ at: { [id]: [Math.round(el.offsetLeft), Math.round(el.offsetTop)] } }); track('board', { dragged: true }); cvLayout(); bdSettled(); } };
        st.addEventListener('pointermove', move); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); return; }
      if (el) return;
      // the board: it pans; a click on it (no move) clears the selection
      const sx = e.clientX, sy = e.clientY, ox = BD.view.x, oy = BD.view.y; let moved = false; st.setPointerCapture(e.pointerId);
      const move = (m) => { if (!moved && Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) > 3) { moved = true; st.classList.add('panning'); } if (!moved) return; BD.touched = true; BD.fit = false; BD.view.x = ox + m.clientX - sx; BD.view.y = oy + m.clientY - sy; bdApply(); };
      const up = () => { st.classList.remove('panning'); if (!moved) bdSelect(null); else bdSettled(); st.removeEventListener('pointermove', move); st.removeEventListener('pointerup', up); st.removeEventListener('pointercancel', up); };
      st.addEventListener('pointermove', move); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); });
    st.addEventListener('wheel', (e) => { if (forwardedOut) return; e.preventDefault(); BD.touched = true; BD.fit = false;
      if (e.ctrlKey || e.metaKey) { const b = st.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; const s = Math.min(bdMaxS(), Math.max(0.05, BD.view.s * Math.exp(-e.deltaY * 0.01)));
        BD.view.x = px - (px - BD.view.x) * s / BD.view.s; BD.view.y = py - (py - BD.view.y) * s / BD.view.s; BD.view.s = s; }
      else { BD.view.x -= e.deltaX; BD.view.y -= e.deltaY; }
      bdApply(); bdSettled(); }, { passive: false });
    // a link inside a frame does not leave the board
    st.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && a.closest('.sl-cv-area')) e.preventDefault(); }, true); }
  // ---------- the selection toolbar: every action on the selected element, icon-only, each named in a tooltip (docs/ux/seltools.js) ----------
  const BD_TOOLS = { block: ['ask', 'view', 'open', '|', 'more'], made: ['ask', 'view', 'open', 'review', '|', 'code', '|', 'more'], look: ['ask', 'view', 'compare', 'open', 'review', '|', 'code', 'del', '|', 'more'], making: ['stop', '|', 'del', 'more'], new: ['ask', '|', 'more'] };
  const bdKind = (n) => (n.kind === 'block' ? (CV.b?.made ? 'made' : 'block') : n.state === 'making' ? 'making' : n.kind);
  // what a tool cannot do yet says why, in its tooltip (it stays where it will be)
  const bdWhyNot = (k, n) => (k === 'stop' ? 'Stopping is not there yet: what Stardust makes ends by itself' : k === 'del' && n.kind === 'look' && CV.b?.made && n.state !== 'making' ? 'A look of a new block goes with a revision of it: ask Stardust to take it out' : k === 'del' && n.kind === 'making' && !n.pending ? 'It goes once made: then delete it' : '');
  function bdTools() { let t = BD.tools; if (!t) { t = document.createElement('div'); t.className = 'sl-bd-tools'; t.dataset.slChrome = ''; t.setAttribute('role', 'toolbar'); t.hidden = true; document.body.append(t); BD.tools = t;
      t.addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (!b) return; e.stopPropagation(); if (b.getAttribute('aria-disabled') === 'true') return; bdAct(b.dataset.t, b); }); }
    const n = BD.sel && bdNode(BD.sel); bdMenuClose(); if (!n || !CV.on) { t.hidden = true; return; }
    const btn = (k, icon, tip, cls = '') => { const why = bdWhyNot(k, n); return `<button type="button" class="${cls}" data-t="${k}" aria-label="${esc(why || tip)}" data-tip="${esc(why || tip)}"${why ? ' aria-disabled="true"' : ''}>${bdSvg(icon)}</button>`; };
    const menu = (k, icon, tip, cls = '') => `<span class="grp">${btn(k, icon, tip, cls)}<button type="button" class="chev" data-t="${k}:menu" aria-label="${esc(tip)}: choices" data-tip="${esc(tip)}: choices" aria-haspopup="menu">${bdSvg('down')}</button></span>`;
    const P = { ask: menu('ask', 'ask', 'Ask', 'ask'), view: menu('view', 'desktop', 'Desktop view'), compare: btn('compare', 'compare', 'Compare with what it came from'), open: btn('open', 'open', 'Open in a tab'),
      review: menu('review', 'eye', 'Review'), code: btn('code', 'code', 'Save code'), del: btn('del', 'trash', 'Delete'), stop: btn('stop', 'stop', 'Stop making'), more: btn('more', 'more', 'More') };
    t.innerHTML = (BD_TOOLS[bdKind(n)] || BD_TOOLS.block).map((k) => (k === '|' ? '<span class="div"></span>' : P[k])).join(''); t.setAttribute('aria-label', `Selected: ${n.name}`); t.hidden = false; bdToolsPlace(); }
  // just above the selected element (over its label row), within the window
  function bdToolsPlace() { const t = BD.tools; if (!t || t.hidden) return; const el = BD.sel && bdEl(BD.sel); if (!el) { t.hidden = true; return; } const c = bdCard(el).getBoundingClientRect(); const top = c.top;
    t.style.left = `${Math.max(12, Math.min(innerWidth - t.offsetWidth - 12, c.left + c.width / 2 - t.offsetWidth / 2))}px`; t.style.top = `${Math.max(54, top - t.offsetHeight - 34 * BD.view.s - 4)}px`; }
  function bdMenuClose() { BD.menu?.remove(); BD.menu = null; BD.tools?.querySelectorAll('button.open').forEach((b) => b.classList.remove('open')); }
  function bdMenu(from, html, wire) { const was = BD.menu?.dataset.from === from.dataset.t; bdMenuClose(); if (was) return; const m = document.createElement('div'); m.className = 'sl-bd-menu'; m.dataset.slChrome = ''; m.dataset.from = from.dataset.t; m.setAttribute('role', 'menu'); m.innerHTML = html; document.body.append(m); BD.menu = m; from.classList.add('open');
    const r = from.getBoundingClientRect(); m.style.left = `${Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left - 6))}px`; m.style.top = `${r.bottom + 8}px`;
    m.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.getAttribute('aria-disabled') === 'true') return; e.stopPropagation(); wire(b.dataset.m, b, m); }); m.querySelector('button:not([aria-disabled]), input')?.focus(); }
  addEventListener('pointerdown', (e) => { if (BD.menu && !e.composedPath().some((x) => x === BD.menu || x === BD.tools)) bdMenuClose(); }, true);
  addEventListener('keydown', (e) => { if (BD.menu && e.key === 'Escape') { e.stopPropagation(); bdMenuClose(); } }, true);
  const bdHref = (id) => { const u = new URL(location.href); u.hash = ''; for (const k of ['sl-at', 'sl-new-block', 'sl-for', 'sl-ask', 'sl-root']) u.searchParams.delete(k); u.searchParams.set('sl-component', CV.id);
    const n = bdNode(id); const cls = n?.cls || (id.startsWith('look:') ? id.split(':')[2] : null); if (cls) u.searchParams.set('sl-root', cls); return `${u.pathname}${u.search}`; };
  // the changes that make a look of one of the site's blocks: this page's and the site's
  const bdLookChanges = (cls) => ({ own: proposals().filter((p) => p.reach?.look?.class === cls && p.reach.block === CV.id && shownOf(p)).map((p) => p.id), site: (S.site || []).filter((c) => c.look?.class === cls && c.block === CV.id && c.shown !== false).map((c) => c.proposalId) });
  function bdAct(k, b) { const n = bdNode(BD.sel); if (!n) return; track('board', { tool: k, kind: n.kind });
    if (k === 'ask') { if (XR.bar) xrAskBarClose(); xrAskBar(); return; }
    if (k === 'ask:menu') return bdMenu(b, `<button type="button" data-m="change">${bdSvg('ask')}Change it</button><button type="button" data-m="variants">${bdSvg('look')}Make variants of it</button><button type="button" data-m="block">${bdSvg('plus')}A new block</button>`, (m) => { bdMenuClose();
      if (m === 'block') { location.href = cvNavNew(); return; } if (XR.bar) xrAskBarClose(); xrAskBar(); const inp = XR.bar?.querySelector('input'); if (inp && m === 'variants') { inp.value = `Make 3 variants of ${n.name}: `; inp.setSelectionRange(inp.value.length, inp.value.length); } });
    if (k === 'view' || k === 'view:menu') return bdMenu(b, `<button type="button" data-m="desktop" class="on">${bdSvg('desktop')}Desktop<small>as on a page ${cvW()} px wide</small></button><button type="button" data-m="phone" aria-disabled="true">${bdSvg('phone')}Phone<small>with the page frames</small></button>`, () => bdMenuClose());
    if (k === 'compare') { const ids = [n.id, n.parent].filter(Boolean); BD.touched = true; BD.fit = false; bdFitTo(ids, 2); bdApply(); bdSettled(); return; }
    if (k === 'open') { const href = bdHref(n.id); if (!window.open(href, '_blank')) location.href = href; return; }
    if (k === 'review' || k === 'review:menu') { const cur = BD.store?.review?.[n.id] || ''; const row = (v, ic, label) => `<button type="button" data-m="${v}"${cur === v ? ' class="on"' : ''}>${bdSvg(ic)}${label}</button>`;
      return bdMenu(b, `${row('approved', 'check', 'Approve')}${row('review', 'eye', 'Needs changes')}${row('rejected', 'cross', 'Reject')}${cur ? `<hr><button type="button" data-m="">${bdSvg('draft')}Back to draft</button>` : ''}`, (m) => { bdMenuClose(); bdStore({ review: { [n.id]: m || null } }); bdRender(); bdTools(); }); }
    if (k === 'code') { bdSelect(null); $('.views')?.click(); toast('Saving a version writes the block\'s code: Save in Versions.', 5000); return; }
    if (k === 'del') { if (n.pending) { BD.asked.delete(n.tid); bdSelect(null); bdRender(); return; } if (n.kind !== 'look') return; const ch = bdLookChanges(n.cls);
      const map = Object.fromEntries(ch.own.map((id) => [id, false])); for (const c of S.site || []) if (ch.site.includes(c.proposalId) && !map[c.proposalId]) { c.shown = false; removePatch(c.proposalId); }
      if (ch.own.length) setShown(map); if (ch.site.length) api('show', { shown: Object.fromEntries(ch.site.map((id) => [id, false])) }).catch(() => {});
      bdStore({ at: { [n.id]: null } }); bdSelect(null); CV.lookKey = undefined; cvLooks(); toast(`${n.name} is off the board: its change is switched off (Versions keeps it).`, 5000); return; }
    if (k === 'more') { const asm = (CV.asm || []).length && !n.parent;
      return bdMenu(b, `<input type="text" aria-label="Its name" value="${esc(n.name)}" spellcheck="false"><button type="button" data-m="name">${bdSvg('draft')}Rename<small>↵</small></button><button type="button" data-m="copy">${bdSvg('open')}Copy its address</button>${asm ? `<button type="button" data-m="alone">${bdSvg('block')}Show ${esc(CV.b?.name || 'it')} alone</button>` : ''}<button type="button" data-m="dup" aria-disabled="true">${bdSvg('look')}Duplicate<small>not yet</small></button>`, (m, _b, menu) => {
        if (m === 'name') { const v = menu.querySelector('input').value.trim(); bdMenuClose(); bdStore({ names: { [n.id]: v && v !== n.name ? v : null } }); bdRender(); bdTools(); }
        else if (m === 'copy') { bdMenuClose(); navigator.clipboard?.writeText(new URL(bdHref(n.id), location.href).href).then(() => toast('Its address is copied.', 2500)).catch(() => toast(new URL(bdHref(n.id), location.href).href, 6000)); }
        else if (m === 'alone') { bdMenuClose(); CV.asm = []; cvShow(); } }); }
  }
  // the rename field: Enter keeps the name
  addEventListener('keydown', (e) => { const inp = BD.menu && e.target === BD.menu.querySelector('input'); if (!inp) return; e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); BD.menu.querySelector('[data-m="name"]').click(); } }, true);
  // ---------- the top bar: the panels' buttons, the mark, the way back and the root last, what the board holds, the zoom ----------
  function bdBar() { const bar = CV.bar; if (!bar) return; let from = null; try { from = JSON.parse(sessionStorage.getItem('sl:cv-from') || 'null'); } catch {}
    let tab = false; try { tab = sessionStorage.getItem('sl:cv-tab') === '1'; } catch {}
    const sep = `<span class="sep" aria-hidden="true">${bdSvg('chev')}</span>`; const here = { path: location.pathname, title: CV_PAGES[location.pathname] || cvPageName(location.pathname.replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/') };
    const back = from?.path && !from.path.startsWith('/system/') ? from : here;
    const crumbs = [`<a class="sl-cv-back" href="${esc(back.path)}" title="${esc(tab && back === from ? `Back to ${back.title}: its tab (this one closes)` : `Back to ${back.title}`)}">${esc(back.title)}</a>`];
    let name = '', count = '';
    if (!CV.b && CV.fresh) { name = 'New block'; count = 'Not made yet'; }
    else if (!CV.b && CV.id) { name = cvWords(CV.id); count = 'Reading this page…'; }
    else if (!CV.b) { name = CV.data ? 'Components' : 'Blocks'; count = CV.data ? `${Object.keys(CV.data.blocks).length} components` : ''; }
    else { const root = BD.model[0]; name = (CV.asm || []).length && !BD.rootCls ? `Assembled: ${[...CV.asm.map((a) => a.name), root?.name || CV.b.name].join(' · ')}` : root?.name || CV.b.name;
      for (const p of BD.up || []) crumbs.push(`<a href="${esc(bdHref(p.id))}" data-root="${esc(p.cls || '')}">${esc(p.name)}</a>`);
      const all = BD.model.slice(1); const looks = all.filter((x) => !x.pending && x.state !== 'making'), dirs = CV.b.made && !BD.rootCls ? looks.filter((x) => x.parent === root?.id).length : 0, vars = looks.length - dirs, making = all.length - looks.length;
      count = [dirs ? `${dirs} direction${dirs === 1 ? '' : 's'}` : '', vars ? `${vars} variant${vars === 1 ? '' : 's'}` : '', making ? `making ${making}` : ''].filter(Boolean).join(' · '); }
    const navOn = !!CV.nav && !CV.nav.classList.contains('shut'), propsOn = !!CV.props && !CV.props.classList.contains('shut');
    const html = `<button type="button" class="ib sl-cv-navtg${navOn ? ' on' : ''}" aria-label="Blocks panel" data-tip="Blocks panel" data-key="${CV_MAC ? '⌘' : 'Ctrl'}\\" aria-expanded="${navOn}">${bdSvg('panelL')}</button><span class="mark" aria-hidden="true">${bdSvg('mark')}</span>
      <nav class="crumbs" aria-label="Where this board starts">${[...crumbs, `<b aria-current="page">${esc(name)}</b>`].join(sep)}</nav>${count ? `<span class="count">${esc(count)}</span>` : ''}<span class="sp"></span>
      ${CV.b ? `<div class="zoom" role="group" aria-label="Zoom"><button type="button" data-zoom="fit"${BD.fit ? ' class="on"' : ''}>Fit</button><button type="button" data-zoom="real"${BD.fit ? '' : ' class="on"'} title="Real size: the selected element as it is drawn on the site">${Math.round((BD.view.s / bdReal(bdRef())) * 100)}%</button></div>` : ''}
      <button type="button" class="ib sl-cv-navtg sl-cv-proptg${propsOn ? ' on' : ''}" aria-label="Properties panel" data-tip="Properties panel" data-key="${CV_MAC ? '⌘' : 'Ctrl'}." data-tip-align="end" aria-expanded="${propsOn}">${bdSvg('panelR')}</button>`;
    if (bar.dataset.html === html) return; bar.dataset.html = html; bar.innerHTML = html;
    bar.querySelector('.sl-cv-navtg:not(.sl-cv-proptg)').onclick = () => cvNavSet(CV.nav?.classList.contains('shut')); bar.querySelector('.sl-cv-proptg').onclick = () => cvPropsSet(CV.props?.classList.contains('shut'));
    bar.querySelectorAll('[data-zoom]').forEach((z) => { z.onclick = () => { BD.touched = true; if (z.dataset.zoom === 'fit') { bdFitTo(); BD.fit = true; } else { bdRealSize(); } track('board', { zoom: z.dataset.zoom }); bdApply(); bdSettled(); }; });
    bar.querySelectorAll('[data-root]').forEach((a) => { a.onclick = (e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); bdRoot(a.dataset.root || null); }; }); }
  // the board opened one level up (a crumb), or on a look: in place, the address following
  function bdRoot(cls) { BD.rootCls = cls; BD.touched = false; BD.free = new Set(); try { const u = new URL(location.href); if (cls) u.searchParams.set('sl-root', cls); else u.searchParams.delete('sl-root'); history.pushState({ slCv: CV.id, root: cls }, '', `${u.pathname}${u.search}`); } catch {} bdSelect(null); cvShow(); }
  // the thread's node: the board's node its target is in
  const bdClsOf = (n) => { const x = n && n.i != null ? CV.b?.instances[n.i] : null; const d = CV.b?.dims?.[0]; return x && d ? (cvVal(d, x.values.variant)?.classes || []).filter((c) => c !== CV.id) : []; };
  const bdNodeOf = (t) => targetOf(t)?.closest?.('.sl-bd-node')?.dataset.id || null;
  // a request for new things (variants, looks, directions, a block): its node is set at once, a skeleton, until the plan names what it makes
  const BD_GEN = /\b(variants?|looks?|directions?|versions?|alternatives?|options|takes?|explorations?)\b|\bnew block\b|\banother\b/i;
  function cvBar() { bdBar(); }
  // The docs under the canvas: the name and its facts; Description, Usage, Voice; the content it takes; Options (every value, what it does,
  // which pages use it); Parts; Motion; Alternatives. From the block's manifest, and only what it has
  // The block's properties in a panel over the right of the canvas (prototype, 2026-12-13), the navigator's mirror: what the block is, how
  // to use it, its variants (one picked from here), its parts; the canvas holds only the frames. It folds away (its button in the bar, ⌘.).
  const cvPropsOpen = () => { try { return localStorage.getItem('sl:cv-props') === '1'; } catch { return false; } }; // folded until opened
  function cvPropsSet(open) { try { localStorage.setItem('sl:cv-props', open ? '1' : '0'); } catch {} CV.props?.classList.toggle('shut', !open); if (open) host.setAttribute('data-props', ''); else host.removeAttribute('data-props');
    bdBar(); if (BD.fit && CV.stage) { bdFitTo(); bdApply(); } }
  function cvProps() { if (CV.props || forwardedOut) return; const p = document.createElement('aside'); p.className = `sl-cv-props${cvPropsOpen() ? '' : ' shut'}`; p.dataset.slChrome = ''; p.setAttribute('aria-label', 'Properties'); CV.props = p; document.body.append(p); cvPropsSet(cvPropsOpen()); cvDocs(); }
  addEventListener('keydown', (e) => { if (CV.on && CV.props && (e.metaKey || e.ctrlKey) && e.key === '.') { e.preventDefault(); cvPropsSet(CV.props.classList.contains('shut')); } }, true);
  function cvDocs() { const pp = CV.props; if (pp) { pp.innerHTML = cvPropsHtml(); pp.querySelectorAll('[data-pick]').forEach((el) => { el.onclick = () => { const i = Number(el.dataset.pick); const x = CV.b?.instances[i]; if (!x) return; const cls = x.look || (CV.b.made && i ? x.values.variant : null);
    if (cls) { bdSelect(`look:${CV.id}:${cls}`); return; } CV.picked = [i]; cvSave(); BD.touched = false; cvShow(); cvDocs(); }; }); } }
  // The virtual component view: ?sl-component=<block> on any page of any EDS site, with no component page prepared. Only this page
  // (no scan of the site: reading every page is a burst a production CDN may refuse): the block's instances in this page's
  // authored markup (.plain.html, one request), one per combination of its classes, each decorated by the site's own code in its frame; a block
  // the site's code builds (nested in another block, an auto block) is in no authored markup, so this page's rendered instances stand in, each a
  // copy of the block as the page shows it inside empty copies of what holds it (its wrapper, the block it is nested in, its section), so the
  // site's CSS for it still applies. Nothing is written. Variants are the class combinations on this page; the docs are the block's
  // manifest.json when the site has one. Comments made here belong to this page.
  const cvWords = (s) => { const w = String(s || '').replace(/^ev-/, '').replace(/[-/]+/g, ' ').trim(); return w ? w[0].toUpperCase() + w.slice(1) : ''; };
  const cvPageName = (p) => CV_PAGES[p] || (p === '/' ? 'Home' : cvWords(p.split('/').filter(Boolean).slice(-2).join(' ')));
  // The site's block library (detected on an Edge Delivery host, main--<repo>--<owner>.aem.page / .aem.live; nowhere else). The
  // project's public Sidekick config says where a library plugin lives; else the convention, /tools/sidekick/library.json. Its rows name a
  // block and the document that shows its variants with sample content. Read once per tab (two small requests at most).
  async function libDetect() { const m = /^([a-z0-9-]+)--([a-z0-9-]+)--([a-z0-9-]+)\.aem\.(page|live)$/.exec(location.hostname); if (!m) return null;
    const key = `sl:lib:${location.origin}`; try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c) { S.lib = c.blocks ? { blocks: new Map(c.blocks), url: c.url } : null; return S.lib; } } catch {}
    let url = '/tools/sidekick/library.json'; try { const cfg = await fetch(`https://admin.hlx.page/sidekick/${m[3]}/${m[2]}/${m[1]}/config.json`).then((r) => (r.ok ? r.json() : null)); if (forwardedOut) return null; const pl = (cfg?.plugins || []).find((x) => /library/i.test(`${x.id || ''} ${x.title || ''}`)); if (pl?.url) url = pl.url; } catch {} if (forwardedOut) return null;
    let rows = []; try { const u = new URL(url, location.origin); if (u.origin === location.origin) rows = (await fetch(u.href).then((r) => (r.ok ? r.json() : null)))?.data || []; } catch {} if (forwardedOut) return null;
    const blocks = rows.filter((x) => x?.path && x?.name).map((x) => [String(x.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), String(x.path).replace(/\.html$/, '')]);
    S.lib = blocks.length ? { blocks: new Map(blocks), url } : null; try { sessionStorage.setItem(key, JSON.stringify(S.lib ? { blocks, url } : {})); } catch {} return S.lib; }
  const plainOf = (x) => `${x === '/' ? '/index' : x.replace(/(.)\/$/, '$1')}.plain.html`;
  // a block's library sections: the site's component page, or its library document; read once per tab
  const libSecs = new Map();
  async function libSections(block) { if (libSecs.has(block)) return libSecs.get(block); const path = (CV.on && CV.id === block && CV.b && !CV.b.virtual ? CV.b.path : null) || (CV.links?.has(block) ? `/system/components/${block}` : S.lib?.blocks?.get(block)); if (!path) return null;
    const text = await fetch(plainOf(path)).then((r) => (r.ok ? r.text() : '')).catch(() => ''); if (forwardedOut) return null; const d = new DOMParser().parseFromString(`<main>${text}</main>`, 'text/html');
    const secs = [...d.querySelectorAll('main > div')].filter((x) => x.querySelector(`:scope > .${CSS.escape(block)}`)); const meta = d.querySelector('.library-metadata');
    const desc = meta && [...meta.children].find((r) => /^description$/i.test(r.children[0]?.textContent.trim() || ''))?.children[1]?.textContent.trim();
    const out = { path, secs, desc }; libSecs.set(block, out); return out; }
  // A block's instances as the page renders them, one per instance: not a carousel's clones nor a hidden copy, and a block the site's code
  // builds inside a block of the same name (a grid's cards) stands for that block. An instance is known across tabs by its place in this
  // list (?sl-at=<n>): the canvas runs on the same page, so it finds the same element there.
  // how many variants: distinct combinations of values (several instances may show one variant with other content)
  function cvNVar(instances) { return new Set((instances || []).map((x) => JSON.stringify(x.values))).size; }
  function cvIsBlock(el, name) { return el.classList?.[0] === name || el.dataset?.blockName === name; }
  function cvCanon(el, name) { let top = el; for (let x = el.parentElement?.closest(`.${CSS.escape(name)}`); x; x = x.parentElement?.closest(`.${CSS.escape(name)}`)) if (cvIsBlock(x, name)) top = x; return top; }
  function cvRendered(name) { return [...document.querySelectorAll(`main .${CSS.escape(name)}`)].filter((el) => cvIsBlock(el, name) && !el.closest('.sl-cv-stage, .is-clone, [aria-hidden="true"]') && cvCanon(el, name) === el); }
  function cvAt(el, name) { if (!el) return null; const i = cvRendered(name).indexOf(cvCanon(el, name)); return i < 0 ? null : i; }
  // a part in a frame of the canvas stands for the same part of the instance on the page (same place in the block)
  function cvLiveOf(el) { if (!el?.closest?.('.sl-cv-stage')) return el; const area = el.closest('main.sl-cv-area'); const live = CV.b?.instances?.[Number(/^sl-cv-(\d+)$/.exec(area?.id || '')?.[1])]?.live; if (!live) return null;
    const root = area.querySelector(`.${CSS.escape(CV.id)}`); if (!root?.contains(el)) return null; const path = []; for (let x = el; x !== root; x = x.parentElement) path.unshift([...x.parentElement.children].indexOf(x));
    let y = live; for (const k of path) { y = y?.children[k]; if (!y) return null; } return y; }
  // the address of a block's canvas, on the instance it was opened from
  function cvHref(name, el) { if (CV.links?.has(name)) return `/system/components/${name}`; const u = new URL(location.href); u.hash = ''; u.searchParams.delete('sl-at'); u.searchParams.set('sl-component', name);
    const at = cvAt(cvLiveOf(el), name); if (at != null) u.searchParams.set('sl-at', String(at)); return `${u.pathname}${u.search}`; }
  async function cvVirtual(block) { await libDetect(); if (forwardedOut) return { b: null }; if (S.lib?.blocks?.has(block)) { const lib = await libSections(block); if (forwardedOut) return { b: null }; if (lib?.secs.length) return cvFromLibrary(block, lib); } const here = location.pathname.replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/'; const plain = `${here === '/' ? '/index' : here}.plain.html`;
    const [text, man] = await Promise.all([fetch(plain).then((r) => (r.ok ? r.text() : '')).catch(() => ''), fetch(`/blocks/${block}/manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)]); if (forwardedOut) return { b: null };
    const src = [], instances = []; const runtime = new Set(['block', ...CV_INVIEW]); const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();
    const add = (sig, source, { live, rendered = false, page, from = here } = {}) => { const x = { from, page: page || cvPageName(from), values: { variant: sig || '(none)' }, other: [], rendered }; if (live) Object.defineProperty(x, 'live', { value: live }); src.push(source); instances.push(x); };
    // the page's instances: the authored ones (in a section of their own, as in the page's markup) and the ones the site's code builds inside
    // another block (a carousel's cards)
    const all = cvRendered(block); const top = all.filter((el) => !el.parentElement.closest('.block, [data-block-status], [data-block]')); const built = all.filter((el) => !top.includes(el));
    // authored: each from the page's markup (decorated afresh in its frame), matched to its rendered self by its classes, else by its place
    if (text) { const d = new DOMParser().parseFromString(`<main>${text}</main>`, 'text/html'); const used = new Set(); const dup = new Set(); let k = 0;
      for (const sec of d.querySelectorAll('main > div')) for (const b of sec.querySelectorAll(`:scope > .${CSS.escape(block)}`)) { const cls = [...b.classList].filter((c) => c !== block); const sig = cls.join(' ');
        const live = top.find((el) => !used.has(el) && cls.every((c) => el.classList.contains(c))) || top.filter((el) => !used.has(el))[0] || null; if (live) used.add(live); k += 1;
        const key = `${sig}|${words(b)}`; if (dup.has(key)) continue; dup.add(key); add(sig, sec, { live }); } }
    if (!instances.length) for (const el of top) add([...el.classList].filter((c) => c !== block && !runtime.has(c)).join(' '), { rendered: el }, { live: el, rendered: true });
    // built by the site's code: as the page shows it, named after where it lives; its variant is its modifier class (teaser--card → card),
    // the same variant as an authored one when the words are the same
    { const dup = new Set(); for (const el of built) { const mods = [...el.classList].map((c) => (c.startsWith(`${block}--`) ? c.slice(block.length + 2) : null)).filter(Boolean);
        const sig = (mods.length ? mods : [...el.classList].filter((c) => c !== block && !runtime.has(c) && !c.startsWith(`${block}__`))).join(' ');
        const key = `${sig}|${words(el)}`; if (dup.has(key)) continue; dup.add(key); const holder = el.parentElement.closest('.block, [data-block-status], [data-block]'); const h = el.querySelector('h1, h2, h3, h4, h5, h6');
        add(sig, { rendered: el }, { live: el, rendered: true, page: `${cvPageName(here)} · in ${holder ? pnHuman(blockName(holder)) || 'a block' : 'a block'}${h ? ` · ${words(h).slice(0, 40)}` : ''}` }); } }
    // not on this page: drawn from the authored markup of the site's pages that have it (the site's map, CV.where), up to three, each instance
    // named after its page; their pictures addressed from that page
    if (!instances.length) for (const p of (CV.where?.[block] || []).filter((x) => x !== here).slice(0, 3)) { const t = await fetch(pvPlain(p)).then((r) => (r.ok ? r.text() : '')).catch(() => ''); if (forwardedOut) return { b: null }; if (!t) continue;
      const d = new DOMParser().parseFromString(`<main>${t}</main>`, 'text/html'); const base = new URL(p, location.origin); const dup = new Set();
      d.querySelectorAll('img[src], source[srcset]').forEach((m) => { if (m.hasAttribute('src')) m.setAttribute('src', new URL(m.getAttribute('src'), base).pathname + new URL(m.getAttribute('src'), base).search); if (m.hasAttribute('srcset')) m.setAttribute('srcset', m.getAttribute('srcset').split(',').map((x) => { const [u, w] = x.trim().split(/\s+/); try { const v = new URL(u, base); return `${v.origin === location.origin ? `${v.pathname}${v.search}` : v.href}${w ? ` ${w}` : ''}`; } catch { return x; } }).join(', ')); });
      for (const sec of d.querySelectorAll('main > div')) for (const b of sec.querySelectorAll(`:scope > .${CSS.escape(block)}`)) { const sig = [...b.classList].filter((c) => c !== block).join(' '); const key = `${sig}|${words(b)}`; if (dup.has(key)) continue; dup.add(key); add(sig, sec, { from: p }); } }
    if (!instances.length) return { b: null };
    const sigs = [...new Set(instances.map((x) => x.values.variant))];
    const values = sigs.map((sig) => ({ id: sig, label: sig === '(none)' ? 'Default' : cvWords(sig.replace(/ /g, ' · ')), classes: sig === '(none)' ? [] : sig.split(' '), doc: man?.variants?.[sig === '(none)' ? 'default' : sig] || undefined }));
    const doc = Object.fromEntries(['kind', 'role', 'anatomy', 'content', 'motion', 'tone', 'choose_when', 'avoid_when', 'alternatives'].filter((k) => man?.[k]).map((k) => [k, man[k]]));
    return { b: { name: cvWords(block), path: location.pathname, virtual: true, dims: [{ key: 'variant', name: 'Variant', values, default: '' }], instances, used: instances.map((x) => x.values), usedOn: [...new Set(instances.map((x) => x.from))], doc }, src }; }
  // a virtual canvas from the site's library document: every variant it shows, with its sample content; changes may reach the block or a variant
  function cvFromLibrary(block, lib) { const src = [], instances = [], seen = new Set();
    for (const sec of lib.secs) for (const b of sec.querySelectorAll(`:scope > .${CSS.escape(block)}`)) { const sig = [...b.classList].filter((c) => c !== block).join(' '); if (seen.has(sig)) continue; seen.add(sig); src.push(sec);
      instances.push({ from: lib.path, page: 'Library', values: { variant: sig || '(none)' }, other: [] }); }
    const values = instances.map((x) => { const sig = x.values.variant; return { id: sig, label: sig === '(none)' ? 'Default' : cvWords(sig.replace(/ /g, ' · ')), classes: sig === '(none)' ? [] : sig.split(' ') }; });
    return { b: { name: cvWords(block), path: lib.path, library: true, dims: [{ key: 'variant', name: 'Variant', values, default: '' }], instances, used: instances.map((x) => x.values), usedOn: [lib.path], doc: lib.desc ? { role: lib.desc } : {} }, src }; }
  // New looks on the canvas. A look Stardust made (a variant of one class: reach.look) is drawn as an instance of its own: a copy of the instance
  // it started from (look.from, that one's classes) with the look's class added, listed with the block's variants as new, for as long as a change
  // of it is on (this page's or the site's). Its frame is sl-cv-look-<class>, so a comment on it keeps its name whatever order the looks come in;
  // a look switched off leaves the picker and the view (its index stays, so the others keep theirs) and comes back with its change.
  const cvAreaId = (i) => (CV.b.made ? (i ? `sl-cv-new-${CV.b.instances[i].values.variant}` : 'sl-cv-new') : CV.b.instances[i]?.look ? `sl-cv-look-${CV.b.instances[i].look}` : `sl-cv-${i}`);
  // the block's looks as the canvas knows them (its variants' classes, the new looks too): a new one must be none of them
  const cvKnownLooks = (block) => (CV.on && CV.id === block && CV.b ? [...new Set(CV.b.dims.flatMap((d) => d.values.flatMap((v) => v.classes || [])))] : []);
  function cvLookList() { const out = new Map(); const add = (r, id) => { if (!P[id] || r?.level !== 'variant' || r.block !== CV.id || !r.look?.class || out.has(r.look.class)) return; out.set(r.look.class, r.look); };
    for (const pr of proposals()) add(pr.reach, pr.id); for (const c of S.site) add(c, c.proposalId);
    // planned, being made: on the look it was asked from
    for (const [cls, d] of CV.drafts || []) if (!out.has(cls) && !CV.b?.made) out.set(cls, { class: cls, note: d.what, from: d.fromCls || [], draft: true });
    return out; }
  function cvLooks() { if (!CV.on || !CV.b || !CV.src || CV.b.dims?.[0]?.key !== 'variant') return; const looks = cvLookList(); const key = [...looks.keys()].join(); if (key === (CV.lookKey ?? '')) return; CV.lookKey = key;
    const I = CV.b.instances, d = CV.b.dims[0]; const sig = (x) => [...(cvVal(d, x.values.variant)?.classes || [])].sort().join(' ');
    for (const [cls, lk] of looks) { if (I.some((x) => x.look === cls)) continue; const from = [...(lk.from || [])].sort().join(' ');
      let bi = I.findIndex((x) => !x.gone && sig(x) === from); if (bi < 0) bi = I.findIndex((x) => !x.look); if (bi < 0 || !CV.src[bi]) continue; const b = I[bi];
      const id = [...(cvVal(d, b.values.variant)?.classes || []), cls].join(' '); if (!cvVal(d, id)) d.values.push({ id, label: `${cvWords(cls)} · new`, classes: id.split(' '), doc: lk.note || undefined, look: cls });
      const x = { from: b.from, page: `${b.page} · new look`, values: { ...b.values, variant: id }, other: b.other, rendered: b.rendered, look: cls, lookFrom: [...(lk.from || [])] }; I.push(x); CV.src.push(CV.src[bi]); }
    for (const x of I) if (x.look) x.gone = !looks.has(x.look); for (const v of d.values) if (v.look) v.gone = !looks.has(v.look);
    const keep = CV.picked.filter((i) => !I[i]?.gone); if (keep.length !== CV.picked.length) { CV.picked = keep.length ? keep : [0]; cvSave(); } if (CV.stage) cvShow(); cvDocs(); }
  // the changes of a look that carry a script, applied again (taken off and put back, so the script runs on the frames there now)
  function cvLookScripts(cls) { const all = [...proposals().map((pr) => ({ id: pr.id, ops: pr.ops, reach: pr.reach })), ...S.site.map((c) => ({ id: c.proposalId, ops: c.ops, reach: c }))]; const done = new Set();
    for (const x of all) { if (done.has(x.id) || !P[x.id] || x.reach?.look?.class !== cls) continue; done.add(x.id);
      for (const o of x.ops || []) if (o.op === 'script') { const el = document.createElement('script'); el.setAttribute('data-sl-patch', x.id); el.textContent = `(function(PATCH_ID){ var __id=PATCH_ID; window.__smPatches=window.__smPatches||{}; window.__smPatches[__id]=window.__smPatches[__id]||{}; ${o.js}\n})(${JSON.stringify(x.id)})`; document.body.appendChild(el); P[x.id].nodes?.push(el); } } }
  // a look just made: added to what is in view (the instance it came from, and the looks made with it)
  function cvLookShow(cls) { cvLooks(); if (CV.b?.instances.some((x) => x.look === cls)) cvShow(); }
  // the frame of the look a thread works on: its block there
  const lookEl = (t) => { const lk = CV.on && lookOf(t); return lk ? document.querySelector(`#sl-cv-look-${CSS.escape(lk.class)} .${CSS.escape(CV.id)}`) : null; };
  // Is a change kept to its reach? Every variant of the block in the library is rendered out of sight once, by the
  // site's own code; the change is taken off and put back, and each variant's computed styles are compared. The card says which variants it
  // reached: at variant level, the ones that are not this variant are a leak (a variant whose classes include this one's), at block level all count.
  const REACH_PROPS = ['display', 'position', 'width', 'height', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right', 'font-size', 'font-weight', 'font-family', 'line-height', 'letter-spacing', 'text-transform', 'text-align', 'color', 'background-color', 'background-image', 'border-top-width', 'border-top-color', 'border-radius', 'box-shadow', 'gap', 'grid-template-columns', 'flex-direction', 'justify-content', 'align-items', 'opacity', 'transform', 'aspect-ratio', 'object-fit'];
  const probes = new Map();
  async function reachProbes(block) { if (probes.has(block)) return probes.get(block); const job = (async () => { const lib = await libSections(block); if (forwardedOut || !lib?.secs.length) return [];
      let holder = document.getElementById('sl-reach-probe'); if (!holder) { holder = document.createElement('div'); holder.id = 'sl-reach-probe'; holder.setAttribute('aria-hidden', 'true'); holder.style.cssText = `position:absolute;left:-30000px;top:0;width:${document.documentElement.clientWidth}px;visibility:hidden;pointer-events:none`; document.body.append(holder); }
      const out = []; const seen = new Set(); const r = await cvLoader(); if (forwardedOut || !r) return out;
      for (const sec of lib.secs) { if (forwardedOut) return out; const b0 = sec.querySelector(`:scope > .${CSS.escape(block)}`); const cls = [...b0.classList].filter((c) => c !== block); const sig = cls.join(' '); if (seen.has(sig)) continue; seen.add(sig);
        const area = document.createElement('main'); area.className = 'sl-cv-area'; const s2 = cvSection(sec); for (const b of [...s2.children]) { if (b.classList.contains(block)) continue; if (b.classList.contains('section-metadata')) continue; if (b.localName === 'div' && b.classList.length) b.remove(); else b.setAttribute('data-sl-context', ''); }
        area.append(s2); holder.append(area); try { await r.render(area, block); } catch {} if (forwardedOut) return out; out.push({ area, classes: cls, label: cls.length ? cvWords(sig.replace(/ /g, ' · ')) : 'Default' }); }
      return out; })(); probes.set(block, job); return job; }
  const reachSnap = (area) => [...area.querySelectorAll('*')].slice(0, 900).map((n) => { const cs = getComputedStyle(n); return REACH_PROPS.map((k) => cs.getPropertyValue(k)).join('|'); });
  const twoFrames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  async function reachCheck(pr) { const r = pr?.reach; if (!r || !/^(block|variant)$/.test(r.level) || !P[pr.id] || !libHas(r.block)) return null;
    const list = await reachProbes(r.block); if (forwardedOut || !list.length) return null;
    removePatch(pr.id, true); await twoFrames(); if (forwardedOut) return null; const before = list.map((x) => reachSnap(x.area));
    applyPatch({ id: pr.id, ops: pr.ops, level: r.level }, true); await twoFrames(); if (forwardedOut) return null; const after = list.map((x) => reachSnap(x.area));
    return list.map((x, i) => ({ label: x.label, classes: x.classes, changed: before[i].length !== after[i].length || before[i].some((v, k) => v !== after[i][k]), meant: r.level === 'block' || (r.classes || []).every((c) => x.classes.includes(c)) && (r.classes || []).length === x.classes.length })); }
  const reachNote = (pr) => { const res = S.reachRes?.[pr.id]; if (!res) return ''; const n = res.length, hit = res.filter((x) => x.changed);
    if (pr.reach?.level === 'block') return `<span class="rk">Reaches ${hit.length} of ${n} variants</span>`;
    const leak = hit.filter((x) => !x.meant); return leak.length ? `<span class="rk leak">Also changes ${esc(leak.map((x) => x.label).join(', '))}</span>` : `<span class="rk">Only this variant · checked on ${n}</span>`; };
  // the way back from a canvas Stardust opened in its own tab: the page's tab again, this one closed (the extension knows which tab opened it;
  // without it, the window that opened this one); a canvas reached otherwise goes back by its link, in this tab
  document.addEventListener('click', (e) => { const a = e.composedPath().find((n) => n.classList?.contains?.('sl-cv-back')); if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    let tab = false; try { tab = sessionStorage.getItem('sl:cv-tab') === '1'; } catch {} if (!tab) return; e.preventDefault(); e.stopPropagation();
    if (BR) { extReq({ canvasBack: true }).then((r) => { if (!r?.ok) location.href = a.href; }); return; }
    try { if (window.opener && !window.opener.closed && window.opener.location.origin === location.origin) { window.opener.focus(); window.close(); return; } } catch {} location.href = a.href; }, true);
  // A canvas shows blocks, not the site's consent manager: its banner and the layer over the page are hidden and taken out as they come, and
  // the scroll lock they put on the page is undone. Only on a canvas. (With the extension a canvas tab does not even load them: background.js.)
  const CMP_SEL = ['#onetrust-consent-sdk', '#onetrust-banner-sdk', '#onetrust-pc-sdk', '.onetrust-pc-dark-filter', '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay', '#didomi-host', '#truste-consent-track', '#truste-consent-content', '.truste_overlay', '.truste_box_overlay', '#usercentrics-root', '#usercentrics-cmp-ui', '#qc-cmp2-container', '.osano-cm-window', '.osano-cm-dialog', '.cky-consent-container', '.cky-overlay', '#iubenda-cs-banner', '[id^="sp_message_container"]', '#lanyard_root', '#termly-code-snippet-support', '.axeptio_overlay', '#axeptio_overlay', '#cookiescript_injected', '#cookiescript_injected_wrapper', '#cmpwrapper', '#cmpbox', '#cmpbox2', '#ketch-consent-banner', '#ketch-preferences', '.cc-window', '#cookie-law-info-bar', '#BorlabsCookieBox'].join(',');
  const CMP_LOCK = ['ot-overflow-hidden', 'didomi-popup-open', 'cky-modal-open', 'qc-cmp-ui-showing', 'sp-message-open', 'iubenda-cs-visible', 'osano-cm-dialog--open', 'axeptio-noscroll', 'termly-styles-no-scroll'];
  function cvNoConsent() { if (document.getElementById('sl-cv-nocmp')) return; const st = document.createElement('style'); st.id = 'sl-cv-nocmp'; st.textContent = `${CMP_SEL}{display:none!important}`; document.head.append(st);
    const sweep = () => { document.querySelectorAll(CMP_SEL).forEach((n) => n.remove()); for (const n of [document.documentElement, document.body]) { if (CMP_LOCK.some((c) => n.classList.contains(c))) n.classList.remove(...CMP_LOCK); if (n.style.overflow === 'hidden' && !WALL.el) n.style.overflow = ''; } };
    sweep(); const mo = new MutationObserver(sweep); mo.observe(document.body, { childList: true }); for (const n of [document.documentElement, document.body]) mo.observe(n, { attributes: true, attributeFilter: ['class', 'style'] }); }
  // New blocks (GENERATION.md use cases 2 and 3). A new block's canvas (?sl-new-block) starts empty, with the request: what the block is for.
  // Stardust makes it whole (make_block: its CSS, its module, its contract, its sample content) as a change at the block's reach, carrying its
  // files; the canvas then is the block's (?sl-component=<name>), its frame the sample content decorated by the block's module, as the site would
  // (the site's own decoration first, then the module in place of the site's loading, which has no such block yet). Later requests revise it.
  // Like any change it stays here until a version is saved, which writes its files and its contract.
  function cvKnown() { if (cvKnown.p) return cvKnown.p; cvKnown.p = new Promise((ok) => { cvKnown.go = ok; setTimeout(ok, 8000); }); return cvKnown.p; }
  // the block made in Stardust by that name, as it is now: this page's change, else the site's (made on another page's canvas)
  function cvMadeOf(name) { if (!name) return null; const own = proposals().filter((p) => p.block?.name === name && shownOf(p)).at(-1); if (own) return { id: own.id, block: own.block, ops: own.ops };
    const c = (S.site || []).filter((x) => x.block?.name === name && x.shown !== false).at(-1); return c ? { id: c.proposalId, block: c.block, ops: c.ops } : null; }
  // the canvas of a made block: its sample content, one frame
  // the canvas of a made block: its sample content once per look its contract declares (Default, then each look's class on it), side by side
  function cvMadeCanvas(name) { const m = cvMadeOf(name); if (!m) return { b: null }; const here = location.pathname.replace(/\.html$/, '').replace(/(.)\/$/, '$1') || '/';
    const sec = new DOMParser().parseFromString(`<main><div>${m.block.sample || `<div class="${name}"></div>`}</div></main>`, 'text/html').querySelector('main > div');
    const declared = (m.block.contract?.looks || []).map((l) => [l.class || l.name, l]); const planned = [...(CV.drafts || [])].filter(([cls]) => !declared.some(([k]) => k === cls)).map(([cls, d]) => [cls, { name: d.title || cls, class: cls, description: d.what, from: d.fromCls || [] }]);
    const looks = [...new Map([...declared, ...planned]).values()].filter((l) => (l.class || l.name) && (l.class || l.name) !== 'default' && (l.class || l.name) !== name).slice(0, 8);
    const lookCls = new Set(looks.map((l) => l.class || l.name)); const root = sec.querySelector(`:scope > .${CSS.escape(name)}`);
    // the sample's own classes stay on every frame, but a look's class only on that look's frame
    const other = root ? [...root.classList].filter((c) => c !== name && !lookCls.has(c)) : [];
    // a look made from another look (a direction's variant) is drawn with that look's classes and its own
    const lookFrom = (l) => (Array.isArray(l.from) ? l.from : []).filter((c) => c !== name && c !== (l.class || l.name) && lookCls.has(c));
    const values = [{ id: '(none)', label: 'Default', classes: [] }, ...looks.map((l) => ({ id: l.class || l.name, label: cvWords(l.name || l.class), classes: [...lookFrom(l), l.class || l.name], from: lookFrom(l), ...(l.description ? { doc: l.description } : {}) }))];
    const ground = CV.ground; // its frame has the page's ground (a dark site's blocks are written for it)
    return { b: { name: m.block.title || cvWords(name), path: location.pathname, virtual: true, made: true, ...(ground ? { frame: { background: ground } } : {}), dims: [{ key: 'variant', name: 'Variant', values, default: '' }],
      instances: values.map((v) => ({ from: here, lookFrom: v.from || [], page: 'its sample content', values: { variant: v.id }, other })), used: values.map((v) => ({ variant: v.id })), usedOn: [here], doc: { role: m.block.note || '', kind: 'made in Stardust, not saved yet' } }, src: values.map(() => sec) }; }
  // While a look is being made (GENERATION.md, 2026-12-13): its plan sets a frame for it at once (marked as being made); the CSS the agent is
  // writing is drawn on it as it comes (each rule once complete); the change that lands takes the draft's place.
  CV.drafts = new Map(); const draftCss = new Map();
  const cssDone = (css) => { let d = 0, last = 0, q = null; for (let i = 0; i < css.length; i += 1) { const ch = css[i]; if (q) { if (ch === '\\') i += 1; else if (ch === q) q = null; continue; } if (ch === '"' || ch === "'") q = ch; else if (ch === '{') d += 1; else if (ch === '}') { d -= 1; if (d === 0) last = i + 1; } } return css.slice(0, last); };
  function draftStyle() { let st = document.getElementById('sl-draft-css'); if (!st) { st = document.createElement('style'); st.id = 'sl-draft-css'; document.head.append(st); } st.textContent = [...draftCss.values()].join('\n'); }
  function cvDraftMarks() { if (CV.on) bdRender(); }
  function cvPlan(t, plan) { if (!CV.on || !CV.b || !plan?.name) return; if (plan.name === CV.id) return; const a = BD.asked.get(t.id);
    CV.drafts.set(plan.name, { title: plan.title, what: plan.what, thread: t.id, from: a?.from || null, fromCls: a?.cls || [] });
    if (CV.b.made) cvMadeShow(CV.id); else { cvLooks(); cvLookShow(plan.name); } setTimeout(cvDraftMarks, 50); }
  function cvDraft(t, ev) { const scope = ev.class ? `.${CSS.escape(ev.class)}` : null; const css = cssDone(String(ev.css || '')); if (!css) return;
    // a look being written before its plan arrived (the plan comes with it in the same answer): its frame is set from the draft itself
    if (ev.tool === 'make_look' && ev.class && CV.b && !CV.drafts.has(ev.class) && !CV.b.instances.some((x) => x.look === ev.class || (CV.b.made && x.values.variant === ev.class))) cvPlan(t, { name: ev.class, title: cvWords(ev.class) });
    // a look's rules only (they name its class); a revision of the block on this canvas, all of it
    if (ev.tool === 'make_look' && scope) { draftCss.set(ev.callId, css); const d = CV.drafts.get(ev.class); if (d) d.css = true; } else if (ev.tool === 'make_block' && ev.name && ev.name === CV.id) draftCss.set(ev.callId, css); else return;
    (S.draftOf ||= new Map()).set(ev.callId, t.id); draftStyle(); cvDraftMarks(); }
  function cvDraftDone(t, pr) { if (pr?.callId && draftCss.delete(pr.callId)) draftStyle(); const cls = pr?.reach?.look?.class || null; if (cls) CV.drafts.delete(cls);
    if (pr?.block) for (const l of pr.block.contract?.looks || []) CV.drafts.delete(l.class || l.name); cvDraftMarks(); }
  function cvDraftsEnd(t) { BD.asked.delete(t.id); let n = 0; for (const [k, tid] of S.draftOf || []) if (tid === t.id) { draftCss.delete(k); S.draftOf.delete(k); n += 1; } for (const [cls, d] of CV.drafts) if (d.thread === t.id) CV.drafts.delete(cls); if (n) draftStyle(); if (CV.on && CV.b) { if (CV.b.made) cvMadeShow(CV.id); else { CV.lookKey = undefined; cvLooks(); } } if (CV.on) bdRender(); }
  // Looking at what was made (the designer's review, done by Stardust once): a picture of each new frame as drawn (the extension's capture of
  // the tab, cut to the frame, our own chrome hidden), and what can be measured on it; sent back on the same thread, which fixes what is off.
  async function shotOf(el, max = 1200, opts = {}) { if (!BR || !el) return null; if (!opts.stay) { el.scrollIntoView({ block: 'center' }); await pause(700); } const hide = [host, ...document.querySelectorAll('.sl-cv-nav, .sl-cv-props, .sl-cv-bar, .sl-bd-tools, .sl-bd-menu, .sl-pv-why')]; const was = hide.map((x) => x.style.visibility);
    hide.forEach((x) => { x.style.visibility = 'hidden'; }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const img = await grab().catch(() => null); hide.forEach((x, i) => { x.style.visibility = was[i]; }); if (!img) return null;
    const b0 = el.getBoundingClientRect(); const cl = opts.clip?.getBoundingClientRect(); const b = cl ? { left: Math.max(b0.left, cl.left), top: Math.max(b0.top, cl.top), right: Math.min(b0.right, cl.right), bottom: Math.min(b0.bottom, cl.bottom) } : b0; const kx = img.naturalWidth / innerWidth, ky = img.naturalHeight / innerHeight; const x = Math.max(0, b.left), y = Math.max(0, b.top), w = Math.min(innerWidth, b.right) - x, h = Math.min(innerHeight, b.bottom) - y; if (w < 40 || h < 40) return null;
    const k = Math.min(1, max / Math.max(w * kx, h * ky)); const c = document.createElement('canvas'); c.width = Math.round(w * kx * k); c.height = Math.round(h * ky * k); c.getContext('2d').drawImage(img, x * kx, y * ky, w * kx, h * ky, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82).split(',')[1]; }
  // what can be measured on a drawn frame: blocks the site's code left undecorated, what spills out sideways, text hard to read on its ground
  function measureArea(area, label) { const cs$ = (el) => (el.ownerDocument?.defaultView || window).getComputedStyle(el); const out = []; // a ground is what shows behind the text: a see-through colour blended over what is beneath it (over a picture or a video: not judged here)
    const alphaOf = (c) => { const m = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(c) || /\/\s*([\d.]+)\s*\)/.exec(c); return m ? Number(m[1]) : 1; };
    const blend = (top, base) => { const a = alphaOf(top); const t = rgb(top), b = rgb(base); return `rgb(${t.map((x, i) => Math.round(x * a + b[i] * (1 - a))).join(', ')})`; };
    const ground = (el) => { const blk = el.closest('[data-block-name]'); const layers = []; for (let n = el; n && n !== el.ownerDocument.documentElement; n = n.parentElement) { const st = cs$(n); if (st.backgroundImage && st.backgroundImage !== 'none') return null; const c = st.backgroundColor;
      if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) { if (alphaOf(c) < 0.98) layers.push(c); else return layers.reduceRight((acc, l) => blend(l, acc), c); }
      if (n === blk && blk.querySelector('img, video, picture')) return null; } return layers.reduceRight((acc, l) => blend(l, acc), 'rgb(255, 255, 255)'); };
    const rgb = (c) => (/rgba?\(([^)]+)\)/.exec(c)?.[1] || '255,255,255').split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number); const lum = (c) => { const v = rgb(c).map((x) => { const s2 = x / 255; return s2 <= 0.03928 ? s2 / 12.92 : ((s2 + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    for (const b of area.querySelectorAll('[data-block-name]')) if (b.dataset.blockStatus !== 'loaded' || b.dataset.failed) out.push(`${label}: the ${b.dataset.blockName} block was not decorated by the site's code`);
    for (const el of area.querySelectorAll('*')) { if (el.scrollWidth > el.clientWidth + 4 && cs$(el).overflowX === 'visible' && el.clientWidth > 40) { out.push(`${label}: ${el.className ? `.${String(el.className).split(' ')[0]}` : el.localName} spills ${el.scrollWidth - el.clientWidth}px out sideways`); break; } }
    let n = 0; for (const el of area.querySelectorAll('h1,h2,h3,h4,p,a,li,span,button')) { if (n >= 3 || !el.textContent.trim() || el.closest('[aria-hidden="true"]')) continue; const cs = cs$(el); if (cs.visibility === 'hidden' || cs.display === 'none' || el.offsetParent === null) continue;
      const gr = ground(el); if (!gr) continue; const a = lum(cs.color), g = lum(gr); const ratio = (Math.max(a, g) + 0.05) / (Math.min(a, g) + 0.05); const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && Number(cs.fontWeight) >= 700);
      if (ratio < (big ? 3 : 4.5)) { n += 1; out.push(`${label}: "${el.textContent.trim().slice(0, 40)}" reads at ${ratio.toFixed(1)}:1 on its ground (${big ? 3 : 4.5}:1 needed)`); } }
    return out; }
  async function cvReview(t, made) { if (!BR || !CV.on || !CV.b || forwardedOut) return; const I = CV.b.instances; const want = made.includes('*') ? (CV.shown || []).slice(0, 2) : (CV.shown || []).filter((f) => made.includes(I[f.i]?.look || (CV.b.made ? I[f.i]?.values.variant : '')));
    if (!want.length) return; const view = { ...BD.view }, fit = BD.fit, sel = BD.sel; bdSelect(null); const images = []; const findings = [];
    for (const f of want.slice(0, 3)) { const label = cvLabel(f.vals) || CV.b.name; const el = f.cell; const w = el.offsetWidth || BD_W.node; const room = bdRoom(); const s = Math.min(6, (room.w - 160) / w, (room.h - 160) / Math.max(40, bdCard(el).offsetHeight));
      BD.view = { s, x: room.w / 2 - (el.offsetLeft + w / 2) * s, y: room.h / 2 - (el.offsetTop + el.offsetHeight / 2) * s }; bdApply(); await pause(450);
      const data = await shotOf(cvBox(f), 1200, { stay: true }); if (data) images.push({ data, label: `${label}, as drawn` }); findings.push(...measureArea(f.area, label)); }
    BD.view = view; BD.fit = fit; bdApply(); if (sel) bdSelect(sel); if (!images.length) return; track('review', { canvas: true, images: images.length, findings: findings.length }, { thread: t.id }); await reply(t, 'Look at the result as drawn and fix what is off.', [], { review: { images, findings } }); }
  // a made block's canvas opens on all its looks at once
  const cvMadePicked = () => (CV.b?.made ? CV.b.instances.map((_, k) => k) : [0]);
  // its module, from its source: the site's own scripts it imports are found where the block will live (blocks/<name>/<name>.js)
  const cvMods = new Map();
  function cvMadeModule(m) { if (cvMods.has(m.id)) return cvMods.get(m.id); const base = new URL(`${window.hlx?.codeBasePath || ''}/blocks/${m.block.name}/${m.block.name}.js`, location.origin).href;
    const src = String(m.block.js || 'export default function decorate() {}').replace(/(\b(?:import|export)\s+(?:[\w$*{}\s,]+?\s+from\s+)?)(['"])([^'"]+)\2/g, (x, a, q, spec) => `${a}${q}${new URL(spec, base).href}${q}`);
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); const p = import(url).finally(() => URL.revokeObjectURL(url)); cvMods.set(m.id, p); return p; }
  // a frame's made blocks, decorated by their modules before the site loads the rest (the site skips a block already loading)
  async function cvMadeDecorate(area) { for (const el of area.querySelectorAll('[data-block-name]')) { const m = cvMadeOf(el.dataset.blockName); if (!m || el.dataset.blockStatus === 'loaded') continue; el.dataset.blockStatus = 'loading';
    el.dataset.slMade = '1'; try { const mod = await cvMadeModule(m); if (forwardedOut) return; await mod.default?.(el); } catch (e) { el.dataset.failed = 'true'; console.warn('[stardust live] new block', e); } el.dataset.blockStatus = 'loaded'; } }
  // a page that uses a block made in Stardust whose code is not on the site yet (a new page written without a GitHub token, or before its branch
  // is merged): the site could not load it, so Stardust draws it live with its module, as the canvas does
  async function madeOnPage() { if (CV.on || forwardedOut) return; for (const c of S.site || []) { const b = c.block; if (!b?.name || c.shown === false || !BLOCK_RE.test(b.name)) continue;
    const els = [...document.querySelectorAll(`main [data-block-name="${b.name}"]`)].filter((el) => !el.dataset.slMade && !el.closest('.sl-cv-stage')); if (!els.length) continue;
    const has = await fetch(`${window.hlx?.codeBasePath || ''}/blocks/${b.name}/${b.name}.js`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false); if (has || forwardedOut) continue;
    const m = cvMadeOf(b.name); if (!m) continue; for (const el of els) { el.dataset.slMade = '1'; try { const mod = await cvMadeModule(m); if (forwardedOut) return; await mod.default?.(el); el.dataset.blockStatus = 'loaded'; } catch (e) { console.warn('[stardust live] new block', e); } } } }
  const BLOCK_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  // a block placed on the page: its section decorated in a wrapper of its own (the site's decoration reads only what it is given), then put in
  // main's flow, where the site's CSS for sections applies
  async function placeLoad(wrap, sc, name) { try { const r = await cvLoader(); if (!r || forwardedOut || !wrap.isConnected) return; await r.render(wrap, name); } catch (e) { console.warn('[stardust live] placed block', e); }
    if (wrap.isConnected && sc.parentElement === wrap) wrap.replaceWith(sc); remeasure(); }
  // the empty canvas of a new block: a frame waiting for it, and the request
  function cvFresh(handed = false) { CV.fresh = true; cvShow(); if (!handed) setTimeout(() => { if (!XR.bar && CV.fresh && !CV.b) xrAskBar(); }, 400); }
  // one version of a made block is on at a time: a revision made in another thread takes the place of the one before (the server says so too)
  function cvMadeTakeOver(pr) { const name = pr.block?.name; if (!name) return; for (const p of proposals()) if (p.block?.name === name && p.id !== pr.id && shownOf(p)) { p.shown = false; p.replacedBy = pr.id; removePatch(p.id); }
    for (const c of S.site || []) if (c.block?.name === name && c.proposalId !== pr.id && c.shown !== false) { c.shown = false; removePatch(c.proposalId); } }
  // a block made (or revised) in a request on this canvas: the canvas becomes the block's
  async function cvMadeShow(name) { if (!CV.on || !CV.fresh || (CV.id && CV.id !== name)) return; const v = cvMadeCanvas(name); if (!v.b) return;
    CV.id = name; CV.b = v.b; CV.src = v.src; CV.picked = cvMadePicked(); CV.frames.clear(); CV.lookKey = undefined;
    try { const u = new URL(location.href); u.searchParams.delete('sl-new-block'); u.searchParams.set('sl-component', name); history.replaceState(history.state, '', `${u.pathname}${u.search}${u.hash}`); } catch {}
    cvBar(); cvDocs(); CV.navReload?.(); await cvShow(); }
  // the site's blocks a new one must not be named after: this page's, the library's, the design system's (the one this canvas made is its own)
  function cvSiteBlocks() { const out = new Set(); for (const el of document.querySelectorAll('main [data-block-name]')) if (!el.closest('.sl-cv-stage')) out.add(el.dataset.blockName);
    for (const k of S.lib?.blocks?.keys() || []) out.add(k); for (const b of CV.dsBlocks || []) out.add(b.name); if (CV.b?.made) out.delete(CV.id); return [...out].filter((n) => /^[a-z0-9-]{1,60}$/.test(n)); }
  // The block list (C6), on a virtual canvas: "New block" first, then the site's blocks: this page's, its library's, its design system's (with
  // the designer's token) and the ones made here; a block this page does not show opens where it can be drawn, or says why it cannot
  // The block navigator (prototype, 2026-12-13): the site's blocks in a panel over the left of any canvas, as a design tool lists its assets;
  // it floats over the canvas, which keeps the whole width, and folds away (its button in the bar, or ⌘\), remembered across canvases.
  // "New block" heads it; the block on the canvas is marked; a filter narrows it. The list view (?sl-component) is the navigator, open.
  function cvPropsHtml() { const hd = (t, sub = '') => `<div class="hd"><b>${esc(t)}</b>${sub}</div>`;
    if (!CV.b) return CV.fresh ? `${hd('New block')}<p class="muted">Its properties show here once Stardust has made it: what it is for, its variants, its parts.</p>` : `${hd('Properties')}<p class="muted">Pick a block on the left.</p>`;
    const B = CV.b, D = B.doc || {}; const txt = (v) => (Array.isArray(v) ? v.join('; ') : typeof v === 'string' ? v : JSON.stringify(v)); const sec = (t, body, n = null) => (body ? `<section><h4>${esc(t)}${n != null ? ` <span>${n}</span>` : ''}</h4>${body}</section>` : '');
    const usage = [D.choose_when ? `Use it when ${txt(D.choose_when)}.` : '', D.avoid_when ? `Avoid: ${txt(D.avoid_when)}.` : ''].filter(Boolean).join(' ');
    const cur = CV.b.instances[CV.picked[0]]?.values || {};
    const variants = B.dims.map((d) => d.values.map((v) => { const has = cvWith(d.key, v.id); const on = cur[d.key] === v.id; const pages = [...new Set(has.map((i) => B.instances[i].page))].join(', ');
      return `<${has.length ? `button type="button" data-pick="${has[0]}"` : 'div'} class="row${on ? ' on' : ''}${has.length ? '' : ' off'}" title="${esc(v.doc || pages || 'no page uses it')}"><span>${esc(v.label)}</span><small>${esc(v.classes.length ? v.classes.join(' ') : 'default')}</small></${has.length ? 'button' : 'div'}>`; }).join('')).join('');
    const parts = Array.isArray(D.anatomy) ? D.anatomy.map((a) => (typeof a === 'string' ? `<div class="row plain"><span>${esc(a)}</span></div>` : `<div class="row plain" title="${esc(a.note || a.selector || '')}"><span>${esc(a.part)}</span><small${a.note ? ' class="prose"' : ''}>${esc(a.note || a.selector || '')}</small></div>`)).join('') : '';
    return `${hd(B.name, `<code>${esc(CV.id)}</code>`)}<p class="meta">${esc([D.kind, `on ${B.usedOn.map((p) => CV_PAGES[p] || p).join(', ')}`, B.made ? '' : B.virtual ? 'drawn from this page' : ''].filter(Boolean).join(' · '))}</p>
      ${sec('Description', D.role ? `<p>${esc(D.role)}</p>` : '')}${sec('Usage', usage ? `<p>${esc(usage)}</p>` : '')}${sec('Voice', D.tone ? `<p>${esc(D.tone)}</p>` : '')}
      ${sec('Variants', variants, cvNVar(B.instances))}${cvContractHtml(sec)}${parts && !CV.contracts?.[CV.id] ? sec('Parts', parts) : ''}${sec('Content', D.content ? `<p>${esc(Object.entries(D.content).map(([k, v]) => `${k}: ${txt(v)}`).join(' · '))}</p>` : '')}${sec('Motion', D.motion ? `<p>${esc(txt(D.motion))}</p>` : '')}${sec('Alternatives', D.alternatives ? `<p>${esc(txt(D.alternatives))}</p>` : '')}`; }
  // the block's contract in the site's design system, when it has one: its fields, its parts, its looks (read once per block, then drawn)
  function cvContractHtml(sec) { const id = CV.id; CV.contracts ||= {}; if (!(id in CV.contracts)) { CV.contracts[id] = null; api('design/contract', { block: id }).then((r) => { CV.contracts[id] = r?.contract || false; if (CV.id === id) cvDocs(); }).catch(() => { CV.contracts[id] = false; }); return ''; }
    const c = CV.contracts[id]; if (!c) return ''; const row = (a, b) => `<div class="row plain" title="${esc(b || '')}"><span>${esc(a)}</span>${b ? `<small${/^[.#[]|^[a-z-]+(, required)?$/.test(b) ? '' : ' class="prose"'}>${esc(b)}</small>` : ''}</div>`;
    return `${sec('Fields', (c.properties || []).map((f) => row(f.name, `${f.type}${f.required ? ', required' : ''}`)).join(''), (c.properties || []).length || null)}${sec('Parts', (c.anatomy || []).map((a) => row(a.part, a.description || a.selector)).join(''), (c.anatomy || []).length || null)}${sec('Looks in the design system', (c.looks || []).map((l) => row(l.name, l.class || '')).join(''), (c.looks || []).length || null)}`; }
  // the site's blocks: this page's, the library's, the design system's and those the site's other pages use (the site's map, read in the
  // background when missing: the list is drawn again when it comes), each with the pages it is on (CV.where)
  async function cvBlockItems() { if (!cvBlockItems.p) cvBlockItems.p = (async () => { const ds = await api('design/blocks', {}).catch(() => null); CV.dsBlocks = ds?.blocks || []; CV.where = Object.fromEntries(CV.dsBlocks.map((b) => [b.name, b.where || []]));
      if (ds && !ds.site && !cvBlockItems.reading) cvBlockItems.reading = pvSiteRead().then(async () => { const again = await api('design/blocks', {}).catch(() => null); if (!again?.site || forwardedOut) return; CV.dsBlocks = again.blocks || []; CV.where = Object.fromEntries(CV.dsBlocks.map((b) => [b.name, b.where || []])); cvBlockItems.p = Promise.resolve(again); CV.navReload?.(); }).catch(() => {});
      await libDetect().catch(() => null); await cvKnown(); return ds; })();
    const ds = await cvBlockItems.p; const all = new Map(); const add = (name, from, title = '') => { if (!/^[a-z][a-z0-9-]{0,59}$/.test(name)) return; const x = all.get(name) || { name, title: '', from: new Set() }; x.from.add(from); if (title && !x.title) x.title = title; all.set(name, x); };
    for (const el of document.querySelectorAll('main [data-block-name]')) if (!el.closest('.sl-cv-stage') && !el.parentElement.closest('[data-block-name]')) add(el.dataset.blockName, 'page');
    for (const k of S.lib?.blocks?.keys() || []) add(k, 'library'); for (const k of CV.links || []) add(k, 'library'); for (const [k, b] of Object.entries(CV.data?.blocks || {})) add(k, 'library', b.name); for (const b of CV.dsBlocks || []) add(b.name, b.where?.length ? 'site' : 'design', b.title);
    for (const p of [...proposals(), ...(S.site || []).map((c) => ({ block: c.block, shown: c.shown }))]) if (p.block?.name && shownOf(p)) add(p.block.name, 'made', p.block.title);
    return { ds, items: [...all.values()].sort((a, b) => a.name.localeCompare(b.name)) }; }
  const cvNavOpen = () => { try { return localStorage.getItem('sl:cv-nav') === '1'; } catch { return false; } }; // folded until opened
  function cvNavSet(open, keep = true) { if (keep) try { localStorage.setItem('sl:cv-nav', open ? '1' : '0'); } catch {} CV.nav?.classList.toggle('shut', !open); bdBar(); if (BD.fit && CV.stage) { bdFitTo(); bdApply(); } }
  const cvNavHref = (name) => { if (CV.data?.blocks?.[name]?.path) return CV.data.blocks[name].path; const x = new URL(location.href); x.hash = ''; for (const k of ['sl-at', 'sl-new-block', 'sl-for', 'sl-ask']) x.searchParams.delete(k); x.searchParams.set('sl-component', name); return `${x.pathname}${x.search}`; };
  const cvNavNew = () => { const x = new URL(location.href); x.hash = ''; for (const k of ['sl-component', 'sl-at']) x.searchParams.delete(k); x.searchParams.set('sl-new-block', ''); return `${x.pathname}${x.search.replace(/=(?=&|$)/g, '')}`; };
  async function cvNav() { if (CV.nav || forwardedOut) return; const nav = document.createElement('aside'); nav.className = `sl-cv-nav${cvNavOpen() ? '' : ' shut'}`; nav.dataset.slChrome = ''; nav.setAttribute('aria-label', 'Blocks'); CV.nav = nav;
    const ICON = { lens: bdSvg('search'), plus: bdSvg('plus') };
    nav.innerHTML = `<div class="hd"><b>Blocks</b><button type="button" class="ib" data-nav="find" aria-label="Find a block" data-tip="Find a block">${ICON.lens}</button><a class="ib" href="${esc(cvNavNew())}" aria-label="New block" data-tip="New block" data-tip-align="end" title="New block: describe it, Stardust makes it">${ICON.plus}</a></div><input type="text" placeholder="Find a block" aria-label="Find a block" spellcheck="false" autocomplete="off" hidden><div class="ls"></div>`;
    document.body.append(nav); const q = nav.querySelector('input'); q.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { q.value = ''; q.hidden = true; draw(); } });
    nav.querySelector('[data-nav=find]').onclick = () => { q.hidden = !q.hidden; if (q.hidden) { q.value = ''; draw(); } else q.focus(); };
    let { ds, items } = await cvBlockItems(); if (forwardedOut) return; const GROUPS = [['page', 'On this page'], ['made', 'Made in Stardust, not saved'], ['library', 'In the library'], ['site', 'On other pages of the site: drawn from them'], ['design', 'In the design system, on no page Stardust read']];
    // one label per block (its name); the kinds of blocks apart by a hairline, what each is said on hover
    const draw = () => { const f = q.value.trim().toLowerCase(); const hit = (x) => !f || x.name.includes(f) || x.title.toLowerCase().includes(f); const seen = new Set();
      const groups = GROUPS.map(([k, why]) => [why, items.filter((x) => hit(x) && !seen.has(x.name) && x.from.has(k) && (seen.add(x.name), true)), k]).filter(([, xs]) => xs.length);
      const GN = { page: 'On this page', made: 'Made in Stardust', library: 'In the library', site: 'On other pages of the site', design: 'In the design system' };
      nav.querySelector('.ls').innerHTML = `${groups.map(([why, xs, kind]) => `<div class="gr"><span class="gn">${GN[kind]}</span>${xs.map((x) => { const label = esc((x.title || cvWords(x.name)).split(/\s+[—–-]\s+/)[0]);
        const on = (CV.where?.[x.name] || []).map(cvPageName).slice(0, 3).join(', ');
        return `<a class="it${kind === 'page' ? ' here' : ''}${kind === 'design' ? ' dim' : ''}${x.name === CV.id ? ' cur' : ''}" href="${esc(cvNavHref(x.name))}" title="${esc(`${x.name} · ${why.toLowerCase()}${kind === 'site' && on ? ` (${on})` : ''}`)}">${label}</a>`; }).join('')}</div>`).join('') || '<p class="muted">No block matches.</p>'}${ds?.state === 'no-source' ? '<p class="muted">The site\'s design system was not read: add your GitHub token in the extension\'s options.</p>' : ds?.state === 'error' ? '<p class="muted">The site\'s design system could not be read.</p>' : ''}`; };
    q.oninput = draw; draw(); CV.navDraw = draw; CV.navReload = async () => { ({ ds, items } = await cvBlockItems()); if (!forwardedOut) draw(); }; // the list again: a component page's data arrived, a block was made
    // a block or a new block: switched in place (a modified click is the browser's: a new tab)
    // with Command (Ctrl off a Mac) a block goes below the ones shown, assembled (the same block again, another copy); a plain click shows it alone
    nav.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); const mac = /Mac/.test(navigator.platform || navigator.userAgent); const stack = mac ? e.metaKey : e.ctrlKey;
      if (!a || e.button || (!stack && (e.metaKey || e.ctrlKey)) || e.shiftKey || e.altKey || CV.data) return; const u = new URL(a.href, location.href);
      const name = u.searchParams.has('sl-new-block') ? '' : u.searchParams.get('sl-component'); if (name == null || (stack && name === '')) return; e.preventDefault();
      if (stack && CV.b && BD.model[0]?.frame) { cvAsmKeep(); cvSwitch(name, { stack: true }); return; }
      if (!stack) CV.asm = []; if (name !== '' && name === CV.id && CV.b) { cvShow(); return; } cvSwitch(name); }); }
  // the frames shown, kept for an assembly: each its cell as drawn, its height and its block's name (its area renamed: ids stay unique)
  function cvAsmKeep() { const f = BD.model[0]?.frame; if (!f) return; const box = cvBox(f);
    const k = CV.asm.length; f.area.id = `sl-cv-asm-${k}`; CV.asm.push({ box, h: f.h || f.area.offsetHeight, name: BD.model[0].name, id: CV.id }); }
  addEventListener('keydown', (e) => { if (CV.on && CV.nav && (e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); cvNavSet(CV.nav.classList.contains('shut')); } }, true);
  async function cvBlockList() { cvNavSet(true, false); /* the list is the navigator: open here, folded again elsewhere unless opened */ const ix = document.createElement('div'); ix.className = 'sl-cv-pick'; ix.dataset.slChrome = ''; BD.model = []; ix.innerHTML = '<b>Pick a block</b><span>Every block of the site is in the panel on the left, with “New block” at the top.</span>'; CV.stage.replaceChildren(ix); }
  const CV_STAGE = '<div class="sl-bd-world"><svg class="sl-bd-wires" aria-hidden="true"></svg></div>';
  // a board drawn again from nothing (another block, another root): its nodes, view and selection go; what the server keeps stays
  function bdReset(rootCls = null) { for (const el of BD.skels.values()) el.remove(); BD.els.clear(); BD.skels.clear(); BD.model = []; BD.sel = null; BD.touched = false; BD.fit = false; BD.free = new Set(); BD.up = []; BD.rootCls = rootCls; bdMenuClose(); if (BD.tools) BD.tools.hidden = true; }
  // Another block from the navigator, in place: the bar, the navigator and the comments stay; the canvas is drawn again for that block (its
  // instances on this page, its library document, or the block made in Stardust). name: a block; '' a new block's canvas; null the list. The
  // address follows (back and forward too). A prepared component page (its components' data) still goes to the block's own page.
  async function cvSwitch(name, { push = true, stack = false } = {}) { if (!CV.on || !CV.stage || CV.data || forwardedOut) return false; const my = (CV.sw = (CV.sw || 0) + 1); if (!stack) CV.asm = [];
    if (push) { const u = new URL(location.href); u.hash = ''; for (const k of ['sl-at', 'sl-new-block', 'sl-for', 'sl-ask', 'sl-component']) u.searchParams.delete(k); if (name === '') u.searchParams.set('sl-new-block', ''); else u.searchParams.set('sl-component', name || '');
      history.pushState({ slCv: name }, '', `${u.pathname}${u.search.replace(/=(?=&|$)/g, '')}`); }
    CV.stage.innerHTML = CV_STAGE; bdReset(push ? null : new URLSearchParams(location.search).get('sl-root')); xrAskBarClose(); CV.frames.clear(); CV.shown = null; CV.b = null; CV.src = []; CV.picked = [0]; CV.lookKey = undefined; CV.fresh = false; CV.forT = null; CV.id = name || '';
    if (name === '') { CV.fresh = true; cvBar(); cvFresh(); CV.navDraw?.(); cvDocs(); track('canvas', { fresh: true, inPlace: true }); return true; }
    if (name == null) { cvBar(); cvBlockList(); CV.navDraw?.(); cvDocs(); return true; }
    cvBar(); CV.navDraw?.(); scrollTo(0, 0); let v = await cvVirtual(name); if (my !== CV.sw || forwardedOut) return true; if (!v.b) { v = cvMadeCanvas(name); if (v.b) CV.fresh = true; }
    if (!v.b) { cvBar(); toast(CV.where?.[name]?.length ? `“${name}” could not be read from the pages that have it.` : `No page of the site Stardust read has “${name}”${(CV.dsBlocks || []).some((x) => x.name === name && x.design) ? ': it is in the design system only' : ''}.`, 7000); return true; } CV.b = v.b; CV.src = v.src; CV.picked = cvMadePicked(); cvBar(); cvDocs(); track('canvas', { block: name, virtual: true, inPlace: true }); await cvShow(); return true; }
  addEventListener('popstate', () => { if (!CV.on || CV.data) return; const q = new URLSearchParams(location.search);
    // the same block, another root (a crumb, Back): in place
    if (q.get('sl-component') === CV.id && CV.b) { const r = q.get('sl-root'); if (r !== BD.rootCls) { BD.rootCls = r; BD.touched = false; bdSelect(null); cvShow(); } return; }
    cvSwitch(q.has('sl-new-block') ? '' : q.has('sl-component') ? q.get('sl-component') || null : null, { push: false }); });
  // the board's size follows the window (a resize the overlay dispatches to place its own things again is not one)
  const bdResized = () => { const k = `${innerWidth}x${innerHeight}`; if (k === BD.size) return; BD.size = k; cancelAnimationFrame(cvLayout.raf); cvLayout.raf = requestAnimationFrame(() => { cvLayout(); if (BD.fit) { bdFitTo(); bdApply(); } }); };
  async function canvasMount(page) { if (CV.on || forwardedOut) return; CV.on = true; CV.id = page.component || ''; BD.rootCls = /^[a-z][a-z0-9-]{0,40}$/.test(new URLSearchParams(location.search).get('sl-root') || '') ? new URLSearchParams(location.search).get('sl-root') : null;
    // what the site keeps of its boards (elements.mjs): where nodes were dragged, the connections, reviews and names
    BD.storeP = api('elements', {}).then((x) => { BD.store = { at: {}, from: {}, review: {}, names: {}, ...(x?.board || {}) }; }).catch(() => { BD.store = { at: {}, from: {}, review: {}, names: {} }; });
    // the site's own ground, before the canvas covers it (a block made here is drawn on it): the body's, else the page's
    CV.ground = [document.body, document.documentElement].map((x) => getComputedStyle(x).backgroundColor).find((c) => c && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c)) || null;
    document.documentElement.classList.add('sl-cv'); document.body.classList.add('sl-cv'); host.setAttribute('data-cv', ''); cvNoConsent();
    if (!document.getElementById('sl-cv-css')) { const st = document.createElement('style'); st.id = 'sl-cv-css'; st.textContent = CV_PAGE_CSS; document.head.append(st); }
    CV.bar = document.createElement('div'); CV.bar.className = 'sl-cv-bar'; CV.bar.setAttribute('role', 'banner'); CV.bar.dataset.slChrome = '';
    document.body.append(CV.bar); cvBar(); cvNav(); cvProps();
    const [r] = await Promise.all([page.virtual ? null : api('components', {}, 'GET').catch(() => null), cvPageReady(), BD.storeP]);
    if (forwardedOut) return;
    CV.stage = document.createElement('div'); CV.stage.className = 'sl-cv-stage-wrap sl-cv-stage';
    CV.stage.innerHTML = CV_STAGE;
    (document.querySelector('main') || document.body).append(CV.stage); bdWire(); BD.size = `${innerWidth}x${innerHeight}`; addEventListener('resize', bdResized);
    if (page.virtual && page.fresh) { CV.fresh = true; const q = new URLSearchParams(location.search); CV.forT = /^t_[a-z0-9]{1,40}$/.test(q.get('sl-for') || '') ? q.get('sl-for') : null; const ask = (q.get('sl-ask') || '').trim().slice(0, 800);
      cvBar(); cvFresh(!!ask); track('canvas', { fresh: true, handed: !!ask });
      // handed from a page's request: sent at once (once the threads are known), and taken out of the address so a reload does not send it again
      if (ask) { try { const u = new URL(location.href); u.searchParams.delete('sl-ask'); history.replaceState(history.state, '', `${u.pathname}${u.search.replace(/=(?=&|$)/g, '')}${u.hash}`); } catch {}
        await cvKnown(); if (forwardedOut) return; await newThread(document.getElementById('sl-cv-new'), { x: 0.5, y: 0 }); const t = S.threads[S.threads.length - 1]; if (t) await reply(t, ask); }
      return; }
    if (page.virtual && !CV.id) { cvBar(); await cvBlockList(); track('canvas', { list: true, virtual: true }); return; }
    if (page.virtual) { let v = await cvVirtual(CV.id); if (forwardedOut) return; if (!v.b) { await cvKnown(); if (forwardedOut) return; v = cvMadeCanvas(CV.id); if (v.b) CV.fresh = true; }
      if (!v.b) { cvBar(); toast(`No “${CV.id}” on this page.`, 6000); return; } CV.b = v.b; CV.src = v.src; CV.picked = cvMadePicked();
      // opened from a part of the page: on that instance (its variant, its content)
      { const at = Number.parseInt(new URLSearchParams(location.search).get('sl-at') ?? '', 10); const el = Number.isInteger(at) ? cvRendered(CV.id)[at] : null; const k = el ? v.b.instances.findIndex((x) => x.live === el) : -1; if (k >= 0) CV.picked = [k]; }
      cvBar(); cvDocs();
      track('canvas', { block: CV.id, virtual: true, variants: v.b.instances.length }); try { history.scrollRestoration = 'manual'; } catch {} scrollTo(0, 0); await cvShow(); return; }
    if (!r?.blocks) { toast('The components did not load.', 5000); return; } CV.data = r; CV.navReload?.();
    if (!CV.id) { cvBar(); cvBlockList(); cvDocs(); CV.navDraw?.(); track('canvas', { list: true }); return; }
    CV.b = r.blocks[CV.id]; if (!CV.b) { cvBar(); toast(`No component “${CV.id}”.`, 5000); return; }
    let st = null; try { st = JSON.parse(sessionStorage.getItem(`sl:cv:${CV.id}`) || 'null'); } catch {}
    CV.picked = [0]; if (Array.isArray(st?.picked)) { const ok = st.picked.filter((i) => Number.isInteger(i) && CV.b.instances[i]); if (ok.length) CV.picked = ok; }

    CV.src = await cvSource(); if (forwardedOut) return; if (CV.src.length !== CV.b.instances.length) toast(`This page holds ${CV.src.length} instance${CV.src.length === 1 ? '' : 's'}; the component data says ${CV.b.instances.length}.`, 6000);
    if (!CV.src.length) return; CV.b = { ...CV.b, instances: CV.b.instances.slice(0, CV.src.length) }; CV.picked = CV.picked.filter((i) => i < CV.src.length); if (!CV.picked.length) CV.picked = [0];
    cvBar(); cvDocs();
    track('canvas', { block: CV.id }); try { history.scrollRestoration = 'manual'; } catch {} scrollTo(0, 0); await cvShow(); }
  window.__slCanvas = { state: CV, show: async (picked) => { if (Array.isArray(picked)) CV.picked = picked.filter((i) => CV.b.instances[i]); cvBar(); await cvShow(); return CV.shown?.map((f) => ({ i: f.i, vals: f.vals, cls: f.cls, failed: f.failed, h: f.area.offsetHeight })); } };
  // the board, for tests: its nodes as drawn, the view, a node selected
  window.__slBoard = { state: BD, nodes: () => BD.model.map((n) => { const el = bdEl(n.id); return { id: n.id, kind: n.kind, name: n.name, parent: n.parent, state: n.state, x: el?.offsetLeft, y: el?.offsetTop, w: el?.offsetWidth }; }), view: () => ({ ...BD.view, fit: BD.fit }), select: (id) => bdSelect(id), render: () => bdRender() };
  // a normal page of the site: the comment card of a block's part links to the block's component page (the page it came from is the way back)
  // It opens in a new tab, right after this one: this page stays in its tab, the way back is to choose it again. The page it came from
  // travels in the address (#sl-cv-from), since a new tab's session storage starts empty; with the extension, the background opens the tab
  // and keeps the site's consent manager from loading in it. Inside a canvas, its links stay in its tab; a modified click is the browser's.
  root.addEventListener('click', (e) => { const a = e.composedPath().find((n) => n.dataset?.cmpl !== undefined && n.localName === 'a'); if (!a) return;
    const from = { path: location.pathname, title: CV_PAGES[location.pathname] || document.title.split('|')[0].trim() }; try { sessionStorage.setItem('sl:cv-from', JSON.stringify(from)); } catch {}
    // inside a canvas its own links stay in its tab, but the ask card's ↗ (another block's canvas) opens a new one, as from a page
    if ((CV.on && !a.classList.contains('xopen')) || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); cvOpenTab(a.href, from); });
  function cvOpenTab(href, from) { const u = new URL(href, location.href); u.hash = `sl-cv-from=${encodeURIComponent(JSON.stringify(from))}`; track('canvas-open', { tab: true });
    if (BR) { extReq({ canvas: u.href }).then((r) => { if (!r || r.error) location.href = u.href; }); return; }
    if (!window.open(u.href, '_blank')) location.href = u.href; }
  // a block's part, on any page of any site: its comment card opens the block's canvas: the prepared component page where the site has one
  // (CV.links), else the virtual view of the same page (?sl-component=<block>). The page it was opened from is the canvas's way back
  function cmpLink(t) { if (CV.on) return ''; const el = targetOf(t); const b = el && !ours(el) && blockOf(el); const n = b && blockName(b); if (!n || !/^[a-z][a-z0-9-]*$/.test(n)) return '';
    const href = cvHref(n, b);
    return `<a class="cmpl" data-cmpl href="${esc(href)}" title="Every variant of this block on the site, side by side (opens in a new tab)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${[[8, 4], [12, 8], [8, 12], [4, 8]].map(([x, y]) => `M${x} ${y - 2.2}l2.2 2.2-2.2 2.2-2.2-2.2z`).join('')}"/></svg>Open the ${esc(pnHuman(n))} canvas</a>`; }

  /* ---------- add-ons (packages/overlay/README.md, "Add-ons") ----------
     A script the server names (identify's addons) is loaded from the extension (its plugins allow it) or from the API's origin, and
     registers itself with Stardust.use(addon). Set up once the server says which features are on: an add-on whose feature is off stays
     asleep. setup(kit) returns its hooks; the overlay calls them where the feature shows (a card's tools and entries, the versions menu…). */
  async function forwardedCheckAuth() { if (!FORWARDED || forwardedOut) return; const b = $('.ims'); if (b) return authUi(b); }
  function forwardedNetHeaders(url, init) { const source = init.headers === undefined && url instanceof Request ? url.headers : init.headers; if (source && typeof source === 'object' && typeof source[Symbol.iterator] === 'function') { const headers = new Headers(source); headers.delete('x-sl-session'); return headers; } return withoutSession(source || {}); }
  async function forwardedNetFetch(url, init) { const options = init ?? {}; const r = await apiFetch(url, { ...options, headers: forwardedNetHeaders(url, options) }); if (apiAddress(url)) await forwardedRefused(r); return r; }
  async function forwardedNetJson(url, init) { const options = init ?? {}; const r = await apiFetch(url, { ...options, headers: forwardedNetHeaders(url, options) }); return apiAddress(url) ? forwardedJson(r) : r.json().catch(() => ({ error: `HTTP ${r.status}` })); }
  async function forwardedNetStream(url, onEvent) { if (forwardedOut) return { signedOut: true }; const ac = new AbortController(), line = { close: () => ac.abort() }; LINES.add(line);
    try { const r = await forwardedNetFetch(url, { headers: { accept: 'text/event-stream' }, signal: ac.signal }); if (forwardedOut) { if (r.body) await r.body.cancel().catch(() => {}); return { signedOut: true }; } if (!r.ok || !r.body) { const j = await r.json().catch(() => null); return { error: j?.error || `HTTP ${r.status}`, status: r.status }; }
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = ''; for (;;) { const { value, done } = await rd.read(); if (done) return {}; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n\n')) >= 0) { const lineText = buf.slice(0, i).trim(); buf = buf.slice(i + 2); if (!forwardedOut && lineText.startsWith('data: ')) { try { onEvent(JSON.parse(lineText.slice(6))); } catch {} } } } }
    catch (e) { if (forwardedOut || e?.name === 'AbortError') return { signedOut: forwardedOut }; throw e; } finally { LINES.delete(line); } }
  function forwardedNetSocket(url) { if (forwardedOut) return null; const ws = new WebSocket(url); LINES.add(ws); let checked = false;
    ws.addEventListener('error', () => { if (!checked) { checked = true; forwardedCheckAuth(); } }); ws.addEventListener('close', () => LINES.delete(ws)); return ws; }
  const loadScript = (name) => { if (forwardedOut) return Promise.reject(new Error(FORWARDED_ENDED)); if (ADDON_FILES.has(name)) return Promise.resolve();
    const loaded = BR ? bridgeReq({ load: name }).then((r) => { if (r.error) throw new Error(r.error); })
      : new Promise((ok, no) => { const s = document.createElement('script'); s.src = assetAddress(`/${name}`); s.dataset.api = API; s.onload = ok; s.onerror = () => { if (!FORWARDED) return no(new Error(`${name} did not load`)); forwardedCheckAuth().then(() => no(new Error(`${name} did not load`))); }; document.head.appendChild(s); });
    return loaded.then(() => { ADDON_FILES.add(name); }); };
  function addonSetup(a) { if (forwardedOut || AD.on.some((x) => x.a === a) || (a.feature && S.off?.has(a.feature))) return;
    try { if (a.css) { const st = document.createElement('style'); st.textContent = a.css; root.appendChild(st); } AD.on.push({ a, hooks: a.setup(addonKit()) || {} }); render(); }
    catch (e) { console.error(`[stardust] add-on ${a.name}`, e); } }
  // what an add-on may use of the overlay: deliberately the parts the features need, not the whole of it
  function addonKit() { return {
    version: VERSION, api: (route, body, method, headers) => api(route, body, method, headers), apiBase: API, assets: ASSETS, bridged: BR, space: SPACE, mode: MODE,
    load: loadScript, bridge: FORWARDED ? () => Promise.resolve({ error: forwardedOut ? FORWARDED_ENDED : 'Forwarded mode has no bridge.' }) : (msg) => bridgeReq(msg), touch: () => TOUCH(),
    // a network for add-on scripts: through the extension's background when there is one (its calls skip the page's CSP)
    net: BR ? { json: async (url, init = {}) => { const r = await viaBridge(url, init, false); if (r.error) throw new Error(r.error); return JSON.parse(r.text); }, stream: (url, onEvent) => viaBridge(url, {}, true, onEvent) }
      : FORWARDED ? { fetch: forwardedNetFetch, out: () => forwardedOut, json: forwardedNetJson, stream: forwardedNetStream, socket: forwardedNetSocket } : null,
    state: S, patches: P, root, host, $: (q) => $(q), esc, ago, avatar, nameOf, icons: I, showTgl, toast, startCard, render: FORWARDED ? () => { if (!forwardedOut) render(); } : render, track, dropDrafts,
    applyPatch: FORWARDED ? (patch, force) => { if (!forwardedOut) return applyPatch(patch, force); } : applyPatch, removePatch: FORWARDED ? (id, quiet) => { if (!forwardedOut) return removePatch(id, quiet); } : removePatch,
    setShown: FORWARDED ? (map) => (forwardedOut ? Promise.resolve() : setShown(map)) : setShown, selsOf, selectorFor, labelFor, saveDraft, hashOf, b64of,
    signIn: { isSignIn, signedOut, needed: () => needSignIn(), hint: () => signInHint(), ...(FORWARDED ? {
      onEnded: (fn) => { if (typeof fn !== 'function') return () => {}; if (forwardedOut) queueMicrotask(fn); else FORWARDED_ENDED_HANDLERS.add(fn); return () => FORWARDED_ENDED_HANDLERS.delete(fn); } } : {}) },
    versions: { current: () => curView(), edited: () => edited(), apply: (id) => applyView(id), lit, redraw, settled },
    plan: (v) => sitePlan(v),
    // how far a thread's change reaches (the card's switch: { level: 'element' | 'block' | 'variant', block, classes? }), its label, and the
    // selector a change to an element is written with at a level (at block level: the kind of element at its place in the block, every instance)
    reach: { of: (t) => reachOf(t), label: (r) => reachLabel(r), sel: (el, level) => edSel(el, level === 'variant' ? 'block' : level) } }; }

  /* ---------- boot ---------- */
  function askName() { return new Promise((resolve) => { const f = $('.who'); const inp = f.querySelector('input'); bar.classList.add('ask'); f.classList.remove('hidden'); setTimeout(() => inp.focus(), 50);
    f.onsubmit = (e) => { e.preventDefault(); const n = firstName(inp.value); if (!n) { inp.focus(); return; } AUTHOR.name = n; localStorage.setItem('sl:name', n); window.postMessage({ __sl: 'name', name: n }, '*'); bar.classList.remove('ask'); f.classList.add('hidden'); toast(`Hi ${n}. Comments and changes on this page will carry your name.`, 3500); resolve(n); };
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') { inp.value = ''; } }; }); }
  function cannotStart(message, firstStart) { if (forwardedOut) return; startCard(`<p><b>The overlay could not start.</b></p><p class="sub">${esc(String(message || '').slice(0, 200))}</p><div class="acts"><button data-again>Try again</button></div>`);
    $('.startwrap [data-again]').onclick = () => { startCard(''); forwardedProblemText = ''; boot(true, firstStart); imsUi(); }; }
  async function boot(again, retry) { const firstStart = !again || retry; if (!AUTHOR.name && MODE !== 'viewer' && !BR) await askName(); if (!AUTHOR.name && !again) chameleon.watch();
    if ((window.__SL_START === 'save' || /[#&]sl-model\b/.test(location.hash)) && !again) { const at = window.__SL_AT || new URLSearchParams(location.hash.slice(1)).get('sl-at'); window.__SL_START = ''; window.__SL_AT = ''; if (/sl-model/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); setSave(true); render(); toast('Drag anything from here into the page beside. ↑ ↓ pick a bigger or smaller part.', 5000); if (at) markSaved(at); } let r; try { r = await api('identify', {}); } catch { if (FORWARDED) return cannotStart('The API could not be reached.', firstStart); startCard(`<p>Stardust cannot reach its API at ${esc(API)}.</p><p>Start it (<code>npm start</code>, or <code>node packages/node/server.mjs</code>) or set the server in the extension options.</p>`); return; }
    if (forwardedOut) return; if (isSignIn(r?.error)) { signedOut(); return; } if (FORWARDED && r?.error) return cannotStart(r.error, firstStart); maybeTour();
    loadBoard();
    S.page = r.page; forwardedProblemShow(); S.off = new Set([...(Array.isArray(r.off) ? r.off : []), ...(Array.isArray(O.off) ? O.off : [])]); $('.svs').classList.toggle('hidden', S.off.has('gallery')); $('.views').classList.toggle('hidden', S.off.has('versions')); if (S.off.has('split')) $('.sps').classList.add('hidden');
    addonUse = addonSetup; for (const a of ADDONS) addonSetup(a); // registered before: set up now the features are known
    for (const f of Array.isArray(r.addons) ? r.addons : []) loadScript(f).catch((e) => console.warn('[stardust]', e.message)); // the server's add-ons
    libDetect().then((l) => { if (l) render(); }).catch(() => {}); // the site's block library, on an Edge Delivery host
    // a canvas opened in a tab of its own (cvOpenTab): the page it came from, for its way back; the address is put back as it was
    { const m = location.hash.match(/[#&]sl-cv-from=([^&]*)/); if (m) { try { sessionStorage.setItem('sl:cv-from', decodeURIComponent(m[1])); sessionStorage.setItem('sl:cv-tab', '1'); } catch {}
      const rest = location.hash.replace(/[#&]sl-cv-from=[^&]*/, '').replace(/^&/, '#'); history.replaceState(history.state, '', `${location.pathname}${location.search}${rest.length > 1 ? rest : ''}`); } }
    // the virtual component view, on any page: ?sl-component=<block>, the block list with no block named, ?sl-new-block a new block's canvas
    const vm = (location.search + location.hash).match(/[?&#]sl-component(?:=([a-z0-9-]*))?(?=[&#]|$)/); const vq = vm?.[1] || ''; const nb = /[?&#]sl-new-block(?=[&#=]|$)/.test(location.search + location.hash);
    if ((vm || nb) && !document.querySelector('main')) toast('This page has no content to draw a canvas from (the site may have refused it: wait, then reload).', 7000);
    else if (nb) canvasMount({ component: '', virtual: true, fresh: true });
    else if (/[?&]sl-variants(?=[&=]|$)/.test(location.search)) pvMount();
    else if (vm) canvasMount({ component: vq, virtual: true });
    else if (r.page?.component != null) canvasMount(r.page); // the component canvas
    else if (r.page?.design === 'max') api('components', {}, 'GET').then((x) => { if (x?.blocks) { CV.links = new Set(Object.keys(x.blocks)); render(); } }).catch(() => {});
    // the changes made for every page of the site (All <block> blocks, This style everywhere), applied first, on any page of the site, known or not
    S.site = await api('site/changes', {}).then((x) => (Array.isArray(x.changes) ? x.changes : [])).catch(() => []); if (forwardedOut) return; for (const c of S.site) if (c.shown !== false && Array.isArray(c.ops)) applyPatch({ id: c.proposalId, ops: c.ops });
    cvKnown().then(() => setTimeout(placeMade, 1500)); // a block made in another tab while this one was away
    setTimeout(() => madeOnPage().catch(() => {}), 1200); // this page's blocks made in Stardust, not on the site yet
    // a draft opened in a tab of its own (?sl-draft=<set>:<slug>): this page drawn as the draft, its looks and blocks too, and why it is there
    { const dr = /^([A-Za-z0-9_]{3,60}):([a-z0-9-]{1,60})$/.exec(new URL(location.href).searchParams.get('sl-draft') || '');
      if (dr) api('variants/doc', { setId: dr[1], slug: dr[2] }).then(async (x) => { if (!x?.html) return toast('That draft is not there any more.', 4000); PV.explain = x.variant; await pvReady(document); await pvDrawDoc(document, x.html);
        if (x.made?.looks?.length || x.made?.blocks?.length) for (const ms of [0, 1500, 4000]) setTimeout(() => pvDressDoc(document, x.made), ms); toast(`Draft “${x.variant.title || x.variant.slug}”: drawn by Stardust, not written to DA yet.`, 5000); }).catch(() => {}); }
    // a new page's draft opened in a tab of its own (?sl-np=<thread>): the page it was started from drawn as the new page, its attached
    // images and its new blocks too (until it is written, nothing of it is on the site)
    { const nt = /^[A-Za-z0-9_]{3,60}$/.exec(new URL(location.href).searchParams.get('sl-np') || '')?.[0];
      if (nt) api('page/draft', { threadId: nt }).then(async (x) => { if (!x?.html) return toast('That new page is not there any more.', 4000); await pvReady(document);
        let html = x.html; for (const im of x.images || []) html = html.split(`attachment:${im.n}`).join(await imgUrl(im.url)); await pvDrawDoc(document, html);
        if (x.blocks?.length) for (const ms of [0, 1500, 4000]) setTimeout(() => pvDressDoc(document, { looks: [], blocks: x.blocks }), ms); if (x.title) document.title = x.title;
        toast(x.written ? `The new page ${x.path} is written: ${x.written.url}` : `Draft of the new page ${x.path}: drawn by Stardust, not written to DA yet. Save it from its thread or the New page window.`, 6000); }).catch(() => {}); }
    // a variant's own page: why it is there; the looks and blocks made for it, drawn here until their code is on the site
    if (/\/variants\/(set-[a-z0-9]+\/)?[a-z0-9-]+\/?$/.test(location.pathname)) api('variants/explain', {}).then((x) => { if (!x?.variant) return; PV.explain = x.variant; const made = x.variant.made;
      if (made?.looks?.length || made?.blocks?.length) for (const ms of [0, 1500, 4000]) setTimeout(() => pvDressDoc(document, made), ms); }).catch(() => {});
    if (!r.page) { startCard('<p>Stardust works on web pages (http and https) only.</p>'); wireStart(); return; }
    if (r.page.flow === 'direct') { $('.op').classList.add('hidden'); const b = $('.rdz'); b.classList.toggle('hidden', S.off.has('direct')); b.disabled = false; b.title = r.page.draft ? 'Stardust: how this redesign was made' : 'Stardust: redesign this page from a direction';
      let info = null; if (/sl-reveal=/.test(location.hash) && firstStart) { try { info = JSON.parse(new URLSearchParams(location.hash.slice(1)).get('sl-direct') || 'null'); } catch {} history.replaceState(null, '', location.pathname + location.search); }
      let sp = null; if (/sl-split=/.test(location.hash) && firstStart) { try { sp = JSON.parse(new URLSearchParams(location.hash.slice(1)).get('sl-split') || '{}'); } catch { sp = {}; } history.replaceState(null, '', location.pathname + location.search); }
      if (sp) { DR.split = true; S.barOff = true; { const w = document.createElement('div'); w.className = 'wait'; w.innerHTML = MARK(44); ui.appendChild(w); } render(); relayOut({ type: 'hello', keys: [] }); }
      if (info) await directResume(info); if (forwardedOut) return;
      S.threads = r.threads || []; S.views = r.views || []; const saved = localStorage.getItem(`sl:view:${r.page.id}:${SPACE}`); S.viewId = S.views.some((v) => v.id === saved) ? saved : null;
      proposals().forEach((pr) => { if (shownOf(pr) && pr.ops) applyPatch({ id: pr.id, ops: pr.ops }); }); render(); openLinkedVersion(); resume();
      hooks('ready'); // as on any page (add-ons set up above saw no rows yet); before the direction card, so a card an add-on starts here gives way to it
      if (!r.page.draft && firstStart && !S.off.has('direct')) directAsk(); return; }
    if (r.page.redesign?.draftUrl || (r.page.draft && r.page.run)) { const b = $('.rdz'); b.classList.remove('hidden'); b.classList.add('top'); b.disabled = false; b.title = r.page.draft ? 'How this redesign was made' : 'Redesign this page'; b.innerHTML = I.wand; }
    let fromRun = false; // the designer arrives from a redesign run: its card and the select tool are what they see, not an offer to read
    // the draft in the right pane of a split: hidden (veil) until the run on the original reaches the build; it carries on once built
    if (/sl-split=/.test(location.hash) && firstStart) { history.replaceState(null, '', location.pathname + location.search); DR.split = true; S.barOff = true;
      { const w = document.createElement('div'); w.className = 'wait'; w.innerHTML = MARK(44); ui.appendChild(w); } render(); const built = new Promise((res) => { DR.builtRes = res; }); relayOut({ type: 'hello', keys: [] }); await built; if (forwardedOut) return; fromRun = true; }
    // the same run without split view: the draft took the original's tab and picks the run up
    if (/sl-reveal=/.test(location.hash) && /sl-direct=/.test(location.hash) && firstStart && r.page.run) { let info = {}; try { info = JSON.parse(new URLSearchParams(location.hash.slice(1)).get('sl-direct') || '{}'); } catch {} history.replaceState(null, '', location.pathname + location.search); await directResume(info); if (forwardedOut) return; fromRun = true; }
    if (/sl-reveal=/.test(location.hash) && firstStart) { let prior = []; try { prior = JSON.parse(new URLSearchParams(location.hash.slice(1)).get('sl-run') || '[]'); } catch {} history.replaceState(null, '', location.pathname + location.search); await reveal(stepUi(prior)); if (forwardedOut) return; startCard(''); toast('Every word and image kept. This is a draft: edit it here, or in its editor.', 5000); }
    S.threads = r.threads || []; S.views = r.views || []; const saved = localStorage.getItem(`sl:view:${r.page.id}:${SPACE}`); S.viewId = S.views.some((v) => v.id === saved) ? saved : null; cvKnown.go?.();
    proposals().forEach((pr) => { if (shownOf(pr) && pr.ops) applyPatch({ id: pr.id, ops: pr.ops }); }); render(); openLinkedVersion(); resume(); hooks('ready');
    S.threads.filter((x) => x.engine && !x.engine.done).forEach(followRun); // a run still going (the page was reloaded during it)
    const savedRd = S.views.find((v) => v.id === S.viewId && v.kind === 'redesign'); if (savedRd) showRedesign(savedRd);
    // pages without a prepared reading are read live by OpTel (any page); the redesign button needs the site's design
    designRead(); const srcP = api('optel/source', {}).catch(() => null); srcP.then((src) => { RD.canRedesign = !!src?.redesign; RD.canCode = !!src?.code; paintPage(); });
    if (r.page.generic || !r.page.optel?.prepared) { if (S.threads.some((t) => t.kind === 'issue')) { RD.started = true; lastRead(); }
      // OpTel only where the page collects it (its icon, the offer to read, the domain key); scripts can arrive late, so it looks again
      // (or where its data comes from a live site: a copy, a design that replaces a live page)
      const op = $('.op'); const wait = (w) => { op.classList.remove('hidden'); op.classList.toggle('wait', w); op.disabled = w; op.title = w ? 'Real Usage Data: looking for this page\'s usage data…' : 'Real Usage Data: read this page with its real visits, and the status of the read'; }; wait(true); render();
      const has = optelPresent() || !!issueThreads().length || !!(await srcP)?.mapped || await new Promise((ok) => setTimeout(() => ok(optelPresent()), 2500)); wait(!has);
      if (!has) { setTimeout(() => { if (forwardedOut) return; if (optelPresent()) wait(false); else { op.title = 'Real Usage Data: this page collects no usage data'; } }, 6000); render(); return; }
      // no offer to read on arrival: the OpTel button opens its card, with the button to read when the page has not been read
      render(); return; }
    $('.op').classList.remove('hidden'); }
  /* ---------- across a reload: the overlay comes back as it was left ----------
     Kept for this tab (sessionStorage) when the page goes away: the tool on, the gallery, which comments are open and where their cards were
     moved, comments not sent yet with what was typed and attached. Answers still being written (the API finishes and keeps them, marked busy
     on the thread meanwhile) show their agent working and come in when they land. */
  const UIKEY = `sl:ui:${location.pathname}${location.search}`;
  addEventListener('pagehide', () => { if (!S.visible || !S.page) { sessionStorage.removeItem(UIKEY); return; }
    const typed = {}; for (const t of S.threads) { const v = cardNodes.get(t.id)?.el.querySelector('.reply textarea')?.value; if (v?.trim()) typed[t.id] = v; }
    const ids = Object.values(S.attach).flat(); const only = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => ids.includes(k) && !v.pending));
    const drafts = S.threads.filter((t) => t.draft).map(({ id, selector, selectors, offset, label, createdAt }) => ({ id, selector, selectors, offset, label, createdAt }));
    try { sessionStorage.setItem(UIKEY, JSON.stringify({ select: S.select, comments: S.comments, save: S.save, gal: S.gal ? { forId: S.gal.forId } : null, open: S.open, exp: [...S.exp], round: [...S.round], drafts, typed, attach: S.attach, files: only(S.files), incoming: only(S.incoming) })); } catch {} });
  // a first visit (nothing kept for this browser, no comment yet): Select is on, the tools are named, one line says what to do; gone at the first pick
  // the first-use line is about editing the page: never on a canvas (the variants', a block's), where it would point at nothing
  const onCanvas = () => PV.on || CV.on || /[?&]sl-(variants|component|new-block)\b/.test(location.search);
  function firstUse() { if (localStorage.getItem('sl:seen') || S.threads.length || S.save || TOUCH() || TILE || S.barOff || onCanvas()) return; setCm('select', true); bar.classList.add('named'); const F = edH('div', { class: 'first' }); const names = [['.ask', 'Ask'], ['.sel', 'Select'], ['.cmt', 'Comments'], ['.sv', 'Gallery'], ['.views', 'Versions']].filter(([q]) => !$(q)?.closest('.hidden')).map(([q, nm]) => { const n = edH('b', {}, nm); n._q = q; F.appendChild(n); return n; }); const c = edH('div', { class: 'coach' }, 'Click any part of the page, then say what to change'); F.appendChild(c); bar.parentNode.appendChild(F);
    // gone at the first real action: a pick (newThread), any press on the overlay (a tool, a card, a panel, a reply), or a thread you already wrote in
    // (one loaded after this ran); put away, not gone, while a panel or menu sits above the bar where the line would cover it
    root.addEventListener('pointerdown', firstDone, { capture: true, once: true });
    const lay = () => { if (!F.isConnected) return; if (S.threads.some((t) => t.entries?.some((e) => agentOf(e.author) === 'designer'))) return firstDone(); const B = bar.getBoundingClientRect(); F.style.display = bar.classList.contains('hidden') || bar.classList.contains('mini') || S.menu || S.gal || $('.startwrap > *, .runwrap > *') ? 'none' : ''; for (const n of names) { const r = $(n._q).getBoundingClientRect(); n.style.display = r.width ? '' : 'none'; n.style.left = `${r.left + r.width / 2}px`; n.style.top = `${B.top - 6}px`; } c.style.left = `${B.left + B.width / 2}px`; c.style.top = `${B.top - 30}px`; setTimeout(lay, 250); }; lay(); }
  function resume() { let u = null; try { u = JSON.parse(sessionStorage.getItem(UIKEY) || 'null'); } catch {} sessionStorage.removeItem(UIKEY); if (!u) firstUse();
    if (u) { if (u.save) saveToggle(true); else { if (u.select) setCm('select', true); if (u.comments) setCm('comments', true); }
      for (const d of u.drafts || []) if (!S.threads.some((t) => t.id === d.id)) S.threads.push({ ...d, kind: 'designer', entries: [], draft: true });
      const has = (id) => S.threads.some((t) => t.id === id); S.files = { ...(u.files || {}), ...(S.files || {}) }; Object.assign(S.incoming, u.incoming || {});
      for (const [id, a] of Object.entries(u.attach || {})) if (has(id)) S.attach[id] = a;
      S.round = new Set((u.round || []).filter(has)); S.exp = new Set((u.exp || []).filter(has)); S.open = has(u.open) ? u.open : null; if (u.gal) galleryToggle(u.gal.forId || null);
      render(); for (const [id, v] of Object.entries(u.typed || {})) { const ta = cardNodes.get(id)?.el.querySelector('.reply textarea'); if (ta) { ta.value = v; ta.dispatchEvent(new Event('input', { bubbles: true })); } } }
    const live = (b) => b && Date.now() - Date.parse(b.at) < 10 * 60e3;
    for (const t of S.threads) if (live(t.busy) && !S.working[t.id]) { S.working[t.id] = { thinking: '', agent: t.busy.agent, resumed: true }; S.scroll[t.id] = 1e6; }
    if (Object.values(S.working).some((w) => w.resumed)) { render(); clearTimeout(resume.t); resume.t = setTimeout(landed, 2500); } }
  async function landed() { const r = await api('threads', {}, 'GET').catch(() => null); if (forwardedOut) return; if (!Array.isArray(r?.threads)) { resume.t = setTimeout(landed, 5000); return; }
    for (const [id, w] of Object.entries(S.working)) { if (!w.resumed) continue; const t = S.threads.find((x) => x.id === id), n = r.threads.find((x) => x.id === id);
      if (t && n?.busy && Date.now() - Date.parse(n.busy.at) < 10 * 60e3) continue; delete S.working[id]; if (!t || !n) continue;
      const had = new Set(t.entries.map((e) => e.id)); delete t.busy; Object.assign(t, n); S.scroll[id] = 1e6;
      for (const e of t.entries) if (!had.has(e.id)) { fresh(e.id); if (e.proposal?.ops && shownOf(e.proposal)) applyPatch({ id: e.proposal.id, ops: e.proposal.ops }); } }
    render(); if (!forwardedOut && Object.values(S.working).some((w) => w.resumed)) resume.t = setTimeout(landed, 2500); }
  function openLinkedVersion() { const m = location.hash.match(/[#&]sl-version=([a-z0-9_]{3,60})/i); if (!m) return; history.replaceState(null, '', location.pathname + location.search);
    const v = S.views.find((x) => x.id === m[1]); if (!v) return toast('That version is no longer on this page.', 4000); applyView(v.id, false).then(() => toast(`Showing “${v.name}”.`, 3000)); }
  // OpTel collects on this page: EDS's sampleRUM, the RUM script (rum.hlx.page, rum.aem.page, ot.aem.live, the helix-rum packages), or its beacons already sent
  const RUM = /rum\.hlx\.page|rum\.aem\.page|ot\.aem\.live|helix-rum-(js|enhancer)|\/\.rum\//;
  const optelPresent = () => !!(window.hlx?.rum || typeof window.sampleRUM === 'function' || [...document.scripts].some((x) => RUM.test(x.src || '') || (!x.src && RUM.test((x.textContent || '').slice(0, 4000)))) || performance.getEntriesByType('resource').some((e) => RUM.test(e.name)));
  // re-render on scroll/resize only (cheaper than every frame)
  let tick = false; const onScroll = () => { if (tick) return; tick = true; requestAnimationFrame(() => { tick = false; render(); }); }; addEventListener('scroll', onScroll, true); addEventListener('resize', onScroll);
  mounted = window.__stardustLive = { toggle, state: S, applyPatch, removePatch, analyse, reveal, redesign: redesignRun, optel: { read: optelRun, state: RD }, captureScreen, api: API, src: script?.src || null, mode: MODE, ...(FORWARDED ? { forwarded: true } : {}) };
  if (window.__SL_ZOOM && window.__SL_ZOOM !== 1) setZoom(window.__SL_ZOOM);
  if (BR) window.postMessage({ __sl: 'shown', on: true }, '*'); // on this tab until closed: a reload brings it back
  boot();
  if (BR && !WF && /[#&]sl-wall\b/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search); wallOpen(); }
  return window.__stardustLive;
  }
  // the host's way in: Stardust.mount(options) once (a second call toggles the overlay, as a second click on the extension's icon does)
  const opt = (o = {}) => ({ ...o, transport: o.transport === 'bridge' ? 'bridge' : 'fetch', off: Array.isArray(o.off) ? o.off.map(String) : [] });
  if (!KEEP_STARDUST) { publishedMount = (o) => start(opt(o)); window.Stardust = Object.assign(window.Stardust || {}, { version: VERSION, mount: publishedMount, use }); for (const a of window.__slAddons || []) use(a); }
  // the extension and a plain script tag mount at once, as before; data-manual (or window.__SL_MANUAL) leaves it to the host's mount().
  // A site that installs the overlay steps aside for the Stardust extension: when the extension has marked the page (data-stardust-extension
  // on <html>, set before the page's scripts run), a copy the site loads asks for the extension's instead (the stardust:extension-wanted
  // event), which carries the person's own sign-in and settings, rather than a second one that would ask them to sign in on this host
  const manual = (script?.dataset && 'manual' in script.dataset) || window.__SL_MANUAL; const initial = opt(fromPage());
  // In forwarded mode this page copy is the one whose forwarding path carries the host's sign-in; replacing it with the extension would lose that
  // route. Other site-installed copies still step aside as before.
  if (!manual && initial.auth !== 'forwarded' && !window.__SL_BRIDGE && document.documentElement?.hasAttribute('data-stardust-extension')) document.dispatchEvent(new CustomEvent('stardust:extension-wanted'));
  else if (!manual) start(initial);
})();

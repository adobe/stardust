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
// Stardust — the page's side of a look (FEEDBACK F31). build.mjs puts the overlay's own drawing and measuring code (the parts of
// overlay.js between its see-frame marks) where this file says "<parts>", and that is see-frame.js; this file alone lacks them. It runs in the page's world,
// in two places and nowhere else: a frame of the extension's own offscreen document (the background registers it for the page's site while
// it looks, and it stays asleep in every other frame and tab), and a background tab the extension drives with Chrome's screenshot command.
// There it draws a draft on the page as the board does, measures it as the gate and the review do, and pictures it: the page's own elements
// redrawn by the browser from their computed styles (an SVG drawn on a canvas), whole, at the frame's width, nothing scrolled. It holds no
// session, no token and no way to the extension: it answers its own page's frame parent, and only when that is the extension's page.
// A third place, on request: the page the overlay is on (the background puts it there when the overlay asks, with window.__slSeeHere set),
// where it does one thing: picture one element of the page as the browser draws it, for a board's own cells. Nothing else wakes there.
(() => {
const PV = {}; // (the board's state: here only what the shared code keeps of what it asked the site)
const XHTML = 'http://www.w3.org/1999/xhtml';
const ancestors = (() => { try { return [...location.ancestorOrigins]; } catch { return []; } })();
// this extension's own address, read from where this script was loaded (a page's script cannot be told it another way)
const SELF = (() => { const m = /chrome-extension:\/\/([a-p]{32})\//.exec(String(new Error().stack || '')); return m ? `chrome-extension://${m[1]}` : ''; })();
const HIDDEN = window !== window.top && !!SELF && ancestors.length > 0 && ancestors[ancestors.length - 1] === SELF; // in the offscreen document's frame, or a frame inside it
const DIRECT = HIDDEN && ancestors.length === 1; const TAB = window === window.top && window.__slSeeTab === true; const HERE = !HIDDEN && !TAB && window.__slSeeHere === true;
if (!HIDDEN && !TAB && !HERE) return; if (HERE && window.__slSeePicture) return;
const ours = (el) => !!el?.closest?.('[data-sl-chrome]');
let NEXT = false; // (the new interface asks for this look: the job says it at its first step)
// (what the shared code asks of where it runs. A draft's behaviour is in this window already, put there by the background as the page began
// (see.js, code.js), or it is not run: nothing here makes code of a text, and nothing here says so but the mark on the element. The page's own
// modules are imported here, in its own realm)
const codeMake = () => null;
const codeIn = async () => {};
const codeOff = () => {};
const pvImportIn = (win, urls) => Promise.all(urls.map((u) => import(u).catch(() => null)));
// <parts> (build.mjs puts the overlay's shared code here)

// A page nobody looks at draws no frames: what a site's code waits for from the screen never comes (an animation frame, "this is in view",
// "this was resized"). Here they come at once: a frame is as tall as its page, so everything on it is in view.
const observers = new Set();
let PRESSING = false; // (a new block's controls are being used: what is in view is then told as it is, or a row could not know where it stands)
const inView = (target, root) => { const t = target.getBoundingClientRect(); let l = t.left, r = t.right, p = t.top, b = t.bottom;
  for (let n = target.parentElement; n && n !== document.body; n = n.parentElement) { if (getComputedStyle(n).overflowX !== 'visible') { const x = n.getBoundingClientRect(); l = Math.max(l, x.left); r = Math.min(r, x.right); p = Math.max(p, x.top); b = Math.min(b, x.bottom); } if (n === root) break; }
  return t.width && t.height ? Math.max(0, r - l) * Math.max(0, b - p) / (t.width * t.height) : 0; };
if (HIDDEN || TAB) pvKeepRequests(window);
if (HIDDEN || TAB) { window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16); window.cancelAnimationFrame = (id) => clearTimeout(id);
  const entry = (target) => { const r = target.getBoundingClientRect(); const size = [{ inlineSize: r.width, blockSize: r.height }]; return { target, isIntersecting: true, intersectionRatio: 1, boundingClientRect: r, intersectionRect: r, rootBounds: null, time: performance.now(), contentRect: r, borderBoxSize: size, contentBoxSize: size, devicePixelContentBoxSize: size }; };
  const make = () => class { constructor(cb, opts) { this.cb = cb; this.els = new Set(); this.root = opts?.root || null; this.rootMargin = opts?.rootMargin || '0px'; this.thresholds = [].concat(opts?.threshold ?? 0); observers.add(this); }
    observe(el) { if (!el || this.els.has(el)) return; this.els.add(el); setTimeout(() => this.tell([el]), 30); }
    tell(els) { const list = els.filter((e) => this.els.has(e) && e.isConnected).map((e) => { const x = entry(e); if (!PRESSING || this.constructor.resizes) return x; const n = inView(e, this.root); if (n >= Math.max(0.001, Math.min(...this.thresholds))) return { ...x, intersectionRatio: n }; return { ...x, isIntersecting: false, intersectionRatio: n }; });
      if (PRESSING && !this.constructor.resizes) { const now = list.map((x) => Math.round(x.intersectionRatio * 20)).join(); if (now === this.last) return; this.last = now; } if (list.length) try { this.cb(list, this); } catch (e) { setTimeout(() => { throw e; }); } }
    unobserve(el) { this.els.delete(el); } disconnect() { this.els.clear(); } takeRecords() { return []; } };
  window.IntersectionObserver = make(); const RO = make(); RO.resizes = true; window.ResizeObserver = RO; }
const resized = () => { for (const o of observers) if (o.constructor.resizes) o.tell([...o.els]); };
if (!DIRECT && !TAB && !HERE) return; // a frame inside the page's frame: drawn like the rest of the page, asked nothing

const main = () => document.querySelector('main');
const words = (e) => String(e?.message || e).slice(0, 160);
// the site's first pass over the page: its sections loaded, no block still loading (or the time is up)
async function settled(ms = 12000) { for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (document.readyState === 'complete' && main() && !document.querySelector('main [data-section-status]:not([data-section-status="loaded"]), main [data-block-status="loading"]')) break; await pause(250); } await pause(300); }
// what plays out over time is taken at its end (an entrance that fades in is in), and every picture is asked for, a few at a time
// (asking for all of them at once is what a site's proxy refuses). A picture is in when it has loaded, or failed: its decode() is not waited
// for, since in a page nobody looks at the browser puts that off, and each few pictures then cost the whole four seconds
const arrived = (im) => (im.complete ? null : new Promise((ok) => { im.addEventListener('load', ok, { once: true }); im.addEventListener('error', ok, { once: true }); }));
async function drawnOut() { try { for (const a of document.getAnimations()) { try { a.finish(); } catch {} } } catch {}
  const lazy = [...document.querySelectorAll('img[loading="lazy"]')]; for (let i = 0; i < lazy.length; i += 6) { const some = lazy.slice(i, i + 6); for (const im of some) im.loading = 'eager';
    await Promise.race([Promise.allSettled(some.map(arrived)), pause(4000)]); }
  await pvPicturesSettled(main() || document.body); await Promise.race([document.fonts?.ready, pause(3000)]); }
// (what goes by the screen's height goes by a screen's, however tall the frame grows: the same rule as the board's, pvHold)
const held = () => pvHold(document, document.documentElement.clientWidth < 700 ? 844 : 900);
const height = () => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);
const dressed = (made) => (made?.looks?.length || made?.blocks?.length ? new Promise((ok) => { pvDressDoc(document, { looks: made.looks || [], blocks: made.blocks || [] }, ok); setTimeout(ok, 8000); }) : null);
let made0 = null;
// the page whole: every block with its styles in and its code run (FEEDBACK F45); what a block lacks is asked for again in place, after a
// pause, twice at most. { again: how often, why: what is still missing }
async function whole() { for (let again = 0; ; again += 1) { const miss = await pvUnstyled(document); if (!miss.length) return { again }; if (again >= 2) return { again, why: pvUnstyledWhy(miss) };
  await pause(again ? 5000 : 1500); await pvRestyle(document, miss); } }

const API = {
  // (carousels on their first slide, then what the page is in numbers: read before anything on it is used)
  async sizes() { nxToFirst(document); await pause(150); return nxSizes(document); },
  // is this the site's page (a login, a proxy's refusal and an error page have no main)?
  async state({ next } = {}) { if (next === true) NEXT = true; for (let i = 0; i < 40 && document.readyState !== 'complete'; i += 1) await pause(250); return { site: !!main(), title: (document.title || document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80) }; },
  // a draft drawn on this page as the board draws one: once the site has decorated the page, its main replaced by the draft's sections and
  // decorated again by the site's own code, then the run's new looks and blocks on it
  async draw({ html, made }) { made0 = made; if (!(await pvReady(document))) return { drawn: false, why: main() ? 'the site did not decorate the page in time' : 'the frame shows another page than the site\'s' };
    try { await pvDrawDoc(document, String(html || '')); } catch (e) { return { drawn: false, why: `drawing it failed: ${words(e)}` }; }
    await dressed(made); if (!document.querySelector('main > [data-sl-sec]')) return { drawn: false };
    // (drawn only with every block's styles in and its code run, FEEDBACK F45)
    const w = await whole(); if (w.why) return { drawn: false, unstyled: true, why: w.why, again: w.again };
    document.__slDrawn = true; return { drawn: true, again: w.again }; },
  // a written variant: the set's new looks and blocks on it, as on the board
  async dress({ made }) { made0 = made; await settled(); await dressed(made); return {}; },
  async ready() { await settled(); await dressed(made0); const w = document.__slDrawn ? { again: 0 } : await whole(); if (w.why) return { height: height(), unstyled: w.why, again: w.again }; await drawnOut(); held(); return { height: height(), again: w.again }; },
  // the frame has taken the page's height: what watches sizes is told, the pictures that came into view are waited for, the new pieces put
  // last in the head again (after the stylesheets the site has loaded since)
  async grown() { held(); resized(); await pause(250); await dressed(made0); held(); await pvPicturesSettled(main() || document.body); return { height: height() }; },
  async gateOrig() { return pvGateOrig(document); },
  async gateLoads() { return pvGateLoads(document); },
  async gateOne({ v, made, dev, orig, loads }) { if (v.draft && !document.querySelector('main > [data-sl-sec]')) return { undrawn: true, undrawnWhy: 'its frame shows the page without the draft' };
    return pvGateOne(document, v, pvMadeFor(v, made), dev, orig, loads); },
  async pieces({ v, made, dev }) { return pvPieces(document, pvMadeFor(v, made)).map((pc) => { const r = pc.el.getBoundingClientRect();
    return { what: pc.what, findings: pvPieceFindings(pc, v.slug, dev), rect: r.width > 8 && r.height > 8 ? { x: Math.max(0, Math.round(r.left + scrollX)), y: Math.max(0, Math.round(r.top + scrollY - 16)), w: Math.round(Math.min(r.width, innerWidth)), h: Math.round(Math.min(r.height + 32, 1600)) } : null }; }); },
  // (tight: only what a phone's width can bring, a part's end against the next)
  async measured({ labels, joins, news, tight }) { const area = main() || document.body; return Object.fromEntries((labels || []).map((l) => [l, pvPageFindings(area, l, { joins: !!joins, phone: !!tight, news: news || [] })])); },
  // (at another width than the frame's own: what is watched is told, the page laid out again)
  async edges({ label, news }) { held(); resized(); await pause(250); return pvEdges(main() || document.body, label, news || []); },
  // the controls of the draft's new blocks, each used once: last, since it changes what is on the page
  async pressed({ v, made, dev }) { PRESSING = true; const tell = () => { for (const o of observers) if (!o.constructor.resizes) o.tell([...o.els]); }; tell(); await pause(100);
    return pvPress(document, pvMadeFor(v, made).blocks.map((b) => b.name), `${v.slug}, the new block {} (${dev})`, tell); },
  async picture({ rects, max }) { return picture(rects || [], max || 1000); },
  // A block's change on this page before its code is saved (the overlay's Save code card): the new looks and the revisions' styles on the
  // page, each look put on the block's instances as an author would, the revisions' behaviour run, then what the pieces show at this width
  async blockCheck({ block, looks, revisions, js, dev, label }) { await settled(); const made = { looks: looks || [], blocks: (revisions || []).map((r) => ({ name: block, css: r.css || '' })) }; made0 = made;
    // (a revision changes the block itself: its instances are measured before it is put on and after, and only what it brought is held
    // against it: a row that spills, a label broken inside a word, FEEDBACK F46)
    const own = () => [...document.querySelectorAll(`main .${CSS.escape(block)}`)].filter((x) => x.classList[0] === block || x.dataset.blockName === block).slice(0, 4); const at = `${label || 'its page'}, the ${block} block (${dev})`;
    const before = made.blocks.length ? new Set(own().flatMap((x) => measureArea(x, at))) : null; await dressed(made);
    const inst = [...document.querySelectorAll(`main .${CSS.escape(block)}`)].filter((x) => x.classList[0] === block || x.dataset.blockName === block); for (const x of inst) for (const l of made.looks) x.classList.add(l.class);
    if (js) { const run = codeOf(window, js); if (run) { try { run.call(window, 'replay'); } catch (e) { console.warn('[stardust live] the behaviour, on its page', e); } } else codeStays(inst, js); await pause(400); }
    // (only the block's own pictures are asked for and waited for: the rest of the page is not what is checked)
    try { for (const a of document.getAnimations()) { try { a.finish(); } catch {} } } catch {} const pics = inst.flatMap((x) => [...x.querySelectorAll('img')]); for (const im of pics) im.loading = 'eager';
    await Promise.race([Promise.allSettled(pics.map((im) => (im.complete ? null : im.decode()))), pause(4000)]); await Promise.race([document.fonts?.ready, pause(1500)]);
    const findings = []; for (const pc of pvPieces(document, { looks: made.looks, blocks: [] })) findings.push(...pvPieceFindings(pc, label, dev));
    if (before) for (const x of own()) for (const f of measureArea(x, at)) if (!before.has(f) && !findings.includes(f)) findings.push(f);
    return { instances: inst.length, replayed: inst.filter((x) => x.hasAttribute('data-sl-replayed')).length, findings }; },
};

// ---------- the page pictured by the browser: its elements redrawn from their computed styles in an SVG, drawn on a canvas ----------
// Close, not exact: no scrolling inside boxes, no frames inside the page, a picture another site will not share left grey.
const INHERITED = new Set(('border-collapse border-spacing caption-side color color-scheme direction empty-cells font-family font-feature-settings font-kerning font-optical-sizing font-palette font-size font-size-adjust font-stretch font-style font-synthesis-small-caps font-synthesis-style font-synthesis-weight font-variant-alternates font-variant-caps font-variant-east-asian font-variant-emoji font-variant-ligatures font-variant-numeric font-variant-position font-variation-settings font-weight hyphenate-character hyphens image-rendering letter-spacing line-break line-height list-style-image list-style-position list-style-type overflow-wrap quotes tab-size text-align text-align-last text-anchor text-indent text-rendering text-shadow text-transform text-underline-offset text-underline-position text-wrap-mode text-wrap-style visibility white-space-collapse word-break word-spacing writing-mode text-orientation fill fill-opacity fill-rule stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width paint-order shape-rendering clip-rule color-interpolation color-interpolation-filters dominant-baseline text-decoration-skip-ink text-emphasis-color text-emphasis-position text-emphasis-style text-size-adjust -webkit-text-fill-color -webkit-text-stroke-color -webkit-text-stroke-width -webkit-font-smoothing').split(' '));
const NOT_DRAWN = /^(transition|animation|cursor|pointer-events|will-change|scroll-|overscroll-|touch-action|user-select|caret-|resize$|speak|page-break|break-|orphans$|widows$|content-visibility|contain|container|view-transition|anchor-|position-try|position-anchor|position-area|timeline-|view-timeline|interpolate-size|app-region|field-sizing|offset-|inline-size|block-size|min-inline|max-inline|min-block|max-block|margin-inline|margin-block|padding-inline|padding-block|inset-|border-inline|border-block|border-start|border-end|overflow-inline|overflow-block|perspective-origin|transform-origin|-webkit-(?!text-fill-color|text-stroke|line-clamp|box-orient|background-clip|mask|font-smoothing))/;
// colours that follow the text's own unless set: left unsaid when they do
const FOLLOWS = new Set('border-top-color border-right-color border-bottom-color border-left-color outline-color column-rule-color text-decoration-color text-emphasis-color caret-color -webkit-text-fill-color -webkit-text-stroke-color'.split(' '));
const LEFT_OUT = /^(script|style|link|meta|noscript|template|head|title|base|object|embed|audio|source|track|map|area|param|datalist|option|optgroup)$/;
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
let PROPS = null; let COLOR = -1; let blank = null; const bases = new Map();
// a blank page of this site's own, to ask the browser what it gives each kind of element: one with a doctype, as the copy's own page is
// (without one, the browser's older rules apply: a text field sized by its border, for one)
function blankPage() { if (blank?.contentDocument?.body) return; blank = document.createElement('iframe'); blank.setAttribute('aria-hidden', 'true'); blank.style.cssText = 'position:absolute;left:-9999px;top:0;width:100px;height:100px;border:0;visibility:hidden'; document.documentElement.append(blank);
  try { const d = blank.contentDocument; const page = '<!doctype html><html><head></head><body></body></html>'; const tp = pvPolicy(blank.contentWindow); d.open(); d.write(tp ? tp.createHTML(page) : page); d.close(); } catch {} }
// what the browser itself gives an element of this kind before any site's style: only what differs from it is written on the copy
function baseOf(ns, tag) { const key = `${ns === XHTML ? '' : 's:'}${tag}`; if (bases.has(key)) return bases.get(key);
  const d = blank.contentDocument; const x = d.createElementNS(ns, tag); let holder = d.body; if (ns !== XHTML && tag !== 'svg') { holder = d.createElementNS(ns, 'svg'); d.body.append(holder); }
  holder.append(x); const cs = blank.contentWindow.getComputedStyle(x); const o = PROPS.map((p) => cs.getPropertyValue(p)); (holder === d.body ? x : holder).remove(); bases.set(key, o); return o; }
// an address as a data: one (a picture, a font), each asked once; nothing when it cannot be read from here
const datas = new Map();
const dataOf = (u, limit = 4e6) => { if (!u || u.startsWith('data:')) return Promise.resolve(u || ''); if (!datas.has(u)) datas.set(u, (async () => { try { const abs = new URL(u, document.baseURI); const r = await fetch(abs.href, abs.origin === location.origin ? { credentials: 'include' } : { mode: 'cors', credentials: 'omit' }); if (!r.ok) return ''; const b = await r.blob(); if (b.size > limit) return '';
  return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result || '')); fr.onerror = () => ok(''); fr.readAsDataURL(b); }); } catch { return ''; } })()); return datas.get(u); };
// a drawn picture as data: taken from the element itself at about the size it shows (no second request), else read again
async function pictureOf(el) { const tag = el.localName;
  try { if (tag === 'canvas') return el.toDataURL('image/webp', 0.85);
    if (tag === 'video') { if (el.readyState >= 2 && el.videoWidth) { const c = document.createElement('canvas'); const k = Math.min(1, 1200 / el.videoWidth); c.width = Math.round(el.videoWidth * k); c.height = Math.round(el.videoHeight * k); c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.8); } return el.poster ? dataOf(el.poster) : ''; }
    const u = el.currentSrc || el.src || ''; if (!u || !el.complete || !el.naturalWidth) return ''; if (u.startsWith('data:')) return u; if (/\.svg(\?|#|$)/i.test(u)) return dataOf(u);
    const r = { width: el.offsetWidth || el.getBoundingClientRect().width, height: el.offsetHeight || el.getBoundingClientRect().height }; const k = Math.min(1, Math.max((r.width * 1.5) / el.naturalWidth, (r.height * 1.5) / el.naturalHeight, 0.05)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(el.naturalWidth * k)); c.height = Math.max(1, Math.round(el.naturalHeight * k));
    c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.85); }
  catch { return tag === 'img' ? dataOf(el.currentSrc || el.src) : ''; } }
const textOf = (content) => { const m = /^"((?:[^"\\]|\\.)*)"$/s.exec(content); return m ? m[1].replace(/\\([0-9a-fA-F]{1,6}) ?/g, (x, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1') : ''; };
// an element's style, as what differs from the browser's own for its kind (and, for what children take from their parent, from the parent's)
function styleOf(cs, base, plain, parent) { const vals = new Array(PROPS.length); const out = []; const color = cs.getPropertyValue('color');
  for (let i = 0; i < PROPS.length; i += 1) { const p = PROPS[i]; const v = cs.getPropertyValue(p); vals[i] = v; if (!v) continue;
    if (FOLLOWS.has(p) && base[i] === base[COLOR]) { if (v !== color) out.push([p, v]); }
    else if (INHERITED.has(p) && base[i] === plain[i]) { if (v !== parent[i]) out.push([p, v]); } else if (v !== base[i]) out.push([p, v]); }
  // (where a transform turns or scales about is said only for what is transformed: it is in pixels of the box, so never the browser's own)
  const tr = cs.getPropertyValue('transform'); if (tr && tr !== 'none') out.push(['transform-origin', cs.getPropertyValue('transform-origin')]);
  return { vals, out }; }
// Sizes and margins as they were set, not as they came out: the browser reports a width or height of "auto" as the pixels it took (a box
// given those pixels no longer lets its children's margins through), and a margin of "auto" as the room it took, or as nothing in a flex
// or grid box. A picture keeps its pixels (its copy is another file, of another size)
function asSet(el, pairs, fixed) { let map = null; try { map = el.computedStyleMap(); } catch { return; } const put = (p, v) => { const at = pairs.findIndex((x) => x[0] === p); if (at >= 0) pairs[at][1] = v; else pairs.push([p, v]); };
  for (const p of ['margin-left', 'margin-right', 'margin-top', 'margin-bottom']) if (String(map.get(p)) === 'auto') put(p, 'auto');
  if (!fixed) for (const p of ['width', 'height']) { const v = String(map.get(p) ?? ''); if (v && !/^-?[\d.]+px$/.test(v)) put(p, v); } }
async function copyOf(rootEl) { PROPS ||= [...getComputedStyle(document.documentElement)].filter((p) => !p.startsWith('--') && !NOT_DRAWN.test(p)); COLOR = PROPS.indexOf('color'); blankPage(); const waits = []; const plainOf = (ns) => baseOf(ns, ns === XHTML ? 'span' : 'g');
  const urls = (pairs) => { for (const pr of pairs) { if (!/url\(/.test(pr[1]) || !/^(background-image|mask-image|-webkit-mask-image|border-image-source|list-style-image)$/.test(pr[0])) continue;
    const found = [...pr[1].matchAll(/url\("?([^")]+)"?\)/g)]; waits.push(Promise.all(found.map((m) => dataOf(m[1]))).then((ds) => { let k = 0; pr[1] = pr[1].replace(/url\("?([^")]+)"?\)/g, () => { const d = ds[k]; k += 1; return d ? `url("${d}")` : 'none'; }); })); } };
  const write = (node, pairs) => { node.__pairs = pairs; };
  const walk = (el, parentVals) => { const ns = el.namespaceURI || XHTML; const html = ns === XHTML; const tag = el.localName; if (html && LEFT_OUT.test(tag)) return null; if (el === blank) return null;
    const cs = getComputedStyle(el); if (cs.display === 'none') return null;
    const as = !html ? tag : /^(img|canvas|video)$/.test(tag) ? 'img' : /^(iframe|html|body|select)$/.test(tag) ? 'div' : tag; const out = document.createElementNS(ns, as);
    const { vals, out: pairs } = styleOf(cs, baseOf(ns, as), plainOf(ns), parentVals || plainOf(ns)); urls(pairs); write(out, pairs);
    asSet(el, pairs, !html ? tag !== 'svg' : /^(img|canvas|video|iframe|input|textarea|select)$/.test(tag));
    if (!html) for (const a of el.attributes) { if (!/^(class|style)$/.test(a.name) && !/^on/i.test(a.name)) try { out.setAttributeNS(a.namespaceURI, a.name, clean(a.value)); } catch {} }
    else { for (const a of ['colspan', 'rowspan', 'dir', 'start', 'type', 'open', 'placeholder', 'checked', 'disabled']) if (el.hasAttribute(a)) out.setAttribute(a, clean(el.getAttribute(a)));
      if (as === 'img') { out.setAttribute('alt', ''); waits.push(pictureOf(el).then((d) => { if (d) out.setAttribute('src', d); else pairs.push(['background-color', '#e6e6e6']); })); return out; }
      if (tag === 'input') { out.setAttribute('value', clean(el.value)); return out; } if (tag === 'textarea') { out.textContent = clean(el.value); return out; }
      if (tag === 'select') { out.textContent = clean(el.selectedOptions?.[0]?.textContent || ''); return out; } if (tag === 'iframe') return out; }
    const pseudo = (ps) => { const pc = getComputedStyle(el, ps); const content = pc.content; if (!content || content === 'none' || content === 'normal' || pc.display === 'none') return null;
      const pic = /^url\("?([^")]+)"?\)$/.exec(content); const sp = document.createElementNS(XHTML, pic ? 'img' : 'span'); const st = styleOf(pc, baseOf(XHTML, pic ? 'img' : 'span'), plainOf(XHTML), vals); urls(st.out); write(sp, st.out);
      if (pic) { sp.setAttribute('alt', ''); waits.push(dataOf(pic[1]).then((d) => { if (d) sp.setAttribute('src', d); })); } else { const t = textOf(content); if (t) sp.textContent = clean(t); } return sp; };
    const before = html ? pseudo('::before') : null; if (before) out.append(before);
    for (const n of el.childNodes) { if (n.nodeType === 3) { if (n.data) out.append(document.createTextNode(clean(n.data))); } else if (n.nodeType === 1) { const k = walk(n, vals); if (k) out.append(k); } }
    const after = html ? pseudo('::after') : null; if (after) out.append(after); return out; };
  const root = walk(rootEl, null); if (!root) return null;
  await Promise.all(waits); const all = [root, ...root.querySelectorAll('*')]; for (const n of all) { if (n.__pairs?.length) n.setAttribute('style', clean(n.__pairs.map(([p, v]) => `${p}:${v}`).join(';'))); }
  return root; }
// the fonts the page has loaded, as @font-face rules carrying their files: the copy is drawn with the page's own type
async function fontsOf() { const norm = (w) => (w === 'normal' || !w ? '400' : w === 'bold' ? '700' : String(w)); const fam = (f) => String(f || '').replace(/^["']|["']$/g, '').trim().toLowerCase();
  const used = [...(document.fonts || [])].filter((f) => f.status === 'loaded').map((f) => ({ fam: fam(f.family), weight: norm(f.weight), style: f.style || 'normal', range: f.unicodeRange || 'U+0-10FFFF' })); if (!used.length) return '';
  const faces = []; const seen = new Set(); const take = (rules, href) => { for (const r of rules || []) { if (r.type === 5) faces.push({ r, href }); else if (r.styleSheet) { try { take(r.styleSheet.cssRules, r.styleSheet.href || href); } catch {} } else if (r.cssRules) take(r.cssRules, href); } };
  for (const sh of document.styleSheets) { let rules = null; try { rules = sh.cssRules; } catch { rules = null; }
    if (!rules && sh.href && !seen.has(sh.href)) { seen.add(sh.href); try { const t = await (await fetch(sh.href, { mode: 'cors', credentials: 'omit' })).text(); const own = new CSSStyleSheet(); own.replaceSync(t); rules = own.cssRules; } catch { rules = null; } }
    take(rules, sh.href || document.baseURI); }
  let css = ''; let n = 0; let size = 0;
  for (const { r, href } of faces) { if (n >= 12 || size > 2.5e6) break; const f = { fam: fam(r.style.getPropertyValue('font-family')), weight: norm(r.style.getPropertyValue('font-weight')), style: r.style.getPropertyValue('font-style') || 'normal', range: r.style.getPropertyValue('unicode-range') || 'U+0-10FFFF' };
    if (!used.some((u) => u.fam === f.fam && u.style === f.style && u.weight === f.weight && (u.range === f.range || !used.some((x) => x.fam === f.fam && x.range === f.range)))) continue;
    const src = r.style.getPropertyValue('src'); const m = /url\("?([^")]+)"?\)\s*format\("?woff2"?\)/.exec(src) || /url\("?([^")]+)"?\)/.exec(src); if (!m) continue;
    let abs = ''; try { abs = new URL(m[1], href || document.baseURI).href; } catch { continue; } const d = await dataOf(abs, 6e5); if (!d) continue; n += 1; size += d.length;
    css += `@font-face{font-family:${JSON.stringify(r.style.getPropertyValue('font-family').replace(/^["']|["']$/g, ''))};src:url("${d}");font-weight:${f.weight};font-style:${f.style};${f.range !== 'U+0-10FFFF' ? `unicode-range:${f.range};` : ''}}\n`; }
  return css; }
// the page as one image, then each asked part of it cut out and scaled to at most `max` on its longer side (JPEG, base64)
async function picture(rects, max) { if (!rects.length) return []; const W = document.documentElement.clientWidth; const H = Math.min(16000, height());
  const root = await copyOf(document.body); if (!root) return rects.map(() => null); const css = await fontsOf().catch(() => '');
  const ground = [document.body, document.documentElement].map((x) => getComputedStyle(x).backgroundColor).find((c) => c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) || '#fff';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style><![CDATA[${css.replace(/]]>/g, '')}]]></style><foreignObject x="0" y="0" width="${W}" height="${H}">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  return rects.map((r) => { try { const x = Math.max(0, Math.min(W - 1, r.x)), y = Math.max(0, Math.min(H - 1, r.y)), w = Math.max(1, Math.min(W - x, r.w)), h = Math.max(1, Math.min(H - y, r.h)); const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82).split(',')[1] || null; } catch { return null; } }); }

// one element of the page on its own, as the browser draws it: its copy at the size it is laid out at, on the ground it stands on (JPEG, base64)
async function pictureEl(el, max) { const w = Math.ceil(el.offsetWidth || el.getBoundingClientRect().width), h = Math.min(16000, Math.ceil(el.offsetHeight || el.getBoundingClientRect().height)); if (w < 8 || h < 8) return null;
  const root = await copyOf(el); if (!root) return null; Object.assign(root.style, { position: 'static', margin: '0', transform: 'none', left: 'auto', top: 'auto', right: 'auto', bottom: 'auto', width: `${w}px`, height: `${h}px`, opacity: '1', visibility: 'visible' });
  const css = await fontsOf().catch(() => ''); let ground = '#fff'; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) { ground = c; break; } }
  const z = Math.min(4, max / Math.max(w, h)); const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * z)}" height="${Math.round(h * z)}" viewBox="0 0 ${w} ${h}"><style><![CDATA[${css.replace(/]]>/g, '')}]]></style><foreignObject x="0" y="0" width="${w}" height="${h}">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`;
  // (a small box, as a board's cell holding a page part scaled down, is drawn larger: up to four times, so what is in it can be read)
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode(); const k = Math.min(4, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82).split(',')[1] || null; }
if (HERE) { window.__slSeePicture = (el, max = 1200) => pictureEl(el, max).catch(() => null); return; }
// ---------- asked and answered ----------
const answer = async (fn, args) => { if (!Object.hasOwn(API, fn)) throw new Error('No such step.'); return API[fn](args || {}); };
if (TAB) { window.__slSee = { call: (fn, args) => answer(fn, args).then((result) => ({ result }), (e) => ({ error: words(e) })) }; return; }
addEventListener('message', (e) => { if (e.source !== window.parent || e.origin !== SELF) return; const m = e.data || {}; if (m.see !== 'call' || typeof m.fn !== 'string') return;
  answer(m.fn, m.args).then((result) => window.parent.postMessage({ see: 'done', id: m.id, result }, SELF), (x) => window.parent.postMessage({ see: 'done', id: m.id, error: words(x) }, SELF)); });
window.parent.postMessage({ see: 'hello' }, SELF);
})();

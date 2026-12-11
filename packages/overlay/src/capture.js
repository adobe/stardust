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
// Stardust — capture (INFUSE.md). What a save keeps of an element besides its picture: the HTML, every rule that styles it
// or its children (inside media queries too, with :hover / :focus states and the keyframes they use), and a computed summary of
// its look. Injected by the extension: in the page's main world next to the overlay, into child frames (isolated world), where
// Save mode runs on its own (a component preview in a cross-origin iframe, as on 21st.dev) and hands the save to the top, and
// into a background tab when a save on a gallery follows the shot to the real site.
(() => { if (window.__slCapture) return;
  const labelFor = (el) => `${el.localName}${el.id ? `#${el.id}` : ''}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
  const lean = (html, n) => { const h = html.replace(/<svg\b[\s\S]*?<\/svg>/gi, '<svg/>').replace(/\s(srcset|sizes|data-[\w-]+-status|loading|decoding|fetchpriority)="[^"]*"/gi, '').replace(/="data:[^"]{60,}"/g, '="data:…"').replace(/\s{2,}/g, ' ');
    return h.length > n ? `${h.slice(0, n)}…(clipped)` : h; };
  // Stylesheets served from another domain cannot be read from the page (Stripe, Dribbble): their text comes through the
  // extension instead (fetchText), and is parsed into a sheet of our own so the same matching runs on it.
  const isolated = typeof chrome !== 'undefined' && !!chrome.runtime?.id;
  const viaExtension = (url) => new Promise((ok) => { try { chrome.runtime.sendMessage({ type: 'sl-fetch', url }, (r) => ok(chrome.runtime.lastError ? '' : r?.text || '')); } catch { ok(''); } });
  const texts = new Map();
  async function sheetsOf(fetchText) { const all = [...document.styleSheets, ...(document.adoptedStyleSheets || [])]; const out = []; const blocked = [];
    for (const sh of all) { try { out.push(sh.cssRules); } catch { if (sh.href) blocked.push(sh.href); } }
    const get = fetchText || (isolated ? viaExtension : null);
    if (get) for (const href of blocked.slice(0, 8)) { if (!texts.has(href)) texts.set(href, get(href).catch(() => ''));
      const t = await texts.get(href); if (!t || t.length > 3e6) continue; try { const s = new CSSStyleSheet(); s.replaceSync(t); out.push(s.cssRules); } catch {} }
    return out; }
  async function refCss(el, fetchText) { const out = []; const anims = new Set(); let n = 0; const strip = (sel) => sel.replace(/::?(hover|focus(-within|-visible)?|active|before|after|placeholder|marker)\b/g, '').replace(/\(\s*\)/g, '');
    // resets that style everything (*, html, body, :root) say nothing about this element: left out
    const hits = (sel) => { const parts = strip(sel).split(',').map((x) => x.trim() || '*'); if (parts.every((x) => /^(\*|html|body|:root|:host)$/.test(x))) return false; try { const q = parts.join(','); return el.matches(q) || !!el.querySelector(q); } catch { return false; } };
    const walk = (rules, wrap) => { for (const r of rules) { if (n > 12000) return;
      if (r.selectorText) { if (hits(r.selectorText)) { const t = wrap ? `${wrap} { ${r.cssText} }` : r.cssText; out.push(t); n += t.length; for (const a of String(r.style?.animationName || '').split(/[\s,]+/)) if (a && a !== 'none') anims.add(a); } }
      else if (r.cssRules && r.type !== 7) walk(r.cssRules, r.media ? `@media ${r.media.mediaText}` : r.conditionText ? `@supports ${r.conditionText}` : wrap); } };
    const sheets = await sheetsOf(fetchText);
    for (const rules of sheets) walk(rules, '');
    for (const rules of sheets) for (const r of rules) if (r.type === 7 && anims.has(r.name)) out.push(r.cssText);
    return out.join('\n').slice(0, 14000); }
  const LOOK = ['display', 'grid-template-columns', 'gap', 'padding', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'color', 'background-color', 'background-image', 'border', 'border-radius', 'box-shadow', 'transform', 'transition', 'animation', 'backdrop-filter', 'filter', 'opacity', 'mix-blend-mode'];
  const DULL = /^(none|normal|0px|auto|rgba\(0, 0, 0, 0\)|all 0s ease 0s|1|static|0s ease 0s 1 normal none running none)$/;
  function lookOf(el) { const pick = [el, ...[...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().width > 8)].filter((x, i, a) => a.findIndex((y) => y.localName === x.localName && y.className === x.className) === i).slice(0, 8);
    return pick.map((x) => { const cs = getComputedStyle(x); const r = x.getBoundingClientRect(); const v = LOOK.map((k) => [k, cs.getPropertyValue(k)]).filter(([, val]) => val && !DULL.test(val)).map(([k, val]) => `${k}: ${val.slice(0, 120)}`);
      return `${labelFor(x)} (${Math.round(r.width)}×${Math.round(r.height)}): ${v.join('; ')}`; }).join('\n').slice(0, 3000); }
  // a whole style system: the longest code block on a Refero style page is its DESIGN.md
  const designMd = () => (/(^|\.)refero\.design$/.test(location.hostname) && /^\/style\//.test(location.pathname) ? [...document.querySelectorAll('pre, code')].map((x) => x.textContent).sort((a, b) => b.length - a.length)[0] || '' : '');

  // What a click picks (the ancestor chain ↑ / ↓ walk, and where on it the pick starts) is the overlay's: pickAt / fitPick in
  // overlay.js, on window.__slPick, one picker for the extension and the viewer. Inside a child frame in Save mode the overlay is
  // not there: the pick starts at the element under the pointer and ↑ / ↓ climb from it.
  const box = (x) => x.getBoundingClientRect(); const area = (x) => { const r = box(x); return r.width * r.height; };
  const chainOf = (el) => { const out = []; for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) out.push(n); return out; };
  const pickAt = (el, x, y, opts) => { if (window.__slPick) return window.__slPick.pickAt(el, x, y, opts); const chain = chainOf(el); return chain.length ? { chain, idx: 0 } : null; };
  const fit = (el, opts) => (window.__slPick ? window.__slPick.fit(el, opts) : el);

  // A gallery shot of a live site (curated.design, Land-book, Godly, Refero…) is a pointer: the save follows it to the real site.
  // Its link sits around the shot or inside its card; on a gallery's page about one site, it is the visit link.
  const GALLERY = /(^|\.)(curated\.design|land-book\.com|godly\.website|refero\.design|siteinspire\.com|lapa\.ninja|onepagelove\.com|saaslandingpage\.com|landingfolio\.com|awwwards\.com|httpster\.net|minimal\.gallery|admiretheweb\.com|bestwebsite\.gallery|darkmodedesign\.com|maxibestof\.one|webdesign-inspiration\.com)$/;
  const SOCIAL = /(^|\.)(twitter\.com|x\.com|instagram\.com|linkedin\.com|facebook\.com|youtube\.com|tiktok\.com|threads\.(net|com)|pinterest\.com|github\.com|discord\.(gg|com)|figma\.com|apps\.apple\.com|play\.google\.com)$/;
  function followOf(el) { if (!GALLERY.test(location.hostname)) return ''; const own = location.hostname.split('.').slice(-2).join('.');
    const out = (a) => { try { const u = new URL(a.getAttribute('href'), location.href); if (!/^https?:$/.test(u.protocol)) return null; const h = u.hostname.replace(/^www\./, ''); if (h.endsWith(own) || SOCIAL.test(h)) return null;
      for (const k of [...u.searchParams.keys()]) if (/^(ref|utm_|via|source)/i.test(k)) u.searchParams.delete(k); return u.href; } catch { return null; } };
    const around = el.closest('a[href]'); if (around && out(around)) return out(around);
    for (let n = el, i = 0; n && n !== document.body && i < 6; n = n.parentElement, i += 1) { const links = [...new Set([...n.querySelectorAll('a[href]')].map(out).filter(Boolean))]; if (links.length === 1) return links[0]; if (links.length > 1) break; }
    const visit = [...document.querySelectorAll('a[href]')].find((a) => out(a) && (/^(visit|view|open|launch)\b|website|live site/i.test(a.textContent.trim()) || /^https?:\/\/[^\s/]+\/?$/.test(a.textContent.trim())));
    return visit ? out(visit) : ''; }


  /* ---------- what it does (INFUSE.md): behaviour the CSS does not show, measured and written in words ----------
     Scripted hover and cursor response (synthetic pointer events: CSS :hover does not fire, so what changes is script), motion at rest,
     an entrance when it comes back into view (scrolled out and back, the scroll restored), and the behaviour libraries and attributes
     on the page. About 2 s. Not in a background tab (no frames there), no scroll replay during a drag. */
  const MOVING = ['transform', 'opacity', 'background-color', 'color', 'box-shadow', 'filter', 'clip-path', 'width', 'height', 'border-color'];
  const shortVal = (v) => String(v).replace(/^matrix\(1, 0, 0, 1, ([-\d.]+), ([-\d.]+)\)$/, 'translate($1px, $2px)').replace(/^matrix\(([-\d.]+), 0, 0, ([-\d.]+), 0, 0\)$/, (m, a, b) => (a === b ? `scale(${a})` : `scale(${a}, ${b})`)).slice(0, 48);
  async function behaviour(el, { scroll = true } = {}) {
    if (document.hidden) return ''; const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); const lines = [];
    const kids = [el, ...[...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().width > 8).slice(0, 40)];
    const clsOf = (x) => (typeof x.className === 'string' ? x.className : x.getAttribute('class') || '');
    const snap = () => kids.map((x) => { const cs = getComputedStyle(x); const o = { cls: clsOf(x), style: x.getAttribute('style') || '' }; for (const k of MOVING) o[k] = cs.getPropertyValue(k); return o; });
    const diff = (a, b, max = 3, skip = null) => { const out = []; for (let i = 0; i < kids.length && out.length < max; i += 1) { const pa = a[i], pb = b[i]; if (!pa || !pb || skip?.has(i)) continue; const ch = [];
        if (pa.cls !== pb.cls) { const A = new Set(pa.cls.split(/\s+/)), B = new Set(pb.cls.split(/\s+/)); const add = [...B].filter((c) => c && !A.has(c)), rem = [...A].filter((c) => c && !B.has(c)); if (add.length) ch.push(`class +${add.slice(0, 3).join(' +')}`); if (rem.length) ch.push(`class −${rem.slice(0, 3).join(' −')}`); }
        for (const k of MOVING) if (pa[k] !== pb[k]) ch.push(`${k} ${shortVal(pa[k])} → ${shortVal(pb[k])}`);
        if (!ch.length && pa.style !== pb.style) { const vars = [...new Set(pb.style.match(/--[\w-]+/g) || [])].slice(0, 3); ch.push(vars.length ? `inline style ${vars.join(' ')} set` : 'inline style changes'); }
        if (ch.length) out.push(`${labelFor(kids[i])}: ${ch.slice(0, 4).join(', ')}`); } return out; };
    const r0 = el.getBoundingClientRect(); const cx = Math.round(r0.left + r0.width / 2), cy = Math.round(r0.top + Math.min(r0.height / 2, innerHeight / 2));
    const target = () => { const t = document.elementFromPoint(cx, cy); return t && el.contains(t) ? t : el; };
    const fire = (t, types, x, y) => { for (const type of types) { const E = /^pointer/.test(type) ? PointerEvent : MouseEvent; const enterLeave = /enter|leave$/.test(type); const init = { bubbles: !enterLeave, cancelable: true, composed: true, clientX: x, clientY: y, view: window, pointerType: 'mouse', isPrimary: true };
        const at = enterLeave ? (() => { const chain = []; for (let n = t; n; n = n.parentElement) { chain.push(n); if (n === el) break; } return chain; })() : [t]; for (const n of at) try { n.dispatchEvent(new E(type, init)); } catch {} } };
    const text0 = el.textContent;
    try {
      // at rest
      const s0 = snap(); await wait(600); const s1 = snap(); const rest = diff(s0, s1); const restless = new Set(kids.map((x, i) => (JSON.stringify(s0[i]) === JSON.stringify(s1[i]) ? -1 : i)).filter((i) => i >= 0));
      if (rest.length || el.textContent !== text0) lines.push(`Moves by itself at rest: ${[...rest, el.textContent !== text0 ? 'its text changes (a counter or a ticker)' : ''].filter(Boolean).join('; ')}.`);
      // scripted hover, then the cursor moving over it
      const t = target(); fire(t, ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'], cx, cy); await wait(450); const sH = snap(); const hov = diff(s1, sH, 3, restless);
      const p1 = [Math.round(r0.left + r0.width * 0.2), Math.round(r0.top + Math.min(r0.height, innerHeight) * 0.25)], p2 = [Math.round(r0.left + r0.width * 0.8), Math.round(r0.top + Math.min(r0.height, innerHeight) * 0.75)];
      fire(t, ['pointermove', 'mousemove'], ...p1); await wait(120); const sA = snap(); fire(t, ['pointermove', 'mousemove'], ...p2); await wait(120); const sB = snap(); const cur = diff(sA, sB, 3, restless);
      fire(t, ['pointerout', 'pointerleave', 'mouseout', 'mouseleave'], cx - 4000, cy); await wait(350); const sL = snap();
      if (hov.length) lines.push(`Scripted hover response: ${hov.join('; ')}.`); if (cur.length) lines.push(`Follows the cursor over it: ${cur.join('; ')}.`);
      if (!hov.length && !cur.length) lines.push('No scripted hover or cursor response (any hover it has is in the CSS).');
      // an entrance: out of view and back
      const cs = getComputedStyle(el); const canScroll = scroll && document.documentElement.scrollHeight > innerHeight + 200 && !/fixed|sticky/.test(cs.position) && r0.height < innerHeight * 1.5;
      if (canScroll) { const y0 = scrollY; const r = el.getBoundingClientRect(); const away = y0 + r.bottom + 240; const maxY = document.documentElement.scrollHeight - innerHeight; const to = away <= maxY ? away : Math.max(0, y0 + r.top - innerHeight - 240);
        if (Math.abs(to - y0) > 100) { try { scrollTo({ top: to, behavior: 'instant' }); await wait(350); const sOut = snap(); scrollTo({ top: y0, behavior: 'instant' }); let first = null; let last = null;
            for (let i = 0; i < 5; i += 1) { await wait(150); const s = snap(); const d = diff(sOut, s, 3, restless); if (d.length) { if (!first) first = d; last = d; } }
            const outDiff = diff(sL, sOut, 3, restless); if (first) lines.push(`Enters when it comes into view: ${(last || first).join('; ')}${outDiff.length ? ` (out of view: ${outDiff.join('; ')})` : ''}.`); } finally { scrollTo({ top: y0, behavior: 'instant' }); } } }
    } catch {}
    // what the page declares: behaviour attributes on it and the libraries loaded
    try { const attrs = new Map(); for (const x of [el, ...el.querySelectorAll('*')].slice(0, 300)) for (const a of x.attributes) if (/^data-(aos|scroll|speed|parallax|tilt|animate|animation|reveal|motion|swiper|splide|slide|framer-name|lenis|rellax|cursor|magnetic|gsap)/.test(a.name) || /^(aria-expanded|aria-controls|autoplay|loop)$/.test(a.name) || (a.name === 'role' && /tablist|tabpanel|slider|marquee|dialog/.test(a.value))) { const k = `${a.name}${a.value && a.value.length < 24 ? `="${a.value}"` : ''}`; attrs.set(k, (attrs.get(k) || 0) + 1); }
      const tags = [...new Set([...el.querySelectorAll('video, canvas, lottie-player, dotlottie-player, model-viewer, iframe')].map((x) => x.localName))];
      const libs = [['gsap', 'GSAP'], ['ScrollTrigger', 'ScrollTrigger'], ['Lenis', 'Lenis'], ['__lenis', 'Lenis'], ['AOS', 'AOS'], ['Swiper', 'Swiper'], ['Splide', 'Splide'], ['Flickity', 'Flickity'], ['lottie', 'Lottie'], ['THREE', 'three.js'], ['LocomotiveScroll', 'Locomotive'], ['barba', 'Barba'], ['Alpine', 'Alpine'], ['anime', 'anime.js'], ['Motion', 'Motion']].filter(([k]) => { try { return k in window && window[k] != null; } catch { return false; } }).map(([, n]) => n);
      if (document.querySelector('[data-framer-name], [data-framer-component-type]')) libs.push('Framer'); if (document.querySelector('[data-scroll-container]')) libs.push('Locomotive');
      const sig = [...[...attrs].slice(0, 6).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)), ...tags.map((x) => `<${x}>`)];
      if (sig.length || libs.length) lines.push(`Declared: ${[sig.join(', '), libs.length ? `libraries on the page: ${[...new Set(libs)].join(', ')}` : ''].filter(Boolean).join('; ')}.`); } catch {}
    return lines.join('\n').slice(0, 1500); }
  const about = () => (document.querySelector('meta[name="description"], meta[property="og:description"]')?.content || '').slice(0, 400);
  // where it sits on its page, so a reference opened again scrolls to it and marks it: a path from the body (an id where it is the page's only one), its first words, its depth
  const pathOf = (el) => { const parts = []; let e = el; while (e && e.parentElement && e !== document.body) { if (e.id && /^[a-z][\w-]*$/i.test(e.id) && !/\d{3}/.test(e.id) && document.querySelectorAll(`#${e.id}`).length === 1) { parts.unshift(`#${e.id}`); break; } parts.unshift(`${e.localName}:nth-child(${[...e.parentElement.children].indexOf(e) + 1})`); e = e.parentElement; } return parts.join(' > '); };
  const whereOf = (el) => { const r = el.getBoundingClientRect(); return { sel: pathOf(el), tag: el.localName, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80), y: Math.round(r.top + scrollY), frame: window !== window.top }; };
  const pack = async (el, fetchText, opts = {}) => ({ label: labelFor(el), about: about(), html: lean(el.outerHTML, 14000), behaviour: await behaviour(el, opts), css: await refCss(el, fetchText), computed: lookOf(el), designMd: designMd(), follow: followOf(el), where: whereOf(el) });

  // The real site, read in a background tab: its sections top to bottom (leaf-most blocks about a section in size), so the model
  // can say which one the gallery's picture shows; packAt(i) then captures it.
  let outlined = [];
  function outline() { const W = innerWidth, H = innerHeight;
    const cands = [...document.body.querySelectorAll('*')].filter((x) => { const r = box(x); const y = r.top + scrollY; return r.width >= W * 0.6 && r.height >= 120 && r.height <= H * 2.5 && y < 6000 && getComputedStyle(x).display !== 'none'; });
    outlined = cands.filter((x) => !cands.some((y) => y !== x && x.contains(y) && area(y) > area(x) * 0.6)).slice(0, 25);
    return { viewport: { w: W, h: H }, title: document.title, sections: outlined.map((x, i) => { const r = box(x); return { i, y: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width), tag: labelFor(x),
      headings: [...x.querySelectorAll('h1,h2,h3')].slice(0, 3).map((h) => h.textContent.replace(/\s+/g, ' ').trim().slice(0, 80)), text: x.textContent.replace(/\s+/g, ' ').trim().slice(0, 160), media: x.querySelectorAll('img, video, canvas, svg').length }; }) }; }
  const packAt = (i) => (outlined[i] ? pack(outlined[i]) : null);

  // Save mode inside a child frame: its own outline, and a click hands the save (pack + where it sits in this frame) to the top
  let hl = null; let pick = null;
  const draw = () => { const el = pick?.chain[pick.idx]; if (!el) { hl.style.display = 'none'; return; } const r = box(el);
    Object.assign(hl.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); hl.firstChild.textContent = `Save · ${labelFor(el)}  ↑↓`; hl.firstChild.style.top = r.top < 30 ? '4px' : '-24px'; };
  const move = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); if (pick?.manual && el && pick.chain[pick.idx]?.contains(el)) return draw(); pick = el && el !== document.documentElement && el !== document.body ? pickAt(el, e.clientX, e.clientY) : null; draw(); };
  const leave = () => { pick = null; if (hl) hl.style.display = 'none'; };
  const click = async (e) => { const el = pick?.chain[pick.idx]; if (!el) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); const r = box(el);
    hl.style.display = 'none'; chrome.runtime.sendMessage({ type: 'sl-frame-saved', href: location.href, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, vw: innerWidth, ref: await pack(el) }); };
  // pressing on the pick makes it natively draggable (a drag into the page beside, in split view): the page's own handlers are
  // kept out, but nothing is prevented (that would stop the drag); dragstart names the reference and sends the save to the top
  let dragEl = null; let dragPrev = null;
  const undrag = () => { if (!dragEl) return; if (dragPrev == null) dragEl.removeAttribute('draggable'); else dragEl.setAttribute('draggable', dragPrev); dragEl = null; };
  const swallow = (e) => { e.stopPropagation(); e.stopImmediatePropagation(); if (e.type !== 'mousedown' || e.button) return; const el = pick?.chain[pick.idx]; if (!el) return; undrag(); dragEl = el; dragPrev = el.getAttribute('draggable'); el.setAttribute('draggable', 'true'); };
  const dragstart = async (e) => { if (!dragEl) return; const el = dragEl; const id = `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; const r = box(el); e.stopImmediatePropagation();
    e.dataTransfer.setData('text/x-sl-ref', JSON.stringify({ id, host: (top === window ? location.hostname : document.referrer ? new URL(document.referrer).hostname : location.hostname).replace(/^www\./, ''), label: labelFor(el) })); e.dataTransfer.setData('text/plain', labelFor(el)); e.dataTransfer.effectAllowed = 'copy';
    if (e.target !== el) try { e.dataTransfer.setDragImage(el, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top)); } catch {}
    hl.style.display = 'none'; chrome.runtime.sendMessage({ type: 'sl-frame-saved', id, href: location.href, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, vw: innerWidth, ref: await pack(el, null, { scroll: false }) }); };
  const dragend = () => undrag();
  function frameMode(on) { if (on && !hl) { hl = document.createElement('div'); hl.setAttribute('data-sl-frame-hl', ''); hl.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;display:none;border:1px solid #ffb02e;background:rgba(255,176,46,.08);box-sizing:border-box';
      hl.innerHTML = '<span style="position:absolute;left:-1px;top:-24px;background:#fff1d6;color:#5a3b00;font:500 11px/18px ui-monospace,Menlo,monospace;padding:1px 8px;border-radius:5px;white-space:nowrap"></span>'; document.documentElement.appendChild(hl);
      addEventListener('mousemove', move, true); document.documentElement.addEventListener('mouseleave', leave); addEventListener('click', click, true); addEventListener('mousedown', swallow, true); addEventListener('pointerdown', swallow, true); addEventListener('dragstart', dragstart, true); addEventListener('dragend', dragend, true); addEventListener('mouseup', () => setTimeout(undrag, 0), true); }
    if (!on && hl) { removeEventListener('mousemove', move, true); document.documentElement.removeEventListener('mouseleave', leave); removeEventListener('click', click, true); removeEventListener('mousedown', swallow, true); removeEventListener('pointerdown', swallow, true); removeEventListener('dragstart', dragstart, true); removeEventListener('dragend', dragend, true); undrag(); hl.remove(); hl = null; pick = null; } }
  // ↑ / ↓ pressed on the top page while the pointer is over this frame (keys go to the top document, which relays them)
  const step = (dir) => { if (!hl || !pick) return; pick.idx = Math.max(0, Math.min(pick.chain.length - 1, pick.idx + (dir === 'up' ? 1 : -1))); pick.manual = true; draw(); };
  window.__slCapture = { pack, pickAt, fit, labelFor, frameMode, outline, packAt };
  if (window !== top && isolated) chrome.runtime.onMessage.addListener((m) => { if (m && '__slFrameSave' in m) frameMode(!!m.__slFrameSave); if (m?.__slFrameKey) step(m.__slFrameKey); });
})();

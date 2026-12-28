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
// Stardust — refine in Figma (README.md). The part the designer picked goes to Figma as editable layers through Figma's own
// importer: its capture script (served by the API from mcp.figma.com) serialises the part, we rewrite that payload where the
// importer falls short, and it lands on the clipboard for a paste in Figma. Polygon clip-paths become SVG shapes (the importer
// drops clip-path), shapes the page never shows are left out, and the payload's root carries the capture id so our Figma plugin
// can find it. Edits made in Figma come back through the API stream and restyle the real element, live; they are kept per page.
(() => { if (window.__slFigma) return;
  function fetch(url, init) { return window.__slNet?.fetch ? window.__slNet.fetch(url, init) : window.fetch(url, init); }
  const script = document.currentScript;
  const API = (window.__SL_API || script?.dataset.api || 'http://localhost:4330').replace(/\/$/, '');
  const pageUrl = () => location.href.split('#')[0];
  // with the extension or a signing host, calls go through the overlay (window.__slNet)
  // the viewer's session goes with its calls (ACCESS.md: the overlay's authHdr); with the extension the background adds its own
  const json = (url, init = {}) => (window.__slNet ? window.__slNet.json(url, init) : fetch(url, { ...init, headers: { ...(init.headers || {}), ...(window.__slAuthHdr?.() || {}) } }).then((r) => r.json()));
  const post = (route, body) => json(`${API}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(window.__slFigmaCtx?.() || {}), ...body }) }); // the overlay's space
  const get = (route, q) => json(`${API}/api/${route}?${new URLSearchParams({ ...(window.__slFigmaCtx?.() || {}), ...q })}`);
  const socket = (url) => (window.__slNet?.socket ? window.__slNet.socket(url) : new WebSocket(url));
  const space = () => { const v = window.__slFigmaCtx?.().space || ''; return /^[a-z0-9_-]{4,40}$/i.test(v) ? v : '-'; };

  let loading = null;
  function loadCapture() { if (window.__slNet?.out?.()) return Promise.resolve(false); if (window.figma?.captureForDesign) return Promise.resolve(true);
    if (loading) return loading.then(() => !window.__slNet?.out?.());
    loading = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = `${API}/api/figma/capture.js`; s.onload = () => (window.figma?.captureForDesign ? ok() : no(new Error('Figma capture script has no captureForDesign')));
    s.onerror = () => { loading = null; no(new Error('Figma capture script did not load')); }; document.head.appendChild(s); });
    return loading.then(() => !window.__slNet?.out?.()); }

  /* ---------- payload: base64 JSON inside the clipboard HTML ---------- */
  const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  const b64enc = (s) => { const b = new TextEncoder().encode(s); let out = ''; for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(out); };
  const H2D = /\(figh2d\)([\s\S]*?)\(\/figh2d\)/;
  const readPayload = (html) => { const m = H2D.exec(html); if (!m) throw new Error('no Figma payload on the clipboard'); return JSON.parse(b64dec(m[1])); };
  const writePayload = (html, d) => html.replace(H2D, () => `(figh2d)${b64enc(JSON.stringify(d))}(/figh2d)`);

  /* ---------- geometry for clip-path polygons ---------- */
  const px = (v) => parseFloat(v) || 0;
  // a length in a polygon: 12px, 40%, calc(100% - 13px)
  const len = (v, ref) => { v = String(v).trim(); const c = /^calc\((.*)\)$/.exec(v); if (!c) return v.endsWith('%') ? (parseFloat(v) / 100) * ref : parseFloat(v) || 0;
    let sum = 0; for (const [, sign, num, unit] of c[1].replace(/\s+/g, ' ').matchAll(/([+-]?)\s*([\d.]+)(%|px)?/g)) sum += (sign === '-' ? -1 : 1) * (unit === '%' ? (parseFloat(num) / 100) * ref : parseFloat(num)); return sum; };
  const polygon = (cp, w, h) => { const m = /^polygon\((.*)\)$/.exec(String(cp || '').trim()); if (!m) return null; const body = m[1].replace(/^\s*(nonzero|evenodd)\s*,/, '');
    const pts = []; let depth = 0, cur = ''; for (const ch of body) { if (ch === '(') depth += 1; if (ch === ')') depth -= 1; if (ch === ',' && !depth) { pts.push(cur); cur = ''; } else cur += ch; } pts.push(cur);
    return pts.map((p) => { const parts = p.trim().match(/calc\([^)]*\)|\S+/g) || ['0', '0']; return [len(parts[0], w), len(parts[1], h)]; }); };
  const area = (pts) => Math.abs(pts.reduce((a, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return a + x * y2 - x2 * y; }, 0)) / 2;
  // Sutherland–Hodgman against an axis-aligned rectangle
  function clipTo(pts, r) { let out = pts; const edges = [[(p) => p[0] >= r.x, (a, b) => [r.x, a[1] + ((b[1] - a[1]) * (r.x - a[0])) / (b[0] - a[0])]], [(p) => p[0] <= r.x + r.width, (a, b) => [r.x + r.width, a[1] + ((b[1] - a[1]) * (r.x + r.width - a[0])) / (b[0] - a[0])]],
      [(p) => p[1] >= r.y, (a, b) => [a[0] + ((b[0] - a[0]) * (r.y - a[1])) / (b[1] - a[1]), r.y]], [(p) => p[1] <= r.y + r.height, (a, b) => [a[0] + ((b[0] - a[0]) * (r.y + r.height - a[1])) / (b[1] - a[1]), r.y + r.height]]];
    for (const [inside, cut] of edges) { const inp = out; out = []; for (let i = 0; i < inp.length; i += 1) { const a = inp[i], b = inp[(i + 1) % inp.length]; if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); } else if (inside(a)) out.push(cut(a, b)); } if (!out.length) break; }
    return out; }
  const clipsContent = (s) => s && [s.overflow, s.overflowX, s.overflowY].some((v) => v && v !== 'visible');
  const inter = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) }; };
  const r2 = (n) => Math.round(n * 100) / 100;

  /* ---------- the rewrite ---------- */
  // A box with a solid background and a polygon clip-path (no children, no background image) becomes an SVG polygon of the same
  // colour, at the same place: the importer turns SVG into vectors. Shapes whose visible part is empty are left out.
  function rewrite(d, cap) { const notes = []; let shapes = 0, dropped = 0;
    d.documentTitle = `sl:${cap}`;
    const visit = (node, parent, clip) => {
      const kids = node.childNodes || []; const s = node.styles || {};
      const pe = node.pseudoElementNodes || {};
      for (const k of ['before', 'after']) { const p = pe[k]; if (!p) continue; const res = shape(p, node, clip); if (res === 'drop') { delete pe[k]; dropped += 1; } }
      if (s.clipPath && /^polygon/.test(s.clipPath) && parent) { const res = shape(node, parent, clip); if (res === 'drop') return 'drop'; }
      const inner = clipsContent(s) && node.rect ? (clip ? inter(clip, node.rect) : node.rect) : clip;
      node.childNodes = kids.filter((c) => c.nodeType !== 1 || visit(c, node, inner) !== 'drop');
      return null; };
    const shape = (n, parent, clip) => { const s = n.styles || {}; if (!s.clipPath || s.clipPath === 'none') return null;
      const w = px(s.width) || n.rect?.width || 0, h = px(s.height) || n.rect?.height || 0; const pts = polygon(s.clipPath, w, h);
      if (!pts) { notes.push(`clip-path ${s.clipPath.split('(')[0]} on ${n.tag?.toLowerCase() || 'a box'} kept as a box`); return null; }
      if ((n.childNodes || []).some((c) => c.nodeType === 1 || (c.nodeType === 3 && String(c.text || '').trim())) || (s.backgroundImage && s.backgroundImage !== 'none')) { notes.push(`polygon clip on ${n.tag?.toLowerCase()} with content: kept as a box`); return null; }
      // where the box sits: a pseudo-element's rect is rounded by the capture, its left/top are exact (padding box of its parent)
      let x0 = n.rect.x, y0 = n.rect.y;
      if (s.position === 'absolute' && /px$/.test(s.left || '') && /px$/.test(s.top || '') && parent?.rect && String(n.id || '').includes('::')) { const ps = parent.styles || {}; x0 = parent.rect.x + px(ps.borderLeftWidth) + px(s.left); y0 = parent.rect.y + px(ps.borderTopWidth) + px(s.top); }
      // a background paints inside its own box only: the shape is the polygon cut to that box, and it shows only inside the clips above
      const own = { x: x0, y: y0, width: w, height: h }; const drawn = clipTo(pts.map(([x, y]) => [x0 + x, y0 + y]), own); const seen = clip ? clipTo(drawn, clip) : drawn;
      if (drawn.length < 3 || seen.length < 3 || area(seen) < 0.5) return 'drop';
      const bg = s.backgroundColor; if (!bg || /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) return 'drop';
      const local = drawn.map(([x, y]) => [x - x0, y - y0]); const xs = local.map((p) => p[0]), ys = local.map((p) => p[1]); const mx = Math.min(...xs), my = Math.min(...ys), W = r2(Math.max(...xs) - mx), H = r2(Math.max(...ys) - my);
      const poly = local.map(([x, y]) => `${r2(x - mx)},${r2(y - my)}`).join(' ');
      n.tag = 'SVG'; n.content = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none"><polygon points="${poly}" fill="${bg}"/></svg>`;
      n.rect = { x: x0 + mx, y: y0 + my, width: W, height: H }; n.childNodes = []; n.slShape = true;
      const st = { ...s }; delete st.clipPath; delete st.backgroundColor; delete st.aspectRatio; delete st.right; delete st.bottom;
      st.width = `${W}px`; st.height = `${H}px`; if (/px$/.test(s.left || '')) st.left = `${r2(px(s.left) + mx)}px`; if (/px$/.test(s.top || '')) st.top = `${r2(px(s.top) + my)}px`; n.styles = st;
      shapes += 1; return 'shape'; };
    visit(d.root, null, null);
    return { shapes, dropped, notes }; }

  /* ---------- where each payload node lives on the page ---------- */
  // Selectors run from the part's own selector down by child position: exact within the part, and stable across reloads.
  const pathFrom = (root, rootSel, el) => { if (el === root) return rootSel; const parts = []; let n = el;
    while (n && n !== root) { const p = n.parentElement; if (!p) return null; parts.unshift(`${n.localName}:nth-child(${[...p.children].indexOf(n) + 1})`); n = p; }
    return n === root ? `${rootSel} > ${parts.join(' > ')}` : null; };
  function mapOf(d, root, rootSel, byId) { const map = {};
    const walk = (node, parentEl) => {
      if (node.nodeType === 3) { if (parentEl) { const sel = pathFrom(root, rootSel, parentEl); const tn = [...parentEl.childNodes]; const t = String(node.text || '').trim(); let idx = tn.findIndex((c) => c.nodeType === 3 && c.nodeValue === node.text); if (idx < 0) idx = tn.findIndex((c) => c.nodeType === 3 && c.nodeValue.trim() === t);
        if (sel && t) map[node.id] = { sel, text: idx }; } return; }
      const el = byId.get(node.attributes?.id) || null; const sel = el && pathFrom(root, rootSel, el);
      if (sel) map[node.id] = { sel, tag: node.tag };
      for (const [k, p] of Object.entries(node.pseudoElementNodes || {})) if (sel && p) map[p.id] = { sel, pseudo: `::${k}`, shape: !!p.slShape };
      for (const c of node.childNodes || []) walk(c, el || parentEl); };
    walk(d.root, null); return map; }
  // what the plugin needs to match layers: ids, kinds, rects, names; no images
  // how an element looks, for the plugin to tell apart nested elements with the same box (a block, its nav, the grid inside)
  const lookOf = (st = {}) => { const w = (k) => (st[`border${k}Style`] && st[`border${k}Style`] !== 'none') || (!(`border${k}Style` in st) && px(st[`border${k}Width`]) > 0) ? px(st[`border${k}Width`]) : 0;
    return { d: st.display || 'block', b: ['Top', 'Right', 'Bottom', 'Left'].map(w), bg: !!st.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(st.backgroundColor) }; };
  const treeOf = (n) => (n.nodeType === 3 ? { id: n.id, nodeType: 3, text: n.text, rect: n.rect } : { id: n.id, nodeType: 1, tag: n.tag, rect: n.rect, slShape: !!n.slShape, look: lookOf(n.styles), family: (n.styles?.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, ''), fontStack: n.styles?.fontFamily || '',
    pseudo: Object.fromEntries(Object.entries(n.pseudoElementNodes || {}).filter(([, p]) => p).map(([k, p]) => [k, { id: p.id, tag: p.tag, rect: p.rect, slShape: !!p.slShape }])), childNodes: (n.childNodes || []).map(treeOf) });

  /* ---------- the part, ready for Figma ---------- */
  // a capture's id is what the plugin, which holds no session, names the part by: c and 20 letters or digits from the browser's random
  // source, each drawn evenly (a byte of 252 and over is left out)
  const newCap = () => { let id = 'c'; while (id.length < 21) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 252 && id.length < 21) id += (b % 36).toString(36); return id; };
  // one element through Figma's capture, rewritten, with the map of its nodes to the page
  // Motion would be captured mid-way: fade-ins and scroll-driven animations (animation-timeline: view(), as on scroll-revealed tiles)
  // leave a part off screen invisible. During the capture every animation and transition is off, so each element shows its
  // own resting style; then they come back.
  // motion off while a part is captured or measured, so every element shows its resting style: scroll-driven animations
  // (a part off screen is mid-way) and those still running. Finished ones already rest, and are left alone: switching them
  // off and on would play them again (the hero's entrance)
  function still() { const els = new Set(document.getAnimations().filter((x) => x.timeline !== document.timeline || x.playState === 'running').map((x) => x.effect?.target).filter(Boolean));
    if (!els.size) return () => {}; els.forEach((el) => el.setAttribute('data-sl-still', '')); const st = document.createElement('style'); st.dataset.slStill = '';
    st.textContent = '[data-sl-still], [data-sl-still]::before, [data-sl-still]::after { animation: none !important; transition: none !important; }'; document.head.append(st);
    return () => { st.remove(); els.forEach((el) => el.removeAttribute('data-sl-still')); }; }
  // A part drawn scaled measures smaller than it is: a board draws a block at its node's scale, so its boxes (as drawn) came out at that
  // scale while its styles (font sizes, paddings, radii, as written) stayed full size, and in Figma the text overlapped a part too small
  // for it. The scale is read from the part as it is drawn at this moment (the transforms, scale and zoom of the part and of what holds
  // it: never a constant, a board's nodes change size), and every box of the payload is put back to its true size.
  /* SCALE-START */
  function scaleOf(el, styleOf) { let x = 1, y = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const cs = styleOf(n); if (!cs) continue;
      const m = /^matrix(3d)?\(([^)]+)\)$/.exec(String(cs.transform || '').trim()); if (m) { const v = m[2].split(',').map(Number); const [a, b, c, d] = m[1] ? [v[0], v[1], v[4], v[5]] : [v[0], v[1], v[2], v[3]]; x *= Math.hypot(a, b) || 1; y *= Math.hypot(c, d) || 1; }
      const sc = String(cs.scale || '').trim(); if (sc && sc !== 'none') { const v = sc.split(/\s+/).map(Number); if (v[0] > 0) { x *= v[0]; y *= v[1] > 0 ? v[1] : v[0]; } }
      const z = Number(cs.zoom); if (z > 0 && z !== 1) { x *= z; y *= z; } }
    const near = (v) => (Math.abs(v - 1) < 0.004 || !(v > 0) ? 1 : v); return { x: near(x), y: near(y) }; }
  function unscale(d, s) { if (!d || !d.root || !s || (s.x === 1 && s.y === 1)) return false;
    const fix = (r) => { if (!r) return; r.x /= s.x; r.y /= s.y; r.width /= s.x; r.height /= s.y; delete r.quad; };
    const visit = (n) => { fix(n.rect); for (const p of Object.values(n.pseudoElementNodes || {})) if (p) fix(p.rect); (n.childNodes || []).forEach(visit); }; visit(d.root);
    for (const k of ['documentRect', 'viewportRect']) fix(d[k]); return true; }
  /* SCALE-END */
  async function grab(root, rootSel, cap) { if (!(await loadCapture())) return null; const moving = still(); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    // ids are the only attribute the capture keeps that names an element: stamp the ones without, take them off after
    const all = [root, ...root.querySelectorAll('*')]; const stamped = []; all.forEach((el, i) => { if (!el.id) { el.id = `sl-f${i}-${cap}`; stamped.push(el); } });
    const byId = new Map(all.map((el) => [el.id, el]));
    // the capture shows its own toolbar on the page: whatever it adds to <html>/<body> goes away again
    const before = new Set([...document.documentElement.children, ...document.body.children]);
    const sweep = () => [...document.documentElement.children, ...document.body.children].forEach((el) => { if (!before.has(el) && !el.matches('script,style,link,[data-sl-overlay]')) el.remove(); });
    const mo = new MutationObserver(sweep); mo.observe(document.documentElement, { childList: true }); mo.observe(document.body, { childList: true });
    const cb = navigator.clipboard; let html = null;
    try {
      if (window.__slNet?.out?.()) return null;
      const got = new Promise((ok, no) => { cb.write = async (items) => { for (const it of items) if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text(); ok(); }; setTimeout(() => no(new Error('the capture took too long')), 45000); });
      window.figma.captureForDesign({ selector: `#${CSS.escape(root.id)}` }); await got;
    } finally { delete cb.write; stamped.forEach((el) => el.removeAttribute('id')); setTimeout(() => mo.disconnect(), 6000); sweep(); moving(); }
    const d = readPayload(html); const scale = scaleOf(root, (n) => getComputedStyle(n)); unscale(d, scale); // true sizes first: the shapes below are cut from the boxes
    const res = rewrite(d, cap); const map = mapOf(d, root, rootSel, byId); // after the rewrite: shapes are marked, hidden ones gone
    // a transparent part shows what is behind it on the page: in Figma that is the canvas, so it takes the colour behind it
    const clear = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
    if (clear(d.root.styles?.backgroundColor)) { for (let n = root.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!clear(c)) { d.root.styles = { ...d.root.styles, backgroundColor: c }; break; } } }
    // stamped ids must not reach Figma's layers or the page's styles
    const unstamp = (n) => { if (n.attributes?.id?.endsWith(`-${cap}`)) delete n.attributes.id; (n.childNodes || []).forEach(unstamp); }; unstamp(d.root);
    return { d, html, map, res, scale }; }
  async function register(cap, d, html, map, label, threadId, res) {
    await post('figma/capture', { cap, url: pageUrl(), label, tree: treeOf(d.root), map, threadId: threadId || null }); if (threadId) BIND[cap] = threadId;
    load(cap, map); listen(); return { cap, html: writePayload(html, d), ...res }; }
  async function capture(root, rootSel, label, threadId) { const cap = newCap(); const g = await grab(root, rootSel, cap); return g ? register(cap, g.d, g.html, g.map, label, threadId, g.res) : null; }
  // Several parts of one comment become one payload: a frame holding them as they sit on the page (their boxes relative to
  // each other; a gap over 120 px between far parts shrinks to 80), so one paste brings them all, in place.
  async function captureMany(list, label, threadId) { const cap = newCap(); const parts = []; for (const x of list) { const g = await grab(x.root, x.rootSel, cap); if (!g) return null; parts.push(g); }
    const prefix = (n, p) => { n.id = `${p}${n.id}`; for (const ps of Object.values(n.pseudoElementNodes || {})) if (ps) ps.id = `${p}${ps.id}`; (n.childNodes || []).forEach((c) => prefix(c, p)); };
    const shift = (n, dy, dx = 0) => { if (n.rect) { n.rect = { x: n.rect.x + dx, y: n.rect.y + dy, width: n.rect.width, height: n.rect.height }; } for (const ps of Object.values(n.pseudoElementNodes || {})) if (ps?.rect) ps.rect = { ...ps.rect, x: ps.rect.x + dx, y: ps.rect.y + dy }; (n.childNodes || []).forEach((c) => shift(c, dy, dx)); };
    const order = parts.map((g, i) => ({ g, i, r: { ...g.d.root.rect } })).sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x);
    let prev = null, cut = 0; for (const o of order) { if (prev) { const gap = o.r.y - (prev.r.y + prev.r.height); if (gap > 120) cut += gap - 80; } if (cut) shift(o.g.d.root, -cut); prev = { r: o.r }; }
    const map = {}; parts.forEach((g, i) => { const p = `p${i}:`; prefix(g.d.root, p); for (const [k, v] of Object.entries(g.map)) map[`${p}${k}`] = v; });
    const rs = parts.map((g) => g.d.root.rect); const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y)); const W = Math.max(...rs.map((r) => r.x + r.width)) - x0, H = Math.max(...rs.map((r) => r.y + r.height)) - y0;
    // boxes in the frame's own space (0…W, 0…H): a part scrolled above the viewport has negative boxes, and Figma drops what lies outside the document
    for (const g of parts) { shift(g.d.root, -y0, -x0); const r = g.d.root.rect; g.d.root.styles = { ...g.d.root.styles, position: 'absolute', left: `${r.x}px`, top: `${r.y}px` }; delete g.d.root.rect.quad; }
    const base = parts[0].d; const d = { ...base, documentTitle: `sl:${cap}`, documentRect: { x: 0, y: 0, width: W, height: H }, viewportRect: { x: 0, y: 0, width: W, height: H },
      assets: Object.assign({}, ...parts.map((g) => g.d.assets || {})), fonts: Object.assign({}, ...parts.map((g) => g.d.fonts || {})),
      root: { nodeType: 1, id: 'sl-parts', tag: 'DIV', attributes: {}, styles: { display: 'block', position: 'relative', boxSizing: 'border-box', width: `${W}px`, height: `${H}px`, backgroundColor: base.root.styles?.backgroundColor || 'rgb(255, 255, 255)' }, rect: { x: 0, y: 0, width: W, height: H }, childNodes: order.map((o) => parts[o.i].d.root).reverse() } }; // Figma lists a free frame's last child first: the first section on top
    const res = parts.reduce((a, g) => ({ shapes: a.shapes + g.res.shapes, dropped: a.dropped + g.res.dropped, notes: a.notes.concat(g.res.notes) }), { shapes: 0, dropped: 0, notes: [] });
    return register(cap, d, parts[0].html, map, label, threadId, res); }
  const toClipboard = (r, label) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([r.html], { type: 'text/html' }), 'text/plain': new Blob([`${label} · Stardust`], { type: 'text/plain' }) })]);
  async function copy(root, rootSel, label, threadId) { const r = await capture(root, rootSel, label, threadId); if (r) await toClipboard(r, label); return r; }
  // the comment card's Figma tool: every part of the comment is captured first, then the local API pastes them into Figma
  // Desktop in one visit. Off this Mac (hosted) or when the paste can't be automated, the first part waits on the clipboard
  // and the designer's Figma file (known once their plugin has linked a part) opens through its figma:// link, for a ⌘V.
  async function openParts(list, threadId, label, captured) { const cap = list.length > 1 ? await captureMany(list, label || `${list.length} parts`, threadId) : await capture(list[0].root, list[0].rootSel, list[0].label, threadId); if (!cap) return null;
    const caps = [cap]; list = list.length > 1 ? [{ label: label || `${list.length} parts` }] : list;
    await captured?.(); // the parts are measured: the page may change now (zoomed out beside Figma)
    let o = null; try { o = await post('figma/open', { parts: caps.map((r, i) => ({ cap: r.cap, html: r.html, label: list[i].label })) }); } catch {}
    // what the page says of it comes with the server's answer (handoff.mjs: what happened, and what to do when Figma did not take the part
    // by itself); `copied` says whether the part is on the clipboard: this page's own write here, the server's on its Mac
    if (!o || o.error || !o.ready) { const copied = await toClipboard(caps[0], list[0].label).then(() => true, () => false); if (o?.file?.key) { const a = document.createElement('a'); a.href = `figma://file/${encodeURIComponent(o.file.key)}`; a.click(); }
      return { caps, total: caps.length, count: 0, pasted: false, copied, file: o?.file || null, why: o?.file ? null : o?.why || o?.error || 'Figma Desktop could not be reached', said: (copied ? o?.said : o?.saidNoCopy) || null, answered: !!o }; }
    return { caps, total: caps.length, count: o.count ?? (o.pasted ? caps.length : 0), pasted: !!o.pasted, copied: !/clipboard/i.test(o.why || ''), live: o.live !== false, beside: !!o.browserLeft, why: o.why || null, said: o.said || null, answered: true }; }
  const open = (root, rootSel, label, threadId) => openParts([{ root, rootSel, label }], threadId);

  /* ---------- edits from Figma, live ---------- */
  // Each payload node of a part is found once (its selector, while the page is as captured; or the token a kept Figma change
  // left on it) and marked with a token in data-slf, so rules and moves keep finding it after elements have moved. Every
  // change remembers what it replaced, per part, so one part's live changes can give way to its kept patch.
  const ZPOS = new Set(); // rules given position: relative only so their z-index counts
  const LAYOUT_KEYS = new Set(['display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows']);
  // what is kept by capture, by node and by rule answers only to the names it was given (an object with nothing behind it): a capture
  // or a node named as every object is (__proto__, constructor) is then one that is not there
  /* KEPT-START */
  const kept = () => Object.create(null);
  /* KEPT-END */
  const MAPS = kept(); const NODES = kept(); const RULES = kept(); const sheet = new CSSStyleSheet(); let adopted = false;
  const WAS = kept(); const was = (cap) => (WAS[cap] = WAS[cap] || { text: new Map(), segs: new Map(), svg: new Map(), href: new Map(), pos: new Map(), img: new Map() });
  const tok = (cap, n) => `${cap}:${n}`;
  function load(cap, map) { MAPS[cap] = map; const nodes = (NODES[cap] = kept()); const elOf = kept(); for (const [n, m] of Object.entries(map)) if (m.tag) elOf[m.sel] = n;
    for (const [n, m] of Object.entries(map)) { let el = null; try { el = (elOf[m.sel] && document.querySelector(`[data-slp="${cap}-${elOf[m.sel]}"]`)) || document.querySelector(m.sel); } catch {} if (!el) continue;
      const t = (el.dataset.slf || '').split(' ').filter(Boolean); if (!t.includes(tok(cap, n))) { t.push(tok(cap, n)); el.dataset.slf = t.join(' '); }
      nodes[n] = { el, pseudo: m.pseudo || null, textNode: m.text >= 0 ? el.childNodes[m.text] || null : null, kind: m.text != null ? 'text' : m.pseudo ? 'pseudo' : 'el', elN: elOf[m.sel] || null, shape: !!m.shape, tag: m.tag || null }; } }
  const restyle = () => { const css = Object.entries(RULES).map(([sel, props]) => { const body = Object.entries(props).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v} !important;`).join(' '); return body ? `${sel} { ${body} }` : ''; }).join('\n');
    sheet.replaceSync(css); if (!adopted) { document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; adopted = true; } };
  const ruleKey = (cap, n, pseudo) => `[data-slf~="${tok(cap, n)}"]${pseudo || ''}`;
  const spanOf = (g) => { const s = document.createElement('span'); s.dataset.slSeg = ''; s.textContent = g.text; for (const [k, v] of Object.entries(g.css || {})) if (v != null) s.style.setProperty(k, v, 'important'); return s; };
  function setText(cap, node, text) { const tn = node.textNode; if (!tn) return false; const w = was(cap).text; if (!w.has(tn)) w.set(tn, tn.nodeValue); tn.nodeValue = text == null ? w.get(tn) : text; return true; }
  // several styles in one text: the text node gives way to spans (and comes back when the styles are one again)
  function setSegments(cap, node, segs) { const tn = node.textNode; if (!tn) return false; const W = was(cap); const had = W.segs.get(tn); if (had) { had.forEach((x) => x.remove()); W.segs.delete(tn); }
    if (segs?.length) { const spans = segs.map(spanOf); tn.after(...spans); W.segs.set(tn, spans); if (!W.text.has(tn)) W.text.set(tn, tn.nodeValue); tn.nodeValue = ''; }
    else if (had) tn.nodeValue = node.lastText ?? W.text.get(tn); return true; }
  // [icon-in]
  // An icon on its way into the page, as its document reads it: what can run or load by itself is taken out first (a script, a frame, an
  // object, an embed, HTML inside it), with every attribute whose name begins with "on" and every address that begins javascript:,
  // vbscript: or data:text/html once trimmed, lower-cased and without control characters. Whatever the server handed over.
  function iconIn(root) { for (const x of [...root.querySelectorAll('*')]) { if (/^(script|iframe|frame|object|embed|base|meta|link|foreignobject)$/i.test(x.localName)) { x.remove(); continue; }
    for (const a of [...x.attributes]) if (/^on/i.test(a.name) || (/^(href|src|action|formaction|xlink:href)$/i.test(a.name) && /^(javascript:|vbscript:|data:text\/html)/.test(a.value.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase()))) x.removeAttribute(a.name); }
    for (const a of [...root.attributes]) if (/^on/i.test(a.name)) root.removeAttribute(a.name); return root; }
  // [/icon-in]
  function setSvg(cap, node, svg) { const el = node.el; if (!(el instanceof SVGElement)) return false; const w = was(cap).svg; if (!w.has(el)) w.set(el, { html: el.innerHTML, viewBox: el.getAttribute('viewBox') });
    if (svg == null) { const o = w.get(el); el.innerHTML = o.html; if (o.viewBox == null) el.removeAttribute('viewBox'); else el.setAttribute('viewBox', o.viewBox); return true; }
    // xmlns added when missing: SVG elements, not plain XML
    const doc = new DOMParser().parseFromString(svg.replace(/^\s*<svg(?![^>]*\sxmlns=)/i, '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml'); const root = doc.documentElement; if (root.nodeName.toLowerCase() !== 'svg') return false; iconIn(root);
    const vb = root.getAttribute('viewBox') || `0 0 ${parseFloat(root.getAttribute('width')) || 24} ${parseFloat(root.getAttribute('height')) || 24}`; el.setAttribute('viewBox', vb); el.replaceChildren(...[...root.childNodes].map((c) => document.importNode(c, true))); return true; }
  function setHref(cap, node, attr) { const el = node.el; const w = was(cap).href; if (!w.has(el)) w.set(el, el.getAttribute('href')); const v = attr?.href ?? w.get(el); if (v == null) el.removeAttribute('href'); else el.setAttribute('href', v); return true; }
  // an image swapped in Figma: an IMG (or a PICTURE's IMG and its sources) takes the new source and fit; any other element
  // shows it as its background
  const imgIn = (el) => (el.tagName === 'IMG' ? el : el.tagName === 'PICTURE' ? el.querySelector('img') : null);
  // a picture's address as it is written into a rule or an element: one that parses, http or https, with nothing in it that could end
  // the url("…") it goes into (a quote, a bracket, a backslash, a space); any other counts as no picture
  /* PICTURE-START */
  const pictureAt = (v) => { if (typeof v !== 'string' || v.length > 500 || /["'()\\\s<>{}]/.test(v)) return null; let u; try { u = new URL(v); } catch (e) { return null; } return /^https?:$/.test(u.protocol) && !/["'()\\\s<>{}]/.test(u.href) ? u.href : null; };
  /* PICTURE-END */
  function setImg(cap, node, given) { const at = given ? pictureAt(given.src) : null; const img = at ? { ...given, src: at } : null; const im = imgIn(node.el); const w = was(cap).img;
    if (!im) { const key = ruleKey(cap, Object.keys(NODES[cap]).find((k) => NODES[cap][k] === node), node.pseudo); RULES[key] = { ...(RULES[key] || {}), 'background-image': img ? `url("${img.src}")` : null, 'background-size': img ? (img.fit === 'none' ? 'auto' : img.fit) : null, 'background-position': img ? 'center' : null, 'background-repeat': img ? (img.fit === 'none' ? 'repeat' : 'no-repeat') : null }; return true; }
    if (!w.has(im)) w.set(im, { src: im.getAttribute('src'), srcset: im.getAttribute('srcset'), fit: im.style.getPropertyValue('object-fit'), sources: [...(im.closest('picture')?.querySelectorAll('source') || [])].map((x) => [x, x.getAttribute('srcset')]) });
    const o = w.get(im); if (img == null) { im.setAttribute('src', o.src); if (o.srcset == null) im.removeAttribute('srcset'); else im.setAttribute('srcset', o.srcset); im.style.removeProperty('object-fit'); if (o.fit) im.style.setProperty('object-fit', o.fit); o.sources.forEach(([x, v]) => x.setAttribute('srcset', v)); return true; }
    o.sources.forEach(([x]) => x.setAttribute('srcset', img.src)); im.removeAttribute('srcset'); im.setAttribute('src', img.src); im.style.setProperty('object-fit', img.fit, 'important'); return true; }
  // deleted in Figma: the element goes (display: none, so the layout closes up as in Figma); a text that shares its element
  // with other content is emptied instead. RMV keeps what is removed now, for the session, the pins and Restore.
  const RMV = kept(); const rmv = (cap) => (RMV[cap] = RMV[cap] || new Set());
  const alone = (node) => node.kind !== 'text' || [...node.el.childNodes].every((c) => c === node.textNode || (c.nodeType === 3 && !c.nodeValue.trim()));
  function setRemoved(cap, n, node, on) { if (on) rmv(cap).add(n); else rmv(cap).delete(n);
    if (!alone(node)) return setText(cap, node, on ? '' : node.lastText ?? null);
    const key = ruleKey(cap, n, node.pseudo); RULES[key] = { ...(RULES[key] || {}), display: on ? 'none' : null }; return true; }
  // the order of a frame's elements, as in Figma: they take each other's places, so siblings not in the list (one grouped
  // in Figma, out of the flow, never captured) keep theirs; an element moved in from another frame goes after the one before it
  function setOrder(cap, node, order) { const parent = node.el; const els = (order || []).map((n) => NODES[cap][n]?.el).filter(Boolean); if (!els.length) return false; const w = was(cap).pos;
    for (const el of els) if (!w.has(el)) w.set(el, { parent: el.parentNode, next: el.nextSibling });
    const slots = [...parent.children].filter((el) => els.includes(el)).map((el) => { const m = document.createComment(''); el.before(m); return m; });
    els.forEach((el, i) => { if (slots[i]) slots[i].replaceWith(el); else if (i) els[i - 1].after(el); else parent.append(el); }); return true; }

  /* ---------- the session: one thread entry per stretch of Figma work, with the net change ---------- */
  // For each property touched since the session started: its value then (read from the page before the first change) and now.
  // A property back where it started drops out. The entry updates in place; it is kept (a proposal) when the designer replies,
  // opens Figma again, resolves, or after two minutes without edits.
  const SESS = kept(); const IDLE = 120000; const BIND = kept(); // cap → thread id
  const PROP = { 'font-size': 'size', 'font-weight': 'weight', 'font-family': 'font', 'line-height': 'line height', 'letter-spacing': 'letter spacing', 'background-color': 'fill', 'background-image': 'fill', color: 'colour', 'column-gap': 'gap', 'row-gap': 'row gap', 'border-top-left-radius': 'radius', 'text-transform': 'case', 'text-decoration-line': 'underline', 'box-shadow': 'shadow', 'mix-blend-mode': 'blend', 'grid-template-columns': 'columns', 'z-index': 'in front' };
  const hex = (v) => String(v).replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/g, (_, r, g, b, a) => `#${[r, g, b].map((x) => (+x).toString(16).padStart(2, '0')).join('')}${a != null && +a < 1 ? ` ${Math.round(a * 100)}%` : ''}`);
  const short = (v) => { const t = hex(String(v ?? '').trim()).replace(/(\d+)\.0+px/g, '$1px').replace(/(\d+\.\d)\d+px/g, '$1px'); return /^url\(/.test(t) ? 'new shape' : t.length > 28 ? `${t.slice(0, 26)}…` : t || 'none'; };
  const nameOf = (cap, node) => { if (node.shape) return 'Cut shape'; if (imgIn(node.el)) return 'Image'; const el = node.el; const own = [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join('').trim() || (/^(H[1-6]|P|A|BUTTON|LI|SPAN)$/.test(el.tagName) ? el.textContent.trim() : '');
    if (own) return `“${own.length > 22 ? `${own.slice(0, 20)}…` : own}”`; const cls = [...el.classList].find((x) => !/^(block|section|wrapper|container|default-content-wrapper)$/.test(x) && !/^sl-|\d{3,}/.test(x)); if (cls) { const w = cls.replace(/[-_]+/g, ' ').trim(); return w[0].toUpperCase() + w.slice(1); }
    const hd = el.querySelector('h1,h2,h3,h4,h5,h6'); if (hd?.textContent.trim()) { const h = hd.textContent.trim(); return `The “${h.length > 18 ? `${h.slice(0, 16)}…` : h}” group`; } return ({ IMG: 'Image', PICTURE: 'Image', SVG: 'Icon', svg: 'Icon', A: 'Link', UL: 'List', LI: 'Item' })[el.tagName] || (el === NODES[cap][Object.keys(MAPS[cap])[0]]?.el ? 'The part' : el.querySelector('img') ? 'Image box' : firstWords(el)); };
  const firstWords = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) { const v = t.nodeValue.trim(); if (v.length > 1) return `The “${v.length > 20 ? `${v.slice(0, 18)}…` : v}” box`; } return 'Box'; };
  function track(cap, node, e) { if (e.test || !BIND[cap] || (e.restored && !SESS[cap])) return; const now = Date.now(); let s = SESS[cap];
    if (!s || s.kept) s = SESS[cap] = { id: `fs${now.toString(36)}`, cap, threadId: BIND[cap], changes: new Map(), edits: 0, startedAt: now, lastAt: now };
    const cs = getComputedStyle(node.el, node.pseudo); s.names = s.names || kept(); const nm = s.names[e.n] || (s.names[e.n] = nameOf(cap, node)); // named once, as it was when the session met it
    for (const k of Object.keys(e.css || {})) { const key = `${e.n}|${k}`; if (!s.changes.has(key)) s.changes.set(key, { who: nm, what: PROP[k] || k.replace(/-/g, ' '), from: cs.getPropertyValue(k), node, k }); }
    if ('text' in e && node.textNode) { const key = `${e.n}|text`; if (!s.changes.has(key)) s.changes.set(key, { who: nm, what: 'words', from: node.textNode.nodeValue, node, k: '$text' }); }
    if ('removed' in e) { const key = `${e.n}|removed`; if (!s.changes.has(key)) s.changes.set(key, { who: nm, what: 'removed', from: 'shown', node, n: e.n, cap, k: '$removed' }); }
    for (const [f, what] of [['segments', 'text styles'], ['svg', 'icon'], ['attr', 'link'], ['order', 'order'], ['img', 'image']]) if (f in e) { const key = `${e.n}|${f}`; if (!s.changes.has(key)) s.changes.set(key, { who: nm, what, from: f === 'order' ? [...node.el.children].map((c) => c.dataset.slf || '').join() : f === 'attr' ? node.el.getAttribute('href') : f === 'svg' ? node.el.innerHTML : f === 'img' ? imgNow(node) : '', node, k: `$${f}` }); }
    if (!e.restored) { s.edits += 1; s.lastAt = now; } clearTimeout(s.idle); s.idle = setTimeout(() => keep(cap), IDLE); }
  const imgNow = (node) => { const im = imgIn(node.el); return im ? im.getAttribute('src') : getComputedStyle(node.el, node.pseudo).backgroundImage; };
  const nowOf = (c) => { const el = c.node.el; if (c.k === '$removed') return rmv(c.cap).has(c.n) ? 'removed' : 'shown'; if (c.k === '$img') return imgNow(c.node); if (c.k === '$text') return c.node.textNode ? c.node.textNode.nodeValue : el.textContent; if (c.k === '$order') return [...el.children].map((x) => x.dataset.slf || '').join(); if (c.k === '$attr') return el.getAttribute('href'); if (c.k === '$svg') return el.innerHTML; if (c.k === '$segments') return el.querySelectorAll('[data-sl-seg]').length ? 'mixed' : '';
    return getComputedStyle(el, c.node.pseudo).getPropertyValue(c.k); };
  // One line per element, in plain words: “Hero image: moved 29px right, width 127 → 185px”. Sides and corners that changed
  // alike read as one ("padding left, right 0 → 12px"); sub-pixel differences and layout plumbing are left out.
  const SIDE = /^(padding|margin|border)-(top|right|bottom|left)(-width|-color|-style)?$|^border-(top|bottom)-(left|right)-radius$/;
  const QUIET = /^(box-sizing|flex-basis|flex-grow|align-content|-webkit-box-orient|text-box-edge|font-variant-caps|white-space)$/;
  const nums = (v) => (String(v).match(/-?[\d.]+(?=px)/g) || []).map(Number);
  const round = (v) => String(v).replace(/(-?\d+\.\d+)px/g, (_, n) => `${Math.abs(n) >= 10 ? Math.round(n) : Math.round(n * 10) / 10}px`);
  const SELF = { end: 'right', 'flex-end': 'right', start: 'left', 'flex-start': 'left', center: 'centre', stretch: 'full width' };
  function phrase(c, from, to) { const k = c.k;
    if (k === '$removed') return to === 'removed' ? 'removed' : null;
    if (k === '$text') return `words → “${String(to).trim().slice(0, 40)}”`; if (k === '$segments') return 'several text styles'; if (k === '$svg') return 'redrawn'; if (k === '$order') return 'new order'; if (k === '$attr') return `link → ${to}`; if (k === '$img') return 'new image';
    if (QUIET.test(k)) return null; const a = nums(from), b = nums(to);
    if (a.length && b.length && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1)) return null; // rounding, not a change
    if (k === 'translate') { const [dx = 0, dy = 0] = b; const ps = []; if (Math.abs(dx) >= 1) ps.push(`${Math.round(Math.abs(dx))}px ${dx > 0 ? 'right' : 'left'}`); if (Math.abs(dy) >= 1) ps.push(`${Math.round(Math.abs(dy))}px ${dy > 0 ? 'down' : 'up'}`); return ps.length ? `moved ${ps.join(', ')}` : null; }
    if (k === 'rotate') return `rotated ${round(to).replace(/^-/, '')}`;
    if (k === 'grid-column' || k === 'grid-row') { const m = /^(\d+)/.exec(String(to)); return m ? `placed in ${k === 'grid-column' ? 'column' : 'row'} ${m[1]}` : null; }
    if (k === 'justify-self' || k === 'align-self') { const w = SELF[String(to)]; return w && !/^(auto|normal)$/.test(String(to)) ? (k === 'align-self' ? `aligned ${w === 'right' ? 'bottom' : w === 'left' ? 'top' : w}` : `aligned ${w}`) : null; }
    if (k === 'display' && String(to) === 'none') return 'hidden';
    return `${c.what} ${short(round(from))} → ${short(round(to))}`; }
  function lines(s) { const by = new Map(); const add = (who, p) => { if (!p) return; const l = by.get(who) || []; if (!l.includes(p)) l.push(p); by.set(who, l); }; const sides = new Map();
    const gone = new Set([...s.changes.values()].filter((c) => c.k === '$removed' && nowOf(c) === 'removed').map((c) => c.who)); for (const w of gone) by.set(w, ['removed']);
    for (const c of s.changes.values()) { if (gone.has(c.who)) continue; const to = nowOf(c); if (String(to) === String(c.from)) continue;
      const m = SIDE.exec(c.k); if (m) { const a = nums(c.from), b = nums(to); if (a.length && b.length && a.every((v, i) => Math.abs(v - b[i]) < 1)) continue; const fam = m[1] ? `${m[1]}${m[3] ? m[3].replace('-', ' ') : ''}` : 'radius'; const side = m[1] ? m[2] : `${m[4]} ${m[5]}`; const key = `${c.who}|${fam}|${short(round(c.from))}|${short(round(to))}`; const g = sides.get(key) || { who: c.who, fam, from: c.from, to, list: [] }; g.list.push(side); sides.set(key, g); continue; }
      add(c.who, phrase(c, c.from, to)); }
    for (const g of sides.values()) add(g.who, `${g.fam}${g.list.length === 4 ? '' : ` ${g.list.join(', ')}`} ${short(round(g.from))} → ${short(round(g.to))}`);
    return [...by].map(([who, ps]) => `${who}: ${ps.join(', ')}`); }
  const removedOf = (s) => [...s.changes.values()].filter((c) => c.k === '$removed' && nowOf(c) === 'removed').map((c) => ({ cap: c.cap, n: c.n, el: c.node.elN || c.n, label: c.who }));
  const entryOf = (s) => { const l = lines(s); const mins = Math.max(1, Math.round((s.lastAt - s.startedAt) / 60000)); return { id: s.id, cap: s.cap, threadId: s.threadId, lines: l, edits: s.edits, minutes: mins, live: !s.kept, text: l.length ? l.join('\n') : 'Back to how it was', removed: removedOf(s) }; };
  let saveT = null;
  function announce(cap) { const s = SESS[cap]; if (!s) return; const entry = entryOf(s); window.dispatchEvent(new CustomEvent('sl-figma-session', { detail: entry }));
    clearTimeout(saveT); saveT = setTimeout(() => post('figma/session', { url: pageUrl(), entry }).catch(() => {}), 400); }

  function apply(cap, edits) { const nodes = NODES[cap]; if (!nodes) return 0; let n = 0; const touched = new Set();
    for (const e of edits || []) { const node = nodes[e.n]; if (!node) continue; try { // one edit that can't apply doesn't stop the others
      track(cap, node, e); if (!e.test) touched.add(cap);
      // a frame merged from two elements: its layout (alignment, gaps, direction) goes to the element its children are in
      if (e.css && e.kids?.length && !node.pseudo) { const ps = new Set(e.kids.map((k) => nodes[k]?.el?.parentElement).filter(Boolean)); const par = ps.size === 1 ? [...ps][0] : null;
        const pn = par && par !== node.el && node.el.contains(par) ? Object.keys(nodes).find((k) => nodes[k].el === par && nodes[k].kind === 'el') : null;
        if (pn) { const lay = {}; for (const k of Object.keys(e.css)) if (LAYOUT_KEYS.has(k)) { lay[k] = e.css[k]; delete e.css[k]; } if (Object.keys(lay).length) { const k2 = ruleKey(cap, pn, null); RULES[k2] = { ...(RULES[k2] || {}), ...lay }; n += 1; } } }
      // in front (z-index): a plain block in normal flow needs a position for it to count
      if (e.css && 'z-index' in e.css && !('position' in e.css) && !node.pseudo) { const key = ruleKey(cap, e.n, null); const par = node.el.parentElement && getComputedStyle(node.el.parentElement).display;
        if (e.css['z-index'] == null) { if (ZPOS.delete(key)) e.css.position = null; } else if (!/flex|grid/.test(par || '') && getComputedStyle(node.el).position === 'static') { e.css.position = 'relative'; ZPOS.add(key); } }
      if (e.css && Object.keys(e.css).length) { const key = ruleKey(cap, e.n, node.pseudo); RULES[key] = { ...(RULES[key] || {}), ...e.css }; n += 1; }
      if ('text' in e) node.lastText = e.text; // the words, also when spans give way to the text again
      if ('segments' in e && setSegments(cap, node, e.segments)) n += 1;
      if ('text' in e && !was(cap).segs.get(node.textNode) && setText(cap, node, e.text)) n += 1;
      if ('svg' in e && setSvg(cap, node, e.svg)) n += 1;
      if ('attr' in e && setHref(cap, node, e.attr)) n += 1;
      if ('img' in e && setImg(cap, node, e.img)) n += 1;
      if ('removed' in e && setRemoved(cap, e.n, node, e.removed)) n += 1;
      if ('order' in e && setOrder(cap, node, e.order)) n += 1; } catch (err) { console.warn('[stardust live] Figma edit', e.n, err); } }
    restyle(); touched.forEach(announce); return n; }

  // A kept session: the part's live changes become a patch (tokens on its elements, one stylesheet, texts, icons, links,
  // moves), handed to the overlay as the entry's proposal; the live layer for the part gives way to it.
  const sel = (cap, n) => `[data-slp="${cap}-${n}"]`;
  // At the card's block or variant level (`at`: { reach, sel(el) }, from the add-on), the styles are written from the block, so every instance
  // of the block on every page takes them; words, images, links, icons and moves stay this page's (marked). A styled part outside the
  // block puts the whole change back on this page.
  function patchOf(cap, at = null) { const nodes = NODES[cap]; const ops = []; const marked = new Set(); const mark = (node) => { if (!node.elN || marked.has(node.elN)) return; marked.add(node.elN); ops.push({ op: 'attr', target: MAPS[cap][node.elN].sel, set: { 'data-slp': `${cap}-${node.elN}` } }); };
    const styled = []; for (const [key, props] of Object.entries(RULES)) { const m = /^\[data-slf~="([^"]+)"\](.*)$/.exec(key); if (!m || !m[1].startsWith(`${cap}:`)) continue; const node = nodes[m[1].slice(cap.length + 1)]; if (!node?.elN) continue; const body = Object.entries(props).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v} !important;`).join(' '); if (body) styled.push({ node, tail: m[2], body }); }
    const inBlock = (node) => { const el = nodes[node.elN]?.el || node.el; const b = el?.closest?.(`.${at.reach.block}`); return b && el !== b ? at.sel(el) : el === b ? `.${at.reach.block}` : null; };
    const wide = at && styled.length && styled.every((x) => inBlock(x.node)) ? at : null;
    const css = styled.map((x) => { if (wide) return `${inBlock(x.node)}${x.tail} { ${x.body} }`; mark(x.node); return `${sel(cap, x.node.elN)}${x.tail} { ${x.body} }`; });
    const W = was(cap); const content = [];
    for (const [n, node] of Object.entries(nodes)) { const tn = node.textNode; if (tn && (W.text.has(tn) || W.segs.has(tn))) { mark(node); const segs = W.segs.get(tn); const idx = [...node.el.childNodes].indexOf(tn); content.push(segs ? { op: 'content', target: sel(cap, node.elN), index: idx, html: segs.map((x) => x.outerHTML).join('') } : { op: 'content', target: sel(cap, node.elN), index: idx, text: tn.nodeValue }); }
      if (W.svg.has(node.el) && node.elN) { mark(node); content.push({ op: 'content', target: sel(cap, node.elN), html: node.el.innerHTML, viewBox: node.el.getAttribute('viewBox') }); }
      if (W.href.has(node.el) && node.elN) { mark(node); content.push({ op: 'attr', target: sel(cap, node.elN), set: { href: node.el.getAttribute('href') || '' } }); }
      const im = imgIn(node.el); if (im && W.img.has(im) && node.elN && node.kind === 'el') { mark(node); const t = sel(cap, node.elN); const it = im === node.el ? t : `${t} img`; content.push({ op: 'attr', target: it, set: { src: im.getAttribute('src'), style: `object-fit: ${im.style.getPropertyValue('object-fit')} !important` }, remove: ['srcset'] }); if (im.closest('picture')) content.push({ op: 'attr', target: im === node.el ? `picture:has(> ${t}) > source` : `${t} > source`, set: { srcset: im.getAttribute('src') } }); } }
    const moves = []; for (const el of W.pos.keys()) { const n = Object.keys(nodes).find((k) => nodes[k].el === el && nodes[k].kind === 'el'); const pn = Object.keys(nodes).find((k) => nodes[k].el === el.parentNode && nodes[k].kind === 'el'); if (!n || !pn) continue; mark(nodes[n]); mark(nodes[pn]); }
    // the moved elements' parents, in their order now
    for (const parent of new Set([...W.pos.keys()].map((el) => el.parentNode))) { const pn = Object.keys(nodes).find((k) => nodes[k].el === parent && nodes[k].kind === 'el'); if (!pn) continue; for (const child of parent.children) { const cn = Object.keys(nodes).find((k) => nodes[k].el === child && nodes[k].kind === 'el'); if (cn) { mark(nodes[cn]); moves.push({ op: 'move', target: sel(cap, cn), parent: sel(cap, pn), position: 'beforeend' }); } } }
    if (css.length) ops.push({ op: 'style', css: css.join('\n') }); return { ops: [...ops, ...content, ...moves], reach: wide ? wide.reach : null }; }
  // the part's live layer goes: its rules, texts, spans, icons, links and positions (the kept patch shows them now)
  function dropCap(cap) { delete RMV[cap]; for (const k of Object.keys(RULES)) if (k.startsWith(`[data-slf~="${cap}:`)) delete RULES[k]; const W = WAS[cap]; if (W) {
      for (const [, spans] of W.segs) spans.forEach((x) => x.remove()); for (const [tn, v] of W.text) tn.nodeValue = v;
      for (const [el, w] of W.svg) { el.innerHTML = w.html; if (w.viewBox == null) el.removeAttribute('viewBox'); else el.setAttribute('viewBox', w.viewBox); }
      for (const [im, o] of W.img) { im.setAttribute('src', o.src); if (o.srcset == null) im.removeAttribute('srcset'); else im.setAttribute('srcset', o.srcset); im.style.removeProperty('object-fit'); if (o.fit) im.style.setProperty('object-fit', o.fit); o.sources.forEach(([x, v]) => x.setAttribute('srcset', v)); }
      for (const [el, v] of W.href) { if (v == null) el.removeAttribute('href'); else el.setAttribute('href', v); }
      for (const [el, p] of [...W.pos].reverse()) p.parent?.insertBefore(el, p.next?.parentNode === p.parent ? p.next : null); delete WAS[cap]; }
    restyle(); }
  async function keep(cap) { const s = SESS[cap]; if (!s || s.kept || TILE()) return null; s.kept = true; clearTimeout(s.idle); const entry = entryOf(s); const at = window.__slFigmaReach?.(s.threadId) || null; const patch = entry.lines.length ? patchOf(cap, at) : { ops: [], reach: null };
    let r = null; try { r = await post('figma/keep', { url: pageUrl(), cap, entry, ops: patch.ops, reach: patch.reach }); } catch {} if (!r || r.error) { s.kept = false; return null; }
    dropCap(cap); window.dispatchEvent(new CustomEvent('sl-figma-kept', { detail: { thread: r.thread, entryId: entry.id } })); return r; }
  // the overlay keeps a thread's live session when the designer replies, resolves or opens Figma again
  const keepThread = (threadId) => Promise.all(Object.values(SESS).filter((s) => s.threadId === threadId && !s.kept).map((s) => keep(s.cap)));

  // the page as it was: no Figma styles; texts, spans, icons, links and positions back
  function reset() { for (const cap of Object.keys(WAS)) dropCap(cap); for (const k of Object.keys(RULES)) delete RULES[k];
    document.querySelectorAll('[data-slf]').forEach((el) => el.removeAttribute('data-slf')); for (const s of Object.values(SESS)) clearTimeout(s.idle);
    for (const o of [MAPS, NODES, SESS, BIND, RMV]) for (const k of Object.keys(o)) delete o[k]; restyle(); }
  // the self-test asks what the page shows for a node: computed style, text, markup, the order of its elements
  function answer(q) { const node = NODES[q.cap]?.[q.n]; if (!node) return { error: 'this node is not on the page' }; const el = node.el; const a = q.ask || {}; const out = {};
    if (a.props?.length) { const cs = getComputedStyle(el, node.pseudo); out.values = Object.fromEntries(a.props.map((p) => [p, cs.getPropertyValue(p)])); }
    // the boxes of elements, each from its part's box: what the plugin compares with Figma (hidden: a zero box)
    // boxes as they rest: a scroll-driven or entrance animation would shift them (measured with motion off, put back at once)
    if (a.rects) { out.rects = kept(); const moving = still(); for (const x of a.rects) { const e = NODES[q.cap]?.[x.n], an = NODES[q.cap]?.[x.anchor]; if (!e || !an || e.pseudo || e.kind !== 'el') continue;
      const r = e.el.getBoundingClientRect(), ar = an.el.getBoundingClientRect(); const sc = scaleOf(an.el, (n) => getComputedStyle(n)); out.rects[x.n] = e.el.getClientRects().length ? { x: (r.left - ar.left) / sc.x, y: (r.top - ar.top) / sc.y, w: r.width / sc.x, h: r.height / sc.y } : { x: 0, y: 0, w: 0, h: 0 }; } moving(); }
    if (a.text) out.text = el.textContent; if (a.html) out.html = el.innerHTML.slice(0, 4000); if (a.src) { const im = imgIn(el); out.src = im ? im.currentSrc || im.src : getComputedStyle(el, node.pseudo).backgroundImage; if (im) out.values = { ...(out.values || {}), 'object-fit': getComputedStyle(im).objectFit }; }
    if (a.order) { const byEl = new Map(Object.entries(NODES[q.cap]).filter(([, x]) => x.kind === 'el').map(([n, x]) => [x.el, n])); out.order = [...el.children].map((c) => byEl.get(c)).filter(Boolean).join(','); }
    return out; }
  // the live line: SSE from the local server, or a WebSocket to the relay the hosted API names; keyed by space + page
  let es = null; let ws = null; let relay; let wait = 0;
  // the wall (frames around the designer's page): its side frames don't open a live line of their own; the frame that gets a part's live
  // edits passes them on with the part's map, and keeping the session, answering Figma's probes and
  // the notices stay with it
  const TILE = () => !!window.__SL_TILE;
  const fromWall = (cap, map, edits) => { if (!NODES[cap] && map) load(cap, map); return apply(cap, edits); };
  function onEvent(ev, reply) { if (ev.type === 'edits' && MAPS[ev.cap]) window.postMessage({ __sl: 'wall-out', data: { type: 'wall-figma', cap: ev.cap, map: MAPS[ev.cap], edits: ev.edits } }, '*');
    if (ev.type === 'edits') { const n = apply(ev.cap, ev.edits); if (n) window.dispatchEvent(new CustomEvent('sl-figma-edit', { detail: { cap: ev.cap, n } })); }
    if (ev.type === 'reset') reset();
    if (ev.type === 'closed' && MAPS[ev.cap] && !TILE()) { keep(ev.cap); window.dispatchEvent(new CustomEvent('sl-figma-closed', { detail: { ...ev, threadId: BIND[ev.cap] } })); }
    if (ev.type === 'probe' && NODES[ev.cap] && !TILE()) reply({ id: ev.id, result: answer(ev) });
    if (ev.type === 'linked' && MAPS[ev.cap] && !TILE()) window.dispatchEvent(new CustomEvent('sl-figma-linked', { detail: { ...ev, threadId: BIND[ev.cap] } })); }
  async function listen() { if (es || ws) return; if (relay === undefined) { try { relay = (await get('figma/info', {})).relay || null; } catch { relay = null; } }
    const again = () => { es = ws = null; wait = Math.min(30000, (wait || 1500) * 2); setTimeout(listen, wait); };
    if (relay) { ws = socket(`${relay}/ws?${new URLSearchParams({ key: `${space()}|${pageUrl()}` })}`); if (!ws) return; ws.onopen = () => { wait = 0; };
      ws.onmessage = (m) => { let ev; try { ev = JSON.parse(m.data); } catch { return; } onEvent(ev, (r) => ws.send(JSON.stringify({ type: 'probe-result', ...r }))); }; ws.onclose = again; return; }
    const surl = `${API}/api/figma/stream?${new URLSearchParams({ url: pageUrl(), space: space() })}`;
    if (window.__slNet) { es = {}; window.__slNet.stream(surl, (ev) => { wait = 0; onEvent(ev, (r) => post('figma/probe-result', r).catch(() => {})); }).then((x) => (x?.signedOut ? null : again()), again); return; }
    { const sid = window.__slAuthHdr?.()['x-sl-session']; es = new EventSource(sid ? `${surl}&sls=${encodeURIComponent(sid)}` : surl); } es.onopen = () => { wait = 0; };
    es.onmessage = (m) => { let ev; try { ev = JSON.parse(m.data); } catch { return; } onEvent(ev, (r) => post('figma/probe-result', r).catch(() => {})); };
    es.onerror = () => { es.close(); again(); }; }
  // a reload: the parts sent to Figma from this page, and what was changed on them there
  async function restore() { let r; try { r = await get('figma/state', { url: pageUrl() }); } catch { r = null; } if (!r?.caps?.length) return;
    for (const c of r.caps) { load(c.cap, c.map); if (c.threadId) BIND[c.cap] = c.threadId;
      // a session still open when the page was left: it goes on (the values before are read again, before the edits apply)
      if (c.session?.id) SESS[c.cap] = { id: c.session.id, cap: c.cap, threadId: c.threadId, changes: new Map(), edits: c.session.edits || 0, startedAt: Date.now(), lastAt: Date.now() }; }
    for (const c of r.caps) apply(c.cap, Object.entries(c.edits || {}).map(([n, e]) => ({ n, ...e, restored: true }))); if (!TILE()) listen(); }

  // the site's fonts for Figma: the @font-face files of the families the part uses, converted and renamed by the local API
  async function fonts(cap) { const nodes = NODES[cap]; if (!nodes) throw new Error('This part is not on the page now');
    const fams = new Set(); for (const node of Object.values(nodes)) { const f = getComputedStyle(node.el).fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase(); if (f) fams.add(f); }
    const faces = []; const walk = (rules, base) => { for (const r of rules) { if (r.cssRules) { walk(r.cssRules, base); continue; } if (!(r instanceof CSSFontFaceRule)) continue;
      const fam = r.style.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, ''); if (!fams.has(fam.toLowerCase())) continue; const m = /url\((["']?)([^"')]+)\1\)/.exec(r.style.getPropertyValue('src')); if (!m) continue;
      faces.push({ family: fam, weight: r.style.getPropertyValue('font-weight') || '400', style: r.style.getPropertyValue('font-style') || 'normal', url: new URL(m[2], base).href }); } };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules, sh.href || location.href); } catch { /* another origin's sheet */ } }
    if (!faces.length) throw new Error('No font files found for this part (fonts from another site or a font service can\'t be fetched from here)');
    const r = await post('figma/fonts', { faces }); if (r.error) throw new Error(r.error); const a = document.createElement('a'); a.href = r.url; a.download = 'fonts-for-figma.zip'; document.body.appendChild(a); a.click(); a.remove(); return r; }

  // Restore (page only) of a removal still live: back on the page, the session updated, kept for a reload
  async function unremove(cap, n) { if (!NODES[cap]?.[n]) return false; apply(cap, [{ n, removed: null }]); await post('figma/edit', { cap, edits: [{ n, removed: null }] }).catch(() => {}); return true; }
  const nodeOf = (cap, n) => NODES[cap]?.[n] || null;

  const measure = async (root) => { const g = await grab(root, '', newCap()); return g ? { d: g.d, scale: g.scale } : null; }; // for tests
  window.__slFigma = { measure, scaleOf, unscale, open, openParts, copy, restore, reset, keepThread, fonts, unremove, nodeOf, rewrite, readPayload, dropCap, fromWall };
  restore();
})();

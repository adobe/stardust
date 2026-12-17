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
// Placing: the parts of a page that its usage data names (the element a visitor clicked, a block that came into view, a picture that was
// seen), found on the page as it is in the browser. Usage data is recorded where the visits are: for a copy of a page, on the production
// page, whose markup is another (its selectors name production's classes, not the copy's blocks). So a part is placed by what both pages
// share: the link a click went to, the words that were clicked, a picture's name against the pictures' descriptions, and a block's own name
// inside a selector. A part that cannot be placed is left out, never guessed: what is said about a page is said in its own blocks and their
// words, or not said. Plain JavaScript: run by the server and by the extension's background (shared.mjs), on the same list of blocks.
//   pageIndexOf(raw)   the page's blocks as the browser lists them, in the page's order, checked and trimmed:
//                      { blocks: [{ block, text, selector, links: [{ to, text }], media: [{ file, alt }], heads: [text], ids: [id] }] }
//   placerOf(index)    → { blocks, click(source, target), view(source), media(file) }: where a part is (a place in the list), null when it
//                      cannot be placed, CHROME for a click in the site's header, menus or footer (no block of the page)
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const BLOCK = /^[a-z][a-z0-9-]{0,60}$/;
export const MAX_BLOCKS = 80;
export const CHROME = 'chrome';
const MEDIA = /\.(png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)(\?|#|$)|\/media_[0-9a-f]+/i;

// a link as both pages write it: no host (a copy links to production or to itself), no query, no .html, no trailing slash
export const linkKey = (href) => { let s = String(href ?? '').trim(); if (!s || /^(javascript|mailto|tel|data|blob|about):/i.test(s)) return '';
  s = s.replace(/^(https?:)?\/\/[^/?#]+/i, '').replace(/\?[^#]*/, ''); const [p, h = ''] = s.split('#');
  const path = (p || '/').replace(/\.html?$/i, '').replace(/\/index$/i, '/').replace(/(.)\/+$/, '$1').toLowerCase(); return h ? `${path}#${h.toLowerCase()}` : path; };

export function pageIndexOf(raw) {
  const list = Array.isArray(raw?.blocks) ? raw.blocks : null; if (!list) return null;
  const blocks = list.slice(0, MAX_BLOCKS).filter((b) => b && typeof b === 'object' && BLOCK.test(b.block || '')).map((b) => ({ block: b.block, text: clip(b.text, 120), selector: clip(b.selector, 300),
    links: (Array.isArray(b.links) ? b.links : []).slice(0, 60).map((l) => ({ to: linkKey(l?.to), text: clip(l?.text, 80) })).filter((l) => l.to),
    media: (Array.isArray(b.media) ? b.media : []).slice(0, 40).map((m) => ({ file: clip(m?.file, 160), alt: clip(m?.alt, 160) })).filter((m) => m.file || m.alt),
    heads: (Array.isArray(b.heads) ? b.heads : []).slice(0, 20).map((h) => clip(h, 80)).filter(Boolean),
    ids: (Array.isArray(b.ids) ? b.ids : []).slice(0, 60).filter((x) => typeof x === 'string' && /^[A-Za-z][\w:.-]{0,79}$/.test(x)).map((x) => x.toLowerCase()) }));
  return blocks.length ? { blocks } : null;
}

// words that name nothing: wrappers and states
const STOP = new Set(['block', 'wrapper', 'container', 'section', 'inner', 'outer', 'content', 'item', 'main', 'page', 'js', 'is', 'has']);
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const wordsOf = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !/^\d+$/.test(w)).map(stem);
// the ids and classes a selector names
const namesOf = (source) => [...String(source || '').matchAll(/[#.]([a-zA-Z][\w-]*)/g)].map((m) => m[1].toLowerCase());
// how well a selector names a block: 3 its own class, as a site writes its blocks (cards, cards-card-image); 2 every word of a name of two
// words or more (hero-loans in #hero-loans-banner-1); 1 one of its words (a hint between candidates, never enough to place by itself)
export function namedBy(source, name) { const want = wordsOf(name).filter((w) => !STOP.has(w)); if (!want.length) return 0; let best = 0;
  for (const c of namesOf(source)) { const have = wordsOf(c);
    if (c === name || c.startsWith(`${name}-`) || c.startsWith(`${name}_`)) return 3;
    if (want.length >= 2 && want.every((w) => have.includes(w))) best = Math.max(best, 2); else if (want.some((w) => have.includes(w))) best = Math.max(best, 1); }
  return best; }
// the site's chrome: its header, menus, footer, dialogs and banners are no block of the page
const CHROME_TAG = /^(header|nav|footer|dialog|aside)\b/i;
const CHROME_NAME = /(^|[-_])(header|footer|nav|navigation|menu|breadcrumbs?|cookie|consent|onetrust|flags?|lang|language|locale|skip)([-_]|$)/;
export const isChrome = (source) => { const first = String(source || '').trim().split(/\s+/)[0] || ''; if (CHROME_TAG.test(first)) return true; const n = namesOf(first)[0]; return !!n && CHROME_NAME.test(n); };
// the words a visitor clicked, when the usage data gives them instead of a selector ("Apply for")
const quoted = (source) => { const m = /^"([\s\S]*)"$/.exec(String(source || '').trim()); return m ? clip(m[1], 80).toLowerCase() : ''; };
const fileWords = (f) => wordsOf(String(f || '').replace(/\.[a-z0-9]{2,5}$/i, '')).filter((w) => w.length > 1);

export function placerOf(index, { path = '' } = {}) {
  const blocks = index?.blocks || []; const own = linkKey(path || '/'); const memo = new Map();
  const byLink = new Map(); blocks.forEach((b, i) => b.links.forEach((l) => { if (!byLink.has(l.to)) byLink.set(l.to, []); byLink.get(l.to).push({ i, text: l.text }); }));
  const wordsIn = (i) => [...blocks[i].links.map((l) => l.text), ...blocks[i].heads, blocks[i].text].filter(Boolean);
  // among the blocks that carry a link: the only one, else the one the source itself points at (its words, the block's name); a tie is not placed
  const pick = (cands, source) => { const q = quoted(source); const per = new Map();
    const held = byId(source); for (const c of cands) { const s = (q.length >= 4 && c.text.toLowerCase().startsWith(q) ? 4 : 0) + (held === c.i ? 5 : namedBy(source, blocks[c.i].block)); const had = per.get(c.i); if (!had || s > had.s) per.set(c.i, { ...c, s }); }
    const ranked = [...per.values()].sort((a, b) => b.s - a.s); if (ranked.length <= 1) return ranked[0] || null;
    return ranked[0].s > ranked[1].s ? ranked[0] : null; };
  // a block's own name in the selector; several instances of one block: the first; two blocks named as well as each other: not placed
  // (an id the selector names that this page has too, a copy that kept production's ids: the block that holds it, before any name)
  const byId = (source) => { const ids = [...String(source || '').matchAll(/#([a-zA-Z][\w:.-]*)/g)].map((m) => m[1].toLowerCase()); if (!ids.length) return null; const at = blocks.map((b, i) => (ids.some((x) => b.ids.includes(x)) ? i : -1)).filter((i) => i >= 0); return at.length === 1 ? at[0] : null; };
  const byName = (source) => { const held = byId(source); if (held != null) return held; let top = 0; let at = []; blocks.forEach((b, i) => { const s = namedBy(source, b.block); if (s < 2 || s < top) return; if (s > top) { top = s; at = []; } at.push(i); });
    return at.length && at.every((i) => blocks[i].block === blocks[at[0]].block) ? at[0] : null; };
  const clickAt = (source, target) => { if (isChrome(source)) return CHROME; const key = target && !MEDIA.test(target) ? linkKey(target) : ''; const q = quoted(source);
    if (key && key !== own && byLink.has(key)) { const c = pick(byLink.get(key), source); return c ? { i: c.i, text: c.text } : null; }
    if (q) { if (q.length < 4) return null; const at = blocks.map((_, i) => i).filter((i) => wordsIn(i).some((t) => t.toLowerCase().startsWith(q))); if (at.length !== 1) return null;
      return { i: at[0], text: wordsIn(at[0]).find((t) => t.toLowerCase().startsWith(q)) || '' }; }
    const i = byName(source); return i == null ? null : { i, text: '' }; };
  const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
  return { blocks,
    click: (source, target = '') => once(`c\u0000${source}\u0000${target}`, () => clickAt(String(source || ''), String(target || ''))),
    view: (source) => once(`v\u0000${source}`, () => (isChrome(source) ? null : byName(String(source || '')))),
    // a picture: the same file (the page itself), else its name's words against the words that describe the page's pictures (a copy keeps
    // the descriptions, not the files' names); the same picture in two blocks: the first
    media: (file) => once(`m\u0000${file}`, () => { const f = String(file || '').toLowerCase(); if (!f) return null; const fw = fileWords(f); let at = null; let top = 0;
      blocks.forEach((b, i) => { for (const m of b.media) { const aw = wordsOf(m.alt).filter((w) => w.length > 1);
        const s = m.file && m.file.toLowerCase() === f ? 3 : aw.length >= 2 && fw.length >= 2 && (aw.every((w) => fw.includes(w)) || fw.every((w) => aw.includes(w))) ? 2 : 0;
        if (s > top) { top = s; at = i; } } });
      return at; }) };
}

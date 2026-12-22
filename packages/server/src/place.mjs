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
  const blocks = list.slice(0, MAX_BLOCKS).filter((b) => b && typeof b === 'object' && typeof b.block === 'string' && BLOCK.test(b.block)).map((b) => ({ block: b.block, text: clip(b.text, 120), selector: clip(b.selector, 300),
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

// ---------- a part found from words (docs/AGENT.md, "Finding a part from words") ----------
// A request typed with nothing selected names its part in words ("the links under the hero", the "Explore our range" title, "the cards").
// The page comes with the request: its blocks as above, and the named pieces inside them (headings, links, buttons, pictures with words).
// Code first, and code only here: no model. One part found is the part; two to four are candidates to ask about; what fits more, or
// nothing, is not guessed.
//   partsOf(raw)            the index's pieces, checked and trimmed as pageIndexOf does the blocks: [{ kind, text, selector, block }],
//                           block the place of its block in pageIndexOf's list; 200 at most
//   partOf(input, index)    → { one: { label, selector, selectors?, words, others } } · { many: [2 to 4 of { label, title, sub, selector,
//                           selectors? }], all?, says, words } · { none: true, names }: names says the words name a thing (a noun that is
//                           not the page or the site), which a model may then look for (part.mjs)
// Travels into the extension with the rest of this file, unused there.
export const MAX_PARTS = 200;
export const PART_KINDS = ['heading', 'link', 'button', 'picture'];
// (what a card will draw is plain text: no control or direction characters, no angle brackets)
const plain = (s, n) => clip(String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2028\u2029\u2066-\u2069<>]/g, ' '), n);
// a selector the overlay can be sent to point at: whole (one cut at its cap would match another part or none), one line, no markup
const selOk = (s) => typeof s === 'string' && !!s.trim() && s.trim().length < 300 && !/[<{};`\u0000-\u001f]/.test(s);
// (a block's name is a string: a list or a number would pass the pattern as text and is no name)
const kept = (b) => !!b && typeof b === 'object' && typeof b.block === 'string' && BLOCK.test(b.block);

export function partsOf(raw) {
  const list = Array.isArray(raw?.blocks) ? raw.blocks.slice(0, MAX_BLOCKS) : null; const given = Array.isArray(raw?.parts) ? raw.parts : null; if (!list || !given) return [];
  // a piece names its block by its place in the list as sent; pageIndexOf leaves out what is no block, so the places move
  const at = new Map(); list.forEach((b, i) => { if (kept(b)) at.set(i, at.size); });
  const out = [];
  for (const p of given.slice(0, MAX_PARTS * 4)) { if (!p || typeof p !== 'object' || !PART_KINDS.includes(p.kind) || !selOk(p.selector) || !at.has(p.block)) continue;
    const text = plain(p.text, 120); if (!text) continue; out.push({ kind: p.kind, text, selector: p.selector.trim(), block: at.get(p.block) }); if (out.length >= MAX_PARTS) break; }
  return out;
}

// the words a person names a kind of piece by, and the words that are about the whole page (never a part)
const KIND_OF = { title: 'heading', heading: 'heading', headline: 'heading', link: 'link', button: 'button', picture: 'picture', photo: 'picture', image: 'picture' };
const KIND_WORD = /\b(title|heading|headline|link|button|picture|photo|image)(s?)\b/i;
const PAGEISH = new Set(['page', 'pages', 'site', 'website', 'homepage', 'design', 'layout', 'look', 'feel', 'style', 'styles', 'styling', 'mood', 'tone', 'vibe', 'colour', 'colours', 'color', 'colors', 'palette', 'font', 'fonts', 'type', 'typography', 'typeface',
  'text', 'texts', 'copy', 'content', 'wording', 'words', 'spacing', 'space', 'whitespace', 'everything', 'thing', 'things', 'theme', 'brand', 'branding', 'experience', 'contrast', 'hierarchy', 'rhythm', 'flow', 'structure', 'order', 'system', 'sections', 'blocks',
  'same', 'rest', 'way', 'moment', 'time', 'user', 'users', 'visitor', 'visitors', 'people', 'reader', 'readers', 'customer', 'customers', 'data', 'result', 'results', 'idea', 'ideas', 'change', 'changes', 'variant', 'variants', 'version', 'versions', 'above', 'below', 'following']);
const ADJ = new Set(['whole', 'entire', 'main', 'big', 'small', 'large', 'little', 'first', 'second', 'third', 'last', 'top', 'bottom', 'new', 'old', 'current', 'other', 'next', 'very', 'most', 'more', 'less', 'overall', 'general', 'full']);
// do the words name a thing: "the <noun>" whose noun is not about the whole page
const namesThing = (t) => [...String(t).matchAll(/\b(?:the|our|my)\s+((?:[a-z][a-z’'-]*\s+){0,3}[a-z][a-z’'-]*)/gi)].some((m) => { const head = m[1].toLowerCase().split(/\s+/).find((w) => !ADJ.has(w)); return !!head && !PAGEISH.has(head) && !PAGEISH.has(stem(head)); });
const MOVING = /\b(move|put|place|bring|drag|shift|push|pull|swap|reorder)\b/i;
// the site's header, menus and footer are no part of the page's own blocks: a request about them is not placed here
const CHROME_SAID = /\b(header|footer|nav|navigation|menus?|breadcrumbs?|cookie banner)\b/i;
const NUMBER = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
// a block's name as a person reads it ("quick-links" → "Quick links"); default content, and a plain section of a page that has no
// blocks, have no name: their first words
const NAMELESS = new Set(['default-content', 'section']);
const blockSays = (b) => (NAMELESS.has(b.block) ? '' : capital(b.block.replace(/-/g, ' ')));
// the words that name a block in a request: its name's words, in order, each in the singular or the plural ("card titles", "the cards")
const nameRe = (name) => { const ws = name.split('-').filter(Boolean); if (NAMELESS.has(name) || !ws.some((w) => !STOP.has(stem(w)) && w !== 'default')) return null;
  return new RegExp(`\\b${ws.map((w) => `${stem(w).replace(/[^a-z0-9]/g, '')}(?:e?s)?`).join('[\\s-]+')}\\b`, 'i'); };

export function partOf(input, index) {
  const blocks = index?.blocks || []; const parts = index?.parts || []; const full = clip(typeof input === 'string' ? input : input?.text, 4000);
  // (what must stay as it is, "keep the footer", names what is not to change: the part is in the rest of the request)
  const t = (typeof input === 'object' && clip(input?.parts?.intent, 4000)) || full; if (!blocks.length || !t) return { none: true, names: false };
  // what is read is taken out of the words left to read (rest), in place, so that every position stays the request's own
  let rest = t; const spans = []; const blank = (a, b) => { rest = rest.slice(0, a) + ' '.repeat(b - a) + rest.slice(b); }; const take = (a, b) => { spans.push([a, b]); blank(a, b); };
  let bare = t; // (the request without its quoted words: what is quoted is content, or a part's own words, never a thing named)
  const low = (s) => String(s || '').toLowerCase(); const usable = (i) => selOk(blocks[i]?.selector);
  const wordsIn = (i) => [blocks[i].text, ...blocks[i].heads, ...blocks[i].links.map((l) => l.text)].filter(Boolean);

  // quoted words: the first quote that is the start of a piece's or a block's words names it; any other is content for the page
  let quoted = null;
  for (const m of t.matchAll(/["“]([^"”]{3,})["”]/g)) { const q = low(m[1].trim()); const a = m.index; const b = a + m[0].length;
    const ps = quoted ? [] : parts.filter((p) => low(p.text).startsWith(q)); const bs = quoted || ps.length ? [] : blocks.map((_, i) => i).filter((i) => usable(i) && wordsIn(i).some((w) => low(w).startsWith(q)));
    if (ps.length || bs.length) { quoted = { parts: ps, blocks: bs, a, b }; take(a, b); } else blank(a, b);
    bare = bare.slice(0, a) + ' '.repeat(b - a) + bare.slice(b); }

  // names of blocks, the longest first; a name's words are read once
  const named = (text, each) => { const seen = new Set();
    for (const name of [...new Set(blocks.map((b) => b.block))].sort((x, y) => y.length - x.length)) { const re = nameRe(name); const m = re && re.exec(text); if (!m || [...seen].some(([a, b]) => m.index < b && m.index + m[0].length > a)) continue;
      seen.add([m.index, m.index + m[0].length]); each(name, m.index, m.index + m[0].length); } };
  const placesOf = (name) => blocks.map((b, i) => (b.block === name ? i : -1)).filter((i) => i >= 0);

  // where it is: under, above another part (a block by its name, a quoted start, the one piece of a kind); at the top, at the bottom
  let target = null; let dir = 0;
  { const m = /\b(under|below|beneath|underneath|after|following|above|before)\b/i.exec(rest);
    if (m) { const from = m.index + m[0].length + (/^\s+(?:(?:the|this|that|our)\s+)?/i.exec(t.slice(m.index + m[0].length))?.[0].length || 0); const x = rest.slice(from, from + 60).split(/[.,;:!?]/)[0]; let anchor = null; let end = from;
      named(x, (name, a, b) => { if (anchor == null && a < 24) { anchor = placesOf(name)[0]; end = from + b; } });
      if (anchor == null && quoted && quoted.a >= from && quoted.a - from < 12) { anchor = quoted.parts[0]?.block ?? quoted.blocks[0]; end = quoted.b; quoted = null; }
      if (anchor == null) { const k = KIND_WORD.exec(x); const at = k ? [...new Set(parts.filter((p) => p.kind === KIND_OF[low(k[1])]).map((p) => p.block))] : []; if (at.length === 1) { anchor = at[0]; end = from + k.index + k[0].length; } }
      // (asked to move something there, the place is where it goes, not where it is: read, and left out)
      if (anchor != null && MOVING.test(rest.slice(0, m.index))) blank(m.index, end);
      else if (anchor != null) { dir = /^(above|before)$/i.test(m[1]) ? -1 : 1; target = anchor + dir; take(m.index, end); } }
    const e = target == null ? /\bat the (?:very )?(top|start|beginning|bottom|end)\b(?: of the page)?/i.exec(rest) : null;
    if (e) { const top = /top|start|beginning/i.test(e[1]); target = top ? 0 : blocks.length - 1; dir = top ? 1 : -1; take(e.index, e.index + e[0].length); } }

  const names = []; const said = new Set(); named(rest, (name, a, b) => { names.push(...placesOf(name)); said.add(name); take(a, b); });
  // two blocks named ("swap the hero and the cards", "the form like the hero"), or the site's header or footer: not one part of this page
  if (said.size > 1 || CHROME_SAID.test(rest)) return { none: true, names: false };
  const km = KIND_WORD.exec(rest); const kind = km ? { kind: KIND_OF[low(km[1])], word: low(km[1]), plural: !!km[2] } : null; const before = km ? rest.slice(0, km.index) : '';
  if (km) take(km.index, km.index + km[0].length);
  const ord = /\b(first|second|third|fourth|last)\b/i.exec(rest); const every = /\b(all|every|each|any)\b(?:\s+(?:of\s+)?(?:the\s+)?)?(?:[a-z’'-]+\s+){0,2}$/i.test(before);
  const pointed = /\b(?:the|this|that|these|those)\s+(?:[a-z0-9’'-]+\s+){0,3}$/i.test(before) || !!ord;

  // the candidates, in the page's order
  const blockCand = (i) => { const b = blocks[i]; const says = blockSays(b) || plain(b.text, 60) || 'Section'; return { label: says, title: blockSays(b) ? `The ${lower(says)}` : 'The section', sub: b.text ? `“${plain(b.text, 100)}”` : '', selector: b.selector.trim(), at: i }; };
  const pieceCand = (p, word) => { const b = blocks[p.block]; return { label: plain(p.text, 60), title: `The ${blockSays(b) ? lower(blockSays(b)) : 'section’s'} ${word}`, sub: `“${plain(p.text, 100)}”`, selector: p.selector, at: p.block }; };
  const likeCand = (ps, word) => { const b = blocks[ps[0].block]; const n = NUMBER[ps.length] || String(ps.length); const of = blockSays(b) ? lower(blockSays(b)).replace(/[a-z0-9]+$/, (w) => stem(w)) : 'section';
    return { label: `${capital(n)} ${of} ${word}s`, title: `The ${n} ${of} ${word}s`, sub: plain(ps.map((p) => p.text).join(', '), 120), selector: ps[0].selector, selectors: ps.slice(0, 12).map((p) => p.selector), at: ps[0].block, ps }; };
  // pieces of one kind, block by block: one piece is that piece; like pieces of one block are one part with several selectors, and the
  // block itself when they are all it holds (a list of links)
  const groups = (ps, word) => { const by = new Map(); for (const p of ps) by.set(p.block, [...(by.get(p.block) || []), p]);
    return [...by.entries()].sort((x, y) => x[0] - y[0]).map(([i, g]) => (g.length === 1 ? pieceCand(g[0], word) : usable(i) && g.length === parts.filter((p) => p.block === i).length ? { ...blockCand(i), ps: g } : likeCand(g, word))); };
  const word = kind?.word || 'part'; const ofKind = (p) => !kind || p.kind === kind.kind;
  // the pieces of the kind asked for; when the request also says one's own words ("the Send button"), those
  const flat = (x) => low(x).replace(/[^a-z0-9]+/g, ' ').trim(); const heard = ` ${flat(bare)} `; const fits = (x, n = 3) => { const f = flat(x); return f.length >= n && heard.includes(` ${f} `); };
  const ofKindIn = (ok) => { const ps = parts.filter((p) => p.kind === kind.kind && ok(p)); const own = ps.filter((p) => fits(p.text)); return own.length ? own : ps; };
  let cands = null; let all = null;
  if (quoted) { const ps = quoted.parts.filter(ofKind); cands = ps.length ? groups(ps, kind ? word : 'words') : quoted.parts.length ? groups(quoted.parts, 'words') : quoted.blocks.map(blockCand); }
  else if (target != null) { const inDir = (ok) => { for (let i = target; i >= 0 && i < blocks.length; i += dir) if (ok(i)) return i; return null; };
    const at = inDir((i) => (!names.length || names.includes(i)) && (kind ? parts.some((p) => p.block === i && p.kind === kind.kind) : usable(i)));
    cands = at == null ? [] : kind ? groups(ofKindIn((p) => p.block === at), word) : [blockCand(at)]; }
  else if (names.length) cands = kind ? groups(ofKindIn((p) => names.includes(p.block)), word) : [...new Set(names)].sort((x, y) => x - y).filter(usable).map(blockCand);
  else if (kind) { if (every || !pointed) return { none: true, names: false }; // every title, titles in general: the page's, not a part's
    const ps = ofKindIn(() => true); cands = groups(ps, word);
    if (kind.plural && cands.length >= 2 && cands.length <= 3) all = { label: `Every ${word} on the page`, title: `Every ${word} on the page`, sub: `${ps.length} ${word}s, kept in step with each other`, selector: ps[0].selector, selectors: ps.slice(0, 12).map((p) => p.selector), holds: true }; }
  // a heading's own words, said without quotes
  if (!cands?.length && !kind && !names.length && target == null) { const whole = (x) => flat(x).includes(' ') && fits(x, 8);
    const hs = parts.filter((p) => p.kind === 'heading' && whole(p.text)); cands = hs.length ? groups(hs, 'heading') : blocks.map((_, i) => i).filter((i) => usable(i) && blocks[i].heads.some(whole)).map(blockCand);
    if (cands.length) { const i = low(t).indexOf(low(hs[0]?.text || '')); if (hs.length && i >= 0) spans.push([i, i + hs[0].text.length]); } }
  if (!cands?.length) return { none: true, names: !!kind || !!ord || namesThing(bare) };

  // the words that named it: from the first thing read to the last, with the "the …" that leads to it
  const lo = Math.min(...spans.map((s) => s[0])); const hi = Math.max(...spans.map((s) => s[1])); const lead = spans.length ? /\b(?:the|this|that|these|those|our)\s+(?:[a-z0-9’'-]+\s+){0,2}$/i.exec(t.slice(0, lo)) : null;
  const words = plain(spans.length ? t.slice(lead ? lead.index : lo, hi) : t, 120);
  const other = (c) => ({ label: c.label, selectors: c.selectors || [c.selector] }); const pub = ({ at, ps, ...c }) => c;
  // the first, the second, the last: among like pieces of the one block that fits, else among those that fit
  if (ord && cands.length === 1 && cands[0].ps?.length > 1) { const ps = cands[0].ps; const p = ps[{ first: 0, second: 1, third: 2, fourth: 3, last: ps.length - 1 }[low(ord[1])]]; if (!p) return { none: true, names: true };
    return { one: { ...pub(pieceCand(p, word)), words, others: ps.filter((x) => x !== p).slice(0, 3).map((x) => ({ label: plain(x.text, 60), selectors: [x.selector] })) } }; }
  if (ord && cands.length > 1) { const n = { first: 0, second: 1, third: 2, fourth: 3, last: cands.length - 1 }[low(ord[1])]; const c = cands[n]; if (!c) return { none: true, names: true }; return { one: { ...pub(c), words, others: cands.filter((x) => x !== c).slice(0, 3).map(other) } }; }
  if (cands.length === 1) return { one: { ...pub(cands[0]), words, others: [] } };
  // more than four fit: not asked about, not guessed
  if (cands.length > 4) return { none: true, names: true };
  return { many: cands.map(pub), ...(all && cands.length < 4 ? { all } : {}), says: kind ? `${word}s` : '', words };
}

// The page's parts as one list, top to bottom: each block, then the named pieces inside it. What a model is asked to choose from by
// number (part.mjs), each with what act or ask answers when it is the one: { kind: 'block' | a piece's kind, block, text, label,
// selector }
export function partList(index) {
  const blocks = index?.blocks || []; const parts = index?.parts || []; const out = [];
  blocks.forEach((b, i) => { if (selOk(b.selector)) out.push({ kind: 'block', block: b.block, text: plain(b.text, 100), label: blockSays(b) || plain(b.text, 60) || 'Section', selector: b.selector.trim() });
    for (const p of parts) if (p.block === i) out.push({ kind: p.kind, block: b.block, text: plain(p.text, 100), label: plain(p.text, 60), selector: p.selector }); });
  return out;
}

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
//   partsOf(raw)       the same blocks with their named pieces (headings, links, buttons, pictures), checked and trimmed: { blocks, parts }
//   partOf(text, index, { tools })  the part of the page a request names in words, read in code (docs/AGENT.md, "Finding a part from words"):
//                      { one } | { many: [2 to 4] } | { none: true, names }; a part: { label, title, sub, kind, selectors }. names: something
//                      other than the page is named, and code does not claim it. tools: the names of Stardust's own tools, known words
//   placesOf(index)    the same parts as a list with a line each, for the one small call that looks when code finds nothing (part.mjs)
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

// ---------- a part of the page, from a request's words ----------
// The page as the overlay sends it with a request typed with nothing selected: its blocks, and the pieces drawn in them. A piece's block is
// its place in the list of blocks as sent (null: outside any block); a link keeps its path only, never its query or fragment. What is over
// the numbers is left out from the bottom.
export const MAX_PARTS = 200; const PART_WORDS = 24000; export const PIECES_MAX = 12;
const PIECE = ['heading', 'link', 'button', 'picture'];
export function partsOf(raw) { const index = pageIndexOf(raw); const sent = Array.isArray(raw?.blocks) ? raw.blocks.slice(0, MAX_BLOCKS) : [];
  // (a block that was left out moves the places of the ones after it)
  const at = []; let n = 0; for (const b of sent) at.push(b && typeof b === 'object' && typeof b.block === 'string' && BLOCK.test(b.block) ? n++ : null);
  const blocks = index?.blocks || []; let room = PART_WORDS - blocks.reduce((a, b) => a + b.text.length + b.heads.join('').length, 0); const parts = [];
  for (const p of (Array.isArray(raw?.parts) ? raw.parts : []).slice(0, MAX_PARTS)) { if (!p || typeof p !== 'object' || !PIECE.includes(p.kind) || typeof p.text !== 'string' || typeof p.selector !== 'string') continue;
    const text = clip(p.text, 80); const selector = clip(p.selector, 301); if (!text || !selector || selector.length > 300) continue; room -= text.length; if (room < 0) break;
    const to = p.kind === 'link' || p.kind === 'button' ? linkKey(typeof p.path === 'string' ? p.path : '').split('#')[0] : '';
    parts.push({ kind: p.kind, text, selector, block: Number.isInteger(p.block) ? at[p.block] ?? null : null, ...(to ? { path: clip(to, 160) } : {}) }); }
  return blocks.length || parts.length ? { blocks, parts } : null; }

const set = (s) => new Set(s.split(' '));
const KIND_SAYS = { heading: ['title', 'titles'], link: ['link', 'links'], button: ['button', 'buttons'], picture: ['picture', 'pictures'] };
const COUNTED = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const LIKE_KIND = (a, b) => a === b || (['link', 'button'].includes(a) && ['link', 'button'].includes(b));
const phrase = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const nameSays = (n) => n.replace(/-/g, ' '); const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const nameEach = (n) => { const w = nameSays(n).split(' '); w.push(stem(w.pop())); return w.join(' '); };

// what is named together, as a choice on the page: one piece by its words, several by their number, a block by its name
const pieceGroup = (blocks, list) => { const [p] = list; const b = p.block == null ? null : blocks[p.block]; const k = KIND_SAYS[p.kind]; const many = list.length > 1;
  // ("quick links", not "quick link links"; what stands between the blocks has no block's name)
  const named = b && b.block !== 'default-content' ? nameEach(b.block) : '';
  const own = named && named.split(' ').at(-1) === k[0] ? named.replace(/ ?\S+$/, '') : named ? named : many ? '' : 'section'; const what = `${own ? `${own} ` : ''}${k[many ? 1 : 0]}`;
  const it = many && list.length > PIECES_MAX && b ? [b.selector] : list.slice(0, PIECES_MAX).map((x) => x.selector);
  return { label: cap(what), title: `The ${many ? `${COUNTED[list.length] || list.length} ` : ''}${what}`, sub: many ? clip(list.slice(0, 4).map((x) => x.text).join(', '), 120) : `“${p.text}”`, kind: p.kind, selectors: it }; };
const blockGroup = (blocks, i) => { const b = blocks[i]; const name = b.block === 'default-content' ? 'text' : nameSays(b.block); return { label: cap(name), title: `The ${name}`, sub: b.text ? `“${clip(b.text, 80)}”` : '', kind: 'block', selectors: [b.selector] }; };

// the page's parts as a numbered list, top to bottom, each block and then its pieces (what is outside any block stands after the block before
// it): { line, group: the part as partOf gives one }
export function placesOf(index) { const blocks = index?.blocks || []; const parts = index?.parts || []; const out = blocks.map((b, i) => ({ pos: i, line: `block ${nameSays(b.block)}: ${[b.text, ...b.heads.filter((h) => h !== b.text)].filter(Boolean).slice(0, 4).join(' / ')}`, group: () => blockGroup(blocks, i) })); let last = -1;
  for (const p of parts) { if (p.block != null) last = p.block; out.push({ pos: p.block == null ? last + 0.5 : p.block + 0.25, line: `${p.kind}${p.block == null ? '' : ` in ${nameSays(blocks[p.block].block)}`}: ${p.text}${p.path ? ` (to ${p.path})` : ''}`, group: () => pieceGroup(blocks, [p]) }); }
  return out.sort((a, b) => a.pos - b.pos).map(({ line, group }) => ({ line, group: group() })).filter((x) => x.group.selectors.every(Boolean)); }

// How partOf reads a request. Code takes a part only when every word is accounted for: a word for how a thing looks or what is to be done to it,
// a kind of piece or a place it knows, or a word the chosen part holds (its own text, its path, its block's name). One word over, and nothing is
// claimed: { none: true, names: true, words }, and the small call looks. The request is the page's only when nothing but the page is named. A word
// missing in these lists costs a call, never a wrong part: a word that can name a thing is not added to them.
const table = (o) => Object.assign(Object.create(null), o); // (a word of a request is looked up in it: "constructor" is no key)
const KINDS = table({ heading: 'heading', headline: 'heading', title: 'heading', link: 'link', button: 'button', cta: 'button', picture: 'picture', photo: 'picture', image: 'picture', img: 'picture' });
const AREA = set('section block part area band strip'); const PAGE = set('page homepage site website rest everything thing'); const AROUND = set('footer header nav navigation menu sidebar breadcrumb');
const ORDER = table({ first: 0, second: 1, third: 2, fourth: 3, last: -1, top: 0, bottom: -1 });
const THE = set('the our my your a an'); const ALL = set('all every each both'); const DET = new Set([...THE, ...ALL, ...set('this that these those its')]); const FRESH = set('a an another some more new extra');
const IN = set('in on of inside within from for'); const TO = set('to into onto'); const REL = table({ under: 1, below: 1, beneath: 1, underneath: 1, after: 1, above: -1, before: -1, over: -1 });
const SAYS = set('says saying reads reading labelled labeled called named titled that which where who whose showing'); const BE = set('is are was were be been looks seems feels has have had should could would can will must may might needs need want');
const AWAY = set("like as than match without except keep leave don't dont not instead"); const JOINS = set('and but so');
const GLUE = new Set([...DET, ...IN, ...TO, ...Object.keys(REL), ...SAYS, ...BE, ...AWAY, ...JOINS, ...set("or because if when while then at by with about no it they them i we you us me i'd we'd let's please just also only now here there up down out off away do does rest everything")]);
// how a piece looks, where it stands, how much: said before its name ("the big button"). How it feels: after it only ("the clear button" is a name)
const SEEN = set('big small large huge tiny little tall short wide narrow long thin thick bold light dark bright pale round square main only single same whole entire current existing own left right middle center centre side red blue green yellow orange purple pink black white grey gray brown');
const DEGREE = set('very too so really quite rather much bit slightly lot almost more less most even still again enough');
const FEEL = set('calm warm cool fresh clean clear easy simple modern empty elegant premium playful friendly professional serious loud quiet busy crowded heavy strong weak subtle soft sharp spacious airy dense tight loose compact minimal rich dull consistent balanced prominent visible readable legible accessible vivid muted crisp plain fast slow smooth nice good better best bad worse worst great beautiful ugly high low hard even equal different');
const PROP = set('background border corner shadow font text copy wording word colour color size width height weight spacing padding margin gap space whitespace contrast alignment layout style look feel mood tone theme palette typography typeface radius opacity hierarchy balance rhythm design');
const DOES = set('make change turn set give add remove delete hide show move put bring place drag swap replace use fix improve restyle redesign rethink rework refresh align style simplify tidy shorten rewrite reword rephrase enlarge increase decrease reduce grow shrink lighten darken brighten soften sharpen tighten loosen widen stretch crop underline highlight emphasize emphasise open adjust edit tweak match keep leave touch let get apply insert write drop cut say see read stand fit look feel');
const MOVES_IT = set('move put bring place drag match align'); const ADDS = set('add apply insert write put bring give'); const TAKES = set('remove delete hide drop cut move swap replace'); const WRITES = set('change set turn replace rewrite reword rephrase');
// what it is for, or where it is seen ("calmer for the summer campaign", "on phones"), never what a piece is told by ("the button for customers")
const PURPOSE = set('summer winter spring autumn season campaign launch visitor user reader customer people audience mobile phone desktop tablet hover focus');
const fold = (w, words, ends) => { if (words.has(w)) return w; for (const e of ends) { if (!w.endsWith(e) || w.length < e.length + 3) continue; const r = w.slice(0, -e.length); for (const x of [r, `${r}e`, r.replace(/(.)\1$/, '$1'), r.replace(/i$/, 'y')]) if (words.has(x)) return x; } return ''; };
const looks = (w, words) => fold(w, words, ['er', 'est', 'ly', 'ish']); const does = (w) => fold(w, DOES, ['s', 'es', 'ing', 'ed']);
const vague = (x) => !!x && !!(looks(x.w, SEEN) || DEGREE.has(x.w) || ORDER[x.w] != null || x.n);
// a word that names nothing by itself
const plain = (x) => x.quote == null && !!(GLUE.has(x.w) || vague(x) || FRESH.has(x.w) || x.size || PROP.has(x.s) || looks(x.w, FEEL) || does(x.w));

export function partOf(text, index, { tools = [] } = {}) { const t = clip(text, 4000); const blocks = index?.blocks || []; const parts = index?.parts || [];
  if (!t || (!blocks.length && !parts.length)) return { none: true, names: false };
  const bag = (...xs) => new Set(phrase(xs.filter(Boolean).join(' ')).split(' ').flatMap((w) => [w, stem(w)])); const has = (b, xs) => xs.every((x) => b.has(x.w) || b.has(x.s));
  // ("the home button" is no button of hero-home)
  const own = new Map(parts.map((p) => [p, bag(p.text, p.path, p.block == null ? '' : blocks[p.block].block.replace(/\bhome\b/, ''))])); const ofBlock = blocks.map((b) => bag(b.block, ...b.heads));

  // the words in their places; a text of the page said whole, in quotes or as it stands before a kind or after "the", is one of them
  const T = [...t.replace(/’/g, "'").matchAll(/["“]([^"”]{1,200})["”]|#[0-9a-f]{3,8}\b|[\p{L}\p{N}]+(?:'[a-z]+)?/giu)].map((m) => { const w = m[0].toLowerCase().replace(/([^t])'s$/, '$1'); return { w, s: stem(w), at: m.index, end: m.index + m[0].length, ...(m[1] ? { quote: phrase(m[1]) } : {}), size: w[0] === '#' || /^\d+(px|rem|em|pt|vh|vw|x)$/.test(w) }; });
  const texts = [...new Set([...parts.map((p) => p.text), ...blocks.flatMap((b) => b.heads)].map(phrase))].map((x) => x.split(' ')).filter((x) => x.length > 1).sort((a, b) => b.length - a.length);
  for (const ws of texts) for (let i = 0; i + ws.length <= T.length; i += 1) { if (!ws.every((w, j) => T[i + j].w === w && T[i + j].quote == null)) continue; const next = T[i + ws.length]?.s; const prev = T[i - 1]?.w;
    if (KINDS[next] || AREA.has(next) || SAYS.has(prev) || ((THE.has(prev) || THE.has(ws[0])) && !T.slice(i, i + ws.length).every(plain))) T.splice(i, ws.length, { w: '', s: '', at: T[i].at, end: T[i + ws.length - 1].end, quote: ws.join(' '), bare: true }); }
  T.forEach((x, i) => { const prev = T[i - 1]; x.gap = !prev || /[,.;:!?()\n–—]| - /.test(t.slice(prev.end, x.at)); if (/^\d+$/.test(x.w) && (/^\s?(%|px|rem|em|pt)/i.test(t.slice(x.end)) || ['to', 'by', 'at'].includes(prev?.w))) x.size = true;
    const n = Math.max(COUNTED.indexOf(x.w), DET.has(prev?.w) ? COUNTED.indexOf(COUNTED[/^\d+$/.test(x.w) ? +x.w : 0]) : 0); if (n > 0 && KINDS[T[i + 1]?.s]) x.n = n; });
  // (after "the" a word that is none of a look is a name, whatever else it can be: "the more link", "the big open button", "the about page")
  T.forEach((x, i) => { let k = i - 1; while (k >= 0 && !T[k + 1].gap && (vague(T[k]) || looks(T[k].w, FEEL)) && !T[k].name) k -= 1; const lead = x.gap ? null : T[k]; x.name = !!lead && THE.has(lead.w) && x.quote == null && (!DET.has(x.w) || (ALL.has(x.w) && k === i - 1)) && x.w !== 'rest' && (k === i - 1 || !GLUE.has(x.w) || !!KINDS[T[i + 1]?.s]) && (x.w === 'more' ? !looks(T[i + 1]?.w || '', FEEL) && lead.w !== 'a' : !vague(x)) && !looks(x.w, FEEL) && !PROP.has(x.s);
    x.verb = !x.name && !lead?.verb && !(lead && DET.has(lead.w)) ? does(x.w) : ''; });
  const verbAt = (i) => T.slice(0, i + 1).findLast((x) => x.verb)?.verb; const said = (i, j) => clip(t.slice(T[i].at, T[j - 1].end), 120).replace(/['’]s$/, '');

  // what is named: a text of the page, a block by its name or by a word only its name has, a kind of piece, an area, the page
  const at = []; const list = []; const put = (m) => { for (let k = m.i; k < m.end; k += 1) at[k] = m; }; const free = (x, i) => !at[i] && !KINDS[x.s] && !PAGE.has(x.s) && !AREA.has(x.s);
  const names = [...new Set(blocks.map((b) => b.block))].filter((n) => n !== 'default-content').map((name) => ({ name, words: name.split('-').map(stem) })).sort((a, b) => b.words.length - a.words.length);
  const block = (name, i, n) => { const area = AREA.has(T[i + n]?.s) && !T[i + n].gap; if (n > 1 || area || !KINDS[T[i].s]) put({ type: 'block', name, i, end: i + n + area, one: !area && name !== stem(name) && T[i + n - 1].w === T[i + n - 1].s }); };
  T.forEach((x, i) => { if (x.quote != null) put({ type: 'text', text: x.quote, i, end: i + 1 }); });
  for (const { name, words } of names) T.forEach((_, i) => { if (words.every((w, j) => T[i + j]?.s === w && !at[i + j])) block(name, i, words.length); });
  T.forEach((x, i) => { const having = x.w.length > 3 && x.s !== 'home' && free(x, i) && (!plain(x)) ? names.filter((m) => m.words.length > 1 && m.words.includes(x.s)) : []; if (having.length === 1) block(having[0].name, i, 1); });
  // (the rest of the cards, everything in the hero: that block)
  T.forEach((x, i) => { if (at[i] || free(x, i) || (['rest', 'everything'].includes(x.w) && IN.has(T[i + 1]?.w) && !PAGE.has(T[i + 3]?.s))) return; put({ type: KINDS[x.s] ? 'kind' : AREA.has(x.s) ? 'area' : 'page', i, end: i + 1, kind: KINDS[x.s], many: x.w !== x.s }); });
  for (const m of at) if (m && m !== list.at(-1)) list.push(m);

  // the words before each name are how it looks, which, how many; any other is to be held (need). A name right before another says where or which
  const need = new Set(); const gone = new Set(); let odd = false;
  for (const m of list) { let k = m.i - 1; const more = () => k >= 0 && !T[k + 1].gap; for (; more() && !at[k] && (T[k].name || vague(T[k]) || FRESH.has(T[k].w) && !DET.has(T[k].w) || !(GLUE.has(T[k].w) || T[k].verb)); k -= 1) { const x = T[k]; if (FRESH.has(x.w) && !x.name) m.fresh = true; else if (!vague(x) || x.name) need.add(k); m.nth ??= ORDER[x.w]; m.n ||= x.n; }
    m.det = k + 1; for (; more() && !T[k].name && (DET.has(T[k].w) || (T[k].w === 'of' && ALL.has(T[k - 1]?.w))); k -= 1) { m.det = k; if (ALL.has(T[k].w)) m.every = true; if (FRESH.has(T[k].w)) m.fresh = true; }
    const b = more() && m.det === (at[k]?.end ?? -1) ? at[k] : null; if (!b || DET.has(T[m.det].w) || (m.type === 'text' && b.type === 'kind')) continue; gone.add(b); m.det = b.det; m.fresh ||= b.fresh; m.every ||= b.every;
    if (b.type === 'page' && (m.type === 'block' || (m.kind === 'heading' && T[b.i].s === 'page'))) m.first = true; else if (b.type === 'text' && ['kind', 'area', 'block'].includes(m.type)) m.text = b.text; else if (m.type === 'kind' && ['block', 'area'].includes(b.type)) m.in = b; else if (m.type === 'block' && b.name === m.name) m.text = b.text; else if (['page', 'kind'].includes(b.type) && ['kind', 'area'].includes(m.type)) need.add(b.i); else odd = true; }

  // what each is to the request: what it is about, the place of that; where it goes, what is kept or compared with, what is new: not looked for
  const about = []; const pages = []; const places = []; let rel = null; let fresh = false; let away = false;
  T.forEach((x, i) => { if (x.gap || JOINS.has(x.w)) away = false; if (!x.name && AWAY.has(does(x.w) || x.w) && !(x.verb === 'match' && x.gap) && !(x.w === 'like' && ["i'd", "we'd", 'would'].includes(T[i - 1]?.w))) away = true; x.away = away; });
  const goes = (i) => { let k = i - 1; while (k >= 0 && !at[k] && (DET.has(T[k].w) || vague(T[k]))) k -= 1; return k >= 0 && (TO.has(T[k].w) || T[k].w in REL || T[k].w === 'with') && MOVES_IT.has(verbAt(k)) && about.length > 0; };
  for (const m of list) { if (gone.has(m) || T[m.i].away) continue; const p = m.det > 0 && !T[m.det].gap ? T[m.det - 1] : null; const w = p?.w || ''; const v = verbAt(m.det - 1); const last = about.at(-1);
    if (m.type === 'text' && !T[m.i].bare && (['as', 'into', 'say', 'read'].includes(w) || (['to', 'with'].includes(w) && WRITES.has(v)) || fresh || (ADDS.has(v) && !last && m.det === m.i))) continue; // (words to be written)
    if (m.type === 'text' && last?.type === 'kind' && !last.text && (last.end === m.det || SAYS.has(w))) { last.text = m.text; last.close = m.end; continue; }
    if (m.fresh) fresh = true; else if (m.type === 'page') { if (!IN.has(w)) pages.push(m); } else if (goes(m.det)) p.fine = true; else if (IN.has(w)) places.push(m); else if (w in REL && last && !rel) { p.fine = true; rel = { m, dir: REL[w] }; }
    else if (TO.has(w) ? last || !ADDS.has(v) : w in REL || ['with', 'about', 'by', 'at'].includes(w) || ['add', 'insert'].includes(v)) odd = true; else about.push(m); }
  if (!about.length && places.length === 1 && (places[0].kind !== 'picture' || T[places[0].det - 1].w === 'of')) about.push(places.pop());

  // every other word: known, or to be held. (Right after a piece, "in the text", "that opens", "for customers" say which one it is: held too)
  const known = new Set(tools.flatMap((x) => phrase(x).split(' '))); let which = 0;
  T.forEach((x, i) => { const b = at[i - 1]?.end === i && !x.gap ? at[i - 1] : null; if (x.gap || JOINS.has(x.w) || (which === 1 && BE.has(x.w))) which = 0; if (at[i] || need.has(i) || x.fine || known.has(x.w)) return;
    if (['kind', 'area'].includes(b?.type) && !b.fresh && !gone.has(b)) { if (SAYS.has(x.w)) which = 2; else if (IN.has(x.w) || ['at', 'by', 'with', 'about'].includes(x.w) || (TO.has(x.w) && !WRITES.has(verbAt(i)) && !MOVES_IT.has(verbAt(i)))) which = 1; else if (['here', 'there', 'you', 'we', 'i', 'they'].includes(x.w)) need.add(i); }
    if (which && ['it', 'them', 'you', 'we', 'i', 'they'].includes(x.w)) need.add(i);
    if (AROUND.has(x.s) && (x.away || goes(i))) return; let k = i - 1; while (k >= 0 && (DET.has(T[k].w) || PURPOSE.has(T[k].s) || looks(T[k].w, FEEL))) k -= 1; if (PURPOSE.has(x.s) && ((T[k]?.w === 'on' && k === i - 1) || (!which && ['for', 'on'].includes(T[k]?.w)))) return;
    if (x.name || !plain(x) || (x.w in REL && !x.away && !goes(i + 1)) || (which && !x.away && (PROP.has(x.s) || x.size || (does(x.w) && !GLUE.has(x.w) && !vague(x) && !looks(x.w, FEEL))))) need.add(i); });

  // none, with the words that are over
  const over = [...need].sort((a, b) => a - b); const words = over.map((i) => T[i]); const main = about[0]; const all = [...about, ...places, ...(rel ? [rel.m] : [])];
  const none = () => { if (!over.length) return { none: true, names: true, ...(all.length ? { words: said(Math.min(...all.map((m) => m.det)), Math.max(...all.map((m) => m.close || m.end))) } : {}) }; const thing = (i) => at[i] || need.has(i); let i = over[0]; let j = i + 1;
    while (i > 0 && !T[i].gap && (thing(i - 1) || vague(T[i - 1]) || DET.has(T[i - 1].w))) i -= 1; while (j < T.length && !T[j].gap && (thing(j) || (DET.has(T[j].w) && j + 1 < T.length && thing(j + 1)))) j += 1; return { none: true, names: true, words: said(i, j) }; };
  if (!main) { const unsaid = T.some((x, i) => ['them', 'these', 'those'].includes(x.w) || TAKES.has(x.verb) || (x.away && (x.verb || (at[i] && at[i].type !== 'page')))); // ("hide the text", "make them bigger", "like the hero")
    return over.length || odd || fresh || places.length || pages.some((m) => m.nth != null) || (!pages.length && unsaid) ? none() : { none: true, names: false }; }
  if (odd || pages.length || about.length > 1 || all.length > 2 || (all.length > 1 && (main.in || main.type !== (rel && main.type === 'area' ? 'area' : 'kind')))) return none();

  // the part: every word over is in it; by its order (or "at the top", of the page, right after it), by its number, or asked which
  const e = main.close || main.end; const top = /^at the (top|bottom)( of the (page|site))?$/.exec([...T.slice(e, e + 3), ...(T[e + 3]?.w === 'of' && !T[e + 3].gap ? T.slice(e + 3, e + 6) : [])].map((x) => x.w).join(' ')); const nth = main.nth ?? (top && !['left', 'right'].includes(T[e + 3]?.w) ? ORDER[top[1]] : main.first && main.kind === 'heading' && !main.many ? 0 : null); if (nth != null && main.many) return none();
  const pick = (l, n) => (n == null ? l : [l.at(n)].filter((x) => x !== undefined)); const same = (s, want) => phrase(s) === want; const part = (s, want) => ` ${phrase(s)} `.includes(` ${want} `);
  const blocksOf = (m, n, ws) => { let l = blocks.map((_, i) => i).filter((i) => (m.type === 'block' ? blocks[i].block === m.name : m.type === 'area')); if (m.text) l = l.filter((i) => blocks[i].heads.some((h) => same(h, m.text)) || parts.some((p) => p.block === i && p.kind === 'heading' && same(p.text, m.text)));
    // ("the first card" is not the first block of cards; "the section" alone is any)
    if (m.type === 'block' ? n != null && (m.one || (l.length < 2 && m.name !== stem(m.name))) : m.many || (n == null && !m.text && !ws.length)) return []; return pick(l.filter((i) => has(ofBlock[i], ws)), n); };
  const answer = (groups, every) => { const l = groups.filter((g) => g.selectors.every(Boolean)); if (!l.length || (l.length > 4 && !every)) return none(); let i = Math.min(...all.map((m) => m.det), ...over); const j = Math.max(...all.map((m) => m.close || m.end), ...over.map((x) => x + 1)); if (i > 0 && !T[i].gap && DET.has(T[i - 1].w)) i -= 1;
    return l.length === 1 ? { one: l[0], words: said(i, j) } : { many: every ? [...l.slice(0, 3), every] : l, words: said(i, j), ...(main.many || main.every ? { plural: true } : {}) }; };
  const here = rel && rel.m.type === 'block' && rel.m.nth == null ? blocksOf(rel.m, null, []) : null; if (rel && (here?.length !== 1 || main.nth)) return none();
  if (main.type === 'area' && rel) { const i = here[0] + rel.dir; return blocks[i] && !main.many && !main.text && has(ofBlock[i], words) ? answer([blockGroup(blocks, i)]) : none(); }
  if (['block', 'area'].includes(main.type)) return answer(blocksOf(main, nth, words).map((i) => blockGroup(blocks, i)));

  const place = main.in || places[0]; const inside = place ? blocksOf(place, place.nth, []) : null; if (inside && !inside.length) return none();
  let found = parts.filter((p) => (!inside || inside.includes(p.block)) && has(inside ? new Set([...own.get(p), ...ofBlock[p.block]]) : own.get(p), words)); const want = main.text; if (want) { const whole = found.filter((p) => same(p.text, want)); found = whole.length ? whole : want.length > 3 ? found.filter((p) => part(p.text, want)) : []; }
  if (main.type === 'text') return answer(found.length || words.length ? found.map((p) => pieceGroup(blocks, [p])) : blocks.flatMap((b, i) => (b.heads.some((h) => same(h, want)) ? [blockGroup(blocks, i)] : [])));
  const exact = found.filter((p) => p.kind === main.kind); found = exact.length || !want ? exact : found.filter((p) => LIKE_KIND(p.kind, main.kind));
  // (under or above a block: in the next one, or outside any, right there)
  if (rel) { let last = -1; const pos = new Map(parts.map((p) => { last = p.block ?? last; return [p, p.block ?? last + 0.5]; })); const next = [0.5, 1].map((d) => here[0] + d * rel.dir).map((x) => found.filter((p) => pos.get(p) === x)).find((l) => l.length) || []; found = main.many ? next : pick(next, rel.dir > 0 ? 0 : -1); }
  found = pick(found, nth); if (main.n && found.length !== main.n) return none();
  // (one title of a block that has several: which; "the card title" of a block of cards: each card's)
  if (!main.many && !main.every && (place?.type !== 'block' || place.name === stem(place.name))) return answer(found.map((p) => pieceGroup(blocks, [p])));
  const by = new Map(); for (const p of found) by.set(p.block, [...(by.get(p.block) || []), p]); const groups = [...by.values()].map((l) => pieceGroup(blocks, l)); if (main.n && groups.length > 1) return none();
  const every = !place && groups.length > 1 && found.length <= PIECES_MAX ? { label: cap(KIND_SAYS[main.kind][1]), title: `Every ${KIND_SAYS[main.kind][0]} on the page`, sub: `${found.length} ${KIND_SAYS[main.kind][1]}, kept in step with each other`, kind: main.kind, selectors: found.map((p) => p.selector), all: true } : null;
  return every && main.every ? answer([every]) : answer(groups, groups.length > 2 ? every : null); }

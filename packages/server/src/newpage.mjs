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
// A new page (GENERATION.md use case 1, C5 make_sections): the document the agent wrote, checked in code before it is written. Sections as the
// site's documents have them (default content, blocks as authored rows, section metadata); every block one the site has or one made in the
// same request, written the way the site writes it (usage.mjs); images only the ones the creator attached; no script, no handler; the page's
// title and description as its metadata.
import { offPattern } from './usage.mjs';
import { previewOrigin } from './eds-url.mjs';
import { docMended, docFinding, cutWhole } from './change-checks.mjs';

export const PAGE_PATH = /^\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
// an attribute of a tag as written, up to its own closing quote (a description may hold the other one: "the bank's app"), its entities read
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#34': '"' };
export const attrOf = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return (m?.[1] ?? m?.[2] ?? '').replace(/&(amp|lt|gt|quot|apos|#39|#34);/g, (x, e) => ENT[e]); };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// blocks every document may carry that are not the site's code
const DOC_BLOCKS = new Set(['section-metadata', 'metadata']);
// the site's own frame, which no page's document places
const CHROME_BLOCKS = new Set(['header', 'footer']);

// The blocks a new page may use, listed by the server (the dialog only knows the page it was opened on): the blocks of that page, the design
// system's components, the blocks the site's pages use (the site's map: usage and where) and the ones made in Stardust and not in the site's
// code yet. Each { name, title (its contract's, when it has one), uses (on the site's pages read), on (a page that uses it), design, made,
// sample (one made in Stardust: its content as it was made) }, the most used first, the ones made in Stardust last.
const LIST_NAME = /^[a-z0-9][a-z0-9-]{0,59}$/; const one = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// what a contract says a block holds, in a few words: its parts (else its author fields) and its looks
const holdsOf = (c) => { const parts = (Array.isArray(c?.anatomy) ? c.anatomy.map((a) => a?.part) : []).concat(Array.isArray(c?.properties) ? c.properties.map((x) => x?.name) : []).filter((x) => typeof x === 'string' && x).map((x) => one(x, 24));
  const looks = (Array.isArray(c?.looks) ? c.looks : []).map((l) => (typeof l === 'string' ? l : l?.class || l?.name)).filter((x) => typeof x === 'string' && x && x !== 'default').map((x) => one(x, 24));
  return { parts: [...new Set(parts)].slice(0, 8), looks: [...new Set(looks)].slice(0, 6) }; };
export function siteBlockList({ page = [], components = {}, usage = {}, where = {}, made = [] } = {}, max = 200) {
  const out = new Map(); const add = (name, x) => { if (typeof name !== 'string' || !LIST_NAME.test(name) || DOC_BLOCKS.has(name) || CHROME_BLOCKS.has(name)) return; out.set(name, { name, title: '', parts: [], looks: [], uses: 0, on: '', design: false, made: false, ...out.get(name), ...x }); };
  for (const n of page || []) add(n, {});
  for (const [n, c] of Object.entries(components || {})) add(n, { design: true, title: one(c?.contract?.title, 80), ...holdsOf(c?.contract) });
  for (const [n, u] of Object.entries(usage || {})) add(n, { uses: Number(u?.total) || 0, ...(out.get(n)?.looks?.length ? {} : { looks: [...new Set(Object.keys(u?.combos || {}).flatMap((k) => k.split(' ')).filter(Boolean))].slice(0, 6) }) });
  for (const [n, ps] of Object.entries(where || {})) if (out.has(n) && Array.isArray(ps) && typeof ps[0] === 'string') add(n, { on: ps[0].slice(0, 120) });
  // (a block made in Stardust is not the site's until its code is saved, whether or not the page it was started from draws it)
  for (const m of made || []) if (m?.name && !components?.[m.name] && !usage?.[m.name]) add(m.name, { made: true, title: one(m.title, 80), ...(m.sample ? { sample: String(m.sample) } : {}) });
  return [...out.values()].sort((a, b) => (a.made - b.made) || (b.uses - a.uses) || (b.design - a.design) || a.name.localeCompare(b.name)).slice(0, max);
}
// The content a block made in Stardust was made with, as the agent is to write it on a page: a block is its code and its rows, and its code
// draws only the rows it was made for
export const madeAsText = (m) => `Made in Stardust, not in the site's code yet. Its content as it was made; write it on the page just so (the same rows, the same cells, in the same order; its words, links and marks as they are, changed only where the request asks for it):\n${m.sample}`;
const MADE_CHARS = 24000;
// the list as the agent reads it: a line a block: what it is, what it holds, how often the site's pages use it and a page to read it on
export function blockListText(list) { const site = (list || []).filter((b) => !b.made), made = (list || []).filter((b) => b.made); if (!site.length && !made.length) return "The site's blocks: none known.";
  const line = (b) => `- ${b.name}${b.title && b.title.toLowerCase() !== b.name.replace(/-/g, ' ') ? `: ${b.title}` : ''}${b.parts?.length ? ` · holds ${b.parts.join(', ')}` : ''}${b.looks?.length ? ` · looks ${b.looks.join(', ')}` : ''}${b.uses ? ` · ${b.uses} use${b.uses === 1 ? '' : 's'}${b.on ? `, e.g. on ${b.on}` : ''}` : b.design ? ' · in the design system, on no page read' : ' · on the page the request was started from'}`;
  return `${site.length ? `The site's blocks (${site.length}; name: what it is · what it holds · its looks · how often the site's pages use it, and a page that does):\n${site.map(line).join('\n')}` : "The site's blocks: none known."}${made.length ? `\nMade in Stardust before, not in the site's code yet (usable: the creator is told the page rests on them): ${made.map((m) => `${m.name}${m.title ? ` ("${m.title}")` : ''}`).join(', ')}.${madeContents(made)}` : ''}`; }
// (each with its content while there is room, the one made last first; the rest are read with read_block_examples)
function madeContents(made) { let left = MADE_CHARS; const told = [], more = []; for (const m of [...made].reverse()) { if (!m.sample) continue; if (m.sample.length <= left) { left -= m.sample.length; told.push(m); } else more.push(m.name); } if (!told.length && !more.length) return '';
  return `\nThese blocks are finished: one the creator names, or one that fits a part, goes on the page as it is, never made again (make_block refuses its name). The content each was made with; on the page write the same rows and cells in the same order, with its words, links and marks, changed only where the request asks for it:${told.map((m) => `\n\n${m.name}:\n${m.sample}`).join('')}${more.length ? `\n\nThe content of ${more.join(', ')}: read_block_examples.` : ''}`; }

// A new block in a new page's run says which of the site's blocks were looked at for the part and why none fits (the creator reads it in the
// block's note). considered: the agent's words; blocks: the site's block names. { note(n) } or { error }: on a site that has blocks, the
// words must name at least one of them.
export function consideredOf(considered, blocks = []) { const text = one(considered, 500); const names = (blocks || []).filter((b) => typeof b === 'string' && b);
  const named = names.filter((b) => new RegExp(`(^|[^a-z0-9-])${b.replace(/[-]/g, '\\-')}(?![a-z0-9-])`, 'i').test(text));
  if (names.length && !named.length) return { error: `Say in "considered" which of the site's blocks you looked at for this part, by name (the site has ${names.slice(0, 12).join(', ')}${names.length > 12 ? '…' : ''}), and why none of them fits: read the contract or the examples of the closest ones first. The creator reads it.` };
  return { named, note: (n) => `${one(n, 240)}${text ? `${/[.!?]$/.test(one(n, 240)) || !one(n, 240) ? '' : '.'} Site blocks considered: ${text}`.replace(/^ /, one(n, 240) ? ' ' : '') : ''}` }; }

// how many sections a new page is likely to have, from what the creator gave: its first and second level headings (markdown or HTML), one
// for the opening; between 2 and 10, 3 when the material says nothing
export function outlineBands(text) { const t = String(text || ''); const n = (t.match(/^\s{0,3}#{1,2}\s+\S/gm) || []).length + (t.match(/<h[12]\b/gi) || []).length; return n ? Math.max(2, Math.min(10, n)) : 3; }

// the top-level <div>s of a fragment, each with its markup
export function topDivs(html) { const out = []; let depth = 0, start = -1; for (const t of html.matchAll(/<(\/?)div\b[^>]*>/gi)) { if (!t[1]) { if (!depth) start = t.index; depth += 1; } else if (depth) { depth -= 1; if (!depth) out.push(html.slice(start, t.index + t[0].length)); } } return out; }

// A new page's markup, cleaned: what a page's document never holds is taken out by name (a script, a style sheet, a frame, an object, an
// embed, a form, a template and a noscript with all they hold; a link, a meta, a base, a field and a button; handlers; an address that runs;
// style attributes), each pattern reading the text once (a run of white space from its first character, a tag up to the next angle bracket).
// A removal by a pattern can put together what it meant to take out, so what is left is mended tag by tag against the list for a document
// and then read by the reader, which has the last word (change-checks.mjs docMended, docFinding). { html, out: what the mending took out }
// or { error: what the reader still found }
function pageMarkup(html) {
  const s = cutWhole(String(html || ''), 'script|style|iframe|object|embed|form|template|noscript').replace(/<(link|meta|base|input|button)\b[^<>]*>/gi, '')
    .replace(/(?<!\s)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/\s(href|src)\s*=\s*(["'])\s*(?:javascript|data|vbscript):[^"']*\2/gi, ' $1=$2#$2').replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, '');
  const m = docMended(s); const no = docFinding(m.html, 1e6); return no ? { error: no } : m;
}
// the same as text: the cleaned markup, or nothing when the reader did not pass it (never markup that was not read)
export function cleanMarkup(html) { return pageMarkup(html).html || ''; }

// what a new page takes from the page it was started from: the look the site gives that page as a whole (its theme and template, as its
// metadata says them), so that the page saved is the page that was drawn
export function pageLookOf(raw) { const word = (v) => (typeof v === 'string' && /^[a-z0-9][a-z0-9 ,_-]{0,79}$/i.test(v.trim()) ? v.trim() : ''); return { ...(word(raw?.theme) ? { Theme: word(raw.theme) } : {}), ...(word(raw?.template) ? { Template: word(raw.template) } : {}) }; }

// { title, description, html } → { html (the DA document), title, blocks, images, sections, left } or { error }. known: the block names the page may
// use; images: the attached ones ({ n, label, url })
// fresh: the looks made in the same run ({ block, class }), which the site's pages cannot have used yet
// declared: the looks each block's contract declares ({ block: [class…] }): written, they pass the site's way of writing the block
export function pageDocOf({ title, description, html }, { known = new Set(), images = [], site = null, meta = {}, usage = null, fresh = [], declared = {} } = {}) {
  const tt = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 140); if (!tt) return { error: 'The page needs a title.' };
  const desc = String(description || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const read = pageMarkup(String(html || '').slice(0, 200000)); if (read.error) return { error: `The page cannot be kept as written (${read.error}): write it as an author would, with a page's ordinary tags only.` };
  const body = read.html.replace(/^[\s\S]*?<main[^>]*>|<\/main>[\s\S]*$/gi, '').trim();
  let sections = topDivs(body); if (!sections.length) return { error: 'The page has no sections: each section is a <div>, its blocks <div class="name"> inside it.' };
  const left = read.out.length ? [`what a page's document does not hold was left out (${read.out.slice(0, 4).join(', ')})`] : []; const used = new Set(), unknown = new Set(), att = new Set(), odd = [];
  sections = sections.map((sec) => { const inner = sec.replace(/^<div\b[^>]*>/i, '').replace(/<\/div>$/i, '');
    for (const b of topDivs(inner)) { const cls = (/^<div\s+class\s*=\s*["']([^"']+)["']/i.exec(b)?.[1] || '').toLowerCase().split(/\s+/).filter(Boolean); const name = cls[0]; if (!name) continue; if (DOC_BLOCKS.has(name)) continue;
      if (known.has(name)) { used.add(name); const why = offPattern(usage, name, cls.slice(1), { fresh, declared: declared?.[name] }); if (why && !odd.includes(why)) odd.push(why); } else unknown.add(name); }
    // images: an attached one by its number (attachment:N), never another
    const out = inner.replace(/<img\b[^>]*>/gi, (tag) => { const src = attrOf(tag, 'src'); const n = /^attachment:(\d+)$/.exec(src)?.[1];
      // a variant or a new page may show the site's own images (its media, on its own origin), written with the page's address
      // (named by the site's preview address: a page seen through a login proxy is written with the address the pipeline can read)
      if (site && !n) { let u = null; try { u = new URL(src.replace(/^\.\//, '/'), site); } catch {} const canon = previewOrigin(site);
        if (u && (u.origin === new URL(site).origin || u.origin === canon) && /^\/media_[0-9a-f]+\./.test(u.pathname)) { const alt = attrOf(tag, 'alt'); return `<img src="${esc(`${canon || u.origin}${u.pathname}${u.search}`)}" alt="${esc(alt)}">`; } }
      const im = n && images.find((x) => String(x.n) === n); if (!im) { left.push(site && images.length ? 'an image that is neither attached nor the site\'s own was left out' : site ? 'an image that is not the site\'s own was left out' : 'an image that was not attached was left out'); return ''; } att.add(im.n); const alt = attrOf(tag, 'alt'); return `<img src="attachment:${im.n}" alt="${esc(alt)}">`; });
    return `<div>${out}</div>`; });
  if (unknown.size) return { error: `The page uses blocks the site does not have: ${[...unknown].join(', ')}. Use one of the site's blocks, or make it first with make_block.` };
  if (odd.length) return { error: `Blocks written the way this site never writes them: ${odd.join(' ')}` };
  const rows = [['Title', tt], ...(desc ? [['Description', desc]] : []), ...Object.entries(meta).filter(([, v]) => v)].map(([k, v]) => `<div><div>${esc(k)}</div><div>${esc(v)}</div></div>`).join('');
  sections[sections.length - 1] = sections[sections.length - 1].replace(/<\/div>$/, `<div class="metadata">${rows}</div></div>`);
  // the document as it will be kept, drawn and saved, read once more whole: none leaves here that the reader has not passed
  const doc = `<body><header></header><main>${sections.join('')}</main><footer></footer></body>`; { const no = docFinding(doc); if (no) return { error: `The page cannot be kept as written (${no}): write it as an author would, with a page's ordinary tags only.` }; }
  return { html: doc, title: tt, description: desc, blocks: [...used], images: [...att], sections: sections.length, left: [...new Set(left)] };
}

// a document's pictures of the site in one form: the site's preview address and the picture's path (/media_<hash>.<ext>, its query kept),
// however they were written (./media_…, media_…, the copy's address); others as they are
export function sitePictures(html, site) { if (!site) return html; let so; try { so = new URL(site).origin; } catch { return html; } const canon = previewOrigin(site);
  return String(html).replace(/(<img\b[^>]*?\ssrc\s*=\s*["'])([^"']*)(["'])/gi, (all, a, src, b) => { let u = null; try { u = new URL(src.replace(/^\.\//, '/').replace(/^media_/, '/media_'), site); } catch { return all; }
    return (u.origin === so || u.origin === canon) && /^\/media_[0-9a-f]+\./.test(u.pathname) ? `${a}${canon || u.origin}${u.pathname}${u.search}${b}` : all; }); }

// the path a new page takes: under the page it was started from (from the home page, at the top), its slug from the words given
export function pagePathOf(parent, words) { const slug = String(words || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').split('-').filter(Boolean).slice(0, 6).join('-').slice(0, 60).replace(/-+$/, '') || 'new-page';
  const base = String(parent || '/').replace(/\.html$/, '').replace(/\/index$/, '').replace(/\/+$/, ''); return `${base}/${slug}`; }

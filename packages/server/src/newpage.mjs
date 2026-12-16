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

export const PAGE_PATH = /^\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// blocks every document may carry that are not the site's code
const DOC_BLOCKS = new Set(['section-metadata', 'metadata']);

// the top-level <div>s of a fragment, each with its markup
export function topDivs(html) { const out = []; let depth = 0, start = -1; for (const t of html.matchAll(/<(\/?)div\b[^>]*>/gi)) { if (!t[1]) { if (!depth) start = t.index; depth += 1; } else if (depth) { depth -= 1; if (!depth) out.push(html.slice(start, t.index + t[0].length)); } } return out; }

export function cleanMarkup(html) {
  return String(html || '').replace(/<(script|style|iframe|object|embed|form|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<(link|meta|base|input|button)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/\s(href|src)\s*=\s*(["'])\s*(?:javascript|data|vbscript):[^"']*\2/gi, ' $1=$2#$2').replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, '');
}

// { title, description, html } → { html (the DA document), title, blocks, images, sections, left } or { error }. known: the block names the page may
// use; images: the attached ones ({ n, label, url })
// fresh: the looks made in the same run ({ block, class }), which the site's pages cannot have used yet
export function pageDocOf({ title, description, html }, { known = new Set(), images = [], site = null, meta = {}, usage = null, fresh = [] } = {}) {
  const tt = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 140); if (!tt) return { error: 'The page needs a title.' };
  const desc = String(description || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const body = cleanMarkup(String(html || '').slice(0, 200000)).replace(/^[\s\S]*?<main[^>]*>|<\/main>[\s\S]*$/gi, '').trim();
  let sections = topDivs(body); if (!sections.length) return { error: 'The page has no sections: each section is a <div>, its blocks <div class="name"> inside it.' };
  const left = []; const used = new Set(), unknown = new Set(), att = new Set(), odd = [];
  sections = sections.map((sec) => { const inner = sec.replace(/^<div\b[^>]*>/i, '').replace(/<\/div>$/i, '');
    for (const b of topDivs(inner)) { const cls = (/^<div\s+class\s*=\s*["']([^"']+)["']/i.exec(b)?.[1] || '').toLowerCase().split(/\s+/).filter(Boolean); const name = cls[0]; if (!name) continue; if (DOC_BLOCKS.has(name)) continue;
      if (known.has(name)) { used.add(name); const why = offPattern(usage, name, cls.slice(1), { fresh }); if (why && !odd.includes(why)) odd.push(why); } else unknown.add(name); }
    // images: an attached one by its number (attachment:N), never another
    const out = inner.replace(/<img\b[^>]*>/gi, (tag) => { const src = /\ssrc\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] || ''; const n = /^attachment:(\d+)$/.exec(src)?.[1];
      // a variant may show the site's own images (its media, on its own origin), written with the page's address
      // (named by the site's preview address: a page seen through a login proxy is written with the address the pipeline can read)
      if (site && !n) { let u = null; try { u = new URL(src.replace(/^\.\//, '/'), site); } catch {} const canon = previewOrigin(site);
        if (u && (u.origin === new URL(site).origin || u.origin === canon) && /^\/media_[0-9a-f]+\./.test(u.pathname)) { const alt = /\salt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] || ''; return `<img src="${esc(`${canon || u.origin}${u.pathname}${u.search}`)}" alt="${esc(alt)}">`; } }
      const im = n && images.find((x) => String(x.n) === n); if (!im) { left.push(site ? 'an image that is not the site\'s own was left out' : 'an image that was not attached was left out'); return ''; } att.add(im.n); const alt = /\salt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] || ''; return `<img src="attachment:${im.n}" alt="${esc(alt)}">`; });
    return `<div>${out}</div>`; });
  if (unknown.size) return { error: `The page uses blocks the site does not have: ${[...unknown].join(', ')}. Use one of the site's blocks, or make it first with make_block.` };
  if (odd.length) return { error: `Blocks written the way this site never writes them: ${odd.join(' ')}` };
  const rows = [['Title', tt], ...(desc ? [['Description', desc]] : []), ...Object.entries(meta).filter(([, v]) => v)].map(([k, v]) => `<div><div>${esc(k)}</div><div>${esc(v)}</div></div>`).join('');
  sections[sections.length - 1] = sections[sections.length - 1].replace(/<\/div>$/, `<div class="metadata">${rows}</div></div>`);
  return { html: `<body><header></header><main>${sections.join('')}</main><footer></footer></body>`, title: tt, description: desc, blocks: [...used], images: [...att], sections: sections.length, left: [...new Set(left)] };
}

// a document's pictures of the site in one form: the site's preview address and the picture's path (/media_<hash>.<ext>, its query kept),
// however they were written (./media_…, media_…, the copy's address); others as they are
export function sitePictures(html, site) { if (!site) return html; let so; try { so = new URL(site).origin; } catch { return html; } const canon = previewOrigin(site);
  return String(html).replace(/(<img\b[^>]*?\ssrc\s*=\s*["'])([^"']*)(["'])/gi, (all, a, src, b) => { let u = null; try { u = new URL(src.replace(/^\.\//, '/').replace(/^media_/, '/media_'), site); } catch { return all; }
    return (u.origin === so || u.origin === canon) && /^\/media_[0-9a-f]+\./.test(u.pathname) ? `${a}${canon || u.origin}${u.pathname}${u.search}${b}` : all; }); }

// the path a new page takes: under the page it was started from (from the home page, at the top), its slug from the words given
export function pagePathOf(parent, words) { const slug = String(words || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').split('-').filter(Boolean).slice(0, 6).join('-').slice(0, 60).replace(/-+$/, '') || 'new-page';
  const base = String(parent || '/').replace(/\.html$/, '').replace(/\/index$/, '').replace(/\/+$/, ''); return `${base}/${slug}`; }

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
// A variant of a page, made from the page itself: its sections, numbered, kept whole, in the order the intent needs; sections copied whole
// from the site's other pages; inside a section, exact words replaced (a heading, a line, a button, a link, a picture) and a block's items
// swapped for items of the same shape. The page then only changes in ways the site already draws: nothing is dropped by accident, no block is
// written in a way the site never writes it. The server builds the document from the plan and checks every step. Where the intent shows
// (a variant's signature moments), new design made in the same run: a new look of one of the section's blocks (its class added to it), or a
// block made in the run as a section of its own.
import { topDivs } from './newpage.mjs';

const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)?.[1] ?? '';

// a page's authored markup (.plain.html), its pictures as plain images (./media_….ext, with their size) and without heading ids
export function simplify(html) {
  return String(html || '').replace(/<picture>[\s\S]*?(<img\b[^>]*>)[\s\S]*?<\/picture>/gi, (_m, img) => {
    const src = attr(img, 'src').split('?')[0]; const alt = attr(img, 'alt'); const w = attr(img, 'width'); const h = attr(img, 'height');
    return `<img src="${src}" alt="${alt}"${w && h ? ` width="${w}" height="${h}"` : ''}>`; })
    .replace(/(<h[1-6])\s+id="[^"]*"/gi, '$1').replace(/&#x26;/g, '&amp;').replace(/\n\s*/g, '\n').trim();
}

// the sections of a page's authored markup: each its inner markup, with the section's style (folded into the section's attributes by the
// authored view) written back as the section-metadata block its document has
export function sectionsOf(plain) {
  return topDivs(simplify(plain)).map((sec) => { const open = /^<div\b[^>]*>/i.exec(sec)[0]; let inner = sec.slice(open.length, -'</div>'.length).trim();
    const style = attr(open, 'class').split(/\s+/).filter(Boolean); const id = attr(open, 'id');
    const data = [...open.matchAll(/\sdata-([a-z0-9-]+)\s*=\s*"([^"]*)"/gi)].map((m) => [m[1], m[2]]);
    const rows = [...(style.length ? [['Style', style.join(', ')]] : []), ...(id ? [['id', id]] : []), ...data];
    if (rows.length) inner += `\n<div class="section-metadata">${rows.map(([k, v]) => `<div><div>${k}</div><div>${v}</div></div>`).join('')}</div>`;
    return inner; });
}

const plainText = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// a section's blocks, each its class list
export const blocksOfSection = (inner) => topDivs(inner).map((b) => attr(/^<div\b[^>]*>/i.exec(b)[0], 'class')).filter(Boolean);

// the sections as the agent reads them: numbered, what is in each, then its markup
export function sectionsText(sections, { max = 5000 } = {}) {
  return sections.map((s, i) => { const blocks = blocksOfSection(s).filter((c) => !/^(section-metadata|metadata)\b/.test(c));
    const heads = [...s.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi)].map((m) => plainText(m[1])).filter(Boolean).slice(0, 4);
    const body = s.length > max ? `${s.slice(0, max)}… (shortened)` : s;
    return `Section ${i}: ${blocks.length ? blocks.join(' + ') : 'default content'}${heads.length ? ` — ${heads.map((h) => `"${h}"`).join(', ')}` : ''}\n${body}`; }).join('\n\n');
}

// the words to find, as they may be written in the markup (an ampersand escaped, a straight or curly apostrophe)
const spellings = (s) => [...new Set([s, s.replace(/&(?!amp;)/g, '&amp;'), s.replace(/'/g, '’'), s.replace(/’/g, "'"), s.replace(/&(?!amp;)/g, '&amp;').replace(/'/g, '’')])];
const count = (hay, needle) => { let n = 0; for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) n += 1; return n; };

// one block of a section by its name or its classes ("cards" or "cards hub"): its markup's place in the section
function blockAt(inner, which) { const want = String(which || '').trim().toLowerCase().split(/\s+/).filter(Boolean); let at = 0;
  for (const b of topDivs(inner)) { const start = inner.indexOf(b, at); at = start + b.length; const cls = attr(/^<div\b[^>]*>/i.exec(b)[0], 'class').toLowerCase().split(/\s+/);
    if (want.length && want.every((w) => cls.includes(w)) && cls[0] === want[0]) return { start, html: b }; }
  return null; }
const rowShape = (row) => { const cells = topDivs(row.replace(/^<div\b[^>]*>/i, '').replace(/<\/div>$/i, '')); return { cells: cells.length, picture: /<img\b/i.test(row) }; };

// one section of the plan, built: { html } or { error }
// the links a section's new words or items add (not already in the section)
export const hrefsOf = (h) => [...String(h || '').matchAll(/\shref\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1].trim()).filter(Boolean);
export const LINK_RULE = 'Link only where the page or the site already does: the page\'s own links, the site\'s pages, what find_content gave.';
async function sectionOf(entry, i, { original, read, made, looks, used, linkOk }) {
  const where = `Section ${i} of the plan`; let html;
  if (Number.isInteger(entry.from)) { if (entry.from < 0 || entry.from >= original.length) return { error: `${where}: the page has no section ${entry.from} (0 to ${original.length - 1}).` };
    if (used.has(`:${entry.from}`)) return { error: `${where}: section ${entry.from} is in the plan twice.` }; used.add(`:${entry.from}`); html = original[entry.from]; }
  else if (typeof entry.page === 'string' && Number.isInteger(entry.section)) { const secs = await read(entry.page); if (!secs) return { error: `${where}: nothing could be read at ${entry.page}.` };
    if (entry.section < 0 || entry.section >= secs.length) return { error: `${where}: ${entry.page} has no section ${entry.section} (0 to ${secs.length - 1}).` };
    const k = `${entry.page}:${entry.section}`; if (used.has(k)) return { error: `${where}: ${entry.page} section ${entry.section} is in the plan twice.` }; used.add(k); html = secs[entry.section]; }
  else if (typeof entry.html === 'string') { // a section of a block made in this run (make_block), with default content around it at most
    const blocks = blocksOfSection(entry.html).map((c) => c.split(/\s+/)[0]).filter((n) => n !== 'section-metadata');
    if (!blocks.length || blocks.some((n) => !made.includes(n))) return { error: `${where}: a new section holds a block made in this run (${made.join(', ') || 'none yet'}). Every other section is the page's own (from) or copied whole from another of the site's pages (page, section).` };
    html = entry.html.trim(); }
  else return { error: `${where}: each section is {"from": n} (the page's own), {"page": "/path", "section": n} (another page's, whole) or {"html": "…"} (a block made in this run).` };
  // a new look made in this run (make_look), on one of the section's blocks: its class added to that block
  const looked = [];
  for (const lk of [].concat(entry.look || [], entry.looks || [])) { const block = String(lk?.block || '').trim().toLowerCase(), cls = String(lk?.class || '').trim().toLowerCase();
    if (!looks.some((x) => x.block === block && x.class === cls)) return { error: `${where}: "${cls || '?'}" is no look of ${block || '?'} made in this run (${looks.map((x) => `${x.block} ${x.class}`).join(', ') || 'none yet'}): make it first with make_look.` };
    const b = blockAt(html, block); if (!b) return { error: `${where}: no block "${block}" in it for the look ${cls} (it has ${blocksOfSection(html).join(', ') || 'none'}).` };
    const open = /^<div\b[^>]*>/i.exec(b.html)[0]; const have = attr(open, 'class').split(/\s+/).filter(Boolean); if (have.includes(cls)) continue;
    html = `${html.slice(0, b.start)}${open.replace(/\sclass\s*=\s*"[^"]*"/i, ` class="${[...have, cls].join(' ')}"`)}${html.slice(b.start + open.length)}`; looked.push({ block, class: cls }); }
  const before = blocksOfSection(html).join('|');
  // a block's items swapped for items of the same shape (the site's own content)
  for (const r of [].concat(entry.rows || [])) { const b = blockAt(html, r.block); if (!b) return { error: `${where}: no block "${r.block}" in it (it has ${blocksOfSection(html).join(', ') || 'none'}).` };
    const open = /^<div\b[^>]*>/i.exec(b.html)[0]; const rows = topDivs(b.html.slice(open.length, -'</div>'.length)); const first = Number(r.first), last = Number(r.last ?? r.first);
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < first || last >= rows.length) return { error: `${where}: "${r.block}" has rows 0 to ${rows.length - 1}; first and last name the rows replaced.` };
    if (linkOk) { const had = new Set(hrefsOf(b.html)); const bad = hrefsOf(r.html).find((h) => !had.has(h) && !linkOk(h)); if (bad) return { error: `${where}: a link the site does not have: ${bad}. ${LINK_RULE}` }; }
    const fresh = topDivs(String(r.html || '')); if (!fresh.length) return { error: `${where}: the new rows of "${r.block}" are each <div><div>…</div></div>, as the block's rows are.` };
    const shapes = rows.slice(first, last + 1).map(rowShape); const cells = new Set(shapes.map((s) => s.cells)); const pictured = shapes.every((s) => s.picture);
    for (const [k, row] of fresh.entries()) { const s = rowShape(row); if (!cells.has(s.cells)) return { error: `${where}: new row ${k} of "${r.block}" has ${s.cells} cell(s); the rows it replaces have ${[...cells].join(' or ')}.` };
      if (pictured && !s.picture) return { error: `${where}: new row ${k} of "${r.block}" has no picture; every row it replaces has one (a picture of the site's own, from find_content).` };
      if (/<div\s+class\s*=/i.test(row)) return { error: `${where}: a row of "${r.block}" holds no block of its own (plain <div>s, as its rows are).` }; }
    const body = [...rows.slice(0, first), ...fresh, ...rows.slice(last + 1)].join('\n'); html = `${html.slice(0, b.start)}${open}\n${body}\n</div>${html.slice(b.start + b.html.length)}`; }
  // exact words replaced: a heading, a line, a button's label or link, a picture for another of the site's own
  for (const e of [].concat(entry.edits || [])) { const find = String(e?.find ?? ''); const rep = String(e?.replace ?? '');
    if (!find.trim()) return { error: `${where}: an edit needs the exact words (or markup) to find.` };
    if (/<\/?(div|main|section|body)\b/i.test(rep)) return { error: `${where}: an edit changes words, links and pictures, never a section's or a block's structure (no <div> in it).` };
    const hit = spellings(find).find((s) => html.includes(s)); if (!hit) return { error: `${where}: "${find.slice(0, 80)}" is not in it, written exactly so (copy it from the section's markup).` };
    if (linkOk) { const had = new Set(hrefsOf(hit)); const bad = hrefsOf(rep).find((h) => !had.has(h) && !linkOk(h)); if (bad) return { error: `${where}: a link the site does not have: ${bad}. ${LINK_RULE}` }; }
    const n = count(html, hit); if (n > 1) return { error: `${where}: "${find.slice(0, 80)}" is in it ${n} times; give more of the words around it.` };
    html = html.replace(hit, () => rep); }
  if (blocksOfSection(html).join('|') !== before) return { error: `${where}: its blocks changed (${before.replace(/\|/g, ', ')}). Edits change words, links and pictures; a block's items change with rows.` };
  return { html, looked };
}

// The targets inside a page: an id in its markup, a section's own (its section-metadata), a heading's (the site makes it from its words)
const headingId = (h) => plainText(h).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
const idsIn = (html) => { const h = String(html || ''); return new Set([...[...h.matchAll(/\sid\s*=\s*"([^"]+)"/gi)].map((m) => m[1]), ...[...h.matchAll(/<div>\s*id\s*<\/div>\s*<div>([^<]+)<\/div>/gi)].map((m) => m[1].trim()),
  ...[...h.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map((m) => headingId(m[1]))]); };
const target = (href) => { try { return decodeURIComponent(href.slice(1)); } catch { return href.slice(1); } };
// A menu that links to the page's own parts ("#…"), where some of those parts are not in it any more: their items go with them. secs: its
// sections; before: the page they were made from. Returns { secs, touched: [index], out: [the items' words], left: [{ href, label }] }, left:
// a dead link that is no item of its own (in a sentence, a button, or a whole menu), for who writes the page to put right
export function menusOf(secs, before) { const had = idsIn([].concat(before).join('\n')); const has = idsIn(secs.join('\n')); const dead = (href) => /^#./.test(href) && had.has(target(href)) && !has.has(target(href)); const touched = [], out = [], left = [];
  const next = secs.map((sec, i) => { let s = sec;
    if (hrefsOf(s).some(dead)) s = s.replace(/<(ul|ol)\b[^>]*>(?:(?!<\/?(?:ul|ol)\b)[\s\S])*<\/\1>/gi, (list) => { const gone = [];
      const cut = list.replace(/\s*<li\b[^>]*>\s*(?:<p>\s*)?(?:<(strong|em)>\s*)?<a\b[^>]*\shref\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>\s*(?:<\/\1>\s*)?(?:<\/p>\s*)?<\/li>/gi, (all, _t, href, words) => { if (!dead(href)) return all; gone.push(plainText(words)); return ''; });
      if (!gone.length || !/<li\b/i.test(cut)) return list; out.push(...gone); return cut; });
    if (s !== sec) touched.push(i);
    for (const m of s.matchAll(/<a\b[^>]*\shref\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) if (dead(m[1])) left.push({ href: m[1], label: plainText(m[2]).slice(0, 60) });
    return s; });
  return { secs: next, touched, out, left }; }

// the plan (JSON: an array of sections, or { sections }) → { html: the page's sections, each a <div>, sections, kept, copied } or { error }.
// original: the page's sections (sectionsOf); read(path): another page's sections, or null; made: the blocks made in this run; looks: the
// looks made in this run ({ block, class })
// linkOk(href): may a new word or item link there (the site has it); without it, links are not checked
export async function composeVariant(plan, { original = [], read = async () => null, made = [], looks = [], linkOk = null } = {}) {
  let p = plan; if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return { error: 'The sections are JSON: an array, one entry per section of the variant, in order.' }; } }
  const list = Array.isArray(p) ? p : p?.sections; if (!Array.isArray(list) || !list.length) return { error: 'The variant has no sections: list them in order, the page\'s own by number ({"from": n}).' };
  if (list.length > 30) return { error: 'At most 30 sections.' };
  const used = new Set(); const out = []; const looked = [];
  for (const [i, entry] of list.entries()) { const s = await sectionOf(entry || {}, i, { original, read, made, looks, used, linkOk }); if (s.error) return s; out.push(`<div>\n${s.html}\n</div>`); looked.push(...s.looked.map((x) => ({ ...x, section: i }))); }
  // (the page's menu goes with its parts: an item whose part is cut goes too; another link to it is the agent's to put right)
  const menu = menusOf(out, original); if (menu.left.length) return { error: `The variant links to parts of the page it leaves out: ${menu.left.slice(0, 8).map((x) => `"${x.label}" (${x.href})`).join(', ')}. Keep the part, or change or take out the link (edits).` };
  const kept = list.filter((e) => Number.isInteger(e?.from)).map((e) => e.from); const cut = original.map((_, k) => k).filter((k) => !kept.includes(k));
  // each section's source on the page (its index), or null for a section made new or copied from another page: the gate compares like with like
  const from = list.map((e) => (Number.isInteger(e?.from) ? e.from : null));
  // each section changed or not, for the board's change marks: one with no source, or with words, items or a look of its own, is changed
  const changed = list.map((e) => !Number.isInteger(e?.from) || [].concat(e?.edits || [], e?.rows || [], e?.look || [], e?.looks || []).length > 0); for (const i of menu.touched) changed[i] = true;
  return { html: menu.secs.join('\n'), unlinked: menu.out, sections: out.length, kept, cut, from, changed, copied: list.filter((e) => typeof e?.page === 'string').map((e) => `${e.page} ${e.section}`),
    looked, newBlocks: [...new Set(list.filter((e) => typeof e?.html === 'string').flatMap((e) => blocksOfSection(e.html).map((c) => c.split(/\s+/)[0])).filter((n) => made.includes(n)))] };
}

// A draft taken back to what holds, where what it drew is still broken after its review (the canvas's gate): a look of a block removed (the
// block as the site draws it), a block made in the run removed with its section, a section given back as the original page has it (a section
// copied from another page, or a made block's, removed). html: the variant's document; plan: its plan (make_variant's sections); original:
// the page's own sections. The page's metadata, kept in its last section, stays. { html, looks, blocks, done: [what was taken back] }
// a section in a few words, as a person knows it: its first heading, else its first words, else its block
export function sectionName(html, n = 0) { const words = (x) => String(x || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim(); const cut = (x) => (x.length > 60 ? `${x.slice(0, 60).replace(/\s+\S*$/, '')}…` : x);
  const h = words(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(html || '')?.[1]); if (h) return cut(h); const t = words(String(html || '').replace(/<div class="section-metadata[\s\S]*$/, '')); if (t) return cut(t); const b = blocksOfSection(html || '')[0]; return b ? b.split(/\s+/)[0].replace(/-/g, ' ') : `part ${n + 1}`; }
// where the site links: the page's own links, its pages and the items they list (the site's record, usage.mjs), keyed by path on the
// site's own addresses (its preview, live and the copy's), the whole address elsewhere; an anchor on the page always
export function siteLinks(site, { original = [], content = [] } = {}) { let base; try { base = new URL(site); } catch { return () => true; } const e = /^([a-z0-9-]+)--([a-z0-9-]+)--([a-z0-9-]+)\./.exec(base.hostname);
  const own = (u) => u.origin === base.origin || (e && new RegExp(`^[a-z0-9-]+--${e[2]}--${e[3]}\\.`).test(u.hostname));
  const key = (h) => { let u; try { u = new URL(h, base); } catch { return null; } return own(u) ? u.pathname.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1') : `${u.origin}${u.pathname}`; };
  const known = new Set(); const add = (h) => { const k = h && key(h); if (k) known.add(k); };
  for (const sec of original) for (const h of hrefsOf(sec)) add(h); for (const c of content || []) { add(c.path); for (const it of c.items || []) add(it.href); }
  return (h) => /^#/.test(h) || known.has(key(h)); }

// which of a document's sections are drawn: a section with nothing in it is dropped when the page is written and published, so a saved
// variant draws fewer sections than its plan has; this lists, in order, the plan's index of each section the page will draw
export function drawnOf(html) { const m = /<main>([\s\S]*)<\/main>/i.exec(String(html || '')); if (!m) return null;
  return topDivs(m[1]).map((sec, i) => [sec.replace(/^<div\b[^>]*>|<\/div>$/gi, '').replace(/<\/?(div|p)>|<br\s*\/?>|&nbsp;|\s+/gi, ''), i]).filter(([inner]) => inner.length).map(([, i]) => i); }

export function revertVariant(html, { looks = [], blocks = [], sections = [], plan = [], original = [], from = null, changed = null } = {}) {
  const m = /<main>([\s\S]*)<\/main>/i.exec(String(html || '')); if (!m) return { html, done: [] }; const done = [];
  let secs = topDivs(m[1]); const metaOf = (sec) => /<div class="metadata">[\s\S]*$/.exec(sec.replace(/<\/div>\s*$/, ''))?.[0] || '';
  const meta = metaOf(secs.at(-1) || ''); if (meta) secs[secs.length - 1] = secs.at(-1).replace(meta, '');
  let steps = []; try { steps = typeof plan === 'string' ? JSON.parse(plan) : plan; } catch {} if (!Array.isArray(steps)) steps = [];
  const drop = new Set();
  // a section's source: the variant's from (kept as sections are taken back), else its plan's step (older variants)
  const src = (i) => (Array.isArray(from) ? { ...(steps[i] || {}), from: from[i] } : steps[i] || {});
  for (const i of new Set(sections)) { if (!Number.isInteger(i) || i < 0 || i >= secs.length) continue; const st = src(i);
    if (Number.isInteger(st.from) && typeof original[st.from] === 'string') { secs[i] = `<div>${original[st.from]}</div>`; done.push(`section ${i + 1} given back as the page has it`); if (Array.isArray(changed)) changed[i] = false; }
    else { drop.add(i); done.push(`section ${i + 1} (${st.page ? `copied from ${st.page}` : 'a new block'}) removed`); } }
  for (const name of new Set(blocks)) secs.forEach((sec, i) => { if (new RegExp(`<div class="${name}(\\s[^"]*)?"`).test(sec)) { drop.add(i); done.push(`the new block ${name} removed`); } });
  for (const { block, class: cls } of looks) { let hit = false;
    secs = secs.map((sec) => sec.replace(new RegExp(`<div class="${block}((?:\\s[a-z0-9-]+)*)"`, 'g'), (all, rest) => { const keep = rest.split(/\s+/).filter((c) => c && c !== cls); if (keep.length === rest.split(/\s+/).filter(Boolean).length) return all; hit = true; return `<div class="${[block, ...keep].join(' ')}"`; }));
    if (hit) done.push(`the ${cls} look of ${block} removed`); }
  const left = Array.isArray(from) ? from.filter((_, i) => !drop.has(i)) : null; const still = Array.isArray(changed) ? changed.filter((_, i) => !drop.has(i)) : null;
  secs = secs.filter((_, i) => !drop.has(i)); if (meta && secs.length) secs[secs.length - 1] = secs.at(-1).replace(/<\/div>\s*$/, `${meta}</div>`);
  if (drop.size) { const menu = menusOf(secs, m[1]); secs = menu.secs; if (menu.out.length) done.push(`its menu without ${menu.out.map((x) => `"${x}"`).join(', ')}`); }
  const gone = new Set(looks.map((l) => `${l.block} ${l.class}`));
  return { html: String(html).replace(m[0], `<main>${secs.join('')}</main>`), gone, blocks: [...new Set(blocks)], done, from: left, changed: still }; }

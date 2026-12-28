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
// A page migrated to the draft design system (docs/REDESIGN.md, "A page migrated"): any page the creator opens, and each page type's example,
// its document rewritten for the draft (blocks replaced or renamed, the looks and section styles it must name, content recomposed where the
// system needs it), drawn as a draft with the draft's code, checked like any draft. The site's documents are never written: a migrated page
// is kept with the draft (draft.mjs's store), until the creator approves it (an example of its page type, pushed with the design branch).
//   the rewrite   one model call (task stardust.migrate) reads the draft (its DESIGN.md, its blocks' contracts) and the page's document as
//                 authored, and answers the document rewritten, and what it changed
//   the checks    in code: the document's shape (a page Stardust writes: site-write.mjs docOk), the blocks it names are the system's or the
//                 site's, the page's words kept (every sentence of the original still there; new words only where the system needs them)
// Plain JavaScript.
import { parsePack } from './design-pack.mjs';
import { docOk } from './site-write.mjs';
import { docMended, docFinding } from './change-checks.mjs';
import { stable } from './cache.mjs';

const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const PAGE_PATH = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;

export const MIGRATE_SYSTEM = `You are Stardust, a design agent, migrating one page of a website to a redesigned design system (a draft). The page's document is written in the site's authoring format (Edge Delivery Services): sections are <div>s inside <main>; a block is a <div class="block-name look-class"> whose rows are <div>s of cells; section styles go in a "section-metadata" block (a "Style" row). Rewrite the page's document so that it uses the draft design system:
- Use the blocks the draft's contracts describe. Replace a block of the page by the system's block that carries the same content when the system has no such block, or renames it; keep a block the system still has.
- Name the looks (block classes) and section styles the system says the page must name for its design.
- Recompose content only where the system needs it (a block that takes its content in another shape): move whole sentences, links, pictures and headings; never rewrite, shorten, add or drop the page's words, links or pictures.
- Keep the document's shape: answer the whole <body><header></header><main>…</main><footer></footer></body>, nothing else inside it but the page's sections.

Answer with:
<page>the whole rewritten document</page>
<note>one line per thing you changed: what and why (e.g. "cards → teaser-grid: the system's grid for linked cards")</note>`;

// what the model reads: the draft (its DESIGN.md, its blocks' contracts) and the page's document, and the site's blocks (their names)
// What the model is given: the draft system (its name and version, DESIGN.md, its blocks' contracts), then the page (the site's blocks, the
// page as authored)
export function migrateParts({ draft, html, path, siteBlocks = [] }) {
  const pack = parsePack(new Map(Object.entries(draft.files || {})), '');
  const comps = Object.entries(pack.components).slice(0, 80).map(([n, c]) => `${n}: ${line(c.contract?.title, 80)}${c.contract?.description ? ` · ${line(c.contract.description, 200)}` : ''}${Array.isArray(c.contract?.looks) && c.contract.looks.length ? ` · looks: ${c.contract.looks.map((l) => l?.class || l?.name || l).filter((x) => typeof x === 'string').join(', ')}` : ''}`).join('\n');
  return { system: [`The draft design system "${draft.name}", version ${draft.version}.`, `DESIGN.md:\n${String(draft.files?.['DESIGN.md'] || '(none)').slice(0, 14000)}`, `Its blocks (contracts):\n${comps || '(none)'}`].join('\n\n'),
    page: [siteBlocks.length ? `The site's blocks today: ${siteBlocks.slice(0, 80).join(', ')}` : '', `The page ${path}, as authored:\n${String(html).slice(0, 60000)}`].filter(Boolean).join('\n\n') };
}
// the brief as one text
export const migrateBrief = (o) => { const p = migrateParts(o); return `${p.system}\n\n${p.page}`; };
// and as the request's message: the draft system first, marked (the same for every page migrated to that version of the draft: read from
// cache from the second page on, with the instructions before it), then the page (cache.mjs)
export const migrateContent = (o) => { const p = migrateParts(o); return [stable(p.system), { type: 'text', text: p.page }]; };
// the model's answer: { html, notes } (html: the body as docOk wants it, else whatever was answered), else { error }. The page is mended tag
// by tag against the list for a document and then read (change-checks.mjs docMended, docFinding) before it is answered: what a page's
// document does not hold is taken out and said in a note, and a page the reader still does not pass is not answered at all
// (the answer's parts are found by reading it once: an opening mark, then the first closing mark after it, or the last; an opening mark
// with no end after it ends the search, since none later has one either)
const markAt = (t, re, from, last = false) => { const r = new RegExp(re.source, 'gi'); r.lastIndex = from; let hit = null; for (let m; (m = r.exec(t));) { hit = m; if (!last) break; } return hit; };
const spanOf = (t, open, close, { last = false, from = 0 } = {}) => { const a = markAt(t, open, from); const b = a && markAt(t, close, a.index + a[0].length, last); return b ? { inner: t.slice(a.index + a[0].length, b.index), whole: t.slice(a.index, b.index + b[0].length), end: b.index + b[0].length } : null; };
export function migrationOf(text) { const t = String(text || ''); const m = spanOf(t, /<page>/, /<\/page>/); if (!m) return { error: 'Stardust answered without a page.' };
  let html = m.inner.trim().replace(/^```(html)?\s*|```$/g, '').trim(); const body = spanOf(html, /<body[^<>]*>/, /<\/body>/, { last: true })?.whole; if (body) html = body.replace(/^<body[^>]*>/i, '<body>');
  if (!/^<body>/i.test(html)) { const main = spanOf(html, /<main[^<>]*>/, /<\/main>/, { last: true })?.whole; html = `<body><header></header>${main ? main.replace(/^<main[^>]*>/i, '<main>') : `<main>${html}</main>`}<footer></footer></body>`; }
  html = html.replace(/<header>[\s\S]*?<\/header>/i, '<header></header>').replace(/<footer>[\s\S]*?<\/footer>/i, '<footer></footer>');
  const read = docMended(html); { const no = docFinding(read.html); if (no) return { error: `Stardust answered with a page that cannot be kept (${no}).` }; }
  const said = []; for (let at = 0, n; (n = spanOf(t, /<note>/, /<\/note>/, { from: at })); at = n.end) said.push(n.inner);
  const notes = said.flatMap((x) => x.split('\n')).map((x) => line(x.replace(/^[-*•]\s*/, ''), 200)).filter(Boolean).slice(0, 20);
  if (read.out.length) notes.push(line(`left out, as a page's document does not hold it: ${read.out.slice(0, 4).join(', ')}`, 200));
  return { html: read.html, notes }; }

// the blocks a document names (the first class of each block's div, at section level)
export const blocksOf = (html) => [...new Set([...String(html || '').matchAll(/<div class="([a-z0-9][a-z0-9-]*)(?:\s[^"]*)?"\s*>/gi)].map((m) => m[1].toLowerCase()).filter((b) => !/^(section-metadata|metadata)$/.test(b)))];
// a document's words, one by one (no tags, no entities)
const wordsOf = (html) => String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
// a document's sentences (runs of text between tags, of five words or more)
const sentencesOf = (html) => String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').split(/<[^>]+>/).map((x) => x.replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase()).filter((x) => x.split(' ').length >= 5);

// The checks of a migrated document, in code: what to look at, each a line (empty: it passes)
export function migrationChecks({ original, html, systemBlocks = [], siteBlocks = [] }) {
  const out = []; if (!docOk(html)) out.push('it is not a page Stardust can write (its shape, or something in it that runs)');
  const known = new Set([...systemBlocks, ...siteBlocks]); const unknown = blocksOf(html).filter((b) => !known.has(b)); if (unknown.length) out.push(`it names blocks neither the system nor the site has: ${unknown.slice(0, 6).join(', ')}`);
  const after = wordsOf(html).join(' '); const norm = (x) => (x.match(/[\p{L}\p{N}]+/gu) || []).join(' '); const lost = sentencesOf(original).filter((x) => norm(x) && !after.includes(norm(x)));
  if (lost.length) out.push(`${lost.length} of the page's sentences are not there any more, e.g. "${line(lost[0], 80)}"`);
  const had = new Set(wordsOf(original)); const fresh = wordsOf(html).filter((w) => !had.has(w)); const total = Math.max(1, wordsOf(html).length);
  if (fresh.length / total > 0.1) out.push(`${Math.round((100 * fresh.length) / total)}% of its words are new (the page's own words are kept)`);
  const pics = (h) => (String(h).match(/<img\b/gi) || []).length; if (pics(html) < pics(original)) out.push(`${pics(original) - pics(html)} of the page's pictures are not there any more`);
  const links = (h) => new Set([...String(h).matchAll(/href="([^"]+)"/gi)].map((m) => m[1])); const lostLinks = [...links(original)].filter((x) => !links(html).has(x)); if (lostLinks.length) out.push(`${lostLinks.length} of the page's links are not there any more`);
  return out;
}
// one migrated page as kept: { path, version (the draft's it was made for), at, by, status: draft | approved, html, notes, checks (in code),
// drawn (what the board measured where it is drawn: findings), type (its page type, when it is one's example) }
export const migrationMeta = (m) => ({ path: m.path, version: m.version, at: m.at, by: m.by, status: m.status, notes: m.notes, checks: m.checks, drawn: m.drawn || [], ...(m.type ? { type: m.type } : {}) });

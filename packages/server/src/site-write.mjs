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
// Writing a page and its code to the site, as both paths do it (docs/WRITES.md): the extension's background with the person's own tokens,
// and the server where there is no extension, or the extension has no token. DA keeps the documents (previewed, never published); a branch
// of the site's repository keeps the new code (its new blocks and looks), with a pull request for the site's code owner when it is a set's.
// Plain JavaScript: every request goes through a function the caller hands in (gh, sync), so this module never holds a token. The code a write
// takes from a client is checked here too (change-checks.mjs codeFindings): whoever writes, nothing is written that would run unchecked.
import { codeFindings, cssRuns, docFinding } from './change-checks.mjs';
import { moduleFindings, directionAsBlock } from './block.mjs';
import { plainLine } from './text.mjs';

export const DA = 'https://admin.da.live'; export const HLX = 'https://admin.hlx.page'; export const GH = 'https://api.github.com';
// the only hosts the person's Adobe token is sent to (DA's and the admin service's), and the one their GitHub token is sent to
export const ADOBE_HOSTS = Object.freeze(['admin.da.live', 'admin.hlx.page']); export const GITHUB_HOST = 'api.github.com';
export const LABEL = 'Stardust Live';
// a page's path in DA: lowercase words joined by hyphens, under the site's folder
export const PAGE_PATH = /^\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
export const pathOk = (p) => typeof p === 'string' && PAGE_PATH.test(p) && p.length <= 200;
// a document Stardust made: the page's main between an empty header and footer, read tag by tag and attribute by attribute against the list
// for a document (change-checks.mjs docFinding): no script, no handler, nothing else that runs or loads by itself, however it is spelled
export const docOk = (html) => typeof html === 'string' && html.length <= 400000 && /^<body><header><\/header><main>[\s\S]*<\/main><footer><\/footer><\/body>$/.test(html) && !docFinding(html);

const BLOCK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/; const LOOK = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// the slug names the branch; the branch host's first label (<branch>--<site>--<org>) is a DNS label, 63 characters at most
export const slugify = (s, max = 40) => { let v = String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); if (v.length > max) v = v.slice(0, max).replace(/-[^-]*$/, '') || v.slice(0, max); return v.replace(/-+$/, '') || 'version'; };
// a branch of Stardust's: sl-<slug>, sized so the branch host stays a DNS label; a numbered name leaves room for its suffix
export function branchOf(site, name, number = null) { const suffix = number == null ? '' : `-${number}`; const max = Math.min(40, 63 - 3 - 4 - site.site.length - site.org.length - suffix.length);
  const stem = slugify(name, max); if (number != null && (max < 1 || stem.length > max)) return null; const slug = `${stem}${suffix}`; return { slug, branch: `sl-${slug}` }; }
// the name a direction's branch is made from (FEEDBACK F40): the block and the direction; where a site's names leave no room for both,
// the block's name cut and a few letters that tell this direction from the block's others
export function directionBranch(site, block, slug) { const max = Math.min(40, 63 - 3 - 4 - site.site.length - site.org.length); const full = `${block}-${slug}`; if (full.length <= max) return full;
  let h = 0; for (const ch of full) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `${full.slice(0, Math.max(1, max - 5)).replace(/-+$/, '')}-${(h % 0xffff).toString(16).padStart(4, '0')}`; }
// the name a design is pushed under, and its branch: its own, or, where the branch that makes is another design's, the name cut to leave room for
// some letters of its id: [{ name, branch }], the first that is free to be taken. Whoever writes makes the branch again from the name alone
// (writeDesign, the extension's card), so the letters are in the name
const LETTERS = [0, 4, 6, 8];
export function designNames(site, name, id) { const max = Math.min(40, 63 - 3 - 4 - site.site.length - site.org.length); const made = (n) => ({ name: n, branch: branchOf(site, `design ${n}`)?.branch });
  return LETTERS.map((k) => { if (!k) return made(name); const tail = String(id || '').slice(-k); const room = max - 'design-'.length - k - 1; return [`${name} ${tail}`, `${room > 0 ? `${slugify(name, room)} ` : ''}${tail}`].map(made).find((m) => m.branch?.endsWith(`-${tail}`)); }).filter((x) => x?.branch); }
// the name a new page's code or a set's code is kept under: the page's path, and for a set, the set (its branch is branchOf this)
export const setBranch = (path, set) => `${String(path || '').split('/').filter(Boolean).join('-') || 'home'}-${/^set-[a-z0-9]{1,12}$/.test(String(set || '')) ? set : 'variants'}`;
export const pageBranch = (path) => String(path || '').split('/').filter(Boolean).join('-');

// a new block's contract as the design system keeps it: its name the block's, two-space JSON
export const madeContract = (b) => `${JSON.stringify({ $schema: 'https://stardust/schema/component/1', ...b.contract, name: b.name }, null, 2)}\n`;
// New looks, declared in the site's design system with their code: in the block's contract (design/components/<block>.json: name, class,
// what it is for) and its reference document. Only where the contract exists; null when there is nothing to add.
export function declareLooks(text, looks) { let c; try { c = JSON.parse(text); } catch { return null; } if (!c || typeof c !== 'object') return null;
  const have = new Set((Array.isArray(c.looks) ? c.looks : []).flatMap((l) => [l.class, l.name]).filter(Boolean)); const add = looks.filter((l) => !have.has(l.class)); if (!add.length) return null;
  c.looks = [...(Array.isArray(c.looks) ? c.looks : []), ...add.map((l) => ({ name: l.class, class: l.class, ...(l.note ? { description: String(l.note).slice(0, 400) } : {}) }))]; return `${JSON.stringify(c, null, 2)}\n`; }
export function declareLooksMd(text, looks, day) { if (!text) return null; const add = looks.filter((l) => !text.includes(`\`${l.class}\``)); if (!add.length) return null;
  const head = /\n## Looks made in Stardust\n/.test(text) ? '' : '\n## Looks made in Stardust\n\n';
  return `${text.trimEnd()}\n${head}${add.map((l) => `- \`${l.class}\`: ${String(l.note || 'a look made in Stardust').replace(/\s+/g, ' ').slice(0, 400)} (${day})`).join('\n')}\n`; }
// the looks a set may write: a site's block and a class each, their CSS (no script in it), what each is for
export const looksOf = (list) => (Array.isArray(list) ? list : []).filter((l) => BLOCK.test(String(l?.block || '')) && LOOK.test(String(l?.class || '')) && typeof l.css === 'string' && l.css.length <= 40000 && !/<\/?script|expression\s*\(|javascript:/i.test(l.css)).slice(0, 12)
  .map((l) => ({ block: l.block, class: l.class, css: l.css, note: typeof l.note === 'string' ? l.note.slice(0, 400) : '', js: typeof l.js === 'string' && l.js.trim() ? l.js : '' }));
// the new blocks a page or a set may write: a block name, a module and a contract each
// (a direction of a block, FEEDBACK F40, is written as the block's own code: under the block's name, in its files, which it replaces)
export const madeOf = (list) => (Array.isArray(list) ? list : []).slice(0, 12).filter((b) => BLOCK.test(b?.name || '') && typeof b.js === 'string' && b.contract).map((b) => (b.direction?.of && !b.replaces ? directionAsBlock(b) : b));
// what a write of this code would touch, for the person to confirm before it does (the files it may write; a look whose block has no
// stylesheet or contract is said afterwards, in left)
// a block's revisions (Save code on its board): CSS added to the block's own stylesheet for every page that uses it
// a revision: its CSS (for the block's stylesheet) and its ops (its DOM changes and behaviours, relative to the block, for its module)
export const REPLAY_OPS = new Set(['insert', 'move', 'wrap', 'attr', 'click', 'script']);
const opsOf = (ops) => (Array.isArray(ops) ? ops.slice(0, 200) : []).filter((o) => o && typeof o === 'object' && typeof o.op === 'string');
export const revisionsOf = (list) => (Array.isArray(list) ? list : []).filter((r) => BLOCK.test(String(r?.block || '')) && ((typeof r.css === 'string' && r.css.trim()) || opsOf(r.ops).length) && String(r.css || '').length <= 40000 && !/<\/?script|expression\s*\(|javascript:/i.test(String(r.css || ''))).slice(0, 12)
  .map((r) => ({ block: r.block, css: typeof r.css === 'string' ? r.css : '', ...(opsOf(r.ops).length ? { ops: opsOf(r.ops) } : {}), note: typeof r.note === 'string' ? r.note.slice(0, 400) : '', ...(typeof r.id === 'string' ? { id: r.id.slice(0, 40) } : {}) }));
export function codeFiles({ blocks = [], looks = [], revisions = [] } = {}) { const made = madeOf(blocks); const ls = looksOf(looks); const files = new Set();
  for (const r of revisionsOf(revisions)) { if (r.css.trim()) files.add(`blocks/${r.block}/${r.block}.css`); if (r.ops?.length) files.add(`blocks/${r.block}/${r.block}.js`); }
  for (const b of made) { files.add(`blocks/${b.name}/${b.name}.js`); if (b.css) files.add(`blocks/${b.name}/${b.name}.css`); files.add(`design/components/${b.name}.json`); if (b.md) files.add(`design/components/${b.name}.md`); }
  for (const l of ls) { files.add(`blocks/${l.block}/${l.block}.css`); files.add(`design/components/${l.block}.json`); files.add(`design/components/${l.block}.md`); }
  return [...files]; }

// What that code is, part by part, for the person to read before they say yes (the confirmation card): each file with what it gets (a new
// file whole; for a file the site has, what is added to it) and whether it is a script, code that runs in the browser of everyone who
// opens a page that uses it. Made from the same blocks, looks and revisions the write is pinned to, in the order codeFiles lists them; a
// long text is cut, and said so
export const PART_MAX = 20000; const PARTS_MAX = 300000;
const partText = (t) => { const x = String(t ?? ''); return x.length > PART_MAX ? `${x.slice(0, PART_MAX)}\n… (${x.length - PART_MAX} more characters)` : x; };
export function codeParts({ blocks = [], looks = [], revisions = [] } = {}) { const made = madeOf(blocks); const ls = looksOf(looks); const parts = new Map();
  const add = (path, state, text, script = false) => { const had = parts.get(path); if (had) { had.text = partText(`${had.text}\n\n${text}`); had.script = had.script || script; } else parts.set(path, { path, state, script, text: partText(text) }); };
  for (const r of revisionsOf(revisions)) { if (r.css.trim()) add(`blocks/${r.block}/${r.block}.css`, 'changed', r.css.trimEnd());
    if (r.ops?.length) { const scripts = r.ops.filter((o) => o.op === 'script').map((o) => String(o.js || '').trimEnd()); const plain = r.ops.filter((o) => o.op !== 'script');
      add(`blocks/${r.block}/${r.block}.js`, 'changed', [...scripts, plain.length ? `/* changes made on the decorated block, replayed after it is decorated */\n${JSON.stringify(plain, null, 2)}` : ''].filter(Boolean).join('\n\n'), true); } }
  // (a direction's files take the place of the block's own: "replaced", the whole new text shown)
  for (const b of made) { const st = b.replaces ? 'replaced' : 'new'; add(`blocks/${b.name}/${b.name}.js`, st, b.js.trimEnd(), true); if (b.css) add(`blocks/${b.name}/${b.name}.css`, st, b.css.trimEnd()); add(`design/components/${b.name}.json`, st, madeContract(b).trimEnd()); if (b.md) add(`design/components/${b.name}.md`, st, b.md.trimEnd()); }
  for (const l of ls) { add(`blocks/${l.block}/${l.block}.css`, 'changed', l.css.trimEnd()); add(`design/components/${l.block}.json`, 'changed', `the ${l.class} look, declared`); add(`design/components/${l.block}.md`, 'changed', `the ${l.class} look, described`); }
  let room = PARTS_MAX; return [...parts.values()].map((x) => { const text = x.text.length > room ? `${x.text.slice(0, Math.max(0, room))}\n… (cut)` : x.text; room -= text.length; return { ...x, text }; }); }
// the scripts among them: { path, state: new | changed }
export const codeScripts = (parts) => (Array.isArray(parts) ? parts : []).filter((x) => x?.script).map((x) => ({ path: x.path, state: x.state }));

// Where drafts are kept on a site (docs/VERSIONS.md "Where drafts are kept"): everything Stardust writes that is not yet a page is under
// /drafts/stardust/, mirroring the page's path, apart from the site's own tree (the boilerplate's index leaves /drafts out of the query
// index, search, lists and the sitemap; no collision with a real page; one folder for permissions and cleanup):
//   /drafts/stardust/<page path>/variants/<set>/<name>   a variant of the page
//   /drafts/stardust/<page path>/versions/<name>         a version of the page (the home page's: /drafts/stardust/versions/<name>)
// A new page still goes to its final path. What was saved before these (variants at <page>/variants/<set>/<name>, a version at
// /<name>/<page path>) stays where it is: read, listed and removed there; a variant of such a set not yet saved is written beside its page
// only where no document is.
export const DRAFTS = '/drafts/stardust';
// a page's path as a folder: '' for the home page ('/', '/index'), else its path without .html, /index or a trailing slash
export const pageFolder = (page) => String(page || '').replace(/[?#].*$/, '').replace(/\.html$/, '').replace(/\/index$/, '').replace(/\/+$/, '');
export const variantsFolder = (page) => `${DRAFTS}${pageFolder(page)}/variants`;
export const versionsFolder = (page) => `${DRAFTS}${pageFolder(page)}/versions`;
export const versionPath = (slug, page) => `${versionsFolder(page)}/${slug}`;
// a version's document where it was kept before: /<slug>/<the page's path> (the home page's: /<slug>/index)
export const versionPathBefore = (slug, page) => `/${slug}${!page || page === '/' ? '/index' : String(page).replace(/\.html$/, '').replace(/\/$/, '/index')}`;
// What a draft's path says: what it is and the page it is of (its path, '/' for the home page). Both places are read: under
// /drafts/stardust (now) and beside the page (a variant from before: before true). A version from before cannot be told from a page by its
// path (/<slug>/<page>): whoever holds its record names it. null: not a draft's path.
export function draftOf(path) { const p = String(path || '').replace(/[?#].*$/, '').replace(/\.html$/, '').replace(/\/+$/, ''); const own = p.startsWith(`${DRAFTS}/`); const rest = own ? p.slice(DRAFTS.length) : p;
  const v = /^(.*)\/variants\/(?:(set-[a-z0-9]+)\/)?([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(rest); if (v) return { kind: 'variant', page: v[1] || '/', set: v[2] || null, name: v[3], ...(own ? {} : { before: true }) };
  const n = own ? /^(.*)\/versions\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(rest) : null; return n ? { kind: 'version', page: n[1] || '/', name: n[2] } : null; }
// the page a set's code is of, from one of its variants' paths or its folder (either place)
export const pageOfSet = (path) => draftOf(path)?.page || String(path || '').replace(/\/variants(\/.*)?$/, '').replace(/^\/drafts\/stardust(?=\/|$)/, '') || '/';
// a variant's document of this page, at either place
export const variantOfPage = (path, page) => { const d = draftOf(path); return !!d && d.kind === 'variant' && pageFolder(d.page) === pageFolder(page); };

// What a draft keeps of its page's metadata, to be drawn like the page where the page's own path no longer decides (the overlay reads it
// from the page: the metadata in its head, which is its own and what the site's bulk metadata gives its path, and the nav and footer it
// loaded): how the site draws the page (its template, theme, nav, footer, locale, breadcrumb…), not what is the page's own (its title,
// description, indexing, social cards)
const OWN_META = /^(title|description|keywords|robots|canonical|viewport|og:.*|twitter:.*|image|image-alt)$/;
export const drawnMetaOf = (m) => Object.fromEntries(Object.entries(m && typeof m === 'object' ? m : {}).filter(([k, v]) => /^[a-z][a-z0-9-]{0,40}$/.test(k) && !OWN_META.test(k) && typeof v === 'string' && v.length <= 200 && !/[<>]/.test(v)).slice(0, 24));
// A document (as DA keeps it) with those as rows of its metadata block, for the names the block does not have: a row the document has is
// its author's and stays as it is. A document without the block gets one, in a section of its own at the end of its main
export function withDrawnMeta(html, meta) { const doc = String(html || ''); const all = Object.entries(drawnMetaOf(meta)); if (!all.length) return doc;
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rows = (list) => list.map(([k, v]) => `<div><div>${esc(k)}</div><div>${esc(v)}</div></div>`).join('');
  const open = /<div\s+class\s*=\s*["']metadata["']\s*>/i.exec(doc);
  if (!open) { const at = doc.lastIndexOf('</main>'); return at < 0 ? doc : `${doc.slice(0, at)}<div><div class="metadata">${rows(all)}</div></div>${doc.slice(at)}`; }
  // the block's rows (its top-level <div>s), each named by its first cell; then where the block ends
  const have = new Set(); let depth = 0, end = -1, rowAt = -1; const tags = /<(\/?)div\b[^>]*>/gi; tags.lastIndex = open.index;
  for (let t; (t = tags.exec(doc));) { if (!t[1]) { depth += 1; if (depth === 2) rowAt = t.index + t[0].length; }
    else { depth -= 1; if (depth === 2 && rowAt >= 0) { have.add(doc.slice(rowAt, t.index).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim().toLowerCase().replace(/\s+/g, '-')); rowAt = -1; } if (!depth) { end = t.index; break; } } }
  if (end < 0) return doc; const add = all.filter(([k]) => !have.has(k)); return add.length ? `${doc.slice(0, end)}${rows(add)}${doc.slice(end)}` : doc; }

// A version of a page (a changed page, docs/VERSIONS.md "Versions in EDS"): its branch sl-<slug> and its document among the page's versions
// (/drafts/stardust/<page path>/versions/<slug>), the page itself untouched until promoted; it opens on its branch's host at that path
export function versionOf(site, name, page) { const b = branchOf(site, name); const path = versionPath(b.slug, page);
  return { slug: b.slug, branch: b.branch, path, url: `https://${b.branch}--${site.site}--${site.org}.aem.page${path}` }; }
// the same version where one saved before is: its document in the DA folder /<slug>/ (an extension from before writes there still; a
// record from before names it)
export function versionOfBefore(site, name, page) { const b = branchOf(site, name); const path = versionPathBefore(b.slug, page);
  return { slug: b.slug, branch: b.branch, path, url: `https://${b.branch}--${site.site}--${site.org}.aem.page${path.replace(/\/index$/, '/')}` }; }
// a version's record names a place Stardust keeps versions at: its own slug, now or before
export const versionPlaceOk = (ver) => !!ver && typeof ver.slug === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(ver.slug) && typeof ver.path === 'string' && (ver.path.startsWith(`/${ver.slug}/`) || (draftOf(ver.path)?.kind === 'version' && draftOf(ver.path).name === ver.slug));

// ---------- DA: documents, their images, the preview ----------
export const IMAGE_EXT = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' });
export async function sha1(u8) { const d = new Uint8Array(await crypto.subtle.digest('SHA-1', u8)); return [...d].map((b) => b.toString(16).padStart(2, '0')).join(''); }
// an attached image's place in DA: the site's media folder for Stardust, named by its content
export const mediaPath = (folder, sha, type) => `${folder}/media/stardust-live/${String(sha).slice(0, 20)}.${IMAGE_EXT[type] || 'jpg'}`;
export const mediaUrl = (p) => `https://content.da.live${p}`;
// the document with its attached images (attachment:<n>) at their place in DA; an image that could not be written leaves the document
export function placeImages(html, placed) { let doc = String(html); for (const [n, url] of Object.entries(placed || {})) {
  if (url) doc = doc.split(`attachment:${n}`).join(url); else doc = doc.replace(new RegExp(`<img src="attachment:${Number(n)}"[^>]*>`, 'g'), ''); } return doc; }
// a document is previewed on the site's main ref (DA content is the same on every branch); never published
export const previewPath = (site, p) => `/preview/${site.org}/${site.site}/main${p}`;
// where a written page opens: a set's on the page's own address (its login proxy's when it is seen through one), a new page's on the branch
// of its new code when there is one
export const pageUrlOf = (site, p, { own = false, branch = null } = {}) => (own && site.proxy ? `${site.proxy}${p}` : `https://${own ? site.ref : branch || site.ref}--${site.site}--${site.org}.aem.page${p}`);
// a page not previewed is not at its address (the site answers 404): named, with why when the admin service says
export const notPreviewed = (site, p, status) => (status === 403 ? `${p} is in DA but not previewed: your Adobe account may not preview on ${site.org}/${site.site} (it needs the author role in the site's access settings)` : `the preview of ${p}: HTTP ${status}`);

// ---------- a block's behaviour: its changes replayed after its decorate() ----------
// A revision's DOM changes and behaviours (its ops, relative to the block: the overlay's plan of a change) are written into the block's own
// module: its decorate() keeps its work, the changes are replayed on the decorated block after it, the behaviours become functions of the
// module (no eval). The same replay is drawn on the drafts before the code is saved (replaySnippet), so they show the behaviour.
const APPLY = `function slApply(block, ops, name) {
  const q = (s) => [...block.querySelectorAll(s)];
  const frag = (html) => { const t = document.createElement('template'); t.innerHTML = String(html || '').trim(); return t.content; };
  const place = (ref, pos, nodes) => {
    if (pos === 'afterbegin') ref.prepend(...nodes);
    else if (pos === 'beforebegin') ref.before(...nodes);
    else if (pos === 'afterend') ref.after(...nodes);
    else ref.append(...nodes);
  };
  const nth = () => [...document.querySelectorAll(\`main .\${name}\`)].indexOf(block);
  ops.forEach((o) => {
    if (o.only && !block.matches(o.only)) return;
    if (o.nth != null && nth() !== o.nth) return;
    try {
      if (o.op === 'attr') q(o.target).forEach((el) => { Object.entries(o.set || {}).forEach(([k, v]) => el.setAttribute(k, v)); (o.remove || []).forEach((k) => el.removeAttribute(k)); });
      else if (o.op === 'content') q(o.target).slice(0, 1).forEach((el) => {
        if (o.index != null) { const tn = el.childNodes[o.index]; if (!tn || tn.nodeType !== 3) return; if (o.html != null) { tn.after(frag(o.html)); tn.nodeValue = ''; } else tn.nodeValue = o.text ?? ''; return; }
        if (o.viewBox) el.setAttribute('viewBox', o.viewBox); el.innerHTML = o.html ?? '';
      });
      else if (o.op === 'insert') q(o.parent || o.target).slice(0, 1).forEach((p) => place(p, o.position, [...frag(o.html).childNodes]));
      else if (o.op === 'move') { const ref = q(o.parent)[0]; if (ref) place(ref, o.position, q(o.target)); }
      else if (o.op === 'click') q(o.target).slice(0, 1).forEach((el) => el.click());
      else if (o.op === 'wrap') { const els = q(o.target); if (!els.length) return; const w = frag(o.html || '<div></div>').firstElementChild; els[0].before(w); const inner = (o.into && w.querySelector(o.into)) || w; inner.append(...els); }
      else if (o.op === 'script') { const k = name + ':' + o.script; window.__slRan = window.__slRan || {}; if (!window.__slRan[k]) { window.__slRan[k] = 1; window.__slStop = window.__slStop || {}; SL_SCRIPTS[o.script](block, 'sl-' + name + '-' + o.script); } }
    } catch (e) { /* a change that no longer fits the block is skipped */ }
  });
}`;
// (an op on the block itself names it `:scope`, which finds nothing inside it: only the replay of such an op looks there)
const applyOf = (ops) => (ops.some((o) => [o.target, o.parent].some((s) => /(^|, ):scope(,|$)/.test(s || ''))) ? APPLY.replace('[...block.querySelectorAll(s)]', '[...(/(^|, ):scope(,|$)/.test(s) ? [block] : []), ...block.querySelectorAll(s)]') : APPLY);
// a behaviour Stardust wrote (an IIFE for the canvas, with PATCH_ID and the canvas's own registries in scope) as a function of the saved code
export const scriptFn = (js, indent = '  ') => `function (block, PATCH_ID) {\n${indent}var __id = PATCH_ID; window.__smPatches = window.__smPatches || {}; window.__smPatches[__id] = window.__smPatches[__id] || {};\n${js.split('\n').map((l) => indent + l).join('\n')}\n}`;
export function withReplay(src, ops, label, name) { const m = /export\s+default\s+(async\s+)?function\s*([A-Za-z_$][\w$]*)?\s*\(/.exec(src); if (!m) return null;
  const base = m[2] || 'decorateBase'; const head = src.replace(m[0], `${m[1] || ''}function ${base}(`);
  // scripts become real functions of the module (no eval): the op keeps their index
  const scripts = []; const plain = ops.map((o) => (o.op === 'script' ? { ...(o.only ? { only: o.only } : {}), op: 'script', script: scripts.push(o.js) - 1 } : o));
  const fns = scripts.length ? `\n/* the version's behaviours, run once, after the first block of the name (or the one it is for) is decorated */\nconst SL_SCRIPTS = [\n${scripts.map((js) => scriptFn(js)).join(',\n')},\n];\n` : '';
  return `${head.trimEnd()}\n\n/* ${label}: changes made on the decorated block, replayed after it is decorated */\nconst SL_OPS = ${JSON.stringify(plain, null, 2)};\n${fns}${applyOf(plain)}\nexport default async function decorateWithChanges(block) {\n  await ${base}(block);\n  slApply(block, SL_OPS, ${JSON.stringify(name)});\n}\n`; }
// the replay as a script for a page's drafts: each instance of the block on the page, decorated already, gets the changes and the behaviours
export function replaySnippet(block, ops) { const scripts = []; const plain = (ops || []).map((o) => (o.op === 'script' ? { ...(o.only ? { only: o.only } : {}), op: 'script', script: scripts.push(o.js) - 1 } : o));
  return `(function () {\nvar SL_SCRIPTS = [\n${scripts.map((js) => scriptFn(js)).join(',\n')}\n];\n${applyOf(plain)}\nvar SL_OPS = ${JSON.stringify(plain)};\ndocument.querySelectorAll(${JSON.stringify(`main .${block}`)}).forEach(function (b) { if (b.classList[0] !== ${JSON.stringify(block)} && b.dataset.blockName !== ${JSON.stringify(block)}) return; slApply(b, SL_OPS, ${JSON.stringify(block)}); b.setAttribute('data-sl-replayed', ''); });\n})();\n`; }

// ---------- what a save says is in it ----------
// The page's own words for what a save holds (`says`: each a name and a few words; `left`: what the plan could not write), for the card to draw
// as text under the counts it makes itself: six lines, the number of the others, no character that hides or turns text. Nothing that is
// checked, pinned or written depends on them. An empty plan's answer is empty: the card then says what it can from what it trusts
const SAYS_MAX = 6;
const sayText = (x, n) => (typeof x === 'string' ? plainLine(x.replace(/[\u115f\u1160\u2800\u3164\uffa0]/g, ' '), n) : '');
export function saysIn(plan) {
  const all = (Array.isArray(plan?.says) ? plan.says : []).slice(0, 300).map((x) => ({ name: sayText(x?.name, 60), what: sayText(x?.what, 140) })).filter((x) => x.name || x.what);
  const left = (Array.isArray(plan?.left) ? plan.left : []).slice(0, 300).map((x) => sayText(x, 140)).filter(Boolean);
  return { ...(all.length ? { says: all.slice(0, SAYS_MAX) } : {}), ...(all.length > SAYS_MAX ? { more: all.length - SAYS_MAX } : {}),
    ...(left.length ? { left: left.slice(0, SAYS_MAX), leftN: left.length } : {}) };
}

// ---------- GitHub: the code on a branch, the pull request ----------
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s || '').replace(/\n/g, '')), (c) => c.charCodeAt(0)));
// a file of the repository at a commit ('' when it is not there); gh(method, path, body) answers GitHub's JSON or throws an error with its status
export async function ghFile(gh, repo, p, ref) { try { const j = await gh('GET', `/repos/${repo}/contents/${p}?ref=${ref}`); return fromB64(j.content || ''); } catch (e) { if (e.status === 404) return ''; throw e; } }
export const MADE_MARK = /\n\nSaved from Stardust Live \(/;
// what a set's or a new page's new code is called in its commit and its pull request
const whatOf = (all, looks) => [...all.filter((b) => b.replaces).map((b) => `the ${b.direction?.slug || 'new'} direction of ${b.name}, which replaces the block's code when this branch is chosen`), ((made) => (made.length ? `new block${made.length === 1 ? '' : 's'} ${made.map((b) => b.name).join(', ')}` : ''))(all.filter((b) => !b.replaces)), looks.length ? `new look${looks.length === 1 ? '' : 's'} ${looks.map((l) => `${l.class} (${l.block})`).join(', ')}` : ''].filter(Boolean).join('; ');

// The code of a new page or a set: one commit on a branch of the page's, from the ref the page was started from (written again whole, from
// that ref, each time: a set written again after a review replaces its branch's commit). With no GitHub (gh null), nothing is written and
// the pieces stay in Stardust, drawn live. sync(branch) asks the admin service to bring the branch's code to its preview (true when it did).
// always: a version of a page (a changed page) gets its branch even with no new code: one commit with the page's code as it is, so the
// version's own address serves it
// block: a block's own code (Save code on its board): its new looks and revisions, named for the block in its commit
export async function writeCode({ site, path, branchName, blocks = [], looks = [], revisions = [], block = null, gh = null, sync = null, label = LABEL, left = [], files = [], set = false, always = false, day = new Date().toISOString().slice(0, 10) }) {
  const { org, site: repoName } = site; let branch = null;
  const made = madeOf(blocks); looks = looksOf(looks); const revs = revisionsOf(revisions);
  if (!made.length && !looks.length && !revs.length && !always) return { branch, left, files };
  const bad = codeFindings({ blocks: made, looks, revisions: revs }); if (bad.length) return { error: `This code cannot be written: ${bad.slice(0, 4).join('; ')}.`, status: 400 };
  if (!gh && !made.length && !looks.length && !revs.length) { left.push('the version\'s branch is not made without your GitHub token: it opens on the page\'s own code'); return { branch, left, files }; }
  if (!gh) { if (revs.length && !made.length && !looks.length) { left.push(`the revision of ${revs[0].block} stays in Stardust, drawn live, until it is saved with your GitHub token`); return { branch, left, files }; } const what = [made.length ? `the new block${made.length === 1 ? '' : 's'} (${made.map((b) => b.name).join(', ')})` : '', looks.length ? `the new look${looks.length === 1 ? '' : 's'} (${looks.map((l) => `${l.class} of ${l.block}`).join(', ')})` : ''].filter(Boolean).join(' and ');
    left.push(`${what} stay${made.length + looks.length === 1 ? 's' : ''} in Stardust, drawn live, until ${made.length + looks.length === 1 ? 'it is' : 'they are'} saved with your GitHub token`); return { branch, left, files }; }
  const repo = `${org}/${repoName}`; branch = branchOf(site, branchName || pageBranch(path)).branch;
  const base = (await gh('GET', `/repos/${repo}/git/ref/heads/${site.ref}`)).object.sha; const baseTree = (await gh('GET', `/repos/${repo}/git/commits/${base}`)).tree.sha;
  const tree = made.flatMap((b) => [{ path: `blocks/${b.name}/${b.name}.js`, content: `${b.js.trimEnd()}\n` }, ...(b.css ? [{ path: `blocks/${b.name}/${b.name}.css`, content: `/* ${label} */\n${b.css.trimEnd()}\n` }] : []),
    { path: `design/components/${b.name}.json`, content: madeContract(b) }, ...(b.md ? [{ path: `design/components/${b.name}.md`, content: `${b.md.trimEnd()}\n` }] : [])]);
  // (a new block must not take a file the site has; a direction is the block's own code rewritten, and takes its files' place)
  const replaced = new Set(made.filter((b) => b.replaces).flatMap((b) => [`blocks/${b.name}/${b.name}.js`, `blocks/${b.name}/${b.name}.css`, `design/components/${b.name}.json`, `design/components/${b.name}.md`]));
  for (const f of tree) { if (replaced.has(f.path)) continue; const exists = await gh('GET', `/repos/${repo}/contents/${f.path}?ref=${base}`).then(() => true, (e) => (e.status === 404 ? false : Promise.reject(e))); if (exists) return { error: `The site has ${f.path} already: the new block needs another name.`, status: 409 }; }
  // a block's revisions: added to its own stylesheet, marked, for every page that uses it (the stylesheet read once, the looks added after)
  const sheets = new Map(), was = new Map(); const sheet = async (b) => { const p = `blocks/${b}/${b}.css`; if (!sheets.has(p)) { const t = await ghFile(gh, repo, p, base); sheets.set(p, t); was.set(p, t); } return p; };
  for (const r of revs.filter((x) => x.css.trim())) { const p = await sheet(r.block); if (!sheets.get(p)) { left.push(`the revision of ${r.block}: the site has no ${p} to add it to; drawn live`); continue; }
    sheets.set(p, `${sheets.get(p).trimEnd()}\n\n/* ${label}: a revision of ${r.block}${r.note ? `, ${r.note.replace(/\*\//g, '* /').replace(/\s+/g, ' ').slice(0, 160)}` : ''} */\n${r.css.trimEnd()}\n`); }
  // the new looks: added to their block's own stylesheet, each marked with its class, and declared in the block's contract and its reference
  const byBlock = new Map(); for (const l of looks) byBlock.set(l.block, [...(byBlock.get(l.block) || []), l]);
  for (const [block, ls] of byBlock) { const cssPath = await sheet(block); const cur = sheets.get(cssPath);
    if (!cur) { left.push(`the new look${ls.length === 1 ? '' : 's'} of ${block} (${ls.map((l) => l.class).join(', ')}): the site has no ${cssPath} to add ${ls.length === 1 ? 'it' : 'them'} to; drawn live`); continue; }
    sheets.set(cssPath, `${cur.trimEnd()}\n${ls.map((l) => `\n/* ${label}: the ${l.class} look${l.note ? `, ${l.note.replace(/\*\//g, '* /').replace(/\s+/g, ' ').slice(0, 160)}` : ''} */\n${l.css.trimEnd()}\n`).join('')}`);
    for (const l of ls.filter((x) => x.js)) left.push(`the behaviour of the ${l.class} look stays drawn live: a look's script is not added to ${block}'s code`);
    const json = `design/components/${block}.json`, md = `design/components/${block}.md`; const contract = await ghFile(gh, repo, json, base);
    if (!contract) { left.push(`the new look${ls.length === 1 ? '' : 's'} of ${block}: no contract for ${block} in design/ to declare ${ls.length === 1 ? 'it' : 'them'} in`); continue; }
    const next = declareLooks(contract, ls); if (next) tree.push({ path: json, content: next }); const nextMd = declareLooksMd(await ghFile(gh, repo, md, base), ls, day); if (nextMd) tree.push({ path: md, content: nextMd }); }
  for (const [p, t] of sheets) if (t && t !== was.get(p)) tree.push({ path: p, content: t });
  // a revision's behaviour: its ops replayed in the block's own module, checked as the block's code is (block.mjs, what it adds); a module
  // that cannot take them refuses the save, with why, rather than leaving the behaviour out
  const opsBy = new Map(); for (const r of revs) if (r.ops?.length) opsBy.set(r.block, [...(opsBy.get(r.block) || []), ...r.ops]);
  for (const [b, ops] of opsBy) { const jsPath = `blocks/${b}/${b}.js`; const cur = await ghFile(gh, repo, jsPath, base);
    if (!cur) return { error: `The ${b} block has no module (${jsPath}) to write its new behaviour into: not saved.`, status: 409 };
    const next = withReplay(cur, ops, label, b); if (!next) return { error: `The ${b} block's module has no default export function to run its new behaviour after: not saved.`, status: 409 };
    const had = new Set(moduleFindings(cur)); const added = moduleFindings(next).filter((w) => !had.has(w)); if (added.length) return { error: `The ${b} block's module with its new behaviour would not run as it should: ${added.slice(0, 3).join('; ')}. Not saved.`, status: 400 };
    tree.push({ path: jsPath, content: next }); }
  if (!tree.length && !always) return { branch: null, left, files };
  const what = [whatOf(made, looks), revs.some((r) => r.ops?.length) ? `a new behaviour of ${[...new Set(revs.filter((r) => r.ops?.length).map((r) => r.block))].join(', ')}` : '', revs.some((r) => r.css.trim()) ? `${revs.length === 1 ? 'a revision' : `${revs.length} revisions`} of ${[...new Set(revs.map((r) => r.block))].join(', ')}` : ''].filter(Boolean).join('; ') || 'no new code';
  const t = tree.length ? await gh('POST', `/repos/${repo}/git/trees`, { base_tree: baseTree, tree: tree.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })) }) : { sha: baseTree };
  const commit = (await gh('POST', `/repos/${repo}/git/commits`, { message: `${block ? `The ${block} block` : set ? `Page variants ${path.replace(/\/[^/]+$/, '')}` : always ? `A version of ${path}` : `New page ${path}`}: ${what}\n\nSaved from ${LABEL} (${day})`, tree: t.sha, parents: [base] })).sha;
  // a branch of that name is written again only when Stardust made it (its head's message says so)
  try { await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit }); } catch (e) { if (e.status !== 422) throw e;
    const head = (await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`)).object.sha; const msg = (await gh('GET', `/repos/${repo}/git/commits/${head}`)).message || '';
    if (!MADE_MARK.test(msg)) return { error: `The branch ${branch} exists and was not made by ${LABEL}.`, status: 409 }; await gh('PATCH', `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit, force: true }); }
  files.push(...tree.map((f) => f.path));
  // a new branch's code reaches its preview by Code Sync; asked for the whole branch at once (it can be busy: then it comes on its own, in minutes)
  const synced = sync ? await sync(branch).catch(() => false) : false;
  if (!synced && !set) left.push(`the code of ${branch} reaches its preview in a few minutes`);
  return { branch, left, files, what };
}
// The words of that pull request, its title and its text, made from the pieces alone (nothing read from the site): what a card shows of it
// before the yes, and what openPullRequest opens it with
export function pullWords({ site, path, blocks = [], looks = [], revisions = [], pages = [], block = null, label = LABEL }) {
  const { org, site: repoName } = site; const made = madeOf(blocks); const ls = looksOf(looks); const revs = revisionsOf(revisions);
  const what = [whatOf(made, ls), revs.length ? `${revs.length === 1 ? 'a revision' : `${revs.length} revisions`}` : ''].filter(Boolean).join('; ');
  // a block's own code: what it changes, where it was checked, and that a new look waits for authors (no page's document changed)
  const body = block ? `${label} made these for the \`${block}\` block, checked on its instances across the site${pages.length ? ` and drawn as drafts on the pages it changes most:\n\n${pages.map((p) => `- https://${site.ref}--${repoName}--${org}.aem.page${p}`).join('\n')}` : '.'}\n\n${[...revs.map((r) => `- a revision of \`${block}\`${r.note ? `: ${r.note}` : ''}`), ...ls.map((l) => `- the \`${l.class}\` look of \`${l.block}\`${l.note ? `: ${l.note}` : ''}`)].join('\n')}\n\n${ls.length ? 'A new look is for authors to apply: no page\'s document is changed. ' : ''}A revision applies to every page that uses the block once this is merged; until then ${label} draws it live.` : `${label} made these for a set of variants of ${pageOfSet(path)} (previewed, never published):\n\n${pages.map((p) => `- https://${site.ref}--${repoName}--${org}.aem.page${p}`).join('\n')}\n\n${[...made.map((b) => `- the new block \`${b.name}\`${b.note ? `: ${b.note}` : ''}`), ...ls.map((l) => `- the \`${l.class}\` look of \`${l.block}\`${l.note ? `: ${l.note}` : ''}`)].join('\n')}\n\nUntil this is merged, ${label} draws them live on these pages.`;
  return { title: `${block ? `The ${block} block` : 'Page variants'}: ${what}`.slice(0, 200), body };
}
// A set's code, for the site's code owner to review and merge: one pull request per set (the one there is, when written again)
export async function openPullRequest({ site, path, branch, blocks = [], looks = [], revisions = [], pages = [], block = null, gh, label = LABEL, left = [] }) {
  const { org, site: repoName } = site; const repo = `${org}/${repoName}`; let pr = null; const { title, body } = pullWords({ site, path, blocks, looks, revisions, pages, block, label });
  try { pr = (await gh('POST', `/repos/${repo}/pulls`, { title, head: branch, base: site.ref, body })).html_url; }
  catch (e) { if (e.status === 422) { const open = await gh('GET', `/repos/${repo}/pulls?head=${org}:${branch}&state=open`).catch(() => []); pr = open?.[0]?.html_url || null; }
    if (!pr) left.push(`the code is on ${branch}; no pull request could be opened for it (${String(e?.message || e).slice(0, 120)})`); }
  return { pr, left };
}

// ---------- the site's rules into its design system (docs/MEMORY.md, "The site's memory") ----------
// A rule agreed for the site goes into the site's design/DESIGN.md, not into a list of preferences: under its Do's and Don'ts, in a part of its
// own ("Agreed in Stardust Live"), each dated, on Stardust's branch sl-design-rules with a pull request for the site's code owner. Rules agreed
// while that pull request is open join it; once it is merged or closed, the branch starts again from the site's ref.
export const DESIGN_MD = 'design/DESIGN.md'; export const RULES_NAME = 'design-rules';
export const RULES_PART = `### Agreed in ${LABEL}`;
// the rules a write may take: one line each, plain words (no heading, list or quote marks), 3 to 300 characters, at most 8, each once
export function rulesOf(list) { const out = new Map(); for (const x of Array.isArray(list) ? list : []) {
  const r = String(x ?? '').replace(/<[^>]*>/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[-*+#>\s]+/, '').replace(/[<>`]/g, '').trim();
  if (r.length >= 3 && r.length <= 300 && !out.has(r.toLowerCase())) out.set(r.toLowerCase(), r); } return [...out.values()].slice(0, 8); }
const DOS = /^##[ \t]+Do['’]?s[ \t]+(?:and|&)[ \t]+Don['’]?ts[ \t]*$/im;
// DESIGN.md with the rules it does not have yet added ({ text, added }), else null: at the end of its Do's and Don'ts part made in Stardust
// (made at the end of its Do's and Don'ts, or the section made at the end of the file when it has none)
export function rulesMd(text, rules, day = new Date().toISOString().slice(0, 10)) {
  const src = String(text || '').replace(/\r\n/g, '\n'); const low = src.toLowerCase(); const add = rulesOf(rules).filter((r) => !low.includes(r.toLowerCase())); if (!add.length) return null;
  const lines = add.map((r) => `- ${r} (${day})`).join('\n'); const m = DOS.exec(src);
  if (!m) return { text: `${src.trimEnd()}\n\n## Do's and Don'ts\n\n${RULES_PART}\n\n${lines}\n`, added: add };
  const from = m.index + m[0].length; const nx = src.slice(from).search(/\n##[ \t]/); const end = nx < 0 ? src.length : from + nx; const section = src.slice(from, end);
  const at = section.indexOf(`\n${RULES_PART}`);
  // the part made in Stardust: its list ends where the next heading of the section starts
  const partEnd = at < 0 ? -1 : (() => { const n = section.slice(at + 1 + RULES_PART.length).search(/\n#{2,3}[ \t]/); return n < 0 ? section.length : at + 1 + RULES_PART.length + n; })();
  const next = at < 0 ? `${section.trimEnd()}\n\n${RULES_PART}\n\n${lines}\n` : `${section.slice(0, partEnd).trimEnd()}\n${lines}\n${section.slice(partEnd)}`;
  const rest = src.slice(end); return { text: `${src.slice(0, from)}${next.replace(/\n*$/, '\n')}${rest ? `\n${rest.replace(/^\n+/, '')}` : ''}`, added: add };
}
// The rules written: one commit on sl-design-rules (on top of it while its pull request is open, else from the site's ref), its pull request
// opened once. { branch, pr, file, added, left } or { error, status }. gh as for writeCode; nothing is written when every rule is there already.
export async function writeRules({ site, rules, gh, label = LABEL, day = new Date().toISOString().slice(0, 10) }) {
  const list = rulesOf(rules); if (!list.length) return { error: 'There is no rule to add.', status: 400 }; if (!gh) return { error: 'Adding a rule to the design system needs your GitHub token.', status: 428 };
  const { org, site: repoName } = site; const repo = `${org}/${repoName}`; const { branch } = branchOf(site, RULES_NAME); const left = [];
  const open = await gh('GET', `/repos/${repo}/pulls?head=${org}:${branch}&state=open`).then((x) => (Array.isArray(x) ? x[0] : null), () => null);
  let head = null; try { head = (await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`)).object.sha; } catch (e) { if (e.status !== 404) throw e; }
  if (head && !MADE_MARK.test((await gh('GET', `/repos/${repo}/git/commits/${head}`)).message || '')) return { error: `The branch ${branch} exists and was not made by ${label}.`, status: 409 };
  const from = head && open ? head : (await gh('GET', `/repos/${repo}/git/ref/heads/${site.ref}`)).object.sha;
  const cur = await ghFile(gh, repo, DESIGN_MD, from); if (!cur) return { error: `The site has no ${DESIGN_MD} yet: its rules stay in its memory until it has a design system.`, status: 409 };
  const next = rulesMd(cur, list, day); if (!next) return { branch: open ? branch : null, pr: open?.html_url || null, file: DESIGN_MD, added: [], left: ['every rule is in the design system already'] };
  const tree = await gh('POST', `/repos/${repo}/git/trees`, { base_tree: (await gh('GET', `/repos/${repo}/git/commits/${from}`)).tree.sha, tree: [{ path: DESIGN_MD, mode: '100644', type: 'blob', content: next.text }] });
  const commit = (await gh('POST', `/repos/${repo}/git/commits`, { message: `Design rules: ${next.added.join('; ')}`.slice(0, 200) + `\n\nSaved from ${label} (${day})`, tree: tree.sha, parents: [from] })).sha;
  if (head) await gh('PATCH', `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit, force: true }); else await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit });
  let pr = open?.html_url || null;
  if (!pr) { const body = `${label}: rules agreed for the site by people with access to it, added to its design system (${DESIGN_MD}, under Do's and Don'ts) so every change follows them:\n\n${next.added.map((r) => `- ${r}`).join('\n')}\n\nMerge to make them the site's rules; until then they wait in Stardust's memory of the site.`;
    try { pr = (await gh('POST', `/repos/${repo}/pulls`, { title: `Design rules: ${next.added.join('; ')}`.slice(0, 200), head: branch, base: site.ref, body })).html_url; }
    catch (e) { left.push(`the rules are on ${branch}; no pull request could be opened for them (${String(e?.message || e).slice(0, 120)})`); } }
  return { branch, pr, file: DESIGN_MD, added: next.added, left };
}

// ---------- a redesign's draft design system pushed to a design branch (docs/REDESIGN.md, "Pushed") ----------
// The draft's design/ (its files as kept), the CSS it drives added to the site's own stylesheets (appended, each part said whose), and the
// approved examples of its page types as design/examples/<page type>.html, in one commit on Stardust's branch sl-design-<name>, with a pull
// request for the site's code owner. files: [{ path, content, append }] as the server composed them (push.mjs designFiles), pinned by the
// card that showed them. A branch of that name Stardust did not make is refused; one it made is written again from the site's ref.
// design/ holds text a person or an agent reads (no picture, no script: the branch's preview serves them from the site's own address), and an
// example page holds nothing that runs
const PUSH_PATH = /^(design\/[A-Za-z0-9_/-]{1,200}\.(md|json|css|html|txt|ya?ml)|styles\/[a-z0-9-]{1,40}\.css|blocks\/([a-z0-9-]{1,60})\/\3\.css)$/;
export const designPathOk = (p) => PUSH_PATH.test(String(p || '')) && !String(p).includes('..') && !String(p).includes('//');
// (an HTML file is a document of sections, read tag by tag as docOk reads one; a style sheet is read as a browser reads it: cssRuns)
const runs = (f) => (/\.html$/.test(f.path) && !!docFinding(f.content, 1_500_000)) || (/\.css$/.test(f.path) && cssRuns(f.content));
export const designFilesOk = (files) => Array.isArray(files) && files.length > 0 && files.length <= 400 && files.every((f) => f && designPathOk(f.path) && typeof f.content === 'string' && f.content.length <= 1_500_000 && !runs(f)) && files.reduce((n, f) => n + f.content.length, 0) <= 6e6;
// the title and the text a design's push is made with (its commit and its pull request), as a card shows them before the yes
export const designWords = ({ name, title, body }) => ({ title: String(title || `Design system: ${name}`).slice(0, 200), body: String(body || '').slice(0, 8000) });
export async function writeDesign({ site, name, files, title, body, gh, label = LABEL, day = new Date().toISOString().slice(0, 10) }) {
  if (!gh) return { error: 'Pushing a design system needs your GitHub token.', status: 428 }; if (!designFilesOk(files)) return { error: 'Those are not files a design system pushes (or something in them runs).', status: 400 };
  const { org, site: repoName } = site; const repo = `${org}/${repoName}`; const b = branchOf(site, `design ${name}`); if (!b) return { error: 'The design branch has no name.', status: 400 }; const { branch } = b; const left = [];
  let head = null; try { head = (await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`)).object.sha; } catch (e) { if (e.status !== 404) throw e; }
  if (head && !MADE_MARK.test((await gh('GET', `/repos/${repo}/git/commits/${head}`)).message || '')) return { error: `The branch ${branch} exists and was not made by ${label}.`, status: 409 };
  const base = (await gh('GET', `/repos/${repo}/git/ref/heads/${site.ref}`)).object.sha; const baseTree = (await gh('GET', `/repos/${repo}/git/commits/${base}`)).tree.sha;
  // a stylesheet the draft adds to: the site's own, then the draft's part after it (a stylesheet the site has not: the draft's part alone)
  const tree = []; for (const f of files) { let content = f.content; if (f.append) { const cur = await ghFile(gh, repo, f.path, base); content = cur ? `${cur.trimEnd()}\n\n${f.content.trim()}\n` : `${f.content.trim()}\n`; } tree.push({ path: f.path, mode: '100644', type: 'blob', content }); }
  const t = await gh('POST', `/repos/${repo}/git/trees`, { base_tree: baseTree, tree });
  const commit = (await gh('POST', `/repos/${repo}/git/commits`, { message: `${String(title || `Design system: ${name}`).slice(0, 200)}\n\nSaved from ${label} (${day})`, tree: t.sha, parents: [base] })).sha;
  if (head) await gh('PATCH', `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit, force: true }); else await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit });
  let pr = null; try { pr = (await gh('POST', `/repos/${repo}/pulls`, { title: String(title || `Design system: ${name}`).slice(0, 200), head: branch, base: site.ref, body: String(body || '') })).html_url; }
  catch (e) { if (e.status === 422) { const open = await gh('GET', `/repos/${repo}/pulls?head=${org}:${branch}&state=open`).catch(() => []); pr = open?.[0]?.html_url || null; } if (!pr) left.push(`the design system is on ${branch}; no pull request could be opened for it (${String(e?.message || e).slice(0, 120)})`); }
  return { branch, pr, files: tree.map((f) => f.path), left };
}

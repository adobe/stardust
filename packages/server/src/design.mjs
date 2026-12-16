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
// The site's design system: its design/ folder as the stardust skills write it (DESIGN.md, PRODUCT.md, context.json, tokens/tokens.json,
// components/<block>.json and .md), read from a source, parsed into a pack, cached by the folder's tree SHA, and chosen per task for the
// model. A source is { id, sha(), files() }: GitHub with the designer's own token (the request's; never kept), a folder on disk for
// local work, or a design/ folder uploaded in Stardust for the site (kept in its store, read by everyone on the site). Without a source Stardust works as before, without the design system.
import { edsOf } from './eds-url.mjs';

const GQL = 'https://api.github.com/graphql';
const BLOB = '... on Blob { text byteSize isBinary }';
// design/ three levels deep (design/components/<block>.json, design/tokens/tokens.json, design/checks/<block>.spec.js)
const ENTRIES = `entries { name type object { ${BLOB} ... on Tree { entries { name type object { ${BLOB} ... on Tree { entries { name type object { ${BLOB} } } } } } } } }`;

// GitHub, with the designer's token: one call resolves design/ at the ref to its tree SHA (which also proves the token can read the repo),
// a second reads every file when the SHA is not cached yet. A token GitHub refuses, a repo it cannot see, or no design/ answer null.
export function githubSource({ token, repo, ref, fetch: f = globalThis.fetch }) {
  const [owner, name] = String(repo).split('/');
  const ask = async (fields) => { const r = await f(GQL, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'stardust' },
    body: JSON.stringify({ query: `query($o:String!,$n:String!,$e:String!){repository(owner:$o,name:$n){object(expression:$e){... on Tree { oid ${fields} }}}}`, variables: { o: owner, n: name, e: `${ref}:design` } }) });
    if (r.status === 401) throw Object.assign(new Error('GitHub does not accept this token'), { code: 'token' });
    const j = await r.json().catch(() => null); if (!r.ok || j?.errors?.length) { const m = j?.errors?.[0]?.message || `GitHub answered ${r.status}`; throw Object.assign(new Error(m), { code: /could not resolve|not found/i.test(m) ? 'repo' : 'github' }); }
    return j?.data?.repository?.object || null; };
  return { id: `gh:${repo}`, repo, ref,
    async sha() { return (await ask(''))?.oid || null; },
    async files() { const tree = await ask(ENTRIES); const out = new Map(); const walk = (t, at) => { for (const e of t?.entries || []) { const p = at ? `${at}/${e.name}` : e.name;
      if (e.type === 'tree') walk(e.object, p); else if (e.type === 'blob' && !e.object?.isBinary && typeof e.object?.text === 'string') out.set(p, e.object.text); } };
      walk(tree, ''); return out; } };
}

// A folder on disk (the Node host only, for local work): its SHA is a hash of its files, so an edit is read again.
export function folderSource(dir) {
  const read = async () => { const fs = await import('node:fs/promises'); const path = await import('node:path'); const out = new Map();
    const walk = async (d, at) => { let list = []; try { list = await fs.readdir(d, { withFileTypes: true }); } catch { return; }
      for (const e of list) { const p = at ? `${at}/${e.name}` : e.name; if (e.isDirectory()) await walk(path.join(d, e.name), p); else if (/\.(md|json|js)$/.test(e.name)) out.set(p, await fs.readFile(path.join(d, e.name), 'utf8')); } };
    await walk(dir, ''); return out; };
  let last = null;
  return { id: `dir:${dir}`, async sha() { last = await read(); if (!last.size) return null; const { createHash } = await import('node:crypto'); const h = createHash('sha1');
    for (const [k, v] of [...last].sort()) h.update(`${k}\0${v}\0`); return h.digest('hex'); }, async files() { return last || read(); } };
}

// A design/ folder uploaded in Stardust for a site (design/upload): kept in Stardust's own store for the site, so everyone working on it
// reads it, whatever their access to the site's repository. Its SHA is a hash of its files.
export const uploadKey = (site) => `designup:${site}`;
export function storedSource(ctx, site) { let rec;
  const load = async () => { if (rec === undefined) rec = (await ctx.store.get(uploadKey(site))) || null; return rec; };
  return { id: `up:${site}`, kind: 'upload', async sha() { return (await load())?.sha || null; }, async files() { return new Map(Object.entries((await load())?.files || {})); } }; }
// the first source that has a design/ (the site's repository, else the one uploaded); a refusal of the first is the answer only when
// nothing was uploaded
function firstOf(a, b) { let used = a; return { get id() { return used.id; }, get kind() { return used.kind; },
  async sha() { let fail = null; try { const s = await a.sha(); if (s) return s; } catch (e) { fail = e; } used = b; const s = await b.sha(); if (!s && fail) throw fail; return s; }, files: () => used.files() }; }
// Where a page's design system is read from: a folder named for its site (SL_DESIGN_DIRS, local work), else its repository on GitHub with
// the designer's token, else the one uploaded for the site. The repo is the page's org/site unless SL_DESIGN_REPOS maps it; the ref is the
// page's branch (so an sl-* page reads its own branch's design).
export function sourceFor(ctx, url, token) {
  const e = edsOf(url); if (!e) return null; const site = `${e.org}/${e.site}`; const json = (v) => { try { return JSON.parse(v || '{}'); } catch { return {}; } };
  const dirs = json(ctx.env?.SL_DESIGN_DIRS); const dir = dirs[`${site}@${e.ref}`] || dirs[site]; if (dir) return folderSource(dir);
  const up = ctx.store ? storedSource(ctx, site) : null;
  if (!token) return up ? Object.assign(up, { noToken: true }) : null; const repo = json(ctx.env?.SL_DESIGN_REPOS)[site] || site; const gh = Object.assign(githubSource({ token, repo, ref: e.ref }), { kind: 'repo' });
  return up ? firstOf(gh, up) : gh;
}

// An uploaded design/ folder, checked before it is kept: only the files a design system has (DESIGN.md, PRODUCT.md, context.json, tokens/,
// components/), text, JSON that parses, at most 400 files and 4 MB; its SHA a hash of its files. { files, sha, counts } or { error }
const UPLOADABLE = /^(DESIGN\.md|PRODUCT\.md|context\.json|tokens\/[a-z0-9._-]+\.json|components\/[a-z0-9-]+\.(json|md)|checks\/[a-z0-9._-]+\.(json|md))$/i;
export async function uploadOf(raw) {
  const entries = Object.entries(raw && typeof raw === 'object' ? raw : {}).map(([p, t]) => [String(p).replace(/^\.?\/?(design\/)?/, ''), t]); const files = {}; const left = []; let size = 0;
  for (const [p, t] of entries) { if (!UPLOADABLE.test(p) || typeof t !== 'string') { left.push(p); continue; } if (p.endsWith('.json')) { try { JSON.parse(t); } catch { return { error: `${p} is not JSON` }; } }
    size += t.length; files[p] = t; }
  if (Object.keys(files).length > 400 || size > 4e6) return { error: 'That design system is too large (at most 400 files and 4 MB).' };
  if (!files['tokens/tokens.json'] && !files['DESIGN.md']) return { error: 'A design system needs at least DESIGN.md or tokens/tokens.json (its design/ folder).' };
  const enc = new TextEncoder(); const buf = await crypto.subtle.digest('SHA-1', enc.encode(Object.keys(files).sort().map((k) => `${k}\0${files[k]}\0`).join('')));
  const sha = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''); const pack = parsePack(new Map(Object.entries(files)), sha);
  return { files, sha, left, counts: { files: Object.keys(files).length, tokens: pack.tokens.length, contracts: Object.keys(pack.components).length } };
}

// The pack, from the cache when the folder's SHA is there (shared, but only reached through a SHA the designer's own token resolved).
// { state: 'read' | 'none' (no design/) | 'no-source' | 'error', pack?, sha?, error? }
export async function designOf(ctx, source) {
  if (!source) return { state: 'no-source' };
  let sha; try { sha = await source.sha(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  if (!sha) return { state: source.noToken ? 'no-source' : 'none' };
  const from = source.kind || 'folder'; const key = `design:${source.id}@${sha}`; const had = await ctx.store.get(key); if (had?.v === PACK_V) return { state: 'read', from, sha, key, pack: had };
  let files; try { files = await source.files(); } catch (e) { return { state: 'error', error: e.message, code: e.code || 'error' }; }
  const pack = parsePack(files, sha); await ctx.store.put(key, pack); return { state: 'read', from, sha, key, pack };
}

// ---------- the pack ----------
const PACK_V = 1;
// a Markdown file as its front matter and its sections by `## ` heading (the text before the first one is under '')
export function sectionsOf(md) {
  const text = String(md || ''); const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text); const body = fm ? text.slice(fm[0].length) : text; const out = {}; let cur = '';
  for (const line of body.split('\n')) { const h = /^##\s+(.+?)\s*$/.exec(line); if (h) { cur = h[1]; out[cur] = ''; continue; } out[cur] = `${out[cur] ?? ''}${line}\n`; }
  for (const k of Object.keys(out)) { out[k] = out[k].trim(); if (!out[k]) delete out[k]; }
  return { frontMatter: fm ? fm[1] : '', sections: out };
}
// a DTCG value as CSS (a colour's hex, a dimension's number and unit, a reference as the token it names)
const cssName = (path, ext) => ext?.cssName || `--${path.replace(/\./g, '-')}`;
export function cssValueOf(v) {
  if (v == null) return ''; if (typeof v === 'string') { const ref = /^\{([^}]+)\}$/.exec(v); return ref ? `var(${cssName(ref[1])})` : v; }
  if (typeof v === 'number') return String(v); if (Array.isArray(v)) return v.map(cssValueOf).join(', ');
  if (typeof v === 'object') { if (v.hex) return v.hex; if ('value' in v && 'unit' in v) return `${v.value}${v.unit}`; return JSON.stringify(v); }
  return String(v);
}
// tokens/tokens.json flattened: { path, css (the custom property), type, value (as CSS), role, description }; groups pass $type down
export function tokensOf(json) {
  const out = []; const walk = (node, path, type) => { if (!node || typeof node !== 'object') return; const t = node.$type || type;
    if ('$value' in node) { const ext = node.$extensions?.['com.stardust'] || {}; out.push({ path: path.join('.'), css: cssName(path.join('.'), ext), type: t || '', value: cssValueOf(node.$value), role: ext.role || '', description: node.$description || '' }); return; }
    for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) walk(v, [...path, k], t); };
  walk(json, [], ''); return out;
}
export function parsePack(files, sha = '') {
  const json = (p) => { try { return JSON.parse(files.get(p)); } catch { return null; } };
  const components = {}; for (const [p, text] of files) { const m = /^components\/([a-z0-9-]+)\.json$/.exec(p); if (!m) continue; let c = null; try { c = JSON.parse(text); } catch {} if (c) components[m[1]] = { contract: c, doc: files.get(`components/${m[1]}.md`) || '' }; }
  return { v: PACK_V, sha, files: [...files.keys()].sort(), design: sectionsOf(files.get('DESIGN.md')), product: sectionsOf(files.get('PRODUCT.md')), context: json('context.json') || {},
    tokens: tokensOf(json('tokens/tokens.json') || {}), components };
}

// ---------- chosen per task ----------
const clip = (s, n) => { const t = String(s || ''); return t.length > n ? `${t.slice(0, n)}\n… (cut for length)` : t; };
const pick = (sections, names) => Object.entries(sections || {}).filter(([k]) => names.some((n) => k.toLowerCase().startsWith(n))).map(([k, v]) => `### ${k}\n${v}`).join('\n\n');
export const contractText = (pack, block) => { const c = pack?.components?.[block]; if (!c) return ''; return `The ${block} block's contract (design/components/${block}.json):\n${clip(JSON.stringify(c.contract), 5000)}${c.doc ? `\n\nIts reference document (${block}.md):\n${clip(c.doc, 3000)}` : ''}`; };
export const tokensText = (pack, n = 120) => (pack?.tokens || []).slice(0, n).map((t) => `${t.css}: ${clip(t.value, 120)}${t.role ? ` (${t.role})` : ''}${t.description ? ` — ${clip(t.description, 140)}` : ''}`).join('\n');
// what the model gets: in a reply, DESIGN.md's Overview, Colors, Typography, Shapes and Do's and Don'ts, the tokens and the target block's
// contract; in a generation, all of DESIGN.md (and PRODUCT.md for a page). Each part is named as the design system's, so the model can say
// which rule it bends.
export function designFor(pack, { block = null, task = 'reply' } = {}) {
  if (!pack) return '';
  const md = task === 'reply' ? pick(pack.design.sections, ['overview', 'color', 'typography', 'shape', 'elevation', 'do']) : Object.entries(pack.design.sections).map(([k, v]) => `### ${k}\n${v}`).join('\n\n');
  const parts = [`The site's design system (its design/ folder${pack.sha ? `, ${pack.sha.slice(0, 7)}` : ''}). Every change stays in it unless the designer asks to break it; when one bends a rule, the note says which.`,
    md ? `DESIGN.md:\n${clip(md, task === 'reply' ? 7000 : 14000)}` : '',
    pack.tokens.length ? `Tokens (use these custom properties; never a raw value where one of them has it):\n${tokensText(pack)}` : '',
    block ? contractText(pack, block) : '',
    task === 'page' && Object.keys(pack.product.sections).length ? `PRODUCT.md:\n${clip(Object.entries(pack.product.sections).map(([k, v]) => `### ${k}\n${v}`).join('\n\n'), 6000)}` : ''];
  return parts.filter(Boolean).join('\n\n');
}

// ---------- shapes by role ----------
// a front matter's two first levels (key: scalar, or key: { key: scalar | { key: scalar } }): enough for DESIGN.md's colors, rounded and components
export function frontMatterOf(text) {
  const out = {}; const stack = [{ indent: -1, node: out }]; const scalar = (v) => v.replace(/^["']|["']$/g, '');
  for (const line of String(text || '').split('\n')) { if (!line.trim() || /^\s*#/.test(line)) continue; const m = /^(\s*)([^:]+?):\s*(.*)$/.exec(line); if (!m) continue;
    const indent = m[1].length; while (stack.length > 1 && stack.at(-1).indent >= indent) stack.pop(); const parent = stack.at(-1).node; const key = m[2].trim().replace(/^["']|["']$/g, '');
    if (m[3] === '') { parent[key] = {}; stack.push({ indent, node: parent[key] }); } else parent[key] = scalar(m[3].trim()); }
  return out;
}
const ROLE_OF = [['link', /arrow[- ]link|\blinks?\b/i], ['button', /\bbuttons?\b|\bbtn\b|\bcta\b/i], ['input', /\binputs?\b|\bfields?\b/i], ['card', /\bcards?\b|\bpanels?\b|\btiles?\b/i]];
const rolesIn = (s) => ROLE_OF.filter(([, re]) => re.test(s)).map(([r]) => r);
const pxIn = (s) => [...String(s).matchAll(/(\d+(?:\.\d+)?)px(?!\s*(?:tall|wide|high|width|height|padding|gap|margin|font|type|text|line))/gi)].map((m) => Number(m[1]));
// a text's clauses (by sentence, comma, semicolon), each with the roles it names, else its sentence's
// the radii a clause gives: its parts (by comma) not about padding, type or borders ("16px 40px padding", "600 16px", "14px/700", "1px border")
const cornerPx = (c) => c.split(/,\s*/).filter((x) => !/padding|margin|gap|font|border|weight|line-height|tall|wide|\b[1-9]00\s+\d+px|\d+px\s*\/\s*\d/i.test(x)).flatMap(pxIn);
// (a clause that names none is its heading's: "small controls 5px" after "Cards: 25px;" is not a card's)
const clausesOf = (text, head = []) => String(text).split(/\n|(?<=\.)\s+|;\s*/).map((c) => ({ c, roles: rolesIn(c).length ? rolesIn(c) : head }));
// the design system's corners by role, from DESIGN.md: its front matter's components (rounded, a reference resolved through its rounded group
// or the tokens) and its Shapes and Components text. { roles: { button: [4], card: [8], link: [0] }, allowed: [0, 4, 8], pill, lifts: 'card' | null }
export function shapesOf(pack) {
  const fm = frontMatterOf(pack?.design?.frontMatter); const roles = {}; const allowed = new Set([0]); const add = (role, n) => { if (!Number.isFinite(n)) return; allowed.add(n); if (role && n < 100) (roles[role] ||= new Set()).add(n); }; // a pill's radius is no role's corner
  const tokenPx = (ref) => { const k = ref.split('.').pop(); const g = fm.rounded || fm.radius || {}; if (typeof g[k] === 'string') return pxIn(g[k])[0] ?? (g[k].trim() === '0' ? 0 : undefined);
    const t = (pack?.tokens || []).find((x) => new RegExp(`(^|\\.)(rounded|radius)[.-]${k}$`).test(x.path)); return t ? pxIn(t.value)[0] : undefined; };
  for (const v of Object.values(fm.rounded || fm.radius || {})) if (typeof v === 'string') for (const n of pxIn(v)) allowed.add(n); // every radius the system names
  for (const [name, c] of Object.entries(fm.components || {})) { if (typeof c?.rounded !== 'string') continue; const role = rolesIn(name.replace(/-/g, ' '))[0] || null; const ref = /^\{([^}]+)\}$/.exec(c.rounded.trim());
    add(role, ref ? tokenPx(ref[1]) : (pxIn(c.rounded)[0] ?? (c.rounded.trim() === '0' ? 0 : undefined))); }
  const secs = pack?.design?.sections || {}; const named = (n) => Object.entries(secs).filter(([k]) => k.toLowerCase().startsWith(n)).map(([, v]) => v).join('\n');
  // the Shapes text: every sentence is about corners; the Components text: the lines that say so, under the heading that names the part
  for (const { c, roles: r } of clausesOf(named('shape'))) if (!/border|outline|hairline|offset|shadow/i.test(c) || /corner|round|radius/i.test(c)) for (const n of cornerPx(c)) { if (r.length === 1) add(r[0], n); else allowed.add(n); }
  let head = []; for (const line of named('component').split('\n')) { const h = /^#{3,}\s+(.+)$/.exec(line); if (h) { head = rolesIn(h[1]); continue; }
    for (const { c, roles: r } of clausesOf(line, head)) { if (!/corner|round|radius|shape/i.test(c)) continue; for (const n of cornerPx(c)) { if (r.length === 1) add(r[0], n); else allowed.add(n); } } }
  const elev = `${named('elevation')}\n${named('component')}`; const lifts = /card[^.\n]*(shadow|lift)|(shadow|lift)[^.\n]*card/i.test(elev) ? 'card' : null;
  return { roles: Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, [...v].sort((a, b) => a - b)])), allowed: [...allowed].sort((a, b) => a - b), pill: /\bpills?\b/i.test(named('shape')), lifts };
}
// the role of each class the block's contract names (its anatomy's parts: "Arrow link list" is a link, "Card" a card), for the role check
export function partRolesOf(pack, block) { const out = {}; for (const a of pack?.components?.[block]?.contract?.anatomy || []) { const cls = /^\.([a-z0-9][\w-]*)$/i.exec(String(a?.selector || '').trim())?.[1]; if (!cls) continue;
  const what = String(a.description || '').split(/[;(]/)[0]; const r = rolesIn(String(a.part || '').replace(/-/g, ' '))[0] || (/heading|title|text|copy|image|photo|picture|label|icon/i.test(`${a.part} ${what}`) ? null : rolesIn(what)[0]); if (r) out[cls] = { role: r, part: a.part, what: String(a.description || '').split(/[;(]/)[0].trim() }; } return out; }
const SAY = { button: 'buttons', card: 'cards', link: 'arrow links', input: 'inputs' };
const cornersText = (sh) => Object.entries(sh.roles).map(([r, v]) => `${v.join(' or ')}px for ${SAY[r] || r}`).join(', ');
// a look's CSS against the design system's shapes and the block's parts: corners it has not, corners or a lift that a part's role does not
// take, a link given a card's skin. What to say, each a line (the review gets them too), else []
export function roleFindings(css, { shapes, parts = {} } = {}) {
  if (!shapes) return []; const out = []; const src = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const roleOf = (sel) => { const comps = sel.trim().split(/\s*[\s>+~]\s*/).filter(Boolean); for (let i = comps.length - 1; i >= 1 || (i === 0 && comps.length === 1); i -= 1) { const c = comps[i];
    const byPart = (c.match(/\.([\w-]+)/g) || []).map((x) => parts[x.slice(1)]).find(Boolean); if (byPart) return byPart;
    const tag = /^a([.:[]|$)/.test(c) ? 'link' : /^button([.:[]|$)|\.button\b|\.btn\b/.test(c) ? 'button' : null;
    if (tag) { const up = comps.slice(0, i).reverse().flatMap((x) => (x.match(/\.([\w-]+)/g) || []).map((y) => parts[y.slice(1)])).find((x) => x?.role === tag); return up || { role: tag }; } if (i === 0) break; } return null; };
  const radiiOf = (d) => [...d.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;]+)/gi)].flatMap((m) => (/var\(/.test(m[1]) ? [] : m[1].split(/[\s/]+/).map((v) => (v.trim() === '0' ? 0 : /^(\d+(?:\.\d+)?)px$/.exec(v.trim()) ? Number(RegExp.$1) : /%$/.test(v.trim()) ? 'pct' : null)).filter((v) => v !== null)));
  const has = (d, prop) => new RegExp(`(^|;|\\s)${prop}\\s*:\\s*(?!none|0\\b|transparent|initial|unset)`, 'i').test(d);
  const near = (n, list) => list.some((x) => Math.abs(x - n) < 0.6); const seen = new Set(); const say = (s) => { if (!seen.has(s)) { seen.add(s); out.push(s); } };
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) { const pre = m[1].trim(); if (pre.startsWith('@')) continue; const d = m[2];
    for (const sel of pre.split(',').map((x) => x.trim()).filter(Boolean)) { const r = roleOf(sel); const radii = radiiOf(d); const short = sel.length > 70 ? `…${sel.slice(-68)}` : sel;
      for (const n of radii.filter((x) => typeof x === 'number')) { if (n >= 100 && shapes.pill) continue;
        if (!near(n, shapes.allowed)) say(`${short} has ${n}px corners, which the design system does not use (${cornersText(shapes) || shapes.allowed.join(', ') + 'px'}; DESIGN.md Shapes)`);
        else if (r && shapes.roles[r.role] && !near(n, shapes.roles[r.role])) say(`${short} is ${r.what ? `the block's "${r.what}"` : `a ${r.role}`}, yet has ${n}px corners: the design system gives ${SAY[r.role] || r.role} ${shapes.roles[r.role].join(' or ')}px`); }
      if (r && (r.role === 'link' || r.role === 'button') && has(d, 'box-shadow')) say(`${short} is ${r.what ? `the block's "${r.what}"` : `a ${r.role}`}, yet lifts (box-shadow): ${shapes.lifts === 'card' ? 'in the design system only cards lift' : 'the design system gives it no lift'} (DESIGN.md Elevation & Depth)`);
      if (r?.role === 'link' && (has(d, 'background(-color)?') || has(d, 'border')) && (radii.some((x) => x !== 0) || has(d, 'box-shadow') || has(d, 'border')))
        say(`${short} gives ${r.what ? `the block's "${r.what}"` : 'its links'} a card's skin (a ground with corners, a border or a lift): amplify the arrow link (its arrow, its weight, its spacing) rather than turning it into tiles`); } }
  return out;
}
// what a look of a block needs of the design system, beside its markup: the block's contract and DESIGN.md's Shapes, Elevation & Depth,
// Components and Do's and Don'ts, with the corners by role read from them
export function blockSystemText(pack, block) { if (!pack) return '';
  const sh = shapesOf(pack); const md = pick(pack.design?.sections, ['shape', 'elevation', 'component', 'do']);
  return [contractText(pack, block), md ? `The design system's shapes, depth and components (DESIGN.md), which a look of ${block} keeps:\n${clip(md, 6000)}` : '',
    Object.keys(sh.roles).length ? `Corners by role: ${cornersText(sh)}.${sh.lifts === 'card' ? ' Only cards lift.' : ''}` : ''].filter(Boolean).join('\n\n'); }

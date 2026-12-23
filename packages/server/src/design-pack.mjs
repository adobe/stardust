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
// The design system's pack: a design/ folder's files (a Map of path → text) parsed into a pack, what the model gets of it per task, its
// shapes by role and the role check of a look's CSS, and an uploaded design/ folder checked before it is kept. Plain JavaScript, no Node or
// Worker dependency: the server imports it (through design.mjs, which reads the sources and caches the pack) and the extension bundles it.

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

// ---------- the pack ----------
export const PACK_V = 1;
// a Markdown file as its front matter and its sections by `## ` heading (the text before the first one is under '')
export function sectionsOf(md) {
  const text = String(md || ''); const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text); const body = fm ? text.slice(fm[0].length) : text; const out = {}; let cur = '';
  for (const line of body.split('\n')) { const h = /^##\s+(.+?)\s*$/.exec(line); if (h) { cur = h[1]; out[cur] = ''; continue; } out[cur] = `${out[cur] ?? ''}${line}\n`; }
  for (const k of Object.keys(out)) { out[k] = out[k].trim(); if (!out[k]) delete out[k]; }
  return { frontMatter: fm ? fm[1] : '', sections: out };
}
// a DTCG value as CSS (a colour's hex, a dimension's number and unit, a reference as the token it names)
// (other: what an object of no form known here gives; as JSON unless the caller says, which is what the CSS has always been given;
// a line drawn for a person gives its own: draft.mjs valueLine)
const cssName = (path, ext) => ext?.cssName || `--${path.replace(/\./g, '-')}`;
export function cssValueOf(v, other = JSON.stringify) {
  if (v == null) return ''; if (typeof v === 'string') { const ref = /^\{([^}]+)\}$/.exec(v); return ref ? `var(${cssName(ref[1])})` : v; }
  if (typeof v === 'number') return String(v); if (Array.isArray(v)) return v.map((x) => cssValueOf(x, other)).join(', ');
  if (typeof v === 'object') { if (v.hex) return v.hex; if ('value' in v && 'unit' in v) return `${v.value}${v.unit}`; return other(v); }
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

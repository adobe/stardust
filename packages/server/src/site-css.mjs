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
// The site's own CSS as it serves it (the stylesheets its pages link, the ones Edge Delivery sites load by convention, and what they
// import): the custom properties it defines for every page, the button its pages share, and whether its fonts have a bold weight. This is the
// part of a site's design system that can always be read, with or without its design/ folder: a new block is written on these names, and
// checked against them (block.mjs), so it never rests on a variable the site does not have.
//   siteCssOf(files)            what the stylesheets say: { v, vars: { '--name': value }, button, fonts, files }
//   readSiteCss(get, pageUrl)   the same, read from the site (the page's head, the conventional files, their imports); null when none
//   siteFromVars(text)          the same shape from what a browser saw on the page's root ("--name: value" lines), when the server cannot read
//   definedOf(site, pack)       the names a var() may use: the site's, with the design system's tokens
//   blockFindings(block, site)  a new block's CSS against them: { refuse: [...], flags: [...] }
//   siteCssText(site)           the same for the model, in words
//   siteTokens(site)            its colour and font properties as tokens (checks.mjs ties a literal that repeats one to it)
const strip = (css) => String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
// a declaration block's declarations: split at the semicolons that are not inside brackets or quotes
function declsOf(body) { const out = []; let depth = 0, q = '', cur = '';
  for (const ch of String(body)) { if (q) { cur += ch; if (ch === q) q = ''; continue; } if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(') depth += 1; else if (ch === ')') depth = Math.max(0, depth - 1); if (ch === ';' && !depth) { out.push(cur); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur);
  return out.map((d) => { const i = d.indexOf(':'); return i < 0 ? null : { prop: d.slice(0, i).trim(), value: d.slice(i + 1).trim() }; }).filter((d) => d && d.prop); }
// every innermost rule of a stylesheet: { selector, decls } (a rule inside @media comes with its own selector; an at-rule's own block,
// @font-face, is one too)
export function rulesOf(css) { return rulesIn(css).map(({ selector, decls }) => ({ selector, decls })); }
// the same, each with the @media queries it stands in
function rulesIn(css) { const out = []; const re = /([^{}]*)\{([^{}]*)\}/g; let m; const s = strip(css); const inside = mediaOf(s);
  while ((m = re.exec(s))) { const at = m.index + m[0].indexOf('{'); out.push({ selector: m[1].replace(/\s+/g, ' ').trim(), decls: declsOf(m[2]), media: inside.filter((x) => at > x.from && at < x.to).map((x) => x.query) }); }
  return out; }
function mediaOf(s) { const out = []; for (const m of s.matchAll(/@media\b([^{};]*)\{/gi)) { const from = m.index + m[0].length - 1; let depth = 0, to = s.length;
  for (let i = from; i < s.length; i += 1) { if (s[i] === '{') depth += 1; else if (s[i] === '}' && (depth -= 1) === 0) { to = i; break; } } out.push({ from, to, query: m[1].trim() }); } return out; }
// a media query as the widths it is for, { min, max } in px; null for one that is about something else too (print, dark, a pointer), or a list
export function widthsOf(query) { let min = 0, max = Infinity; const n = (v, unit) => Number(v) * (/^r?em$/i.test(unit) ? 16 : 1); const least = (v) => { min = Math.max(min, v); }, most = (v) => { max = Math.min(max, v); };
  for (const part of String(query).replace(/^\s*(only\s+)?(screen|all)\s*(and\s+)?/i, '').split(/\s+and\s+/i)) { const p = part.trim(); let m; if (!p) continue;
    if ((m = /^\(\s*(min|max)-width\s*:\s*([\d.]+)(px|r?em)\s*\)$/i.exec(p))) (/min/i.test(m[1]) ? least : most)(n(m[2], m[3]));
    else if ((m = /^\(\s*width\s*(>=|<=|>|<)\s*([\d.]+)(px|r?em)\s*\)$/i.exec(p))) { const v = n(m[2], m[3]); if (m[1] === '>=') least(v); else if (m[1] === '>') least(v + 1); else if (m[1] === '<=') most(v); else most(v - 0.02); }
    else if ((m = /^\(\s*([\d.]+)(px|r?em)\s*(<=?)\s*width\s*(<=?)\s*([\d.]+)(px|r?em)\s*\)$/i.exec(p))) { least(n(m[1], m[2]) + (m[3] === '<' ? 1 : 0)); most(n(m[5], m[6]) - (m[4] === '<' ? 0.02 : 0)); }
    else return null; }
  return { min, max }; }
// what a property is at each width, from its declarations in the order they come ({ min, max, value }): [{ from, value }], from the narrowest;
// null when it is the same at every width
function bySize(l) { const edges = [...new Set([0, ...l.flatMap((d) => [d.min, d.max === Infinity ? 0 : Math.floor(d.max) + 1])])].sort((a, b) => a - b); const out = [];
  for (const from of edges) { const value = l.findLast((d) => d.min <= from && from <= d.max)?.value; if (value != null && value !== out.at(-1)?.value) out.push({ from, value }); }
  return out.length > 1 ? out.slice(0, 6) : null; }
// where a custom property reaches every block of a page: the root, the body, the main
const GLOBAL = /(^|[\s,>])(:root|html|body|main|\*)(?![\w-])/;
const FAMILY = (v) => String(v || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
const weightOf = (v) => { const s = String(v || 'normal').trim().toLowerCase(); if (s === 'bold') return 700; if (s === 'normal') return 400; const n = s.split(/\s+/).map(Number).filter((x) => x > 0); return n.length ? Math.max(...n) : 400; };
// a value with the site's own var() references put in (a font stack that ends in another property, a role that points at a colour)
export function resolved(value, vars, depth = 0) { if (depth > 6 || !/var\(/.test(String(value))) return String(value || '');
  return String(value).replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (all, name, fb) => (vars[name] != null ? resolved(vars[name], vars, depth + 1) : fb != null ? fb.trim() : all)); }
const hex6 = (h) => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h).trim()); if (!m) return null; const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return `#${s.toLowerCase()}`; };

export const SITE_CSS_V = 1;
// files: [{ path, css }], in the order the page loads them
export function siteCssOf(files = []) {
  const vars = {}, all = {}, faces = [], kinds = new Set(); let button = false;
  for (const f of files) for (const r of rulesIn(f.css)) {
    if (/^@font-face\b/i.test(r.selector)) { const get = (p) => r.decls.find((d) => d.prop.toLowerCase() === p)?.value; const family = FAMILY(get('font-family')); if (family) faces.push({ family, weight: weightOf(get('font-weight')), real: /url\(/i.test(get('src') || '') }); continue; }
    // the first value a page gets, and every one with the widths it is for (`sizes`): what is built on a property has to hold at all of them
    if (GLOBAL.test(r.selector)) { const at = r.media.map(widthsOf); const w = at.every(Boolean) ? { min: Math.max(0, ...at.map((x) => x.min)), max: Math.min(Infinity, ...at.map((x) => x.max)) } : null;
      for (const d of r.decls) if (d.prop.startsWith('--')) { if (!(d.prop in vars)) vars[d.prop] = d.value; if (w) (all[d.prop] = all[d.prop] || []).push({ ...w, value: d.value }); } }
    // the button the site's pages share: a rule on .button that draws it (its ground, its border or its padding)
    { const own = r.selector.split(',').map((x) => x.trim()).filter((x) => /^((main|body)\s+)?(a|button)?\.button(?![\w-])/.test(x));
      if (own.length && r.decls.some((d) => /^(background(-color)?|border|padding(-[a-z]+)?)$/i.test(d.prop))) button = true;
      for (const x of own) for (const k of x.matchAll(/\.button\.([a-z][\w-]*)/g)) kinds.add(k[1]); } }
  const real = faces.filter((f) => f.real); const families = new Set(real.map((f) => f.family.toLowerCase()));
  // the properties that are one of the site's own font files, by name: where the site has no bold weight, its heavier cuts are these
  const cuts = Object.keys(vars).filter((k) => families.has(FAMILY(resolved(vars[k], vars)).toLowerCase()));
  const sizes = Object.fromEntries(Object.entries(all).map(([k, l]) => [k, bySize(l)]).filter(([, l]) => l));
  return { v: SITE_CSS_V, vars, sizes, button: button ? { selector: 'a.button', kinds: [...kinds].slice(0, 8) } : null,
    fonts: { faces: real.length, bold: real.some((f) => f.weight >= 600), cuts }, files: files.map((f) => f.path) };
}
// the same shape from the custom properties a browser saw on the page's root ("--name: value" a line): the names, as far as they go
export function siteFromVars(text) { const vars = {}; for (const l of String(text || '').split('\n')) { const m = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*;?\s*$/.exec(l); if (m && !(m[1] in vars)) vars[m[1]] = m[2].slice(0, 300); }
  return Object.keys(vars).length ? { v: SITE_CSS_V, vars, button: null, fonts: { faces: 0, bold: false, cuts: [] }, files: [], from: 'browser' } : null; }

// Read from the site: the stylesheets the page's own head links, the ones an Edge Delivery site loads by convention, and what each imports
// (the site's own origin only, a dozen files at most). get: a fetch (the run's own, which asks the creator's browser where the server is
// refused). null when no stylesheet could be read. missed: given a list, the paths that could not be read are put in it (one the site has not is
// no miss).
const CONVENTION = ['/styles/styles.css', '/styles/fonts.css', '/styles/lazy-styles.css'];
export async function readSiteCss(get, pageUrl, { max = 12, budget = 1500000, missed = [] } = {}) {
  let page; try { page = new URL(pageUrl); } catch { return null; } const origin = page.origin; const same = (href, base) => { try { const u = new URL(href, base); return u.origin === origin && /\.css(\?|$)/i.test(u.pathname + u.search) ? `${u.pathname}${u.search}` : null; } catch { return null; } };
  const text = async (path) => { try { const r = await get(`${origin}${path}`, { signal: AbortSignal.timeout(8000) }); if (r?.status === 404) return null; if (!r?.ok || (r.redirected && r.url && new URL(r.url).origin !== origin)) throw new Error('not read'); return await r.text(); } catch { missed.push(path); return null; } };
  const queue = []; const add = (p) => { if (p && !queue.includes(p)) queue.push(p); };
  const html = await text(`${page.pathname}`);
  if (html) for (const m of html.matchAll(/<link\b[^>]*>/gi)) { if (!/\brel\s*=\s*["']?[^"'>]*stylesheet/i.test(m[0])) continue; const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[0]); add(same(href?.[1] ?? href?.[2] ?? href?.[3] ?? '', page.href)); }
  CONVENTION.forEach(add);
  const files = []; let used = 0;
  for (let i = 0; i < queue.length && i < max && used < budget; i += 1) { const css = await text(queue[i]); if (css == null || /^\s*<(!doctype|html)/i.test(css)) continue; used += css.length; files.push({ path: queue[i], css: css.slice(0, 600000) });
    for (const m of strip(css).matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?/gi)) add(same(m[1], `${origin}${queue[i]}`)); }
  return files.length ? siteCssOf(files) : null;
}

// the names a var() in a new block may use: the ones the site's CSS defines, with the design system's tokens (their custom properties)
export function definedOf(site, pack) { const names = new Set(Object.keys(site?.vars || {})); for (const t of pack?.tokens || []) if (t?.css) names.add(t.css); return names; }
// the site's colour and font properties as tokens, for the check that ties a literal to the property that already has its value (checks.mjs)
export function siteTokens(site) { const out = []; const fonts = new Set(site?.fonts?.cuts || []);
  for (const [name, raw] of Object.entries(site?.vars || {})) { const value = resolved(raw, site.vars).trim(); if (hex6(value)) out.push({ path: name.slice(2), css: name, type: 'color', value, role: '', description: '' }); else if (fonts.has(name)) out.push({ path: name.slice(2), css: name, type: 'fontFamily', value, role: '', description: '' }); }
  return out; }

const list = (names, n = 8) => `${names.slice(0, n).join(', ')}${names.length > n ? ` and ${names.length - n} more` : ''}`;
const sizesSay = (l) => l.map((x, i) => `${i || x.from ? `from ${x.from}px wide ` : ''}${String(x.value).slice(0, 60)}`).join(', ');
const varsLines = (site, n = 90) => { const all = Object.entries(site?.vars || {}); return `${all.slice(0, n).map(([k, v]) => `${k}: ${site.sizes?.[k] ? sizesSay(site.sizes[k]) : String(v).slice(0, 110)}`).join('\n')}${all.length > n ? `\n… and ${all.length - n} more` : ''}`; };
// A change to a block's layout that leaves the old layout's sizing in place (FEEDBACK F46): the new CSS makes a part of the block a grid
// (or sets its columns) while the block's own CSS still sizes the items for the layout it had (a width in per cent, a flex basis, a
// float): each item is then drawn at that share of its new column (a third of a third). What is left, as a sentence for the model that
// made the change, or '' (next: the change's CSS; was: every rule the block has; block: its name)
const SIZED = /^(width|max-width|min-width|flex|flex-basis|float)$/i;
export function layoutLeftovers(next, was, block) { const nx = rulesOf(next), old = rulesOf(was); if (!nx.length || !old.length) return '';
  const grid = nx.filter((r) => r.decls.some((d) => (/^display$/i.test(d.prop) && /\b(inline-)?grid\b/i.test(d.value)) || /^grid-template(-columns)?$/i.test(d.prop))); if (!grid.length) return '';
  const subject = (sel) => sel.trim().split(/[\s>+~]+/).pop() || ''; const flexy = (p) => /^flex(-basis)?$/i.test(p);
  const resets = (sel, prop) => nx.some((r) => r.selector.split(',').some((x) => x.trim() === sel || subject(x) === subject(sel)) && r.decls.some((d) => d.prop.toLowerCase() === prop.toLowerCase() || (flexy(prop) && flexy(d.prop))));
  const left = []; for (const r of old) for (const sel of r.selector.split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('@') && (!block || x.includes(`.${block}`)))) {
    if (grid.some((g) => g.selector.split(',').some((x) => x.trim() === sel))) continue; // (the part that becomes the grid: its own size stays its own)
    for (const d of r.decls) { if (!SIZED.test(d.prop)) continue; const v = d.value.replace(/!important/i, '').trim();
      const sized = /^float$/i.test(d.prop) ? /^(left|right)$/i.test(v) : /%|calc\(/.test(v) && !/^(100%|auto|none|initial|unset|inherit)$/i.test(v) && !/^(1|0) (1|0) (auto|0%?|100%)$/.test(v);
      if (sized && !resets(sel, d.prop)) left.push(`${sel} { ${d.prop}: ${v} }`); } }
  const uniq = [...new Set(left)]; if (!uniq.length) return '';
  return `the block's own CSS still sizes its items for the layout it had (${uniq.slice(0, 4).join('; ')}${uniq.length > 4 ? `; and ${uniq.length - 4} more` : ''}): inside the grid this change sets, each item is drawn at that share of its new column. Reset them at the same selectors in the same change (width: auto; max-width: none; flex: initial; float: none), inside the same media queries, or say why they stay`; }

// A new block's CSS (and what its module sets) against the site: what makes it refused (each a sentence that says what to do), and what is only
// said. block: { name, css, js, note }; defined: the names a var() may use (definedOf), null when nothing of the site could be read.
export function blockFindings(block, site, { defined = site ? definedOf(site) : null } = {}) {
  const refuse = [], flags = []; const css = strip(block?.css); const rules = rulesOf(css);
  // (0) a button's or a link's label allowed to break inside a word: in a narrow column it is drawn a letter a line (FEEDBACK F46). Whatever
  // the site is: this needs nothing of it
  { const brk = rules.filter((r) => r.decls.some((d) => (/^word-break$/i.test(d.prop) && /break-all/i.test(d.value)) || (/^(overflow-wrap|word-wrap)$/i.test(d.prop) && /anywhere/i.test(d.value)))
      && r.selector.split(',').some((x) => { const c = x.trim().split(/[\s>+~]+/).pop() || ''; return /^(a|button)(?![\w-])/.test(c) || (c.match(/\.[\w-]+/g) || []).some((k) => /(^|[-_])(btn|button|cta|link)([-_]|$)/i.test(k.slice(1))); }));
    if (brk.length) refuse.push(`it lets a button's or a link's label break inside a word (${list(brk.map((r) => r.selector.trim().slice(0, 60)), 3)}): in a narrow column the label is drawn a letter a line. Take that out: let the label wrap between its words, or keep it on one line (white-space: nowrap) and give its column the room`); }
  if (!site && !defined) return { refuse, flags };
  // (1) a var() of a name the site does not define (the block's own properties, set in its CSS or by its module, are its own)
  if (defined) { const own = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])); for (const m of String(block?.js || '').matchAll(/['"`](--[\w-]+)['"`]/g)) own.add(m[1]);
    const unknown = [...new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]).filter((n) => !own.has(n) && !defined.has(n)))];
    if (unknown.length) refuse.push(`its CSS uses ${unknown.length === 1 ? 'a custom property' : 'custom properties'} this site does not define: ${list(unknown, 12)} (a var() of a name the site lacks draws its fallback, or nothing). ${site?.vars && Object.keys(site.vars).length ? `Use the site's own, by name:\n${varsLines(site, 70)}` : defined.size > own.size ? `Use the site's own, by name: ${list([...defined].filter((n) => !own.has(n)), 70)}` : "This site's CSS defines no custom properties: write the values as the site's pages have them"}`); }
  // (2) a call to action drawn from scratch where the site has its own button
  if (site?.button && !/not a call to action/i.test(String(block?.note || ''))) { const drawn = rules.filter((r) => { const last = r.selector.split(',').map((x) => x.trim().split(/[\s>+~]+/).pop() || '');
    const linkish = last.some((c) => !/\.button(?![\w-])/.test(c) && (/^a(?![\w-])/.test(c) || (c.match(/\.[\w-]+/g) || []).some((k) => /(^|[-_])(btn|button|cta)([-_]|$)/i.test(k.slice(1)))));
    return linkish && r.decls.some((d) => /^background(-color)?$/i.test(d.prop) && !/^(none|transparent|inherit|unset|initial)\b/i.test(d.value)) && r.decls.some((d) => /^padding(-[a-z]+)?$/i.test(d.prop)); });
    if (drawn.length) refuse.push(`it draws a button of its own (${list(drawn.map((r) => r.selector.slice(0, 60)), 3)}) where the site has one: ${buttonSays(site)}. Give the link that class in the module and take those rules out (a link that is not a call to action: say "not a call to action" in the note, and it is kept)`); }
  // (3) a bold the site's fonts do not have: the browser would fake it
  if (site?.fonts?.faces && !site.fonts.bold) { const n = rules.reduce((a, r) => a + r.decls.filter((d) => /^font-weight$/i.test(d.prop) && /^(bold|bolder|[6-9]00)\b/i.test(d.value)).length, 0);
    if (n) refuse.push(`it sets a bold font-weight ${n === 1 ? 'once' : `${n} times`}, and this site's fonts have no bold weight (the browser would fake one): ${boldSays(site)}`); }
  return { refuse, flags };
}
const buttonSays = (site) => `a.button${site.button.kinds.length ? ` (with ${site.button.kinds.map((k) => `.${k}`).join(', ')})` : ''}, which the site's own CSS draws`;
const boldSays = (site) => `heavier text is one of its font families${site.fonts.cuts.length ? ` (${list(site.fonts.cuts.map((c) => `var(${c})`), 8)})` : ''} with font-weight: normal, also on headings, th, strong and b, which a browser makes bold by itself`;
// What the model gets: the names it may use and how the site draws a call to action and heavier text. '' when nothing was read.
export function siteCssText(site) { if (!site || !Object.keys(site.vars || {}).length) return '';
  return [`The custom properties this site's own CSS defines for every page${site.from === 'browser' ? ' (as the page has them)' : ''}. A var() in a block is one of these, by name: no other name draws anything on this site, and a colour or a font one of them already has is written as that property, never as a literal.\n${varsLines(site)}`,
    Object.keys(site.sizes || {}).length ? `A property with several values above changes with the width of the window. The block has to be right with every one of them: before a room or a column is made of such a property (a multiple of it above all), work out what it comes to on a desktop, and give the block a length of its own where that is too wide.` : '',
    site.button ? `A call to action is the site's own button: ${buttonSays(site)}. The module gives its link that class (and the kind it is), and the block's CSS places it; it never draws a button of its own.` : '',
    site.fonts?.faces && !site.fonts.bold ? `This site's fonts have no bold weight: ${boldSays(site)}.` : ''].filter(Boolean).join('\n\n'); }
